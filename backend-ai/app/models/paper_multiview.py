"""Reproduction of the InfoMat 2025 multi-view branch network (Fig.5H, Fig.S20-S22, Table S2) in MindSpore.

Per view (V1 time domain [C,6,1], V2 frequency [C,10,10], V3 wavelet [C,4,1]):
    stem      : BN -> Conv64@1x1 -> BN -> ReLU
    3 ConvBlocks (S21: BN, Conv64 1x1, BN, Conv64 kxk, BN, Conv64 1x1, BN, ReLU) with k = 3, 5, 3
      fusion level 1  A1 = non-residual (every block sees the stem output)
                      A2 = residual     (block2 sees stem+block1, block3 sees stem+block2)  <- paper choice
    each block followed by a spatial-attention block with kernel 7, 5, 3 (S22:
      [maxpool_c ; avgpool_c] -> Conv kxk -> sigmoid -> multiply)
      fusion level 2  B1 = simple addition (64 ch)   B2 = channel concatenation (192 ch)  <- paper choice
    AdaptiveAvgPool -> [D,1,1]                         (eq. S1)
fusion level 3      C1 = direct summation of views   C2 = learnable weighted fusion       <- paper choice
classifier (S20): Conv64@1x1 + BN + ReLU + Dropout -> GAP/flatten -> FC128 -> FC64 -> FC(2)   (Lc1)
auxiliary per-view 2-way heads, element-summed with the main logits -> final logits          (Lc2)
"""
from __future__ import annotations

from dataclasses import asdict, dataclass

import mindspore as ms
import mindspore.nn as nn
import mindspore.ops as ops
import numpy as np


@dataclass
class FusionConfig:
    residual: bool = True        # A2 (True) / A1
    concat: bool = True          # B2 (True) / B1
    weighted: bool = True        # C2 (True) / C1

    @property
    def code(self) -> str:
        return f"A{2 if self.residual else 1}+B{2 if self.concat else 1}+C{2 if self.weighted else 1}"

    @staticmethod
    def from_code(code: str) -> "FusionConfig":
        c = code.replace(" ", "").upper()
        return FusionConfig(residual="A2" in c, concat="B2" in c, weighted="C2" in c)

    def to_dict(self) -> dict:
        return asdict(self)


class ConvBlock(nn.Cell):
    """Fig.S21."""

    def __init__(self, ch: int, k: int):
        super().__init__()
        self.seq = nn.SequentialCell([
            nn.BatchNorm2d(ch), nn.Conv2d(ch, ch, 1, has_bias=False),
            nn.BatchNorm2d(ch), nn.Conv2d(ch, ch, k, pad_mode="same", has_bias=False),
            nn.BatchNorm2d(ch), nn.Conv2d(ch, ch, 1, has_bias=False),
            nn.BatchNorm2d(ch), nn.ReLU(),
        ])

    def construct(self, x):
        return self.seq(x)


class SpatialAttention(nn.Cell):
    """Fig.S22(B)."""

    def __init__(self, k: int):
        super().__init__()
        self.conv = nn.Conv2d(2, 1, k, pad_mode="same", has_bias=True)
        self.sigmoid = nn.Sigmoid()

    def construct(self, x):
        mx = ops.amax(x, axis=1, keepdims=True)
        av = ops.mean(x, axis=1, keep_dims=True)
        att = self.sigmoid(self.conv(ops.concat((mx, av), axis=1)))
        return x * att


class ViewBranch(nn.Cell):
    def __init__(self, in_ch: int, fusion: FusionConfig, width: int = 64):
        super().__init__()
        self.residual = fusion.residual
        self.concat = fusion.concat
        self.stem = nn.SequentialCell([
            nn.BatchNorm2d(in_ch), nn.Conv2d(in_ch, width, 1, has_bias=False), nn.BatchNorm2d(width), nn.ReLU(),
        ])
        self.b1, self.b2, self.b3 = ConvBlock(width, 3), ConvBlock(width, 5), ConvBlock(width, 3)
        self.sa1, self.sa2, self.sa3 = SpatialAttention(7), SpatialAttention(5), SpatialAttention(3)
        self.pool = ops.AdaptiveAvgPool2D((1, 1))
        self.out_dim = width * 3 if self.concat else width

    def construct(self, x):
        s = self.stem(x)
        f1 = self.b1(s)
        f2 = self.b2(s + f1) if self.residual else self.b2(s)
        f3 = self.b3(s + f2) if self.residual else self.b3(s)
        a1, a2, a3 = self.sa1(f1), self.sa2(f2), self.sa3(f3)
        if self.concat:
            fused = ops.concat((a1, a2, a3), axis=1)
        else:
            fused = a1 + a2 + a3
        return self.pool(fused)          # [B, D, 1, 1]


class PaperMultiViewNet(nn.Cell):
    def __init__(self, in_ch: int = 12, n_classes: int = 2, fusion: FusionConfig | None = None, dropout: float = 0.3):
        super().__init__()
        self.fusion = fusion or FusionConfig()
        self.views = nn.CellList([ViewBranch(in_ch, self.fusion) for _ in range(3)])
        d = self.views[0].out_dim
        self.view_w = ms.Parameter(ms.Tensor(np.zeros(3, np.float32)), name="view_weights", requires_grad=self.fusion.weighted)
        self.softmax = nn.Softmax(axis=0)
        self.head_conv = nn.SequentialCell([
            nn.Conv2d(d, 64, 1, has_bias=False), nn.BatchNorm2d(64), nn.ReLU(), nn.Dropout(p=dropout),
        ])
        self.flatten = nn.Flatten()
        self.fc = nn.SequentialCell([
            nn.Dense(64, 128), nn.BatchNorm1d(128), nn.ReLU(), nn.Dropout(p=dropout),
            nn.Dense(128, 64), nn.BatchNorm1d(64), nn.ReLU(), nn.Dropout(p=dropout),
            nn.Dense(64, n_classes),
        ])
        self.aux = nn.CellList([nn.Dense(d, n_classes) for _ in range(3)])

    def view_weights(self):
        if self.fusion.weighted:
            return self.softmax(self.view_w)
        return ops.ones(3, ms.float32)

    def construct(self, v1, v2, v3):
        p = [self.views[0](v1), self.views[1](v2), self.views[2](v3)]   # each [B,D,1,1]
        w = self.view_weights()
        fused = w[0] * p[0] + w[1] * p[1] + w[2] * p[2]
        y1 = self.fc(self.flatten(self.head_conv(fused)))               # main head (Lc1)
        aux = self.aux[0](self.flatten(p[0])) + self.aux[1](self.flatten(p[1])) + self.aux[2](self.flatten(p[2]))
        y_final = y1 + aux                                              # element summation (Lc2)
        return y1, y_final

    def fused_features(self, v1, v2, v3):
        """Feature-level fusion output (paper eq. S1): weighted sum of the pooled branch features -> [B, D]."""
        p = [self.views[0](v1), self.views[1](v2), self.views[2](v3)]
        w = self.view_weights()
        return self.flatten(w[0] * p[0] + w[1] * p[1] + w[2] * p[2])


class PaperStrictHead(nn.Cell):
    """PAPER_STRICT stage 2 (paper 4.7): 'SMOTE balances the number of these comprehensive features across
    classes. Finally, a fully connected layer performs classification based on the balanced features.'
    Same layer sizes as the end-to-end head (Conv64@1x1 on [D,1,1] == Dense(D, 64)). Returns (y, y) so the
    shared training loop (Lc1 + Lc2) can be reused unchanged."""

    def __init__(self, in_dim: int = 192, n_classes: int = 2, dropout: float = 0.3):
        super().__init__()
        self.fc = nn.SequentialCell([
            nn.Dense(in_dim, 64), nn.BatchNorm1d(64), nn.ReLU(), nn.Dropout(p=dropout),
            nn.Dense(64, 128), nn.BatchNorm1d(128), nn.ReLU(), nn.Dropout(p=dropout),
            nn.Dense(128, 64), nn.BatchNorm1d(64), nn.ReLU(), nn.Dropout(p=dropout),
            nn.Dense(64, n_classes),
        ])

    def construct(self, x):
        y = self.fc(x)
        return y, y
