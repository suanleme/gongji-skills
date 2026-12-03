# `suanli` 技能目录说明

安装与日常使用说明见仓库根 [README.md](../README.md)，Agent 入口规范见 [SKILL.md](./SKILL.md)。

## 架构与目录

- [`SKILL.md`](./SKILL.md)：全局执行工作流、可读展示换算、异常兜底与业务域路由表
- [`scripts/call.mjs`](./scripts/call.mjs)：Node.js 18+ 零依赖统一调用脚本（自动适配快速模式、RSA-SHA256 加签与 `/encrypt/` 分段加密）
- [`references/`](./references/)：按需加载的各业务域规则与安全护栏（`auth` / `deployment` / `job` / `image-preheat` / `nas-storage` / `object-storage` / `metal` / `billing`）
- [`.env.example`](./.env.example)：API 凭证模板（勿提交 `.env`）

接口路径与 Schema 不在本地静态维护，由 Agent 实时按需读取官方 [Apifox `llms.txt`](https://s.apifox.cn/6aa360d3-d8f2-471e-b841-3a35c33a7b7c/llms.txt)。

## 本地脚本调试

```bash
# GET 请求（自动处理 /api 前缀与中文/特殊字符 query 编码）
node scripts/call.mjs GET /api/storage/nas/v1/summary

# POST JSON 请求（支持内联 JSON、@file.json 或 - 标准输入）
node scripts/call.mjs POST /api/metal/product/single/list '{"page":1,"page_size":10}'

# 加密接口（路径含 /encrypt/ 时自动启用平台公钥分段加密 + 私钥加签）
node scripts/call.mjs POST /api/storage/nas/v1/s3/encrypt/check @check.json
```
