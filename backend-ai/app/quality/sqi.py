"""Signal Quality Guardian: per-window signal quality index (SQI 0-100).

Independent of the classifier (decoupling spec section 7). Java uses SQI < 40 to exclude a
window from risk computation.
"""
from __future__ import annotations

import numpy as np
from scipy import signal as sps

from app.preprocess.channels import side_name_cn

EPS = 1e-12
FLAT_RMS_MV = 2e-4      # below this the electrode is almost certainly off
ADC_RANGE_MV = 5.0


def _band_ratio(f, p, bands) -> float:
    total = p.sum() + EPS
    return float(sum(p[(f >= lo) & (f <= hi)].sum() for lo, hi in bands) / total)


def channel_quality(raw: np.ndarray, fs: float, powerline: float = 50.0) -> dict:
    x = np.asarray(raw, dtype=np.float64)
    x0 = x - x.mean()
    rms = float(np.sqrt(np.mean(x0 ** 2)))
    f, p = sps.welch(x0, fs=fs, nperseg=min(1024, len(x0)))
    harmonics = [(k * powerline - 1.5, k * powerline + 1.5) for k in (1, 2, 3) if k * powerline < fs / 2]
    pl = _band_ratio(f, p, harmonics)
    drift = _band_ratio(f, p, [(0.0, 1.0)])
    peak = float(np.max(np.abs(x))) if x.size else 0.0
    near = np.mean(np.abs(x) >= 0.995 * peak) if peak > 0 else 0.0
    saturation = bool(peak >= ADC_RANGE_MV or (near > 0.01 and peak > 10 * rms))
    # motion artefact: very large slow excursions relative to the sEMG band
    sos = sps.butter(2, [1.0 / (fs / 2), 20.0 / (fs / 2)], btype="bandpass", output="sos")
    slow = sps.sosfiltfilt(sos, x0) if len(x0) > 30 else x0
    fast_rms = rms + EPS
    motion = bool(np.max(np.abs(slow)) > 12 * fast_rms and np.max(np.abs(slow)) > 0.2)

    sqi = 100.0
    messages: list[str] = []
    if rms < FLAT_RMS_MV:
        contact = "DETACHED"
        sqi = 5.0
    else:
        contact = "GOOD"
        sqi -= min(45.0, pl * 120.0)
        sqi -= min(25.0, drift * 80.0)
        if saturation:
            sqi -= 30.0
        if motion:
            sqi -= 25.0
        if pl > 0.35 or drift > 0.4:
            contact = "POOR"
    sqi = float(np.clip(sqi, 0, 100))
    return {
        "sqi": round(sqi, 1), "contact": contact, "powerlineNoise": round(pl, 4),
        "baselineDrift": round(drift, 4), "saturation": saturation, "motionArtifact": motion,
        "rms": rms, "messages": messages,
    }


def window_quality(channels: dict[str, np.ndarray], fs: float) -> dict:
    """Window SQI = 25th percentile of the channel SQIs: with the 12-electrode patch a single bad electrode
    no longer invalidates the window (up to 3 of 12 may be poor), with 2 channels it equals the old minimum.
    Every problem is still reported per electrode in `messages` / `perChannel`."""
    per = {str(c).upper(): channel_quality(v, fs) for c, v in channels.items()}
    values = np.array([q["sqi"] for q in per.values()], dtype=float)
    sqi = float(np.percentile(values, 25)) if len(values) > 2 else float(values.min())
    messages: list[str] = []
    for c, q in per.items():
        name = side_name_cn(c)
        if q["contact"] == "DETACHED":
            messages.append(f"{name}电极疑似脱落，请重新贴附")
        elif q["contact"] == "POOR":
            messages.append(f"{name}电极接触质量异常，请重新调整贴片位置")
        if q["powerlineNoise"] > 0.25:
            messages.append(f"{name}存在明显 50 Hz 工频干扰")
        if q["saturation"]:
            messages.append(f"{name}信号饱和，请检查增益")
        if q["motionArtifact"]:
            messages.append(f"{name}检测到运动伪迹，请保持坐姿稳定")
    level = "GOOD" if sqi >= 70 else ("FAIR" if sqi >= 40 else "POOR")
    contacts = [q["contact"] for q in per.values()]
    contact = "DETACHED" if "DETACHED" in contacts else ("POOR" if "POOR" in contacts else "GOOD")
    return {
        "sqi": round(sqi, 1),
        "level": level,
        "contact": contact,
        "powerlineNoise": round(float(max(q["powerlineNoise"] for q in per.values())), 4),
        "baselineDrift": round(float(max(q["baselineDrift"] for q in per.values())), 4),
        "saturation": any(q["saturation"] for q in per.values()),
        "motionArtifact": any(q["motionArtifact"] for q in per.values()),
        "messages": messages,
        "goodChannels": int(sum(1 for q in per.values() if q["sqi"] >= 70)),
        "totalChannels": len(per),
        "perChannel": {c: {"sqi": q["sqi"], "contact": q["contact"]} for c, q in per.items()},
    }
