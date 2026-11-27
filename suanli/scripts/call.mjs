#!/usr/bin/env node
/**
 * 共绩算力（suanli.cn）Open API 统一调用脚本（全平台零依赖，仅需 Node.js 18+）。
 *
 * 自动适配三种模式：
 *   1. 简易模式（未设置 SUANLI_RSA_PRIVATE_KEY）：携带 token / timestamp / version，不加签。
 *   2. RSA 加签模式（设置了 SUANLI_RSA_PRIVATE_KEY 且非加密接口）：自动 RSA-SHA256 加签。
 *   3. RSA 加密 + 加签模式（路径含 /encrypt/ 或传入 --encrypt）：先用平台公钥按 244 字节
 *      分段 RSA PKCS#1 v1.5 加密，以 Content-Type: text/plain 发送裸 Base64，再对密文加签。
 *
 * 用法:
 *   node <skill目录>/scripts/call.mjs GET  /api/... [query_string]
 *   node <skill目录>/scripts/call.mjs POST /api/... ['<json>'|@file.json|-]
 *   node <skill目录>/scripts/call.mjs --encrypt POST /api/... '<json>|@file.json'
 *
 * 环境变量:
 *   SUANLI_TOKEN                 必填，API 密钥
 *   SUANLI_BASE_URL              可选，默认 https://openapi.suanli.cn
 *   SUANLI_RSA_PRIVATE_KEY       RSA 模式必填，客户端私钥（PEM / Base64 PKCS#8 / 文件路径）
 *   SUANLI_PLATFORM_PUBLIC_KEY   加密接口必填，平台公钥（PEM / Base64 / 文件路径，非用户上传公钥）
 */

import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const CHUNK_SIZE = 244;
const RSA_BLOCK_SIZE = 256;
const API_VERSION = "1.0.0";
const DEFAULT_BASE_URL = "https://openapi.suanli.cn";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SKILL_ROOT = path.resolve(__dirname, "..");

/** 从 .env 补齐未设置的环境变量（不覆盖已有值，多个候选文件依次补齐不提前截断）。 */
function loadDotenvFallback(envFile) {
  const candidates = envFile
    ? [path.resolve(envFile)]
    : [path.join(process.cwd(), ".env"), path.join(SKILL_ROOT, ".env")];

  const seen = new Set();
  for (const filePath of candidates) {
    const resolved = path.resolve(filePath);
    if (seen.has(resolved) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
      continue;
    }
    seen.add(resolved);
    const lines = fs.readFileSync(resolved, "utf8").split(/\r?\n/);
    for (const rawLine of lines) {
      let line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      if (line.startsWith("export ")) line = line.slice(7).trim();
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if (
        val.length >= 2 &&
        ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
      ) {
        val = val.slice(1, -1);
      }
      if (key && !process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

function safeDecode(str) {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

/** 幂等编码 query 值：自动编码中文/空格/+ 等字符，保留逗号，避免二次编码。 */
function encodeQueryComponent(str) {
  return encodeURIComponent(safeDecode(str)).replace(/%2C/gi, ",");
}

/** 规范化为单个 /api/...，返回 { httpPath, signPath }。 */
export function normalizeApiPath(rawPath, extraQuery = "") {
  const trimmed = String(rawPath || "").trim();
  let pathname = trimmed;
  let existingQuery = "";

  if (/^https?:\/\//i.test(trimmed)) {
    const parsed = new URL(trimmed);
    pathname = parsed.pathname;
    existingQuery = parsed.search.replace(/^\?/, "");
  } else {
    const qIdx = trimmed.indexOf("?");
    if (qIdx >= 0) {
      pathname = trimmed.slice(0, qIdx);
      existingQuery = trimmed.slice(qIdx + 1);
    }
  }

  if (!pathname.startsWith("/")) pathname = `/${pathname}`;
  while (pathname === "/api" || pathname.startsWith("/api/")) {
    pathname = pathname.slice(4) || "/";
    if (!pathname.startsWith("/")) pathname = `/${pathname}`;
  }
  const apiPath = `/api${pathname}`;

  const rawQueries = [existingQuery, String(extraQuery || "").trim().replace(/^\?/, "")].filter(
    Boolean,
  );
  if (rawQueries.length === 0) {
    return { httpPath: apiPath, signPath: safeDecode(apiPath) };
  }

  const encodedPairs = [];
  const decodedPairs = [];
  for (const seg of rawQueries.join("&").split("&")) {
    if (!seg) continue;
    const eq = seg.indexOf("=");
    if (eq < 0) {
      encodedPairs.push(encodeQueryComponent(seg));
      decodedPairs.push(safeDecode(seg));
    } else {
      const k = seg.slice(0, eq);
      const v = seg.slice(eq + 1);
      encodedPairs.push(`${encodeQueryComponent(k)}=${encodeQueryComponent(v)}`);
      decodedPairs.push(`${safeDecode(k)}=${safeDecode(v)}`);
    }
  }

  const httpQuery = encodedPairs.join("&");
  const signQuery = decodedPairs.join("&");
  return {
    httpPath: httpQuery ? `${apiPath}?${httpQuery}` : apiPath,
    signPath: signQuery ? `${safeDecode(apiPath)}?${signQuery}` : safeDecode(apiPath),
  };
}

function readKeyMaterial(raw) {
  const cleaned = String(raw || "")
    .trim()
    .replace(/\\n/g, "\n");
  if (!cleaned.includes("\n") && fs.existsSync(cleaned) && fs.statSync(cleaned).isFile()) {
    return fs.readFileSync(cleaned, "utf8").trim();
  }
  return cleaned;
}

function wrapPem(base64Str, label) {
  const compact = base64Str.replace(/\s+/g, "");
  const lines = compact.match(/.{1,64}/g) || [];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----\n`;
}

export function loadPrivateKey(raw) {
  const material = readKeyMaterial(raw);
  if (material.includes("-----BEGIN")) {
    return crypto.createPrivateKey(material);
  }
  try {
    return crypto.createPrivateKey(wrapPem(material, "PRIVATE KEY"));
  } catch {
    return crypto.createPrivateKey(wrapPem(material, "RSA PRIVATE KEY"));
  }
}

export function loadPublicKey(raw) {
  const material = readKeyMaterial(raw);
  if (material.includes("-----BEGIN")) {
    return crypto.createPublicKey(material);
  }
  try {
    return crypto.createPublicKey(wrapPem(material, "PUBLIC KEY"));
  } catch {
    return crypto.createPublicKey(wrapPem(material, "RSA PUBLIC KEY"));
  }
}

export function encryptJsonBody(publicKey, jsonData) {
  const modulusBits = publicKey.asymmetricKeyDetails?.modulusLength;
  if (modulusBits && Math.ceil(modulusBits / 8) !== RSA_BLOCK_SIZE) {
    throw new Error(
      `平台公钥长度为 ${Math.ceil(modulusBits / 8)} 字节，接口要求 256 字节（RSA-2048）`,
    );
  }
  const payload = Buffer.from(JSON.stringify(jsonData), "utf8");
  const chunks = [];
  for (let offset = 0; offset < payload.length; offset += CHUNK_SIZE) {
    const slice = payload.subarray(offset, offset + CHUNK_SIZE);
    chunks.push(
      crypto.publicEncrypt(
        { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING },
        slice,
      ),
    );
  }
  return Buffer.concat(chunks).toString("base64");
}

export function genSignature(privateKey, signPath, version, timestamp, token, body) {
  const content = `${signPath}\n${version}\n${timestamp}\n${token}\n${body}`;
  const sig = crypto.sign("sha256", Buffer.from(content, "utf8"), {
    key: privateKey,
    padding: crypto.constants.RSA_PKCS1_PADDING,
  });
  if (sig.length !== RSA_BLOCK_SIZE) {
    throw new Error(`签名原始长度为 ${sig.length} 字节（需 256 字节），请检查私钥是否为 RSA-2048`);
  }
  return sig.toString("base64");
}

function readPayloadText(raw) {
  if (raw === "-") {
    return fs.readFileSync(0, "utf8");
  }
  if (raw.startsWith("@")) {
    return fs.readFileSync(raw.slice(1), "utf8");
  }
  return raw;
}

function parseCliArgs(argv) {
  let encrypt = false;
  let envFile = null;
  let timeoutMs = 60_000;
  const positional = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--encrypt") {
      encrypt = true;
    } else if (arg === "--env-file") {
      envFile = argv[++i];
      if (!envFile) throw new Error("--env-file 缺少路径参数");
    } else if (arg === "--timeout") {
      const sec = Number(argv[++i]);
      if (!Number.isFinite(sec) || sec <= 0) throw new Error("--timeout 须为正数秒");
      timeoutMs = Math.round(sec * 1000);
    } else if (arg === "-h" || arg === "--help") {
      process.stdout.write(
        "用法: node scripts/call.mjs [--encrypt] [--env-file .env] [--timeout 60] GET|POST /api/<path> [query|json|@file|-]\n",
      );
      process.exit(0);
    } else {
      positional.push(arg);
    }
  }

  if (positional.length < 2) {
    throw new Error("用法: node scripts/call.mjs GET|POST /api/<path> [query|json|@file|-]");
  }
  return {
    method: positional[0].toUpperCase(),
    rawPath: positional[1],
    payload: positional[2] ?? "",
    encrypt,
    envFile,
    timeoutMs,
  };
}

function sendHttpRequest(urlStr, method, headers, bodyBuf, timeoutMs) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const transport = url.protocol === "http:" ? http : https;
    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (url.protocol === "http:" ? 80 : 443),
        path: `${url.pathname}${url.search}`,
        method,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode || 0,
            text: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    req.on("timeout", () => {
      req.destroy(new Error(`请求超时（>${timeoutMs / 1000}s）`));
    });
    req.on("error", reject);
    if (bodyBuf && bodyBuf.length > 0) {
      req.write(bodyBuf);
    }
    req.end();
  });
}

async function main() {
  let args;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    return 2;
  }

  loadDotenvFallback(args.envFile);

  if (args.method !== "GET" && args.method !== "POST") {
    process.stderr.write("method 须为 GET 或 POST\n");
    return 2;
  }

  const token = (process.env.SUANLI_TOKEN || "").trim();
  if (!token) {
    process.stderr.write("缺少 SUANLI_TOKEN，请先配置环境变量或 .env\n");
    return 2;
  }

  const base = (process.env.SUANLI_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
  const privRaw = (process.env.SUANLI_RSA_PRIVATE_KEY || "").trim();
  const pubRaw = (process.env.SUANLI_PLATFORM_PUBLIC_KEY || "").trim();

  const extraQuery = args.method === "GET" ? args.payload : "";
  const { httpPath, signPath } = normalizeApiPath(args.rawPath, extraQuery);
  const pathOnly = httpPath.split("?", 1)[0];
  const isEncrypt = args.encrypt || pathOnly.includes("/encrypt/");

  if (isEncrypt && args.method !== "POST") {
    process.stderr.write("加密接口仅支持 POST\n");
    return 2;
  }

  const headers = {
    token,
    version: API_VERSION,
  };
  let bodyStr = "";

  if (args.method === "POST") {
    const rawBody = args.payload ? readPayloadText(args.payload) : "";
    if (isEncrypt) {
      if (!privRaw || !pubRaw) {
        process.stderr.write(
          "加密接口必须使用 RSA 模式：请设置 SUANLI_TOKEN、SUANLI_RSA_PRIVATE_KEY、SUANLI_PLATFORM_PUBLIC_KEY（禁止明文发送）\n",
        );
        return 2;
      }
      if (!rawBody.trim()) {
        process.stderr.write("加密接口必须提供 JSON 请求体\n");
        return 2;
      }
      let jsonData;
      try {
        jsonData = JSON.parse(rawBody);
      } catch (err) {
        process.stderr.write(`请求体不是合法 JSON: ${err.message}\n`);
        return 2;
      }
      const platformPublicKey = loadPublicKey(pubRaw);
      bodyStr = encryptJsonBody(platformPublicKey, jsonData);
      headers["Content-Type"] = "text/plain";
    } else {
      if (rawBody.trim()) {
        let jsonData;
        try {
          jsonData = JSON.parse(rawBody);
        } catch (err) {
          process.stderr.write(`POST 请求体不是合法 JSON: ${err.message}\n`);
          return 2;
        }
        bodyStr = JSON.stringify(jsonData);
      }
      headers["Content-Type"] = "application/json";
    }
  }

  const timestamp = String(Date.now());
  headers.timestamp = timestamp;

  if (privRaw) {
    const privateKey = loadPrivateKey(privRaw);
    headers.sign_str = genSignature(privateKey, signPath, API_VERSION, timestamp, token, bodyStr);
  }

  const bodyBuf = args.method === "POST" ? Buffer.from(bodyStr, "utf8") : null;
  if (bodyBuf) {
    headers["Content-Length"] = String(bodyBuf.length);
  }

  try {
    const resp = await sendHttpRequest(`${base}${httpPath}`, args.method, headers, bodyBuf, args.timeoutMs);
    if (resp.text) {
      process.stdout.write(resp.text);
      if (!resp.text.endsWith("\n")) process.stdout.write("\n");
    } else if (resp.status < 200 || resp.status >= 300) {
      process.stderr.write(`HTTP ${resp.status}\n`);
    }
    return resp.status >= 200 && resp.status < 300 ? 0 : 1;
  } catch (err) {
    process.stderr.write(`网络请求失败: ${err.message}\n`);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().then((code) => {
    process.exitCode = code;
  });
}
