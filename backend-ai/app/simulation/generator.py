"""Paper-faithful synthetic lumbar sEMG during prolonged sitting.

There is no public raw data from the InfoMat study, so we synthesise signals that reproduce the
phenomena the paper reports (sec 2.5, Fig.5, Fig.S18). Used for (a) the virtual device in live
demos and (b) the SIMULATED training dataset. Everything trained on this data must be labelled
dataSource=SIMULATED.

Modelled phenomena
* weak resting sEMG (tens of microvolts) with inter-subject amplitude / spectrum variability
* fatigue level F(t) rising slowly in the non-fatigue stage, quickly in the accumulation stage
  (≈1600-3100 s), then saturating (threshold / excessive fatigue)
* spectral compression with fatigue (MDF shifts down) and mild amplitude rise
* multi-peak "fatigue patterns": low-frequency (5-10 Hz) bursts with 2-4 peaks, a prominent first
  peak followed by decline; their time share follows Fig.5J (≈6 % -> 15-16 % -> ≈12 %)
* isolated single-peak events in the non-fatigue state
* right/left load asymmetry growing with fatigue, 50 Hz hum, electrode noise, rare motion artefacts
* RECOVERY profile (after intervention) and NORMAL profile
* the 12-electrode FES patch (paper Fig.S19): each side of the spine has a shared muscle source; every
  electrode sees it weighted by its distance to the muscle belly plus local activity, and fatigue patterns
  spread spatially around a random centre electrode. Legacy LEFT / RIGHT = mean of the side's electrodes.
"""
from __future__ import annotations

import threading
from dataclasses import dataclass, field

import numpy as np
from scipy import signal as sps

from app.config import settings

LAYOUT = settings.layout

STAGE_POINTS_T = np.array([0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 1e9])
STAGE_POINTS_R = np.array([0.035, 0.06, 0.09, 0.12, 0.15, 0.16, 0.16, 0.13, 0.12, 0.12])


@dataclass
class SubjectParams:
    seed: int
    base_amp: float          # mV
    mdf0: float              # Hz, fresh-muscle spectral centre
    onset: float             # s, start of fatigue accumulation
    threshold: float         # s, fatigue threshold
    asym: float              # extra right-side fatigue load
    event_amp: float         # mV, amplitude of low-frequency fatigue pattern
    pattern_scale: float     # subject scaling of the pattern ratio
    powerline: float         # mV

    @staticmethod
    def from_seed(seed: int) -> "SubjectParams":
        r = np.random.default_rng(seed * 7919 + 17)
        onset = float(r.uniform(1400, 1800))
        return SubjectParams(
            seed=seed,
            base_amp=float(r.uniform(0.010, 0.026)),
            mdf0=float(r.uniform(85, 125)),
            onset=onset,
            threshold=float(onset + r.uniform(1300, 1700)),
            asym=float(r.uniform(0.05, 0.45)),
            event_amp=float(r.uniform(0.030, 0.070)),
            pattern_scale=float(r.uniform(0.75, 1.25)),
            powerline=float(r.uniform(0.0005, 0.003)),
        )


def fatigue_level(t: np.ndarray, p: SubjectParams, profile: str) -> np.ndarray:
    t = np.asarray(t, dtype=np.float64)
    if profile == "NORMAL":
        return np.full_like(t, 0.05)
    if profile == "RECOVERY":
        return 0.05 + 0.85 * np.exp(-t / 150.0)
    pre = 0.22 * np.clip(t / p.onset, 0, 1) ** 1.5
    x = np.clip((t - p.onset) / (p.threshold - p.onset), 0, 1)
    acc = 0.78 * (3 * x ** 2 - 2 * x ** 3)
    return np.clip(pre + acc, 0, 1)


def pattern_ratio(t: np.ndarray, p: SubjectParams, profile: str) -> np.ndarray:
    t = np.asarray(t, dtype=np.float64)
    if profile == "NORMAL":
        return np.full_like(t, 0.02)
    if profile == "RECOVERY":
        return 0.02 + 0.13 * np.exp(-t / 150.0)
    # map subject timeline onto the paper timeline (onset 1600 s, threshold 3100 s)
    tm = np.where(t < p.onset, t / p.onset * 1600.0,
                  1600.0 + (t - p.onset) / (p.threshold - p.onset) * 1500.0)
    return np.interp(tm, STAGE_POINTS_T, STAGE_POINTS_R) * p.pattern_scale


def ground_truth_stage(t: float, p: SubjectParams, profile: str) -> str:
    if profile == "RECOVERY":
        return "RECOVERY" if t < 450 else "NORMAL"
    if profile == "NORMAL":
        return "NORMAL"
    if t < p.onset * 0.5:
        return "NORMAL"
    if t < p.onset:
        return "STABLE"
    if t < (p.onset + p.threshold) / 2:
        return "MILD_FATIGUE"
    if t < p.threshold:
        return "FATIGUE_ACCUMULATION"
    return "HIGH_RISK"


def label_for(t: float, p: SubjectParams) -> int:
    """Binary training label: 1 = FATIGUE once the accumulation stage has begun."""
    return int(t >= p.onset)


@dataclass
class _SideState:
    """Shared muscle source of one side of the spine (erector spinae under the left / right electrode group)."""
    zi_fresh: np.ndarray
    zi_fat: np.ndarray
    pending_gain: np.ndarray = field(default_factory=lambda: np.zeros(0))


@dataclass
class _ElectrodeState:
    """One FES electrode: position inside its side group, coupling gain, local activity filter, event carry-over."""
    side: str
    pos: float
    gain: float
    hum_phase: float
    zi_local: np.ndarray
    pending: np.ndarray = field(default_factory=lambda: np.zeros(0))


@dataclass
class StreamState:
    params: SubjectParams
    profile: str
    fs: int
    rng: np.random.Generator
    sos_fresh: np.ndarray
    sos_fat: np.ndarray
    sos_local: np.ndarray
    sides: dict
    electrodes: dict
    next_virtual: float
    phase: int = 0


def _bandpass(fs: int, centre: float) -> np.ndarray:
    lo, hi = max(20.0, centre * 0.35), min(centre * 2.6, fs * 0.45)
    return sps.butter(2, [lo / (fs / 2), hi / (fs / 2)], btype="bandpass", output="sos")


def new_stream(seed: int, profile: str, fs: int, virtual_start: float = 0.0) -> StreamState:
    """12-electrode spatial model of the FES patch (layout from settings.layout: left group / right group).
    Electrode coupling falls off with distance from the muscle belly (subject-specific centre per side)."""
    p = SubjectParams.from_seed(seed)
    sos_fresh = _bandpass(fs, p.mdf0)
    sos_fat = _bandpass(fs, p.mdf0 * 0.62)
    sos_local = _bandpass(fs, p.mdf0 * 1.05)
    zf, zt, zl = (np.zeros((s.shape[0], 2)) for s in (sos_fresh, sos_fat, sos_local))
    sides = {s: _SideState(zf.copy(), zt.copy()) for s in ("LEFT", "RIGHT")}
    r = np.random.default_rng(seed * 7907 + 3)
    electrodes = {}
    for side, group in (("LEFT", LAYOUT.left), ("RIGHT", LAYOUT.right)):
        m = len(group)
        centre = (m - 1) / 2 + r.uniform(-1.0, 1.0)
        for j, c in enumerate(group):
            spatial = 0.55 + 0.45 * np.exp(-0.5 * ((j - centre) / 1.6) ** 2)
            electrodes[c] = _ElectrodeState(side, float(j), float(spatial * r.uniform(0.85, 1.15)),
                                            float(r.uniform(0.0, 0.6)), zl.copy())
    return StreamState(p, profile, fs, np.random.default_rng(seed * 104729 + int(virtual_start * 1000) % 100000),
                       sos_fresh, sos_fat, sos_local, sides, electrodes, virtual_start)


def select_channels(all_channels: dict[str, np.ndarray], requested=None) -> dict[str, np.ndarray]:
    """CHn -> that electrode; LEFT / RIGHT -> mean of the side's electrodes (legacy 2-channel sessions);
    unknown names -> mean of all electrodes. None -> the full layout CH1..CH12."""
    if not requested:
        return {c: all_channels[c].astype(np.float32) for c in LAYOUT.channels if c in all_channels}
    out = {}
    for name in requested:
        c = str(name).upper()
        if c in all_channels:
            out[name] = all_channels[c].astype(np.float32)
        elif c in ("LEFT", "RIGHT"):
            group = LAYOUT.left if c == "LEFT" else LAYOUT.right
            out[name] = np.mean([all_channels[g] for g in group if g in all_channels], axis=0).astype(np.float32)
        else:
            out[name] = np.mean(list(all_channels.values()), axis=0).astype(np.float32)
    return out


def _event_shape(rng: np.random.Generator, fs: int, multi: bool) -> np.ndarray:
    n_peaks = int(rng.integers(2, 5)) if multi else 1
    spacing = rng.uniform(0.10, 0.17)            # 6-10 Hz peak spacing
    width = rng.uniform(0.025, 0.045)
    dur = 0.12 + spacing * (n_peaks - 1) + 0.15
    t = np.arange(int(dur * fs)) / fs
    y = np.zeros_like(t)
    amp = 1.0
    for k in range(n_peaks):
        c = 0.12 + k * spacing * rng.uniform(0.9, 1.1)
        y += amp * np.exp(-0.5 * ((t - c) / width) ** 2)
        amp *= rng.uniform(0.55, 0.85)           # prominent first peak then decline
    y -= np.linspace(y[0], y[-1], len(y))
    return y


def _carry(buf: np.ndarray, add: np.ndarray, combine) -> np.ndarray:
    """Merge the overflowing tail of an event into a carry-over buffer."""
    out = np.zeros(max(len(add), len(buf))) if combine is np.add else np.ones(max(len(add), len(buf)))
    out[: len(buf)] = buf
    out[: len(add)] = combine(out[: len(add)], add)
    return out


def generate(state: StreamState, n: int, time_scale: float = 1.0, channels=None) -> tuple[dict, float]:
    """Generate n samples continuing the stream; returns (channels, virtual_end).
    channels: requested names (CH1..CH12 / LEFT / RIGHT); None = full 12-electrode layout."""
    fs, p, rng = state.fs, state.params, state.rng
    tv = state.next_virtual + np.arange(n) * time_scale / fs
    F = fatigue_level(tv, p, state.profile)
    R = pattern_ratio(tv, p, state.profile)
    group_size = {"LEFT": max(1, len(LAYOUT.left)), "RIGHT": max(1, len(LAYOUT.right))}

    # ---- shared muscle source per side
    side_data = {}
    for side, ss in state.sides.items():
        side_load = (1.0 + p.asym * F) if side == "RIGHT" else 1.0
        Fs = np.clip(F * side_load, 0, 1)
        w = rng.standard_normal(n)
        fresh, ss.zi_fresh = sps.sosfilt(state.sos_fresh, w, zi=ss.zi_fresh)
        fat, ss.zi_fat = sps.sosfilt(state.sos_fat, w, zi=ss.zi_fat)
        mix = (np.sqrt(1 - Fs) * fresh + np.sqrt(Fs) * fat) / 0.45
        amp = p.base_amp * (1.0 + 0.35 * Fs) * (1.06 if side == "RIGHT" else 1.0)
        gain = np.ones(n)
        if ss.pending_gain.size:
            k = min(n, ss.pending_gain.size)
            gain[:k] = np.maximum(gain[:k], ss.pending_gain[:k])
            ss.pending_gain = ss.pending_gain[k:]
        # fatigue patterns: Poisson in real time with coverage ~ R, centred on a random electrode of the side
        mean_dur = 0.52
        side_ratio = R * (1.0 + 0.5 * p.asym * F) if side == "RIGHT" else R
        starts = np.nonzero(rng.random(n) < side_ratio / mean_dur / fs)[0]
        singles = np.nonzero(rng.random(n) < 0.03 * (1 - F) / fs)[0]
        events = []
        for s0, multi in [(s, True) for s in starts] + [(s, False) for s in singles]:
            shape = _event_shape(rng, fs, multi) * p.event_amp * (1.0 + 0.4 * Fs[s0]) * rng.uniform(0.7, 1.3)
            g = 1.0 + 0.9 * np.hanning(len(shape))
            e = min(n, s0 + len(shape))
            gain[s0:e] = np.maximum(gain[s0:e], g[: e - s0])
            if s0 + len(shape) > n:
                ss.pending_gain = _carry(ss.pending_gain, g[n - s0:], np.maximum)
            events.append((int(s0), shape, float(rng.uniform(0, group_size[side] - 1))))
        motion = None
        if rng.random() < 0.0004 * n / fs * 4:                # rare postural motion artefact, whole side
            s0 = int(rng.integers(0, n))
            L = min(n - s0, int(0.4 * fs))
            motion = (s0, 0.35 * np.hanning(L) * rng.choice([-1, 1]))
        side_data[side] = (mix, amp, gain, events, motion)

    # ---- electrodes: shared source x spatial coupling + local activity, spatially spread events
    t_real = (state.phase + np.arange(n)) / fs
    all_channels = {}
    for c, es in state.electrodes.items():
        mix, amp, gain, events, motion = side_data[es.side]
        local, es.zi_local = sps.sosfilt(state.sos_local, rng.standard_normal(n), zi=es.zi_local)
        carrier = 0.78 * mix + 0.22 * local / 0.45              # neighbouring channels correlated, not identical
        lowf = np.zeros(n)
        if es.pending.size:
            k = min(n, es.pending.size)
            lowf[:k] += es.pending[:k]
            es.pending = es.pending[k:]
        for s0, shape, centre in events:
            wgt = float(np.exp(-0.5 * ((es.pos - centre) / 1.4) ** 2))
            if wgt < 0.05:
                continue
            e = min(n, s0 + len(shape))
            lowf[s0:e] += wgt * shape[: e - s0]
            if s0 + len(shape) > n:
                es.pending = _carry(es.pending, wgt * shape[n - s0:], np.add)
        hum = p.powerline * np.sin(2 * np.pi * 50.0 * t_real + es.hum_phase)
        noise = 0.0015 * rng.standard_normal(n)
        sig = es.gain * amp * carrier * gain + lowf + hum + noise
        if motion is not None:
            s0, art = motion
            sig[s0:s0 + len(art)] += art * (0.6 + 0.4 * es.gain)
        all_channels[c] = sig
    state.phase += n
    state.next_virtual = float(tv[-1] + time_scale / fs) if n else state.next_virtual
    return select_channels(all_channels, channels), state.next_virtual


class StreamRegistry:
    """Keeps generator state between /simulate calls so consecutive chunks are continuous."""

    def __init__(self) -> None:
        self._streams: dict[tuple, StreamState] = {}
        self._lock = threading.Lock()

    def chunk(self, profile: str, seed: int, fs: int, virtual_start: float, duration_ms: int, time_scale: float,
              channels=None):
        key = (profile, seed, fs)
        n = int(round(duration_ms * fs / 1000.0))
        with self._lock:
            st = self._streams.get(key)
            if st is None or abs(st.next_virtual - virtual_start) > max(1.0, time_scale):
                st = new_stream(seed, profile, fs, virtual_start)
                self._streams[key] = st
            st.next_virtual = virtual_start
            chans, vend = generate(st, n, time_scale, channels)
            stage = ground_truth_stage(virtual_start, st.params, profile)
            if len(self._streams) > 256:
                self._streams.pop(next(iter(self._streams)))
        return chans, vend, stage


registry = StreamRegistry()
