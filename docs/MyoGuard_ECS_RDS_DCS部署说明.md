# MyoGuard ECS / RDS / DCS 部署说明

> 状态：**已部署**（2026-10-23），公网地址 `http://123.249.39.176`，记录见文末「实测记录」。
> 相关：[OBS 接入说明](./MyoGuard_OBS接入说明.md)、[华为云接入与新增开发计划 1.1](./MyoGuard_华为云接入与新增开发计划.md)。

## 1. 部署后是什么样

```text
浏览器 ──▶ ECS（Docker Compose）
            ├─ gateway      Nginx :80 / :443     统一入口：/ → 前端，/api/ 和 /ws/ → Java
            ├─ frontend     Next.js :3000        仅内部
            ├─ backend-java Spring Boot :8080 ─┬─▶ RDS for MySQL   业务数据
            │                                  ├─▶ DCS Redis       实时状态缓存
            │                                  └─▶ OBS             原始肌电（可选，见 OBS 接入说明）
            ├─ backend-ai   FastAPI :8000        仅内部
            └─ knowledge    FastAPI :8001        仅内部 ──▶ 华为云 MaaS / 盘古（可选）
```

- 对外只开放 Nginx 的 80（和启用 HTTPS 后的 443）。Java、AI、知识服务、前端都不对外。
- MySQL 和 Redis **不再起容器**，分别用 RDS 和 DCS。
- 部署文件：[`docker-compose.prod.yml`](../deploy/docker/docker-compose.prod.yml)、[`.env.prod.example`](../deploy/docker/.env.prod.example)、[`nginx/`](../deploy/docker/nginx/)、[`prod.sh`](../deploy/scripts/prod.sh)、[`frontend/Dockerfile`](../frontend/Dockerfile)。

## 2. 开始前先定两件事

### 2.1 区域
建议**华北-北京四**：和 OBS 桶同一区域，SWR 镜像加速器也支持。ECS、RDS、DCS 必须在同一个区域，并放在同一个 VPC 里，否则内网不通。

### 2.2 怎么对外访问

| 方式 | 做法 | 代价 |
|---|---|---|
| **A. 公网 IP + HTTP**（最快） | `http://<ECS 公网 IP>`，`PUBLIC_ORIGIN` 填这个地址 | 没有 HTTPS，浏览器会标「不安全」；不需要域名和备案 |
| B. 域名 + HTTPS | 买域名、申请证书，启用 `nginx/https.conf` | 在中国大陆区域，用域名对外提供网站需要 ICP 备案，备案通过前域名访问可能被拦截，通常要等较长时间（以华为云备案规则为准） |
| C. 中国香港等境外区域 | 同 B，但不需要 ICP 备案 | 需要在该区域重新建 OBS 桶；访问延迟更高 |

先走 **A** 把系统跑通；需要域名时再切 B 或 C（见第 6 节）。

## 3. 在控制台准备资源

> 控制台界面会更新，菜单名称以实际为准；下面加粗的参数才是关键。每一步结尾列出「要记下的值」，后面填 `.env.prod` 用。

### 3.1 网络（VPC 和安全组）
1. **VPC**：控制台 → 网络 → 虚拟私有云。已有可用的 VPC 就直接用；没有就创建：名称 `myoguard-vpc`，网段 `192.168.0.0/16`，子网 `myoguard-subnet`，网段 `192.168.0.0/24`。
2. **安全组**：创建 `myoguard-sg`（ECS、RDS、DCS 三者共用），入方向规则如下：

   | 协议 / 端口 | 源地址 | 用途 |
   |---|---|---|
   | TCP 22 | **你自己的公网 IP**（`x.x.x.x/32`） | SSH 登录。演示期间用 `0.0.0.0/0` 也能用，但不推荐 |
   | TCP 80 | `0.0.0.0/0` | 网页访问 |
   | TCP 443 | `0.0.0.0/0` | HTTPS（只在启用 HTTPS 时需要，可先加上） |
   | TCP 3306 | **安全组 `myoguard-sg` 自己** | ECS 访问 RDS |
   | TCP 6379 | **安全组 `myoguard-sg` 自己** | ECS 访问 DCS |

   出方向保持默认（全部允许）。**不要删除**默认出方向规则里「TCP 80 → 169.254.0.0/16」，云架构页靠它识别「运行在 ECS」。

要记下：VPC 名称、子网名称、安全组名称。

### 3.2 RDS for MySQL
控制台 → 数据库 → 云数据库 RDS → 购买数据库实例：

| 参数 | 选择 |
|---|---|
| 计费模式 | 按需计费（演示完可随时删除） |
| 区域 / 可用区 | 北京四 / 与 ECS 相同的可用区 |
| 数据库引擎 / 版本 | **MySQL 8.0**（项目按 8.0 开发和测试，不要选 5.7） |
| 实例类型 | 单机（演示足够，主备更贵） |
| 规格 | 最小的通用型即可（如 2 vCPU / 4 GB） |
| 存储 | 通用型 SSD 40 GB（最小值） |
| 时区 | 如果购买页有「时区」选项，选 UTC+08:00（北京时间）。数据库脚本里没有依赖数据库默认时间的字段，选 UTC 也不会出错 |
| 虚拟私有云 / 子网 / 安全组 | 3.1 里创建的 `myoguard-vpc`、子网、`myoguard-sg` |
| 数据库端口 | 3306 |
| 管理员密码 | 设一个强密码（这是 root 密码，不要填进 `.env.prod`） |
| 公网访问 | **不要绑定**弹性公网 IP，只走内网 |

实例创建好后（约几分钟），进入实例详情：
1. **创建数据库**：数据库管理 → 创建数据库，名称 **`myoguard`**，字符集 **utf8mb4**。
2. **创建账号**：账号管理 → 创建账号，用户名 `myoguard`，密码另设一个强密码，主机 IP 填 `%`；授权数据库 `myoguard`，权限选**读写**（程序启动时要建表，需要建表权限）。
3. 在「基本信息」里找**内网地址**（形如 `192.168.x.x`）和端口。如果同页有**内网域名**，优先用域名（云架构页会据此显示「已接入」）。

要记下：`MYSQL_HOST`（内网域名或内网 IP）、账号 `myoguard` 的密码。

### 3.3 DCS Redis
控制台 → 数据库 → 分布式缓存服务 DCS → 购买缓存实例：

| 参数 | 选择 |
|---|---|
| 计费模式 / 区域 / 可用区 | 按需计费 / 北京四 / 与 ECS 相同 |
| 缓存引擎 | Redis，版本 6.0（也可 5.0 / 7.0，项目都能用） |
| 实例类型 | **单机**（演示足够） |
| 规格 | 1 GB（项目只缓存实时状态，够用） |
| 虚拟私有云 / 子网 / 安全组 | 同 3.1 |
| 访问方式 | **密码访问**，设置一个强密码 |
| 公网访问 | 不开启 |

创建好后，在实例详情的连接信息里找**连接地址**（IP）和端口 6379，如果有域名也一并记下。

要记下：`REDIS_HOST`（域名或 IP）、Redis 密码。

### 3.4 ECS
控制台 → 计算 → 弹性云服务器 ECS → 购买：

| 参数 | 选择 |
|---|---|
| 计费模式 / 区域 / 可用区 | 按需计费 / 北京四 / 与 RDS、DCS 相同的可用区 |
| 规格 | **4 vCPU / 8 GiB 或以上**（AI 服务加 Java 加前端同机运行；2 核 4 G 会很吃力） |
| 镜像 | 公共镜像 **Ubuntu 22.04 server 64bit** |
| 系统盘 | 通用型 SSD / 高 IO，**80 GB 以上**（构建镜像占空间） |
| 网络 | 同一个 VPC 和子网，安全组选 `myoguard-sg` |
| 弹性公网 IP | **现在购买**，线路全动态 BGP，带宽按流量计费，5～10 Mbit/s |
| 登录方式 | 密钥对（创建并**下载 `.pem` 私钥，妥善保存**），或设置 root 密码 |

要记下：ECS 的**弹性公网 IP**。

## 4. 在 ECS 上部署

从你的电脑登录（PowerShell 即可，没有 `ssh` 时用控制台的「远程登录」）：

```powershell
ssh -i 私钥路径.pem root@<ECS公网IP>
```

**① 安装 Docker**（国内镜像源）：
```bash
curl -fsSL https://get.docker.com | bash -s docker --mirror Aliyun
docker --version && docker compose version
```

**② 配置 Docker 镜像加速**（北京四在 SWR 支持范围内；Docker Hub 在国内拉取很慢甚至失败）：
1. 在华为云控制台搜索「容器镜像服务 SWR」→ 左侧「镜像加速器」→ 复制「加速器地址」。
2. 在 ECS 上执行（把地址换成你复制的）：
```bash
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{ "registry-mirrors": ["https://你的加速器地址"] }
EOF
systemctl restart docker
docker info | grep -A1 "Registry Mirrors"
```
加速器只对常用开源镜像有效，不保证所有版本，拉取失败时重试几次（见第 8 节）。

**③ 获取代码**：
```bash
apt-get update && apt-get install -y git
git clone https://github.com/minyudin/Huawei-ict.git myoguard
cd myoguard
```
从大陆访问 GitHub 可能很慢或失败。替代办法：在你自己的电脑上进入项目目录，执行 `git archive -o myoguard.zip HEAD`，再 `scp -i 私钥.pem myoguard.zip root@<IP>:/root/`，在 ECS 上 `apt-get install -y unzip && unzip myoguard.zip -d myoguard`。

> 导引页的 HarmonyOS Sans SC 字体因版权没有入库。需要的话，把本机 `frontend/public/fonts/harmonyos-sans-*.otf` 用 `scp` 传到 ECS 的 `myoguard/frontend/public/fonts/`，**要在构建前传**；不传则导引页自动使用系统字体。

**④ 填写配置**：
```bash
cp deploy/docker/.env.prod.example deploy/docker/.env.prod
chmod 600 deploy/docker/.env.prod
openssl rand -hex 32            # 复制输出，作为 MYOGUARD_JWT_SECRET
nano deploy/docker/.env.prod    # 逐项填写，Ctrl+O 保存，Ctrl+X 退出
```
必填项（缺任何一项，启动时会直接提示是哪一项）：

| 变量 | 填什么 |
|---|---|
| `PUBLIC_ORIGIN` | `http://<ECS公网IP>`，带 `http://`，末尾不要斜杠。**必须和浏览器地址栏完全一致**，否则登录会报 `Invalid CORS request` |
| `MYSQL_HOST` / `MYSQL_USERNAME` / `MYSQL_PASSWORD` | 3.2 记下的内网域名或 IP、`myoguard`、该账号的密码 |
| `REDIS_HOST` / `REDIS_PASSWORD` | 3.3 记下的地址和密码 |
| `MYOGUARD_JWT_SECRET` | 上面 `openssl` 生成的值 |
| `MYOGUARD_SEED_ADMIN_PASSWORD` | 管理员初始密码（强密码）。只在管理员账号**首次创建**时生效，之后在个人页修改 |
| `OBS_*`、`MYOGUARD_STORAGE_TYPE` | 用 OBS 时填（见 OBS 接入说明）；暂时不用就把 `MYOGUARD_STORAGE_TYPE` 改成 `LOCAL_FILE` |
| `LLM_API_KEY` | 有盘古 Key 就填，没有则 AI 报告回退到本地模板 |

**⑤ 启动**：
```bash
bash deploy/scripts/prod.sh up -d --build
```
第一次要构建 5 个镜像，约 15～30 分钟（下载 Python / Maven / npm 依赖）。看进度：
```bash
bash deploy/scripts/prod.sh logs -f backend-java     # 看到 "Started ... in ... seconds" 即启动完成
bash deploy/scripts/prod.sh ps                       # 5 个服务都是 Up
```
Java 第一次启动会在 RDS 里自动建表并写入演示账号，需要一两分钟。

## 5. 验证清单

| # | 检查 | 期望 |
|---|---|---|
| 1 | `bash deploy/scripts/prod.sh ps` | gateway、frontend、backend-java、backend-ai、knowledge 都是 Up |
| 2 | `curl -s http://localhost/api/v1/system/health` | `java`、`mysql`、`redis`、`pythonAi`、`knowledge` 全部 `UP` |
| 3 | 浏览器打开 `http://<ECS公网IP>` | 出现导引页；登录页只有「用户」「研究员」两张演示卡片（没有管理员） |
| 4 | 用 `demo` / `demo123` 登录，点「开始监测」→ 仿真 | 进入实时页，波形和风险分在变化（说明 WebSocket、AI、Redis 都通了） |
| 5 | 用 `admin` 和 `.env.prod` 里设的密码登录，打开「云架构与运维」 | **Nginx 显示「运行在 ECS · 可用区」**；RDS、DCS 显示「已接入」；配了 OBS 则 OBS 也是「已接入」 |
| 6 | `bash deploy/scripts/prod.sh restart backend-java` 后刷新 | 历史会话还在（数据在 RDS，不在容器里） |
| 7 | 结束一次会话后，在 OBS 控制台看桶 | `sessions/<会话ID>/` 下出现通道文件（配了 OBS 时） |

## 6. 启用 HTTPS 和域名（可选）

1. 准备域名并解析到 ECS 的公网 IP。**中国大陆区域需要先完成 ICP 备案**。
2. 获得证书（华为云 SSL 证书服务，或 Let's Encrypt），得到 `fullchain.pem`（证书链）和 `privkey.pem`（私钥），放到 ECS 的 `deploy/docker/certs/`（该目录已被 `.gitignore` 排除，私钥不会入库）。
3. 修改 `.env.prod`：`NGINX_SITE=./nginx/https.conf`，`PUBLIC_ORIGIN=https://你的域名`。
4. `bash deploy/scripts/prod.sh up -d`（配置变了会自动重建 gateway 和 backend-java）。
5. 在安全组里确认 443 已放行。HTTP 请求会自动跳转到 HTTPS，WebSocket 自动使用 `wss://`。

## 7. 上线前的安全检查

- [ ] `.env.prod` 里没有默认密码；`chmod 600 deploy/docker/.env.prod`
- [ ] 安全组：22 端口限制为自己的 IP（或用完关闭）；RDS 和 DCS 没有绑定公网 IP
- [ ] 管理员密码是强密码；登录页**没有**管理员一键登录卡片（`NEXT_PUBLIC_DEMO_ACCOUNTS=user,researcher`）
- [ ] `MYOGUARD_JWT_SECRET` 是新生成的随机值
- [ ] OBS 桶保持私有；密钥只在 `.env.prod`
- [ ] 登录页允许任何人「Create account」注册。公开演示前想一想是否接受，不接受的话告诉我，我来加一个开关
- [ ] 演示结束后到控制台释放 ECS、RDS、DCS 和弹性公网 IP，避免继续计费

## 8. 排错

| 现象 | 可能原因 | 处理 |
|---|---|---|
| `up` 时报 `required variable … is missing a value` | `.env.prod` 漏填了那一项 | 按提示补上 |
| Docker 拉镜像超时或失败 | Docker Hub 访问不稳 | 确认 `docker info` 里有 Registry Mirrors；多重试几次；仍失败可把该镜像同步到 SWR 私有仓库，或改用中国香港区域 |
| `npm ci` 或 `pip install` 很慢 | 访问境外源慢 | 在 `.env.prod` 打开 `NPM_REGISTRY`，选用国内镜像 |
| backend-java 反复重启，日志有 `Communications link failure` 或 `Connection timed out` | 连不上 RDS：地址错、不在同一 VPC、安全组没放行 3306 | `nc -zv <MYSQL_HOST> 3306` 测试；检查 3.1 的安全组规则 |
| 日志有 `Access denied for user` | 账号或密码错，或账号没有授权 `myoguard` 库 | 在 RDS 控制台重置密码并确认授权 |
| 日志有 `Unknown database 'myoguard'` | 第 3.2 步没创建数据库 | 创建后 `restart backend-java` |
| 日志有 Redis 的 `NOAUTH`、`WRONGPASS` 或超时 | Redis 密码错，或安全组没放行 6379 | 核对密码；`nc -zv <REDIS_HOST> 6379` |
| 登录提示 `Invalid CORS request` | `PUBLIC_ORIGIN` 和浏览器地址栏不一致（协议、IP、端口） | 修改后 `up -d` |
| 浏览器打开是 502 | Java 还在启动（需要 1～2 分钟） | 看 `logs backend-java` |
| 实时页没有波形，控制台提示 WebSocket 失败 | `PUBLIC_ORIGIN` 不对，或自己改过 Nginx 没转发 `/ws/` | 恢复仓库里的 `nginx/` 配置 |
| 云架构页 Nginx 仍显示「开发机」 | 访问不到 `169.254.169.254`（出方向规则被删），或不在 ECS 上 | 恢复默认出方向规则；在 ECS 上 `curl http://169.254.169.254/openstack/latest/meta_data.json` |
| 磁盘满 | 镜像和构建缓存占空间 | `docker system prune -af`（会删除未使用的镜像） |

## 9. 费用与收尾

ECS、RDS、DCS、弹性公网 IP（按流量）都在运行期间计费；OBS 按存储量和流量计费。价格以华为云价格计算器为准，本文不列具体数字。比赛结束或不用时，在各自控制台**释放**资源，只关机不一定停止计费，请以控制台提示为准。

## 实测记录（部署后填写）

| 日期 | 做了什么 | 结果 | 备注 |
|---|---|---|---|
| 2026-10-22 | 资源：RDS MySQL 8.0.43 单机（内网 `192.168.0.207`）、DCS Redis 6.0 单机、ECS FlexusX 2 核 2 GB Ubuntu 22.04（公网 `123.249.39.176`），都在北京四同一 VPC，用默认安全组 | 通 | 默认安全组的规则源地址是 `default`（只允许组内互访），**22 和 80 要改成 `0.0.0.0/0`** 外网才能访问 |
| 2026-10-22 | ECS 初始化：8 GB 交换空间；Docker 29.8（华为云 docker-ce 镜像源，阿里云源当时正在同步、安装失败）；SWR 镜像加速器 | 通 | 2 GB 内存不加交换空间无法构建 |
| 2026-10-22 | RDS：建库 `myoguard`（utf8mb4）、建账号 `myoguard` 并授权 | 通 | 账号之前没有建成 |
| 2026-10-23 | 上传本机代码包，`prod.sh up -d --build`；pip / npm / Maven 都走华为云镜像 | 5 个容器全部运行，约 25 分钟 | 最慢的是 AI 镜像里访问 Debian 官方源的 `apt-get update` |
| 2026-10-23 | 外网验证 | 导引页、登录 200；`/system/health` 全部 UP；`ecsZone=cn-north-4a`，RDS、DCS、OBS、盘古、IoTDA、AgentArts 工具接口都已启用 | — |
