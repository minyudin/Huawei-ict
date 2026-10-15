# MyoGuard 本地开发环境与联调文档

> 目标：为 MyoGuard 提供简单、稳定、可重复的本地开发环境。
> 原则：**数据库与缓存使用本机原生服务（Docker 为可选替代），业务服务本地运行；Python AI 模块保持可扩展。**
> 统一口径见《MyoGuard_文档统一基线.md》。

---

# 1. 本地开发总体结构

```text
┌──────────────────────────────────────────────────────┐
│ Windows 本机                                          │
│                                                      │
│  Next.js Frontend            localhost:3000          │
│          │  HTTP /api/v1/*  +  WS /ws/session/{id}   │
│          ▼                                           │
│  Spring Boot backend-java    localhost:8080          │
│          ├──► MySQL 8.0.42（原生）    127.0.0.1:3307  │
│          ├──► Redis 8.0.2（原生）     127.0.0.1:6379  │
│          ├──► backend-ai  FastAPI    127.0.0.1:8000  │
│          │        └─ MindSpore 多视图网络 / 信号处理   │
│          └──► knowledge-service      127.0.0.1:8001  │
│                   └─ BM25 RAG + 华为云 LLM（可选）     │
│                                                      │
│  simulator ──HTTP /api/v1/emg/chunks──► backend-java  │
└──────────────────────────────────────────────────────┘
```

核心原则：

- 前端只调用 Java；
- Java 是唯一业务入口，负责 MySQL、Redis、WebSocket、风险规则；
- Python AI 与知识服务只监听 127.0.0.1，只由 Java 调用；
- 模型替换只影响 backend-ai，不影响 Java 接口。

---

# 2. 项目目录

```text
myoguard/
├── backend-java/          # Spring Boot 3.2 + MyBatis-Plus
├── backend-ai/            # FastAPI + MindSpore（.venv 位于此目录）
├── knowledge-service/     # 轻量 RAG / LLM 服务
├── frontend/              # Next.js 14
├── simulator/             # 设备模拟器、文件回放上传
├── data/
│   ├── sessions/{sessionId}/   # raw_LEFT.npy / raw_RIGHT.npy / metadata.json
│   ├── models/                 # *.ckpt / *.pkl / model_registry.json
│   └── datasets/               # 仿真 / 真实数据集
├── deploy/
│   ├── nginx/myoguard.conf
│   ├── docker/docker-compose.yml   # 可选
│   └── scripts/                    # 一键启动 / 停止脚本
└── docs/
```

---

# 3. 本机数据库与缓存（实际配置）

## 3.1 MySQL

| 项 | 值 |
|---|---|
| 版本 | MySQL 8.0.42（`C:\Program Files\MySQL\MySQL Server 8.0`） |
| 配置 | `C:\Users\lenovo\MyoGuardLocal\mysql\my.ini`（副本：`local_services/mysql/my.ini`） |
| 地址 | `127.0.0.1:3307` |
| 数据库 | `myoguard`（utf8mb4 / utf8mb4_0900_ai_ci） |
| 账号 | `myoguard` / `123456`（root 密码同为 `123456`，仅限本地开发） |

脚本：

- `local_services/mysql/setup_mysql_dev.bat`：首次初始化并启动；
- `local_services/mysql/reset_mysql_dev.bat`：清空并重建（**会删除数据**）；
- `local_services/mysql/diagnose_mysql_dev.bat`：连接诊断。

表结构由 `backend-java/src/main/resources/db/schema.sql` 在 Java 启动时自动执行（`CREATE TABLE IF NOT EXISTS`）。

PowerShell 中连接时请使用长参数，避免 `-h127.0.0.1` 被错误解析：

```powershell
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" --protocol=TCP --host=127.0.0.1 --port=3307 --user=myoguard --password=123456 --database=myoguard
```

## 3.2 Redis

| 项 | 值 |
|---|---|
| 版本 | Redis 8.0.2（`D:\code\Redis-8.0.2-Windows-x64-msys2-with-Service`） |
| 地址 | `127.0.0.1:6379`，database 0 |
| 密码 | `123456`（`redis.conf` 中的 `requirepass`） |

```powershell
& "D:\code\Redis-8.0.2-Windows-x64-msys2-with-Service\redis-cli.exe" -a 123456 ping
```

Key 规范（只存在于 Java 基础设施层）：

```text
myoguard:device:{deviceId}:status
myoguard:session:{sessionId}:state
myoguard:session:{sessionId}:buffer:{channel}
myoguard:session:{sessionId}:latest-ai
myoguard:session:{sessionId}:latest-risk
myoguard:session:{sessionId}:latest-sqi
myoguard:replay:{replayId}:state
```

## 3.3 Docker（可选）

没有本机数据库的成员可以使用 `deploy/docker/docker-compose.yml`。它启动的 MySQL 和 Redis 与上表**端口、账号、密码一致**（宿主机 3307→3306，6379 带密码），因此 Java 配置无需修改。

---

# 4. Java 后端（backend-java）

- Java 17 语言级别（本机 JDK 21 运行），Spring Boot 3.2.5，MyBatis-Plus 3.5.6，Spring Data Redis，Spring WebSocket，JJWT。
- 配置文件：`application.yml` + `application-local.yml` + `application-prod.yml`。

```yaml
spring:
  datasource:
    url: jdbc:mysql://127.0.0.1:3307/myoguard?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai
    username: myoguard
    password: 123456
  data:
    redis:
      host: 127.0.0.1
      port: 6379
      password: 123456
myoguard:
  ai.base-url: http://127.0.0.1:8000/internal/v1
  knowledge.provider: local         # local | maxkb
  knowledge.base-url: http://127.0.0.1:8001/internal/v1
  storage.type: LOCAL_FILE          # LOCAL_FILE | OBS
  storage.root: ../data/sessions
```

启动：

```powershell
cd myoguard/backend-java
mvn spring-boot:run -Dspring-boot.run.profiles=local
```

---

# 5. Python AI 服务（backend-ai）

```text
backend-ai/
├── app/
│   ├── api/            # FastAPI 路由（/internal/v1/*）
│   ├── schemas/        # Pydantic 契约
│   ├── preprocess/     # 三条滤波通路、小波去噪、分窗
│   ├── features/       # 时域 / 频域 / 小波 / 多峰 / 双侧 / 伪图像
│   ├── quality/        # 信号质量 SQI
│   ├── models/         # paper_multiview.py / simple_1dcnn.py / rf_baseline.py
│   ├── inference/      # ModelAdapter、模型注册、推理服务
│   ├── training/       # 仿真数据集、SMOTE、五折交叉验证、消融实验
│   └── config.py
├── scripts/            # train_all.py 等
├── requirements.txt
└── main.py
```

```powershell
cd myoguard/backend-ai
.venv\Scripts\python.exe scripts\train_all.py      # 生成仿真数据集并训练三个模型
.venv\Scripts\python.exe main.py                   # 127.0.0.1:8000
```

健康检查：`GET http://127.0.0.1:8000/internal/v1/health`

---

# 6. 知识服务（knowledge-service）

```powershell
cd myoguard/knowledge-service
..\backend-ai\.venv\Scripts\python.exe main.py     # 127.0.0.1:8001
```

`.env` 中可配置 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`（OpenAI 兼容格式，可接华为云 MaaS）。未配置时退化为检索式回答。

---

# 7. 前端（frontend）

```powershell
cd myoguard/frontend
npm install
npm run dev        # http://localhost:3000
```

`.env.local`：

```text
NEXT_PUBLIC_API_BASE=http://localhost:8080/api/v1
NEXT_PUBLIC_WS_BASE=ws://localhost:8080/ws
```

前端禁止直接访问 8000、8001、3307、6379。

---

# 8. Java ↔ Python 接口

以《MyoGuard_完整接口文档_v1.md》第 23 章为准，例如：

```http
GET  /internal/v1/health
POST /internal/v1/predict
POST /internal/v1/features
POST /internal/v1/preprocess
GET  /internal/v1/models/current
POST /internal/v1/models/load
POST /internal/v1/evaluate
```

旧文档中的 `/health`、`/api/v1/emg/analyze` 以及 snake_case 示例已经废弃。

---

# 9. 端口约定

| 服务 | 端口 |
|---|---:|
| Next.js | 3000 |
| Spring Boot | 8080 |
| Python AI | 8000 |
| Knowledge Service | 8001 |
| MySQL（原生） | 3307 |
| Redis（原生） | 6379 |

---

# 10. 启动顺序

1. 确认 MySQL 3307 和 Redis 6379 已运行（`netstat -ano | findstr "3307 6379"`）；
2. 启动 backend-ai（8000）；
3. 启动 knowledge-service（8001）；
4. 启动 backend-java（8080）；
5. 启动 frontend（3000）；
6. 可选：运行 `simulator`，向某个 Session 推送仿真 EMG。

也可以直接执行 `myoguard/deploy/scripts/start-all.ps1` 一键启动。

---

# 11. 联调验收（全链路）

1. Java `/api/v1/system/health` 中 mysql、redis、pythonAi、knowledge 均为 UP；
2. 注册 / 登录获得 JWT；
3. 注册设备并获得 `deviceSecret`；
4. 创建并启动 Session，simulator 上传 chunk；
5. WebSocket 收到 EMG_FRAME、AI_RESULT、FEATURE_UPDATE、RISK_UPDATE、SIGNAL_QUALITY；
6. 风险连续偏高时收到 ALERT，并自动生成干预建议；
7. 结束 Session 后可以查看报告、疲劳时间线、回放；
8. 科研中心可以查看评估结果；模型中心可以切换生产模型；
9. 知识助手可以回答，并附带引用来源。

---

# 12. 本地与华为云映射

```text
本机 MySQL 3307   → Huawei Cloud RDS for MySQL
本机 Redis 6379   → Huawei Cloud DCS Redis
backend-java      → ECS
backend-ai        → ECS（后续可迁移 ModelArts 在线服务）
knowledge-service → ECS（或替换为 MaxKB）
frontend          → ECS（Nginx 反向代理）
data/sessions     → OBS（ObsSignalStorage）
```

切换只改配置，不改业务代码。
