# MyoGuard 华为云开发实践记录

> 对应赛题要求：「华为云码道 CodeArts 代码智能体为必选开发工具」，以及「应体现华为云产品在需求理解、代码生成、项目构建、问题修复、部署上线等环节的使用价值，鼓励形成『想法到应用』的高效开发实践」。
>
> 填写规则：
> 1. 只记录**真实发生**的操作，每条附截图（存 `docs/practice/` 目录）和提交号 / 流水线运行号；不得事后编造或补拍。
> 2. 耗时写实际耗时；「对比」一栏如无可靠对照可以留空，不要估造数字。
> 3. 涉及密钥、AK/SK、Token 的截图必须打码。

---

## 1. 总览

| 环节 | 使用的华为云产品 | 记录条数 | 负责人 |
|---|---|---|---|
| 需求理解 | CodeArts 代码智能体、CodeArts Req | 0 | |
| 代码生成 | CodeArts 代码智能体（码道） | 0 | |
| 项目构建 | CodeArts Repo、Check、Build | 0 | |
| 问题修复 | CodeArts 代码智能体、Check | 0 | |
| 部署上线 | CodeArts Pipeline / Deploy、ECS、RDS、DCS、AI 开发者空间 Skills | 0 | |
| AI 能力 | ModelArts Studio（MaaS）/ 盘古、ModelArts 训练、MindSpore | 1（见 3.1） | |

---

## 2. 记录模板

复制下面的表格，每个任务一条。

```markdown
### <编号>. <任务名称>

| 项 | 内容 |
|---|---|
| 日期 | 2026-xx-xx |
| 环节 | 需求理解 / 代码生成 / 项目构建 / 问题修复 / 部署上线 |
| 使用产品 | 例如：CodeArts 代码智能体（码道） |
| 输入（需求 / 提示词） | 给智能体的原始描述 |
| 智能体产出 | 生成了哪些文件 / 函数 / 配置，是否直接可用 |
| 人工修改 | 人工改了什么、为什么 |
| 结果 | 提交号、流水线运行号、线上地址 |
| 耗时 | 实际耗时 |
| 截图 | ![](./practice/<文件名>.png) |
| 体会 | 哪些地方帮了忙，哪些地方需要注意 |
```

---

## 3. 记录

### 3.1 AI 报告与问答接入华为云 MaaS（盘古）

| 项 | 内容 |
|---|---|
| 环节 | AI 能力 |
| 使用产品 | ModelArts Studio（MaaS），模型 `openPangu-2.0-Pro`（早期）→ `openpangu-2.0-flash`（2026-10-22 起），OpenAI 兼容接口 `https://api.modelarts-maas.com/v1` |
| 结果 | knowledge-service 调用成功，AI 报告与问答返回 `generatedBy: HUAWEI_LLM`；Pro 时报告约 43 秒、问答约 36 秒；Flash 时问答约 35 秒（含健康智能体工具查询，见 ROADMAP 1.1） |
| 截图 | 待补：MaaS 控制台调用记录（打码 Key） |

### 3.2 候选任务（建议在 CodeArts 中完成并记录）

以下任务来自 [ROADMAP 第 7 节](./ROADMAP.md#7-华为生态创新候选方向2026-10-19)，适合作为 CodeArts 全流程实践案例：

| 任务 | 覆盖环节 | 说明 |
|---|---|---|
| 实现 `ObsSignalStorage`（OBS Java SDK） | 需求理解、代码生成、问题修复 | 原始肌电按会话写入 OBS，回放从 OBS 读取 |
| CodeArts Pipeline：Maven / Python / 前端构建 + 部署 ECS | 项目构建、部署上线 | 推送 main 后自动部署 |
| 用 AI 开发者空间 Skills 开通 RDS / DCS 并切换配置 | 部署上线 | Java `prod` 配置改环境变量即可 |
| IoTDA 数据转发入口 | 需求理解、代码生成 | 复用现有会话与窗口处理逻辑 |
| 盘古健康智能体工具层 | 代码生成、问题修复 | knowledge-service 中新增只读工具 |
| ModelArts 训练作业封装 `paper-multiview-v1` | 项目构建 | 数据与产物放 OBS |
