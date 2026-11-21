"""Training datasets: subjects x windows -> pseudo-images, raw windows, handcrafted features.

Two sources share ONE windowing / featurisation path, so SIMULATED and REAL datasets have identical
formats and every model trains on either without code changes:

* build()                 : SIMULATED prolonged-sitting dataset from app.simulation.generator
* build_from_recordings() : REAL recordings listed in a manifest CSV (CSV / NPY / NPZ files, or
                            session directories written by backend-java: raw_LEFT.npy + raw_RIGHT.npy
                            + metadata.json)

Manifest CSV columns (header required; one row per recording):
  subject             required  subject code; folds are grouped by it (no subject leakage)
  path                required  file or session directory (relative paths resolve against the manifest)
  format              optional  CSV | NPY | NPZ | SESSION (inferred from extension / directory)
  samplingRate        optional  Hz; required for CSV/NPY/NPZ unless the file carries it (SESSION: metadata.json)
  unit                optional  mV (default) | uV | V
  label               optional  NORMAL | FATIGUE for the whole recording
  fatigueOnsetSecond  optional  windows whose centre >= onset are FATIGUE, earlier ones NORMAL
  startSecond / endSecond optional crop
Exactly one of label / fatigueOnsetSecond must be given per row.
"""
from __future__ import annotations

import csv
import json
import time
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from math import gcd
from pathlib import Path
from typing import Callable

import numpy as np
from scipy import signal as sps

from app.config import settings
from app.features.extract import (MODE_STANDARD, MODE_STRICT, STRICT_SAMPLING_RATE, feature_version, handcrafted_vector,
                                  pseudo_images, window_features)
from app.preprocess.channels import canonical_sources, normalise_keys, source_signals
from app.preprocess.filters import apply_pipeline
from app.quality.sqi import window_quality
from app.simulation.generator import generate, label_for, new_stream

FS = 1000              # STANDARD datasets; PAPER_STRICT datasets use STRICT_SAMPLING_RATE (2 kHz)
DURATION_S = 4000
WINDOW_S = 2.0
RAW_FS = 250           # the 1D CNN baseline sees the window decimated to 250 Hz


def mode_fs(mode: str) -> int:
    return STRICT_SAMPLING_RATE if mode == MODE_STRICT else FS
ARRAY_KEYS = ("v1", "v2", "v3", "raw", "hand", "y", "t")
UNIT_SCALE = {"MV": 1.0, "UV": 1e-3, "V": 1e3}


@dataclass
class Dataset:
    v1: np.ndarray
    v2: np.ndarray
    v3: np.ndarray
    raw: np.ndarray
    hand: np.ndarray
    y: np.ndarray
    subject: np.ndarray
    t: np.ndarray
    meta: dict


def raw_view(channels: dict, fs: int) -> np.ndarray:
    """Input of the 1D CNN baseline: canonical CH1..CH12 layout, STANDARD-filtered, decimated to 250 Hz, uV.
    Each distinct source (recorded channel or side fill) is filtered once."""
    ch = normalise_keys(channels)
    src = canonical_sources(ch)
    sig = source_signals(ch, src.values())
    decim = max(1, int(round(fs / RAW_FS)))
    cache = {}
    for key, x in sig.items():
        y = apply_pipeline(x, fs, "STANDARD")
        y = sps.decimate(y, decim, zero_phase=True) if decim > 1 else y
        cache[key] = y * 1000.0     # mV -> uV scale for numerics
    out = [cache[src[c]] for c in settings.layout.channels]
    n = min(len(o) for o in out)
    return np.stack([o[:n] for o in out]).astype(np.float32)


def window_rows(ch: dict[str, np.ndarray], fs: int, starts: list[float], label_fn: Callable[[float], int],
                min_sqi: float | None = None, mode: str = MODE_STANDARD) -> tuple[dict, int]:
    """Shared featurisation: one row per 2 s window starting at each time in `starts` (seconds).
    Windows below `min_sqi` are dropped (same gate the live system uses for risk)."""
    w = int(WINDOW_S * fs)
    rows = {k: [] for k in ARRAY_KEYS}
    dropped = 0
    n_total = min(len(v) for v in ch.values())
    for t in starts:
        s = int(round(t * fs))
        if s + w > n_total:
            break
        win = {c: v[s:s + w] for c, v in ch.items()}
        if min_sqi is not None and window_quality(win, fs)["sqi"] < min_sqi:
            dropped += 1
            continue
        v1, v2, v3 = pseudo_images(win, fs, mode)
        rows["v1"].append(v1); rows["v2"].append(v2); rows["v3"].append(v3)
        rows["raw"].append(raw_view(win, fs))
        rows["hand"].append(handcrafted_vector(window_features(win, fs)))
        rows["y"].append(int(label_fn(t + WINDOW_S / 2)))
        rows["t"].append(float(t))
    return rows, dropped


def _stack(rows: dict) -> dict:
    return {k: np.stack(v) if v else np.empty((0,)) for k, v in rows.items()}


def _save(path: Path, parts: list[dict], meta: dict, mode: str = MODE_STANDARD) -> Path:
    parts = [p for p in parts if len(p["y"])]
    if not parts:
        raise ValueError("dataset is empty: no usable windows")
    data = {k: np.concatenate([p[k] for p in parts]) for k in ARRAY_KEYS}
    data["subject"] = np.concatenate([np.full(len(p["y"]), i) for i, p in enumerate(parts)])
    path.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(path / "data.npz", **data)
    meta.update({
        "path": str(path),
        "windows": int(len(data["y"])),
        "labelDistribution": {"NORMAL": int((data["y"] == 0).sum()), "FATIGUE": int((data["y"] == 1).sum())},
        "samplingRate": mode_fs(mode),
        "windowSeconds": WINDOW_S,
        "mode": mode,
        "channels": list(settings.layout.channels),
        "channelLayout": {"left": list(settings.layout.left), "right": list(settings.layout.right)},
        "featureVersion": feature_version(mode),
        "views": {"v1": list(data["v1"].shape[1:]), "v2": list(data["v2"].shape[1:]),
                  "v3": list(data["v3"].shape[1:]), "raw": list(data["raw"].shape[1:])},
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
    })
    (path / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


# =================================================================== SIMULATED
def _subject_windows(args) -> dict:
    seed, step_s, mode = args
    fs = mode_fs(mode)
    st = new_stream(seed, "PROLONGED_SITTING", fs, 0.0)
    ch, _ = generate(st, DURATION_S * fs, 1.0)
    rng = np.random.default_rng(seed)
    starts, t = [], 5.0
    while t + WINDOW_S < DURATION_S:
        starts.append(t)
        t += step_s * rng.uniform(0.8, 1.2)
    rows, _ = window_rows(ch, fs, starts, lambda tc: label_for(tc, st.params), mode=mode)
    out = _stack(rows)
    out.update(seed=seed, onset=st.params.onset, threshold=st.params.threshold)
    return out


def build(n_subjects: int = 16, step_s: float = 8.0, version: str = "sim-sitting-v1", workers: int = 12,
          mode: str = MODE_STANDARD) -> Path:
    """SIMULATED dataset. mode=PAPER_STRICT generates at 2 kHz and stores the paper-only views."""
    t0 = time.time()
    seeds = list(range(101, 101 + n_subjects))
    import os
    with ProcessPoolExecutor(max_workers=max(1, min(workers, os.cpu_count() or 1, n_subjects))) as ex:
        parts = list(ex.map(_subject_windows, [(s, step_s, mode) for s in seeds]))
    meta = {
        "datasetVersion": version,
        "dataSource": "SIMULATED",
        "subjects": n_subjects,
        "durationSecondsPerSubject": DURATION_S,
        "protocol": "PROLONGED_SITTING",
        "labelRule": "FATIGUE if window centre >= subject fatigue-accumulation onset (1400-1800 s)",
        "subjectsDetail": [{"index": i, "seed": p["seed"], "onset": round(float(p["onset"]), 1),
                            "threshold": round(float(p["threshold"]), 1), "windows": int(len(p["y"]))} for i, p in enumerate(parts)],
    }
    path = _save(settings.datasets_dir / version, parts, meta, mode)
    meta["buildSeconds"] = round(time.time() - t0, 1)
    (path / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


# =================================================================== REAL recordings
def _to_mv(x: np.ndarray, unit: str) -> np.ndarray:
    u = (unit or "mV").strip().upper().replace("µ", "U")
    if u not in UNIT_SCALE:
        raise ValueError(f"unknown unit {unit!r} (use mV, uV or V)")
    return np.asarray(x, dtype=np.float64) * UNIT_SCALE[u]


KNOWN_CHANNELS = tuple(settings.layout.channels) + ("LEFT", "RIGHT")
TIME_COLUMNS = ("TIME", "T", "TIMESTAMP", "MS", "SECOND", "SECONDS")


def _matrix_channels(arr: np.ndarray) -> dict[str, np.ndarray]:
    """Unnamed matrix -> channels. 12 (layout size) columns -> CH1..CH12; 2 -> LEFT/RIGHT; 1 -> LEFT=RIGHT;
    otherwise CH1..CHk for the first k <= 12 columns. Accepts [n, C] or [C, n]."""
    a = np.asarray(arr, dtype=np.float64)
    if a.ndim == 1:
        return {"LEFT": a, "RIGHT": a.copy()}
    if a.shape[0] <= 64 and a.shape[1] > a.shape[0]:
        a = a.T
    c = a.shape[1]
    if c == 1:
        return {"LEFT": a[:, 0], "RIGHT": a[:, 0].copy()}
    if c == 2:
        return {"LEFT": a[:, 0], "RIGHT": a[:, 1]}
    names = settings.layout.channels
    return {names[i]: a[:, i] for i in range(min(c, len(names)))}


def read_recording(path: Path, fmt: str | None, fs: float | None, unit: str = "mV") -> tuple[dict[str, np.ndarray], float]:
    """Load one recording -> ({channel: samples in mV}, samplingRate).
    Channel names: CH1..CH12 (FES patch) or legacy LEFT / RIGHT; unnamed matrices are mapped by column count."""
    fmt = (fmt or "").upper() or ("SESSION" if path.is_dir() else path.suffix.lstrip(".").upper())
    if fmt == "SESSION":
        meta_file = path / "metadata.json"
        meta = json.loads(meta_file.read_text(encoding="utf-8")) if meta_file.exists() else {}
        fs = fs or meta.get("samplingRate")
        ch = {}
        for f in sorted(path.glob("raw_*.npy")):
            name = f.stem[len("raw_"):].upper()
            if name in KNOWN_CHANNELS:
                ch[name] = np.load(f).astype(np.float64)
        if not ch:
            raise ValueError(f"{path}: no raw_<CHANNEL>.npy files (CH1..CH12 or LEFT/RIGHT)")
        ch = {c: _to_mv(v, unit) for c, v in ch.items()}
    elif fmt == "CSV":
        with open(path, newline="", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            fields = reader.fieldnames or []
            rows = list(reader)
        if not rows:
            raise ValueError(f"{path}: empty CSV")
        named = {k: k.strip().upper() for k in fields if k.strip().upper() in KNOWN_CHANNELS}
        if named:
            ch = {upper: _to_mv([float(r[k]) for r in rows], unit) for k, upper in named.items()}
        else:
            numeric = [k for k in fields if k.strip().upper() not in TIME_COLUMNS]
            matrix = np.array([[float(r[k]) for k in numeric] for r in rows])
            ch = {c: _to_mv(v, unit) for c, v in _matrix_channels(matrix).items()}
    elif fmt == "NPY":
        ch = {c: _to_mv(v, unit) for c, v in _matrix_channels(np.load(path)).items()}
    elif fmt == "NPZ":
        z = np.load(path)
        keys = {k.upper(): k for k in z.files}
        fs = fs or (float(z[keys["SAMPLINGRATE"]]) if "SAMPLINGRATE" in keys else None)
        named = {u: k for u, k in keys.items() if u in KNOWN_CHANNELS}
        if named:
            ch = {u: z[k] for u, k in named.items()}
        else:
            data_key = next(k for u, k in keys.items() if u != "SAMPLINGRATE")
            ch = _matrix_channels(z[data_key])
        ch = {c: _to_mv(v, unit) for c, v in ch.items()}
    else:
        raise ValueError(f"{path}: unsupported format {fmt!r} (CSV, NPY, NPZ, SESSION)")
    if not fs:
        raise ValueError(f"{path}: samplingRate missing (add it to the manifest)")
    return ch, float(fs)


def resample_to(ch: dict[str, np.ndarray], fs: float, target: int = FS) -> dict[str, np.ndarray]:
    if int(round(fs)) == target:
        return ch
    f = int(round(fs))
    g = gcd(f, target)
    return {c: sps.resample_poly(v, target // g, f // g) for c, v in ch.items()}


def read_manifest(manifest: Path) -> list[dict]:
    with open(manifest, newline="", encoding="utf-8-sig") as f:
        rows = [{(k or "").strip(): (v or "").strip() for k, v in r.items()} for r in csv.DictReader(f)]
    if not rows:
        raise ValueError(f"{manifest}: no rows")
    for i, r in enumerate(rows, start=2):
        if not r.get("subject") or not r.get("path"):
            raise ValueError(f"{manifest}:{i}: 'subject' and 'path' are required")
        has_label, has_onset = bool(r.get("label")), bool(r.get("fatigueOnsetSecond"))
        if has_label == has_onset:
            raise ValueError(f"{manifest}:{i}: give exactly one of 'label' or 'fatigueOnsetSecond'")
        if has_label and r["label"].upper() not in ("NORMAL", "FATIGUE"):
            raise ValueError(f"{manifest}:{i}: label must be NORMAL or FATIGUE")
        p = Path(r["path"])
        r["_path"] = str(p if p.is_absolute() else (manifest.parent / p).resolve())
    return rows


def _recording_windows(args) -> dict:
    row, step_s, min_sqi, mode = args
    target = mode_fs(mode)
    path = Path(row["_path"])
    fs_in = float(row["samplingRate"]) if row.get("samplingRate") else None
    ch, fs = read_recording(path, row.get("format") or None, fs_in, row.get("unit") or "mV")
    ch = resample_to(ch, fs, target)
    n = min(len(v) for v in ch.values())
    start = float(row.get("startSecond") or 0.0)
    end = min(float(row.get("endSecond") or n / target), n / target)
    starts = list(np.arange(start, end - WINDOW_S + 1e-9, step_s))
    if row.get("label"):
        lab = 1 if row["label"].upper() == "FATIGUE" else 0
        label_fn = lambda _tc: lab  # noqa: E731
    else:
        onset = float(row["fatigueOnsetSecond"])
        label_fn = lambda tc: int(tc >= onset)  # noqa: E731
    rows, dropped = window_rows(ch, target, starts, label_fn, min_sqi, mode)
    out = _stack(rows)
    out.update(subject=row["subject"], path=str(path), durationSeconds=round(n / target, 1),
               originalSamplingRate=fs, dropped=dropped)
    return out


def build_from_recordings(manifest: str | Path, version: str, step_s: float = 2.0, min_sqi: float | None = 40.0,
                          protocol: str = "PROLONGED_SITTING", workers: int = 8, mode: str = MODE_STANDARD) -> Path:
    """Build a REAL dataset. Recordings of the same subject are merged into one CV group.
    mode=PAPER_STRICT resamples to 2 kHz and stores the paper-only views (recordings should be
    sampled at >= 1 kHz, otherwise the 200-500 Hz band does not exist in the data)."""
    t0 = time.time()
    manifest = Path(manifest).resolve()
    rows = read_manifest(manifest)
    with ProcessPoolExecutor(max_workers=max(1, min(workers, len(rows)))) as ex:
        recs = list(ex.map(_recording_windows, [(r, step_s, min_sqi, mode) for r in rows]))
    by_subject: dict[str, list[dict]] = {}
    for r in recs:
        by_subject.setdefault(r["subject"], []).append(r)
    parts = []
    for subj, items in by_subject.items():
        items = [i for i in items if len(i["y"])]
        if items:
            merged = {k: np.concatenate([i[k] for i in items]) for k in ARRAY_KEYS}
            merged["subjectCode"] = subj
            parts.append(merged)
    meta = {
        "datasetVersion": version,
        "dataSource": "REAL",
        "manifest": str(manifest),
        "subjects": len(parts),
        "recordings": len(recs),
        "protocol": protocol,
        "labelRule": "per-recording label, or FATIGUE when window centre >= fatigueOnsetSecond",
        "minSqi": min_sqi,
        "stepSeconds": step_s,
        "droppedLowQualityWindows": int(sum(r["dropped"] for r in recs)),
        "subjectsDetail": [{"index": i, "subject": p["subjectCode"], "windows": int(len(p["y"])),
                            "fatigueWindows": int(p["y"].sum())} for i, p in enumerate(parts)],
        "recordingsDetail": [{"subject": r["subject"], "path": r["path"], "durationSeconds": r["durationSeconds"],
                              "originalSamplingRate": r["originalSamplingRate"], "windows": int(len(r["y"])),
                              "dropped": r["dropped"]} for r in recs],
    }
    if len(parts) < 2 and mode != MODE_STRICT:
        raise ValueError("REAL dataset needs at least 2 subjects for subject-grouped cross-validation")
    path = _save(settings.datasets_dir / version, parts, meta, mode)
    meta["buildSeconds"] = round(time.time() - t0, 1)
    (path / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


# =================================================================== access
def load(version: str = "sim-sitting-v1") -> Dataset:
    path = settings.datasets_dir / version
    d = np.load(path / "data.npz")
    meta = json.loads((path / "meta.json").read_text(encoding="utf-8"))
    return Dataset(d["v1"], d["v2"], d["v3"], d["raw"], d["hand"], d["y"].astype(np.int32), d["subject"], d["t"], meta)


def is_stale(version: str) -> bool:
    """True when the dataset was built with a different pseudo-image construction."""
    meta_file = settings.datasets_dir / version / "meta.json"
    if not meta_file.exists():
        return True
    meta = json.loads(meta_file.read_text(encoding="utf-8"))
    return meta.get("featureVersion") != feature_version(meta.get("mode", MODE_STANDARD))


def list_datasets() -> list[dict]:
    out = []
    for p in sorted(settings.datasets_dir.glob("*/meta.json")):
        m = json.loads(p.read_text(encoding="utf-8"))
        out.append({k: m.get(k) for k in ("datasetVersion", "path", "windows", "labelDistribution", "subjects",
                                          "dataSource", "protocol", "mode", "samplingRate", "featureVersion", "createdAt")})
        out[-1]["path"] = str(p.parent)
    return out
