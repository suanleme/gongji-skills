# 历史计费与账单查询规则

## `llms.txt` 分组指引

全部历史按量账单接口均在 `共绩算力 Open API > 费用` 分组下：

| 查询维度 / 产品 | `llms.txt` 中对应接口名 | 关键差异与筛选提示 |
|---|---|---|
| 弹性服务部署 / 云主机 / Job 等 — 按时间汇总 | `弹性部署/云主机-时间维度计费查询接口` | 可按 `task_ids`（逗号分隔，空表全部）筛选 |
| 弹性服务部署 / 云主机 / Job 等 — 按任务汇总 | `弹性部署/云主机-任务维度计费查询接口` | 返回各 `task_id`、`task_type`、`task_name` 消耗 |
| 镜像仓库计费 | `镜像仓库-计费查询接口` | 按时间粒度查镜像仓库存储消耗 |
| 共享存储卷计费 | `共享存储卷-计费查询接口` | 与对象存储加速共用同一路径，通过 `storage_type=ShareStorage` 区分 |
| 对象存储加速计费 | `对象存储加速-计费查询接口` | 通过 `storage_type=Juicefs` 区分（其他存储类型以 `llms.txt` 实查为准） |

> 裸金属属于预付费时长包订单，费用与退款明细通过裸金属「订单列表」查询（见 [`metal.md`](metal.md)）。

---

## 统一金额与时间口径

1. **金额换算（`1 元 = 1,000,000 点`）**：
   - `billing_coin`：应付总金额（点）
   - `discount_coin`：优惠/算力券抵扣金额（点）
   - **实付金额** = `billing_coin - discount_coin`（点）
   - 向用户展示金额时一律除以 `1,000,000` 转为元（保留两位小数，缺失字段展示 `--`，不补造 `0`）。
2. **存储费用细分字段**：
   - `Juicefs`（对象存储加速）：文件系统（`juicefs_coin`）、集群缓存（`juicefs_cache_coin`）。
   - `ShareStorage`（共享存储卷）：文件系统存储（`s3_coin + juicefs_coin`）、区域缓存（`juicefs_cache_coin`）、对象存储流量费用（`flow_coin`）。
3. **时间格式、粒度与窗口约束**：
   - 必填统计粒度 `range`（展示为 **按小时 / 按天 / 按周 / 按月**，传参 `hour` / `day` / `week` / `month`）、`start_time`、`end_time`（**RFC3339 格式带时区**，如 `2026-01-01T00:00:00+08:00`）。
   - 用户用自然语言描述日期（「上个月」「近 7 天」「4月1日到今天」）时，由内部自动换算为带时区 RFC3339 请求接口；返回时间戳统一转为本地 `YYYY-MM-DD HH:mm:ss` 展示。
   - 本分组 5 个接口均为按量计费明细，单次最大查询窗口为 **90 个自然日**；超过时需提示用户缩小范围或分段查询。
4. **实时消耗与全产品线中文名称映射**：
   - 算力任务按秒计费、每 5 分钟出账一次；查看**运行中任务的实时消耗**优先看任务详情中的 `billing_value`（已出账）与 `forecast_value`（本周期实时预估），查历史统计汇总再走本域账单接口。
   - 产品线代号与前端展示名称严格对齐：`Deployment` / `Pod:Deployment` → **弹性服务部署**、`Development` / `Pod:Development` → **云主机**、`DevelopmentRBD` / `Pod:DevelopmentRBD` → **开发机**、`Job` / `Pod:Job` → **Job批处理**、`DistributedTraining` / `Pod:DistributedTraining` → **分布式训练**、`MaasToken` → **大模型云服务**、`Harbor` → **镜像仓库**、`Nas` → **NAS文件系统**、`ShareStorage` → **共享存储卷**、`Juicefs` → **对象存储加速**、`BareMetalFullRental` → **裸金属**（预付费）、`PrepaidDeduction` → **预留资源包**（预付费）、`SupportingResource` → **配套资源**（预付费）。

---

## 对话执行约定

1. 查询前向用户确认：产品类型、时间范围（含时区）与统计粒度 `range`；按时间汇总时可询问是否限定 `task_ids`。
2. 展示结果时同时给出应付、抵扣与实付（均为元），存储账单可按需附带细分项。
