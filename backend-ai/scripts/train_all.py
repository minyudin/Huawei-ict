"""Build (if needed) the dataset and train / evaluate the models.

usage:
  python scripts/train_all.py [--only paper-multiview,simple-1dcnn,rf-baseline] [--skip-ablation]
                              [--epochs 20] [--folds 5] [--dataset sim-sitting-v1]
  python scripts/train_all.py --mode paper-strict [--dataset sim-sitting-strict-v1]

--mode standard     (default) bilateral multi-band views at 1 kHz, subject-grouped stratified 5-fold, SMOTE on inputs.
                    Trains paper-multiview-v1 (production), simple-1dcnn-v1, rf-baseline-v1.
--mode paper-strict paper protocol (sec 4.7 / S20): 2 kHz, 200-500 Hz-only views, single-channel samples,
                    plain stratified 5-fold, two-stage training with SMOTE on the fused features.
                    Trains paper-multiview-strict-v1 only (registered, not production by default); its CV result
                    is the number to compare with the paper's 88.73 % (Table S1) and its ablation with Table S2.
Outputs (myoguard/data/models/): *.ckpt|*.pkl, *.head.ckpt (strict), *.scaler.npz, *.evaluation.json,
*.ablation.json, model_registry.json
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import settings  # noqa: E402
from app.features.extract import MODE_STANDARD, MODE_STRICT, feature_version  # noqa: E402
from app.training import dataset as dsmod  # noqa: E402
from app.training.trainer import ablation, cross_validate, load_registry, train_final, upsert_registry  # noqa: E402

MODELS = {
    "paper-multiview": {"version": "paper-multiview-v1", "name": "论文多视图三分支网络（A2+B2+C2）", "framework": "MINDSPORE",
                        "architecture": "MULTI_VIEW_BRANCH_SA"},
    "simple-1dcnn": {"version": "simple-1dcnn-v1", "name": "轻量 1D CNN 基线", "framework": "MINDSPORE",
                     "architecture": "SIMPLE_1D_CNN"},
    "rf-baseline": {"version": "rf-baseline-v1", "name": "手工特征 + 随机森林基线", "framework": "SKLEARN",
                    "architecture": "RANDOM_FOREST"},
}
STRICT_MODEL = {"version": "paper-multiview-strict-v1", "name": "论文多视图网络（论文严格模式：2 kHz / 单通道 / 分层五折 / 融合特征 SMOTE）",
                "framework": "MINDSPORE", "architecture": "MULTI_VIEW_BRANCH_SA"}


def log(msg: str) -> None:
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def ensure_dataset(version: str, mode: str) -> dsmod.Dataset:
    exists = (settings.datasets_dir / version / "data.npz").exists()
    meta_file = settings.datasets_dir / version / "meta.json"
    meta = json.loads(meta_file.read_text(encoding="utf-8")) if meta_file.exists() else {}
    wrong_mode = exists and meta.get("mode", MODE_STANDARD) != mode
    if not exists or wrong_mode or dsmod.is_stale(version):
        if meta.get("dataSource") == "REAL":
            raise SystemExit(f"dataset {version} must be rebuilt for mode {mode} / feature version {feature_version(mode)}: "
                             f"python scripts/build_dataset.py --source real --manifest <manifest.csv> --version {version}"
                             f"{' --mode paper-strict' if mode == MODE_STRICT else ''}")
        if not version.startswith("sim"):
            raise SystemExit(f"dataset {version} not found; build it first with scripts/build_dataset.py")
        reason = "missing" if not exists else ("different mode" if wrong_mode else "stale feature version")
        log(f"building SIMULATED dataset {version} [{mode}] ({reason}) ...")
        dsmod.build(version=version, mode=mode)
    ds = dsmod.load(version)
    log(f"dataset {version} [{ds.meta.get('mode', MODE_STANDARD)}, {ds.meta.get('samplingRate')} Hz]: "
        f"{len(ds.y)} windows, labels={ds.meta['labelDistribution']}")
    return ds


def register(info: dict, kind: str, ds: dsmod.Dataset, dataset_version: str, ev: dict, art: dict, epochs: int,
             mode: str, default_production: bool) -> None:
    prev = {e["version"]: e for e in load_registry()}.get(info["version"], {})
    upsert_registry({
        **info,
        "kind": kind,
        "task": "FATIGUE_BINARY_CLASSIFICATION",
        "classes": ["NORMAL", "FATIGUE"],
        "mode": mode,
        "datasetVersion": dataset_version,
        "dataSource": ds.meta.get("dataSource", "SIMULATED"),
        "samplingRate": ds.meta.get("samplingRate"),
        "fusion": "A2+B2+C2" if kind == "paper-multiview" else None,
        "windowSeconds": 2.0,
        "featureVersion": ds.meta.get("featureVersion", feature_version(mode)),
        "evaluationProtocol": ev.get("split"),
        "smoteStage": ev.get("smoteStage"),
        "epochs": epochs,
        **{k: Path(v).name if k.endswith("Path") else v for k, v in art.items()},   # portable: resolved against models_dir
        "metrics": {k: ev[k] for k in ("accuracy", "precision", "recall", "f1", "auc")},
        "trainedAt": time.strftime("%Y-%m-%dT%H:%M:%S+08:00"),
        "production": prev.get("production", default_production),
    })


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mode", choices=["standard", "paper-strict"], default="standard")
    ap.add_argument("--only", default="paper-multiview,simple-1dcnn,rf-baseline")
    ap.add_argument("--skip-ablation", action="store_true")
    ap.add_argument("--epochs", type=int, default=20)
    ap.add_argument("--folds", type=int, default=5)
    ap.add_argument("--dataset")
    args = ap.parse_args()

    if args.mode == "paper-strict":
        version = args.dataset or "sim-sitting-strict-v1"
        ds = ensure_dataset(version, MODE_STRICT)
        info = STRICT_MODEL
        log(f"=== {info['version']}: {args.folds}-fold CV (paper protocol) ===")
        ev = cross_validate("paper-multiview", ds, folds=args.folds, use_smote=True, epochs=args.epochs, log=log, mode=MODE_STRICT)
        ev["modelVersion"] = info["version"]
        ev["paperReference"] = {"accuracy": 0.8873, "f1": 0.9457, "truePositive": 0.8122, "trueNegative": 0.95}
        (settings.models_dir / f"{info['version']}.evaluation.json").write_text(json.dumps(ev, ensure_ascii=False, indent=2), encoding="utf-8")
        log(f"CV {info['version']}: acc={ev['accuracy']:.4f} f1={ev['f1']:.4f} auc={ev['auc']:.4f} (paper: acc 0.8873, f1 0.9457)")
        log(f"=== {info['version']}: final two-stage training on all data ===")
        art = train_final("paper-multiview", ds, info["version"], epochs=args.epochs + 5, log=log, mode=MODE_STRICT)
        register(info, "paper-multiview", ds, version, ev, art, args.epochs + 5, MODE_STRICT, default_production=False)
        if not args.skip_ablation:
            log("=== fusion ablation, paper protocol (Table S2) ===")
            ab = ablation(ds, epochs=max(10, int(args.epochs * 0.75)), log=log, mode=MODE_STRICT)
            ab["modelVersion"] = info["version"]
            (settings.models_dir / f"{info['version']}.ablation.json").write_text(json.dumps(ab, ensure_ascii=False, indent=2), encoding="utf-8")
        log("done")
        return

    version = args.dataset or "sim-sitting-v1"
    ds = ensure_dataset(version, MODE_STANDARD)
    for kind in [k.strip() for k in args.only.split(",") if k.strip()]:
        info = MODELS[kind]
        epochs = args.epochs if kind == "paper-multiview" else max(10, int(args.epochs * 0.75))
        log(f"=== {info['version']}: {args.folds}-fold CV ===")
        ev = cross_validate(kind, ds, folds=args.folds, use_smote=True, epochs=epochs, log=log, mode=MODE_STANDARD)
        ev["modelVersion"] = info["version"]
        (settings.models_dir / f"{info['version']}.evaluation.json").write_text(json.dumps(ev, ensure_ascii=False, indent=2), encoding="utf-8")
        log(f"CV {info['version']}: acc={ev['accuracy']:.4f} f1={ev['f1']:.4f} auc={ev['auc']:.4f}")
        log(f"=== {info['version']}: final training on all data ===")
        final_epochs = ev.get("suggestedEpochs") or epochs + 5
        art = train_final(kind, ds, info["version"], epochs=final_epochs, log=log, mode=MODE_STANDARD)
        register(info, kind, ds, version, ev, art, final_epochs, MODE_STANDARD, default_production=kind == "paper-multiview")

    if not args.skip_ablation and "paper-multiview" in args.only:
        log("=== fusion ablation (Table S2 analogue, subject-grouped) ===")
        ab = ablation(ds, epochs=max(10, int(args.epochs * 0.75)), log=log, mode=MODE_STANDARD)
        ab["modelVersion"] = "paper-multiview-v1"
        (settings.models_dir / "paper-multiview-v1.ablation.json").write_text(json.dumps(ab, ensure_ascii=False, indent=2), encoding="utf-8")
    log("done")


if __name__ == "__main__":
    main()
