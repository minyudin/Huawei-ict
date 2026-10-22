"""MyoGuard knowledge-service: lightweight RAG (BM25) + OpenAI-compatible LLM (Huawei Cloud MaaS).

Only Java calls this service (127.0.0.1:8001). Contract: interface doc section 24.1.
Without LLM credentials it degrades to retrieval + template answers so demos never break.
"""
from __future__ import annotations

import json
import logging
import math
import os
import re
import threading
import time
import uuid
from collections import Counter
from pathlib import Path
from typing import Any, Optional

import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parent                 # myoguard/
WORKSPACE = PROJECT.parent            # workspace root with the docs and paper
DATA = Path(os.environ.get("KNOWLEDGE_DATA_DIR", PROJECT / "data" / "knowledge"))
DATA.mkdir(parents=True, exist_ok=True)


def _load_env() -> None:
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())


_load_env()
LLM_BASE_URL = os.environ.get("LLM_BASE_URL", "").rstrip("/")
LLM_API_KEY = os.environ.get("LLM_API_KEY", "")
LLM_MODEL = os.environ.get("LLM_MODEL", "")
LLM_TIMEOUT = float(os.environ.get("LLM_TIMEOUT", "60"))
DISCLAIMER = "用于科普与健康管理辅助，不作为临床诊断依据。"

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("myoguard.knowledge")

BUILTIN = [
    ("paper-main", "InfoMat 2025 论文：Flexible electromyography sensor with in situ gelation hydrogel for early diagnosis of lumbar spine diseases",
     WORKSPACE / "paper_md" / "Flexible_EMG_sensor_early_diagnosis_lumbar_spine_diseases_InfoMat_2025.md"),
    ("paper-si", "InfoMat 2025 论文 Supporting Information（网络结构 / 五折交叉验证 / 融合消融）",
     WORKSPACE / "paper_sup_md" / "inf270066-sup-0001-Supinfo.md"),
    ("myoguard-faq", "MyoGuard 肌电与腰部健康知识库（指标说明 / 使用指南 / FAQ）", ROOT / "knowledge_base" / "myoguard_faq.md"),
    ("doc-baseline", "MyoGuard 文档统一基线", WORKSPACE / "MyoGuard_文档统一基线.md"),
    ("doc-idea", "MyoGuard 华为 ICT 创新赛项目构想", WORKSPACE / "MyoGuard_华为ICT创新赛项目构想.md"),
    ("doc-extension", "MyoGuard 软件功能延伸与国特对标方案", WORKSPACE / "MyoGuard_软件功能延伸与国特对标方案.md"),
    ("doc-architecture", "MyoGuard 技术栈与系统架构设计", WORKSPACE / "MyoGuard_技术栈与系统架构设计.md"),
]


# ---------------------------------------------------------------- tokenizer
_CJK = re.compile(r"[\u4e00-\u9fff]")
_TOKEN = re.compile(r"[\u4e00-\u9fff]+|[a-zA-Z][a-zA-Z0-9\-\.]*|\d+(?:\.\d+)?")
_STOP = {"的", "了", "是", "在", "和", "与", "及", "the", "a", "an", "of", "and", "to", "in", "is", "for", "on", "with", "by"}


def tokenize(text: str) -> list[str]:
    toks: list[str] = []
    for m in _TOKEN.findall(text.lower()):
        if _CJK.match(m):
            toks.extend(m)                                           # unigrams
            toks.extend(m[i:i + 2] for i in range(len(m) - 1))       # bigrams
        elif m not in _STOP:
            toks.append(m)
    return [t for t in toks if t not in _STOP]


def chunk_markdown(text: str, max_len: int = 700) -> list[str]:
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)|<img[^>]*>", "", text)
    text = re.sub(r"<sup>(.*?)</sup>", r"\1", text)
    blocks = re.split(r"\n(?=#{1,6} )|\n\s*\n", text)
    chunks, cur, heading = [], "", ""
    for b in blocks:
        b = b.strip()
        if not b or set(b) <= set("-=` "):
            continue
        is_heading = b.startswith("#")
        if is_heading:
            heading = b.split("\n", 1)[0].lstrip("# ").strip()
        if cur and (is_heading or len(cur) + len(b) > max_len):
            chunks.append(cur.strip())
            cur = "" if is_heading else (f"【{heading}】" if heading else "")
        cur += "\n" + b
    if cur.strip():
        chunks.append(cur.strip())
    out = []
    for c in chunks:                                                  # hard-split very long paragraphs
        while len(c) > max_len * 2:
            out.append(c[: max_len * 2])
            c = c[max_len * 2:]
        if len(c) > 30:
            out.append(c)
    return out


class Index:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.docs: dict[str, dict] = {}
        self.chunks: list[dict] = []
        self.df: Counter = Counter()
        self.avgdl = 1.0

    def rebuild(self) -> None:
        chunks = []
        for d in self.docs.values():
            for i, c in enumerate(chunk_markdown(d["content"])):
                toks = tokenize(c)
                chunks.append({"documentId": d["documentId"], "title": d["title"], "chunk": c, "tf": Counter(toks), "len": len(toks), "i": i})
        df = Counter()
        for c in chunks:
            df.update(c["tf"].keys())
        with self.lock:
            self.chunks, self.df = chunks, df
            self.avgdl = sum(c["len"] for c in chunks) / max(1, len(chunks))
        log.info("index rebuilt: %d documents, %d chunks", len(self.docs), len(chunks))

    def search(self, query: str, k: int = 4, k1: float = 1.5, b: float = 0.75) -> list[dict]:
        q = Counter(tokenize(query))
        query_heads = [w for w in re.findall(r"[A-Za-z][A-Za-z\-]+(?: [A-Za-z][A-Za-z\-]+)?", query) if len(w) > 1] or ["\x00"]
        query_heads = [f"什么是 {w}" for w in query_heads] + query_heads
        n = max(1, len(self.chunks))
        scored = []
        for c in self.chunks:
            s = 0.0
            for t, qf in q.items():
                f = c["tf"].get(t)
                if not f:
                    continue
                idf = math.log(1 + (n - self.df[t] + 0.5) / (self.df[t] + 0.5))
                s += idf * f * (k1 + 1) / (f + k1 * (1 - b + b * c["len"] / self.avgdl))
            s *= DOC_WEIGHT.get(c["documentId"], 1.0)                  # curated knowledge & paper first
            if c["chunk"].lstrip("#【 ").startswith(tuple(query_heads)):
                s *= 1.3                                                # heading matches question topic
            if s > 0:
                scored.append((s, c))
        scored.sort(key=lambda x: -x[0])
        out, seen = [], set()
        for s, c in scored:
            key = (c["documentId"], c["i"])
            if key in seen:
                continue
            seen.add(key)
            out.append({"documentId": c["documentId"], "title": c["title"], "chunk": c["chunk"], "score": round(s, 3)})
            if len(out) >= k:
                break
        return out


DOC_WEIGHT = {"myoguard-faq": 1.4, "paper-main": 1.1, "paper-si": 1.0, "doc-baseline": 0.6,
              "doc-idea": 0.55, "doc-extension": 0.45, "doc-architecture": 0.45}

index = Index()
UPLOADS = DATA / "documents.json"
DISABLED = DATA / "disabled.json"


def load_documents() -> None:
    disabled = set(json.loads(DISABLED.read_text(encoding="utf-8"))) if DISABLED.exists() else set()
    docs = {}
    for did, title, path in BUILTIN:
        if not path.exists() and (PROJECT / "docs" / path.name).exists():
            path = PROJECT / "docs" / path.name
        if did in disabled or not path.exists():
            continue
        docs[did] = {"documentId": did, "title": title, "content": path.read_text(encoding="utf-8"), "source": "BUILTIN",
                     "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S+08:00", time.localtime(path.stat().st_mtime))}
    if UPLOADS.exists():
        for d in json.loads(UPLOADS.read_text(encoding="utf-8")):
            docs[d["documentId"]] = d
    index.docs = docs
    index.rebuild()


# ---------------------------------------------------------------- LLM
def llm_available() -> bool:
    return bool(LLM_BASE_URL and LLM_API_KEY and LLM_MODEL)


def llm_chat(messages: list[dict], max_tokens: int = 900) -> str:
    r = httpx.post(f"{LLM_BASE_URL}/chat/completions", timeout=LLM_TIMEOUT,
                   headers={"Authorization": f"Bearer {LLM_API_KEY}", "Content-Type": "application/json"},
                   json={"model": LLM_MODEL, "messages": messages, "temperature": 0.3, "max_tokens": max_tokens})
    r.raise_for_status()
    return r.json()["choices"][0]["message"]["content"].strip()


SYSTEM_PROMPT = (
    "你是 MyoGuard 肌电知识助手，服务于腰部神经肌肉疲劳监测系统。请只依据提供的【参考资料】和【当前监测上下文】回答，"
    "用简洁专业的中文，必要时解释 RMS、MDF、Multi-Peak Ratio、SQI 等指标。资料不足时如实说明。"
    "严禁给出疾病确诊结论、药物处方或替代医生的诊断；涉及健康建议时提醒仅供健康管理参考。"
)


def _sentences(text: str, n: int = 3) -> str:
    text = re.sub(r"[#>*`|]+", " ", text)
    text = re.sub(r"【[^】]*】", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    parts = re.split(r"(?<=[。！？.!?])\s*", text)
    return "".join(p for p in parts[:n] if p).strip()


def template_answer(question: str, sources: list[dict], context: Optional[str]) -> str:
    # health-agent data arrives as "【title】summary" lines (the line before them is an instruction for the LLM)
    data = [ln.strip() for ln in (context or "").splitlines() if ln.strip().startswith("【")]
    other = None if data or not context else context
    lines: list[str] = []
    if data:
        lines.append("根据你的监测数据：")
        lines += [f"- {ln}" for ln in data]
    if sources:
        lines.append(f"关于“{question}”，知识库中最相关的资料：" if data else f"关于“{question}”，知识库中最相关的资料如下：")
        for i, s in enumerate(sources[:3], start=1):
            lines.append(f"{i}. {_sentences(s['chunk'])}（来源：{s['title']}）")
    elif not data:
        return f"知识库中暂未检索到与“{question}”直接相关的资料。可以尝试换一种问法，例如询问 RMS、MDF、多峰比例、信号质量或论文发现。"
    if other:
        lines.append(f"结合当前监测上下文：{other}")
    lines.append("（当前未配置华为云大模型，以上为数据与资料的检索式整理；配置盘古后会给出完整解读。）")
    return "\n".join(lines)


# ---------------------------------------------------------------- API
class Message(BaseModel):
    role: str
    content: str


class ChatReq(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    history: list[Message] = Field(default_factory=list)
    context: Optional[str] = None
    topK: int = Field(4, ge=1, le=10)


class DocReq(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1)


app = FastAPI(title="MyoGuard Knowledge Service", version="1.1.0", docs_url="/internal/v1/docs", openapi_url="/internal/v1/openapi.json")
load_documents()


@app.get("/internal/v1/health")
def health():
    return {"status": "UP", "documents": len(index.docs), "chunks": len(index.chunks),
            "llm": "HUAWEI_LLM" if llm_available() else "NOT_CONFIGURED", "llmModel": LLM_MODEL or None}


@app.post("/internal/v1/knowledge/chat")
def chat(req: ChatReq):
    query = req.question if not req.history else req.question + " " + " ".join(m.content for m in req.history[-2:] if m.role == "user")
    sources = index.search(query, req.topK)
    generated_by = "RETRIEVAL_TEMPLATE"
    answer = None
    if llm_available():
        refs = "\n\n".join(f"[{i + 1}] {s['title']}\n{s['chunk']}" for i, s in enumerate(sources)) or "（无）"
        msgs = [{"role": "system", "content": SYSTEM_PROMPT}]
        msgs += [{"role": m.role, "content": m.content} for m in req.history[-6:] if m.role in ("user", "assistant")]
        user = f"【参考资料】\n{refs}\n\n"
        if req.context:
            user += f"【当前监测上下文】\n{req.context}\n\n"
        user += f"【问题】{req.question}\n请在回答中用 [编号] 标注引用的参考资料。"
        msgs.append({"role": "user", "content": user})
        try:
            answer = llm_chat(msgs)
            generated_by = "HUAWEI_LLM"
        except Exception as ex:  # noqa: BLE001
            log.warning("LLM call failed, fallback to template: %s", ex)
    if answer is None:
        answer = template_answer(req.question, sources, req.context)
    return {"answer": answer, "sources": sources, "generatedBy": generated_by, "disclaimer": DISCLAIMER}


@app.get("/internal/v1/knowledge/documents")
def documents():
    return [{"documentId": d["documentId"], "title": d["title"], "source": d.get("source", "UPLOAD"),
             "chars": len(d["content"]), "chunks": sum(1 for c in index.chunks if c["documentId"] == d["documentId"]),
             "createdAt": d.get("createdAt")} for d in index.docs.values()]


@app.post("/internal/v1/knowledge/documents")
def add_document(req: DocReq):
    d = {"documentId": "doc-" + uuid.uuid4().hex[:10], "title": req.title, "content": req.content, "source": "UPLOAD",
         "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S+08:00")}
    ups = json.loads(UPLOADS.read_text(encoding="utf-8")) if UPLOADS.exists() else []
    ups.append(d)
    UPLOADS.write_text(json.dumps(ups, ensure_ascii=False, indent=2), encoding="utf-8")
    load_documents()
    return {"documentId": d["documentId"], "title": d["title"], "chunks": sum(1 for c in index.chunks if c["documentId"] == d["documentId"])}


@app.delete("/internal/v1/knowledge/documents/{document_id}")
def delete_document(document_id: str):
    if document_id not in index.docs:
        raise HTTPException(404, {"code": 1004, "message": "document not found"})
    ups = json.loads(UPLOADS.read_text(encoding="utf-8")) if UPLOADS.exists() else []
    if any(d["documentId"] == document_id for d in ups):
        UPLOADS.write_text(json.dumps([d for d in ups if d["documentId"] != document_id], ensure_ascii=False, indent=2), encoding="utf-8")
    else:
        dis = set(json.loads(DISABLED.read_text(encoding="utf-8"))) if DISABLED.exists() else set()
        dis.add(document_id)
        DISABLED.write_text(json.dumps(sorted(dis)), encoding="utf-8")
    load_documents()
    return {"deleted": True, "documentId": document_id}


def _fmt_min(sec: Any) -> str:
    try:
        return f"{float(sec) / 60:.0f} 分钟"
    except (TypeError, ValueError):
        return "—"


def template_report(r: dict) -> str:
    parts = [f"本次监测持续约 {_fmt_min(r.get('durationSeconds'))}。"]
    if r.get("averageRisk") is not None:
        parts.append(f"平均风险评分 {r.get('averageRisk')}，最高 {r.get('maxRisk')}。")
    if r.get("averageFatigueProbability") is not None:
        parts.append(f"平均疲劳概率 {float(r['averageFatigueProbability']) * 100:.0f}%。")
    if r.get("fatigueStartSecond") is not None:
        parts.append(f"约第 {_fmt_min(r['fatigueStartSecond'])}起模型持续给出较高疲劳概率。")
    if r.get("highRiskDurationSeconds"):
        parts.append(f"高风险累计约 {_fmt_min(r['highRiskDurationSeconds'])}。")
    kf = r.get("keyFindings") or []
    if kf:
        parts.append("主要伴随异常指标：" + "；".join(map(str, kf)) + "。")
    iv = r.get("interventionSummary") or []
    if iv:
        parts.append(f"本次共执行 {len(iv)} 次干预。")
    parts.append("建议缩短连续坐姿时间，每 30–60 分钟起身活动 3–5 分钟，并关注左右腰肌负荷均衡。")
    return "".join(parts)


@app.post("/internal/v1/llm/report")
def llm_report(report: dict):
    if llm_available():
        try:
            text = llm_chat([
                {"role": "system", "content": SYSTEM_PROMPT + "现在请把结构化监测结果写成一段 150–250 字的中文健康管理报告，客观描述指标变化并给出生活方式建议。"},
                {"role": "user", "content": json.dumps(report, ensure_ascii=False)},
            ], max_tokens=600)
            return {"text": text, "generatedBy": "HUAWEI_LLM", "disclaimer": "本报告用于健康管理辅助，不作为临床诊断依据。"}
        except Exception as ex:  # noqa: BLE001
            log.warning("LLM report failed: %s", ex)
    return {"text": template_report(report), "generatedBy": "TEMPLATE", "disclaimer": "本报告用于健康管理辅助，不作为临床诊断依据。"}
