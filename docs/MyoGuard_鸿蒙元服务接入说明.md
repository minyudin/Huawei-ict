# MyoGuard 鸿蒙元服务接入说明

> 更新时间：2026-10-25 · 代码目录 `harmony/myoguard-atomic/`
>
> **当前状态：代码完成 · 未编译 · 未运行。** 开发机上没有 DevEco Studio，代码没有经过 ArkTS 编译器检查，也没有在模拟器或真机上跑过。第一次在 DevEco 里打开时可能会有编译报错，需要按报错修改。在 DevEco 模拟器上跑通之前，答辩材料里不能写「已实现」。

## 1. 做了什么

鸿蒙元服务（HarmonyOS 官方叫「原子化服务」，`bundleType: atomicService`）。功能如下：

| 部分 | 文件 | 功能 |
|---|---|---|
| 桌面服务卡片 | `entry/src/main/ets/widget/pages/RiskCard.ets` | 显示风险分、风险等级、已监测时长或当前干预标题，以及更新时间。点击卡片打开风险页；有待执行的干预时出现「去干预」按钮；「问 AI」按钮打开健康助手并直接提问（问题按当前状态预设，见 1.3）；「刷新」按钮让卡片立即重新拉取数据 |
| 卡片生命周期 | `entry/src/main/ets/entryformability/EntryFormAbility.ets` | 添加卡片、定时刷新、点「刷新」时，请求网关并调用 `formProvider.updateForm` 更新卡片。有进行中的会话时，调用 `setFormNextRefreshTime(5)` 申请 5 分钟后再刷新 |
| 风险页 | `entry/src/main/ets/pages/Index.ets` | 未登录时显示登录表单。登录后每 3 秒轮询一次，显示风险分、等级、疲劳阶段、已监测时长（仿真时间）、疲劳概率、信号质量。没有进行中的会话时，可以「开始仿真监测」；有会话时可以「结束监测」。每次轮询顺带更新桌面卡片 |
| 干预提醒 | `Index.ets` 中的 `remind()` | 后端生成新的干预建议（`SUGGESTED`）时弹窗，可选「去干预」。风险刚升到 `HIGH` 时弹 Toast 提示 |
| 健康助手（大模型问答） | `entry/src/main/ets/pages/Assistant.ets` | 多轮问答，和工作台右侧助手调用同一个接口。有进行中的会话时带上 `sessionId`，网关的健康智能体会按问题调用只读工具查询这次会话的数据。回答下方显示「查询了：…」（工具）、引用的知识库条数、生成来源和免责声明。快捷问题和工作台一致。风险页右上角的「问 AI」也能进入 |
| 干预页 | `entry/src/main/ets/pages/Intervention.ets` | 显示干预标题、动作说明和倒计时（`durationMinutes`，缺省 2 分钟）。点「开始」调用 start 接口，点「完成」调用 complete 接口 |
| 网关客户端 | `entry/src/main/ets/common/Api.ets` | 基于 `@kit.NetworkKit` 的 `http`，统一解析 `{code, message, data}` 返回结构，携带 `Authorization: Bearer <JWT>` 请求头 |
| 本地配置 | `entry/src/main/ets/common/Store.ets` | 用 Preferences（`@kit.ArkData`）保存网关地址、JWT、用户 ID、已添加的卡片 ID。UIAbility 和卡片进程在同一个应用沙箱里，共用这份数据 |
| 配色与文案 | `entry/src/main/ets/common/Theme.ets` | 与工作台一致：低 / 中风险用青绿色，高风险用柔和红（`#B8625C`）。疲劳阶段文案与 `frontend/src/lib/format.ts` 一致 |

### 1.1 调用的网关接口（均为现有接口，见《完整接口文档 v1》）

| 用途 | 接口 |
|---|---|
| 登录 | `POST /api/v1/auth/login` |
| 卡片摘要、找到进行中的会话 | `GET /api/v1/dashboard/summary`（`latestSession.status === 'RUNNING'` 视为进行中） |
| 风险页实时数据 | `GET /api/v1/sessions/{id}/realtime` |
| 待执行干预 | `GET /api/v1/sessions/{id}/interventions`（状态为 `SUGGESTED` / `PENDING` / `IN_PROGRESS` / `STARTED` 视为待执行） |
| 开始 / 完成干预 | `POST /api/v1/interventions/{id}/start`、`POST /api/v1/interventions/{id}/complete` |
| 开始仿真监测 | `POST /api/v1/sessions` → `POST /sessions/{id}/start` → `POST /sessions/{id}/simulation`，参数和工作台「一键仿真监测」相同（`PROLONGED_SITTING`、`timeScale 20`、`seed 42`） |
| 结束监测 | `POST /api/v1/sessions/{id}/finish` |
| 健康助手问答 | `POST /api/v1/knowledge/chat`，请求体 `{conversationId, question, sessionId, includeSessionContext}`。客户端读超时 95 秒，因为网关等待知识服务最长 90 秒（`application.yml` 的 knowledge `read-timeout-ms`） |

ID 按字符串处理，因为网关的 `SafeLongSerializer` 把 `*Id` 字段序列化成字符串。

### 1.2 卡片不是实时通道

官方文档对卡片有两条限制：

- 定时刷新（`form_config.json` 的 `updateDuration`）的单位是 30 分钟。`setFormNextRefreshTime` 最短 5 分钟。
- 卡片进程（FormExtensionAbility）不能常驻后台，生命周期回调结束约 10 秒后可能被回收。

所以卡片只是**风险摘要和快捷入口**，不能做秒级实时监测。秒级数据在风险页里看（每 3 秒轮询）。元服务在前台时，每次轮询都会把最新摘要推到卡片上。

### 1.3 为什么问答不直接放在卡片里

- 官方组件文档里，`TextInput` 没有标注「卡片能力」，也就是不能在 ArkTS 卡片里用，所以卡片上没法输入问题。
- 卡片进程只活约 10 秒，大模型回答常常要几秒到几十秒，在卡片进程里等不到结果。

所以卡片上只放一个「问 AI」入口，同时带上一个预设问题：有待执行干预或高风险时问「我现在应该做什么？」，否则问「我现在的腰肌状态怎么样？」。点了之后打开健康助手页，自动发出这个问题。回答在元服务的页面里显示，不回写到卡片。

大模型后端和工作台一致：网关配置了 MaaS / 盘古 Key 时用大模型生成回答，没有配置时回退到本地模板（见计划文档总览表第一行）。返回结果里的 `generatedBy` 会显示实际的生成来源。

## 2. 在 DevEco Studio 里打开

仓库里只放了源码，没有放 hvigor 构建脚本。构建脚本和 SDK 版本强相关，由 DevEco 生成更稳妥。

1. 安装 DevEco Studio（HarmonyOS NEXT 版本，API 12 及以上）。
2. **File → New → Create Project → Atomic Service → Empty Ability**。Bundle name 填 `com.atomicservice.myoguard`。
   如果用 AGC 里登记的元服务，以 AGC 分配的包名为准，并同步修改 `AppScope/app.json5`。
3. 关闭 DevEco，用本仓库的文件覆盖新工程里的同名目录：
   - `harmony/myoguard-atomic/AppScope/` → `<新工程>/AppScope/`
   - `harmony/myoguard-atomic/entry/src/main/` → `<新工程>/entry/src/main/`
4. 重新打开工程，等待 Sync 完成，然后 **Build → Build Hap(s)**。有报错按报错改，改完的代码再拷回本仓库提交。
5. 运行：**Tools → Device Manager** 新建 Phone 模拟器，选 `entry` 运行。

### 2.1 配置网关地址和账号

- 默认网关地址写在 `Store.ets` 的 `DEFAULT_BASE_URL` 里，当前值是 ECS 演示环境 `http://123.249.39.176/api/v1`。登录页可以直接修改，改后的地址保存在 Preferences 里。
- 本机后端：模拟器访问宿主机，不能用 `localhost`，要填宿主机的局域网 IP，例如 `http://192.168.x.x:8080/api/v1`（Nginx 网关是 `:8088`）。
- 账号与工作台相同，例如演示账号 `demo` / `demo123`（见 HANDOFF 第 4 节）。JWT 只存在设备本地 Preferences 里，**代码里没有硬编码任何账号、密码或 Token**。
- Token 过期时（网关返回 401），风险页会自动退出登录并提示重新登录。

### 2.2 添加桌面卡片

模拟器桌面长按应用图标 → 服务卡片 → 选「腰肌风险」（2×2 或 2×4）→ 添加到桌面。

## 3. 验证步骤（在 DevEco 模拟器上，尚未执行）

| # | 操作 | 预期 |
|---|---|---|
| 1 | 打开元服务，用 `demo` 登录 | 进入风险页，显示「当前没有进行中的监测」 |
| 2 | 点「开始仿真监测」 | 约 3 秒内出现风险分、阶段、已监测时长。工作台 `/s/{id}` 能看到同一会话 |
| 3 | 添加桌面卡片 | 显示风险分、等级、「已监测 N 分钟」 |
| 4 | 等仿真推进到干预建议（`timeScale 20` 时约几分钟） | 风险页弹出「建议干预」；卡片出现「去干预」按钮（元服务在前台时立即出现，否则要等下一次卡片刷新） |
| 5 | 点卡片的「去干预」 | 打开元服务并进入干预页 |
| 6 | 点「开始」，再点「完成」 | 工作台里这条干预状态依次变为进行中、已完成，会话复盘里能看到干预前后对比 |
| 7 | 点卡片的「问 AI」 | 打开健康助手，自动提问预设问题，回答上方显示「查询了：…」（调用的工具） |
| 8 | 在助手里继续追问一句 | 同一个对话继续回答（`conversationId` 不变）；工作台知识库页的会话列表里能看到这段对话 |
| 9 | 点「结束监测」 | 风险页回到无会话状态，卡片显示「未在监测」 |

跑通后：截图或录屏放到 `docs/assets/harmony/`，并把本文档顶部和计划文档里的状态改成「模拟器已验证」。

## 4. 已知限制和未核实的事项

- **未编译、未运行**：见文档顶部。
- **网络访问限制（未核实）**：元服务的网络请求可能需要在 AppGallery Connect 配置可信服务器域名，也可能要求 HTTPS；演示环境目前是 HTTP 加 IP。如果模拟器上请求被拦截，可以先在 ECS 上配置域名和证书（`deploy/docker/nginx/` 已有 HTTPS 站点配置），或者调试期间把 `app.json5` 的 `bundleType` 临时改成 `app`。具体规则要按华为开发者文档确认。
- **没有系统通知**：干预提醒只是元服务在前台时的应用内弹窗。元服务退到后台后不会推送提醒，要做的话需要接入 Push Kit，并申请推送权限。
- **没有手表端**：ROADMAP 方向 1 里的「手表振动提醒」没有做，`deviceTypes` 只声明了 `phone` 和 `tablet`。
- **没有 WebSocket**：风险页用 3 秒轮询，没有接网关的 `/ws` 推送。
- **问答没有流式输出**：网关接口一次性返回完整回答，等待时页面只显示「正在思考…」。
- **只用仿真数据源**：「开始仿真监测」与工作台相同，用的是仿真数据，界面已注明。
- 图标 `app_icon.png` 是临时生成的纯色占位图。

## 5. 改动清单

- 新增 `harmony/myoguard-atomic/`（`AppScope/`、`entry/src/main/`、`README.md`）。
- 2026-10-25 追加：健康助手页 `pages/Assistant.ets`，卡片和风险页加「问 AI」入口，`Api.ets` 加 `chat()`。
- 新增本文档。
- 更新状态：《华为云接入与新增开发计划》总览表和 2.5 节、《华为云控制台操作手册》、`ROADMAP.md` 第 7 节。
- 后端、前端没有改动。
