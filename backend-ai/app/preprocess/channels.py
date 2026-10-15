"""Channel normalisation for the 12-electrode FES patch (paper Fig.S19).

Inputs may arrive as
  * the full patch: CH1..CH12 (system default),
  * a subset of CH1..CH12 (e.g. a 4-channel prototype),
  * legacy bilateral LEFT / RIGHT (2-channel sessions, the current frontend demo).
Models always see the canonical layout CH1..CH12. Missing channels are filled from the same side of the
spine (LEFT feeds the left group, RIGHT the right group, CHn by settings.layout); if a side has no source at
all, the mean of every available channel is used. Feature extraction itself runs on the channels that were
actually recorded, so filled channels never distort the indicators.
"""
from __future__ import annotations

import numpy as np

from app.config import settings

LAYOUT = settings.layout


def normalise_keys(channels: dict) -> dict[str, np.ndarray]:
    """Upper-case names, float64 arrays, drop empty channels, align lengths."""
    out = {str(k).upper(): np.asarray(v, dtype=np.float64) for k, v in channels.items() if v is not None and len(v)}
    if not out:
        raise ValueError("no channel data")
    n = min(len(v) for v in out.values())
    return {k: v[:n] for k, v in out.items()}


def side_groups(names) -> tuple[list[str], list[str]]:
    left = [c for c in names if LAYOUT.side(c) == "LEFT"]
    right = [c for c in names if LAYOUT.side(c) == "RIGHT"]
    return left, right


def canonical_sources(names) -> dict[str, str]:
    """For each canonical channel the source key: the recorded channel name, 'SIDE:LEFT' / 'SIDE:RIGHT'
    (mean of that side's recorded channels) or 'ALL' (mean of every recorded channel)."""
    names = [str(n).upper() for n in names]
    left, right = side_groups(names)
    have = {"LEFT": bool(left), "RIGHT": bool(right)}
    out = {}
    for c in LAYOUT.channels:
        if c in names:
            out[c] = c
        else:
            side = LAYOUT.side(c)
            out[c] = f"SIDE:{side}" if side and have.get(side) else "ALL"
    return out


def source_signals(channels: dict[str, np.ndarray], keys) -> dict[str, np.ndarray]:
    """Materialise the source keys returned by canonical_sources (each computed once)."""
    left, right = side_groups(channels)
    out = {}
    for k in set(keys):
        if k in channels:
            out[k] = channels[k]
        elif k == "SIDE:LEFT":
            out[k] = np.mean([channels[c] for c in left], axis=0)
        elif k == "SIDE:RIGHT":
            out[k] = np.mean([channels[c] for c in right], axis=0)
        else:
            out[k] = np.mean(list(channels.values()), axis=0)
    return out


def canonicalize(channels: dict[str, np.ndarray]) -> tuple[dict[str, np.ndarray], list[str]]:
    """Map arbitrary recorded channels onto CH1..CH12. Returns (canonical channels, names that were filled)."""
    ch = normalise_keys(channels)
    src = canonical_sources(ch)
    sig = source_signals(ch, src.values())
    out = {c: (sig[k] if k == c else sig[k].copy()) for c, k in src.items()}
    return out, [c for c, k in src.items() if k != c]


def side_name_cn(channel: str) -> str:
    """Human-readable channel name for messages, e.g. 'CH3（左侧）' or '右侧'."""
    c = channel.upper()
    side = LAYOUT.side(c)
    side_cn = {"LEFT": "左侧", "RIGHT": "右侧"}.get(side or "", "")
    if c in ("LEFT", "RIGHT"):
        return side_cn
    return f"{c}（{side_cn}）" if side_cn else c
