"""Build a training dataset.

SIMULATED (paper-faithful synthetic prolonged sitting):
  python scripts/build_dataset.py --source sim [--subjects 16] [--step 8] [--version sim-sitting-v1]

REAL recordings (see app/training/dataset.py for the manifest format):
  python scripts/build_dataset.py --source real --manifest D:/emg/manifest.csv --version real-sitting-v1 [--step 2] [--min-sqi 40]

Example manifest.csv
  subject,path,samplingRate,unit,fatigueOnsetSecond,label
  S01,S01_sitting.csv,2000,mV,1650,
  S02,../../data/sessions/2109927837426798594,,mV,1500,
  S03,S03_rest.npy,1000,uV,,NORMAL

Then train on it:  python scripts/train_all.py --dataset real-sitting-v1
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.features.extract import MODE_STANDARD, MODE_STRICT  # noqa: E402
from app.training.dataset import build, build_from_recordings  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--source", choices=["sim", "real"], default="sim")
    ap.add_argument("--version")
    ap.add_argument("--subjects", type=int, default=16, help="sim: number of synthetic subjects")
    ap.add_argument("--step", type=float, help="seconds between window starts (sim default 8, real default 2)")
    ap.add_argument("--manifest", help="real: manifest CSV")
    ap.add_argument("--min-sqi", type=float, default=40.0, help="real: drop windows below this SQI (-1 keeps all)")
    ap.add_argument("--workers", type=int, default=12)
    ap.add_argument("--mode", choices=["standard", "paper-strict"], default="standard",
                    help="paper-strict: 2 kHz, 200-500 Hz-only views (for scripts/train_all.py --mode paper-strict)")
    a = ap.parse_args()
    mode = MODE_STRICT if a.mode == "paper-strict" else MODE_STANDARD
    suffix = "-strict" if mode == MODE_STRICT else ""

    if a.source == "sim":
        path = build(n_subjects=a.subjects, step_s=a.step or 8.0, version=a.version or f"sim-sitting{suffix}-v1",
                     workers=a.workers, mode=mode)
    else:
        if not a.manifest:
            ap.error("--manifest is required for --source real")
        path = build_from_recordings(a.manifest, a.version or f"real-sitting{suffix}-v1", step_s=a.step or 2.0,
                                     min_sqi=None if a.min_sqi < 0 else a.min_sqi, workers=a.workers, mode=mode)
    meta = json.loads((path / "meta.json").read_text(encoding="utf-8"))
    print(json.dumps({k: meta.get(k) for k in ("datasetVersion", "dataSource", "mode", "samplingRate", "subjects", "windows",
                                               "labelDistribution", "featureVersion", "path")}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
