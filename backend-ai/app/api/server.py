"""FastAPI server: /internal/v1/* (contract section 23). Only Java calls this service."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import Any, Literal, Optional

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from app.config import settings
from app.features.extract import public, window_features
from app.inference.service import ModelNotLoaded, service
from app.preprocess.filters import apply_pipeline, paper_model_signals
from app.simulation.generator import registry as sim_registry
from app.training.dataset import list_datasets

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("myoguard.ai")
PREFIX = "/internal/v1"


class Base(BaseModel):
    model_config = ConfigDict(extra="ignore", protected_namespaces=())


class ChannelsReq(Base):
    samplingRate: int = Field(1000, ge=100, le=10000)
    channels: dict[str, list[float]]


class PreprocessReq(ChannelsReq):
    pipeline: Literal["STANDARD", "PAPER_MODEL", "LOW_FREQ"] = "STANDARD"
    config: dict[str, Any] = Field(default_factory=dict)


class PredictReq(ChannelsReq):
    sessionId: Optional[str] = None
    windowId: Optional[str] = None
    modelVersion: Optional[str] = "production"
    returnFeatures: bool = True
    returnExplainability: bool = False


class BatchReq(Base):
    windows: list[PredictReq]


class LoadReq(Base):
    version: str
    modelPath: Optional[str] = None


class EvaluateReq(Base):
    modelVersion: str = "production"
    datasetPath: Optional[str] = None
    folds: int = Field(5, ge=2, le=10)
    useSmote: bool = True
    force: bool = False


class SimulateReq(Base):
    profile: Literal["PROLONGED_SITTING", "RECOVERY", "NORMAL"] = "PROLONGED_SITTING"
    samplingRate: int = Field(1000, ge=250, le=4000)
    virtualStartSecond: float = 0.0
    durationMs: int = Field(250, ge=10, le=600000)
    timeScale: float = Field(1.0, gt=0, le=1000)
    seed: int = 42
    channels: Optional[list[str]] = None      # session channels; default = full patch CH1..CH12


def error(status: int, code: int, msg: str):
    raise HTTPException(status_code=status, detail={"code": code, "message": msg})


@asynccontextmanager
async def lifespan(app: FastAPI):
    service.startup()
    yield


app = FastAPI(title="MyoGuard AI Service", version="1.1.0", lifespan=lifespan,
              docs_url=f"{PREFIX}/docs", openapi_url=f"{PREFIX}/openapi.json")


@app.exception_handler(HTTPException)
async def http_exc(_, exc: HTTPException):
    detail = exc.detail if isinstance(exc.detail, dict) else {"code": 9001, "message": str(exc.detail)}
    return JSONResponse(status_code=exc.status_code, content=detail)


@app.get(f"{PREFIX}/health")
def health():
    return {"status": "UP", "modelLoaded": service.production is not None, "modelVersion": service.production}


@app.post(f"{PREFIX}/preprocess")
def preprocess(req: PreprocessReq):
    out = {}
    ica_info = None
    try:
        default_paper = req.pipeline == "PAPER_MODEL" and not ({"bandpassLow", "bandpassHigh", "notch"} & set(req.config))
        if default_paper and len(req.channels) >= 2:
            # same joint path the model uses: band-pass -> ICA artefact removal -> wavelet denoise (-> z-score)
            n = min(len(v) for v in req.channels.values())
            sig = {c: np.asarray(v[:n], dtype=np.float64) for c, v in req.channels.items()}
            cleaned = paper_model_signals(sig, req.samplingRate)
            ica_info = {"enabled": settings.pipeline.ica_enabled}
            for c, y in cleaned.items():
                if req.config.get("normalize", True):
                    y = (y - y.mean()) / (y.std() + 1e-9)
                out[c] = [float(f"{x:.6g}") for x in y]
        else:
            for c, v in req.channels.items():
                y = apply_pipeline(np.asarray(v, dtype=np.float64), req.samplingRate, req.pipeline, req.config)
                out[c] = [float(f"{x:.6g}") for x in y]
    except ValueError as ex:
        error(400, 5002, str(ex))
    n = min((len(v) for v in req.channels.values()), default=0)
    meta = {"sampleCount": n, "pipeline": req.pipeline}
    if ica_info is not None:
        meta["ica"] = ica_info
    return {"channels": out, "metadata": meta}


@app.post(f"{PREFIX}/features")
def features(req: ChannelsReq):
    if not req.channels:
        error(400, 5003, "channel missing")
    f = window_features({c: np.asarray(v, dtype=np.float64) for c, v in req.channels.items()}, req.samplingRate)
    per = f.pop("_per")
    f = public(f)
    band = {}
    for c, d in per.items():
        fr, p = d["_f"], d["_p"]
        band[c] = {name: float(np.trapz(p[(fr >= lo) & (fr < hi)], fr[(fr >= lo) & (fr < hi)])) if ((fr >= lo) & (fr < hi)).sum() > 1 else 0.0
                   for name, (lo, hi) in {"20-50": (20, 50), "50-100": (50, 100), "100-200": (100, 200), "200-450": (200, 450)}.items()}
    return {
        "timeDomain": {"rms": f["rms"], "mav": f["mav"], "waveformLength": f["wl"], "zeroCrossing": f["zc"],
                       "peakCount": f["peakCount"], "multiPeakRatio": f["multiPeakRatio"]},
        "frequencyDomain": {"mdf": f["mdf"], "mnf": f["mnf"], "psa5to10": f["psa5to10"], "bandPower": band},
        "timeFrequency": {"pseudoImageShape": {"view1TimeDomain": [settings.layout.count, 6, 1],
                                               "view2FrequencyDomain": [settings.layout.count, 10, 10],
                                               "view3Wavelet": [settings.layout.count, 4, 1]}},
        "bilateral": {"symmetryIndex": f["symmetryIndex"], "correlation": f["correlation"]},
        "perChannel": {c: {"rms": d["rms"], "mdf": d["mdf"], "mnf": d["mnf"], "peakCount": d["peakCount"],
                           "multiPeakRatio": d["multiPeakRatio"], "psa5to10": d["psa5to10"]} for c, d in per.items()},
    }


def _predict(req: PredictReq) -> dict:
    if not req.channels or all(len(v) == 0 for v in req.channels.values()):
        error(400, 5003, "channel missing")
    if min(len(v) for v in req.channels.values()) < req.samplingRate * 0.5:
        error(400, 5001, "window shorter than 0.5 s")
    try:
        return service.predict(req.channels, req.samplingRate, req.modelVersion, req.returnFeatures,
                               req.returnExplainability, req.windowId)
    except ModelNotLoaded as ex:
        error(503, 6002, str(ex))
    except KeyError as ex:
        error(404, 6004, f"model not found: {ex}")
    except Exception as ex:  # noqa: BLE001
        log.exception("inference failed")
        error(500, 6003, f"inference failed: {ex}")


@app.post(f"{PREFIX}/predict")
def predict(req: PredictReq):
    return _predict(req)


@app.post(f"{PREFIX}/predict/batch")
def predict_batch(req: BatchReq):
    items = []
    for w in req.windows:
        if not w.channels or all(len(v) == 0 for v in w.channels.values()):
            error(400, 5003, f"channel missing in window {w.windowId}")
        if min(len(v) for v in w.channels.values()) < w.samplingRate * 0.5:
            error(400, 5001, f"window {w.windowId} shorter than 0.5 s")
        items.append(w.model_dump())
    try:
        return {"results": service.predict_batch(items)}
    except ModelNotLoaded as ex:
        error(503, 6002, str(ex))
    except KeyError as ex:
        error(404, 6004, f"model not found: {ex}")
    except Exception as ex:  # noqa: BLE001
        log.exception("batch inference failed")
        error(500, 6003, f"batch inference failed: {ex}")


@app.get(f"{PREFIX}/models")
def models():
    return service.registry()


@app.get(f"{PREFIX}/models/current")
def model_current():
    if service.production is None:
        error(503, 6002, "no production model loaded")
    return _model_info(service.production)


def _model_info(version: str) -> dict:
    e = next((m for m in service.registry() if m["version"] == version), None)
    if e is None:
        error(404, 6004, f"model not found: {version}")
    info = {k: v for k, v in e.items() if k not in ("scalerPath", "headPath")}
    n_ch = settings.layout.count
    if e["architecture"] == "MULTI_VIEW_BRANCH_SA":
        c = int(e.get("inputChannels") or (1 if e.get("mode") == "PAPER_STRICT" else n_ch))
        info["input"] = {"view1TimeDomain": [c, 6, 1], "view2FrequencyDomain": [c, 10, 10], "view3Wavelet": [c, 4, 1]}
        info["samplingRate"] = int(e.get("samplingRate") or (2000 if e.get("mode") == "PAPER_STRICT" else 1000))
        info["mode"] = e.get("mode", "STANDARD")
        info["channelLayout"] = {"channels": list(settings.layout.channels), "left": list(settings.layout.left),
                                 "right": list(settings.layout.right)}
    elif e["architecture"] == "SIMPLE_1D_CNN":
        info["input"] = {"raw": [int(e.get("inputChannels") or n_ch), 500]}
    else:
        info["input"] = {"handcrafted": [15]}
    if e["architecture"] == "MULTI_VIEW_BRANCH_SA":
        info["branchOutput"] = [192, 1, 1]
        try:
            info["viewWeights"] = service.adapter(version).view_weights()
        except Exception:  # noqa: BLE001
            pass
    return info


@app.get(f"{PREFIX}/models/{{version}}")
def model_info(version: str):
    return _model_info(version)


@app.post(f"{PREFIX}/models/load")
def model_load(req: LoadReq):
    try:
        service.load(req.version, req.modelPath)
    except KeyError:
        error(404, 6004, f"model not found: {req.version}")
    except Exception as ex:  # noqa: BLE001
        error(500, 6002, f"load failed: {ex}")
    return {"loaded": True, "version": req.version}


@app.get(f"{PREFIX}/models/{{version}}/ablation")
def model_ablation(version: str):
    return service.ablation(version)


@app.post(f"{PREFIX}/evaluate")
def evaluate(req: EvaluateReq):
    v = service.production if req.modelVersion in ("production", "") else req.modelVersion
    try:
        return service.evaluation(v, req.folds, req.useSmote, req.force)
    except KeyError:
        error(404, 6004, f"model not found: {v}")


@app.get(f"{PREFIX}/datasets")
def datasets():
    return list_datasets()


@app.post(f"{PREFIX}/simulate")
def simulate(req: SimulateReq):
    chans, vend, stage = sim_registry.chunk(req.profile, req.seed, req.samplingRate, req.virtualStartSecond,
                                            req.durationMs, req.timeScale, req.channels)
    return {"channels": {c: [float(f"{x:.6g}") for x in v] for c, v in chans.items()},
            "virtualEndSecond": round(vend, 4), "groundTruthStage": stage}
