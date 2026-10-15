# MyoGuard 技术栈与系统架构设计

> 项目：MyoGuard——基于柔性肌电感知与 CNN 的腰部神经肌肉疲劳早期监测与智能干预系统  
> 文档用途：明确当前阶段前端、业务后端、AI 后端、数据库、实时通信、华为云部署及开发工具选型，作为后续项目开发的统一技术基线。
> 统一口径：目录名、端口、接口路径、模型路线以《MyoGuard_文档统一基线.md》为准，接口细节以《MyoGuard_完整接口文档_v1.md》为准。

---

# 1. 技术路线总览

MyoGuard 采用“前端可视化 + Java 业务后端 + Python AI 服务 + 华为云部署”的分层架构。

整体原则是：

> **前端负责展示，Java 负责业务，Python 负责 AI，华为云负责部署与数据服务。**

总体架构：

```text
柔性肌电采集设备 / 数据采集端
            ↓
      WebSocket / HTTP
            ↓
┌──────────────────────────────┐
│ Java Spring Boot 业务后端     │
│                              │
│ 用户管理 / 设备管理            │
│ 实验管理 / 肌电记录            │
│ WebSocket 网关                │
│ 风险评分 / 业务规则            │
│ AI 服务调度                   │
└──────────────┬───────────────┘
               │
        ┌──────┴──────┐
        ↓             ↓
   RDS MySQL        Redis
        │             │
        │             └─ 实时状态 / 缓存
        │
        └─ 用户 / 实验 / 历史检测数据
               │
               ↓
┌──────────────────────────────┐
│ Python AI Service            │
│                              │
│ EMG 信号预处理                │
│ 特征提取                      │
│ CNN 推理                      │
│ Multi-Peak Analysis          │
│ 疲劳概率输出                  │
└──────────────┬───────────────┘
               ↓
       Fatigue Probability
               ↓
      Java 风险决策与整合
               ↓
┌──────────────────────────────┐
│ Next.js / React 前端          │
│                              │
│ 实时 EMG 波形                 │
│ CNN 分类结果                  │
│ Risk Score                   │
│ 历史趋势                      │
│ 报告与干预建议                │
└──────────────────────────────┘
```

---

# 2. 前端技术栈

## 2.1 基础框架

当前前端直接参考工作区已有示范项目：

```text
C:\Users\lenovo\Desktop\华为cit建设\site
```

示范项目当前核心技术包括：

- Next.js 14
- React 18
- TypeScript
- Tailwind CSS
- Framer Motion
- GSAP
- Lenis
- Swiper
- Lottie

因此 MyoGuard 前端不再重新选型，直接沿用该技术体系。

最终前端主技术栈：

```text
Next.js 14
React 18
TypeScript
Tailwind CSS
GSAP
Framer Motion
ECharts
WebSocket
```

---

## 2.2 前端各技术职责

### Next.js 14

负责：

- 页面路由；
- 项目整体前端工程结构；
- 页面构建；
- 静态资源管理；
- 服务端渲染/静态生成能力；
- 前端生产构建。

本项目主要使用 App Router。

---

### React 18

负责：

- 实时监测组件；
- 波形组件；
- 风险状态组件；
- Dashboard；
- 设备状态；
- 实验记录；
- 历史数据展示。

---

### TypeScript

用于统一前端数据类型，例如：

```ts
interface EmgFrame {
  timestamp: number;
  leftChannel: number[];
  rightChannel: number[];
}

interface FatigueResult {
  fatigueProbability: number;
  label: "NORMAL" | "FATIGUE";
  confidence: number;
  modelVersion: string;
}
```

减少前后端接口字段不一致的问题。

---

### Tailwind CSS

负责：

- 页面布局；
- 响应式设计；
- 视觉主题；
- Dashboard 卡片；
- 科技感界面；
- 统一设计 token。

设计语言可以延续 `site` 的高端科研/生物科技视觉风格，但业务系统部分需更加偏实时监控平台。

---

### GSAP

主要用于：

- 首页科研故事动效；
- 肌电信号动画；
- 项目原理演示；
- ScrollTrigger；
- 数据流动画；
- 竞赛展示动画。

GSAP 不用于实时数据逻辑，只负责视觉表现。

---

### Framer Motion

主要用于：

- UI 组件进入/退出动画；
- 状态切换；
- 卡片变化；
- 风险等级变化；
- 页面过渡。

---

### ECharts

这是 MyoGuard 相比 `site` 必须新增的核心库。

主要用于：

- 实时 EMG 曲线；
- 左右腰肌对比；
- RMS 趋势；
- MDF/MNF 趋势；
- Multi-Peak Ratio；
- 疲劳概率曲线；
- Risk Score；
- 历史检测记录；
- 雷达图 / 热力图 / 时频图。

实时肌电页面将重点依赖 ECharts。

---

### WebSocket

负责前端与 Java 后端之间的实时通信。

主要传输：

- 实时 sEMG 数据；
- 当前设备状态；
- 当前疲劳概率；
- 风险评分；
- 预警信息。

典型数据流：

```text
EMG Device
   ↓
Spring Boot WebSocket
   ↓
Next.js Dashboard
   ↓
ECharts 实时绘制
```

---

# 3. 前端页面规划

建议至少包含以下页面：

```text
/                 项目首页（科研故事）
/login            登录 / 注册
/dashboard        总览监测中心
/monitor          01 实时监测中心
/signal-quality   02 信号质量中心
/analysis         03 AI 分析中心
/baseline         04 个人基线中心
/timeline         05 疲劳演化中心
/risk             06 风险预警中心
/intervention     07 干预反馈中心
/history          08 历史报告中心（含 /history/[sessionId] 报告详情）
/replay           实验回放
/research         09 科研实验中心
/models           10 模型管理中心
/knowledge        11 肌电知识助手
/devices          设备管理
/profile          用户健康档案
/cloud            华为云技术架构 / 运维展示
```

其中竞赛现场最重要的是：

```text
/dashboard
/monitor
/analysis
```

---

# 4. Java 业务后端技术栈

## 4.1 核心框架

推荐：

```text
Java 17（语言级别；本机 JDK 21 运行）
Spring Boot 3.2.5
Spring Web
Spring WebSocket
JWT（JJWT，自定义拦截器，不引入完整 Spring Security）
MyBatis-Plus 3.5.6
MySQL 8（本地 3307）
Redis（本地 6379，带密码）
```

---

## 4.2 Java 后端职责

Java 后端是整个系统的业务核心，不承担 CNN 模型训练。

主要负责：

### 用户模块

- 用户登录；
- 用户注册；
- 用户信息；
- 用户历史检测记录。

### 设备模块

- 设备注册；
- 设备状态；
- 设备在线/离线；
- 设备与用户绑定。

### 实验/检测模块

- 创建一次检测任务；
- 开始采集；
- 停止采集；
- 保存检测结果；
- 历史数据查询。

### 实时数据模块

- 接收肌电数据；
- 数据转发；
- WebSocket 推送；
- 实时状态缓存。

### AI 调度模块

负责调用 Python AI 服务。

例如：

```http
POST /internal/v1/predict
```

Java 不直接运行 CNN，而是将预处理后的窗口或数据片段交给 Python。

### 风险决策模块

最终风险可以由 Java 统一生成，例如：

```text
CNN Fatigue Probability
        +
Sitting Duration
        +
Multi-Peak Ratio
        +
RMS Change
        ↓
     Risk Score
```

风险等级：

```text
0–30     Low
31–60    Medium
61–100   High
```

---

# 5. Python AI 服务技术栈

## 5.1 核心技术

建议：

```text
Python 3.12
FastAPI + Uvicorn
NumPy
SciPy
Pandas
MindSpore 2.10（CPU，后续可切换 Ascend）
scikit-learn
imbalanced-learn（SMOTE）
PyWavelets
```

模型直接使用 MindSpore 实现，不经过 PyTorch 中转。

---

## 5.2 Python 服务职责

Python 后端只负责 AI 与信号算法，不承担复杂业务逻辑。

模块建议：

```text
backend-ai/
├── app/
│   ├── api/
│   ├── schemas/
│   ├── preprocess/
│   ├── features/
│   ├── quality/
│   ├── models/
│   ├── inference/
│   └── training/
├── scripts/
├── requirements.txt
└── main.py
```

模型权重统一存放在 `myoguard/data/models/`。

主要功能：

### EMG 信号预处理

包括：

- Band-pass Filter；
- 50 Hz Notch Filter；
- 去噪；
- 标准化；
- Sliding Window。

---

### 特征提取

可提取：

- RMS；
- MAV；
- WL；
- ZC；
- MDF；
- MNF；
- Peak Count；
- Multi-Peak Ratio。

这些特征不仅用于模型，还用于可解释展示。

---

### CNN 推理

生产主模型：

```text
paper-multiview-v1：论文多视图三分支网络（时域 / 频域 / 小波三视图伪图像，
ConvBlock + 残差 + 多尺度空间注意力，A2+B2+C2 融合）
```

对照基线：`simple-1dcnn-v1`（原始窗口 1D CNN）和 `rf-baseline-v1`（手工特征 + 随机森林）。

输入：

```text
EMG Time Window（2 s，双侧 LEFT/RIGHT）
```

输出：

```text
Normal / Fatigue
Fatigue Probability
Confidence
```

后续数据量足够时可扩展：

```text
Normal
Mild Fatigue
Severe Fatigue
```

但第一版优先二分类稳定落地。

---

## 5.3 AI API 示例

Java 调用：

```http
POST /internal/v1/predict
Content-Type: application/json
```

Python 返回（完整字段见接口文档 23.4）：

```json
{
  "windowId": "win-000128",
  "label": "FATIGUE",
  "fatigueProbability": 0.82,
  "confidence": 0.91,
  "modelVersion": "paper-multiview-v1",
  "features": {"rms": 0.42, "mdf": 73.5, "multiPeakRatio": 0.27}
}
```

Java 再根据这些结果生成业务风险结果。

---

# 6. Java 与 Python 的边界

这一点必须从开发初期就固定。

## Java 负责

```text
用户
设备
权限
实验记录
数据库
缓存
WebSocket
风险规则
报告
AI 调度
```

## Python 负责

```text
信号处理
EMG 特征
CNN 模型
模型加载
模型推理
模型指标
```

原则：

> **Python 不碰用户业务，Java 不训练深度学习模型。**

这样可以保证系统边界清晰。

---

# 7. 数据库技术栈

## 7.1 Huawei Cloud RDS for MySQL

建议使用 MySQL 8.x。

核心数据表可包括：

```text
sys_user
emg_device
emg_session
emg_record
ai_prediction
risk_record
intervention_record
system_event
```

其中原始高频 EMG 不建议全部逐点直接写 MySQL。

更合理的做法：

```text
原始大文件 / 批量数据
→ 文件或对象存储

结构化结果
→ RDS MySQL
```

MySQL 主要保存：

- 用户；
- 检测任务；
- 文件路径；
- AI 结果；
- 风险评分；
- 报告；
- 时间信息。

---

# 8. Redis

Redis 主要用于实时系统，不作为永久数据库。

可缓存：

```text
设备在线状态
当前检测任务
当前 CNN 概率
实时 Risk Score
WebSocket Session
临时波形窗口
```

例如：

```text
myoguard:device:{deviceId}:status
myoguard:session:{sessionId}:latest-risk
myoguard:session:{sessionId}:latest-ai
```

完整 Key 规范见《MyoGuard_本地开发环境与联调文档.md》3.2 节。

---

# 9. 实时通信设计

整体实时链路：

```text
肌电采集端
   ↓
Java WebSocket / TCP / HTTP
   ↓
Redis 临时缓存
   ↓
Python CNN 推理
   ↓
Java Risk Engine
   ↓
WebSocket
   ↓
Next.js
   ↓
ECharts
```

为了降低第一版复杂度，优先采用：

```text
采集端 → Java
Java → Python HTTP
Java → 前端 WebSocket
```

暂不引入 Kafka、RabbitMQ 等消息队列。

除非后续高并发需要，否则竞赛项目没有必要增加额外中间件。

---

# 10. 华为云技术栈

当前比赛方向要求作品与华为云产品结合，因此部署架构必须从一开始设计为华为云原生可运行。

推荐第一版：

```text
Huawei Cloud
│
├── ECS
│   ├── Nginx
│   ├── Next.js
│   ├── Spring Boot
│   └── Python AI Service
│
├── RDS for MySQL
│
├── Redis
│
├── CodeArts
│   ├── 代码智能体
│   ├── Repo
│   ├── Build
│   ├── Deploy
│   └── Pipeline
│
└── ModelArts（逐步接入）
    ├── 数据集
    ├── 模型训练
    └── 实验管理
```

---

# 11. ECS 部署结构

第一阶段不建议上 Kubernetes/CCE。

单 ECS 即可满足竞赛开发与演示。

建议：

```text
Ubuntu Server

/opt/myoguard/
├── frontend/
├── backend-java/
├── backend-ai/
├── knowledge-service/
├── data/
├── logs/
└── deploy/
```

进程：

```text
Nginx
Next.js
Spring Boot
Python FastAPI（backend-ai）
Python FastAPI（knowledge-service）
```

Nginx 路由：

```text
/        → Next.js
/api/    → Spring Boot
/ws/     → Spring Boot WebSocket
```

Python AI 服务与知识服务不直接暴露公网：

```text
backend-ai         127.0.0.1:8000
knowledge-service  127.0.0.1:8001
```

Java 内部调用即可。

---

# 12. CodeArts

CodeArts 应作为项目开发流程的一部分，而不是比赛结束后补截图。

建议使用路径：

```text
CodeArts 代码智能体
       ↓
代码开发与辅助修改
       ↓
Git Repo
       ↓
Build
       ↓
Artifact
       ↓
Deploy
       ↓
Huawei ECS
```

前端：

```text
npm install
npm run build
```

Java：

```text
mvn clean package
```

Python：

```text
pip install -r requirements.txt
```

最终通过 Pipeline 串联部署。

---

# 13. 推荐代码仓库结构

正式项目建议新建独立目录，不直接修改 `site`。

`site` 只作为 UI 和交互参考。

建议：

```text
myoguard/
├── frontend/            # Next.js 14
├── backend-java/        # Spring Boot
├── backend-ai/          # FastAPI + MindSpore
├── knowledge-service/   # RAG / LLM
├── simulator/           # 设备模拟器（硬件到位后改为 hardware/firmware 接入同一接口）
├── data/
├── deploy/
│   ├── nginx/
│   ├── scripts/
│   └── docker/          # 可选
├── docs/
├── LICENSE
└── README.md
```

这样后续进入中国总决赛/全球总决赛时，可以直接整理成 GitHub/Gitee 开源仓库。

---

# 14. 推荐接口划分

Java 对前端：

```text
/api/v1/auth/*
/api/v1/users/*
/api/v1/devices/*
/api/v1/sessions/*
/api/v1/reports/*
/api/v1/research/*
/api/v1/models/*
/api/v1/knowledge/*
/ws/session/{sessionId}
```

Java 对 Python：

```text
/internal/v1/health
/internal/v1/preprocess
/internal/v1/features
/internal/v1/predict
/internal/v1/models/*
/internal/v1/evaluate
```

Java 对知识服务：`/internal/v1/knowledge/*` 和 `/internal/v1/llm/*`。

不要让前端直接调用 Python。

---

# 15. 第一阶段 MVP 技术范围

第一版一定控制范围，先完成真正能跑的核心闭环。

> 范围更新：P0、P1、P2 全部纳入交付（见统一基线第 7 节），以下分级仅表示开发先后顺序。

## P0：必须完成

- Next.js Dashboard；
- ECharts 实时波形；
- Spring Boot 后端；
- Python FastAPI；
- EMG 数据输入；
- 1D CNN 二分类；
- Java 调用 Python；
- WebSocket 实时推送；
- MySQL 保存检测结果；
- Risk Score；
- 云端部署。

## P1：重要增强

- Redis；
- 设备管理；
- 历史检测记录；
- Multi-Peak Ratio；
- 报告页面；
- CodeArts Pipeline；
- ModelArts 训练记录。

## P2：比赛增强

- AI 智能解释；
- 个体基线；
- 多级疲劳；
- 双侧肌电对比；
- 数据热力图；
- 一键生成报告；
- 干预反馈闭环。

原则：

> **先保证 P0 完全可运行，再做 P1/P2。**

---

# 16. 当前最终技术选型

| 模块 | 技术选型 |
|---|---|
| 前端框架 | Next.js 14 |
| 前端核心 | React 18 |
| 前端语言 | TypeScript |
| UI | Tailwind CSS |
| 高级动画 | GSAP + Framer Motion |
| 数据可视化 | ECharts |
| 实时通信 | WebSocket |
| 业务后端 | Java 17 + Spring Boot 3.2.5 |
| ORM | MyBatis-Plus 3.5.6 |
| AI API | Python 3.12 + FastAPI |
| AI 框架 | MindSpore 2.10 |
| 主算法 | 论文多视图三分支网络（基线：1D CNN、随机森林） |
| 信号处理 | NumPy + SciPy + PyWavelets |
| 知识助手 | knowledge-service（BM25 RAG + 华为云 LLM，可替换 MaxKB） |
| 数据库 | 本地 MySQL 8.0.42:3307 → Huawei Cloud RDS MySQL |
| 缓存 | 本地 Redis:6379 → Huawei Cloud DCS Redis |
| Web 网关 | Nginx |
| 云服务器 | Huawei Cloud ECS |
| 开发工具 | Huawei Cloud CodeArts 代码智能体 |
| CI/CD | CodeArts Build + Deploy + Pipeline |
| AI 云平台 | ModelArts（逐步接入） |
| UI 示例参考 | `site` |

---

# 17. 技术选型核心原则

整个系统的技术设计遵循五条原则：

1. **算法不过度复杂**：CNN 能支撑当前数据就不强行堆模型；
2. **职责边界清楚**：Java 管业务，Python 管 AI；
3. **实时性优先**：WebSocket + Redis 支撑现场演示；
4. **华为云深度参与**：ECS、RDS、Redis、CodeArts、ModelArts进入真实开发链；
5. **最终代码可复现**：PPT 展示的功能必须能通过提交代码和部署说明真实运行。

项目最终目标不是搭建一个技术名词很多的系统，而是形成：

```text
真实肌电采集
      ↓
稳定信号处理
      ↓
CNN 实时识别
      ↓
Java 风险决策
      ↓
云端数据管理
      ↓
前端实时展示
      ↓
风险预警与干预
```

这套技术路线既能够支撑当前数据规模和团队开发能力，也能够满足华为 ICT 创新赛对于 AI 应用、华为云部署、实时 Demo 和工程完整度的要求。
