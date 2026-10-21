"""Three preprocessing pipelines (unified baseline 4.2).

STANDARD    : band-pass 20 Hz .. min(500, 0.45 fs) + 50 Hz notch   -> waveform, classic features, SQI
PAPER_MODEL : band-pass 200 Hz .. min(500, 0.45 fs) + ICA artefact removal (multi-channel, see
              paper_model_signals) + wavelet denoise + z-normalisation -> model views
LOW_FREQ    : de-mean + 20 Hz low-pass                           -> 5-10 Hz PSA and multi-peak events

The paper filters 200-500 Hz for its CNN (sec 4.7) but reports the 5-10 Hz power-spectral area
(Fig.5G) as a fatigue marker; a single high-passed chain cannot keep both, hence three pipelines.
"""
from __future__ import annotations

from functools import lru_cache
from typing import Literal

import numpy as np
import pywt
from scipy import signal as sps

from app.config import settings

Pipeline = Literal["STANDARD", "PAPER_MODEL", "LOW_FREQ"]
_cfg = settings.pipeline


@lru_cache(maxsize=64)
def _sos_band(fs: float, low: float, high: float, order: int = 4):
    nyq = fs / 2.0
    high = min(high, nyq * 0.98)
    low = max(low, 0.1)
    if low >= high:
        raise ValueError(f"invalid band {low}-{high} Hz for fs={fs}")
    return sps.butter(order, [low / nyq, high / nyq], btype="bandpass", output="sos")


@lru_cache(maxsize=16)
def _sos_low(fs: float, cut: float, order: int = 4):
    return sps.butter(order, cut / (fs / 2.0), btype="lowpass", output="sos")


def _filt(sos, x: np.ndarray) -> np.ndarray:
    # filtfilt needs enough samples; fall back to causal filtering for very short chunks
    padlen = 3 * (2 * len(sos) + 1)
    if x.shape[-1] > padlen:
        return sps.sosfiltfilt(sos, x, axis=-1)
    return sps.sosfilt(sos, x, axis=-1)


@lru_cache(maxsize=16)
def _notch_coeffs(freq: float, q: float, fs: float):
    return sps.iirnotch(freq, q, fs)


def notch(x: np.ndarray, fs: float, freq: float | None = None, q: float | None = None) -> np.ndarray:
    freq = freq or _cfg.notch
    if freq <= 0 or freq >= fs / 2:
        return x
    b, a = _notch_coeffs(float(freq), float(q or _cfg.notch_q), float(fs))
    if x.shape[-1] > 3 * max(len(a), len(b)):
        return sps.filtfilt(b, a, x, axis=-1)
    return sps.lfilter(b, a, x, axis=-1)


def wavelet_denoise(x: np.ndarray, wavelet: str | None = None, level: int | None = None) -> np.ndarray:
    """Universal-threshold soft wavelet denoising (paper: 'wavelet transform was applied to remove random noise')."""
    wavelet = wavelet or _cfg.wavelet
    max_level = pywt.dwt_max_level(x.shape[-1], pywt.Wavelet(wavelet).dec_len)
    level = max(1, min(level or _cfg.wavelet_level, max_level))
    coeffs = pywt.wavedec(x, wavelet, level=level)
    sigma = np.median(np.abs(coeffs[-1])) / 0.6745 + 1e-12
    thr = sigma * np.sqrt(2 * np.log(max(x.shape[-1], 2)))
    coeffs = [coeffs[0]] + [pywt.threshold(c, thr, mode="soft") for c in coeffs[1:]]
    out = pywt.waverec(coeffs, wavelet)
    return out[: x.shape[-1]]


def zscore(x: np.ndarray) -> np.ndarray:
    return (x - x.mean()) / (x.std() + 1e-9)


def apply_pipeline(x: np.ndarray, fs: float, pipeline: Pipeline = "STANDARD", overrides: dict | None = None) -> np.ndarray:
    x = np.asarray(x, dtype=np.float64)
    o = overrides or {}
    if x.size == 0:
        return x
    if pipeline == "STANDARD":
        y = _filt(_sos_band(fs, o.get("bandpassLow", _cfg.standard_low), o.get("bandpassHigh", _cfg.high_cut(fs))), x - x.mean())
        if o.get("notch", _cfg.notch):
            y = notch(y, fs, o.get("notch", _cfg.notch))
        if o.get("normalize", False):
            y = zscore(y)
        return y
    if pipeline == "PAPER_MODEL":
        y = _filt(_sos_band(fs, o.get("bandpassLow", _cfg.paper_low), o.get("bandpassHigh", _cfg.high_cut(fs))), x - x.mean())
        if o.get("notch", 0):
            y = notch(y, fs, o["notch"])
        y = wavelet_denoise(y)
        if o.get("normalize", True):
            y = zscore(y)
        return y
    if pipeline == "LOW_FREQ":
        nyq = fs / 2.0
        sos = _sos_low(float(fs), float(min(o.get("bandpassHigh", _cfg.lowfreq_cut), nyq * 0.9)))
        y = _filt(sos, x - x.mean())
        if o.get("normalize", False):
            y = zscore(y)
        return y
    raise ValueError(f"unknown pipeline {pipeline}")


def ica_artifact_removal(signals: np.ndarray, threshold: float | None = None, max_iter: int | None = None) -> tuple[np.ndarray, dict]:
    """Paper 4.7: 'independent component analysis was performed to eliminate artifact signals'.

    signals: [n_channels, n_samples] (already band-passed on the PAPER_MODEL path).
    FastICA separates the channels into independent components; components whose excess kurtosis
    exceeds the threshold are spike-like artefacts (electrode pops, motion transients) and are zeroed
    before back-projection. sEMG itself is close to Gaussian (low kurtosis), so it is preserved.
    Safeguards: never removes every component, falls back to the input when ICA fails to converge.
    """
    from scipy.stats import kurtosis
    from sklearn.decomposition import FastICA

    threshold = _cfg.ica_kurtosis_threshold if threshold is None else threshold
    info = {"applied": False, "removed": [], "kurtosis": []}
    x = np.asarray(signals, dtype=np.float64)
    if x.ndim != 2 or x.shape[0] < 2 or x.shape[1] < 64 or np.any(x.std(axis=1) < 1e-12):
        return x, info
    mean = x.mean(axis=1, keepdims=True)
    try:
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            ica = FastICA(n_components=x.shape[0], whiten="unit-variance", max_iter=max_iter or _cfg.ica_max_iter,
                          random_state=0, tol=1e-3)
            s = ica.fit_transform((x - mean).T)                 # [n_samples, n_components]
    except Exception:  # noqa: BLE001
        return x, info
    k = kurtosis(s, axis=0, fisher=True)
    info["kurtosis"] = [round(float(v), 2) for v in k]
    bad = [i for i, v in enumerate(k) if v > threshold]
    if not bad or len(bad) == s.shape[1]:
        return x, info
    s[:, bad] = 0.0
    cleaned = ica.inverse_transform(s).T + mean
    info.update(applied=True, removed=bad)
    return cleaned, info


def paper_model_signals(channels: dict[str, np.ndarray], fs: float, use_ica: bool | None = None) -> dict[str, np.ndarray]:
    """PAPER_MODEL path for a multi-channel window: band-pass -> ICA artefact removal -> wavelet denoise.
    Output is not z-normalised (amplitude features are standardised later by the model scaler)."""
    use_ica = _cfg.ica_enabled if use_ica is None else use_ica
    names = list(channels)
    band = {c: _filt(_sos_band(fs, _cfg.paper_low, _cfg.high_cut(fs)), np.asarray(channels[c], dtype=np.float64) - np.mean(channels[c]))
            for c in names}
    if use_ica and len(names) >= 2:
        n = min(len(v) for v in band.values())
        cleaned, _ = ica_artifact_removal(np.stack([band[c][:n] for c in names]))
        band = {c: cleaned[i] for i, c in enumerate(names)}
    return {c: wavelet_denoise(v) for c, v in band.items()}


def segment(x: np.ndarray, fs: float, window_s: float | None = None, step_s: float | None = None) -> np.ndarray:
    """Sliding windows -> array [n_windows, window_samples]."""
    w = int(round((window_s or settings.window.window_seconds) * fs))
    s = int(round((step_s or settings.window.step_seconds) * fs))
    if x.shape[-1] < w:
        return np.empty((0, w))
    idx = np.arange(0, x.shape[-1] - w + 1, s)
    return np.stack([x[i:i + w] for i in idx])
