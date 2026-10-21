"""Generate simulated sitting sessions for the Pangu forecast training set (docs/MyoGuard_盘古预测接入说明.md).

Each session runs the server-side simulator through the normal Java pipeline (windows -> AI -> risk), so the
exported features are exactly what the online forecast sees. Data is SIMULATED and must be labelled as such.

    python backend-ai/scripts/generate_forecast_sessions.py --login admin:admin123 --count 12 --normal 4
"""
import argparse
import time

import httpx


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8080/api/v1")
    ap.add_argument("--login", required=True, help="user:password of a RESEARCHER / ADMIN account")
    ap.add_argument("--count", type=int, default=12, help="PROLONGED_SITTING sessions")
    ap.add_argument("--normal", type=int, default=4, help="NORMAL (no fatigue build-up) sessions")
    ap.add_argument("--duration", type=int, default=3600, help="simulated seconds per session")
    ap.add_argument("--time-scale", type=float, default=30.0)
    ap.add_argument("--seed", type=int, default=101)
    a = ap.parse_args()

    user, pwd = a.login.split(":", 1)
    c = httpx.Client(base_url=a.base, timeout=30)
    tok = c.post("/auth/login", json={"username": user, "password": pwd}).json()["data"]["token"]
    c.headers["Authorization"] = f"Bearer {tok}"

    plan = [("PROLONGED_SITTING", a.seed + i) for i in range(a.count)] + \
           [("NORMAL", a.seed + 1000 + i) for i in range(a.normal)]
    for n, (profile, seed) in enumerate(plan, 1):
        r = c.post("/sessions", json={"protocol": profile, "samplingRate": 1000, "sourceType": "SIMULATION",
                                      "remarks": f"盘古预测训练数据（仿真）{profile} seed={seed}",
                                      "plannedDurationSeconds": a.duration}).json()
        sid = r["data"]["sessionId"]
        c.post(f"/sessions/{sid}/start").raise_for_status()
        c.post(f"/sessions/{sid}/simulation", json={"profile": profile, "timeScale": a.time_scale,
                                                    "startSecond": 0.0, "seed": seed}).raise_for_status()
        while True:
            time.sleep(5)
            s = c.get(f"/sessions/{sid}").json()["data"]
            if (s.get("durationSeconds") or 0) >= a.duration or s.get("status") not in ("RUNNING", "PAUSED"):
                break
        if s.get("status") in ("RUNNING", "PAUSED"):
            c.post(f"/sessions/{sid}/finish")
        print(f"[{n}/{len(plan)}] session {sid} {profile} seed={seed} duration={s.get('durationSeconds')}", flush=True)


if __name__ == "__main__":
    main()
