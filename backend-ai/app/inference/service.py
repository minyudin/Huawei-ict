"""Inference service: production-model management, prediction, explainability, evaluation."""
from __future__ import annotations

import json
import logging
import threading
import time

import numpy as np

from app.config import settings
from app.features.extract import public, window_features
from app.inference.adapters import ModelAdapter, create_adapter
from app.quality.sqi import window_quality
from app.training.trainer import load_registry, set_production

log = logging.getLogger("myoguard.ai")


class ModelNotLoaded(RuntimeError):
    pass


class InferenceService:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._adapters: dict[str, ModelAdapter] = {}
        self.production: str | None = None

    # ------------------------------------------------------------- registry
    def registry(self) -> list[dict]:
        reg = load_registry()
        for e in reg:
            e["production"] = e["version"] == self.production
        return reg

    def entry(self, version: str) -> dict | None:
        return next((e for e in load_registry() if e["version"] == version), None)

    def startup(self) -> None:
        reg = load_registry()
        versions = [e["version"] for e in reg]
        candidates = [next((e["version"] for e in reg if e.get("production")), None), settings.production_model,
                      "paper-multiview-v1", "simple-1dcnn-v1", "rf-baseline-v1", *versions]
        for v in dict.fromkeys(c for c in candidates if c and c in versions):
            try:
                self.load(v)
                return
            except Exception as ex:  # try the next candidate; /health reports modelLoaded=false if none loads
                log.warning("model %s not loaded: %s", v, ex)
        log.warning("no model could be loaded; run scripts/train_all.py")

    def load(self, version: str, model_path: str | None = None) -> ModelAdapter:
        e = self.entry(version)
        if e is None:
            raise KeyError(version)
        if model_path:
            e = {**e, "modelPath": model_path}
        with self._lock:
            adapter = create_adapter(e)
            self._adapters[version] = adapter
            self.production = version
            set_production(version, model_path)
        log.info("production model -> %s", version)
        return adapter

    def adapter(self, version: str | None = None) -> ModelAdapter:
        v = self.production if version in (None, "", "production") else version
        if v is None:
            raise ModelNotLoaded("no production model")
        if v not in self._adapters:
            e = self.entry(v)
            if e is None:
                raise KeyError(v)
            with self._lock:
                self._adapters[v] = create_adapter(e)
        return self._adapters[v]

    # ------------------------------------------------------------- predict
    def predict(self, channels: dict[str, list[float]], fs: int, model_version: str | None = "production",
                return_features: bool = True, return_explainability: bool = False, window_id: str | None = None) -> dict:
        t0 = time.perf_counter()
        ch = {c: np.asarray(v, dtype=np.float64) for c, v in channels.items() if v is not None and len(v)}
        if not ch:
            raise ValueError("no channel data")
        adapter = self.adapter(model_version)
        p = float(adapter.predict_proba([ch], fs)[0])
        feat = window_features(ch, fs)
        res = {
            "windowId": window_id,
            "label": "FATIGUE" if p >= 0.5 else "NORMAL",
            "fatigueProbability": round(p, 4),
            "confidence": round(max(p, 1 - p), 4),
            "modelVersion": adapter.version,
            "features": self._contract_features(feat) if return_features else None,
            "signalQuality": window_quality(ch, fs),
            "explainability": self.explain(adapter, ch, fs, p) if return_explainability else None,
        }
        res["latencyMs"] = int((time.perf_counter() - t0) * 1000)
        return res

    def predict_batch(self, windows: list[dict]) -> list[dict]:
        """Vectorised batch: one forward pass per (model, samplingRate) group.
        Each item: {channels, samplingRate, modelVersion, windowId, returnFeatures, returnExplainability}."""
        results: list[dict | None] = [None] * len(windows)
        groups: dict[tuple, list[int]] = {}
        for i, w in enumerate(windows):
            groups.setdefault((w.get("modelVersion") or "production", int(w["samplingRate"])), []).append(i)
        for (mv, fs), idx in groups.items():
            adapter = self.adapter(mv)
            chans = [{c: np.asarray(v, dtype=np.float64) for c, v in windows[i]["channels"].items() if v is not None and len(v)}
                     for i in idx]
            t0 = time.perf_counter()
            probs = []
            for b in range(0, len(chans), 64):
                probs.extend(float(p) for p in adapter.predict_proba(chans[b:b + 64], fs))
            per_ms = int((time.perf_counter() - t0) * 1000 / max(1, len(idx)))
            for k, i in enumerate(idx):
                w, ch, p = windows[i], chans[k], probs[k]
                feat = window_features(ch, fs)
                results[i] = {
                    "windowId": w.get("windowId"),
                    "label": "FATIGUE" if p >= 0.5 else "NORMAL",
                    "fatigueProbability": round(p, 4),
                    "confidence": round(max(p, 1 - p), 4),
                    "modelVersion": adapter.version,
                    "features": self._contract_features(feat) if w.get("returnFeatures", True) else None,
                    "signalQuality": window_quality(ch, fs),
                    "explainability": self.explain(adapter, ch, fs, p) if w.get("returnExplainability") else None,
                    "latencyMs": per_ms,
                }
        return results  # type: ignore[return-value]

    @staticmethod
    def _contract_features(feat: dict) -> dict:
        f = public(feat)
        keys = ["rms", "mav", "wl", "zc", "mdf", "mnf", "peakCount", "multiPeakRatio", "psa5to10",
                "rmsLeft", "rmsRight", "mdfLeft", "mdfRight", "symmetryIndex", "correlation"]
        out = {k: f[k] for k in keys}
        for k in ("rms", "mav", "wl", "rmsLeft", "rmsRight", "psa5to10"):
            out[k] = float(f"{out[k]:.6g}")
        for k in ("mdf", "mnf", "mdfLeft", "mdfRight"):
            out[k] = round(out[k], 2)
        for k in ("multiPeakRatio", "symmetryIndex", "correlation"):
            out[k] = round(out[k], 4)
        if "perChannel" in f:
            out["perChannel"] = {c: {k: (float(f"{v:.6g}") if k == "rms" else v) for k, v in m.items()}
                                 for c, m in f["perChannel"].items()}
        return out

    def explain(self, adapter: ModelAdapter, ch: dict, fs: int, p0: float, segments: int = 50) -> dict:
        """Occlusion saliency (model-agnostic, honest 'AI 关注区域'): drop of P(FATIGUE) when part of the
        window is replaced by its median.
        <= 2 channels : per-channel time saliency {channel: [segments]}
        >  2 channels : time saliency over all channels {"ALL": [segments]} plus channelImportance
                        (whole channel occluded) -> 50 + C forward passes instead of 50 * C."""
        n = min(len(v) for v in ch.values())
        edges = np.linspace(0, n, segments + 1).astype(int)

        def norm(drops):
            s = np.clip(p0 - np.asarray(drops), 0, None)
            return [round(float(v), 4) for v in (s / (s.max() + 1e-9))]

        out = {"viewWeights": adapter.view_weights(), "method": "occlusion"}
        if len(ch) <= 2:
            sal = {}
            for c in ch:
                masked = []
                for i in range(segments):
                    w = {k: v[:n].copy() for k, v in ch.items()}
                    w[c][edges[i]:edges[i + 1]] = np.median(w[c])
                    masked.append(w)
                sal[c] = norm(adapter.predict_proba(masked, fs))
            out["saliency"] = sal
            return out
        masked = []
        for i in range(segments):
            w = {k: v[:n].copy() for k, v in ch.items()}
            for k in w:
                w[k][edges[i]:edges[i + 1]] = np.median(w[k])
            masked.append(w)
        out["saliency"] = {"ALL": norm(adapter.predict_proba(masked, fs))}
        per_channel = []
        for c in ch:
            w = {k: v[:n].copy() for k, v in ch.items()}
            w[c][:] = np.median(w[c])
            per_channel.append(w)
        imp = norm(adapter.predict_proba(per_channel, fs))
        out["channelImportance"] = dict(zip(ch.keys(), imp))
        return out

    # ---------------------------------------------------------- evaluation
    def evaluation(self, version: str, folds: int = 5, use_smote: bool = True, force: bool = False) -> dict:
        path = settings.models_dir / f"{version}.evaluation.json"
        if path.exists() and not force:
            ev = json.loads(path.read_text(encoding="utf-8"))
            if ev.get("nFolds") == folds and ev.get("useSmote") == use_smote:
                ev["cached"] = True
                return ev
        e = self.entry(version)
        if e is None:
            raise KeyError(version)
        from app.training import dataset as dsmod
        from app.training.trainer import cross_validate
        ds = dsmod.load(e["datasetVersion"])
        ev = cross_validate(e["kind"], ds, folds=folds, use_smote=use_smote, epochs=min(int(e.get("epochs", 20)), 15), log=log.info)
        ev["modelVersion"] = version
        path.write_text(json.dumps(ev, ensure_ascii=False, indent=2), encoding="utf-8")
        ev["cached"] = False
        return ev

    def ablation(self, version: str) -> dict:
        path = settings.models_dir / f"{version}.ablation.json"
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
        codes = [f"A{a}+B{b}+C{c}" for a in (1, 2) for b in (1, 2) for c in (1, 2)]
        return {"modelVersion": version, "combinations": [{"code": c, "truePositive": None, "trueNegative": None,
                                                            "accuracy": None, "available": False} for c in codes]}


service = InferenceService()
