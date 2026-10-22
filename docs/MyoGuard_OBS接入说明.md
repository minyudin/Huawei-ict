# MyoGuard OBS 对象存储接入说明

> 状态：**已接入**（2026-10-22 本机实测通过，桶 `huawei-ict-dmy`，华北-北京四）。部署到 ECS 时把同样的 4 项写进 `.env.prod` 即可。
>
> 实测记录（按第 5 节）：
> 1. 启动日志：`ObsSignalStorage: bucket=huawei-ict-dmy endpoint=https://obs.cn-north-4.myhuaweicloud.com …`、`OBS bucket 'huawei-ict-dmy' is reachable`；
> 2. 仿真会话 `2113253482033463297`（12 通道、30 250 个采样点）结束后：`12 channel(s) uploaded to obs://huawei-ict-dmy/sessions/2113253482033463297 in 840 ms, local copy released`，本地缓冲目录已删除；
> 3. 本地没有副本的情况下：`emg/metadata` 返回 12 个 `obs://` 文件、`emg/segment` 读出 2 秒波形、`export/raw.csv` 导出 302 行数据，说明读取走的是 OBS；
> 4. `/system/info`：`storageType=OBS`、`storageHealth=OK`，云架构页 OBS 节点显示「已接入」。
> 实现：`backend-java/.../integration/storage/ObsSignalStorage.java`（逻辑）、`ObsObjectStore.java`（唯一接触 SDK 的类）、`ObjectStore.java`（接口）。SDK：`com.huaweicloud:esdk-obs-java-bundle:3.26.9`（依赖已打包重命名，不会和 Spring Boot 冲突）。

## 1. 它做什么

原始肌电（每个通道一个 NPY 文件）改存华为云 OBS，回放、CSV / 原始数据导出、频谱图都从 OBS 读取。

桶里的对象布局：

```text
sessions/<会话ID>/raw_CH1.npy … raw_CH12.npy     每个通道一个 float32 NPY 文件
sessions/<会话ID>/metadata.json                 采样率、通道、样本数、各文件的 obs:// 路径
```

## 2. 工作方式

对象存储不能高效追加，而调用方写入、读取都很频繁（回放每秒读几十次），所以分三段：

| 阶段 | 做法 |
|---|---|
| 会话进行中 | 数据先写**本地缓冲目录**（`OBS_STAGING_ROOT`，默认 `data/obs-staging`），写入不等网络 |
| 会话结束 | **后台线程**把 NPY 和 `metadata.json` 上传到桶，上传成功后删除本地缓冲。「结束」按钮不会等上传 |
| 读取已结束的会话 | 对 OBS 做范围请求（ranged GET），经过内存块缓存（256 KiB 一块，默认 64 MB，`OBS_CACHE_MB`） |

可靠性：
- **上传失败不丢数据**：本地缓冲保留，继续提供读取；启动时和每 5 分钟自动重试。
- **启动时必须配齐 4 项**（`OBS_ENDPOINT`、`OBS_BUCKET`、`OBS_ACCESS_KEY`、`OBS_SECRET_KEY`），缺任何一项都会直接报错并说明缺哪项，不会悄悄不存数据。
- **切换前录的旧会话**仍从原来的 `data/sessions/` 只读读取，不会因为切到 OBS 而无法回放。
- 会话**进行中**的数据只在本地缓冲里，所以 docker 部署时缓冲目录挂了独立的卷（`obs_staging`），容器重建不丢进行中的会话。

## 3. 在华为云控制台准备

> 先决定区域。建议和以后的 ECS 选同一个区域（同区域内网访问免流量费）。下面以「华北-北京四」为例。

1. **创建桶**：控制台 → 服务列表 → 存储 → 对象存储服务 OBS → 创建桶。
   - 区域：华北-北京四（或你的 ECS 所在区域）
   - 桶名称：全局唯一，只能用小写字母、数字、`-`、`.`，例如 `myoguard-emg-<你的缩写>`
   - 数据冗余存储策略：演示用「单 AZ」即可
   - 存储类别：**标准存储**
   - 桶策略：**私有**（不要选公共读写，肌电属于健康数据）
   - 其余保持默认
2. **记下 Endpoint**：进入桶 → 概览，「基本信息」里有 Endpoint（形如 `obs.cn-north-4.myhuaweicloud.com`）。**以这里显示的为准**，Endpoint 的区域必须和桶的区域一致。
3. **创建访问密钥（AK/SK）**：控制台右上角账号名 → 我的凭证 → 访问密钥 → 新增访问密钥 → 下载 `credentials.csv`。**AK/SK 只显示一次，请保存好，不要发到聊天里、不要提交到仓库。**
   - 更安全的做法：在 IAM 里新建一个只用于程序访问的子用户，授予 OBS 相关权限（如 `OBS OperateAccess`，找不到时演示环境可用 `OBS Administrator`），再为这个子用户创建访问密钥。
4. （可选）在桶里设置生命周期规则，例如 N 天后转低频访问，节省费用。

## 4. 配置

把下面几项写进 `deploy/docker/.env`（从 [`.env.example`](../deploy/docker/.env.example) 复制；`.env` 已被 `.gitignore` 排除，不会入库）：

| 变量 | 说明 |
|---|---|
| `MYOGUARD_STORAGE_TYPE` | `OBS`（默认 `LOCAL_FILE`，存本地） |
| `OBS_ENDPOINT` | 例如 `https://obs.cn-north-4.myhuaweicloud.com`（不写 `https://` 会自动补上） |
| `OBS_BUCKET` | 桶名称 |
| `OBS_ACCESS_KEY` / `OBS_SECRET_KEY` | 访问密钥 |
| `OBS_STAGING_ROOT` | 本地缓冲目录，默认 `data/obs-staging`（docker 里是 `/data/obs-staging`） |
| `OBS_CACHE_MB` | 读取缓存大小，默认 64 |

启动：
- 本机：`deploy/scripts/start-all.ps1` 会先读取 `deploy/docker/.env`，再启动各服务。
- docker：`docker compose -f deploy/docker/docker-compose.backend.yml up -d --build`，compose 会读取同一个 `.env`。
- 手动启动 Java 时，需要先把上面的变量设成环境变量，再 `java -jar target/myoguard-backend.jar --spring.profiles.active=local`。

## 5. 验证

按顺序检查，每一步都对应一个明确的现象：

1. **启动日志**（`logs/backend-java.out.log`）出现两行：
   - `ObsSignalStorage: bucket=… endpoint=… staging=…`
   - `OBS bucket '…' is reachable`（连不上会显示 `OBS check failed — HTTP … 错误码`，见第 6 节）
2. **云架构页**（`/cloud`）：OBS 节点从「本地替代 · 本地文件」变成「已接入」。这个状态来自一次真实的桶检查，不是只看配置。
3. **跑一次会话**：开始仿真监测 → 结束会话。日志出现 `session …: 12 channel(s) uploaded to obs://… in … ms, local copy released`。
4. **控制台看对象**：桶 → 对象 → `sessions/<会话ID>/` 下有 `raw_CH1.npy … raw_CH12.npy` 和 `metadata.json`。
5. **从 OBS 读取**：这次会话的「回放」能正常播放，「报告 / 分析」里的频谱图能画出来，导出 CSV 正常。此时本地的 `data/obs-staging/<会话ID>` 目录已被删除，说明读的是 OBS。

## 6. 排错

| 日志里的现象 | 原因 | 处理 |
|---|---|---|
| 启动即报 `myoguard.storage.type=OBS needs …` | 缺少 Endpoint / 桶 / AK / SK 中的某项 | 补全 `.env` |
| `HTTP 403 AccessDenied` / `InvalidAccessKeyId` | AK 填错，或这个用户没有 OBS 权限 | 重新核对 AK；检查 IAM 授权 |
| `HTTP 403 SignatureDoesNotMatch` | SK 填错（常见：复制时带了空格或换行） | 重新复制 SK |
| `HTTP 301 PermanentRedirect` | Endpoint 的区域和桶的区域不一致 | 到桶概览页复制正确的 Endpoint |
| `HTTP 404 NoSuchBucket` / `bucket '…' not found` | 桶名拼错，或桶在另一个账号 / 区域 | 核对桶名与区域 |
| `RequestTimeTooSkewed` | 本机时间和标准时间相差超过 15 分钟 | 校准系统时间 |
| 连接超时 / `UnknownHostException` | 网络或 DNS 不通（SDK 用 `<桶名>.<Endpoint>` 这种域名） | 检查网络，确认能解析桶的域名 |
| `upload to OBS failed … the data stays in …` | 某次上传失败 | 不用处理，会自动重试；数据仍在本地缓冲 |

## 7. 注意事项

- **费用**：标准存储按容量计费，从公网下载按流量计费。一小时、12 通道、1 kHz 的会话约 170 MB。演示用量很小，但仍请在价格计算器里确认当前单价。
- **密钥**：只放 `deploy/docker/.env` 或环境变量，不写进代码、不提交、不发到聊天里。如果密钥泄露，立刻在控制台停用并重建。
- **删除会话**：目前平台只做软删除，对象不会从桶里删除。
- **数据合规**：肌电是健康数据，桶保持私有；对外演示时用仿真数据。
