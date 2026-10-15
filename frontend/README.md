# MyoGuard Frontend

Next.js 14 (App Router) · React 18 · TypeScript · Tailwind CSS · ECharts 5 · Framer Motion · GSAP ScrollTrigger + Lenis（仅首页）

前端**只访问 Java 后端**（REST `/api/v1/*` + WebSocket `/ws/session/{sessionId}?token=JWT`），从不直连 Python AI（:8000）或知识服务（:8001）。

## 运行

```bash
cd myoguard/frontend
npm install            # registry: npmmirror
cp .env.example .env.local   # 已提供 .env.local
npm run dev            # http://localhost:3000
npm run build && npm run start
npm run lint
```

环境变量：

| 变量 | 默认 | 说明 |
|---|---|---|
| `NEXT_PUBLIC_API_BASE` | `http://localhost:8080/api/v1` | Java REST 基址；Nginx 同域部署可设为 `/api/v1` |
| `NEXT_PUBLIC_WS_BASE` | `ws://localhost:8080/ws` | Java WebSocket 基址；生产 `wss://domain/ws` |

演示账号：`demo/demo123`（USER）、`researcher/research123`（RESEARCHER）、`admin/admin123`（ADMIN）。

## 通道（12 电极 FES 贴片）

- 硬件为论文 Fig.S19 的 FES 贴片：1 片贴在 L4–L5，共 12 个电极，对应 `CH1–CH12`。默认 `CH1–CH6` 为左侧组、`CH7–CH12` 为右侧组，定义在 `src/lib/channels.ts`，与后端 AI 服务的默认分组一致。
- 「一键仿真监测」和设备注册默认使用 12 通道。
- 12 通道会话的显示：
  - 实时监测 `/monitor` 和回放 `/replay`：左、右电极组各一张堆叠波形图（`MultiChannelWaveform`，6 条轨迹共用一个幅值刻度）；
  - 实时监测和信号质量 `/signal-quality`：电极状态网格（`ElectrodeGrid`），每个电极显示 SQI、接触状态、RMS 和多峰比例。
- 旧的 `LEFT/RIGHT` 双通道会话会自动按原来的两条波形显示（兼容模式）。
- WebSocket 缓冲按实际收到的通道动态创建，最多 16 个；`FEATURE_UPDATE.data.perChannel` 单独存在 `live.channelFeatures` 中。

## 页面地图

| 路由 | 中心 | 主要接口 |
|---|---|---|
| `/` | 科研故事首页（GSAP） | — |
| `/login` | 登录 / 注册 | `POST /auth/login` `/auth/register` |
| `/dashboard` | 总览 · 一键仿真监测 | `/dashboard/summary` `/devices` `POST /sessions` `/start` `/simulation` |
| `/monitor` | 01 实时监测 | WS 全部消息 · `/sessions/{id}` `/realtime` `/analysis/latest` · pause/resume/finish · simulation |
| `/signal-quality` | 02 信号质量 | `/signal-quality/latest` `/signal-quality/timeline` · WS `SIGNAL_QUALITY` |
| `/analysis` | 03 AI 分析 | `/analysis/latest` `/analysis`（分页）`/baseline-comparison` `/users/{id}/baseline` |
| `/baseline` | 04 个人基线 | `/users/{id}/baseline` `/baseline/build` `/sessions/{id}/baseline-comparison` |
| `/timeline` | 05 疲劳演化 | `/fatigue-timeline` + 全部分析窗口 |
| `/risk` | 06 风险预警 | `/risk/latest` `/risk/timeline` `/risk-events` `/risk-events/{id}` |
| `/intervention` | 07 干预反馈 | `/interventions` CRUD · `/start` `/complete` `/comparison` |
| `/history`, `/history/[sessionId]` | 08 历史报告 | `/sessions` `/report` `/analysis/summary` `/report/ai-generate` `/reports/daily` `/reports/trend` |
| `/replay` | 实验回放 | `POST /sessions/{id}/replay` `/replays/{id}/pause|resume|stop|seek|speed` · WS `REPLAY_FRAME` |
| `/research` | 09 科研实验（RESEARCHER/ADMIN） | `/research/overview` `/experiments` `/subjects` `/datasets` `/models/{id}/evaluation|evaluate|ablation` `/research/sessions/{id}/features` |
| `/models` | 10 模型管理 | `/models` `/production` `/rollback` `/compare` |
| `/knowledge` | 11 肌电知识助手 | `/knowledge/chat` `/conversations` `/documents` |
| `/devices` | 设备管理 | `/devices` `/bind` `/unbind` `/status` |
| `/profile` | 健康档案 | `/users/{id}` `/health-profile` |
| `/cloud` | 华为云架构 / 运维 | `/system/health` `/system/info` |

## 代码结构

```
src/
  app/                 page.tsx（首页） login/  (console)/*（受保护的业务页，共享 AppShell）
  components/
    shell/             AppShell（鉴权守卫）Sidebar Topbar（服务健康点）SessionPicker AlertOverlay
    charts/            EChart（客户端动态 import echarts）WaveformChart Gauge theme
    landing/           Landing（GSAP ScrollTrigger 科研故事）
    ui.tsx             Card / Stat / Badge / Modal / Tabs / ErrorBox / Disclaimer …
  context/             AuthContext · SessionContext（当前 Session + 共享 WebSocket，useLive）· ToastContext
  hooks/               useSessionSocket（重连、环形缓冲、10 fps 刷新）· useApi
  lib/                 api.ts（类型化客户端）types.ts（契约类型）format.ts data.ts
```

要点：

- `lib/api.ts` 自动附带 `Authorization: Bearer`，解包 `{code,message,data,timestamp}`，`code≠0` 抛 `ApiError`，`1002`/HTTP 401 清除 token 并跳转 `/login`；网络失败统一为 code `-1`，各页面显示错误态而非崩溃。
- `useSessionSocket`：指数退避重连（1→15 s）；EMG 以峰值保持抽取降到 ≤250 Hz，保存在 `Float32Array` 环形缓冲（10 s/通道），React 状态 ~10 fps 刷新。
- 当前 Session 存于 `localStorage(myoguard.currentSessionId)`，WebSocket 在 Shell 层只建立一条，`ALERT` 在任何页面弹出，提供「开始干预」。
- 所有展示 AI / 风险的页面均显示免责声明：「本系统用于肌电疲劳监测与健康管理辅助，不作为临床诊断依据。」
- 所有精度指标显示 `SIMULATED / REAL` 数据来源徽章。
- 打印导出：`/history/[sessionId]` 使用 `window.print()` + print CSS。
