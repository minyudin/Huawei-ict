# MyoGuard 解耦开发规范

> 本文档为后续开发的强制架构约束。所有模块必须遵守“边界清晰、接口稳定、实现可替换、禁止跨层直连”的原则。
> 目录、端口、接口口径见《MyoGuard_文档统一基线.md》。

---

# 1. 总体原则

MyoGuard 必须保持以下主链路：

```text
Frontend
   ↓
Java Spring Boot
   ↓
├── MySQL
├── Redis
├── Python AI Service
└── Knowledge Service / MaxKB / Huawei LLM
```

任何模块不得绕过上层边界直接访问下层实现。

核心原则：

1. 前端只调用 Java，不直接调用 Python、MySQL、Redis、MaxKB、华为大模型 API。
2. Java 是唯一业务入口，负责用户、设备、Session、权限、风险、报告和服务编排。
3. Python 只负责信号处理、特征提取、模型训练/推理，不负责用户、权限、业务数据库。
4. Java 不依赖具体 CNN/模型结构，只依赖稳定 AI 接口协议。
5. MySQL、Redis、文件/OBS 必须通过 Repository / Storage 抽象访问，业务层不直接操作具体存储实现。
6. Knowledge Service 独立于核心检测链路，知识库不可影响 CNN 推理结果。
7. 模型版本必须可替换，切换模型不能要求修改 Java 业务代码。
8. 本地、华为云环境必须仅通过配置切换，不允许写死地址、账号、路径。

---

# 2. 前端解耦

前端职责：

- 页面展示；
- HTTP API 调用；
- WebSocket 订阅；
- ECharts 可视化；
- 用户交互。

前端禁止：

- 直接连接 MySQL；
- 直接连接 Redis；
- 直接请求 Python AI；
- 直接请求 MaxKB；
- 直接请求华为 LLM API；
- 写业务风险算法；
- 在前端复制后端核心规则。

前端统一通过：

```text
/api/v1/*
/ws/*
```

访问 Java。

---

# 3. Java 业务后端解耦

Java 建议按照：

```text
controller
application/service
domain
repository
integration/client
infrastructure
```

分层。

## Controller

只负责：

- 参数接收；
- DTO 转换；
- 调用 Application Service；
- 返回统一响应。

禁止在 Controller 中写：

- SQL；
- Redis 逻辑；
- AI 调用细节；
- 风险公式；
- 大量业务判断。

## Application / Service

负责业务编排，例如：

```text
创建 Session
→ 获取 EMG
→ 调 AI
→ 计算 Risk
→ 保存 Result
→ WebSocket 推送
```

但不直接依赖具体第三方实现。

## Repository

统一抽象持久化：

```text
UserRepository
DeviceRepository
SessionRepository
AnalysisResultRepository
RiskRepository
ModelRepository
```

业务层只依赖接口。

## Integration Client

外部服务全部通过 Client 封装：

```text
AiClient
KnowledgeClient
LlmClient
ObjectStorageClient
```

Java 业务层不直接写 HTTP 调用。

---

# 4. Python AI 服务解耦

Python 内部至少分为：

```text
api/
preprocess/
features/
models/
inference/
training/
schemas/
```

## API 层

仅负责：

- 请求校验；
- Schema；
- 调用 inference/service；
- 返回标准结果。

## Preprocess

独立负责：

- Band-pass；
- Notch；
- 去噪；
- Normalize；
- Window Segmentation。

## Features

独立负责：

- Time Domain；
- Frequency Domain；
- Time-Frequency；
- Multi-Peak；
- pseudo-image 构造。

## Models

模型结构独立，例如：

```text
Simple1DCNN
PaperMultiViewNet
FutureModel
```

统一实现同一个模型接口。

建议抽象：

```text
ModelAdapter
├── load()
├── predict()
├── info()
└── evaluate()
```

这样论文复现模型、简化 CNN、后续新模型都可直接替换。

## Inference

只依赖 ModelAdapter，不关心具体模型结构。

---

# 5. Java ↔ Python 解耦

Java 不允许知道：

- Python 用的是 CNN 还是 Transformer；
- 网络有几层；
- 是否使用 SMOTE；
- 是否采用三分支；
- 模型权重文件路径。

Java 只认接口契约。

例如：

```http
POST /internal/v1/predict
```

请求：

```json
{
  "sessionId": "190001",
  "windowId": "win-000128",
  "samplingRate": 1000,
  "channels": {
    "LEFT": [0.12, 0.15],
    "RIGHT": [0.10, 0.13]
  },
  "modelVersion": "production",
  "returnFeatures": true
}
```

返回（完整字段见接口文档 23.4）：

```json
{
  "windowId": "win-000128",
  "modelVersion": "paper-multiview-v1",
  "label": "FATIGUE",
  "fatigueProbability": 0.87,
  "confidence": 0.91,
  "features": {
    "rms": 0.42,
    "mdf": 61.8,
    "multiPeakRatio": 0.31
  }
}
```

未来切换模型，只要响应结构不变，Java 无需修改。

---

# 6. 风险引擎解耦

Risk Engine 不应写死在 Controller 或 AI 模型内部。

独立为：

```text
RiskEngine
```

输入：

```text
AI Result
Personal Baseline
Sitting Duration
Signal Quality
```

输出：

```text
Risk Score
Risk Level
Risk Reasons
```

未来修改风险公式，只替换 RiskEngine 实现。

---

# 7. Signal Quality 解耦

Signal Quality Guardian 独立于 CNN。

流程：

```text
Raw EMG
├── SignalQualityService
└── AI Service
```

Signal Quality 可以决定：

- 是否提示用户调整电极；
- 是否标记该窗口低可信；
- 是否阻止当前窗口进入正式风险计算。

但不得修改模型内部结构。

---

# 8. Personal Baseline 解耦

Personal Baseline 必须作为独立业务模块。

```text
BaselineService
```

提供：

```text
createBaseline()
getBaseline()
compareCurrent()
updateBaseline()
```

CNN 输出的是通用识别结果。

个体化比较由 Java 业务层完成。

这样未来更换 CNN 不影响 Personal Baseline。

---

# 9. Session 与原始数据存储解耦

原始 EMG 不绑定某一种存储方式。

定义：

```text
SignalStorage
├── LocalFileSignalStorage
└── ObsSignalStorage
```

本地：

```text
LocalFileSignalStorage
```

华为云：

```text
ObsSignalStorage
```

业务层只保存：

```text
storageKey / path / uri
```

这样迁移 OBS 不改业务逻辑。

---

# 10. MySQL / Redis 解耦

MySQL：长期结构化数据。

Redis：实时状态与缓存。

业务层禁止出现具体 Redis Key 拼接逻辑。

应封装：

```text
RealtimeStateService
DeviceOnlineService
SessionCacheService
```

Key 规范仅存在基础设施层。

---

# 11. WebSocket 解耦

业务模块不能直接操作具体 WebSocket Session。

统一抽象：

```text
RealtimePublisher
```

业务层调用：

```text
publishEmgFrame()
publishAnalysisResult()
publishRiskEvent()
publishDeviceStatus()
```

WebSocket 只是默认实现。

未来即使改 SSE / MQTT，也不需要改业务模块。

---

# 12. Knowledge / RAG 解耦

知识助手属于独立辅助模块。

```text
KnowledgeService
   ↓
KnowledgeClient（LocalKnowledgeClient | MaxKbKnowledgeClient）
   ↓
knowledge-service（默认） / MaxKB / Dify / RAGFlow
   ↓
Huawei LLM API
```

切换实现只修改配置 `myoguard.knowledge.provider`。

核心系统不得依赖 Knowledge Service 才能完成：

- 实时检测；
- CNN 推理；
- Risk Score；
- Session；
- 报告结构化数据。

即使知识库服务宕机，核心监测必须正常工作。

---

# 13. 模型管理解耦

Model Center 只管理模型元数据与生产版本。

Python AI 服务启动时读取当前 Production Model。

Java 只维护：

```text
modelId
version
status
metrics
productionFlag
```

模型真实加载由 Python 负责。

---

# 14. Research Center 解耦

Research Center 只使用已有：

- Session；
- Subject；
- AnalysisResult；
- Model Metadata；
- Evaluation Result。

不能反向影响核心业务模型。

科研模式与用户模式共享底层数据能力，但 UI / API 可独立。

---

# 15. 配置解耦

所有以下内容必须进入环境变量或配置文件：

```text
MySQL host / port
Redis host / port
Python AI URL
MaxKB URL
Huawei LLM API URL
API Key
OBS bucket
JWT secret
本地数据目录
生产环境域名
```

禁止硬编码。

环境：

```text
application-local.yml
application-prod.yml
.env.local
.env.production
```

---

# 16. API 版本化

所有接口从第一天就带版本：

```text
/api/v1/*
/internal/v1/*
```

未来破坏性修改使用：

```text
/api/v2/*
```

不要直接修改旧接口导致前端整体失效。

---

# 17. DTO 与数据库实体解耦

禁止直接将数据库 Entity 暴露给前端。

必须分：

```text
Entity
DTO
VO
```

例如：

```text
EmgSessionEntity
CreateSessionRequest
SessionDetailVO
```

这样数据库表结构变化不会直接影响前端。

---

# 18. 核心模块依赖方向

只允许单向依赖：

```text
Frontend
   ↓
Java API
   ↓
Application Service
   ↓
Domain / Interfaces
   ↓
Infrastructure
```

Java 与 Python：

```text
Java
↓ HTTP Contract
Python AI
```

知识库：

```text
Java
↓ KnowledgeClient
RAG
```

严禁：

```text
Frontend → Python
Frontend → Redis
Python → MySQL业务表
Python → Frontend
RAG → MySQL业务表
Controller → Mapper跨层调用
Service A → Service B → Service A循环依赖
```

---

# 19. 大功能模块开发规则

后续开发仍然执行：

> 大模块一次完成，模块结束后再联调。

但“大模块开发快”不代表允许耦合。

每个模块完成前必须满足：

```text
输入接口明确
输出接口明确
内部实现封装
外部只能通过接口访问
不读取其他模块内部表/文件/类
```

---

# 20. 后续开发的强制检查项

每开发一个大功能，只检查以下架构问题：

1. 是否跨层访问？
2. 是否直接依赖具体第三方实现？
3. 是否存在硬编码地址/路径？
4. 是否绕过 Java 让前端直连 Python？
5. Python 是否侵入业务数据库？
6. 是否可以在不改调用方的情况下替换模块实现？
7. DTO 是否与数据库 Entity 分离？
8. 是否产生循环依赖？

如果出现上述问题，先解耦再进入下一模块。

---

# 21. 最终目标

MyoGuard 必须做到以下模块均可独立替换：

```text
前端           可替换
Java业务层     稳定
CNN模型        可替换
Python框架     可扩展
MySQL          可迁移RDS
Redis          可迁移云Redis
本地文件       可迁移OBS
MaxKB          可替换Dify/RAGFlow
华为LLM模型    可替换其他兼容API模型
WebSocket      可替换SSE/MQTT
```

最终架构目标不是“所有功能写在一起能跑”，而是：

> **每个模块独立、接口稳定、实现可替换，同时整条业务链能够完整运行。**

这条原则优先级高于具体框架和具体模型。