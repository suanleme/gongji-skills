# 共绩算力 Agent Skills

通过共绩算力（[suanli.cn](https://suanli.cn)）Open API 统一管理弹性服务部署、Job 批处理与任务队列、镜像预热、集群存储（NAS）、对象存储加速、裸金属及费用账单。

[![skills.sh](https://skills.sh/b/suanleme/gongji-skills)](https://skills.sh/suanleme/gongji-skills)

线上仓库：[github.com/suanleme/gongji-skills](https://github.com/suanleme/gongji-skills)

## 安装

```bash
npx skills add suanleme/gongji-skills
```

CLI 会把 skill 安装到当前 Agent 对应目录（项目级默认 `.agents/skills/`，Cursor 全局为 `~/.cursor/skills/`）。

### 常用变体

```bash
# 列出仓库内 skill，不安装
npx skills add suanleme/gongji-skills --list

# 全局安装（跨项目可用）
npx skills add suanleme/gongji-skills -g

# 装到所有已检测到的 Agent
npx skills add suanleme/gongji-skills --all
```

本地开发可直接指向本目录：

```bash
npx skills add . --list
```

## Skill 说明

| Skill | 覆盖能力 |
|---|---|
| [suanli](suanli/) | 共绩算力全平台统一 Skill：弹性服务部署、Job 批处理与任务队列、镜像预热、集群存储（NAS / SFTP / S3 互传）、对象存储加速、裸金属、历史账单与费用 |

接口字段定义不硬编码在仓库内，由 Agent 按需实时读取官方 [Apifox `llms.txt`](https://s.apifox.cn/6aa360d3-d8f2-471e-b841-3a35c33a7b7c/llms.txt)，本地仅保留业务规则、安全护栏与零依赖跨平台调用脚本 [`suanli/scripts/call.mjs`](suanli/scripts/call.mjs)（Node.js 18+）。

## 凭证

安装后进入 `suanli/` 目录，复制模板并填写密钥（**不要提交 `.env`**）：

```bash
cp .env.example .env
```

- 必填 `SUANLI_TOKEN`（平台右上角头像 → **API 密钥**，普通接口推荐简易模式）。
- 使用 RSA 模式或调用加密接口（NAS S3 互传创建/重试/校验、对象存储创建/更新/校验、Job 任务队列推送）时，另填 `SUANLI_RSA_PRIVATE_KEY` 与 `SUANLI_PLATFORM_PUBLIC_KEY`（脚本内置 `node:crypto`，Windows / macOS / Linux 全模式零第三方依赖）。

## 更新

```bash
npx skills update
```
