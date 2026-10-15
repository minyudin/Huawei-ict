"""ModelAdapter abstraction (decoupling spec section 4): inference only depends on this interface,
never on a concrete network. New models are added by writing another adapter."""
from __future__ import annotations

import threading
from abc import ABC, abstractmethod
from pathlib import Path

import joblib
import mindspore as ms
import mindspore.nn as nn
import numpy as np
from scipy import signal as sps

from app.config import settings
from app.features.extract import (MODE_STANDARD, MODE_STRICT, STRICT_SAMPLING_RATE, feature_version,
                                  handcrafted_vector, pseudo_images, window_features)
from app.models.paper_multiview import FusionConfig, PaperMultiViewNet, PaperStrictHead
from app.models.simple_1dcnn import Simple1DCNN
from app.training.dataset import raw_view
from app.training.trainer import Scaler, split_channels

MODEL_FS = 1000


def to_model_fs(channels: dict[str, np.ndarray], fs: int, target: int = MODEL_FS) -> dict[str, np.ndarray]:
    if int(fs) == int(target):
        return channels
    from math import gcd
    g = gcd(int(fs), int(target))
    return {c: sps.resample_poly(np.asarray(v, dtype=np.float64), int(target) // g, int(fs) // g) for c, v in channels.items()}


class ModelAdapter(ABC):
    def __init__(self, entry: dict):
        self.entry = entry
        self.version = entry["version"]
        self._lock = threading.Lock()

    @abstractmethod
    def load(self) -> None: ...

    @abstractmethod
    def predict_proba(self, windows: list[dict[str, np.ndarray]], fs: int) -> np.ndarray:
        """windows: list of {channel: samples}; returns P(FATIGUE) per window."""

    def info(self) -> dict:
        e = {k: v for k, v in self.entry.items() if k not in ("scalerPath",)}
        return e

    def view_weights(self) -> dict | None:
        return None

    def evaluate(self, *args, **kwargs):  # implemented by the training module (cross_validate)
        raise NotImplementedError


class PaperMultiViewAdapter(ModelAdapter):
    """Serves both modes of the paper network:
    STANDARD     bilateral input [2,...] at 1 kHz, end-to-end head (y_final)
    PAPER_STRICT single-channel samples at 2 kHz; backbone fused features (eq. S1) -> strict FC head;
                 window probability = mean over channels (same as training)."""

    def load(self) -> None:
        self.mode = self.entry.get("mode", MODE_STANDARD)
        expected = feature_version(self.mode)
        trained_on = self.entry.get("featureVersion")
        if trained_on and trained_on != expected:
            raise ValueError(f"{self.version} was trained on pseudo-image version {trained_on}, current is {expected}; "
                             f"retrain with scripts/train_all.py (or set MYOGUARD_AI_ICA to match)")
        self.fs = int(self.entry.get("samplingRate") or (STRICT_SAMPLING_RATE if self.mode == MODE_STRICT else MODEL_FS))
        in_ch = int(self.entry.get("inputChannels") or (1 if self.mode == MODE_STRICT else settings.layout.count))
        self.net = PaperMultiViewNet(in_ch=in_ch, n_classes=2, fusion=FusionConfig.from_code(self.entry.get("fusion") or "A2+B2+C2"))
        ms.load_param_into_net(self.net, ms.load_checkpoint(self.entry["modelPath"]))
        self.net.set_train(False)
        self.head = None
        if self.mode == MODE_STRICT:
            self.head = PaperStrictHead(in_dim=self.net.views[0].out_dim)
            ms.load_param_into_net(self.head, ms.load_checkpoint(self.entry["headPath"]))
            self.head.set_train(False)
        self.scaler = Scaler.load(Path(self.entry["scalerPath"]))
        self.softmax = nn.Softmax(axis=1)

    def inputs(self, windows, fs):
        views = [pseudo_images(to_model_fs(w, fs, self.fs), self.fs, self.mode) for w in windows]
        arr = [np.stack([v[i] for v in views]) for i in range(3)]          # [n, 2, ...]
        if self.mode == MODE_STRICT:
            arr = split_channels(arr)                                      # [2n, 1, ...]
        return self.scaler.transform(arr)

    def predict_proba(self, windows, fs):
        x = self.inputs(windows, fs)
        with self._lock:
            if self.mode == MODE_STRICT:
                feats = self.net.fused_features(*[ms.Tensor(a) for a in x])
                _, y = self.head(feats)
                p = self.softmax(y).asnumpy()[:, 1]
                n = len(windows)
                return p.reshape(-1, n).mean(axis=0)                       # channel-major -> mean per window
            _, yf = self.net(*[ms.Tensor(a) for a in x])
            return self.softmax(yf).asnumpy()[:, 1]

    def view_weights(self):
        w = self.net.view_weights().asnumpy()
        return {"time": float(w[0]), "frequency": float(w[1]), "wavelet": float(w[2])}


class Simple1DCNNAdapter(ModelAdapter):
    def load(self) -> None:
        self.scaler = Scaler.load(Path(self.entry["scalerPath"]))
        self.in_ch = int(self.scaler.mean[0].shape[0])           # channels the model was trained with
        self.n = int(self.scaler.mean[0].shape[-1])
        self.net = Simple1DCNN(in_ch=self.in_ch, n_classes=2)
        ms.load_param_into_net(self.net, ms.load_checkpoint(self.entry["modelPath"]))
        self.net.set_train(False)
        self.softmax = nn.Softmax(axis=1)

    def predict_proba(self, windows, fs):
        xs = []
        for w in windows:
            r = raw_view(to_model_fs(w, fs), MODEL_FS)
            if r.shape[0] != self.in_ch:
                raise ValueError(f"{self.version} expects {self.in_ch} channels, layout provides {r.shape[0]}; retrain the model")
            if r.shape[-1] != self.n:
                r = sps.resample(r, self.n, axis=-1).astype(np.float32)
            xs.append(r)
        x = self.scaler.transform([np.stack(xs)])
        with self._lock:
            _, yf = self.net(ms.Tensor(x[0]))
            return self.softmax(yf).asnumpy()[:, 1]


class RandomForestAdapter(ModelAdapter):
    def load(self) -> None:
        self.clf = joblib.load(self.entry["modelPath"])
        self.scaler = Scaler.load(Path(self.entry["scalerPath"]))

    def predict_proba(self, windows, fs):
        feats = np.stack([handcrafted_vector(window_features(to_model_fs(w, fs), MODEL_FS)) for w in windows])
        x = self.scaler.transform([feats])
        return self.clf.predict_proba(x[0])[:, 1]


ADAPTERS = {
    "MULTI_VIEW_BRANCH_SA": PaperMultiViewAdapter,
    "SIMPLE_1D_CNN": Simple1DCNNAdapter,
    "RANDOM_FOREST": RandomForestAdapter,
}


def create_adapter(entry: dict) -> ModelAdapter:
    cls = ADAPTERS.get(entry.get("architecture"))
    if cls is None:
        raise ValueError(f"no adapter for architecture {entry.get('architecture')}")
    a = cls(entry)
    a.load()
    return a
