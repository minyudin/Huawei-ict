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
  python simulator.py --transport iotda --iotda-host <接入地址> --iotda-device-id <device_id> \
      --iotda-secret <secret> --time-scale 20                                     # virtual patch on Huawei Cloud IoTDA

Transports
  --transport http  : heartbeat + chunk upload straight to the Java gateway (default)
  --transport iotda : MQTT(S) property reports to IoTDA ($oc/devices/{device_id}/sys/properties/report); the IoTDA
                      rule engine pushes them to POST /api/v1/integration/iotda/forward. See docs/MyoGuard_IoTDA接入说明.md
                      The virtual patch also accepts platform commands (service "control", sent from the IoTDA console
                      → 设备 → 命令): SET_STREAMING {"enabled": true|false}, SET_TIME_SCALE {"timeScale": 1..1000},
                      REPORT_STATUS {} — and answers on $oc/devices/{device_id}/sys/commands/response/request_id=...
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import hmac
import json
import ssl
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


def iotda_credentials(device_id: str, secret: str, now: float | None = None) -> tuple[str, str, str]:
    """IoTDA one-device-one-secret MQTT auth: ClientId {device_id}_0_0_{YYYYMMDDHH}, Username device_id,
    Password = HMAC-SHA256(key=timestamp, msg=secret) as hex (API reference: 设备连接鉴权)."""
    ts = time.strftime("%Y%m%d%H", time.gmtime(now))
    pwd = hmac.new(ts.encode(), secret.encode(), hashlib.sha256).hexdigest()
    return f"{device_id}_0_0_{ts}", device_id, pwd


def iotda_handle_command(c, device_id: str, topic: str, payload: bytes, ctrl: dict) -> None:
    """Platform command (IoTDA API: 平台命令下发). Updates ctrl and answers with result_code 0 / 1."""
    request_id = topic.rsplit("request_id=", 1)[-1] if "request_id=" in topic else ""
    try:
        cmd = json.loads(payload.decode("utf-8") or "{}")
    except ValueError:
        cmd = {}
    name = str(cmd.get("command_name", "")).upper()
    paras = cmd.get("paras") or {}
    code, result = 0, "ok"
    if name == "SET_STREAMING":
        ctrl["streaming"] = bool(paras.get("enabled", True))
        result = "streaming" if ctrl["streaming"] else "paused"
    elif name == "SET_TIME_SCALE":
        try:
            ts = float(paras.get("timeScale"))
        except (TypeError, ValueError):
            ts = 0.0
        if 0 < ts <= 1000:
            ctrl["time_scale"] = ts
            result = f"timeScale={ts:g}"
        else:
            code, result = 1, "timeScale must be within (0, 1000]"
    elif name == "REPORT_STATUS":
        ctrl["report_now"] = True
    else:
        code, result = 1, f"unknown command {name or '(none)'}"
    print(f"IoTDA command {name or '?'} {paras} -> {result}")
    if request_id:
        c.publish(f"$oc/devices/{device_id}/sys/commands/response/request_id={request_id}",
                  json.dumps({"result_code": code, "response_name": name or "COMMAND_RESPONSE", "paras": {"result": result}},
                             separators=(",", ":")), qos=0)


def iotda_connect(a, ctrl: dict):
    import paho.mqtt.client as mqtt  # only needed for --transport iotda

    client_id, user, pwd = iotda_credentials(a.iotda_device_id, a.iotda_secret)
    c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=client_id)
    c.username_pw_set(user, pwd)
    # commands carry a request_id the device cannot know in advance: subscribe with a wildcard
    c.on_connect = lambda cl, _u, _f, rc, _p=None: cl.subscribe(f"$oc/devices/{a.iotda_device_id}/sys/commands/#", qos=0)
    c.on_message = lambda cl, _u, msg: iotda_handle_command(cl, a.iotda_device_id, msg.topic, msg.payload, ctrl)
    if a.iotda_port != 1883:
        ctx = ssl.create_default_context(cafile=a.iotda_ca) if a.iotda_ca else ssl.create_default_context()
        c.tls_set_context(ctx)
    c.connect(a.iotda_host, a.iotda_port, keepalive=60)
    c.loop_start()
    return c


def iotda_report(c, device_id: str, service_id: str, props: dict) -> None:
    body = {"services": [{"service_id": service_id, "properties": props,
                          "event_time": time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())}]}
    c.publish(f"$oc/devices/{device_id}/sys/properties/report", json.dumps(body, separators=(",", ":")), qos=0)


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
    ap.add_argument("--transport", choices=["http", "iotda"], default="http")
    ap.add_argument("--iotda-host", help="IoTDA device access address (控制台 → 总览 → 接入信息)")
    ap.add_argument("--iotda-port", type=int, default=8883, help="8883 = MQTTS (default), 1883 = plain MQTT")
    ap.add_argument("--iotda-ca", help="CA file for MQTTS if the system store does not trust the IoTDA certificate")
    ap.add_argument("--iotda-device-id", help="device_id returned by IoTDA when the device was registered")
    ap.add_argument("--iotda-secret", help="IoTDA device secret (not the MyoGuard X-Device-Secret)")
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
    if a.transport == "iotda":
        if not (a.iotda_host and a.iotda_device_id and a.iotda_secret):
            ap.error("--transport iotda requires --iotda-host, --iotda-device-id and --iotda-secret")
        if a.follow:
            ap.error("--follow is HTTP-only; with --transport iotda the gateway routes data to the device's active session")
    elif a.follow and not a.device:
        ap.error("--follow requires --device and --secret")
    elif not a.follow and not (a.session and a.device):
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
    ctrl = {"streaming": True, "time_scale": a.time_scale, "report_now": False}  # changed by IoTDA platform commands
    mq = iotda_connect(a, ctrl) if a.transport == "iotda" else None
    if mq:
        print(f"IoTDA device {a.iotda_device_id} connected to {a.iotda_host}:{a.iotda_port}, reporting {len(channels)} ch")
    elif a.follow:
        print(f"device {a.device} online, waiting for a session (start one in 开始监测 → 连接设备)")
    else:
        print(f"streaming to session {a.session}: {len(channels)} ch, {a.fs} Hz, {a.chunk_ms} ms chunks, timeScale={a.time_scale}")
    try:
        while True:
            t_chunk = time.time()
            if mq and (t_chunk - last_hb > 5 or ctrl["report_now"]):
                iotda_report(mq, a.iotda_device_id, "status", {"battery": 90, "signal": -50, "firmwareVersion": "sim-1.2",
                                                               "streaming": ctrl["streaming"], "timeScale": ctrl["time_scale"]})
                last_hb, ctrl["report_now"] = t_chunk, False
            if mq and not ctrl["streaming"]:
                time.sleep(0.5)  # paused by SET_STREAMING; keep reporting status
                continue
            elif not mq and t_chunk - last_hb > (2 if a.follow and not a.session else 5):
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
                ch, _ = generate(st, n, ctrl["time_scale"], channels)
            if mq:
                iotda_report(mq, a.iotda_device_id, "emg", {
                    "sequence": seq, "samplingRate": a.fs, "timestamp": int(t_chunk * 1000),
                    "channels": {k: [round(float(x), 6) for x in v] for k, v in ch.items()}})
                res = {"bufferedSamples": "-"}
            else:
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
