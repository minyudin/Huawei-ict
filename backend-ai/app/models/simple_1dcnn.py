"""Baseline: lightweight 1D CNN over the raw 2 s window (STANDARD pipeline, decimated to 250 Hz)."""
from __future__ import annotations

import mindspore.nn as nn
import mindspore.ops as ops


class Simple1DCNN(nn.Cell):
    def __init__(self, in_ch: int = 12, n_classes: int = 2, dropout: float = 0.3):
        super().__init__()
        self.features = nn.SequentialCell([
            nn.Conv1d(in_ch, 32, 7, pad_mode="same"), nn.BatchNorm1d(32), nn.ReLU(), nn.MaxPool1d(2, 2),
            nn.Conv1d(32, 64, 5, pad_mode="same"), nn.BatchNorm1d(64), nn.ReLU(), nn.MaxPool1d(2, 2),
            nn.Conv1d(64, 64, 3, pad_mode="same"), nn.BatchNorm1d(64), nn.ReLU(),
        ])
        self.head = nn.SequentialCell([nn.Dropout(p=dropout), nn.Dense(64, 32), nn.ReLU(), nn.Dense(32, n_classes)])

    def construct(self, x):
        h = self.features(x)
        h = ops.mean(h, axis=2)
        y = self.head(h)
        return y, y
