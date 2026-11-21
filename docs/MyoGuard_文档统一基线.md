# MyoGuard 文档统一基线（唯一权威口径）

> 本文档是所有 MyoGuard 文档的**统一裁决表**。其他文档与本文冲突时，以本文为准；接口细节以《MyoGuard_完整接口文档_v1.md》为唯一契约。
> 版本：v1.1（文档统一版） 适用代码目录：`myoguard/`

---

## 1. 工程目录（唯一命名）

```text
myoguard/
├── backend-java/        # Spring Boot 3 业务中枢（唯一对前端开放）      :8080
├── backend-ai/          # Python FastAPI + MindSpore 算法引擎（仅内网）  :8000
├── knowledge-service/   # 知识助手 / LLM 服务（RAG，仅内网，可替换 MaxKB）:8001
├── frontend/            # Next.js 14 前端                               :3000
├── simulator/           # 设备模拟器 / 文件回放上传端（模拟硬件）
├── data/                # raw/ processed/ sessions/ models/ datasets/
├── deploy/              # nginx/ scripts/ docker/（可选）
└── docs/                # 架构、论文复现说明、部署说明
```

废弃名称：`ai-service`、`ai-python`、`rag/`、`MyoGuard/`（大写根目录）。

reference site 逆向克隆（原根目录 `site/`）已从仓库删除；导引页 / 登录页的视觉沿用 `frontend/src/components/site/` 与 `frontend/src/styles/site.src.css`。

## 2. 本地环境（以本机实际为准）

| 组件 | 实际配置 |
|---|---|
| MySQL | 本机原生 MySQL **8.0.42**，`127.0.0.1:3307`，库 `myoguard`，账号 `myoguard` / `123456`，数据目录 `C:\Users\lenovo\MyoGuardLocal\mysql`，脚本 `local_services/mysql/*.bat` |
| Redis | 本机原生 Redis **8.0.2**（`D:\code\Redis-8.0.2-Windows-x64-msys2-with-Service`），`127.0.0.1:6379`，密码 `123456`，database 0 |
| JDK / Maven | JDK 21（编译级别 Java 17），Maven 3.9.10 |
| Python | Python 3.12 venv：`myoguard/backend-ai/.venv`，MindSpore 2.10（CPU） |
| Node | Node 22 + npm（registry: npmmirror） |
| Docker | 可选。`deploy/docker/docker-compose.yml` 提供与上表**同端口、同账号**的 MySQL/Redis，供无本机数据库的成员使用 |

端口约定：Frontend 3000 / Java 8080 / Python AI 8000 / Knowledge 8001 / MySQL 3307 / Redis 6379。

所有地址、账号、密钥均通过 `application-local.yml` / `application-prod.yml` / `.env` 配置，禁止硬编码到业务代码。

## 3. 接口口径

| 项 | 统一值 |
|---|---|
| 前端 → Java | `/api/v1/*`，统一返回 `{code,message,data,timestamp}` |
| WebSocket | `/ws/session/{sessionId}?token=<JWT>`（废弃 `/ws/emg`） |
| Java → Python AI | `http://127.0.0.1:8000/internal/v1/*`（废弃 `/predict`、`/api/v1/emg/analyze`、`/internal/ai/*`） |
| Java → Knowledge | `http://127.0.0.1:8001/internal/v1/*` |
| JSON 命名 | 全部 camelCase（废弃 snake_case 示例） |
| 分类字段 | `label`，取值大写：`NORMAL` / `FATIGUE`（预留 `MILD_FATIGUE` / `SEVERE_FATIGUE`；废弃 `class`、小写 `fatigue`） |
| 通道 | `channels` 为对象：`{"LEFT":[...],"RIGHT":[...]}`（废弃二维数组写法） |
| ID | 雪花 ID，JSON 中一律字符串 |
| 设备鉴权 | 设备注册返回 `deviceSecret`；心跳和数据上传使用请求头 `X-Device-Secret`（也接受 JWT） |

## 3.1 硬件与通道口径（12 电极 FES 贴片）

| 项 | 统一值 |
|---|---|
| 采集贴片 | 论文 Fig.S19 的 FES 网状电极贴片：**1 片贴在 L4–L5，共 12 个单极电极**（Ø4.8 mm，两排交错各 6 个） |
| 通道名 | `CH1`–`CH12`；创建 Session 不传 `channels` 时默认就是这 12 个 |
| 左右分组 | 默认 `CH1–CH6` 在脊柱左侧（左组）、`CH7–CH12` 在右侧（右组）。布置不同时在 AI 服务配置 `MYOGUARD_AI_LEFT_CHANNELS` / `MYOGUARD_AI_RIGHT_CHANNELS`，接口不变 |
| 双侧指标 | `rmsLeft` / `rmsRight`、`mdfLeft` / `mdfRight` 取左组、右组的平均值；`symmetryIndex` 由两组平均 RMS 计算；`correlation` 是两组平均信号包络的相关系数 |
| 聚合指标 | rms、mdf、multiPeakRatio 等对实际采集到的通道求平均，`perChannel` 中给出每个电极的值 |
| 信号质量 | 整窗 SQI 取各通道 SQI 的第 25 百分位：最多 3 个电极质量差，整窗仍然有效；问题按电极逐一提示 |
| 模型输入 | 每个电极单独计算三视图伪图像，叠加为 `[12, …]`；论文严格模式下每个电极是一个单通道样本 |
| 兼容 | 仍支持 `LEFT/RIGHT` 双通道会话（旧设备、当前前端演示），AI 服务把每一侧的信号分摊到该侧的 6 个电极位置后再送入模型 |
| 前端 | 本次未改动；12 通道波形展示后续再适配 |
## 4. 信号处理与模型口径

### 4.1 采样与窗口

- 默认采样率 1000 Hz（接口允许 500–4000 Hz）。
- 推理窗口 2 s，步长 1 s（Java 侧缓冲满 2 s 即触发推理）。

### 4.2 三条预处理通路（解决论文滤波参数矛盾）

论文正文 4.6 节 SNR 计算用 20–500 Hz，4.7 节 CNN 输入用 200–500 Hz，而 Figure 5G 的疲劳指标却是 **5–10 Hz** 频段积分面积——同一条 20/200 Hz 高通链路不可能保留 5–10 Hz 成分。因此系统明确拆分为三条通路：

| 通路 | 滤波 | 用途 |
|---|---|---|
| A 标准 sEMG | 带通 20 Hz – min(500, 0.45·fs) + 50 Hz 陷波 | 实时波形、RMS/MAV/WL/ZC/MDF/MNF、信号质量 |
| B 论文模型输入 | 带通 200 Hz – min(500, 0.45·fs) + ICA 去伪迹（左右通道联合）+ 小波去噪 + 归一化 | 多视图网络的时域/频域/小波视图 |
| C 低频疲劳带 | 原始信号去均值、低通 20 Hz | 5–10 Hz 功率谱面积（PSA）、多峰事件检测 |

参数只存在于 Python 默认配置中，Java 不感知。

### 4.3 模型路线（统一）

| 模型版本 | 框架 | 定位 |
|---|---|---|
| `paper-multiview-v1` | MindSpore | **生产主模型**：论文多视图三分支网络（ConvBlock + 残差 + 多尺度空间注意力，A2+B2+C2 融合，SMOTE，分层五折） |
| `simple-1dcnn-v1` | MindSpore | 轻量基线：原始窗口 1D CNN |
| `rf-baseline-v1` | scikit-learn | 传统分类器基线：手工特征 + 随机森林 |
| `paper-multiview-strict-v1` | MindSpore | 论文严格模式：2 kHz / 200–500 Hz / 单通道样本 / 普通分层五折 / 融合特征两阶段 SMOTE。用于与论文 Table S1、S2 同口径对比，默认不作为生产模型 |

旧文档中"以简单 1D CNN 为主算法"统一改为：**论文多视图网络为主，1D CNN 与传统分类器为对照基线**。三者都通过 `ModelAdapter` 接入，Java 不感知模型结构。

### 4.4 论文数据勘误（复现与答辩统一口径）

| 位置 | 论文写法 | 统一采用 |
|---|---|---|
| 正文 2.5 节 | 非疲劳识别 95%，疲劳识别 81.67% | 以 Fig.5I 混淆矩阵与 Table S2 为准：**非疲劳 81.22%，疲劳 95.00%** |
| Table S1 | 表头 Precision | 正文称 accuracy；均值 88.73%，F1 均值 94.57% |
| Fig.5H / S20 | ANN / recurrent | 实际为卷积网络（多视图分支 CNN） |
| 阻抗 | kΩ/cm²、kΩ cm⁻² 混用 | 约 40 kΩ·cm²（10 Hz） |
| 杨氏模量 | 1.8 / 1.85 MPa | 1.85 MPa |

当前没有真实受试者数据，因此训练使用按论文现象构造的**仿真久坐 sEMG**（见 `myoguard/docs/paper-reproduction.md`）。所有展示的精度指标都必须标注数据来源（SIMULATED / REAL），**不得把仿真数据上的精度表述为论文复现精度**。

## 5. 风险口径

```text
riskScore = 100 × (0.50·P_fatigue + 0.20·MPR_norm + 0.15·Sitting_norm + 0.15·BaselineDev_norm)
```

- `MPR_norm = min(MPR / 0.15, 1)`（论文中疲劳信号占比约 15%）
- `Sitting_norm = min(连续久坐分钟 / 90, 1)`
- `BaselineDev_norm`：与个人基线 RMS、MDF、MPR、对称性偏差的均值，截断到 [0, 1]；无基线时取 0，权重并入 P_fatigue

信号质量门控：SQI < 40 的窗口标记为低可信，不进入风险计算。

风险等级：0–30 为 LOW，31–60 为 MEDIUM，61–100 为 HIGH。连续 3 个窗口为 HIGH 时生成风险事件和干预建议。

疲劳阶段：NORMAL → STABLE → MILD_FATIGUE → FATIGUE_ACCUMULATION → HIGH_RISK → RECOVERY（对应论文的 non-fatigue / accumulation / threshold / excessive）。

## 6. 知识助手口径

- 默认实现：`knowledge-service`（轻量 RAG。BM25 检索论文、补充材料和项目文档；LLM 通过 OpenAI 兼容接口调用华为云 MaaS / 盘古模型，在 `.env` 中配置）。
- 未配置 LLM Key 时，退化为"检索片段 + 模板化回答"，保证演示可用。
- 可替换实现：MaxKB / Dify / RAGFlow，只需在 Java 中切换 `KnowledgeClient` 的实现（`myoguard.knowledge.provider=local|maxkb`）。
- 知识服务宕机不得影响检测、推理、风险、报告结构化数据。

## 7. 范围口径

《软件功能延伸与国特对标方案》中的全部中心均纳入交付范围（不再只做 P0）：

01 实时监测、02 信号质量、03 AI 分析、04 个人基线、05 疲劳演化、06 风险预警、07 干预反馈、08 历史报告、09 科研实验、10 模型管理、11 肌电知识助手；外加 AI 报告助手、设备管理、用户健康档案、华为云架构 / 运维展示页。

开发仍按"后端优先、大模块联调"执行；由于接口已冻结，前端可以基于契约并行开发。

## 8. 各文档修订记录

| 文档 | 本次统一修改 |
|---|---|
| 项目构想 | 主模型路线、工程目录、风险口径 |
| 技术栈与系统架构设计 | Python 目录名、接口路径、WS 路径、Java 版本、知识服务 |
| 开发计划与后端实施顺序 | 目录结构、接口示例、知识服务、范围 |
| 解耦开发规范 | 预测接口示例、知识服务实现名 |
| 完整接口文档 v1 | 服务地址、设备鉴权、预处理通路、模型信息、知识服务内部接口、勘误说明 |
| 本地开发环境与联调文档 | 改为本机原生 MySQL 3307 / Redis 6379（带密码），以及目录、接口、启动顺序 |
| 软件功能延伸与国特对标方案 | 知识助手默认实现、交付范围 |
