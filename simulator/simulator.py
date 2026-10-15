"""MyoGuard device simulator — behaves exactly like the real EMG patch firmware will:
heartbeat + HTTP chunk upload to the Java backend (contract 5.7 / 8.1) using X-Device-Secret.

Hardware model: one FES patch at L4-L5 with 12 monopolar electrodes CH1..CH12 (paper Fig.S19); by default
CH1-CH6 lie left of the spine, CH7-CH12 right. Legacy 2-channel sessions (LEFT,RIGHT) are still supported.

Signal sources
  --source synthetic : paper-faithful prolonged-sitting generator (shared with backend-ai, spatial 12-electrode model)
  --source csv FILE  : replay a CSV whose columns are the session channels (e.g. CH1..CH12 or LEFT,RIGHT), in mV

Examples
  python simulator.py --create-session --time-scale 20                         # 12-channel session, demo account
  python simulator.py --create-session --channels LEFT,RIGHT --time-scale 20   # legacy 2-channel session
  python simulator.py --session 300001 --device 200001 --secret demo-device-secret --channels CH1,...,CH12
  python simulator.py --session 300001 --device 200001 --source csv --file data.csv
  python simulator.py --device 200001 --secret <secret> --follow --time-scale 20     # act like the Wi-Fi firmware
"""
from __future__ import annotations

import argparse
import csv
import sys
import time
from pathlib import Path

import httpx
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend-ai"))
from app.config import settings  # noqa: E402
from app.simulation.generator import generate, new_stream  # noqa: E402

DEFAULT_CHANNELS = ",".join(settings.layout.channels)


def api(client: httpx.Client, method: str, url: str, **kw):
    r = client.request(method, url, **kw)
    r.raise_for_status()
    body = r.json()
    if body.get("code") != 0:
        raise RuntimeError(f"{url}: {body}")
    return body["data"]


def csv_source(path: str, channels: list[str]) -> dict[str, np.ndarray]:
    cols: dict[str, list[float]] = {c: [] for c in channels}
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        lookup = {k.strip().upper(): k for k in (reader.fieldnames or [])}
        missing = [c for c in channels if c.upper() not in lookup]
        if missing:
            raise SystemExit(f"CSV lacks columns {missing} (has {list(lookup)})")
        for row in reader:
            for c in channels:
                cols[c].append(float(row[lookup[c.upper()]] or 0))
    return {c: np.asarray(v, np.float32) for c, v in cols.items()}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", default="http://localhost:8080/api/v1")
    ap.add_argument("--session")
    ap.add_argument("--device")
    ap.add_argument("--secret", default="demo-device-secret")
    ap.add_argument("--login", help="user:password, used with --create-session")
    ap.add_argument("--create-session", action="store_true")
    ap.add_argument("--follow", action="store_true",
                    help="behave like the Wi-Fi firmware: heartbeat, pick up currentSessionId, stream while it is set")
    ap.add_argument("--channels", default=DEFAULT_CHANNELS,
                    help="comma separated session channels (default: the 12-electrode patch CH1..CH12)")
    ap.add_argument("--source", choices=["synthetic", "csv"], default="synthetic")
    ap.add_argument("--file")
    ap.add_argument("--profile", default="PROLONGED_SITTING", choices=["PROLONGED_SITTING", "RECOVERY", "NORMAL"])
    ap.add_argument("--fs", type=int, default=1000)
    ap.add_argument("--chunk-ms", type=int, default=250)
    ap.add_argument("--time-scale", type=float, default=1.0)
    ap.add_argument("--start-second", type=float, default=0.0)
    ap.add_argument("--duration", type=float, default=0, help="wall seconds to run (0 = until Ctrl+C / end of file)")
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    channels = [c.strip().upper() for c in a.channels.split(",") if c.strip()]

    client = httpx.Client(timeout=15)
    if a.create_session:
        user, pwd = (a.login or "demo:demo123").split(":", 1)
        token = api(client, "POST", f"{a.base}/auth/login", json={"username": user, "password": pwd})["token"]
        h = {"Authorization": f"Bearer {token}"}
        dev = a.device or api(client, "GET", f"{a.base}/devices", headers=h, params={"page": 1, "pageSize": 1})["records"][0]["deviceId"]
        s = api(client, "POST", f"{a.base}/sessions", headers=h, json={
            "deviceId": dev, "protocol": a.profile, "samplingRate": a.fs, "channels": channels,
            "sourceType": "DEVICE", "remarks": "simulator.py"})
        api(client, "POST", f"{a.base}/sessions/{s['sessionId']}/start", headers=h)
        a.session, a.device = s["sessionId"], dev
        print(f"created and started session {a.session} on device {a.device} with {len(channels)} channels")
    if a.follow and not a.device:
        ap.error("--follow requires --device and --secret")
    if not a.follow and not (a.session and a.device):
        ap.error("--session and --device are required (or use --create-session / --follow)")

    dh = {"X-Device-Secret": a.secret}
    n = int(a.fs * a.chunk_ms / 1000)
    if a.source == "csv":
        if not a.file:
            ap.error("--file is required for --source csv")
        recorded = csv_source(a.file, channels)
        total = min(len(v) for v in recorded.values())
        pos = 0
    else:
        st = new_stream(a.seed, a.profile, a.fs, a.start_second)
    seq, t_start, last_hb = 0, time.time(), 0.0
    if a.follow:
        print(f"device {a.device} online, waiting for a session (start one in 开始监测 → 连接设备)")
    else:
        print(f"streaming to session {a.session}: {len(channels)} ch, {a.fs} Hz, {a.chunk_ms} ms chunks, timeScale={a.time_scale}")
    try:
        while True:
            t_chunk = time.time()
            if t_chunk - last_hb > (2 if a.follow and not a.session else 5):
                hb = api(client, "POST", f"{a.base}/devices/{a.device}/heartbeat", headers=dh,
                         json={"timestamp": int(t_chunk * 1000), "battery": 90, "signal": -50, "firmwareVersion": "sim-1.2"})
                last_hb = t_chunk
                if a.follow and hb.get("currentSessionId") != a.session:
                    a.session, seq = hb.get("currentSessionId"), 0
                    print(f"session -> {a.session}" if a.session else "session ended, waiting")
            if a.follow and not a.session:
                time.sleep(0.5)
                continue
            if a.source == "csv":
                if pos >= total:
                    break
                ch = {c: v[pos:pos + n] for c, v in recorded.items()}
                pos += n
            else:
                ch, _ = generate(st, n, a.time_scale, channels)
            try:
                res = api(client, "POST", f"{a.base}/emg/chunks", headers=dh, json={
                    "sessionId": a.session, "deviceId": a.device, "samplingRate": a.fs, "timestamp": int(t_chunk * 1000),
                    "sequence": seq, "channels": {k: [round(float(x), 6) for x in v] for k, v in ch.items()}})
            except (RuntimeError, httpx.HTTPStatusError) as e:
                if not a.follow:
                    raise
                print(f"chunk rejected ({e}), re-checking session")
                a.session, last_hb = None, 0.0
                continue
            seq += 1
            if seq % 40 == 0:
                vt = st.next_virtual if a.source == "synthetic" else pos / a.fs
                print(f"  seq={seq} virtual={vt:7.1f}s buffered={res.get('bufferedSamples')}")
            if a.duration and time.time() - t_start > a.duration:
                break
            time.sleep(max(0.0, a.chunk_ms / 1000 - (time.time() - t_chunk)))
    except KeyboardInterrupt:
        pass
    print(f"stopped after {seq} chunks")


if __name__ == "__main__":
    main()
