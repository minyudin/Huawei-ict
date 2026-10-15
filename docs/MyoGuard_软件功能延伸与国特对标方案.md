# MyoGuard 软件功能延伸与国特对标方案

> **文档定位**：在现有 MyoGuard 项目构想基础上，进一步增强软件侧能力，以弥补与上一届华为 ICT 创新赛全球特等奖 Drive Guard 在硬件复杂度、多模态传感器数量和产品成熟度上的差距。
>
> **交付范围**：本方案中的全部功能都纳入实现范围；目录、接口、模型口径见《MyoGuard_文档统一基线.md》。
>
> **核心原则**：不盲目堆叠复杂 AI 模型，而是通过“多视图肌电分析 + 信号质量控制 + 个体基线 + 疲劳演化 + 风险解释 + 实验回放 + 科研数据中心 + 模型管理 + 干预闭环 + AI 报告”等软件能力，提高系统完整度、展示效果和工程深度。

---

# 1. 为什么必须增强软件侧

上一届全球特等奖 Drive Guard 的硬件优势非常明显，其系统同时融合：

- ECG；
- EDA；
- IMU；
- 握力；
- 摄像头；
- 麦克风；
- 智能方向盘硬件载体；
- 多模态 AI；
- 风险预警与干预。

相比之下，MyoGuard 目前的硬件入口主要是 sEMG 肌电采集设备。

如果只做到：

```text
sEMG
↓
CNN
↓
Fatigue / Normal
```

即使模型准确率不错，整体项目在竞赛展示中仍然会显得偏薄。

因此我们的竞争策略应该调整为：

> **硬件广度不和 Drive Guard 硬拼，而是用科研深度、软件完整度、数据闭环和华为云能力补回来。**

总体方向：

```text
真实肌电硬件
+
科研发现
+
CNN识别
+
丰富软件能力
+
云端工程
+
闭环干预
```

---

# 2. 项目整体升级定位

MyoGuard 不再定义成“肌电分类系统”，而定义为：

> **腰部神经肌肉智能感知、AI 分析、风险评估与健康管理平台。**

总体架构：

```text
                         MyoGuard
                            │
             腰部神经肌肉智能健康平台
                            │
 ┌──────────────────────────┼──────────────────────────┐
 │                          │                          │
感知与数据层              AI分析层                 智能应用层
 │                          │                          │
实时sEMG                 CNN分类                   实时监测
信号质量                 多视图特征                风险预警
左右腰肌                 个体基线                  历史趋势
实验数据                 疲劳演化                  智能报告
 │                          │                          │
 └──────────────────────────┼──────────────────────────┘
                            │
                       云端科研平台
                            │
             数据 / 模型 / 实验 / 用户 / 设备
```

项目核心仍然保持：

```text
科研发现
↓
真实 sEMG
↓
CNN
↓
疲劳状态
↓
风险
↓
干预
```

软件能力全部围绕这条主线增强，而不是另起炉灶。

---

# 3. 软件增强方向一：多视图肌电智能分析

Drive Guard 的优势是多模态。

MyoGuard 当前不适合强行加入过多传感器，但可以将同一段 sEMG 从多个视角进行分析，形成：

> **Multi-view EMG Analysis，多视图肌电分析。**

## 3.1 四类视图

### 时域视图

提取：

- RMS；
- MAV；
- Waveform Length；
- Zero Crossing；
- Peak Count；
- Multi-Peak Ratio。

### 频域视图

提取：

- Median Frequency；
- Mean Frequency；
- Band Power；
- 频谱能量迁移；
- 低频/高频能量比例。

### 时频视图

使用：

- STFT；
- Wavelet；
- Spectrogram。

得到二维时频图。

### 双侧协同视图

如果采集左右腰肌：

- Left / Right RMS difference；
- Symmetry Index；
- Correlation；
- Activation balance。

## 3.2 最终分析结构

```text
Raw sEMG
   │
   ├── Time-domain View
   │
   ├── Frequency-domain View
   │
   ├── Time-Frequency View
   │
   └── Bilateral View
          ↓
      CNN / Feature Analysis
          ↓
      Fatigue State
```

注意：

这里称为“多视图”而不是“多模态”，避免概念夸大。

---

# 4. 软件增强方向二：Signal Quality Guardian

真实肌电系统最大的工程问题之一不是 CNN，而是输入信号质量。

因此增加一个独立模块：

# Signal Quality Guardian

实时检测：

- 电极脱落；
- 接触不良；
- 信号过弱；
- 信号饱和；
- 50 Hz 工频干扰；
- 基线漂移；
- 剧烈运动伪迹；
- 异常噪声比例。

系统输出：

```text
Signal Quality     94 / 100
Contact            Good
Noise              Low
Artifact           None
```

如果异常：

```text
右侧电极接触质量异常
请重新调整贴片位置
```

这个模块的价值：

1. 提高真实系统可信度；
2. 避免把噪声送入 CNN；
3. 很适合现场演示；
4. 增强软件产品感。

---

# 5. 软件增强方向三：Personal Baseline 个体肌电基线

不同人的肌电幅值、频谱和疲劳变化差异很大。

因此系统增加：

# Personal Neuromuscular Baseline

第一次使用时建立个人正常状态：

```text
Normal RMS
Normal MDF
Peak Density
Multi-Peak Ratio
Left / Right Balance
Fatigue Threshold
```

后续判断不只依赖全人群模型，而增加：

```text
当前状态
vs
个人正常状态
```

前端展示：

| 指标 | 当前 | 个人基线 | 变化 |
|---|---:|---:|---:|
| RMS | 0.48 | 0.39 | +23% |
| MDF | 62 Hz | 71 Hz | -13% |
| Multi-Peak | 31% | 18% | +72% |
| Symmetry | 76% | 91% | -15% |

这个功能可以直接借鉴 Drive Guard 的个体基线思想。

---

# 6. 软件增强方向四：疲劳演化时间轴

普通分类系统只输出某个时间窗口的标签：

```text
Normal
Fatigue
```

MyoGuard 应该保存完整过程，建立：

# Fatigue Evolution Timeline

例如：

```text
09:00  Normal
09:18  Stable
09:36  Mild Fatigue
09:51  Fatigue Accumulation
10:07  High Risk
```

可视化：

```text
Normal ───────── Mild ───── Fatigue ─── High Risk
  ●                ●            ●             ●
09:00            09:36        09:51         10:07
```

这个设计与 InfoMat 论文中：

```text
Non-fatigue
↓
Fatigue Accumulation
↓
Fatigue Threshold
↓
Late Fatigue
```

形成直接对应。

这会显著增强“科研发现 → 系统功能”的联系。

---

# 7. 软件增强方向五：AI 分析解释界面

系统不能只输出：

```text
Fatigue Probability = 0.87
```

还应同时展示与疲劳状态伴随的异常指标：

```text
Fatigue Probability
87%

伴随异常指标

① Multi-Peak Ratio ↑ 32%
② Median Frequency ↓ 14%
③ RMS ↑ 21%
④ Left / Right Symmetry ↓ 17%
```

注意技术表述：

如果这些指标只是独立计算的，就应写：

> **伴随异常指标**

而不能错误地写成：

> “CNN 因为这些指标才得出结论。”

## 7.1 后续增强

如果 Python 模型部分后续加码，可以增加：

- Grad-CAM；
- Temporal Saliency；
- Integrated Gradients；
- 特征重要性分析。

前端可显示：

```text
EMG
────────/\/\/\──────/\/\────
        █████        ███
          ↑
    AI重点关注区域
```

这一块适合作为 P2/P3 增强功能。

---

# 8. 软件增强方向六：实验回放系统

这是非常适合华为 ICT 现场展示的功能。

原因：

真实久坐疲劳可能需要 30–60 分钟，现场答辩不可能完整等待。

因此系统保存每次实验 Session：

```text
Experiment #20261015-003

Duration      62 min
Subject       U003
Protocol      Prolonged Sitting
Channels      L4-L / L4-R
Model         CNN-v3
```

提供：

```text
▶ 1×
▶ 5×
▶ 20×
▶ 50×
```

快速回放。

评委可以在 1–2 分钟内看到：

```text
正常
↓
多峰增加
↓
频谱变化
↓
CNN疲劳概率升高
↓
风险评分升高
↓
系统预警
```

这既保证真实数据，又解决现场 Demo 时间不足的问题。

---

# 9. 软件增强方向七：干预前后效果量化

系统不能停在“发现风险”。

应该继续形成：

```text
检测
↓
风险判断
↓
干预建议
↓
重新采集
↓
效果评价
```

例如：

```text
Before Intervention

Risk      78
RMS       +25%
Symmetry  68%

         ↓

3 min Standing / Stretching

         ↓

After Intervention

Risk      43
RMS       +8%
Symmetry  87%
```

最终输出：

> 本次干预后风险评分下降 35 分，左右腰肌平衡程度恢复 19%。

这一功能可以形成完整的：

> **Observe → Assess → Intervene → Verify**

闭环。

---

# 10. 软件增强方向八：科研数据中心

MyoGuard 不仅可以服务普通用户，也可以提供研究人员模式。

新增：

# Research Center

包括：

```text
Subjects
Experiments
Raw EMG
Filtered EMG
Labels
Features
Models
Evaluation
```

研究人员可以选择：

```text
Subject:     S01–S20
Channel:     Left / Right
Window:      2 s
Filter:      20–500 Hz
Model:       CNN-v3
```

执行分析后展示：

- Accuracy；
- Precision；
- Recall；
- F1；
- Confusion Matrix；
- ROC / AUC；
- Loss Curve；
- Feature Distribution。

这个模块能够显著提升项目的科研属性和软件复杂度。

同时也适合后续实际团队内部实验使用。

---

# 11. 软件增强方向九：模型管理中心

既然项目存在 Python AI 服务，就不应该只固定一个模型文件。

增加：

# Model Center

例如：

```text
paper-multiview-v1   MindSpore    论文多视图网络（生产）
simple-1dcnn-v1      MindSpore    1D CNN 基线
rf-baseline-v1       sklearn      随机森林基线
```

指标以实际训练结果为准，并标注数据来源（SIMULATED / REAL）。

支持：

```text
Deploy
Compare
Rollback
Set Production
```

每个模型记录：

- 模型版本；
- 训练时间；
- 数据集版本；
- Window Size；
- Accuracy；
- F1；
- 模型文件；
- 是否生产模型。

以后可以自然和 Huawei ModelArts 对接：

```text
Dataset
↓
ModelArts Training
↓
Model Registry
↓
Deploy
↓
Python AI Service
```

---

# 12. 软件增强方向十：AI 报告助手

为了结合当前 AI Agent / LLM 热点，可以加入一个辅助模块：

# MyoGuard Health Report Agent

注意：

大模型不负责疾病诊断，也不替代 CNN。

它只负责：

```text
结构化检测结果
↓
自然语言解释
```

例如输入：

```json
{
  "duration": 61,
  "fatigue_probability": 0.87,
  "rms_change": 0.19,
  "multi_peak_change": 0.27,
  "risk_score": 76
}
```

生成：

> 本次监测持续 61 分钟。约第 37 分钟起腰肌疲劳指标持续升高，其中右侧 RMS 较个人基线提高 19%，多峰事件比例增加 27%。CNN 在第 46 分钟后持续给出较高疲劳概率。建议后续缩短连续坐姿时间，并关注左右肌肉负荷不均。

这个模块的定位是：

> **AI Explainability / Health Assistant**

而不是诊断模型。

---

# 13. 最终软件平台的十个核心中心

MyoGuard 软件平台可以最终规划为：

```text
MyoGuard Platform

01 实时监测中心
02 信号质量中心
03 AI 分析中心
04 个人基线中心
05 疲劳演化中心
06 风险预警中心
07 干预反馈中心
08 历史报告中心
09 科研实验中心
10 模型管理中心
```

可选增强：

```text
11 AI报告助手
12 设备管理中心
13 用户健康档案
14 华为云运维监控
```

---

# 14. 十个中心的主要功能定义

## 14.1 实时监测中心

显示：

- 左右腰肌实时 EMG；
- 设备连接状态；
- Signal Quality；
- RMS；
- MDF；
- Peak Count；
- Multi-Peak Ratio；
- CNN Probability；
- Risk Score。

---

## 14.2 信号质量中心

显示：

- Contact Quality；
- Noise Level；
- Artifact；
- Baseline Drift；
- Saturation；
- SQI。

---

## 14.3 AI 分析中心

显示：

- CNN 分类；
- Probability；
- 时域指标；
- 频域指标；
- 时频图；
- 伴随异常指标。

---

## 14.4 个人基线中心

管理：

- Normal Baseline；
- Fatigue Threshold；
- 历史基线变化；
- 当前 vs 基线。

---

## 14.5 疲劳演化中心

显示：

- Fatigue Timeline；
- Risk Curve；
- Multi-Peak Curve；
- RMS Curve；
- MDF Curve。

---

## 14.6 风险预警中心

支持：

- Low / Medium / High；
- 风险事件记录；
- 实时弹窗；
- 久坐提醒；
- 异常信号提醒。

---

## 14.7 干预反馈中心

支持：

- 建议活动；
- 站立；
- 拉伸；
- 调整姿态；
- 干预前后指标比较。

---

## 14.8 历史报告中心

展示：

- 每日检测；
- 周趋势；
- 月趋势；
- 最高风险；
- 平均疲劳；
- 风险时段；
- 报告导出。

---

## 14.9 科研实验中心

支持：

- Subject；
- Session；
- Label；
- Raw Data；
- Filtered Data；
- Feature；
- Evaluation；
- Fast Replay。

---

## 14.10 模型管理中心

支持：

- 模型版本；
- 数据版本；
- 指标比较；
- Production Model；
- Rollback；
- Deploy。

---

# 15. 与 Drive Guard 的对比

| 维度 | Drive Guard | MyoGuard 规划 |
|---|---|---|
| 科研问题 | 驾驶员状态感知 | 腰肌疲劳早期感知 |
| 硬件载体 | 智能方向盘 | 肌电采集设备/贴片 |
| 核心生理信号 | ECG + EDA | sEMG |
| 行为信号 | IMU + Grip | 左右肌群 + 可选 IMU |
| 视觉 | 有 | 当前不依赖 |
| 音频 | 有 | 当前不依赖 |
| 多模态 | 强 | 多视图 EMG |
| 状态模型 | 多状态 | CNN 疲劳分类 |
| 个体化 | Personal Baseline | Personal Baseline |
| 实时监测 | 有 | 有 |
| 风险预警 | 有 | 有 |
| 干预 | 有 | 有 |
| 云端系统 | 有 | Java + Python + Huawei Cloud |
| 科研实验回放 | 未突出 | **重点增强** |
| 科研数据中心 | 未突出 | **重点增强** |
| 模型版本管理 | 未突出 | **重点增强** |
| 干预前后量化 | 未突出 | **重点增强** |
| AI报告 | 未突出 | **可增强** |

总体战略：

```text
Drive Guard
= 硬件广度 + 多模态

MyoGuard
= 科研深度 + 软件完整度 + 数据闭环 + 云平台
```

---

# 16. 推荐的系统工程结构

```text
                 MyoGuard Frontend
                   Next.js / React
                         │
            HTTP + WebSocket
                         │
                  Spring Boot
                         │
       ┌─────────────────┼─────────────────┐
       │                 │                 │
     MySQL             Redis          Python AI
       │                 │                 │
用户/实验/记录      实时状态/缓存       EMG Processing
模型元数据                           CNN Inference
报告                                Feature Analysis
                                         │
                                         ↓
                                  Fatigue Probability
```

华为云：

```text
CodeArts
   ↓
Build / Pipeline
   ↓
Huawei ECS
   ├ Next.js
   ├ Spring Boot
   ├ Python AI
   └ Nginx
      │
      ├ RDS MySQL
      └ Redis

ModelArts（后续）
   ├ Dataset
   ├ Training
   └ Model Management
```

---

# 17. 开发优先级

不能一次把所有功能都做完，建议分层。

## P0：必须跑通

```text
真实/模拟 EMG
↓
Python preprocessing
↓
CNN
↓
Spring Boot
↓
Next.js
```

必须包括：

- 实时波形；
- CNN 分类；
- Risk Score；
- MySQL；
- Redis；
- 基本历史记录。

---

## P1：形成完整竞赛作品

增加：

- Signal Quality Guardian；
- Multi-Peak Analysis；
- Personal Baseline；
- Fatigue Timeline；
- Risk Center；
- 历史报告；
- 实验回放。

---

## P2：形成明显的软件优势

增加：

- Research Center；
- Model Center；
- 干预前后量化；
- 时频图；
- 左右腰肌协同；
- 实验指标可视化。

---

## P3：全国赛/全球赛增强

可增加：

- AI Report Agent；
- Grad-CAM / Saliency；
- ModelArts；
- Ascend 推理；
- 设备 OTA；
- 多端展示；
- 轻量个体化模型。

---

# 18. 需要避免的错误方向

## 18.1 不要为了“AI”堆网络

不建议在数据规模有限时强行加入：

- Transformer；
- GNN；
- LLM 直接分类 EMG；
- 复杂多模态模型。

这样很容易增加实现风险，却不增加真实价值。

---

## 18.2 不要虚构多模态

同一 sEMG 的时域、频域、时频分析应称为：

> 多视图 / Multi-view

而不是多模态。

---

## 18.3 不要让大模型负责医学诊断

大模型只能：

- 解释；
- 汇总；
- 生成报告；
- 提供健康建议。

核心检测仍然由：

> sEMG + CNN + 指标分析

完成。

---

## 18.4 不要做大量“看起来有功能但没有数据”的页面

每个软件中心都应该由真实数据驱动。

例如：

```text
Research Center
```

必须真的读取实验记录和 CNN 结果，而不是静态页面。

---

# 19. 最终竞赛展示建议

理想演示可以分两段。

## 第一段：实时硬件 Demo

```text
真人佩戴肌电设备
↓
实时 EMG
↓
Signal Quality
↓
肌肉收缩
↓
波形变化
↓
CNN实时分析
```

## 第二段：实验快速回放

```text
打开历史久坐实验
↓
20× / 50× 回放
↓
多峰增加
↓
MDF变化
↓
CNN疲劳概率升高
↓
Risk Score升高
↓
触发干预
↓
展示干预前后差异
```

最后进入：

```text
Research Center
↓
Model Center
↓
Huawei Cloud Architecture
```

这样现场能够同时展示：

- 硬件；
- 真实数据；
- AI；
- 软件；
- 科研；
- 云端；
- 闭环。

---

# 20. 最终项目竞争力总结

MyoGuard 不应和 Drive Guard 在“谁的传感器更多”上直接竞争。

我们的最佳策略是：

> **以论文科研发现为核心，以 sEMG 作为真实数据入口，以 CNN 为可落地 AI 主模型，以 Java + Python + Next.js 构建完整软件平台，再通过个体基线、疲劳演化、信号质量、实验回放、科研分析、模型管理和干预闭环，将一个肌电算法扩展为完整的智能健康系统。**

最终形成的核心竞争关系：

```text
硬件
够用、真实、能采集

科研
有明确论文基础和肌电现象

AI
CNN可靠可复现

软件
明显做厚

云端
华为云深度接入

Demo
实时 + 回放双模式

闭环
检测 → 风险 → 干预 → 验证
```

一句话概括：

> **硬件拼不过广度，就用科研深度和软件完整度补回来。**


---

# 21. 软件增强方向十一：MyoGuard 肌电知识助手（RAG 知识库）

为了进一步增强软件完整度，并合理接入华为提供的大模型 API，项目增加一个轻量辅助功能：

# MyoGuard Knowledge Assistant

即：

> **基于 RAG 的肌电与腰部健康知识助手。**

该模块不负责 sEMG 分类，也不参与核心风险判断；它的定位是把论文、肌电基础知识、系统说明、实验规范和健康科普资料组织成可检索的专业知识库，再调用华为大模型 API 完成自然语言问答与解释。

这一功能的原则是：

> **成熟项目直接复用，不重复造轮子。**

不自行从零实现 PDF Parser、Embedding Pipeline、Vector Store、Prompt 管理、知识库管理后台和多轮会话系统，而优先采用成熟开源 RAG 项目进行二次集成。

## 21.1 推荐技术路线

优先级建议：

1. **MaxKB**：首选，部署相对轻量，知识库问答能力完整，适合本项目作为辅助模块快速集成；
2. **Dify**：备选，如果后续需要 Workflow / Agent / 更多模型编排能力，可切换或升级；
3. **RAGFlow**：适合作为后续论文文档解析增强方案，但整体更重，当前不作为首选。

当前建议（统一口径）：

> **MyoGuard + knowledge-service（BM25 检索 + 华为云 LLM，OpenAI 兼容接口）**

默认实现保持轻量：只做文档切块、BM25 检索、Prompt 拼装和 LLM 调用，不重造知识库管理后台。需要完整知识库后台时，把 Java 的 `KnowledgeClient` 切换为 MaxKB 实现即可（`myoguard.knowledge.provider=maxkb`）。未配置 LLM Key 时退化为“检索片段 + 模板回答”。

## 21.2 知识库内容范围

第一阶段知识库可导入：

```text
InfoMat 核心论文
Supporting Information
sEMG 基础知识
肌肉疲劳相关论文
项目技术文档
设备佩戴说明
实验流程说明
指标定义文档
用户使用说明
常见问题 FAQ
```

后续可继续扩充：

- 肌电信号处理教材/公开资料；
- RMS、MDF、MNF、MAV 等指标说明；
- 表面肌电采集规范；
- 腰部肌肉疲劳相关文献；
- 项目内部实验报告；
- 已审核的健康科普内容。

## 21.3 用户可以询问的问题

例如：

```text
什么是 RMS？
MDF 为什么会随着肌肉疲劳变化？
Multi-Peak Ratio 是什么意思？
为什么系统提示右侧腰肌负荷较高？
如何正确佩戴 MyoGuard 电极？
Signal Quality 低应该怎么处理？
这篇 InfoMat 论文发现了什么？
系统中的 Fatigue Probability 如何理解？
为什么建议久坐一段时间后起身活动？
```

系统通过：

```text
用户问题
   ↓
知识库检索
   ↓
召回相关文档片段
   ↓
RAG Prompt
   ↓
Huawei LLM API
   ↓
自然语言回答
```

完成问答。

## 21.4 与核心 AI 的职责边界

必须明确区分两个 AI：

```text
核心 AI
sEMG → CNN → Fatigue Probability
```

负责：

- 肌电状态识别；
- 疲劳分类；
- 风险输入；
- 模型推理。

而知识助手：

```text
论文/文档 → RAG → Huawei LLM API
```

负责：

- 指标解释；
- 论文知识问答；
- 系统使用指导；
- 实验流程说明；
- 健康科普；
- 检测报告的辅助解释。

因此不能让大模型直接根据原始 sEMG 判断疾病，也不能让知识助手替代 CNN。

## 21.5 推荐工程结构

```text
                     Next.js
                        │
                 Knowledge UI
                        │
                   Spring Boot
                        │
                 Knowledge Proxy
                        │
                       RAG
          knowledge-service（或 MaxKB）
                   ┌────┴────┐
                   │         │
              Vector Store   Huawei LLM API
                   │
             Knowledge Base
```

如果后续为了降低耦合，也可以直接把 MaxKB 作为独立服务部署：

```text
Huawei ECS
├── Next.js
├── Spring Boot
├── Python AI Service
├── knowledge-service（或 MaxKB）
└── Nginx
```

由 Java 统一处理登录、用户权限和业务入口。

## 21.6 与 AI 报告助手的关系

知识助手与前文的 AI Report Agent 可以共用同一个大模型 API，但职责不同：

```text
Knowledge Assistant
= 用户主动提问 + RAG 文档检索

AI Report Agent
= 系统结构化指标 → 自动生成解释报告
```

二者可统一进入：

> **MyoGuard LLM Service**

但底层仍然只是系统辅助层。

## 21.7 安全与医学边界

知识助手只能用于：

- 科普；
- 指标解释；
- 设备使用；
- 论文问答；
- 健康管理建议。

不得直接输出：

- 确诊结论；
- 替代医生的诊断；
- 药物处方；
- 未经验证的疾病预测。

推荐界面明确标注：

> **本系统用于肌电疲劳监测与健康管理辅助，不作为临床疾病诊断依据。**

## 21.8 对竞赛展示的价值

这一模块的主要价值不是算法创新，而是补齐：

```text
传统 AI 系统
识别结果
↓
用户看不懂
```

与：

```text
MyoGuard
识别结果
↓
专业知识库
↓
大模型解释
↓
用户理解
```

之间的交互鸿沟。

现场可以演示：

```text
CNN 检测：Fatigue Probability = 87%
             ↓
用户点击“为什么？”
             ↓
知识助手结合专业知识解释
             ↓
用户继续询问 RMS / MDF / Multi-Peak
             ↓
RAG 返回带知识依据的说明
```

从而同时体现：

- 传统深度学习；
- RAG；
- 大模型 API；
- 华为 AI 云能力；
- 人机交互；
- 专业知识服务。

## 21.9 平台模块更新

加入该模块后，MyoGuard 软件平台正式规划为：

```text
MyoGuard Platform

01 实时监测中心
02 信号质量中心
03 AI 分析中心
04 个人基线中心
05 疲劳演化中心
06 风险预警中心
07 干预反馈中心
08 历史报告中心
09 科研实验中心
10 模型管理中心
11 肌电知识助手（RAG + Huawei LLM API）
```

AI 报告助手、设备管理、健康档案、云运维监控继续作为可选增强模块。

## 21.10 开发优先级

> 范围更新：本方案中第 3–12 节和第 21 节的全部能力均纳入交付（见统一基线第 7 节）。下面的 P 级只表示开发先后顺序。

该功能建议放在 **P2**，而不是 P0。

原因是：

> 核心项目首先必须跑通“真实 sEMG → CNN → Java → 前端”，知识库属于软件增强能力。

推荐顺序：

```text
P0
肌电 + CNN + Java + 前端

P1
风险 / 基线 / 回放 / 信号质量

P2
科研中心 / 模型中心 / RAG知识助手

P3
Agent / ModelArts / Ascend / 更复杂AI能力
```

因此，知识库的加入不会改变项目核心，而是使 MyoGuard 从“AI 检测系统”进一步成为：

> **集实时肌电监测、深度学习识别、风险管理、科研分析和专业知识服务于一体的完整智能健康平台。**
