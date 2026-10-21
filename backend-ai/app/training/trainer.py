"""Training, SMOTE, stratified K-fold CV, fusion ablation and model export.

Two evaluation / training modes:

STANDARD (system default, stricter than the paper)
  * bilateral input [2, ...]; folds grouped by subject (StratifiedGroupKFold) so windows of one subject
    never appear in both train and test; SMOTE on the input pseudo-images of the training folds;
    end-to-end training with Lc1 (main head) + Lc2 (element-summed head).

PAPER_STRICT (same protocol as paper sec 4.7, for numbers comparable to its Table S1/S2)
  * dataset at 2 kHz, PAPER_MODEL band 200-500 Hz only (see features.extract.channel_views_strict);
  * every channel of a window is an independent single-channel sample (paper: single electrode site);
  * plain stratified K-fold over windows ("hierarchical K-fold"), no subject grouping;
  * two-stage training exactly as described: (1) the multi-view backbone is trained end-to-end without
    oversampling; (2) its feature-level fusion output (eq. S1) is extracted, SMOTE balances these
    "comprehensive features", and a fully connected classifier is trained on the balanced features;
  * window probability = mean over its channel samples.
Both modes: Adam + cosine learning-rate schedule, SMOTE only ever on training data.
"""
from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass
from pathlib import Path

import joblib
import mindspore as ms
import mindspore.nn as nn
import numpy as np
from imblearn.over_sampling import SMOTE
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.model_selection import StratifiedGroupKFold, StratifiedKFold

from app.config import settings
from app.features.extract import MODE_STANDARD, MODE_STRICT
from app.models.paper_multiview import FusionConfig, PaperMultiViewNet, PaperStrictHead
from app.models.simple_1dcnn import Simple1DCNN
from app.training.dataset import Dataset

ms.set_context(mode=ms.PYNATIVE_MODE, device_target="CPU")


# ------------------------------------------------------------------ helpers
@dataclass
class Scaler:
    mean: list
    std: list

    @staticmethod
    def fit(arrays: list[np.ndarray]) -> "Scaler":
        return Scaler([a.mean(axis=0) for a in arrays], [a.std(axis=0) + 1e-6 for a in arrays])

    def transform(self, arrays: list[np.ndarray]) -> list[np.ndarray]:
        return [((a - m) / s).astype(np.float32) for a, m, s in zip(arrays, self.mean, self.std)]

    def save(self, path: Path) -> None:
        np.savez(path, **{f"m{i}": m for i, m in enumerate(self.mean)}, **{f"s{i}": s for i, s in enumerate(self.std)})

    @staticmethod
    def load(path: Path) -> "Scaler":
        d = np.load(path)
        n = len([k for k in d.files if k.startswith("m")])
        return Scaler([d[f"m{i}"] for i in range(n)], [d[f"s{i}"] for i in range(n)])


def dataset_mode(ds: Dataset) -> str:
    return ds.meta.get("mode", MODE_STANDARD)


def split_channels(arrays: list[np.ndarray]) -> list[np.ndarray]:
    """[n, C, ...] -> [C*n, 1, ...]: channel c of window i becomes sample c*n + i (PAPER_STRICT)."""
    out = []
    for a in arrays:
        c = a.shape[1]
        out.append(np.concatenate([a[:, k:k + 1] for k in range(c)], axis=0))
    return out


def model_inputs(kind: str, ds: Dataset, idx: np.ndarray, mode: str = MODE_STANDARD) -> tuple[list[np.ndarray], np.ndarray, np.ndarray]:
    """Returns (inputs, labels, window_index_of_each_sample)."""
    idx = np.asarray(idx)
    if kind == "paper-multiview":
        x = [ds.v1[idx], ds.v2[idx], ds.v3[idx]]
        if mode == MODE_STRICT:
            c = x[0].shape[1]
            return split_channels(x), np.tile(ds.y[idx], c), np.tile(np.arange(len(idx)), c)
        return x, ds.y[idx], np.arange(len(idx))
    if kind == "simple-1dcnn":
        return [ds.raw[idx]], ds.y[idx], np.arange(len(idx))
    if kind == "rf-baseline":
        return [ds.hand[idx]], ds.y[idx], np.arange(len(idx))
    raise ValueError(kind)


def window_mean(p: np.ndarray, win: np.ndarray, n_windows: int) -> np.ndarray:
    """Average sample probabilities back to one probability per window."""
    s = np.bincount(win, weights=p, minlength=n_windows)
    c = np.bincount(win, minlength=n_windows)
    return s / np.maximum(c, 1)


def smote(inputs: list[np.ndarray], y: np.ndarray, seed: int = 0) -> tuple[list[np.ndarray], np.ndarray]:
    shapes = [a.shape[1:] for a in inputs]
    sizes = [int(np.prod(s)) for s in shapes]
    flat = np.concatenate([a.reshape(len(a), -1) for a in inputs], axis=1)
    counts = np.bincount(y)
    if len(counts) < 2 or counts.min() < 2:
        return inputs, y.astype(np.int32)
    k = max(1, min(5, int(counts.min()) - 1))
    xr, yr = SMOTE(random_state=seed, k_neighbors=k).fit_resample(flat, y)
    out, pos = [], 0
    for sh, sz in zip(shapes, sizes):
        out.append(xr[:, pos:pos + sz].reshape((-1, *sh)).astype(np.float32))
        pos += sz
    return out, yr.astype(np.int32)


def build_net(kind: str, fusion: FusionConfig | None = None, in_ch: int = 12):
    if kind == "paper-multiview":
        return PaperMultiViewNet(in_ch=in_ch, n_classes=2, fusion=fusion or FusionConfig())
    if kind == "simple-1dcnn":
        return Simple1DCNN(in_ch=in_ch, n_classes=2)
    raise ValueError(kind)


def _snapshot(net) -> dict:
    return {p.name: p.asnumpy().copy() for p in net.get_parameters()}


def _restore(net, snap: dict) -> None:
    ms.load_param_into_net(net, {k: ms.Parameter(ms.Tensor(v), name=k) for k, v in snap.items()})


def val_loss(net, inputs: list[np.ndarray], y: np.ndarray, batch: int = 512) -> float:
    """Mean Lc1 + Lc2 on held-out data (eval mode: no dropout, BN running stats)."""
    net.set_train(False)
    loss_fn = nn.CrossEntropyLoss(reduction="sum")
    tot = 0.0
    for b in range(0, len(y), batch):
        y1, yf = net(*[ms.Tensor(a[b:b + batch]) for a in inputs])
        yy = ms.Tensor(y[b:b + batch].astype(np.int32))
        tot += float((loss_fn(y1, yy) + loss_fn(yf, yy)).asnumpy())
    return tot / max(1, len(y))


def train_cell(net, inputs: list[np.ndarray], y: np.ndarray, epochs: int = 20, batch: int = 128,
               lr: float = 1e-3, seed: int = 0, log=print, tag: str = "model",
               val: tuple[list[np.ndarray], np.ndarray] | None = None, patience: int = 5, info: dict | None = None):
    """Shared MindSpore loop: Adam + cosine LR, loss = CE(y1) + CE(y_final) (Lc1 + Lc2).
    With `val`, the epoch with the lowest validation loss is kept (early stopping after `patience`
    epochs without improvement); `info` receives bestEpoch / bestValLoss / epochsRun."""
    ms.set_seed(seed)
    n = len(y)
    batch = max(2, min(batch, n))
    steps = max(1, n // batch)
    lr_sched = nn.cosine_decay_lr(1e-5, lr, steps * epochs, steps, epochs)
    opt = nn.Adam(net.trainable_params(), learning_rate=lr_sched, weight_decay=1e-4)
    loss_fn = nn.CrossEntropyLoss()

    def forward(*args):
        *xs, yy = args
        y1, yf = net(*xs)
        return loss_fn(y1, yy) + loss_fn(yf, yy)

    grad_fn = ms.value_and_grad(forward, None, opt.parameters)

    @ms.jit
    def step(*args):
        loss, grads = grad_fn(*args)
        opt(grads)
        return loss

    rng = np.random.default_rng(seed)
    best, best_ep, snap, ep = float("inf"), 0, None, 0
    for ep in range(epochs):
        net.set_train(True)
        perm = rng.permutation(n)
        tot = 0.0
        for b in range(steps):
            ib = perm[b * batch:(b + 1) * batch]
            args = [ms.Tensor(a[ib]) for a in inputs] + [ms.Tensor(y[ib].astype(np.int32))]
            tot += float(step(*args).asnumpy())
        msg = f"    [{tag}] epoch {ep + 1}/{epochs} loss={tot / steps:.4f}"
        if val is not None:
            vl = val_loss(net, *val)
            msg += f" val={vl:.4f}"
            if vl < best - 1e-4:
                best, best_ep, snap = vl, ep + 1, _snapshot(net)
            elif ep + 1 - best_ep >= patience:
                if log:
                    log(msg + " (early stop)")
                break
        if log and (val is not None or ep % 5 == 4 or ep == epochs - 1):
            log(msg)
    if snap is not None:
        _restore(net, snap)
    net.set_train(False)
    if info is not None:
        info.update(bestEpoch=best_ep or ep + 1, bestValLoss=None if snap is None else round(best, 4), epochsRun=ep + 1)
    return net


def train_net(kind: str, inputs: list[np.ndarray], y: np.ndarray, epochs: int = 20, batch: int = 128,
              lr: float = 1e-3, fusion: FusionConfig | None = None, seed: int = 0, log=print,
              val: tuple[list[np.ndarray], np.ndarray] | None = None, info: dict | None = None):
    net = build_net(kind, fusion, in_ch=int(inputs[0].shape[1]))
    return train_cell(net, inputs, y, epochs, batch, lr, seed, log, tag=kind, val=val, info=info)


def inner_split(ds: Dataset, tr: np.ndarray, seed: int) -> tuple[np.ndarray, np.ndarray]:
    """Subject-grouped ~20 % validation split inside the training windows (for early stopping only;
    the outer test fold is never seen). Falls back to no validation when there are < 3 subjects."""
    tr = np.asarray(tr)
    groups = ds.subject[tr]
    if len(np.unique(groups)) < 3:
        return tr, np.empty(0, dtype=tr.dtype)
    sp = StratifiedGroupKFold(n_splits=min(5, len(np.unique(groups))), shuffle=True, random_state=seed)
    a, b = next(sp.split(np.zeros(len(tr)), ds.y[tr], groups))
    return tr[a], tr[b]


def predict_net(net, inputs: list[np.ndarray], batch: int = 512) -> np.ndarray:
    net.set_train(False)
    probs = []
    softmax = nn.Softmax(axis=1)
    for b in range(0, len(inputs[0]), batch):
        _, yf = net(*[ms.Tensor(a[b:b + batch]) for a in inputs])
        probs.append(softmax(yf).asnumpy()[:, 1])
    return np.concatenate(probs) if probs else np.zeros(0)


def extract_fused(net: PaperMultiViewNet, inputs: list[np.ndarray], batch: int = 512) -> np.ndarray:
    """Feature-level fusion output (eq. S1) for every sample -> [n, D]."""
    net.set_train(False)
    feats = [net.fused_features(*[ms.Tensor(a[b:b + batch]) for a in inputs]).asnumpy()
             for b in range(0, len(inputs[0]), batch)]
    return np.concatenate(feats).astype(np.float32) if feats else np.zeros((0, 0), np.float32)


def metrics(y: np.ndarray, p: np.ndarray) -> dict:
    yhat = (p >= 0.5).astype(int)
    cm = confusion_matrix(y, yhat, labels=[0, 1])
    try:
        auc = float(roc_auc_score(y, p))
    except ValueError:
        auc = float("nan")
    return {
        "accuracy": float(accuracy_score(y, yhat)),
        "precision": float(precision_score(y, yhat, zero_division=0)),
        "recall": float(recall_score(y, yhat, zero_division=0)),
        "f1": float(f1_score(y, yhat, zero_division=0)),
        "auc": auc,
        "confusionMatrix": cm.tolist(),
        "trueNegativeRate": float(cm[0, 0] / max(1, cm[0].sum())),   # NORMAL recognised
        "truePositiveRate": float(cm[1, 1] / max(1, cm[1].sum())),   # FATIGUE recognised
    }


# ------------------------------------------------------------ fit / predict
def fit_strict(ds: Dataset, tr: np.ndarray, use_smote: bool, epochs: int, fusion: FusionConfig | None,
               seed: int, log=print):
    """PAPER_STRICT two-stage training on window indices `tr`. Returns (backbone, head, scaler)."""
    xtr, ytr, _ = model_inputs("paper-multiview", ds, tr, MODE_STRICT)
    scaler = Scaler.fit(xtr)
    xtr = scaler.transform(xtr)
    # stage 1: multi-view backbone, end-to-end, no oversampling
    net = train_net("paper-multiview", xtr, ytr, epochs=epochs, fusion=fusion, seed=seed, log=log)
    # stage 2: SMOTE on the fused "comprehensive features", then the FC classifier
    feats = extract_fused(net, xtr)
    fy = ytr.astype(np.int32)
    if use_smote:
        (feats,), fy = smote([feats], fy, seed)
    head = PaperStrictHead(in_dim=int(feats.shape[1]))
    train_cell(head, [feats], fy, epochs=max(10, epochs // 2), batch=256, seed=seed, log=log, tag="strict-head")
    return net, head, scaler


def predict_strict(net, head, scaler: Scaler, ds: Dataset, idx: np.ndarray) -> np.ndarray:
    x, _, win = model_inputs("paper-multiview", ds, idx, MODE_STRICT)
    feats = extract_fused(net, scaler.transform(x))
    p = predict_net(head, [feats])
    return window_mean(p, win, len(idx))


def fit_predict(kind: str, ds: Dataset, tr: np.ndarray, te: np.ndarray, use_smote: bool, epochs: int,
                fusion: FusionConfig | None = None, seed: int = 0, log=print, mode: str = MODE_STANDARD,
                early_stop: bool = True, info: dict | None = None):
    """Train on window indices `tr`, return (model, scaler, P(FATIGUE) per window of `te`)."""
    if mode == MODE_STRICT and kind == "paper-multiview":
        net, head, scaler = fit_strict(ds, tr, use_smote, epochs, fusion, seed, log)
        return (net, head), scaler, predict_strict(net, head, scaler, ds, te)
    val = None
    if kind != "rf-baseline" and early_stop:
        tr, va = inner_split(ds, tr, seed)
        if len(va):
            val = model_inputs(kind, ds, va)[:2]
    xtr, ytr, _ = model_inputs(kind, ds, tr)
    xte, _, _ = model_inputs(kind, ds, te)
    scaler = Scaler.fit(xtr)
    xtr, xte = scaler.transform(xtr), scaler.transform(xte)
    if val is not None:
        val = (scaler.transform(val[0]), val[1])
    if use_smote:
        xtr, ytr = smote(xtr, ytr, seed)
    if kind == "rf-baseline":
        clf = RandomForestClassifier(n_estimators=300, min_samples_leaf=2, n_jobs=-1, random_state=seed)
        clf.fit(xtr[0], ytr)
        return clf, scaler, clf.predict_proba(xte[0])[:, 1]
    net = train_net(kind, xtr, ytr, epochs=epochs, fusion=fusion, seed=seed, log=log, val=val, info=info)
    return net, scaler, predict_net(net, xte)


def make_splitter(mode: str, folds: int, seed: int):
    if mode == MODE_STRICT:
        return StratifiedKFold(n_splits=folds, shuffle=True, random_state=seed), "StratifiedKFold(windows, paper protocol)"
    return StratifiedGroupKFold(n_splits=folds, shuffle=True, random_state=seed), "StratifiedGroupKFold(by subject)"


# ---------------------------------------------------------------- experiments
def cross_validate(kind: str, ds: Dataset, folds: int = 5, use_smote: bool = True, epochs: int = 20,
                   fusion: FusionConfig | None = None, log=print, mode: str | None = None) -> dict:
    t0 = time.time()
    mode = mode or dataset_mode(ds)
    splitter, split_name = make_splitter(mode, folds, 42)
    fold_rows, all_y, all_p = [], [], []
    for i, (tr, te) in enumerate(splitter.split(np.zeros(len(ds.y)), ds.y, ds.subject), start=1):
        log(f"  fold {i}/{folds}: train={len(tr)} test={len(te)} test-subjects={sorted(set(ds.subject[te].tolist()))}")
        fi: dict = {}
        _, _, p = fit_predict(kind, ds, tr, te, use_smote, epochs, fusion, seed=i, log=log, mode=mode, info=fi)
        m = metrics(ds.y[te], p)
        fold_rows.append({"fold": i, "accuracy": m["accuracy"], "f1": m["f1"], "precision": m["precision"],
                          "recall": m["recall"], "auc": m["auc"], "score": m["f1"], **fi})
        all_y.append(ds.y[te]); all_p.append(p)
        log(f"  fold {i}: acc={m['accuracy']:.4f} f1={m['f1']:.4f}")
    pooled = metrics(np.concatenate(all_y), np.concatenate(all_p))
    return {
        **pooled,
        "accuracy": float(np.mean([f["accuracy"] for f in fold_rows])),
        "f1": float(np.mean([f["f1"] for f in fold_rows])),
        "precision": float(np.mean([f["precision"] for f in fold_rows])),
        "recall": float(np.mean([f["recall"] for f in fold_rows])),
        "folds": fold_rows,
        "nFolds": folds,
        "useSmote": use_smote,
        "mode": mode,
        "split": split_name,
        "smoteStage": "fused features (two-stage)" if (mode == MODE_STRICT and kind == "paper-multiview") else "input",
        "dataSource": ds.meta.get("dataSource", "SIMULATED"),
        "datasetVersion": ds.meta.get("datasetVersion"),
        "seconds": round(time.time() - t0, 1),
        "maxEpochs": epochs,
        "earlyStopping": "subject-grouped 20 % inner validation, patience 5" if any("bestEpoch" in f for f in fold_rows) else None,
        "suggestedEpochs": int(np.median([f["bestEpoch"] for f in fold_rows])) if any("bestEpoch" in f for f in fold_rows) else None,
    }


def ablation(ds: Dataset, epochs: int = 15, log=print, mode: str | None = None) -> dict:
    """Table S2 analogue: 8 fusion combinations on one hold-out split (20 %)."""
    mode = mode or dataset_mode(ds)
    splitter, split_name = make_splitter(mode, 5, 7)
    tr, te = next(splitter.split(np.zeros(len(ds.y)), ds.y, ds.subject))
    rows = []
    for a in (False, True):
        for b in (False, True):
            for c in (False, True):
                f = FusionConfig(residual=a, concat=b, weighted=c)
                log(f"  ablation {f.code}")
                _, _, p = fit_predict("paper-multiview", ds, tr, te, True, epochs, f, seed=3, log=None, mode=mode)
                m = metrics(ds.y[te], p)
                rows.append({"code": f.code, "truePositive": round(m["truePositiveRate"] * 100, 2),
                             "trueNegative": round(m["trueNegativeRate"] * 100, 2),
                             "accuracy": round(m["accuracy"] * 100, 2), "f1": round(m["f1"] * 100, 2), "available": True})
                log(f"    TP={rows[-1]['truePositive']} TN={rows[-1]['trueNegative']} acc={rows[-1]['accuracy']}")
    return {"combinations": rows, "split": f"hold-out 20% ({split_name})", "epochs": epochs, "mode": mode,
            "dataSource": ds.meta.get("dataSource", "SIMULATED"),
            "paperReference": {"A2+B1+C1": [93.72, 83.33], "A2+B1+C2": [90.89, 90.00], "A2+B2+C1": [86.43, 93.33], "A2+B2+C2": [81.22, 95.00]}}


def train_final(kind: str, ds: Dataset, version: str, epochs: int = 25, fusion: FusionConfig | None = None,
                log=print, mode: str | None = None) -> dict:
    """Train on all windows and export artefacts to data/models/."""
    mode = mode or dataset_mode(ds)
    out_dir = settings.models_dir
    idx = np.arange(len(ds.y))
    scaler_path = out_dir / f"{version}.scaler.npz"
    if mode == MODE_STRICT and kind == "paper-multiview":
        net, head, scaler = fit_strict(ds, idx, True, epochs, fusion, 0, log)
        scaler.save(scaler_path)
        model_path, head_path = out_dir / f"{version}.ckpt", out_dir / f"{version}.head.ckpt"
        ms.save_checkpoint(net, str(model_path))
        ms.save_checkpoint(head, str(head_path))
        return {"modelPath": str(model_path), "headPath": str(head_path), "scalerPath": str(scaler_path),
                "inputChannels": 1}
    x, y, _ = model_inputs(kind, ds, idx)
    scaler = Scaler.fit(x)
    x = scaler.transform(x)
    x, y = smote(x, y, 0)
    scaler.save(scaler_path)
    if kind == "rf-baseline":
        clf = RandomForestClassifier(n_estimators=300, min_samples_leaf=2, n_jobs=-1, random_state=0).fit(x[0], y)
        model_path = out_dir / f"{version}.pkl"
        joblib.dump(clf, model_path)
    else:
        net = train_net(kind, x, y, epochs=epochs, fusion=fusion, seed=0, log=log)
        model_path = out_dir / f"{version}.ckpt"
        ms.save_checkpoint(net, str(model_path))
    return {"modelPath": str(model_path), "scalerPath": str(scaler_path), "inputChannels": int(x[0].shape[1]) if x[0].ndim > 2 else None}


# ------------------------------------------------------------------ registry
class _RegistryLock:
    """Cross-process lock (lock file) so parallel training jobs never lose registry entries."""

    def __init__(self, timeout: float = 30.0):
        self.path = settings.registry_file.with_suffix(".lock")
        self.timeout = timeout
        self.fd = None

    def __enter__(self):
        import os
        deadline = time.time() + self.timeout
        while True:
            try:
                self.fd = os.open(str(self.path), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                return self
            except FileExistsError:
                if time.time() > deadline:          # stale lock from a killed process
                    self.path.unlink(missing_ok=True)
                    continue
                time.sleep(0.1)

    def __exit__(self, *exc):
        import os
        if self.fd is not None:
            os.close(self.fd)
        self.path.unlink(missing_ok=True)


_PATH_KEYS = ("modelPath", "scalerPath", "headPath")


def _portable(entry: dict) -> dict:
    """Registry paths are absolute on the machine that trained them; fall back to models_dir/<file name>."""
    for k in _PATH_KEYS:
        v = entry.get(k)
        if not v or (Path(v).is_absolute() and Path(v).exists()):
            continue
        local = settings.models_dir / re.split(r"[\\/]", v)[-1]
        if local.exists():
            entry[k] = str(local)
    return entry


def _relative(entry: dict) -> dict:
    """Artefacts inside models_dir are stored by file name so the registry works on any machine."""
    e = dict(entry)
    for k in _PATH_KEYS:
        v = e.get(k)
        if v and Path(v).is_absolute() and Path(v).parent.resolve() == settings.models_dir.resolve():
            e[k] = Path(v).name
    return e


def load_registry() -> list[dict]:
    if settings.registry_file.exists():
        try:
            return [_portable(e) for e in json.loads(settings.registry_file.read_text(encoding="utf-8"))]
        except json.JSONDecodeError:
            return []
    return []


def save_registry(entries: list[dict]) -> None:
    """Atomic write; guarantees at most one production model."""
    prod = [e for e in entries if e.get("production")]
    if len(prod) > 1:
        keep = prod[-1]["version"]
        for e in entries:
            e["production"] = e["version"] == keep
    tmp = settings.registry_file.with_suffix(".tmp")
    tmp.write_text(json.dumps([_relative(e) for e in entries], ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(settings.registry_file)


def upsert_registry(entry: dict) -> None:
    with _RegistryLock():
        reg = [e for e in load_registry() if e["version"] != entry["version"]]
        if entry.get("production"):
            for e in reg:
                e["production"] = False
        reg.append(entry)
        save_registry(reg)


def set_production(version: str, model_path: str | None = None) -> None:
    with _RegistryLock():
        reg = load_registry()
        for r in reg:
            r["production"] = r["version"] == version
            if r["version"] == version and model_path:
                r["modelPath"] = model_path
        save_registry(reg)
