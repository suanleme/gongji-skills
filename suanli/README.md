# 共绩算力 Agent Skill（`suanli`）

Agent Skill 入口：[SKILL.md](./SKILL.md)

通过共绩算力（[suanli.cn](https://suanli.cn)）Open API 统一管理弹性服务部署、Job 批处理与任务队列、镜像预热、集群存储（NAS / SFTP / S3 互传）、对象存储加速（JuiceFS）、裸金属及历史账单。

本 Skill 采用**无本地接口文档**设计：本地只维护业务规则、安全护栏与统一鉴权调用脚本，接口路径与最新 Schema 由 Agent 按需实时从官方 Apifox `llms.txt` 读取。

## 安装

```bash
npx skills add suanleme/gongji-skills
```

更多安装选项（`-g` 全局安装、`--list` 等）见仓库根 [README.md](../README.md)。

## 凭证配置

在 `suanli/` 目录下复制模板并填入密钥（**勿提交 `.env`**）：

```bash
cp .env.example .env
```

API 密钥获取路径：共绩算力平台 → 右上角头像 → **API 密钥**（<https://console.suanli.cn/settings/key>）。

- **普通接口**：推荐默认的**快速模式**密钥，仅需填写 `SUANLI_TOKEN`（控制台生成的 API Key）。
- **加密接口**（NAS S3 校验/创建/重试、对象存储校验/创建/更新、Job 任务队列推送）或 **RSA 加验签模式**：需填写 `SUANLI_TOKEN`、`SUANLI_RSA_PRIVATE_KEY`（加密接口另填平台返回的 `SUANLI_PLATFORM_PUBLIC_KEY`）。

统一脚本 `scripts/call.mjs` 仅使用 Node.js 18+ 内置模块（含 `node:crypto`），**Windows / macOS / Linux 全模式零第三方依赖**，无需 `npm install` 或 `pip install`；优先读取当前环境变量，未设置时自动依次从当前目录与本 skill 目录的 `.env` 补齐。

## 快速验证

```bash
export SUANLI_TOKEN="<密钥>"
node scripts/call.mjs GET /api/storage/nas/v1/summary
```

## 更新与从 v1 迁移

- **已安装 v2 日常更新**：`npx skills update`（全局加 `-g`）。
- **从 v1（旧版 5 个 `suanli-*` 包）升级**：先执行 `npx skills remove suanli-deployment suanli-job suanli-metal suanli-nas-storage suanli-image-preheat -y`，再执行 `npx skills add suanleme/gongji-skills`（全局均加 `-g`）。若同级残留填过密钥的旧 `suanli-*/.env`，`scripts/call.mjs` 首次运行时会自动迁移凭证至 `suanli/.env`，迁移后手动删除残留的旧 `suanli-*` 目录即可。

## 目录说明

- 入口规范与业务域路由：[SKILL.md](./SKILL.md)
- 统一调用脚本（自动适配简易 / RSA 加签 / RSA 加密）：[scripts/call.mjs](./scripts/call.mjs)
- 各业务域规则与安全护栏：[references/](./references/)
- 实时接口定义索引：[Apifox `llms.txt`](https://s.apifox.cn/6aa360d3-d8f2-471e-b841-3a35c33a7b7c/llms.txt)
