"""Feature extraction: time / frequency / wavelet / multi-peak / bilateral, and the paper's
three-view pseudo-images.

Channels: the FES patch has 12 monopolar electrodes CH1..CH12 (left group CH1-CH6, right group CH7-CH12 by
default, see config.ChannelLayout). Indicators are computed on the channels actually recorded; the model views
are built on the canonical 12-channel layout (app.preprocess.channels.canonicalize), so legacy LEFT/RIGHT
sessions still work.

Pseudo-image views per channel (stacked over CH1..CH12 -> [12, ...]):
  V1 time domain   [6, 1]  : log RMS, log MAV, log WL, ZC rate, SSC rate, log VAR
                             (PAPER_MODEL signal: 200 Hz band-pass + ICA artefact removal + wavelet denoise, un-normalised)
  V2 frequency     [10,10] : row 0 = 10 log-PSD bins over 0.5-20 Hz (LOW_FREQ, carries the Fig.5G 5-10 Hz marker),
                             rows 1-9 = 90 log-PSD bins over 20 Hz..high cut (STANDARD)
  V3 wavelet       [4, 1]  : log relative energy of db4 detail levels D1..D4 (STANDARD)
Shapes give branch outputs [192,6,1], [192,10,10], [192,4,1] -> pooled [192,1,1] (paper eq. S1).
"""
from __future__ import annotations

import numpy as np
import pywt
from scipy import signal as sps

from app.config import settings
from app.preprocess.channels import canonical_sources, normalise_keys, side_groups, source_signals
from app.preprocess.filters import apply_pipeline, paper_model_signals

EPS = 1e-12
MODE_STANDARD = "STANDARD"          # system default: bilateral multi-band views, subject-grouped CV
MODE_STRICT = "PAPER_STRICT"        # paper-strict: 2 kHz, 200-500 Hz only, single-channel samples, plain stratified K-fold
STRICT_SAMPLING_RATE = 2000


def feature_version(mode: str = MODE_STANDARD) -> str:
    """Bump whenever pseudo-image construction changes; datasets / models record it and stale ones are rebuilt."""
    base = "pseudo-image-strict-v2" if mode == MODE_STRICT else "pseudo-image-v3"
    return f"{base}-{settings.layout.count}ch" + ("-ica" if settings.pipeline.ica_enabled else "")


FEATURE_VERSION = feature_version(MODE_STANDARD)


# ---------------------------------------------------------------- time domain
def time_features(x: np.ndarray) -> dict:
    dx = np.diff(x)
    thr = 0.01 * (np.std(x) + EPS)
    zc = int(np.sum((x[:-1] * x[1:] < 0) & (np.abs(dx) > thr)))
    ssc = int(np.sum((dx[:-1] * dx[1:] < 0) & ((np.abs(dx[:-1]) > thr) | (np.abs(dx[1:]) > thr))))
    return {
        "rms": float(np.sqrt(np.mean(x ** 2))),
        "mav": float(np.mean(np.abs(x))),
        "wl": float(np.sum(np.abs(dx))),
        "zc": zc,
        "ssc": ssc,
        "var": float(np.var(x)),
    }


# ----------------------------------------------------------- frequency domain
def psd(x: np.ndarray, fs: float, nperseg: int | None = None):
    nperseg = min(nperseg or 512, x.shape[-1])
    f, p = sps.welch(x, fs=fs, nperseg=nperseg)
    return f, p


def mdf_mnf(f: np.ndarray, p: np.ndarray, low: float, high: float) -> tuple[float, float]:
    m = (f >= low) & (f <= high)
    f, p = f[m], p[m]
    total = p.sum()
    if total <= EPS:
        return 0.0, 0.0
    c = np.cumsum(p)
    mdf = float(f[np.searchsorted(c, total / 2.0)])
    mnf = float((f * p).sum() / total)
    return mdf, mnf


def band_power(f: np.ndarray, p: np.ndarray, low: float, high: float) -> float:
    m = (f >= low) & (f <= high)
    if m.sum() < 2:
        return float(p[m].sum()) if m.any() else 0.0
    return float(np.trapz(p[m], f[m]))


# ------------------------------------------------------------- wavelet domain
def wavelet_energies(x: np.ndarray, levels: int = 4, wavelet: str = "db4") -> np.ndarray:
    coeffs = pywt.wavedec(x, wavelet, level=levels)
    details = coeffs[1:][::-1]  # D1 .. Dn
    e = np.array([np.sum(c ** 2) for c in details])
    return e / (e.sum() + EPS)


# ------------------------------------------------------------ multi-peak
def detect_multipeak(low: np.ndarray, fs: float, sub_windows: int | None = None) -> dict:
    """Peak/valley detection with a dynamic baseline and threshold (paper 4.7).

    Peaks of the rectified low-frequency signal above median+k*MAD are grouped into events
    (gap < 0.25 s). An event with >=2 peaks is a multi-peak (fatigue-pattern) event.
    multiPeakRatio = fraction of sub-windows overlapping a multi-peak event.
    """
    sub_windows = sub_windows or settings.window.sub_windows
    r = np.abs(low)
    base = np.median(r)
    mad = np.median(np.abs(r - base)) + EPS
    thr = base + 5.0 * 1.4826 * mad
    peaks, _ = sps.find_peaks(low, height=thr, distance=max(1, int(0.06 * fs)), prominence=2.0 * 1.4826 * mad)
    events: list[list[int]] = []
    gap = int(0.25 * fs)
    for pk in peaks:
        if events and pk - events[-1][-1] <= gap:
            events[-1].append(int(pk))
        else:
            events.append([int(pk)])
    multi = [e for e in events if len(e) >= 2]
    n = low.shape[-1]
    edges = np.linspace(0, n, sub_windows + 1).astype(int)
    covered = np.zeros(sub_windows, dtype=bool)
    for e in multi:
        s, t = e[0] - int(0.05 * fs), e[-1] + int(0.05 * fs)
        for i in range(sub_windows):
            if s < edges[i + 1] and t > edges[i]:
                covered[i] = True
    return {
        "peakCount": int(len(peaks)),
        "eventCount": len(events),
        "multiPeakEvents": len(multi),
        "multiPeakRatio": float(covered.mean()),
        "peakIndices": [int(p) for p in peaks],
    }


# ------------------------------------------------------------ per window
def channel_features(raw: np.ndarray, fs: float) -> dict:
    std = apply_pipeline(raw, fs, "STANDARD")
    low = apply_pipeline(raw, fs, "LOW_FREQ")
    tf = time_features(std)
    f, p = psd(std, fs)
    hi = settings.pipeline.high_cut(fs)
    mdf, mnf = mdf_mnf(f, p, settings.pipeline.standard_low, hi)
    fl, pl = psd(low, fs, nperseg=low.shape[-1])
    mp = detect_multipeak(low, fs)
    return {
        **tf,
        "mdf": mdf,
        "mnf": mnf,
        "psa5to10": band_power(fl, pl, 5.0, 10.0),
        "peakCount": mp["peakCount"],
        "multiPeakRatio": mp["multiPeakRatio"],
        "multiPeakEvents": mp["multiPeakEvents"],
        "_std": std,
        "_low": low,
        "_f": f,
        "_p": p,
    }


def bilateral(left_std: np.ndarray, right_std: np.ndarray, fs: float, rms_l: float, rms_r: float) -> dict:
    sym = 1.0 - abs(rms_l - rms_r) / (rms_l + rms_r + EPS)
    k = max(1, int(0.1 * fs))
    env_l = np.sqrt(np.convolve(left_std ** 2, np.ones(k) / k, mode="valid"))
    env_r = np.sqrt(np.convolve(right_std ** 2, np.ones(k) / k, mode="valid"))
    corr = float(np.corrcoef(env_l, env_r)[0, 1]) if env_l.std() > EPS and env_r.std() > EPS else 0.0
    return {"symmetryIndex": float(sym), "correlation": corr if np.isfinite(corr) else 0.0}


def window_features(channels: dict[str, np.ndarray], fs: float) -> dict:
    """Flat feature dict used by the contract (predict.features), computed on the recorded channels.

    * rms / mav / wl / zc / mdf / mnf / psa5to10 / peakCount / multiPeakRatio: mean over channels
    * rmsLeft / rmsRight / mdfLeft / mdfRight: mean over the left / right electrode groups
    * symmetryIndex: 1 - |RMS_L - RMS_R| / (RMS_L + RMS_R) of the group means
    * correlation: correlation of the 100 ms RMS envelopes of the group-mean signals
    * perChannel: per-electrode rms / mdf / multiPeakRatio / peakCount (12 entries for the full patch)
    """
    ch = normalise_keys(channels)
    names = list(ch)
    per = {c: channel_features(ch[c], fs) for c in names}
    keys = ["rms", "mav", "wl", "zc", "mdf", "mnf", "psa5to10", "peakCount", "multiPeakRatio"]
    out = {k: float(np.mean([per[c][k] for c in names])) for k in keys}
    out["peakCount"] = int(round(out["peakCount"]))
    out["zc"] = int(round(out["zc"]))
    left, right = side_groups(names)
    if not left or not right:                      # no side information: split the list in half
        half = max(1, len(names) // 2)
        left, right = names[:half], names[half:] or names[:half]

    def group(cs, key):
        return float(np.mean([per[c][key] for c in cs]))

    rms_l, rms_r = group(left, "rms"), group(right, "rms")
    out.update({"rmsLeft": rms_l, "rmsRight": rms_r, "mdfLeft": group(left, "mdf"), "mdfRight": group(right, "mdf")})
    if set(left) != set(right):
        std_l = np.mean([per[c]["_std"] for c in left], axis=0)
        std_r = np.mean([per[c]["_std"] for c in right], axis=0)
        out.update(bilateral(std_l, std_r, fs, rms_l, rms_r))
    else:
        out.update({"symmetryIndex": 1.0, "correlation": 1.0})
    out["perChannel"] = {c: {"rms": per[c]["rms"], "mdf": round(per[c]["mdf"], 2),
                             "multiPeakRatio": round(per[c]["multiPeakRatio"], 4), "peakCount": per[c]["peakCount"]}
                         for c in names}
    out["_per"] = per
    return out


# ------------------------------------------------------------ pseudo-images
def _binned_log_psd(f: np.ndarray, p: np.ndarray, low: float, high: float, n_bins: int) -> np.ndarray:
    edges = np.linspace(low, high, n_bins + 1)
    out = np.empty(n_bins)
    for i in range(n_bins):
        m = (f >= edges[i]) & (f < edges[i + 1])
        out[i] = p[m].mean() if m.any() else np.interp((edges[i] + edges[i + 1]) / 2, f, p)
    return np.log10(out + EPS)


def channel_views(raw: np.ndarray, fs: float, paper: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """paper: optional PAPER_MODEL signal already computed jointly over channels (with ICA)."""
    raw = np.asarray(raw, dtype=np.float64)
    if paper is None:
        paper = apply_pipeline(raw, fs, "PAPER_MODEL", {"normalize": False})
    std = apply_pipeline(raw, fs, "STANDARD")
    low = apply_pipeline(raw, fs, "LOW_FREQ")
    t = time_features(paper)
    n = len(paper)
    v1 = np.array([
        np.log10(t["rms"] + EPS), np.log10(t["mav"] + EPS), np.log10(t["wl"] / n + EPS),
        t["zc"] / n, t["ssc"] / n, np.log10(t["var"] + EPS),
    ]).reshape(6, 1)
    fl, pl = psd(low, fs, nperseg=len(low))
    fs_, ps_ = psd(std, fs)
    row0 = _binned_log_psd(fl, pl, 0.5, 20.0, 10)
    rest = _binned_log_psd(fs_, ps_, settings.pipeline.standard_low, settings.pipeline.high_cut(fs), 90)
    v2 = np.concatenate([row0, rest]).reshape(10, 10)
    v3 = np.log10(wavelet_energies(std) + 1e-6).reshape(4, 1)
    return v1, v2, v3


def wavelet_energies_band(x: np.ndarray, fs: float, high: float, n: int = 4, wavelet: str = "db4") -> np.ndarray:
    """Relative energies of n consecutive detail levels starting at the level whose upper edge
    (fs / 2^j) first falls at or below `high` (e.g. fs=2000, high=500 -> D2..D5 = 500..31 Hz)."""
    j0 = 1
    while fs / (2 ** j0) > high * 1.01 and j0 < 8:
        j0 += 1
    max_level = pywt.dwt_max_level(len(x), pywt.Wavelet(wavelet).dec_len)
    levels = min(j0 + n - 1, max_level)
    coeffs = pywt.wavedec(x, wavelet, level=levels)
    details = coeffs[1:][::-1]                      # D1 .. D_levels
    sel = details[j0 - 1:j0 - 1 + n]
    e = np.array([np.sum(c ** 2) for c in sel] + [0.0] * (n - len(sel)))
    return e / (e.sum() + EPS)


def channel_views_strict(paper: np.ndarray, fs: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """PAPER_STRICT views: everything from the PAPER_MODEL signal only (200..500 Hz), as in paper 4.7.
      V1 [6,1]   time-domain features (same definition as STANDARD)
      V2 [10,10] 100 log-PSD bins over the paper band (no low-frequency row)
      V3 [4,1]   relative energies of the 4 wavelet detail levels covering the paper band
    """
    t = time_features(paper)
    n = len(paper)
    v1 = np.array([
        np.log10(t["rms"] + EPS), np.log10(t["mav"] + EPS), np.log10(t["wl"] / n + EPS),
        t["zc"] / n, t["ssc"] / n, np.log10(t["var"] + EPS),
    ]).reshape(6, 1)
    hi = settings.pipeline.high_cut(fs)
    f, p = psd(paper, fs, nperseg=min(1024, n))
    v2 = _binned_log_psd(f, p, settings.pipeline.paper_low, hi, 100).reshape(10, 10)
    v3 = np.log10(wavelet_energies_band(paper, fs, hi) + 1e-6).reshape(4, 1)
    return v1, v2, v3


def pseudo_images(channels: dict[str, np.ndarray], fs: float, mode: str = MODE_STANDARD) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Returns views stacked over the canonical layout CH1..CH12 -> [12, ...].

    The PAPER_MODEL path (band-pass -> ICA -> wavelet denoise) runs jointly on the *recorded* channels, so ICA
    never sees duplicated (rank-deficient) inputs; only afterwards are missing layout channels filled from their
    side (legacy LEFT/RIGHT or partial recordings). Each distinct source signal is featurised once.
    STANDARD    : multi-band views (see module docstring)
    PAPER_STRICT: paper-only views (see channel_views_strict); the trainer turns each channel into an
                  independent single-channel sample, as in the paper protocol."""
    ch = normalise_keys(channels)
    paper = paper_model_signals(ch, fs)
    src = canonical_sources(ch)
    raw_sig = source_signals(ch, src.values())
    paper_sig = source_signals(paper, src.values())
    cache: dict[str, tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
    for key in set(src.values()):
        cache[key] = (channel_views_strict(paper_sig[key], fs) if mode == MODE_STRICT
                      else channel_views(raw_sig[key], fs, paper_sig[key]))
    views = [cache[src[c]] for c in settings.layout.channels]
    v1 = np.stack([v[0] for v in views]).astype(np.float32)
    v2 = np.stack([v[1] for v in views]).astype(np.float32)
    v3 = np.stack([v[2] for v in views]).astype(np.float32)
    return v1, v2, v3


def handcrafted_vector(feat: dict) -> np.ndarray:
    """Feature vector for the random-forest baseline."""
    keys = ["rms", "mav", "wl", "zc", "mdf", "mnf", "psa5to10", "peakCount", "multiPeakRatio",
            "rmsLeft", "rmsRight", "mdfLeft", "mdfRight", "symmetryIndex", "correlation"]
    return np.array([float(feat[k]) for k in keys], dtype=np.float32)


def public(feat: dict) -> dict:
    """Strip private arrays for API responses."""
    return {k: v for k, v in feat.items() if not k.startswith("_")}
