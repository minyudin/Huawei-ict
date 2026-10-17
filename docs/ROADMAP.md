# MyoGuard 后续工作清单

> 更新时间：2026-10-16 · 对应 `main` 分支 + 本地提交 `7fb130f`
> 用途：交代项目当前的真实状态、华为云服务的接入情况，以及接下来按什么顺序做什么。
> 启动方式、设计语言、素材许可见 [HANDOFF.md](./HANDOFF.md)。

---

## 1. 当前状态

### 1.1 已经跑通的
- **后端全部 Docker 化**：`deploy/docker/docker-compose.backend.yml` 包含 MySQL、Redis、backend-java、backend-ai、knowledge、Nginx 网关（:8088）。
- **主链路能从头跑到尾**：采集 → 信号质量 → 特征提取 → 模型推理 → 风险评分 → 风险提醒 → 干预建议 → 开始 / 完成干预 → 干预前后对比 → 会话报告 → 知识库问答 → 回放。
- **总览页 `/dashboard` 已重新设计**：奶油底医学图谱风格，一屏显示（1280 / 1440 / 1920），人体背面 + 柔性贴片 + 多峰疲劳指纹 + 疲劳阶段姿态序列 + 干预动作，所有数字来自后端接口。
- **闭环修复**（`8676618`）：
  - 基线自动校准：会话中攒够 30 个信号质量好的正常窗口，自动建立 `AUTO_CALIBRATION` 基线；会话结束后用最近 5 次会话重算并升级版本。
  - 干预建议不再堆积：新建议生成时，旧的未处理建议标为 `EXPIRED`，同一时间只保留一条。
  - 分析页读取最新的 1000 个窗口；日报统计与当天有时间重叠的会话。
- **AI 报告 / AI 问答已接华为云 MaaS（盘古 `openPangu-2.0-Pro`）**：实测两项返回 `generatedBy: HUAWEI_LLM`，报告约 43 秒，问答约 36 秒。

### 1.2 需要诚实说明的
- **数据源是仿真**：原始 sEMG 由 `backend-ai/app/simulation/generator.py` 生成（时间加速 ×20），后面的处理、推理、评分是真实执行的。界面保留"仿真数据"标签。
- **线上模型是随机森林**：`rf-baseline-v1`（scikit-learn），只用仿真数据 `sim-sitting-v1` 训练，不是论文的 CNN。论文多视图网络（MindSpore）代码已写好，**尚未训练**；`simple-1dcnn-v1` 只有评估记录，没有权重文件。
- **真实硬件未验证**：ESP32 + 2 片 ADS1298 固件在 `firmware/esp32-wifi/`，没在真实板子上跑过。
- **不是医疗器械**：保留免责声明，不使用任何认证标志。

---

## 2. 华为云服务接入情况

| 服务 | 设计中的用途 | 现在实际情况 | 状态 |
|---|---|---|---|
| ModelArts Studio（MaaS）/ 盘古 | AI 报告、AI 问答 | knowledge-service 通过 OpenAI 兼容接口调用 `https://api.modelarts-maas.com/v1` | **已接入** |
| ECS | 部署服务器 | 全部服务在开发机 Docker 里运行 | 未接入 |
| RDS for MySQL | 业务数据库 | 本地 MySQL 容器 | 未接入（只需改配置） |
| DCS Redis | 实时状态缓存 | 本地 Redis 容器 | 未接入（只需改配置） |
| OBS | 原始肌电、模型、报告文件 | `ObsSignalStorage` 是空壳，实际存本地文件（`LOCAL_FILE`） | 未接入（需写代码） |
| ModelArts 训练 / 模型管理 | 训练论文模型、记录版本 | 代码里没有调用 | 未接入 |
| MindSpore | 论文多视图三分支网络 | 已安装，未用于线上模型 | 未使用 |
| CodeArts Pipeline | 构建、部署流水线 | 仓库里没有流水线配置 | 未接入 |
| IoTDA（可选，设计里没有） | 设备接入与管理 | 设备直接用 HTTP / WebSocket + `X-Device-Secret` 上报 | 未规划 |

> 注意：云架构页 `/cloud` 把上面所有服务都画成了华为云节点，MySQL / Redis 的"正常"绿点检测的其实是本地容器。接入之前应先改成如实标注（见 P0-1）。

---

## 3. 待办事项（按优先级）

### P0 · 马上做（不需要额外资源）

1. **云架构页如实标注**
   - 每个节点显示"已接入 / 本地替代 / 规划中"，状态从后端配置读取（例如 `storage.type`、数据库地址是否为 RDS），不在前端写死。
   - 验收：评委看页面能分清哪些已经上云。
2. **推送 `7fb130f`**：`docker-compose.backend.yml` 把 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`、`LLM_TIMEOUT` 传给 knowledge 服务。需要新的 GitHub PAT（旧的已明文出现在聊天里，必须撤销）。
3. **大模型配置持久化**
   - 在 `deploy/docker/.env`（**不入库**，`.gitignore` 已忽略 `.env`）中写入：
     ```
     LLM_BASE_URL=https://api.modelarts-maas.com/v1
     LLM_API_KEY=<华为云 API Key>
     LLM_MODEL=openPangu-2.0-Pro
     LLM_TIMEOUT=120
     ```
   - 目前 Key 只在当前容器的环境变量里，重建容器后会丢失。
4. **AI 生成等待体验**：盘古 2.0 Pro 是推理模型，每次 30–40 秒。前端报告页和问答页显示"华为云盘古生成中"，并标出模型名；或者改用流式输出、换更快的模型。
5. **演示会话**：当前会话已暂停（累计约 70 小时）。演示前开一个新会话，5 分钟内可以完整看到"基线校准 → 对比 → 疲劳偏离 → 提醒 → 干预"。

### P1 · 华为云深度接入（需要先在华为云开通资源）

1. **OBS 存储**（约半天）
   - 准备：OBS 桶、AK/SK、Endpoint。
   - 实现 `backend-java/.../integration/storage/ObsSignalStorage.java`（华为云 OBS Java SDK `esdk-obs-java`），原始肌电按会话分对象存储。
   - 配置：`MYOGUARD_STORAGE_TYPE=OBS`、`OBS_ENDPOINT`、`OBS_BUCKET`、`OBS_ACCESS_KEY`、`OBS_SECRET_KEY`（已在 `application-prod.yml` 预留）。
   - 验收：新会话的原始数据在 OBS 控制台能看到，回放能从 OBS 读取。
2. **ECS + RDS + DCS 上云部署**
   - 准备：ECS（建议 4 核 8 GB 以上）、RDS for MySQL 8.0、DCS Redis、安全组、域名 / HTTPS 证书。
   - Java 用 `prod` 配置，改环境变量 `MYSQL_HOST`、`MYSQL_USERNAME`、`MYSQL_PASSWORD`、`REDIS_HOST`、`REDIS_PASSWORD`，代码不用改；compose 里去掉本地 mysql / redis 服务。
   - 必须改掉默认密码 `123456` 和默认 `MYOGUARD_JWT_SECRET`。
   - 验收：公网域名可访问，`/api/v1/system/health` 全部 `UP`，云架构页对应节点显示"已接入"。
3. **ModelArts + MindSpore 训练论文模型**（工作量最大）
   - 在 ModelArts 训练作业中运行 `backend-ai/app/training/` 的论文多视图模型 `paper-multiview-v1`（可用昇腾 NPU），数据集和模型放 OBS。
   - 训练完成后注册到 `data/models/model_registry.json`，替换 `rf-baseline-v1` 为生产模型。
   - 数据：没有真实数据之前只能用仿真数据，界面和报告必须标注"仿真数据训练"，不得宣称自研模型准确率。
   - 顺带修复：`model_registry.json` 里存的是 Windows 绝对路径。
4. **CodeArts Pipeline**
   - 仓库加构建脚本（Java Maven、Python 镜像、前端），在 CodeArts 配置 Repo → Build → Deploy → ECS。
   - 验收：推送 main 后自动部署到 ECS。
5. **IoTDA（可选）**：固件改为 MQTT 接入华为云 IoTDA，平台转发到 Java 网关。能进一步体现华为生态，但会改动设备接入链路，需单独评估。

### P2 · 功能完善

1. **真实硬件联调**：ESP32 + ADS1298 上电验证，跑通 `DEVICE` 会话，对比仿真与真实信号的特征分布。
2. **科研模块**：受试者、实验、数据集目前都是空的，会话没有关联受试者；演示账号是普通用户看不到。需要补数据录入流程和 `researcher` 账号的演示路径。
3. **日报按天切分时长**：跨天会话现在把整段时长计入当天，应按日期拆分。
4. **干预效果评估更可信**：干预前后对比应固定窗口长度、排除模拟器重启等干扰，并显示样本量。
5. **其它工作台页面**：只有总览页按新视觉改过，会话、报告、分析、历史等页面需要统一风格（保持已有元素，素材必须与数据绑定）。
6. **清理**：`package.json` 里未使用的 `echarts`、`framer-motion`；`data/sessions/` 是否入库需确认。

---

## 4. 需要在华为云准备的资源

| 资源 | 用于 | 需要提供给开发的 |
|---|---|---|
| ModelArts Studio API Key | AI 报告 / 问答（已在用） | API Key、模型名 |
| OBS 桶 | 原始肌电、模型、报告 | Endpoint、桶名、AK/SK |
| ECS | 部署 | 公网 IP、SSH 方式 |
| RDS for MySQL | 数据库 | 内网地址、账号密码 |
| DCS Redis | 缓存 | 内网地址、密码 |
| ModelArts 训练 | 论文模型训练 | 训练资源规格、配额 / 余额 |
| CodeArts | 流水线 | 项目权限 |

所有密钥只通过安全方式提供（环境变量、`.env`、华为云 KMS），**不得写进代码或提交到仓库**。

---

## 5. 不变的约束

- 不把仿真数据说成真实硬件数据；不加入后端没有的数据（心率、血氧、血压等）。
- 不使用医疗认证标志，不暗示已通过认证，保留"不作为临床诊断依据"。
- 视觉：浅色奶油纸面、医学图谱、平面设计；拒绝深色、霓虹、过量发光；旧元素不无故重做，新增素材必须与真实数据绑定。
- `frontend/src/styles/site.css` 不手改，改 `site.src.css`。
- 前端改动后运行 `npm run typecheck` 和 `npm run lint`。

---

## 6. 功能审计（对照 docs/*.md 与代码，2026-10-17）

结论：核心闭环（开始监测 → 信号质量 → 基线 → 风险 → 提醒 → 干预 → 前后对比 → 报告 / 历史）前后端都已打通；十一个中心都有页面和接口。但文档里有一部分能力只做了后端、只做了页面，或者还没做。

### 已实现

- 开始监测：设备 / CSV 导入 / 仿真三种来源；暂停、继续、结束（`SessionHeader`）。
- 实时波形、12 电极 SQI 条、自动基线校准、风险评分与等级、提醒 toast、通知铃铛（含已读 / 全部已读；左栏收起后仍可见）。
- 干预开始 / 完成（总览页和会话事件）、干预前后 60 秒窗口对比、报告页"干预效果"。
- 会话分析（信号质量时间线、12 电极 × 时间热图、对称指数）、报告（浏览器打印 PDF）、回放（暂停 / 继续 / 跳转 / 倍速）。
- 历史（7 天 / 30 天趋势、日报）、设备注册 / 绑定 / 解绑 / 状态、健康档案编辑、注册登录。
- 知识助手（问答、会话历史、文档增删）、AI 报告（盘古，需配置 Key）。
- 科研页（受试者 / 实验 / 数据集 CRUD、特征、评估、消融）、模型页（注册、对比、设为生产、回滚）。

### 部分实现（后端有，用户看不到或不完整）

| 项 | 现状 | 缺口 |
|---|---|---|
| 信号质量细项 | 后端算了工频干扰、基线漂移、运动伪迹、饱和、`messages` 提示 | 前端只显示 SQI 分数和颜色，用户看不到"哪根电极脱落、该怎么处理" |
| AI 关注区域 | `backend-ai` 已算遮挡显著性 `saliency` | Java 和前端都没用上 |
| 干预效果 | 固定 60 秒窗口对比 | 不显示样本量；未排除模拟器重启（P2-4） |
| 日报 | 已按日期筛选会话 | 跨天会话仍按整段时长计入当天（P2-3） |
| 科研 | 页面和接口都在 | 开始监测时 `subjectId` 固定为 `null`，会话无法关联受试者；演示账号看不到（P2-2） |
| 云架构页 | 本地服务有健康点 | OBS / ModelArts / CodeArts / ECS 没有"规划中"标注，看起来像已接入（P0-1） |
| AI 报告 / 问答 | 已接盘古 | 30–40 秒无"盘古生成中 + 模型名"提示（P0-4）；Key 未持久化（P0-3） |

### 未实现

- 时频图（STFT / 频谱图）：前端、后端都没有。
- 医疗免责声明 / 知情同意：全站没有"不构成医疗诊断"类提示。
- 修改密码、忘记密码。
- 首次使用引导（贴片位置、如何开始）。
- 数据导出（CSV / 原始数据下载）；报告只有浏览器打印。

### 需要外部资源

- 真实硬件联调（ESP32 + ADS1298）。
- 论文多视图模型训练（ModelArts / MindSpore）；当前生产模型仍是随机森林 `rf-baseline-v1`。
- OBS、ECS、RDS、DCS、CodeArts、IoTDA（见 P1，逐个接入）。
