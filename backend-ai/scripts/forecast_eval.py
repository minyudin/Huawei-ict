"""Held-out evaluation of "minutes until high risk" (docs/MyoGuard_盘古预测接入说明.md).

Input: the training CSV from GET /api/v1/research/forecast-dataset.csv (session_id, ts, features, risk_score).
At every anchor point whose current risk is below the HIGH threshold, the truth is the first future grid step
(within the horizon) where risk_score >= threshold; anchors that never reach it inside the horizon are "censored".

Predictors
  local : GradientBoosting on current features + recent deltas, grouped K-fold by session (comparison baseline)
  pangu : the deployed Pangu-Predict-Reg-TS service, called with the same context the Java gateway sends
          (auth from env PANGU_API_KEY -> X-Apig-AppCode, or PANGU_TOKEN -> X-Auth-Token)

Metrics (minutes): MAE over anchors that do reach HIGH within the horizon (predictions capped at the horizon),
hit rate (predicted within horizon | truth within horizon) and false-alarm rate (predicted within horizon | censored).
Write the Pangu MAE into MYOGUARD_FORECAST_MAE_MINUTES only if it is acceptable.

    python backend-ai/scripts/forecast_eval.py data.csv --predictor local
    python backend-ai/scripts/forecast_eval.py data.csv --predictor pangu --pangu-url https://.../ --max-anchors 300
"""
import argparse
import json
import os
import sys

import numpy as np
import pandas as pd

TARGET = "risk_score"
COLUMNS = ["sit_min", "mdf", "psa5to10", "mpr", "fatigue_p", "base_dev", TARGET]


def anchors(df: pd.DataFrame, ctx: int, horizon: int, thr: float):
    for sid, g in df.groupby("session_id", sort=False):
        risk = g[TARGET].to_numpy()
        for i in range(ctx - 1, len(g) - 1):
            if risk[i] >= thr:
                continue
            fut = risk[i + 1:i + 1 + horizon]
            hit = np.nonzero(fut >= thr)[0]
            yield sid, g, i, (int(hit[0]) + 1 if len(hit) else None)


def first_cross(pred, thr):
    idx = np.nonzero(np.asarray(pred, dtype=float) >= thr)[0]
    return int(idx[0]) + 1 if len(idx) else None


def local_features(g: pd.DataFrame, i: int) -> list:
    x = g[COLUMNS].to_numpy(dtype=float)
    cur = x[i]
    d5 = cur - x[max(0, i - 5)]
    d10 = cur - x[max(0, i - 10)]
    return list(cur) + list(d5) + list(d10)


def eval_local(rows, horizon: int, folds: int):
    from sklearn.ensemble import GradientBoostingRegressor
    from sklearn.model_selection import GroupKFold
    X = np.array([local_features(g, i) for _, g, i, _ in rows])
    y = np.array([t if t is not None else horizon + 1 for *_, t in rows], dtype=float)
    groups = np.array([sid for sid, *_ in rows])
    pred = np.zeros_like(y)
    for tr, te in GroupKFold(n_splits=min(folds, len(set(groups)))).split(X, y, groups):
        m = GradientBoostingRegressor(random_state=0).fit(X[tr], y[tr])
        pred[te] = m.predict(X[te])
    return [None if p > horizon + 0.5 else max(1, int(round(p))) for p in pred]


def eval_pangu(rows, ctx: int, horizon: int, thr: float, url: str):
    import httpx
    headers = {"Content-Type": "application/json"}
    if os.environ.get("PANGU_API_KEY"):
        headers["X-Apig-AppCode"] = os.environ["PANGU_API_KEY"]
    elif os.environ.get("PANGU_TOKEN"):
        headers["X-Auth-Token"] = os.environ["PANGU_TOKEN"]
    else:
        sys.exit("set PANGU_API_KEY or PANGU_TOKEN")
    url = url if url.endswith("/") else url + "/"
    out = []
    with httpx.Client(timeout=30) as c:
        for _, g, i, _ in rows:
            tail = g.iloc[i - ctx + 1:i + 1]
            body = {"context_len": ctx, "prediction_len": horizon,
                    "data": [{"context": {col: tail[col].astype(float).tolist() for col in COLUMNS}}]}
            r = c.post(url, headers=headers, json=body)
            r.raise_for_status()
            out.append(first_cross(r.json()["data"][0]["prediction"][TARGET], thr))
    return out


def metrics(rows, pred, horizon: int, step: float) -> dict:
    to_min = step / 60.0
    err, hits, events, fa, censored = [], 0, 0, 0, 0
    for (*_, t), p in zip(rows, pred):
        if t is None:
            censored += 1
            fa += p is not None
            continue
        events += 1
        hits += p is not None
        err.append(abs((p if p is not None else horizon) - t) * to_min)
    return {
        "anchors": len(rows), "eventAnchors": events, "censoredAnchors": censored,
        "maeMinutes": round(float(np.mean(err)), 2) if err else None,
        "hitRate": round(hits / events, 3) if events else None,
        "falseAlarmRate": round(fa / censored, 3) if censored else None,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("csv")
    ap.add_argument("--predictor", choices=["local", "pangu"], default="local")
    ap.add_argument("--step-seconds", type=float, default=30)
    ap.add_argument("--context-len", type=int, default=48)
    ap.add_argument("--prediction-len", type=int, default=32)
    ap.add_argument("--threshold", type=float, default=61)
    ap.add_argument("--folds", type=int, default=5)
    ap.add_argument("--pangu-url")
    ap.add_argument("--test-sessions", help="comma separated session_ids held out from Pangu training (pangu mode)")
    ap.add_argument("--max-anchors", type=int, default=0, help="subsample anchors (pangu mode: limits API calls)")
    ap.add_argument("--out")
    a = ap.parse_args()

    df = pd.read_csv(a.csv, dtype={"session_id": str})
    if a.test_sessions:
        df = df[df["session_id"].isin(a.test_sessions.split(","))]
    rows = list(anchors(df, a.context_len, a.prediction_len, a.threshold))
    if a.max_anchors and len(rows) > a.max_anchors:
        keep = np.linspace(0, len(rows) - 1, a.max_anchors).astype(int)
        rows = [rows[k] for k in keep]
    if not rows:
        sys.exit("no anchors: sessions shorter than context_len or never below threshold")
    if a.predictor == "local":
        pred = eval_local(rows, a.prediction_len, a.folds)
    else:
        if not a.pangu_url:
            sys.exit("--pangu-url is required")
        pred = eval_pangu(rows, a.context_len, a.prediction_len, a.threshold, a.pangu_url)
    rep = {"predictor": a.predictor, "sessions": int(df["session_id"].nunique()), "rows": int(len(df)),
           "stepSeconds": a.step_seconds, "contextLen": a.context_len, "predictionLen": a.prediction_len,
           "horizonMinutes": a.prediction_len * a.step_seconds / 60, **metrics(rows, pred, a.prediction_len, a.step_seconds)}
    print(json.dumps(rep, ensure_ascii=False, indent=2))
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(rep, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
