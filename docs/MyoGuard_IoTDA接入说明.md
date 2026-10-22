# MyoGuard IoTDA 接入说明（虚拟贴片）

> 状态：**已接入**（2026-10-23 在华为云 IoTDA 实测，标准版免费单元，北京四）。
> 实测：虚拟贴片以 MQTTS 连 `87a3fb78ad.st1.iotda-device.cn-north-4.myhuaweicloud.com:8883`，60 秒上报 239 块；规则引擎从 `124.70.4.247` 推送到 ECS 网关 247 次，全部 HTTP 200；会话收到 58 500 个采样点、出风险分；结束后 0.27 秒上传到 OBS。平台命令（`control` 服务）尚未在控制台下发测试。
> 注意：
> - 注册设备时填的「设备标识码」是 `huawei-dmy`，所以 MyoGuard 里另建了编号为 `huawei-dmy` 的设备并绑定到 demo。**两边的编号必须一致**。
> - 免费单元每天最多 1 万条消息，贴片每秒 4 条，单次演示请控制在 30 分钟以内。
> - 早期本地测试用 Mosquitto 加 `simulator/iotda_local_bridge.py` 代替 IoTDA 平台。
> 对应计划：《MyoGuard_华为云接入与新增开发计划》2.1。

## 1. 链路

```text
simulator.py --transport iotda          （虚拟贴片，MQTT(S) 一机一密）
  → IoTDA  $oc/devices/{device_id}/sys/properties/report
  → IoTDA 规则引擎「数据转发 → HTTP 推送」
  → POST /api/v1/integration/iotda/forward   （Java 网关，X-Iotda-Token 校验）
  → IngestService.ingestForwarded()          （和 HTTP 直连上传共用同一条窗口 / 推理 / 风险流程）
```

原有的 HTTP 直连（`/devices/{id}/heartbeat` + `/emg/chunks` + `X-Device-Secret`）不受影响，是默认方式。

## 2. 依据的官方文档（2026-10-19 查阅）

| 内容 | 文档 |
|---|---|
| MQTT 连接鉴权：ClientId、Username、Password 的生成规则 | 设备侧 MQTT 接口参考 → 设备连接鉴权（`api-iothub/iot_06_v5_3009.html`） |
| 属性上报的 Topic 和消息体 | 设备侧 MQTT 接口参考 → 设备属性上报（`iot_06_v5_3010.html`） |
| 设备状态变更通知（`device.status` / `update`） | 应用侧 API → 流转数据（`iot_06_v5_01201.html`） |
| 设备属性上报通知（`device.property` / `report`） | 应用侧 API → 流转数据（`iot_06_v5_01202.html`） |

鉴权规则：
- `ClientId = {device_id}_0_0_{YYYYMMDDHH}`，时间为 UTC，签名类型 0 表示 HMACSHA256 不校验时间戳；
- `Username = device_id`；
- `Password = HMACSHA256(key=时间戳, msg=secret)`，输出十六进制串。

仿真器的实现已经用文档里的示例核对过：secret `12345678`、时间戳 `2025041401`，算出的结果和文档给出的 `c75150e6…820a` 一致。

## 3. 改动文件

| 文件 | 改动 |
|---|---|
| `simulator/simulator.py` | 新增 `--transport iotda`、`--iotda-host/port/ca/device-id/secret`；新增 `iotda_credentials()`、`iotda_connect()`、`iotda_report()`。每 5 秒上报一次 `status` 服务，每个数据块上报一次 `emg` 服务。依赖 `paho-mqtt`（只有选 iotda 模式时才导入） |
| `simulator/iotda_local_bridge.py` | 新增。本地代替 IoTDA 平台：订阅 Mosquitto，按 IoTDA 推送格式转发给 Java；收到第一条消息时推 ONLINE，静默超过 `--offline-after` 秒推 OFFLINE |
| `backend-java/.../controller/IotdaController.java` | 新增 `POST /api/v1/integration/iotda/forward` |
| `backend-java/.../application/IotdaForwardService.java` | 新增。校验 token，用 `node_id` 找到设备，再按 `resource` 分别处理 |
| `backend-java/.../application/IngestService.java` | 新增 `ingestForwarded()`：复用 `activeRuntime()`，检查设备归属和采样率，然后走 `ingest()` |
| `backend-java/.../infrastructure/redis/DeviceOnlineService.java` | 新增 `offline()`、`markTransport()`；`DeviceLiveStatus` 增加 `transport` |
| `backend-java/.../application/DeviceService.java`、`vo/DeviceStatusVO.java` | 设备实时状态增加 `transport`（`HTTP` / `IOTDA`）；HTTP 心跳记为 `HTTP` |
| `backend-java/.../config/MyoGuardProperties.java`、`application.yml`、`WebMvcConfig.java` | 新增配置 `myoguard.iotda.*`；转发入口不走 JWT 拦截 |
| `backend-java/.../application/SystemService.java` | `/system/info` 的 `deployment` 增加 `iotdaEnabled` |
| `deploy/docker/docker-compose.backend.yml` | 传入 `MYOGUARD_IOTDA_ENABLED`、`MYOGUARD_IOTDA_FORWARD_TOKEN` |
| `frontend/.../devices/page.tsx`、`lib/types.ts` | 实时状态行显示「接入 华为云 IoTDA / HTTP 直连」 |
| `frontend/.../cloud/page.tsx` | 新增 IoTDA 节点：启用转发显示「转发入口已启用」，否则显示「规划中」 |

## 4. 数据映射

- **设备对应**：IoTDA 的 `notify_data.header.node_id` 对应 MyoGuard 的 `device.device_code`（唯一）。在 IoTDA 注册设备时，「设备标识码」要填成 MyoGuard 的设备编号，例如 `MYO-001`。数据库不需要改表。
- **会话对应**：设备不需要知道会话 ID。网关用 `SessionRepository.activeOnDevice()` 找到这台设备上正在进行的会话；没有会话时，数据丢弃，只刷新在线状态，返回结果里的 `sessionId` 为 null。
- **产品模型**（在 IoTDA 控制台建）：

| 服务 `service_id` | 属性 | 类型 | 说明 |
|---|---|---|---|
| `emg` | `sequence` | long | 块序号 |
| | `samplingRate` | int | Hz，必须和会话一致，否则返回 `SAMPLING_RATE_INVALID` |
| | `timestamp` | long | 设备时间，毫秒 |
| | `channels` | object | `{"CH1":[mV…], …, "CH12":[…]}`，每块 250 ms |
| `status` | `battery`、`signal`、`firmwareVersion`、`streaming`、`timeScale` | int / int / string / bool / decimal | 每 5 秒一次 |
| `control` | 无属性，只有命令（见下） | — | 平台 → 设备 |

**平台命令**（2026-10 新增，服务 `control`；在 IoTDA 控制台「设备 → 设备详情 → 命令」下发，主题格式按官方「平台命令下发」`iot_06_v5_3014`）：

| 命令 `command_name` | 参数 `paras` | 仿真器的动作 |
|---|---|---|
| `SET_STREAMING` | `enabled`（bool） | `false` 暂停上报肌电，只保留状态上报；`true` 恢复 |
| `SET_TIME_SCALE` | `timeScale`（decimal，0–1000） | 修改仿真倍速 |
| `REPORT_STATUS` | 无 | 立即上报一次 `status` |

仿真器订阅 `$oc/devices/{device_id}/sys/commands/#`，执行后在 `.../sys/commands/response/request_id={request_id}` 回复 `result_code`（0 成功、1 失败）。命令只在 `--transport iotda` 模式下生效。

## 5. 转发入口

`POST /api/v1/integration/iotda/forward`

- 不需要 JWT。token 二选一：请求头 `X-Iotda-Token: <token>`，或查询参数 `?token=<token>`。IoTDA 的 HTTP 推送能否自定义请求头没有核实，所以支持查询参数，写在推送 URL 里就行。
- 请求体就是 IoTDA 原始推送格式，只处理 `device.status/update` 和 `device.property/report` 两种：
  - `device.status`：`ONLINE` 刷新在线状态；其余状态（`OFFLINE` / `ABNORMAL` / `FROZEN`）立即清除 Redis 里的在线状态。
  - `device.property`：`status` 服务当作心跳处理，`emg` 服务当作数据块处理。
- 返回：`{"code":0,"data":{"deviceId","resource","transport":"IOTDA","sessionId"?,"status"?}}`
- 错误码：
  - `1002`：token 错误或缺失；
  - `1003`：未启用（`enabled=false`）；
  - `3001`：`node_id` 找不到对应设备；
  - `1001`：`resource` 不支持或缺少 `node_id`；
  - 其余错误码和 `/emg/chunks` 相同。

## 6. 配置

| 变量 | 默认值 | 说明 |
|---|---|---|
| `MYOGUARD_IOTDA_ENABLED` | `false` | 不开启时，转发入口一律拒绝 |
| `MYOGUARD_IOTDA_FORWARD_TOKEN` | 空 | 和规则引擎推送 URL 里的 token 保持一致。为空时拒绝所有请求。不要提交到仓库 |

仿真器的 IoTDA 设备密钥通过命令行参数传入，不写进文件。云架构页只有在两个变量都配置后，才显示「转发入口已启用」。这个状态**只说明网关这边已经准备好**，不代表 IoTDA 真的在推送数据。

## 7. 本地验证（无华为云账号）

```bash
docker run -d --name mqtt -p 1883:1883 eclipse-mosquitto:2 mosquitto -c /mosquitto-no-auth.conf
export MYOGUARD_IOTDA_FORWARD_TOKEN=$(python3 -c "import secrets;print(secrets.token_hex(16))")
MYOGUARD_IOTDA_ENABLED=true docker compose -f deploy/docker/docker-compose.backend.yml up -d backend-java
pip install paho-mqtt==2.1.0 httpx
python simulator/iotda_local_bridge.py --node-id MYO-001
python simulator/simulator.py --transport iotda --iotda-host 127.0.0.1 --iotda-port 1883 \
    --iotda-device-id local_MYO-001 --iotda-secret x --create-session --time-scale 20 --duration 45
```

2026-10-19 在本机实测的结果：
- 不带 token 返回 `1002`；`node_id` 不存在返回 `3001`。
- 45 秒共 181 个数据块，经 MQTT 到桥接再到网关，会话生成 44 个风险点。设备实时状态 `transport=IOTDA`，`/system/info` 返回 `iotdaEnabled=true`。
- 没有会话时上报 10 秒后停止：上报期间状态为 `ONLINE`，接入方式为 `IOTDA`；停止后 17 秒设备页显示 `OFFLINE`。桥接设置的是静默 15 秒后推送 OFFLINE。
- **会话进行中断线**：Redis 里的实时状态会被清除，接入方式一栏消失，但设备状态仍显示「使用中」（BUSY）。这是 `DeviceService.statusOf()` 原有的规则（有进行中的会话就显示 BUSY），HTTP 直连也一样，本次没有改。

## 8. 华为云联调步骤（待做，需要 IoTDA 实例）

1. 在 IoTDA 控制台创建产品（协议 MQTT，数据格式 JSON），按第 4 节建 `emg`、`status` 两个服务。
2. 注册设备，设备标识码填 `MYO-001`，记下返回的 `device_id` 和 `secret`。
3. 在「规则 → 数据转发」新建两条规则：「设备属性上报」和「设备状态变更」，转发目标选 HTTP 推送，地址为 `https://<公网域名>/api/v1/integration/iotda/forward?token=<token>`。
4. 网关设置 `MYOGUARD_IOTDA_ENABLED=true` 和 token，然后运行：
   `python simulator/simulator.py --transport iotda --iotda-host <接入地址> --iotda-device-id <device_id> --iotda-secret <secret> --create-session --time-scale 20`
5. 验收：IoTDA 控制台能看到设备在线和消息；会话正常出风险曲线；停止上报后，设备页 30 秒内显示离线。

**未核实的事项**，联调时要确认：
- 单条 MQTT 消息的大小上限。12 通道 × 250 点的 JSON 约 30 KB；
- 上报频率限制和计费。每秒 4 条属性上报；
- HTTP 推送是否要求 HTTPS 和可信证书、能否自定义请求头；
- 平台判定设备离线的时间（和 MQTT keepalive 有关，仿真器设为 60 秒）。

不管平台多久推送 OFFLINE，网关这边都有兜底：最后一条数据超过 30 秒（`device-online-ttl-seconds`），在线状态就会过期。

## 9. 不在本次范围

设备影子、OTA、X.509 证书接入、IoTDA 应用侧 API（用 AK/SK 查询设备）都没有做。
