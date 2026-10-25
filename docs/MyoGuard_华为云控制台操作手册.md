# MyoGuard 华为云控制台操作手册

> 用途：按顺序在华为云控制台完成全部配置。代码已经全部写好，每一节都写明：**代码现状 → 控制台操作 → 拿到的值填到哪里 → 怎么确认成功**。
> 更新：2026-10 · 对应 `main` 分支。控制台界面会改版，菜单名称以实际为准，**加粗的是关键参数**。
> 详细背景见：[OBS 接入说明](./MyoGuard_OBS接入说明.md)、[ECS / RDS / DCS 部署说明](./MyoGuard_ECS_RDS_DCS部署说明.md)、[IoTDA 接入说明](./MyoGuard_IoTDA接入说明.md)、[盘古预测接入说明](./MyoGuard_盘古预测接入说明.md)。

## 0. 总览

| # | 华为云服务 | 代码现状 | 你在控制台要做的 | 拿到的值填到 |
|---|---|---|---|---|
| 1 | 账号与区域 | — | 实名认证，统一用**华北-北京四** | — |
| 2 | **OBS** 对象存储 | ✅ **已接入**（2026-10-22 实测，桶 `huawei-ict-dmy`） | 已完成 | `OBS_ENDPOINT` `OBS_BUCKET` `OBS_ACCESS_KEY` `OBS_SECRET_KEY` |
| 3 | **MaaS / 盘古** | ✅ **已接入**（2026-10-22 实测，模型 `openpangu-2.0-flash`） | 已完成 | `LLM_API_KEY`（`LLM_BASE_URL`、`LLM_MODEL` 已预填） |
| 4 | **ECS + RDS + DCS** | ✅ **已接入**（2026-10-23，`http://123.249.39.176`） | 已完成 | `MYSQL_*` `REDIS_*` `PUBLIC_ORIGIN` 等 |
| 5 | **IoTDA** | ✅ **已接入**（2026-10-23，设备 `huawei-dmy`） | 已完成 | `MYOGUARD_IOTDA_ENABLED` `MYOGUARD_IOTDA_FORWARD_TOKEN` |
| 6 | **AgentArts** 健康智能体 | 完成：6 个只读健康工具、OpenAPI 描述、提示词、应用内助手按问题调用工具 | **先配域名（插件不建议用 IP）**，再导入插件（JSON）、建单智能体、发布 | `MYOGUARD_AGENT_TOOLS_TOKEN` |
| 7 | **MetaStudio** 数字人 | 「看示范」播放位完成；「起身拉伸」已在 MetaStudio 合成（14 秒，截图 `docs/assets/huaweicloud/`），**账号剩余时长 0，未导出视频** | 有时长后点「合成视频」，上传 OBS `coach/` | `MYOGUARD_COACH_VIDEOS` |
| 8 | **CodeArts** | 完成：流水线部署脚本 `codearts-deploy.sh` | 建项目、导入代码仓、建流水线；**码道的使用记录必须由团队自己留** | — |
| — | 盘古预测「还能坐多久」 | 代码完成，默认关闭 | **搁置**（不训练模型） | — |
| — | ModelArts 训练 | — | **搁置**（不训练模型） | — |
| — | 鸿蒙元服务 | 代码完成（卡片 + 风险页 + 干预页 + 健康助手问答），未编译、未运行 | 用 DevEco Studio 编译并在模拟器验证，见[接入说明](MyoGuard_鸿蒙元服务接入说明.md) | — |
| — | GeminiDB | 未做 | 后置 | — |

**所有值写在一个地方**：
- 部署到 ECS：`deploy/docker/.env.prod`（从 `.env.prod.example` 复制）。
- 本机开发：`deploy/docker/.env`（从 `.env.example` 复制，`start-all.ps1` 会读取）。

两个文件都已被 `.gitignore` 排除。**密钥不要发到聊天里，也不要截图不打码。**

**建议顺序**：1 → 2 → 3 → 4（部署上云）→ 5 → 6 → 7 → 8。第 5～7 步需要公网地址，所以放在部署之后。

---

## 1. 账号与区域

1. 华为云账号完成**实名认证**（不认证很多服务买不了）。
2. 以后所有资源都选 **华北-北京四（cn-north-4）**：OBS、ECS、RDS、DCS、IoTDA 放在同一区域，内网互通，SWR 镜像加速也支持这个区域。
3. 计费一律选**按需计费**，比赛结束后释放（第 9 节）。

## 2. OBS 对象存储

**代码现状**：会话进行中写本地缓冲，结束后后台上传到 `sessions/<会话ID>/`；回放、导出、频谱图从桶里读；上传失败自动重试。MetaStudio 示范视频也放在同一个桶的 `coach/` 目录，由后端生成 1 小时有效的签名链接。

**控制台操作**：
1. 服务列表 → **对象存储服务 OBS** → 创建桶：
   - 区域 **华北-北京四**；桶名全局唯一，例如 `myoguard-emg-<缩写>`；
   - 数据冗余：单 AZ；存储类别：**标准存储**；桶策略：**私有**。
2. 进入桶 → **概览** → 复制 **Endpoint**（形如 `obs.cn-north-4.myhuaweicloud.com`）。
3. 右上角账号名 → **我的凭证** → **访问密钥** → 新增访问密钥 → 下载 `credentials.csv`（只显示一次）。
   - 更安全的做法：在 IAM 新建一个程序访问用的子用户，授权 OBS 权限后再给它建密钥。

**填写**：
```
MYOGUARD_STORAGE_TYPE=OBS
OBS_ENDPOINT=https://<复制的 Endpoint>
OBS_BUCKET=<桶名>
OBS_ACCESS_KEY=<AK>
OBS_SECRET_KEY=<SK>
```

**确认成功**：
- Java 启动日志出现 `OBS bucket '…' is reachable`；
- 云架构页 OBS 节点显示「已接入」；
- 结束一次会话后，桶里出现 `sessions/<会话ID>/raw_CH1.npy … metadata.json`。

## 3. MaaS / 盘古大模型

**代码现状**：知识服务用 OpenAI 兼容接口调用 `https://api.modelarts-maas.com/v1`。AI 报告、知识问答、健康智能体的回答都走它；没配 Key 时回退到本地模板。

**控制台操作**：
1. 服务列表 → **ModelArts Studio（MaaS）** → 在线推理（或「模型推理」）→ 找到 **openPangu-2.0-Flash** → 开通服务。
   - **Key 能用不代表模型能用**：每个模型都要单独开通。没开通时取模型列表正常，但对话接口返回 403（"do not have access" 或 "resource is no longer available"）。
   - 实测选用 Flash：开通即可用，问答约 35 秒（含健康工具查询）。
2. **API Key 管理** → 创建 API Key → 复制保存（只显示一次）。

**填写**：
```
LLM_BASE_URL=https://api.modelarts-maas.com/v1
LLM_API_KEY=<API Key>
LLM_MODEL=openpangu-2.0-flash
LLM_TIMEOUT=120
```
（`LLM_MODEL` 必须和 `GET /v1/models` 返回的 ID 完全一致，是**全小写**的；换成 Pro 就填 `openpangu-2.0-pro`。）

**确认成功**：
- 报告页点「生成 AI 解读」，约 30～40 秒后出现内容，下方显示「由华为云提供服务」；
- 云架构页「华为云 MaaS / 盘古」节点显示「已接入」。

## 4. ECS + RDS + DCS（部署上云）

**代码现状**：`docker-compose.prod.yml` 一次起齐 Nginx 网关、前端、Java、AI、知识服务；数据库和缓存走 RDS / DCS，不再起容器。云架构页读取 ECS 元数据确认「运行在 ECS」，并按 RDS / DCS 的地址判定是否接入。

**控制台操作**（每一步的完整参数表见《[ECS / RDS / DCS 部署说明](./MyoGuard_ECS_RDS_DCS部署说明.md)》第 3 节）：
1. **VPC 与安全组**：VPC `192.168.0.0/16`，子网 `192.168.0.0/24`；安全组 `myoguard-sg` 入方向放行 22（你的 IP）、80、443、3306 和 6379（这两个的源选安全组自己）。出方向保持默认。
2. **RDS for MySQL**：**MySQL 8.0**、单机、最小规格、40 GB，同 VPC / 安全组，**不绑公网 IP**。建好后：
   - 建库 **`myoguard`**（utf8mb4）；
   - 建账号 `myoguard`（主机 `%`，对该库**读写**）；
   - 记下**内网地址**（有内网域名优先用域名）。
3. **DCS Redis**：Redis 6.0、**单机**、1 GB、**密码访问**、同 VPC / 安全组；记下连接地址。
4. **ECS**：**4 vCPU / 8 GiB 以上**、**Ubuntu 22.04**、系统盘 80 GB 以上、同 VPC / 安全组、**购买弹性公网 IP**（按流量计费）、密钥对登录（保存好 `.pem`）。
5. **SWR 镜像加速器**：服务列表 → **容器镜像服务 SWR** → 镜像加速器 → 复制加速器地址（在 ECS 上配置 Docker 时用）。

**上机部署**：登录 ECS 后按部署说明第 4 节执行：
- 安装 Docker；
- 配置加速器；
- 拉代码；
- `cp deploy/docker/.env.prod.example deploy/docker/.env.prod` 并填写；
- `bash deploy/scripts/prod.sh up -d --build`。

**填写**（`.env.prod`）：
```
PUBLIC_ORIGIN=http://<ECS 公网 IP>
MYSQL_HOST=<RDS 内网地址>      MYSQL_USERNAME=myoguard     MYSQL_PASSWORD=<账号密码>
REDIS_HOST=<DCS 连接地址>      REDIS_PASSWORD=<Redis 密码>
MYOGUARD_JWT_SECRET=<openssl rand -hex 32 的输出>
MYOGUARD_SEED_ADMIN_PASSWORD=<管理员初始密码>
```
再把第 2、3 节的 OBS 和 LLM 配置一并写进去。

**确认成功**：
- 浏览器打开 `http://<公网 IP>`，能登录；
- 云架构页 Nginx 显示「运行在 ECS · 可用区」，RDS、DCS 显示「已接入」。

## 5. IoTDA 虚拟贴片

**代码现状**：仿真器以 MQTT 向 IoTDA 上报肌电和状态，IoTDA 规则引擎推送到网关 `/api/v1/integration/iotda/forward`；虚拟贴片还能接收平台命令（暂停 / 恢复上报、调整倍速、立即上报状态）。

**控制台操作**：
1. 服务列表 → **设备接入 IoTDA** → 开通实例（有免费试用时可选；在 **北京四**）。在「总览 → 接入信息」记下 **MQTTS 设备接入地址**。
2. **产品** → 创建产品：协议 **MQTT**，数据格式 **JSON**。进入产品 → **模型定义**，添加三个服务：

   | 服务 ID | 内容 |
   |---|---|
   | `emg` | 属性 `sequence`（long）、`samplingRate`（int）、`timestamp`（long）、`channels`（jsonObject） |
   | `status` | 属性 `battery`（int）、`signal`（int）、`firmwareVersion`（string）、`streaming`（bool）、`timeScale`（decimal） |
   | `control` | 命令 `SET_STREAMING`（参数 `enabled`：bool）、`SET_TIME_SCALE`（参数 `timeScale`：decimal）、`REPORT_STATUS`（无参数） |

3. **设备** → 注册设备：所属产品选上一步的产品，**设备标识码填 `MYO-001`**（必须和 MyoGuard 里的设备编号一致），认证方式选**密钥**。记下平台返回的 **设备 ID** 和**密钥**。
4. **规则 → 数据转发** → 新建两条规则：
   - 数据来源分别是「**设备属性**」和「**设备状态**」；
   - 转发目标都选 **HTTP/HTTPS 推送**；
   - 推送地址：`http://<ECS 公网 IP>/api/v1/integration/iotda/forward?token=<自己生成的随机串>`。
   - 生成随机串：`openssl rand -hex 16`。
   - 两条规则都要**启动**。

**填写**（`.env.prod`，改完 `bash deploy/scripts/prod.sh up -d`）：
```
MYOGUARD_IOTDA_ENABLED=true
MYOGUARD_IOTDA_FORWARD_TOKEN=<和推送地址里一样的随机串>
```

**运行虚拟贴片**（在你电脑或 ECS 上）：
```
pip install paho-mqtt==2.1.0 httpx
python simulator/simulator.py --transport iotda --iotda-host <MQTTS 接入地址> --iotda-device-id <设备 ID> \
    --iotda-secret <设备密钥> --base http://<ECS 公网 IP>/api/v1 --create-session --time-scale 20
```

**确认成功**：
- IoTDA 控制台设备显示「在线」，消息跟踪里有上报；
- MyoGuard 会话页出现波形和风险曲线，设备页的接入方式显示 IoTDA；
- 在设备详情 → **命令**下发 `SET_STREAMING {"enabled": false}`，仿真器终端打印 `-> paused`，控制台显示命令执行成功；
- 云架构页 IoTDA 节点显示「转发入口已启用」。

## 6. AgentArts 健康智能体

**代码现状**：
- 后端有 6 个**只读**健康工具：今天与昨天对比、近 7 天趋势、个人基线、近期干预、近期会话、会话状态。
- AgentArts 通过 `GET https://<公网域名>/api/v1/agent-tools/<工具名>?username=demo` 调用这些工具，请求头带 `X-Agent-Token` 鉴权。
- 工具描述文件：[`myoguard-agent-tools.openapi.json`](../deploy/agentarts/myoguard-agent-tools.openapi.json)（导入用，由同目录的 `.yaml` 转换生成，两份内容一致）；智能体提示词：[`deploy/agentarts/agent-instructions.md`](../deploy/agentarts/agent-instructions.md)。
- 应用内的 AI 助手也用同一套工具：问「为什么今天风险比昨天高」时会自己查两天的数据和基线，回答下方显示「依据：今天与昨天对比、个人基线」。这部分不依赖 AgentArts，部署后就能用。

**控制台操作**（2026-10-25 按华为云官方文档核对；文档链接附在每一步后面）：

> **先决条件：要有一个能从公网访问的域名，最好是 HTTPS。** 官方 FAQ 说明插件 URL 用 IP 地址可能被拦截，建议改用域名（[FAQ](https://support.huaweicloud.com/agentarts_faq/agentarts_09_0030.html)）。网关的 REST API Target 明确要求 HTTPS（[REST API](https://support.huaweicloud.com/highcode-agentarts/agentarts_10_072.html)）。现在演示环境只有 `http://123.249.39.176`，所以要先按《ECS / RDS / DCS 部署说明》第 6 节配置域名和证书。中国大陆域名需要 ICP 备案。是否能用 APIG 分配的调试域名代替，还没核实。

1. **开通服务**：开通 AgentArts。体验版免费，包含 20 CU 额度；首次开通 MaaS 赠送 200 万 tokens（[免费套餐](https://support.huaweicloud.com/price-agentarts/agentarts_08_0001.html)）。
2. **生成工具令牌**：执行 `openssl rand -hex 24`，把结果写进 `.env.prod` 的 `MYOGUARD_AGENT_TOOLS_TOKEN=<令牌>`，再执行 `bash deploy/scripts/prod.sh up -d`。
3. **创建插件**：进入「我的资产 > 插件 > 创建插件」，选择「OpenAPI 导入」，上传 [`myoguard-agent-tools.openapi.json`](../deploy/agentarts/myoguard-agent-tools.openapi.json)。平台只支持导入 JSON 文件和 GET / POST 接口，YAML 文件不能导入。上传前把文件里的 `servers.url` 改成 `https://<你们的域名>/api/v1`（[基于 API 创建插件](https://support.huaweicloud.com/lowcode-agentarts/agentarts_05_0126.html)）。
   - **导入后要手动配置鉴权**：平台不会解析文件里的鉴权配置。鉴权方式选「API Key」，密钥位置选 Header，参数名称填 `X-Agent-Token`，参数值填第 2 步生成的令牌。
   - 逐个检查 6 个工具（`compare_days`、`weekly_trend`、`baseline`、`interventions`、`recent_sessions`、`session_status`）的参数，确认 `username` 已正确解析。然后调试并发布插件（[调试发布插件](https://support.huaweicloud.com/lowcode-agentarts/agentarts_05_0129.html)）。
4. **创建单智能体**：进入「开发中心 > 智能体管理 > 单智能体 > 创建单智能体」。模型选平台提供的盘古或其他 MaaS 模型；「插件」选上一步创建的插件；把 [`agent-instructions.md`](../deploy/agentarts/agent-instructions.md) 的内容粘贴到「提示词」（[在单智能体中使用插件](https://support.huaweicloud.com/lowcode-agentarts/agentarts_05_0131.html)）。
   - 不要用 Managed Agents：它的工具只有内置的 bash / 文件工具和 Skill，不能直接挂我们的 HTTP 接口（[设置智能体](https://support.huaweicloud.com/managedagents-agentarts/agentarts_13_0004.html)）。
5. **调试**：在右侧调试窗口问「为什么今天风险比昨天高？」。回复中应出现「调用了插件」的标识，并调用了 `compare_days`，必要时还会调用 `baseline`。
6. **发布**：点「提交版本」，然后在「渠道管理」里发布网页分享渠道。生成的链接 **24 小时后失效**，演示前要重新生成；默认每天限 100 次调用（[发布为网页应用](https://support.huaweicloud.com/lowcode-agentarts/agentarts_05_0032.html)）。如果要用 API 调用，参考[通过 API 调用单智能体](https://support.huaweicloud.com/lowcode-agentarts/agentarts_05_0038.html)。

**确认成功**：
- AgentArts 调试窗口能看到工具调用记录和返回的数据；
- 云架构页 AgentArts 节点显示「工具接口已启用」。

**自测工具接口**（在 ECS 上）：
```
curl -H "X-Agent-Token: <令牌>" "http://localhost/api/v1/agent-tools/compare_days?username=demo"
```
返回 `"code":0` 和一段中文总结即正常；令牌不对返回 1002。

> 说明：应用内助手目前走「本地编排 + 盘古」。如果以后要让应用内助手直接调用 AgentArts 发布的对话接口，需要拿到该接口文档后再接，代码里已留好切换位（`myoguard.knowledge.provider`）。

## 7. MetaStudio 数字人教练

**代码现状**：会话页「提醒与干预」里，配了示范视频的干预类型会出现「看示范」，点开在页面内播放，下方标注「数字人动作示范 · 华为云 MetaStudio」。没配视频时和现在一样，只显示文字建议。

**控制台操作**：
1. 服务列表 → **MetaStudio** → 开通 → **视频制作**（数字人视频）。
2. 选一个数字人形象，按下面的文案各做一段（每段 30～60 秒），导出 **MP4**：

   | 干预类型 | 文件名 | 讲解文案（可直接用） |
   |---|---|---|
   | `STAND_AND_STRETCH`（起身拉伸） | `stand_and_stretch.mp4` | 你已经连续坐了很久，腰背肌肉开始疲劳。请站起来，双手叉腰，慢慢向后仰，保持五秒，再回到站姿。重复五次。动作要慢，不要憋气。 |
   | `STRETCH`（腰背拉伸） | `stretch.mp4` | 站直，双脚与肩同宽。右手举过头顶，身体慢慢向左侧弯，感觉右侧腰部被拉开，保持十秒。换另一侧，左右各做三次。 |
   | `STAND_UP`（站立活动） | `stand_up.mp4` | 起身离开座位，原地踏步一分钟，同时放松肩膀，轻轻转动脖子。让腰部肌肉得到休息，再回到工作。 |
   | `WALK`（步行放松） | `walk.mp4` | 起来走一走吧。去接杯水，或者在走廊慢走两到三分钟。走路时抬头挺胸，让腰背自然放松。 |

3. 到第 2 节的 OBS 桶里新建文件夹 **`coach/`**，把这几个 MP4 上传进去（**桶保持私有**，后端会生成签名链接）。

**填写**（`.env.prod`，一行，逗号分隔，改完 `up -d`）：
```
MYOGUARD_COACH_VIDEOS=STAND_AND_STRETCH=obs:coach/stand_and_stretch.mp4,STRETCH=obs:coach/stretch.mp4,STAND_UP=obs:coach/stand_up.mp4,WALK=obs:coach/walk.mp4
```

**确认成功**：
- 跑一次仿真监测，等出现「起身拉伸」干预建议，点「看示范」能播放；
- 云架构页 MetaStudio 节点显示「已配置 4 段示范视频」。

## 8. CodeArts（流水线 + 码道）

**代码现状**：[`deploy/scripts/codearts-deploy.sh`](../deploy/scripts/codearts-deploy.sh) 在 ECS 上执行。它会拉取最新代码、重建并重启，然后等待健康检查全部 `UP`，失败时返回非零，流水线标红并打印日志。

**控制台操作**：
1. 服务列表 → **CodeArts** → 新建项目 `MyoGuard`。
2. **代码托管 CodeArts Repo** → 新建仓库 → 选「导入外部仓库」，地址 `https://github.com/minyudin/Huawei-ict.git`（或之后直接把 CodeArts Repo 作为主仓库）。
3. **部署 CodeArts Deploy** → 主机组 → 添加主机：填 ECS 的公网 IP，按页面提示安装代理或配置 SSH 登录。
4. **流水线 CodeArts Pipeline** → 新建流水线，代码源选上面的仓库、分支 `main`：
   - 加一个**部署**任务：选「主机部署 / 执行 shell 命令」，目标是上面的主机组，命令：
     ```
     cd /root/myoguard && bash deploy/scripts/codearts-deploy.sh
     ```
   - 触发方式：**代码提交时触发**（推送 `main` 自动部署）。
5. 手动运行一次，看到 `healthy: {...}` 即成功。

**码道代码智能体（赛题必选）**：
- 由团队成员在 **CodeArts IDE / 码道**中完成后续开发任务，按《[华为云开发实践记录](./MyoGuard_华为云开发实践记录.md)》模板留存截图、提交号和耗时。
- **只能真实操作，不能事后补。**

**确认成功**：推送一次 `main` 后，流水线自动跑完且标绿，网站更新。

## 9. 收尾与费用

- 所有资源都是按需计费，价格以华为云价格计算器为准。
- 比赛结束或长时间不用时，在各控制台**释放** ECS、RDS、DCS、弹性公网 IP；OBS 删除不需要的对象。只关机不一定停止计费。
- 演示前检查：管理员密码不是默认值；登录页没有管理员一键登录卡片；安全组 22 端口只对自己开放。

## 10. 做完后告诉我这些（不要发密钥）

| 项 | 例子 |
|---|---|
| 区域 | 华北-北京四 |
| ECS 公网 IP | 203.0.113.10 |
| RDS 内网地址或域名 | 192.168.0.23 |
| DCS 连接地址 | 192.168.0.45 |
| OBS 桶名、Endpoint | myoguard-emg-xx / obs.cn-north-4.myhuaweicloud.com |
| IoTDA 接入地址、设备 ID | xxx.iot-mqtts.cn-north-4.myhuaweicloud.com / 66xxxx_MYO-001 |
| 哪几步做完了、哪一步报错（贴日志里的那一行，不含密钥） | 第 4 步 RDS 报 Access denied |

我会对照云架构页和日志逐项确认，并把各文档里的状态从「未联调」改成「已接入」。
