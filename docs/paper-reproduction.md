# InfoMat 论文多视图网络复现说明

> 论文：Zhang M. et al., *Flexible electromyography sensor with in situ gelation hydrogel for early diagnosis of lumbar spine diseases*, InfoMat 2025, 7(12):e70066（正文 4.7 节，补充材料 Fig.S20–S22，Table S1/S2）。
> 代码：`backend-ai/app/models/paper_multiview.py`（网络）、`app/features/extract.py`（三视图伪图像）、`app/preprocess/filters.py`（预处理）、`app/training/trainer.py`（SMOTE、五折交叉验证、消融实验）、`scripts/train_all.py`。
> 框架：MindSpore 2.10（CPU）。
>
> **范围声明（2026-10）**：团队没有真实受试者数据，本文所有训练和评估都用仿真数据 `sim-sitting-v1`，**不再训练模型**。这里的"复现"指网络结构、预处理和评估流程与论文逐项对应、能训练也能推理，**不是**复现了论文的准确率。文中指标一律视为「仿真数据 · 非论文复现精度」，不能和论文的 95% / 81.67% 比较。

## 1. 与论文逐项对应

| 论文描述 | 复现实现 |
|---|---|
| 200–500 Hz 带通 | `PAPER_MODEL` 通路：200 Hz – min(500, 0.45·fs)。1 kHz 采样时上限为 450 Hz（奈奎斯特频率限制） |
| 小波去噪 | db4、4 层、通用阈值软阈值 |
| 独立成分分析去伪迹 | `ica_artifact_removal`：在 PAPER_MODEL 通路上，对实际采集到的全部通道（12 电极贴片即 12 个通道）联合做 FastICA；超额峰度 > 8 的独立成分视为尖峰类伪迹（电极跳变、运动瞬态），置零后再反投影。肌电本身接近高斯分布，所以会被保留。该步骤永远不会删除全部成分，ICA 不收敛时退回原信号。可以用环境变量 `MYOGUARD_AI_ICA=0` 关闭。另外，信号质量模块会继续剔除质量过低的窗口 |
| 动态基线 + 阈值的峰谷检测 | `detect_multipeak`：低频通路上用 median + 5·MAD 动态阈值检测峰，间隔 < 0.25 s 的峰归为同一事件，≥2 个峰为多峰事件 |
| 时域 / 频域 / 小波三个独立视图，张量化为伪图像 | 每个电极单独计算 V1 时域 [6,1]、V2 频域 [10,10]、V3 小波 [4,1]，按 CH1–CH12 叠加为 [12,…]（论文 Fig.S19 贴片有 12 个电极）。LEFT/RIGHT 双通道会话会先分摊到对应一侧的电极位置 |
| 多分支卷积模块 + 残差融合 | 每个视图：stem（BN-Conv64@1×1-BN-ReLU）+ 3 个 ConvBlock（核 3/5/3，按 Fig.S21 结构） |
| 多尺度空间注意力（Fig.S22） | 每个 ConvBlock 后接 SA 块，核大小 7/5/3：[通道最大池化; 通道平均池化] → Conv → Sigmoid → 相乘 |
| 第一级融合 A1 / A2 | `FusionConfig.residual`：A2 时，block2 的输入为 stem+block1，block3 的输入为 stem+block2 |
| 第二级融合 B1 / B2 | `FusionConfig.concat`：B2 为通道拼接（3×64 = 192），B1 为逐元素相加（64） |
| 第三级融合 C1 / C2，式 (S1) | AdaptiveAvgPool 到 [192,1,1]；C2 为可学习的 softmax 权重 w₁V₁ + w₂V₂ + w₃V₃，C1 为直接求和 |
| 分类器（Fig.S20） | Conv64@1×1-BN-ReLU-Dropout → FC128 → FC64 → 2-way；Lc1 = 主头交叉熵 |
| Element summation + Lc2 | 三个视图各有一个辅助 2-way 头，与主头 logits 逐元素相加得到最终输出；Lc2 = 最终输出的交叉熵；总损失 = Lc1 + Lc2 |
| SMOTE | `imblearn.SMOTE`，**只对训练折**做过采样（论文是在融合特征上做；端到端训练无法先得到融合特征，因此改在输入伪图像空间做，作用等价） |
| 分层 K 折交叉验证 | 五折；采用**按受试者分组**的 `StratifiedGroupKFold`，比论文的普通分层 K 折更严格，可避免同一受试者的窗口同时出现在训练集和测试集 |
| Adam + 学习率调度 | Adam（weight decay 1e-4）+ 余弦衰减学习率（1e-3 → 1e-5） |
| 8 种融合组合（Table S2） | `trainer.ablation`：在同一个按受试者分组的 20% 留出集上训练 8 种组合，输出真阳性率 / 真阴性率 / 准确率 |

## 1.1 两种模式：系统默认模式与论文严格模式

上表描述的是系统默认模式（STANDARD），它在几处比论文更严格，或者更适合双侧实时监测。为了得到能和论文 Table S1 / S2 **同口径比较**的结果，另外提供**论文严格模式**（PAPER_STRICT），按论文原文的协议逐项对齐：

| 环节 | 默认模式 STANDARD（`paper-multiview-v1`，对照模型，未上线） | 论文严格模式 PAPER_STRICT（`paper-multiview-strict-v1`） | 论文原文 |
|---|---|---|---|
| 采样率 / 带通 | 1 kHz，200–450 Hz | **2 kHz，200–500 Hz** | 200–500 Hz（Sessantaquattro+） |
| 频域视图 | 0.5–20 Hz 低频行 + 20–450 Hz 频谱 | **只用 200–500 Hz 频谱（100 个箱）** | 200–500 Hz 滤波后提取特征 |
| 小波视图 | STANDARD 信号 D1–D4 | **覆盖 200–500 Hz 论文频带的 4 个细节层** | 小波特征 |
| 输入通道 | 12 电极叠加 [12,…] | **单通道样本**：每个窗口的 12 个电极各作为一个独立样本，窗口概率取 12 个的平均 | 论文分析未说明使用了几个电极 |
| ICA | 12 通道联合 | 12 通道联合（先做 ICA，再拆成单通道样本） | 有 |
| 交叉验证 | 按受试者分组的分层五折 | **普通分层五折**（按窗口划分） | 分层 K 折 |
| SMOTE | 输入伪图像，只在训练折上做 | **两阶段**：① 端到端训练多视图主干（不过采样）；② 提取融合特征（式 S1），对融合特征做 SMOTE；③ 在平衡后的特征上训练全连接分类器 | "SMOTE balances these comprehensive features … a fully connected layer performs classification" |
| 损失 / 优化 | Lc1 + Lc2，Adam + 余弦学习率 | 第 ① 阶段相同；第 ③ 阶段只训练分类器 | Adam + 学习率调度 |
| 用途 | 对照评估（未上线，线上生产模型是随机森林 `rf-baseline-v1`） | 与论文对比的离线评估；也可以设为生产模型（实时流会重采样到 2 kHz，但 1 kHz 设备的数据里本来就没有 450–500 Hz 成分） | — |

```powershell
.venv\Scripts\python.exe scripts\train_all.py --mode paper-strict            # 自动构建 sim-sitting-strict-v1，训练、评估并做 8 组消融
.venv\Scripts\python.exe scripts\build_dataset.py --source real --manifest D:\emg\manifest.csv --mode paper-strict
```

严格模式的样本数是默认模式的 2 倍（左右通道拆开），而且多了第二阶段训练。CPU 上完整跑完（五折 + 最终训练 + 8 组消融）预计 2–3 小时。

**不运行**：2026-10 决定不再训练模型（没有真实数据，仿真数据上跑严格模式得不到有意义的对比）。严格模式的代码保留，但没有运行过，模型注册表里也没有 `paper-multiview-strict-v1`。以后拿到真实数据，再用上面第二条命令构建数据集并运行。

在严格模式下，以下几处仍然无法和论文完全一致，原因是论文没有给出细节：伪图像具体包含哪些特征、标签怎么定、Lc2 的具体接法、分类头里 "2-way FC 10" 的含义、"pitches" 的切分长度。这些都沿用默认模式的做法，并在第 2 节说明。

## 2. 伪图像构造

论文没有公开具体特征清单，这里按"三视图"原则补全如下：

- **V1 时域（6 个特征）**：PAPER_MODEL 信号（200 Hz 带通 → ICA 去伪迹 → 小波去噪，不做 z-score）的 log RMS、log MAV、log(WL/N)、ZC 率、SSC 率、log VAR；
- **V2 频域（10×10）**：
  - 第 1 行：低频通路 0.5–20 Hz 的 10 个对数功率谱箱，用来承载论文 Fig.5G 的 5–10 Hz PSA 疲劳标志；
  - 第 2–10 行：STANDARD 通路 20 Hz 至截止频率的 90 个对数功率谱箱，用来反映 MDF 下降引起的频谱压缩；
- **V3 小波（4 个特征）**：STANDARD 信号做 db4 分解，D1–D4 各层的对数相对能量。

所有视图用训练集的逐元素均值和标准差做标准化，统计量随模型一起保存（`*.scaler.npz`）。

伪图像的构造方式带有版本号 `FEATURE_VERSION`（当前为 `pseudo-image-v2-ica`），数据集和模型都会记录它：

- 构造方式变化后，仿真数据集会在训练时自动重建；
- 真实数据集会提示用户手动重建；
- 用旧版本特征训练的论文模型会拒绝加载，服务改用其他可用模型。

这样可以避免出现"训练用一种特征、推理用另一种特征"的隐性错误。

## 3. 数据：为什么使用仿真数据，以及如何如实标注

论文没有公开原始肌电数据，团队目前也还没有采集到真实受试者数据，因此训练集 `sim-sitting-v1` 由 `app/simulation/generator.py` 按论文中报告的现象生成：

- 16 名仿真受试者，每人模拟久坐 4000 s，采样率 1 kHz，**12 电极贴片（CH1–CH12）**；
- 空间模型：左右两侧各有一个肌肉源（左组 CH1–CH6、右组 CH7–CH12），每个电极按与肌腹的距离加权，并叠加电极局部活动，所以相邻电极相关但不完全相同；多峰疲劳模式以某个电极为中心按高斯分布向周围扩散；
- 受试者之间的差异：幅值 10–26 µV，频谱中心 85–125 Hz，疲劳累积起点 1400–1800 s，阈值时刻约为起点 + 1300–1700 s，左右不对称程度、肌腹位置各不相同；
- 疲劳对信号的影响：MDF 约下降 38%，幅值上升，5–10 Hz 多峰疲劳模式的时间占比按 Fig.5J 变化（约 6% → 15–16% → 12%），此外还有孤立单峰、50 Hz 工频干扰和偶发的体位运动伪迹；
- 标签规则：窗口中心时刻 ≥ 该受试者的疲劳累积起点时记为 FATIGUE，否则记为 NORMAL；
- 规模：每 8 s 取一个 2 s 窗口（带随机抖动），约 8000 个窗口（双通道旧版数据集为 8008 个，其中 NORMAL 3221、FATIGUE 4787；改为 12 通道后需要重新构建，特征版本 `pseudo-image-v3-12ch-ica`）。

**约束**：仿真数据上得到的指标只说明整条流程可以正确工作，**不代表论文的复现精度**。模型注册表、评估接口和前端都会显示 `dataSource: SIMULATED`。

### 3.1 接入真实数据

`build_from_recordings()` 与仿真数据走**同一套**分窗和特征代码，所以生成的数据集格式完全一致，三个模型都不需要改代码。

数据来源用一个清单 CSV 描述，每行一条录制：

| 列 | 说明 |
|---|---|
| `subject` | 必填，受试者编号；交叉验证按它分组 |
| `path` | 必填，录制文件或目录，相对路径以清单文件所在目录为基准 |
| `format` | 可选，CSV / NPY / NPZ / SESSION，不填时按扩展名或目录自动判断 |
| `samplingRate` | 采样率，会统一重采样到 1 kHz；SESSION 目录会从 `metadata.json` 读取 |
| `unit` | 可选，mV（默认）/ uV / V |
| `label` 或 `fatigueOnsetSecond` | 二选一：整条录制给一个标签，或给出疲劳开始时刻（窗口中心时刻 ≥ 该值记为 FATIGUE） |
| `startSecond` / `endSecond` | 可选，截取片段 |

支持的录制来源：
- CSV（含 LEFT、RIGHT 列）；
- NPY / NPZ；
- **本系统自己录下的 Session 目录**（`data/sessions/{id}/raw_LEFT.npy`、`raw_RIGHT.npy`、`metadata.json`）。也就是说，用 MyoGuard 硬件采集的数据可以直接拿来训练。

其他处理规则：
- 信号质量 SQI < 40 的窗口默认剔除，和线上风险计算用的是同一个门槛；
- 同一受试者的多条录制会合并为一个交叉验证分组；
- 至少需要 2 名受试者。

```powershell
.venv\Scripts\python.exe scripts\build_dataset.py --source real --manifest D:\emg\manifest.csv --version real-sitting-v1
.venv\Scripts\python.exe scripts\train_all.py --dataset real-sitting-v1
```

生成的数据集和模型会标记为 `dataSource: REAL`，前端和科研中心会自动显示为真实数据。

## 4. 结果

2026-10-21 在重建后的 12 通道仿真数据集 `sim-sitting-v1`（16 名仿真受试者、8008 个 2 s 窗口，NORMAL 3221 / FATIGUE 4787，特征版本 `pseudo-image-v3-12ch-ica`）上，按受试者分组五折（`StratifiedGroupKFold`）评估。三个模型用同一份数据、同一划分：

| 模型 | Accuracy | F1 | AUC | 线上状态 |
|---|---|---|---|---|
| rf-baseline-v1（手工特征 + 随机森林） | 0.761 | 0.802 | **0.847** | **生产模型** |
| simple-1dcnn-v1（MindSpore） | **0.766** | **0.806** | 0.827 | 已注册 |
| paper-multiview-v1（MindSpore，A2+B2+C2） | 0.753 | 0.783 | 0.838 | 已注册 |

各折准确率：多视图网络 0.62 / 0.81 / 0.68 / 0.84 / 0.81，随机森林 0.73 / 0.80 / 0.71 / 0.79 / 0.78。

**结论（如实）**：在仿真数据上，论文多视图网络没有优于随机森林和 1D CNN，三者差距在折间波动范围内，因此生产模型仍为随机森林。早停记录显示多视图网络在第 1–2 轮验证损失就最低，之后迅速上升，说明它很快记住了训练受试者的个体差异，跨受试者泛化不足。这与论文的设定不同：论文用的是真实受试者数据、普通分层 K 折（同一受试者的窗口可同时出现在训练和测试集），本项目的划分更严格。

可能的改进方向（尚未实施）：按个人基线做受试者内归一化；增大仿真受试者数量与个体差异；接入真实数据后重新评估。

消融实验（Table S2 的对应版本，8 种融合组合）2026-10-21 在 2 核 / 8 GB 机器上跑到第 5 组时进程被系统强制结束（退出码 137，疑似内存不足），`paper-multiview-v1.ablation.json` 未生成。已完成的 5 组在留出集上准确率为 68–73 %，真阴性率接近 100 %、真阳性率约 48–55 %，即模型偏向判为正常。需要在更大内存的机器上用 `python scripts/train_all.py --only paper-multiview` 重跑。

论文报告的参考值：五折平均准确率 88.73%，F1 94.57%；A2+B2+C2 组合的真阳性率 81.22%、真阴性率 95.00%。上表数字来自仿真数据，**不能**与论文数字直接比较，也不代表真实场景性能。

### 4.1 训练代码改动（2026-10-21）

| 改动 | 位置 | 说明 |
|---|---|---|
| 早停 | `app/training/trainer.py`：`train_cell(val=…, patience=5)`、`inner_split()` | 在每个训练折内部再按受试者划出约 20 % 作为验证集，保留验证损失最低的那一轮权重；外层测试折完全不参与。`cross_validate` 输出每折 `bestEpoch` 和 `suggestedEpochs`（中位数），`train_all.py` 用它作为全量训练轮数 |
| 滤波器系数缓存 | `app/preprocess/filters.py`：`_sos_band`、`_sos_low`、`_notch_coeffs` 加 `lru_cache` | 原先每个窗口每个通道都重新设计 Butterworth / 陷波器，约占特征提取耗时的 17 %；输出完全不变 |
| 数据集构建并行度 | `app/training/dataset.py`：`build()` | 进程数取 `min(workers, CPU 核数, 受试者数)`，避免小机器上开 12 个进程抢 CPU |
| 注册表可移植路径 | `app/training/trainer.py`：`_relative()`、`_portable()`；`scripts/train_all.py` | `model_registry.json` 只存文件名，按 `models_dir` 解析；修复了原来存 Windows 绝对路径的问题 |

数据集文件：12 通道版 `data/datasets/sim-sitting-v1/data.npz` 约 215 MB，超过 GitHub 单文件 100 MB 限制，**没有提交到仓库**（仓库里仍是旧的 2 通道版本，`train_all.py` 会检测到特征版本过期并自动重建）。重建命令：`python scripts/build_dataset.py --source sim`。

已知耗时：在 2 核 CPU 上重建数据集约 33 分钟（ICA 约占特征提取的一半以上，且 FastICA 常跑满 `ica_max_iter=400` 次迭代），多视图网络每轮约 40–50 秒。

## 5. 复现命令

```powershell
cd myoguard/backend-ai
.venv\Scripts\python.exe scripts\build_dataset.py --source sim      # 仿真数据集，约 1–2 分钟（train_all 缺少数据集时也会自动构建）
.venv\Scripts\python.exe scripts\train_all.py                       # 三个模型 + 消融实验；2 核 CPU 上约 1.5 小时（不含数据集重建）
.venv\Scripts\python.exe scripts\train_all.py --only paper-multiview --skip-ablation
```

## 6. 推理与可解释性

- `POST /internal/v1/predict`：输入 2 s 双通道窗口，返回标签、概率、伴随特征和信号质量；
- `returnExplainability=true` 时返回两类信息：
  - 遮挡显著性：把窗口分成 50 段，逐段替换为中值后观察疲劳概率的下降，作为"AI 关注区域"；
  - C2 融合中三个视图的权重（time / frequency / wavelet）；
- 前端把这些特征表述为"伴随异常指标"，不表述为模型的决策原因。
