---
name: suanli
description: >-
  共绩算力（suanli.cn / openapi.suanli.cn）Open API 全平台管理。当用户需要管理弹性服务部署（Deployment）、
  Job 批处理与任务队列、镜像预热、集群存储（NAS/SFTP/S3互传）、对象存储加速（JuiceFS）、
  裸金属（单机/组网/订单/续费）或查询算力云账单费用时触发；覆盖云端 GPU 推理部署、抢占式批处理、
  跨云数据同步与集群缓存场景。不用于本地前端代码编写、图表绘制或 Git 操作。
---

# 共绩算力 Open API

本地仅维护业务规则、安全护栏与统一调用脚本；接口定义一律实时以官方 `llms.txt` 为准：
<https://s.apifox.cn/6aa360d3-d8f2-471e-b841-3a35c33a7b7c/llms.txt>

## 1. 标准执行工作流（按序执行）

1. **按需读规则**：查第 5 节路由表，按需读取本次及关联解阻步骤涉及的 `references/*.md`（不预读无关参考）。
2. **落盘查文档**：先将 `llms.txt` 下载到可写临时文件再按分组过滤；定位后**仅单拉本次要调的单页 `.md` 到临时文件（只拉一次，禁整组批量拉）**，完整核对参数 Schema，严禁靠局部切片或记忆编造字段。
3. **核对凭证与换算**：检查环境变量、`cwd/.env` 与 `<skill目录>/.env`（若未配置且同级存在旧版 `suanli-*/.env` 有效密钥，[`scripts/call.mjs`](scripts/call.mjs) 会自动迁移至 `<skill目录>/.env`；若同级仍残留 `suanli-deployment` 等旧版 v1 目录，顺带提示用户卸载清理防冲突）；若仍缺凭证，**主动从 [`.env.example`](.env.example) 复制创建 `<skill目录>/.env`（已存在则保留原内容），把 `.env` 路径、获取入口（右上角头像 → **API 密钥**，<https://console.suanli.cn/settings/key>）及待填变量名发给用户**，让其填入保存后继续（勿在对话明文收发密钥、勿提交 `.env`）；就绪后完成换算与校验。
4. **🔴 STOP 检查点**：凡不可逆、直接扣费或整体覆盖操作——删除（任务/卷/配置/队列/节点）、停止任务/队列、释放存储、清缓存、关 SFTP、裸金属下单/续费、整体覆盖更新——**执行前必列核对摘要并获明确确认**；「停止」有歧义时先澄清。
5. **脚本调用与轮询**：用 [`scripts/call.mjs`](scripts/call.mjs) 调用；解析 `{ code, message, data }`（仅 `code === "0000"` 成功，校验类另看 `data.pass`）。异步未达终态先问是否轮询；同意后每次实际等待 ≥10 秒（NAS 固定 10 秒；无后台定时器时在当前回合等待后查，严禁口头说「已设自动查询」却直接结束回合）推送进度，终态或叫停即止。

## 2. 统一调用脚本与凭证（全平台零依赖，Node.js 18+）

```bash
# 完整 CLI 签名（退出码：0=HTTP 2xx，1=HTTP非2xx/网络错误，2=参数/JSON/凭证校验失败）
node <skill目录>/scripts/call.mjs [--encrypt] [--env-file <path>] [--timeout <sec>] \
  GET|POST /api/<path> [query|json|@file|-]
```

- **路径规范**：自己执行时解析本 `SKILL.md` 所在真实目录；仅输出给用户参考的离线命令保留 `<skill目录>/scripts/call.mjs` 占位。不要通读脚本源码，也不要手写 curl 加签/加密。
- **自动适配**：path 带或不带 `/api` 均自动规范；GET query 自动幂等编码中文/空格/`+`；环境变量缺失时依次从 `cwd/.env` 与 `<skill目录>/.env` 补齐。
- **模式与变量**：
  - `SUANLI_TOKEN`（必填）：控制台生成的 API Key；默认「快速模式」仅需此项，与 RSA 模式 **不可混用**。
  - `SUANLI_RSA_PRIVATE_KEY`（RSA 模式必填）：客户端本地 RSA 私钥（PEM / Base64 PKCS#8 / 文件路径）；设置后自动 RSA-SHA256 加签。
  - `SUANLI_PLATFORM_PUBLIC_KEY`（加密接口必填）：创建 RSA 密钥时平台返回的公钥（**非用户上传公钥**）；路径含 `/encrypt/`（或传 `--encrypt`）自动分段加密并以 `Content-Type: text/plain` 发裸 Base64 再加签，**严禁用快速模式 Token 明文提交**。

## 3. 失败模式与兜底（如果 X 失败 → Y）

| 脆弱环节 / 异常现象 | 必须执行的兜底动作 |
|---|---|
| `llms.txt` 或大页 `.md`（30–84 KB）输出被截断 | 写入可写临时文件（用完清理）后本地检索读取，禁止重复 `curl` 或 `curl \| head` 截断 |
| 非登录 shell 报 `command not found: node` | 探测 `~/.nvm` / `~/.fnm` / Homebrew 路径；仍无 Node.js 18+ 则停止提示安装，不手写加签 |
| 脚本退出码 `2`（缺凭证 / 非法 JSON / 加密缺密钥） | 缺凭证按工作流第 3 步创建并发 `.env` 路径待填；参数/JSON 错误则修正后再调，不盲目重试 |
| 脚本退出码 `1` 或 `code !== "0000"` | 原样汇报 `code` + `message`；加签/加密报错查 [`references/auth.md`](references/auth.md) |
| 非幂等写接口（创建/下单/推任务组）超时或结果不明 | **严禁自动重试**；先查对应列表接口核实是否已生效，再交用户决定 |
| 任务长时间停在「等待中」起不来，或节点报错/重启/失败 | **禁止凭空猜测直接劝删**；主动询问用户是否查**节点事件与节点日志**排查问题，同意后依次查节点列表 → 节点事件 → 节点日志定位根因（若为拉取外网镜像超时，建议用户先将镜像上传至平台「**镜像仓库**」再通过镜像仓库发任务，勿对不通的外网源建议做镜像预热） |

## 4. 全局展示换算、纠偏与红线

- **可读展示原则（展示用人话，提交用原值）**：
  - **金额与单价**（NAS 容量单价除外）：`1 元 = 1,000,000 点`，展示为 **元**（2 位小数，缺失 `--`）；设备资源 `price`/`discount_price` 为**点/秒**，小时价 = `price × 3600 / 1,000,000` 元/小时（仅 `0 < discount_price < price` 取折扣价）。
  - **规格与硬件容量**：GPU 展示为 `型号 × N卡`（不拿内部 `mark` 当规格名）；设备与裸金属的 **MiB / MB** 原值一律换算为 **GB / TB**（如 `Math.ceil(MiB / 1024)` GB，禁裸露十几万 MiB/MB），提交保留原值与原始 `mark`。
  - **存储容量与速率**：字节与 `bps`（字节/秒）按 1024 转 **KB / MB / GB / TB** 与 **KB/s / MB/s / GB/s**；`used_size === -1` 显示「**已用容量暂不可查**」，进行中 `bps <= 0` 或 `total_bytes <= 0` 显示「**计算中**」。
  - **时长与时间**：秒级时长（`timeout_sec`、`estimated_exec_sec`、`group_timeout_sec`、`billing_time`、`remaining_seconds`）转 **小时 / 分钟 / 秒**（`null` 显示「**不限**」）；RFC3339 转本地 `YYYY-MM-DD HH:mm:ss`，用户说自然日期时自动换算带时区 RFC3339，勿让用户手填格式。
  - **区域、产品、状态与配置项**：区域默认只显示**中文名**（缺失才回退英文代码）；产品代号（`Deployment` 弹性服务部署 / `Development` 云主机 / `DevelopmentRBD` 开发机 / `Juicefs` 对象存储加速 / `ShareStorage` 共享存储卷）、配置开关（`Spot` 抢占式实例 vs `null` 按需实例、`scheduler_strategy` 跨区域调度、`task_qos` CPU 独占、`read_only` 只读/读写挂载）及各域状态码/数字代号一律按对应 `references/*.md` 展示中文业务名，严禁裸露英文枚举、数字代号或嵌套 JSON，提交/筛选时映射回接口原值。
- **已知 Apifox 文档纠偏**（高于文档字面）：
  - 节点列表标题被误标为「通过既有任务 Pod 列表接口查询训练实例」（即弹性服务部署/Job 通用节点列表），且租户由网关按 `token` 自动识别，调用只传 `task_id` 等业务参数，**勿传或向用户索要文档误标的 `tenant_id`**。
  - 资源列表 `task_type` 枚举漏写了 `Job` 与 `ImagePreHeat`。
  - 弹性服务部署新旧接口并存且未标弃用：列表/详情/创建/修改**优先用标题含「新版」的接口**，暂停/恢复/删除/改节点数沿用同组控制接口。
  - Job 任务队列 `group_timeout_sec` 文档误标为「分钟」，实际单位为**秒**（`null` 表示不限）。
- **硬性禁令**：严禁编造 `task_id`/`storage_id`/`device_id`；严禁回显或写日志记录私钥、S3 AK/SK、私有镜像密码；整体覆盖更新接口（新版部署修改、Job 队列更新）严禁局部提交；`Deployment` 对外统一称「**弹性服务部署**」。

## 5. 业务域路由（按需加载）

| 业务域 | 参考文档 | `llms.txt` 分组 |
|---|---|---|
| 加签 / 加密与排错 | [`references/auth.md`](references/auth.md) | —（`llms.txt` 无鉴权说明页） |
| 弹性服务部署 | [`references/deployment.md`](references/deployment.md) | `资源`、`弹性部署服务任务`、`弹性部署服务/Job批处理节点` |
| Job 批处理与任务队列 | [`references/job.md`](references/job.md) | `资源`、`Job批处理任务`、`Job批处理任务队列`、`弹性部署服务/Job批处理节点` |
| 镜像预热 | [`references/image-preheat.md`](references/image-preheat.md) | `资源`、`镜像预热任务(申请开通)` |
| 集群存储（NAS/SFTP/S3互传） | [`references/nas-storage.md`](references/nas-storage.md) | `存储 > 集群存储 > 存储卷` / `S3互传` / `SFTP` |
| 对象存储加速（JuiceFS） | [`references/object-storage.md`](references/object-storage.md) | `资源`、`存储 > 对象存储` |
| 裸金属 | [`references/metal.md`](references/metal.md) | `裸金属 > 可购列表` / `创建订单` / `已购列表` / `订单列表` |
| 历史计费与账单 | [`references/billing.md`](references/billing.md) | `费用` |
