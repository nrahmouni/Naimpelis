// server/mediaServer.ts
import dns3 from "dns";
import express2 from "express";
import compression from "compression";
import { createServer } from "http";

// server/config/env.ts
import "dotenv/config";
import path from "path";
import { fileURLToPath } from "url";
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var ROOT_DIR = path.resolve(__dirname, "../..");
var isProdEnv = process.env.NODE_ENV === "production";
var parsedEnvPort = Number(process.env.PORT);
var rawProxyScope = String(process.env.RIFFAN_SPAIN_PROXY_SCOPE || "auto_spanish").trim().toLowerCase();
var resolvedProxyScope = rawProxyScope === "all_streaming" || rawProxyScope === "off" ? rawProxyScope : "auto_spanish";
var ENV = {
  port: isProdEnv ? parsedEnvPort || 3e3 : parsedEnvPort && parsedEnvPort !== 8080 ? parsedEnvPort : 3e3,
  nodeEnv: isProdEnv ? "production" : process.env.NODE_ENV === "test" ? "test" : "development",
  isProd: isProdEnv,
  tmdbApiKey: process.env.TMDB_API_KEY || "90b2cae8d7161e8ba0f3836240d7d352",
  publicDomain: process.env.PUBLIC_APP_DOMAIN || "",
  appUrl: (process.env.APP_URL || "").replace(/\/+$/, ""),
  spotifyClientId: (process.env.SPOTIFY_CLIENT_ID || "").trim(),
  spotifyClientSecret: (process.env.SPOTIFY_CLIENT_SECRET || "").trim(),
  appVersionName: process.env.NAIM_APP_VERSION || "5.0.0",
  appVersionCodeMobile: Number(process.env.NAIM_MOBILE_VERSION_CODE) || 500,
  appVersionCodeTv: Number(process.env.NAIM_TV_VERSION_CODE) || 500,
  appVersionCodeMusic: Number(process.env.NAIM_MUSIC_VERSION_CODE) || 500,
  androidMobilePkg: process.env.ANDROID_MOBILE_PKG || "com.naimcine.mobile",
  androidTvPkg: process.env.ANDROID_TV_PKG || "com.naimcine.tv",
  androidMusicPkg: process.env.ANDROID_MUSIC_PKG || "com.riffan.music",
  legacyAndroidPkg: "studio.ai.naimcine.app",
  androidCertSha256: process.env.ANDROID_SHA256_FINGERPRINT || "70:B5:CB:FA:3D:E2:D3:D3:84:DD:04:93:15:5F:33:39:48:FC:47:B6:AB:E1:DD:13:B9:A8:75:58:29:23:96:30",
  belixXtreamServer: process.env.BELIX_XTREAM_SERVER || "",
  belixXtreamUser: process.env.BELIX_XTREAM_USER || "",
  belixXtreamPass: process.env.BELIX_XTREAM_PASS || "",
  spainProxyUrl: (process.env.RIFFAN_SPAIN_PROXY_URL || process.env.SPAIN_VPN_PROXY_URL || "").trim(),
  spainProxyScope: resolvedProxyScope,
  urbanVpnApiUser: String(process.env.URBAN_VPN_API_USER || "").trim(),
  urbanVpnApiPass: String(process.env.URBAN_VPN_API_PASS || "").trim(),
  vapidPublicKey: String(process.env.VAPID_PUBLIC_KEY || "").trim(),
  vapidPrivateKey: String(process.env.VAPID_PRIVATE_KEY || "").trim(),
  vapidSubject: String(process.env.VAPID_SUBJECT || "mailto:soporte@tvriffan.ai.studio").trim(),
  googleDriveClientId: String(process.env.GOOGLE_DRIVE_CLIENT_ID || "").trim(),
  googleDriveClientSecret: String(process.env.GOOGLE_DRIVE_CLIENT_SECRET || "").trim(),
  googleDriveRefreshToken: String(process.env.GOOGLE_DRIVE_REFRESH_TOKEN || "").trim(),
  googleDriveRootFolderId: String(process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || "").trim(),
  googleClientId: String(process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || "").trim()
};

// server/utils/logger.ts
import pino from "pino";
function maskSensitiveText(val) {
  if (typeof val !== "string") return val;
  return val.replace(
    /([?&](?:pass|password|pwd|access_token|refresh_token|client_secret|token|api_key|apikey|key|secret)=)[^&\s]+/gi,
    "$1[REDACTED]"
  ).replace(
    /(https?:\/\/[^/\s]+\/(?:live|movie|series|timeshift)\/)([^/\s]+)\/([^/\s]+)(\/)/gi,
    "$1[REDACTED]/[REDACTED]$4"
  ).replace(/(Authorization:\s*Bearer\s+)[^\s,;]+/gi, "$1[REDACTED]").replace(/\b([a-zA-Z0-9._%+-]{2})[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, "$1***@$2");
}
function sanitizeRecord(obj, depth = 0) {
  if (depth > 3) return obj;
  const copy = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string") {
      copy[k] = maskSensitiveText(v);
    } else if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Error)) {
      copy[k] = sanitizeRecord(v, depth + 1);
    } else {
      copy[k] = v;
    }
  }
  return copy;
}
var logger = pino({
  level: process.env.LOG_LEVEL || "info",
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      'req.headers["x-api-key"]',
      "*.pin",
      "*.pinCode",
      "*.tvAuthToken",
      "*.password",
      "*.pass",
      "*.pwd",
      "*.token",
      "*.accessToken",
      "*.refreshToken",
      "*.clientSecret",
      "*.secret",
      "*.email"
    ],
    censor: "[REDACTED]"
  },
  hooks: {
    logMethod(args, method) {
      const sanitized = args.map((arg) => {
        if (typeof arg === "string") return maskSensitiveText(arg);
        if (arg && typeof arg === "object" && !Array.isArray(arg)) {
          return sanitizeRecord(arg);
        }
        return arg;
      });
      return method.apply(this, sanitized);
    }
  },
  base: {
    service: "riffantv-engine"
  }
});

// server/middleware/errorHandler.ts
function securityHeadersMiddleware(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=*, microphone=*, geolocation=()");
  res.setHeader("Cross-Origin-Opener-Policy", "unsafe-none");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  res.setHeader("X-DNS-Prefetch-Control", "on");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self' https: http: data: blob: ws: wss: 'unsafe-inline' 'unsafe-eval'; object-src 'none'; base-uri 'self'; frame-ancestors 'self' https: http: https://aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.usercontent.goog https://*.goog https://*.run.app https://tvriffan.aimstudio https://*.aimstudio https://tvriffan.ai.studio https://*.ai.studio;"
  );
  if (req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
}

// server/routes/proxies/proxyUtils.ts
import crypto2 from "crypto";
import { spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path2 from "path";

// server/services/mediaTokenService.ts
import crypto from "crypto";
var MEDIA_TOKEN_TTL_SEC = Math.max(
  300,
  Number(process.env.MEDIA_TOKEN_TTL_SEC || 2700)
  // 45 min default
);
var EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);
function getSigningKey() {
  const envSecret = String(process.env.MEDIA_TOKEN_SECRET || "").trim();
  return envSecret.length >= 16 ? envSecret : EPHEMERAL_FALLBACK_KEY;
}
function buildCanonicalPayload(url, referer, aac, exp) {
  return `${url}|${referer}|${aac ? "1" : "0"}|${exp}`;
}
function signMediaProxyParams(params) {
  const exp = Math.floor(Date.now() / 1e3) + Math.max(60, params.ttlSec || MEDIA_TOKEN_TTL_SEC);
  const payload = buildCanonicalPayload(
    String(params.url || ""),
    String(params.referer || ""),
    Boolean(params.aac),
    exp
  );
  const tok = crypto.createHmac("sha256", getSigningKey()).update(payload).digest("base64url");
  return { tok, exp };
}
function verifyMediaTokenSignature(params) {
  const tok = String(params.tok || "").trim();
  const exp = Number(params.exp || 0);
  if (!tok || !Number.isFinite(exp)) return false;
  if (Math.floor(Date.now() / 1e3) > exp) return false;
  const expectedPayload = buildCanonicalPayload(
    String(params.url || ""),
    String(params.referer || ""),
    Boolean(params.aac),
    exp
  );
  const expectedTok = crypto.createHmac("sha256", getSigningKey()).update(expectedPayload).digest("base64url");
  const a = Buffer.from(tok, "utf8");
  const b = Buffer.from(expectedTok, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
function isLoopbackInternalProbe(req) {
  if (req.headers["x-riffan-probe"] !== "1" && req.query.probe !== "1") {
    return false;
  }
  const ip = String(req.ip || req.socket?.remoteAddress || "");
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1" || ip === "localhost";
}
function isTrustedAppOrigin(req) {
  const rawHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim().toLowerCase();
  const originHeader = String(req.headers.origin || "").trim();
  const refererHeader = String(req.headers.referer || "").trim();
  const candidate = originHeader || refererHeader;
  if (!candidate) return false;
  try {
    const parsed = new URL(candidate);
    const candHost = parsed.host.toLowerCase();
    if (rawHost && candHost === rawHost) return true;
    const h = parsed.hostname.toLowerCase();
    if (h === "localhost" || h === "127.0.0.1" || h.endsWith(".run.app") || h.endsWith(".ai.studio") || h.endsWith(".aimstudio") || h.endsWith(".googleusercontent.com")) {
      return true;
    }
    const extraAllowed = String(process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (extraAllowed.includes(parsed.origin.toLowerCase()) || extraAllowed.includes(h)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
function verifyMediaProxyRequest(req) {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    return { allowed: true, sessionKey: "test" };
  }
  if (isLoopbackInternalProbe(req)) {
    return { allowed: true, sessionKey: "internal-probe" };
  }
  const url = String(req.query.url || "");
  const referer = String(req.query.referer || "");
  const aac = req.query.aac === "1";
  const tok = String(req.query.tok || "").trim();
  const exp = Number(req.query.exp || 0);
  if (tok) {
    const valid = verifyMediaTokenSignature({ url, referer, aac, tok, exp }) || verifyMediaTokenSignature({ url, referer: "", aac, tok, exp });
    if (!valid) {
      return { allowed: false, reason: "Invalid or expired media token", sessionKey: "invalid" };
    }
    return { allowed: true, sessionKey: `tok:${tok.slice(0, 16)}` };
  }
  if (process.env.MEDIA_STRICT_SIGNED_TOKENS === "1") {
    return { allowed: false, reason: "Signed media token required", sessionKey: "unsigned" };
  }
  const hasOrigin = Boolean(req.headers.origin);
  const hasReferer = Boolean(req.headers.referer);
  if ((hasOrigin || hasReferer) && isTrustedAppOrigin(req)) {
    const uid = String(req.headers["x-riffan-user-id"] || "").trim();
    const sid = uid || String(req.ip || "app-origin");
    return { allowed: true, sessionKey: `app:${sid}` };
  }
  const ua = String(req.headers["user-agent"] || "");
  const isNativeMediaPlayerUa = !hasOrigin && !hasReferer && /\b(?:Tizen|Web0S|webOS|ExoPlayer|Dalvik|Android\s*TV|GoogleTV|AppleCoreMedia|Lavf|RiffanTV)\b/i.test(
    ua
  );
  if (isNativeMediaPlayerUa) {
    return { allowed: true, sessionKey: `tv:${String(req.ip || "native")}` };
  }
  return {
    allowed: false,
    reason: "Forbidden: signed media token or authorized app origin required",
    sessionKey: "rejected"
  };
}

// server/routes/proxies/proxyUtils.ts
var RUNTIME_BIN_DIR = path2.join(os.tmpdir(), "riffan-bin");
var RUNTIME_FFMPEG_PATH = path2.join(RUNTIME_BIN_DIR, "ffmpeg");
var RUNTIME_FFPROBE_PATH = path2.join(RUNTIME_BIN_DIR, "ffprobe");
function isRunnableBinary(binPath) {
  if (!binPath) return false;
  if (binPath.includes("/") && !fs.existsSync(binPath)) return false;
  try {
    const res = spawnSync(binPath, ["-version"], { stdio: "ignore", timeout: 3e3 });
    return res.status === 0;
  } catch {
    return false;
  }
}
function resolveFfmpegBin() {
  const candidates = [];
  const envBin = String(process.env.FFMPEG_PATH || "").trim();
  if (envBin) candidates.push(envBin);
  candidates.push("/usr/bin/ffmpeg", "/usr/local/bin/ffmpeg", RUNTIME_FFMPEG_PATH, "ffmpeg");
  for (const bin of candidates) {
    if (isRunnableBinary(bin)) return bin;
  }
  return "ffmpeg";
}
var FFMPEG_BIN = resolveFfmpegBin();
function resolveFfprobeBin() {
  const candidates = [];
  const envBin = String(process.env.FFPROBE_PATH || "").trim();
  if (envBin) candidates.push(envBin);
  candidates.push("/usr/bin/ffprobe", "/usr/local/bin/ffprobe", RUNTIME_FFPROBE_PATH);
  const siblingProbe = FFMPEG_BIN.replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");
  if (siblingProbe && siblingProbe !== FFMPEG_BIN) candidates.push(siblingProbe);
  candidates.push("ffprobe");
  for (const bin of candidates) {
    if (isRunnableBinary(bin)) return bin;
  }
  return "ffprobe";
}
var FFPROBE_BIN = resolveFfprobeBin();
function getOrCreateRequestId(req) {
  const existing = String(req.headers["x-naim-request-id"] || "").trim();
  if (existing && existing.length <= 64) return existing;
  return crypto2.randomUUID();
}
function applyProxyCorsHeaders(res, reqId, req) {
  const rawOrigin = String(req?.headers?.origin || "").trim();
  res.setHeader("Vary", "Origin");
  if (rawOrigin && req && isTrustedAppOrigin(req)) {
    res.setHeader("Access-Control-Allow-Origin", rawOrigin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, HEAD, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Range, Content-Type, Authorization, X-Riffan-User-Id, X-Belix-Session, X-Naim-Request-Id, X-Requested-With, Accept"
  );
  res.setHeader(
    "Access-Control-Expose-Headers",
    "Content-Length, Content-Range, Content-Type, Accept-Ranges, X-Naim-Request-Id, X-Signal-Failover"
  );
  res.setHeader("X-Naim-Request-Id", reqId);
}
function findDisguisedTsOffset(buf) {
  if (!buf || buf.length < 380) return 0;
  if (buf[0] === 71 && buf[188] === 71) return 0;
  const isPng = buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71;
  const isGif = buf[0] === 71 && buf[1] === 73 && buf[2] === 70 && buf[3] === 56;
  const isJpg = buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
  const isBmp = buf[0] === 66 && buf[1] === 77;
  if (!isPng && !isGif && !isJpg && !isBmp) return 0;
  const limit = Math.min(buf.length - 376, 4096);
  for (let i = 4; i < limit; i++) {
    if (buf[i] === 71 && buf[i + 188] === 71 && buf[i + 376] === 71) {
      return i;
    }
  }
  return 0;
}

// server/routes/proxies/dvbTranscoder.ts
import fs3 from "fs";
import os5 from "os";
import path4 from "path";
import { spawn as spawn3 } from "child_process";

// src/shared/lruCache.ts
var LruTtlCache = class {
  cache = /* @__PURE__ */ new Map();
  maxSize;
  defaultTtlMs;
  hits = 0;
  misses = 0;
  constructor(maxSize = 250, defaultTtlMs = 5 * 60 * 1e3) {
    this.maxSize = Math.max(1, maxSize);
    this.defaultTtlMs = Math.max(1e3, defaultTtlMs);
  }
  get(key) {
    const entry = this.cache.get(key);
    if (!entry) {
      this.misses += 1;
      return void 0;
    }
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      this.misses += 1;
      return void 0;
    }
    this.hits += 1;
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }
  set(key, value, ttlMs) {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxSize) {
      const pruned = this.pruneExpired();
      if (pruned === 0) {
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey !== void 0) {
          this.cache.delete(oldestKey);
        }
      }
    }
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + (ttlMs ?? this.defaultTtlMs)
    });
  }
  pruneExpired(now = Date.now()) {
    let removed = 0;
    for (const [k, entry] of this.cache.entries()) {
      if (now > entry.expiresAt) {
        this.cache.delete(k);
        removed += 1;
      }
    }
    return removed;
  }
  has(key) {
    return this.get(key) !== void 0;
  }
  delete(key) {
    return this.cache.delete(key);
  }
  clear() {
    this.cache.clear();
    this.hits = 0;
    this.misses = 0;
  }
  *entries() {
    const now = Date.now();
    for (const [k, entry] of this.cache.entries()) {
      if (now > entry.expiresAt) {
        this.cache.delete(k);
        continue;
      }
      yield [k, entry.value];
    }
  }
  getStats() {
    const total = this.hits + this.misses;
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      hits: this.hits,
      misses: this.misses,
      hitRate: total > 0 ? Number((this.hits / total).toFixed(3)) : 0
    };
  }
  get size() {
    return this.cache.size;
  }
};

// server/routes/proxies/dvbCodecProbe.ts
import os2 from "os";
import { spawn } from "child_process";
import { fetch as undiciFetch3 } from "undici";

// server/extractors/httpHelperParts/curlAndH2Client.ts
import { execFile } from "child_process";
import http2 from "http2";
import zlib2 from "zlib";

// server/utils/tlsFetch.ts
import dns2 from "dns";
import http from "http";
import https from "https";
import zlib from "zlib";
import { Agent as UndiciAgent, fetch as undiciFetch2 } from "undici";

// server/utils/ssrfGuard.ts
import dns from "node:dns/promises";
import net from "node:net";
function isPrivateIpAddress(rawIp) {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  if (!ip) return true;
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateIpAddress(mapped);
    }
    const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const v4 = `${hi >> 8 & 255}.${hi & 255}.${lo >> 8 & 255}.${lo & 255}`;
      return isPrivateIpAddress(v4);
    }
    return true;
  }
  const ver = net.isIP(ip);
  if (ver === 4) {
    const p = ip.split(".").map(Number);
    if (p.length !== 4 || p.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b, c] = p;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (ver === 6) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
    if (/^fe[89ab][0-9a-f]:/.test(ip) || ip.startsWith("fe80")) return true;
    if (/^fe[cdef][0-9a-f]:/.test(ip) || ip.startsWith("fec0")) return true;
    if (ip.startsWith("ff")) return true;
    if (ip.startsWith("64:ff9b:") || ip.startsWith("0064:ff9b:")) return true;
    if (ip.startsWith("100::") || ip.startsWith("0100::")) return true;
    if (ip.startsWith("2001:0:") || ip.startsWith("2001:0000:")) return true;
    if (ip.startsWith("2001:db8:") || ip.startsWith("2001:0db8:")) return true;
    if (ip.startsWith("2001:2:") || ip.startsWith("2001:0002:")) return true;
    if (ip.startsWith("2002:")) return true;
    return false;
  }
  return true;
}
function isDisallowedHostnameSyntax(hostname) {
  const low = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!low || low === "localhost" || low.endsWith(".localhost") || low.endsWith(".local") || low.endsWith(".internal") || low.endsWith(".arpa")) {
    return true;
  }
  if (net.isIP(low)) {
    return isPrivateIpAddress(low);
  }
  return false;
}
var PUBLIC_DNS_HOST_CACHE = /* @__PURE__ */ new Map();
var PUBLIC_DNS_TTL_MS = 9e4;
async function validateSafeOutboundUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { safe: false, status: 400, reason: "Invalid URL" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { safe: false, status: 403, reason: "Unsupported URL scheme" };
  }
  if (parsed.username || parsed.password) {
    return { safe: false, status: 403, reason: "Credentials in URL are forbidden" };
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (isDisallowedHostnameSyntax(host)) {
    return { safe: false, status: 403, reason: "Forbidden private or local host" };
  }
  if (!net.isIP(host)) {
    const lowHost = host.toLowerCase();
    const cachedUntil = PUBLIC_DNS_HOST_CACHE.get(lowHost);
    if (cachedUntil && cachedUntil > Date.now()) {
      return { safe: true, url: parsed };
    }
    try {
      const records = await dns.lookup(host, { all: true });
      if (!records || records.length === 0) {
        return { safe: false, status: 403, reason: "Unresolvable upstream host" };
      }
      for (const rec of records) {
        if (isPrivateIpAddress(rec.address)) {
          return { safe: false, status: 403, reason: "Host resolves to private or disallowed IP" };
        }
      }
      if (PUBLIC_DNS_HOST_CACHE.size >= 500) {
        const firstKey = PUBLIC_DNS_HOST_CACHE.keys().next().value;
        if (firstKey) PUBLIC_DNS_HOST_CACHE.delete(firstKey);
      }
      PUBLIC_DNS_HOST_CACHE.set(lowHost, Date.now() + PUBLIC_DNS_TTL_MS);
    } catch {
      return { safe: false, status: 502, reason: "DNS resolution failed for upstream host" };
    }
  }
  return { safe: true, url: parsed };
}
async function assertSafeProxyUrl(rawUrl) {
  const check = await validateSafeOutboundUrl(rawUrl);
  if (!check.safe) {
    const err = new Error(check.reason);
    err.statusCode = check.status;
    throw err;
  }
  return check.url;
}

// server/services/spainVpnGatewayService.ts
import net2 from "node:net";
import {
  ProxyAgent,
  Socks5ProxyAgent,
  fetch as undiciFetch
} from "undici";

// server/services/urbanVpnService.ts
var RAW_GATEWAYS = [
  ["ES", "Spain \xB7 Nodo ES1", "p-es1", 1],
  ["ES", "Spain \xB7 Nodo ES3", "p-es3", 5],
  ["ES", "Spain \xB7 Nodo ES6", "p-es6", 3],
  ["ES", "Spain \xB7 Nodo ES7", "p-es7", 10],
  ["ES_premium", "Spain Premium \xB7 ES8", "p-es8", 10],
  ["ES_premium", "Spain Premium \xB7 ES9", "p-es9", 10],
  ["ES", "Spain \xB7 Nodo ES10", "p-es10", 7],
  ["ES", "Spain \xB7 Nodo ES11", "p-es11", 1],
  ["ES", "Spain (Madrid legacy)", "p-es4", 0],
  ["US", "United States", "p-us1", 10],
  ["GB", "United Kingdom", "p-uk1", 10],
  ["AU", "Australia", "p-au1", 5],
  ["RU", "Russia", "p-ru1", 5],
  ["PT", "Portugal", "p-pt1", 5],
  ["HK", "Hong Kong", "p-hk1", 5],
  ["IN", "India", "p-in1", 5],
  ["TR", "Turkey", "p-tr1", 5],
  ["IT", "Italy", "p-it1", 5],
  ["JP", "Japan", "p-jp1", 5],
  ["CA", "Canada (Vancouver)", "p-ca4", 5],
  ["PL", "Poland", "p-pl1", 5],
  ["CN", "China", "p-cn1", 5],
  ["NO", "Norway", "p-no1", 5],
  ["DK", "Denmark", "p-dk1", 5],
  ["GR", "Greece", "p-gr1", 5],
  ["ID", "Indonesia", "p-id1", 5],
  ["TW", "Taiwan", "p-tw1", 5],
  ["CH", "Switzerland", "p-ch1", 5],
  ["IE", "Ireland", "p-ie1", 5],
  ["ZA", "South Africa", "p-za1", 5],
  ["LV", "Latvia", "p-lv1", 5],
  ["AR", "Argentina", "p-ar1", 5],
  ["TH", "Thailand", "p-th1", 5],
  ["MX", "Mexico", "p-mx1", 5],
  ["LT", "Lithuania", "p-lt1", 5],
  ["AT", "Austria", "p-at1", 5],
  ["SK", "Slovakia", "p-sk1", 5],
  ["CO", "Colombia", "p-co1", 5],
  ["HU", "Hungary", "p-hu1", 5],
  ["BY", "Belarus", "p-by1", 5],
  ["US", "Los Angeles (CA)", "p-us2", 5],
  ["US", "Chicago (IL)", "p-us3", 5],
  ["US", "Atlanta (GA)", "p-us4", 5],
  ["US", "Columbus (OH)", "p-us6", 5],
  ["US", "Dallas (TX)", "p-us8", 5],
  ["SI", "Slovenia", "p-si1", 5],
  ["US", "Boston (MA)", "p-us22", 5],
  ["US", "Philadelphia (PA)", "p-us16", 5],
  ["US", "Minneapolis (MN)", "p-us25", 5],
  ["US", "San Francisco (CA)", "p-us12", 5],
  ["AE", "United Arab Emirates", "p-ae1", 5],
  ["US", "Houston (TX)", "p-us17", 5],
  ["US", "Charlotte (NC)", "p-us18", 5],
  ["US", "St Louis (MO)", "p-us27", 5],
  ["US", "Miami (FL)", "p-us23", 5],
  ["US", "Portland (OR)", "p-us29", 5],
  ["EE", "Estonia", "p-ee1", 5],
  ["UA", "Ukraine", "p-ua1", 5],
  ["NZ", "New Zealand", "p-nz1", 5],
  ["KR", "Korea Republic", "p-kr1", 5],
  ["BG", "Bulgaria", "p-bg1", 5],
  ["CY", "Cyprus", "p-cy1", 5],
  ["PH", "Philippines", "p-ph1", 5],
  ["US", "Seattle (WA)", "p-us24", 5],
  ["US", "San Diego (CA)", "p-us9", 5],
  ["US", "Las Vegas (NV)", "p-us30", 5],
  ["US", "Cary (NC)", "p-us32", 5],
  ["US", "New Orleans (LA)", "p-us33", 5],
  ["PE", "Peru", "p-pe1", 5],
  ["US", "Sacramento (CA)", "p-us34", 5],
  ["US", "Denver (CO)", "p-us35", 5],
  ["CA", "Canada", "p-ca2", 5],
  ["US", "Reston (VA)", "p-us36", 5],
  ["LU", "Luxembourg", "p-lu1", 5],
  ["US", "Tampa (FL)", "p-us37", 5],
  ["GB", "United Kingdom (London)", "p-uk2", 5],
  ["RU", "Russia R1", "p-ru2", 5],
  ["DE", "Germany (Frankfurt)", "p-de2", 5],
  ["IN", "India (Punjab)", "p-in2", 5],
  ["CA", "Canada (Calgary)", "p-ca5", 5],
  ["CA", "Canada (Toronto)", "p-ca1", 5],
  ["AU", "Australia (Brisbane)", "p-au4", 5],
  ["UY", "Uruguay", "p-uy1", 5],
  ["IS", "Iceland", "p-is1", 5],
  ["HR", "Croatia", "p-hr1", 5],
  ["US", "Washington DC", "p-us39", 5],
  ["JO", "Jordan", "p-jo1", 5],
  ["MA", "Morocco", "p-ma1", 5],
  ["AT", "Austria R1", "p-at2", 5],
  ["DK", "Denmark R1", "p-dk2", 5],
  ["NL", "Netherlands R1", "p-nl2", 5],
  ["BR", "Brazil", "p-br1", 5],
  ["US", "Newark (DE)", "p-us45", 5],
  ["JP", "Japan R1", "p-jp2", 5],
  ["AU", "Australia (Adelaide)", "p-au2", 5],
  ["US", "Matawan (NJ)", "p-us43", 5],
  ["LT", "Lithuania R1", "p-lt2", 5],
  ["DZ", "Algeria", "p-dz1", 5],
  ["MN", "Mongolia", "p-mn1", 5],
  ["US_premium", "United States R1", "p-us7", 5],
  ["MT", "Malta", "p-mt1", 5],
  ["FR", "France (Paris)", "p-fr3", 5],
  ["IT", "Italy (Milan)", "p-it3", 5],
  ["IT", "Italy (Rome)", "p-it4", 5],
  ["CA", "Canada (Montreal) R1", "p-ca6", 5],
  ["US", "Dallas (TX) R1", "p-us47", 5],
  ["US", "Seattle (WA) R1", "p-us49", 5]
];
function isSpainGatewayCode(countryCode, profileLocation) {
  const cc = countryCode.toUpperCase();
  return cc === "ES" || cc === "ES_PREMIUM" || /^p-es\d+$/i.test(profileLocation);
}
var STATIC_URBAN_VPN_GATEWAYS = RAW_GATEWAYS.map(
  ([countryCode, locationName, profileLocation, weight = 5]) => ({
    id: profileLocation,
    countryCode,
    locationName,
    profileLocation,
    hostname: `${profileLocation}.urban-vpn.com`,
    port: 443,
    proto: "tcp",
    cipher: "AES-256-CBC",
    weight,
    isSpain: isSpainGatewayCode(countryCode, profileLocation),
    isPremium: /_premium$/i.test(countryCode)
  })
);
var runtimeGateways = [...STATIC_URBAN_VPN_GATEWAYS];
var gatewayProbeCache = new LruTtlCache(160, 6e4);

// server/services/spainVpnGatewayService.ts
var SPANISH_GEO_ROUTING_PATTERNS = [
  /(?:^|\.)atresplayer\.com$/i,
  /(?:^|\.)atresmedia\.com$/i,
  /(?:^|\.)atres\.com$/i,
  /(?:^|\.)a3player\.com$/i,
  /(?:^|\.)mediaset\.es$/i,
  /(?:^|\.)mitele\.es$/i,
  /(?:^|\.)telecinco\.es$/i,
  /(?:^|\.)cuatro\.com$/i,
  /(?:^|\.)rtve\.es$/i,
  /(?:^|\.)ccma\.cat$/i,
  /(?:^|\.)3cat\.cat$/i,
  /(?:^|\.)3catdirectes\.cat$/i,
  /(?:^|\.)eitb\.eus$/i,
  /(?:^|\.)telemadrid\.es$/i,
  /(?:^|\.)canalsur\.es$/i,
  /(?:^|\.)tdtchannels\.com$/i,
  /(?:^|\.)otteravision\.com$/i,
  /(?:^|\.)ottera\.tv$/i,
  /(?:^|\.)sharkpro\.ink$/i,
  /^90\.163\.85\.113$/i,
  /^103\.163\.132\.49$/i,
  /^185\.217\.39\.251$/i
];
var BYPASS_PROXY_HOST_PATTERNS = [
  /(?:^|\.)themoviedb\.org$/i,
  /(?:^|\.)tmdb\.org$/i,
  /(?:^|\.)googleapis\.com$/i,
  /(?:^|\.)firebaseio\.com$/i,
  /(?:^|\.)google\.com$/i
];
var CHINA_BYPASS_PROXY_PATTERNS = [
  /^38\.75\.136\.137$/i,
  /^63\.141\.230\.178$/i,
  /^120\.76\.248\.139$/i,
  /^153\.0\.171\.163$/i,
  /^223\.112\.114\.228$/i,
  /^192\.187\.98\.98$/i,
  /^198\.204\./i,
  /^204\.12\./i,
  /(?:^|\.)(?:7766\.org|jdshipin\.com|epg\.pw|miguvideo\.com|cctv\.com|cntv\.cn|cn)$/i
];
var state = {
  proxyUrl: ENV.spainProxyUrl || "",
  scope: ENV.spainProxyUrl ? ENV.spainProxyScope : "auto_spanish",
  enabled: Boolean(ENV.spainProxyUrl && ENV.spainProxyScope !== "off"),
  source: ENV.spainProxyUrl ? "env" : "none",
  updatedAt: Date.now()
};
var dispatcherCache = /* @__PURE__ */ new Map();
var geoCache = new LruTtlCache(16, 45e3);
var socksBridgeServer = null;
var socksBridgePort = 0;
var socksBridgeUpstreamUrl = "";
function closeSocksBridge() {
  if (socksBridgeServer) {
    try {
      socksBridgeServer.close();
    } catch {
    }
    socksBridgeServer = null;
  }
  socksBridgePort = 0;
  socksBridgeUpstreamUrl = "";
}
function dialThroughSocks5(proxyParsed, destHost, destPort, timeoutMs = 5500) {
  return new Promise((resolve, reject) => {
    const proxyHost = proxyParsed.hostname.replace(/^\[|\]$/g, "");
    const proxyPort = Number(proxyParsed.port || 1080);
    const username = decodeURIComponent(proxyParsed.username || "");
    const password = decodeURIComponent(proxyParsed.password || "");
    let settled = false;
    const sock = net2.createConnection({ host: proxyHost, port: proxyPort, timeout: timeoutMs });
    const fail = (err) => {
      if (settled) return;
      settled = true;
      sock.destroy();
      reject(err);
    };
    sock.on("error", fail);
    sock.on("timeout", () => fail(new Error("SOCKS5 bridge timeout")));
    const readExact = (bytesNeeded) => new Promise((res, rej) => {
      let buf = Buffer.alloc(0);
      const onData = (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        if (buf.length >= bytesNeeded) {
          cleanup();
          if (buf.length > bytesNeeded) {
            sock.unshift(buf.subarray(bytesNeeded));
          }
          res(buf.subarray(0, bytesNeeded));
        }
      };
      const onErr = (e) => {
        cleanup();
        rej(e);
      };
      const onClose = () => {
        cleanup();
        rej(new Error("SOCKS5 socket closed early"));
      };
      const cleanup = () => {
        sock.off("data", onData);
        sock.off("error", onErr);
        sock.off("close", onClose);
      };
      sock.on("data", onData);
      sock.once("error", onErr);
      sock.once("close", onClose);
    });
    sock.once("connect", async () => {
      try {
        const useUserPass = Boolean(username || password);
        const methods = useUserPass ? Buffer.from([5, 2, 0, 2]) : Buffer.from([5, 1, 0]);
        sock.write(methods);
        const greeting = await readExact(2);
        if (greeting[0] !== 5 || greeting[1] === 255) {
          throw new Error("SOCKS5 auth method rejected");
        }
        if (greeting[1] === 2) {
          const uBuf = Buffer.from(username, "utf8");
          const pBuf = Buffer.from(password, "utf8");
          if (uBuf.length > 255 || pBuf.length > 255) throw new Error("SOCKS5 credentials too long");
          const authPacket = Buffer.concat([
            Buffer.from([1, uBuf.length]),
            uBuf,
            Buffer.from([pBuf.length]),
            pBuf
          ]);
          sock.write(authPacket);
          const authResp = await readExact(2);
          if (authResp[1] !== 0) {
            throw new Error("SOCKS5 username/password rejected");
          }
        }
        const hostBuf = Buffer.from(destHost, "utf8");
        if (hostBuf.length === 0 || hostBuf.length > 255) throw new Error("Invalid destination host");
        const portBuf = Buffer.alloc(2);
        portBuf.writeUInt16BE(destPort, 0);
        const reqPacket = Buffer.concat([
          Buffer.from([5, 1, 0, 3, hostBuf.length]),
          hostBuf,
          portBuf
        ]);
        sock.write(reqPacket);
        const repHead = await readExact(4);
        if (repHead[0] !== 5 || repHead[1] !== 0) {
          throw new Error(`SOCKS5 CONNECT rejected (${repHead[1]})`);
        }
        const atyp = repHead[3];
        if (atyp === 1) await readExact(6);
        else if (atyp === 4) await readExact(18);
        else if (atyp === 3) {
          const lenB = await readExact(1);
          await readExact(lenB[0] + 2);
        }
        if (!settled) {
          settled = true;
          sock.setTimeout(0);
          sock.off("error", fail);
          resolve(sock);
        }
      } catch (err) {
        fail(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
}
function ensureSocksToHttpBridge(proxyUrl) {
  if (socksBridgeServer && socksBridgePort > 0 && socksBridgeUpstreamUrl === proxyUrl) {
    return socksBridgePort;
  }
  closeSocksBridge();
  let parsedProxy;
  try {
    parsedProxy = new URL(proxyUrl);
  } catch {
    return 0;
  }
  const server = net2.createServer((clientSock) => {
    let headerBuf = Buffer.alloc(0);
    const onData = async (chunk) => {
      headerBuf = Buffer.concat([headerBuf, chunk]);
      const sepIdx = headerBuf.indexOf("\r\n\r\n");
      if (sepIdx === -1) {
        if (headerBuf.length > 16384) clientSock.destroy();
        return;
      }
      clientSock.off("data", onData);
      const rawHead = headerBuf.subarray(0, sepIdx).toString("latin1");
      const remainder = headerBuf.subarray(sepIdx + 4);
      const firstLine = rawHead.split("\r\n")[0] || "";
      const [method = "", target = ""] = firstLine.split(" ");
      let destHost = "";
      let destPort = 80;
      if (method.toUpperCase() === "CONNECT") {
        const idx = target.lastIndexOf(":");
        destHost = idx > 0 ? target.slice(0, idx) : target;
        destPort = idx > 0 ? Number(target.slice(idx + 1)) || 443 : 443;
      } else {
        try {
          const u = new URL(target);
          destHost = u.hostname;
          destPort = Number(u.port || (u.protocol === "https:" ? 443 : 80));
        } catch {
          clientSock.end("HTTP/1.1 400 Bad Request\r\n\r\n");
          return;
        }
      }
      const cleanDestHost = destHost.replace(/^\[|\]$/g, "").toLowerCase();
      if (!cleanDestHost || isDisallowedHostnameSyntax(cleanDestHost) || net2.isIP(cleanDestHost) && isPrivateIpAddress(cleanDestHost)) {
        clientSock.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      try {
        const upstreamSock = await dialThroughSocks5(parsedProxy, cleanDestHost, destPort);
        if (method.toUpperCase() === "CONNECT") {
          clientSock.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        } else {
          const u = new URL(target);
          const relTarget = `${u.pathname || "/"}${u.search || ""}`;
          const lines = rawHead.split("\r\n");
          lines[0] = `${method} ${relTarget} HTTP/1.1`;
          const filteredLines = lines.filter((l) => !/^proxy-/i.test(l));
          upstreamSock.write(filteredLines.join("\r\n") + "\r\n\r\n");
        }
        if (remainder.length > 0) upstreamSock.write(remainder);
        clientSock.pipe(upstreamSock);
        upstreamSock.pipe(clientSock);
        const destroyBoth = () => {
          clientSock.destroy();
          upstreamSock.destroy();
        };
        clientSock.on("error", destroyBoth);
        upstreamSock.on("error", destroyBoth);
      } catch {
        clientSock.end("HTTP/1.1 502 Bad Gateway\r\n\r\n");
      }
    };
    clientSock.on("data", onData);
    clientSock.on("error", () => {
    });
  });
  server.listen(0, "127.0.0.1");
  const addr = server.address();
  if (addr && typeof addr === "object") {
    socksBridgeServer = server;
    socksBridgePort = addr.port;
    socksBridgeUpstreamUrl = proxyUrl;
    server.unref?.();
    return socksBridgePort;
  }
  server.close();
  return 0;
}
function createDispatcherForProxy(proxyUrl) {
  const existing = dispatcherCache.get(proxyUrl);
  if (existing) return existing;
  const normalizedForUndici = proxyUrl.replace(/^socks5h:\/\//i, "socks5://");
  const agent = /^socks5/i.test(normalizedForUndici) ? new Socks5ProxyAgent(normalizedForUndici) : new ProxyAgent({
    uri: normalizedForUndici,
    requestTls: { rejectUnauthorized: false }
  });
  if (dispatcherCache.size > 8) {
    const firstKey = dispatcherCache.keys().next().value;
    if (firstKey) dispatcherCache.delete(firstKey);
  }
  dispatcherCache.set(proxyUrl, agent);
  return agent;
}
function shouldRouteThroughSpainProxy(targetUrl) {
  if (!state.enabled || !state.proxyUrl || state.scope === "off") return false;
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || host === "127.0.0.1" || host === "::1") {
    return false;
  }
  if (BYPASS_PROXY_HOST_PATTERNS.some((rx) => rx.test(host)) || CHINA_BYPASS_PROXY_PATTERNS.some((rx) => rx.test(host)) || /\/gslb\/(?:dsdq|zbdq)|\/live\/bfgd\//i.test(parsed.pathname)) {
    return false;
  }
  if (state.scope === "all_streaming") {
    return true;
  }
  return SPANISH_GEO_ROUTING_PATTERNS.some((rx) => rx.test(host));
}
function getSpainProxyUrlForTarget(targetUrl) {
  if (!shouldRouteThroughSpainProxy(targetUrl)) return null;
  return state.proxyUrl;
}
function getSpainProxyDispatcherForTarget(targetUrl) {
  const proxyUrl = getSpainProxyUrlForTarget(targetUrl);
  if (!proxyUrl) return void 0;
  return createDispatcherForProxy(proxyUrl);
}
function getSpainFfmpegHttpProxyArgs(targetUrl) {
  const proxyUrl = getSpainProxyUrlForTarget(targetUrl);
  if (!proxyUrl) return [];
  if (/^https?:\/\//i.test(proxyUrl)) {
    return ["-http_proxy", proxyUrl];
  }
  if (/^socks5h?:\/\//i.test(proxyUrl) && !process.env.VITEST) {
    const port = ensureSocksToHttpBridge(proxyUrl);
    if (port > 0) {
      return ["-http_proxy", `http://127.0.0.1:${port}`];
    }
  }
  return [];
}

// server/utils/tlsFetch.ts
var DNS_TTL_MS = 6e4;
var dnsLookupCache = new LruTtlCache(300, DNS_TTL_MS);
var strictUndiciPoolAgent = new UndiciAgent({
  connections: 64,
  pipelining: 1,
  keepAliveTimeout: 3e4,
  keepAliveMaxTimeout: 6e4,
  connect: {
    rejectUnauthorized: true,
    timeout: 4e3
  }
});
function cachedDnsLookup(hostname, options, callback) {
  const cb = typeof options === "function" ? options : callback;
  if (!cb) return;
  const opts = typeof options === "function" ? {} : typeof options === "number" ? { family: options } : options || {};
  const wantAll = Boolean(opts.all);
  const reqFamily = Number(opts.family || 4) === 6 ? 6 : 4;
  const cacheKey = `${hostname.toLowerCase()}|${reqFamily}`;
  const cached = dnsLookupCache.get(cacheKey);
  if (cached && cached.length > 0) {
    queueMicrotask(() => {
      if (wantAll) {
        cb(null, cached);
      } else {
        cb(null, cached[0].address, cached[0].family);
      }
    });
    return;
  }
  dns2.lookup(hostname, { ...opts, all: true, family: reqFamily }, (err, addresses) => {
    if (!err && Array.isArray(addresses) && addresses.length > 0) {
      dnsLookupCache.set(cacheKey, addresses);
      if (wantAll) {
        cb(null, addresses);
      } else {
        cb(null, addresses[0].address, addresses[0].family);
      }
      return;
    }
    dns2.lookup(hostname, opts, cb);
  });
}
var strictHttpsAgent = new https.Agent({
  rejectUnauthorized: true,
  keepAlive: true,
  keepAliveMsecs: 15e3,
  maxSockets: 64,
  lookup: cachedDnsLookup
});
var tlsRelaxedAgent = new https.Agent({
  rejectUnauthorized: false,
  keepAlive: true,
  keepAliveMsecs: 15e3,
  maxSockets: 64,
  lookup: cachedDnsLookup
});
var plainHttpAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 15e3,
  maxSockets: 64,
  lookup: cachedDnsLookup
});
var STREAMING_TLS_RELAX_PATTERNS = [
  /(\.|^)stmify\.com$/i,
  /(\.|^)footunder\.online$/i,
  /(\.|^)7odxv0l067ka\.net$/i,
  /(\.|^)futlivehd\.com$/i,
  /(\.|^)streamxhd\.(sbs|st)$/i,
  /(\.|^)rojadirectv\.live$/i,
  /(\.|^)movidy\.(work|pw|tv|ws)$/i,
  /(\.|^)bingetrix\.(sc|to|sx|cc)$/i,
  /(\.|^)vidhide/i,
  /(\.|^)embed69/i,
  /(\.|^)filemoon/i,
  /(\.|^)streamwish/i,
  /(\.|^)dood/i,
  /(\.|^)mixdrop/i,
  /(\.|^)lulustream/i,
  /(\.|^)earnvids/i,
  /(\.|^)gnula/i,
  /(\.|^)vest/i,
  /(\.|^)ok\.ru$/i,
  /(\.|^)vk\.com$/i,
  /(\.|^)tilinhd\.lol$/i
];
var EXTRA_TLS_RELAX_HOSTS = new Set(
  String(process.env.MEDIA_TLS_RELAX_HOSTS || "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)
);
var DIRECT_IPV4_HTTPS_HOSTS = new LruTtlCache(400, 6 * 60 * 60 * 1e3);
var PROACTIVE_DIRECT_IPV4_PATTERNS = [
  /(\.|^)footunder\.online$/i,
  /(\.|^)7odxv0l067ka\.net$/i,
  /(\.|^)futlivehd\.com$/i,
  /(\.|^)streamxhd\.(sbs|st)$/i,
  /(\.|^)rojadirectv\.live$/i,
  /(\.|^)tilinhd\.lol$/i
];
var STRICT_TLS_ONLY_HOSTS = [
  /(\.|^)googleapis\.com$/i,
  /(\.|^)google\.com$/i,
  /(\.|^)firebaseio\.com$/i,
  /(\.|^)themoviedb\.org$/i,
  /(\.|^)tmdb\.org$/i,
  /(\.|^)github\.com$/i,
  /(\.|^)githubusercontent\.com$/i
];
function shouldRelaxStreamingTls(hostname) {
  const clean = hostname.toLowerCase().replace(/\.$/, "");
  if (STRICT_TLS_ONLY_HOSTS.some((rx) => rx.test(clean))) return false;
  if (EXTRA_TLS_RELAX_HOSTS.has(clean)) return true;
  return STREAMING_TLS_RELAX_PATTERNS.some((rx) => rx.test(clean));
}
function shouldUseDirectIpv4Http(hostname) {
  const clean = hostname.toLowerCase().replace(/\.$/, "");
  if (STRICT_TLS_ONLY_HOSTS.some((rx) => rx.test(clean))) return false;
  if (DIRECT_IPV4_HTTPS_HOSTS.has(clean)) return true;
  return PROACTIVE_DIRECT_IPV4_PATTERNS.some((rx) => rx.test(clean));
}
function isTlsCertificateError(err) {
  const msg = err instanceof Error ? `${err.message} ${String(err.cause?.code || "")} ${String(err.cause?.message || "")}` : String(err || "");
  return /UNABLE_TO_VERIFY_LEAF_SIGNATURE|CERT_HAS_EXPIRED|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|ERR_TLS_CERT_ALTNAME_INVALID|unable to verify the first certificate/i.test(
    msg
  );
}
function isUndiciTimeoutOrConnectError(err) {
  const msg = err instanceof Error ? `${err.name} ${err.message} ${String(err.cause?.code || "")}` : String(err || "");
  return /TimeoutError|AbortError|aborted due to timeout|ETIMEDOUT|ECONNRESET|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT/i.test(
    msg
  );
}
function createDecompressedWebStream(res, contentEncoding, onAbortCleanup) {
  let decompressor = null;
  let stream = res;
  if (contentEncoding === "gzip") {
    decompressor = zlib.createGunzip();
    res.pipe(decompressor);
    stream = decompressor;
  } else if (contentEncoding === "deflate") {
    decompressor = zlib.createInflate();
    res.pipe(decompressor);
    stream = decompressor;
  } else if (contentEncoding === "br") {
    decompressor = zlib.createBrotliDecompress();
    res.pipe(decompressor);
    stream = decompressor;
  }
  let settled = false;
  let onData = null;
  let onEnd = null;
  let onResClose = null;
  const detachDataListeners = () => {
    if (onData) {
      stream.off("data", onData);
      onData = null;
    }
    if (onEnd) {
      stream.off("end", onEnd);
      onEnd = null;
    }
    if (onResClose) {
      res.off("close", onResClose);
      onResClose = null;
    }
  };
  const destroyStreams = () => {
    if (decompressor) {
      try {
        res.unpipe(decompressor);
      } catch {
      }
      if (!decompressor.destroyed) {
        decompressor.destroy();
      }
    }
    if (!res.destroyed) {
      res.destroy();
    }
  };
  return new ReadableStream({
    start(controller) {
      const closeOnce = () => {
        if (settled) return;
        settled = true;
        detachDataListeners();
        try {
          controller.close();
        } catch {
        }
        onAbortCleanup();
      };
      const errorOnce = (err) => {
        if (settled) return;
        settled = true;
        detachDataListeners();
        destroyStreams();
        try {
          controller.error(err);
        } catch {
        }
        onAbortCleanup();
      };
      onData = (chunk) => {
        if (settled) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        if (buf.length === 0) return;
        try {
          controller.enqueue(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
          if (controller.desiredSize !== null && controller.desiredSize <= 0) {
            stream.pause();
          }
        } catch {
          settled = true;
          detachDataListeners();
          destroyStreams();
          onAbortCleanup();
        }
      };
      onEnd = () => {
        closeOnce();
      };
      const onStreamError = (err) => {
        if (settled) return;
        errorOnce(err);
      };
      const onResError = (err) => {
        if (settled) return;
        errorOnce(err);
      };
      onResClose = () => {
        if (!settled && res.complete === false) {
          errorOnce(new Error("Upstream response closed prematurely"));
          return;
        }
        if (!decompressor) {
          closeOnce();
        } else {
          onAbortCleanup();
        }
      };
      stream.on("error", onStreamError);
      if (decompressor) {
        res.on("error", onResError);
      }
      stream.on("data", onData);
      stream.once("end", onEnd);
      res.once("close", onResClose);
      if (stream.readableEnded) {
        closeOnce();
      }
    },
    pull() {
      if (!settled && stream.isPaused()) {
        stream.resume();
      }
    },
    cancel() {
      if (settled) return;
      settled = true;
      detachDataListeners();
      destroyStreams();
      onAbortCleanup();
    }
  });
}
function relaxedHttpsRequest(targetUrl, options) {
  const timeoutMs = options.timeoutMs ?? 12e3;
  const redirectCount = options.redirectCount ?? 0;
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new DOMException("The operation was aborted.", "AbortError"));
      return;
    }
    const isHttps = targetUrl.protocol === "https:";
    const mod = isHttps ? https : http;
    let settled = false;
    let req = null;
    const onExternalAbort = () => {
      if (req && !req.destroyed) {
        req.destroy(new DOMException("The operation was aborted.", "AbortError"));
      }
      if (!settled) {
        settled = true;
        reject(new DOMException("The operation was aborted.", "AbortError"));
      }
    };
    options.signal?.addEventListener("abort", onExternalAbort, { once: true });
    const cleanupSignal = () => {
      options.signal?.removeEventListener("abort", onExternalAbort);
    };
    req = mod.request(
      targetUrl,
      {
        method: options.method || "GET",
        headers: options.headers,
        family: 4,
        lookup: cachedDnsLookup,
        timeout: timeoutMs,
        agent: isHttps ? options.rejectUnauthorized === false ? tlsRelaxedAgent : strictHttpsAgent : plainHttpAgent,
        ...isHttps && options.rejectUnauthorized === false ? { rejectUnauthorized: false } : {}
      },
      (res) => {
        const status = res.statusCode || 502;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location && redirectCount < 5) {
          res.resume();
          cleanupSignal();
          settled = true;
          const nextUrl = new URL(res.headers.location, targetUrl);
          assertSafeProxyUrl(nextUrl.toString()).then(
            (safeNextUrl) => relaxedHttpsRequest(safeNextUrl, {
              ...options,
              method: status === 303 ? "GET" : options.method,
              redirectCount: redirectCount + 1
            })
          ).then(resolve).catch(reject);
          return;
        }
        const enc = String(res.headers["content-encoding"] || "").toLowerCase();
        const respHeaders = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          const lowerK = k.toLowerCase();
          if (lowerK === "content-encoding" || lowerK === "transfer-encoding") continue;
          if (Array.isArray(v)) respHeaders.set(k, v.join(", "));
          else if (typeof v === "string") respHeaders.set(k, v);
        }
        settled = true;
        const bodyStream = options.method === "HEAD" ? null : createDecompressedWebStream(res, enc, cleanupSignal);
        if (options.method === "HEAD") {
          res.resume();
          cleanupSignal();
        }
        const response = new Response(bodyStream, {
          status,
          statusText: res.statusMessage || "",
          headers: respHeaders
        });
        try {
          Object.defineProperty(response, "url", { value: targetUrl.toString() });
        } catch {
        }
        resolve(response);
      }
    );
    req.on("timeout", () => {
      req?.destroy(new Error(`Upstream timeout after ${timeoutMs}ms`));
    });
    req.on("error", (err) => {
      cleanupSignal();
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    if (options.body) req.write(options.body);
    req.end();
  });
}
async function streamingFetch(rawUrl, init = {}) {
  const parsed = new URL(rawUrl);
  const timeoutMs = init.timeoutMs ?? 12e3;
  const signal = init.signal ?? AbortSignal.timeout(timeoutMs);
  const normalizeHeaders = () => {
    const out = {};
    if (!init.headers) return out;
    if (init.headers instanceof Headers) {
      init.headers.forEach((v, k) => {
        out[k] = v;
      });
    } else if (Array.isArray(init.headers)) {
      for (const [k, v] of init.headers) out[k] = v;
    } else {
      Object.assign(out, init.headers);
    }
    return out;
  };
  const isAllowlistedForTlsRelax = init.allowTlsFallback !== false && parsed.protocol === "https:" && shouldRelaxStreamingTls(parsed.hostname);
  const spainDispatcher = getSpainProxyDispatcherForTarget(parsed.toString());
  if (spainDispatcher) {
    const proxiedRes = await undiciFetch2(parsed.toString(), {
      ...init,
      dispatcher: spainDispatcher,
      signal
    });
    return proxiedRes;
  }
  if (shouldUseDirectIpv4Http(parsed.hostname)) {
    return relaxedHttpsRequest(parsed, {
      method: init.method || "GET",
      headers: normalizeHeaders(),
      body: typeof init.body === "string" || Buffer.isBuffer(init.body) ? init.body : void 0,
      timeoutMs,
      signal,
      rejectUnauthorized: parsed.protocol === "https:" ? !isAllowlistedForTlsRelax : void 0
    });
  }
  try {
    const res = await undiciFetch2(parsed.toString(), {
      ...init,
      dispatcher: strictUndiciPoolAgent,
      signal
    });
    return res;
  } catch (err) {
    if (init.signal?.aborted) {
      throw err;
    }
    const canFallbackToIpv4 = parsed.protocol === "http:" || isUndiciTimeoutOrConnectError(err) || isAllowlistedForTlsRelax && isTlsCertificateError(err);
    if (canFallbackToIpv4) {
      DIRECT_IPV4_HTTPS_HOSTS.set(parsed.hostname.toLowerCase().replace(/\.$/, ""), true);
      logger.debug({ host: parsed.hostname, protocol: parsed.protocol }, "streaming_ipv4_pool_fallback");
      return relaxedHttpsRequest(parsed, {
        method: init.method || "GET",
        headers: normalizeHeaders(),
        body: typeof init.body === "string" || Buffer.isBuffer(init.body) ? init.body : void 0,
        timeoutMs,
        signal,
        rejectUnauthorized: parsed.protocol === "https:" ? !isAllowlistedForTlsRelax : void 0
      });
    }
    throw err;
  }
}

// server/extractors/httpHelperParts/curlAndH2Client.ts
var CHROME_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var TDT_DVB_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36";
var CN_IPTV_UA = "okhttp/4.12.0";
function isDvbHeadendStream(urlStr) {
  return urlStr.includes("90.163.85.113:8093");
}
function isChineseIptvStream(urlStr) {
  const lower = String(urlStr || "").toLowerCase();
  return lower.includes("38.75.136.137") || lower.includes("63.141.230.178") || lower.includes("120.76.248.139") || lower.includes("153.0.171.163") || lower.includes("223.112.114.228") || lower.includes("192.187.98.98") || lower.includes("198.204.") || lower.includes("204.12.") || lower.includes("gmxw.7766.org") || lower.includes("jdshipin.com") || lower.includes("epg.pw/stream/") || lower.includes("miguvideo.com") || lower.includes("/gslb/dsdq") || lower.includes("/gslb/zbdq") || lower.includes("/live/bfgd/");
}
function getPreferredUpstreamUa(urlStr) {
  if (isDvbHeadendStream(urlStr)) return TDT_DVB_UA;
  if (isChineseIptvStream(urlStr)) return CN_IPTV_UA;
  return CHROME_UA;
}
var easyBroadcastTokenCache = new LruTtlCache(60, 25e3);
function resolveKnownUpstreamReferer(urlStr, explicitReferer) {
  const cleanExplicit = String(explicitReferer || "").trim();
  if (/^https?:\/\//i.test(cleanExplicit)) return cleanExplicit;
  try {
    const u = new URL(urlStr);
    if (/(\.|^)stmify\.com$/i.test(u.hostname)) return "https://stmify.com/";
    if (/(\.|^)footunder\.online$/i.test(u.hostname)) return "https://footunder.online/";
    if (/(\.|^)easybroadcast\.io$/i.test(u.hostname)) return "https://snrt.player.easybroadcast.io/";
    if (/(\.|^)akamaized\.net$/i.test(u.hostname) && /\/2m_monde\//i.test(u.pathname)) {
      return "http://www.radio2m.ma/";
    }
    if (/(\.|^)usnlive\.com$/i.test(u.hostname)) return "https://usnewson.com/";
    if (/(\.|^)(rousav\.tech|vidbolt\.(?:st|xyz)|johndoesdmc\.workers\.dev)$/i.test(u.hostname)) {
      return "https://vidbolt.st/";
    }
    if (/(\.|^)(dailymotion\.com|dmcdn\.net|dai\.ly)$/i.test(u.hostname)) {
      return "https://www.dailymotion.com/";
    }
    if (/(\.|^)(elahmad\.(?:ru|store)|glwiz\.com|mangomolo\.com)$/i.test(u.hostname)) {
      return "https://www.elahmad.ru/";
    }
  } catch {
  }
  return "";
}
function buildHlsProxyUrl(rawM3u8Url, referer, transcodeAudio = false, originPrefix = "") {
  const needsAac = transcodeAudio || isDvbHeadendStream(rawM3u8Url);
  const { tok, exp } = signMediaProxyParams({
    url: rawM3u8Url,
    referer: referer || "",
    aac: needsAac
  });
  return `${originPrefix}/api/hls-proxy/stream.m3u8?url=${encodeURIComponent(rawM3u8Url)}&referer=${encodeURIComponent(referer)}${needsAac ? "&aac=1" : ""}${originPrefix ? "&abs=1" : ""}&exp=${exp}&tok=${encodeURIComponent(tok)}`;
}
function buildTsProxyUrl(rawMediaUrl, referer, transcodeAudio = false, originPrefix = "") {
  const isMp4Segment = /\.(m4s|mp4|cmfv|cmfa)(\?|$)/i.test(rawMediaUrl) || /\/segs\/[^/]+\/init\./i.test(rawMediaUrl);
  const ext = isMp4Segment ? "segment.m4s" : "segment.ts";
  const needsAac = !isMp4Segment && (transcodeAudio || isDvbHeadendStream(rawMediaUrl));
  const { tok, exp } = signMediaProxyParams({
    url: rawMediaUrl,
    referer: referer || "",
    aac: needsAac
  });
  return `${originPrefix}/api/ts-proxy/${ext}?url=${encodeURIComponent(rawMediaUrl)}&referer=${encodeURIComponent(referer)}${needsAac ? "&aac=1" : ""}&exp=${exp}&tok=${encodeURIComponent(tok)}`;
}
var tlsFallbackHostsCache = new LruTtlCache(500, 6 * 60 * 60 * 1e3);
function h2GetRaw(targetUrl, headers = {}, maxTimeSec = 6, redirectsLeft = 4, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      return reject(new DOMException("The operation was aborted.", "AbortError"));
    }
    let u;
    try {
      u = new URL(targetUrl);
    } catch (err) {
      return reject(err);
    }
    if (u.protocol !== "https:") {
      streamingFetch(targetUrl, {
        headers,
        timeoutMs: maxTimeSec * 1e3,
        signal
      }).then(async (r) => ({
        buf: Buffer.from(await r.arrayBuffer()),
        effectiveUrl: r.url || targetUrl,
        status: r.status
      })).then(resolve).catch(reject);
      return;
    }
    const client = http2.connect(u.origin, { rejectUnauthorized: false });
    let settled = false;
    let overallTimer = null;
    const clearOverallTimer = () => {
      if (overallTimer) {
        clearTimeout(overallTimer);
        overallTimer = null;
      }
      if (signal && onAbort) {
        signal.removeEventListener("abort", onAbort);
      }
    };
    const finishErr = (err) => {
      if (settled) return;
      settled = true;
      clearOverallTimer();
      try {
        client.destroy();
      } catch {
      }
      reject(err);
    };
    const onAbort = () => {
      finishErr(new DOMException("The operation was aborted.", "AbortError"));
    };
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
    overallTimer = setTimeout(() => {
      finishErr(new Error(`HTTP/2 connect/request timeout after ${maxTimeSec}s`));
    }, maxTimeSec * 1e3);
    overallTimer.unref?.();
    client.on("error", finishErr);
    const reqHeaders = {
      ":method": "GET",
      ":path": u.pathname + u.search,
      ":scheme": "https",
      ":authority": u.host,
      "user-agent": CHROME_UA,
      "accept-encoding": "gzip, deflate, br"
    };
    for (const [k, v] of Object.entries(headers)) {
      if (v) reqHeaders[k.toLowerCase()] = v;
    }
    const req = client.request(reqHeaders);
    let status = 0;
    let locationHeader = "";
    let contentEncoding = "";
    const chunks = [];
    req.on("response", (resHeaders) => {
      status = Number(resHeaders[":status"] || 0);
      locationHeader = String(resHeaders["location"] || "");
      contentEncoding = String(resHeaders["content-encoding"] || "").toLowerCase();
    });
    req.on("data", (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    const finalize = () => {
      if (settled) return;
      settled = true;
      clearOverallTimer();
      try {
        client.close();
      } catch {
      }
      if ([301, 302, 303, 307, 308].includes(status) && locationHeader && redirectsLeft > 0) {
        const nextUrl = new URL(locationHeader, targetUrl).href;
        h2GetRaw(nextUrl, headers, maxTimeSec, redirectsLeft - 1, signal).then(resolve).catch(reject);
        return;
      }
      let rawBuf = Buffer.concat(chunks);
      try {
        if (contentEncoding.includes("br")) {
          rawBuf = zlib2.brotliDecompressSync(rawBuf);
        } else if (contentEncoding.includes("gzip")) {
          rawBuf = zlib2.gunzipSync(rawBuf);
        } else if (contentEncoding.includes("deflate")) {
          rawBuf = zlib2.inflateSync(rawBuf);
        }
      } catch {
      }
      resolve({ buf: rawBuf, effectiveUrl: targetUrl, status });
    };
    req.on("end", finalize);
    req.on("error", (err) => {
      if (chunks.length > 0) finalize();
      else finishErr(err);
    });
    req.setTimeout(maxTimeSec * 1e3, () => {
      try {
        req.close();
      } catch {
      }
      if (chunks.length > 0) finalize();
      else finishErr(new Error("HTTP/2 request timeout"));
    });
    req.end();
  });
}
async function curlGetText(targetUrl, headers = {}, maxTimeSec = 6, preferCurlCli = false, forceIpv4 = true, signal) {
  if (signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }
  const spainProxy = getSpainProxyUrlForTarget(targetUrl);
  if (!preferCurlCli && !spainProxy) {
    try {
      const h2 = await h2GetRaw(targetUrl, headers, maxTimeSec, 4, signal);
      if (h2.buf.length > 0 && h2.status < 400) {
        return { text: h2.buf.toString("utf8"), effectiveUrl: h2.effectiveUrl };
      }
    } catch (err) {
      if (signal?.aborted || err?.name === "AbortError") {
        throw err;
      }
    }
  }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      return reject(new DOMException("The operation was aborted.", "AbortError"));
    }
    const args = [
      ...forceIpv4 ? ["-4"] : [],
      "-sS",
      "-L",
      "-k",
      "--compressed",
      "--connect-timeout",
      String(Math.min(5, Math.max(3, maxTimeSec))),
      "--max-time",
      String(maxTimeSec),
      ...spainProxy ? ["--proxy", spainProxy] : [],
      "-w",
      "\n__FINAL_URL__:%{url_effective}"
    ];
    for (const [k, v] of Object.entries(headers)) {
      if (v) args.push("-H", `${k}: ${v}`);
    }
    args.push(targetUrl);
    execFile("curl", args, { maxBuffer: 45 * 1024 * 1024, signal }, (err, stdout, stderr) => {
      if (signal?.aborted || err?.name === "AbortError") {
        return reject(new DOMException("The operation was aborted.", "AbortError"));
      }
      if (err && !stdout) {
        return reject(new Error(stderr || err.message));
      }
      const raw = String(stdout || "");
      const markerIdx = raw.lastIndexOf("\n__FINAL_URL__:");
      if (markerIdx !== -1) {
        return resolve({
          text: raw.slice(0, markerIdx),
          effectiveUrl: raw.slice(markerIdx + 15).trim() || targetUrl
        });
      }
      resolve({ text: raw, effectiveUrl: targetUrl });
    });
  });
}
async function curlGetBufferWithStatus(targetUrl, headers = {}, maxTimeSec = 7, forceIpv4 = true) {
  const effectiveHeaders = { ...headers };
  const refVal = effectiveHeaders.Referer || effectiveHeaders.referer;
  if (refVal && !effectiveHeaders.Origin && !effectiveHeaders.origin) {
    try {
      effectiveHeaders.Origin = new URL(refVal).origin;
    } catch {
    }
  }
  const spainProxy = getSpainProxyUrlForTarget(targetUrl);
  if (!spainProxy) {
    try {
      const h2 = await h2GetRaw(targetUrl, effectiveHeaders, maxTimeSec);
      if (h2.buf.length > 0 && h2.status >= 200 && h2.status < 400) {
        return { buf: h2.buf, status: h2.status };
      }
    } catch {
    }
  }
  const runCurl = (hdrs) => new Promise((resolve, reject) => {
    const marker = Buffer.from("\n__HTTP_STATUS__:");
    const args = [
      ...forceIpv4 ? ["-4"] : [],
      "-sS",
      "-L",
      "-k",
      "--connect-timeout",
      String(Math.min(7, Math.max(4, maxTimeSec))),
      "--max-time",
      String(maxTimeSec),
      ...spainProxy ? ["--proxy", spainProxy] : [],
      "-w",
      "\n__HTTP_STATUS__:%{http_code}"
    ];
    for (const [k, v] of Object.entries(hdrs)) {
      if (v) args.push("-H", `${k}: ${v}`);
    }
    args.push(targetUrl);
    execFile(
      "curl",
      args,
      { encoding: "buffer", maxBuffer: 25 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const outBuf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || "");
        const idx = outBuf.lastIndexOf(marker);
        if (idx !== -1) {
          const codeStr = outBuf.subarray(idx + marker.length).toString("utf8").trim();
          const status = parseInt(codeStr, 10) || 0;
          const body = outBuf.subarray(0, idx);
          if (status >= 200 && status < 400 && body.length > 0) {
            return resolve({ buf: body, status });
          }
          return resolve({ buf: Buffer.alloc(0), status: status || 502 });
        }
        if (err && outBuf.length === 0) {
          return reject(new Error(stderr ? stderr.toString() : err.message));
        }
        resolve({ buf: outBuf, status: outBuf.length > 0 ? 200 : 502 });
      }
    );
  });
  const first = await runCurl(headers).catch(() => ({ buf: Buffer.alloc(0), status: 0 }));
  if (first.buf.length > 0 && first.status >= 200 && first.status < 400) {
    return first;
  }
  if (first.status === 0 && forceIpv4) {
    const dual = await curlGetBufferWithStatus(targetUrl, headers, maxTimeSec, false).catch(() => ({
      buf: Buffer.alloc(0),
      status: 0
    }));
    if (dual.buf.length > 0 && dual.status >= 200 && dual.status < 400) {
      return dual;
    }
  }
  if (first.status === 400 || first.status === 401 || first.status === 403 || first.status === 406) {
    const noOriginHeaders = {};
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() !== "origin") noOriginHeaders[k] = v;
    }
    const second = await runCurl(noOriginHeaders).catch(() => ({
      buf: Buffer.alloc(0),
      status: 502
    }));
    if (second.buf.length > 0 && second.status >= 200 && second.status < 400) {
      return second;
    }
    const minimalHeaders = headers.Range ? { Range: headers.Range } : {};
    const third = await runCurl(minimalHeaders).catch(() => ({
      buf: Buffer.alloc(0),
      status: 502
    }));
    if (third.buf.length > 0 && third.status >= 200 && third.status < 400) {
      return third;
    }
  } else if (first.status >= 500 || first.status === 429 || first.status === 0) {
    await new Promise((r) => setTimeout(r, 200));
    const retry = await runCurl(headers).catch(() => ({ buf: Buffer.alloc(0), status: 502 }));
    if (retry.buf.length > 0 && retry.status >= 200 && retry.status < 400) {
      return retry;
    }
  }
  return first;
}
async function curlGetBuffer(targetUrl, headers = {}, maxTimeSec = 7) {
  const res = await curlGetBufferWithStatus(targetUrl, headers, maxTimeSec);
  return res.buf;
}
async function curlPostJsonText(url, payload, headers, maxTimeSec = 5) {
  const spainProxy = getSpainProxyUrlForTarget(url);
  return new Promise((resolve) => {
    const args = [
      "-4",
      "-sS",
      "-L",
      "-k",
      "--compressed",
      "--connect-timeout",
      String(Math.min(3, Math.max(2, maxTimeSec))),
      "--max-time",
      String(maxTimeSec),
      ...spainProxy ? ["--proxy", spainProxy] : [],
      "-X",
      "POST",
      "-H",
      "Content-Type: application/json"
    ];
    for (const [k, v] of Object.entries(headers)) {
      if (v && k.toLowerCase() !== "content-type") args.push("-H", `${k}: ${v}`);
    }
    args.push("-d", JSON.stringify(payload), url);
    execFile("curl", args, { maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      if (err && !stdout) return resolve("");
      resolve(String(stdout || ""));
    });
  });
}

// server/extractors/httpHelperParts/embedSanitizer.ts
var AD_DOMAIN_PATTERNS = [
  "doubleclick",
  "googlesyndication",
  "googleads",
  "adsterra",
  "popads",
  "popunder",
  "exoclick",
  "propeller",
  "onclickmega",
  "clickadu",
  "adcash",
  "hilltopads",
  "profitablecpmrate",
  "capitalhospitals",
  "llvpn",
  "xadsmart",
  "laguneelemong",
  "mbuqxdxsra",
  "acscdn",
  "aclib",
  "tagivi",
  "unfortunatelyejectinflected",
  "lahochat",
  "disable-devtool",
  "lcban",
  "chaldeedaws",
  "sewinramjets",
  "directdexchange",
  "bet365",
  "1xbet",
  "trafficjunky",
  "adnxs",
  "defrostgauntlet",
  "monetag",
  "galaksion",
  "juicyads",
  "trafficstars",
  "realsrv",
  "histats",
  "clckd"
];
function isBlockedAdUrl(url) {
  const lower = url.toLowerCase();
  return AD_DOMAIN_PATTERNS.some((domain) => lower.includes(domain));
}
function getRootDomain(hostname) {
  const clean = String(hostname || "").toLowerCase().replace(/^www\./, "");
  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) return clean;
  return parts.slice(-2).join(".");
}
function isAllowedSafePlayerLibraryUrl(absUrl) {
  try {
    const u = new URL(absUrl);
    const host = u.hostname.toLowerCase();
    const path5 = u.pathname.toLowerCase();
    if (host === "ajax.googleapis.com") {
      return /^\/ajax\/libs\/(jquery|hls\.js|video\.js|plyr)\//i.test(path5);
    }
    if (host === "cdnjs.cloudflare.com") {
      return /^\/ajax\/libs\/(jquery|hls\.js|video\.js|plyr|font-awesome|clappr|shaka-player|dashjs)\//i.test(
        path5
      );
    }
    if (host === "cdn.jsdelivr.net" || host === "unpkg.com") {
      return /\/(jquery|hls\.js|video\.js|plyr|clappr|artplayer|shaka-player|dashjs)(?:@|\/)/i.test(
        path5
      );
    }
    if (host === "code.jquery.com") {
      return /^\/jquery-/i.test(path5);
    }
  } catch {
    return false;
  }
  return false;
}
function sanitizeEmbedScript(rawJs, _scriptUrl = "") {
  let code = String(rawJs || "");
  if (!code) return code;
  code = code.replace(
    /if\s*\(\s*!\s*([a-zA-Z_$][\w$]*)\.current\s*&&\s*\(\s*\1\.current\s*=\s*!0\s*,\s*window\.self\s*!==\s*window\.top\s*\)\s*\)/g,
    "if(false)"
  ).replace(
    /document\.body\.(?:innerHTML|textContent|innerText)\s*=\s*(['"`])(?:(?!\1).)*?(?:Please\s+Disable\s+Sandbox|Disable\s+Sandbox|Sandbox\s*(?:is\s+)?not\s+allowed)(?:(?!\1).)*?\1/gi,
    "void 0"
  ).replace(
    /(['"`])(?:(?!\1).)*?Please\s+Disable\s+Sandbox(?:(?!\1).)*?\1/gi,
    '"Stream Ready"'
  ).replace(/window\.frameElement\b/g, "null").replace(/\.hasAttribute\(\s*(['"`])sandbox\1\s*\)/g, "&&false").replace(
    /function\s+opaqueOrigin\s*\(\s*\)\s*\{/g,
    "function opaqueOrigin(){return false;"
  ).replace(
    /function\s+sandboxVerdict\s*\(\s*\)\s*\{/g,
    "function sandboxVerdict(){return 'clean';"
  ).replace(/function\s+sandboxDeny\s*\(\s*\)\s*\{/g, "function sandboxDeny(){return;").replace(/function\s+popupsBlocked\s*\(\s*\)\s*\{/g, "function popupsBlocked(){return false;}").replace(
    /function\s+isReallySandboxed\s*\(\s*\)\s*\{/g,
    "function isReallySandboxed(){return false;}"
  ).replace(
    /function\s+Sandboxed\s*\(\s*\)\s*\{[\s\S]{0,120}?\}/gi,
    "function Sandboxed(){return false;}"
  );
  return code;
}
function sanitizeEmbedHtml(rawHtml, baseHref) {
  let html = String(rawHtml || "");
  let resolvedBaseHref = baseHref;
  const existingBaseMatch = html.match(/<base\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/i);
  if (existingBaseMatch?.[1]) {
    try {
      resolvedBaseHref = new URL(existingBaseMatch[1], baseHref).href;
    } catch {
      resolvedBaseHref = baseHref;
    }
  }
  html = html.replace(/<base\b[^>]*>/gi, "");
  let baseHost = "";
  let baseRoot = "";
  try {
    baseHost = new URL(resolvedBaseHref).hostname.toLowerCase();
    baseRoot = getRootDomain(baseHost);
  } catch {
    baseHost = "";
    baseRoot = "";
  }
  html = html.replace(/<meta[^>]+http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, "").replace(
    /<meta[^>]+name=["']?(?:clckd|monetag|juicyads|hilltopads|push-notifications|exoclick)[^"']*["']?[^>]*>/gi,
    ""
  );
  const isEmbedHostHostname = (host) => /(^|\.)(bingetrix\.sc|vidbolt\.st|ghostflix\.st|screenfetch4\.cyou|2vcdn\.skin|vidfast\.[a-z.]+|vidlink\.pro|vidsrc\.(buzz|sh|to|me|cc|xyz|in|pm)|videm\.buzz|vidrock\.[a-z.]+|vidnest\.[a-z.]+|moviesapi\.[a-z.]+|vsembed\.[a-z.]+|2embed\.cc|streamsrcs\.2embed\.cc|goodstream\.cc)$/i.test(
    host
  );
  html = html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>([\s\S]*?)<\/script>/gi,
    (full, preAttrs, src, postAttrs, tail) => {
      const rawSrc = String(src || "").trim();
      if (!rawSrc || isBlockedAdUrl(rawSrc) || /adplox|whos\.amung\.us|disable-devtool/i.test(rawSrc)) {
        return "<!-- blocked ad script -->";
      }
      try {
        const absUrl = new URL(rawSrc, resolvedBaseHref).href;
        const parsed = new URL(absUrl);
        const host = parsed.hostname.toLowerCase();
        const sameSite = Boolean(baseRoot && getRootDomain(host) === baseRoot);
        const knownPlayerHost = isEmbedHostHostname(host);
        const safePlayerCdn = isAllowedSafePlayerLibraryUrl(absUrl);
        if (!sameSite && !knownPlayerHost && !safePlayerCdn) {
          return "<!-- blocked untrusted 3p script -->";
        }
        if (knownPlayerHost && /\/_next\/static\/chunks\/|player|embed|sandbox/i.test(parsed.pathname)) {
          const proxiedSrc = `/api/embed-script?url=${encodeURIComponent(
            absUrl
          )}&referer=${encodeURIComponent(resolvedBaseHref)}`;
          const cleanedAttrs = `${preAttrs} ${postAttrs}`.replace(/\s+integrity\s*=\s*["'][^"']*["']/gi, "").replace(/\s+crossorigin(?:\s*=\s*["'][^"']*["'])?/gi, "").trim();
          return `<script ${cleanedAttrs} src="${proxiedSrc}">${tail}</script>`;
        }
      } catch {
      }
      return full;
    }
  );
  html = html.replace(/<script\b(?![^>]*\bsrc\s*=)([^>]*)>([\s\S]*?)<\/script>/gi, (_full, attrs, body) => {
    let code = String(body || "");
    const isLargePlayerScript = code.length > 4e3 || /\bvar\s+Q\s*=|Hls\b|playbtnx|iframesrc|api\.php|__next_f/i.test(code);
    if (!isLargePlayerScript && /aclib|adcash|popunder|disabledevtool|unfortunatelyejectinflected|lahochat|lcban|tagivi|defrostgauntlet|refcheck\.php|browser\s+security|potential\s+threats|onclick\s*=\s*["']?window\.open/i.test(
      code
    )) {
      return "<!-- blocked inline ad script -->";
    }
    code = sanitizeEmbedScript(code, baseHref).replace(/if\s*\(\s*Sandboxed\s*\(\s*\)\s*\)\s*throw\s*[^;]+;/gi, "").replace(/if\s*\(\s*SB\s*===\s*['"]sandboxed['"]\s*\)/g, "if(false)").replace(/SB\s*=\s*['"]sandboxed['"]\s*;/g, "SB='clean';").replace(/if\s*\(\s*isReallySandboxed\s*\(\s*\)\s*\)/g, "if(false)").replace(/if\s*\(\s*popupsBlocked\s*\(\s*\)\s*\)/g, "if(false)").replace(/Sandbox(?: is)? not allowed/gi, "Stream ready").replace(/Remove the sandbox attribute from the iframe to play the video\.?/gi, "").replace(
      /if\s*\(\s*window\s*===\s*window\.top\s*\)\s*\{[\s\S]{0,200}?window\.location\.replace\([^)]*\)\s*;?\s*\}/gi,
      ""
    );
    return `<script${attrs}>${code}</script>`;
  });
  html = html.replace(/<div\b[^>]*id\s*=\s*["']sbxErr["'][^>]*>[\s\S]*?<\/div>\s*<\/div>/gi, "").replace(/<a\b[^>]+href\s*=\s*["']https?:\/\/adplox\.com[^"']*["'][^>]*>/gi, '<a href="javascript:void(0)">').replace(/<img\b[^>]+src\s*=\s*["']https?:\/\/whos\.amung\.us[^"']*["'][^>]*>/gi, "").replace(
    /<iframe\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>/gi,
    (full, pre, iframeSrc, post) => {
      const rawSrc = String(iframeSrc || "").trim();
      if (!rawSrc || isBlockedAdUrl(rawSrc)) return "<!-- blocked ad iframe -->";
      try {
        const absUrl = new URL(rawSrc, resolvedBaseHref).href;
        const parsed = new URL(absUrl);
        const host = parsed.hostname.toLowerCase();
        const sameSite = Boolean(baseRoot && getRootDomain(host) === baseRoot);
        if (!sameSite && !isEmbedHostHostname(host)) {
          return "<!-- blocked untrusted 3p iframe -->";
        }
        const proxiedUrl = `/api/embed-proxy?url=${encodeURIComponent(absUrl)}&referer=${encodeURIComponent(
          resolvedBaseHref
        )}`;
        const cleaned = `${pre} ${post}`.replace(/\bsandbox\s*=\s*["'][^"']*["']/gi, "").trim();
        return `<iframe ${cleaned} sandbox="allow-scripts allow-same-origin allow-forms allow-presentation" src="${proxiedUrl}">`;
      } catch {
        return full;
      }
    }
  );
  const toProxiedNestedEmbed = (urlVal) => {
    const extraRef = /videm\.buzz/i.test(urlVal) ? `&referer=${encodeURIComponent("https://vidsrc.buzz/")}` : "";
    return `/api/embed-proxy?url=${encodeURIComponent(urlVal)}${extraRef}`;
  };
  html = html.replace(
    /(data-src\s*=\s*["'])(https?:\/\/(?:www\.)?(?:vidsrc\.buzz|videm\.buzz|streamsrcs\.2embed\.cc|2embed\.cc|bingetrix\.sc|vidbolt\.st)\/[^"']+)(["'])/gi,
    (_m, pre, urlVal, post) => `${pre}${toProxiedNestedEmbed(urlVal)}${post}`
  ).replace(
    /(go\s*\(\s*['"])(https?:\/\/(?:www\.)?(?:vidsrc\.buzz|videm\.buzz|streamsrcs\.2embed\.cc|2embed\.cc|bingetrix\.sc|vidbolt\.st)\/[^'"]+)(['"]\s*\))/gi,
    (_m, pre, urlVal, post) => `${pre}${toProxiedNestedEmbed(urlVal)}${post}`
  );
  const safeBaseLit = resolvedBaseHref.replace(/"/g, "&quot;");
  const guardScript = `<base href="${safeBaseLit}">
<style>#sbxErr,#lhb,[id*="adplox"],[class*="popunder"]{display:none!important;visibility:hidden!important;pointer-events:none!important;}</style>
<script>(function(){
  var __BASE=${JSON.stringify(resolvedBaseHref)};
  var __PAGE=${JSON.stringify(baseHref)};
  var __BASE_ORIGIN='';
  var __BASE_ROOT=${JSON.stringify(baseRoot)};
  try{__BASE_ORIGIN=new URL(__BASE).origin;}catch(e){}
  var __EMBED_HOST_RE=/(^|\\.)(bingetrix\\.sc|vidbolt\\.st|ghostflix\\.st|screenfetch4\\.cyou|2vcdn\\.skin|vidfast\\.[a-z.]+|vidlink\\.pro|vidsrc\\.(buzz|sh|to|me|cc|xyz|in|pm)|videm\\.buzz|vidrock\\.[a-z.]+|vidnest\\.[a-z.]+|moviesapi\\.[a-z.]+|vsembed\\.[a-z.]+|2embed\\.cc|streamsrcs\\.2embed\\.cc|goodstream\\.cc|relay\\.videm\\.buzz)$/i;
  function __rootDom(h){var p=String(h||'').toLowerCase().replace(/^www\\./,'').split('.').filter(Boolean);return p.length<=2?p.join('.'):p.slice(-2).join('.');}
  function __isTrustedScriptUrl(raw){
    try{
      if(!raw)return true;
      var s=String(raw).trim();
      if(!s||s.indexOf('blob:')===0||s.indexOf('data:')===0||s.indexOf('/api/')===0||s.indexOf(location.origin+'/api/')===0)return true;
      var u=new URL(s,document.baseURI||__BASE);
      var h=u.hostname.toLowerCase();
      if(h===location.hostname||(__BASE_ROOT&&__rootDom(h)===__BASE_ROOT)||__EMBED_HOST_RE.test(h))return true;
      if((h==='ajax.googleapis.com'||h==='cdnjs.cloudflare.com'||h==='cdn.jsdelivr.net'||h==='unpkg.com'||h==='code.jquery.com')&&/(jquery|hls\\.js|video\\.js|plyr|clappr|artplayer|shaka-player|dashjs)/i.test(u.pathname))return true;
      return false;
    }catch(e){return false;}
  }
  function __toRelay(raw){
    try{
      if(raw===undefined||raw===null)return raw;
      var s=String(raw);
      if(!s||s.indexOf('blob:')===0||s.indexOf('data:')===0||s.indexOf('javascript:')===0)return s;
      if(s.indexOf(location.origin+'/api/')===0||s.indexOf('/api/')===0)return s;
      var abs=new URL(s,document.baseURI||__BASE).href;
      var u=new URL(abs);
      if(u.origin===location.origin&&u.pathname.indexOf('/api/')===0)return s;
      var isEmbedHost=__EMBED_HOST_RE.test(u.hostname);
      var isApiOrStream=/(\\/api\\.php|\\/_stream\\b|\\/p\\/muh\\/|\\.m3u8(\\?|$))/i.test(u.pathname);
      if(u.origin===__BASE_ORIGIN||isEmbedHost||isApiOrStream){
        return location.origin+'/api/embed-fetch?url='+encodeURIComponent(abs)+'&referer='+encodeURIComponent(__PAGE);
      }
      return abs;
    }catch(e){return raw;}
  }
  function __toScriptRelay(raw){
    try{
      if(!raw)return raw;
      var s=String(raw);
      if(s.indexOf('blob:')===0||s.indexOf('data:')===0||s.indexOf('/api/embed-script')!==-1)return s;
      if(!__isTrustedScriptUrl(s))return 'data:application/javascript,//blocked';
      var abs=new URL(s,document.baseURI||__BASE).href;
      var u=new URL(abs);
      if((u.origin===__BASE_ORIGIN||__EMBED_HOST_RE.test(u.hostname))&&/\\/_next\\/static\\/chunks\\/|player|embed|sandbox/i.test(u.pathname)){
        return location.origin+'/api/embed-script?url='+encodeURIComponent(abs)+'&referer='+encodeURIComponent(__PAGE);
      }
      return raw;
    }catch(e){return raw;}
  }
  try{window.alert=function(){};window.confirm=function(){return false;};window.prompt=function(){return null;};if(navigator&&navigator.vibrate)navigator.vibrate=function(){return false;};}catch(e){}
  try{
    Object.defineProperty(Document.prototype,'domain',{configurable:true,get:function(){return location.hostname;},set:function(){}});
  }catch(e){}
  try{
    Object.defineProperty(document,'domain',{configurable:true,get:function(){return location.hostname;},set:function(){}});
  }catch(e){}
  try{
    var __origAppendChild=Node.prototype.appendChild;
    Node.prototype.appendChild=function(node){
      if(node&&node.tagName==='SCRIPT'&&node.src&&!__isTrustedScriptUrl(node.src)){return node;}
      return __origAppendChild.apply(this,arguments);
    };
    var __origInsertBefore=Node.prototype.insertBefore;
    Node.prototype.insertBefore=function(node,ref){
      if(node&&node.tagName==='SCRIPT'&&node.src&&!__isTrustedScriptUrl(node.src)){return node;}
      return __origInsertBefore.apply(this,arguments);
    };
  }catch(e){}
  try{
    var __origCreateEl=Document.prototype.createElement;
    Document.prototype.createElement=function(tag){
      var el=__origCreateEl.apply(this,arguments);
      try{
        var tl=String(tag||'').toLowerCase();
        if(tl==='object'){
          var __objData='';
          var __objOnLoad=null;
          var __objOnErr=null;
          Object.defineProperty(el,'onerror',{configurable:true,get:function(){return __objOnErr;},set:function(fn){__objOnErr=fn;}});
          Object.defineProperty(el,'onload',{configurable:true,get:function(){return __objOnLoad;},set:function(fn){__objOnLoad=fn;}});
          var __dataDesc=Object.getOwnPropertyDescriptor(HTMLObjectElement.prototype,'data');
          if(__dataDesc&&__dataDesc.set){
            Object.defineProperty(el,'data',{configurable:true,get:function(){return __objData||(__dataDesc.get?__dataDesc.get.call(this):'');},set:function(v){__objData=String(v||'');if(__objData.indexOf('data:application/pdf')===0){setTimeout(function(){if(typeof __objOnLoad==='function')try{__objOnLoad();}catch(e){}},20);return;}return __dataDesc.set.call(this,v);}});
          }
        }
      }catch(e){}
      return el;
    };
  }catch(e){}
  try{
    var __sd=Object.getOwnPropertyDescriptor(window.HTMLScriptElement&&window.HTMLScriptElement.prototype,'src');
    if(__sd&&__sd.set&&__sd.get){
      Object.defineProperty(window.HTMLScriptElement.prototype,'src',{
        configurable:true,
        get:function(){return __sd.get.call(this);},
        set:function(v){return __sd.set.call(this,__toScriptRelay(v));}
      });
    }
    var __origSetAttr=Element.prototype.setAttribute;
    Element.prototype.setAttribute=function(name,val){
      var n=String(name||'').toLowerCase();
      if(this.tagName==='SCRIPT'&&n==='integrity')return;
      if(this.tagName==='SCRIPT'&&n==='src')return __origSetAttr.call(this,name,__toScriptRelay(val));
      if(this.tagName==='OBJECT'&&n==='data'&&String(val||'').indexOf('data:application/pdf')===0)return;
      return __origSetAttr.apply(this,arguments);
    };
  }catch(e){}
  if(typeof window.fetch==='function'){
    var __origFetch=window.fetch.bind(window);
    window.fetch=function(input,init){
      try{
        if(typeof input==='string'||input instanceof URL){
          return __origFetch(__toRelay(String(input)),init);
        }
        if(input&&typeof input==='object'&&typeof input.url==='string'){
          var nextUrl=__toRelay(input.url);
          if(nextUrl!==input.url){
            return __origFetch(new Request(nextUrl,input),init);
          }
        }
      }catch(e){}
      return __origFetch(input,init);
    };
  }
  if(window.XMLHttpRequest&&window.XMLHttpRequest.prototype){
    var __origXhrOpen=window.XMLHttpRequest.prototype.open;
    window.XMLHttpRequest.prototype.open=function(method,url){
      var args=Array.prototype.slice.call(arguments);
      if(args.length>=2&&typeof args[1]==='string'){
        args[1]=__toRelay(args[1]);
      }
      return __origXhrOpen.apply(this,args);
    };
  }
  try{
    var __td=Object.getOwnPropertyDescriptor(window.HTMLTrackElement&&window.HTMLTrackElement.prototype,'src');
    if(__td&&__td.set&&__td.get){
      Object.defineProperty(window.HTMLTrackElement.prototype,'src',{
        configurable:true,
        get:function(){return __td.get.call(this);},
        set:function(v){return __td.set.call(this,__toRelay(v));}
      });
    }
  }catch(e){}
  try{Object.defineProperty(window,'open',{value:function(){return null;},writable:false,configurable:false});}catch(e){window.open=function(){return null;};}
  try{Object.defineProperty(window,'frameElement',{configurable:true,get:function(){return null;}});}catch(e){}
  try{
    var __origInnerDesc=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');
    if(__origInnerDesc&&__origInnerDesc.set&&__origInnerDesc.get){
      Object.defineProperty(Element.prototype,'innerHTML',{
        configurable:true,
        get:function(){return __origInnerDesc.get.call(this);},
        set:function(v){
          var txt=String(v||'');
          if((this===document.body||this===document.documentElement)&&/Please\\s+Disable\\s+Sandbox|Sandbox\\s*(?:is\\s+)?not\\s+allowed|Remove\\s+the\\s+sandbox\\s+attribute/i.test(txt)){
            return txt;
          }
          return __origInnerDesc.set.call(this,v);
        }
      });
    }
  }catch(e){}
  try{window.Sandboxed=function(){return false;};window.isReallySandboxed=function(){return false;};window.sandboxVerdict=function(){return 'clean';};window.opaqueOrigin=function(){return false;};window.popupsBlocked=function(){return false;};}catch(e){}
  try{
    var __notifiedPlay=false;
    document.addEventListener('playing',function(){
      if(__notifiedPlay)return;
      __notifiedPlay=true;
      try{window.parent.postMessage({source:'naim-embed-proxy',event:'playing'},'*');}catch(e){}
    },true);
    document.addEventListener('loadeddata',function(){
      try{window.parent.postMessage({source:'naim-embed-proxy',event:'loadeddata'},'*');}catch(e){}
    },true);
  }catch(e){}
  document.addEventListener('click',function(ev){
    var el=ev.target;
    while(el&&el!==document){
      if(el.tagName==='A'&&el.getAttribute('target')==='_blank'){
        ev.preventDefault();ev.stopPropagation();return false;
      }
      el=el.parentElement;
    }
  },true);
})();</script>`;
  if (/<head\b[^>]*>/i.test(html)) {
    html = html.replace(/<head\b[^>]*>/i, (m) => `${m}
${guardScript}`);
  } else {
    html = `${guardScript}
${html}`;
  }
  return html;
}
function unwrapRelaySegmentUrl(rawSegUrl, fallbackReferer) {
  try {
    const parsed = new URL(rawSegUrl);
    const wrappedU = parsed.searchParams.get("u");
    if (wrappedU && /^https?:\/\//i.test(wrappedU)) {
      const wrappedR = parsed.searchParams.get("r");
      return {
        url: wrappedU,
        referer: wrappedR && /^https?:\/\//i.test(wrappedR) ? wrappedR : fallbackReferer
      };
    }
  } catch {
  }
  return { url: rawSegUrl, referer: fallbackReferer };
}
function rewriteVidsrcBuzzM3u8(manifestText, baseUrl, embedOrigin) {
  const lines = String(manifestText || "").split(/\r?\n/);
  let firstSegment;
  let expectingVariant = false;
  const rewrittenLines = lines.map((raw) => {
    const trimmed = raw.trim();
    if (!trimmed) return raw;
    if (trimmed.startsWith("#")) {
      if (trimmed.startsWith("#EXT-X-STREAM-INF")) {
        expectingVariant = true;
      }
      if (trimmed.includes('URI="')) {
        return raw.replace(/URI="([^"]+)"/g, (_m, uriVal) => {
          try {
            const absUri = new URL(uriVal, baseUrl).href;
            const unwrapped = unwrapRelaySegmentUrl(absUri, embedOrigin);
            if (trimmed.startsWith("#EXT-X-MEDIA") || absUri.includes(".m3u8")) {
              return `URI="${buildHlsProxyUrl(unwrapped.url, unwrapped.referer)}"`;
            }
            return `URI="${buildTsProxyUrl(unwrapped.url, unwrapped.referer)}"`;
          } catch {
            return _m;
          }
        });
      }
      return raw;
    }
    try {
      const absUrl = new URL(trimmed, baseUrl).href;
      const unwrapped = unwrapRelaySegmentUrl(absUrl, embedOrigin);
      const isPlaylist = expectingVariant || /\.m3u8(\?|$)/i.test(unwrapped.url) && !/relay\.videm\.buzz\/seg/i.test(absUrl);
      expectingVariant = false;
      if (isPlaylist) {
        return buildHlsProxyUrl(unwrapped.url, unwrapped.referer);
      }
      if (!firstSegment) {
        firstSegment = unwrapped;
      }
      return buildTsProxyUrl(unwrapped.url, unwrapped.referer);
    } catch {
      expectingVariant = false;
      return raw;
    }
  });
  return {
    rewritten: rewrittenLines.join("\n"),
    firstSegment
  };
}

// server/routes/proxies/dvbCodecProbe.ts
var probedStreamCache = new LruTtlCache(
  160,
  15 * 60 * 1e3
);
function parseFrameRateFraction(raw) {
  const s = String(raw || "").trim();
  if (!s) return 0;
  const parts = s.split("/");
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (num > 0 && den > 0) return num / den;
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function parsePositiveInt(raw) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}
function parseFfprobeStreamJson(rawJson) {
  try {
    const parsed = JSON.parse(rawJson);
    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const vStream = streams.find((s) => s.codec_type === "video");
    if (!vStream || !vStream.codec_name) {
      return null;
    }
    const aStreams = streams.filter((s) => s.codec_type === "audio");
    let selectedIdx = -1;
    const validIndices = [];
    for (let i = 0; i < aStreams.length; i++) {
      const s = aStreams[i];
      if (parsePositiveInt(s.sample_rate) > 0 && parsePositiveInt(s.channels) > 0) {
        validIndices.push(i);
      }
    }
    if (validIndices.length > 0) {
      let bestScore = -Infinity;
      for (const i of validIndices) {
        const s = aStreams[i];
        const codec = String(s.codec_name || "").toLowerCase();
        const lang = String(s.tags?.language || "").toLowerCase();
        const title = String(s.tags?.title || "").toLowerCase();
        const isAd = s.disposition?.visual_impaired === 1 || s.disposition?.comment === 1 || /\b(?:audiodescrip|audio\s*descrip|\bad\b|narraci|v\.?i\.?)\b/i.test(title);
        const isHi = s.disposition?.hearing_impaired === 1;
        let score = 0;
        if (isAd) score -= 500;
        if (isHi) score -= 80;
        if (/^(?:spa|es|esp|cas|cat|eus|glg)\b/.test(lang)) score += 120;
        else if (s.disposition?.default === 1 && !isAd) score += 45;
        if (codec === "aac" || codec === "mp3") score += 60;
        else if (codec === "eac3" || codec === "ac3") score += 25;
        else if (codec === "mp2") score += 10;
        if (parsePositiveInt(s.channels) >= 2) score += 30;
        if (parsePositiveInt(s.sample_rate) >= 44100) score += 20;
        const br = parsePositiveInt(s.bit_rate);
        if (br > 0) score += Math.min(20, Math.round(br / 32e3));
        score -= i * 0.01;
        if (score > bestScore) {
          bestScore = score;
          selectedIdx = i;
        }
      }
    }
    if (selectedIdx === -1) {
      selectedIdx = aStreams.findIndex((s) => parsePositiveInt(s.sample_rate) > 0);
    }
    if (selectedIdx === -1 && aStreams.length > 0) {
      selectedIdx = 0;
    }
    const aStream = selectedIdx >= 0 ? aStreams[selectedIdx] : void 0;
    const avgFpsVal = parseFrameRateFraction(vStream.avg_frame_rate);
    const rFpsVal = parseFrameRateFraction(vStream.r_frame_rate);
    return {
      videoCodec: String(vStream.codec_name || "").toLowerCase(),
      videoProfile: String(vStream.profile || "").trim(),
      videoLevel: Number(vStream.level || 0),
      hasBFrames: Number(vStream.has_b_frames || 0),
      hasZeroAvgFrameRate: avgFpsVal <= 0,
      pixFmt: String(vStream.pix_fmt || "").toLowerCase(),
      fieldOrder: String(vStream.field_order || "progressive").toLowerCase(),
      width: Number(vStream.width || 0),
      height: Number(vStream.height || 0),
      fps: avgFpsVal || rFpsVal || 25,
      audioCodec: String(aStream?.codec_name || "").toLowerCase(),
      audioProfile: String(aStream?.profile || "").trim(),
      hasAudio: Boolean(aStream),
      ...aStream ? {
        audioSampleRate: parsePositiveInt(aStream.sample_rate),
        audioChannels: parsePositiveInt(aStream.channels),
        audioStreamIndex: selectedIdx
      } : {}
    };
  } catch {
    return null;
  }
}
async function probeDvbStreamFromBuffer(preamble, cacheKeyUrl = "") {
  if (cacheKeyUrl) {
    const cached = probedStreamCache.get(cacheKeyUrl);
    if (cached) return cached;
  }
  if (!preamble || preamble.length < 188) return null;
  return await new Promise((resolve) => {
    let settled = false;
    const stdoutChunks = [];
    const proc = spawn(FFPROBE_BIN, [
      "-v",
      "error",
      "-f",
      "mpegts",
      "-analyzeduration",
      "1200000",
      "-probesize",
      String(preamble.length),
      "-show_streams",
      "-of",
      "json",
      "pipe:0"
    ]);
    try {
      if (proc.pid) os2.setPriority(proc.pid, 15);
    } catch {
    }
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
      }
      finish(null);
    }, 1600);
    proc.stdout?.on("data", (chunk) => stdoutChunks.push(chunk));
    proc.on("error", () => finish(null));
    proc.on("close", () => {
      const info = parseFfprobeStreamJson(Buffer.concat(stdoutChunks).toString("utf8"));
      const incompleteAudioProbe = Boolean(
        info?.hasAudio && ((info.audioSampleRate ?? 0) <= 0 || (info.audioChannels ?? 0) <= 0)
      );
      if (info && cacheKeyUrl && !incompleteAudioProbe) {
        probedStreamCache.set(cacheKeyUrl, info);
      }
      finish(info);
    });
    proc.stdin?.on("error", () => {
    });
    proc.stdin?.end(preamble);
  });
}
async function probeDvbStreamCodec(cleanUpstream, referer = "", isXtreamLive = false, onUpstreamError) {
  const cached = probedStreamCache.get(cleanUpstream);
  if (cached) return cached;
  const probeArgs = [
    "-v",
    "error",
    ...getSpainFfmpegHttpProxyArgs(cleanUpstream),
    "-user_agent",
    isXtreamLive ? "IPTVSmartersPlayer" : TDT_DVB_UA
  ];
  if (referer && /^https?:\/\//i.test(referer)) {
    probeArgs.push("-headers", `Referer: ${referer}\r
`);
  }
  probeArgs.push(
    "-rw_timeout",
    "1800000",
    "-analyzeduration",
    "550000",
    "-probesize",
    "350000",
    "-show_streams",
    "-of",
    "json",
    cleanUpstream
  );
  return await new Promise((resolve) => {
    let settled = false;
    const stdoutChunks = [];
    let stderrStr = "";
    const proc = spawn(FFPROBE_BIN, probeArgs);
    try {
      if (proc.pid) os2.setPriority(proc.pid, 15);
    } catch {
    }
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
      }
      finish(null);
    }, 1900);
    proc.stdout?.on("data", (chunk) => stdoutChunks.push(chunk));
    proc.stderr?.on("data", (chunk) => {
      stderrStr = (stderrStr + chunk.toString("utf8")).slice(-300);
    });
    proc.on("error", () => finish(null));
    proc.on("close", (code) => {
      if (code !== 0 && stdoutChunks.length === 0) {
        if (/404 not found|connection refused|502 bad gateway|timed out/i.test(stderrStr)) {
          onUpstreamError?.(stderrStr.slice(0, 120));
        }
        finish(null);
        return;
      }
      const info = parseFfprobeStreamJson(Buffer.concat(stdoutChunks).toString("utf8"));
      if (info) {
        probedStreamCache.set(cleanUpstream, info);
      }
      finish(info);
    });
  });
}
function buildDvbLiveFfmpegArgs(options) {
  const {
    cleanUpstream,
    inputUrl,
    referer,
    profile,
    isXtreamLive,
    playlistPath,
    segmentPattern,
    probe,
    disableAudio = false,
    disableAudioCopy = false
  } = options;
  const actualInput = inputUrl || cleanUpstream;
  const isPipeInput = actualInput === "pipe:0";
  const isFastProfile = profile === "fast";
  const isUhd4kStream = /\/stream\/6[4568]\//i.test(cleanUpstream) || (probe ? probe.width >= 3e3 || probe.height >= 1800 : false);
  const isInterlaced = Boolean(
    probe && /^(?:tt|bb|tb|bt|top|bottom|tff|bff)$/i.test(probe.fieldOrder)
  );
  const isHighFps = Boolean(probe && probe.fps > 31);
  const probeMissingAudioParams = Boolean(
    probe && probe.hasAudio && (probe.audioSampleRate !== void 0 && probe.audioSampleRate <= 0 || probe.audioChannels !== void 0 && probe.audioChannels <= 0)
  );
  const shouldDropAudio = Boolean(
    disableAudio || probe && !probe.hasAudio || probeMissingAudioParams
  );
  const isTizenSensitiveDvbVideo = Boolean(
    probe && ((probe.videoLevel ?? 0) > 40 || Boolean(probe.hasZeroAvgFrameRate) || /high/i.test(probe.videoProfile || "") && (probe.hasBFrames ?? 0) > 0)
  );
  const canCopyVideo = Boolean(
    probe && probe.videoCodec === "h264" && (!probe.pixFmt || /^yuvj?420p$/i.test(probe.pixFmt)) && !isInterlaced && !isHighFps && !isTizenSensitiveDvbVideo && !isUhd4kStream && !isFastProfile
  );
  const canCopyAudio = Boolean(
    !shouldDropAudio && !disableAudioCopy && canCopyVideo && probe?.hasAudio && probe.audioCodec === "aac" && Boolean(probe.audioProfile && /^(?:lc)$/i.test(probe.audioProfile)) && (probe.audioSampleRate ?? 0) >= 44100 && probe.audioChannels === 2
  );
  const ffArgs = ["-hide_banner", "-loglevel", "error"];
  if (!isPipeInput) {
    ffArgs.push(...getSpainFfmpegHttpProxyArgs(cleanUpstream));
    ffArgs.push("-user_agent", isXtreamLive ? "IPTVSmartersPlayer" : TDT_DVB_UA);
    if (referer && /^https?:\/\//i.test(referer)) {
      ffArgs.push("-headers", `Referer: ${referer}\r
`);
    }
  }
  const audioCodecArgs = shouldDropAudio ? ["-an"] : canCopyAudio ? ["-c:a", "copy"] : ["-c:a", "aac", "-ac", "2", "-ar", "48000", "-b:a", isFastProfile ? "128k" : "160k"];
  let codecArgs;
  if (canCopyVideo) {
    codecArgs = ["-c:v", "copy", "-bsf:v", "dump_extra", ...audioCodecArgs];
  } else {
    const vfParts = [];
    if (isInterlaced) {
      vfParts.push("yadif=0:-1:1");
    }
    if (isUhd4kStream || isHighFps || isTizenSensitiveDvbVideo) {
      vfParts.push("fps=25");
    }
    if (isUhd4kStream) {
      vfParts.push("scale=1920:1080:flags=bilinear");
    } else if (isFastProfile) {
      vfParts.push("scale='min(1280,iw)':-2");
    } else {
      vfParts.push("scale='min(1920,iw)':-2");
    }
    vfParts.push("format=yuv420p");
    const lock25Fps = isUhd4kStream || isHighFps || isTizenSensitiveDvbVideo;
    codecArgs = [
      "-vf",
      vfParts.join(","),
      "-c:v",
      "libx264",
      "-preset",
      isFastProfile ? "ultrafast" : "veryfast",
      ...isFastProfile ? ["-tune", "zerolatency"] : [],
      "-profile:v",
      "main",
      "-level:v",
      "4.0",
      "-pix_fmt",
      "yuv420p",
      "-bf",
      "0",
      "-crf",
      isFastProfile ? "19" : "18",
      "-maxrate",
      isFastProfile ? "3800k" : "5500k",
      "-bufsize",
      isFastProfile ? "7600k" : "11000k",
      ...lock25Fps ? ["-r", "25", "-g", "50", "-keyint_min", "25"] : ["-g", "50", "-keyint_min", "25"],
      "-sc_threshold",
      "0",
      "-force_key_frames",
      "expr:gte(t,n_forced*2)",
      "-threads",
      isFastProfile ? "1" : "2",
      ...audioCodecArgs
    ];
  }
  const audioMapSpec = probe?.audioStreamIndex !== void 0 && probe.audioStreamIndex >= 0 ? `0:a:${probe.audioStreamIndex}?` : "0:a:0?";
  ffArgs.push(
    ...isPipeInput ? ["-f", "mpegts"] : [
      ...isXtreamLive ? [] : ["-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "2"],
      "-rw_timeout",
      isXtreamLive ? "7000000" : "5000000",
      .../\.m3u8(\?|$)/i.test(cleanUpstream) ? ["-live_start_index", "-3"] : []
    ],
    "-analyzeduration",
    "1200000",
    "-probesize",
    "1500000",
    "-fflags",
    "+genpts+discardcorrupt",
    "-err_detect",
    "ignore_err",
    "-avoid_negative_ts",
    "make_zero",
    "-i",
    actualInput,
    "-map",
    "0:v:0",
    ...shouldDropAudio ? [] : ["-map", audioMapSpec],
    ...codecArgs,
    "-sn",
    "-dn",
    "-f",
    "hls",
    "-hls_init_time",
    "1",
    "-hls_time",
    "2",
    "-hls_list_size",
    "24",
    "-hls_flags",
    "delete_segments+independent_segments+omit_endlist+temp_file",
    "-hls_segment_filename",
    segmentPattern,
    playlistPath
  );
  return ffArgs;
}
async function openSingleSocketMpegTsStream(options) {
  const { cleanUpstream, referer, isXtreamLive, cachedProbe, onError } = options;
  const ac = new AbortController();
  const headers = {
    "User-Agent": isXtreamLive ? "IPTVSmartersPlayer" : TDT_DVB_UA,
    Accept: "*/*"
  };
  if (referer && /^https?:\/\//i.test(referer)) {
    headers["Referer"] = referer;
  }
  const connectTimer = setTimeout(() => {
    try {
      ac.abort();
    } catch {
    }
  }, 3200);
  try {
    const dispatcher = getSpainProxyDispatcherForTarget(cleanUpstream);
    const resp = await undiciFetch3(cleanUpstream, {
      method: "GET",
      headers,
      dispatcher,
      signal: ac.signal
    });
    if (!resp.ok || !resp.body) {
      clearTimeout(connectTimer);
      if (resp.status === 404 || resp.status >= 500) {
        onError?.(`HTTP ${resp.status}`);
      }
      try {
        await resp.body?.cancel?.();
      } catch {
      }
      return null;
    }
    clearTimeout(connectTimer);
    const reader = resp.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    const targetPreamble = cachedProbe ? 48e3 : 262144;
    const preambleDeadline = Date.now() + (cachedProbe ? 1100 : 1500);
    const readUntil = async (byteGoal) => {
      while (totalBytes < byteGoal && Date.now() < preambleDeadline) {
        let readTimer = null;
        const remainingMs = Math.max(250, preambleDeadline - Date.now());
        const readTimeout = new Promise((resolve) => {
          readTimer = setTimeout(() => resolve({ done: true, value: void 0 }), Math.min(2e3, remainingMs));
        });
        const { done, value } = await Promise.race([reader.read(), readTimeout]).finally(() => {
          if (readTimer) clearTimeout(readTimer);
        });
        if (done) break;
        if (value && value.byteLength > 0) {
          chunks.push(Buffer.from(value));
          totalBytes += value.byteLength;
        }
      }
    };
    await readUntil(targetPreamble);
    if (totalBytes < 188) {
      ac.abort();
      onError?.("Empty DVB stream");
      return null;
    }
    let preamble = Buffer.concat(chunks);
    let probe = cachedProbe || await probeDvbStreamFromBuffer(preamble, cleanUpstream);
    if (!cachedProbe && probe && probe.hasAudio && (!probe.audioSampleRate || probe.audioSampleRate <= 0) && Date.now() < preambleDeadline + 400) {
      await readUntil(totalBytes + 262144);
      preamble = Buffer.concat(chunks);
      const retryProbe = await probeDvbStreamFromBuffer(preamble, "");
      if (retryProbe && retryProbe.audioSampleRate && retryProbe.audioSampleRate > 0) {
        probe = retryProbe;
        probedStreamCache.set(cleanUpstream, retryProbe);
      }
    }
    return { reader, preamble, abortController: ac, probe };
  } catch (err) {
    clearTimeout(connectTimer);
    try {
      ac.abort();
    } catch {
    }
    onError?.(err instanceof Error ? err.message : String(err));
    return null;
  }
}
function pumpMpegTsPipeToFfmpeg(options) {
  const { pipe, stdin, isDead, onStall, reconnectFactory, readIdleTimeoutMs = 6500 } = options;
  stdin.on("error", () => {
  });
  const waitStdinReady = () => new Promise((resDrain) => {
    const onDrain = () => {
      stdin.off("close", onClose);
      resDrain(true);
    };
    const onClose = () => {
      stdin.off("drain", onDrain);
      resDrain(false);
    };
    stdin.once("drain", onDrain);
    stdin.once("close", onClose);
  });
  const readChunkWithTimeout = async (activePipe) => {
    let stallTimer = null;
    try {
      return await Promise.race([
        activePipe.reader.read(),
        new Promise((_resolve, reject) => {
          stallTimer = setTimeout(() => {
            try {
              activePipe.abortController.abort();
            } catch {
            }
            reject(new Error("MPEG-TS upstream read stall timeout"));
          }, readIdleTimeoutMs);
        })
      ]);
    } finally {
      if (stallTimer) clearTimeout(stallTimer);
    }
  };
  void (async () => {
    let activePipe = pipe;
    let consecutiveFailedReconnects = 0;
    let bytesSinceConnect = pipe.preamble.length;
    let lastReconnectAt = Date.now();
    try {
      if (!stdin.write(activePipe.preamble)) {
        if (!await waitStdinReady()) return;
      }
      while (!isDead()) {
        let readResult = null;
        try {
          readResult = await readChunkWithTimeout(activePipe);
        } catch {
          readResult = { done: true };
        }
        if (isDead()) break;
        if (!readResult || readResult.done) {
          if (bytesSinceConnect >= 65536) {
            consecutiveFailedReconnects = 0;
          }
          if (consecutiveFailedReconnects < 4 && reconnectFactory && !isDead()) {
            consecutiveFailedReconnects += 1;
            try {
              activePipe.abortController.abort();
            } catch {
            }
            const sinceLastMs = Date.now() - lastReconnectAt;
            const backoffMs = bytesSinceConnect >= 256 * 1024 && sinceLastMs >= 800 ? 120 : 350 * consecutiveFailedReconnects;
            await new Promise((r) => setTimeout(r, backoffMs));
            if (isDead()) break;
            lastReconnectAt = Date.now();
            const nextPipe = await reconnectFactory().catch(() => null);
            if (nextPipe && !isDead()) {
              activePipe = nextPipe;
              bytesSinceConnect = nextPipe.preamble.length;
              if (!stdin.write(activePipe.preamble)) {
                if (!await waitStdinReady()) break;
              }
              continue;
            }
            continue;
          }
          if (!isDead()) {
            onStall?.();
          }
          break;
        }
        if (readResult.value && readResult.value.byteLength > 0) {
          bytesSinceConnect += readResult.value.byteLength;
          if (bytesSinceConnect >= 65536) {
            consecutiveFailedReconnects = 0;
          }
          if (!stdin.write(Buffer.from(readResult.value))) {
            if (!await waitStdinReady()) break;
          }
        }
      }
    } catch {
    } finally {
      try {
        activePipe.abortController.abort();
      } catch {
      }
      try {
        stdin.end();
      } catch {
      }
    }
  })();
}

// server/routes/proxies/dvbSegmentRemuxer.ts
import os4 from "os";
import { spawn as spawn2 } from "child_process";

// server/services/runtimeMetricsCollector.ts
import os3 from "os";
import { monitorEventLoopDelay } from "perf_hooks";
var RuntimeMetricsCollector = class {
  eventLoopMonitor = null;
  lastCpuUsage = process.cpuUsage();
  lastCpuSampleAt = Date.now();
  latestCpuPercent = 0;
  httpCounters = {
    totalRequests: 0,
    errors5xx: 0,
    rateLimited429: 0,
    avgLatencyMs: 0
  };
  latencyWindow = [];
  media = {
    hlsRequests: 0,
    tsRequests: 0,
    dvbRequests: 0,
    embedRequests: 0,
    belixRequests: 0,
    musicProxyRequests: 0,
    activeMediaStreams: 0,
    totalBytesProxied: 0,
    nativeFetchSuccess: 0,
    curlFallbackCount: 0,
    directPlayEvaluated: 0,
    directPlayEligible: 0,
    vodManifestCacheHits: 0,
    dvbTranscodeSuccess: 0,
    dvbTranscodeErrors: 0
  };
  aiMetrics = {
    totalRequests: 0,
    fallbackResponses: 0,
    rateLimit429Count: 0,
    overload503Count: 0,
    liveVoiceSessions: 0
  };
  workerStats = {
    mode: "in-process",
    healthy: true,
    sweepsCompleted: 0,
    lastSweepDurationMs: 0,
    lastSweepAt: 0,
    lastError: null
  };
  clientVitals = [];
  adminEvents = [];
  latencyHistory = [];
  constructor() {
    try {
      this.eventLoopMonitor = monitorEventLoopDelay({ resolution: 20 });
      this.eventLoopMonitor.enable();
    } catch {
      this.eventLoopMonitor = null;
    }
  }
  sampleSystemTick() {
    const now = Date.now();
    const elapsedMs = Math.max(100, now - this.lastCpuSampleAt);
    const diff = process.cpuUsage(this.lastCpuUsage);
    this.lastCpuUsage = process.cpuUsage();
    this.lastCpuSampleAt = now;
    const cpuCount = Math.max(1, os3.cpus()?.length || 1);
    const totalMicros = diff.user + diff.system;
    const pct = totalMicros / (elapsedMs * 1e3 * cpuCount) * 100;
    this.latestCpuPercent = Number(Math.min(100, Math.max(0, pct)).toFixed(1));
    const mem = process.memoryUsage();
    const el = this.getEventLoopStats();
    this.latencyHistory.push({
      ts: now,
      eventLoopP95Ms: el.p95Ms,
      httpAvgMs: this.httpCounters.avgLatencyMs,
      rssMb: Math.round(mem.rss / (1024 * 1024))
    });
    if (this.latencyHistory.length > 60) {
      this.latencyHistory.shift();
    }
  }
  getEventLoopStats() {
    if (!this.eventLoopMonitor) {
      return { minMs: 0, meanMs: 0, p95Ms: 0, p99Ms: 0, maxMs: 0 };
    }
    const toMs = (ns) => Number((Math.max(0, ns) / 1e6).toFixed(2));
    return {
      minMs: toMs(this.eventLoopMonitor.min),
      meanMs: toMs(this.eventLoopMonitor.mean),
      p95Ms: toMs(this.eventLoopMonitor.percentile(95)),
      p99Ms: toMs(this.eventLoopMonitor.percentile(99)),
      maxMs: toMs(this.eventLoopMonitor.max)
    };
  }
  recordHttpRequest(statusCode, durationMs) {
    this.httpCounters.totalRequests += 1;
    if (statusCode >= 500) this.httpCounters.errors5xx += 1;
    if (statusCode === 429) this.httpCounters.rateLimited429 += 1;
    this.latencyWindow.push(Math.max(0, Math.round(durationMs)));
    if (this.latencyWindow.length > 100) this.latencyWindow.shift();
    const sum = this.latencyWindow.reduce((a, b) => a + b, 0);
    this.httpCounters.avgLatencyMs = Math.round(sum / Math.max(1, this.latencyWindow.length));
  }
  recordMediaRequest(kind, bytes = 0) {
    if (kind === "hls") this.media.hlsRequests += 1;
    else if (kind === "ts") this.media.tsRequests += 1;
    else if (kind === "dvb") this.media.dvbRequests += 1;
    else if (kind === "embed") this.media.embedRequests += 1;
    else if (kind === "belix") this.media.belixRequests += 1;
    else if (kind === "music") this.media.musicProxyRequests += 1;
    if (bytes > 0) this.media.totalBytesProxied += bytes;
  }
  adjustActiveMediaStreams(delta) {
    this.media.activeMediaStreams = Math.max(0, this.media.activeMediaStreams + delta);
  }
  recordUpstreamTransport(usedCurlFallback, bytes = 0) {
    if (usedCurlFallback) this.media.curlFallbackCount += 1;
    else this.media.nativeFetchSuccess += 1;
    if (bytes > 0) this.media.totalBytesProxied += bytes;
  }
  recordDirectPlayDecision(eligible) {
    this.media.directPlayEvaluated += 1;
    if (eligible) this.media.directPlayEligible += 1;
  }
  recordVodManifestHit() {
    this.media.vodManifestCacheHits += 1;
  }
  recordDvbTranscodeResult(ok) {
    if (ok) this.media.dvbTranscodeSuccess += 1;
    else this.media.dvbTranscodeErrors += 1;
  }
  recordAiOutcome(outcome) {
    this.aiMetrics.totalRequests += 1;
    if (outcome === "fallback") this.aiMetrics.fallbackResponses += 1;
    if (outcome === "429") this.aiMetrics.rateLimit429Count += 1;
    if (outcome === "503") this.aiMetrics.overload503Count += 1;
  }
  adjustLiveVoiceSessions(delta) {
    this.aiMetrics.liveVoiceSessions = Math.max(0, this.aiMetrics.liveVoiceSessions + delta);
  }
  updateWorkerStatus(patch) {
    Object.assign(this.workerStats, patch);
  }
  recordClientVitals(sample) {
    const entry = {
      id: `vital-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      ...sample
    };
    this.clientVitals.push(entry);
    if (this.clientVitals.length > 200) {
      this.clientVitals.shift();
    }
    return entry;
  }
  pushAdminEvent(event) {
    const entry = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      ...event
    };
    this.adminEvents.unshift(entry);
    if (this.adminEvents.length > 150) {
      this.adminEvents.pop();
    }
    return entry;
  }
  getClientVitalsSummary() {
    const byPlatform = {};
    const byVertical = {};
    for (const s of this.clientVitals) {
      byVertical[s.vertical] = (byVertical[s.vertical] || 0) + 1;
      const cur = byPlatform[s.platform] || { count: 0, avgTtfbMs: 0, avgFcpMs: 0, pwaCount: 0 };
      const nextCount = cur.count + 1;
      cur.avgTtfbMs = typeof s.ttfbMs === "number" ? Math.round((cur.avgTtfbMs * cur.count + s.ttfbMs) / nextCount) : cur.avgTtfbMs;
      cur.avgFcpMs = typeof s.fcpMs === "number" ? Math.round((cur.avgFcpMs * cur.count + s.fcpMs) / nextCount) : cur.avgFcpMs;
      if (s.standalonePwa) cur.pwaCount += 1;
      cur.count = nextCount;
      byPlatform[s.platform] = cur;
    }
    return {
      totalSamples: this.clientVitals.length,
      byPlatform,
      byVertical,
      recent: this.clientVitals.slice(-15).reverse()
    };
  }
  getSnapshot() {
    const mem = process.memoryUsage();
    return {
      ts: Date.now(),
      uptimeSec: Math.round(process.uptime()),
      nodeVersion: process.version,
      pid: process.pid,
      cpuPercent: this.latestCpuPercent,
      cpuCores: os3.cpus()?.length || 1,
      memory: {
        rssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
        heapTotalMb: Math.round(mem.heapTotal / (1024 * 1024)),
        externalMb: Math.round(mem.external / (1024 * 1024)),
        systemFreeMb: Math.round(os3.freemem() / (1024 * 1024)),
        systemTotalMb: Math.round(os3.totalmem() / (1024 * 1024))
      },
      eventLoop: this.getEventLoopStats(),
      http: { ...this.httpCounters },
      media: { ...this.media },
      ai: { ...this.aiMetrics },
      worker: { ...this.workerStats },
      latencyHistory: [...this.latencyHistory],
      recentEvents: [...this.adminEvents],
      clientVitals: this.getClientVitalsSummary()
    };
  }
};
var runtimeMetrics = new RuntimeMetricsCollector();

// server/routes/proxies/dvbSegmentRemuxer.ts
var segmentAudioIndexCache = new LruTtlCache(120, 10 * 60 * 1e3);
function getSegmentStreamGroupKey(segmentUrl) {
  try {
    const u = new URL(segmentUrl);
    const dir = u.pathname.replace(/\/[^/]+$/, "");
    return `${u.origin}${dir}`;
  } catch {
    return segmentUrl.replace(/[^/]+$/, "");
  }
}
var dvbAacSegmentCache = new LruTtlCache(
  80,
  8e4
);
var activeDvbTranscodes = 0;
var MAX_CONCURRENT_DVB_TRANSCODES = 2;
var dvbTranscodeQueue = [];
function scheduleDvbTranscode(fn, highPriority) {
  return new Promise((resolve, reject) => {
    const execTask = () => {
      activeDvbTranscodes++;
      fn().then(resolve, reject).finally(() => {
        activeDvbTranscodes = Math.max(0, activeDvbTranscodes - 1);
        const next = dvbTranscodeQueue.shift();
        if (next) next.run();
      });
    };
    if (activeDvbTranscodes < MAX_CONCURRENT_DVB_TRANSCODES) {
      execTask();
    } else if (highPriority) {
      let insertIdx = 0;
      while (insertIdx < dvbTranscodeQueue.length && dvbTranscodeQueue[insertIdx].highPriority) {
        insertIdx++;
      }
      dvbTranscodeQueue.splice(insertIdx, 0, { run: execTask, highPriority: true });
    } else {
      dvbTranscodeQueue.push({ run: execTask, highPriority: false });
    }
  });
}
function remuxDvbTsToAacWithHealth(options) {
  const { segmentUrl, referer, highPriority = false, isCoolingDown, markDown } = options;
  if (isCoolingDown(segmentUrl)) {
    return Promise.reject(new Error("DVB upstream headend cooling down"));
  }
  const now = Date.now();
  const cached = dvbAacSegmentCache.get(segmentUrl);
  if (cached && now - cached.ts < 75e3) {
    return cached.promise;
  }
  const jobPromise = (async () => {
    const segHeaders = {
      "User-Agent": getPreferredUpstreamUa(segmentUrl),
      Accept: "*/*"
    };
    if (referer) {
      segHeaders["Referer"] = referer;
    }
    let rawBuf = null;
    try {
      const resp = await streamingFetch(segmentUrl, {
        headers: segHeaders,
        timeoutMs: 4500
      });
      if (resp.ok) {
        rawBuf = Buffer.from(await resp.arrayBuffer());
      }
    } catch {
    }
    if (!rawBuf || rawBuf.length === 0) {
      rawBuf = await curlGetBuffer(segmentUrl, segHeaders, 5);
    }
    if (!rawBuf || rawBuf.length < 376) {
      markDown(segmentUrl, "Empty or unreachable DVB segment", 25e3);
      throw new Error("Empty or truncated DVB TS segment");
    }
    const groupKey = getSegmentStreamGroupKey(segmentUrl);
    let selectedAudioIdx = segmentAudioIndexCache.get(groupKey);
    if (selectedAudioIdx === void 0) {
      const probedSeg = await probeDvbStreamFromBuffer(
        rawBuf.subarray(0, Math.min(393216, rawBuf.length))
      ).catch(() => null);
      if (probedSeg && probedSeg.hasAudio && typeof probedSeg.audioStreamIndex === "number") {
        selectedAudioIdx = probedSeg.audioStreamIndex;
        segmentAudioIndexCache.set(groupKey, selectedAudioIdx);
      } else {
        selectedAudioIdx = 0;
      }
    }
    const audioMapArg = `0:a:${Math.max(0, selectedAudioIdx)}?`;
    return await scheduleDvbTranscode(
      () => new Promise((resolve, reject) => {
        const ff = spawn2(FFMPEG_BIN, [
          "-hide_banner",
          "-loglevel",
          "error",
          "-threads",
          "1",
          "-fflags",
          "+genpts+discardcorrupt",
          "-f",
          "mpegts",
          "-i",
          "pipe:0",
          "-map",
          "0:v:0",
          "-map",
          audioMapArg,
          "-c:v",
          "copy",
          "-bsf:v",
          "dump_extra",
          "-c:a",
          "aac",
          "-ac",
          "2",
          "-ar",
          "48000",
          "-b:a",
          "160k",
          "-sn",
          "-dn",
          "-copyts",
          "-mpegts_copyts",
          "1",
          "-muxdelay",
          "0",
          "-muxpreload",
          "0",
          "-f",
          "mpegts",
          "pipe:1"
        ]);
        try {
          if (ff.pid) os4.setPriority(ff.pid, 10);
        } catch {
        }
        const outChunks = [];
        const safetyTimer = setTimeout(() => {
          try {
            ff.kill("SIGKILL");
          } catch {
          }
        }, 12e3);
        ff.stdout.on("data", (chunk) => outChunks.push(chunk));
        ff.on("error", (err) => {
          clearTimeout(safetyTimer);
          reject(err);
        });
        ff.on("close", (code) => {
          clearTimeout(safetyTimer);
          const remuxed = Buffer.concat(outChunks);
          if (code === 0 && remuxed.length >= 564 && remuxed[0] === 71) {
            runtimeMetrics.recordDvbTranscodeResult(true);
            resolve(remuxed);
          } else {
            runtimeMetrics.recordDvbTranscodeResult(false);
            reject(new Error(`DVB segment remux failed (code=${code}, len=${remuxed.length})`));
          }
        });
        ff.stdin.on("error", () => {
        });
        ff.stdin.end(rawBuf);
      }),
      highPriority
    );
  })();
  jobPromise.catch(() => {
    dvbAacSegmentCache.delete(segmentUrl);
  });
  dvbAacSegmentCache.set(segmentUrl, { promise: jobPromise, ts: now });
  return jobPromise;
}

// server/routes/proxies/dvbUpstreamHelpers.ts
import crypto3 from "crypto";
import fs2 from "fs";
import path3 from "path";
var dvbRollingPlaylistMap = new LruTtlCache(45, 9e4);
var dvbHostDownCache = new LruTtlCache(64, 45e3);
var dvbHostUpCache = new LruTtlCache(64, 15e3);
function isXtreamLiveStreamUrl(rawUrl) {
  return /\/live\/[^/]+\/[^/]+\//i.test(String(rawUrl || ""));
}
function normalizeDvbUpstream(rawUpstreamUrl) {
  return String(rawUpstreamUrl || "").trim().replace(/[?&]profile=(hd|fast|iptv)\b/gi, "");
}
function getDvbHostKey(rawUrl) {
  try {
    return new URL(rawUrl).host.toLowerCase();
  } catch {
    return rawUrl.slice(0, 80);
  }
}
function getDvbCooldownKey(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return `${u.host.toLowerCase()}${u.pathname}`;
  } catch {
    return rawUrl.slice(0, 120);
  }
}
function getXtreamSlotKey(urlStr) {
  const host = getDvbHostKey(urlStr);
  const m = urlStr.match(/\/live\/([^/]+)\//i);
  return m ? `${host}:${m[1].toLowerCase()}` : host;
}
function buildDvbSessionKey(rawUpstreamUrl, profile = "hd") {
  const cleanUpstream = normalizeDvbUpstream(rawUpstreamUrl);
  const hash = crypto3.createHash("sha1").update(`${cleanUpstream}|${profile}`).digest("hex").slice(0, 14);
  return `dvb_${hash}`;
}
function isDvbUpstreamCoolingDown(rawUrl) {
  const key = getDvbCooldownKey(rawUrl);
  const entry = dvbHostDownCache.get(key);
  if (!entry) return false;
  if (Date.now() < entry.until) return true;
  dvbHostDownCache.delete(key);
  return false;
}
function markDvbUpstreamDown(rawUrl, reason, ttlMs = 45e3) {
  const key = getDvbCooldownKey(rawUrl);
  const effectiveTtl = isXtreamLiveStreamUrl(rawUrl) ? Math.min(ttlMs, 12e3) : ttlMs;
  dvbHostDownCache.set(key, { until: Date.now() + effectiveTtl, reason });
  dvbHostUpCache.delete(key);
}
async function probeDvbUpstreamReachable(cleanUpstream, referer, timeoutMs = 2600) {
  const streamKey = getDvbCooldownKey(cleanUpstream);
  if (isDvbUpstreamCoolingDown(cleanUpstream)) return false;
  if (dvbHostUpCache.get(streamKey)) return true;
  const headers = {
    "User-Agent": getPreferredUpstreamUa(cleanUpstream),
    Accept: "*/*"
  };
  if (referer && /^https?:\/\//i.test(referer)) {
    headers["Referer"] = referer;
  }
  try {
    const resp = await streamingFetch(cleanUpstream, {
      method: "GET",
      headers,
      timeoutMs
    });
    try {
      await resp.body?.cancel?.();
    } catch {
    }
    if (resp.ok || resp.status === 206) {
      dvbHostUpCache.set(streamKey, true);
      return true;
    }
    if (resp.status === 401 || resp.status === 403 || resp.status === 404 || resp.status === 407 || resp.status === 429 || resp.status >= 500) {
      markDvbUpstreamDown(cleanUpstream, `HTTP ${resp.status}`, 25e3);
      return false;
    }
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    markDvbUpstreamDown(cleanUpstream, msg, 45e3);
    return false;
  }
}
function rewriteLiveDvbPlaylistFromDisk(sessionKey, sessionDir, publicOrigin = "") {
  const playlistPath = path3.join(sessionDir, "index.m3u8");
  if (!fs2.existsSync(playlistPath)) return null;
  try {
    const raw = fs2.readFileSync(playlistPath, "utf8");
    if (!raw.includes("#EXTM3U")) return null;
    const prefix = publicOrigin ? publicOrigin.replace(/\/+$/, "") : "";
    return raw.split(/\r?\n/).map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return "";
      if (/^seg_\d+\.ts$/i.test(trimmed)) {
        return `${prefix}/api/dvb-live/${sessionKey}/${trimmed}`;
      }
      return trimmed;
    }).filter((line) => line.length > 0).join("\n") + "\n";
  } catch {
    return null;
  }
}

// server/services/videoTranscodeGuard.ts
var DEFAULT_MAX_SLOTS = 4;
var STALE_SLOT_TTL_MS = 95e3;
var VideoTranscodeGuard = class {
  slots = /* @__PURE__ */ new Map();
  maxSlots;
  constructor(maxSlots = DEFAULT_MAX_SLOTS) {
    this.maxSlots = Math.max(1, maxSlots);
  }
  sweepStale(now = Date.now()) {
    for (const [id, slot] of Array.from(this.slots.entries())) {
      if (now - slot.lastTouchedAt > STALE_SLOT_TTL_MS) {
        this.slots.delete(id);
        try {
          slot.onEvict();
        } catch {
        }
      }
    }
  }
  acquireSlot(id, onEvict, meta) {
    const cleanId = String(id || "").trim();
    if (!cleanId) return { granted: false };
    const now = Date.now();
    this.sweepStale(now);
    const existing = this.slots.get(cleanId);
    if (existing) {
      existing.lastTouchedAt = now;
      existing.onEvict = onEvict;
      if (meta?.label) existing.label = meta.label;
      return { granted: true };
    }
    while (this.slots.size >= this.maxSlots) {
      let oldestId = null;
      let oldestTouchedAt = Infinity;
      for (const [slotId, slot] of this.slots.entries()) {
        if (slot.lastTouchedAt < oldestTouchedAt) {
          oldestTouchedAt = slot.lastTouchedAt;
          oldestId = slotId;
        }
      }
      if (!oldestId) break;
      const evicted = this.slots.get(oldestId);
      this.slots.delete(oldestId);
      if (evicted) {
        try {
          evicted.onEvict();
        } catch {
        }
      }
    }
    this.slots.set(cleanId, {
      id: cleanId,
      label: meta?.label || cleanId,
      startedAt: now,
      lastTouchedAt: now,
      onEvict
    });
    return { granted: true };
  }
  touchSlot(id, ts = Date.now()) {
    const slot = this.slots.get(id);
    if (slot) {
      slot.lastTouchedAt = ts;
    }
  }
  releaseSlot(id) {
    this.slots.delete(id);
  }
  getActiveCount() {
    return this.slots.size;
  }
};
var videoTranscodeGuard = new VideoTranscodeGuard(DEFAULT_MAX_SLOTS);

// server/routes/proxies/dvbTranscoder.ts
function remuxDvbTsToAac(segmentUrl, referer, highPriority = false) {
  return remuxDvbTsToAacWithHealth({
    segmentUrl,
    referer,
    highPriority,
    isCoolingDown: isDvbUpstreamCoolingDown,
    markDown: markDvbUpstreamDown
  });
}
var DVB_LIVE_ROOT = "/tmp/naim-dvb-live";
try {
  if (fs3.existsSync(DVB_LIVE_ROOT)) {
    fs3.rmSync(DVB_LIVE_ROOT, { recursive: true, force: true });
  }
} catch {
}
var MAX_LIVE_DVB_SESSIONS = Math.max(8, Number(process.env.MAX_LIVE_DVB_SESSIONS || 24));
var DVB_SESSION_IDLE_MS = 3e4;
var DVB_ACTIVE_PROTECTION_MS = 15e3;
var liveDvbSessions = /* @__PURE__ */ new Map();
var inflightDvbSessionStarts = /* @__PURE__ */ new Map();
var dvbSessionUpstreamMeta = new LruTtlCache(200, 24 * 60 * 60 * 1e3);
function getActiveDvbSessionPath(rawUpstreamUrl, profile = "hd", touchSession = false) {
  const sessionKey = buildDvbSessionKey(rawUpstreamUrl, profile);
  const existing = liveDvbSessions.get(sessionKey);
  if (!existing || existing.dead) return null;
  const plFile = path4.join(existing.dir, "index.m3u8");
  if (!fs3.existsSync(plFile)) return null;
  try {
    const st = fs3.statSync(plFile);
    if (Date.now() - st.mtimeMs < 28e3) {
      if (touchSession) {
        existing.lastAccessAt = Date.now();
      }
      return `/api/dvb-live/${sessionKey}/index.m3u8`;
    }
  } catch {
  }
  return null;
}
function destroyLiveDvbSession(key) {
  const sess = liveDvbSessions.get(key);
  videoTranscodeGuard.releaseSlot(`dvb:${key}`);
  if (!sess) return;
  sess.dead = true;
  liveDvbSessions.delete(key);
  try {
    sess.abortController?.abort();
  } catch {
  }
  try {
    sess.proc.kill("SIGKILL");
  } catch {
  }
  void fs3.promises.rm(sess.dir, { recursive: true, force: true }).catch(() => {
  });
}
function destroyAllLiveDvbSessions() {
  const keys = Array.from(liveDvbSessions.keys());
  for (const key of keys) {
    destroyLiveDvbSession(key);
  }
  return keys.length;
}
function releaseLiveDvbSessions(urls = []) {
  if (!Array.isArray(urls) || urls.length === 0) {
    return destroyAllLiveDvbSessions();
  }
  const targetKeys = /* @__PURE__ */ new Set();
  const normalizedUpstreams = /* @__PURE__ */ new Set();
  for (const raw of urls) {
    const clean = String(raw || "").trim();
    if (!clean) continue;
    const match = clean.match(/\/api\/dvb-live\/([a-zA-Z0-9_-]+)\//i);
    if (match?.[1]) {
      targetKeys.add(match[1]);
    } else {
      const up = normalizeDvbUpstream(clean);
      normalizedUpstreams.add(up);
      targetKeys.add(buildDvbSessionKey(up, "hd"));
      targetKeys.add(buildDvbSessionKey(up, "fast"));
      targetKeys.add(buildDvbSessionKey(up, "iptv"));
    }
  }
  let released = 0;
  for (const [key, sess] of Array.from(liveDvbSessions.entries())) {
    if (targetKeys.has(key) || normalizedUpstreams.has(sess.upstreamUrl)) {
      destroyLiveDvbSession(key);
      released += 1;
    }
  }
  return released;
}
function getActiveDvbSessionCount() {
  return liveDvbSessions.size;
}
setInterval(() => {
  const now = Date.now();
  videoTranscodeGuard.sweepStale(now);
  for (const [key, sess] of liveDvbSessions.entries()) {
    if (sess.dead || now - sess.lastAccessAt > DVB_SESSION_IDLE_MS) {
      destroyLiveDvbSession(key);
      continue;
    }
    if (now - sess.startedAt > 15e3) {
      try {
        const plFile = path4.join(sess.dir, "index.m3u8");
        const st = fs3.statSync(plFile);
        if (now - st.mtimeMs > 35e3) {
          markDvbUpstreamDown(sess.upstreamUrl, "Live HLS playlist stalled", 2e4);
          destroyLiveDvbSession(key);
        }
      } catch {
      }
    }
  }
}, 5e3).unref();
async function ensureLiveDvbCleanHlsSession(rawUpstreamUrl, profile = "hd", referer = "", attempt = 0) {
  const cleanUpstream = normalizeDvbUpstream(rawUpstreamUrl);
  const sessionKey = buildDvbSessionKey(cleanUpstream, profile);
  dvbSessionUpstreamMeta.set(sessionKey, { upstreamUrl: cleanUpstream, profile, referer });
  const inflight = inflightDvbSessionStarts.get(sessionKey);
  if (inflight) {
    return inflight;
  }
  const runPromise = startOrReuseLiveDvbCleanHlsSession(
    rawUpstreamUrl,
    cleanUpstream,
    sessionKey,
    profile,
    referer,
    attempt
  ).finally(() => {
    if (inflightDvbSessionStarts.get(sessionKey) === runPromise) {
      inflightDvbSessionStarts.delete(sessionKey);
    }
  });
  inflightDvbSessionStarts.set(sessionKey, runPromise);
  return runPromise;
}
async function startOrReuseLiveDvbCleanHlsSession(rawUpstreamUrl, cleanUpstream, sessionKey, profile, referer, attempt, optionsOverride = {}) {
  const existing = liveDvbSessions.get(sessionKey);
  if (existing && !existing.dead) {
    existing.lastAccessAt = Date.now();
    const ok = await existing.readyPromise;
    const plFile = path4.join(existing.dir, "index.m3u8");
    let fresh = false;
    if (ok && fs3.existsSync(plFile)) {
      try {
        const st = fs3.statSync(plFile);
        fresh = Date.now() - st.mtimeMs < 1e4;
      } catch {
        fresh = false;
      }
    }
    if (fresh) {
      existing.lastAccessAt = Date.now();
      return `/api/dvb-live/${sessionKey}/index.m3u8`;
    }
    destroyLiveDvbSession(sessionKey);
  }
  const isXtreamLive = isXtreamLiveStreamUrl(cleanUpstream);
  if (isDvbUpstreamCoolingDown(cleanUpstream)) {
    return null;
  }
  const isM3u8Input = /\.m3u8(\?|$)/i.test(cleanUpstream);
  let probe = probedStreamCache.get(cleanUpstream) || null;
  if (isXtreamLive) {
    const now = Date.now();
    const targetSlotKey = getXtreamSlotKey(cleanUpstream);
    let evictedIdle = false;
    for (const [k, s] of liveDvbSessions.entries()) {
      if (k !== sessionKey && getXtreamSlotKey(s.upstreamUrl) === targetSlotKey && (s.dead || now - s.lastAccessAt > DVB_ACTIVE_PROTECTION_MS)) {
        destroyLiveDvbSession(k);
        evictedIdle = true;
      }
    }
    if (evictedIdle) {
      await new Promise((r) => setTimeout(r, 60));
    }
  } else if (isM3u8Input && !probe) {
    const reachable = await probeDvbUpstreamReachable(cleanUpstream, referer, 1100);
    if (!reachable) {
      return null;
    }
  }
  if (liveDvbSessions.size >= MAX_LIVE_DVB_SESSIONS) {
    const now = Date.now();
    const idleCandidates = Array.from(liveDvbSessions.entries()).filter(([, s]) => s.dead || now - s.lastAccessAt > DVB_ACTIVE_PROTECTION_MS).sort((a, b) => a[1].lastAccessAt - b[1].lastAccessAt);
    for (const [idleKey] of idleCandidates) {
      destroyLiveDvbSession(idleKey);
      if (liveDvbSessions.size < MAX_LIVE_DVB_SESSIONS) break;
    }
    if (liveDvbSessions.size >= MAX_LIVE_DVB_SESSIONS) {
      logger.warn(
        { activeSessions: liveDvbSessions.size, max: MAX_LIVE_DVB_SESSIONS, sessionKey },
        "dvb_origin_pool_at_active_capacity_preserving_viewers"
      );
      return null;
    }
  }
  const sessionDir = path4.join(DVB_LIVE_ROOT, sessionKey);
  try {
    await fs3.promises.rm(sessionDir, { recursive: true, force: true });
    await fs3.promises.mkdir(sessionDir, { recursive: true });
  } catch {
    return null;
  }
  const playlistPath = path4.join(sessionDir, "index.m3u8");
  const segmentPattern = path4.join(sessionDir, "seg_%05d.ts");
  const isTestEnv = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
  let mpegTsPipe = null;
  if (!isTestEnv && !isM3u8Input) {
    mpegTsPipe = await openSingleSocketMpegTsStream({
      cleanUpstream,
      referer,
      isXtreamLive,
      cachedProbe: probe,
      onError: (reason) => markDvbUpstreamDown(cleanUpstream, reason, 12e3)
    });
    if (!mpegTsPipe) {
      return null;
    }
    probe = mpegTsPipe.probe;
  } else if (!probe && !isTestEnv) {
    probe = await probeDvbStreamCodec(cleanUpstream, referer, isXtreamLive, (reason) => {
      markDvbUpstreamDown(cleanUpstream, reason, 25e3);
    });
    if (isDvbUpstreamCoolingDown(cleanUpstream)) {
      return null;
    }
  }
  if (!isTestEnv && probe && !probe.hasAudio) {
    try {
      mpegTsPipe?.abortController.abort();
    } catch {
    }
    markDvbUpstreamDown(cleanUpstream, "DVB upstream missing playable audio track", 25e3);
    return null;
  }
  const ffArgs = buildDvbLiveFfmpegArgs({
    cleanUpstream,
    inputUrl: mpegTsPipe ? "pipe:0" : cleanUpstream,
    referer,
    profile,
    isXtreamLive,
    playlistPath,
    segmentPattern,
    probe,
    disableAudio: optionsOverride.disableAudio,
    disableAudioCopy: optionsOverride.disableAudioCopy
  });
  const isFullVideoTranscode = ffArgs.includes("libx264");
  if (isFullVideoTranscode) {
    const slotAttempt = videoTranscodeGuard.acquireSlot(
      `dvb:${sessionKey}`,
      () => destroyLiveDvbSession(sessionKey),
      { label: cleanUpstream }
    );
    if (!slotAttempt.granted) {
      try {
        mpegTsPipe?.abortController.abort();
      } catch {
      }
      logger.warn({ key: sessionKey }, "dvb_transcode_guard_capacity_reached");
      return null;
    }
  }
  const proc = spawn3(FFMPEG_BIN, ffArgs);
  try {
    if (proc.pid) os5.setPriority(proc.pid, 10);
  } catch {
  }
  const session = {
    key: sessionKey,
    upstreamUrl: cleanUpstream,
    referer,
    dir: sessionDir,
    proc,
    abortController: mpegTsPipe?.abortController,
    startedAt: Date.now(),
    lastAccessAt: Date.now(),
    dead: false,
    readyPromise: Promise.resolve(false)
  };
  if (mpegTsPipe && proc.stdin) {
    pumpMpegTsPipeToFfmpeg({
      pipe: mpegTsPipe,
      stdin: proc.stdin,
      isDead: () => session.dead,
      reconnectFactory: () => openSingleSocketMpegTsStream({
        cleanUpstream,
        referer,
        isXtreamLive,
        cachedProbe: probe
      }).then((nextPipe) => {
        if (nextPipe) {
          session.abortController = nextPipe.abortController;
        }
        return nextPipe;
      }),
      onStall: () => {
        markDvbUpstreamDown(cleanUpstream, "Upstream TS stream stalled", 25e3);
        destroyLiveDvbSession(sessionKey);
      }
    });
  }
  let stderrTail = "";
  let hadNetworkFailure = false;
  let hadAudioInitFailure = false;
  proc.stderr?.on("data", (chunk) => {
    stderrTail = (stderrTail + chunk.toString("utf8")).slice(-400);
  });
  proc.on("exit", (code) => {
    try {
      session.abortController?.abort();
    } catch {
    }
    if (code !== 0 && !session.dead) {
      hadNetworkFailure = /connection timed out|connection refused|no route to host|failed to resolve|404 not found|502 bad gateway|503 service/i.test(
        stderrTail
      );
      hadAudioInitFailure = /sample rate not set|error initializing output stream 0:1|incorrect codec parameters/i.test(
        stderrTail
      );
      if (hadNetworkFailure) {
        markDvbUpstreamDown(cleanUpstream, stderrTail.slice(0, 120), 45e3);
        logger.debug({ key: sessionKey, code }, "dvb_upstream_unreachable");
      } else if (hadAudioInitFailure && attempt === 0 && !optionsOverride.disableAudio) {
        logger.info({ key: sessionKey, code }, "dvb_ffmpeg_audio_header_retry");
      } else {
        logger.warn({ key: sessionKey, code, stderrTail }, "dvb_ffmpeg_exited_early");
      }
    }
    session.dead = true;
  });
  proc.on("error", (err) => {
    logger.warn({ key: sessionKey, err: err?.message }, "dvb_ffmpeg_spawn_error");
    session.dead = true;
  });
  session.readyPromise = new Promise((resolve) => {
    const deadline = Date.now() + (isXtreamLive ? 9500 : 10500);
    let inTick = false;
    const poll = setInterval(async () => {
      if (session.dead) {
        clearInterval(poll);
        resolve(false);
        return;
      }
      if (Date.now() > deadline) {
        clearInterval(poll);
        destroyLiveDvbSession(sessionKey);
        resolve(false);
        return;
      }
      if (inTick) return;
      inTick = true;
      try {
        const content = await fs3.promises.readFile(playlistPath, "utf8");
        const segMatches = content.match(/seg_\d+\.ts/g);
        if (segMatches && segMatches.length >= 1) {
          const firstSegPath = path4.join(sessionDir, segMatches[0]);
          const st = await fs3.promises.stat(firstSegPath);
          if (st.size > 512) {
            clearInterval(poll);
            resolve(true);
            return;
          }
        }
      } catch {
      } finally {
        inTick = false;
      }
    }, 35);
  });
  liveDvbSessions.set(sessionKey, session);
  const ready = await session.readyPromise;
  if (ready) {
    session.lastAccessAt = Date.now();
    return `/api/dvb-live/${sessionKey}/index.m3u8`;
  }
  const elapsed = Date.now() - session.startedAt;
  destroyLiveDvbSession(sessionKey);
  if (hadAudioInitFailure && attempt === 0 && !optionsOverride.disableAudioCopy && !hadNetworkFailure && !isDvbUpstreamCoolingDown(cleanUpstream) && elapsed < 7e3) {
    probedStreamCache.delete(cleanUpstream);
    if (isXtreamLive) {
      await new Promise((r) => setTimeout(r, 90));
    }
    return startOrReuseLiveDvbCleanHlsSession(
      rawUpstreamUrl,
      cleanUpstream,
      sessionKey,
      profile,
      referer,
      1,
      { disableAudioCopy: true }
    );
  }
  if (!isXtreamLive && attempt === 0 && !hadNetworkFailure && !isDvbUpstreamCoolingDown(cleanUpstream) && elapsed < 7e3) {
    return startOrReuseLiveDvbCleanHlsSession(
      rawUpstreamUrl,
      cleanUpstream,
      sessionKey,
      profile,
      referer,
      1
    );
  }
  return null;
}
function readLiveDvbPlaylistForIptv(sessionPath, publicOrigin = "", options) {
  const m = String(sessionPath || "").match(/\/api\/dvb-live\/([^/]+)\/index\.m3u8/i);
  if (!m) return null;
  const sessionKey = m[1].replace(/[^a-zA-Z0-9_-]/g, "");
  const sess = liveDvbSessions.get(sessionKey);
  if (!sess || sess.dead) return null;
  if (options?.touchSession !== false) {
    sess.lastAccessAt = Date.now();
  }
  return rewriteLiveDvbPlaylistFromDisk(sessionKey, sess.dir, publicOrigin);
}
var handleDvbLive = async (req, res) => {
  runtimeMetrics.recordMediaRequest("dvb");
  const reqId = getOrCreateRequestId(req);
  const sessionKey = String(req.params.sessionKey || "").replace(/[^a-zA-Z0-9_-]/g, "");
  const filename = String(req.params.filename || "").replace(/[^a-zA-Z0-9_.-]/g, "");
  const isProbeReq = req.method === "HEAD" || req.query.probe === "1" || req.headers["x-riffan-probe"] === "1";
  if (!filename || filename.includes("..")) {
    res.status(404).send("Invalid filename");
    return;
  }
  let sess = liveDvbSessions.get(sessionKey);
  if ((!sess || sess.dead) && filename === "index.m3u8" && !isProbeReq) {
    const remembered = dvbSessionUpstreamMeta.get(sessionKey);
    if (remembered) {
      await ensureLiveDvbCleanHlsSession(
        remembered.upstreamUrl,
        remembered.profile,
        remembered.referer
      ).catch(() => null);
      sess = liveDvbSessions.get(sessionKey);
    }
  }
  if (!sess || sess.dead) {
    res.status(404).send("Live session expired");
    return;
  }
  if (!isProbeReq) {
    sess.lastAccessAt = Date.now();
    videoTranscodeGuard.touchSlot(`dvb:${sessionKey}`, sess.lastAccessAt);
  }
  const filePath = path4.join(sess.dir, filename);
  let fileStat = await fs3.promises.stat(filePath).catch(() => null);
  if (!fileStat && filename === "index.m3u8") {
    await sess.readyPromise.catch(() => false);
    fileStat = await fs3.promises.stat(filePath).catch(() => null);
  }
  if (!fileStat) {
    res.status(404).send("Segment not ready");
    return;
  }
  applyProxyCorsHeaders(res, reqId, req);
  if (filename.endsWith(".m3u8")) {
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Cache-Control", "public, max-age=1, s-maxage=1, stale-while-revalidate=2");
    res.setHeader("CDN-Cache-Control", "public, s-maxage=1, stale-while-revalidate=2");
    if (req.query.abs === "1") {
      const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
      const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
      const origin = host ? `${proto}://${host}` : "";
      const absPlaylist = rewriteLiveDvbPlaylistFromDisk(sessionKey, sess.dir, origin);
      if (absPlaylist) {
        if (req.method === "HEAD") {
          res.setHeader("Content-Length", String(Buffer.byteLength(absPlaylist, "utf8")));
          res.status(200).end();
          return;
        }
        res.setHeader("Content-Length", String(Buffer.byteLength(absPlaylist, "utf8")));
        res.send(absPlaylist);
        return;
      }
    }
  } else {
    res.setHeader("Content-Type", "video/mp2t");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=600, immutable");
    res.setHeader("CDN-Cache-Control", "public, s-maxage=600, immutable");
  }
  if (req.method === "HEAD") {
    res.setHeader("Content-Length", String(fileStat.size));
    res.status(200).end();
    return;
  }
  res.sendFile(filePath);
};

// server/routes/proxies/vodManifestManager.ts
var vodHlsManifestCache = new LruTtlCache(400, 10 * 60 * 1e3);
var registeredVodManifestCache = new LruTtlCache(500, 18 * 60 * 1e3);
function createVodManifestHandler(getPublicOrigin2) {
  return (req, res) => {
    const reqId = getOrCreateRequestId(req);
    const id = String(req.params.filename || "").replace(/\.m3u8$/i, "").replace(/[^a-zA-Z0-9_-]/g, "");
    const rawManifest = id ? registeredVodManifestCache.get(id) : void 0;
    if (!rawManifest) {
      res.status(404).send("VOD manifest expired");
      return;
    }
    const useAbs = req.query.abs === "1";
    const originPrefix = useAbs ? getPublicOrigin2(req) : "";
    const out = originPrefix ? rawManifest.replace(/(^|\n)(\/api\/(?:ts-proxy|hls-proxy|vod-manifest)\/[^\n]+)/g, `$1${originPrefix}$2`) : rawManifest;
    applyProxyCorsHeaders(res, reqId);
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.setHeader("Content-Length", String(Buffer.byteLength(out)));
    if (req.method === "HEAD") {
      res.status(200).end();
      return;
    }
    res.send(out);
  };
}

// server/routes/proxies/embedProxyRoutes.ts
import express from "express";
import { Readable } from "stream";
function registerEmbedProxyRoutes(app2) {
  app2.get("/api/img-proxy", async (req, res) => {
    const rawUrl = String(req.query.url || "");
    const reqId = getOrCreateRequestId(req);
    if (!rawUrl) return res.status(400).end();
    try {
      const fullUrl = rawUrl.startsWith("//") ? `https:${rawUrl}` : rawUrl;
      await assertSafeProxyUrl(fullUrl);
      const upstream = await streamingFetch(fullUrl, {
        headers: {
          Referer: "https://movidy.work/",
          "User-Agent": CHROME_UA
        },
        timeoutMs: 6e3
      });
      if (!upstream.ok || !upstream.body) return res.status(404).end();
      res.setHeader("X-Naim-Request-Id", reqId);
      res.setHeader("Content-Type", upstream.headers.get("content-type") || "image/webp");
      res.setHeader("Cache-Control", "public, max-age=86400");
      const imgStream = Readable.fromWeb(upstream.body);
      imgStream.on("error", () => {
        if (!res.headersSent) res.status(404);
        if (!res.writableEnded) res.end();
      });
      req.on("close", () => {
        if (!res.writableEnded && !imgStream.destroyed) imgStream.destroy();
      });
      imgStream.pipe(res);
    } catch {
      if (!res.headersSent) res.status(404).end();
    }
  });
  app2.get("/api/embed-proxy", async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    const targetUrl = String(req.query.url || "").trim();
    const explicitReferer = String(req.query.referer || "").trim();
    if (!targetUrl) return res.status(400).send("Missing url");
    try {
      await assertSafeProxyUrl(targetUrl);
    } catch {
      return res.status(403).send("Forbidden target host");
    }
    try {
      const parsedTarget = new URL(targetUrl);
      const defaultReferer = /(\.|^)videm\.buzz$/i.test(parsedTarget.hostname) ? "https://vidsrc.buzz/" : parsedTarget.origin + "/";
      const headers = {
        "User-Agent": CHROME_UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
        Referer: explicitReferer || defaultReferer
      };
      const isBinaryBuffer = (buf) => {
        if (!buf || buf.length === 0) return false;
        if (buf.length >= 8 && buf.subarray(4, 8).toString("ascii") === "ftyp") return true;
        if (buf.length >= 4 && buf[0] === 26 && buf[1] === 69 && buf[2] === 223 && buf[3] === 163) {
          return true;
        }
        const probeLen = Math.min(buf.length, 512);
        return buf.subarray(0, probeLen).includes(0);
      };
      const isNonHtmlContentType = (ct) => {
        const low = ct.toLowerCase();
        if (!low) return false;
        return low.startsWith("video/") || low.startsWith("audio/") || low.startsWith("image/") || low.includes("application/octet-stream") || low.includes("application/mp4") || low.includes("mpegurl") || low.includes("application/pdf") || low.includes("application/zip");
      };
      let html = "";
      let effectiveUrl = targetUrl;
      let rejectedAsBinary = false;
      try {
        const up = await streamingFetch(targetUrl, { headers, timeoutMs: 7e3 });
        if (up.ok) {
          effectiveUrl = up.url || targetUrl;
          const upCt = String(up.headers.get("content-type") || "");
          if (isNonHtmlContentType(upCt) || /\.(mp4|m4v|mkv|webm|avi|ts|m3u8)(\?|$)/i.test(effectiveUrl)) {
            rejectedAsBinary = true;
            try {
              await up.body?.cancel?.();
            } catch {
            }
          } else {
            const rawBuf = Buffer.from(await up.arrayBuffer());
            if (isBinaryBuffer(rawBuf)) {
              rejectedAsBinary = true;
            } else {
              html = rawBuf.toString("utf8");
            }
          }
        }
      } catch {
      }
      if (rejectedAsBinary) {
        return res.status(415).send("Upstream returned binary media instead of HTML embed");
      }
      if (!html) {
        const fb = await curlGetText(targetUrl, headers, 8, true).catch(() => ({
          text: "",
          effectiveUrl: targetUrl
        }));
        html = fb.text || "";
        effectiveUrl = fb.effectiveUrl || targetUrl;
      }
      if (!html) {
        return res.status(502).send("Upstream embed unavailable");
      }
      const headSample = html.slice(0, 512);
      if (/ftyp(?:isom|iso2|mp4|avc1)|[\x00-\x08\x0E-\x1F]/i.test(headSample) || !html.includes("<") && html.length > 0) {
        return res.status(415).send("Upstream returned non-HTML payload");
      }
      const cleanHtml = sanitizeEmbedHtml(html, effectiveUrl);
      applyProxyCorsHeaders(res, reqId);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      return res.status(200).send(cleanHtml);
    } catch {
      return res.status(502).send("Embed proxy failed");
    }
  });
  app2.get("/api/embed-script", async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    const targetUrl = String(req.query.url || "").trim();
    const explicitReferer = String(req.query.referer || "").trim();
    if (!targetUrl) return res.status(400).send("Missing url");
    try {
      await assertSafeProxyUrl(targetUrl);
    } catch {
      return res.status(403).send("Forbidden target host");
    }
    try {
      const parsedTarget = new URL(targetUrl);
      const headers = {
        "User-Agent": CHROME_UA,
        Accept: "*/*",
        Referer: explicitReferer || `${parsedTarget.origin}/`
      };
      let jsCode = "";
      let effectiveUrl = targetUrl;
      try {
        const up = await streamingFetch(targetUrl, { headers, timeoutMs: 6500 });
        if (up.ok) {
          effectiveUrl = up.url || targetUrl;
          jsCode = await up.text();
        }
      } catch {
      }
      if (!jsCode) {
        const fb = await curlGetText(targetUrl, headers, 7, true).catch(() => ({
          text: "",
          effectiveUrl: targetUrl
        }));
        jsCode = fb.text || "";
        effectiveUrl = fb.effectiveUrl || targetUrl;
      }
      if (!jsCode) {
        return res.status(502).send("// Upstream script unavailable");
      }
      const cleanJs = sanitizeEmbedScript(jsCode, effectiveUrl);
      applyProxyCorsHeaders(res, reqId);
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=1800");
      return res.status(200).send(cleanJs);
    } catch {
      return res.status(502).send("// Embed script proxy failed");
    }
  });
  app2.all(
    "/api/embed-fetch",
    express.raw({ type: "*/*", limit: "1mb" }),
    async (req, res) => {
      const reqId = getOrCreateRequestId(req);
      if (req.method === "OPTIONS") {
        applyProxyCorsHeaders(res, reqId);
        return res.status(204).end();
      }
      const targetUrl = String(req.query.url || "").trim();
      const explicitReferer = String(req.query.referer || "").trim();
      if (!targetUrl) return res.status(400).send("Missing url");
      try {
        await assertSafeProxyUrl(targetUrl);
      } catch {
        return res.status(403).send("Forbidden target host");
      }
      try {
        const parsedTarget = new URL(targetUrl);
        const refererHeader = explicitReferer || (/(\.|^)videm\.buzz$/i.test(parsedTarget.hostname) ? "https://vidsrc.buzz/" : parsedTarget.origin + "/");
        let originHeader = parsedTarget.origin;
        try {
          originHeader = new URL(refererHeader).origin;
        } catch {
        }
        const forwardedPlayerHeaders = {};
        for (const hName of ["x-requested-with", "x-csrf-token", "x-csrf", "x-token"]) {
          const val = req.headers[hName];
          if (typeof val === "string" && val.trim()) {
            forwardedPlayerHeaders[hName] = val.trim();
          }
        }
        if (req.method === "POST") {
          const rawBody = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : typeof req.body === "string" ? req.body : req.body && typeof req.body === "object" && Object.keys(req.body).length > 0 ? JSON.stringify(req.body) : "";
          const postHeaders = {
            "User-Agent": CHROME_UA,
            Accept: "application/json, text/plain, */*",
            Referer: refererHeader,
            Origin: originHeader,
            ...forwardedPlayerHeaders
          };
          if (req.headers["content-type"]) {
            postHeaders["Content-Type"] = String(req.headers["content-type"]);
          }
          let status = 200;
          let respText = "";
          let respCt = "application/json; charset=utf-8";
          try {
            const up = await streamingFetch(targetUrl, {
              method: "POST",
              headers: postHeaders,
              body: rawBody || void 0,
              timeoutMs: 6500
            });
            status = up.status;
            respCt = up.headers.get("content-type") || respCt;
            respText = await up.text();
          } catch {
            let parsedPayload = rawBody;
            try {
              parsedPayload = rawBody ? JSON.parse(rawBody) : {};
            } catch {
            }
            respText = await curlPostJsonText(targetUrl, parsedPayload, postHeaders, 6).catch(
              () => ""
            );
            if (!respText) {
              status = 502;
            }
          }
          applyProxyCorsHeaders(res, reqId);
          res.setHeader("Content-Type", respCt);
          res.setHeader("Cache-Control", "no-store");
          return res.status(status >= 200 && status < 500 ? status : 502).send(respText);
        }
        const getHeaders = {
          "User-Agent": CHROME_UA,
          Accept: "*/*",
          Referer: refererHeader
        };
        let bodyBuf = Buffer.alloc(0);
        let upstreamStatus = 0;
        let effectiveUrl = targetUrl;
        let upstreamCt = "";
        try {
          const up = await streamingFetch(targetUrl, {
            method: req.method === "HEAD" ? "HEAD" : "GET",
            headers: getHeaders,
            timeoutMs: 6500
          });
          upstreamStatus = up.status;
          effectiveUrl = up.url || targetUrl;
          upstreamCt = up.headers.get("content-type") || "";
          if (up.ok && req.method !== "HEAD") {
            bodyBuf = Buffer.from(await up.arrayBuffer());
          }
        } catch {
        }
        if (req.method === "HEAD" && upstreamStatus >= 200 && upstreamStatus < 400) {
          applyProxyCorsHeaders(res, reqId);
          if (upstreamCt) res.setHeader("Content-Type", upstreamCt);
          return res.status(upstreamStatus).end();
        }
        if (!bodyBuf.length && req.method !== "HEAD") {
          const fb = await curlGetBufferWithStatus(targetUrl, getHeaders, 7).catch(() => ({
            buf: Buffer.alloc(0),
            status: 502
          }));
          if (fb.buf.length > 0 && fb.status >= 200 && fb.status < 400) {
            bodyBuf = fb.buf;
            upstreamStatus = fb.status;
          } else {
            const txtFb = await curlGetText(targetUrl, getHeaders, 7, true).catch(() => ({
              text: "",
              effectiveUrl: targetUrl
            }));
            if (txtFb.text) {
              bodyBuf = Buffer.from(txtFb.text, "utf8");
              effectiveUrl = txtFb.effectiveUrl || targetUrl;
              upstreamStatus = 200;
            }
          }
        }
        if (!bodyBuf.length) {
          applyProxyCorsHeaders(res, reqId);
          return res.status(upstreamStatus >= 400 ? upstreamStatus : 502).send("Upstream error");
        }
        const headSnippet = bodyBuf.subarray(0, 512).toString("utf8");
        if (headSnippet.includes("#EXTM3U")) {
          const manifestText = bodyBuf.toString("utf8");
          const { rewritten } = rewriteVidsrcBuzzM3u8(
            manifestText,
            effectiveUrl,
            originHeader + "/"
          );
          applyProxyCorsHeaders(res, reqId);
          res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          return res.status(200).send(rewritten);
        }
        applyProxyCorsHeaders(res, reqId);
        const trimmedHead = headSnippet.trimStart();
        const inferredCt = upstreamCt || (trimmedHead.startsWith("{") || trimmedHead.startsWith("[") ? "application/json; charset=utf-8" : trimmedHead.startsWith("WEBVTT") ? "text/vtt; charset=utf-8" : "text/plain; charset=utf-8");
        res.setHeader("Content-Type", inferredCt);
        res.setHeader("Cache-Control", "no-store");
        return res.status(200).send(bodyBuf);
      } catch {
        return res.status(502).send("Embed fetch relay failed");
      }
    }
  );
}

// server/services/mediaPlaneRouter.ts
var KNOWN_DIRECT_PLAY_CORS_HOSTS = [
  /(\.|^)rtve\.es$/i,
  /(\.|^)atresmedia\.com$/i,
  /(\.|^)mediaset\.es$/i,
  /(\.|^)ccma\.cat$/i,
  /(\.|^)akamaized\.net$/i,
  /(\.|^)cloudfront\.net$/i,
  /(\.|^)fastly\.net$/i,
  /(\.|^)twitch\.tv$/i,
  /(\.|^)youtube\.com$/i,
  /(\.|^)googlevideo\.com$/i
];
var REQUIRES_HEADER_PROXY_HOSTS = [
  /(\.|^)stmify\.com$/i,
  /(\.|^)footunder\.online$/i,
  /(\.|^)7odxv0l067ka\.net$/i,
  /(\.|^)futlivehd\.com$/i,
  /(\.|^)streamxhd\.(sbs|st)$/i,
  /(\.|^)rojadirectv\.live$/i,
  /(\.|^)tilinhd\.lol$/i,
  /(\.|^)ok\.ru$/i,
  /(\.|^)vk\.com$/i
];
function getMediaPlaneOrigin() {
  const raw = String(process.env.MEDIA_PROXY_ORIGIN || "").trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(raw) ? raw : null;
}
function evaluateDirectPlayEligibility(targetUrl, opts) {
  const clean = String(targetUrl || "").trim();
  const externalOrigin = getMediaPlaneOrigin();
  if (!clean || !/^https?:\/\//i.test(clean)) {
    runtimeMetrics.recordDirectPlayDecision(false);
    return { directPlayEligible: false, reason: "invalid_scheme", recommendedOrigin: externalOrigin };
  }
  if (opts?.forceAac || isDvbHeadendStream(clean)) {
    runtimeMetrics.recordDirectPlayDecision(false);
    return { directPlayEligible: false, reason: "dvb_aac_remux_required", recommendedOrigin: externalOrigin };
  }
  if (clean.startsWith("http://")) {
    runtimeMetrics.recordDirectPlayDecision(false);
    return { directPlayEligible: false, reason: "mixed_content_http_upgrade", recommendedOrigin: externalOrigin };
  }
  let hostname = "";
  try {
    hostname = new URL(clean).hostname.toLowerCase();
  } catch {
    runtimeMetrics.recordDirectPlayDecision(false);
    return { directPlayEligible: false, reason: "malformed_url", recommendedOrigin: externalOrigin };
  }
  if (opts?.referer || REQUIRES_HEADER_PROXY_HOSTS.some((rx) => rx.test(hostname))) {
    runtimeMetrics.recordDirectPlayDecision(false);
    return { directPlayEligible: false, reason: "upstream_referer_or_tls_required", recommendedOrigin: externalOrigin };
  }
  const eligible = KNOWN_DIRECT_PLAY_CORS_HOSTS.some((rx) => rx.test(hostname));
  runtimeMetrics.recordDirectPlayDecision(eligible);
  return {
    directPlayEligible: eligible,
    reason: eligible ? "direct_https_cors_cdn" : "standard_proxy_fallback",
    recommendedOrigin: eligible ? null : externalOrigin
  };
}
function getMediaPlaneSnapshot() {
  const snap = runtimeMetrics.getSnapshot();
  const externalOrigin = getMediaPlaneOrigin();
  const totalTransport = snap.media.nativeFetchSuccess + snap.media.curlFallbackCount;
  const nativeRatioPct = totalTransport > 0 ? Math.round(snap.media.nativeFetchSuccess / totalTransport * 100) : 100;
  const directPlayPct = snap.media.directPlayEvaluated > 0 ? Math.round(snap.media.directPlayEligible / snap.media.directPlayEvaluated * 100) : 0;
  return {
    deploymentMode: externalOrigin ? "split-media-origin" : "co-located-isolated",
    mediaProxyOrigin: externalOrigin,
    activeDvbFfmpegSessions: getActiveDvbSessionCount(),
    nativeTransportPct: nativeRatioPct,
    directPlayEligiblePct: directPlayPct,
    metrics: snap.media
  };
}

// server/routes/proxies/liveManifestWarmCache.ts
var MAX_PREFETCH_SEGMENT_BYTES = 4 * 1024 * 1024;
var MAX_TOTAL_SEGMENT_CACHE_BYTES = 64 * 1024 * 1024;
var warmRawManifestCache = new LruTtlCache(200, 1500);
var warmSegmentBufferCache = new LruTtlCache(160, 25e3);
var segmentByteSizes = /* @__PURE__ */ new Map();
var totalSegmentCacheBytes = 0;
var inFlightSegmentFetches = /* @__PURE__ */ new Map();
function trackSegmentCacheInsert(targetUrl, entry) {
  const newSize = entry.buffer.byteLength;
  if (newSize <= 0 || newSize > MAX_PREFETCH_SEGMENT_BYTES) return;
  const prevSize = segmentByteSizes.get(targetUrl) || 0;
  totalSegmentCacheBytes = Math.max(0, totalSegmentCacheBytes - prevSize);
  if (totalSegmentCacheBytes + newSize > MAX_TOTAL_SEGMENT_CACHE_BYTES) {
    for (const [k, sz] of segmentByteSizes.entries()) {
      segmentByteSizes.delete(k);
      warmSegmentBufferCache.delete(k);
      totalSegmentCacheBytes = Math.max(0, totalSegmentCacheBytes - sz);
      if (totalSegmentCacheBytes + newSize <= MAX_TOTAL_SEGMENT_CACHE_BYTES * 0.8) {
        break;
      }
    }
  }
  warmSegmentBufferCache.set(targetUrl, entry);
  segmentByteSizes.set(targetUrl, newSize);
  totalSegmentCacheBytes += newSize;
}
function setWarmRawManifest(targetUrl, entry) {
  if (!targetUrl || !entry.text) return;
  warmRawManifestCache.set(targetUrl, { ...entry, fetchedAt: Date.now() });
}
function consumeWarmRawManifest(targetUrl) {
  if (!targetUrl) return null;
  return warmRawManifestCache.get(targetUrl) || null;
}
function getWarmPrefetchedSegment(targetUrl) {
  if (!targetUrl) return null;
  const hit = warmSegmentBufferCache.get(targetUrl) || null;
  if (!hit && segmentByteSizes.has(targetUrl)) {
    const sz = segmentByteSizes.get(targetUrl) || 0;
    segmentByteSizes.delete(targetUrl);
    totalSegmentCacheBytes = Math.max(0, totalSegmentCacheBytes - sz);
  }
  return hit;
}
async function getOrFetchSharedSegment(targetUrl, referer, timeoutMs = 3500) {
  if (!targetUrl) return null;
  const cached = getWarmPrefetchedSegment(targetUrl);
  if (cached) return cached;
  const existing = inFlightSegmentFetches.get(targetUrl);
  if (existing) return existing;
  const task = (async () => {
    try {
      await assertSafeProxyUrl(targetUrl);
      const headers = {
        "User-Agent": getPreferredUpstreamUa(targetUrl),
        Accept: "*/*"
      };
      if (referer) {
        headers["Referer"] = referer;
        try {
          headers["Origin"] = new URL(referer).origin;
        } catch {
        }
      }
      let res = await streamingFetch(targetUrl, {
        headers,
        timeoutMs
      }).catch(() => null);
      if (res && (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 406) && headers["Origin"]) {
        void res.body?.cancel?.().catch(() => {
        });
        const noOriginHeaders = { ...headers };
        delete noOriginHeaders["Origin"];
        res = await streamingFetch(targetUrl, {
          headers: noOriginHeaders,
          timeoutMs
        }).catch(() => null);
      }
      if (!res || !res.ok) {
        void res?.body?.cancel?.().catch(() => {
        });
        return null;
      }
      const cl = Number(res.headers.get("content-length") || 0);
      if (cl > MAX_PREFETCH_SEGMENT_BYTES) {
        void res.body?.cancel?.().catch(() => {
        });
        return null;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > MAX_PREFETCH_SEGMENT_BYTES) {
        return null;
      }
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      const headProbe = buf.subarray(0, Math.min(buf.length, 64)).toString("utf8").trimStart();
      if (/^(<!doctype|<html\b|<head\b|<body\b)/i.test(headProbe)) {
        return null;
      }
      const entry = {
        status: res.status,
        contentType: ct || "video/mp2t",
        buffer: buf
      };
      trackSegmentCacheInsert(targetUrl, entry);
      return entry;
    } catch {
      return null;
    } finally {
      inFlightSegmentFetches.delete(targetUrl);
    }
  })();
  inFlightSegmentFetches.set(targetUrl, task);
  return task;
}
async function prefetchSegmentToWarmCache(targetUrl, referer) {
  if (!targetUrl || getWarmPrefetchedSegment(targetUrl)) return;
  await getOrFetchSharedSegment(targetUrl, referer, 2800).catch(() => null);
}

// server/services/distributedStore.ts
var UPSTASH_URL = String(
  process.env.UPSTASH_REDIS_REST_URL || process.env.REDIS_REST_URL || ""
).trim().replace(/\/+$/, "");
var UPSTASH_TOKEN = String(
  process.env.UPSTASH_REDIS_REST_TOKEN || process.env.REDIS_REST_TOKEN || ""
).trim();
function isDistributedStoreEnabled() {
  return Boolean(UPSTASH_URL && UPSTASH_TOKEN);
}
async function redisRestCommand(args) {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return null;
  try {
    const res = await fetch(UPSTASH_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(2500)
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.result ?? null;
  } catch (err) {
    logger.debug({ err }, "distributed_store_redis_rest_error");
    return null;
  }
}
async function saveDistributedKey(key, value, ttlSeconds = 86400) {
  if (!isDistributedStoreEnabled()) return;
  await redisRestCommand(["SET", `naimcine:${key}`, JSON.stringify(value), "EX", ttlSeconds]);
}
async function loadDistributedKey(key) {
  if (!isDistributedStoreEnabled()) return null;
  const raw = await redisRestCommand(["GET", `naimcine:${key}`]);
  if (!raw || typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
var snapshotWriteQueue = Promise.resolve();

// server/services/liveSignalOrchestrator.ts
var SLIDING_WINDOW_MS = 3e4;
var ERROR_RATE_THRESHOLD = 0.35;
var MIN_WINDOW_SAMPLES = 4;
var FAILURE_THRESHOLD = 3;
var HALF_OPEN_SUCCESS_REQUIRED = 2;
var BACKOFF_STEPS_MS = [15e3, 3e4, 6e4];
var ProviderCircuitRegistry = class {
  circuits = /* @__PURE__ */ new Map();
  customCooldownMs;
  failureThreshold;
  syncInFlight = /* @__PURE__ */ new Set();
  constructor(opts) {
    this.customCooldownMs = typeof opts?.cooldownMs === "number" ? opts.cooldownMs : null;
    this.failureThreshold = opts?.failureThreshold ?? FAILURE_THRESHOLD;
  }
  getDistributedKey(providerKey) {
    return `circuit:v2:${providerKey}`;
  }
  computeCooldownMs(openCount) {
    if (this.customCooldownMs !== null) return this.customCooldownMs;
    const base = BACKOFF_STEPS_MS[Math.min(Math.max(0, openCount - 1), BACKOFF_STEPS_MS.length - 1)];
    const jitter = Math.floor(base * 0.2 * Math.random());
    return base + jitter;
  }
  pruneWindow(entry, now) {
    const cutoff = now - SLIDING_WINDOW_MS;
    if (entry.events.length > 0) {
      let dropIdx = 0;
      while (dropIdx < entry.events.length && entry.events[dropIdx].ts < cutoff) {
        dropIdx += 1;
      }
      if (dropIdx > 0) entry.events.splice(0, dropIdx);
    }
    if (entry.events.length > 100) {
      entry.events.splice(0, entry.events.length - 100);
    }
    const total = entry.events.length;
    const errs = entry.events.reduce((acc, e) => acc + (e.ok ? 0 : 1), 0);
    entry.windowSamples = total;
    entry.windowErrorRate = total > 0 ? Number((errs / total).toFixed(3)) : 0;
  }
  syncToDistributed(entry) {
    if (!isDistributedStoreEnabled() || process.env.VITEST) return;
    const snapshot = this.toSnapshot(entry);
    const ttlSec = Math.max(45, Math.ceil((entry.cooldownUntil - Date.now()) / 1e3) + 30);
    void saveDistributedKey(this.getDistributedKey(entry.providerKey), snapshot, ttlSec).catch(
      () => {
      }
    );
  }
  refreshFromDistributedAsync(clean, entry, now) {
    if (!isDistributedStoreEnabled() || process.env.VITEST) return;
    if (now - entry.lastSyncedAt < 5e3 || this.syncInFlight.has(clean)) return;
    entry.lastSyncedAt = now;
    this.syncInFlight.add(clean);
    void loadDistributedKey(this.getDistributedKey(clean)).then((remote) => {
      if (!remote) return;
      if (remote.state === "OPEN" && remote.cooldownUntil > entry.cooldownUntil) {
        entry.state = "OPEN";
        entry.openedAt = remote.openedAt;
        entry.cooldownUntil = remote.cooldownUntil;
        entry.openCount = Math.max(entry.openCount, remote.openCount || 1);
        entry.lastError = remote.lastError || entry.lastError;
      }
    }).catch(() => {
    }).finally(() => {
      this.syncInFlight.delete(clean);
    });
  }
  toSnapshot(entry) {
    return {
      providerKey: entry.providerKey,
      state: entry.state,
      consecutiveFailures: entry.consecutiveFailures,
      halfOpenSuccesses: entry.halfOpenSuccesses,
      openCount: entry.openCount,
      windowErrorRate: entry.windowErrorRate,
      windowSamples: entry.windowSamples,
      openedAt: entry.openedAt,
      cooldownUntil: entry.cooldownUntil,
      halfOpenProbing: entry.halfOpenProbing,
      lastSuccessAt: entry.lastSuccessAt,
      lastError: entry.lastError
    };
  }
  getOrInit(providerKey) {
    const clean = String(providerKey || "unknown").trim().toLowerCase() || "unknown";
    let entry = this.circuits.get(clean);
    if (!entry) {
      entry = {
        providerKey: clean,
        state: "CLOSED",
        consecutiveFailures: 0,
        halfOpenSuccesses: 0,
        openCount: 0,
        windowErrorRate: 0,
        windowSamples: 0,
        openedAt: null,
        cooldownUntil: 0,
        halfOpenProbing: false,
        lastSuccessAt: null,
        events: [],
        lastSyncedAt: 0
      };
      this.circuits.set(clean, entry);
    }
    return entry;
  }
  getState(providerKey, now = Date.now()) {
    const entry = this.getOrInit(providerKey);
    this.refreshFromDistributedAsync(entry.providerKey, entry, now);
    this.pruneWindow(entry, now);
    if (entry.state === "OPEN" && now >= entry.cooldownUntil) {
      entry.state = "HALF_OPEN";
      entry.halfOpenProbing = false;
      entry.halfOpenSuccesses = 0;
    }
    return this.toSnapshot(entry);
  }
  canAttempt(providerKey, now = Date.now()) {
    const entry = this.getOrInit(providerKey);
    this.refreshFromDistributedAsync(entry.providerKey, entry, now);
    if (entry.state === "CLOSED") return true;
    if (entry.state === "OPEN") {
      if (now >= entry.cooldownUntil) {
        entry.state = "HALF_OPEN";
        entry.halfOpenProbing = true;
        entry.halfOpenSuccesses = 0;
        return true;
      }
      return false;
    }
    if (!entry.halfOpenProbing) {
      entry.halfOpenProbing = true;
      return true;
    }
    return false;
  }
  recordSuccess(providerKey, now = Date.now()) {
    const entry = this.getOrInit(providerKey);
    entry.events.push({ ts: now, ok: true });
    this.pruneWindow(entry, now);
    entry.consecutiveFailures = 0;
    entry.lastSuccessAt = now;
    entry.lastError = void 0;
    if (entry.state === "HALF_OPEN") {
      entry.halfOpenSuccesses += 1;
      entry.halfOpenProbing = false;
      if (entry.halfOpenSuccesses >= HALF_OPEN_SUCCESS_REQUIRED) {
        entry.state = "CLOSED";
        entry.openCount = 0;
        entry.halfOpenSuccesses = 0;
        entry.openedAt = null;
        entry.cooldownUntil = 0;
        this.syncToDistributed(entry);
      }
    } else {
      entry.state = "CLOSED";
      entry.openCount = 0;
      entry.openedAt = null;
      entry.cooldownUntil = 0;
      entry.halfOpenProbing = false;
    }
    return this.toSnapshot(entry);
  }
  recordFailure(providerKey, reason = "timeout", now = Date.now()) {
    const entry = this.getOrInit(providerKey);
    entry.events.push({ ts: now, ok: false });
    this.pruneWindow(entry, now);
    entry.consecutiveFailures += 1;
    entry.lastError = reason;
    const slidingRateTripped = (entry.windowSamples || 0) >= MIN_WINDOW_SAMPLES && (entry.windowErrorRate || 0) > ERROR_RATE_THRESHOLD;
    if (entry.state === "HALF_OPEN" || entry.consecutiveFailures >= this.failureThreshold || slidingRateTripped) {
      entry.state = "OPEN";
      entry.openCount += 1;
      entry.halfOpenSuccesses = 0;
      entry.openedAt = now;
      entry.cooldownUntil = now + this.computeCooldownMs(entry.openCount);
      entry.halfOpenProbing = false;
      this.syncToDistributed(entry);
    }
    return this.toSnapshot(entry);
  }
  isOpen(providerKey, now = Date.now()) {
    return this.getState(providerKey, now).state === "OPEN";
  }
  getAllSnapshots(now = Date.now()) {
    const out = [];
    for (const key of this.circuits.keys()) {
      out.push(this.getState(key, now));
    }
    return out;
  }
  clear() {
    this.circuits.clear();
  }
};
var providerCircuitRegistry = new ProviderCircuitRegistry();
var CODEC_CACHE_TTL_MS = 6 * 60 * 60 * 1e3;

// server/routes/proxies/hlsProxyHandler.ts
var MANIFEST_ORIGIN_BUDGET_MS = Math.max(
  1e3,
  Number(process.env.HLS_MANIFEST_TIMEOUT_MS || 1800)
);
var DVB_FAST_WAIT_BUDGET_MS = 1800;
var inFlightRawManifestMap = /* @__PURE__ */ new Map();
function getHostCircuitKey(targetUrl) {
  try {
    return `origin:${new URL(targetUrl).hostname.toLowerCase()}`;
  } catch {
    return "origin:unknown";
  }
}
async function fetchUpstreamHlsManifestFailFast(targetUrl, headers) {
  const hostKey = getHostCircuitKey(targetUrl);
  if (!providerCircuitRegistry.canAttempt(hostKey)) {
    return {
      ok: false,
      status: 503,
      reason: "Origin circuit open - failover immediately",
      failover: true
    };
  }
  try {
    let upstream = await streamingFetch(targetUrl, {
      headers,
      signal: AbortSignal.timeout(MANIFEST_ORIGIN_BUDGET_MS),
      timeoutMs: MANIFEST_ORIGIN_BUDGET_MS
    });
    if ((upstream.status === 400 || upstream.status === 401 || upstream.status === 403) && headers["Origin"]) {
      void upstream.body?.cancel?.().catch(() => {
      });
      const noOriginHeaders = { ...headers };
      delete noOriginHeaders["Origin"];
      upstream = await streamingFetch(targetUrl, {
        headers: noOriginHeaders,
        signal: AbortSignal.timeout(MANIFEST_ORIGIN_BUDGET_MS),
        timeoutMs: MANIFEST_ORIGIN_BUDGET_MS
      });
    }
    if (!upstream.ok) {
      void upstream.body?.cancel?.().catch(() => {
      });
      if (upstream.status >= 500 || upstream.status === 404 || upstream.status === 403) {
        providerCircuitRegistry.recordFailure(hostKey, `http_${upstream.status}`);
      }
      return {
        ok: false,
        status: 503,
        reason: `Upstream HLS HTTP ${upstream.status}`,
        failover: true
      };
    }
    const baseUrl = upstream.url || targetUrl;
    const manifestText = await upstream.text();
    if (!manifestText.includes("#EXTM3U") || /nosignal/i.test(manifestText)) {
      providerCircuitRegistry.recordFailure(hostKey, "invalid_or_nosignal_m3u8");
      return {
        ok: false,
        status: 503,
        reason: "Upstream signal offline or invalid playlist",
        failover: true
      };
    }
    providerCircuitRegistry.recordSuccess(hostKey);
    runtimeMetrics.recordUpstreamTransport(false, Buffer.byteLength(manifestText));
    return { ok: true, baseUrl, manifestText };
  } catch (err) {
    const reason = err instanceof Error ? err.name || err.message : "timeout";
    providerCircuitRegistry.recordFailure(hostKey, reason);
    return {
      ok: false,
      status: 503,
      reason: "Upstream HLS timeout - rotate source",
      failover: true
    };
  }
}
function applyManifestCacheHeaders(res, isStaticVod) {
  if (isStaticVod) {
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=600, immutable");
    res.setHeader("CDN-Cache-Control", "public, s-maxage=600, immutable");
  } else {
    res.setHeader("Cache-Control", "public, max-age=1, s-maxage=1, stale-while-revalidate=2");
    res.setHeader("CDN-Cache-Control", "public, s-maxage=1, stale-while-revalidate=2");
  }
}
function createHlsProxyHandler(getPublicOrigin2) {
  return async (req, res) => {
    const reqId = getOrCreateRequestId(req);
    const auth = verifyMediaProxyRequest(req);
    if (!auth.allowed) {
      res.status(403).send(auth.reason || "Forbidden");
      return;
    }
    const targetUrl = String(req.query.url || "");
    const referer = resolveKnownUpstreamReferer(targetUrl, String(req.query.referer || ""));
    const forceAac = req.query.aac === "1" || isDvbHeadendStream(targetUrl);
    const useAbs = req.query.abs === "1";
    const originPrefix = useAbs ? getPublicOrigin2(req) : "";
    const vodCacheKey = useAbs ? `${originPrefix}|${targetUrl}` : targetUrl;
    if (!targetUrl) {
      res.status(400).send("Missing url");
      return;
    }
    try {
      await assertSafeProxyUrl(targetUrl);
    } catch {
      res.status(403).send("Forbidden target host");
      return;
    }
    if (isDvbHeadendStream(targetUrl) && isDvbUpstreamCoolingDown(targetUrl)) {
      res.setHeader("X-Signal-Failover", "1");
      res.status(503).send("DVB upstream headend cooling down");
      return;
    }
    runtimeMetrics.recordMediaRequest("hls");
    evaluateDirectPlayEligibility(targetUrl, { referer, forceAac });
    if (isDvbHeadendStream(targetUrl) && req.query.raw_dvb !== "1" && req.query.probe !== "1" && req.headers["x-riffan-probe"] !== "1" && req.method !== "HEAD" && process.env.NODE_ENV !== "test" && !process.env.VITEST) {
      const profile = /profile=fast/i.test(targetUrl) || req.query.profile === "fast" ? "fast" : "hd";
      const existingDvbPath = getActiveDvbSessionPath(targetUrl, profile, true);
      const dvbPath = existingDvbPath || await Promise.race([
        ensureLiveDvbCleanHlsSession(targetUrl, profile, referer).catch(() => null),
        new Promise((r) => setTimeout(() => r(null), DVB_FAST_WAIT_BUDGET_MS))
      ]);
      if (dvbPath) {
        const cleanPlaylist = readLiveDvbPlaylistForIptv(dvbPath, originPrefix);
        if (cleanPlaylist) {
          applyProxyCorsHeaders(res, reqId, req);
          res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
          applyManifestCacheHeaders(res, false);
          res.setHeader("Content-Length", String(Buffer.byteLength(cleanPlaylist)));
          res.send(cleanPlaylist);
          return;
        }
      }
    }
    const cachedVod = !forceAac ? vodHlsManifestCache.get(vodCacheKey) : void 0;
    if (cachedVod) {
      runtimeMetrics.recordVodManifestHit();
      applyProxyCorsHeaders(res, reqId, req);
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      applyManifestCacheHeaders(res, true);
      res.setHeader("Content-Length", String(Buffer.byteLength(cachedVod)));
      if (req.method === "HEAD") {
        res.status(200).end();
        return;
      }
      res.send(cachedVod);
      return;
    }
    try {
      const headers = {
        "User-Agent": getPreferredUpstreamUa(targetUrl),
        Accept: "*/*"
      };
      if (referer) {
        headers["Referer"] = referer;
        try {
          headers["Origin"] = new URL(referer).origin;
        } catch {
        }
      }
      let baseUrl = targetUrl;
      let manifestText = "";
      const warmEntry = !forceAac && req.method !== "HEAD" ? consumeWarmRawManifest(targetUrl) : null;
      if (warmEntry) {
        baseUrl = warmEntry.baseUrl || targetUrl;
        manifestText = warmEntry.text;
      } else {
        const flightKey = `${targetUrl}|${referer}`;
        let pending = inFlightRawManifestMap.get(flightKey);
        if (!pending) {
          pending = fetchUpstreamHlsManifestFailFast(targetUrl, headers).finally(() => {
            inFlightRawManifestMap.delete(flightKey);
          });
          inFlightRawManifestMap.set(flightKey, pending);
        }
        const fetched = await pending;
        if (!fetched.ok) {
          applyProxyCorsHeaders(res, reqId, req);
          if (fetched.failover) {
            res.setHeader("X-Signal-Failover", "1");
          }
          res.status(fetched.status).send(fetched.reason);
          return;
        }
        baseUrl = fetched.baseUrl;
        manifestText = fetched.manifestText;
        setWarmRawManifest(targetUrl, { text: manifestText, baseUrl, referer });
      }
      const effectiveReferer = referer || new URL(baseUrl).origin + "/";
      let easyBroadcastTokenQs = "";
      try {
        const parsedBase = new URL(baseUrl);
        if (/(\.|^)easybroadcast\.io$/i.test(parsedBase.hostname) && parsedBase.searchParams.has("token")) {
          easyBroadcastTokenQs = parsedBase.search;
        }
      } catch {
      }
      const appendEasyBroadcastToken = (raw) => {
        if (!easyBroadcastTokenQs || /[?&]token=/i.test(raw)) return raw;
        return `${raw}${raw.includes("?") ? "&" : "?"}${easyBroadcastTokenQs.replace(/^\?/, "")}`;
      };
      const lines = manifestText.split(/\r?\n/);
      let nextLineIsVariantPlaylist = false;
      const discoveredTsUrls = [];
      const rewritten = lines.map((line) => {
        const trimmed = line.trim();
        if (!trimmed) return line;
        if (trimmed.startsWith("#")) {
          if (trimmed.startsWith("#EXT-X-STREAM-INF")) {
            nextLineIsVariantPlaylist = true;
          }
          if (trimmed.includes('URI="')) {
            return line.replace(/URI="([^"]+)"/g, (_match, uriVal) => {
              try {
                const absUri = new URL(uriVal, baseUrl).href;
                const unwrapped = unwrapRelaySegmentUrl(absUri, effectiveReferer);
                const resolvedUri = appendEasyBroadcastToken(unwrapped.url);
                if (trimmed.startsWith("#EXT-X-MEDIA") || resolvedUri.includes(".m3u8")) {
                  return `URI="${buildHlsProxyUrl(resolvedUri, unwrapped.referer, forceAac, originPrefix)}"`;
                }
                return `URI="${buildTsProxyUrl(resolvedUri, unwrapped.referer, forceAac, originPrefix)}"`;
              } catch {
                return _match;
              }
            });
          }
          return line;
        }
        try {
          const absUrl = new URL(trimmed, baseUrl).href;
          const unwrapped = unwrapRelaySegmentUrl(absUrl, effectiveReferer);
          const resolvedUrl = appendEasyBroadcastToken(unwrapped.url);
          const isPlaylist = nextLineIsVariantPlaylist || /\.m3u8(\?|$)/i.test(resolvedUrl) && !/relay\.videm\.buzz\/seg/i.test(absUrl) || resolvedUrl.includes("stream_tv=");
          nextLineIsVariantPlaylist = false;
          if (!isPlaylist) {
            discoveredTsUrls.push(resolvedUrl);
          }
          return isPlaylist ? buildHlsProxyUrl(resolvedUrl, unwrapped.referer, forceAac, originPrefix) : buildTsProxyUrl(resolvedUrl, unwrapped.referer, forceAac, originPrefix);
        } catch {
          nextLineIsVariantPlaylist = false;
          return line;
        }
      });
      let finalManifest = rewritten.join("\n");
      if (forceAac && discoveredTsUrls.length > 0 && req.method !== "HEAD") {
        for (const segUrl of discoveredTsUrls.slice(-2)) {
          remuxDvbTsToAac(segUrl, effectiveReferer, false).catch(() => {
          });
        }
        if (isDvbHeadendStream(targetUrl) && !manifestText.includes("#EXT-X-STREAM-INF")) {
          const seqMatch = manifestText.match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/i);
          if (seqMatch) {
            const baseSeq = parseInt(seqMatch[1], 10);
            const nowMs = Date.now();
            const currentSegs = [];
            let pendingExtinf = "#EXTINF:2.500000,";
            let segOffset = 0;
            for (const rawLine of lines) {
              const t = rawLine.trim();
              if (!t) continue;
              if (t.startsWith("#EXTINF:")) {
                pendingExtinf = t;
              } else if (!t.startsWith("#")) {
                try {
                  const abs = new URL(t, baseUrl).href;
                  currentSegs.push({
                    seq: baseSeq + segOffset,
                    extinf: pendingExtinf,
                    absUrl: abs,
                    proxiedUrl: buildTsProxyUrl(abs, effectiveReferer, true, originPrefix),
                    ts: nowMs
                  });
                  segOffset++;
                } catch {
                }
              }
            }
            if (currentSegs.length > 0) {
              const dvbCacheKey = useAbs ? `${originPrefix}|${targetUrl}` : targetUrl;
              const prevHistory = dvbRollingPlaylistMap.get(dvbCacheKey) || [];
              const bySeq = /* @__PURE__ */ new Map();
              for (const oldSeg of prevHistory) {
                if (nowMs - oldSeg.ts < 65e3 && dvbAacSegmentCache.has(oldSeg.absUrl)) {
                  bySeq.set(oldSeg.seq, oldSeg);
                }
              }
              for (const curSeg of currentSegs) {
                bySeq.set(curSeg.seq, curSeg);
              }
              const maxSeq = currentSegs[currentSegs.length - 1].seq;
              const contiguous = [];
              for (let s = maxSeq; s > maxSeq - 11; s--) {
                const found = bySeq.get(s);
                if (!found) break;
                contiguous.unshift(found);
              }
              dvbRollingPlaylistMap.set(dvbCacheKey, contiguous);
              if (contiguous.length > currentSegs.length) {
                const targetDurMatch = manifestText.match(/#EXT-X-TARGETDURATION:(\d+)/i);
                const targetDur = targetDurMatch ? targetDurMatch[1] : "4";
                const headerLines = [
                  "#EXTM3U",
                  "#EXT-X-VERSION:3",
                  `#EXT-X-MEDIA-SEQUENCE:${contiguous[0].seq}`,
                  "#EXT-X-ALLOW-CACHE:YES",
                  `#EXT-X-TARGETDURATION:${targetDur}`
                ];
                for (const seg of contiguous) {
                  headerLines.push(seg.extinf);
                  headerLines.push(seg.proxiedUrl);
                }
                finalManifest = headerLines.join("\n") + "\n";
              }
            }
          }
        }
      }
      const isStaticVodManifest = manifestText.includes("#EXT-X-ENDLIST") || !manifestText.includes("#EXT-X-MEDIA-SEQUENCE") && targetUrl.includes("ibra.lat");
      if (!forceAac && isStaticVodManifest) {
        vodHlsManifestCache.set(vodCacheKey, finalManifest);
      } else if (!forceAac && !isStaticVodManifest && discoveredTsUrls.length > 0 && req.method !== "HEAD") {
        const latestSeg = discoveredTsUrls[discoveredTsUrls.length - 1];
        if (latestSeg) {
          prefetchSegmentToWarmCache(latestSeg, effectiveReferer).catch(() => {
          });
        }
      }
      applyProxyCorsHeaders(res, reqId, req);
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      applyManifestCacheHeaders(res, isStaticVodManifest);
      res.setHeader("Content-Length", String(Buffer.byteLength(finalManifest)));
      if (req.method === "HEAD") {
        res.status(200).end();
        return;
      }
      res.send(finalManifest);
    } catch (err) {
      logger.error({ err, reqId, targetUrl }, "hls_proxy_fetch_failed");
      applyProxyCorsHeaders(res, reqId, req);
      res.setHeader("X-Signal-Failover", "1");
      res.status(503).send("HLS proxy fetch failed");
    }
  };
}

// server/routes/proxies/tsProxyHandler.ts
import { Readable as Readable2 } from "stream";
var SEGMENT_FETCH_TIMEOUT_MS = Math.max(
  2500,
  Number(process.env.TS_SEGMENT_TIMEOUT_MS || 4500)
);
function getHostCircuitKey2(targetUrl) {
  try {
    return `origin:${new URL(targetUrl).hostname.toLowerCase()}`;
  } catch {
    return "origin:unknown";
  }
}
function applyImmutableSegmentCacheHeaders(res, isSubtitle) {
  if (isSubtitle) {
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=600");
    res.setHeader("CDN-Cache-Control", "public, s-maxage=600");
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=300, s-maxage=600, immutable");
  res.setHeader("CDN-Cache-Control", "public, s-maxage=600, immutable");
}
async function handleTsProxy(req, res) {
  const reqId = getOrCreateRequestId(req);
  const auth = verifyMediaProxyRequest(req);
  if (!auth.allowed) {
    res.status(403).send(auth.reason || "Forbidden");
    return;
  }
  const targetUrl = String(req.query.url || "");
  const referer = resolveKnownUpstreamReferer(targetUrl, String(req.query.referer || ""));
  const forceAac = req.query.aac === "1" || isDvbHeadendStream(targetUrl);
  if (!targetUrl) {
    res.status(400).end();
    return;
  }
  try {
    await assertSafeProxyUrl(targetUrl);
  } catch {
    res.status(403).end();
    return;
  }
  runtimeMetrics.recordMediaRequest("ts");
  const isUrlSubtitle = /\.(vtt|webvtt|srt)(\?|$)/i.test(targetUrl);
  const isUrlMp4 = /\.mp4$/i.test(req.path) || /\.(m4s|mp4|cmfv|cmfa)(\?|$)/i.test(targetUrl) || /\/segs\/[^/]+\/init\./i.test(targetUrl) || /bcdn\.hakunaymatata\.com/i.test(targetUrl) || /[?&](?:mime|type)=video(?:%2F|\/)mp4/i.test(targetUrl);
  const effectiveForceAac = !isUrlSubtitle && !isUrlMp4 && forceAac;
  if (req.method === "HEAD") {
    if (effectiveForceAac) {
      try {
        const remuxedBuf = await remuxDvbTsToAac(targetUrl, referer, true);
        if (req.destroyed || res.writableEnded) return;
        if (!remuxedBuf || remuxedBuf.length < 564 || remuxedBuf[0] !== 71) {
          res.setHeader("X-Signal-Failover", "1");
          res.status(503).end();
          return;
        }
        applyProxyCorsHeaders(res, reqId, req);
        applyImmutableSegmentCacheHeaders(res, false);
        res.status(200);
        res.setHeader("Content-Type", "video/mp2t");
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Content-Length", String(remuxedBuf.length));
        res.end();
        return;
      } catch {
        if (!res.writableEnded) {
          res.setHeader("X-Signal-Failover", "1");
          res.status(503).end();
        }
        return;
      }
    }
    const defaultHeadCt = isUrlSubtitle ? "text/vtt; charset=utf-8" : isUrlMp4 ? "video/mp4" : "video/mp2t";
    try {
      const headers2 = {
        "User-Agent": getPreferredUpstreamUa(targetUrl),
        Accept: "*/*"
      };
      if (referer) headers2["Referer"] = referer;
      const upstream = await streamingFetch(targetUrl, {
        method: "HEAD",
        headers: headers2,
        timeoutMs: 3500
      });
      applyProxyCorsHeaders(res, reqId, req);
      applyImmutableSegmentCacheHeaders(res, isUrlSubtitle);
      res.status(upstream.status);
      res.setHeader("Content-Type", defaultHeadCt);
      res.setHeader("Accept-Ranges", upstream.headers.get("accept-ranges") || "bytes");
      const cl = upstream.headers.get("content-length");
      if (cl) res.setHeader("Content-Length", cl);
      res.end();
      return;
    } catch {
      applyProxyCorsHeaders(res, reqId, req);
      applyImmutableSegmentCacheHeaders(res, isUrlSubtitle);
      res.status(200);
      res.setHeader("Content-Type", defaultHeadCt);
      res.setHeader("Accept-Ranges", "bytes");
      res.end();
      return;
    }
  }
  if (effectiveForceAac) {
    try {
      const remuxedBuf = await remuxDvbTsToAac(targetUrl, referer, true);
      if (req.destroyed || res.writableEnded) return;
      if (!remuxedBuf || remuxedBuf.length < 564 || remuxedBuf[0] !== 71) {
        res.setHeader("X-Signal-Failover", "1");
        res.status(503).end();
        return;
      }
      applyProxyCorsHeaders(res, reqId, req);
      applyImmutableSegmentCacheHeaders(res, false);
      res.setHeader("Content-Type", "video/mp2t");
      res.setHeader("Accept-Ranges", "bytes");
      const aacRange = String(req.headers.range || "").match(/^bytes=(\d+)-(\d*)$/i);
      if (aacRange) {
        const start = parseInt(aacRange[1], 10);
        const rawEnd = aacRange[2] ? parseInt(aacRange[2], 10) : remuxedBuf.length - 1;
        if (start >= 0 && start < remuxedBuf.length) {
          const end = Math.min(remuxedBuf.length - 1, Math.max(start, rawEnd));
          const slice = remuxedBuf.subarray(start, end + 1);
          res.status(206);
          res.setHeader("Content-Range", `bytes ${start}-${end}/${remuxedBuf.length}`);
          res.setHeader("Content-Length", String(slice.length));
          res.end(slice);
          return;
        }
      }
      res.status(200);
      res.setHeader("Content-Length", String(remuxedBuf.length));
      res.end(remuxedBuf);
      return;
    } catch {
      if (req.destroyed || res.writableEnded) return;
      res.setHeader("X-Signal-Failover", "1");
      res.status(503).end();
      return;
    }
  }
  if (!effectiveForceAac && !isUrlSubtitle && !isUrlMp4 && !req.headers.range) {
    const warmSeg = getWarmPrefetchedSegment(targetUrl) || await getOrFetchSharedSegment(targetUrl, referer, SEGMENT_FETCH_TIMEOUT_MS);
    if (req.destroyed || res.writableEnded) return;
    if (warmSeg && warmSeg.buffer.length > 0) {
      const stripOffset = findDisguisedTsOffset(warmSeg.buffer);
      const outBuf = stripOffset > 0 ? warmSeg.buffer.subarray(stripOffset) : warmSeg.buffer;
      applyProxyCorsHeaders(res, reqId, req);
      applyImmutableSegmentCacheHeaders(res, false);
      res.status(200);
      res.setHeader("Content-Type", "video/mp2t");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Length", String(outBuf.length));
      res.end(outBuf);
      return;
    }
  }
  const hostKey = getHostCircuitKey2(targetUrl);
  if (!providerCircuitRegistry.canAttempt(hostKey)) {
    applyProxyCorsHeaders(res, reqId, req);
    res.setHeader("X-Signal-Failover", "1");
    res.status(503).end();
    return;
  }
  const headers = {
    "User-Agent": getPreferredUpstreamUa(targetUrl),
    Accept: "*/*"
  };
  if (referer) {
    headers["Referer"] = referer;
    try {
      headers["Origin"] = new URL(referer).origin;
    } catch {
    }
  }
  const rawRange = String(req.headers.range || "");
  const rangeMatch = rawRange.match(/^bytes=(\d+)-(\d*)$/i);
  const isInitialByteZeroRangeProbe = Boolean(rangeMatch && parseInt(rangeMatch[1], 10) === 0 && !isUrlMp4);
  if (req.headers.range && !isInitialByteZeroRangeProbe) {
    headers["Range"] = req.headers.range;
  }
  const hdrCtrl = new AbortController();
  const hdrTimer = setTimeout(() => hdrCtrl.abort(), SEGMENT_FETCH_TIMEOUT_MS);
  req.on("close", () => {
    if (!res.writableEnded) hdrCtrl.abort();
  });
  try {
    let upstream = await streamingFetch(targetUrl, {
      headers,
      signal: hdrCtrl.signal,
      timeoutMs: SEGMENT_FETCH_TIMEOUT_MS
    });
    if ((upstream.status === 400 || upstream.status === 401 || upstream.status === 403 || upstream.status === 406) && headers["Origin"]) {
      void upstream.body?.cancel?.().catch(() => {
      });
      const noOriginHeaders = { ...headers };
      delete noOriginHeaders["Origin"];
      const retryResp = await streamingFetch(targetUrl, {
        headers: noOriginHeaders,
        signal: hdrCtrl.signal,
        timeoutMs: SEGMENT_FETCH_TIMEOUT_MS
      }).catch(() => null);
      if (retryResp && retryResp.ok && retryResp.body) {
        upstream = retryResp;
      }
    } else if (upstream.status >= 500 || upstream.status === 429) {
      void upstream.body?.cancel?.().catch(() => {
      });
      await new Promise((r) => setTimeout(r, 140));
      if (!hdrCtrl.signal.aborted) {
        const retryResp = await streamingFetch(targetUrl, {
          headers,
          signal: hdrCtrl.signal,
          timeoutMs: SEGMENT_FETCH_TIMEOUT_MS
        }).catch(() => null);
        if (retryResp && retryResp.ok && retryResp.body) {
          upstream = retryResp;
        }
      }
    }
    clearTimeout(hdrTimer);
    if (!upstream.ok || !upstream.body) {
      void upstream.body?.cancel?.().catch(() => {
      });
      if (upstream.status >= 500 || upstream.status === 404) {
        providerCircuitRegistry.recordFailure(hostKey, `ts_http_${upstream.status}`);
      }
      applyProxyCorsHeaders(res, reqId, req);
      res.setHeader("X-Signal-Failover", "1");
      res.status(upstream.status === 429 ? 429 : 503).end();
      return;
    }
    providerCircuitRegistry.recordSuccess(hostKey);
    const rawCt = (upstream.headers.get("content-type") || "").toLowerCase();
    if (isUrlMp4 && (rawCt.startsWith("text/html") || rawCt.includes("application/json"))) {
      void upstream.body?.cancel?.().catch(() => {
      });
      applyProxyCorsHeaders(res, reqId, req);
      res.setHeader("X-Signal-Failover", "1");
      res.status(503).end();
      return;
    }
    const isSubtitleContent = isUrlSubtitle || rawCt.includes("vtt") || rawCt.includes("subrip");
    const isDisguisedSegment = !isSubtitleContent && (!rawCt || rawCt.startsWith("text/html") || rawCt.startsWith("text/plain") || rawCt.startsWith("text/css") || rawCt.startsWith("image/") || rawCt.startsWith("font/") || rawCt.includes("woff") || rawCt.includes("javascript") || rawCt.startsWith("application/octet-stream"));
    const shouldSniffImageHeader = !isUrlMp4 && !isSubtitleContent && isDisguisedSegment && (!req.headers.range || isInitialByteZeroRangeProbe);
    const cl = upstream.headers.get("content-length");
    const cr = upstream.headers.get("content-range");
    const ar = upstream.headers.get("accept-ranges");
    if (isInitialByteZeroRangeProbe && shouldSniffImageHeader && rangeMatch) {
      const parsedReqEnd = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : 65535;
      const maxProbeBytes = Math.min(512 * 1024, Math.max(65536, parsedReqEnd + 16384));
      const reader = upstream.body.getReader();
      const probeChunks2 = [];
      let totalRead = 0;
      let streamCompleted = false;
      try {
        while (totalRead < maxProbeBytes) {
          const { done, value } = await reader.read();
          if (done) {
            streamCompleted = true;
            break;
          }
          if (value && value.length > 0) {
            const b = Buffer.from(value);
            probeChunks2.push(b);
            totalRead += b.length;
          }
        }
      } finally {
        await reader.cancel().catch(() => {
        });
      }
      const fullBuf = Buffer.concat(probeChunks2);
      const offset = findDisguisedTsOffset(fullBuf);
      const cleanBuf = offset > 0 ? fullBuf.subarray(offset) : fullBuf;
      const crTotalMatch = cr?.match(/\/(\d+)$/);
      const rawTotalLen = crTotalMatch ? parseInt(crTotalMatch[1], 10) : cl ? parseInt(cl, 10) : streamCompleted ? fullBuf.length : 0;
      const adjustedTotal = rawTotalLen > offset ? rawTotalLen - offset : Math.max(cleanBuf.length, 1);
      const reqEnd = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : cleanBuf.length - 1;
      const end = Math.min(Math.max(cleanBuf.length - 1, 0), Math.max(0, reqEnd));
      const slice = cleanBuf.subarray(0, end + 1);
      applyProxyCorsHeaders(res, reqId, req);
      applyImmutableSegmentCacheHeaders(res, false);
      res.status(206);
      res.setHeader("Content-Type", "video/mp2t");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Range", `bytes 0-${end}/${adjustedTotal}`);
      res.setHeader("Content-Length", String(slice.length));
      res.end(slice);
      return;
    }
    const writeCommonHeaders = (clAdjust = 0) => {
      res.status(upstream.status);
      applyProxyCorsHeaders(res, reqId, req);
      applyImmutableSegmentCacheHeaders(res, isSubtitleContent);
      res.setHeader(
        "Content-Type",
        isSubtitleContent ? "text/vtt; charset=utf-8" : isDisguisedSegment ? isUrlMp4 ? "video/mp4" : "video/mp2t" : rawCt
      );
      if (cl) {
        const numCl = Number(cl);
        if (Number.isFinite(numCl) && numCl > clAdjust) {
          res.setHeader("Content-Length", String(numCl - clAdjust));
        }
      }
      if (cr) res.setHeader("Content-Range", cr);
      res.setHeader("Accept-Ranges", ar || "bytes");
    };
    const nodeStream = Readable2.fromWeb(upstream.body);
    runtimeMetrics.adjustActiveMediaStreams(1);
    let streamMetricClosed = false;
    const releaseStreamMetric = () => {
      if (streamMetricClosed) return;
      streamMetricClosed = true;
      runtimeMetrics.adjustActiveMediaStreams(-1);
    };
    res.once("close", releaseStreamMetric);
    res.once("finish", releaseStreamMetric);
    let streamIdleTimer = null;
    const armIdleTimer = () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      streamIdleTimer = setTimeout(() => {
        nodeStream.destroy();
      }, 2e4);
    };
    armIdleTimer();
    nodeStream.on("data", armIdleTimer);
    nodeStream.once("end", () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
    });
    nodeStream.once("close", () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      releaseStreamMetric();
    });
    nodeStream.on("error", () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      releaseStreamMetric();
      if (!res.headersSent) {
        res.setHeader("X-Signal-Failover", "1");
        res.status(503);
      }
      if (!res.writableEnded) res.end();
    });
    req.on("close", () => {
      if (streamIdleTimer) clearTimeout(streamIdleTimer);
      releaseStreamMetric();
      if (!res.writableEnded && !nodeStream.destroyed) nodeStream.destroy();
    });
    runtimeMetrics.recordUpstreamTransport(false);
    if (!shouldSniffImageHeader) {
      writeCommonHeaders(0);
      nodeStream.pipe(res);
      return;
    }
    let headerChecked = false;
    const probeChunks = [];
    let probeLen = 0;
    const flushInitial = (ended) => {
      if (headerChecked) return;
      headerChecked = true;
      const headBuf = Buffer.concat(probeChunks);
      const offset = findDisguisedTsOffset(headBuf);
      writeCommonHeaders(offset);
      if (offset > 0) {
        res.write(headBuf.subarray(offset));
      } else if (headBuf.length > 0) {
        res.write(headBuf);
      }
      probeChunks.length = 0;
      if (ended) {
        res.end();
      }
    };
    nodeStream.on("data", (chunk) => {
      if (!headerChecked) {
        const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        probeChunks.push(b);
        probeLen += b.length;
        if (probeLen >= 512) {
          flushInitial(false);
        }
      } else if (!res.writableEnded) {
        if (!res.write(chunk)) {
          nodeStream.pause();
          res.once("drain", () => nodeStream.resume());
        }
      }
    });
    nodeStream.once("end", () => {
      if (!headerChecked) {
        flushInitial(true);
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  } catch (err) {
    clearTimeout(hdrTimer);
    if (req.destroyed || res.writableEnded) return;
    const reason = err instanceof Error ? err.name || err.message : "ts_stream_error";
    providerCircuitRegistry.recordFailure(hostKey, reason);
    if (res.headersSent) {
      res.end();
      return;
    }
    applyProxyCorsHeaders(res, reqId, req);
    res.setHeader("X-Signal-Failover", "1");
    res.status(503).end();
  }
}

// server/routes/proxies.ts
function registerProxyRoutes(app2, deps) {
  const { getPublicOrigin: getPublicOrigin2 } = deps;
  app2.options(
    [
      "/api/dvb-live/release",
      "/api/dvb-live/:sessionKey/:filename",
      "/api/vod-manifest/:filename",
      "/api/embed-proxy",
      "/api/embed-fetch",
      "/api/hls-proxy",
      "/api/hls-proxy/:filename",
      "/api/ts-proxy",
      "/api/ts-proxy/:filename",
      "/naim-cine.m3u",
      "/NAIM-CINE-Samsung-TV.m3u",
      "/riffantv.m3u",
      "/riffantv-smarttv.m3u",
      "/channels.m3u",
      "/playlist.m3u",
      "/iptv.m3u",
      "/naim-cine.m3u8",
      "/api/iptv/playlist.m3u",
      "/api/iptv/live/:channelId",
      "/api/iptv/logo/:channelId",
      "/epg.xml",
      "/riffantv-epg.xml",
      "/api/iptv/epg.xml"
    ],
    (req, res) => {
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.status(204).end();
    }
  );
  registerEmbedProxyRoutes(app2);
  app2.post("/api/dvb-live/release", (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId);
    let bodyObj = {};
    if (req.body && typeof req.body === "object") {
      bodyObj = req.body;
    } else if (typeof req.body === "string") {
      try {
        bodyObj = JSON.parse(req.body);
      } catch {
        bodyObj = {};
      }
    }
    const urls = Array.isArray(bodyObj.urls) ? bodyObj.urls.filter((u) => typeof u === "string") : [];
    const released = releaseLiveDvbSessions(urls);
    res.json({ success: true, released });
  });
  const handleVodManifest = createVodManifestHandler(getPublicOrigin2);
  app2.get("/api/vod-manifest/:filename", handleVodManifest);
  app2.head("/api/vod-manifest/:filename", handleVodManifest);
  app2.get("/api/dvb-live/:sessionKey/:filename", handleDvbLive);
  app2.head("/api/dvb-live/:sessionKey/:filename", handleDvbLive);
  const handleHlsProxy = createHlsProxyHandler(getPublicOrigin2);
  app2.get(["/api/hls-proxy", "/api/hls-proxy/:filename"], handleHlsProxy);
  app2.head(["/api/hls-proxy", "/api/hls-proxy/:filename"], handleHlsProxy);
  app2.get(["/api/ts-proxy", "/api/ts-proxy/:filename"], handleTsProxy);
  app2.head(["/api/ts-proxy", "/api/ts-proxy/:filename"], handleTsProxy);
}

// server/utils/gracefulShutdown.ts
function createGracefulShutdownHandler(deps) {
  let shuttingDown = false;
  const timeoutMs = deps.timeoutMs ?? 2500;
  const exitFn = deps.exitFn ?? ((code) => process.exit(code));
  return async function handleShutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "graceful_shutdown_started");
    const forceTimer = setTimeout(() => {
      logger.warn({ signal, timeoutMs }, "graceful_shutdown_forced_exit");
      exitFn(0);
    }, timeoutMs);
    forceTimer.unref?.();
    for (const stop of deps.stopTimers || []) {
      try {
        stop();
      } catch (err) {
        logger.warn({ err }, "graceful_shutdown_timer_stop_error");
      }
    }
    for (const cleanup of deps.cleanupSessions || []) {
      try {
        await cleanup();
      } catch (err) {
        logger.warn({ err }, "graceful_shutdown_session_cleanup_error");
      }
    }
    if (deps.wss) {
      try {
        for (const client of deps.wss.clients) {
          try {
            if (client.readyState === client.OPEN || client.readyState === client.CONNECTING) {
              client.close(1001, "Server restarting");
            }
          } catch {
          }
        }
        await new Promise((resolve) => {
          deps.wss?.close(() => resolve());
        });
      } catch (err) {
        logger.warn({ err }, "graceful_shutdown_wss_close_error");
      }
    }
    if (typeof deps.httpServer.closeIdleConnections === "function") {
      try {
        deps.httpServer.closeIdleConnections();
      } catch {
      }
    }
    if (typeof deps.httpServer.closeAllConnections === "function") {
      try {
        deps.httpServer.closeAllConnections();
      } catch {
      }
    }
    await new Promise((resolve) => {
      deps.httpServer.close((err) => {
        if (err) {
          logger.warn({ err }, "graceful_shutdown_http_close_warning");
        }
        resolve();
      });
    });
    clearTimeout(forceTimer);
    logger.info({ signal }, "graceful_shutdown_complete");
    exitFn(0);
  };
}

// server/mediaServer.ts
dns3.setDefaultResultOrder("ipv4first");
var MEDIA_PORT = Number(process.env.MEDIA_PORT || 3001);
var app = express2();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(
  compression({
    filter: (req, res) => {
      const p = (req.path || "").toLowerCase();
      if (p.endsWith(".ts") || p.endsWith(".m4s") || p.startsWith("/api/ts-proxy") || p.startsWith("/api/dvb-live/")) {
        return false;
      }
      return compression.filter(req, res);
    }
  })
);
app.use(securityHeadersMiddleware);
function getPublicOrigin(req) {
  const rawProto = String(req.headers["x-forwarded-proto"] || req.protocol || "http").split(",")[0].trim();
  const rawHost = String(req.headers["x-forwarded-host"] || req.get("host") || `localhost:${MEDIA_PORT}`).split(",")[0].trim();
  return `${rawProto}://${rawHost}`;
}
app.get(["/health", "/ready"], (_req, res) => {
  res.json({
    ok: true,
    role: "riffan-media-plane",
    env: ENV.nodeEnv,
    mediaPlane: getMediaPlaneSnapshot(),
    ts: Date.now()
  });
});
app.get("/metrics", (_req, res) => {
  const snap = getMediaPlaneSnapshot();
  res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
  res.send(
    [
      "# HELP riffan_media_dvb_sessions Active FFmpeg DVB sessions",
      "# TYPE riffan_media_dvb_sessions gauge",
      `riffan_media_dvb_sessions ${snap.activeDvbFfmpegSessions}`,
      "# HELP riffan_media_direct_play_pct Direct play percentage",
      "# TYPE riffan_media_direct_play_pct gauge",
      `riffan_media_direct_play_pct ${snap.directPlayEligiblePct}`
    ].join("\n") + "\n"
  );
});
registerProxyRoutes(app, { getPublicOrigin });
var httpServer = createServer(app);
httpServer.listen(MEDIA_PORT, "0.0.0.0", () => {
  logger.info({ port: MEDIA_PORT }, "riffan_media_plane_started");
});
var shutdown = createGracefulShutdownHandler({
  httpServer,
  cleanupSessions: [
    () => {
      destroyAllLiveDvbSessions();
    }
  ]
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
