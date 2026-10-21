# MyoGuard 盘古预测接入说明：「还能坐多久」

> 状态：**代码完成 · 本地已测（关闭 / 未验证 / 服务异常 / 已高风险几种状态）· 未训练 · 未在华为云联调**。项目目前没有真实数据，本阶段不训练模型，只把接入链路、配置和显示位做好。没有在 ModelArts Studio 上训练、部署并测得留出误差之前，界面不会显示任何预测，也不能对外宣称已接入盘古预测。

## 1. 做什么

在风险中心和会话页显示「约 N 分钟后进入高风险」（风险分首次 ≥ 61）。预测由部署在 ModelArts Studio 上的盘古预测大模型 `Pangu-Predict-Reg-TS`（时序回归）给出：输入当前会话最近一段的逐窗口特征序列，输出未来若干个时间点的风险分，Java 网关取第一个 ≥ 61 的点换算成分钟数。

为什么不用本地直线外推：已验证不可用（ROADMAP 7.7b），风险分在疲劳累积期是阶跃式上升。

为什么选回归、目标是风险分：官方时序回归要求目标列是连续数值；风险分（0–100）连续，「是否高风险」是离散的，更适合分类模型。用回归预测风险分，再在网关里换算时间，一个模型就能同时给出走势和到达时间。

## 2. 官方依据

| 内容 | 官方文档 |
|---|---|
| 预测大模型能力与模型列表 | <https://support.huaweicloud.com/productdesc-pangulm/pangulm_01_0026.html> |
| 预测类数据集格式（CSV，每行一个时间点，每列一个特征，含目标列，可用标识列区分多条序列） | <https://support.huaweicloud.com/usermanual-pangulm/pangulm_04_0490.html> |
| 训练流程 / 创建训练任务 | <https://support.huaweicloud.com/usermanual-pangulm/pangulm_04_0256.html>、<https://support.huaweicloud.com/usermanual-pangulm/pangulm_04_0257.html> |
| 时序回归微调产物推理 API（`POST /`，`context_len` / `prediction_len` / `data[].context`） | <https://support.huaweicloud.com/api-pangulm/pangulm_05_0096.html> |
| 预测模型 API 调用（URL 取自部署详情，末尾需 `/`） | <https://support.huaweicloud.com/usermanual-pangulm/pangulm_04_0358.html> |
| 认证（`X-Auth-Token` 24 小时有效，或 `X-Apig-AppCode` API Key） | <https://support.huaweicloud.com/api-pangulm/pangulm_05_0009.html> |

官方建议历史窗口通常 128–512、预测窗口 48–96（最大 128）。我们的会话是 30 秒一个点、一小时约 120 个点，而仿真会话在第 30–40 分钟就进入高风险，历史窗口取 128 就已经过了高风险点，没有可预测的样本，所以默认取 **历史 48 点（24 分钟）、预测 32 点（16 分钟）**。这是偏离官方建议的选择，训练时要以实际验证误差为准。

## 3. 数据流

```
analysis_result（逐窗口特征 + 风险分）
   │  ForecastSeries.resample：按会话内时间重采样到 30 秒网格（取格点前最近一个窗口）
   ├──► GET /api/v1/research/forecast-dataset.csv  ──► ModelArts Studio 数据集 → 训练 → 部署
   └──► 会话最近 48 个点 ──► PanguForecastClient POST {url}/ ──► 未来 32 点风险分
                                   └──► ForecastSeries.minutesUntil(≥61) ──► GET /sessions/{id}/risk/forecast
```

训练 CSV 和线上推理用同一段代码构造，列名、列顺序和采样间隔一致。列定义见接口文档 18.5.2：`session_id`（标识列）、`ts`、`sit_min`、`mdf`、`psa5to10`、`mpr`、`fatigue_p`、`base_dev`、`risk_score`（目标列，最后一列）。

## 4. 改动文件

| 文件 | 内容 |
|---|---|
| `backend-java/.../domain/forecast/ForecastSeries.java` | 列定义、30 秒网格重采样、预测序列换算「多少分钟后 ≥ 阈值」 |
| `backend-java/.../integration/forecast/PanguForecastClient.java` | 盘古预测服务客户端；API Key 或 IAM 密码换 Token（缓存 23 小时，401 时清空重取） |
| `backend-java/.../application/ForecastService.java` | 启用 / 验证门槛、按会话缓存、训练 CSV 导出 |
| `backend-java/.../controller/MonitoringController.java` | `GET /api/v1/sessions/{id}/risk/forecast`（接口文档 14.5） |
| `backend-java/.../controller/ResearchController.java` | `GET /api/v1/research/forecast-dataset.csv`（接口文档 18.5.2） |
| `backend-java/.../application/SystemService.java` | `deployment.forecastEnabled` / `forecastValidated`（接口文档 21.2） |
| `backend-java/.../config/MyoGuardProperties.java`、`application.yml`、`deploy/docker/docker-compose.backend.yml` | `myoguard.forecast.*` 配置 |
| `backend-java/src/test/.../ForecastSeriesTest.java` | 重采样与换算的单元测试 |
| `backend-ai/scripts/generate_forecast_sessions.py` | 通过正常链路批量生成仿真会话（训练数据来源，**仿真**） |
| `backend-ai/scripts/forecast_eval.py` | 按会话留出评估「还能坐多久」误差，支持本地对照模型和盘古服务 |
| `frontend/src/lib/types.ts`、`lib/api.ts` | `RiskForecast` 类型和 `riskForecast` 调用 |
| `frontend/.../dashboard/page.tsx` | 风险中心疲劳概率旁显示「预计 N 分钟后进入高风险 · 盘古预测」，仅在 `available=true` 时出现 |
| `frontend/.../s/[sessionId]/page.tsx` | 会话页「风险演化」标题旁显示预测和误差 |
| `frontend/.../cloud/page.tsx` | ModelArts 节点：已启用且已验证显示「盘古预测已启用」，已启用未验证显示「盘古预测未验证」，否则「规划中」 |

## 5. 配置

全部通过环境变量注入，不进仓库。

| 环境变量 | 默认 | 说明 |
|---|---|---|
| `MYOGUARD_FORECAST_ENABLED` | `false` | 总开关 |
| `MYOGUARD_FORECAST_URL` | 空 | 部署详情里的 API URL（自动补末尾 `/`） |
| `MYOGUARD_FORECAST_API_KEY` | 空 | 有值时用 `X-Apig-AppCode` 认证 |
| `MYOGUARD_FORECAST_IAM_DOMAIN` / `_USERNAME` / `_PASSWORD` | 空 | API Key 为空时用 IAM 密码换 `X-Auth-Token` |
| `MYOGUARD_FORECAST_IAM_ENDPOINT` / `_IAM_PROJECT` | 贵阳一 `cn-southwest-2` | 与模型部署区域一致（官方仅西南-贵阳一、华东-上海一） |
| `MYOGUARD_FORECAST_STEP_SECONDS` / `_CONTEXT_LEN` / `_PREDICTION_LEN` | 30 / 48 / 32 | 必须与训练时一致 |
| `MYOGUARD_FORECAST_MAE_MINUTES` | 空 | 用 `forecast_eval.py --predictor pangu` 测得的留出误差；为空则不显示预测 |
| `MYOGUARD_FORECAST_MAX_MAE_MINUTES` | 5 | 可接受误差上限 |

显示门槛：开关打开 + 地址和认证齐全 + 已记录误差且不超过上限 + 会话历史够 24 分钟 + 当前未到高风险。任一不满足，接口返回 `available=false` 和原因，前端不显示。

## 6. 本地验证（无华为云资源）

1. 生成训练数据（仿真，约 2 分钟一条会话）：
   ```bash
   python backend-ai/scripts/generate_forecast_sessions.py --login <研究员账号>:<密码> --count 12 --normal 4
   ```
2. 导出 CSV：`GET /api/v1/research/forecast-dataset.csv?sourceType=SIMULATION`（需研究员 / 管理员 Token）。
3. 本地对照模型评估：`python backend-ai/scripts/forecast_eval.py forecast.csv --predictor local`。
4. 接口：未开启时 `GET /sessions/{id}/risk/forecast` 返回 `DISABLED`；开启但不写误差返回 `NOT_VALIDATED`；指向不存在的地址返回 `SERVICE_ERROR`。


## 7. 华为云上的训练、部署与联调步骤（未做）

1. 在 ModelArts Studio（西南-贵阳一或华东-上海一）创建预测类数据集，上传导出的 CSV（UTF-8 无 BOM）。按 `session_id` 留出 3–4 个会话不参与训练，作为测试集。
2. 创建训练任务：模型 `Pangu-Predict-Reg-TS`，目标列 `risk_score`，标识列 `session_id`，时间列 `ts`，历史窗口 48，预测窗口 32。
3. 训练完成后部署为在线服务，从部署详情复制 API URL，在 IAM 或服务页获取认证方式。
4. 留出评估：
   ```bash
   PANGU_API_KEY=*** python backend-ai/scripts/forecast_eval.py forecast.csv --predictor pangu \
     --pangu-url <API URL> --test-sessions <留出的 session_id，逗号分隔> --max-anchors 300
   ```
5. 误差 `maeMinutes` 不超过 5 分钟才写入 `MYOGUARD_FORECAST_MAE_MINUTES`，开启开关并重启 Java，再在风险中心检查显示。把训练任务、部署、评估截图和结果记入《华为云开发实践记录》，并把本文和 ROADMAP 的状态改为「已联调」。

## 8. 验收标准与当前结果

- 验收（训练后才适用）：留出会话上「到达高风险时间」的平均绝对误差 ≤ 5 分钟（只统计预测窗口内真的会进入高风险的时刻），同时报告命中率和误报率。不达标不显示。
- 当前没有训练，也没有误差数据，所以默认配置下界面不显示预测。

本地已验证（2026-10-21，Docker 本地环境）：

| 场景 | 配置 | 结果 |
|---|---|---|
| 默认 | 不配置 | `available=false, reason=DISABLED`；`deployment.forecastEnabled=false` |
| 未验证 | 开启 + 地址 + API Key，不写误差 | `NOT_VALIDATED`；`forecastEnabled=true, forecastValidated=false`，云架构页显示「盘古预测未验证」 |
| 误差超限 | 误差 9 分钟 > 上限 5 分钟 | `NOT_VALIDATED` |
| 服务不可达 | 地址指向未监听端口 | `SERVICE_ERROR`，`message` 为连接错误摘要 |
| 已高风险 | 会话最后风险分 89 | `ALREADY_HIGH`，不调用服务 |
| 训练 CSV 导出 | `sourceType=SIMULATION` | 8 个会话共 888 行；UTF-8 无 BOM；每个会话内严格 30 秒间隔，未跨会话拼接；无空值；目标列为数值 |
| 单元测试 | `ForecastSeriesTest` | 3 个用例通过（重采样、缺列跳过、换算分钟数） |

**尚未验证**：成功返回预测的路径。本地用一个模拟服务测试时发现请求体是分块传输、没有 `Content-Length`，已改为先序列化再发送，但改完后还没重测。IAM Token 认证也未测。这两项要等有了真实部署（或重新用模拟服务）再验证。

用于生成上表 CSV 的 7 个会话由 `generate_forecast_sessions.py` 生成（仿真数据），后按「本阶段不训练」的决定停止，没有用于训练。
