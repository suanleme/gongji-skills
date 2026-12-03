![共绩算力 Agent Skill](./assets/banner.png)

# 共绩算力 Agent Skill

[![skills.sh](https://skills.sh/b/suanleme/gongji-skills)](https://skills.sh/suanleme/gongji-skills)

让 AI 助手通过 [共绩算力](https://suanli.cn) Open API 直接管理云端 GPU 算力、存储与账单。兼容 Claude Code、Cursor、Codex、Windsurf、Cline 等支持 [Agent Skills](https://agentskills.io) 的客户端（仅需 Node.js 18+，零第三方依赖）。

## 安装

安装到当前项目：

```bash
npx skills add suanleme/gongji-skills
```

全局安装（跨项目可用）：

```bash
npx skills add suanleme/gongji-skills -g
```

指定客户端安装：

```bash
npx skills add suanleme/gongji-skills -a claude-code cursor
```

## 配置密钥

首次对话缺凭证时，Agent 会**自动生成 `.env` 并把文件路径发给你**。前往控制台右上角头像 → **[API 密钥](https://console.suanli.cn/settings/key)** 获取后填入保存即可（勿将 `.env` 提交 Git）：

- **日常场景（推荐）**：创建默认「**快速模式**」密钥，仅填 `SUANLI_TOKEN`。
- **加密接口场景**（S3 互传、对象存储配置、Job 队列推送）：创建「**RSA 加验签模式**」密钥，额外填写本地私钥 `SUANLI_RSA_PRIVATE_KEY` 与平台返回的 `SUANLI_PLATFORM_PUBLIC_KEY`。

## 使用示例

安装后直接在对话框用自然语言提问：

```text
帮我查一下当前弹性服务部署有哪些可用的 4090 和 H20 资源，按小时价列出来
```

```text
用浙江区的 4090 单卡创建一个弹性服务部署，镜像用 harbor.suanleme.cn/team/vllm:latest，暴露 8000 端口
```

```text
提交一个抢占式 Job 批处理任务跑 python train.py，把同区域的 NAS 存储卷挂载到 /data
```

```text
查一下任务 3968935 为什么一直停在等待中，帮我看下节点事件和日志
```

```text
统计一下我上个月弹性服务部署和对象存储加速的账单费用
```

## 支持能力

| 模块 | 覆盖操作 |
|---|---|
| **弹性服务部署** | 查询可用 GPU/CPU 库存与小时价、创建/修改/暂停/恢复/删除任务、扩缩节点、排查节点事件与日志 |
| **Job 批处理与队列** | 抢占式/按需批处理任务、多容器与健康探针、任务队列管理与加密推送任务组 |
| **镜像预热** | 集群预热与节点预热创建、缓存进度跟踪、调整期望节点数与停止 |
| **集群存储（NAS）** | 存储卷创建/扩容/改名/删除、任务原生挂载、SFTP 连接开关、跨云 S3 互传 |
| **对象存储加速** | 外部 OSS/COS/S3 连接校验、加速区域激活/释放、目录浏览、预热导入与清缓存 |
| **裸金属** | 单机与组网可购设备查询、时长包下单、自动续费管理、SSH 开机信息与订单查询 |
| **费用账单** | 弹性服务部署、云主机、开发机、Job、镜像仓库、共享存储卷与对象存储加速历史账单查询 |

> 扣费、停止、删除、覆盖更新等操作执行前均强制二次确认；RSA 私钥与对象存储 AK/SK 仅在本地加密请求，不回显、不落日志。

## 更新

```bash
npx skills update
```

> [!IMPORTANT]
> **从旧版 v1（5 个 `suanli-*` 包）升级到 v2**：因包名合并为单一 `suanli`，请执行一次卸旧装新（全局安装请加 `-g`）：
> ```bash
> npx skills remove suanli-deployment suanli-job suanli-metal suanli-nas-storage suanli-image-preheat -y
> npx skills add suanleme/gongji-skills
> ```
> 旧 `suanli-*/.env` 中的密钥会在首次调用时自动迁移至 `suanli/.env`，确认后手动删除因含 `.env` 被保留的旧目录即可。历史 v1 归档见 [`v1.0.0`](https://github.com/suanleme/gongji-skills/tree/v1.0.0)。
