"""Central configuration for the MyoGuard AI service.

All filter parameters live here (unified baseline section 4.2). Java never sees them.
Paths / host / port can be overridden by environment variables (prefix MYOGUARD_AI_).
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

SERVICE_ROOT = Path(__file__).resolve().parent.parent          # myoguard/backend-ai
PROJECT_ROOT = SERVICE_ROOT.parent                              # myoguard/


def _env(name: str, default: str) -> str:
    return os.environ.get(f"MYOGUARD_AI_{name}", default)


@dataclass(frozen=True)
class PipelineConfig:
    # A: STANDARD sEMG
    standard_low: float = 20.0
    # B: PAPER_MODEL (paper 4.7: 200-500 Hz)
    paper_low: float = 200.0
    # high cut for A and B = min(500, 0.45*fs)
    high_cap: float = 500.0
    high_ratio: float = 0.45
    # C: LOW_FREQ (fatigue band, 5-10 Hz PSA + multi-peak events)
    lowfreq_cut: float = 20.0
    notch: float = 50.0
    notch_q: float = 30.0
    wavelet: str = "db4"
    wavelet_level: int = 4
    # paper 4.7: independent component analysis to eliminate artefact signals (PAPER_MODEL path, >=2 channels)
    ica_enabled: bool = os.environ.get("MYOGUARD_AI_ICA", "1") != "0"
    ica_kurtosis_threshold: float = 8.0     # excess kurtosis above which an IC is treated as artefact
    ica_max_iter: int = 400

    def high_cut(self, fs: float) -> float:
        return min(self.high_cap, self.high_ratio * fs)


@dataclass(frozen=True)
class WindowConfig:
    window_seconds: float = 2.0
    step_seconds: float = 1.0
    sub_windows: int = 8            # multi-peak ratio resolution inside one window


def _split(env_value: str) -> tuple[str, ...]:
    return tuple(c.strip().upper() for c in env_value.split(",") if c.strip())


@dataclass(frozen=True)
class ChannelLayout:
    """FES patch (paper Fig.S19): one mesh patch at L4-L5 with 12 monopolar electrodes (two staggered rows of 6).
    The patch spans the spine; electrodes on the left of the spine form the LEFT group, the others the RIGHT group.
    Bilateral indicators (rmsLeft/rmsRight, mdfLeft/mdfRight, symmetryIndex, correlation) use these groups.
    Override with MYOGUARD_AI_LEFT_CHANNELS / MYOGUARD_AI_RIGHT_CHANNELS (comma separated) for another placement."""
    channels: tuple[str, ...] = tuple(f"CH{i}" for i in range(1, 13))
    left: tuple[str, ...] = _split(_env("LEFT_CHANNELS", "CH1,CH2,CH3,CH4,CH5,CH6"))
    right: tuple[str, ...] = _split(_env("RIGHT_CHANNELS", "CH7,CH8,CH9,CH10,CH11,CH12"))

    def side(self, channel: str) -> str | None:
        c = channel.upper()
        if c == "LEFT" or c in self.left:
            return "LEFT"
        if c == "RIGHT" or c in self.right:
            return "RIGHT"
        return None

    @property
    def count(self) -> int:
        return len(self.channels)


@dataclass(frozen=True)
class Settings:
    host: str = _env("HOST", "127.0.0.1")
    port: int = int(_env("PORT", "8000"))
    data_dir: Path = Path(_env("DATA_DIR", str(PROJECT_ROOT / "data")))
    default_sampling_rate: int = 1000
    layout: ChannelLayout = field(default_factory=ChannelLayout)
    production_model: str = _env("PRODUCTION_MODEL", "paper-multiview-v1")
    pipeline: PipelineConfig = field(default_factory=PipelineConfig)
    window: WindowConfig = field(default_factory=WindowConfig)

    @property
    def models_dir(self) -> Path:
        return self.data_dir / "models"

    @property
    def datasets_dir(self) -> Path:
        return self.data_dir / "datasets"

    @property
    def registry_file(self) -> Path:
        return self.models_dir / "model_registry.json"


settings = Settings()
settings.models_dir.mkdir(parents=True, exist_ok=True)
settings.datasets_dir.mkdir(parents=True, exist_ok=True)
