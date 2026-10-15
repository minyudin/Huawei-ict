"""MyoGuard backend end-to-end smoke test (Java :8080 + backend-ai :8000 + knowledge :8001).

usage: backend-ai\\.venv\\Scripts\\python.exe deploy\\scripts\\e2e_smoke.py [--sim-seconds 45] [--time-scale 50]
Exercises the whole chain through the Java public API only (as the frontend would).
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
import traceback
from collections import Counter

import httpx
import websockets

BASE = "http://localhost:8080/api/v1"
WS = "ws://localhost:8080/ws"
results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> bool:
    results.append((name, ok, detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {name} {detail}", flush=True)
    return ok


class Api:
    def __init__(self, token: str | None = None):
        self.c = httpx.Client(base_url=BASE, timeout=200)
        self.token = token

    def req(self, method: str, path: str, expect_ok: bool = True, **kw):
        h = kw.pop("headers", {})
        if self.token:
            h["Authorization"] = f"Bearer {self.token}"
        r = self.c.request(method, path, headers=h, **kw)
        try:
            body = r.json()
        except Exception:  # noqa: BLE001
            raise RuntimeError(f"{method} {path}: HTTP {r.status_code} non-JSON {r.text[:200]}")
        if expect_ok and body.get("code") != 0:
            raise RuntimeError(f"{method} {path}: {body.get('code')} {body.get('message')}")
        return body.get("data") if expect_ok else body

    def get(self, p, **kw):
        return self.req("GET", p, **kw)

    def post(self, p, **kw):
        return self.req("POST", p, **kw)


def step(name):
    def deco(fn):
        def run(*a, **kw):
            try:
                return fn(*a, **kw)
            except Exception as ex:  # noqa: BLE001
                check(name, False, f"EXCEPTION {ex}")
                traceback.print_exc(limit=1)
                return None
        return run
    return deco


async def listen(session_id: str, token: str, seconds: float, counter: Counter, samples: dict, stop_types=None):
    url = f"{WS}/session/{session_id}?token={token}"
    end = time.time() + seconds
    async with websockets.connect(url, max_size=2 ** 24) as ws:
        while time.time() < end:
            try:
                raw = await asyncio.wait_for(ws.recv(), timeout=max(0.1, end - time.time()))
            except asyncio.TimeoutError:
                break
            msgs = json.loads(raw)
            for m in msgs if isinstance(msgs, list) else [msgs]:
                t = m.get("type")
                counter[t] += 1
                samples.setdefault(t, m)
                samples[f"last:{t}"] = m
                if stop_types and t in stop_types:
                    return


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sim-seconds", type=float, default=45)
    ap.add_argument("--time-scale", type=float, default=50)
    a = ap.parse_args()

    anon = Api()
    # ---------------------------------------------------------------- system
    h = anon.get("/system/health")
    check("system/health all UP", all(v == "UP" for k, v in h.items() if k in ("java", "mysql", "redis", "pythonAi", "knowledge")), json.dumps(h))

    # ---------------------------------------------------------------- auth
    tok = anon.post("/auth/login", json={"username": "demo", "password": "demo123"})
    check("login demo", bool(tok and tok.get("token")), f"role={tok['user']['role']}")
    demo = Api(tok["token"])
    uid = tok["user"]["userId"]
    check("userId is string", isinstance(uid, str), uid)
    me = demo.get("/auth/me")
    check("auth/me", me.get("username") == "demo")
    bad = anon.req("POST", "/auth/login", expect_ok=False, json={"username": "demo", "password": "x"})
    check("wrong password rejected", bad.get("code") == 2002, str(bad.get("code")))
    noauth = anon.req("GET", "/sessions", expect_ok=False)
    check("no token -> 1002", noauth.get("code") == 1002, str(noauth.get("code")))
    adm = Api(anon.post("/auth/login", json={"username": "admin", "password": "admin123"})["token"])
    res = Api(anon.post("/auth/login", json={"username": "researcher", "password": "research123"})["token"])

    # ---------------------------------------------------------------- user / profile
    step("user profile")(lambda: check("user profile + health profile", bool(demo.get(f"/users/{uid}")) and demo.get(f"/users/{uid}/health-profile") is not None))()

    # ---------------------------------------------------------------- device
    devs = demo.get("/devices", params={"page": 1, "pageSize": 20})
    recs = devs["records"] if isinstance(devs, dict) else devs
    check("device list", len(recs) >= 1, f"{len(recs)} device(s)")
    dev_id = recs[0]["deviceId"]
    hb = anon.post(f"/devices/{dev_id}/heartbeat", headers={"X-Device-Secret": "demo-device-secret"},
                   json={"timestamp": int(time.time() * 1000), "battery": 88, "signal": -50, "firmwareVersion": "0.1.0"})
    check("device heartbeat (X-Device-Secret)", hb.get("status") == "ONLINE", json.dumps(hb))
    st = demo.get(f"/devices/{dev_id}/status")
    check("device status from Redis", st.get("status") == "ONLINE", json.dumps(st))
    bad_hb = anon.req("POST", f"/devices/{dev_id}/heartbeat", expect_ok=False, headers={"X-Device-Secret": "wrong"}, json={"timestamp": 1})
    check("wrong device secret rejected", bad_hb.get("code") != 0, str(bad_hb.get("code")))

    # ---------------------------------------------------------------- simulated session + realtime chain
    s = demo.post("/sessions", json={"userId": uid, "deviceId": dev_id, "protocol": "PROLONGED_SITTING", "samplingRate": 1000,
                                     "channels": ["LEFT", "RIGHT"], "sourceType": "SIMULATION", "remarks": "e2e smoke"})
    sid = s["sessionId"]
    check("create session", s.get("status") == "CREATED", sid)
    started = demo.post(f"/sessions/{sid}/start")
    check("start session", started.get("status") == "RUNNING")
    sim = demo.post(f"/sessions/{sid}/simulation", json={"profile": "PROLONGED_SITTING", "timeScale": a.time_scale, "startSecond": 1500, "seed": 42})
    check("start simulation", bool(sim.get("running")), json.dumps(sim))

    counter, samples = Counter(), {}
    t0 = time.time()
    try:
        asyncio.run(listen(sid, tok["token"], a.sim_seconds, counter, samples))
    except Exception as ex:  # noqa: BLE001
        check("websocket connect", False, str(ex))
    print(f"   WS messages in {time.time() - t0:.0f}s: {dict(counter)}")
    for t in ("EMG_FRAME", "AI_RESULT", "FEATURE_UPDATE", "RISK_UPDATE", "SIGNAL_QUALITY"):
        check(f"WS {t}", counter[t] > 0, f"n={counter[t]}")
    if "AI_RESULT" in samples:
        print("   sample AI_RESULT:", json.dumps(samples["last:AI_RESULT"], ensure_ascii=False)[:300])
    if "RISK_UPDATE" in samples:
        print("   last RISK_UPDATE:", json.dumps(samples["last:RISK_UPDATE"], ensure_ascii=False)[:300])
    if counter["ALERT"]:
        print("   ALERT:", json.dumps(samples["ALERT"], ensure_ascii=False)[:300])

    rt = demo.get(f"/sessions/{sid}/realtime")
    check("realtime state", rt.get("fatigueProbability") is not None and rt.get("riskScore") is not None,
          f"elapsed={rt.get('elapsedSeconds')} P={rt.get('fatigueProbability')} risk={rt.get('riskScore')} {rt.get('riskLevel')} sqi={rt.get('signalQuality')}")
    al = demo.get(f"/sessions/{sid}/analysis/latest")
    check("analysis latest", bool(al) and al.get("label") in ("NORMAL", "FATIGUE"), f"{al.get('label')} {al.get('modelVersion')}")
    ap_ = demo.get(f"/sessions/{sid}/analysis", params={"page": 1, "pageSize": 500})
    check("analysis page (pageSize 500)", ap_.get("total", 0) > 0 and "pages" in ap_, f"total={ap_.get('total')}")
    sq = demo.get(f"/sessions/{sid}/signal-quality/latest")
    check("signal-quality latest", sq and sq.get("sqi") is not None, f"sqi={sq.get('sqi')} {sq.get('level')}")
    sqt = demo.get(f"/sessions/{sid}/signal-quality/timeline")
    check("signal-quality timeline", len((sqt or {}).get("points", sqt or [])) > 0)
    rl = demo.get(f"/sessions/{sid}/risk/latest")
    check("risk latest + factors", rl and len(rl.get("factors", [])) >= 3, json.dumps(rl, ensure_ascii=False)[:250])
    rtl = demo.get(f"/sessions/{sid}/risk/timeline")
    check("risk timeline", len((rtl or {}).get("points", [])) > 0)
    ft = demo.get(f"/sessions/{sid}/fatigue-timeline")
    stages = Counter(p.get("stage") for p in (ft or {}).get("points", []))
    check("fatigue timeline", sum(stages.values()) > 0, json.dumps(stages))
    ev = demo.get(f"/sessions/{sid}/risk-events")
    print(f"   risk events: {len(ev or [])}")

    # emg chunk through the device ingest endpoint
    chunk = anon.post("/emg/chunks", headers={"X-Device-Secret": "demo-device-secret"}, json={
        "sessionId": sid, "deviceId": dev_id, "samplingRate": 1000, "timestamp": int(time.time() * 1000), "sequence": 999999,
        "channels": {"LEFT": [0.001] * 250, "RIGHT": [0.001] * 250}})
    check("emg/chunks device upload", bool(chunk.get("accepted")), json.dumps(chunk))

    # ---------------------------------------------------------------- intervention
    manual = adm.post(f"/sessions/{sid}/interventions", json={"type": "STAND_AND_STRETCH", "title": "建议起身活动", "content": "站立活动 3 分钟", "durationMinutes": 3})
    check("manual intervention (admin)", bool(manual and manual.get("interventionId")))
    denied = demo.req("POST", f"/sessions/{sid}/interventions", expect_ok=False, json={"type": "STAND_AND_STRETCH", "title": "x", "content": "x"})
    check("manual intervention denied for USER", denied.get("code") == 1003)
    ivs = demo.get(f"/sessions/{sid}/interventions") or []
    auto = [i for i in ivs if i.get("status") == "SUGGESTED"]
    check("auto interventions from risk engine", len(auto) >= 1, f"{len(auto)} suggested of {len(ivs)}")
    check("no alert spam (one open auto suggestion per 600 virtual s)", counter["ALERT"] <= 3, f"alerts={counter['ALERT']} suggested={len(auto)}")
    ivid = (auto[0] if auto else manual)["interventionId"]
    demo.post(f"/interventions/{ivid}/start")
    time.sleep(4)
    demo.post(f"/interventions/{ivid}/complete")
    time.sleep(6)
    cmp_ = demo.get(f"/interventions/{ivid}/comparison")
    check("intervention start/complete/comparison", cmp_ is not None and "before" in cmp_, json.dumps(cmp_, ensure_ascii=False)[:250])
    check("interventions list", len(demo.get(f"/sessions/{sid}/interventions") or []) >= 1)

    # ---------------------------------------------------------------- pause / resume / finish
    demo.post(f"/sessions/{sid}/pause")
    check("pause", demo.get(f"/sessions/{sid}").get("status") == "PAUSED")
    demo.post(f"/sessions/{sid}/resume")
    time.sleep(3)
    fin = demo.post(f"/sessions/{sid}/finish")
    detail = demo.get(f"/sessions/{sid}")
    check("finish session", detail.get("status") == "FINISHED", f"duration={detail.get('durationSeconds')} risk={detail.get('latestRiskScore')}")
    meta = demo.get(f"/sessions/{sid}/emg/metadata")
    check("raw signal stored (.npy)", meta and meta.get("sampleCount", 0) > 0, json.dumps(meta, ensure_ascii=False)[:250])
    seg = demo.get(f"/sessions/{sid}/emg/segment", params={"startMs": 0, "durationMs": 5000, "downsample": 4})
    check("emg segment read", seg and len(seg.get("channels", {}).get("LEFT", [])) > 0, f"n={len(seg.get('channels', {}).get('LEFT', []))}")
    summ = demo.get(f"/sessions/{sid}/analysis/summary")
    check("analysis summary", summ is not None, json.dumps(summ, ensure_ascii=False)[:250])

    # ---------------------------------------------------------------- report
    rep = demo.get(f"/sessions/{sid}/report")
    check("session report", rep is not None and "keyFindings" in rep, json.dumps(rep, ensure_ascii=False)[:300])
    air = demo.post(f"/sessions/{sid}/report/ai-generate")
    check("AI report", bool(air and air.get("text")), f"{air.get('generatedBy')}: {air.get('text', '')[:120]}")
    day = demo.get("/reports/daily", params={"userId": uid, "date": time.strftime("%Y-%m-%d")})
    check("daily report", day is not None and day.get("sessionCount", 0) >= 1, json.dumps(day, ensure_ascii=False)[:200])
    tr = demo.get("/reports/trend", params={"userId": uid, "range": "7d"})
    check("trend 7d", tr is not None and len(tr.get("points", [])) >= 1)

    # ---------------------------------------------------------------- baseline
    check("daily report counts are numbers", isinstance(day.get("highRiskEvents"), (int, float)) and isinstance(day.get("sessionCount"), (int, float)),
          f"highRiskEvents={day.get('highRiskEvents')!r}")
    # a short NORMAL-profile session supplies the normal windows a personal baseline is built from
    ns = demo.post("/sessions", json={"userId": uid, "deviceId": dev_id, "protocol": "PROLONGED_SITTING", "samplingRate": 1000,
                                      "channels": ["LEFT", "RIGHT"], "sourceType": "SIMULATION", "remarks": "baseline calibration"})
    nsid = ns["sessionId"]
    demo.post(f"/sessions/{nsid}/start")
    demo.post(f"/sessions/{nsid}/simulation", json={"profile": "NORMAL", "timeScale": 1, "startSecond": 0, "seed": 7})
    time.sleep(14)
    demo.post(f"/sessions/{nsid}/finish")
    nsum = demo.get(f"/sessions/{nsid}/analysis/summary")
    check("calibration session (NORMAL profile)", nsum is not None, f"avgP={nsum.get('averageFatigueProbability')}")
    bl = demo.post(f"/users/{uid}/baseline/build", json={"sessionIds": [nsid], "strategy": "AVERAGE_NORMAL_WINDOWS"})
    check("baseline build", bl is not None and bl.get("metrics"), json.dumps(bl, ensure_ascii=False)[:250])
    check("baseline get", demo.get(f"/users/{uid}/baseline") is not None)
    bc = demo.get(f"/sessions/{sid}/baseline-comparison")
    check("baseline comparison", bc is not None, json.dumps(bc, ensure_ascii=False)[:200])

    # ---------------------------------------------------------------- replay
    rp = demo.post(f"/sessions/{sid}/replay", json={"speed": 20, "startSecond": 0})
    check("replay create", rp and rp.get("status") == "RUNNING", json.dumps(rp))
    c2, s2 = Counter(), {}
    try:
        asyncio.run(listen(sid, tok["token"], 6, c2, s2))
    except Exception as ex:  # noqa: BLE001
        print("   replay ws error", ex)
    check("WS REPLAY_FRAME", c2["REPLAY_FRAME"] > 0, f"n={c2['REPLAY_FRAME']}")
    rp1 = demo.post(f"/sessions/{sid}/replay", json={"speed": 1, "startSecond": 0})
    rid = rp1["replayId"]
    p = demo.post(f"/replays/{rid}/pause")
    r = demo.post(f"/replays/{rid}/resume")
    sp = demo.req("PUT", f"/replays/{rid}/speed", json={"speed": 5})
    sk = demo.post(f"/replays/{rid}/seek", json={"second": 20})
    sg = demo.get(f"/replays/{rid}")
    st_ = demo.post(f"/replays/{rid}/stop")
    check("replay controls pause/resume/speed/seek/stop",
          (p or {}).get("status") == "PAUSED" and (r or {}).get("status") == "RUNNING" and (sp or {}).get("speed") == 5
          and (sg or {}).get("positionSecond", 0) >= 20 and (st_ or {}).get("status") in ("STOPPED", "FINISHED"),
          f"{(p or {}).get('status')}/{(r or {}).get('status')}/speed={(sp or {}).get('speed')}/pos={(sg or {}).get('positionSecond')}/{(st_ or {}).get('status')}")

    # ---------------------------------------------------------------- knowledge
    kc = demo.post("/knowledge/chat", json={"conversationId": None, "question": "MDF 为什么会随着疲劳下降？", "sessionId": sid, "includeSessionContext": True})
    check("knowledge chat", kc and kc.get("answer") and len(kc.get("sources", [])) > 0, f"conv={kc.get('conversationId')} src={[x.get('documentId') for x in kc.get('sources', [])]}")
    kc2 = demo.post("/knowledge/chat", json={"conversationId": kc["conversationId"], "question": "那多峰比例呢？"})
    check("knowledge follow-up in conversation", kc2.get("conversationId") == kc["conversationId"])
    convs = demo.get("/knowledge/conversations")
    check("conversations list", convs is not None)
    conv = demo.get(f"/knowledge/conversations/{kc['conversationId']}")
    check("conversation detail messages", len(conv.get("messages", [])) >= 4, f"n={len(conv.get('messages', []))}")
    docs = adm.get("/knowledge/documents")
    check("knowledge documents (admin)", len(docs or []) >= 5, f"n={len(docs or [])}")

    # ---------------------------------------------------------------- research / models
    ov = res.get("/research/overview")
    check("research overview", ov is not None, json.dumps(ov, ensure_ascii=False)[:200])
    ds = res.get("/research/datasets")
    check("datasets", len(ds or []) >= 1, json.dumps(ds, ensure_ascii=False)[:200])
    exp = res.post("/research/experiments", json={"name": "Prolonged Sitting Study 01", "protocol": "PROLONGED_SITTING", "description": "e2e", "datasetVersion": "sim-sitting-v1"})
    check("experiment create", bool(exp and exp.get("experimentId")))
    feats = res.get(f"/research/sessions/{sid}/features")
    check("research features", len(feats or []) > 0, f"n={len(feats or [])}")
    models = res.get("/models", params={"page": 1, "pageSize": 20})
    mrecs = models["records"] if isinstance(models, dict) else models
    check("model list", len(mrecs) >= 1, str([(m['version'], m.get('production')) for m in mrecs]))
    mid = mrecs[0]["modelId"]
    evr = res.post(f"/research/models/{mid}/evaluate", json={"folds": 5, "useSmote": True})
    check("model evaluate (cached)", evr and evr.get("accuracy") is not None, f"acc={evr.get('accuracy')} cm={evr.get('confusionMatrix')}")
    abl = res.get(f"/research/models/{mid}/ablation")
    check("ablation passthrough", abl is not None and len(abl.get("combinations", [])) == 8)
    cmpm = res.post("/models/compare", json={"modelIds": [m["modelId"] for m in mrecs]})
    check("model compare", cmpm is not None and len(cmpm) >= 1)
    prod = adm.post(f"/models/{mid}/production")
    check("set production", prod is not None)
    subj = res.post("/subjects", json={"subjectCode": f"S{int(time.time()) % 10000}", "gender": "MALE", "age": 22, "heightCm": 175, "weightKg": 65, "groupName": "healthy"})
    check("subject create", bool(subj and subj.get("subjectId")))

    # ---------------------------------------------------------------- dashboard
    dsum = demo.get("/dashboard/summary")
    check("dashboard summary", dsum is not None, json.dumps(dsum, ensure_ascii=False)[:250])
    sl = demo.get("/sessions", params={"page": 1, "pageSize": 20, "userId": uid})
    check("session list page", sl.get("total", 0) >= 1)

    failed = [r for r in results if not r[1]]
    print(f"\n==== {len(results) - len(failed)}/{len(results)} passed ====")
    for n, _, d in failed:
        print(f"  FAIL {n}: {d}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
