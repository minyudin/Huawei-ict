# MyoGuard 完整接口文档 v1.1（统一版）

> v1.1 变更：服务地址与本地实际环境对齐；新增设备密钥鉴权、仿真数据源、Dashboard 汇总、科研评估触发、知识服务内部接口；模型版本统一为 `paper-multiview-v1`；预处理改为三条通路。统一口径见《MyoGuard_文档统一基线.md》。

> 项目：MyoGuard——基于柔性肌电感知与 CNN 的腰部神经肌肉疲劳早期监测与智能干预系统  
> 文档定位：冻结 Java、Python、前端三方之间的接口契约，后端优先按本接口文档一次性实现，前端在后端封板后直接对接。  
> 原则：**前端只访问 Java；Java 统一负责业务、鉴权、数据库、Redis、WebSocket 与风险规则；Python 只负责信号处理、特征、模型与推理。**

---

# 1. 总体约定

## 1.1 服务地址

本地开发建议：

```text
Java API      http://localhost:8080/api/v1
Java WS       ws://localhost:8080/ws
Python AI     http://127.0.0.1:8000/internal/v1
Knowledge     http://127.0.0.1:8001/internal/v1   # 默认实现；可替换 MaxKB
Frontend      http://localhost:3000
MySQL         127.0.0.1:3307（Java 内部使用）
Redis         127.0.0.1:6379（Java 内部使用，带密码）
```

华为云部署后由 Nginx 统一代理：

```text
/api/*    → Spring Boot
/ws/*     → Spring Boot WebSocket
/         → Next.js
```

Python AI 与知识服务不直接暴露公网。

---

## 1.2 统一返回结构

Java 所有 HTTP 接口统一返回：

```json
{
  "code": 0,
  "message": "success",
  "data": {},
  "timestamp": 1791900000000
}
```

约定：

```text
code = 0        成功
code != 0       失败
```

分页：

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "records": [],
    "page": 1,
    "pageSize": 20,
    "total": 100,
    "pages": 5
  }
}
```

---

## 1.3 鉴权

除登录、注册、系统健康检查、设备数据入口的特殊鉴权接口外，其余接口默认：

```http
Authorization: Bearer <JWT_TOKEN>
```

设备侧接口（`/devices/{deviceId}/heartbeat`、`/emg/chunks`）额外接受设备密钥：

```http
X-Device-Secret: <deviceSecret>
```

`deviceSecret` 在设备注册时返回一次，Java 只保存它的哈希值。

角色第一版只保留：

```text
USER
RESEARCHER
ADMIN
```

不做复杂 RBAC。

---

## 1.4 ID 规范

业务主键统一使用字符串 Long/Snowflake 输出，前端一律按 string 处理：

```json
{
  "sessionId": "190001234567890001"
}
```

避免 JavaScript 大整数精度问题。

---

## 1.5 时间规范

HTTP 返回优先使用 ISO 8601：

```text
2026-10-13T14:30:00+08:00
```

实时采样消息使用毫秒时间戳：

```text
1791873000123
```

---

# 2. 统一枚举

## 2.1 SessionStatus

```text
CREATED
RUNNING
PAUSED
FINISHED
CANCELLED
ERROR
```

## 2.2 DeviceStatus

```text
ONLINE
OFFLINE
BUSY
ERROR
```

## 2.3 FatigueLabel

第一版：

```text
NORMAL
FATIGUE
```

兼容未来：

```text
MILD_FATIGUE
SEVERE_FATIGUE
```

## 2.4 RiskLevel

```text
LOW
MEDIUM
HIGH
```

默认规则：

```text
0–30   LOW
31–60  MEDIUM
61–100 HIGH
```

## 2.5 ChannelType

```text
CH1 CH2 CH3 CH4 CH5 CH6 CH7 CH8 CH9 CH10 CH11 CH12   # FES 贴片的 12 个电极（默认）
LEFT RIGHT                                           # 兼容：双通道会话
```

硬件口径：

- 采集贴片为论文 Fig.S19 的 FES 网状电极贴片，**1 片贴在 L4–L5、共 12 个单极电极**（两排交错各 6 个）；
- 默认 `CH1–CH6` 位于脊柱左侧（左组）、`CH7–CH12` 位于右侧（右组）。电极布置不同时，在 AI 服务中用 `MYOGUARD_AI_LEFT_CHANNELS` / `MYOGUARD_AI_RIGHT_CHANNELS` 配置，接口不变；
- 创建 Session 时如果不传 `channels`，默认就是 `CH1–CH12`；
- 仍然支持 `LEFT/RIGHT` 双通道会话（旧设备、当前前端演示）。AI 服务会把每一侧的信号分摊到该侧的 6 个电极位置后再送入模型。

双侧指标的含义（12 通道时）：`rmsLeft` / `rmsRight`、`mdfLeft` / `mdfRight` 是左组、右组电极的平均值；`symmetryIndex` 由两组的平均 RMS 计算；`correlation` 是两组平均信号包络的相关系数。

---

# 3. Auth 认证接口

## 3.1 用户注册

```http
POST /api/v1/auth/register
```

请求：

```json
{
  "username": "jinyu",
  "password": "12345678",
  "nickname": "刘谨瑜",
  "email": "user@example.com"
}
```

返回：

```json
{
  "userId": "190001",
  "username": "jinyu",
  "nickname": "刘谨瑜"
}
```

---

## 3.2 登录

```http
POST /api/v1/auth/login
```

请求：

```json
{
  "username": "jinyu",
  "password": "12345678"
}
```

返回：

```json
{
  "token": "jwt-token",
  "expiresIn": 86400,
  "user": {
    "userId": "190001",
    "username": "jinyu",
    "nickname": "刘谨瑜",
    "role": "USER"
  }
}
```

---

## 3.3 当前用户

```http
GET /api/v1/auth/me
```

返回当前登录用户基本信息。

---

## 3.4 退出登录

```http
POST /api/v1/auth/logout
```

第一版本质为前端清 token；如果使用 Redis token blacklist，可由后端同时失效。

---

# 4. User 用户与健康档案

## 4.1 获取用户资料

```http
GET /api/v1/users/{userId}
```

返回：

```json
{
  "userId": "190001",
  "nickname": "刘谨瑜",
  "gender": "MALE",
  "age": 22,
  "heightCm": 175.0,
  "weightKg": 65.0,
  "occupation": "Student"
}
```

---

## 4.2 更新用户资料

```http
PUT /api/v1/users/{userId}
```

支持更新 nickname、gender、age、heightCm、weightKg、occupation。

---

## 4.3 获取健康档案

```http
GET /api/v1/users/{userId}/health-profile
```

返回：

```json
{
  "userId": "190001",
  "averageSittingMinutes": 360,
  "exerciseFrequencyPerWeek": 3,
  "lowBackDiscomfort": false,
  "remarks": ""
}
```

注意：该模块只做健康管理辅助，不存储诊断结论。

---

## 4.4 更新健康档案

```http
PUT /api/v1/users/{userId}/health-profile
```

---

# 5. Device 设备接口

## 5.1 注册设备

```http
POST /api/v1/devices
```

请求：

```json
{
  "deviceCode": "MYO-001",
  "name": "MyoGuard Prototype 01",
  "deviceType": "EMG_PATCH",
  "firmwareVersion": "0.1.0",
  "channelCount": 2,
  "defaultSamplingRate": 1000
}
```

返回：

```json
{
  "deviceId": "200001",
  "deviceCode": "MYO-001",
  "status": "OFFLINE",
  "deviceSecret": "ds_6f1c...（仅返回一次）"
}
```

---

## 5.2 设备列表

```http
GET /api/v1/devices?page=1&pageSize=20&status=ONLINE
```

---

## 5.3 设备详情

```http
GET /api/v1/devices/{deviceId}
```

---

## 5.4 更新设备

```http
PUT /api/v1/devices/{deviceId}
```

---

## 5.5 绑定当前用户

```http
POST /api/v1/devices/{deviceId}/bind
```

请求：

```json
{
  "userId": "190001"
}
```

---

## 5.6 解绑设备

```http
POST /api/v1/devices/{deviceId}/unbind
```

---

## 5.7 设备心跳

```http
POST /api/v1/devices/{deviceId}/heartbeat
```

设备或模拟采集端调用。

请求：

```json
{
  "timestamp": 1791873000123,
  "battery": 82,
  "signal": -55,
  "firmwareVersion": "0.1.0"
}
```

返回：

```json
{
  "serverTime": 1791873000200,
  "status": "ONLINE",
  "currentSessionId": "300001"
}
```

`currentSessionId`：该设备当前正在运行的 Session（没有则为 `null`）。Wi-Fi 固件靠心跳得知该往哪个 Session 上传数据：用户在「开始监测 → 连接设备」开始后，下一次心跳即返回新 Session 编号；会话结束后变回 `null`，设备停止上传。

---

## 5.8 设备实时状态

```http
GET /api/v1/devices/{deviceId}/status
```

数据优先取 Redis。

返回：

```json
{
  "deviceId": "200001",
  "status": "ONLINE",
  "battery": 82,
  "currentSessionId": "300001",
  "lastSeen": "2026-10-13T14:30:00+08:00",
  "transport": "IOTDA"
}
```

`transport`：设备在线时最后一次心跳或数据的来源，`HTTP` 表示直连，`IOTDA` 表示华为云 IoTDA 规则引擎转发；离线时为 null。

## 5.9 IoTDA 规则引擎转发入口

```http
POST /api/v1/integration/iotda/forward?token=<token>
X-Iotda-Token: <token>          （二选一）
```

由 IoTDA 规则引擎的 HTTP 推送调用，不需要 JWT。需要配置 `MYOGUARD_IOTDA_ENABLED=true` 和 `MYOGUARD_IOTDA_FORWARD_TOKEN`。请求体就是 IoTDA 原始推送格式，支持两种：
- `device.status` / `update`：设备状态变更；
- `device.property` / `report`：属性上报，`emg` 服务当作数据块，`status` 服务当作心跳。

设备按 `notify_data.header.node_id` 对应 `deviceCode`。数据写入该设备正在进行的会话；没有会话时只刷新在线状态。

返回：

```json
{ "deviceId": "200001", "resource": "device.property", "transport": "IOTDA", "sessionId": "300001" }
```

错误码：
- `1002`：token 错误；
- `1003`：未启用；
- `3001`：设备不存在；
- `1001`：`resource` 不支持。

详见 `docs/MyoGuard_IoTDA接入说明.md`。**状态：本地已测，未在华为云联调。**

---

# 6. Subject 科研受试者接口

科研中心使用，与普通用户账号分离。

## 6.1 创建受试者

```http
POST /api/v1/subjects
```

请求：

```json
{
  "subjectCode": "S001",
  "gender": "MALE",
  "age": 22,
  "heightCm": 175,
  "weightKg": 65,
  "groupName": "healthy",
  "remarks": ""
}
```

---

## 6.2 受试者列表

```http
GET /api/v1/subjects?page=1&pageSize=20&groupName=healthy
```

---

## 6.3 受试者详情

```http
GET /api/v1/subjects/{subjectId}
```

---

## 6.4 更新 / 删除

```http
PUT    /api/v1/subjects/{subjectId}
DELETE /api/v1/subjects/{subjectId}
```

---

# 7. Session 检测 / 实验接口

Session 是整个平台最重要的业务主体。

## 7.1 创建 Session

```http
POST /api/v1/sessions
```

请求：

```json
{
  "userId": "190001",
  "subjectId": null,
  "deviceId": "200001",
  "protocol": "PROLONGED_SITTING",
  "samplingRate": 1000,
  "channels": ["CH1", "CH2", "CH3", "CH4", "CH5", "CH6", "CH7", "CH8", "CH9", "CH10", "CH11", "CH12"],
  "sourceType": "SIMULATION",
  "remarks": "demo session"
}
```

`channels` 可以省略（默认 CH1–CH12），也可以传 `["LEFT","RIGHT"]` 创建兼容的双通道会话。

sourceType：

```text
DEVICE
SIMULATION
FILE_IMPORT
REPLAY
```

返回：

```json
{
  "sessionId": "300001",
  "status": "CREATED"
}
```

---

## 7.2 启动 Session

```http
POST /api/v1/sessions/{sessionId}/start
```

返回：

```json
{
  "sessionId": "300001",
  "status": "RUNNING",
  "startTime": "2026-10-13T14:30:00+08:00"
}
```

---

## 7.3 暂停 / 恢复

```http
POST /api/v1/sessions/{sessionId}/pause
POST /api/v1/sessions/{sessionId}/resume
```

---

## 7.4 结束 Session

```http
POST /api/v1/sessions/{sessionId}/finish
```

结束时 Java：

```text
1. 关闭实时状态
2. 刷新剩余缓存
3. 保存最终分析摘要
4. 生成 Session Summary
5. 更新结束时间
```

---

## 7.4.1 仿真数据源（虚拟设备）

`sourceType=SIMULATION` 时，由 Java 内置的虚拟设备向本 Session 推送数据。虚拟设备的信号由 Python 仿真器生成，进入与真实设备**完全相同**的数据入口。

```http
POST   /api/v1/sessions/{sessionId}/simulation
DELETE /api/v1/sessions/{sessionId}/simulation
```

请求：

```json
{
  "profile": "PROLONGED_SITTING",
  "timeScale": 20,
  "startSecond": 0,
  "seed": 42
}
```

- `timeScale`：虚拟时间加速倍数。采样仍按实时速率推送，但疲劳演化与久坐时长按 `墙钟时间 × timeScale` 推进，用于现场在几分钟内展示 4000 s 久坐的完整过程；
- profile：`PROLONGED_SITTING`（论文三阶段）、`RECOVERY`（干预后恢复）、`NORMAL`。

返回：

```json
{"sessionId": "300001", "running": true, "timeScale": 20}
```

---

## 7.5 取消 Session

```http
POST /api/v1/sessions/{sessionId}/cancel
```

---

## 7.6 Session 详情

```http
GET /api/v1/sessions/{sessionId}
```

返回：

```json
{
  "sessionId": "300001",
  "status": "FINISHED",
  "protocol": "PROLONGED_SITTING",
  "samplingRate": 1000,
  "channels": ["LEFT", "RIGHT"],
  "durationSeconds": 3620,
  "startTime": "...",
  "endTime": "...",
  "latestRiskScore": 72,
  "latestFatigueProbability": 0.87
}
```

---

## 7.7 Session 列表

```http
GET /api/v1/sessions?page=1&pageSize=20&status=FINISHED&userId=190001
```

---

## 7.8 Session 删除

```http
DELETE /api/v1/sessions/{sessionId}
```

只做软删除，原始数据文件是否删除由后台策略控制。

---

# 8. 实时 EMG 数据入口

## 8.1 HTTP Chunk 上传

```http
POST /api/v1/emg/chunks
```

用途：硬件、模拟器或文件回放端批量上传采样点。

请求：

```json
{
  "sessionId": "300001",
  "deviceId": "200001",
  "samplingRate": 1000,
  "timestamp": 1791873000123,
  "sequence": 128,
  "channels": {
    "CH1": [0.012, 0.016, 0.021],
    "CH2": [0.010, 0.015, 0.018],
    "...": [],
    "CH12": [0.011, 0.014, 0.017]
  }
}
```

说明：

- `channels` 必须包含该 Session 声明的全部通道（12 通道贴片时为 CH1–CH12），各通道采样点数相同；
- 一个 chunk 建议 100–1000 ms；
- sequence 用于发现丢包；
- Java 收到后保存当前窗口到 Redis，并按配置落地原始文件；
- 满足 AI 推理窗口后触发 Python 推理。

返回：

```json
{
  "accepted": true,
  "sequence": 128,
  "bufferedSamples": 2000
}
```

---

## 8.2 导入历史 EMG 文件

```http
POST /api/v1/emg/import
Content-Type: multipart/form-data
```

参数：

```text
file
sessionId
samplingRate
format=CSV|NPY|MAT
```

用于科研数据和模拟 Demo。

---

## 8.3 获取原始数据元信息

```http
GET /api/v1/sessions/{sessionId}/emg/metadata
```

返回：

```json
{
  "samplingRate": 1000,
  "channels": ["LEFT", "RIGHT"],
  "sampleCount": 3620000,
  "durationSeconds": 3620,
  "storageType": "LOCAL_FILE",
  "files": [
    {"channel": "LEFT", "path": "data/sessions/300001/raw_left.npy"}
  ]
}
```

---

## 8.4 分段读取历史波形

```http
GET /api/v1/sessions/{sessionId}/emg/segment?startMs=0&durationMs=10000&downsample=4
```

返回用于前端历史查看/回放，不一次把整段原始 EMG 返回。

```json
{
  "startMs": 0,
  "durationMs": 10000,
  "samplingRate": 250,
  "channels": {
    "LEFT": [0.01, 0.02],
    "RIGHT": [0.01, 0.02]
  }
}
```

---

# 9. 实时状态接口

## 9.1 当前 Session 实时状态

```http
GET /api/v1/sessions/{sessionId}/realtime
```

Redis 读取。

返回：

```json
{
  "sessionId": "300001",
  "status": "RUNNING",
  "elapsedSeconds": 1820,
  "fatigueProbability": 0.87,
  "fatigueLabel": "FATIGUE",
  "riskScore": 72,
  "riskLevel": "HIGH",
  "signalQuality": 92,
  "features": {
    "rmsLeft": 0.42,
    "rmsRight": 0.39,
    "mdfLeft": 61.8,
    "mdfRight": 63.2,
    "multiPeakRatio": 0.31,
    "symmetryIndex": 0.84
  }
}
```

---

# 10. Analysis AI 分析结果接口

## 10.1 Session 分析结果列表

```http
GET /api/v1/sessions/{sessionId}/analysis?startTime=&endTime=&page=1&pageSize=100
```

每个分析窗口返回：

```json
{
  "analysisId": "400001",
  "timestamp": 1791873000123,
  "windowStartMs": 180000,
  "windowEndMs": 182000,
  "label": "FATIGUE",
  "fatigueProbability": 0.87,
  "confidence": 0.91,
  "modelVersion": "paper-multiview-v1",
  "features": {
    "rms": 0.42,
    "mav": 0.31,
    "mdf": 61.8,
    "mnf": 67.2,
    "peakCount": 13,
    "multiPeakRatio": 0.31
  }
}
```

---

## 10.2 最新 AI 分析

```http
GET /api/v1/sessions/{sessionId}/analysis/latest
```

---

## 10.3 Session 分析摘要

```http
GET /api/v1/sessions/{sessionId}/analysis/summary
```

返回：

```json
{
  "averageFatigueProbability": 0.54,
  "maxFatigueProbability": 0.93,
  "fatigueStartSecond": 2140,
  "highRiskDurationSeconds": 620,
  "averageRms": 0.38,
  "averageMdf": 65.4,
  "averageMultiPeakRatio": 0.24
}
```

---

# 11. Signal Quality Guardian 接口

## 11.1 最新信号质量

```http
GET /api/v1/sessions/{sessionId}/signal-quality/latest
```

返回：

```json
{
  "sqi": 92,
  "level": "GOOD",
  "contact": "GOOD",
  "powerlineNoise": 0.08,
  "baselineDrift": 0.03,
  "saturation": false,
  "motionArtifact": false,
  "messages": []
}
```

---

## 11.2 信号质量历史

```http
GET /api/v1/sessions/{sessionId}/signal-quality/timeline
```

---

# 12. Personal Baseline 个体基线接口

## 12.1 获取当前基线

```http
GET /api/v1/users/{userId}/baseline
```

返回：

```json
{
  "baselineId": "500001",
  "version": 2,
  "createdAt": "...",
  "metrics": {
    "rms": 0.39,
    "mdf": 71.0,
    "multiPeakRatio": 0.18,
    "symmetryIndex": 0.91,
    "fatigueProbability": 0.15
  }
}
```

---

## 12.2 建立 / 重新建立基线

```http
POST /api/v1/users/{userId}/baseline/build
```

请求：

```json
{
  "sessionIds": ["300001", "300002"],
  "strategy": "AVERAGE_NORMAL_WINDOWS"
}
```

---

## 12.3 当前状态对比基线

```http
GET /api/v1/sessions/{sessionId}/baseline-comparison
```

返回：

```json
{
  "rmsChangePercent": 23.1,
  "mdfChangePercent": -12.7,
  "multiPeakChangePercent": 72.2,
  "symmetryChangePercent": -15.0
}
```

---

# 13. Fatigue Timeline 疲劳演化接口

## 13.1 获取疲劳时间线

```http
GET /api/v1/sessions/{sessionId}/fatigue-timeline
```

返回：

```json
{
  "points": [
    {
      "timestamp": 1791873000123,
      "elapsedSecond": 0,
      "stage": "NORMAL",
      "fatigueProbability": 0.12,
      "riskScore": 8
    },
    {
      "timestamp": 1791875000123,
      "elapsedSecond": 2000,
      "stage": "FATIGUE_ACCUMULATION",
      "fatigueProbability": 0.68,
      "riskScore": 55
    }
  ]
}
```

阶段值预留：

```text
NORMAL
STABLE
MILD_FATIGUE
FATIGUE_ACCUMULATION
HIGH_RISK
RECOVERY
```

---

# 14. Risk 风险接口

## 14.1 最新风险

```http
GET /api/v1/sessions/{sessionId}/risk/latest
```

返回：

```json
{
  "riskScore": 72,
  "riskLevel": "HIGH",
  "timestamp": 1791873000123,
  "factors": [
    {"name": "FATIGUE_PROBABILITY", "value": 0.87, "weight": 0.5},
    {"name": "MULTI_PEAK_RATIO", "value": 0.31, "weight": 0.2},
    {"name": "SITTING_DURATION", "value": 76, "weight": 0.15},
    {"name": "BASELINE_DEVIATION", "value": 0.22, "weight": 0.15}
  ]
}
```

---

## 14.2 风险时间线

```http
GET /api/v1/sessions/{sessionId}/risk/timeline
```

---

## 14.3 风险事件列表

```http
GET /api/v1/sessions/{sessionId}/risk-events
```

---

## 14.4 风险事件详情

```http
GET /api/v1/risk-events/{riskEventId}
```

## 14.5 盘古预测：还能坐多久

```http
GET /api/v1/sessions/{sessionId}/risk/forecast
```

调用部署在 ModelArts Studio 上的 `Pangu-Predict-Reg-TS` 时序回归服务，预测未来风险分，换算成「约 N 分钟后进入高风险（风险分 ≥ 61）」。实现与配置见《[盘古预测接入说明](./MyoGuard_盘古预测接入说明.md)》。**当前状态：代码完成，未在华为云联调**。

只有同时满足以下条件才返回 `available=true`，否则前端不显示任何预测：

1. `MYOGUARD_FORECAST_ENABLED=true`，且配置了服务地址和一种认证（API Key 或 IAM 账号）；
2. 已用 `backend-ai/scripts/forecast_eval.py --predictor pangu` 在留出会话上测得平均误差，并写入 `MYOGUARD_FORECAST_MAE_MINUTES`，且不超过 `MYOGUARD_FORECAST_MAX_MAE_MINUTES`（默认 5 分钟）；
3. 会话已有 `context-len` 个重采样点（默认 48 × 30 秒 = 24 分钟）；当前风险分低于 61。

成功响应 `data`：

```json
{
  "provider": "PANGU_PREDICT",
  "model": "Pangu-Predict-Reg-TS",
  "stepSeconds": 30,
  "horizonMinutes": 16,
  "maeMinutes": 3.2,
  "sourceType": "SIMULATION",
  "basedOnElapsedSecond": 2310,
  "currentRiskScore": 47.5,
  "available": true,
  "minutesToHigh": 6.5,
  "beyondHorizon": false,
  "predicted": [48.1, 49.0, "..."],
  "generatedAt": 1760860000000
}
```

`beyondHorizon=true` 时 `minutesToHigh=null`，表示预测窗口（`horizonMinutes`）内不会进入高风险。

不可用时 `available=false`，`reason` 取值：

| reason | 含义 |
|---|---|
| `DISABLED` | 未开启或未配置服务地址 / 认证（当前默认） |
| `NOT_VALIDATED` | 未记录留出误差，或误差超过上限 |
| `INSUFFICIENT_HISTORY` | 历史不足，`needMinutes` 为还需等待的分钟数 |
| `ALREADY_HIGH` | 当前已是高风险，不再预测 |
| `SERVICE_ERROR` | 盘古服务调用失败，`message` 为错误摘要 |

同一会话在新的重采样点出现前复用上一次结果，不重复调用盘古服务。

---

# 15. Intervention 干预接口

## 15.1 创建干预建议

通常由 Java Risk Engine 自动创建，也允许管理员/研究人员手动创建。

```http
POST /api/v1/sessions/{sessionId}/interventions
```

请求：

```json
{
  "type": "STAND_AND_STRETCH",
  "title": "建议起身活动",
  "content": "已连续久坐 76 分钟，建议站立活动 3–5 分钟。",
  "durationMinutes": 5
}
```

---

## 15.2 干预列表

```http
GET /api/v1/sessions/{sessionId}/interventions
```

---

## 15.3 标记开始执行

```http
POST /api/v1/interventions/{interventionId}/start
```

---

## 15.4 标记完成

```http
POST /api/v1/interventions/{interventionId}/complete
```

---

## 15.5 干预前后对比

```http
GET /api/v1/interventions/{interventionId}/comparison
```

返回：

```json
{
  "before": {
    "riskScore": 78,
    "fatigueProbability": 0.88,
    "rmsChangePercent": 25,
    "symmetryIndex": 0.68
  },
  "after": {
    "riskScore": 43,
    "fatigueProbability": 0.49,
    "rmsChangePercent": 8,
    "symmetryIndex": 0.87
  },
  "improvement": {
    "riskScore": -35,
    "symmetryIndex": 0.19
  }
}
```

---

# 16. Report 报告接口

## 16.1 Session 报告

```http
GET /api/v1/sessions/{sessionId}/report
```

返回结构化报告数据，不直接依赖大模型。

```json
{
  "sessionId": "300001",
  "durationSeconds": 3620,
  "averageRisk": 42,
  "maxRisk": 78,
  "averageFatigueProbability": 0.54,
  "highRiskDurationSeconds": 620,
  "fatigueStartSecond": 2140,
  "keyFindings": [
    "多峰事件比例上升",
    "MDF 下降",
    "右侧负荷高于左侧"
  ],
  "interventionSummary": []
}
```

---

## 16.2 用户日报

```http
GET /api/v1/reports/daily?userId=190001&date=2026-10-13
```

---

## 16.3 周 / 月趋势

```http
GET /api/v1/reports/trend?userId=190001&range=7d
GET /api/v1/reports/trend?userId=190001&range=30d
```

---

## 16.4 AI 自然语言报告

后续启用 LLM 后：

```http
POST /api/v1/sessions/{sessionId}/report/ai-generate
```

返回：

```json
{
  "text": "本次监测持续 61 分钟……",
  "generatedBy": "HUAWEI_LLM",
  "disclaimer": "本报告用于健康管理辅助，不作为临床诊断依据。"
}
```

---

# 17. Replay 实验回放接口

## 17.1 创建回放任务

```http
POST /api/v1/sessions/{sessionId}/replay
```

请求：

```json
{
  "speed": 20,
  "startSecond": 0
}
```

返回：

```json
{
  "replayId": "600001",
  "sessionId": "300001",
  "speed": 20,
  "status": "RUNNING"
}
```

---

## 17.2 控制回放

```http
POST /api/v1/replays/{replayId}/pause
POST /api/v1/replays/{replayId}/resume
POST /api/v1/replays/{replayId}/stop
POST /api/v1/replays/{replayId}/seek
```

seek 请求：

```json
{
  "second": 1800
}
```

---

## 17.3 设置回放倍速

```http
PUT /api/v1/replays/{replayId}/speed
```

请求：

```json
{
  "speed": 50
}
```

支持：1、5、20、50。

---

# 18. Research Center 科研中心接口

## 18.1 实验列表

```http
GET /api/v1/research/experiments?page=1&pageSize=20
```

---

## 18.2 创建实验

```http
POST /api/v1/research/experiments
```

请求：

```json
{
  "name": "Prolonged Sitting Study 01",
  "protocol": "PROLONGED_SITTING",
  "description": "",
  "datasetVersion": "dataset-v1"
}
```

---

## 18.3 实验详情

```http
GET /api/v1/research/experiments/{experimentId}
```

包含 subjects、sessions、models、evaluation 摘要。

---

## 18.4 特征数据查询

```http
GET /api/v1/research/sessions/{sessionId}/features?windowStart=&windowEnd=
```

---

## 18.5 模型评估结果

```http
GET /api/v1/research/models/{modelId}/evaluation
```

返回：

```json
{
  "accuracy": 0.8873,
  "precision": 0.90,
  "recall": 0.88,
  "f1": 0.9457,
  "auc": 0.91,
  "confusionMatrix": [[120, 8], [18, 95]],
  "folds": [
    {"fold": 1, "score": 0.9477},
    {"fold": 2, "score": 0.9335}
  ]
}
```

---

## 18.5.1 触发评估 / 消融

```http
POST /api/v1/research/models/{modelId}/evaluate      # 请求 {"folds":5,"useSmote":true}
GET  /api/v1/research/models/{modelId}/ablation
GET  /api/v1/research/overview                       # 受试者、Session、窗口、标签分布等统计
```

## 18.5.2 盘古预测训练数据导出

```http
GET /api/v1/research/forecast-dataset.csv?sourceType=SIMULATION
```

研究员 / 管理员可用。导出所有已结束（`FINISHED`）且 `sourceType` 匹配的会话，格式按 ModelArts Studio 预测类数据集要求：UTF-8 无 BOM 的 CSV，每行一个时间点，每列一个特征。

| 列 | 说明 |
|---|---|
| `session_id` | 会话 ID，作为标识列区分不同序列，不同会话不会拼接成一条序列 |
| `ts` | 会话开始时间 + 会话内秒数，格式 `yyyy-MM-dd HH:mm:ss` |
| `sit_min` | 连续久坐分钟（风险因子 `SITTING_DURATION`） |
| `mdf` | 中值频率 Hz |
| `psa5to10` | 5–10 Hz 能量占比 |
| `mpr` | 多峰事件比例 |
| `fatigue_p` | 疲劳概率 |
| `base_dev` | 个人基线偏离度（无基线时为 0） |
| `risk_score` | 风险分 0–100，**预测目标列**，放在最后 |

分析窗口按 `myoguard.forecast.step-seconds`（默认 30 秒，会话内时间）重采样，取每个格点之前最近的一个窗口。线上推理用同一段代码（`ForecastSeries`）构造输入，列名和采样间隔保证一致。

---

## 18.6 数据集信息

```http
GET /api/v1/research/datasets
POST /api/v1/research/datasets
GET /api/v1/research/datasets/{datasetId}
```

数据集只存元数据、路径、样本量、标签分布等。

---

# 19. Model Center 模型管理接口

## 19.1 模型列表

```http
GET /api/v1/models?page=1&pageSize=20
```

---

## 19.2 注册模型

```http
POST /api/v1/models
```

请求：

```json
{
  "name": "Paper Reproduction Multi-view Model",
  "version": "paper-multiview-v1",
  "framework": "MINDSPORE",
  "task": "FATIGUE_BINARY_CLASSIFICATION",
  "modelPath": "data/models/paper-multiview-v1.ckpt",
  "datasetVersion": "dataset-v1",
  "metrics": {
    "accuracy": 0.8873,
    "f1": 0.9457
  }
}
```

---

## 19.3 模型详情

```http
GET /api/v1/models/{modelId}
```

---

## 19.4 设置生产模型

```http
POST /api/v1/models/{modelId}/production
```

Java 调 Python 更新当前模型。

---

## 19.5 回滚模型

```http
POST /api/v1/models/{modelId}/rollback
```

---

## 19.6 模型对比

```http
POST /api/v1/models/compare
```

请求：

```json
{
  "modelIds": ["700001", "700002", "700003"]
}
```

返回多个模型 Accuracy / F1 / Precision / Recall / AUC。

---

# 20. Knowledge Assistant 知识库接口

Java 对前端暴露，内部代理 MaxKB / 华为大模型 API。

## 20.1 发起问答

```http
POST /api/v1/knowledge/chat
```

请求：

```json
{
  "conversationId": null,
  "question": "MDF 为什么会随着疲劳下降？",
  "sessionId": "300001",
  "includeSessionContext": false
}
```

返回：

```json
{
  "conversationId": "800001",
  "answer": "……",
  "sources": [
    {
      "title": "Flexible Electromyography Sensor...",
      "chunk": "..."
    }
  ],
  "disclaimer": "用于科普与健康管理辅助，不作为临床诊断依据。"
}
```

---

## 20.2 对话历史

```http
GET /api/v1/knowledge/conversations
GET /api/v1/knowledge/conversations/{conversationId}
```

---

## 20.3 删除对话

```http
DELETE /api/v1/knowledge/conversations/{conversationId}
```

---

## 20.4 知识库文档列表

管理员 / Researcher：

```http
GET  /api/v1/knowledge/documents
POST /api/v1/knowledge/documents
DELETE /api/v1/knowledge/documents/{documentId}
```

实际文档入库流程可由 MaxKB 完成，Java 只做统一入口与状态记录。

---

# 21. System 系统接口

## 21.1 Java 健康检查

```http
GET /api/v1/system/health
```

返回：

```json
{
  "java": "UP",
  "mysql": "UP",
  "redis": "UP",
  "pythonAi": "UP",
  "knowledge": "UP"
}
```

---

## 21.2 系统信息

```http
GET /api/v1/system/info
```

仅管理员。返回版本、环境、构建时间等，以及 `serviceDetails`（当前加载的模型版本、知识服务提供方、存储类型）和 `deployment`（各基础设施的实际运行位置，供云架构页如实标注「已接入 / 本地替代 / 规划中」）：

```json
{
  "deployment": {
    "mysqlHost": "mysql",            // 取自 spring.datasource.url；容器名 / localhost 视为本地替代，带域名的地址视为 RDS
    "redisHost": "redis",            // 取自 spring.data.redis.host；判定规则同上
    "storageType": "LOCAL_FILE",     // LOCAL_FILE | OBS
    "obsConfigured": false,          // OBS endpoint 与 bucket 均已配置
    "iotdaEnabled": false,           // MYOGUARD_IOTDA_ENABLED=true 且转发 token 非空；只说明网关入口就绪，不代表 IoTDA 已推送
    "forecastEnabled": false,        // MYOGUARD_FORECAST_ENABLED=true 且配置了盘古预测服务地址 + 认证
    "forecastValidated": false,      // 已写入留出误差 MYOGUARD_FORECAST_MAE_MINUTES 且不超过上限；两者都为 true 才会显示预测
    "llm": "NOT_CONFIGURED",         // knowledge-service /health 的 llm 字段：HUAWEI_LLM | NOT_CONFIGURED
    "llmModel": null
  }
}
```

云架构页的判定逻辑在 `frontend/src/app/(workspace)/cloud/page.tsx` 的 `adoptionOf()`：MindSpore 节点在生产模型为 `paper-multiview-*` / `simple-1dcnn-*` 时显示「已接入」，否则显示「已安装 · 线上为随机森林」；ModelArts、CodeArts 固定为「规划中」，接入后再改判定。

## 21.3 Dashboard 汇总

```http
GET /api/v1/dashboard/summary
```

返回：

```json
{
  "onlineDevices": 1,
  "runningSessions": 1,
  "todaySessions": 3,
  "todayHighRiskEvents": 2,
  "latestSession": {"sessionId": "300001", "riskScore": 72, "riskLevel": "HIGH", "fatigueProbability": 0.87},
  "productionModel": "paper-multiview-v1",
  "services": {"mysql": "UP", "redis": "UP", "pythonAi": "UP", "knowledge": "UP"}
}
```

---

# 22. WebSocket 实时接口

前端只连接 Java。

## 22.1 地址

```text
ws://localhost:8080/ws/session/{sessionId}?token=<JWT>
```

生产：

```text
wss://domain/ws/session/{sessionId}
```

---

## 22.2 服务端推送统一格式

```json
{
  "type": "EMG_FRAME",
  "sessionId": "300001",
  "timestamp": 1791873000123,
  "data": {}
}
```

---

## 22.3 EMG_FRAME

```json
{
  "type": "EMG_FRAME",
  "sessionId": "300001",
  "timestamp": 1791873000123,
  "data": {
    "samplingRate": 1000,
    "channels": {
      "LEFT": [0.012, 0.016, 0.021],
      "RIGHT": [0.010, 0.015, 0.018]
    }
  }
}
```

---

## 22.4 AI_RESULT

```json
{
  "type": "AI_RESULT",
  "sessionId": "300001",
  "timestamp": 1791873000123,
  "data": {
    "label": "FATIGUE",
    "fatigueProbability": 0.87,
    "confidence": 0.91,
    "modelVersion": "paper-multiview-v1"
  }
}
```

---

## 22.5 FEATURE_UPDATE

```json
{
  "type": "FEATURE_UPDATE",
  "sessionId": "300001",
  "timestamp": 1791873000123,
  "data": {
    "rmsLeft": 0.42,
    "rmsRight": 0.39,
    "mdfLeft": 61.8,
    "mdfRight": 63.2,
    "multiPeakRatio": 0.31,
    "symmetryIndex": 0.84
  }
}
```

---

## 22.6 RISK_UPDATE

```json
{
  "type": "RISK_UPDATE",
  "sessionId": "300001",
  "timestamp": 1791873000123,
  "data": {
    "riskScore": 72,
    "riskLevel": "HIGH"
  }
}
```

---

## 22.7 SIGNAL_QUALITY

```json
{
  "type": "SIGNAL_QUALITY",
  "sessionId": "300001",
  "timestamp": 1791873000123,
  "data": {
    "sqi": 92,
    "contact": "GOOD",
    "motionArtifact": false
  }
}
```

---

## 22.8 ALERT

```json
{
  "type": "ALERT",
  "sessionId": "300001",
  "timestamp": 1791873000123,
  "data": {
    "level": "HIGH",
    "code": "HIGH_FATIGUE_RISK",
    "title": "腰肌疲劳风险较高",
    "message": "建议站立活动 3–5 分钟。"
  }
}
```

---

## 22.9 SESSION_STATUS

```json
{
  "type": "SESSION_STATUS",
  "sessionId": "300001",
  "data": {
    "status": "FINISHED"
  }
}
```

---

## 22.10 REPLAY_FRAME

实验回放时仍复用同一 WebSocket。

```json
{
  "type": "REPLAY_FRAME",
  "sessionId": "300001",
  "data": {
    "replayId": "600001",
    "speed": 20,
    "positionSecond": 1800,
    "channels": {},
    "fatigueProbability": 0.72,
    "riskScore": 58
  }
}
```

---

# 23. Java → Python AI 内部接口

这些接口仅供 Java 调用，不给前端。

Base URL：

```text
http://localhost:8000/internal/v1
```

---

## 23.1 AI 健康检查

```http
GET /internal/v1/health
```

返回：

```json
{
  "status": "UP",
  "modelLoaded": true,
  "modelVersion": "paper-multiview-v1"
}
```

---

## 23.2 预处理

```http
POST /internal/v1/preprocess
```

请求：

```json
{
  "samplingRate": 1000,
  "channels": {
    "LEFT": [0.01, 0.02],
    "RIGHT": [0.01, 0.02]
  },
  "pipeline": "STANDARD",
  "config": {
    "notch": 50,
    "normalize": false
  }
}
```

`pipeline` 取值（参数定义见统一基线 4.2 节）：

| pipeline | 默认滤波 | 用途 |
|---|---|---|
| `STANDARD` | 20 Hz – min(500, 0.45·fs) + 50 Hz 陷波 | 波形展示、常规特征、信号质量 |
| `PAPER_MODEL` | 200 Hz – min(500, 0.45·fs) + ICA 去伪迹（≥2 通道时联合处理）+ 小波去噪 + 归一化 | 多视图网络输入 |
| `LOW_FREQ` | 去均值 + 20 Hz 低通 | 5–10 Hz PSA、多峰事件 |

`config` 中的字段可以覆盖默认值（`bandpassLow`、`bandpassHigh`、`notch`、`normalize`）。

返回：

```json
{
  "channels": {
    "LEFT": [],
    "RIGHT": []
  },
  "metadata": {
    "sampleCount": 2000
  }
}
```

注意：滤波参数只存在于 Python 默认配置中，调整参数不改变接口。

---

## 23.3 特征提取

```http
POST /internal/v1/features
```

请求：

```json
{
  "samplingRate": 1000,
  "channels": {
    "LEFT": [],
    "RIGHT": []
  }
}
```

返回：

```json
{
  "timeDomain": {
    "rms": 0.42,
    "mav": 0.31,
    "waveformLength": 12.4,
    "zeroCrossing": 18,
    "peakCount": 13,
    "multiPeakRatio": 0.31
  },
  "frequencyDomain": {
    "mdf": 61.8,
    "mnf": 67.2,
    "bandPower": {}
  },
  "timeFrequency": {
    "pseudoImageShape": [10, 10]
  },
  "bilateral": {
    "symmetryIndex": 0.84,
    "correlation": 0.76
  }
}
```

---

## 23.4 核心预测接口

```http
POST /internal/v1/predict
```

这是 Java 最主要调用的 Python 接口。

请求：

```json
{
  "sessionId": "300001",
  "windowId": "win-000128",
  "samplingRate": 1000,
  "channels": {
    "LEFT": [],
    "RIGHT": []
  },
  "modelVersion": "production",
  "returnFeatures": true,
  "returnExplainability": false
}
```

返回：

```json
{
  "windowId": "win-000128",
  "label": "FATIGUE",
  "fatigueProbability": 0.87,
  "confidence": 0.91,
  "modelVersion": "paper-multiview-v1",
  "features": {
    "rms": 0.42,
    "mav": 0.31,
    "mdf": 61.8,
    "mnf": 67.2,
    "peakCount": 13,
    "multiPeakRatio": 0.31,
    "symmetryIndex": 0.84,
    "perChannel": {
      "CH1": {"rms": 0.041, "mdf": 98.6, "multiPeakRatio": 0.25, "peakCount": 2},
      "...": {},
      "CH12": {"rms": 0.047, "mdf": 95.1, "multiPeakRatio": 0.375, "peakCount": 3}
    }
  },
  "signalQuality": {
    "sqi": 92,
    "contact": "GOOD",
    "motionArtifact": false,
    "goodChannels": 11,
    "totalChannels": 12,
    "perChannel": {"CH1": {"sqi": 94.1, "contact": "GOOD"}, "...": {}}
  },
  "latencyMs": 18
}
```

多通道（12 电极）时的约定：

- `features` 中的聚合指标是对**实际采集到的通道**求平均；左、右双侧指标按左组、右组电极计算（见 2.5 节）；
- `signalQuality.sqi` 取各通道 SQI 的第 25 百分位：12 个电极中最多 3 个质量差，整窗仍然有效；只有 2 个通道时取最小值。每个电极的问题都会出现在 `messages` 和 `perChannel` 中；
- `explainability`：
  - 通道数 ≤ 2 时返回各通道的时间显著性 `saliency: {LEFT: [50], RIGHT: [50]}`；
  - 通道数 > 2 时返回 `saliency: {ALL: [50]}`（所有通道一起遮挡）加上 `channelImportance: {CH1: 0–1, …}`（逐个遮挡整个电极）。

---

## 23.5 批量预测

科研模式：

```http
POST /internal/v1/predict/batch
```

传多个 window，返回多个结果。

---

## 23.6 模型信息

```http
GET /internal/v1/models/current
GET /internal/v1/models/{version}
```

返回：

```json
{
  "version": "paper-multiview-v1",
  "framework": "MINDSPORE",
  "architecture": "MULTI_VIEW_BRANCH_SA",
  "fusion": "A2+B2+C2",
  "classes": ["NORMAL", "FATIGUE"],
  "dataSource": "SIMULATED",
  "input": {
    "view1TimeDomain": [12, 6, 1],
    "view2FrequencyDomain": [12, 10, 10],
    "view3Wavelet": [12, 4, 1]
  },
  "channelLayout": {"channels": ["CH1", "...", "CH12"], "left": ["CH1", "...", "CH6"], "right": ["CH7", "...", "CH12"]},
  "branchOutput": [192, 1, 1],
  "metrics": {"accuracy": 0.0, "f1": 0.0}
}
```

视图输入为 `[通道数, H, W]`：默认模式为 12（CH1–CH12，每个电极单独计算伪图像后叠加）；论文严格模式为 1（每个电极作为一个独立样本）。经过分支特征提取（3 × 64 通道拼接）后，三个分支的输出分别为 [192,6,1]、[192,10,10]、[192,4,1]，自适应池化到 [192,1,1] 后再加权融合，与论文式 (S1) 一致。

---

## 23.7 切换模型

```http
POST /internal/v1/models/load
```

请求：

```json
{
  "version": "paper-multiview-v2",
  "modelPath": "data/models/paper-multiview-v2.ckpt"
}
```

---

## 23.8 AI 评估接口

```http
POST /internal/v1/evaluate
```

科研中心调用。

请求：

```json
{
  "datasetPath": "data/processed/dataset-v1",
  "modelVersion": "paper-multiview-v1",
  "folds": 5,
  "useSmote": true
}
```

返回 accuracy、precision、recall、F1、confusionMatrix、foldResults。

---

## 23.9 仿真信号生成

```http
POST /internal/v1/simulate
```

请求：

```json
{
  "profile": "PROLONGED_SITTING",
  "samplingRate": 1000,
  "virtualStartSecond": 1800.0,
  "durationMs": 500,
  "timeScale": 20,
  "seed": 42,
  "channels": ["CH1", "CH2", "...", "CH12"]
}
```

返回：

```json
{
  "channels": {"CH1": [], "...": [], "CH12": []},
  "virtualEndSecond": 1810.0,
  "groundTruthStage": "FATIGUE_ACCUMULATION"
}
```

- `channels` 填 Session 的通道列表，返回的就是这些通道。不传时返回完整的 CH1–CH12；传 `LEFT/RIGHT` 时返回该侧电极的平均信号；
- 仿真器采用 12 电极空间模型：左右两侧各有一个肌肉源，每个电极按与肌腹的距离加权，叠加局部活动；多峰疲劳模式以某个电极为中心向周围扩散；
- 仅供 Java 虚拟设备和 simulator 调用。

## 23.10 消融实验结果

```http
GET /internal/v1/models/{version}/ablation
```

返回 8 种融合组合（A1/A2 × B1/B2 × C1/C2）的真阳性率、真阴性率和准确率，对应论文 Table S2。

---

# 24. Java → Knowledge/RAG 内部逻辑

默认实现为 `knowledge-service`（BM25 RAG + 华为云 LLM）。Java 通过 `KnowledgeClient` 调用它，也可以切换为 MaxKB 实现。

## 24.1 知识服务内部接口（127.0.0.1:8001）

```http
GET    /internal/v1/health
POST   /internal/v1/knowledge/chat
GET    /internal/v1/knowledge/documents
POST   /internal/v1/knowledge/documents
DELETE /internal/v1/knowledge/documents/{documentId}
POST   /internal/v1/llm/report
```

chat 请求：

```json
{
  "question": "MDF 为什么会随着疲劳下降？",
  "history": [{"role": "user", "content": "..."}, {"role": "assistant", "content": "..."}],
  "context": "可选：Java 拼接的当前 Session 摘要",
  "topK": 4
}
```

chat 返回：

```json
{
  "answer": "……",
  "sources": [{"documentId": "paper-main", "title": "Flexible Electromyography Sensor...", "chunk": "...", "score": 7.3}],
  "generatedBy": "HUAWEI_LLM | RETRIEVAL_TEMPLATE"
}
```

`/llm/report` 请求为 Session 报告的结构化 JSON，返回 `{text, generatedBy}`。

documents POST 请求：`{"title": "...", "content": "纯文本或 Markdown"}`。

Java 对前端仍只暴露：

```text
/api/v1/knowledge/*
```

内部流程：

```text
Frontend
↓
Spring Boot
↓
MaxKB API
↓
Huawei LLM API
↓
Spring Boot
↓
Frontend
```

Spring Boot 负责：

```text
JWT
用户身份
会话记录
必要的 Session 上下文
安全提示
统一响应格式
```

---

# 25. 错误码

建议第一版固定：

```text
0       SUCCESS

1001    INVALID_PARAM
1002    UNAUTHORIZED
1003    FORBIDDEN
1004    RESOURCE_NOT_FOUND
1005    RESOURCE_CONFLICT

2001    USER_NOT_FOUND
2002    INVALID_USERNAME_OR_PASSWORD

3001    DEVICE_NOT_FOUND
3002    DEVICE_OFFLINE
3003    DEVICE_ALREADY_BOUND

4001    SESSION_NOT_FOUND
4002    SESSION_NOT_RUNNING
4003    SESSION_ALREADY_FINISHED
4004    INVALID_SESSION_STATUS

5001    EMG_DATA_INVALID
5002    SAMPLING_RATE_INVALID
5003    CHANNEL_MISSING
5004    SIGNAL_QUALITY_TOO_LOW

6001    AI_SERVICE_UNAVAILABLE
6002    AI_MODEL_NOT_LOADED
6003    AI_INFERENCE_FAILED
6004    MODEL_NOT_FOUND

7001    RISK_CALCULATION_FAILED

8001    KNOWLEDGE_SERVICE_UNAVAILABLE
8002    LLM_SERVICE_UNAVAILABLE

9001    INTERNAL_ERROR
```

---

# 26. 数据库存储与接口边界

## MySQL 保存

```text
用户
设备
Subject
Session
Experiment
模型元数据
AI分析结果
风险事件
干预记录
报告摘要
基线
知识库对话元数据
```

## Redis 保存

```text
设备在线状态
Session 当前状态
最新 EMG Window
最新 AI Result
最新 Risk Score
Signal Quality
Replay 状态
```

## 文件 / 后续 OBS 保存

```text
Raw EMG
Processed EMG
Pseudo-image
Model Weight
Dataset
导出报告
```

不要提供“逐采样点 MySQL CRUD 接口”。

---

# 27. 后端实现优先级与接口冻结顺序

接口开发建议严格按以下顺序：

```text
第一组：基础
Auth / User / System

第二组：设备与主体
Device / Subject

第三组：核心业务
Session / EMG / Realtime

第四组：Python AI
Preprocess / Features / Predict / Models

第五组：AI业务化
Analysis / Signal Quality / Risk

第六组：个体化与演化
Baseline / Fatigue Timeline

第七组：闭环
Intervention / Report / Replay

第八组：科研
Experiment / Dataset / Evaluation / Model Center

第九组：LLM
Knowledge Assistant / AI Report

第十组：WebSocket
统一事件流最终封板
```

每一组大接口开发完成后进行一次模块级联调，不做逐接口反复测试。

---

# 28. 前端未来主要消费的接口

竞赛前端最主要使用：

```text
POST /auth/login

GET  /devices
GET  /devices/{id}/status

POST /sessions
POST /sessions/{id}/start
POST /sessions/{id}/finish
GET  /sessions/{id}
GET  /sessions

GET  /sessions/{id}/realtime
GET  /sessions/{id}/analysis/latest
GET  /sessions/{id}/analysis/summary
GET  /sessions/{id}/signal-quality/latest
GET  /sessions/{id}/risk/latest
GET  /sessions/{id}/risk/timeline
GET  /sessions/{id}/fatigue-timeline
GET  /sessions/{id}/baseline-comparison
GET  /sessions/{id}/report

POST /sessions/{id}/replay
POST /knowledge/chat

WS   /ws/session/{id}
```

因此前端不需要理解 Python、MindSpore、MaxKB 的内部细节。

---

# 29. 最终接口边界

整个项目接口关系固定为：

```text
硬件 / 模拟器
      ↓
Spring Boot
      ↓
┌───────────────┬──────────────┬──────────────┐
│               │              │              │
MySQL          Redis         Python AI    knowledge-service
                               │              │
                           MindSpore       Huawei LLM
      ↓
Spring Boot 统一整合
      ↓
HTTP + WebSocket
      ↓
Next.js
```

最终原则：

> **Java 是系统唯一业务中枢；Python 是算法引擎；knowledge-service（或 MaxKB）是知识服务引擎；前端只依赖 Java。**

接口一旦按本文档实现完成，后续无论真实硬件、真实数据、模型权重、华为云资源如何替换，前端和业务系统都不需要大规模重构。
