# MyoGuard 华为云创新方向可行性评估（无硬件路线）

> 核查日期：2026-10-21。来源为华为云 / 华为开发者联盟 / 昇思官网的公开文档（链接见每节）。
> 「已核实」= 官方文档原文可见；「未核实」= 本次没有查到可靠原文，需要开通账号后在控制台确认。
> 价格一律未核实，开通前请用华为云价格计算器确认。

## 1. 结论速览

| # | 方向 | 华为产品 | 能否做 | 关键依据 | 风险 |
|---|---|---|---|---|---|
| 1 | 「还能坐多久」疲劳预测 | 盘古预测大模型（ModelArts Studio） | **可以，最推荐** | 官方提供时序回归 `Pangu-Predict-Reg-TS-3.1.0`（最多预测未来 128 个时间点）和时序分类 `Pangu-Predict-Cla-TS-3.0.1`，支持微调、协变量、云上 / 边缘部署 | 只在西南-贵阳一 / 上海一；计费未核实；需要先把会话窗口整理成时序训练集 |
| 2 | 虚拟贴片接入 IoTDA | 设备接入 IoTDA | **可以** | 支持 MQTT / HTTPS、一机一密、设备影子、OTA、规则引擎数据流转与 HTTP/AMQP 转发；产品页有「免费试用」入口 | 免费试用额度未核实 |
| 3 | 盘古健康智能体 | 智果 AgentArts 智能体平台 + MaaS | **可以** | AgentArts：Skill 调用、多智能体协同、可观测与评估，当前「申请公测 / 免费试用」；MaaS 我们已经接通 | 公测需申请；工具调用要在平台上实测 |
| 4 | 数字人康复教练 | MetaStudio 数字内容生产线 | **可以，演示效果好** | 支持数字人视频制作、照片数字人、「智能交互」可对接第三方大模型 / 知识库做问答 | 计费未核实；模型只能在 MetaStudio 内使用，不能导出 |
| 5 | 鸿蒙元服务（模拟器） | DevEco Studio 模拟器、MindSpore Lite Kit | **可以** | DevEco Studio 模拟器可运行调试 HarmonyOS 应用 / 元服务，无需真机；MindSpore Lite Kit 是 HarmonyOS NEXT 内置 AI 引擎 | 模拟器支持哪些设备类型（是否含手表）本次未查到原文 |
| 6 | 昇腾训练论文模型 | ModelArts（魔坊）训推平台 | **可以** | 支持 MindSpore、昇腾算力、在线 / 批量 / 边缘推理部署 | 训练配额与费用未核实 |
| 7 | 肌电特征时序库 | GeminiDB Influx 接口 | **可以，但收益一般** | 官方定位「高性能时序数据库，适用于高并发写入与实时查询」 | 最低规格是付费实例（页面参考规格 2 vCPU / 8 GB / 3 节点），费用可能偏高 |
| 8 | 联邦个体化 | MindSpore Federated | **不建议作为主线** | GitHub 仓库 `mindspore-ai/federated` 最后一次推送是 2025-06-24，未查到新版本发布 | 维护活跃度低，比赛时间内踩坑风险大；可改为「云上模拟多用户 + 个体化微调」 |
| 9 | CodeArts 码道代码智能体 | CodeArts IDE / 码道 | **必须做** | 产品页可见「华为云码道 CodeArts 代码智能体」，CodeArts IDE 体验版「50 人内免费试用」 | 只能由团队成员亲自使用并留存记录 |
| — | 开发者空间免费资源 | AI 开发者空间 | 未核实 | 文档页面需要登录 / 为前端渲染，本次没拿到原文 | 开通账号后确认 |

## 2. 推荐主线

把 1、2、3、4 串成一条只需要华为云账号、不需要任何硬件的演示链路：

```text
仿真器（虚拟贴片） ──MQTT──▶ IoTDA ──规则引擎/HTTP 转发──▶ Java 网关
                                                     │
              多视图模型（ModelArts 昇腾训练）判断当前疲劳 ◀─┤
              盘古预测大模型（Reg-TS）预测「还能坐多久」 ◀───┤
                                                     ▼
               AgentArts 健康智能体：查数据、规划干预、解释原因
                                                     ▼
               MetaStudio 数字人教练：示范动作 + 语音讲解 → 复测
```

答辩叙事：**「用盘古预测大模型把久坐提醒从『定时器』变成『提前预测』，再由数字人教练完成干预闭环」**。疲劳判断仍然由多视图网络和真实（或仿真）肌电负责，大模型只负责预测、规划和解释。

## 3. 各方向要点

### 3.1 盘古预测大模型：还能坐多久
- 文档：<https://support.huaweicloud.com/productdesc-pangulm/pangulm_01_0026.html>
- 可用模型：`Pangu-Predict-Reg-TS-3.1.0`（时序回归，多目标，最多 128 个未来点）、`Pangu-Predict-Cla-TS-3.0.1`（时序分类，例如「设备传感器连续数据 → 正常 / 异常」）、`Pangu-Predict-Anom-TS-3.0.0`（时序异常检测）。
- 用法设想：输入为会话中逐窗口的 MDF、5–10 Hz 能量占比、多峰事件比例、风险分；协变量为连续久坐时长、个人基线偏离度；目标为未来若干窗口的风险分，取「首次超过高风险阈值的时间」作为「还能坐多久」。
- 训练数据：先用仿真会话（标注为仿真），有真实数据后增量训练。
- 对照组：同一任务用我们自己的简单回归 / LSTM 做基线，如实对比，不只展示盘古结果。

### 3.2 IoTDA 虚拟贴片
- 文档：<https://support.huaweicloud.com/productdesc-iothub/iot_04_0002.html>
- 仿真器增加 MQTT 上报模式（一机一密鉴权），产品模型定义 12 通道特征与信号质量属性；设备影子保存采样配置；规则引擎把数据转发到 Java 网关。现有 HTTP 上报保留为备用。

### 3.3 AgentArts 健康智能体
- 产品页：<https://www.huaweicloud.com/product/agentarts.html>（「申请公测 / 免费试用」）
- 工具只读 Java 网关接口：查询会话、对比基线、查询干预历史、调用 3.1 的预测结果。

### 3.4 MetaStudio 数字人教练
- 文档：<https://support.huaweicloud.com/productdesc-metastudio/metastudio_01_0001.html>（产品功能）
- 先用「视频制作」离线生成 3–4 段干预动作示范视频（后仰、侧屈、踏步、起身）；进阶用「智能交互」接盘古 / AgentArts 做实时问答。
- 注意：数字人模型不能导出，只能在 MetaStudio 内使用。

### 3.5 其余
- ModelArts：<https://support.huaweicloud.com/productdesc-modelarts/modelarts_01_0001.html>
- MindSpore Lite / HarmonyOS：<https://www.mindspore.cn/lite>（「MindSpore Lite Kit 是 HarmonyOS NEXT 内置的轻量化 AI 引擎」）
- DevEco 模拟器：华为开发者联盟文档「ide-emulator-overview」（「无需拥有不同类型的物理设备」即可运行调试应用 / 元服务）
- GeminiDB：<https://www.huaweicloud.com/product/geminidb.html>

## 4. 开通前需要确认的事项

1. 盘古预测大模型、MetaStudio、AgentArts 的计费方式和是否有免费额度；
2. 盘古预测大模型所在区域（贵阳一 / 上海一）与其它资源是否同区；
3. AI 开发者空间能否提供免费云主机 / 免费体验资源；
4. DevEco 模拟器是否支持穿戴设备类型；
5. 团队 CodeArts 账号与项目开通。
