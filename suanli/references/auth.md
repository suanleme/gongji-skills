# 共绩算力 Open API 鉴权、加签与加密

摘自官方文档：[Open API RSA 模式使用指南](https://suanli.cn/docs/platform/openapi/m3p6whioxidzwaksughc4gfhnro/)。  
日常请求一律走 [`../scripts/call.mjs`](../scripts/call.mjs)，**不要**现场重写加签或加密逻辑；仅在排错或向用户解释模式差异时参考本文。

密钥管理页：<https://console.suanli.cn/settings/key>（控制台右上角头像 → **API 密钥**）。

---

## 1. 两种模式，不能混用

创建 API 密钥时选定模式，Token 与调用方式必须匹配：

| 对比项 | 简易模式（Token） | RSA 加验签模式 |
|---|---|---|
| 请求头 | `token` + `timestamp` + `version` | 再加 `sign_str` |
| 客户端私钥 | 不需要 | 必填（`SUANLI_RSA_PRIVATE_KEY`），用于签名 |
| 用户公钥 | 不需要 | 创建密钥时上传平台，供平台验签 |
| 平台公钥 | 不需要 | 加密接口必填（`SUANLI_PLATFORM_PUBLIC_KEY`），创建密钥时平台返回 |
| 请求体加密 | **不支持** | 凡 Apifox 标明「是否需要加密 = 是」时**必须** |
| 脚本依赖 | 无（Node.js 18+ 内置） | 无（Node.js 18+ 内置 `node:crypto`） |

**严禁混用两把公钥**：请求体加密必须用**平台返回的公钥**，不能用用户上传给平台的公钥。

全站常见加密接口（路径均含 `/encrypt/`）：
- 集群存储 S3 互传：校验连接、创建任务、重试任务
- 对象存储加速：校验连接、创建配置、更新配置
- Job 批处理任务队列：任务组推送

凡 Apifox 标明需要加密的接口，**禁止**用简易 Token 明文提交；缺私钥或平台公钥时先向用户索取。

---

## 2. 公共请求头

| Header | 必填 | 规则 |
|---|---|---|
| `token` | 是 | 平台 API Token |
| `version` | 是 | 固定 `1.0.0` |
| `timestamp` | 是 | 13 位**毫秒** Unix 时间戳，与标准时间偏差须 < 5 分钟 |
| `sign_str` | RSA 模式是 | RSA-SHA256 签名的 Base64 |
| `Content-Type` | POST 是 | 普通 JSON 为 `application/json`；加密接口为 `text/plain`（发送裸 Base64 密文） |

默认基址：`https://openapi.suanli.cn`（可用 `SUANLI_BASE_URL` 覆盖）。

---

## 3. 加签规则（RSA 模式）

1. 构造 5 段待签字符串，用 `\n` 连接，末尾**无**多余换行：
   ```text
   {path}\n{version}\n{timestamp}\n{token}\n{body}
   ```
   - `path`：以 `/api` 开头；GET 含 query 时带完整 `path?query`（与前端一致，签名前对 path+query 做 URL 解码，HTTP 传输保持原编码）。
   - `body`：GET 或无请求体传空串 `""`（不要传 `{}` 或 `null`）；普通 POST 传紧凑 JSON 字符串；加密接口传**加密后的 Base64 字符串**。
2. 用客户端 RSA-2048 私钥执行 `PKCS#1 v1.5 + SHA-256` 签名，原始签名字节数须为 256，Base64 编码后写入 `sign_str`。
3. 若接口需要加密，**顺序必须为：先加密请求体，再对密文 Base64 加签**。

---

## 4. 请求体加密规则

- **算法**：平台 RSA-2048 公钥 + `PKCS#1 v1.5` 填充。
- **分段**：明文按紧凑 JSON（`separators=(',', ':')`，UTF-8，不转义中文）编码后，每段最多 **244 字节**逐段加密。
- **输出**：将各段密文**原始字节拼接**后整体做一次 Base64（**不要**分段 Base64 再拼接），裸 Base64 直接作为 HTTP Body 发送，请求头设 `Content-Type: text/plain`。

---

## 5. 常见排错表

| 现象 / 检查项 | 正确做法 | 常见错误 |
|---|---|---|
| `timestamp` | 13 位毫秒，本机时钟误差 < 5 分钟 | 传 10 位秒级时间戳，或本机时钟偏差过大 |
| `version` | 固定 `1.0.0` | 填 `1` 或平台版本号 |
| `path` | 单个 `/api/...`，GET 带 query | 漏 `/api`、拼成 `/api/api/...`、漏 query |
| `body` | GET 传 `""`；加密接口签密文 Base64 | GET 填 `{}`；先签明文 JSON 再加密 |
| 公钥选错 | 加密用平台返回的公钥 | 错用用户上传的公钥 |
| 模式不匹配 | 简易 Token 不加签；RSA Token 必加签 | 简易 Token 调加密接口，或 RSA Token 漏 `sign_str` |
| 密钥格式 | PEM 字符串、Base64 PKCS#8 或文件路径 | 私钥缺失换行或截断；私钥丢失无法找回，需在控制台重建密钥 |

失败时直接输出接口 `code` + `message`；非加密接口若持续加签失败，可建议用户换用简易模式密钥或检查私钥文件。
