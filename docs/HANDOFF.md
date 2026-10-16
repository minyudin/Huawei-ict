# MyoGuard 交接文档

> 更新时间：2026-05 · 适用于本仓库 `main` 分支
> 用途：让接手的人（或下一个开发会话）快速了解项目现状、设计语言和接下来要做的事。

---

## 1. 项目概览

MyoGuard 是面向久坐人群的**腰部肌电疲劳监测平台**，参加华为 ICT 创新赛。核心依据是 InfoMat 2025 论文
（DOI 10.1002/inf2.70066）：12 通道柔性贴片采集腰部 sEMG，多视图 CNN 判断疲劳，形成"感知 → 识别 → 风险 → 干预 → 复测"闭环。

| 服务 | 端口 | 技术 | 位置 |
|---|---|---|---|
| 前端（导引页 / 登录 / 工作台） | 3000 | Next.js 14.2 · React 18 · Tailwind 3 · GSAP · Lenis · Swiper | `frontend/` |
| 业务网关 | 8080 | Spring Boot 3.2 · MyBatis-Plus · WebSocket | `backend-java/` |
| AI 推理 / 训练 | 8000 | FastAPI · MindSpore | `backend-ai/` |
| 知识服务（RAG） | 8001 | FastAPI | `knowledge-service/` |
| MySQL | 3307 | 账号 `myoguard` / `123456` | 本机 |
| Redis | 6379 | 密码 `123456` | 本机 |

前端**只访问 Java 网关**（REST `/api/v1/*` + WebSocket `/ws/session/{id}?token=`），不直连 Python 服务。

### 启动方式（Windows）
```powershell
# 一键启动（需要 MySQL 3307、Redis 6379 已运行）
powershell -ExecutionPolicy Bypass -File deploy\scripts\start-all.ps1

# 或分别启动
cd backend-ai;        .venv\Scripts\python.exe main.py                       # :8000
cd knowledge-service; ..\backend-ai\.venv\Scripts\python.exe main.py          # :8001
cd backend-java;      java -jar target\myoguard-backend.jar --spring.profiles.active=local   # :8080
cd frontend;          npm run dev                                             # :3000（开发模式 + 热更新）
```

### 启动方式（Linux / 公网预览）
```bash
docker compose -f deploy/docker/docker-compose.yml up -d mysql redis   # 3307 / 6379
cd backend-ai && .venv/bin/python main.py                               # :8000
cd knowledge-service && ../backend-ai/.venv/bin/python main.py          # :8001
cd backend-java && java -jar target/myoguard-backend.jar --spring.profiles.active=local \
  --myoguard.cors.allowed-origins=http://localhost:3000,https://<公网域名>          # :8080
cd frontend && npm run dev                                               # :3000
```
- 走 Nginx 同源代理时，`frontend/.env.local` 设为 `NEXT_PUBLIC_API_BASE=/api/v1`、`NEXT_PUBLIC_WS_BASE=/ws`；WebSocket 会按页面协议自动用 `ws://` 或 `wss://`。
- 浏览器访问的域名必须在 `myoguard.cors.allowed-origins` 里，否则登录返回 `Invalid CORS request`，WebSocket 握手失败。
- `/ws/` 代理必须转发 `Host`（`deploy/nginx/myoguard.conf` 已改）：upstream 名 `myoguard_java` 含下划线，Tomcat 会直接回 400。
- `model_registry.json` 里存的是 Windows 绝对路径；AI 服务找不到时会回退到 `data/models/<文件名>`。

### 演示账号
| 账号 | 密码 | 角色 |
|---|---|---|
| `demo` | `demo123` | 普通用户 |
| `researcher` | `research123` | 科研人员（可见"科研"分组） |
| `admin` | `admin123` | 管理员（另可见"系统"分组） |

---

## 2. 工作约定（重要）

- **前端只用开发模式**：`npm run dev`，不要再执行 `npm run build`。`scripts/dev.mjs` 会先编译一次 site 样式，再监听变化并启动 `next dev`。
- **site 样式是预编译的**：`src/components/site/**`、`src/styles/site.src.css`、`tailwind.site.config.ts` 有改动时，开发脚本会自动重新生成 `src/styles/site.css`（不要手改这个文件）。不能在 Next 里用 `@config`，否则会污染全局样式。
- **未测试的代码**：按需求方要求，导引页后半段至今的前端代码**写完未做测试或截图检查**。新工作台代码量较大，接手后建议先跑一次 `npm run typecheck` 排查编译错误。
- **诚实标注**：当前模型只用仿真数据训练。界面上不得宣称自研模型的准确率；引用论文数据时注明出处（论文验证集：非疲劳 95%、疲劳 81.67%）。
- **沟通**：需求方要求用中文回复；导引页文案用英文，工作台用中文。

---

## 3. 设计语言

整个产品有三种界面，共用一套品牌色，但气质不同：

| 界面 | 气质 | 字体 | 底色 |
|---|---|---|---|
| 导引页 `/` | 品牌官网，杂志感，有动效 | HarmonyOS Sans SC | 米色 `#F4F2EB` + 青绿渐变色带 |
| 登录页 `/login` | 导引页到工作台的过门 | HarmonyOS Sans SC | 左：Hero 渐变；右：米色 |
| 工作台 `/dashboard`、`/s/…` 等 | 专业工具，克制，无卡片 | HarmonyOS Sans SC | 暖白 `#FBFAF7` |

### 3.1 品牌色（全站通用）
| 名称 | 色值 | 用途 |
|---|---|---|
| 墨色 ink | `#141414` | 正文；工作台用不同透明度区分层级 |
| 青绿 teal | `#50B9AF` | 主色：主要按钮、当前项、实时状态；悬停 `#3E9E96` |
| 深青 | `#2F7F78` | 强调、"高"的一端（非风险场景） |
| 浅青 | `#94D4C6` / `#CFEBE5` | 低风险、非疲劳、浅色填充 |
| 青柠 lime | `#A6DB50` | 导引页点缀、渐变终点（青绿 → 青柠） |
| 米色 cream | `#F4F2EB` | 导引页、登录页底色 |
| 沙色 | `#EDEDE3` | 导引页卡片 / 页脚底色 |
| 柔和红 | `#B8625C`（文字 `#9E4A44`，浅底 `#F5E6E3`） | **只用于高风险、错误、删除** |

**禁止事项**：
- 不用暖黄 / 橙色（如 `#F5B841`）。需求方明确说它"破坏整体风格"，导引页和工作台都已移除。
- 风险等级只用青绿色系由浅到深，唯一例外是"高风险"用柔和红。
- 图标和插画一律扁平：不要立体感、不要渐变、不要背景圆。

### 3.2 导引页 / 登录页（site 风格）
- **来源**：版式和交互参考 referencelogics.com（本地参考源码在工作区 `site/`，未入库），组件在 `src/components/site/`。**不使用对方的 logo 和照片**。
- **样式隔离**：所有导引页样式都限定在 `.site` 容器内（`tailwind.site.config.ts` 设置 `important: '.site'`，关闭 preflight 和 container 插件），rem 换算成 `calc(n * var(--fj-rem))`。浮层（如 Lightbox）必须渲染在 `.site` 内。
- **字体**：HarmonyOS Sans SC（商用字体，**未入库**，见 `frontend/public/fonts/README.md`）；中文回退到系统字体。
- **动效**：GSAP 3 + ScrollTrigger，Lenis 平滑滚动（`src/components/site/gsap.ts`、`LenisProvider.tsx`）。被 GSAP 控制位移的元素用"外层给 GSAP、内层给 CSS 悬停"的双层结构，避免互相覆盖。
- **标志元素**：青绿 → 青柠渐变线、V 形折线、`01 02` 编号、粗分隔线、扁平几何动画图标（`GeoIcon.tsx`）、粒子贴片（`ParticlePatch.tsx`，模仿气泡素材的"边缘密、中间疏"白色粒子壳）。
- **版式偏好**：要有设计感、不要过于规整（例如论文板块的拼贴图）；交互可以照搬参考站，但要修掉它的 bug。

### 3.3 工作台（无卡片的专业工具）
参考对象是 Devin、DeepSeek Harness：**一层底色，内容直接排在上面，层级靠字号、字重、留白和细线**。

**布局（三栏）**
| 区域 | 宽度 | 底色 | 内容 |
|---|---|---|---|
| 左栏 | 260px | `#F5F3EE` | logo、"开始监测"、固定入口、会话列表（按天分组，进行中置顶）、角色分组、用户 |
| 中栏 | 自适应，内容最大 880px | `#FBFAF7` | 页面内容 |
| 右栏 | 380px，**AI 助手抽屉** | `#FBFAF7` | 默认收起，右上角小图标打开；≥1280px 时贴在内容旁边，开关状态记住（`localStorage myoguard.assistant`），Esc 收起；更窄时为覆盖式抽屉。在会话页自动关联当前会话；对话跨页面保留 |

- 三栏之间只用 1px 细线 `#EAE7DF` 分隔。
- ≥1280px 时没有顶栏，页面直接从标题开始；<1280px 右栏变抽屉，<1024px 左栏也变抽屉，此时出现一条细顶栏放按钮。

**字体与字号**（HarmonyOS Sans SC，仅 400 / 500 两个字重）
| 用途 | 字号 / 字重 |
|---|---|
| 页面标题 | 26px / 500 |
| 区块标题 | 15px / 500 |
| 正文 | 14px / 400，助手回答行高 1.75 |
| 辅助信息 | 12–13px，墨色 45–55% |
| 指标数字 | 30px（文字型数值 20px / 500），`tabular-nums` |
| 大号数字（最新会话风险） | 56px |

中文不用细体（300），字间距只用在英文小标签上。

**墨色透明度层级**：100%（标题、数值）→ 85%（长文本）→ 70%（次要文字）→ 55%（说明）→ 45%（标签）→ 35%（最弱提示）。

**组件规则**（`src/components/workspace/ui.tsx`）
- `PageHeading`：标题 + 一行说明 + 右侧操作；不要英文眉题、不要粗线。
- `Section`：区块标题 + 内容，**没有边框和底色**；区块之间 `space-y-14`（56px）。
- `Stats` / `Stat`：一行纯数字，用竖细线分隔（可设 3 / 4 / 5 列）。
- 状态与风险：`StatusText`、`RiskText`，都是"小圆点 + 文字"，不用带底色的胶囊。
- 按钮：胶囊形，高 36px；`primary` 青绿实心、`secondary` 细边框、`ghost` 纯文字。文字链接 `ArrowLink` 带悬停前移的箭头。
- 列表 / 表格：只用细线分隔行，悬停整行变 `#F5F3EE`，行内操作悬停才显示。
- 空状态、加载、错误：纯文字，不用插图。
- **允许有边框的只有**：快捷操作栏（像聊天输入框）、输入框、悬浮层（下拉、弹出提示）、数据可视化（电极格子）。

**图表**：全部自绘 SVG / Canvas，直接画在底色上，不用旧的深色 ECharts 主题。
- 风险曲线 `RiskChart`：0–30 / 30–60 / 60–100 三段浅色背景带，30、60 虚线；可标出提醒（实心点）和干预（空心圈）。
- 趋势曲线 `TrendChart`、12 通道波形 `LiveWaveform`（左 CH1–6 青绿，右 CH7–12 深青）、电极条 `ElectrodeStrip`。

**动效**：克制。页面切换时带 `data-reveal` 的块依次上浮淡入（0.4s）；实时状态用呼吸点 `animate-pulse-dot`。

**登录转场**：整屏米色 + 彩色 logo + 2px 进度条 + 一行状态文字，进度绑定真实步骤，目标页用 `useRouteReady(首屏数据已加载)` 报告就绪（`src/context/RouteTransitionContext.tsx`）。

---

## 4. 前端目录速览

```
frontend/src/
├─ app/
│  ├─ page.tsx                     导引页入口 → components/landing/Landing.tsx
│  ├─ login/page.tsx               登录页 → components/site/LoginScreen.tsx
│  ├─ (workspace)/                 新工作台（三栏外壳）
│  │  ├─ dashboard/                首页
│  │  ├─ history/                  会话记录（全部会话 / 日报 / 趋势）
│  │  ├─ s/[sessionId]/            会话：layout（共享标题与标签）+ 实时 / analysis / report / replay
│  │  └─ devices · baseline · profile · knowledge · research · models · cloud
├─ components/
│  ├─ site/                       导引页与登录页组件（样式限定在 .site）
│  ├─ workspace/                   工作台组件（外壳、左栏、助手、ui、图表）
├─ context/                        登录、当前会话（共享 WebSocket）、路由转场
├─ hooks/                          useApi、useSessionSocket（12 通道环形缓冲）
├─ lib/                            api.ts（全部接口）、types.ts、channels.ts、format.ts
└─ styles/                         site.src.css → site.css；harmonyos.css（字体切片）
```

旧的深色控制台 `(console)`、`components/shell/`、`components/ui.tsx`、`components/charts/` 和提示组件 `ToastContext` 已全部删除，工作台页面的操作反馈一律用行内文字。

---

## 5. 进度

### 5.1 已完成
**导引页**（`/`，英文）
- Hero（GSAP 与参考站一致，底部渐隐到米色）
- ② 技术栈：横向连续滚动
- ③ 功能中心：Swiper 台阶式轮播 + 12 个扁平几何动画图标（只展示，不跳转）
- ④ InfoMat 论文：5 张论文图拼贴 + 点击放大（Lightbox）
- ⑤ How it works：开源人体背面图 + 12 电极贴片 + 引线说明，右侧 6 步流程图，左右联动，入场 / 退场动画
- ⑥ 适用人群（场景卡片，不编造用户评价）+ FAQ（左侧插画随问题切换）
- 页脚：导航、平台入口、资源链接、免责声明、超大字标

**登录页**（`/login`，英文）：粒子贴片、登录 / 注册 / 演示账号、按真实进度的转场动画。

**工作台**（中文）
- 三栏外壳：左栏导航 + 会话列表、固定 AI 助手、鸿蒙字体、无卡片
- 首页 `/dashboard`：2026-10-16 重设计为导引页语言的开场带 + 今日概览 + 近 7 天 / 会话 / 待办 / 活动 + 使用指南（详见 §7）
- 会话 `/s/<id>`：
  - 实时：四个读数、12 通道波形 + 电极条、风险演化、提醒与干预
  - 分析：疲劳概率曲线 + 判定色带、特征变化、信号质量 + 电极热力图、分析窗口列表
  - 报告：一句话总结、关键数字、疲劳三阶段条、带标记的风险曲线、关键发现、基线对比、干预效果、AI 解读、打印 / 导出 PDF
  - 回放：倍速（1 / 5 / 20 / 50×，后端只支持这四档）、风险热度进度条、读数、波形、回放轨迹；离开页面自动停止
- 会话记录 `/history`：全部会话（筛选、翻页、删除）、日报、趋势；旧 `/history/<id>` 自动跳转到报告
- 设备 `/devices`、个人基线 `/baseline`、健康档案 `/profile`、完整助手页 `/knowledge`、科研实验 `/research`、模型管理 `/models`、云架构与运维 `/cloud`：均已迁到工作台（细线列表、行内表单、自绘 SVG 图表）
- 旧的信号质量 / 疲劳演化 / 风险预警 / 干预反馈 / AI 分析 / 实时监测 / 回放页面已删除（功能在会话视图里）
- 开始监测 `/start`（左栏"开始监测"进入）：三种数据源
  - 连接设备：选 Wi-Fi 贴片 → 建 `DEVICE` 会话；设备心跳返回 `currentSessionId`，据此自动上传 12 通道数据
  - 上传 CSV：读表头判断 CH1–CH12 或 LEFT,RIGHT → 建 `FILE_IMPORT` 会话 → `/emg/import` → 等分析完成跳到分析页；示例文件 `public/samples/myoguard-12ch-sample.csv`
  - 仿真：原"一键仿真监测"（首页快捷入口仍直接走仿真）

**其他**
- 8 份项目设计文档在 `docs/`
- 代码已推送到 https://github.com/minyudin/Huawei-ict

### 5.2 未完成
**模型与验证**
- 生产模型 `rf-baseline-v1` 只用仿真数据训练。
- 论文多视图网络（MindSpore）代码已实现，**尚未训练出模型**（12 通道、严格模式）。
- `deploy/scripts/e2e_smoke.py` 在 Linux 上对真实服务跑过：66/68 通过。日报一项因 VM 是 UTC、后端是北京时间而查空，用北京日期查正确；知识库文档一项修复路径后为 5 篇（论文 md 不在仓库，脚本期望 ≥5）。
- 前端工作台有 SWR 内存缓存（`hooks/useApi.ts`，登录 / 登出清空）和路由级居中 loading（`app/(workspace)/loading.tsx`）。

**真实传感器**
- 方案：ESP32 + 2 片 ADS1298（菊花链）经 Wi-Fi 直连 Java 网关，参考固件在 `firmware/esp32-wifi/`，**未在真实硬件上验证**。
- 没有板子时：`simulator.py --device <id> --secret <secret> --follow` 行为与固件一致（心跳拿会话、自动上传）。

### 5.3 待需求方确认
- 会话运行数据 `data/sessions/` 会随每次监测增长。当前按需求方选择全部入库，建议改为不入库，只保留模型与数据集。
- 风险颜色"低 / 中青绿、高柔和红"的方案一直沿用，但需求方未明确确认。

### 5.4 建议的下一步
1. 连上真实后端，把迁移后的页面逐个走一遍（目前只用 mock 数据检查过）。
2. 训练论文的 12 通道多视图模型，完成端到端验证。
3. `package.json` 里的 `echarts`、`framer-motion` 已无代码使用，确认后可移除。
4. 总览页重设计分支的收尾（开 PR、移动端检查、方向反馈）见 §7.6。

---

## 6. 素材与许可

| 素材 | 许可 | 位置 / 说明 |
|---|---|---|
| HarmonyOS Sans SC（工作台字体） | HarmonyOS Sans Fonts License，可随网站分发 | `frontend/public/fonts/harmonyos/`，导入脚本 `frontend/scripts/build_harmonyos_font.mjs` |
| HarmonyOS Sans SC（导引页字体） | 商用字体，**不入库** | 本地放在 `frontend/public/fonts/`，见该目录 README |
| 人体背面图 | MIT（react-native-body-highlighter） | `frontend/src/components/site/bodyBack.ts`，许可证在 `brand/body/` |
| 技术栈图标 | CC0（Simple Icons） | `frontend/src/components/site/stack.ts` |
| 论文配图 | CC BY 4.0（Zhang et al., InfoMat 2025） | `frontend/public/paper/`，导引页论文板块已注明出处 |
| site 背景素材 | reference Bio 所有 | 只入库页面实际用到的 3 个文件（三角纹理、气泡、箭头） |
| logo 字标 | Source Sans 3（OFL） | `brand/logo/` |

---

## 7. 2026-10-16 交接：总览页中栏重设计（分支 `devin/1792143716-overview-redesign`）

> 本节由本轮开发（Devin）补充。目标：让工作台总览页 `/dashboard` 的中栏达到与导引页 / 登录页同一水准的设计语言，同时**不复用**导引页的现成素材（triangles.png / bolha1.png / GeoIcon）。代码已推到上述分支，PR 尚未建立（见 7.6）。

### 7.1 设计决策（经需求方逐轮确认）

| 轮次 | 方案 | 需求方反馈 | 结论 |
| --- | --- | --- | --- |
| v1 | 静态 HTML mock，克制的编辑排版（无渐变、细线、大数字） | "没有导引页的味道，组件用了没有" | 否决。需求方要看真实组件跑起来的页面，不接受静态 mock |
| v2 | 直接复用导引页素材（bg-hero 渐变 + triangles + bolha + GeoIcon + ArrowButton） | "和之前重合了，先自己设计新素材或改造旧素材" | 否决素材复用，保留"渐变开场带"方向 |
| v2.1 | 同一语言、全新素材：`bg-overview` 渐变、FibreField 纤维线场、ParticleSpine 粒子腰椎、OverviewGlyph 图标 | "还是没什么设计感" → 给了参考板 + 单色第三版方向 | 需求方**否决单色方向**，选择在 v2.1 上继续加强 |
| v2.2（当前） | 人体精细化、hero 三层 + 视差、毛玻璃 callout、快捷入口、使用指南 | 待反馈 | 当前分支状态 |

要点：需求方口中的"设计感"= 导引页那种有渐变、有插画、有动效的"味道"，**不是**Linear/Attio 式的极简单色。后续迭代沿这个方向，不要再提单色方案。参考板文件在本轮会话附件（`design-review-and-v3.html`），仓库里没有。

### 7.2 新增 / 修改文件

```
frontend/src/app/(workspace)/dashboard/page.tsx      只剩数据流 + 组合（原 621 行拆开）
frontend/src/components/site/
  OverviewHero.tsx        开场带：渐变 / FibreField / ParticleSpine / 青柠切片 / 柔光 / 风险分 / BodyFigure + 4 个 callout / ArrowButton / 快捷入口
  OverviewCenters.tsx     "今日概览"四项计数（Functional Centers 语法）
  OverviewGuide.tsx       "使用指南"五步，进度由真实状态算（有设备 / 有会话 / 有风险分 / 有基线）
  OverviewGlyph.tsx       6 个扁平几何图标：sessions / duration / devices / alerts / wear / history
  FibreField.tsx          程序生成的 sEMG 纤维线场（seeded PRNG，服务端/客户端一致）
  ParticleSpine.tsx       粒子材质腰椎 L1–L5，L4–L5 点亮 + 12 电极
  workspaceFont.ts        .site 内把 HarmonyOS Sans SC 插到 HarmonyOS Sans SC 之后（中文用工作台字体）
frontend/src/components/workspace/overview/OverviewSections.tsx   近 7 天 / 最近会话 / 待办 / 活动 + OverviewSection 表头
frontend/src/components/workspace/BodyFigure.tsx     精细化（受光渐变、中线高光、脊柱 + 腰椎、贴片/导线、柔光）
frontend/src/components/workspace/WorkspaceShell.tsx <main> 加 containerType: inline-size
frontend/src/app/globals.css                         [data-workspace] main { --ws-pad }
frontend/tailwind.site.config.ts                    backgroundImage.overview
frontend/src/styles/site.src.css                    fj-ff-drift / fj-ff-spike / fj-oh-pulse / .og-* 动效
frontend/src/styles/site.css                        重新编译产物（勿手改）
```

### 7.3 必须知道的实现约束

- **site 样式作用域**：`tailwind.site.config.ts` 的 `content` 只扫 `src/components/site/**`，且 `important: '.site'`。因此用 site 类名的组件必须放在该目录、根元素套 `<div className="site">`（根元素自身不能用 site 类），并且**自己 `import '@/styles/site.css'`**——该样式表原本只在 Landing / LoginScreen 引入，工作台页面默认没有。
- **site 的 rem 重定义**：`.site` 内 `--fj-rem` 为 14px（md+）/16px，所以 `-mx-6` 这类 rem 间距与工作台 `<main>` 的 24/48px 对不齐；跨作用域对齐一律用 px 任意值或 `var(--ws-pad)`。
- **满栏出血**：`<main>` 是 size container，band 用 `margin: 0 calc(50% - 50cqw - var(--ws-pad))` 出血到栏边，内部再 `max-w-[calc(880px+2*var(--ws-pad))]` 回到 880 栏对齐。
- **字体**：仓库里 HarmonyOS Sans SC 只有 Regular/Medium；大字用 300 会回退到 400。`/fonts/harmonyos-sans-*.otf` 在仓库中缺失（404，导引页同样），不是本轮引入的问题。
- **动效**：全部尊重 `prefers-reduced-motion`；GSAP 只做一次进场 + 鼠标视差（`gsap.quickTo`，仅 ≥1024px）。
- **callout 坐标**：`OverviewHero` 里 560×560 画布，`BODY = { x: 160, y: 24, s: 0.38 }`，`EDGE = { left: 150, right: 416 }`；改人体大小时同步改 EDGE，否则右侧 callout 会挤成竖排。

### 7.4 本地环境（Linux VM 上验证过）

- Docker Hub 429 限流时：`docker pull public.ecr.aws/docker/library/mysql:8.0` / `redis:7-alpine` 后 `docker tag` 成同名，再 `docker compose -f deploy/docker/docker-compose.yml up -d`。
- Maven 中央库 429：`~/.m2/settings.xml` 配阿里云 mirror（`https://maven.aliyun.com/repository/public`）。
- Java：`mvn -DskipTests package` → `java -jar target/myoguard-backend.jar --spring.profiles.active=local`。
- Python AI：`backend-ai/.venv/bin/python main.py`（不是 `uvicorn main:app`，入口在 `app.api.server:app`）。
- 造数据：demo 登录拿 token → `POST /api/v1/sessions`（sourceType SIMULATION，CH1..CH12，deviceId 取自 `/api/v1/devices`）→ `POST /api/v1/sessions/{id}/simulation` `{profile:"PROLONGED_SITTING",timeScale:20,startSecond:0,seed:7}`；几分钟后风险分、SQI、AI 判断都会有值。

### 7.5 已验证 / 未验证

- 通过：`npm run typecheck`、`npm run lint`；桌面 1440 宽下空态（无会话）与实时态（仿真会话）均截图确认。
- 未验证：移动端（仅做了 `md:hidden` 堆叠布局，未逐屏看）；`npm run build`（按本文档 §2 约定不在 VM 上跑）；回放 / 多设备 / 高风险三种等级下柔光颜色的实际观感。

### 7.6 未完成与下一步

1. **PR 未建立**：Devin GitHub App 未安装到 `minyudin/Huawei-ict`，`git_create_pr` 返回 Not Found；PAT 只用于推分支。需求方可在 https://github.com/apps/devin-ai-integration/installations/new 授权，或直接从 `compare/main...devin/1792143716-overview-redesign` 开 PR。
2. 需求方待反馈的方向：人体是否再换成更"产品级"的插画风；今日概览四项是否加迷你趋势；是否录屏测试桌面 + 移动端。
3. `FibreField` / `ParticleSpine` 也可以用到导引页或登录页，让三处共享同一套"新素材"。
4. 使用指南的"佩戴贴片"一步目前链到 `/knowledge`，知识库里应补一篇佩戴说明；步骤完成状态里"佩戴"用"有会话"近似，硬件接入后可改为设备在线信号。
