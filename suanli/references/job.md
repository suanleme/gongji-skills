# Job 批处理与 Job 任务队列业务规则

## `llms.txt` 分组指引

| 操作类别 | `llms.txt` 分组 | 查阅注意 |
|---|---|---|
| 设备资源 / 存储目录 | `共绩算力 Open API > 资源` | **纠偏**：设备资源接口的 `task_type` 传 `Job`（Apifox 文档 enum 漏写） |
| 独立 Job 任务（查/建/停） | `共绩算力 Open API > Job批处理任务` | 详情与列表单页约 55–58 KB，按需单拉 |
| Job 任务队列与任务组 | `共绩算力 Open API > Job批处理任务队列` | 推送任务组走 **RSA 加密**；任务组列表/详情单页约 78–84 KB，按需单拉 |
| 节点列表 / 日志 / 事件 / 删除节点 | `共绩算力 Open API > 弹性部署服务/Job批处理节点` | **纠偏**：标题「通过既有任务 Pod 列表接口查询训练实例」即为节点列表接口 |

---

## 一、独立 Job 批处理规则

### 1. 实例类型：默认抢占式实例（`Spot`）
- **展示名称**：`sub_type: "Spot"` 对外统一称「**抢占式实例**」，`sub_type: null`（或不传）对外统一称「**按需实例**」。
- **默认使用抢占式实例（`Spot`）**：创建前若用户未指定类型，默认选 `Spot`，并确认或估算 `estimated_exec_sec`（单元预估运行时长：**1–1440 分钟**即 60–86400 秒，略长于实际耗时、略短于超时时间）。
- **仅在以下情况改用按需实例（`sub_type` 不传或 `null`）**：
  - 用户明确要求按需实例；
  - 抢占式实例创建因资源原因失败并**征得用户同意**降级。
- **抢占式 vs 按需关键差异**：
  - `Spot`（抢占式实例）：只能选择**单个资源卡组**（按区域分组）；库存 `inventory <= 0` 时仍可提交并进入排队（`schedule_status: Queued`）；不支持优雅退出时长（`termination_grace_period_seconds` 为 `null`）。
  - `OnDemand`（按需实例）：`inventory <= 0` 不可选；不传 `estimated_exec_sec`；支持优雅退出时长 `0–300` 秒。

### 2. 创建校验与容器规则
- **发任务前引导镜像预热**：主动询问用户是否先做镜像预热，需要时参考 [`image-preheat.md`](image-preheat.md)。
- **命名与时间约束**：
  - 任务名 1–30 字符；容器名仅小写字母、数字、连字符，≤63 字符且同任务内不重复。
  - 任务超时 `timeout_sec`：1–10080 分钟（60–604800 秒）。
  - 多节点并行开启时节点数 ≥ 2；索引模式时最大失败索引不能超过并行节点数。
- **多容器与资源权重**：
  - 至少包含 1 个主容器（`services`），初始化/辅助容器放 `init_services`。
  - 多容器模式下：所有候选资源的 GPU 卡数须一致，且各容器 GPU 分配权重之和须等于所选资源 GPU 卡数。
  - 共享内存不可超过所选候选资源的最小内存（原值单位 MiB）。
- **健康检查**：暂不支持 `Exec` 探针，仅支持 `httpGet` / `tcpSocket`。
- **存储挂载**：
  - 对象存储（`storage_config`）与共享存储（`share_storage_config`）**禁止挂载到 `/`、`/root`、`/root/`**。
  - 集群存储（`nas_storage_config`）要求卷为 `Active` 且地域与算力区域匹配；所有挂载路径须为绝对路径且 ≤256 字符。
  - 严禁绕过原生 NAS 挂载去开通 SFTP/WebDAV 供 Pod 读写。
  - 使用共享盘/共享内存卷时，须先在任务级卷列表中声明，再在容器配置中引用同名卷。

### 3. 配置项与状态中文映射
- **高级配置开关（展示用中文，提交还原结构）**：
  - **CPU 独占**：`task_qos: { class: "Guaranteed" }`（开启）/ `null`（关闭）。
  - **节点索引（索引模式）**：`job_support.mod_param` 下 `index` vs `default`；`index_backoff_limit` 称「**单索引重试次数**」，`max_failed_index` 称「**最大失败索引**」。
  - **挂载权限**（`read_only`）：`true`（**只读挂载**）/ `false` 或省略（**读写挂载**）。
- **任务与节点状态中文文案**：
  - 任务 `status`：`Pending` / `Waiting` → **等待中**；`Running` → **运行中**；`End` 且 `job_status.status === "Manual"` → **已停止**（手动停止）；其余 `End` → **已结束**（结合 `job_status.status` 细化：`Complete` **已完成** / `Failed` **执行失败**）。
  - 节点状态：`initializing` **初始化中** / `running` **运行中** / `success` **执行成功** / `failed` **执行失败** / `stopped` **已停止**。
  - 抢占式调度状态 `schedule_status`：`Scheduled`（**已调度**）/ `Queued`（**排队中**）。
- **停止任务**：仅对 `Pending` / `Running` 有效，停止前须向用户确认。

---

## 二、Job 任务队列与任务组规则

队列用于按「任务组」批量托管与限流调度大量 Job 任务。

- **状态枚举（注意队列 `Pending` 文案）**：
  - 队列状态：`Pending` → **空闲**（切勿译为「等待中」）/ `Running` → **运行中** / `End` → **已删除**。
  - 任务组状态：`Waiting` → **等待中** / `Running` → **运行中** / `End` → **已结束**。
- **更新队列（整体覆盖，严禁局部提交）**：
  - 必须先查队列详情获取最新完整字段，修改目标项后全量提交 `queue_id`、`queue_name`、`pod_parallel_limit`、`group_timeout_sec`（单位**秒**，`null` 展示为「**不限**」）。
  - 新的 `pod_parallel_limit` **不可小于**队列详情返回的 `current_max_pod_limit`。
- **停止 / 删除队列（不可逆前置护栏）**：
  - 执行前先查队列详情确认 `group_capacity.Running`。
  - 若 `group_capacity.Running > 0`，**必须先批量停止运行中任务组**，待无运行中任务组后再停止队列，且需二次确认。
- **推送任务组（RSA 加密 + 防重护栏）**：
  - 推送接口路径含 `/encrypt/`，**必须使用 RSA 模式 + 平台公钥**，通过 `scripts/call.mjs` 自动加密加签发送。
  - `task_dto` 与独立创建 Job 同构，遵守上述全部 Job 约束（含 Spot 单卡组约束）。
  - 数量约束：`group_count >= 1`、`1 <= task_parallel_limit <= group_count`，且 **`task_parallel_limit × task_dto.points <= 队列 pod_parallel_limit`**。
  - **防重复提交红线**：推送请求若遇网络超时或非明确业务错误码，后端状态未知，**严禁自动重试**；必须先查询任务组列表核实是否已入队，再由用户决定下一步。

---

## 对话执行约定

1. 展示资源单价按 `price × 3600 / 1,000,000`（元/小时）；实时消耗看任务详情 `billing_value` + `forecast_value`（除以 `1,000,000` 为元）；历史账单见 [`billing.md`](billing.md)。
2. 创建成功后回报 `task_id`（或 `queue_id` / `group_id`）及实例类型（抢占式实例/按需实例），询问是否轮询；轮询间隔 ≥10 秒，重点汇报中文状态、成功/失败节点数与调度状态。
3. **起不来 / 执行失败主动排障**：若任务已调度（或按需任务）长时间停在「等待中」起不来、节点重启或执行失败，**禁止凭空猜测原因**，主动询问用户是否查询**节点列表 → 节点事件（`pod_event`）→ 节点日志（`point_log`，配合任务详情 `service_id`）**帮其定位原因；若定位为外网镜像（如 `docker.io`）拉取连接超时，**禁止建议镜像预热**，应建议用户先在本地将镜像上传至共绩算力平台「**镜像仓库**」（推送域名 `harborpush.suanleme.cn`，使用指南 <https://docs.suanli.cn/storage/image-registry/usage>），再通过平台镜像仓库地址（`harbor.suanleme.cn/...`）发起任务。
4. 停止任务、批量停止任务组、停止队列前必须先向用户确认。
