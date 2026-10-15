# MyoGuard

**基于柔性肌电感知与深度学习的腰部神经肌肉疲劳早期监测与智能干预系统**（华为 ICT 创新赛）

以 InfoMat 2025 论文的发现为科研基础：久坐过程中，腰肌会出现微弱的多峰肌电变化，同时 5–10 Hz 能量上升、MDF 下降。系统围绕这一发现形成"感知 → 识别 → 风险 → 预警 → 干预 → 复测"的闭环。

> 本系统用于肌电疲劳监测与健康管理辅助，不作为临床诊断依据。

## 架构

```text
EMG 设备 / simulator / 虚拟设备
        │ HTTP /api/v1/emg/chunks（X-Device-Secret）
        ▼
backend-java  Spring Boot :8080 ── MySQL :3307 / Redis :6379
        │  ├─ HTTP ─► backend-ai        FastAPI + MindSpore :8000（论文多视图网络）
        │  └─ HTTP ─► knowledge-service BM25 RAG + 华为云 LLM :8001
        ▼ REST /api/v1 + WebSocket /ws/session/{id}
frontend  Next.js 14 :3000（11 个中心 + 回放 + 设备 / 档案 / 云架构）
```

| 目录 | 说明 |
|---|---|
| [backend-java](backend-java/) | 业务中枢：用户、设备、Session、实时链路、风险引擎、基线、干预、报告、回放、科研、模型中心、知识代理 |
| [backend-ai](backend-ai/) | 信号处理、特征、SQI、仿真器、论文网络复现、训练 / 评估 / 推理 |
| [knowledge-service](knowledge-service/) | 肌电知识助手（RAG）与 AI 报告 |
| [frontend](frontend/) | 可视化平台 |
| [simulator](simulator/) | 设备模拟器 |
| [deploy](deploy/) | 一键启动 / 停止脚本、Nginx、可选的 docker-compose |
| [docs](docs/) | 论文复现说明等 |

工作区根目录下的 `MyoGuard_*.md` 是方案与契约文档，其中《MyoGuard_文档统一基线.md》为最高口径。

## 快速开始（Windows）

```powershell
powershell -ExecutionPolicy Bypass -File myoguard\deploy\scripts\start-all.ps1
# 打开 http://localhost:3000，演示账号 demo/demo123（另有 researcher/research123、admin/admin123）
powershell -ExecutionPolicy Bypass -File myoguard\deploy\scripts\stop-all.ps1
```

首次运行时，如果还没有模型，脚本会自动训练（CPU 约 70 分钟）。
