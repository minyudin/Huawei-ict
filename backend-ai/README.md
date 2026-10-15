# backend-ai — MyoGuard 算法引擎（FastAPI + MindSpore）

只监听 `127.0.0.1:8000`，只由 Java 调用，接口前缀为 `/internal/v1`（接口文档第 23 章）。

## 运行

```powershell
cd myoguard/backend-ai
py -3.12 -m venv .venv; .venv\Scripts\pip install -r requirements.txt   # 首次
.venv\Scripts\python.exe scripts\build_dataset.py                        # 生成仿真数据集 sim-sitting-v1
.venv\Scripts\python.exe scripts\train_all.py                            # 训练 / 评估 / 消融，并写入模型注册表
.venv\Scripts\python.exe main.py                                         # 启动服务
```

接口文档（Swagger）：http://127.0.0.1:8000/internal/v1/docs

## 模块

| 目录 | 职责 |
|---|---|
| `app/preprocess` | STANDARD / PAPER_MODEL / LOW_FREQ 三条滤波通路，小波去噪，分窗 |
| `app/features` | 时域 / 频域 / 小波 / 多峰 / 双侧特征，论文三视图伪图像 |
| `app/quality` | Signal Quality Guardian（SQI） |
| `app/simulation` | 按论文现象构造的久坐 sEMG 仿真器（虚拟设备 + 训练集） |
| `app/models` | `PaperMultiViewNet`（论文复现）、`Simple1DCNN`（MindSpore） |
| `app/inference` | `ModelAdapter` 抽象、生产模型切换、预测、遮挡显著性 |
| `app/training` | 数据集、SMOTE、按受试者分组五折、8 种融合消融、导出模型 |
| `app/api` | FastAPI 路由 |

模型产物统一放在 `myoguard/data/models/`：`*.ckpt` / `*.pkl`、`*.scaler.npz`、`*.evaluation.json`、`*.ablation.json`、`model_registry.json`。

复现细节见 [`../docs/paper-reproduction.md`](../docs/paper-reproduction.md)。
