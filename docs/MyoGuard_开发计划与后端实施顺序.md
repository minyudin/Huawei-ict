# MyoGuard 开发计划与后端实施顺序

> **文档目标**：明确 MyoGuard 从当前“方案设计阶段”进入“工程实现阶段”后的实际开发顺序，优先完成后端，再开发前端，最后进行整体验证与华为云部署。
>
> **统一口径**：目录、端口、接口、模型路线以《MyoGuard_文档统一基线.md》为准；交付范围覆盖《软件功能延伸与国特对标方案》全部中心。
>
> **核心开发原则**：不采用“写一个接口测一个接口、写一个类测一个类”的碎片化开发方式。项目架构、数据流和功能边界已经较明确，因此以**大功能模块为单位一次性完成开发，每完成一个大模块后再进行一次联调检查**。不把细粒度单元测试、自测脚本和反复测试作为当前开发主线。

---

# 1. 总体开发策略

MyoGuard 当前已经完成：

- 项目定位；
- 科研路线；
- 论文主文与 Supporting Information 整理；
- 技术栈确定；
- 本地开发环境规划；
- 软件平台功能规划；
- 华为云总体架构规划。

接下来不再继续扩展大量新功能，而是进入工程实现。

总体开发顺序固定为：

```text
阶段 0：工程骨架与数据协议
        ↓
阶段 1：本地基础设施
        ↓
阶段 2：Java 核心业务后端
        ↓
阶段 3：实时肌电数据链路
        ↓
阶段 4：Python AI 后端
        ↓
阶段 5：Java + Python AI 联调
        ↓
阶段 6：高级业务能力
        ↓
阶段 7：科研 / 模型 / RAG 增强模块
        ↓
阶段 8：后端整体封板
        ↓
阶段 9：前端开发
        ↓
阶段 10：全系统联调
        ↓
阶段 11：华为云部署与竞赛包装
```

核心思想：

> **先把后端的数据、业务、AI 和实时链路全部做完整，再让前端一次性接成熟接口。**

这样可以避免前端开发过程中后端接口反复变化。

---

# 2. 关于测试：本项目采用“大模块完成后联调”的方式

当前阶段不安排以下开发模式：

- 每写一个 Controller 就单独测试；
- 每写一个 Service 就写单元测试；
- 每写一个 Python 函数就做独立测试；
- 为所有 CRUD 单独写测试脚本；
- 每个小改动都重新跑完整系统；
- TDD 驱动开发。

这些内容会明显拖慢当前项目的整体搭建速度，而且 MyoGuard 当前主要目标是先形成完整、可运行的竞赛作品。

我们采用：

```text
完成一个大模块
      ↓
统一启动
      ↓
检查主流程是否跑通
      ↓
发现问题集中修复
      ↓
进入下一模块
```

每次阶段联调只重点检查：

```text
服务能否正常启动
数据库是否正常读写
核心接口是否连通
数据流是否按照设计传递
最终结果是否能够正确返回
```

不追求当前阶段测试覆盖率。

后续如果项目进入长期维护、论文开源或正式产品化阶段，再补：

- 单元测试；
- 接口测试；
- 压力测试；
- 自动化测试；
- CI 测试流水线。

---

# 3. 阶段 0：先固定工程骨架和数据协议

这一阶段不开发具体业务功能，只做一次结构性确认，避免后续返工。

推荐总工程结构：

```text
myoguard/
│
├── backend-java/
│   └── Spring Boot
│
├── backend-ai/
│   └── Python + FastAPI + MindSpore
│
├── frontend/
│   └── Next.js
│
├── knowledge-service/
│   └── 轻量 RAG + 华为云 LLM（可替换 MaxKB）
│
├── simulator/
│   └── 设备模拟器
│
├── data/
│   ├── raw/
│   ├── processed/
│   ├── sessions/
│   └── models/
│
├── deploy/
│   ├── docker/
│   ├── nginx/
│   └── scripts/
│
└── docs/
```

这一阶段最重要的是确认 Java 与 Python 的接口数据结构。

例如 Python AI 接口 `POST /internal/v1/predict` 统一接受：

```json
{
  "sessionId": "300001",
  "windowId": "win-000128",
  "samplingRate": 1000,
  "channels": {"LEFT": [0.12, 0.15, 0.11], "RIGHT": [0.10, 0.13, 0.12]},
  "modelVersion": "production",
  "returnFeatures": true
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
  "features": {"rms": 0.42, "mdf": 61.8, "multiPeakRatio": 0.31},
  "signalQuality": {"sqi": 92, "contact": "GOOD", "motionArtifact": false}
}
```

接口已在《MyoGuard_完整接口文档_v1.md》中冻结，Java 与 Python 按该文档分别实现。

---

# 4. 阶段 1：本地基础设施

本地基础设施保持简单（以本机实际为准）：

```text
MySQL    → 本机原生 8.0.42，127.0.0.1:3307
Redis    → 本机原生 8.0.2，127.0.0.1:6379（密码 123456）
Java     → 本机运行
Python   → 本机运行（backend-ai/.venv）
Next.js  → 本机运行
```

Docker compose 只作为无本机数据库成员的可选替代，端口和账号与上面保持一致。

这一阶段完成：

- 可选的 `deploy/docker/docker-compose.yml`；
- MySQL 数据库初始化；
- Redis 启动；
- Java 数据源配置；
- Redis 配置；
- 基础环境变量文件。

完成后只做一次基础联调：

> Java 能连接 MySQL 和 Redis 即可进入下一阶段。

---

# 5. 阶段 2：Java 核心业务后端

Java 是整个系统的**业务中枢和唯一对前端开放的后端入口**。

推荐先把 Java 核心业务一次性做完整。

## 5.1 基础框架

建议：

```text
Java 17
Spring Boot 3
MyBatis-Plus
MySQL
Redis
JWT
WebSocket
```

先完成公共基础：

- 统一返回结构；
- 全局异常处理；
- JWT 登录鉴权；
- MyBatis-Plus；
- Redis 工具；
- 时间、ID、分页等公共工具；
- 文件路径配置；
- API 前缀规范。

## 5.2 第一批核心领域模块

建议一次性完成：

### User

- 用户注册；
- 登录；
- 用户资料；
- 基础健康档案。

### Device

- 设备注册；
- 设备状态；
- 设备绑定；
- 在线 / 离线状态。

### Subject

科研模式下：

- 受试者信息；
- 匿名编号；
- 基本实验属性。

### Experiment / Session

这是整个 MyoGuard 最重要的数据主体。

每次监测都生成一个 Session：

```text
session_id
user_id / subject_id
device_id
start_time
end_time
protocol
sampling_rate
channels
status
```

### Model Metadata

记录：

- 模型版本；
- 模型路径；
- 指标；
- 数据版本；
- 是否生产模型。

### Analysis Result

存储：

- fatigue probability；
- fatigue class；
- RMS；
- MDF；
- Multi-Peak Ratio；
- Risk Score；
- 时间戳。

这一阶段完成后做第一次真正的业务联调。

目标是：

```text
登录
↓
创建设备
↓
创建 Session
↓
写入模拟分析结果
↓
查询历史 Session
```

全部跑通即可。

---

# 6. 阶段 3：实时肌电数据链路

这一阶段先不依赖真正 CNN。

使用模拟 EMG 数据即可。

核心流程：

```text
EMG 数据
↓
Java 接收
↓
Redis 保存当前状态
↓
Session 数据记录
↓
WebSocket 广播
```

## 6.1 实时数据入口

Java 提供：

```text
HTTP / WebSocket
```

接收：

- deviceId；
- sessionId；
- channel；
- timestamp；
- signal chunk。

## 6.2 Redis 的职责

Redis 不负责长期保存完整 EMG。

主要保存：

```text
当前设备状态
当前 Session 状态
最新 EMG 窗口
最新 AI 结果
最新 Risk Score
WebSocket 实时状态
```

## 6.3 原始肌电不要逐采样点塞进 MySQL

sEMG 是高频信号，如果每个采样点都插入 MySQL，数据量会快速膨胀。

推荐本地阶段：

```text
data/sessions/{sessionId}/
├── raw_left.npy
├── raw_right.npy
├── processed.npy
└── metadata.json
```

或者 CSV / NPY 分块存储。

MySQL 只保存：

```text
Session 元数据
文件路径
分析结果
关键特征
风险记录
```

以后迁移华为云时：

```text
本地文件
↓
Huawei OBS
```

数据库只存 OBS 地址。

## 6.4 阶段联调

这阶段只需要验证：

```text
模拟 EMG
↓
Java
↓
Redis
↓
WebSocket
```

数据可以连续流动即可。

---

# 7. 阶段 4：Python AI 后端

这一阶段单独开发 Python，不急着连 Java。

Python AI 是整个项目的科研核心。

开发路线直接按照论文复现思路进行。

## 7.1 第一层：信号预处理

实现：

```text
Raw sEMG
↓
Band-pass
↓
Notch
↓
Normalization
↓
Window Segmentation
```

后续根据论文最终复现细节调整参数。

## 7.2 第二层：特征工程

按照 Supporting Information：

```text
Time Domain
Frequency Domain
Time-Frequency Domain
```

提取后构造成：

> pseudo-image

对应论文三分支输入。

## 7.3 第三层：论文网络复现

最终方向：

```text
Multi-view Branch Network
↓
Residual ConvBlock
↓
Spatial Attention
↓
Three-level Fusion
↓
Classifier
```

重点复现：

```text
A2 + B2 + C2
```

即：

- Residual Fusion；
- Channel-level Concatenation；
- Weighted Fusion。

## 7.4 当前没有真实数据怎么办

第一阶段允许：

- 模拟信号；
- 公开相似 sEMG；
- 人工构造 Normal / Fatigue 模式；
- 后续再替换真实数据。

平台开发阶段的目标不是立即复现论文精度，而是先让完整 AI Pipeline 可以运行。

换真实数据以后主要变化的是：

```text
训练数据
模型权重
阈值
```

系统接口不需要推倒重做。

## 7.5 Python 服务化

使用 FastAPI 暴露（前缀 `/internal/v1`）：

```text
GET  /internal/v1/health
POST /internal/v1/preprocess
POST /internal/v1/features
POST /internal/v1/predict
POST /internal/v1/predict/batch
GET  /internal/v1/models/current
POST /internal/v1/models/load
POST /internal/v1/evaluate
```

模型路线：论文多视图网络 `paper-multiview-v1` 为生产模型，`simple-1dcnn-v1` 与 `rf-baseline-v1` 为对照基线。滤波采用统一基线 4.2 节的三条通路。

Python AI 服务只负责 AI，不负责用户、数据库、权限和业务。

完成整个 Python 大模块后再进行一次 AI 模块级联调。

---

# 8. 阶段 5：Java + Python AI 联调

这是整个后端最关键的一次联调。

正式形成：

```text
EMG
↓
Java
↓
Python AI
↓
CNN / Multi-view Model
↓
Fatigue Probability
↓
Java
↓
Risk Engine
↓
Redis / MySQL
```

Java 调用 Python：

```text
Java AI Client
↓
HTTP
↓
FastAPI
```

Python 不直接对前端开放。

前端未来永远只访问 Java。

## 8.1 Risk Engine

第一版不用复杂模型。

例如综合：

```text
Fatigue Probability
Multi-Peak Ratio
RMS Change
MDF Change
Sitting Duration
```

输出：

```text
Risk Score 0–100
Low / Medium / High
```

风险算法后续可以继续调整，但接口保持不变。

这一阶段完成后，核心后端链路已经真正跑通。

---

# 9. 阶段 6：高级业务能力

核心链路跑通后，再一次性增加竞赛展示需要的软件功能。

推荐顺序：

## Signal Quality Guardian

计算：

- 接触异常；
- 工频噪声；
- 基线漂移；
- 饱和；
- Signal Quality Index。

## Personal Baseline

建立：

```text
RMS baseline
MDF baseline
Multi-Peak baseline
Fatigue baseline
Left/Right balance
```

## Fatigue Timeline

将分析结果按时间组织成：

```text
Normal
↓
Mild
↓
Fatigue Accumulation
↓
High Risk
```

## Risk Event

记录：

- 风险发生时间；
- 风险等级；
- 触发原因；
- 当前指标。

## Intervention

记录：

- 建议类型；
- 用户是否执行；
- 干预时间；
- 干预前指标；
- 干预后指标。

## Historical Report

生成：

- 日报告；
- Session 报告；
- 风险摘要；
- 趋势数据。

## Replay

支持历史 Session：

```text
1×
5×
20×
50×
```

快速回放。

这整个阶段开发完以后再统一联调一次。

---

# 10. 阶段 7：科研中心、模型中心和 RAG

这些都属于后端增强，不应抢核心链路的开发时间。

## Research Center Backend

提供：

- Subject；
- Experiment；
- Session；
- Raw Data metadata；
- Features；
- Evaluation；
- Confusion Matrix 数据；
- 训练记录。

## Model Center Backend

支持：

```text
模型登记
模型版本
指标记录
Production Model
Deploy
Rollback
Compare
```

## Knowledge Assistant

默认使用 `knowledge-service`（BM25 检索 + 华为云 LLM，OpenAI 兼容接口），也可以通过 `KnowledgeClient` 切换为成熟项目：

```text
MaxKB / Dify / RAGFlow
+
Huawei LLM API
```

Java 只负责：

- 用户鉴权；
- 请求代理；
- 对话记录；
- 与当前检测结果拼接必要上下文。

不自行重新实现完整 RAG。

这一阶段完成后，后端功能基本达到竞赛完整版。

---

# 11. 阶段 8：后端封板

此时停止继续增加后端功能。

进行一次完整后端联调：

```text
MySQL 3307 / Redis 6379
        ↓
Spring Boot
        ↓
Python AI
        ↓
knowledge-service / LLM
```

重点确保以下完整流程成立：

```text
用户登录
↓
设备连接
↓
创建 Session
↓
接收 EMG
↓
Python 推理
↓
风险计算
↓
实时状态保存
↓
历史记录
↓
报告生成
↓
实验回放
↓
知识问答
```

完成后后端 API 尽量冻结。

然后再正式进入前端。

---

# 12. 阶段 9：前端开发

前端此时面对的是一套已经稳定的后端 API。

使用：

```text
Next.js 14
React 18
TypeScript
Tailwind CSS
ECharts
GSAP
Framer Motion
WebSocket
```

视觉和动画参考：`frontend/src/components/site/`（原根目录 `site/` 克隆已删除）。

前端页面按照平台功能一次性开发。

建议首先做：

```text
/dashboard  /monitor  /signal-quality  /analysis  /baseline  /timeline
/risk  /intervention  /history  /replay  /research  /models  /knowledge
/devices  /profile  /cloud
```

不要前后端同时来回改业务逻辑。

---

# 13. 阶段 10：全系统联调

此时才进行真正意义上的完整系统联调。

链路：

```text
模拟/真实 EMG
↓
Java
↓
Python AI
↓
Risk Engine
↓
Redis / MySQL
↓
WebSocket
↓
Next.js
↓
实时界面
```

并同时验证：

```text
历史报告
实验回放
模型中心
科研中心
知识助手
```

如果没有真实硬件，就继续使用模拟数据源保证完整流程可展示。

---

# 14. 阶段 11：华为云部署

本地全部完成以后再迁云。

目标结构：

```text
Huawei Cloud
│
├── ECS
│   ├── Nginx
│   ├── Next.js
│   ├── Spring Boot
│   ├── Python AI
│   └── knowledge-service（或 MaxKB）
│
├── RDS MySQL
├── Redis
├── OBS（原始数据/模型，可选）
├── CodeArts
└── ModelArts（后续增强）
```

本地和云端保持同一套业务代码。

只是把：

```text
本地 MySQL 3307 → RDS
本地 Redis 6379 → Huawei DCS Redis
本地 data → OBS
```

替换掉即可。

---

# 15. 推荐的后端实际开发顺序

如果只看后端，我建议严格按照：

```text
① 本地 MySQL 3307 + Redis 6379

② Spring Boot 基础框架

③ User / Device / Subject / Session / Model / Result

④ 实时 EMG 接收 + Redis + WebSocket

⑤ Python 预处理与特征工程

⑥ 论文 Multi-view AI 网络

⑦ FastAPI 服务化

⑧ Java 调 Python AI

⑨ Risk Engine

⑩ Signal Quality

⑪ Personal Baseline

⑫ Fatigue Timeline

⑬ Risk Event / Intervention

⑭ Historical Report

⑮ Experiment Replay

⑯ Research Center Backend

⑰ Model Center Backend

⑱ knowledge-service（RAG）+ Huawei LLM API

⑲ 后端整体联调与封板
```

这套顺序的核心原因是：

> **前面的模块是后面模块的数据基础，因此从数据与业务底座开始，最后再加科研、模型和大模型功能，返工最少。**

---

# 16. 开发过程中暂时不要做的事情

当前不建议提前做：

```text
大量单元测试
复杂权限体系
微服务拆分
Kubernetes
高并发架构
消息队列集群
复杂 DevOps
自动扩缩容
完整医疗合规体系
```

这些不是当前竞赛作品的核心。

当前最重要的是：

```text
功能完整
数据真实/可模拟
AI 能跑
接口稳定
实时链路通
Demo 好看
华为云可部署
```

---

# 17. 当前阶段真正的第一目标

第一阶段不要想着一次做完整个平台。

真正的第一个里程碑应该是：

```text
本地 MySQL + Redis
        ↓
Spring Boot
        ↓
创建 Session
        ↓
模拟 EMG 输入
        ↓
Python AI 返回结果
        ↓
Java 保存结果
```

这条链跑通以后，再逐层扩展。

最终核心链路：

```text
EMG
→ Python AI
→ Java
→ Database / Redis
→ WebSocket
→ Frontend
```

一旦这条链完全建立，后面的 Signal Quality、Baseline、Timeline、Replay、Research Center、Knowledge Assistant，本质上都是在同一套平台上继续增加业务模块，不需要再改变系统根架构。

---

# 18. 最终结论

MyoGuard 的开发不应该采用碎片化“写一点、测一点、再写一点”的推进方式。

最适合当前项目的方式是：

> **架构先固定，大模块一次做完，大模块结束后集中联调，后端整体完成并封板后，再开发前端。**

后端的优先级则是：

> **业务数据底座 → 实时肌电链路 → Python AI → Java/Python 集成 → 风险与个体化 → 科研与模型管理 → RAG 知识库。**

这样既符合目前项目的技术依赖关系，也能够最大程度减少返工，并最快形成可以用于华为 ICT 创新赛展示的完整作品。