# MyoGuard 华为云接入与新增开发计划

> 编写日期：2026-10-21 · 对应 `main` 分支
> 用途：列清两件事——(一) 现有系统里哪些华为能力**还没有接入**；(二) 接下来**要新做**的功能。每一项写明现状、要改的代码、配置项、需要团队准备的资源和验收标准。
> 依据：代码现状、[ROADMAP](./ROADMAP.md)、[华为云创新可行性评估](./MyoGuard_华为云创新可行性评估.md)（官方文档核查结果）。
> 状态口径：**已接入** = 已在本系统中实际调用成功；**本地替代** = 功能可用但跑在本地组件上；**未接入** = 代码里没有调用；**未联调** = 代码已写但没有在华为云上实测。答辩材料只能按这里的状态表述。

---

## 0. 总览

| 类别 | 项目 | 当前状态 | 需要团队准备 |
|---|---|---|---|
| 已接入 | ModelArts Studio（MaaS）/ 盘古：AI 报告、知识问答 | 已接入（本机当前未配置 Key，回退到本地模板） | MaaS API Key |
| 一、待接入 | ECS 部署 | 本地替代（开发机 Docker） | ECS、域名 / 证书 |
| 一、待接入 | RDS for MySQL | 本地替代（MySQL 容器） | RDS 实例 |
| 一、待接入 | DCS Redis | 本地替代（Redis 容器） | DCS 实例 |
| 一、待接入 | OBS | 本地替代（本地文件，`ObsSignalStorage` 为空壳） | OBS 桶、AK/SK |
| 一、待接入 | MindSpore 模型上线 | 已安装；论文模型已训练但未作为生产模型 | 无 |
| 一、待接入 | ModelArts 训练 / 模型管理 | 未接入 | ModelArts 配额 |
| 一、待接入 | CodeArts 码道代码智能体（**赛题必选**） | 未使用 | 团队成员账号 |
| 一、待接入 | CodeArts Pipeline | 未接入 | CodeArts 项目 |
| 二、新做 | IoTDA 虚拟贴片接入 | 代码完成 · 本地已测 · 未联调 | IoTDA 实例 |
| 二、新做 | 盘古预测大模型「还能坐多久」 | 代码完成 · 本地已测 · 未训练 / 未联调（[接入说明](MyoGuard_盘古预测接入说明.md)） | ModelArts Studio 预测大模型 |
| 二、新做 | AgentArts 健康智能体 | 未开始 | AgentArts 公测资格 |
| 二、新做 | MetaStudio 数字人教练 | 未开始 | MetaStudio |
| 二、新做（后置） | 鸿蒙元服务（DevEco 模拟器） | 未开始 | DevEco Studio、开发者账号 |
| 二、新做（后置） | GeminiDB Influx 时序存储 | 未开始 | GeminiDB 实例 |

云架构页 `/cloud` 已按上表如实标注每个华为云节点（读取 `GET /api/v1/system/info` 的 `deployment` 字段，见接口文档 21.2）。

---

## 一、尚未接入的华为能力

### 1.1 ECS + RDS + DCS 上云部署

- **现状**：全部服务跑在开发机 Docker Compose（`deploy/docker/docker-compose.backend.yml`），公网演示用 Cloudflare 临时隧道，地址会变。
- **要做**：
  - Java 使用 `prod` 配置；只改环境变量 `MYSQL_HOST`、`MYSQL_USERNAME`、`MYSQL_PASSWORD`、`REDIS_HOST`、`REDIS_PASSWORD`，代码不用改；compose 去掉本地 mysql / redis 服务。
  - 改掉默认密码 `123456`、默认 `MYOGUARD_JWT_SECRET`、演示账号密码。
  - 域名 + HTTPS，Nginx 证书配置。
- **验收**：公网域名可访问；`/api/v1/system/health` 全部 `UP`；云架构页 RDS / DCS 节点自动变为「已接入」（判定规则：数据库 / Redis 地址为带域名的非本地地址）。
- **需要**：ECS（建议 4 核 8 GB 以上）、RDS for MySQL 8.0、DCS Redis、安全组、域名。

### 1.2 OBS 对象存储

- **现状**：`backend-java/src/main/java/com/myoguard/integration/storage/ObsSignalStorage.java` 是空壳，原始肌电存本地文件（`LOCAL_FILE`）。
- **要做**：用华为云 OBS Java SDK（`esdk-obs-java`）实现 `SignalStorage` 接口：按会话分对象写入原始肌电、元数据；回放和导出从 OBS 读取。
- **配置**（`application-prod.yml` 已预留）：`MYOGUARD_STORAGE_TYPE=OBS`、`OBS_ENDPOINT`、`OBS_BUCKET`、`OBS_ACCESS_KEY`、`OBS_SECRET_KEY`。
- **验收**：新会话的原始数据在 OBS 控制台可见；回放、CSV / 原始数据导出正常；云架构页 OBS 节点变为「已接入」。
- **需要**：OBS 桶、AK/SK（只放环境变量或 `.env`，不入库）。

### 1.3 MaaS / 盘古配置持久化

- **现状**：代码已接入（knowledge-service 通过 OpenAI 兼容接口调用 `https://api.modelarts-maas.com/v1`）；Key 只在容器环境变量里，换机器或重建容器后丢失，当前本机为「未配置 Key」。
- **要做**：在 `deploy/docker/.env`（已被 `.gitignore` 忽略）写入 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`、`LLM_TIMEOUT`；部署文档补充这一步。
- **验收**：AI 报告和问答返回 `generatedBy: HUAWEI_LLM`；云架构页「华为云 MaaS / 盘古」节点为「已接入」。

### 1.4 MindSpore 模型上线

- **现状**：MindSpore 2.10 已装在 AI 容器；2026-10-21 已在 12 通道仿真数据上训练 `paper-multiview-v1` 和 `simple-1dcnn-v1`（结果见 [paper-reproduction.md 第 4 节](./paper-reproduction.md)）。三者在仿真数据上准确率接近（0.75–0.77），生产模型仍为随机森林 `rf-baseline-v1`。
- **要做**：如需在答辩中展示 MindSpore 模型在线推理，可在模型管理中心把 `paper-multiview-v1` 设为生产（已支持一键切换与回滚），并如实说明其在仿真数据上的指标。
- **验收**：云架构页 MindSpore 节点在生产模型为 MindSpore 模型时自动显示「已接入」。

### 1.5 ModelArts 训练 / 模型管理

- **现状**：训练在本机 CPU 上用 `backend-ai/scripts/train_all.py` 完成，代码里没有调用 ModelArts。
- **要做**：把 `backend-ai/app/training/` 打包为 ModelArts 训练作业（MindSpore 镜像，可选昇腾资源）；数据集与模型产物放 OBS（依赖 1.2）；训练完成后写回 `data/models/model_registry.json`（注册表已改为只存文件名，可跨机器使用）。
- **验收**：模型管理中心出现一条由 ModelArts 训练产生的版本，附评估结果。
- **需要**：ModelArts 配额与余额。

### 1.6 CodeArts 码道代码智能体（赛题必选）

- **现状**：赛题要求「华为云码道 CodeArts 代码智能体为必选开发工具」，仓库中没有任何使用记录。**这是当前最大的合规风险。**
- **要做**：团队成员用 CodeArts 完成本文第二部分的部分任务，覆盖需求理解、代码生成、项目构建、问题修复、部署上线五个环节；每次使用按《[华为云开发实践记录](./MyoGuard_华为云开发实践记录.md)》模板留存截图、提交号和耗时。
- **注意**：只能由团队成员真实操作，不能事后补截图或编造。
- **需要**：CodeArts 账号（CodeArts IDE 体验版 50 人内免费）。

### 1.7 CodeArts Pipeline

- **现状**：仓库里没有流水线配置。
- **要做**：Maven 构建 Java、构建 Python 与前端镜像、部署到 ECS；推送 `main` 自动触发。
- **验收**：推送 `main` 后自动部署到 ECS；云架构页 CodeArts 节点改为「已接入」（届时需更新 `cloud/page.tsx` 中 `adoptionOf()` 的判定）。
- **依赖**：1.1。

---

## 二、要新做的功能

> 原则：每一项都接进**现有功能**，不另起炉灶；每一项都保留本地兜底，没配置华为云时系统照常可用，界面标注实际使用的是哪种方式。

### 2.1 IoTDA 虚拟贴片接入（第 1 优先）

> **进展（2026-10-19）**：代码完成。本地用 Mosquitto 加桥接脚本代替平台，整条链路已跑通；还没在华为云 IoTDA 上联调。实现细节、配置、验证结果和联调步骤见 [MyoGuard_IoTDA接入说明.md](MyoGuard_IoTDA接入说明.md)。设备影子和 OTA 没有做。

- **目标**：仿真器作为一台「数字孪生贴片」通过 MQTT 接入 IoTDA；以后换真实硬件，云端不改。
- **要改**：
  - `simulator/simulator.py`：新增 MQTT 上报模式（IoTDA 一机一密鉴权），上报内容与现有 HTTP 上报一致；保留 HTTP 模式。
  - IoTDA 产品模型：定义 12 通道数据、信号质量属性；设备影子保存采样配置。
  - Java：新增接收 IoTDA 规则引擎 HTTP 转发的入口，复用 `IngestService` 现有处理逻辑；校验转发来源。
  - 设备页：显示设备来源（直连 / IoTDA）和 IoTDA 在线状态。
  - 云架构页：新增 IoTDA 节点及判定。
- **配置**：IoTDA 接入地址、设备 ID、设备密钥、转发校验密钥（环境变量，不入库）。
- **验收**：IoTDA 控制台能看到设备上线与消息；仿真会话经 IoTDA 正常出波形、风险和提醒；断开后设备页 30 秒内显示离线。
- **需要**：IoTDA 实例（产品页有免费试用入口，额度未核实）。

### 2.2 盘古预测大模型：「还能坐多久」（第 2 优先）

- **背景**：本地方案（近 5–15 分钟风险分 Theil–Sen 线性外推）已在演示会话上验证不可用，未合入代码（ROADMAP 7.7b）。风险分在疲劳累积期是阶跃上升，需要用多次会话训练的时序模型。
- **要做**：
  1. **训练数据导出**（不需要账号，先做）：从分析结果中按会话导出逐窗口时序：MDF、5–10 Hz 能量占比、多峰事件比例、风险分、疲劳概率、连续久坐时长、个人基线偏离度；目标列为「未来是否 / 多久后进入高风险」。格式按 ModelArts Studio 预测大模型数据集要求整理。
  2. 在 ModelArts Studio 上微调 `Pangu-Predict-Reg-TS`（时序回归，最多预测 128 个未来点）或 `Pangu-Predict-Cla-TS`（时序分类），部署为在线服务。
  3. Java 新增预测客户端（接口格式以部署后的 API 文档为准），风险中心和会话页显示「约 N 分钟后进入高风险」，并标注「盘古预测大模型」。
  4. 同时训练一个本地对照模型，按会话留出评估两者误差，如实展示。
- **验收**：留出会话上给出平均绝对误差；界面只在误差可接受时展示预测。
- **需要**：ModelArts Studio 预测大模型（区域：西南-贵阳一 / 华东-上海一；计费未核实）。
- **进展**：训练数据导出、Java 预测客户端、风险中心 / 会话页显示位、留出评估脚本已完成，详见《[盘古预测接入说明](MyoGuard_盘古预测接入说明.md)》。选定时序回归、目标列为风险分（连续值），网关换算到达 61 分的时间；默认关闭，未记录留出误差时不显示。ModelArts Studio 上的训练、部署和联调**尚未进行**。

### 2.3 AgentArts 健康智能体（第 3 优先）

- **目标**：知识助手从「检索问答」升级为能调用工具的智能体：查询会话与窗口、对比个人基线、查询干预历史、读取 2.2 的预测结果，再给出解释和干预计划。判断仍由模型和数据负责，智能体只负责规划和解释。
- **要改**：
  - 在 AgentArts 上配置智能体与 Skill；Skill 只调用 Java 网关的只读接口（需要单独的服务账号与权限范围）。
  - Java：`KnowledgeClient` 新增 AgentArts 实现，由 `myoguard.knowledge.provider` 切换；未配置时继续使用现有 `local` 问答。
  - 前端知识助手：回答下方列出调用了哪些工具和数据来源；保留「不作为临床诊断依据」。
- **验收**：问「为什么今天风险比昨天高」，智能体自行调出两天的会话与基线对比，回答附数据来源。
- **需要**：AgentArts 公测资格（官网标注「申请公测 / 免费试用」）。

### 2.4 MetaStudio 数字人康复教练（第 4 优先）

- **目标**：干预建议（后仰、侧屈、踏步、起身）配数字人示范视频与语音讲解。
- **要做**：
  - 团队在 MetaStudio 控制台用「视频制作」生成 3–4 段示范视频（数字人模型不能导出，只能在 MetaStudio 内制作）。
  - 视频文件放 OBS（依赖 1.2）或前端静态资源；干预建议与提醒卡片增加播放位，没有视频时显示现有动作图。
  - 进阶（可选）：用「智能交互」对接盘古 / AgentArts 做实时问答。
- **验收**：高风险提醒出现时可直接播放对应动作的示范视频。
- **需要**：MetaStudio（计费未核实）。

### 2.5 后置项

| 项目 | 内容 | 需要 |
|---|---|---|
| 鸿蒙元服务 | 在 DevEco Studio 模拟器上做风险卡片与干预提醒，调用 Java 网关现有接口；模拟器是否支持穿戴设备未核实 | DevEco Studio、华为开发者账号 |
| GeminiDB Influx | 逐窗口特征与风险曲线写入时序库，历史趋势查询改从时序库读 | GeminiDB 实例（最低规格为付费集群） |
| 模型「关注区域」 | `backend-ai` 已计算遮挡显著性，在分析页展示 | 无 |

---

## 三、建议顺序与分工

1. **现在就能做（不需要账号）**：2.1 和 2.2 的代码与训练数据导出；1.2 OBS 代码；1.7 流水线配置文件；模型「关注区域」。
2. **团队立刻开始**：1.6 CodeArts，后续开发尽量在 CodeArts 中完成并记录。
3. **拿到华为云账号后**：1.3 → 1.1 → 1.2 → 2.1 联调 → 2.2 训练部署 → 2.3 → 2.4 → 1.5。
4. 每完成一项：更新本文档状态、ROADMAP、接口文档，以及云架构页的判定逻辑。

## 四、约束

- 密钥只通过环境变量、`.env`（不入库）或华为云 KMS 提供，不写进代码或提交。
- 仿真数据必须标注为仿真；不得把仿真指标说成真实性能；不使用医疗认证标志。
- 未联调的功能，文档和答辩材料一律写「未联调」或「规划中」。
