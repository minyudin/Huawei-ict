# MyoGuard 设备模拟器

模拟 EMG 贴片固件的行为：每 5 秒发送一次心跳，每 250 ms 上传一个数据块。它和真实硬件走**同一个接口**（`/api/v1/devices/{id}/heartbeat`、`/api/v1/emg/chunks`），使用 `X-Device-Secret` 鉴权。

硬件模型是论文 Fig.S19 的 FES 贴片：1 片贴在 L4–L5，共 12 个单极电极，对应 **CH1–CH12**。默认 CH1–CH6 在脊柱左侧，CH7–CH12 在右侧。模拟器也兼容 2 通道的 LEFT/RIGHT 会话。

```powershell
cd myoguard/simulator
# 自动登录 demo 账号，创建并启动 12 通道 Session，以 20 倍虚拟时间推送仿真久坐信号
..\backend-ai\.venv\Scripts\python.exe simulator.py --create-session --time-scale 20

# 兼容模式：创建 2 通道 LEFT/RIGHT Session
..\backend-ai\.venv\Scripts\python.exe simulator.py --create-session --channels LEFT,RIGHT --time-scale 20

# 推送到已有 Session（--channels 必须和该 Session 的通道一致，默认 CH1..CH12）
..\backend-ai\.venv\Scripts\python.exe simulator.py --session <sessionId> --device <deviceId> --secret demo-device-secret

# 模拟 Wi-Fi 固件：只认设备，靠心跳返回的 currentSessionId 自动接入工作台里开始的会话
..\backend-ai\.venv\Scripts\python.exe simulator.py --device <deviceId> --secret <deviceSecret> --follow --time-scale 20

# 回放 CSV（列名为 Session 的通道，例如 CH1..CH12；单位 mV）
..\backend-ai\.venv\Scripts\python.exe simulator.py --session <id> --device <id> --source csv --file my.csv --fs 1000
```

信号生成器与 `backend-ai/app/simulation/generator.py` 共用，采用 12 电极空间模型，复现论文中的现象：微弱静息肌电、MDF 随疲劳下降、5–10 Hz 多峰疲劳模式（占比约 6% → 15% → 12%，以某个电极为中心向周围扩散）、左右不对称。

Web 端的"一键仿真监测"使用 Java 内置的虚拟设备（`POST /api/v1/sessions/{id}/simulation`），效果相同，不需要运行本脚本。

## 华为云 IoTDA 模式（未在华为云联调）

`--transport iotda` 让仿真器作为虚拟贴片，用 MQTT(S) 一机一密接入 IoTDA，上报 `emg` / `status` 两个服务的属性。
IoTDA 规则引擎再把数据推送到网关 `POST /api/v1/integration/iotda/forward`。没有华为云账号时，可以用
`iotda_local_bridge.py` 加本地 Mosquitto 代替平台测试。依赖 `paho-mqtt`，配置和步骤见 `docs/MyoGuard_IoTDA接入说明.md`。

