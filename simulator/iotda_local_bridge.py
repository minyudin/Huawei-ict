"""Local stand-in for the IoTDA rule engine, for testing without a Huawei Cloud account.

Subscribes to a local MQTT broker (e.g. eclipse-mosquitto) on $oc/devices/+/sys/properties/report and re-posts each
report to the Java gateway in the IoTDA "设备属性上报通知" (device.property / report) push format. It also sends a
"设备状态变更通知" (device.status / update) ONLINE on the first message and OFFLINE after --offline-after seconds of
silence. It does NOT verify MQTT credentials and is not IoTDA; it only reproduces the push body, so the gateway path
can be tested end to end. On real IoTDA, the platform itself does both jobs.

    docker run -d --name mqtt -p 1883:1883 eclipse-mosquitto:2 mosquitto -c /mosquitto-no-auth.conf
    MYOGUARD_IOTDA_FORWARD_TOKEN=... python iotda_local_bridge.py --node-id MYO-001
    python simulator.py --transport iotda --iotda-host 127.0.0.1 --iotda-port 1883 \
        --iotda-device-id local_MYO-001 --iotda-secret any --time-scale 20
"""
from __future__ import annotations

import argparse
import json
import os
import threading
import time
import uuid

import httpx
import paho.mqtt.client as mqtt


def push(client: httpx.Client, url: str, token: str, resource: str, event: str, device_id: str, node_id: str,
         body: dict) -> None:
    now = time.gmtime()
    msg = {"resource": resource, "event": event, "event_time": time.strftime("%Y%m%dT%H%M%SZ", now),
           "request_id": str(uuid.uuid4()),
           "notify_data": {"header": {"device_id": device_id, "node_id": node_id, "product_id": "local"},
                           "body": body}}
    r = client.post(url, json=msg, headers={"X-Iotda-Token": token})
    if r.status_code != 200 or r.json().get("code") not in (0, "0", 200, None):
        print(f"{resource}: HTTP {r.status_code} {r.text[:200]}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--broker", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=1883)
    ap.add_argument("--forward", default="http://localhost:8080/api/v1/integration/iotda/forward")
    ap.add_argument("--token", default=os.environ.get("MYOGUARD_IOTDA_FORWARD_TOKEN", ""))
    ap.add_argument("--node-id", required=True, help="IoTDA node_id = MyoGuard deviceCode (e.g. MYO-001)")
    ap.add_argument("--offline-after", type=float, default=15, help="seconds without messages before OFFLINE")
    a = ap.parse_args()
    if not a.token:
        ap.error("--token or MYOGUARD_IOTDA_FORWARD_TOKEN is required")

    http = httpx.Client(timeout=15)
    state = {"device": None, "last": 0.0, "online": False, "count": 0}
    lock = threading.Lock()

    def on_message(_c, _u, m):
        device_id = m.topic.split("/")[2]
        report = json.loads(m.payload)
        with lock:
            if not state["online"]:
                push(http, a.forward, a.token, "device.status", "update", device_id, a.node_id, {"status": "ONLINE"})
                state["online"] = True
                print(f"{device_id} ONLINE")
            state["device"], state["last"] = device_id, time.time()
            push(http, a.forward, a.token, "device.property", "report", device_id, a.node_id,
                 {"services": report.get("services", [])})
            state["count"] += 1
            if state["count"] % 40 == 0:
                print(f"  forwarded {state['count']} reports")

    c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="myoguard-local-bridge")
    c.on_message = on_message
    c.connect(a.broker, a.port)
    c.subscribe("$oc/devices/+/sys/properties/report")
    c.loop_start()
    print(f"bridging {a.broker}:{a.port} -> {a.forward}")
    try:
        while True:
            time.sleep(1)
            with lock:
                if state["online"] and time.time() - state["last"] > a.offline_after:
                    push(http, a.forward, a.token, "device.status", "update", state["device"], a.node_id,
                         {"status": "OFFLINE"})
                    state["online"] = False
                    print(f"{state['device']} OFFLINE")
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
