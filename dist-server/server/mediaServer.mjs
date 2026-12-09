var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server/config/env.ts
import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
function resolveWorkspaceRootDir() {
  const candidates = [
    process.cwd(),
    path.resolve(__dirname, "../.."),
    path.resolve(__dirname, "..")
  ];
  for (const dir of candidates) {
    try {
      if (fs.existsSync(path.join(dir, "package.json")) && (fs.existsSync(path.join(dir, "dist")) || fs.existsSync(path.join(dir, "public")) || fs.existsSync(path.join(dir, "server")))) {
        return dir;
      }
    } catch {
    }
  }
  return process.cwd();
}
function normalizePublicBaseUrl(raw) {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.origin;
  } catch {
    return "";
  }
}
function deriveHostFromUrl(rawUrl) {
  if (!rawUrl) return "";
  try {
    return new URL(rawUrl).host;
  } catch {
    return "";
  }
}
var __filename, __dirname, ROOT_DIR, isProdEnv, parsedEnvPort, rawProxyScope, resolvedProxyScope, resolvedPublicBaseUrl, resolvedLegacyAppUrl, resolvedPublicDomain, defaultVapidHost, rawDataDir, resolvedDataDir, ENV;
var init_env = __esm({
  "server/config/env.ts"() {
    "use strict";
    __filename = fileURLToPath(import.meta.url);
    __dirname = path.dirname(__filename);
    ROOT_DIR = resolveWorkspaceRootDir();
    isProdEnv = process.env.NODE_ENV === "production";
    parsedEnvPort = Number(process.env.PORT);
    rawProxyScope = String(process.env.RIFFAN_SPAIN_PROXY_SCOPE || "auto_spanish").trim().toLowerCase();
    resolvedProxyScope = rawProxyScope === "all_streaming" || rawProxyScope === "off" ? rawProxyScope : "auto_spanish";
    resolvedPublicBaseUrl = normalizePublicBaseUrl(
      String(process.env.PUBLIC_BASE_URL || "")
    );
    resolvedLegacyAppUrl = normalizePublicBaseUrl(String(process.env.APP_URL || ""));
    resolvedPublicDomain = String(process.env.PUBLIC_APP_DOMAIN || "").trim() || deriveHostFromUrl(resolvedPublicBaseUrl);
    defaultVapidHost = resolvedPublicDomain ? resolvedPublicDomain.replace(/:\d+$/, "") : "localhost";
    rawDataDir = String(process.env.DATA_DIR || "./data").trim() || "./data";
    resolvedDataDir = path.isAbsolute(rawDataDir) ? path.resolve(rawDataDir) : path.resolve(ROOT_DIR, rawDataDir);
    ENV = {
      port: Number.isFinite(parsedEnvPort) && parsedEnvPort > 0 ? parsedEnvPort : 3e3,
      nodeEnv: isProdEnv ? "production" : process.env.NODE_ENV === "test" ? "test" : "development",
      isProd: isProdEnv,
      dataDir: resolvedDataDir,
      jwtSecret: String(process.env.JWT_SECRET || "").trim(),
      adminEmail: String(process.env.ADMIN_EMAIL || "").trim().toLowerCase(),
      adminPassword: String(process.env.ADMIN_PASSWORD || "").trim(),
      tmdbApiKey: process.env.TMDB_API_KEY || "90b2cae8d7161e8ba0f3836240d7d352",
      publicBaseUrl: resolvedPublicBaseUrl,
      publicDomain: resolvedPublicDomain,
      appUrl: resolvedPublicBaseUrl || resolvedLegacyAppUrl,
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
      vapidSubject: String(process.env.VAPID_SUBJECT || `mailto:admin@${defaultVapidHost}`).trim()
    };
  }
});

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
var logger;
var init_logger = __esm({
  "server/utils/logger.ts"() {
    "use strict";
    logger = pino({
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
  }
});

// server/services/runtimeMetricsCollector.ts
import os2 from "os";
import { monitorEventLoopDelay } from "perf_hooks";
var RuntimeMetricsCollector, runtimeMetrics;
var init_runtimeMetricsCollector = __esm({
  "server/services/runtimeMetricsCollector.ts"() {
    "use strict";
    RuntimeMetricsCollector = class {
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
        const cpuCount = Math.max(1, os2.cpus()?.length || 1);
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
          cpuCores: os2.cpus()?.length || 1,
          memory: {
            rssMb: Math.round(mem.rss / (1024 * 1024)),
            heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
            heapTotalMb: Math.round(mem.heapTotal / (1024 * 1024)),
            externalMb: Math.round(mem.external / (1024 * 1024)),
            systemFreeMb: Math.round(os2.freemem() / (1024 * 1024)),
            systemTotalMb: Math.round(os2.totalmem() / (1024 * 1024))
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
    runtimeMetrics = new RuntimeMetricsCollector();
  }
});

// server/services/localDataStore.ts
import crypto3 from "crypto";
import fs6 from "fs";
import path5 from "path";
function getDataDir() {
  return ENV.dataDir;
}
function resolveDataPath(...segments) {
  const baseDir = path5.resolve(getDataDir());
  const target = path5.resolve(baseDir, ...segments);
  if (target !== baseDir && !target.startsWith(baseDir + path5.sep)) {
    throw new Error("Path traversal outside DATA_DIR is forbidden");
  }
  return target;
}
function readJsonFileSync(relativePath, fallback) {
  try {
    const fullPath = resolveDataPath(relativePath);
    if (!fs6.existsSync(fullPath)) return fallback;
    const raw = fs6.readFileSync(fullPath, "utf8");
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch (err) {
    logger.debug({ err, relativePath }, "local_data_read_sync_fallback");
    return fallback;
  }
}
async function readJsonFile(relativePath, fallback) {
  try {
    const fullPath = resolveDataPath(relativePath);
    if (!fs6.existsSync(fullPath)) return fallback;
    const raw = await fs6.promises.readFile(fullPath, "utf8");
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch (err) {
    logger.debug({ err, relativePath }, "local_data_read_fallback");
    return fallback;
  }
}
function writeJsonFileAtomic(relativePath, value, options) {
  const fullPath = resolveDataPath(relativePath);
  const mode = options?.mode ?? 384;
  const serialized = options?.pretty ? JSON.stringify(value, null, 2) : JSON.stringify(value);
  const prev = writeChains.get(fullPath) ?? Promise.resolve();
  const next = prev.catch(() => {
  }).then(async () => {
    const parentDir = path5.dirname(fullPath);
    await fs6.promises.mkdir(parentDir, { recursive: true, mode: 488 });
    const tmpPath = `${fullPath}.${process.pid}.${crypto3.randomBytes(4).toString("hex")}.tmp`;
    await fs6.promises.writeFile(tmpPath, serialized, { encoding: "utf8", mode });
    await fs6.promises.rename(tmpPath, fullPath);
  }).finally(() => {
    if (writeChains.get(fullPath) === next) {
      writeChains.delete(fullPath);
    }
  });
  writeChains.set(fullPath, next);
  return next;
}
async function deleteDataFile(relativePath) {
  try {
    const fullPath = resolveDataPath(relativePath);
    await fs6.promises.rm(fullPath, { force: true });
  } catch {
  }
}
function safeFileKey(raw) {
  return crypto3.createHash("sha256").update(String(raw || "")).digest("hex").slice(0, 40);
}
var writeChains;
var init_localDataStore = __esm({
  "server/services/localDataStore.ts"() {
    "use strict";
    init_env();
    init_logger();
    writeChains = /* @__PURE__ */ new Map();
  }
});

// server/services/distributedStore.ts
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
function kvRelPath(key) {
  return `kv/${safeFileKey(key)}.json`;
}
async function saveDistributedKey(key, value, ttlSeconds = 86400) {
  if (isDistributedStoreEnabled()) {
    await redisRestCommand(["SET", `naimcine:${key}`, JSON.stringify(value), "EX", ttlSeconds]);
  }
  if (process.env.VITEST) return;
  const expiresAt = Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1e3 : null;
  const envelope = { value, expiresAt };
  await writeJsonFileAtomic(kvRelPath(key), envelope, { mode: 384 }).catch((err) => {
    logger.debug({ err, key }, "local_kv_write_failed");
  });
}
async function loadDistributedKey(key) {
  if (isDistributedStoreEnabled()) {
    const raw = await redisRestCommand(["GET", `naimcine:${key}`]);
    if (raw && typeof raw === "string") {
      try {
        return JSON.parse(raw);
      } catch {
      }
    }
  }
  if (process.env.VITEST) return null;
  const rel = kvRelPath(key);
  const envelope = await readJsonFile(rel, null);
  if (!envelope || typeof envelope !== "object" || !("value" in envelope)) return null;
  if (typeof envelope.expiresAt === "number" && Date.now() > envelope.expiresAt) {
    void deleteDataFile(rel);
    return null;
  }
  return envelope.value;
}
var UPSTASH_URL, UPSTASH_TOKEN;
var init_distributedStore = __esm({
  "server/services/distributedStore.ts"() {
    "use strict";
    init_logger();
    init_localDataStore();
    UPSTASH_URL = String(
      process.env.UPSTASH_REDIS_REST_URL || process.env.REDIS_REST_URL || ""
    ).trim().replace(/\/+$/, "");
    UPSTASH_TOKEN = String(
      process.env.UPSTASH_REDIS_REST_TOKEN || process.env.REDIS_REST_TOKEN || ""
    ).trim();
  }
});

// server/services/footballHelpers/teamMatchingAndFotmobDay.ts
function normalizeFootballToken(raw) {
  return String(raw || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}
function escapeFotmobRe(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function hasFotmobWholePhrase(hay, phrase) {
  if (!phrase) return false;
  return new RegExp(`(?:^|\\s)${escapeFotmobRe(phrase)}(?:$|\\s)`).test(hay);
}
function isYouthOrReserveFootballText(raw) {
  const norm = normalizeFootballToken(raw);
  if (!norm) return false;
  return YOUTH_AGE_GROUP_RE.test(norm) || RESERVE_SQUAD_RE.test(norm);
}
function isWomenFootballText(raw) {
  const norm = normalizeFootballToken(raw);
  if (!norm) return false;
  return WOMEN_COMPETITION_OR_TEAM_RE.test(norm);
}
function areFootballFixtureCategoriesCompatible(targetContext, candidateContext) {
  const targetYouth = isYouthOrReserveFootballText(targetContext);
  const candidateYouth = isYouthOrReserveFootballText(candidateContext);
  if (targetYouth !== candidateYouth) return false;
  const targetWomen = isWomenFootballText(targetContext);
  const candidateWomen = isWomenFootballText(candidateContext);
  if (targetWomen !== candidateWomen) {
    if (!targetWomen && candidateWomen) return false;
  }
  return true;
}
function hasFotmobClubConflict(a, b) {
  const aYouthMatch = a.match(YOUTH_AGE_GROUP_RE);
  const bYouthMatch = b.match(YOUTH_AGE_GROUP_RE);
  if (Boolean(aYouthMatch) !== Boolean(bYouthMatch)) return true;
  if (aYouthMatch && bYouthMatch) {
    const aAge = aYouthMatch[1].replace(/\s+/g, "");
    const bAge = bYouthMatch[1].replace(/\s+/g, "");
    if (aAge !== bAge) return true;
  }
  const aReserve = RESERVE_SQUAD_RE.test(a);
  const bReserve = RESERVE_SQUAD_RE.test(b);
  if (aReserve !== bReserve) return true;
  const aRealMadrid = /\breal madrid\b/.test(a);
  const bRealMadrid = /\breal madrid\b/.test(b);
  const aAtleti = /\b(?:atletico(?: de)? madrid|atl madrid|at madrid|atleti)\b/.test(a);
  const bAtleti = /\b(?:atletico(?: de)? madrid|atl madrid|at madrid|atleti)\b/.test(b);
  if (aRealMadrid && bAtleti && !bRealMadrid || bRealMadrid && aAtleti && !aRealMadrid) return true;
  const aManUtd = /\b(?:manchester united|manchester utd|man utd)\b/.test(a);
  const bManUtd = /\b(?:manchester united|manchester utd|man utd)\b/.test(b);
  const aManCity = /\b(?:manchester city|man city)\b/.test(a);
  const bManCity = /\b(?:manchester city|man city)\b/.test(b);
  if (aManUtd && bManCity || bManUtd && aManCity) return true;
  const aInter = /\b(?:inter milan|internazionale)\b|^inter$/.test(a);
  const bInter = /\b(?:inter milan|internazionale)\b|^inter$/.test(b);
  const aMilan = /\bac milan\b|^milan$/.test(a);
  const bMilan = /\bac milan\b|^milan$/.test(b);
  if (aInter && bMilan || bInter && aMilan) return true;
  const aPsg = /\b(?:psg|paris saint germain|paris st germain|paris sg)\b/.test(a);
  const bPsg = /\b(?:psg|paris saint germain|paris st germain|paris sg)\b/.test(b);
  const aParisFc = /\bparis fc\b|\bpfc\b/.test(a);
  const bParisFc = /\bparis fc\b|\bpfc\b/.test(b);
  if (aPsg && bParisFc || bPsg && aParisFc) return true;
  return false;
}
function doFootballTeamNamesMatch(aRaw, bRaw) {
  const a = normalizeFootballToken(aRaw);
  const b = normalizeFootballToken(bRaw);
  if (!a || !b) return false;
  if (hasFotmobClubConflict(a, b)) return false;
  if (a === b) return true;
  if ((hasFotmobWholePhrase(a, b) || hasFotmobWholePhrase(b, a)) && !STOPWORDS.has(a) && !STOPWORDS.has(b) && Math.min(a.length, b.length) >= 4) {
    return true;
  }
  const aUnderscore = a.replace(/\s+/g, "_");
  const bUnderscore = b.replace(/\s+/g, "_");
  const aAliases = TEAM_NORMALIZE_ALIASES[aUnderscore] || [a];
  const bAliases = TEAM_NORMALIZE_ALIASES[bUnderscore] || [b];
  for (const al of aAliases) {
    for (const bl of bAliases) {
      if (al === bl) return true;
      if ((hasFotmobWholePhrase(al, bl) || hasFotmobWholePhrase(bl, al)) && !STOPWORDS.has(al) && !STOPWORDS.has(bl) && Math.min(al.length, bl.length) >= 4) {
        return true;
      }
    }
  }
  const aTokens = a.split(" ").filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  const bTokens = b.split(" ").filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  return aTokens.some((tok) => bTokens.includes(tok));
}
function getMadridDateKey(dayOffset = 0) {
  const d = /* @__PURE__ */ new Date();
  d.setDate(d.getDate() + dayOffset);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(d).replace(/-/g, "");
}
async function fetchFotmobDayIndex(dateKeyInput) {
  const madridToday = getMadridDateKey(0);
  const dateKey = dateKeyInput && /^\d{8}$/.test(dateKeyInput) ? dateKeyInput : madridToday;
  const isToday = dateKey === madridToday;
  const ttlMs = isToday ? 20 * 1e3 : 5 * 60 * 1e3;
  const cached = fotmobDayCache.get(dateKey);
  if (cached && Date.now() - cached.ts < ttlMs) {
    return cached.matches;
  }
  try {
    const res = await fetch(`https://www.fotmob.com/api/data/matches?date=${dateKey}`, {
      headers: FOTMOB_HEADERS,
      signal: AbortSignal.timeout(5500)
    });
    if (!res.ok) return cached?.matches || [];
    const data = await res.json();
    const leagues = Array.isArray(data?.leagues) ? data.leagues : [];
    const madridTimeFmt = new Intl.DateTimeFormat("es-ES", {
      timeZone: "Europe/Madrid",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
    const out = [];
    for (const lg of leagues) {
      const leagueId = Number(lg?.primaryId || lg?.id || 0);
      const leagueName = String(lg?.name || "F\xFAtbol").trim();
      const ccode = String(lg?.ccode || "INT").toUpperCase();
      const flagIso = CCODE_TO_FLAG[ccode] || "eu";
      const regionFlagUrl = `https://flagcdn.com/w40/${flagIso}.png`;
      const rawMatches = Array.isArray(lg?.matches) ? lg.matches : [];
      for (const m of rawMatches) {
        const fotmobId = String(m?.id || "").trim();
        if (!fotmobId) continue;
        const homeId = Number(m?.home?.id || 0);
        const awayId = Number(m?.away?.id || 0);
        const homeName = String(m?.home?.name || "Local").trim();
        const awayName = String(m?.away?.name || "Visitante").trim();
        const st = m?.status || {};
        const started = Boolean(st.started);
        const finished = Boolean(st.finished);
        const cancelled = Boolean(st.cancelled);
        const statusState = finished || cancelled ? "finished" : started ? "live" : "upcoming";
        const utcStr = String(st.utcTime || "");
        const kickoffDate = utcStr ? new Date(utcStr) : new Date(Number(m?.timeTS || Date.now()));
        const kickoffTime = Number.isNaN(kickoffDate.getTime()) ? "20:45" : madridTimeFmt.format(kickoffDate);
        let statusLabel = "";
        if (statusState === "live") {
          const raw = String(st?.liveTime?.short || st?.reason?.short || "EN VIVO").trim();
          if (/^(ht|half-time|half time|half_time|descanso)$/i.test(raw)) {
            statusLabel = "Descanso";
          } else {
            statusLabel = raw;
          }
        } else if (statusState === "finished") {
          const raw = String(st?.reason?.short || "FT").trim();
          if (cancelled || /^can(cel.*)?$/i.test(raw)) {
            statusLabel = "Cancelado";
          } else if (/^(ppd|pst|postponed)$/i.test(raw)) {
            statusLabel = "Aplazado";
          } else if (/^(susp|suspended|abd|abandoned)$/i.test(raw)) {
            statusLabel = "Suspendido";
          } else if (/pen/i.test(raw)) {
            statusLabel = "Penaltis";
          } else if (/aet/i.test(raw)) {
            statusLabel = "Pr\xF3rroga";
          } else {
            statusLabel = /^(ft|full-time|full time|finished)$/i.test(raw) ? "Final" : raw;
          }
        } else {
          statusLabel = "Por empezar";
        }
        const homeScore = statusState === "upcoming" ? "-" : String(m?.home?.score ?? "0");
        const awayScore = statusState === "upcoming" ? "-" : String(m?.away?.score ?? "0");
        out.push({
          fotmobId,
          leagueId,
          leagueName,
          ccode,
          homeId,
          homeName,
          homeScore,
          homeRedCards: Number(m?.home?.redCards || 0),
          awayId,
          awayName,
          awayScore,
          awayRedCards: Number(m?.away?.redCards || 0),
          utcTime: utcStr,
          kickoffTime,
          kickoffMs: Number.isNaN(kickoffDate.getTime()) ? Date.now() : kickoffDate.getTime(),
          statusState,
          statusLabel,
          homeLogo: homeId ? `https://images.fotmob.com/image_resources/logo/teamlogo/${homeId}_small.png` : "",
          awayLogo: awayId ? `https://images.fotmob.com/image_resources/logo/teamlogo/${awayId}_small.png` : "",
          regionFlagUrl
        });
      }
    }
    fotmobDayCache.set(dateKey, { matches: out, ts: Date.now() });
    return out;
  } catch {
    return cached?.matches || [];
  }
}
function getRegionLabelFromCcode(ccode) {
  return CCODE_TO_REGION[ccode.toUpperCase()] || "Internacional";
}
async function findMatchingFotmobFixture(params) {
  const { homeTeam, awayTeam, dateKey, kickoffMs, competitionContext } = params;
  if (!homeTeam || !awayTeam) return null;
  const targetContext = `${competitionContext || ""} ${homeTeam} ${awayTeam}`;
  const targetKickoffMs = Number(kickoffMs || 0);
  const maxDriftMs = 2.5 * 60 * 60 * 1e3;
  const isCompatible = (m) => {
    const candidateContext = `${m.leagueName || ""} ${m.homeName} ${m.awayName}`;
    if (!areFootballFixtureCategoriesCompatible(targetContext, candidateContext)) {
      return false;
    }
    if (targetKickoffMs > 0 && m.kickoffMs > 0 && Math.abs(targetKickoffMs - m.kickoffMs) > maxDriftMs) {
      return false;
    }
    return true;
  };
  const candidateDates = Array.from(
    new Set(
      [dateKey, getMadridDateKey(0), getMadridDateKey(-1), getMadridDateKey(1)].filter(
        Boolean
      )
    )
  );
  for (const dk of candidateDates) {
    const matches = await fetchFotmobDayIndex(dk);
    const direct = matches.find(
      (m) => isCompatible(m) && doFootballTeamNamesMatch(homeTeam, m.homeName) && doFootballTeamNamesMatch(awayTeam, m.awayName)
    );
    if (direct) return direct;
    const swapped = matches.find(
      (m) => isCompatible(m) && doFootballTeamNamesMatch(homeTeam, m.awayName) && doFootballTeamNamesMatch(awayTeam, m.homeName)
    );
    if (swapped) return swapped;
  }
  return null;
}
var FOTMOB_HEADERS, fotmobDayCache, CCODE_TO_FLAG, CCODE_TO_REGION, TEAM_NORMALIZE_ALIASES, STOPWORDS, YOUTH_AGE_GROUP_RE, RESERVE_SQUAD_RE, WOMEN_COMPETITION_OR_TEAM_RE;
var init_teamMatchingAndFotmobDay = __esm({
  "server/services/footballHelpers/teamMatchingAndFotmobDay.ts"() {
    "use strict";
    FOTMOB_HEADERS = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
      Referer: "https://www.fotmob.com/"
    };
    fotmobDayCache = /* @__PURE__ */ new Map();
    CCODE_TO_FLAG = {
      ESP: "es",
      ENG: "gb-eng",
      ITA: "it",
      GER: "de",
      FRA: "fr",
      POR: "pt",
      NED: "nl",
      BEL: "be",
      TUR: "tr",
      SCO: "gb-sct",
      ARG: "ar",
      BRA: "br",
      COL: "co",
      MEX: "mx",
      USA: "us",
      URU: "uy",
      CHI: "cl",
      PER: "pe",
      ECU: "ec",
      INT: "eu",
      EUR: "eu",
      SAM: "ar",
      SAU: "sa",
      JPN: "jp",
      KOR: "kr"
    };
    CCODE_TO_REGION = {
      ESP: "Espa\xF1a",
      ENG: "Inglaterra",
      ITA: "Italia",
      GER: "Alemania",
      FRA: "Francia",
      POR: "Portugal",
      NED: "Pa\xEDses Bajos",
      ARG: "Argentina",
      BRA: "Brasil",
      COL: "Colombia",
      MEX: "M\xE9xico",
      USA: "EE. UU.",
      INT: "Internacional",
      EUR: "Europa",
      SAM: "Sudam\xE9rica",
      SAU: "Arabia Saud\xED"
    };
    TEAM_NORMALIZE_ALIASES = {
      espana: ["espana", "spain"],
      spain: ["espana", "spain"],
      francia: ["francia", "france"],
      france: ["francia", "france"],
      inglaterra: ["inglaterra", "england"],
      england: ["inglaterra", "england"],
      alemania: ["alemania", "germany"],
      germany: ["alemania", "germany"],
      italia: ["italia", "italy"],
      italy: ["italia", "italy"],
      paises_bajos: ["paises bajos", "holanda", "netherlands"],
      netherlands: ["paises bajos", "holanda", "netherlands"],
      croacia: ["croacia", "croatia"],
      croatia: ["croacia", "croatia"],
      republica_checa: ["republica checa", "chequia", "czechia", "czech republic"],
      czechia: ["republica checa", "chequia", "czechia"],
      belgica: ["belgica", "belgium"],
      belgium: ["belgica", "belgium"],
      suiza: ["suiza", "switzerland"],
      switzerland: ["suiza", "switzerland"],
      escocia: ["escocia", "scotland"],
      scotland: ["escocia", "scotland"],
      gales: ["gales", "wales"],
      wales: ["gales", "wales"],
      dinamarca: ["dinamarca", "denmark"],
      denmark: ["dinamarca", "denmark"],
      suecia: ["suecia", "sweden"],
      sweden: ["suecia", "sweden"],
      noruega: ["noruega", "norway"],
      norway: ["noruega", "norway"],
      polonia: ["polonia", "poland"],
      poland: ["polonia", "poland"],
      grecia: ["grecia", "greece"],
      greece: ["grecia", "greece"],
      turquia: ["turquia", "turkey", "turkiye"],
      turkiye: ["turquia", "turkey", "turkiye"],
      hungria: ["hungria", "hungary"],
      hungary: ["hungria", "hungary"],
      ucrania: ["ucrania", "ukraine"],
      ukraine: ["ucrania", "ukraine"],
      rumania: ["rumania", "romania"],
      romania: ["rumania", "romania"],
      eslovaquia: ["eslovaquia", "slovakia"],
      slovakia: ["eslovaquia", "slovakia"],
      eslovenia: ["eslovenia", "slovenia"],
      slovenia: ["eslovenia", "slovenia"],
      irlanda: ["irlanda", "ireland", "republic of ireland"],
      ireland: ["irlanda", "ireland", "republic of ireland"],
      irlanda_del_norte: ["irlanda del norte", "northern ireland"],
      northern_ireland: ["irlanda del norte", "northern ireland"],
      estados_unidos: ["estados unidos", "usa", "united states"],
      united_states: ["estados unidos", "usa", "united states"],
      brasil: ["brasil", "brazil"],
      brazil: ["brasil", "brazil"],
      marruecos: ["marruecos", "morocco"],
      morocco: ["marruecos", "morocco"],
      argelia: ["argelia", "algeria"],
      algeria: ["argelia", "algeria"],
      egipto: ["egipto", "egypt"],
      egypt: ["egipto", "egypt"],
      costa_de_marfil: ["costa de marfil", "ivory coast", "cote divoire"],
      sudafrica: ["sudafrica", "south africa"],
      japon: ["japon", "japan"],
      corea_del_sur: ["corea del sur", "south korea"],
      atletico_madrid: ["atletico madrid", "atletico de madrid", "atletico"],
      athletic_club: ["athletic club", "athletic bilbao", "athletic"],
      real_madrid: ["real madrid", "real madrid cf"],
      fc_barcelona: ["fc barcelona", "barcelona", "barca"],
      psg: ["psg", "paris saint germain", "paris sg"],
      inter: ["inter", "inter milan", "internazionale"],
      ac_milan: ["ac milan", "milan"],
      bayern: ["bayern", "bayern munich", "bayern munchen"],
      bayern_munich: ["bayern", "bayern munich", "bayern munchen"],
      bayern_munchen: ["bayern", "bayern munich", "bayern munchen"],
      vienna: ["vienna", "austria wien", "viena", "fkv"],
      viena: ["vienna", "austria wien", "viena"],
      austria_wien: ["austria wien", "vienna", "viena", "austria vienna"],
      austria_vienna: ["austria wien", "vienna", "viena", "austria vienna"],
      koge: ["koge", "hb koge", "hb koege", "koge kvinder"],
      hb_koge: ["hb koge", "koge", "hb koege", "koge kvinder"],
      paris_fc: ["paris fc", "pfc"],
      lyon: ["lyon", "olympique lyonnais", "ol lyon"],
      servette: ["servette", "servette chenois"],
      celta: ["celta", "celta de vigo", "celta vigo"],
      celta_vigo: ["celta", "celta de vigo", "celta vigo"],
      osasuna: ["osasuna", "ca osasuna"],
      betis: ["betis", "real betis"],
      sevilla: ["sevilla", "sevilla fc"],
      valencia: ["valencia", "valencia cf"],
      espanyol: ["espanyol", "rcd espanyol"],
      mallorca: ["mallorca", "rcd mallorca"],
      man_utd: ["manchester united", "manchester utd", "man utd"],
      manchester_utd: ["manchester united", "manchester utd", "man utd"],
      manchester_united: ["manchester united", "manchester utd", "man utd"],
      man_city: ["manchester city", "man city"],
      manchester_city: ["manchester city", "man city"],
      spurs: ["tottenham", "tottenham hotspur", "spurs"],
      tottenham: ["tottenham", "tottenham hotspur", "spurs"],
      tottenham_hotspur: ["tottenham", "tottenham hotspur", "spurs"],
      nottm_forest: ["nottingham forest", "nottm forest", "forest"],
      nottingham_forest: ["nottingham forest", "nottm forest"],
      wolves: ["wolverhampton", "wolverhampton wanderers", "wolves"],
      wolverhampton: ["wolverhampton", "wolverhampton wanderers", "wolves"],
      wolverhampton_wanderers: ["wolverhampton", "wolverhampton wanderers", "wolves"],
      brighton: ["brighton", "brighton and hove albion", "brighton hove"],
      newcastle: ["newcastle", "newcastle united"],
      newcastle_united: ["newcastle", "newcastle united"],
      west_ham: ["west ham", "west ham united"],
      aston_villa: ["aston villa"],
      crystal_palace: ["crystal palace"],
      leeds: ["leeds", "leeds united"],
      r_sociedad: ["real sociedad", "r sociedad"],
      real_sociedad: ["real sociedad", "r sociedad"],
      r_oviedo: ["real oviedo", "oviedo"],
      real_oviedo: ["real oviedo", "oviedo"],
      deportivo: ["deportivo", "deportivo la coruna", "deportivo a coruna"],
      alaves: ["alaves", "deportivo alaves"],
      deportivo_alaves: ["alaves", "deportivo alaves"],
      atletico: ["atletico madrid", "atletico de madrid", "atletico", "at madrid"],
      atl_madrid: ["atletico madrid", "atletico de madrid", "atletico"],
      athletic: ["athletic club", "athletic bilbao", "athletic"],
      ath_bilbao: ["athletic club", "athletic bilbao", "athletic"],
      rayo: ["rayo vallecano", "rayo"],
      rayo_vallecano: ["rayo vallecano", "rayo"],
      paris_saint_germain: ["psg", "paris saint germain", "paris sg"],
      inter_milan: ["inter", "inter milan", "internazionale"],
      milan: ["ac milan", "milan"],
      frankfurt: ["eintracht frankfurt", "frankfurt"],
      eintracht_frankfurt: ["eintracht frankfurt", "frankfurt"],
      stuttgart: ["vfb stuttgart", "stuttgart"],
      vfb_stuttgart: ["vfb stuttgart", "stuttgart"],
      sporting: ["sporting cp", "sporting lisbon", "sporting"],
      sporting_cp: ["sporting cp", "sporting lisbon", "sporting"],
      america_de_cali: ["america de cali", "america cali", "cd america"],
      america_cali: ["america de cali", "america cali", "cd america"],
      millonarios: ["millonarios", "millonarios fc"],
      atletico_nacional: ["atletico nacional", "atl nacional"],
      atl_nacional: ["atletico nacional", "atl nacional"],
      santa_fe: ["santa fe", "independiente santa fe", "ind santa fe"],
      independiente_medellin: ["independiente medellin", "ind medellin", "medellin"],
      ind_medellin: ["independiente medellin", "ind medellin", "medellin"],
      junior: ["junior", "atletico junior", "junior de barranquilla"]
    };
    STOPWORDS = /* @__PURE__ */ new Set([
      "fc",
      "cf",
      "cd",
      "ud",
      "sd",
      "rc",
      "ca",
      "sc",
      "ac",
      "club",
      "real",
      "atletico",
      "deportivo",
      "united",
      "city",
      "sporting",
      "madrid",
      "manchester",
      "paris",
      "milan",
      "inter",
      "athletic",
      "san",
      "de",
      "la",
      "el",
      "del",
      "los",
      "las",
      "les",
      "the",
      "w",
      "women",
      "fem",
      "femenino",
      "femenina",
      "feminines",
      "kvinder",
      "damen",
      "frauen",
      "damer"
    ]);
    YOUTH_AGE_GROUP_RE = /\b(u1[6-9]|u2[0-3]|sub\s*1[6-9]|sub\s*2[0-3]|youth|juvenil|primavera|academy)\b/;
    RESERVE_SQUAD_RE = /(?:^|\s)(?:castilla|atletic|madrileno|reserves?|jong|ii|iii)(?:$|\s)|\s[bc]$/;
    WOMEN_COMPETITION_OR_TEAM_RE = /\b(wchampions|women|woman|womens|femenin[oa]?|femeni|feminines|kvinder|damen|frauen|damer|liga\s*f|wsl|nwsl|w)\b/;
  }
});

// server/services/footballHelpers/liveScoreFallback.ts
function parseLiveScoreEsdToMs(esdRaw) {
  const s = String(esdRaw || "").replace(/\D/g, "");
  if (s.length < 14) return 0;
  const year = Number(s.slice(0, 4));
  const month = Number(s.slice(4, 6)) - 1;
  const day = Number(s.slice(6, 8));
  const hour = Number(s.slice(8, 10));
  const minute = Number(s.slice(10, 12));
  const second = Number(s.slice(12, 14));
  const ms = Date.UTC(year, month, day, hour, minute, second);
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}
function shiftDateKeyYmd(dateKey, deltaDays) {
  const y = Number(dateKey.slice(0, 4));
  const m = Number(dateKey.slice(4, 6)) - 1;
  const d = Number(dateKey.slice(6, 8));
  const shifted = new Date(Date.UTC(y, m, d + deltaDays, 12, 0, 0));
  return shifted.toISOString().slice(0, 10).replace(/-/g, "");
}
function normalizeSpanishLiveStatusLabel(rawInput, statusState) {
  const raw = String(rawInput || "").trim();
  if (!raw) {
    if (statusState === "live") return "EN VIVO";
    if (statusState === "finished") return "Final";
    return "Por empezar";
  }
  const upper = raw.toUpperCase();
  if (/^(?:HT|HALF[\s_-]*TIME|HALFTIME|DESCANSO|ENTRETIEMPO|MEDIO TIEMPO)$/i.test(upper) || upper.includes("HALFTIME")) {
    return "Descanso";
  }
  if (/^(?:FT|F|FINAL|FULL[\s_-]*TIME|FINISHED)$/i.test(upper) || upper === "STATUS_FINAL" || upper === "STATUS_FULL_TIME") {
    return "Final";
  }
  if (/^(?:AET|ET|PRORROGA|PRÓRROGA)$/i.test(upper)) {
    return "Pr\xF3rroga";
  }
  if (/^(?:AP|PEN|PENALTIS|PENALTIES)$/i.test(upper)) {
    return "Penaltis";
  }
  if (/^(?:NS|PRE|SCHEDULED|POR EMPEZAR)$/i.test(upper) || upper === "STATUS_SCHEDULED") {
    return "Por empezar";
  }
  if (/^(?:PST|PPD|POSTPONED|APLAZADO)$/i.test(upper)) {
    return "Aplazado";
  }
  if (/^(?:CANC|CANCELLED|CANCELADO|ABN|ABANDONED)$/i.test(upper)) {
    return "Cancelado";
  }
  if (/^(?:SUSP|SUSPENDED|SUSPENDIDO|INT)$/i.test(upper)) {
    return "Suspendido";
  }
  return raw;
}
function doesAmericaAliasMatch(aRaw, bRaw) {
  if (doFootballTeamNamesMatch(aRaw, bRaw)) return true;
  const a = normalizeFootballToken(aRaw);
  const b = normalizeFootballToken(bRaw);
  if (!a || !b) return false;
  const isCaliA = a === "america" || a === "america de cali" || a === "america cali";
  const isCaliB = b === "america" || b === "america de cali" || b === "america cali";
  return isCaliA && isCaliB;
}
function mapLiveScoreStatus(epsRaw, esid, epr) {
  const eps = String(epsRaw || "").trim();
  const upper = eps.toUpperCase();
  if (/^(?:FT|F|AET|AP|CANC|ABN|PST|PPD|SUSP)$/i.test(upper)) {
    return {
      statusState: "finished",
      statusLabel: normalizeSpanishLiveStatusLabel(eps, "finished")
    };
  }
  if (/^(?:HT|HALF[\s_-]*TIME)$/i.test(upper)) {
    return { statusState: "live", statusLabel: "Descanso" };
  }
  if (/^\d+\s*(?:\+\s*\d+)?['′]?$/.test(eps)) {
    const cleanMin = eps.endsWith("'") || eps.endsWith("\u2032") ? eps : `${eps}'`;
    return { statusState: "live", statusLabel: cleanMin };
  }
  if (/^NS$/i.test(upper) || epr === 0) {
    return { statusState: "upcoming", statusLabel: "Por empezar" };
  }
  if (epr === 1 || esid === 2 || esid === 3 || esid === 10) {
    return { statusState: "live", statusLabel: normalizeSpanishLiveStatusLabel(eps, "live") };
  }
  if (epr === 2 || esid === 6) {
    return { statusState: "finished", statusLabel: normalizeSpanishLiveStatusLabel(eps, "finished") };
  }
  return { statusState: "live", statusLabel: normalizeSpanishLiveStatusLabel(eps, "live") };
}
async function fetchLiveScoreLiveIndex(maxAgeMs = 12e3) {
  if (liveScoreCache && Date.now() - liveScoreCache.ts < Math.max(1e3, maxAgeMs)) {
    return liveScoreCache.items;
  }
  if (liveScoreInFlight) return liveScoreInFlight;
  const job = (async () => {
    try {
      const res = await fetch(LIVE_SCORE_URL, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(3800)
      });
      if (!res.ok) return liveScoreCache?.items || [];
      const data = await res.json();
      const stages = Array.isArray(data?.Stages) ? data.Stages : [];
      const out = [];
      for (const st of stages) {
        const compName = [st?.Cnm, st?.Snm].filter(Boolean).join(" \xB7 ") || "F\xFAtbol en Directo";
        const events = Array.isArray(st?.Events) ? st.Events : [];
        for (const ev of events) {
          const homeName = String(ev?.T1?.[0]?.Nm || "").trim();
          const awayName = String(ev?.T2?.[0]?.Nm || "").trim();
          if (!homeName || !awayName) continue;
          const { statusState, statusLabel } = mapLiveScoreStatus(
            String(ev?.Eps || ""),
            Number(ev?.Esid),
            Number(ev?.Epr)
          );
          const homeScore = statusState === "upcoming" ? "-" : String(ev?.Tr1 ?? "0");
          const awayScore = statusState === "upcoming" ? "-" : String(ev?.Tr2 ?? "0");
          const kickoffMs = parseLiveScoreEsdToMs(ev?.Esd);
          out.push({
            source: "livescore",
            liveScoreId: String(ev?.Eid || ""),
            tournamentName: compName,
            homeTeam: homeName,
            awayTeam: awayName,
            homeScore,
            awayScore,
            statusState,
            statusLabel,
            kickoffMs: kickoffMs || void 0
          });
        }
      }
      liveScoreCache = { items: out, ts: Date.now() };
      return out;
    } catch {
      return liveScoreCache?.items || [];
    } finally {
      liveScoreInFlight = null;
    }
  })();
  liveScoreInFlight = job;
  return job;
}
function findLiveScoreMatchInPool(items, homeTeam, awayTeam, opts) {
  if (!homeTeam || !awayTeam || !items.length) return null;
  const targetKickoffMs = Number(opts?.kickoffMs || 0);
  const nowMs = opts?.nowMs ?? Date.now();
  const targetContext = `${opts?.competitionContext || ""} ${homeTeam} ${awayTeam}`;
  const isCompatibleCandidate = (it) => {
    const candidateContext = `${it.tournamentName || ""} ${it.homeTeam} ${it.awayTeam}`;
    if (!areFootballFixtureCategoriesCompatible(targetContext, candidateContext)) {
      return false;
    }
    const candKickoffMs = Number(it.kickoffMs || 0);
    if (targetKickoffMs > 0 && candKickoffMs > 0) {
      if (Math.abs(targetKickoffMs - candKickoffMs) > MAX_FEED_KICKOFF_DRIFT_MS) {
        return false;
      }
    }
    if (targetKickoffMs > 0 && targetKickoffMs - nowMs > FUTURE_LIVE_BLOCK_WINDOW_MS && (it.statusState === "live" || it.statusState === "finished")) {
      return false;
    }
    return true;
  };
  const match = items.find(
    (it) => isCompatibleCandidate(it) && doesAmericaAliasMatch(homeTeam, it.homeTeam) && doesAmericaAliasMatch(awayTeam, it.awayTeam)
  ) || items.find(
    (it) => isCompatibleCandidate(it) && doesAmericaAliasMatch(homeTeam, it.awayTeam) && doesAmericaAliasMatch(awayTeam, it.homeTeam)
  );
  return match || null;
}
async function findMatchingLiveScoreFixture(params) {
  const { homeTeam, awayTeam, maxAgeMs, kickoffMs, competitionContext } = params;
  if (!homeTeam || !awayTeam) return null;
  const items = await fetchLiveScoreLiveIndex(maxAgeMs);
  return findLiveScoreMatchInPool(items, homeTeam, awayTeam, { kickoffMs, competitionContext });
}
function extractEspnLeagueSlugFromEvent(ev) {
  const links = Array.isArray(ev?.links) ? ev.links : [];
  for (const lk of links) {
    const href = String(lk?.href || "");
    const m = href.match(/\/league\/([a-z0-9._-]+)/i);
    if (m?.[1]) return m[1];
  }
  return "all";
}
async function fetchEspnGlobalDayIndex(dateKeyInput) {
  const madridToday = getMadridDateKey(0);
  const dateKey = dateKeyInput && /^\d{8}$/.test(dateKeyInput) ? dateKeyInput : madridToday;
  const isNearLive = dateKey === madridToday || dateKey === shiftDateKeyYmd(madridToday, -1);
  const ttlMs = isNearLive ? 18e3 : 3 * 60 * 1e3;
  const cached = espnGlobalDayCache.get(dateKey);
  if (cached && Date.now() - cached.ts < ttlMs) {
    return cached.items;
  }
  const existingFlight = espnGlobalInFlight.get(dateKey);
  if (existingFlight) return existingFlight;
  const job = (async () => {
    try {
      const res = await fetch(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${dateKey}&lang=es&region=es`,
        { signal: AbortSignal.timeout(4800) }
      );
      if (!res.ok) return cached?.items || [];
      const data = await res.json();
      const events = Array.isArray(data?.events) ? data.events : [];
      const out = [];
      for (const ev of events) {
        const eventId = String(ev?.id || "").trim();
        if (!eventId) continue;
        const comp = ev?.competitions?.[0];
        const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
        const home = competitors.find((c) => c.homeAway === "home") || competitors[0];
        const away = competitors.find((c) => c.homeAway === "away") || competitors[1];
        if (!home || !away) continue;
        const homeTeam = String(home?.team?.shortDisplayName || home?.team?.displayName || "").trim();
        const awayTeam = String(away?.team?.shortDisplayName || away?.team?.displayName || "").trim();
        if (!homeTeam || !awayTeam) continue;
        const rawState = String(ev?.status?.type?.state || comp?.status?.type?.state || "").toLowerCase();
        const statusState = rawState === "in" ? "live" : rawState === "post" ? "finished" : "upcoming";
        const statusName = String(ev?.status?.type?.name || comp?.status?.type?.name || "");
        const rawStatus = statusState === "live" ? statusName.includes("HALFTIME") ? "HT" : String(ev?.status?.displayClock || ev?.status?.type?.shortDetail || "").trim() : statusName || String(ev?.status?.type?.shortDetail || "");
        const statusLabel = normalizeSpanishLiveStatusLabel(rawStatus, statusState);
        const kickoffMs = ev?.date ? new Date(ev.date).getTime() : 0;
        out.push({
          source: "espn_global",
          eventId,
          leagueSlug: extractEspnLeagueSlugFromEvent(ev),
          tournamentName: ev?.competitions?.[0]?.notes?.[0]?.headline ? String(ev.competitions[0].notes[0].headline).trim() : void 0,
          venue: comp?.venue?.fullName ? String(comp.venue.fullName).trim() : void 0,
          homeTeam,
          awayTeam,
          homeShort: home?.team?.abbreviation ? String(home.team.abbreviation).toUpperCase() : void 0,
          awayShort: away?.team?.abbreviation ? String(away.team.abbreviation).toUpperCase() : void 0,
          homeLogo: String(home?.team?.logo || home?.team?.logos?.[0]?.href || "").trim() || void 0,
          awayLogo: String(away?.team?.logo || away?.team?.logos?.[0]?.href || "").trim() || void 0,
          homeScore: statusState === "upcoming" ? "-" : String(home?.score ?? "0"),
          awayScore: statusState === "upcoming" ? "-" : String(away?.score ?? "0"),
          statusState,
          statusLabel,
          kickoffMs: Number.isFinite(kickoffMs) ? kickoffMs : 0
        });
      }
      espnGlobalDayCache.set(dateKey, { items: out, ts: Date.now() });
      return out;
    } catch {
      return cached?.items || [];
    } finally {
      espnGlobalInFlight.delete(dateKey);
    }
  })();
  espnGlobalInFlight.set(dateKey, job);
  return job;
}
function findEspnGlobalMatchInPool(items, homeTeam, awayTeam, opts) {
  if (!homeTeam || !awayTeam || !items.length) return null;
  const targetKickoffMs = Number(opts?.kickoffMs || 0);
  const targetContext = `${opts?.competitionContext || ""} ${homeTeam} ${awayTeam}`;
  const candidates = [];
  for (const item of items) {
    const candidateContext = `${item.leagueSlug || ""} ${item.tournamentName || ""} ${item.homeTeam} ${item.awayTeam}`;
    if (!areFootballFixtureCategoriesCompatible(targetContext, candidateContext)) {
      continue;
    }
    if (targetKickoffMs > 0 && item.kickoffMs > 0 && Math.abs(targetKickoffMs - item.kickoffMs) > MAX_FEED_KICKOFF_DRIFT_MS) {
      continue;
    }
    const matchesDirect = doesAmericaAliasMatch(homeTeam, item.homeTeam) && doesAmericaAliasMatch(awayTeam, item.awayTeam);
    const matchesSwapped = doesAmericaAliasMatch(homeTeam, item.awayTeam) && doesAmericaAliasMatch(awayTeam, item.homeTeam);
    if (matchesDirect || matchesSwapped) {
      candidates.push(item);
    }
  }
  if (candidates.length === 0) return null;
  const rank = (s) => s === "live" ? 0 : s === "upcoming" ? 1 : 2;
  candidates.sort((a, b) => rank(a.statusState) - rank(b.statusState));
  return candidates[0];
}
async function findMatchingEspnGlobalFixture(params) {
  const { homeTeam, awayTeam, dateKey } = params;
  if (!homeTeam || !awayTeam) return null;
  const baseDate = dateKey && /^\d{8}$/.test(dateKey) ? dateKey : getMadridDateKey(0);
  const candidateDates = Array.from(
    /* @__PURE__ */ new Set([baseDate, shiftDateKeyYmd(baseDate, -1), shiftDateKeyYmd(baseDate, 1)])
  );
  const dayLists = await Promise.all(candidateDates.map((dk) => fetchEspnGlobalDayIndex(dk)));
  return findEspnGlobalMatchInPool(dayLists.flat(), homeTeam, awayTeam);
}
var MAX_FEED_KICKOFF_DRIFT_MS, FUTURE_LIVE_BLOCK_WINDOW_MS, LIVE_SCORE_URL, liveScoreCache, liveScoreInFlight, espnGlobalDayCache, espnGlobalInFlight;
var init_liveScoreFallback = __esm({
  "server/services/footballHelpers/liveScoreFallback.ts"() {
    "use strict";
    init_teamMatchingAndFotmobDay();
    MAX_FEED_KICKOFF_DRIFT_MS = 2.5 * 60 * 60 * 1e3;
    FUTURE_LIVE_BLOCK_WINDOW_MS = 20 * 60 * 1e3;
    LIVE_SCORE_URL = "https://prod-public-api.livescore.com/v1/api/app/live/soccer/0.00?MD=1";
    liveScoreCache = null;
    liveScoreInFlight = null;
    espnGlobalDayCache = /* @__PURE__ */ new Map();
    espnGlobalInFlight = /* @__PURE__ */ new Map();
  }
});

// server/services/footballHelpers/espnSummaryFallback.ts
function parseEspnSummaryFallback(sj, eventId) {
  const espnHeightsByName = /* @__PURE__ */ new Map();
  const comp = sj?.header?.competitions?.[0];
  const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
  const homeComp = competitors.find((c) => c.homeAway === "home") || competitors[0];
  const awayComp = competitors.find((c) => c.homeAway === "away") || competitors[1];
  const homeTeamId = String(homeComp?.team?.id || homeComp?.id || "");
  const awayTeamId = String(awayComp?.team?.id || awayComp?.id || "");
  const homeName = String(
    homeComp?.team?.shortDisplayName || homeComp?.team?.displayName || ""
  ).trim();
  const awayName = String(
    awayComp?.team?.shortDisplayName || awayComp?.team?.displayName || ""
  ).trim();
  const homeLogo = String(homeComp?.team?.logos?.[0]?.href || homeComp?.team?.logo || "").trim() || void 0;
  const awayLogo = String(awayComp?.team?.logos?.[0]?.href || awayComp?.team?.logo || "").trim() || void 0;
  const tournamentName = String(sj?.header?.league?.name || comp?.notes?.[0]?.headline || "").trim() || void 0;
  const rawState = String(comp?.status?.type?.state || "").toLowerCase();
  const statusState = rawState === "in" ? "live" : rawState === "post" ? "finished" : "upcoming";
  const statusTypeName = String(comp?.status?.type?.name || "").toUpperCase();
  const rawStatus = statusState === "live" ? statusTypeName.includes("HALFTIME") ? "HT" : String(comp?.status?.displayClock || comp?.status?.type?.shortDetail || "").trim() : statusTypeName || String(comp?.status?.type?.shortDetail || "");
  const statusLabel = normalizeSpanishLiveStatusLabel(rawStatus, statusState);
  const boxTeams = Array.isArray(sj?.boxscore?.teams) ? sj.boxscore.teams : [];
  const homeStatsArr = boxTeams.find((t) => String(t?.team?.id || "") === homeTeamId)?.statistics || boxTeams[0]?.statistics || [];
  const awayStatsArr = boxTeams.find((t) => String(t?.team?.id || "") === awayTeamId)?.statistics || boxTeams[1]?.statistics || [];
  const statKeysOrder = [
    { key: "possessionPct", esLabel: "Posesi\xF3n de bal\xF3n" },
    { key: "totalShots", esLabel: "Tiros totales" },
    { key: "shotsOnTarget", esLabel: "Tiros a puerta" },
    { key: "saves", esLabel: "Paradas" },
    { key: "wonCorners", esLabel: "Saques de esquina" },
    { key: "foulsCommitted", esLabel: "Faltas" },
    { key: "totalPasses", esLabel: "Pases" },
    { key: "accuratePasses", esLabel: "Pases precisos" },
    { key: "offsides", esLabel: "Fueras de juego" },
    { key: "yellowCards", esLabel: "Tarjetas amarillas" },
    { key: "redCards", esLabel: "Tarjetas rojas" }
  ];
  const stats = [];
  const seenLabels = /* @__PURE__ */ new Set();
  for (const def of statKeysOrder) {
    const hs = homeStatsArr.find((s) => s?.name === def.key);
    const as = awayStatsArr.find((s) => s?.name === def.key);
    if (!hs && !as) continue;
    const label = def.esLabel || hs?.label || as?.label || def.key;
    if (seenLabels.has(label)) continue;
    seenLabels.add(label);
    const hStr = String(hs?.displayValue ?? "0");
    const aStr = String(as?.displayValue ?? "0");
    const hNum = parseFloat(hStr.replace(/[^0-9.]/g, "")) || 0;
    const aNum = parseFloat(aStr.replace(/[^0-9.]/g, "")) || 0;
    const sum = hNum + aNum;
    const homePct = sum > 0 ? Math.round(hNum / sum * 100) : 50;
    stats.push({
      key: def.key,
      label,
      homeValue: def.key === "possessionPct" && !hStr.includes("%") ? `${hStr}%` : hStr,
      awayValue: def.key === "possessionPct" && !aStr.includes("%") ? `${aStr}%` : aStr,
      homePct,
      awayPct: 100 - homePct
    });
  }
  const rawKeyEvents = Array.isArray(sj?.keyEvents) ? sj.keyEvents : Array.isArray(comp?.details) ? comp.details : [];
  const events = [];
  for (let idx = 0; idx < rawKeyEvents.length; idx++) {
    const ke = rawKeyEvents[idx];
    const rawType = String(ke?.type?.type || ke?.type?.text || "").toLowerCase();
    const isGoal = Boolean(ke?.scoringPlay) || rawType.includes("goal") || rawType.includes("gol");
    const isRed = rawType.includes("red") || rawType.includes("roja");
    const isYellow = !isRed && (rawType.includes("yellow") || rawType.includes("amarilla"));
    const isSub = rawType.includes("sub") || rawType.includes("cambio");
    if (!isGoal && !isRed && !isYellow && !isSub) continue;
    const evTeamId = String(ke?.team?.id || "");
    const side = evTeamId && evTeamId === homeTeamId ? "home" : evTeamId && evTeamId === awayTeamId ? "away" : "neutral";
    const participants = Array.isArray(ke?.participants) ? ke.participants : [];
    const playerName = String(
      participants[0]?.athlete?.displayName || ke?.athletesInvolved?.[0]?.displayName || ke?.shortText || ""
    ).trim() || "Jugador";
    const assistOrSubName = String(participants[1]?.athlete?.displayName || "").trim() || void 0;
    events.push({
      id: String(ke?.id || `espn-ev-${idx}`),
      clock: String(ke?.clock?.displayValue || "").trim() || "\u2022",
      type: isGoal ? "goal" : isRed ? "red-card" : isYellow ? "yellow-card" : "substitution",
      typeLabel: isGoal ? "Gol" : isRed ? "Roja" : isYellow ? "Amarilla" : "Cambio",
      playerName,
      assistOrSubName,
      side,
      detailText: String(ke?.shortText || ke?.text || "").trim() || void 0
    });
  }
  const rosters = Array.isArray(sj?.rosters) ? sj.rosters : [];
  const parseEspnRoster = (rObj, fallbackName) => {
    const rawList = Array.isArray(rObj?.roster) ? rObj.roster : [];
    if (rawList.length === 0) return void 0;
    const mapped = rawList.map((p, idx) => {
      const name = String(
        p?.athlete?.displayName || p?.athlete?.shortName || "Jugador"
      ).trim();
      const displayHeight = String(p?.athlete?.displayHeight || "").trim() || void 0;
      if (displayHeight) {
        espnHeightsByName.set(normalizeFootballToken(name), displayHeight);
      }
      return {
        id: String(p?.athlete?.id || `espn-p-${eventId}-${idx}`),
        jersey: String(p?.jersey || idx + 1),
        name,
        position: String(p?.position?.abbreviation || "JUG"),
        starter: Boolean(p?.starter ?? idx < 11),
        height: displayHeight,
        photoUrl: p?.athlete?.headshot?.href || void 0
      };
    });
    return {
      teamName: String(rObj?.team?.displayName || fallbackName),
      formation: rObj?.formation ? String(rObj.formation) : void 0,
      starters: mapped.filter((x) => x.starter),
      substitutes: mapped.filter((x) => !x.starter)
    };
  };
  const homeRoster = rosters.find((r) => r?.homeAway === "home") || rosters[0];
  const awayRoster = rosters.find((r) => r?.homeAway === "away") || rosters[1];
  const rawPlays = Array.isArray(sj?.plays) ? sj.plays : Array.isArray(sj?.commentary) ? sj.commentary : [];
  const commentary = rawPlays.filter((pl) => pl?.text || pl?.headline).slice(0, 40).map((pl, idx) => ({
    id: String(pl?.id || `espn-com-${idx}`),
    minute: String(pl?.clock?.displayValue || "\u2022"),
    text: String(pl?.text || pl?.headline || "").trim(),
    isImportant: Boolean(pl?.scoringPlay || /gol|goal|red|roja/i.test(String(pl?.type?.text || "")))
  }));
  return {
    venue: sj?.gameInfo?.venue?.fullName ? String(sj.gameInfo.venue.fullName) : void 0,
    stats,
    events,
    homeLineup: parseEspnRoster(homeRoster, homeName || "Local"),
    awayLineup: parseEspnRoster(awayRoster, awayName || "Visitante"),
    commentary,
    espnHeightsByName,
    statusState,
    statusLabel,
    homeScore: statusState === "upcoming" ? "-" : String(homeComp?.score ?? "0"),
    awayScore: statusState === "upcoming" ? "-" : String(awayComp?.score ?? "0"),
    homeTeam: homeName || void 0,
    awayTeam: awayName || void 0,
    homeLogo,
    awayLogo,
    tournamentName
  };
}
var init_espnSummaryFallback = __esm({
  "server/services/footballHelpers/espnSummaryFallback.ts"() {
    "use strict";
    init_teamMatchingAndFotmobDay();
    init_liveScoreFallback();
  }
});

// server/services/footballHelpers/fotmobDetailsParsers.ts
function formatMarketValueEur(val) {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) return void 0;
  if (val >= 1e6) {
    const millions = val / 1e6;
    return `${millions >= 100 ? millions.toFixed(0) : +millions.toFixed(1)}M \u20AC`;
  }
  if (val >= 1e3) {
    return `${Math.round(val / 1e3)}K \u20AC`;
  }
  return `${Math.round(val)} \u20AC`;
}
function parseFotmobPeriodStats(periodObj, homeAvgRating, awayAvgRating) {
  const groups = Array.isArray(periodObj?.stats) ? periodObj.stats : [];
  const items = [];
  const seenKeys = /* @__PURE__ */ new Set();
  for (const grp of groups) {
    const rawStats = Array.isArray(grp?.stats) ? grp.stats : [];
    for (const s of rawStats) {
      if (!s || s.type === "title" || !Array.isArray(s.stats) || s.stats.length < 2) {
        continue;
      }
      const key = String(s.key || s.title || "").trim();
      const rawTitle = String(s.title || key).trim();
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);
      const label = STAT_TITLE_ES_MAP[rawTitle] || rawTitle;
      const hRaw = s.stats[0];
      const aRaw = s.stats[1];
      if (hRaw == null && aRaw == null) continue;
      const hStrBase = String(hRaw ?? "0");
      const aStrBase = String(aRaw ?? "0");
      const isPossession = /possess/i.test(key) || /possess/i.test(rawTitle);
      const hStr = isPossession && !hStrBase.includes("%") ? `${hStrBase}%` : hStrBase;
      const aStr = isPossession && !aStrBase.includes("%") ? `${aStrBase}%` : aStrBase;
      const hNum = parseFloat(hStr.replace(/[^0-9.]/g, "")) || 0;
      const aNum = parseFloat(aStr.replace(/[^0-9.]/g, "")) || 0;
      const sum = hNum + aNum;
      const homePct = sum > 0 ? Math.round(hNum / sum * 100) : 50;
      const awayPct = sum > 0 ? 100 - homePct : 50;
      items.push({
        key,
        label,
        homeValue: hStr,
        awayValue: aStr,
        homePct,
        awayPct
      });
    }
  }
  if (homeAvgRating && awayAvgRating && !seenKeys.has("average_rating")) {
    const hNum = parseFloat(homeAvgRating) || 0;
    const aNum = parseFloat(awayAvgRating) || 0;
    const sum = hNum + aNum;
    items.push({
      key: "average_rating",
      label: "Nota media (Rating)",
      homeValue: homeAvgRating,
      awayValue: awayAvgRating,
      homePct: sum > 0 ? Math.round(hNum / sum * 100) : 50,
      awayPct: sum > 0 ? 100 - Math.round(hNum / sum * 100) : 50
    });
  }
  return items;
}
function mapPositionCode(posId, usualPosId) {
  const id = typeof usualPosId === "number" ? usualPosId : posId;
  if (id === 0 || id === 11) return "POR";
  if (id === 1 || typeof posId === "number" && posId >= 31 && posId <= 39) return "DEF";
  if (id === 2 || typeof posId === "number" && posId >= 60 && posId <= 89) return "MC";
  if (id === 3 || typeof posId === "number" && posId >= 100) return "DEL";
  return "JUG";
}
function parseFotmobLineupTeam(teamObj, espnHeightsByName) {
  if (!teamObj) return void 0;
  const mapPlayer = (p, isStarter, idx) => {
    const fullName = String(p?.name || "Jugador").trim();
    const parts = fullName.split(" ");
    const shortName = parts.length >= 2 ? `${parts[0].slice(0, 1)}. ${parts.slice(1).join(" ")}` : fullName;
    const perf = p?.performance || {};
    const events = Array.isArray(perf.events) ? perf.events : [];
    const subEvents = Array.isArray(perf.substitutionEvents) ? perf.substitutionEvents : [];
    let goals = 0;
    let assists = 0;
    let yellowCard = false;
    let redCard = false;
    for (const ev of events) {
      const et = String(ev?.type || "").toLowerCase();
      if (et === "goal") goals += 1;
      else if (et === "assist") assists += 1;
      else if (et === "yellowcard") yellowCard = true;
      else if (et === "redcard" || et === "yellowredcard") redCard = true;
    }
    let subInMinute;
    let subOutMinute;
    for (const sub of subEvents) {
      if (sub?.type === "subIn" && sub?.time) subInMinute = `${sub.time}'`;
      if (sub?.type === "subOut" && sub?.time) subOutMinute = `${sub.time}'`;
    }
    const rawRating = perf?.rating;
    const rating = typeof rawRating === "number" && rawRating > 0 ? rawRating.toFixed(1) : void 0;
    const marketValueNum = typeof p?.marketValue === "number" && p.marketValue > 0 ? p.marketValue : void 0;
    const marketValue = formatMarketValueEur(marketValueNum);
    const verticalLayout = p?.verticalLayout;
    const layout = verticalLayout && typeof verticalLayout.x === "number" && typeof verticalLayout.y === "number" ? {
      x: Math.max(0.08, Math.min(0.92, verticalLayout.x)),
      y: Math.max(0.08, Math.min(0.92, verticalLayout.y))
    } : void 0;
    const normKey = normalizeFootballToken(fullName);
    const height = espnHeightsByName?.get(normKey);
    return {
      id: String(p?.id || `fm-${idx}`),
      jersey: String(p?.shirtNumber || idx + 1),
      name: fullName,
      shortName,
      position: mapPositionCode(p?.positionId, p?.usualPlayingPositionId),
      starter: isStarter,
      age: typeof p?.age === "number" && p.age > 0 ? p.age : void 0,
      club: String(p?.primaryTeamName || "").trim() || void 0,
      country: String(p?.countryName || "").trim() || void 0,
      height,
      marketValue,
      marketValueNum,
      rating,
      photoUrl: p?.id ? `https://images.fotmob.com/image_resources/playerimages/${p.id}.png` : void 0,
      isCaptain: Boolean(p?.isCaptain),
      goals: goals > 0 ? goals : void 0,
      assists: assists > 0 ? assists : void 0,
      yellowCard: yellowCard || void 0,
      redCard: redCard || void 0,
      subInMinute,
      subOutMinute,
      layout
    };
  };
  const startersRaw = Array.isArray(teamObj?.starters) ? teamObj.starters : [];
  const subsRaw = Array.isArray(teamObj?.subs) ? teamObj.subs : [];
  const unavailRaw = Array.isArray(teamObj?.unavailable) ? teamObj.unavailable : [];
  const starters = startersRaw.map((p, idx) => mapPlayer(p, true, idx));
  const substitutes = subsRaw.map((p, idx) => mapPlayer(p, false, idx + 20));
  const unavailable = unavailRaw.map((u, idx) => ({
    id: String(u?.id || `unav-${idx}`),
    name: String(u?.name || "Baja"),
    reason: String(
      u?.unavailability?.reason || u?.unavailability?.type || "Lesi\xF3n / Sanci\xF3n"
    ),
    photoUrl: u?.id ? `https://images.fotmob.com/image_resources/playerimages/${u.id}.png` : void 0
  }));
  const rawTeamRating = teamObj?.rating;
  const avgRating = typeof rawTeamRating === "number" && rawTeamRating > 0 ? rawTeamRating.toFixed(2) : void 0;
  const totalMarketValue = formatMarketValueEur(teamObj?.totalStarterMarketValue);
  return {
    teamName: String(teamObj?.name || "Equipo"),
    formation: teamObj?.formation ? String(teamObj.formation) : void 0,
    coach: teamObj?.coach?.name ? String(teamObj.coach.name) : void 0,
    starters,
    substitutes,
    unavailable: unavailable.length > 0 ? unavailable : void 0,
    avgRating,
    totalMarketValue,
    averageAge: typeof teamObj?.averageStarterAge === "number" ? +teamObj.averageStarterAge.toFixed(1) : void 0
  };
}
function parseFotmobEvents(rawEvents, homeTeamName, awayTeamName) {
  if (!Array.isArray(rawEvents)) return [];
  const out = [];
  for (let idx = 0; idx < rawEvents.length; idx++) {
    const ev = rawEvents[idx];
    const typeRaw = String(ev?.type || "").trim();
    if (!typeRaw || typeRaw === "AddedTime" || typeRaw === "Half") continue;
    const minNum = ev?.time != null ? String(ev.time) : "";
    const extra = ev?.overloadTime ? `+${ev.overloadTime}` : "";
    const clock = minNum ? `${minNum}${extra}'` : String(ev?.timeStr || "\u2022");
    const side = ev?.isHome === true ? "home" : ev?.isHome === false ? "away" : "neutral";
    const typeLower = typeRaw.toLowerCase();
    if (typeLower === "goal") {
      const player = String(
        ev?.player?.name || ev?.nameStr || "Gol"
      ).trim();
      const assist = String(ev?.assistInput || ev?.assistStr || "").trim() || void 0;
      const isOwn = Boolean(ev?.ownGoal);
      const isPen = String(ev?.goalDescriptionKey || "").toLowerCase().includes("penalty");
      out.push({
        id: String(ev?.eventId || `fm-ev-${idx}`),
        clock,
        type: "goal",
        typeLabel: isOwn ? "Gol en propia" : isPen ? "Gol (Pen.)" : "Gol",
        playerName: player,
        assistOrSubName: assist,
        side,
        detailText: ev?.newScore ? `${ev.newScore[0]} - ${ev.newScore[1]}` : void 0
      });
    } else if (typeLower === "card") {
      const cardType = String(ev?.card || ev?.cardDescription || "").toLowerCase();
      const isRed = cardType.includes("red") || cardType === "yellowred";
      out.push({
        id: String(ev?.eventId || `fm-ev-${idx}`),
        clock,
        type: isRed ? "red-card" : "yellow-card",
        typeLabel: isRed ? "Roja" : "Amarilla",
        playerName: String(ev?.player?.name || ev?.nameStr || "Jugador").trim(),
        side
      });
    } else if (typeLower === "substitution") {
      const swap = Array.isArray(ev?.swap) ? ev.swap : [];
      const playerIn = String(swap[0]?.name || ev?.player?.name || "Cambio").trim();
      const playerOut = String(swap[1]?.name || "").trim() || void 0;
      out.push({
        id: String(ev?.eventId || `fm-ev-${idx}`),
        clock,
        type: "substitution",
        typeLabel: "Cambio",
        playerName: playerIn,
        assistOrSubName: playerOut,
        side
      });
    } else if (typeLower === "var") {
      out.push({
        id: String(ev?.eventId || `fm-ev-${idx}`),
        clock,
        type: "var",
        typeLabel: "VAR",
        playerName: String(
          ev?.VARResult?.description || ev?.player?.name || homeTeamName || awayTeamName
        ).trim(),
        side
      });
    }
  }
  return out;
}
async function fetchFotmobLiveCommentary(fotmobId) {
  for (const langCode of ["es_gen", "en"]) {
    try {
      const res = await fetch(
        `https://data.fotmob.com/webcl/ltc/gsm/${fotmobId}_${langCode}.json.gz`,
        {
          headers: FOTMOB_HEADERS,
          signal: AbortSignal.timeout(4e3)
        }
      );
      if (!res.ok) continue;
      const json = await res.json();
      const events = Array.isArray(json?.Events) ? json.Events : [];
      if (events.length === 0) continue;
      return events.slice(0, 60).map((ev, idx) => {
        const elapsed = Number(ev?.Elapsed || 0);
        const plus = Number(ev?.ElapsedPlus || 0);
        const minute = elapsed > 0 ? `${elapsed}${plus > 0 ? `+${plus}` : ""}'` : String(ev?.IncidentCode || "Resumen").replace(/_/g, " ");
        const inc = String(ev?.IncidentCode || ev?.Type || "").toLowerCase();
        const isImportant = /goal|red|yellow|penalty|kickoff|whistle|summary/.test(inc);
        return {
          id: String(ev?.MessageId || `ltc-${idx}`),
          minute,
          text: String(ev?.Description || "").trim(),
          type: inc || void 0,
          isImportant
        };
      });
    } catch {
    }
  }
  return [];
}
var STAT_TITLE_ES_MAP;
var init_fotmobDetailsParsers = __esm({
  "server/services/footballHelpers/fotmobDetailsParsers.ts"() {
    "use strict";
    init_teamMatchingAndFotmobDay();
    STAT_TITLE_ES_MAP = {
      "Ball possession": "Posesi\xF3n de bal\xF3n",
      "Expected goals (xG)": "Goles esperados (xG)",
      "xG open play": "xG en jugada",
      "xG set play": "xG a bal\xF3n parado",
      "xG on target (xGOT)": "xG a puerta (xGOT)",
      "Total shots": "Tiros totales",
      "Shots on target": "Tiros a puerta",
      "Shots off target": "Tiros fuera",
      "Blocked shots": "Tiros bloqueados",
      "Hit woodwork": "Al palo",
      "Shots inside box": "Tiros dentro del \xE1rea",
      "Shots outside box": "Tiros fuera del \xE1rea",
      "Big chances": "Grandes ocasiones",
      "Big chances missed": "Ocasiones claras falladas",
      "Touches in opposition box": "Toques en \xE1rea rival",
      "Keeper saves": "Paradas",
      "Goalkeeper saves": "Paradas",
      Corners: "Saques de esquina",
      "Corner kicks": "Saques de esquina",
      Fouls: "Faltas",
      "Fouls committed": "Faltas cometidas",
      Passes: "Pases",
      "Accurate passes": "Pases precisos",
      "Own half passes": "Pases en campo propio",
      "Opposition half passes": "Pases en campo rival",
      "Accurate long balls": "Pases largos precisos",
      "Accurate crosses": "Centros precisos",
      Tackles: "Entradas",
      "Tackles won": "Entradas ganadas",
      Interceptions: "Intercepciones",
      Blocks: "Despejes bloqueados",
      Clearances: "Despejes",
      Offsides: "Fueras de juego",
      "Free kicks": "Tiros libres",
      "Throw-ins": "Saques de banda",
      "Duels won": "Duelos ganados",
      "Ground duels won": "Duelos en el suelo ganados",
      "Aerial duels won": "Duelos a\xE9reos ganados",
      "Successful dribbles": "Regates completados",
      "Yellow cards": "Tarjetas amarillas",
      "Red cards": "Tarjetas rojas"
    };
  }
});

// server/services/footballHelpers/standingsParser.ts
function translateLegendTitle(raw) {
  const clean = String(raw || "").trim();
  if (!clean) return "";
  const mapped = LEGEND_TITLE_ES_MAP[clean.toLowerCase()];
  return mapped || clean;
}
function parseScoresStr(scoresStr) {
  const m = String(scoresStr || "").match(/(-?\d+)\s*[-:]\s*(-?\d+)/);
  if (!m) return { gf: 0, ga: 0 };
  return {
    gf: Number(m[1]) || 0,
    ga: Number(m[2]) || 0
  };
}
function formatOngoingMatchLabel(ongoing) {
  if (!ongoing || typeof ongoing !== "object") return void 0;
  const h = ongoing.hScore;
  const a = ongoing.aScore;
  if (h === void 0 || a === void 0) return void 0;
  return `${h}-${a}`;
}
function mapFotmobRows(rawRows, ctx, ongoingByTeamId) {
  if (!Array.isArray(rawRows)) return [];
  return rawRows.filter((r) => Boolean(r && typeof r === "object" && "name" in r && r.name)).map((r, idx) => {
    const teamIdNum = Number(r.id || 0);
    const teamName = String(r.name || "").trim();
    const shortName = String(r.shortName || teamName).trim();
    const { gf, ga } = parseScoresStr(r.scoresStr);
    const ongoing = r.ongoing || (teamIdNum ? ongoingByTeamId.get(teamIdNum) : void 0);
    const isHomeTeam = Boolean(ctx.homeTeamId) && teamIdNum === ctx.homeTeamId || Boolean(ctx.homeTeam) && doFootballTeamNamesMatch(teamName, ctx.homeTeam);
    const isAwayTeam = Boolean(ctx.awayTeamId) && teamIdNum === ctx.awayTeamId || Boolean(ctx.awayTeam) && doFootballTeamNamesMatch(teamName, ctx.awayTeam);
    let isPlayingLive = Boolean(ongoing);
    let liveMatchLabel = formatOngoingMatchLabel(ongoing);
    if (!isPlayingLive && ctx.statusState === "live" && (isHomeTeam || isAwayTeam) && ctx.homeScore !== void 0 && ctx.awayScore !== void 0 && ctx.homeScore !== "-" && ctx.awayScore !== "-") {
      isPlayingLive = true;
      liveMatchLabel = `${ctx.homeScore}-${ctx.awayScore}`;
    }
    return {
      rank: Number(r.idx || idx + 1),
      teamId: teamIdNum ? String(teamIdNum) : void 0,
      teamName,
      shortName: shortName || void 0,
      logo: teamIdNum ? `https://images.fotmob.com/image_resources/logo/teamlogo/${teamIdNum}_small.png` : void 0,
      played: Number(r.played ?? 0),
      wins: Number(r.wins ?? 0),
      draws: Number(r.draws ?? 0),
      losses: Number(r.losses ?? 0),
      goalsFor: gf,
      goalsAgainst: ga,
      goalDiff: Number(r.goalConDiff ?? gf - ga),
      pts: Number(r.pts ?? 0),
      deduction: typeof r.deduction === "number" && r.deduction !== 0 ? r.deduction : void 0,
      qualColor: typeof r.qualColor === "string" && r.qualColor ? r.qualColor : void 0,
      isHomeTeam: isHomeTeam || void 0,
      isAwayTeam: isAwayTeam || void 0,
      isPlayingLive: isPlayingLive || void 0,
      liveMatchLabel
    };
  });
}
function buildLegend(rawLegend) {
  if (!Array.isArray(rawLegend)) return [];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of rawLegend) {
    const title = translateLegendTitle(item?.title);
    const color = String(item?.color || "").trim();
    if (!title || !color) continue;
    const key = `${title.toLowerCase()}:${color.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title, color });
  }
  return out;
}
function parseFotmobTltableStandings(raw, ctx = {}) {
  const root = Array.isArray(raw) ? raw[0] : raw;
  const d = root?.data ?? root;
  if (!d || typeof d !== "object") return null;
  const ongoingByTeamId = /* @__PURE__ */ new Map();
  const registerOngoing = (list) => {
    if (!Array.isArray(list)) return;
    for (const o of list) {
      if (!o || typeof o !== "object") continue;
      if (o.hId) ongoingByTeamId.set(Number(o.hId), o);
      if (o.aId) ongoingByTeamId.set(Number(o.aId), o);
    }
  };
  registerOngoing(d.ongoing);
  const legend = buildLegend(d.legend);
  const groups = [];
  if (Array.isArray(d.tables) && d.tables.length > 0) {
    for (let i = 0; i < d.tables.length; i++) {
      const grp = d.tables[i];
      if (!grp || !grp.table) continue;
      registerOngoing(grp.ongoing);
      const all = mapFotmobRows(grp.table.all, ctx, ongoingByTeamId);
      if (all.length === 0) continue;
      const home = mapFotmobRows(grp.table.home, ctx, ongoingByTeamId);
      const away = mapFotmobRows(grp.table.away, ctx, ongoingByTeamId);
      groups.push({
        groupName: String(grp.leagueName || grp.name || `Grupo ${i + 1}`).trim(),
        all,
        home: home.length > 0 ? home : void 0,
        away: away.length > 0 ? away : void 0
      });
    }
  } else if (d.table && Array.isArray(d.table.all)) {
    const all = mapFotmobRows(d.table.all, ctx, ongoingByTeamId);
    if (all.length > 0) {
      const home = mapFotmobRows(d.table.home, ctx, ongoingByTeamId);
      const away = mapFotmobRows(d.table.away, ctx, ongoingByTeamId);
      groups.push({
        groupName: String(d.leagueName || ctx.tournamentName || "Clasificaci\xF3n").trim(),
        all,
        home: home.length > 0 ? home : void 0,
        away: away.length > 0 ? away : void 0
      });
    }
  }
  if (groups.length === 0) return null;
  const hasLiveMatches = ongoingByTeamId.size > 0 || groups.some((g) => g.all.some((row) => Boolean(row.isPlayingLive)));
  return {
    leagueId: d.leagueId ? String(d.leagueId) : void 0,
    leagueName: String(d.leagueName || ctx.tournamentName || "").trim() || void 0,
    hasLiveMatches,
    legend: legend.length > 0 ? legend : void 0,
    groups
  };
}
function parseEspnStandingsFallback(rawInput, ctx = {}) {
  const raw = rawInput;
  const children = Array.isArray(raw?.children) ? raw.children : raw?.standings ? [{ standings: raw.standings }] : [];
  const groups = [];
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const entries = Array.isArray(child?.standings?.entries) ? child.standings.entries : [];
    if (entries.length === 0) continue;
    const rows = entries.map((entry, idx) => {
      const teamName = String(
        entry?.team?.displayName || entry?.team?.shortDisplayName || entry?.team?.name || ""
      ).trim();
      const shortName = String(entry?.team?.shortDisplayName || entry?.team?.abbreviation || teamName).trim();
      const logo = entry?.team?.logos?.[0]?.href ? String(entry.team.logos[0].href) : void 0;
      const statsMap = /* @__PURE__ */ new Map();
      for (const st of Array.isArray(entry?.stats) ? entry.stats : []) {
        if (st?.name) statsMap.set(String(st.name), Number(st.value ?? st.displayValue ?? 0));
      }
      const isHomeTeam = Boolean(ctx.homeTeam) && doFootballTeamNamesMatch(teamName, ctx.homeTeam);
      const isAwayTeam = Boolean(ctx.awayTeam) && doFootballTeamNamesMatch(teamName, ctx.awayTeam);
      const isPlayingLive = ctx.statusState === "live" && (isHomeTeam || isAwayTeam);
      const liveMatchLabel = isPlayingLive && ctx.homeScore !== void 0 && ctx.awayScore !== void 0 && ctx.homeScore !== "-" && ctx.awayScore !== "-" ? `${ctx.homeScore}-${ctx.awayScore}` : void 0;
      const gf = statsMap.get("pointsFor") ?? 0;
      const ga = statsMap.get("pointsAgainst") ?? 0;
      return {
        rank: statsMap.get("rank") || idx + 1,
        teamId: entry?.team?.id ? String(entry.team.id) : void 0,
        teamName,
        shortName: shortName || void 0,
        logo,
        played: statsMap.get("gamesPlayed") ?? 0,
        wins: statsMap.get("wins") ?? 0,
        draws: statsMap.get("ties") ?? 0,
        losses: statsMap.get("losses") ?? 0,
        goalsFor: gf,
        goalsAgainst: ga,
        goalDiff: statsMap.get("pointDifferential") ?? gf - ga,
        pts: statsMap.get("points") ?? 0,
        qualColor: entry?.note?.color ? String(entry.note.color) : void 0,
        isHomeTeam: isHomeTeam || void 0,
        isAwayTeam: isAwayTeam || void 0,
        isPlayingLive: isPlayingLive || void 0,
        liveMatchLabel
      };
    });
    groups.push({
      groupName: String(child?.name || child?.abbreviation || `Grupo ${i + 1}`).trim(),
      all: rows
    });
  }
  if (groups.length === 0) return null;
  return {
    leagueName: String(raw?.name || raw?.shortName || ctx.tournamentName || "").trim() || void 0,
    hasLiveMatches: ctx.statusState === "live" || groups.some((g) => g.all.some((r) => r.isPlayingLive)),
    groups
  };
}
function reapplyMatchHighlights(standings, ctx) {
  const applyRow = (r) => {
    const numId = r.teamId ? Number(r.teamId) : 0;
    const isHomeTeam = Boolean(ctx.homeTeamId) && numId === ctx.homeTeamId || Boolean(ctx.homeTeam) && doFootballTeamNamesMatch(r.teamName, ctx.homeTeam);
    const isAwayTeam = Boolean(ctx.awayTeamId) && numId === ctx.awayTeamId || Boolean(ctx.awayTeam) && doFootballTeamNamesMatch(r.teamName, ctx.awayTeam);
    const liveMatchLabel = r.liveMatchLabel || (ctx.statusState === "live" && (isHomeTeam || isAwayTeam) && ctx.homeScore && ctx.awayScore && ctx.homeScore !== "-" && ctx.awayScore !== "-" ? `${ctx.homeScore}-${ctx.awayScore}` : void 0);
    return {
      ...r,
      isHomeTeam: isHomeTeam || void 0,
      isAwayTeam: isAwayTeam || void 0,
      isPlayingLive: Boolean(r.isPlayingLive || liveMatchLabel) || void 0,
      liveMatchLabel
    };
  };
  return {
    ...standings,
    hasLiveMatches: standings.hasLiveMatches || ctx.statusState === "live",
    groups: standings.groups.map((g) => ({
      ...g,
      all: g.all.map(applyRow),
      home: g.home?.map(applyRow),
      away: g.away?.map(applyRow)
    }))
  };
}
async function fetchLeagueStandings(params) {
  const candidateIds = Array.from(
    new Set(
      [params.leagueId, params.parentLeagueId].map((id) => String(id || "").replace(/\D/g, "")).filter(Boolean)
    )
  );
  const slug = String(params.leagueSlug || "").replace(/[^a-z0-9._-]/gi, "");
  const espnAllowedSlug = slug && slug !== "all" && !slug.startsWith("live.") && !slug.startsWith("fotmob.") ? slug : "";
  const cacheKey = candidateIds[0] || espnAllowedSlug;
  if (!cacheKey) return void 0;
  const cached = standingsCache.get(cacheKey);
  if (cached) {
    const ttlMs = cached.data.hasLiveMatches || params.statusState === "live" ? 20 * 1e3 : 5 * 60 * 1e3;
    if (Date.now() - cached.ts < ttlMs) {
      return reapplyMatchHighlights(cached.data, params);
    }
  }
  for (const id of candidateIds) {
    try {
      const res = await fetch(`https://www.fotmob.com/api/data/tltable?leagueId=${id}`, {
        headers: FOTMOB_HEADERS,
        signal: AbortSignal.timeout(4500)
      });
      if (!res.ok) continue;
      const text = await res.text();
      if (!text || !text.trim()) continue;
      const parsed = parseFotmobTltableStandings(JSON.parse(text), params);
      if (parsed) {
        standingsCache.set(cacheKey, { data: parsed, ts: Date.now() });
        return parsed;
      }
    } catch {
    }
  }
  if (espnAllowedSlug) {
    try {
      const res = await fetch(
        `https://site.api.espn.com/apis/v2/sports/soccer/${espnAllowedSlug}/standings?lang=es&region=es`,
        { signal: AbortSignal.timeout(4500) }
      );
      if (res.ok) {
        const raw = await res.json();
        const parsed = parseEspnStandingsFallback(raw, params);
        if (parsed) {
          standingsCache.set(cacheKey, { data: parsed, ts: Date.now() });
          return parsed;
        }
      }
    } catch {
    }
  }
  return cached ? reapplyMatchHighlights(cached.data, params) : void 0;
}
var standingsCache, LEGEND_TITLE_ES_MAP;
var init_standingsParser = __esm({
  "server/services/footballHelpers/standingsParser.ts"() {
    "use strict";
    init_teamMatchingAndFotmobDay();
    standingsCache = /* @__PURE__ */ new Map();
    LEGEND_TITLE_ES_MAP = {
      "champions league": "Champions League",
      "champions league qualification": "Previa Champions League",
      "europa league": "Europa League",
      "europa league qualification": "Previa Europa League",
      "conference league": "Conference League",
      "conference league qualification": "Conference League",
      "europa conference league": "Conference League",
      relegation: "Descenso",
      "relegation playoff": "Play-off de descenso",
      promotion: "Ascenso directo",
      "promotion playoff": "Play-off de ascenso",
      "qualification to 1/8 finals": "Octavos de final",
      "qualification to 1/16 finals": "Dieciseisavos de final",
      "next round": "Siguiente fase"
    };
  }
});

// server/services/footballLiveService.ts
async function fetchRealFootballMatchDetails(params) {
  const cleanEventId = String(params.eventId || "").trim();
  let cleanLeagueSlug = String(params.leagueSlug || "all").replace(/[^a-z0-9._-]/gi, "") || "all";
  const requestedFotmobId = String(params.fotmobMatchId || "").replace(/\D/g, "");
  let numericEspnId = /^\d+$/.test(cleanEventId) ? cleanEventId : "";
  const cacheKey = `${requestedFotmobId || numericEspnId || `${params.homeTeam || ""}-${params.awayTeam || ""}`}:${cleanLeagueSlug}`;
  const cached = fotmobDetailsCache.get(cacheKey);
  if (cached) {
    const defaultTtl = cached.details.statusState === "live" ? 12 * 1e3 : cached.details.source === "none" || cached.details.statusState === "upcoming" ? 10 * 1e3 : 3 * 60 * 1e3;
    const ttl = typeof params.maxCacheAgeMs === "number" ? Math.min(defaultTtl, Math.max(1e3, params.maxCacheAgeMs)) : defaultTtl;
    if (Date.now() - cached.ts < ttl) {
      return cached.details;
    }
  }
  let fotmobId = requestedFotmobId;
  const [matchedFotmob, matchedEspnGlobal, matchedLiveScore] = await Promise.all([
    !fotmobId && params.homeTeam && params.awayTeam ? findMatchingFotmobFixture({
      homeTeam: params.homeTeam,
      awayTeam: params.awayTeam,
      dateKey: params.dateKey,
      competitionContext: cleanLeagueSlug
    }).catch(() => null) : Promise.resolve(null),
    !numericEspnId && params.homeTeam && params.awayTeam ? findMatchingEspnGlobalFixture({
      homeTeam: params.homeTeam,
      awayTeam: params.awayTeam,
      dateKey: params.dateKey
    }).catch(() => null) : Promise.resolve(null),
    params.homeTeam && params.awayTeam ? findMatchingLiveScoreFixture({
      homeTeam: params.homeTeam,
      awayTeam: params.awayTeam,
      maxAgeMs: params.maxCacheAgeMs,
      competitionContext: cleanLeagueSlug
    }).catch(() => null) : Promise.resolve(null)
  ]);
  if (!fotmobId && matchedFotmob) {
    fotmobId = matchedFotmob.fotmobId;
  }
  if (!numericEspnId && matchedEspnGlobal?.eventId) {
    numericEspnId = matchedEspnGlobal.eventId;
    if (matchedEspnGlobal.leagueSlug && matchedEspnGlobal.leagueSlug !== "all") {
      cleanLeagueSlug = matchedEspnGlobal.leagueSlug;
    }
  }
  const espnSummaryLeague = cleanLeagueSlug.startsWith("live.") || cleanLeagueSlug.startsWith("fotmob.") ? "all" : cleanLeagueSlug;
  const [fotmobRaw, fotmobCommentary, espnRaw] = await Promise.all([
    fotmobId ? fetch(`https://www.fotmob.com/api/data/matchDetails?matchId=${fotmobId}`, {
      headers: FOTMOB_HEADERS,
      signal: AbortSignal.timeout(5e3)
    }).then((r) => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null),
    fotmobId ? fetchFotmobLiveCommentary(fotmobId) : Promise.resolve([]),
    numericEspnId ? fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/${espnSummaryLeague}/summary?event=${numericEspnId}&lang=es&region=es`,
      { signal: AbortSignal.timeout(4500) }
    ).then((r) => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null)
  ]);
  const espnParsed = espnRaw ? parseEspnSummaryFallback(espnRaw, numericEspnId) : null;
  if (fotmobRaw && (fotmobRaw.content || fotmobRaw.header)) {
    const header = fotmobRaw.header || {};
    const general = fotmobRaw.general || {};
    const content = fotmobRaw.content || {};
    const st = header.status || {};
    const teams = Array.isArray(header.teams) ? header.teams : [];
    const homeTeamObj = teams[0] || {};
    const awayTeamObj = teams[1] || {};
    const homeTeamId = Number(homeTeamObj.id || 0);
    const awayTeamId = Number(awayTeamObj.id || 0);
    const homeName = String(homeTeamObj.name || params.homeTeam || "Local").trim();
    const awayName = String(awayTeamObj.name || params.awayTeam || "Visitante").trim();
    const started = Boolean(st.started);
    const finished = Boolean(st.finished);
    const cancelled = Boolean(st.cancelled);
    const statusState = finished || cancelled ? "finished" : started ? "live" : "upcoming";
    let statusLabel = "";
    if (statusState === "live") {
      const raw = String(st?.liveTime?.long || st?.liveTime?.short || st?.reason?.short || "EN VIVO").trim();
      statusLabel = /^(ht|half-time|half time|half_time|descanso)$/i.test(raw) ? "Descanso" : raw;
    } else if (statusState === "finished") {
      const raw = String(st?.reason?.short || "FT").trim();
      statusLabel = /^(ft|full-time|full time|finished)$/i.test(raw) ? "Final" : raw;
    } else {
      statusLabel = "Por empezar";
    }
    const homeLineup = parseFotmobLineupTeam(
      content?.lineup?.homeTeam,
      espnParsed?.espnHeightsByName
    );
    const awayLineup = parseFotmobLineupTeam(
      content?.lineup?.awayTeam,
      espnParsed?.espnHeightsByName
    );
    const periods = content?.stats?.Periods || {};
    const allStats = parseFotmobPeriodStats(
      periods.All,
      homeLineup?.avgRating,
      awayLineup?.avgRating
    );
    const firstHalfStats = parseFotmobPeriodStats(periods.FirstHalf);
    const secondHalfStats = parseFotmobPeriodStats(periods.SecondHalf);
    const rawShots = Array.isArray(content?.shotmap?.shots) ? content.shotmap.shots : [];
    const shotsMap = rawShots.map((sh, idx) => {
      const isHomeShot = homeTeamId ? Number(sh?.teamId) === homeTeamId : true;
      const rawX = Number(sh?.x || 50);
      const rawY = Number(sh?.y || 34);
      const normX = Math.max(2, Math.min(98, rawX / 105 * 100));
      const normY = Math.max(4, Math.min(96, rawY / 68 * 100));
      const x = isHomeShot ? normX : 100 - normX;
      const y = isHomeShot ? normY : 100 - normY;
      const onGoalRaw = sh?.onGoalShot;
      const onGoalShot = onGoalRaw && typeof onGoalRaw.x === "number" && typeof onGoalRaw.y === "number" ? { x: onGoalRaw.x, y: onGoalRaw.y } : null;
      return {
        id: String(sh?.id || `shot-${idx}`),
        x,
        y,
        onTarget: Boolean(sh?.isOnTarget),
        isGoal: String(sh?.eventType || "").toLowerCase() === "goal",
        isBlocked: Boolean(sh?.isBlocked),
        home: isHomeShot,
        minute: `${sh?.min ?? 0}${sh?.minAdded ? `+${sh.minAdded}` : ""}'`,
        player: String(sh?.playerName || "Jugador").trim(),
        xG: typeof sh?.expectedGoals === "number" ? +sh.expectedGoals.toFixed(2) : void 0,
        shotType: sh?.shotType ? String(sh.shotType) : void 0,
        situation: sh?.situation ? String(sh.situation) : void 0,
        period: sh?.period ? String(sh.period) : void 0,
        onGoalShot
      };
    });
    const events = parseFotmobEvents(
      content?.matchFacts?.events?.events || [],
      homeName,
      awayName
    );
    const infoBox = content?.matchFacts?.infoBox || {};
    const venue = String(
      infoBox?.Stadium?.name || espnParsed?.venue || ""
    ).trim() || void 0;
    const referee = String(infoBox?.Referee?.text || "").trim() || void 0;
    const attendance = infoBox?.Attendance ? String(infoBox.Attendance) : void 0;
    const rawMomentum = Array.isArray(content?.momentum?.main?.data) ? content.momentum.main.data : [];
    const momentum = rawMomentum.filter((m) => typeof m?.minute === "number" && typeof m?.value === "number").map((m) => ({ minute: m.minute, value: m.value }));
    const commentary = fotmobCommentary.length > 0 ? fotmobCommentary : espnParsed?.commentary || [];
    const resolvedStats = allStats.length > 0 ? allStats : espnParsed?.stats || [];
    const resolvedHomeLineup = homeLineup && homeLineup.starters.length > 0 ? homeLineup : espnParsed?.homeLineup;
    const resolvedAwayLineup = awayLineup && awayLineup.starters.length > 0 ? awayLineup : espnParsed?.awayLineup;
    const fotmobTableLeagueId = String(
      content?.table?.leagueId || general?.leagueId || ""
    ).replace(/\D/g, "");
    const fotmobParentLeagueId = String(
      content?.table?.parentLeagueId || general?.parentLeagueId || ""
    ).replace(/\D/g, "");
    const computedHomeScore = statusState === "upcoming" ? "-" : String(homeTeamObj?.score ?? "0");
    const computedAwayScore = statusState === "upcoming" ? "-" : String(awayTeamObj?.score ?? "0");
    const standings = await fetchLeagueStandings({
      leagueId: fotmobTableLeagueId || void 0,
      parentLeagueId: fotmobParentLeagueId || void 0,
      leagueSlug: cleanLeagueSlug,
      homeTeamId,
      awayTeamId,
      homeTeam: homeName,
      awayTeam: awayName,
      statusState,
      homeScore: computedHomeScore,
      awayScore: computedAwayScore,
      tournamentName: general?.leagueName ? String(general.leagueName) : void 0
    });
    const details = {
      eventId: cleanEventId || fotmobId,
      fotmobMatchId: fotmobId,
      source: "fotmob",
      venue,
      referee,
      attendance,
      tournamentName: general?.leagueName ? String(general.leagueName) : void 0,
      roundName: general?.leagueRoundName ? `Jornada ${general.leagueRoundName}` : void 0,
      statusState,
      statusLabel,
      homeTeam: homeName,
      awayTeam: awayName,
      homeShort: homeName.slice(0, 3).toUpperCase(),
      awayShort: awayName.slice(0, 3).toUpperCase(),
      homeLogo: homeTeamId ? `https://images.fotmob.com/image_resources/logo/teamlogo/${homeTeamId}_small.png` : void 0,
      awayLogo: awayTeamId ? `https://images.fotmob.com/image_resources/logo/teamlogo/${awayTeamId}_small.png` : void 0,
      homeScore: computedHomeScore,
      awayScore: computedAwayScore,
      homeColor: general?.teamColors?.darkMode?.home || "#22C55E",
      awayColor: general?.teamColors?.darkMode?.away || "#60A5FA",
      lineupsConfirmed: Boolean(
        resolvedHomeLineup && resolvedHomeLineup.starters.length >= 11
      ),
      stats: resolvedStats,
      statsByPeriod: {
        all: resolvedStats,
        firstHalf: firstHalfStats,
        secondHalf: secondHalfStats
      },
      events: events.length > 0 ? events : espnParsed?.events || [],
      homeLineup: resolvedHomeLineup,
      awayLineup: resolvedAwayLineup,
      commentary,
      shotsMap,
      momentum: momentum.length > 0 ? momentum : void 0,
      standings,
      updatedAt: Date.now()
    };
    fotmobDetailsCache.set(cacheKey, { details, ts: Date.now() });
    return details;
  }
  const baseState = espnParsed?.statusState || matchedEspnGlobal?.statusState || matchedLiveScore?.statusState;
  const preferLiveScore = Boolean(matchedLiveScore) && (baseState !== "live" || matchedLiveScore?.statusLabel === "Descanso" || matchedLiveScore?.statusState === "finished");
  const resolvedState = preferLiveScore ? matchedLiveScore.statusState : baseState;
  const resolvedStatusLabel = preferLiveScore ? matchedLiveScore.statusLabel : espnParsed?.statusLabel || matchedEspnGlobal?.statusLabel || matchedLiveScore?.statusLabel;
  const resolvedHomeScore = preferLiveScore ? matchedLiveScore.homeScore : espnParsed?.homeScore ?? matchedEspnGlobal?.homeScore ?? matchedLiveScore?.homeScore;
  const resolvedAwayScore = preferLiveScore ? matchedLiveScore.awayScore : espnParsed?.awayScore ?? matchedEspnGlobal?.awayScore ?? matchedLiveScore?.awayScore;
  const resolvedHomeTeam = espnParsed?.homeTeam || matchedEspnGlobal?.homeTeam || params.homeTeam;
  const resolvedAwayTeam = espnParsed?.awayTeam || matchedEspnGlobal?.awayTeam || params.awayTeam;
  const resolvedTournament = espnParsed?.tournamentName || matchedEspnGlobal?.tournamentName || matchedLiveScore?.tournamentName;
  const fallbackStandings = await fetchLeagueStandings({
    leagueSlug: espnSummaryLeague,
    homeTeam: resolvedHomeTeam,
    awayTeam: resolvedAwayTeam,
    statusState: resolvedState,
    homeScore: resolvedHomeScore,
    awayScore: resolvedAwayScore,
    tournamentName: resolvedTournament
  });
  const resolvedSource = espnParsed ? "espn" : matchedEspnGlobal || matchedLiveScore ? "espn" : "none";
  const fallbackDetails = {
    eventId: numericEspnId || cleanEventId || matchedLiveScore?.liveScoreId || "",
    fotmobMatchId: fotmobId || void 0,
    source: resolvedSource,
    venue: espnParsed?.venue || matchedEspnGlobal?.venue,
    tournamentName: resolvedTournament,
    statusState: resolvedState,
    statusLabel: resolvedStatusLabel,
    homeTeam: resolvedHomeTeam,
    awayTeam: resolvedAwayTeam,
    homeShort: matchedEspnGlobal?.homeShort || (resolvedHomeTeam ? resolvedHomeTeam.slice(0, 3).toUpperCase() : void 0),
    awayShort: matchedEspnGlobal?.awayShort || (resolvedAwayTeam ? resolvedAwayTeam.slice(0, 3).toUpperCase() : void 0),
    homeLogo: espnParsed?.homeLogo || matchedEspnGlobal?.homeLogo,
    awayLogo: espnParsed?.awayLogo || matchedEspnGlobal?.awayLogo,
    homeScore: resolvedHomeScore,
    awayScore: resolvedAwayScore,
    lineupsConfirmed: Boolean(
      espnParsed?.homeLineup && espnParsed.homeLineup.starters.length >= 11
    ),
    stats: espnParsed?.stats || [],
    statsByPeriod: {
      all: espnParsed?.stats || [],
      firstHalf: [],
      secondHalf: []
    },
    events: espnParsed?.events || [],
    homeLineup: espnParsed?.homeLineup,
    awayLineup: espnParsed?.awayLineup,
    commentary: espnParsed?.commentary || [],
    shotsMap: [],
    standings: fallbackStandings,
    updatedAt: Date.now()
  };
  fotmobDetailsCache.set(cacheKey, { details: fallbackDetails, ts: Date.now() });
  return fallbackDetails;
}
var fotmobDetailsCache;
var init_footballLiveService = __esm({
  "server/services/footballLiveService.ts"() {
    "use strict";
    init_teamMatchingAndFotmobDay();
    init_espnSummaryFallback();
    init_fotmobDetailsParsers();
    init_standingsParser();
    init_liveScoreFallback();
    init_teamMatchingAndFotmobDay();
    fotmobDetailsCache = /* @__PURE__ */ new Map();
  }
});

// server/services/pushNotificationService.ts
import { createRequire as createRequire2 } from "module";
function isAllowedPushEndpoint(rawEndpoint) {
  const endpoint = String(rawEndpoint || "").trim();
  if (!endpoint || endpoint.length > 2048) return false;
  let parsed;
  try {
    parsed = new URL(endpoint);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "443") return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) {
    return false;
  }
  if (ALLOWED_PUSH_EXACT_HOSTS.has(host)) return true;
  return ALLOWED_PUSH_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
}
function isCategoryAllowedByPrefs(category, prefs) {
  switch (category) {
    case "invite":
      return prefs.invites;
    case "football":
      return prefs.football;
    case "series":
      return prefs.series;
    case "update":
      return prefs.updates;
    case "system":
    default:
      return true;
  }
}
function getOrInitVapidKeys() {
  if (cachedVapidKeys) return cachedVapidKeys;
  const subject = ENV.vapidSubject || "mailto:admin@localhost";
  if (ENV.vapidPublicKey && ENV.vapidPrivateKey) {
    cachedVapidKeys = {
      publicKey: ENV.vapidPublicKey,
      privateKey: ENV.vapidPrivateKey,
      subject
    };
  } else {
    try {
      const parsed = readJsonFileSync(VAPID_KEYS_REL_PATH, null);
      if (parsed?.publicKey && parsed?.privateKey) {
        cachedVapidKeys = {
          publicKey: parsed.publicKey,
          privateKey: parsed.privateKey,
          subject
        };
      }
    } catch {
    }
    if (!cachedVapidKeys) {
      const generated = webpush.generateVAPIDKeys();
      cachedVapidKeys = {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        subject
      };
      if (ENV.nodeEnv !== "test") {
        void writeJsonFileAtomic(VAPID_KEYS_REL_PATH, cachedVapidKeys, {
          mode: 384,
          pretty: true
        }).catch((err) => {
          logger.warn({ err }, "vapid_keys_persist_failed");
        });
      }
    }
  }
  if (!vapidConfigured) {
    try {
      webpush.setVapidDetails(
        cachedVapidKeys.subject,
        cachedVapidKeys.publicKey,
        cachedVapidKeys.privateKey
      );
      vapidConfigured = true;
    } catch (err) {
      logger.error({ err }, "vapid_details_config_failed");
    }
  }
  return cachedVapidKeys;
}
function mergeSubscriptions(entries) {
  if (!Array.isArray(entries)) return;
  for (const entry of entries.slice(0, MAX_STORED_SUBSCRIPTIONS)) {
    if (entry?.id && entry?.subscription?.endpoint && isAllowedPushEndpoint(entry.subscription.endpoint)) {
      const existing = subscriptions.get(entry.id);
      if (!existing || (entry.updatedAt || 0) > existing.updatedAt) {
        subscriptions.set(entry.id, entry);
      }
    }
  }
}
function loadSubscriptionsFromDisk() {
  if (diskLoaded || ENV.nodeEnv === "test") {
    diskLoaded = true;
    return;
  }
  diskLoaded = true;
  try {
    const raw = readJsonFileSync(SUBSCRIPTIONS_REL_PATH, []);
    mergeSubscriptions(raw);
  } catch (err) {
    logger.warn({ err }, "push_subscriptions_load_failed");
  }
  if (!distributedSyncStarted) {
    distributedSyncStarted = true;
    void loadDistributedKey(PUSH_DISTRIBUTED_KEY).then((remote) => {
      if (remote) mergeSubscriptions(remote);
    }).catch(() => {
    });
  }
}
function schedulePersistSubscriptions() {
  if (ENV.nodeEnv === "test") return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const entries = Array.from(subscriptions.values()).slice(-MAX_STORED_SUBSCRIPTIONS);
    persistChain = persistChain.then(async () => {
      await writeJsonFileAtomic(SUBSCRIPTIONS_REL_PATH, entries, { mode: 384 });
      await saveDistributedKey(PUSH_DISTRIBUTED_KEY, entries, 30 * 24 * 3600);
    }).catch((err) => {
      logger.warn({ err }, "push_subscriptions_persist_failed");
    });
  }, 500);
  persistTimer.unref?.();
}
async function sendWebPushToTargets(targets, payload) {
  if (targets.length === 0) return { sent: 0, failed: 0, expiredRemoved: 0 };
  getOrInitVapidKeys();
  const wirePayload = JSON.stringify({
    title: String(payload.title || "RiffanTV").slice(0, 120),
    body: String(payload.body || "").slice(0, 260),
    category: payload.category || "system",
    url: payload.url || (payload.roomId ? `/?room=${encodeURIComponent(payload.roomId)}` : "/"),
    roomId: payload.roomId || void 0,
    tag: payload.tag || `riffan-${payload.category || "alert"}`,
    icon: payload.icon || "/pwa-192x192.png",
    badge: payload.badge || "/pwa-192x192.png",
    renotify: payload.renotify ?? true,
    actions: Array.isArray(payload.actions) ? payload.actions.slice(0, 2) : void 0,
    ts: Date.now()
  });
  const eligibleTargets = targets.filter(
    (entry) => isCategoryAllowedByPrefs(payload.category, entry.prefs)
  );
  if (eligibleTargets.length === 0) return { sent: 0, failed: 0, expiredRemoved: 0 };
  let sent = 0;
  let failed = 0;
  let expiredRemoved = 0;
  const BATCH_SIZE = 25;
  for (let i = 0; i < eligibleTargets.length; i += BATCH_SIZE) {
    const batch = eligibleTargets.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (entry) => {
        try {
          await webpush.sendNotification(entry.subscription, wirePayload, {
            TTL: 3600,
            urgency: "high"
          });
          sent += 1;
        } catch (err) {
          const statusCode = typeof err === "object" && err && "statusCode" in err ? Number(err.statusCode) : 0;
          if (statusCode === 404 || statusCode === 410) {
            subscriptions.delete(entry.id);
            expiredRemoved += 1;
            schedulePersistSubscriptions();
          } else {
            failed += 1;
            logger.debug({ err, statusCode, platform: entry.platform }, "web_push_send_failed");
          }
        }
      })
    );
  }
  return { sent, failed, expiredRemoved };
}
function listAllPushSubscriptions() {
  loadSubscriptionsFromDisk();
  return Array.from(subscriptions.values());
}
async function broadcastPushNotification(payload) {
  return sendWebPushToTargets(listAllPushSubscriptions(), payload);
}
var require3, webpush, VAPID_KEYS_REL_PATH, SUBSCRIPTIONS_REL_PATH, MAX_STORED_SUBSCRIPTIONS, ALLOWED_PUSH_EXACT_HOSTS, ALLOWED_PUSH_SUFFIXES, cachedVapidKeys, vapidConfigured, subscriptions, diskLoaded, distributedSyncStarted, persistTimer, persistChain, PUSH_DISTRIBUTED_KEY;
var init_pushNotificationService = __esm({
  "server/services/pushNotificationService.ts"() {
    "use strict";
    init_env();
    init_logger();
    init_distributedStore();
    init_localDataStore();
    require3 = createRequire2(import.meta.url);
    webpush = require3("web-push");
    VAPID_KEYS_REL_PATH = "vapid-keys.json";
    SUBSCRIPTIONS_REL_PATH = "push-subscriptions.json";
    MAX_STORED_SUBSCRIPTIONS = 2500;
    ALLOWED_PUSH_EXACT_HOSTS = /* @__PURE__ */ new Set([
      "fcm.googleapis.com",
      "android.googleapis.com",
      "updates.push.services.mozilla.com",
      "push.services.mozilla.com",
      "updates-autopush.stage.mozaws.net",
      "updates-autopush.dev.mozaws.net"
    ]);
    ALLOWED_PUSH_SUFFIXES = [
      ".push.apple.com",
      ".notify.windows.com",
      ".push.samsungosp.com",
      ".push.opera.com"
    ];
    cachedVapidKeys = null;
    vapidConfigured = false;
    subscriptions = /* @__PURE__ */ new Map();
    diskLoaded = false;
    distributedSyncStarted = false;
    persistTimer = null;
    persistChain = Promise.resolve();
    PUSH_DISTRIBUTED_KEY = "push:subscriptions:v1";
  }
});

// server/services/footballGoalPushService.ts
var footballGoalPushService_exports = {};
__export(footballGoalPushService_exports, {
  dispatchFootballBoardAlerts: () => dispatchFootballBoardAlerts,
  evaluateFootballPushAlerts: () => evaluateFootballPushAlerts,
  resetFootballPushStateForTest: () => resetFootballPushStateForTest,
  startFootballGoalPushWatcher: () => startFootballGoalPushWatcher,
  stopFootballGoalPushWatcher: () => stopFootballGoalPushWatcher
});
function parseScoreInt(raw) {
  const n = Number.parseInt(String(raw ?? "").trim(), 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
function evaluateFootballPushAlerts(matches, stateMap = previousMatches, dedupeSet = sentAlertKeys) {
  const alerts = [];
  for (const m of matches) {
    if (!m || !m.id || !m.homeTeam || !m.awayTeam) continue;
    const id = String(m.id);
    const status = String(m.statusState || "upcoming").toLowerCase();
    const homeScoreNum = parseScoreInt(m.homeScore);
    const awayScoreNum = parseScoreInt(m.awayScore);
    const redHome = Number(m.redCardsHome || 0);
    const redAway = Number(m.redCardsAway || 0);
    const prev = stateMap.get(id);
    if (!prev) {
      stateMap.set(id, {
        statusState: status,
        homeScoreNum,
        awayScoreNum,
        redHome,
        redAway
      });
      continue;
    }
    const matchLabel = `${m.homeTeam} vs ${m.awayTeam}`;
    const leagueSuffix = m.leagueName ? ` \xB7 ${m.leagueName}` : "";
    const matchUrl = `/futbol?match=${encodeURIComponent(id)}`;
    if (prev.statusState === "upcoming" && status === "live") {
      const dedupeKey = `kickoff:${id}`;
      if (!dedupeSet.has(dedupeKey)) {
        dedupeSet.add(dedupeKey);
        alerts.push({
          dedupeKey,
          matchId: id,
          kind: "kickoff",
          title: `\xA1Arranca el partido! ${matchLabel}`,
          body: `Ya en directo en RiffanTV${leagueSuffix}`,
          url: matchUrl
        });
      }
    }
    if (status === "live" && (homeScoreNum > prev.homeScoreNum || awayScoreNum > prev.awayScoreNum)) {
      const scorerTeam = homeScoreNum > prev.homeScoreNum ? m.homeTeam : m.awayTeam;
      const dedupeKey = `goal:${id}:${homeScoreNum}-${awayScoreNum}`;
      if (!dedupeSet.has(dedupeKey)) {
        dedupeSet.add(dedupeKey);
        alerts.push({
          dedupeKey,
          matchId: id,
          kind: "goal",
          title: `\u26BD \xA1GOL de ${scorerTeam}!`,
          body: `${m.homeTeam} ${homeScoreNum} - ${awayScoreNum} ${m.awayTeam}${m.statusText ? ` (${m.statusText})` : ""}`,
          url: matchUrl
        });
      }
    }
    if (status === "live" && (redHome > prev.redHome || redAway > prev.redAway)) {
      const cardTeam = redHome > prev.redHome ? m.homeTeam : m.awayTeam;
      const dedupeKey = `red:${id}:${redHome}-${redAway}`;
      if (!dedupeSet.has(dedupeKey)) {
        dedupeSet.add(dedupeKey);
        alerts.push({
          dedupeKey,
          matchId: id,
          kind: "red_card",
          title: `\u{1F7E5} Tarjeta roja \xB7 ${cardTeam}`,
          body: `${m.homeTeam} ${homeScoreNum} - ${awayScoreNum} ${m.awayTeam}${leagueSuffix}`,
          url: matchUrl
        });
      }
    }
    stateMap.set(id, {
      statusState: status,
      homeScoreNum,
      awayScoreNum,
      redHome,
      redAway
    });
  }
  if (dedupeSet.size > 1500) {
    const excess = dedupeSet.size - 1e3;
    let i = 0;
    for (const k of dedupeSet) {
      if (i++ >= excess) break;
      dedupeSet.delete(k);
    }
  }
  if (stateMap.size > 600) {
    const firstKey = stateMap.keys().next().value;
    if (firstKey) stateMap.delete(firstKey);
  }
  return alerts;
}
async function dispatchFootballBoardAlerts(matches) {
  if (!Array.isArray(matches) || matches.length === 0) return 0;
  const alerts = evaluateFootballPushAlerts(matches);
  if (alerts.length === 0) return 0;
  const subs = listAllPushSubscriptions();
  const hasFootballSubscribers = subs.some((s) => s.prefs?.football !== false);
  if (!hasFootballSubscribers) return 0;
  let totalDelivered = 0;
  for (const alert of alerts.slice(0, 4)) {
    try {
      const result = await broadcastPushNotification({
        category: "football",
        title: alert.title,
        body: alert.body,
        url: alert.url,
        tag: `riffan-football-${alert.matchId}`,
        renotify: alert.kind === "goal"
      });
      totalDelivered += result.sent;
    } catch (err) {
      logger.debug({ err, matchId: alert.matchId }, "football_goal_push_dispatch_failed");
    }
  }
  return totalDelivered;
}
function startFootballGoalPushWatcher(getBoardMatches, intervalMs = 6e4) {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    try {
      const matches = getBoardMatches();
      if (matches.length > 0) {
        void dispatchFootballBoardAlerts(matches).catch(() => {
        });
      }
    } catch {
    }
  }, Math.max(25e3, intervalMs));
  pollTimer.unref?.();
}
function stopFootballGoalPushWatcher() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}
function resetFootballPushStateForTest() {
  previousMatches.clear();
  sentAlertKeys.clear();
}
var previousMatches, sentAlertKeys, pollTimer;
var init_footballGoalPushService = __esm({
  "server/services/footballGoalPushService.ts"() {
    "use strict";
    init_logger();
    init_pushNotificationService();
    previousMatches = /* @__PURE__ */ new Map();
    sentAlertKeys = /* @__PURE__ */ new Set();
    pollTimer = null;
  }
});

// server/services/livePushHub.ts
import express2 from "express";
var LivePushHub, livePushHub;
var init_livePushHub = __esm({
  "server/services/livePushHub.ts"() {
    "use strict";
    init_logger();
    init_runtimeMetricsCollector();
    LivePushHub = class {
      publicClients = /* @__PURE__ */ new Map();
      adminClients = /* @__PURE__ */ new Map();
      clientMatchSubscriptions = /* @__PURE__ */ new Map();
      matchCloseHooks = /* @__PURE__ */ new Set();
      heartbeatTimer = null;
      adminTickerTimer = null;
      totalBroadcasts = 0;
      adminSnapshotProvider = null;
      setAdminSnapshotProvider(fn) {
        this.adminSnapshotProvider = fn;
      }
      onMatchSubscriptionClosed(hook) {
        this.matchCloseHooks.add(hook);
        return () => {
          this.matchCloseHooks.delete(hook);
        };
      }
      start() {
        if (!this.heartbeatTimer) {
          this.heartbeatTimer = setInterval(() => {
            runtimeMetrics.sampleSystemTick();
            this.broadcastPublic("heartbeat", { ts: Date.now() });
          }, 15e3);
          this.heartbeatTimer.unref?.();
        }
        if (!this.adminTickerTimer) {
          this.adminTickerTimer = setInterval(() => {
            if (this.adminClients.size === 0 || !this.adminSnapshotProvider) return;
            void Promise.resolve(this.adminSnapshotProvider()).then((snap) => {
              this.broadcastAdmin("admin:telemetry", snap);
            }).catch((err) => {
              logger.debug({ err }, "admin_sse_snapshot_error");
            });
          }, 2500);
          this.adminTickerTimer.unref?.();
        }
      }
      stop() {
        Promise.resolve().then(() => (init_footballGoalPushService(), footballGoalPushService_exports)).then((m) => m.stopFootballGoalPushWatcher()).catch(() => {
        });
        if (this.heartbeatTimer) {
          clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
        if (this.adminTickerTimer) {
          clearInterval(this.adminTickerTimer);
          this.adminTickerTimer = null;
        }
        for (const [id, matchKey] of this.clientMatchSubscriptions.entries()) {
          for (const hook of this.matchCloseHooks) {
            try {
              hook(id, matchKey);
            } catch {
            }
          }
        }
        this.clientMatchSubscriptions.clear();
        for (const c of this.publicClients.values()) {
          try {
            c.res.end();
          } catch {
          }
        }
        for (const c of this.adminClients.values()) {
          try {
            c.res.end();
          } catch {
          }
        }
        this.publicClients.clear();
        this.adminClients.clear();
      }
      writeSse(res, event, data) {
        if (res.writableEnded || res.destroyed) return false;
        try {
          res.write(`event: ${event}
data: ${JSON.stringify(data)}

`);
          return true;
        } catch {
          return false;
        }
      }
      attachPublicClient(req, res) {
        const id = `sse-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");
        res.flushHeaders?.();
        this.publicClients.set(id, { id, res, connectedAt: Date.now() });
        this.writeSse(res, "connected", { id, ts: Date.now() });
        req.on("close", () => {
          this.publicClients.delete(id);
          const prevMatchKey = this.clientMatchSubscriptions.get(id);
          if (prevMatchKey) {
            this.clientMatchSubscriptions.delete(id);
            for (const hook of this.matchCloseHooks) {
              try {
                hook(id, prevMatchKey);
              } catch {
              }
            }
          }
        });
      }
      hasPublicClient(clientId) {
        const client = this.publicClients.get(clientId);
        return Boolean(client && !client.res.writableEnded && !client.res.destroyed);
      }
      setPublicClientMatch(clientId, matchKey) {
        const prev = this.clientMatchSubscriptions.get(clientId) || null;
        if (!matchKey) {
          this.clientMatchSubscriptions.delete(clientId);
          return prev;
        }
        if (!this.hasPublicClient(clientId)) return prev;
        this.clientMatchSubscriptions.set(clientId, matchKey);
        return prev;
      }
      sendToPublicClient(clientId, event, payload) {
        const client = this.publicClients.get(clientId);
        if (!client) return false;
        const ok = this.writeSse(client.res, event, payload);
        if (!ok) {
          this.publicClients.delete(clientId);
          this.clientMatchSubscriptions.delete(clientId);
        }
        return ok;
      }
      broadcastToMatchSubscribers(matchKey, event, payload) {
        if (!matchKey || this.clientMatchSubscriptions.size === 0) return;
        for (const [clientId, subKey] of this.clientMatchSubscriptions.entries()) {
          if (subKey !== matchKey) continue;
          this.sendToPublicClient(clientId, event, payload);
        }
      }
      attachAdminClient(req, res) {
        const id = `admin-sse-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");
        res.flushHeaders?.();
        this.adminClients.set(id, { id, res, connectedAt: Date.now() });
        this.writeSse(res, "connected", { id, ts: Date.now() });
        if (this.adminSnapshotProvider) {
          void Promise.resolve(this.adminSnapshotProvider()).then((snap) => this.writeSse(res, "admin:telemetry", snap)).catch(() => {
          });
        }
        req.on("close", () => {
          this.adminClients.delete(id);
        });
      }
      broadcastPublic(event, payload) {
        if (this.publicClients.size === 0) return;
        this.totalBroadcasts += 1;
        for (const [id, client] of this.publicClients.entries()) {
          if (!this.writeSse(client.res, event, payload)) {
            this.publicClients.delete(id);
            this.clientMatchSubscriptions.delete(id);
          }
        }
      }
      broadcastAdmin(event, payload) {
        if (this.adminClients.size === 0) return;
        this.totalBroadcasts += 1;
        for (const [id, client] of this.adminClients.entries()) {
          if (!this.writeSse(client.res, event, payload)) {
            this.adminClients.delete(id);
          }
        }
      }
      getStats() {
        return {
          publicSseClients: this.publicClients.size,
          adminSseClients: this.adminClients.size,
          matchSubscribedClients: this.clientMatchSubscriptions.size,
          totalBroadcasts: this.totalBroadcasts
        };
      }
    };
    livePushHub = new LivePushHub();
  }
});

// server/services/liveGoalStreamService.ts
function buildCanonicalWatchMatchKey(params) {
  const fotmob = String(params.fotmobMatchId || "").replace(/\D/g, "");
  const event = String(params.eventId || "").trim();
  const home = String(params.homeTeam || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const away = String(params.awayTeam || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  if (fotmob) return `fm:${fotmob}`;
  if (/^\d+$/.test(event)) return `espn:${event}`;
  if (home || away) return `teams:${home}__${away}`;
  return `evt:${event || "unknown"}`;
}
function parseScoreNum(raw) {
  const n = Number.parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
function isVarDisallowedEvent(ev) {
  if (ev.type === "var") {
    const text = `${ev.typeLabel || ""} ${ev.detailText || ""} ${ev.playerName || ""}`.toLowerCase();
    if (/disallowed|no goal|anulado|invalidado|offside|fuera de juego|handball|mano|foul|falta/i.test(text)) {
      return true;
    }
  }
  return false;
}
function diffFootballMatchSnapshots(matchKey, prev, next, nowMs = Date.now()) {
  if (!prev) {
    return { changed: true, goalEvents: [], disallowedGoalEvents: [] };
  }
  const prevHome = parseScoreNum(prev.homeScore);
  const prevAway = parseScoreNum(prev.awayScore);
  const nextHome = parseScoreNum(next.homeScore);
  const nextAway = parseScoreNum(next.awayScore);
  const prevEvents = Array.isArray(prev.events) ? prev.events : [];
  const nextEvents = Array.isArray(next.events) ? next.events : [];
  const prevIds = new Set(prevEvents.map((e) => e.id || `${e.type}-${e.clock}-${e.playerName}`));
  const prevGoals = prevEvents.filter((e) => e.type === "goal");
  const nextGoals = nextEvents.filter((e) => e.type === "goal");
  const goalEvents = [];
  const disallowedGoalEvents = [];
  const scoreDropped = nextHome < prevHome || nextAway < prevAway;
  const newDisallowedVar = nextEvents.find(
    (ev) => !prevIds.has(ev.id || `${ev.type}-${ev.clock}-${ev.playerName}`) && isVarDisallowedEvent(ev)
  );
  if (scoreDropped || newDisallowedVar) {
    disallowedGoalEvents.push({
      id: `var_${matchKey}_${nowMs}`,
      matchKey,
      previousHomeScore: prevHome,
      previousAwayScore: prevAway,
      homeScore: nextHome,
      awayScore: nextAway,
      reason: newDisallowedVar?.detailText || newDisallowedVar?.typeLabel || "VAR \xB7 Gol anulado",
      detectedAt: nowMs
    });
  } else {
    const scoreIncreased = nextHome > prevHome || nextAway > prevAway;
    const newlyAddedGoals = nextGoals.filter(
      (g) => !prevIds.has(g.id || `${g.type}-${g.clock}-${g.playerName}`)
    );
    if (scoreIncreased || nextGoals.length > prevGoals.length && newlyAddedGoals.length > 0) {
      const latestGoal = newlyAddedGoals[newlyAddedGoals.length - 1] || nextGoals[nextGoals.length - 1];
      const teamSide = nextHome > prevHome ? "home" : nextAway > prevAway ? "away" : latestGoal?.side || "neutral";
      const teamName = teamSide === "home" ? next.homeShort || next.homeTeam || "Local" : teamSide === "away" ? next.awayShort || next.awayTeam || "Visitante" : "";
      goalEvents.push({
        id: latestGoal?.id || `goal_${matchKey}_${nextHome}_${nextAway}_${nextGoals.length}`,
        matchKey,
        clock: latestGoal?.clock || next.statusLabel || "EN VIVO",
        teamSide,
        teamName,
        playerName: latestGoal?.playerName || teamName || "Gol",
        homeScore: nextHome,
        awayScore: nextAway,
        detectedAt: nowMs
      });
    }
  }
  const changed = prev.homeScore !== next.homeScore || prev.awayScore !== next.awayScore || prev.statusState !== next.statusState || prev.statusLabel !== next.statusLabel || prevEvents.length !== nextEvents.length || goalEvents.length > 0 || disallowedGoalEvents.length > 0 || (prev.stats?.length || 0) !== (next.stats?.length || 0);
  return { changed, goalEvents, disallowedGoalEvents };
}
function disposeWatcher(key) {
  const watcher = watchers.get(key);
  if (!watcher) return;
  if (watcher.pollTimer) {
    clearInterval(watcher.pollTimer);
    watcher.pollTimer = null;
  }
  if (watcher.pingTimer) {
    clearInterval(watcher.pingTimer);
    watcher.pingTimer = null;
  }
  watchers.delete(key);
}
function detachSharedSseMatchSubscriber(clientId, explicitMatchKey) {
  if (explicitMatchKey) {
    const watcher = watchers.get(explicitMatchKey);
    if (watcher) {
      watcher.sharedSubscribers.delete(clientId);
      if (watcher.clients.size === 0 && watcher.sharedSubscribers.size === 0) {
        disposeWatcher(explicitMatchKey);
      }
    }
    return;
  }
  const prevKey = livePushHub.setPublicClientMatch(clientId, null);
  for (const [key, watcher] of watchers.entries()) {
    if (watcher.sharedSubscribers.delete(clientId) || key === prevKey) {
      if (watcher.clients.size === 0 && watcher.sharedSubscribers.size === 0) {
        disposeWatcher(key);
      }
    }
  }
}
var watchers;
var init_liveGoalStreamService = __esm({
  "server/services/liveGoalStreamService.ts"() {
    "use strict";
    init_footballLiveService();
    init_livePushHub();
    init_logger();
    watchers = /* @__PURE__ */ new Map();
    livePushHub.onMatchSubscriptionClosed((clientId, prevKey) => {
      detachSharedSseMatchSubscriber(clientId, prevKey);
    });
  }
});

// server/mediaServer.ts
init_env();
init_logger();
import dns3 from "dns";
import express4 from "express";
import compression from "compression";
import { createServer } from "http";

// server/middleware/errorHandler.ts
init_env();
init_logger();
function securityHeadersMiddleware(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=*, geolocation=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  res.setHeader("X-DNS-Prefetch-Control", "on");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  const extraFrameAncestors = String(process.env.CSP_FRAME_ANCESTORS || "").trim();
  const frameAncestors = ["'self'", ENV.publicBaseUrl || "", extraFrameAncestors].filter(Boolean).join(" ");
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'self' https: data: blob: ws: wss: 'unsafe-inline' 'unsafe-eval'; object-src 'none'; base-uri 'self'; frame-ancestors ${frameAncestors};`
  );
  if (req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
}
function createSlidingWindowRateLimiter(options) {
  const buckets = /* @__PURE__ */ new Map();
  const { maxRequests, windowMs, keyPrefix = "api", skip } = options;
  const maxRequestsHeader = String(maxRequests);
  let lastPrunedAt = 0;
  const pruneExpired = (now) => {
    if (buckets.size < 4e3 || now - lastPrunedAt < 3e4) return;
    lastPrunedAt = now;
    for (const [k, v] of buckets.entries()) {
      if (now >= v.resetAt) buckets.delete(k);
    }
  };
  return function rateLimitMiddleware(req, res, next) {
    if (skip && skip(req)) {
      next();
      return;
    }
    const now = Date.now();
    pruneExpired(now);
    let clientIp = req.ip || "";
    if (!clientIp || clientIp === "unknown") {
      const xff = req.headers["x-forwarded-for"];
      if (typeof xff === "string" && xff.length > 0) {
        const commaIdx = xff.indexOf(",");
        clientIp = (commaIdx === -1 ? xff : xff.slice(0, commaIdx)).trim();
      }
    }
    if (!clientIp) clientIp = "unknown";
    const rawGuestId = req.headers["x-riffan-user-id"];
    const guestId = typeof rawGuestId === "string" && /^[a-zA-Z0-9_-]{4,64}$/.test(rawGuestId.trim()) ? rawGuestId.trim() : "";
    const key = guestId ? `${keyPrefix}:${clientIp}:${guestId}` : `${keyPrefix}:${clientIp}`;
    let bucket = buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      const resetAt = now + windowMs;
      bucket = { count: 0, resetAt, resetHeader: String(Math.ceil(resetAt / 1e3)) };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    const remaining = maxRequests > bucket.count ? maxRequests - bucket.count : 0;
    res.setHeader("X-RateLimit-Limit", maxRequestsHeader);
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", bucket.resetHeader);
    if (bucket.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1e3));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        success: false,
        error: "Rate limit exceeded. Please retry shortly.",
        retryAfterSec
      });
      return;
    }
    next();
  };
}
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// server/routes/proxies/proxyUtils.ts
import { spawn } from "child_process";
import crypto from "crypto";
import fs2 from "fs";
import { createRequire } from "module";
var require2 = createRequire(import.meta.url);
function ensureExecutableFile(candidate) {
  const clean = String(candidate || "").trim();
  if (!clean) return null;
  try {
    if (!fs2.existsSync(clean)) return null;
    try {
      fs2.accessSync(clean, fs2.constants.X_OK);
    } catch {
      fs2.chmodSync(clean, 493);
    }
    return clean;
  } catch {
    return null;
  }
}
function resolveFfmpegStaticPath() {
  try {
    const installerMod = require2("@ffmpeg-installer/ffmpeg");
    const installerPath = ensureExecutableFile(installerMod?.path);
    if (installerPath) return installerPath;
  } catch {
  }
  try {
    const mod = require2("ffmpeg-static");
    const p = typeof mod === "string" ? mod : mod?.path;
    return ensureExecutableFile(p);
  } catch {
    return null;
  }
}
function resolveFfmpegBin() {
  const candidates = [
    process.env.FFMPEG_PATH,
    "/usr/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    resolveFfmpegStaticPath()
  ];
  for (const c of candidates) {
    const ok = ensureExecutableFile(c);
    if (ok) return ok;
  }
  return "ffmpeg";
}
var FFMPEG_BIN = resolveFfmpegBin();
function resolveFfprobeBinPath() {
  const siblingProbe = FFMPEG_BIN.replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");
  const candidates = [
    process.env.FFPROBE_PATH,
    "/usr/bin/ffprobe",
    "/usr/local/bin/ffprobe",
    siblingProbe !== FFMPEG_BIN ? siblingProbe : null
  ];
  for (const c of candidates) {
    const ok = ensureExecutableFile(c);
    if (ok) return ok;
  }
  return null;
}
var RESOLVED_FFPROBE_PATH = resolveFfprobeBinPath();
var HAS_FFPROBE_BIN = Boolean(RESOLVED_FFPROBE_PATH);
var FFPROBE_BIN = RESOLVED_FFPROBE_PATH || "ffprobe";
function parseFfmpegProbeStderr(stderr) {
  const text = String(stderr || "");
  let durationSec = 0;
  const durMatch = text.match(/Duration:\s*(\d{1,3}):(\d{2}):(\d{2}(?:\.\d+)?)/i);
  if (durMatch) {
    durationSec = Number.parseInt(durMatch[1], 10) * 3600 + Number.parseInt(durMatch[2], 10) * 60 + Number.parseFloat(durMatch[3]);
    if (!Number.isFinite(durationSec) || durationSec < 0) durationSec = 0;
  }
  let video;
  const audioStreams = [];
  const subtitleStreams = [];
  const streamRe = /Stream\s+#0:(\d+)(?:\[[^\]]+\])?(?:\(([^)]+)\))?(?:\[[^\]]+\])?:\s*(Video|Audio|Subtitle):\s*([^\r\n]+)/gi;
  let m;
  while ((m = streamRe.exec(text)) !== null) {
    const index = Number.parseInt(m[1], 10) || 0;
    const lang = String(m[2] || "und").toLowerCase();
    const kind = m[3].toLowerCase();
    const desc = m[4];
    const codecMatch = desc.match(/^([a-z0-9_+-]+)/i);
    const codec = String(codecMatch ? codecMatch[1] : "").toLowerCase();
    if (kind === "video" && !video && codec) {
      const dimMatch = desc.match(/,\s*(\d{2,5})x(\d{2,5})\b/);
      const profMatch = desc.match(/^[a-z0-9_+-]+\s*\(([^)]+)\)/i);
      const levelMatch = desc.match(/\blevel\s*(\d+(?:\.\d+)?)\b/i);
      const pixMatch = desc.match(/,\s*([a-z0-9_]+)(?:\([^)]*\))?,\s*\d{2,5}x\d{2,5}/i);
      const fpsMatch = desc.match(/,\s*(\d+(?:\.\d+)?)\s*fps\b/i);
      const isInterlaced = /\b(top\s*first|bottom\s*first|interlaced)\b/i.test(desc);
      const rawProfile = profMatch ? profMatch[1].trim() : "";
      const hasB = /\b(high|main)\b/i.test(rawProfile) ? 1 : 0;
      video = {
        index,
        codec,
        width: dimMatch ? Number.parseInt(dimMatch[1], 10) : 0,
        height: dimMatch ? Number.parseInt(dimMatch[2], 10) : 0,
        profile: rawProfile,
        level: levelMatch ? Math.round(Number.parseFloat(levelMatch[1]) * 10) : void 0,
        pixFmt: pixMatch ? pixMatch[1].toLowerCase() : void 0,
        fieldOrder: isInterlaced ? "tt" : "progressive",
        fps: fpsMatch ? Number.parseFloat(fpsMatch[1]) : 25,
        hasBFrames: hasB
      };
    } else if (kind === "audio" && codec) {
      const srMatch = desc.match(/(\d{4,6})\s*Hz/i);
      const explicitChMatch = desc.match(/\b(\d+)\s*channels?\b/i);
      const aProfMatch = desc.match(/^[a-z0-9_+-]+\s*\(([^)]+)\)/i);
      const channels = /\bmono\b/i.test(desc) ? 1 : /\bstereo\b/i.test(desc) ? 2 : /\bquad\b/i.test(desc) ? 4 : /\b5\.1\b/.test(desc) ? 6 : /\b7\.1\b/.test(desc) ? 8 : explicitChMatch ? Number.parseInt(explicitChMatch[1], 10) : void 0;
      audioStreams.push({
        index,
        lang,
        codec,
        profile: aProfMatch ? aProfMatch[1].trim() : void 0,
        sampleRate: srMatch ? Number.parseInt(srMatch[1], 10) : void 0,
        channels
      });
    } else if (kind === "subtitle" && codec) {
      subtitleStreams.push({ index, lang, codec });
    }
  }
  return {
    probed: Boolean(video || audioStreams.length > 0 || subtitleStreams.length > 0 || durationSec > 0),
    durationSec,
    video,
    audioStreams,
    subtitleStreams
  };
}
function probeMediaViaFfmpeg(inputPathOrUrl, opts) {
  return new Promise((resolve) => {
    const args = [
      "-hide_banner",
      ...opts?.preInputArgs || [],
      ...opts?.headersArgs || [],
      "-i",
      inputPathOrUrl
    ];
    let settled = false;
    let stderr = "";
    const proc = spawn(FFMPEG_BIN, args, {
      stdio: [opts?.stdinBuffer ? "pipe" : "ignore", "ignore", "pipe"]
    });
    const finish = (info) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(info);
    };
    const timer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
      }
      finish(parseFfmpegProbeStderr(stderr));
    }, opts?.timeoutMs || 1e4);
    proc.stderr?.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
      if (stderr.length > 24e3) stderr = stderr.slice(-24e3);
    });
    proc.on("error", () => finish({ probed: false, durationSec: 0, audioStreams: [], subtitleStreams: [] }));
    proc.on("close", () => finish(parseFfmpegProbeStderr(stderr)));
    if (opts?.stdinBuffer) {
      proc.stdin?.on("error", () => {
      });
      proc.stdin?.end(opts.stdinBuffer);
    }
  });
}
function getOrCreateRequestId(req) {
  const existing = String(req.headers["x-naim-request-id"] || "").trim();
  if (existing && existing.length <= 64) return existing;
  return crypto.randomUUID();
}
function applyProxyCorsHeaders(res, reqId) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader(
    "Access-Control-Expose-Headers",
    "Content-Length, Content-Range, Content-Type, Accept-Ranges, X-Naim-Request-Id, X-Riffan-Failure-Reason"
  );
  res.setHeader("X-Naim-Request-Id", reqId);
}
function sanitizeUrlForDiagnosticLog(rawUrl) {
  const input = String(rawUrl || "").trim();
  if (!input) {
    return { host: "unknown", path: "", protocol: "" };
  }
  try {
    const parsed = new URL(input);
    const maskedPath = parsed.pathname.replace(
      /\/(live|movie|series)\/[^/]+\/[^/]+\//i,
      "/$1/***/***/"
    );
    return {
      host: parsed.host.toLowerCase(),
      path: maskedPath.slice(0, 140),
      protocol: parsed.protocol.replace(/:$/, "")
    };
  } catch {
    return {
      host: "invalid-url",
      path: input.replace(/\/(live|movie|series)\/[^/]+\/[^/]+\//gi, "/$1/***/***/").slice(0, 120),
      protocol: ""
    };
  }
}
function classifyStreamErrorReason(err, httpStatus) {
  if (typeof httpStatus === "number" && httpStatus > 0) {
    if (httpStatus === 401) return "http_401_unauthorized";
    if (httpStatus === 403) return "http_403_blocked";
    if (httpStatus === 404) return "http_404_offline";
    if (httpStatus === 407) return "http_407_proxy_auth";
    if (httpStatus === 410) return "http_410_gone";
    if (httpStatus === 429) return "http_429_rate_limited";
    if (httpStatus === 509) return "http_509_bandwidth_limit";
    if (httpStatus >= 500) return `http_${httpStatus}_upstream`;
    if (httpStatus >= 400) return `http_${httpStatus}`;
  }
  const message = err instanceof Error ? `${err.name}: ${err.message} ${err.cause instanceof Error ? err.cause.message : String(err.cause || "")}` : String(err || "");
  const lower = message.toLowerCase();
  if (/abort|timeout|timed out|etimedout|headers_timeout|und_err_headers_timeout|und_err_connect_timeout/.test(lower)) {
    return "timeout";
  }
  if (/enotfound|eai_again|could not resolve|failed to resolve/.test(lower)) {
    return "dns_error";
  }
  if (/econnrefused|connection refused/.test(lower)) {
    return "connection_refused";
  }
  if (/econnreset|socket hang up|und_err_socket|closed/.test(lower)) {
    return "connection_reset";
  }
  if (/cert|ssl|tls|handshake|self_signed|unable_to_verify/.test(lower)) {
    return "tls_error";
  }
  if (/nosignal|offline placeholder/.test(lower)) {
    return "nosignal_placeholder";
  }
  if (/not m3u8|invalid_manifest|html/.test(lower)) {
    return "invalid_manifest_html";
  }
  return "network_error";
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
init_env();
import fs4 from "fs";
import os4 from "os";
import path3 from "path";
import { spawn as spawn4 } from "child_process";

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

// server/routes/proxies/dvbTranscoder.ts
init_logger();

// server/utils/ssrfGuard.ts
init_env();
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
var VALID_HOST_WITH_PORT_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*(?::\d{1,5})?$/i;
function getConfiguredPublicHostname() {
  const baseUrl = String(process.env.PUBLIC_BASE_URL || ENV.publicBaseUrl || "").trim();
  if (baseUrl) {
    try {
      return new URL(baseUrl).hostname.toLowerCase();
    } catch {
    }
  }
  const publicDomain = String(process.env.PUBLIC_DOMAIN || ENV.publicDomain || "").trim();
  if (publicDomain) {
    return publicDomain.toLowerCase().split(":")[0];
  }
  return "";
}
function isAllowedPublicOriginHostname(hostname, extraDomain) {
  const low = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!low || !VALID_HOST_WITH_PORT_RE.test(low)) return false;
  if (low === "localhost" || low === "127.0.0.1" || low.startsWith("192.168.")) {
    return true;
  }
  const configuredHost = getConfiguredPublicHostname();
  if (configuredHost && (low === configuredHost || low.endsWith(`.${configuredHost}`))) {
    return true;
  }
  const cleanExtra = (extraDomain || "").trim().toLowerCase().split(":")[0];
  return Boolean(cleanExtra && (low === cleanExtra || low.endsWith(`.${cleanExtra}`)));
}
function resolveSafePublicOrigin(params, fallbackDomain) {
  const configuredBaseUrl = String(process.env.PUBLIC_BASE_URL || ENV.publicBaseUrl || "").trim().replace(/\/+$/, "");
  const cleanFallbackDomain = String(fallbackDomain || ENV.publicDomain || "").trim().toLowerCase().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const rawProto = String(params.forwardedProto || params.protocol || "http").split(",")[0].trim().toLowerCase();
  const safeProto = rawProto === "https" ? "https" : "http";
  const rawHost = String(params.forwardedHost || params.hostHeader || "").split(",")[0].trim();
  const validRawHost = VALID_HOST_WITH_PORT_RE.test(rawHost) ? rawHost : "";
  const hostWithoutPort = validRawHost.split(":")[0].toLowerCase();
  const overrideOrigin = String(params.queryOrigin || "").trim();
  if (/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(overrideOrigin)) {
    try {
      const parsed = new URL(overrideOrigin);
      const matchesRequestHost = Boolean(validRawHost) && parsed.host.toLowerCase() === validRawHost.toLowerCase();
      if (isAllowedPublicOriginHostname(parsed.hostname, cleanFallbackDomain) || matchesRequestHost) {
        return overrideOrigin.replace(/\/+$/, "");
      }
    } catch {
    }
  }
  if (configuredBaseUrl && /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(configuredBaseUrl)) {
    return configuredBaseUrl;
  }
  if (validRawHost) {
    const isLocalHost = hostWithoutPort === "localhost" || hostWithoutPort === "127.0.0.1" || hostWithoutPort.startsWith("192.168.");
    if (isLocalHost) {
      if (safeProto === "https" && (hostWithoutPort === "127.0.0.1" || hostWithoutPort === "localhost") && cleanFallbackDomain && !cleanFallbackDomain.includes("localhost") && !cleanFallbackDomain.includes("127.0.0.1")) {
        return `https://${cleanFallbackDomain}`;
      }
      return `${safeProto}://${validRawHost}`;
    }
    if (cleanFallbackDomain && !isAllowedPublicOriginHostname(hostWithoutPort, cleanFallbackDomain)) {
      const fallbackProto = cleanFallbackDomain.startsWith("localhost") || cleanFallbackDomain.startsWith("127.0.0.1") ? "http" : "https";
      return `${fallbackProto}://${cleanFallbackDomain}`;
    }
    return `${safeProto}://${validRawHost}`;
  }
  if (cleanFallbackDomain) {
    const fallbackProto = cleanFallbackDomain.startsWith("localhost") || cleanFallbackDomain.startsWith("127.0.0.1") ? "http" : "https";
    return `${fallbackProto}://${cleanFallbackDomain}`;
  }
  return `http://127.0.0.1:${ENV.port}`;
}

// server/routes/proxies/dvbCodecProbe.ts
import os from "os";
import { spawn as spawn2 } from "child_process";
import { fetch as undiciFetch3 } from "undici";

// server/extractors/httpHelperParts/curlAndH2Client.ts
import { execFile } from "child_process";
import http2 from "http2";
import zlib2 from "zlib";

// server/utils/tlsFetch.ts
init_logger();
import dns2 from "dns";
import http from "http";
import https from "https";
import zlib from "zlib";
import { fetch as undiciFetch2 } from "undici";

// server/services/spainVpnGatewayService.ts
init_env();
init_logger();
import net2 from "node:net";
import {
  ProxyAgent,
  Socks5ProxyAgent,
  fetch as undiciFetch
} from "undici";

// server/services/urbanVpnService.ts
init_env();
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
  /^90\.163\.85\.113$/i
];
var BYPASS_PROXY_HOST_PATTERNS = [
  /(?:^|\.)themoviedb\.org$/i,
  /(?:^|\.)tmdb\.org$/i,
  /(?:^|\.)googleapis\.com$/i,
  /(?:^|\.)firebaseio\.com$/i,
  /(?:^|\.)google\.com$/i,
  /(?:^|\.)sharkpro\.ink$/i,
  /(?:^|\.)vod4k\.cc$/i,
  /(?:^|\.)octopustv\.xyz$/i,
  /(?:^|\.)ultra-vip\.net$/i,
  /(?:^|\.)sult-vo\.(?:xyz|com)$/i,
  /(?:^|\.)24tv\.tn$/i,
  /(?:^|\.)fotmob\.com$/i,
  /(?:^|\.)espn\.com$/i,
  /(?:^|\.)thesportsdb\.com$/i,
  /^43\.250\.127\.99$/i,
  /^185\.217\.39\.251$/i,
  /^103\.163\.132\.49$/i,
  /^159\.253\.120\.144$/i,
  /^85\.137\.57\.242$/i,
  /^192\.142\.30\.82$/i
];
var IPTV_AND_FOOTBALL_BYPASS_PATH_RE = /\/(?:player_api\.php|xmltv\.php|get\.php)\b|^\/(?:live|movie|series|hlsr|hls|play)\//i;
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
  if (BYPASS_PROXY_HOST_PATTERNS.some((rx) => rx.test(host)) || CHINA_BYPASS_PROXY_PATTERNS.some((rx) => rx.test(host)) || IPTV_AND_FOOTBALL_BYPASS_PATH_RE.test(parsed.pathname) || /\/gslb\/(?:dsdq|zbdq)|\/live\/bfgd\//i.test(parsed.pathname)) {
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
var DIRECT_IPV4_HTTPS_HOSTS = new LruTtlCache(400, 6 * 60 * 60 * 1e3);
var PROACTIVE_DIRECT_IPV4_PATTERNS = [
  /(\.|^)sharkpro\.ink$/i,
  /(\.|^)vod4k\.cc$/i,
  /(\.|^)octopustv\.xyz$/i,
  /(\.|^)ultra-vip\.net$/i,
  /(\.|^)sult-vo\.(?:xyz|com)$/i,
  /(\.|^)24tv\.tn$/i,
  /^43\.250\.127\.99$/i,
  /^185\.217\.39\.251$/i,
  /^103\.163\.132\.49$/i,
  /^192\.142\.30\.82$/i,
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
        agent: isHttps ? options.rejectUnauthorized === false ? tlsRelaxedAgent : void 0 : plainHttpAgent,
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
  const allowFallback = init.allowTlsFallback !== false && (parsed.protocol === "https:" || parsed.protocol === "http:") && !STRICT_TLS_ONLY_HOSTS.some((rx) => rx.test(parsed.hostname));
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
      rejectUnauthorized: parsed.protocol === "https:" ? !shouldRelaxStreamingTls(parsed.hostname) : void 0
    });
  }
  try {
    return await fetch(parsed.toString(), { ...init, signal });
  } catch (err) {
    if (init.signal?.aborted) {
      throw err;
    }
    if (allowFallback && (parsed.protocol === "http:" || shouldRelaxStreamingTls(parsed.hostname) || isTlsCertificateError(err) || isUndiciTimeoutOrConnectError(err))) {
      DIRECT_IPV4_HTTPS_HOSTS.set(parsed.hostname.toLowerCase().replace(/\.$/, ""), true);
      logger.debug({ host: parsed.hostname, protocol: parsed.protocol }, "streaming_tls_relaxed_fallback");
      const fallbackSignal = init.signal ?? AbortSignal.timeout(timeoutMs);
      return relaxedHttpsRequest(parsed, {
        method: init.method || "GET",
        headers: normalizeHeaders(),
        body: typeof init.body === "string" || Buffer.isBuffer(init.body) ? init.body : void 0,
        timeoutMs,
        signal: fallbackSignal,
        rejectUnauthorized: parsed.protocol === "https:" ? false : void 0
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
  return `${originPrefix}/api/hls-proxy/stream.m3u8?url=${encodeURIComponent(rawM3u8Url)}&referer=${encodeURIComponent(referer)}${needsAac ? "&aac=1" : ""}${originPrefix ? "&abs=1" : ""}`;
}
function buildTsProxyUrl(rawMediaUrl, referer, transcodeAudio = false, originPrefix = "") {
  const isMp4Segment = /\.(m4s|mp4|cmfv|cmfa)(\?|$)/i.test(rawMediaUrl) || /\/segs\/[^/]+\/init\./i.test(rawMediaUrl);
  const ext = isMp4Segment ? "segment.m4s" : "segment.ts";
  const needsAac = !isMp4Segment && (transcodeAudio || isDvbHeadendStream(rawMediaUrl));
  return `${originPrefix}/api/ts-proxy/${ext}?url=${encodeURIComponent(rawMediaUrl)}&referer=${encodeURIComponent(referer)}${needsAac ? "&aac=1" : ""}`;
}
var tlsFallbackHostsCache = new LruTtlCache(500, 6 * 60 * 60 * 1e3);
function shouldBypassNodeFetch(urlStr) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    if (tlsFallbackHostsCache.has(host)) return true;
    if (host.endsWith(".ibra.lat") || host === "ibra.lat" || /(?:^|\.)(movidy\.(?:work|pw|tv|ws)|nupload\.[a-z]+|gnulahd\.(?:nu|click|bid|com)|serieskao\.top|embed69\.org|byse[a-z]*\.[a-z]+|vidaraa?\.[a-z]+|vidhide[a-z]*\.[a-z]+|smoothpre\.[a-z]+|earnvids\.[a-z]+|streamwish\.[a-z]+|hglink\.[a-z]+|filelions\.[a-z]+)$/i.test(
      host
    )) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
function markHostNeedsCurlFallback(urlStr) {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== "https:") return;
    const host = u.hostname.toLowerCase();
    if (host) tlsFallbackHostsCache.set(host, true);
  } catch {
  }
}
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
      String(Math.min(3, Math.max(2, maxTimeSec))),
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
  const spainProxy = getSpainProxyUrlForTarget(targetUrl);
  if (!spainProxy) {
    try {
      const h2 = await h2GetRaw(targetUrl, headers, maxTimeSec);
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
      String(Math.min(3, Math.max(2, maxTimeSec))),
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
    const path11 = u.pathname.toLowerCase();
    if (host === "ajax.googleapis.com") {
      return /^\/ajax\/libs\/(jquery|hls\.js|video\.js|plyr)\//i.test(path11);
    }
    if (host === "cdnjs.cloudflare.com") {
      return /^\/ajax\/libs\/(jquery|hls\.js|video\.js|plyr|font-awesome|clappr|shaka-player|dashjs)\//i.test(
        path11
      );
    }
    if (host === "cdn.jsdelivr.net" || host === "unpkg.com") {
      return /\/(jquery|hls\.js|video\.js|plyr|clappr|artplayer|shaka-player|dashjs)(?:@|\/)/i.test(
        path11
      );
    }
    if (host === "code.jquery.com") {
      return /^\/jquery-/i.test(path11);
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
init_logger();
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
function mapFfmpegProbeToDvbInfo(parsed) {
  if (!parsed.probed || !parsed.video || !parsed.video.codec) return null;
  const aStream = parsed.audioStreams[0];
  return {
    videoCodec: parsed.video.codec,
    videoProfile: parsed.video.profile || "",
    videoLevel: parsed.video.level || 0,
    hasBFrames: parsed.video.hasBFrames || 0,
    hasZeroAvgFrameRate: false,
    pixFmt: parsed.video.pixFmt || "yuv420p",
    fieldOrder: parsed.video.fieldOrder || "progressive",
    width: parsed.video.width,
    height: parsed.video.height,
    fps: parsed.video.fps || 25,
    audioCodec: aStream?.codec || "",
    audioProfile: aStream?.profile || "",
    hasAudio: Boolean(aStream),
    ...aStream ? {
      audioSampleRate: aStream.sampleRate || 0,
      audioChannels: aStream.channels || 0,
      audioStreamIndex: 0
    } : {}
  };
}
async function probeDvbStreamFromBuffer(preamble, cacheKeyUrl = "") {
  if (cacheKeyUrl) {
    const cached = probedStreamCache.get(cacheKeyUrl);
    if (cached) return cached;
  }
  if (!preamble || preamble.length < 188) return null;
  if (!HAS_FFPROBE_BIN) {
    const parsed = await probeMediaViaFfmpeg("pipe:0", {
      preInputArgs: ["-f", "mpegts", "-analyzeduration", "1200000", "-probesize", String(preamble.length)],
      stdinBuffer: preamble,
      timeoutMs: 1600
    });
    const info = mapFfmpegProbeToDvbInfo(parsed);
    const incompleteAudioProbe = Boolean(
      info?.hasAudio && ((info.audioSampleRate ?? 0) <= 0 || (info.audioChannels ?? 0) <= 0)
    );
    if (info && cacheKeyUrl && !incompleteAudioProbe) {
      probedStreamCache.set(cacheKeyUrl, info);
    }
    return info;
  }
  return await new Promise((resolve) => {
    let settled = false;
    const stdoutChunks = [];
    const proc = spawn2(FFPROBE_BIN, [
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
      if (proc.pid) os.setPriority(proc.pid, 15);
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
  const baseHeadersArgs = [
    ...isXtreamLive ? [] : getSpainFfmpegHttpProxyArgs(cleanUpstream),
    "-user_agent",
    isXtreamLive ? "IPTVSmartersPlayer" : TDT_DVB_UA
  ];
  if (referer && /^https?:\/\//i.test(referer)) {
    baseHeadersArgs.push("-headers", `Referer: ${referer}\r
`);
  }
  baseHeadersArgs.push(
    "-rw_timeout",
    "1800000",
    "-analyzeduration",
    "550000",
    "-probesize",
    "350000"
  );
  if (!HAS_FFPROBE_BIN) {
    const parsed = await probeMediaViaFfmpeg(cleanUpstream, {
      headersArgs: baseHeadersArgs,
      timeoutMs: 1900
    });
    const info = mapFfmpegProbeToDvbInfo(parsed);
    if (info) {
      probedStreamCache.set(cleanUpstream, info);
    }
    return info;
  }
  const probeArgs = [
    "-v",
    "error",
    ...baseHeadersArgs,
    "-show_streams",
    "-of",
    "json",
    cleanUpstream
  ];
  return await new Promise((resolve) => {
    let settled = false;
    const stdoutChunks = [];
    let stderrStr = "";
    const proc = spawn2(FFPROBE_BIN, probeArgs);
    try {
      if (proc.pid) os.setPriority(proc.pid, 15);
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
    if (!isXtreamLive) {
      ffArgs.push(...getSpainFfmpegHttpProxyArgs(cleanUpstream));
    }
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
    const useUltraFastLive = isFastProfile || isXtreamLive;
    codecArgs = [
      "-vf",
      vfParts.join(","),
      "-c:v",
      "libx264",
      "-preset",
      useUltraFastLive ? "ultrafast" : "veryfast",
      ...useUltraFastLive ? ["-tune", "zerolatency"] : [],
      "-profile:v",
      "main",
      "-level:v",
      "4.0",
      "-pix_fmt",
      "yuv420p",
      "-bf",
      "0",
      "-crf",
      useUltraFastLive ? "21" : "18",
      "-maxrate",
      isFastProfile ? "3800k" : "5000k",
      "-bufsize",
      isFastProfile ? "7600k" : "10000k",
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
    ...isPipeInput ? [...isXtreamLive ? ["-re"] : [], "-f", "mpegts"] : [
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
    "delete_segments+independent_segments+omit_endlist+temp_file+split_by_time",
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
  const startedAt = Date.now();
  const connectTimer = setTimeout(() => {
    try {
      ac.abort();
    } catch {
    }
  }, 5500);
  try {
    const dispatcher = isXtreamLive ? void 0 : getSpainProxyDispatcherForTarget(cleanUpstream);
    let resp = null;
    try {
      const primary = await undiciFetch3(cleanUpstream, {
        method: "GET",
        headers,
        dispatcher,
        signal: ac.signal
      });
      resp = {
        ok: primary.ok,
        status: primary.status,
        body: primary.body
      };
    } catch (primaryErr) {
      if (ac.signal.aborted || dispatcher) {
        throw primaryErr;
      }
      const fallback = await streamingFetch(cleanUpstream, {
        method: "GET",
        headers,
        signal: ac.signal,
        timeoutMs: 5500
      });
      resp = {
        ok: fallback.ok,
        status: fallback.status,
        body: fallback.body
      };
    }
    if (!resp || !resp.ok || !resp.body) {
      clearTimeout(connectTimer);
      const httpStatus = resp?.status ?? 0;
      const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
      logger.warn(
        {
          host: target.host,
          path: target.path,
          httpStatus,
          reason: classifyStreamErrorReason(null, httpStatus),
          elapsedMs: Date.now() - startedAt,
          isXtreamLive
        },
        "dvb_mpegts_open_failed"
      );
      if (httpStatus === 401 || httpStatus === 403 || httpStatus === 404 || httpStatus === 429 || httpStatus >= 500) {
        onError?.(`HTTP ${httpStatus}`);
      }
      try {
        await resp?.body?.cancel?.();
      } catch {
      }
      return null;
    }
    clearTimeout(connectTimer);
    const reader = resp.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    const targetPreamble = cachedProbe ? 48e3 : 524288;
    const preambleDeadline = Date.now() + (cachedProbe ? 1800 : 2800);
    const readUntil = async (byteGoal) => {
      while (totalBytes < byteGoal && Date.now() < preambleDeadline) {
        let readTimer = null;
        const remainingMs = Math.max(250, preambleDeadline - Date.now());
        const readTimeout = new Promise((resolve) => {
          readTimer = setTimeout(() => resolve({ done: true, value: void 0 }), Math.min(2500, remainingMs));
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
      await readUntil(totalBytes + 384e3);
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
    const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
    logger.warn(
      {
        host: target.host,
        path: target.path,
        reason: classifyStreamErrorReason(err),
        elapsedMs: Date.now() - startedAt,
        isXtreamLive
      },
      "dvb_mpegts_open_failed"
    );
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
import os3 from "os";
import { spawn as spawn3 } from "child_process";
init_runtimeMetricsCollector();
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
        const ff = spawn3(FFMPEG_BIN, [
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
          if (ff.pid) os3.setPriority(ff.pid, 10);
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
import crypto2 from "crypto";
import fs3 from "fs";
import path2 from "path";
init_logger();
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
  const hash = crypto2.createHash("sha1").update(`${cleanUpstream}|${profile}`).digest("hex").slice(0, 14);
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
function markDvbUpstreamDown(rawUrl, reason, ttlMs = 3e4) {
  const key = getDvbCooldownKey(rawUrl);
  const effectiveTtl = isXtreamLiveStreamUrl(rawUrl) ? Math.min(ttlMs, 12e3) : Math.min(ttlMs, 3e4);
  dvbHostDownCache.set(key, { until: Date.now() + effectiveTtl, reason });
  dvbHostUpCache.delete(key);
}
async function probeDvbUpstreamReachable(cleanUpstream, referer, timeoutMs = 3400) {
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
  const startedAt = Date.now();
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
      const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
      const reason = classifyStreamErrorReason(null, resp.status);
      logger.warn(
        {
          host: target.host,
          path: target.path,
          httpStatus: resp.status,
          reason,
          elapsedMs: Date.now() - startedAt
        },
        "dvb_upstream_probe_failed"
      );
      markDvbUpstreamDown(cleanUpstream, `HTTP ${resp.status}`, 2e4);
      return false;
    }
    return true;
  } catch (err) {
    const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
    const reason = classifyStreamErrorReason(err);
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(
      {
        host: target.host,
        path: target.path,
        reason,
        elapsedMs: Date.now() - startedAt
      },
      "dvb_upstream_probe_failed"
    );
    markDvbUpstreamDown(cleanUpstream, msg, reason === "timeout" ? 18e3 : 25e3);
    return false;
  }
}
function rewriteLiveDvbPlaylistFromDisk(sessionKey, sessionDir, publicOrigin = "") {
  const playlistPath = path2.join(sessionDir, "index.m3u8");
  if (!fs3.existsSync(playlistPath)) return null;
  try {
    const raw = fs3.readFileSync(playlistPath, "utf8");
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

// server/routes/proxies/dvbTranscoder.ts
init_runtimeMetricsCollector();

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
  if (fs4.existsSync(DVB_LIVE_ROOT)) {
    fs4.rmSync(DVB_LIVE_ROOT, { recursive: true, force: true });
  }
} catch {
}
var MAX_LIVE_DVB_SESSIONS = 3;
var DVB_SESSION_IDLE_MS = 2e4;
var liveDvbSessions = /* @__PURE__ */ new Map();
var inflightDvbSessionStarts = /* @__PURE__ */ new Map();
var dvbSessionUpstreamMeta = new LruTtlCache(200, 24 * 60 * 60 * 1e3);
function hasActiveDvbSessionForAccount(rawUpstreamUrl) {
  const cleanUpstream = normalizeDvbUpstream(rawUpstreamUrl);
  if (!isXtreamLiveStreamUrl(cleanUpstream)) return false;
  const targetSlotKey = getXtreamSlotKey(cleanUpstream);
  for (const sess of liveDvbSessions.values()) {
    if (!sess.dead && getXtreamSlotKey(sess.upstreamUrl) === targetSlotKey) {
      return true;
    }
  }
  return false;
}
function hasActiveDvbSessionForProviderHost(baseUrl) {
  const targetHost = getDvbHostKey(baseUrl);
  if (!targetHost) return false;
  const now = Date.now();
  for (const sess of liveDvbSessions.values()) {
    if (!sess.dead && now - sess.lastAccessAt < DVB_SESSION_IDLE_MS + 1e4 && getDvbHostKey(sess.upstreamUrl) === targetHost) {
      return true;
    }
  }
  return false;
}
function getActiveDvbSessionPath(rawUpstreamUrl, profile = "hd", touchSession = false) {
  const sessionKey = buildDvbSessionKey(rawUpstreamUrl, profile);
  const existing = liveDvbSessions.get(sessionKey);
  if (!existing || existing.dead) return null;
  const plFile = path3.join(existing.dir, "index.m3u8");
  if (!fs4.existsSync(plFile)) return null;
  try {
    const st = fs4.statSync(plFile);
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
  void fs4.promises.rm(sess.dir, { recursive: true, force: true }).catch(() => {
  });
}
function destroyAllLiveDvbSessions() {
  const keys = Array.from(liveDvbSessions.keys());
  for (const key of keys) {
    destroyLiveDvbSession(key);
  }
  return keys.length;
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
        const plFile = path3.join(sess.dir, "index.m3u8");
        const st = fs4.statSync(plFile);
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
    const plFile = path3.join(existing.dir, "index.m3u8");
    let fresh = false;
    if (ok && fs4.existsSync(plFile)) {
      try {
        const st = fs4.statSync(plFile);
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
    const targetSlotKey = getXtreamSlotKey(cleanUpstream);
    let evicted = false;
    for (const [k, s] of liveDvbSessions.entries()) {
      if (k !== sessionKey && getXtreamSlotKey(s.upstreamUrl) === targetSlotKey) {
        destroyLiveDvbSession(k);
        evicted = true;
      }
    }
    if (evicted) {
      await new Promise((r) => setTimeout(r, 90));
    }
  } else if (isM3u8Input && !probe) {
    const reachable = await probeDvbUpstreamReachable(cleanUpstream, referer, 3200);
    if (!reachable) {
      return null;
    }
  }
  while (liveDvbSessions.size >= MAX_LIVE_DVB_SESSIONS) {
    let oldestKey = "";
    let oldestAccess = Infinity;
    for (const [k, s] of liveDvbSessions.entries()) {
      if (s.lastAccessAt < oldestAccess) {
        oldestAccess = s.lastAccessAt;
        oldestKey = k;
      }
    }
    if (!oldestKey) break;
    destroyLiveDvbSession(oldestKey);
  }
  const sessionDir = path3.join(DVB_LIVE_ROOT, sessionKey);
  try {
    await fs4.promises.rm(sessionDir, { recursive: true, force: true });
    await fs4.promises.mkdir(sessionDir, { recursive: true });
  } catch {
    return null;
  }
  const playlistPath = path3.join(sessionDir, "index.m3u8");
  const segmentPattern = path3.join(sessionDir, "seg_%05d.ts");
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
  const proc = spawn4(FFMPEG_BIN, ffArgs);
  try {
    if (proc.pid) os4.setPriority(proc.pid, 10);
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
        const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
        markDvbUpstreamDown(cleanUpstream, stderrTail.slice(0, 120), 25e3);
        logger.warn(
          {
            key: sessionKey,
            host: target.host,
            path: target.path,
            code,
            stderrTail: stderrTail.slice(-240)
          },
          "dvb_upstream_unreachable"
        );
      } else if (hadAudioInitFailure && attempt === 0 && !optionsOverride.disableAudio) {
        logger.info({ key: sessionKey, code }, "dvb_ffmpeg_audio_header_retry");
      } else {
        const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
        logger.warn(
          {
            key: sessionKey,
            host: target.host,
            path: target.path,
            code,
            stderrTail: stderrTail.slice(-240)
          },
          "dvb_ffmpeg_exited_early"
        );
      }
    }
    session.dead = true;
  });
  proc.on("error", (err) => {
    logger.warn({ key: sessionKey, err: err?.message }, "dvb_ffmpeg_spawn_error");
    session.dead = true;
  });
  session.readyPromise = new Promise((resolve) => {
    const deadline = Date.now() + 11500;
    let inTick = false;
    const poll = setInterval(async () => {
      if (session.dead) {
        clearInterval(poll);
        resolve(false);
        return;
      }
      if (Date.now() > deadline) {
        clearInterval(poll);
        const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
        logger.warn(
          {
            key: sessionKey,
            host: target.host,
            path: target.path,
            elapsedMs: Date.now() - session.startedAt,
            reason: "ffmpeg_startup_timeout",
            stderrTail: stderrTail.slice(-240)
          },
          "dvb_session_start_failed"
        );
        destroyLiveDvbSession(sessionKey);
        resolve(false);
        return;
      }
      if (inTick) return;
      inTick = true;
      try {
        const content = await fs4.promises.readFile(playlistPath, "utf8");
        const segMatches = content.match(/seg_\d+\.ts/g);
        if (segMatches && segMatches.length >= 1) {
          const firstSegPath = path3.join(sessionDir, segMatches[0]);
          const st = await fs4.promises.stat(firstSegPath);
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
  const filePath = path3.join(sess.dir, filename);
  let fileStat = await fs4.promises.stat(filePath).catch(() => null);
  if (!fileStat && filename === "index.m3u8") {
    await sess.readyPromise.catch(() => false);
    fileStat = await fs4.promises.stat(filePath).catch(() => null);
  }
  if (!fileStat) {
    res.status(404).send("Segment not ready");
    return;
  }
  applyProxyCorsHeaders(res, reqId);
  if (filename.endsWith(".m3u8")) {
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    if (req.query.abs === "1") {
      const origin = resolveSafePublicOrigin(
        {
          queryOrigin: String(req.query.origin || ""),
          forwardedProto: String(req.headers["x-forwarded-proto"] || ""),
          forwardedHost: String(req.headers["x-forwarded-host"] || ""),
          hostHeader: String(req.get("host") || ""),
          protocol: req.protocol
        },
        ENV.publicDomain || void 0
      );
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
    res.setHeader("Cache-Control", "public, max-age=15");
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

// server/routes/proxies/hlsProxyHandler.ts
init_logger();

// server/services/vestHelpers/vestTypesAndUtils.ts
import { execFile as execFile2 } from "child_process";
function curlPlainGetText(targetUrl, maxTimeSec = 9) {
  return new Promise((resolve, reject) => {
    execFile2(
      "curl",
      ["-sS", "-L", "--compressed", "--max-time", String(maxTimeSec), targetUrl],
      { maxBuffer: 15 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err && !stdout) {
          return reject(new Error(stderr || err.message));
        }
        resolve(String(stdout || ""));
      }
    );
  });
}

// server/services/vestHelpers/vestSeedsAndRegistry.ts
var vestCatalogRegistry = /* @__PURE__ */ new Map();
var INITIAL_VEST_SEEDS = [
  {
    key: "vdXAbbyiZgaslQlAZ9Z6H",
    websiteParam: "vdXAbbyiZgaslQlAZ9Z6H-One-Piece",
    mediaType: "tv",
    tmdbId: 37854,
    title: "One Piece",
    originalTitle: "One Piece",
    year: "1999",
    rating: "8.9",
    overview: "Monkey D. Luffy se lanza a la mar para encontrar el tesoro legendario One Piece y convertirse en el Rey de los Piratas. Disponible en Doblaje Espa\xF1ol y Sub Espa\xF1ol (720p HLS + subt\xEDtulos multiidioma).",
    poster: "https://img.321moviesfree.com/cover/20260519/1779176008983_b032a8f6de28e5a88036819840a8da11uiIB9ctqZFbfRXXimtpmZb5dusi.webp",
    backdrop: "https://image.tmdb.org/t/p/w1280/2rmK7mnchw9Xr3XdiTFSxTTLXqv.jpg",
    vestUrl: "https://ww20.321moviesfree.com/es/detail/drama/vdXAbbyiZgaslQlAZ9Z6H-One-Piece/1/",
    mirrorUrls: [
      "https://ww20.321moviesfree.com/es/detail/drama/vdXAbbyiZgaslQlAZ9Z6H-One-Piece/1/",
      "https://es.cuevana4br.com/es/detail/drama/vdXAbbyiZgaslQlAZ9Z6H-One-Piece/1/",
      "https://flixlat.com/es/detail/drama/vdXAbbyiZgaslQlAZ9Z6H-One-Piece/1/",
      "https://ver.123pelicula.com/es/detail/drama/vdXAbbyiZgaslQlAZ9Z6H-One-Piece/1/"
    ],
    languages: ["Castellano", "VOSE"],
    episodeCount: 1188,
    discoveredAt: Date.now()
  },
  {
    key: "MdpUkP2oMneAfFppRBkY4",
    websiteParam: "MdpUkP2oMneAfFppRBkY4-One-Piece",
    mediaType: "tv",
    tmdbId: 37854,
    title: "One Piece (Doblaje Espa\xF1ol)",
    originalTitle: "One Piece",
    year: "1999",
    rating: "8.9",
    overview: "One Piece en Doblaje Espa\xF1ol completo (1.180 episodios en streaming HLS directo 720p/540p sin anuncios en 321moviesfree, Cuevana4br, FlixLat y 123pelicula).",
    poster: "https://img.321moviesfree.com/cover/20260518/1779082523894_b032a8f6de28e5a88036819840a8da11ONE%20PIECE.webp",
    backdrop: "https://image.tmdb.org/t/p/w1280/2rmK7mnchw9Xr3XdiTFSxTTLXqv.jpg",
    vestUrl: "https://ww20.321moviesfree.com/es/detail/drama/MdpUkP2oMneAfFppRBkY4-One-Piece/1/",
    mirrorUrls: [
      "https://ww20.321moviesfree.com/es/detail/drama/MdpUkP2oMneAfFppRBkY4-One-Piece/1/",
      "https://es.cuevana4br.com/es/detail/drama/MdpUkP2oMneAfFppRBkY4-One-Piece/1/",
      "https://flixlat.com/es/detail/drama/MdpUkP2oMneAfFppRBkY4-One-Piece/1/",
      "https://ver.123pelicula.com/es/detail/drama/MdpUkP2oMneAfFppRBkY4-One-Piece/1/"
    ],
    languages: ["Castellano"],
    episodeCount: 1180,
    discoveredAt: Date.now()
  },
  // Jujutsu Kaisen (TMDB 95479) — Temporadas 1, 2 y 3 (DramasFree / 321Movies)
  {
    key: "gCt2oc0DFw51NrR5EAVrx",
    websiteParam: "gCt2oc0DFw51NrR5EAVrx-Jujutsu-Kaisen",
    mediaType: "tv",
    tmdbId: 95479,
    seasonNumber: 1,
    title: "Jujutsu Kaisen \xB7 Temporada 1",
    originalTitle: "Jujutsu Kaisen",
    year: "2020",
    rating: "8.6",
    overview: "Yuji Itadori se adentra en el mundo de los hechiceros jujutsu tras ingerir un dedo maldito de Ryomen Sukuna. Temporada 1 completa en Doblaje Espa\xF1ol y VOSE.",
    poster: "https://img.dramasfree.com/cover/20260518/1779098925895_cb5aae9815e76914bbe111173fb547d0Jujutsu%20Kaisen.webp",
    backdrop: "https://image.tmdb.org/t/p/w1280/flgn0jXbg8GIe2qaWfd70A0uzfp.jpg",
    vestUrl: "https://www3.dramasfree.com/es/detail/drama/gCt2oc0DFw51NrR5EAVrx-Jujutsu-Kaisen/1/",
    mirrorUrls: [
      "https://www3.dramasfree.com/es/detail/drama/gCt2oc0DFw51NrR5EAVrx-Jujutsu-Kaisen/1/",
      "https://ww20.321moviesfree.com/es/detail/drama/gCt2oc0DFw51NrR5EAVrx-Jujutsu-Kaisen/1/"
    ],
    languages: ["Castellano", "VOSE"],
    episodeCount: 24,
    discoveredAt: Date.now()
  },
  {
    key: "3r6P9qNezGIHi5KaUglFH",
    websiteParam: "3r6P9qNezGIHi5KaUglFH-Jujutsu-Kaisen-Season-2",
    mediaType: "tv",
    tmdbId: 95479,
    seasonNumber: 2,
    title: "Jujutsu Kaisen \xB7 Temporada 2 (Shibuya)",
    originalTitle: "Jujutsu Kaisen Season 2",
    year: "2023",
    rating: "8.8",
    overview: "El pasado de Satoru Gojo y Geto seguido del Incidente de Shibuya. Temporada 2 completa en Doblaje Espa\xF1ol y Sub Espa\xF1ol.",
    poster: "https://img.dramasfree.com/cover/20260518/1779099350450_23a174129837f4db7af067e2a948910cJujutsu%20Kaisen%20Season%202.png",
    backdrop: "https://image.tmdb.org/t/p/w1280/flgn0jXbg8GIe2qaWfd70A0uzfp.jpg",
    vestUrl: "https://www3.dramasfree.com/es/detail/drama/3r6P9qNezGIHi5KaUglFH-Jujutsu-Kaisen-Season-2/1/",
    mirrorUrls: [
      "https://www3.dramasfree.com/es/detail/drama/3r6P9qNezGIHi5KaUglFH-Jujutsu-Kaisen-Season-2/1/",
      "https://ww20.321moviesfree.com/es/detail/drama/3r6P9qNezGIHi5KaUglFH-Jujutsu-Kaisen-Season-2/1/"
    ],
    languages: ["Castellano", "VOSE"],
    episodeCount: 23,
    discoveredAt: Date.now()
  },
  {
    key: "48BzZjCCHYX5ZQvFviD9V",
    websiteParam: "48BzZjCCHYX5ZQvFviD9V-Jujutsu-Kaisen-Season-3",
    mediaType: "tv",
    tmdbId: 95479,
    seasonNumber: 3,
    title: "Jujutsu Kaisen \xB7 Temporada 3 (Culling Game)",
    originalTitle: "Jujutsu Kaisen Season 3",
    year: "2026",
    rating: "9.0",
    overview: "El Juego del Sacrificio comienza tras el Incidente de Shibuya. Temporada 3 completa (12 episodios) en Doblaje Espa\xF1ol y Sub Espa\xF1ol HD.",
    poster: "https://img.dramasfree.com/cover/20251230/1767080544319_4eb5f2c10b0df3bd35bca2f45b23390c5TmWcu2Gs0uhyCQXle3cCvgrbIA.webp",
    backdrop: "https://image.tmdb.org/t/p/w1280/flgn0jXbg8GIe2qaWfd70A0uzfp.jpg",
    vestUrl: "https://www3.dramasfree.com/es/detail/drama/48BzZjCCHYX5ZQvFviD9V-Jujutsu-Kaisen-Season-3/1/",
    mirrorUrls: [
      "https://www3.dramasfree.com/es/detail/drama/48BzZjCCHYX5ZQvFviD9V-Jujutsu-Kaisen-Season-3/1/",
      "https://ww20.321moviesfree.com/es/detail/drama/48BzZjCCHYX5ZQvFviD9V-Jujutsu-Kaisen-Season-3/1/"
    ],
    languages: ["Castellano", "VOSE"],
    episodeCount: 12,
    discoveredAt: Date.now()
  },
  // From (TMDB 124364) — Temporadas 1, 2, 3 y 4 (321MoviesFree / DramasFree)
  {
    key: "v3HBgSbGMGBfDZO6EzXza",
    websiteParam: "v3HBgSbGMGBfDZO6EzXza-From",
    mediaType: "tv",
    tmdbId: 124364,
    seasonNumber: 1,
    title: "From \xB7 Temporada 1",
    originalTitle: "From",
    year: "2022",
    rating: "8.2",
    overview: "Un pueblo de pesadilla en Am\xE9rica atrapa a todo el que entra mientras criaturas nocturnas acechan en el bosque.",
    poster: "https://image.tmdb.org/t/p/w500/7pHMZ6EsZfs2qZu0Lv2UGtTo5MU.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/m7eiSGHFzr584zFmetGqkqaU6BN.jpg",
    vestUrl: "https://ww20.321moviesfree.com/es/detail/drama/v3HBgSbGMGBfDZO6EzXza-From/1/",
    mirrorUrls: [
      "https://ww20.321moviesfree.com/es/detail/drama/v3HBgSbGMGBfDZO6EzXza-From/1/",
      "https://www3.dramasfree.com/es/detail/drama/v3HBgSbGMGBfDZO6EzXza-From/1/"
    ],
    languages: ["Castellano", "VOSE"],
    episodeCount: 10,
    discoveredAt: Date.now()
  },
  {
    key: "5D00Ra6GMcEITfE8DfE2d",
    websiteParam: "5D00Ra6GMcEITfE8DfE2d-From-Season-2",
    mediaType: "tv",
    tmdbId: 124364,
    seasonNumber: 2,
    title: "From \xB7 Temporada 2",
    originalTitle: "From Season 2",
    year: "2023",
    rating: "8.2",
    overview: "Nuevas verdades ocultas salen a la luz en el pueblo mientras el terror escala.",
    poster: "https://image.tmdb.org/t/p/w500/7pHMZ6EsZfs2qZu0Lv2UGtTo5MU.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/m7eiSGHFzr584zFmetGqkqaU6BN.jpg",
    vestUrl: "https://ww20.321moviesfree.com/es/detail/drama/5D00Ra6GMcEITfE8DfE2d-From-Season-2/1/",
    mirrorUrls: [
      "https://ww20.321moviesfree.com/es/detail/drama/5D00Ra6GMcEITfE8DfE2d-From-Season-2/1/"
    ],
    languages: ["Castellano", "VOSE"],
    episodeCount: 10,
    discoveredAt: Date.now()
  },
  {
    key: "wsUcgDlN09vM0f3AUIoJD",
    websiteParam: "wsUcgDlN09vM0f3AUIoJD-From-Season-3",
    mediaType: "tv",
    tmdbId: 124364,
    seasonNumber: 3,
    title: "From \xB7 Temporada 3",
    originalTitle: "From Season 3",
    year: "2024",
    rating: "8.3",
    overview: "La lucha por escapar se vuelve m\xE1s desesperada que nunca.",
    poster: "https://image.tmdb.org/t/p/w500/7pHMZ6EsZfs2qZu0Lv2UGtTo5MU.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/m7eiSGHFzr584zFmetGqkqaU6BN.jpg",
    vestUrl: "https://ww20.321moviesfree.com/es/detail/drama/wsUcgDlN09vM0f3AUIoJD-From-Season-3/1/",
    mirrorUrls: [
      "https://ww20.321moviesfree.com/es/detail/drama/wsUcgDlN09vM0f3AUIoJD-From-Season-3/1/"
    ],
    languages: ["Castellano", "VOSE"],
    episodeCount: 10,
    discoveredAt: Date.now()
  },
  {
    key: "8JsoLCi6DNWXexKol4WnR",
    websiteParam: "8JsoLCi6DNWXexKol4WnR-From-Season-4",
    mediaType: "tv",
    tmdbId: 124364,
    seasonNumber: 4,
    title: "From \xB7 Temporada 4 (Espa\xF1ol)",
    originalTitle: "From Season 4",
    year: "2026",
    rating: "8.4",
    overview: "Nueva Temporada 4 completa (10 episodios) en Doblaje Espa\xF1ol y Sub Espa\xF1ol HD con subt\xEDtulos sincronizados.",
    poster: "https://img.321moviesfree.com/cover/20260518/1779099655641_9b678d1469ec7cc0b2e3a72dff432890From%20Season%204.webp",
    backdrop: "https://img.321moviesfree.com/cover/20260518/1779099661401_5580672950692c6fda24472c9a072868From%20Season%204.webp",
    vestUrl: "https://ww20.321moviesfree.com/es/detail/drama/8JsoLCi6DNWXexKol4WnR-From-Season-4/1/",
    mirrorUrls: [
      "https://ww20.321moviesfree.com/es/detail/drama/8JsoLCi6DNWXexKol4WnR-From-Season-4/1/",
      "https://ww20.321moviesfree.com/es/detail/drama/MKkK0ZMtYN54vJuysYznp-From-Season-4/1/",
      "https://www3.dramasfree.com/es/detail/drama/8JsoLCi6DNWXexKol4WnR-From-Season-4/1/"
    ],
    languages: ["Castellano", "VOSE"],
    episodeCount: 10,
    discoveredAt: Date.now()
  },
  {
    key: "MKkK0ZMtYN54vJuysYznp",
    websiteParam: "MKkK0ZMtYN54vJuysYznp-From-Season-4",
    mediaType: "tv",
    tmdbId: 124364,
    seasonNumber: 4,
    title: "From \xB7 Temporada 4 (VOSE)",
    originalTitle: "From Season 4",
    year: "2026",
    rating: "8.4",
    overview: "Desvela el misterio de un pueblo de pesadilla que atrapa a todos los que entran. Temporada 4 completa en Sub Espa\xF1ol y Doblaje Espa\xF1ol.",
    poster: "https://img.321moviesfree.com/cover/20260518/1779099655641_9b678d1469ec7cc0b2e3a72dff432890From%20Season%204.webp",
    backdrop: "https://img.321moviesfree.com/cover/20260518/1779099661401_5580672950692c6fda24472c9a072868From%20Season%204.webp",
    vestUrl: "https://ww20.321moviesfree.com/es/detail/drama/MKkK0ZMtYN54vJuysYznp-From-Season-4/1/",
    mirrorUrls: [
      "https://ww20.321moviesfree.com/es/detail/drama/MKkK0ZMtYN54vJuysYznp-From-Season-4/1/",
      "https://ww20.321moviesfree.com/es/detail/drama/8JsoLCi6DNWXexKol4WnR-From-Season-4/1/"
    ],
    languages: ["VOSE", "Castellano"],
    episodeCount: 10,
    discoveredAt: Date.now()
  }
];
for (const seed of INITIAL_VEST_SEEDS) {
  vestCatalogRegistry.set(seed.key, seed);
}

// server/routes/proxies/hlsProxyHandler.ts
init_runtimeMetricsCollector();

// server/services/mediaPlaneRouter.ts
init_runtimeMetricsCollector();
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
var warmRawManifestCache = new LruTtlCache(80, 4500);
var warmSegmentBufferCache = new LruTtlCache(32, 6e3);
var inFlightSegmentPrefetch = /* @__PURE__ */ new Map();
function consumeWarmRawManifest(targetUrl) {
  if (!targetUrl) return null;
  const hit = warmRawManifestCache.get(targetUrl) || null;
  if (hit) {
    warmRawManifestCache.delete(targetUrl);
  }
  return hit;
}
function getWarmPrefetchedSegment(targetUrl) {
  if (!targetUrl) return null;
  const hit = warmSegmentBufferCache.get(targetUrl) || null;
  if (hit) {
    warmSegmentBufferCache.delete(targetUrl);
  }
  return hit;
}
async function prefetchSegmentToWarmCache(targetUrl, referer) {
  if (!targetUrl || warmSegmentBufferCache.get(targetUrl)) return;
  const existing = inFlightSegmentPrefetch.get(targetUrl);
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
      const res = await streamingFetch(targetUrl, {
        headers,
        timeoutMs: 3500
      }).catch(() => null);
      if (res && res.ok) {
        const cl = Number(res.headers.get("content-length") || 0);
        if (cl > MAX_PREFETCH_SEGMENT_BYTES) {
          void res.body?.cancel().catch(() => {
          });
          return;
        }
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 0 && buf.length <= MAX_PREFETCH_SEGMENT_BYTES) {
          warmSegmentBufferCache.set(targetUrl, {
            status: res.status,
            contentType: res.headers.get("content-type") || "video/mp2t",
            buffer: buf
          });
          return;
        }
      }
      const curlRes = await curlGetBufferWithStatus(targetUrl, headers, 4).catch(() => ({
        buf: Buffer.alloc(0),
        status: 502
      }));
      if (curlRes.buf.length > 0 && curlRes.buf.length <= MAX_PREFETCH_SEGMENT_BYTES && curlRes.status >= 200 && curlRes.status < 400) {
        warmSegmentBufferCache.set(targetUrl, {
          status: curlRes.status,
          contentType: "video/mp2t",
          buffer: curlRes.buf
        });
      }
    } catch {
    } finally {
      inFlightSegmentPrefetch.delete(targetUrl);
    }
  })();
  inFlightSegmentPrefetch.set(targetUrl, task);
  return task;
}

// server/routes/proxies/hlsProxyHandler.ts
var inFlightRawManifestMap = /* @__PURE__ */ new Map();
async function fetchUpstreamHlsManifestWithFallback(targetUrl, headers) {
  const startedAt = Date.now();
  let baseUrl = targetUrl;
  let manifestText = "";
  let lastUpstreamStatus;
  let lastDiagnosticReason = "upstream_hls_error";
  if (shouldBypassNodeFetch(targetUrl)) {
    let fallback = await curlGetText(targetUrl, headers, 9);
    if (!fallback.text || !fallback.text.includes("#EXTM3U")) {
      const plainTxt = await curlPlainGetText(targetUrl, 8).catch(() => "");
      if (plainTxt && plainTxt.includes("#EXTM3U")) {
        fallback = { text: plainTxt, effectiveUrl: targetUrl };
      } else {
        const diagnosticReason = fallback.text && /nosignal/i.test(fallback.text) ? "nosignal_placeholder" : fallback.text && /<!doctype|<html/i.test(fallback.text) ? "invalid_manifest_html" : "curl_fetch_failed";
        return {
          ok: false,
          status: 424,
          reason: "Upstream HLS error",
          diagnosticReason,
          usedCurl: true,
          elapsedMs: Date.now() - startedAt
        };
      }
    }
    baseUrl = fallback.effectiveUrl || targetUrl;
    manifestText = fallback.text;
    runtimeMetrics.recordUpstreamTransport(true, Buffer.byteLength(manifestText));
  } else {
    const hdrCtrl = new AbortController();
    const hdrTimer = setTimeout(() => hdrCtrl.abort(), 7500);
    let shouldTryCurlFallback = false;
    try {
      const upstream = await streamingFetch(targetUrl, {
        headers,
        signal: hdrCtrl.signal,
        timeoutMs: 7500
      });
      clearTimeout(hdrTimer);
      lastUpstreamStatus = upstream.status;
      if (!upstream.ok) {
        lastDiagnosticReason = classifyStreamErrorReason(null, upstream.status);
        void upstream.body?.cancel?.().catch(() => {
        });
        shouldTryCurlFallback = upstream.status !== 404 && upstream.status !== 410;
        if (!shouldTryCurlFallback) {
          return {
            ok: false,
            status: 424,
            reason: `Upstream HTTP ${upstream.status}`,
            diagnosticReason: lastDiagnosticReason,
            upstreamStatus: upstream.status,
            usedCurl: false,
            elapsedMs: Date.now() - startedAt
          };
        }
        throw new Error(`HTTP ${upstream.status}`);
      }
      baseUrl = upstream.url || targetUrl;
      manifestText = await upstream.text();
      if (/nosignal/i.test(manifestText)) {
        return {
          ok: false,
          status: 424,
          reason: "Upstream signal offline",
          diagnosticReason: "nosignal_placeholder",
          upstreamStatus: upstream.status,
          usedCurl: false,
          elapsedMs: Date.now() - startedAt
        };
      }
      if (!manifestText.includes("#EXTM3U")) {
        lastDiagnosticReason = "invalid_manifest_html";
        shouldTryCurlFallback = true;
        throw new Error("Not M3U8");
      }
      runtimeMetrics.recordUpstreamTransport(false, Buffer.byteLength(manifestText));
    } catch (err) {
      clearTimeout(hdrTimer);
      if (lastDiagnosticReason === "upstream_hls_error") {
        lastDiagnosticReason = classifyStreamErrorReason(err, lastUpstreamStatus);
      }
      if (shouldTryCurlFallback || lastDiagnosticReason === "tls_error" || lastDiagnosticReason === "connection_reset" || lastDiagnosticReason === "timeout" || lastDiagnosticReason === "network_error") {
        if (lastUpstreamStatus !== 404 && lastUpstreamStatus !== 410) {
          markHostNeedsCurlFallback(targetUrl);
        }
      }
      let fallback = await curlGetText(targetUrl, headers, 9);
      if (!fallback.text || !fallback.text.includes("#EXTM3U") || /nosignal/i.test(fallback.text)) {
        const plainTxt = await curlPlainGetText(targetUrl, 8).catch(() => "");
        if (plainTxt && plainTxt.includes("#EXTM3U") && !/nosignal/i.test(plainTxt)) {
          fallback = { text: plainTxt, effectiveUrl: targetUrl };
        } else {
          const finalDiag = fallback.text && /nosignal/i.test(fallback.text) ? "nosignal_placeholder" : lastDiagnosticReason;
          return {
            ok: false,
            status: 424,
            reason: "Upstream HLS error",
            diagnosticReason: finalDiag,
            upstreamStatus: lastUpstreamStatus,
            usedCurl: true,
            elapsedMs: Date.now() - startedAt
          };
        }
      }
      baseUrl = fallback.effectiveUrl || targetUrl;
      manifestText = fallback.text;
      runtimeMetrics.recordUpstreamTransport(true, Buffer.byteLength(manifestText));
    }
  }
  if (/nosignal/i.test(manifestText)) {
    return {
      ok: false,
      status: 424,
      reason: "Upstream signal offline",
      diagnosticReason: "nosignal_placeholder",
      upstreamStatus: lastUpstreamStatus,
      usedCurl: false,
      elapsedMs: Date.now() - startedAt
    };
  }
  return { ok: true, baseUrl, manifestText };
}
function createHlsProxyHandler(getPublicOrigin2) {
  return async (req, res) => {
    const reqId = getOrCreateRequestId(req);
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
      const target = sanitizeUrlForDiagnosticLog(targetUrl);
      logger.warn({ reqId, host: target.host, path: target.path, reason: "dvb_cooling_down" }, "hls_proxy_dvb_cooling_down");
      applyProxyCorsHeaders(res, reqId);
      res.setHeader("X-Riffan-Failure-Reason", "dvb_cooling_down");
      res.status(424).send("DVB upstream headend cooling down");
      return;
    }
    runtimeMetrics.recordMediaRequest("hls");
    evaluateDirectPlayEligibility(targetUrl, { referer, forceAac });
    if (isDvbHeadendStream(targetUrl) && req.query.raw_dvb !== "1" && req.query.probe !== "1" && req.headers["x-riffan-probe"] !== "1" && req.method !== "HEAD" && process.env.NODE_ENV !== "test" && !process.env.VITEST) {
      const profile = /profile=fast/i.test(targetUrl) || req.query.profile === "fast" ? "fast" : "hd";
      const dvbPath = await Promise.race([
        ensureLiveDvbCleanHlsSession(targetUrl, profile, referer).catch(() => null),
        new Promise((r) => setTimeout(() => r(null), 11500))
      ]);
      if (dvbPath) {
        const cleanPlaylist = readLiveDvbPlaylistForIptv(dvbPath, originPrefix);
        if (cleanPlaylist) {
          applyProxyCorsHeaders(res, reqId);
          res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          res.setHeader("Content-Length", String(Buffer.byteLength(cleanPlaylist)));
          res.send(cleanPlaylist);
          return;
        }
      }
    }
    const cachedVod = !forceAac ? vodHlsManifestCache.get(vodCacheKey) : void 0;
    if (cachedVod) {
      runtimeMetrics.recordVodManifestHit();
      applyProxyCorsHeaders(res, reqId);
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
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
          pending = fetchUpstreamHlsManifestWithFallback(targetUrl, headers).finally(() => {
            inFlightRawManifestMap.delete(flightKey);
          });
          inFlightRawManifestMap.set(flightKey, pending);
        }
        const fetched = await pending;
        if (!fetched.ok) {
          const target = sanitizeUrlForDiagnosticLog(targetUrl);
          logger.warn(
            {
              reqId,
              host: target.host,
              path: target.path,
              upstreamStatus: fetched.upstreamStatus ?? 0,
              reason: fetched.diagnosticReason,
              usedCurl: fetched.usedCurl,
              elapsedMs: fetched.elapsedMs
            },
            "hls_proxy_upstream_failed"
          );
          applyProxyCorsHeaders(res, reqId);
          res.setHeader("X-Riffan-Failure-Reason", fetched.diagnosticReason);
          res.status(fetched.status).send(fetched.reason);
          return;
        }
        baseUrl = fetched.baseUrl;
        manifestText = fetched.manifestText;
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
      applyProxyCorsHeaders(res, reqId);
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.setHeader("Content-Length", String(Buffer.byteLength(finalManifest)));
      if (req.method === "HEAD") {
        res.status(200).end();
        return;
      }
      res.send(finalManifest);
    } catch (err) {
      const target = sanitizeUrlForDiagnosticLog(targetUrl);
      const reason = classifyStreamErrorReason(err);
      logger.error(
        { reqId, host: target.host, path: target.path, reason, err: err instanceof Error ? err.message : String(err) },
        "hls_proxy_fetch_failed"
      );
      applyProxyCorsHeaders(res, reqId);
      res.setHeader("X-Riffan-Failure-Reason", reason);
      res.status(424).send("HLS proxy fetch failed");
    }
  };
}

// server/routes/proxies/tsProxyHandler.ts
import { spawn as spawn5 } from "child_process";
import { Readable as Readable2 } from "stream";
init_logger();
init_runtimeMetricsCollector();
async function handleTsProxy(req, res) {
  const reqId = getOrCreateRequestId(req);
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
          res.status(424).end();
          return;
        }
        applyProxyCorsHeaders(res, reqId);
        res.status(200);
        res.setHeader("Content-Type", "video/mp2t");
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Content-Length", String(remuxedBuf.length));
        res.end();
        return;
      } catch {
        if (!res.writableEnded) res.status(424).end();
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
        timeoutMs: 5e3
      });
      applyProxyCorsHeaders(res, reqId);
      res.status(upstream.status);
      res.setHeader("Content-Type", defaultHeadCt);
      res.setHeader("Accept-Ranges", upstream.headers.get("accept-ranges") || "bytes");
      const cl = upstream.headers.get("content-length");
      if (cl) res.setHeader("Content-Length", cl);
      res.end();
      return;
    } catch {
      applyProxyCorsHeaders(res, reqId);
      res.status(200);
      res.setHeader("Content-Type", defaultHeadCt);
      res.setHeader("Accept-Ranges", "bytes");
      res.end();
      return;
    }
  }
  if (effectiveForceAac) {
    const remuxStartedAt = Date.now();
    try {
      const remuxedBuf = await remuxDvbTsToAac(targetUrl, referer, true);
      if (req.destroyed || res.writableEnded) return;
      if (!remuxedBuf || remuxedBuf.length < 564 || remuxedBuf[0] !== 71) {
        const target = sanitizeUrlForDiagnosticLog(targetUrl);
        logger.warn(
          {
            reqId,
            host: target.host,
            path: target.path,
            reason: "dvb_aac_remux_empty",
            elapsedMs: Date.now() - remuxStartedAt
          },
          "ts_proxy_remux_failed"
        );
        applyProxyCorsHeaders(res, reqId);
        res.setHeader("X-Riffan-Failure-Reason", "dvb_aac_remux_empty");
        res.status(424).end();
        return;
      }
      applyProxyCorsHeaders(res, reqId);
      res.setHeader("Content-Type", "video/mp2t");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Cache-Control", "public, max-age=20");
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
    } catch (remuxErr) {
      if (req.destroyed || res.writableEnded) return;
      const target = sanitizeUrlForDiagnosticLog(targetUrl);
      const reason = classifyStreamErrorReason(remuxErr);
      logger.warn(
        { reqId, host: target.host, path: target.path, reason, elapsedMs: Date.now() - remuxStartedAt },
        "ts_proxy_remux_failed"
      );
      applyProxyCorsHeaders(res, reqId);
      res.setHeader("X-Riffan-Failure-Reason", reason);
      res.status(424).end();
      return;
    }
  }
  if (!effectiveForceAac && !isUrlSubtitle && !isUrlMp4 && !req.headers.range) {
    const warmSeg = getWarmPrefetchedSegment(targetUrl);
    if (warmSeg && warmSeg.buffer.length > 0) {
      const stripOffset = findDisguisedTsOffset(warmSeg.buffer);
      const outBuf = stripOffset > 0 ? warmSeg.buffer.subarray(stripOffset) : warmSeg.buffer;
      applyProxyCorsHeaders(res, reqId);
      res.status(200);
      res.setHeader("Content-Type", "video/mp2t");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Length", String(outBuf.length));
      res.end(outBuf);
      return;
    }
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
  const startedAt = Date.now();
  const hdrCtrl = new AbortController();
  const hdrTimer = setTimeout(() => hdrCtrl.abort(), 1e4);
  req.on("close", () => {
    if (!res.writableEnded) hdrCtrl.abort();
  });
  const isLiveSportsStreamHost = /footunder\.online|7odxv0l067ka\.net|futlivehd\.com|streamxhd\.(?:sbs|st)|tilinhd\.lol/i.test(
    targetUrl
  );
  try {
    if (!isLiveSportsStreamHost && shouldBypassNodeFetch(targetUrl)) {
      throw new Error("Use fast curl/h2 fallback");
    }
    let upstream = await streamingFetch(targetUrl, {
      headers,
      signal: hdrCtrl.signal,
      timeoutMs: 1e4
    });
    if ((upstream.status === 400 || upstream.status === 401 || upstream.status === 403 || upstream.status === 406) && headers["Origin"]) {
      const noOriginHeaders = { ...headers };
      delete noOriginHeaders["Origin"];
      const retryResp = await streamingFetch(targetUrl, {
        headers: noOriginHeaders,
        signal: hdrCtrl.signal,
        timeoutMs: 9e3
      }).catch(() => null);
      if (retryResp && retryResp.ok && retryResp.body) {
        upstream = retryResp;
      }
    } else if (upstream.status >= 500 || upstream.status === 429) {
      await new Promise((r) => setTimeout(r, 180));
      if (!hdrCtrl.signal.aborted) {
        const retryResp = await streamingFetch(targetUrl, {
          headers,
          signal: hdrCtrl.signal,
          timeoutMs: 9e3
        }).catch(() => null);
        if (retryResp && retryResp.ok && retryResp.body) {
          upstream = retryResp;
        }
      }
    }
    clearTimeout(hdrTimer);
    if (!upstream.ok || !upstream.body) {
      if (isUrlMp4 && (upstream.status === 429 || upstream.status === 403 || upstream.status === 404 || upstream.status === 410)) {
        try {
          await upstream.body?.cancel?.();
        } catch {
        }
        res.status(upstream.status === 429 ? 429 : 424).end();
        return;
      }
      throw new Error(`TS upstream ${upstream.status}`);
    }
    const rawCt = (upstream.headers.get("content-type") || "").toLowerCase();
    if (isUrlMp4 && (rawCt.startsWith("text/html") || rawCt.includes("application/json"))) {
      try {
        await upstream.body?.cancel?.();
      } catch {
      }
      res.status(424).end();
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
      applyProxyCorsHeaders(res, reqId);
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
      applyProxyCorsHeaders(res, reqId);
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
      if (ar) res.setHeader("Accept-Ranges", ar);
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
      if (!res.headersSent) res.status(424);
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
    const errMsg = err instanceof Error ? err.message : String(err);
    const upstreamStatusMatch = errMsg.match(/^TS upstream (\d{3})$/);
    const upstreamStatus = upstreamStatusMatch ? Number.parseInt(upstreamStatusMatch[1], 10) : 0;
    const primaryReason = classifyStreamErrorReason(err, upstreamStatus || void 0);
    if (!errMsg.startsWith("TS upstream ") && !errMsg.includes("Use fast curl")) {
      markHostNeedsCurlFallback(targetUrl);
    }
    if (res.headersSent) {
      res.end();
      return;
    }
    if (!rangeMatch) {
      await new Promise((resolve) => {
        const args = ["-4", "-sS", "-L", "-k", "--connect-timeout", "5", "--max-time", "24"];
        for (const [k, v] of Object.entries(headers)) {
          if (v) args.push("-H", `${k}: ${v}`);
        }
        args.push(targetUrl);
        const child = spawn5("curl", args, { stdio: ["ignore", "pipe", "pipe"] });
        let headerFlushed = false;
        const headChunks = [];
        let headLen = 0;
        let curlStderr = "";
        child.stderr.on("data", (chunk) => {
          curlStderr = (curlStderr + chunk.toString("utf8")).slice(-240);
        });
        const finishEarly = (statusCode, failReason) => {
          const target = sanitizeUrlForDiagnosticLog(targetUrl);
          logger.warn(
            {
              reqId,
              host: target.host,
              path: target.path,
              upstreamStatus,
              reason: failReason,
              primaryReason,
              curlStderr: curlStderr.trim() || void 0,
              elapsedMs: Date.now() - startedAt
            },
            "ts_proxy_curl_failed"
          );
          if (!res.headersSent) {
            applyProxyCorsHeaders(res, reqId);
            res.setHeader("X-Riffan-Failure-Reason", failReason);
            res.status(statusCode);
          }
          if (!res.writableEnded) res.end();
          try {
            child.kill("SIGKILL");
          } catch {
          }
          resolve();
        };
        const flushHead = (ended) => {
          if (headerFlushed) return;
          headerFlushed = true;
          const headBuf = Buffer.concat(headChunks);
          headChunks.length = 0;
          if (headBuf.length === 0) {
            return finishEarly(424, primaryReason || "curl_empty_body");
          }
          const headProbe = headBuf.subarray(0, Math.min(headBuf.length, 64)).toString("utf8").trimStart();
          if (/^(<!doctype|<html\b|<head\b|<body\b)/i.test(headProbe)) {
            return finishEarly(424, "invalid_segment_html");
          }
          const boxType = headBuf.length >= 8 ? headBuf.subarray(4, 8).toString("ascii") : "";
          const isFmp4 = isUrlMp4 || boxType === "ftyp" || boxType === "styp" || boxType === "moof" || boxType === "sidx";
          let cleanHead = headBuf;
          if (!isFmp4) {
            const tsOff = findDisguisedTsOffset(headBuf);
            if (tsOff > 0) cleanHead = headBuf.subarray(tsOff);
          }
          res.status(200);
          applyProxyCorsHeaders(res, reqId);
          res.setHeader("Content-Type", isFmp4 ? "video/mp4" : "video/mp2t");
          if (cleanHead.length > 0) {
            res.write(cleanHead);
            runtimeMetrics.recordUpstreamTransport(true, cleanHead.length);
          }
          if (ended && !res.writableEnded) {
            res.end();
            resolve();
          }
        };
        req.on("close", () => {
          if (!res.writableEnded) {
            try {
              child.kill("SIGKILL");
            } catch {
            }
          }
          resolve();
        });
        child.stdout.on("data", (chunk) => {
          if (req.destroyed || res.writableEnded) return;
          const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          if (!headerFlushed) {
            headChunks.push(b);
            headLen += b.length;
            if (headLen >= 512) flushHead(false);
          } else {
            runtimeMetrics.recordUpstreamTransport(true, b.length);
            if (!res.write(b)) {
              child.stdout.pause();
              res.once("drain", () => child.stdout.resume());
            }
          }
        });
        child.on("close", () => {
          if (!headerFlushed) {
            flushHead(true);
          } else if (!res.writableEnded) {
            res.end();
          }
          resolve();
        });
        child.on("error", () => {
          finishEarly(424, "curl_spawn_error");
        });
      });
      return;
    }
    try {
      const buf = await curlGetBuffer(targetUrl, headers, 18);
      if (req.destroyed || res.writableEnded) return;
      if (!buf || buf.length === 0) {
        const target = sanitizeUrlForDiagnosticLog(targetUrl);
        logger.warn(
          {
            reqId,
            host: target.host,
            path: target.path,
            upstreamStatus,
            reason: primaryReason || "curl_empty_body",
            elapsedMs: Date.now() - startedAt
          },
          "ts_proxy_upstream_failed"
        );
        applyProxyCorsHeaders(res, reqId);
        res.setHeader("X-Riffan-Failure-Reason", primaryReason || "curl_empty_body");
        res.status(424).end();
        return;
      }
      const headProbe = buf.subarray(0, Math.min(buf.length, 64)).toString("utf8").trimStart();
      if (/^(<!doctype|<html\b|<head\b|<body\b)/i.test(headProbe)) {
        const target = sanitizeUrlForDiagnosticLog(targetUrl);
        logger.warn(
          {
            reqId,
            host: target.host,
            path: target.path,
            upstreamStatus,
            reason: "invalid_segment_html",
            elapsedMs: Date.now() - startedAt
          },
          "ts_proxy_upstream_failed"
        );
        applyProxyCorsHeaders(res, reqId);
        res.setHeader("X-Riffan-Failure-Reason", "invalid_segment_html");
        res.status(424).end();
        return;
      }
      const boxType = buf.length >= 8 ? buf.subarray(4, 8).toString("ascii") : "";
      const isFmp4Buffer = isUrlMp4 || boxType === "ftyp" || boxType === "styp" || boxType === "moof" || boxType === "sidx";
      let cleanFullBuf = buf;
      if (!isFmp4Buffer) {
        const tsOff = findDisguisedTsOffset(buf);
        if (tsOff > 0) cleanFullBuf = buf.subarray(tsOff);
      }
      let outBuf = cleanFullBuf;
      let statusCode = 200;
      if (rangeMatch) {
        const start = parseInt(rangeMatch[1], 10);
        const rawEnd = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : cleanFullBuf.length - 1;
        if (start >= 0 && start < cleanFullBuf.length) {
          const end = Math.min(cleanFullBuf.length - 1, Math.max(start, rawEnd));
          outBuf = cleanFullBuf.subarray(start, end + 1);
          statusCode = 206;
          res.setHeader("Content-Range", `bytes ${start}-${end}/${cleanFullBuf.length}`);
          res.setHeader("Accept-Ranges", "bytes");
        }
      }
      res.status(statusCode);
      applyProxyCorsHeaders(res, reqId);
      res.setHeader("Content-Type", isFmp4Buffer ? "video/mp4" : "video/mp2t");
      res.setHeader("Content-Length", String(outBuf.length));
      runtimeMetrics.recordUpstreamTransport(true, outBuf.length);
      res.end(outBuf);
    } catch {
      if (!res.headersSent) res.status(424);
      res.end();
    }
  }
}

// server/routes/proxies.ts
function registerProxyRoutes(app2, deps) {
  const { getPublicOrigin: getPublicOrigin2 } = deps;
  app2.options(
    [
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

// server/routes/clipsRoutes.ts
init_env();
import crypto8 from "crypto";
import fs10 from "fs";
import os9 from "os";
import path9 from "path";
import express3 from "express";
init_logger();

// server/services/clipFfmpegRenderer.ts
init_env();
import { execFile as execFile3, spawn as spawn6 } from "child_process";
import fs5 from "fs";
import os5 from "os";
import path4 from "path";
var LOGO_MARK_PATH = path4.resolve(ROOT_DIR, "public", "logo-mark.png");
var BUNDLED_FONT_DIR = path4.resolve(ROOT_DIR, "server", "assets", "fonts");
var BUNDLED_FONTCONFIG_PATH = path4.resolve(BUNDLED_FONT_DIR, "fonts.conf");
var FONT_CANDIDATES_REGULAR = [
  path4.resolve(BUNDLED_FONT_DIR, "DejaVuSans.ttf"),
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
  "/usr/share/fonts/TTF/DejaVuSans.ttf"
];
var FONT_CANDIDATES_BOLD = [
  path4.resolve(BUNDLED_FONT_DIR, "DejaVuSans-Bold.ttf"),
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
  "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
  ...FONT_CANDIDATES_REGULAR
];
var cachedRuntimeFontconfigPath = null;
var MAX_CONCURRENT_RENDERS = 1;
var activeRenderJobs = 0;
var renderWaitQueue = [];
function applyLowCpuPriority(pid, priority = 5) {
  if (!pid || !Number.isFinite(pid)) return;
  try {
    os5.setPriority(pid, priority);
  } catch {
  }
}
async function runWithClipRenderQueue(task) {
  if (activeRenderJobs >= MAX_CONCURRENT_RENDERS) {
    await new Promise((resolve) => {
      renderWaitQueue.push(resolve);
    });
  }
  activeRenderJobs += 1;
  try {
    return await task();
  } finally {
    activeRenderJobs = Math.max(0, activeRenderJobs - 1);
    const next = renderWaitQueue.shift();
    if (next) next();
  }
}
function resolveClipFontFile(bold = false) {
  const candidates = bold ? FONT_CANDIDATES_BOLD : FONT_CANDIDATES_REGULAR;
  for (const candidate of candidates) {
    try {
      if (fs5.existsSync(candidate)) {
        return candidate;
      }
    } catch {
    }
  }
  return null;
}
function resolveFontconfigEnv() {
  if (cachedRuntimeFontconfigPath && fs5.existsSync(cachedRuntimeFontconfigPath)) {
    return {
      FONTCONFIG_FILE: cachedRuntimeFontconfigPath,
      FONTCONFIG_PATH: path4.dirname(cachedRuntimeFontconfigPath)
    };
  }
  try {
    const tmpConf = path4.join(os5.tmpdir(), "riffan-runtime-fonts.conf");
    const dirs = [BUNDLED_FONT_DIR, "/usr/share/fonts"].filter((d) => fs5.existsSync(d)).map((d) => `  <dir>${d}</dir>`).join("\n");
    const cacheDir = path4.join(os5.tmpdir(), "riffan-fontconfig-cache");
    fs5.mkdirSync(cacheDir, { recursive: true });
    const xml = [
      '<?xml version="1.0"?>',
      '<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">',
      "<fontconfig>",
      dirs,
      `  <cachedir>${cacheDir}</cachedir>`,
      "  <alias><family>sans-serif</family><prefer><family>DejaVu Sans</family></prefer></alias>",
      "  <alias><family>Sans</family><prefer><family>DejaVu Sans</family></prefer></alias>",
      "</fontconfig>",
      ""
    ].join("\n");
    fs5.writeFileSync(tmpConf, xml, "utf8");
    cachedRuntimeFontconfigPath = tmpConf;
    return {
      FONTCONFIG_FILE: tmpConf,
      FONTCONFIG_PATH: BUNDLED_FONT_DIR
    };
  } catch {
    if (fs5.existsSync(BUNDLED_FONTCONFIG_PATH)) {
      cachedRuntimeFontconfigPath = BUNDLED_FONTCONFIG_PATH;
      return {
        FONTCONFIG_FILE: BUNDLED_FONTCONFIG_PATH,
        FONTCONFIG_PATH: BUNDLED_FONT_DIR
      };
    }
  }
  return {};
}
function escapeFfmpegFilterPath(filePath) {
  return String(filePath || "").replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}
function sanitizeClipText(raw, maxLen = 46) {
  return String(raw || "").replace(/['"`]/g, "\u2019").replace(/[^\p{L}\p{N}\s._:’\-/·()+]/gu, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}
function escapeClipDrawtext(text) {
  return String(text || "").replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/['"`]/g, "\u2019").replace(/%/g, "\\%").replace(/;/g, "\\;");
}
function buildDrawtextFilter(opts) {
  const fontFile = resolveClipFontFile(Boolean(opts.bold));
  const parts = [];
  if (fontFile) {
    parts.push(`fontfile='${escapeFfmpegFilterPath(fontFile)}'`);
  }
  parts.push(`text='${escapeClipDrawtext(opts.text)}'`);
  parts.push(`x=${opts.x}`);
  parts.push(`y=${opts.y}`);
  parts.push(`fontsize=${Math.max(10, Math.round(opts.fontsize))}`);
  parts.push(`fontcolor=${opts.fontcolor || "white@0.95"}`);
  if (opts.box) {
    parts.push("box=1");
    parts.push(`boxcolor=${opts.boxcolor || "black@0.72"}`);
    parts.push(`boxborderw=${opts.boxborderw ?? 7}`);
  }
  if (opts.shadowcolor) {
    parts.push(`shadowcolor=${opts.shadowcolor}`);
    parts.push(`shadowx=${opts.shadowx ?? 1}`);
    parts.push(`shadowy=${opts.shadowy ?? 1}`);
  }
  if (opts.enableExpr) {
    parts.push(`enable='${opts.enableExpr}'`);
  }
  return `drawtext=${parts.join(":")}`;
}
function isDrawtextOrFontError(err) {
  const msg = err instanceof Error ? err.message : String(err || "");
  return /fontconfig|cannot find a valid font|can't find selected font|no usable fontconfig|parsed_drawtext|parsed_ass|error initializing filter ['"]?(?:drawtext|ass)|no such filter[:\s]+['"]?(?:drawtext|ass)['"]?|avfilter_find_by_name|libass/i.test(
    msg
  );
}
function stripSpecificFiltersFromGraph(graph, prefixes) {
  let out = "";
  let i = 0;
  while (i < graph.length) {
    const matchedPrefix = prefixes.find((p) => graph.startsWith(p, i)) || null;
    if (matchedPrefix) {
      let j = i + matchedPrefix.length;
      let inSingle = false;
      while (j < graph.length) {
        const ch = graph[j];
        if (ch === "\\" && j + 1 < graph.length) {
          j += 2;
          continue;
        }
        if (ch === "'") {
          inSingle = !inSingle;
          j += 1;
          continue;
        }
        if (!inSingle && (ch === "," || ch === ";" || ch === "[")) {
          break;
        }
        j += 1;
      }
      out += "null";
      i = j;
      continue;
    }
    out += graph[i];
    i += 1;
  }
  return out.replace(/,null,null/g, ",null").replace(/,null(\[[^\]]+\])/g, "$1").replace(/(\[[^\]]+\])null(\[[^\]]+\])/g, "$1null$2");
}
function stripDrawtextFromArgs(args, drawtextOnly = false) {
  const next = [...args];
  const prefixes = drawtextOnly ? ["drawtext="] : ["drawtext=", "ass="];
  for (let i = 0; i < next.length - 1; i += 1) {
    if (next[i] === "-filter_complex" || next[i] === "-vf") {
      next[i + 1] = stripSpecificFiltersFromGraph(next[i + 1], prefixes);
    }
  }
  return next;
}
function parseDemuxedAvPacket(rawBuffer) {
  if (rawBuffer.length >= 16 && rawBuffer.subarray(0, 4).toString("ascii") === "RFAV") {
    const videoLen = rawBuffer.readUInt32BE(4);
    const audioLen = rawBuffer.readUInt32BE(8);
    if (16 + videoLen + audioLen <= rawBuffer.length && videoLen > 0) {
      const videoBuffer = rawBuffer.subarray(16, 16 + videoLen);
      const audioBuffer = audioLen > 0 ? rawBuffer.subarray(16 + videoLen, 16 + videoLen + audioLen) : null;
      return { videoBuffer, audioBuffer };
    }
  }
  return { videoBuffer: rawBuffer, audioBuffer: null };
}
async function probeClipDurationSec(filePath) {
  if (!HAS_FFPROBE_BIN) {
    const info = await probeMediaViaFfmpeg(filePath, { timeoutMs: 1e4 });
    return info.probed && info.durationSec > 0 ? info.durationSec : null;
  }
  return new Promise((resolve) => {
    execFile3(
      FFPROBE_BIN,
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", filePath],
      { timeout: 1e4, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          probeMediaViaFfmpeg(filePath, { timeoutMs: 1e4 }).then((info) => resolve(info.probed && info.durationSec > 0 ? info.durationSec : null)).catch(() => resolve(null));
          return;
        }
        const parsed = Number.parseFloat(String(stdout || "").trim());
        resolve(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
      }
    );
  });
}
async function probeClipVideoSpec(filePath) {
  if (!HAS_FFPROBE_BIN) {
    const info = await probeMediaViaFfmpeg(filePath, { timeoutMs: 1e4 });
    if (!info.probed || !info.video || !info.video.codec || !info.video.width || !info.video.height) {
      return null;
    }
    const a0 = info.audioStreams[0];
    return {
      codec: info.video.codec,
      width: info.video.width,
      height: info.video.height,
      audioCodec: a0?.codec || "",
      hasAudio: Boolean(a0?.codec)
    };
  }
  return new Promise((resolve) => {
    execFile3(
      FFPROBE_BIN,
      [
        "-v",
        "error",
        "-show_entries",
        "stream=codec_type,codec_name,width,height",
        "-of",
        "json",
        filePath
      ],
      { timeout: 1e4, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          probeMediaViaFfmpeg(filePath, { timeoutMs: 1e4 }).then((info) => {
            if (!info.probed || !info.video || !info.video.codec || !info.video.width || !info.video.height) {
              resolve(null);
              return;
            }
            const a0 = info.audioStreams[0];
            resolve({
              codec: info.video.codec,
              width: info.video.width,
              height: info.video.height,
              audioCodec: a0?.codec || "",
              hasAudio: Boolean(a0?.codec)
            });
          }).catch(() => resolve(null));
          return;
        }
        try {
          const parsed = JSON.parse(String(stdout || "{}"));
          const v = parsed.streams?.find((s) => s.codec_type === "video");
          const a = parsed.streams?.find((s) => s.codec_type === "audio");
          if (!v || !v.codec_name || !v.width || !v.height) {
            resolve(null);
            return;
          }
          resolve({
            codec: String(v.codec_name).toLowerCase(),
            width: Number(v.width),
            height: Number(v.height),
            audioCodec: String(a?.codec_name || "").toLowerCase(),
            hasAudio: Boolean(a?.codec_name)
          });
        } catch {
          resolve(null);
        }
      }
    );
  });
}
function runFfmpegClipRender(args, timeoutMs = 75e3, opts) {
  if (opts?.signal?.aborted) {
    return Promise.reject(new Error("FFmpeg render cancelled"));
  }
  return new Promise((resolve, reject) => {
    const child = spawn6(FFMPEG_BIN, args, {
      stdio: ["ignore", "ignore", "pipe"],
      env: {
        ...process.env,
        ...resolveFontconfigEnv()
      }
    });
    applyLowCpuPriority(child.pid, 5);
    let stderr = "";
    let settled = false;
    const killChild = () => {
      try {
        child.kill("SIGKILL");
      } catch {
      }
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      killChild();
      reject(new Error("FFmpeg render cancelled"));
    };
    opts?.signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      opts?.signal?.removeEventListener("abort", onAbort);
      killChild();
      reject(new Error("FFmpeg render timeout"));
    }, timeoutMs);
    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
      if (stderr.length > 4e3) stderr = stderr.slice(-4e3);
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      opts?.signal?.removeEventListener("abort", onAbort);
      reject(err);
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      opts?.signal?.removeEventListener("abort", onAbort);
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited ${code}: ${stderr.slice(-500)}`));
      }
    });
  });
}
async function runFfmpegClipRenderWithTextFallback(args, timeoutMs = 75e3, opts) {
  const runner = opts?.runFn || runFfmpegClipRender;
  try {
    await runner(args, timeoutMs, { signal: opts?.signal });
    return { usedFallback: false };
  } catch (err) {
    if (opts?.signal?.aborted || !isDrawtextOrFontError(err)) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err || "");
    const drawtextOnly = /drawtext/i.test(msg) && !/libass|parsed_ass|filter ['"]?ass|no such filter[:\s]+['"]?ass/i.test(msg);
    const cleanArgs = opts?.fallbackArgs || stripDrawtextFromArgs(args, drawtextOnly);
    try {
      await runner(cleanArgs, timeoutMs, { signal: opts?.signal });
      return { usedFallback: true };
    } catch (err2) {
      if (drawtextOnly && !opts?.signal?.aborted && isDrawtextOrFontError(err2)) {
        const stripAllArgs = stripDrawtextFromArgs(cleanArgs, false);
        await runner(stripAllArgs, timeoutMs, { signal: opts?.signal });
        return { usedFallback: true };
      }
      throw err2;
    }
  }
}
function runFfmpegPipeOutput(args, timeoutMs = 8e3) {
  return new Promise((resolve) => {
    const child = spawn6(FFMPEG_BIN, args, {
      stdio: ["ignore", "pipe", "ignore"],
      env: { ...process.env, ...resolveFontconfigEnv() }
    });
    applyLowCpuPriority(child.pid, 15);
    const chunks = [];
    let settled = false;
    const finish = (buf) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(buf);
    };
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
      }
      finish(Buffer.concat(chunks));
    }, timeoutMs);
    child.stdout?.on("data", (chunk) => {
      chunks.push(chunk);
    });
    child.on("error", () => finish(Buffer.alloc(0)));
    child.on("close", () => finish(Buffer.concat(chunks)));
  });
}
async function detectAudioPeakEnvelope(audioSourcePath, inputFormat = "mp4") {
  const args = ["-y", "-loglevel", "error", "-threads", "1"];
  if (inputFormat === "ts") args.push("-f", "mpegts");
  args.push("-i", audioSourcePath, "-vn", "-ar", "8000", "-ac", "1", "-f", "s16le", "pipe:1");
  const pcm = await runFfmpegPipeOutput(args, 6500);
  const sampleCount = Math.floor(pcm.length / 2);
  const samplesPerSec = 8e3;
  if (sampleCount < samplesPerSec * 2) {
    return { peakSec: null, peaks: [], durationSec: 0 };
  }
  const totalSec = Math.max(1, Math.floor(sampleCount / samplesPerSec));
  const rawRms = [];
  for (let sec = 0; sec < totalSec; sec += 1) {
    const startSample = sec * samplesPerSec;
    const endSample = Math.min(sampleCount, startSample + samplesPerSec);
    let sqSum = 0;
    let count = 0;
    for (let i = startSample; i < endSample; i += 4) {
      const sample = pcm.readInt16LE(i * 2) / 32768;
      sqSum += sample * sample;
      count += 1;
    }
    rawRms.push(count > 0 ? Math.sqrt(sqSum / count) : 0);
  }
  const maxRms = Math.max(1e-3, ...rawRms);
  const peaks = rawRms.map((v) => Number((v / maxRms).toFixed(3)));
  let bestSec = null;
  let bestScore = 0;
  const minSearchSec = totalSec > 10 ? 3 : 0;
  for (let s = minSearchSec; s < rawRms.length; s += 1) {
    const nextRms = rawRms[s + 1] ?? rawRms[s];
    const sustained = rawRms[s] * 0.6 + nextRms * 0.4;
    const baseStart = Math.max(0, s - 12);
    const baseSlice = rawRms.slice(baseStart, Math.max(baseStart + 1, s - 1));
    const localBase = baseSlice.length > 0 ? baseSlice.reduce((a, b) => a + b, 0) / baseSlice.length : sustained;
    const contrast = sustained / Math.max(5e-3, localBase);
    const weightedScore = sustained * Math.min(2.4, Math.max(0.85, contrast));
    if (weightedScore > bestScore && sustained > 0.01) {
      bestScore = weightedScore;
      bestSec = s;
    }
  }
  return {
    peakSec: bestSec,
    peaks,
    durationSec: totalSec
  };
}
function smoothSmartPanPositions(rawRatios, maxDeltaPerStep = 0.12) {
  if (rawRatios.length === 0) return [];
  const smoothed = [];
  for (let i = 0; i < rawRatios.length; i += 1) {
    const clamped = Math.max(0.14, Math.min(0.86, rawRatios[i]));
    if (i === 0) {
      smoothed.push(Number(clamped.toFixed(3)));
      continue;
    }
    const prev = smoothed[i - 1];
    const diff = clamped - prev;
    const step = Math.abs(diff) > maxDeltaPerStep ? prev + Math.sign(diff) * maxDeltaPerStep : prev + diff * 0.65;
    smoothed.push(Number(Math.max(0.14, Math.min(0.86, step)).toFixed(3)));
  }
  return smoothed;
}
async function detectHorizontalActionPanRatio(inputPath, inputFormat = "mp4") {
  const W = 96;
  const H = 54;
  const frameBytes = W * H * 3;
  const args = ["-y", "-loglevel", "error", "-threads", "1"];
  if (inputFormat === "ts") args.push("-f", "mpegts");
  args.push(
    "-i",
    inputPath,
    "-vf",
    `fps=1,scale=${W}:${H}:flags=fast_bilinear`,
    "-vframes",
    "12",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgb24",
    "pipe:1"
  );
  const raw = await runFfmpegPipeOutput(args, 5500);
  const numFrames = Math.floor(raw.length / frameBytes);
  if (numFrames < 2) return 0.5;
  const perFrameCentroids = [];
  const perFrameWeights = [];
  for (let f = 1; f < numFrames; f += 1) {
    const prevOff = (f - 1) * frameBytes;
    const currOff = f * frameBytes;
    let frameWeightedX = 0;
    let frameWeight = 0;
    for (let y = Math.floor(H * 0.16); y < Math.floor(H * 0.88); y += 2) {
      for (let x = 0; x < W; x += 2) {
        const idx = (y * W + x) * 3;
        const delta = Math.abs(raw[currOff + idx] - raw[prevOff + idx]) + Math.abs(raw[currOff + idx + 1] - raw[prevOff + idx + 1]) + Math.abs(raw[currOff + idx + 2] - raw[prevOff + idx + 2]);
        if (delta > 36) {
          frameWeightedX += x / W * delta;
          frameWeight += delta;
        }
      }
    }
    if (frameWeight > 0) {
      perFrameCentroids.push(frameWeightedX / frameWeight);
      perFrameWeights.push(frameWeight);
    }
  }
  if (perFrameCentroids.length === 0) return 0.5;
  const smoothed = smoothSmartPanPositions(perFrameCentroids, 0.12);
  let weightedSum = 0;
  let totalW = 0;
  for (let i = 0; i < smoothed.length; i += 1) {
    weightedSum += smoothed[i] * perFrameWeights[i];
    totalW += perFrameWeights[i];
  }
  const finalCentroid = totalW > 0 ? weightedSum / totalW : 0.5;
  return Number(Math.max(0.14, Math.min(0.86, finalCentroid)).toFixed(3));
}
async function extractClipFilmstripAndPeaks(inputPath, workDir, thumbCount = 7) {
  const probedDur = await probeClipDurationSec(inputPath) || 28;
  const safeDur = Math.max(2, probedDur);
  const count = Math.max(3, Math.min(10, thumbCount));
  const fpsVal = Math.max(0.08, count / safeDur).toFixed(4);
  const thumbPattern = path4.join(workDir, "thumb_%02d.jpg");
  const [, audioAnalysis] = await Promise.all([
    runFfmpegClipRender(
      [
        "-y",
        "-loglevel",
        "error",
        "-threads",
        "1",
        "-i",
        inputPath,
        "-vf",
        `fps=${fpsVal},scale=144:-2:flags=fast_bilinear`,
        "-vframes",
        String(count),
        "-q:v",
        "7",
        thumbPattern
      ],
      12e3
    ).catch(() => void 0),
    detectAudioPeakEnvelope(inputPath, "mp4").catch(() => ({
      peakSec: null,
      peaks: [],
      durationSec: Math.round(safeDur)
    }))
  ]);
  const files = await fs5.promises.readdir(workDir).catch(() => []);
  const thumbFiles = files.filter((f) => /^thumb_\d+\.jpg$/i.test(f)).sort();
  const thumbnails = [];
  for (const fname of thumbFiles) {
    const bytes = await fs5.promises.readFile(path4.join(workDir, fname)).catch(() => null);
    if (bytes && bytes.length > 64) {
      thumbnails.push(`data:image/jpeg;base64,${bytes.toString("base64")}`);
    }
  }
  return {
    thumbnails,
    audioPeaks: audioAnalysis.peaks,
    peakSec: audioAnalysis.peakSec,
    durationSec: Math.round(safeDur)
  };
}
function resolveHighlightsDimensions(aspect, resolution) {
  if (resolution === "1080p") {
    return aspect === "9:16" ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
  }
  if (resolution === "720p") {
    return aspect === "9:16" ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
  }
  return aspect === "9:16" ? { width: 576, height: 1024 } : { width: 1024, height: 576 };
}
async function compileHighlightsConcat(inputPaths, outputPath, clipTitle, options) {
  if (inputPaths.length < 2) {
    throw new Error("Se necesitan al menos 2 clips para compilar resumen");
  }
  const safeList = inputPaths.slice(0, 12);
  const aspect = options?.aspectRatio === "9:16" ? "9:16" : "16:9";
  const { width: outW, height: outH } = resolveHighlightsDimensions(aspect, options?.resolution);
  const threads = options?.threads ?? 1;
  const specs = await Promise.all(safeList.map((p) => probeClipVideoSpec(p)));
  const durations = await Promise.all(safeList.map((p) => probeClipDurationSec(p)));
  const allHaveAudio = specs.every((s) => s !== null && s.hasAudio);
  const useLoudnorm = (options?.loudnorm ?? true) && allHaveAudio;
  const useTitleCards = Boolean(options?.insertTitleCards && options?.chapterLabels?.some(Boolean));
  const titleCardDur = Math.max(1, Math.min(2.5, Number(options?.titleCardDurationSec ?? 1.5)));
  const transitionSec = options?.transitionSec && options.transitionSec > 0 && durations.every((d) => (d ?? 0) >= 4) ? Math.min(0.6, options.transitionSec) : 0;
  const buildArgsForGraph = (withLoudnorm, withXfade, withCards) => {
    const ffArgs = ["-y", "-threads", String(threads)];
    for (const p of safeList) {
      ffArgs.push("-i", p);
    }
    const segFilters = [];
    const sequenceItems = [];
    for (let i = 0; i < safeList.length; i += 1) {
      const chapRaw = options?.chapterLabels?.[i] ? sanitizeClipText(options.chapterLabels[i], 44) : "";
      if (withCards && chapRaw) {
        const cardFs = outH >= 1080 ? 38 : outH >= 720 ? 28 : 22;
        const cardDraw = buildDrawtextFilter({
          text: chapRaw,
          x: "(w-text_w)/2",
          y: "(h-text_h)/2",
          fontsize: cardFs,
          fontcolor: "white@0.98",
          bold: true,
          shadowcolor: "black@0.85",
          shadowx: 2,
          shadowy: 2
        });
        segFilters.push(
          `color=c=#05060C:s=${outW}x${outH}:r=30:d=${titleCardDur.toFixed(2)},setsar=1,${cardDraw}[tcv${i}]`
        );
        if (allHaveAudio) {
          segFilters.push(
            `anullsrc=r=44100:cl=stereo,atrim=duration=${titleCardDur.toFixed(2)}[tca${i}]`
          );
          sequenceItems.push({ vNode: `tcv${i}`, aNode: `tca${i}`, durSec: titleCardDur });
        } else {
          sequenceItems.push({ vNode: `tcv${i}`, aNode: null, durSec: titleCardDur });
        }
      }
      const chapDraw = chapRaw ? `,${buildDrawtextFilter({
        text: chapRaw,
        x: 18,
        y: 20,
        fontsize: outH >= 1080 ? 22 : outH >= 720 ? 18 : 15,
        fontcolor: "white@0.96",
        bold: true,
        box: true,
        boxcolor: "black@0.72",
        boxborderw: 6,
        enableExpr: "lt(t\\,5)"
      })}` : "";
      segFilters.push(
        `[${i}:v]scale=${outW}:${outH}:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,fps=30,setsar=1${chapDraw}[v${i}]`
      );
      if (allHaveAudio) {
        const loudChain = withLoudnorm ? ",loudnorm=I=-16:TP=-1.5:LRA=11" : "";
        segFilters.push(
          `[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo${loudChain}[a${i}]`
        );
        sequenceItems.push({
          vNode: `v${i}`,
          aNode: `a${i}`,
          durSec: Math.max(2, durations[i] || 20)
        });
      } else {
        sequenceItems.push({
          vNode: `v${i}`,
          aNode: null,
          durSec: Math.max(2, durations[i] || 20)
        });
      }
    }
    let filterComplex = `${segFilters.join(";")};`;
    if (withXfade && allHaveAudio && sequenceItems.length >= 2) {
      let curV = sequenceItems[0].vNode;
      let curA = sequenceItems[0].aNode;
      let accDur = sequenceItems[0].durSec;
      for (let i = 1; i < sequenceItems.length; i += 1) {
        const offset = Math.max(0.4, Number((accDur - transitionSec).toFixed(3)));
        const nextV = i === sequenceItems.length - 1 ? "vc" : `xv${i}`;
        const nextA = i === sequenceItems.length - 1 ? "ac" : `xa${i}`;
        filterComplex += `[${curV}][${sequenceItems[i].vNode}]xfade=transition=fade:duration=${transitionSec.toFixed(2)}:offset=${offset}[${nextV}];`;
        filterComplex += `[${curA}][${sequenceItems[i].aNode}]acrossfade=d=${transitionSec.toFixed(2)}[${nextA}];`;
        curV = nextV;
        curA = nextA;
        accDur = offset + sequenceItems[i].durSec;
      }
    } else if (allHaveAudio) {
      const concatInputs = sequenceItems.map((it) => `[${it.vNode}][${it.aNode}]`).join("");
      filterComplex += `${concatInputs}concat=n=${sequenceItems.length}:v=1:a=1[vc][ac];`;
    } else {
      const concatInputs = sequenceItems.map((it) => `[${it.vNode}]`).join("");
      filterComplex += `${concatInputs}concat=n=${sequenceItems.length}:v=1:a=0[vc];`;
    }
    const safeBanner = sanitizeClipText(clipTitle || "Resumen de Goles \xB7 RiffanTV", 48);
    const bannerDraw = buildDrawtextFilter({
      text: safeBanner,
      x: 18,
      y: aspect === "9:16" ? "h-92" : "h-40",
      fontsize: outH >= 1080 ? 22 : outH >= 720 ? 18 : 15,
      fontcolor: "white@0.92",
      bold: true,
      box: true,
      boxcolor: "black@0.65",
      boxborderw: 7
    });
    filterComplex += `[vc]${bannerDraw}[vout]`;
    ffArgs.push("-filter_complex", filterComplex, "-map", "[vout]");
    if (allHaveAudio) {
      ffArgs.push("-map", "[ac]");
    }
    ffArgs.push(
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-tune",
      "zerolatency",
      "-crf",
      options?.resolution === "1080p" ? "21" : "23",
      "-pix_fmt",
      "yuv420p"
    );
    if (allHaveAudio) {
      ffArgs.push("-c:a", "aac", "-b:a", "128k", "-ar", "44100");
    } else {
      ffArgs.push("-an");
    }
    ffArgs.push("-movflags", "+faststart", outputPath);
    return ffArgs;
  };
  const totalDurSec = durations.reduce((sum, d) => sum + (d || 20), 0);
  const renderTimeoutMs = Math.max(12e4, Math.min(36e4, Math.round(totalDurSec * 650)));
  try {
    await runFfmpegClipRenderWithTextFallback(
      buildArgsForGraph(useLoudnorm, transitionSec > 0, useTitleCards),
      renderTimeoutMs,
      { signal: options?.signal }
    );
  } catch (firstErr) {
    if (options?.signal?.aborted) throw firstErr;
    await runFfmpegClipRenderWithTextFallback(buildArgsForGraph(false, false, false), renderTimeoutMs, {
      signal: options?.signal
    });
  }
}
async function compileHighlightsConcatTurbo(inputPaths, outputPath, clipTitle, workDir, options) {
  if (inputPaths.length < 2) {
    throw new Error("Se necesitan al menos 2 clips para compilar resumen");
  }
  const safeList = inputPaths.slice(0, 12);
  const needsFilterPass = Boolean(options?.insertTitleCards) || Boolean(options?.loudnorm) || Boolean(options?.resolution && options.resolution !== "576p") || Boolean(options?.chapterLabels?.some(Boolean)) || Boolean(options?.transitionSec && options.transitionSec > 0) || Boolean(options?.aspectRatio === "9:16");
  if (!needsFilterPass) {
    const specs = await Promise.all(safeList.map((p) => probeClipVideoSpec(p)));
    const first = specs[0];
    const canStreamCopy = Boolean(first && first.codec === "h264") && specs.every(
      (s) => s !== null && s.codec === first.codec && s.width === first.width && s.height === first.height && s.audioCodec === first.audioCodec
    );
    if (canStreamCopy) {
      const listFile = path4.join(workDir, `turbo_concat_${Date.now()}.txt`);
      const content = safeList.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n");
      await fs5.promises.writeFile(listFile, content, "utf8");
      try {
        await runFfmpegClipRender(
          ["-y", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", "-movflags", "+faststart", outputPath],
          45e3,
          { signal: options?.signal }
        );
        if (fs5.existsSync(outputPath) && fs5.statSync(outputPath).size > 16384) {
          return;
        }
      } catch (copyErr) {
        if (options?.signal?.aborted) throw copyErr;
      } finally {
        await fs5.promises.rm(listFile, { force: true }).catch(() => {
        });
      }
    }
  }
  await compileHighlightsConcat(safeList, outputPath, clipTitle, {
    ...options,
    threads: options?.threads ?? 1
  });
}
async function extractClipPosterBuffer(outputPath, posterPath, durationHintSec, preferredSeekSec) {
  let seekAt = 0.6;
  if (typeof preferredSeekSec === "number" && Number.isFinite(preferredSeekSec) && preferredSeekSec > 0) {
    if (durationHintSec && durationHintSec >= preferredSeekSec + 1.5) {
      seekAt = Number(preferredSeekSec.toFixed(2));
    } else if (durationHintSec && durationHintSec > 2) {
      seekAt = Math.min(preferredSeekSec, Math.max(0.5, Number((durationHintSec * 0.65).toFixed(2))));
    } else {
      seekAt = Math.min(preferredSeekSec, 4);
    }
  } else if (durationHintSec && durationHintSec > 2) {
    seekAt = Math.min(8, Math.max(0.5, Number((durationHintSec * 0.45).toFixed(2))));
  }
  try {
    await runFfmpegClipRender(
      [
        "-y",
        "-ss",
        String(seekAt),
        "-i",
        outputPath,
        "-vframes",
        "1",
        "-vf",
        "scale=240:-2",
        "-q:v",
        "6",
        posterPath
      ],
      1e4
    );
    const jpg = await fs5.promises.readFile(posterPath);
    if (!jpg || jpg.length < 256) return null;
    return jpg;
  } catch {
    return null;
  }
}
async function extractClipPosterBase64(outputPath, posterPath, durationHintSec, preferredSeekSec) {
  const jpg = await extractClipPosterBuffer(outputPath, posterPath, durationHintSec, preferredSeekSec);
  if (!jpg) return null;
  const b64 = jpg.toString("base64");
  return b64.length <= 12e3 ? b64 : null;
}
function buildClipFfmpegArgs(opts) {
  const {
    inputPath,
    audioInputPath,
    inputFormat,
    outputPath,
    aspect,
    cropMode = "letterbox",
    panRatio = 0.5,
    alreadyWatermarked,
    hasLogoMark,
    clipTitle,
    scoreLabel,
    sseofSec,
    startOffsetSec,
    durationSec,
    loudnorm = false
  } = opts;
  const outW = aspect === "9:16" ? 576 : 1024;
  const outH = aspect === "9:16" ? 1024 : 576;
  const hasSeparateAudio = Boolean(audioInputPath);
  const logoInputIdx = hasSeparateAudio ? 2 : 1;
  const audioMap = hasSeparateAudio ? "1:a?" : "0:a?";
  const ffArgs = ["-y", "-threads", "1"];
  const hasStartOffset = typeof startOffsetSec === "number" && Number.isFinite(startOffsetSec) && startOffsetSec > 0.1;
  if (sseofSec && sseofSec > 0) {
    ffArgs.push("-sseof", `-${sseofSec}`);
  } else if (hasStartOffset) {
    ffArgs.push("-ss", startOffsetSec.toFixed(2));
  }
  if (inputFormat === "ts") {
    ffArgs.push("-f", "mpegts");
  }
  ffArgs.push("-i", inputPath);
  if (hasSeparateAudio && audioInputPath) {
    if (sseofSec && sseofSec > 0) {
      ffArgs.push("-sseof", `-${sseofSec}`);
    } else if (hasStartOffset) {
      ffArgs.push("-ss", startOffsetSec.toFixed(2));
    }
    if (inputFormat === "ts") {
      ffArgs.push("-f", "mpegts");
    }
    ffArgs.push("-i", audioInputPath);
  }
  if (typeof durationSec === "number" && Number.isFinite(durationSec) && durationSec >= 3) {
    ffArgs.push("-t", String(Math.min(300, Math.round(durationSec))));
  }
  if (alreadyWatermarked) {
    const aspectFilter = `scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,setsar=1`;
    ffArgs.push(
      "-vf",
      aspectFilter,
      "-map",
      "0:v:0",
      "-map",
      audioMap,
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-tune",
      "zerolatency",
      "-crf",
      "23",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-ar",
      "44100",
      "-movflags",
      "+faststart",
      "-shortest",
      outputPath
    );
    return ffArgs;
  }
  if (hasLogoMark) {
    ffArgs.push("-i", LOGO_MARK_PATH);
  }
  const subText = clipTitle ? sanitizeClipText(clipTitle, 46) : "";
  const safeScore = scoreLabel ? sanitizeClipText(scoreLabel, 32) : "";
  const clampedPan = Math.max(0.12, Math.min(0.88, Number.isFinite(panRatio) ? panRatio : 0.5));
  let filterComplex = "";
  if (aspect === "9:16" && cropMode === "smart_pan") {
    filterComplex = `[0:v]scale=-2:1024:flags=bilinear,crop=576:1024:max(0\\,min(iw-576\\,(iw-576)*${clampedPan.toFixed(3)})):0,setsar=1[base]`;
  } else if (aspect === "9:16") {
    filterComplex = "[0:v]split=2[bg][fg];[bg]scale=144:256:force_original_aspect_ratio=increase,crop=144:256,boxblur=6:1,eq=brightness=-0.24,scale=576:1024:flags=bilinear,setsar=1[bgblur];[fg]scale=576:-2:force_original_aspect_ratio=decrease,setsar=1[fgscaled];[bgblur][fgscaled]overlay=(W-w)/2:(H-h)/2,setsar=1[base]";
  } else {
    filterComplex = `[0:v]scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,setsar=1[base]`;
  }
  if (hasLogoMark) {
    const wmDraw = buildDrawtextFilter({
      text: "RIFFAN TV",
      x: 64,
      y: 30,
      fontsize: 18,
      fontcolor: "white@0.97",
      bold: true,
      shadowcolor: "black@0.85",
      shadowx: 1,
      shadowy: 1
    });
    filterComplex += `;[base]drawbox=x=16:y=16:w=186:h=46:color=black@0.72:t=fill[boxed];[${logoInputIdx}:v]scale=32:32,format=rgba,colorchannelmixer=aa=0.96[wm];[boxed][wm]overlay=24:23[withlogo];[withlogo]${wmDraw}`;
  } else {
    const wmDraw = buildDrawtextFilter({
      text: "RIFFAN TV",
      x: 28,
      y: 28,
      fontsize: 20,
      fontcolor: "white@0.95",
      bold: true,
      shadowcolor: "black@0.8",
      shadowx: 1,
      shadowy: 1
    });
    filterComplex += `;[base]drawbox=x=16:y=16:w=148:h=42:color=black@0.72:t=fill,${wmDraw}`;
  }
  if (safeScore) {
    const estBoxW = Math.min(320, Math.max(134, safeScore.length * 10 + 32));
    const scoreDraw = buildDrawtextFilter({
      text: safeScore,
      x: `w-${estBoxW}`,
      y: 29,
      fontsize: 16,
      fontcolor: "white@0.98",
      bold: true,
      shadowcolor: "black@0.75",
      shadowx: 1,
      shadowy: 1
    });
    filterComplex += `,drawbox=x=w-${estBoxW}-16:y=16:w=${estBoxW}:h=42:color=0x05060C@0.88:t=fill,drawbox=x=w-${estBoxW}-16:y=16:w=4:h=42:color=0x10B981@0.95:t=fill,${scoreDraw}`;
  }
  if (subText) {
    const subDraw = buildDrawtextFilter({
      text: subText,
      x: 18,
      y: aspect === "9:16" ? "h-92" : "h-42",
      fontsize: 15,
      fontcolor: "white@0.94",
      bold: true,
      box: true,
      boxcolor: "black@0.72",
      boxborderw: 8
    });
    filterComplex += `,${subDraw}`;
  }
  filterComplex += ",null[vout]";
  ffArgs.push("-filter_complex", filterComplex, "-map", "[vout]", "-map", audioMap);
  if (loudnorm) {
    ffArgs.push("-af", "loudnorm=I=-16:TP=-1.5:LRA=11");
  }
  ffArgs.push(
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-tune",
    "zerolatency",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-ar",
    "44100",
    "-movflags",
    "+faststart",
    "-shortest",
    outputPath
  );
  return ffArgs;
}

// server/services/teamAutoGoalDvrService.ts
init_env();
import crypto4 from "crypto";
import { spawn as spawn8 } from "child_process";
import fs7 from "fs";
import os7 from "os";
import path6 from "path";

// server/services/streamSnifferService.ts
init_logger();

// server/services/visualStreamVerifier.ts
init_env();
import os6 from "os";
import { spawn as spawn7 } from "child_process";
init_logger();
var FRAME_W = 160;
var FRAME_H = 90;
var SINGLE_FRAME_BYTES = FRAME_W * FRAME_H * 3;
var MAX_CONCURRENT_VISUAL_PROBES = 4;
var VISUAL_PROBE_TIMEOUT_MS = 4200;
var visualHealthCache = new LruTtlCache(400, 45e3);
var activeVisualProbes = 0;
var visualProbeWaitQueue = [];
function acquireVisualProbeSlot(maxWaitMs = 3400) {
  if (activeVisualProbes < MAX_CONCURRENT_VISUAL_PROBES) {
    activeVisualProbes += 1;
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    let settled = false;
    const grant = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeVisualProbes += 1;
      resolve(true);
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      const idx = visualProbeWaitQueue.indexOf(grant);
      if (idx >= 0) visualProbeWaitQueue.splice(idx, 1);
      resolve(false);
    }, maxWaitMs);
    visualProbeWaitQueue.push(grant);
  });
}
function releaseVisualProbeSlot() {
  activeVisualProbes = Math.max(0, activeVisualProbes - 1);
  if (activeVisualProbes < MAX_CONCURRENT_VISUAL_PROBES) {
    const next = visualProbeWaitQueue.shift();
    if (next) next();
  }
}
function normalizeVisualCacheKey(rawUrl) {
  return String(rawUrl || "").trim();
}
function getCachedVisualStatus(rawUrl) {
  const key = normalizeVisualCacheKey(rawUrl);
  if (!key) return null;
  return visualHealthCache.get(key) || null;
}
function setCachedVisualStatus(rawUrl, result) {
  const key = normalizeVisualCacheKey(rawUrl);
  if (!key) return;
  visualHealthCache.set(key, result);
}
function analyzeVisualFramePair(rawBuffer, width = FRAME_W, height = FRAME_H) {
  const singleFrameBytes = width * height * 3;
  if (!rawBuffer || rawBuffer.length < singleFrameBytes) {
    return {
      status: "unknown",
      confidence: 0,
      reason: "Sin fotogramas decodificados para an\xE1lisis visual",
      metrics: {
        frameCount: 0,
        frameDiffRatio: 0,
        darkRatio: 0,
        pitchGreenRatio: 0,
        scoreboardHudScore: 0,
        colorBarScore: 0
      }
    };
  }
  const hasSecondFrame = rawBuffer.length >= singleFrameBytes * 2;
  const frameCount = hasSecondFrame ? 2 : 1;
  const f1 = rawBuffer.subarray(0, singleFrameBytes);
  const f2 = hasSecondFrame ? rawBuffer.subarray(singleFrameBytes, singleFrameBytes * 2) : f1;
  const totalPixels = width * height;
  const pitchYStart = Math.floor(height * 0.2);
  const pitchYEnd = Math.floor(height * 0.92);
  const pitchTotalPixels = Math.max(1, (pitchYEnd - pitchYStart) * width);
  let darkPixels = 0;
  let coolDarkGlowPixels = 0;
  let warmChromaticPixels = 0;
  let pitchGreenPixels = 0;
  let vividBluePixels = 0;
  let vividGreenPixels = 0;
  let otherChromaticPixels = 0;
  let diffSum = 0;
  let hudEdgeHits = 0;
  let hudSamples = 0;
  const colUniformHits = new Array(width).fill(0);
  for (let y = 0; y < height; y++) {
    const inPitchZone = y >= pitchYStart && y < pitchYEnd;
    const inHudBand = y >= 3 && y <= Math.floor(height * 0.18) || y >= Math.floor(height * 0.82) && y <= height - 3;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      const r = f2[idx];
      const g = f2[idx + 1];
      const b = f2[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const chromaDiff = Math.max(r, g, b) - Math.min(r, g, b);
      const isSyntheticNeonGreen = g >= 188 && r < 110 && b < 110 || g >= 155 && g - Math.max(r, b) >= 52 && Math.abs(r - b) <= 45 || g - Math.max(r, b) > 95 && b < 85;
      const isVividBlueOrCyan = b >= 145 && b > r + 65 && r < 85 || b >= 132 && g >= 115 && b > r + 32 && g > r + 18 && r < 140;
      const isWarmChromatic = r >= 102 && r > b + 20 && r >= g - 12;
      if (isWarmChromatic) {
        warmChromaticPixels += 1;
      }
      if (lum < 34) {
        darkPixels += 1;
      } else if (isVividBlueOrCyan) {
        vividBluePixels += 1;
      } else if (isSyntheticNeonGreen) {
        vividGreenPixels += 1;
      } else if (lum < 150 && b >= r + 4 && r < 122 && chromaDiff <= 70) {
        coolDarkGlowPixels += 1;
      } else if (!(lum >= 185 && chromaDiff <= 45)) {
        otherChromaticPixels += 1;
      }
      if (inPitchZone) {
        const isNaturalTurfGreen = !isSyntheticNeonGreen && g > r + 9 && g > b + 12 && g >= 54 && g <= 198 && r >= 24 && r <= 158 && b >= 18 && b <= 145 && !(r <= 24 && b <= 24 && g >= 62 && g <= 104);
        if (isNaturalTurfGreen) {
          pitchGreenPixels += 1;
        }
      }
      if (hasSecondFrame) {
        const dr = Math.abs(r - f1[idx]);
        const dg = Math.abs(g - f1[idx + 1]);
        const db = Math.abs(b - f1[idx + 2]);
        diffSum += (dr + dg + db) / (3 * 255);
      }
      if (inHudBand && x > 3 && x < width - 3) {
        const inCornerOrTopBar = x <= Math.floor(width * 0.48) || x >= Math.floor(width * 0.62);
        if (inCornerOrTopBar) {
          hudSamples += 1;
          const prevIdx = idx - 3;
          const prevLum = 0.299 * f2[prevIdx] + 0.587 * f2[prevIdx + 1] + 0.114 * f2[prevIdx + 2];
          if (Math.abs(lum - prevLum) >= 48) {
            hudEdgeHits += 1;
          }
        }
      }
      if (y > 4 && y < height - 4) {
        const aboveIdx = ((y - 1) * width + x) * 3;
        const deltaV = Math.abs(r - f2[aboveIdx]) + Math.abs(g - f2[aboveIdx + 1]) + Math.abs(b - f2[aboveIdx + 2]);
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (deltaV <= 6 && (sat >= 65 || lum >= 220)) {
          colUniformHits[x] += 1;
        }
      }
    }
  }
  const frameDiffRatio = hasSecondFrame ? diffSum / totalPixels : 0.05;
  const darkRatio = darkPixels / totalPixels;
  const coolDarkGlowRatio = coolDarkGlowPixels / totalPixels;
  const warmChromaticRatio = warmChromaticPixels / totalPixels;
  const darkOrCoolSlateRatio = darkRatio + coolDarkGlowRatio;
  const pitchGreenRatio = pitchGreenPixels / pitchTotalPixels;
  const vividBlueRatio = vividBluePixels / totalPixels;
  const vividGreenRatio = vividGreenPixels / totalPixels;
  const otherChromaticRatio = otherChromaticPixels / totalPixels;
  const scoreboardHudScore = hudSamples > 0 ? Math.min(1, hudEdgeHits / hudSamples * 4.5) : 0;
  let uniformCols = 0;
  for (let x = 0; x < width; x++) {
    if (colUniformHits[x] / Math.max(1, height - 10) >= 0.78) {
      uniformCols += 1;
    }
  }
  const colorBarScore = uniformCols / width;
  const metrics = {
    frameCount,
    frameDiffRatio: Number(frameDiffRatio.toFixed(4)),
    darkRatio: Number(darkRatio.toFixed(4)),
    pitchGreenRatio: Number(pitchGreenRatio.toFixed(4)),
    scoreboardHudScore: Number(scoreboardHudScore.toFixed(4)),
    colorBarScore: Number(colorBarScore.toFixed(4)),
    vividBlueRatio: Number(vividBlueRatio.toFixed(4)),
    vividGreenRatio: Number(vividGreenRatio.toFixed(4)),
    coolDarkGlowRatio: Number(coolDarkGlowRatio.toFixed(4)),
    warmChromaticRatio: Number(warmChromaticRatio.toFixed(4)),
    otherChromaticRatio: Number(otherChromaticRatio.toFixed(4))
  };
  const isStatic = hasSecondFrame && frameDiffRatio < 0.015;
  if (colorBarScore >= 0.45) {
    return {
      status: "slate_waiting",
      confidence: 0.94,
      reason: "Cartel de ajuste / barras de color detectadas",
      metrics
    };
  }
  if (darkOrCoolSlateRatio >= 0.7 && pitchGreenRatio < 0.04 && warmChromaticRatio < 0.018 && vividBlueRatio >= 5e-3 && otherChromaticRatio < 0.16 && frameDiffRatio < 0.12) {
    return {
      status: "slate_waiting",
      confidence: 0.95,
      reason: "Cartel de espera detectado (\xABLa transmisi\xF3n comenzar\xE1 pronto\xBB)",
      metrics
    };
  }
  if (darkOrCoolSlateRatio >= 0.65 && pitchGreenRatio < 0.06 && warmChromaticRatio < 0.022 && vividGreenRatio >= 6e-3 && otherChromaticRatio < 0.16 && frameDiffRatio < 0.12) {
    return {
      status: "slate_waiting",
      confidence: 0.96,
      reason: "Cartel verde de espera detectado (\xABEspere por favor \xB7 La transmisi\xF3n comenzar\xE1 pronto\xBB)",
      metrics
    };
  }
  if (darkRatio >= 0.84 && pitchGreenRatio < 0.03 && otherChromaticRatio < 0.1) {
    return {
      status: "slate_waiting",
      confidence: 0.92,
      reason: "Cartel oscuro o pantalla sin emisi\xF3n deportiva activa",
      metrics
    };
  }
  if (darkRatio >= 0.88 && pitchGreenRatio < 0.04) {
    return {
      status: "slate_waiting",
      confidence: 0.9,
      reason: "Pantalla en negro o sin emisi\xF3n de v\xEDdeo activa",
      metrics
    };
  }
  if (hasSecondFrame && darkRatio >= 0.5 && pitchGreenRatio < 0.14 && warmChromaticRatio < 0.022 && frameDiffRatio < 0.048) {
    return {
      status: "slate_waiting",
      confidence: 0.93,
      reason: "Cartel de espera sobre fondo negro detectado (La transmisi\xF3n comenzar\xE1 pronto)",
      metrics
    };
  }
  if (isStatic && warmChromaticRatio < 0.022 && (darkRatio >= 0.36 || pitchGreenRatio < 0.1)) {
    return {
      status: "slate_waiting",
      confidence: 0.92,
      reason: "Cartel est\xE1tico de espera (La transmisi\xF3n comenzar\xE1 pronto)",
      metrics
    };
  }
  if (hasSecondFrame && pitchGreenRatio < 0.03 && warmChromaticRatio < 0.022 && frameDiffRatio < 0.024) {
    return {
      status: "slate_waiting",
      confidence: 0.89,
      reason: "Cartel de espera o cuenta atr\xE1s sin c\xE9sped ni emisi\xF3n activa",
      metrics
    };
  }
  if (isStatic && frameDiffRatio < 5e-3) {
    return {
      status: "slate_waiting",
      confidence: 0.86,
      reason: "Se\xF1al congelada o imagen fija sin movimiento",
      metrics
    };
  }
  const isMoving = !hasSecondFrame || frameDiffRatio >= 0.015;
  if (isMoving && (pitchGreenRatio >= 0.16 || pitchGreenRatio >= 0.085 && scoreboardHudScore >= 0.18)) {
    const conf = Math.min(
      0.98,
      0.62 + Math.min(0.24, pitchGreenRatio * 0.65) + Math.min(0.14, scoreboardHudScore * 0.25)
    );
    return {
      status: "live_match",
      confidence: Number(conf.toFixed(2)),
      reason: scoreboardHudScore >= 0.18 ? "Partido en directo verificado (c\xE9sped, movimiento y marcador TV)" : "Partido en directo verificado (terreno de juego en movimiento)",
      metrics
    };
  }
  return {
    status: "live_broadcast_other",
    confidence: 0.68,
    reason: "Emisi\xF3n en movimiento (previa, estudio o pausa comercial)",
    metrics
  };
}
function getTrustedLocalOrigin() {
  const port = Number(ENV.port) || 3e3;
  return `http://127.0.0.1:${port}`;
}
var ALLOWED_LOCAL_PROXY_PREFIXES = [
  "/api/hls-proxy",
  "/api/providers/live/",
  "/api/dvb-live/",
  "/api/iptv/live/",
  "/api/belix/stream/",
  "/api/vod-manifest/"
];
async function resolveSafeVisualProbeTarget(rawUrl) {
  let clean = String(rawUrl || "").trim();
  if (!clean) return null;
  const localOrigin = getTrustedLocalOrigin();
  const localhostOrigin = `http://localhost:${Number(ENV.port) || 3e3}`;
  if (clean.startsWith(`${localOrigin}/api/`)) {
    clean = clean.slice(localOrigin.length);
  } else if (clean.startsWith(`${localhostOrigin}/api/`)) {
    clean = clean.slice(localhostOrigin.length);
  }
  if (clean.startsWith("/api/")) {
    const allowedPrefix = ALLOWED_LOCAL_PROXY_PREFIXES.some((p) => clean.startsWith(p));
    if (!allowedPrefix) return null;
    if (clean.startsWith("/api/hls-proxy")) {
      try {
        const parsed = new URL(clean, "http://localhost");
        const innerUrl = parsed.searchParams.get("url") || "";
        const innerRef = parsed.searchParams.get("referer") || "";
        if (innerUrl) {
          const check2 = await validateSafeOutboundUrl(innerUrl);
          if (!check2.safe) return null;
          if (innerRef) {
            const refCheck = await validateSafeOutboundUrl(innerRef).catch(() => null);
            if (!refCheck || !refCheck.safe) {
            }
          }
        }
      } catch {
        return null;
      }
    }
    const cleanWithProbe = clean.includes("probe=1") ? clean : `${clean}${clean.includes("?") ? "&" : "?"}probe=1`;
    return {
      probeUrl: `${getTrustedLocalOrigin()}${cleanWithProbe}`,
      headers: {
        "User-Agent": CHROME_UA,
        "x-riffan-probe": "1",
        Accept: "*/*"
      }
    };
  }
  const check = await validateSafeOutboundUrl(clean);
  if (!check.safe) return null;
  const ref = resolveKnownUpstreamReferer(check.url.href) || `${check.url.origin}/`;
  return {
    probeUrl: check.url.href,
    headers: {
      "User-Agent": getPreferredUpstreamUa(check.url.href),
      Referer: ref,
      Accept: "*/*"
    }
  };
}
async function resolveLatestHlsSegmentForVisualProbe(playlistUrl, headers, isLocal, depth = 0) {
  if (depth > 2) return null;
  try {
    const res = isLocal ? await fetch(playlistUrl, { headers, signal: AbortSignal.timeout(1800) }) : await streamingFetch(playlistUrl, { headers, timeoutMs: 1800 });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text.includes("#EXTM3U")) return null;
    if (/#EXT-X-KEY:/i.test(text)) {
      return { inputUrl: playlistUrl, encrypted: true };
    }
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
    if (lines.length === 0) return null;
    if (text.includes("#EXT-X-STREAM-INF")) {
      const subUrl = new URL(lines[0], res.url || playlistUrl).href;
      if (!isLocal) {
        const subSafe = await validateSafeOutboundUrl(subUrl);
        if (!subSafe.safe) return null;
      }
      return resolveLatestHlsSegmentForVisualProbe(subUrl, headers, isLocal, depth + 1);
    }
    return { inputUrl: res.url || playlistUrl, encrypted: false };
  } catch {
    return null;
  }
}
function decodeTwoSmallRgbFrames(inputUrl, headers) {
  return new Promise((resolve) => {
    const headerLines = Object.entries(headers).filter(([k, v]) => k && v && !/[\r\n]/.test(k) && !/[\r\n]/.test(v)).map(([k, v]) => `${k}: ${v}`).join("\r\n");
    const args = ["-y", "-loglevel", "error", "-threads", "1"];
    if (headerLines) {
      args.push("-headers", `${headerLines}\r
`);
    }
    const isHlsInput = /\.m3u8(\?|$)|\/api\/(?:providers\/live|hls-proxy|dvb-live|iptv\/live|belix\/stream)/i.test(
      inputUrl
    );
    args.push("-rw_timeout", "2600000");
    if (isHlsInput) {
      args.push("-live_start_index", "-2");
    }
    args.push(
      "-i",
      inputUrl,
      "-t",
      "1.7",
      "-vf",
      `fps=1.2,scale=${FRAME_W}:${FRAME_H}:flags=fast_bilinear`,
      "-vframes",
      "2",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgb24",
      "pipe:1"
    );
    const child = spawn7(FFMPEG_BIN, args, { stdio: ["ignore", "pipe", "pipe"] });
    try {
      if (child.pid) os6.setPriority(child.pid, 15);
    } catch {
    }
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    const finish = (buf) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(buf);
    };
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
      }
      const partial = Buffer.concat(chunks);
      finish(partial.length >= SINGLE_FRAME_BYTES ? partial : null);
    }, VISUAL_PROBE_TIMEOUT_MS);
    child.stdout?.on("data", (chunk) => {
      totalBytes += chunk.byteLength;
      chunks.push(chunk);
      if (totalBytes >= SINGLE_FRAME_BYTES * 2) {
        try {
          child.kill("SIGKILL");
        } catch {
        }
        finish(Buffer.concat(chunks).subarray(0, SINGLE_FRAME_BYTES * 2));
      }
    });
    child.on("error", () => finish(null));
    child.on("close", () => {
      const full = Buffer.concat(chunks);
      finish(full.length >= SINGLE_FRAME_BYTES ? full : null);
    });
  });
}
async function probeVisualStreamHealth(opts) {
  const startedAt = Date.now();
  const rawUrl = String(opts.resolvedStreamUrl || opts.sourceUrl || "").trim();
  const cacheKey = normalizeVisualCacheKey(opts.sourceUrl || rawUrl);
  if (!rawUrl || opts.resolverType === "youtube" || opts.resolverType === "web_embed") {
    return {
      status: "unknown",
      confidence: 0,
      reason: "Se\xF1al no compatible con an\xE1lisis de v\xEDdeo directo",
      checkedAt: Date.now(),
      latencyMs: 0
    };
  }
  if (!opts.force) {
    const cached = getCachedVisualStatus(cacheKey) || getCachedVisualStatus(rawUrl);
    if (cached) {
      return cached;
    }
  }
  if (process.env.VITEST) {
    return {
      status: "unknown",
      confidence: 0,
      reason: "Test mode skip",
      checkedAt: Date.now(),
      latencyMs: 0
    };
  }
  const acquired = await acquireVisualProbeSlot(4200);
  if (!acquired) {
    return {
      status: "unknown",
      confidence: 0,
      reason: "Cola de an\xE1lisis visual agotada temporalmente",
      checkedAt: Date.now(),
      latencyMs: Date.now() - startedAt
    };
  }
  try {
    const target = await resolveSafeVisualProbeTarget(rawUrl);
    if (!target) {
      return {
        status: "unknown",
        confidence: 0,
        reason: "Origen no verificable por sonda visual",
        checkedAt: Date.now(),
        latencyMs: Date.now() - startedAt
      };
    }
    const isLocal = target.probeUrl.startsWith(getTrustedLocalOrigin());
    const looksLikeSportsPortal = !isLocal && !/\.m3u8(\?|$)/i.test(target.probeUrl) && (opts.resolverType === "sports_channel" || /\.(php|html?)(\?|$)/i.test(target.probeUrl) || /(?:streamxhd|footunder|tilinhd|rojadirect)/i.test(target.probeUrl));
    if (looksLikeSportsPortal) {
      const extracted = await extractLiveSportsHlsDirect(
        target.probeUrl,
        AbortSignal.timeout(2500)
      ).catch(() => null);
      if (extracted?.isBrokenGreenFeed) {
        const res = {
          status: "slate_waiting",
          confidence: 0.96,
          reason: "Se\xF1al rota o pantalla de espera sin v\xEDdeo activo",
          checkedAt: Date.now(),
          latencyMs: Date.now() - startedAt
        };
        setCachedVisualStatus(cacheKey, res);
        return res;
      }
      if (!extracted?.streamUrl) {
        return {
          status: "unknown",
          confidence: 0,
          reason: "No se pudo resolver flujo HLS directo desde el portal deportivo",
          checkedAt: Date.now(),
          latencyMs: Date.now() - startedAt
        };
      }
      const extractedCheck = await validateSafeOutboundUrl(extracted.streamUrl);
      if (!extractedCheck.safe) {
        return {
          status: "unknown",
          confidence: 0,
          reason: "Flujo resuelto fuera de ruta segura",
          checkedAt: Date.now(),
          latencyMs: Date.now() - startedAt
        };
      }
      target.probeUrl = extractedCheck.url.href;
      if (extracted.referer) {
        target.headers.Referer = extracted.referer;
      }
    }
    let ffmpegInputUrl = target.probeUrl;
    if (/\.m3u8(\?|$)/i.test(target.probeUrl) || isLocal) {
      const playlistCheck = await resolveLatestHlsSegmentForVisualProbe(
        target.probeUrl,
        target.headers,
        isLocal
      );
      if (playlistCheck?.encrypted) {
        const res = {
          status: "unknown",
          confidence: 0,
          reason: "Stream cifrado (#EXT-X-KEY); an\xE1lisis omitido sin corte",
          checkedAt: Date.now(),
          latencyMs: Date.now() - startedAt
        };
        setCachedVisualStatus(cacheKey, res);
        return res;
      }
      if (playlistCheck?.inputUrl) {
        ffmpegInputUrl = playlistCheck.inputUrl;
      }
    }
    const frameBuf = await decodeTwoSmallRgbFrames(
      ffmpegInputUrl,
      isLocal ? {} : target.headers
    );
    if (!frameBuf) {
      return {
        status: "unknown",
        confidence: 0,
        reason: "No se pudieron extraer fotogramas dentro del presupuesto de tiempo",
        checkedAt: Date.now(),
        latencyMs: Date.now() - startedAt
      };
    }
    const analyzed = analyzeVisualFramePair(frameBuf);
    const result = {
      status: analyzed.status,
      confidence: analyzed.confidence,
      reason: analyzed.reason,
      checkedAt: Date.now(),
      latencyMs: Date.now() - startedAt,
      metrics: analyzed.metrics
    };
    setCachedVisualStatus(cacheKey, result);
    if (rawUrl !== cacheKey) {
      setCachedVisualStatus(rawUrl, result);
    }
    return result;
  } catch (err) {
    logger.debug({ err: err?.message }, "visual_stream_probe_skipped");
    return {
      status: "unknown",
      confidence: 0,
      reason: "Sonda visual omitida",
      checkedAt: Date.now(),
      latencyMs: Date.now() - startedAt
    };
  } finally {
    releaseVisualProbeSlot();
  }
}

// server/extractors/h264FrameValidator.ts
var FRAME_W2 = 160;
var FRAME_H2 = 90;
var FRAME_BYTES = FRAME_W2 * FRAME_H2 * 3;
var liveFrameHealthCache = new LruTtlCache(350, 9e4);
function validateH264StreamBuffer(sampleBuf) {
  if (!sampleBuf || sampleBuf.length < 4096) {
    return { valid: false, reason: "buffer_too_small" };
  }
  const headText = sampleBuf.subarray(0, Math.min(sampleBuf.length, 96)).toString("utf8").trimStart();
  if (/^(<!doctype|<html\b|<head\b|<body\b|\{)/i.test(headText)) {
    return { valid: false, reason: "html_or_json_error_payload" };
  }
  let hasAlignedTsSync = false;
  const syncSearchLimit = Math.min(sampleBuf.length - 377, 1024);
  for (let i = 0; i <= syncSearchLimit; i++) {
    if (sampleBuf[i] === 71 && sampleBuf[i + 188] === 71 && sampleBuf[i + 376] === 71) {
      hasAlignedTsSync = true;
      break;
    }
  }
  const hasLooseTsSync = hasAlignedTsSync || sampleBuf[0] === 71 && sampleBuf.length > 188 && sampleBuf[188] === 71;
  const hasMp4Box = sampleBuf.includes(Buffer.from("ftyp")) || sampleBuf.includes(Buffer.from("moof")) || sampleBuf.includes(Buffer.from("styp")) || sampleBuf.includes(Buffer.from("sidx"));
  if (!hasLooseTsSync && !hasMp4Box) {
    return { valid: false, reason: "missing_ts_or_mp4_sync" };
  }
  const probeSlice = sampleBuf.subarray(0, Math.min(sampleBuf.length, 4096));
  if (new Set(probeSlice).size <= 4) {
    return { valid: false, reason: "flat_corrupt_buffer" };
  }
  return { valid: true };
}
async function fetchManifestSnippet(url, referer) {
  try {
    const res = await streamingFetch(url, {
      headers: { Referer: referer, "User-Agent": CHROME_UA, Accept: "*/*" },
      timeoutMs: 2800
    });
    if (res.ok) {
      return { text: await res.text(), finalUrl: res.url || url };
    }
  } catch {
  }
  const fb = await curlGetText(url, { Referer: referer, "User-Agent": CHROME_UA }, 4).catch(
    () => ({ text: "", effectiveUrl: url })
  );
  return { text: fb.text, finalUrl: fb.effectiveUrl || url };
}
async function verifyM3u8HasCleanVideoFrame(m3uText, m3uUrl, referer, depth = 0) {
  const cached = liveFrameHealthCache.get(m3uUrl);
  if (cached !== void 0) {
    return cached;
  }
  try {
    if (!m3uText || !m3uText.includes("#EXTM3U") || /nosignal/i.test(m3uText)) {
      liveFrameHealthCache.set(m3uUrl, false);
      return false;
    }
    if (/#EXT-X-KEY:/i.test(m3uText)) {
      liveFrameHealthCache.set(m3uUrl, true);
      return true;
    }
    const segLines = m3uText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
    if (segLines.length === 0) {
      liveFrameHealthCache.set(m3uUrl, false);
      return false;
    }
    if (m3uText.includes("#EXT-X-STREAM-INF") && depth < 2) {
      const subUrl = new URL(segLines[0], m3uUrl).href;
      const sub = await fetchManifestSnippet(subUrl, referer);
      if (!sub.text.includes("#EXTM3U")) {
        liveFrameHealthCache.set(m3uUrl, false);
        return false;
      }
      const ok = await verifyM3u8HasCleanVideoFrame(sub.text, sub.finalUrl || subUrl, referer, depth + 1);
      liveFrameHealthCache.set(m3uUrl, ok);
      return ok;
    }
    const chosenRel = segLines.length >= 2 ? segLines[segLines.length - 2] : segLines[segLines.length - 1];
    const segUrl = new URL(chosenRel, m3uUrl).href;
    if (/\.m3u8(\?|$)/i.test(segUrl) && depth < 2) {
      const sub = await fetchManifestSnippet(segUrl, referer);
      if (sub.text.includes("#EXTM3U")) {
        const ok = await verifyM3u8HasCleanVideoFrame(sub.text, sub.finalUrl || segUrl, referer, depth + 1);
        liveFrameHealthCache.set(m3uUrl, ok);
        return ok;
      }
      liveFrameHealthCache.set(m3uUrl, false);
      return false;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1800);
    const chunks = [];
    let totalBytes = 0;
    let httpStatus = 0;
    let transportError = false;
    try {
      const resp = await streamingFetch(segUrl, {
        headers: {
          Referer: referer,
          "User-Agent": CHROME_UA,
          Accept: "*/*",
          Range: "bytes=0-24575"
        },
        signal: ctrl.signal,
        timeoutMs: 1800
      });
      httpStatus = resp.status;
      if (!resp.ok || !resp.body) {
        clearTimeout(timer);
        if (httpStatus >= 400 && httpStatus !== 416) {
          liveFrameHealthCache.set(m3uUrl, false);
          return false;
        }
        liveFrameHealthCache.set(m3uUrl, true);
        return true;
      }
      const reader = resp.body.getReader();
      while (totalBytes < 16384) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(Buffer.from(value));
        totalBytes += value.byteLength;
      }
      ctrl.abort();
    } catch {
      transportError = true;
    } finally {
      clearTimeout(timer);
    }
    const sampleBuf = Buffer.concat(chunks);
    if (transportError && sampleBuf.length < 4096) {
      return true;
    }
    const bufCheck = validateH264StreamBuffer(sampleBuf);
    if (!bufCheck.valid) {
      liveFrameHealthCache.set(m3uUrl, false);
      return false;
    }
    if (!process.env.VITEST && process.env.NODE_ENV !== "test") {
      const visualCheck = await probeVisualStreamHealth({
        sourceUrl: m3uUrl,
        force: true
      }).catch(() => null);
      if (visualCheck?.status === "slate_waiting") {
        liveFrameHealthCache.set(m3uUrl, false);
        return false;
      }
    }
    liveFrameHealthCache.set(m3uUrl, true);
    return true;
  } catch {
    return true;
  }
}

// server/extractors/sportsExtractor.ts
function healUpstreamSportsDomain(rawUrl) {
  return rawUrl.replace(/\/\/(?:doc|dog)\.tilinhd\.lol\b/gi, "//pig.footunder.online");
}
function decodeStreamXhdPlaybackUrl(html) {
  try {
    const blockMatch = html.match(
      /var\s+playbackURL\s*=\s*""[\s\S]*?function\s+([A-Za-z0-9_$]+)\s*\(\)\s*\{\s*return\s+(\d+)\s*;\s*\}\s*function\s+([A-Za-z0-9_$]+)\s*\(\)\s*\{\s*return\s+(\d+)\s*;\s*\}/
    );
    if (!blockMatch) return null;
    const k = Number(blockMatch[2]) + Number(blockMatch[4]);
    const arrMatch = blockMatch[0].match(/\[\s*\[\s*\d+\s*,\s*"[^"]+"\s*\][\s\S]*?\]\s*\]/);
    if (!arrMatch) return null;
    const arr = JSON.parse(arrMatch[0]);
    arr.sort((a, b) => a[0] - b[0]);
    let out = "";
    for (const [, b64] of arr) {
      const digits = Buffer.from(b64, "base64").toString("utf8").replace(/\D/g, "");
      if (!digits) continue;
      out += String.fromCharCode(parseInt(digits, 10) - k);
    }
    return out.startsWith("http") ? out : null;
  } catch {
    return null;
  }
}
function decodeSportsPlaystreamEconfig(econfig) {
  try {
    const order = [2, 0, 3, 1];
    const s1 = Buffer.from(econfig, "base64").toString("binary");
    const chunkLen = Math.ceil(s1.length / 4);
    const chunks = [];
    for (let i = 0; i < 4; i++) {
      chunks.push(s1.slice(i * chunkLen, (i + 1) * chunkLen));
    }
    const reordered = [];
    for (let i = 0; i < 4; i++) {
      const part = String(chunks[i] || "");
      const cleanPart = part.slice(0, 3) + part.slice(4);
      reordered[order[i]] = Buffer.from(cleanPart, "base64").toString("binary");
    }
    const jsonText = Buffer.from(reordered.join(""), "base64").toString("utf8");
    return JSON.parse(jsonText);
  } catch {
    return null;
  }
}
var verifiedCleanFrameCache = /* @__PURE__ */ new Map();
var resolvedSportsDirectCache = /* @__PURE__ */ new Map();
var inFlightSportsDirect = /* @__PURE__ */ new Map();
async function verifyCleanFrameCached(m3u, m3uUrl, referer) {
  const now = Date.now();
  const cached = verifiedCleanFrameCache.get(m3uUrl);
  const ttlMs = cached?.ok ? 12e4 : 45e3;
  if (cached && now - cached.ts < ttlMs) {
    return cached.ok;
  }
  const ok = await verifyM3u8HasCleanVideoFrame(m3u, m3uUrl, referer);
  if (verifiedCleanFrameCache.size > 160) verifiedCleanFrameCache.clear();
  verifiedCleanFrameCache.set(m3uUrl, { ok, ts: now });
  return ok;
}
async function fetchSportsHtmlHopWithUrl(url, referer, signal) {
  try {
    const res = await streamingFetch(url, {
      headers: {
        Referer: referer,
        "User-Agent": CHROME_UA,
        Accept: "text/html,application/xhtml+xml,*/*;q=0.9"
      },
      timeoutMs: 2600,
      signal
    });
    if (res.ok) return { text: await res.text(), finalUrl: res.url || url };
  } catch (err) {
    if (signal?.aborted || err?.name === "AbortError") throw err;
  }
  const fb = await curlGetText(
    url,
    { Referer: referer, "User-Agent": CHROME_UA },
    3,
    false,
    false,
    signal
  ).catch((err) => {
    if (signal?.aborted || err?.name === "AbortError") throw err;
    return { text: "", effectiveUrl: url };
  });
  return { text: fb.text, finalUrl: fb.effectiveUrl || url };
}
function raceWithAbort(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException("The operation was aborted.", "AbortError"));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new DOMException("The operation was aborted.", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}
async function extractLiveSportsHlsDirect(initialUrl, signal) {
  if (signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }
  const normalizedInitial = healUpstreamSportsDomain(initialUrl);
  const now = Date.now();
  const cachedDirect = resolvedSportsDirectCache.get(normalizedInitial);
  if (cachedDirect && now - cachedDirect.ts < 45e3) {
    return cachedDirect.result;
  }
  const inflight = inFlightSportsDirect.get(normalizedInitial);
  if (inflight) return raceWithAbort(inflight, signal);
  const job = extractLiveSportsHlsDirectUncached(normalizedInitial, signal).then((res) => {
    if (res && res.streamUrl) {
      if (resolvedSportsDirectCache.size > 120) resolvedSportsDirectCache.clear();
      resolvedSportsDirectCache.set(normalizedInitial, { result: res, ts: Date.now() });
    }
    return res;
  }).finally(() => {
    inFlightSportsDirect.delete(normalizedInitial);
  });
  inFlightSportsDirect.set(normalizedInitial, job);
  return raceWithAbort(job, signal);
}
async function extractLiveSportsHlsDirectUncached(initialUrl, signal) {
  let currentUrl = healUpstreamSportsDomain(initialUrl);
  let currentReferer = "https://www.rojadirectv.live/";
  try {
    currentReferer = new URL(currentUrl).origin + "/";
  } catch {
  }
  for (let hop = 0; hop < 7; hop++) {
    if (signal?.aborted) {
      throw new DOMException("The operation was aborted.", "AbortError");
    }
    currentUrl = healUpstreamSportsDomain(currentUrl);
    const { text: html, finalUrl: resolvedHtmlUrl } = await fetchSportsHtmlHopWithUrl(
      currentUrl,
      currentReferer,
      signal
    );
    if (!html) break;
    if (resolvedHtmlUrl) currentUrl = healUpstreamSportsDomain(resolvedHtmlUrl);
    if (html.includes("var playbackURL=")) {
      const streamXhdM3u = decodeStreamXhdPlaybackUrl(html);
      if (streamXhdM3u) {
        const refOrigin = new URL(currentUrl).origin + "/";
        const { text: checkM3u, finalUrl: finalM3uUrl } = await fetchSportsHtmlHopWithUrl(
          streamXhdM3u,
          refOrigin,
          signal
        );
        const resolvedM3u = finalM3uUrl || streamXhdM3u;
        if (checkM3u.includes("#EXTM3U")) {
          const frameOk = await verifyCleanFrameCached(checkM3u, resolvedM3u, refOrigin);
          if (!frameOk) {
            return {
              streamUrl: "",
              referer: refOrigin,
              isDirectMp4: false,
              isBrokenGreenFeed: true
            };
          }
          return {
            streamUrl: resolvedM3u,
            referer: refOrigin,
            isDirectMp4: false,
            verifiedClean: true
          };
        }
      }
      return null;
    }
    const econfigMatch = html.match(/window\._econfig\s*=\s*['"]([^'"]+)['"]/);
    if (econfigMatch && econfigMatch[1]) {
      const cfg = decodeSportsPlaystreamEconfig(econfigMatch[1]);
      const rawCandidate = cfg?.stream_url_nop2p || cfg?.stream_url || "";
      if (rawCandidate) {
        const origin = new URL(currentUrl).origin;
        const b64Std = Buffer.from(rawCandidate).toString("base64");
        const b64Url = Buffer.from(rawCandidate).toString("base64url");
        const candidateTargets = rawCandidate.startsWith("http") ? [
          {
            url: `${origin}/playstream.php?stream_tv=${b64Std}`,
            ref: currentUrl
          },
          ...b64Url !== b64Std ? [{ url: `${origin}/playstream.php?stream_tv=${b64Url}`, ref: currentUrl }] : []
        ] : [{ url: new URL(rawCandidate, currentUrl).href, ref: currentUrl }];
        if (!origin.includes("pig.footunder.online") && rawCandidate.startsWith("http")) {
          candidateTargets.push({
            url: `https://pig.footunder.online/playstream.php?stream_tv=${b64Std}`,
            ref: "https://pig.footunder.online/playstream.php"
          });
        }
        if (rawCandidate.startsWith("http") && /\.m3u8(\?|$)/i.test(rawCandidate)) {
          candidateTargets.push({
            url: rawCandidate,
            ref: currentUrl
          });
        }
        let sawM3uButScrambled = false;
        const settled = await Promise.allSettled(
          candidateTargets.map(async (cand) => {
            const { text: checkM3u, finalUrl: finalCandUrl } = await fetchSportsHtmlHopWithUrl(
              cand.url,
              cand.ref,
              signal
            );
            const resolvedCand = finalCandUrl || cand.url;
            if (!checkM3u.includes("#EXTM3U")) return null;
            const frameOk = await verifyCleanFrameCached(checkM3u, resolvedCand, cand.ref);
            if (!frameOk) {
              sawM3uButScrambled = true;
              return null;
            }
            return {
              streamUrl: resolvedCand,
              referer: cand.ref,
              isDirectMp4: false,
              verifiedClean: true
            };
          })
        );
        for (const entry of settled) {
          if (entry.status === "fulfilled" && entry.value) {
            return entry.value;
          }
        }
        if (sawM3uButScrambled) {
          return {
            streamUrl: "",
            referer: currentUrl,
            isDirectMp4: false,
            isBrokenGreenFeed: true
          };
        }
      }
      return null;
    }
    const directM3u8Match = html.match(
      /(?:source|file|src|streamUrl)\s*:\s*['"](https?:\/\/[^'"]+\.m3u8[^'"]*)['"]/i
    );
    if (directM3u8Match && directM3u8Match[1] && !isBlockedAdUrl(directM3u8Match[1])) {
      const m3uCandidate = directM3u8Match[1];
      const { text: checkM3u, finalUrl: finalM3uUrl } = await fetchSportsHtmlHopWithUrl(
        m3uCandidate,
        currentUrl
      );
      const resolvedM3u = finalM3uUrl || m3uCandidate;
      let verifiedClean = false;
      if (checkM3u.includes("#EXTM3U")) {
        const frameOk = await verifyCleanFrameCached(checkM3u, resolvedM3u, currentUrl);
        if (!frameOk) {
          return {
            streamUrl: "",
            referer: currentUrl,
            isDirectMp4: false,
            isBrokenGreenFeed: true
          };
        }
        verifiedClean = true;
      }
      return {
        streamUrl: resolvedM3u,
        referer: currentUrl,
        isDirectMp4: false,
        verifiedClean
      };
    }
    const b64Matches = [
      ...html.matchAll(/(?:atob\(\s*['"]|encodedUrl\s*=\s*['"])([A-Za-z0-9+/=]{16,})['"]/g)
    ];
    let followedB64 = false;
    for (const m of b64Matches) {
      try {
        const decoded = Buffer.from(m[1], "base64").toString("utf8").trim();
        if ((decoded.startsWith("http") || decoded.startsWith("/")) && !isBlockedAdUrl(decoded)) {
          const nextUrl = healUpstreamSportsDomain(new URL(decoded, currentUrl).href);
          currentReferer = currentUrl;
          currentUrl = nextUrl;
          followedB64 = true;
          break;
        }
      } catch {
      }
    }
    if (followedB64) continue;
    const staticIframe = html.match(/<iframe[^>]+src=["']([^"']+)["']/i);
    if (staticIframe && staticIframe[1] && !isBlockedAdUrl(staticIframe[1])) {
      const nextUrl = healUpstreamSportsDomain(new URL(staticIframe[1], currentUrl).href);
      if (nextUrl !== currentUrl) {
        currentReferer = currentUrl;
        currentUrl = nextUrl;
        continue;
      }
    }
    break;
  }
  return null;
}

// server/services/teamAutoGoalDvrService.ts
init_logger();
init_distributedStore();
init_footballLiveService();
init_liveGoalStreamService();
init_livePushHub();
var STORAGE_ROOT = process.env.AUTO_GOAL_STORAGE_DIR ? path6.resolve(process.env.AUTO_GOAL_STORAGE_DIR) : path6.join(os7.tmpdir(), "riffantv-auto-goals");
var CLIPS_DIR = path6.resolve(STORAGE_ROOT, "clips");
var RECAPS_DIR = path6.resolve(STORAGE_ROOT, "recaps");
var INDEX_FILE = path6.resolve(STORAGE_ROOT, "index.json");
var RECAPS_INDEX_FILE = path6.resolve(STORAGE_ROOT, "recaps-index.json");
var MAX_STORED_CLIPS = 30;
var MAX_STORED_RECAPS = 20;
var MAX_CLIP_AGE_MS = 72 * 60 * 60 * 1e3;
var BOARD_SCAN_INTERVAL_MS = 25e3;
var SCORE_POLL_INTERVAL_MS = 4500;
var HLS_POLL_INTERVAL_MS = 4e3;
var ROLLING_SEGMENT_SPAN_SEC = 180;
var MAX_ROLLING_BYTES = 68 * 1024 * 1024;
var STALLED_STREAM_TIMEOUT_MS = 45e3;
var MAX_ADAPTIVE_ROAR_WAIT_MS = 155e3;
var FAILED_CANDIDATE_COOLDOWN_MS = 45e3;
var CLIP_DURATION_SEC = 28;
var MAX_SEGMENT_BYTES = 14 * 1024 * 1024;
var CLIP_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
var DISQUALIFIED_TEAM_OR_LEAGUE_RE = /\b(?:ecuador|guayaquil|barcelona\s*sc|ligapro|atletic|barca\s*b|barcelona\s*b|castilla|real\s*madrid\s*[bc]|femenin[oa]?|femeni|women|woman|femenil|u-?19|u-?18|juvenil|basket|baloncesto|futsal|handball|balonmano)\b/i;
var BARCELONA_FIRST_TEAM_RE = /\b(?:fc\s*barcelona|barcelona|fc\s*barca|barca)\b/i;
var REAL_MADRID_FIRST_TEAM_RE = /\breal\s+madrid\b/i;
function computeAdaptiveStallTimeoutMs(segments) {
  const maxSegDur = segments.reduce(
    (max, s) => Number.isFinite(s.durationSec) && s.durationSec > max ? s.durationSec : max,
    4
  );
  return Math.min(75e3, Math.max(STALLED_STREAM_TIMEOUT_MS, Math.round(maxSegDur * 4500)));
}
function parseFootballClockMinute(rawClock) {
  const clean = String(rawClock || "").trim();
  if (!clean) return null;
  const plusMatch = clean.match(/^(\d{1,3})\s*\+\s*(\d{1,2})/);
  if (plusMatch) {
    return Number.parseInt(plusMatch[1], 10) + Number.parseInt(plusMatch[2], 10);
  }
  const numMatch = clean.match(/(\d{1,3})/);
  if (!numMatch) return null;
  const val = Number.parseInt(numMatch[1], 10);
  return Number.isFinite(val) ? val : null;
}
function normalizeAscii(raw) {
  return String(raw || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}
function isBarcelonaOrMadridMenMatch(match) {
  const home = normalizeAscii(match.homeTeam || "");
  const away = normalizeAscii(match.awayTeam || "");
  const context = normalizeAscii(
    `${match.homeTeam || ""} ${match.awayTeam || ""} ${match.leagueName || ""} ${match.leagueSlug || ""} ${match.groupTitle || ""}`
  );
  if (DISQUALIFIED_TEAM_OR_LEAGUE_RE.test(context)) {
    return false;
  }
  const isTargetTeam = (name) => BARCELONA_FIRST_TEAM_RE.test(name) || REAL_MADRID_FIRST_TEAM_RE.test(name);
  return isTargetTeam(home) || isTargetTeam(away);
}
function isValidAutoGoalClipId(id) {
  return CLIP_ID_RE.test(String(id || ""));
}
function parseHlsPlaylist(m3uText, baseUrl) {
  const lines = String(m3uText || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.some((l) => l.startsWith("#EXT-X-STREAM-INF"))) {
    const variants = [];
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line.startsWith("#EXT-X-STREAM-INF")) continue;
      const bwMatch = line.match(/BANDWIDTH=(\d+)/i);
      const resMatch = line.match(/RESOLUTION=(\d+)x\d+/i);
      const nextUri = lines[i + 1];
      if (nextUri && !nextUri.startsWith("#")) {
        try {
          variants.push({
            url: new URL(nextUri, baseUrl).href,
            bandwidth: bwMatch ? Number(bwMatch[1]) : 0,
            width: resMatch ? Number(resMatch[1]) : 0
          });
        } catch {
        }
      }
    }
    return {
      isMaster: true,
      variants,
      mediaSequence: 0,
      initMapUrl: null,
      segments: []
    };
  }
  let mediaSequence = 0;
  let initMapUrl = null;
  let currentDuration = 4;
  let seqOffset = 0;
  const segments = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
      const n = Number.parseInt(line.slice("#EXT-X-MEDIA-SEQUENCE:".length), 10);
      if (Number.isFinite(n) && n >= 0) mediaSequence = n;
      continue;
    }
    if (line.startsWith("#EXT-X-MAP:")) {
      const uriMatch = line.match(/URI=["']([^"']+)["']/i);
      if (uriMatch && uriMatch[1]) {
        try {
          initMapUrl = new URL(uriMatch[1], baseUrl).href;
        } catch {
        }
      }
      continue;
    }
    if (line.startsWith("#EXTINF:")) {
      const durStr = line.slice("#EXTINF:".length).split(",")[0];
      const dur = Number.parseFloat(durStr);
      currentDuration = Number.isFinite(dur) && dur > 0 ? dur : 4;
      continue;
    }
    if (!line.startsWith("#")) {
      try {
        segments.push({
          sn: mediaSequence + seqOffset,
          durationSec: currentDuration,
          url: new URL(line, baseUrl).href
        });
        seqOffset += 1;
        currentDuration = 4;
      } catch {
      }
    }
  }
  return {
    isMaster: false,
    variants: [],
    mediaSequence,
    initMapUrl,
    segments
  };
}
function analyzeAudioPeakWindow(samples, totalDurationSec, targetWindowSec = CLIP_DURATION_SEC, earliestPlausibleTimeSec = 0) {
  if (!Number.isFinite(totalDurationSec) || totalDurationSec <= targetWindowSec + 1.5) {
    return { offsetSec: 0, peakTimeSec: null, confident: false, tailAfterPeakSec: 0 };
  }
  const fallbackOffset = Math.max(0, Number((totalDurationSec - targetWindowSec).toFixed(2)));
  if (!Array.isArray(samples) || samples.length < 12) {
    return { offsetSec: fallbackOffset, peakTimeSec: null, confident: false, tailAfterPeakSec: 0 };
  }
  const linear = samples.filter((s) => Number.isFinite(s.timeSec) && Number.isFinite(s.rmsDb)).map((s) => ({
    timeSec: s.timeSec,
    amp: s.rmsDb <= -75 ? 0 : Math.pow(10, Math.min(0, s.rmsDb) / 20)
  }));
  if (linear.length < 12) {
    return { offsetSec: fallbackOffset, peakTimeSec: null, confident: false, tailAfterPeakSec: 0 };
  }
  const sortedAmps = linear.map((x) => x.amp).sort((a, b) => a - b);
  const keepCount = Math.max(6, Math.floor(sortedAmps.length * 0.65));
  let quietSum = 0;
  for (let i = 0; i < keepCount; i += 1) quietSum += sortedAmps[i];
  const quietMean = quietSum / keepCount;
  if (quietMean < 35e-4) {
    return { offsetSec: fallbackOffset, peakTimeSec: null, confident: false, tailAfterPeakSec: 0 };
  }
  const minSearchTime = Math.max(
    Math.min(16, totalDurationSec * 0.25),
    Math.min(Math.max(0, earliestPlausibleTimeSec), Math.max(0, totalDurationSec - 12))
  );
  const maxSearchTime = Math.max(minSearchTime + 1.5, totalDurationSec - 3);
  let bestPeakTime = -1;
  let bestPeakScore = 0;
  for (let i = 1; i < linear.length - 1; i += 1) {
    const cur = linear[i];
    if (cur.timeSec < minSearchTime || cur.timeSec > maxSearchTime) continue;
    const localAvg = (linear[i - 1].amp + cur.amp + linear[i + 1].amp) / 3;
    const localPeak = Math.max(linear[i - 1].amp, cur.amp, linear[i + 1].amp);
    let prevSum = 0;
    let prevCnt = 0;
    for (let j = i - 1; j >= 0; j -= 1) {
      const dt = cur.timeSec - linear[j].timeSec;
      if (dt > 13) break;
      if (dt >= 2) {
        prevSum += linear[j].amp;
        prevCnt += 1;
      }
    }
    const prevMean = prevCnt >= 4 ? prevSum / prevCnt : quietMean;
    const surgeOverLocal = prevMean > 0 ? localAvg / prevMean : 1;
    const meetsGlobal = localAvg >= Math.max(0.018, quietMean * 1.48) && localPeak >= quietMean * 1.68;
    const meetsLocalSurge = localAvg >= Math.max(0.016, quietMean * 1.32) && surgeOverLocal >= 1.46 && localPeak >= prevMean * 1.62;
    if (meetsGlobal || meetsLocalSurge) {
      const compositeScore = localAvg * Math.min(2.5, Math.max(1, surgeOverLocal));
      if (compositeScore > bestPeakScore) {
        bestPeakScore = compositeScore;
        bestPeakTime = cur.timeSec;
      }
    }
  }
  if (bestPeakTime < 0) {
    return { offsetSec: fallbackOffset, peakTimeSec: null, confident: false, tailAfterPeakSec: 0 };
  }
  const tailAfterPeakSec = Math.max(0, Number((totalDurationSec - bestPeakTime).toFixed(2)));
  const rawStart = bestPeakTime - 18;
  const clampedStart = Math.max(0, Math.min(totalDurationSec - targetWindowSec, rawStart));
  return {
    offsetSec: Number(clampedStart.toFixed(2)),
    peakTimeSec: Number(bestPeakTime.toFixed(2)),
    confident: true,
    tailAfterPeakSec
  };
}
function detectRoarOffsetFromAudioFile(mediaPath, inputFormat, totalDurationSec, earliestPlausibleTimeSec = 0) {
  return new Promise((resolve) => {
    const fallbackOffset = Math.max(0, Number((totalDurationSec - CLIP_DURATION_SEC).toFixed(2)));
    const fallback = {
      offsetSec: fallbackOffset,
      peakTimeSec: null,
      confident: false,
      tailAfterPeakSec: 0
    };
    const args = ["-v", "error", "-threads", "1"];
    if (inputFormat === "ts") args.push("-f", "mpegts");
    args.push(
      "-i",
      mediaPath,
      "-vn",
      "-af",
      "astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-",
      "-f",
      "null",
      "-"
    );
    const child = spawn8(FFMPEG_BIN, args, { stdio: ["ignore", "pipe", "ignore"] });
    try {
      if (child.pid) os7.setPriority(child.pid, 15);
    } catch {
    }
    let stdout = "";
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
      }
      resolve(fallback);
    }, 8e3);
    child.stdout?.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
      if (stdout.length > 2e5) stdout = stdout.slice(-2e5);
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve(fallback);
    });
    child.on("close", () => {
      clearTimeout(timer);
      const samples = [];
      let currentPts = -1;
      for (const line of stdout.split(/\r?\n/)) {
        const ptsMatch = line.match(/pts_time:([0-9.]+)/);
        if (ptsMatch) {
          currentPts = Number.parseFloat(ptsMatch[1]);
          continue;
        }
        const rmsMatch = line.match(/lavfi\.astats\.Overall\.RMS_level=([-0-9.]+)/);
        if (rmsMatch && currentPts >= 0) {
          const db = Number.parseFloat(rmsMatch[1]);
          if (Number.isFinite(db)) {
            samples.push({ timeSec: currentPts, rmsDb: db });
          }
        }
      }
      resolve(
        analyzeAudioPeakWindow(samples, totalDurationSec, CLIP_DURATION_SEC, earliestPlausibleTimeSec)
      );
    });
  });
}
var storedRecords = [];
var storedRecaps = [];
var indexInitialized = false;
var activeWorkers = /* @__PURE__ */ new Map();
var boardScanTimer = null;
var serviceStopped = false;
var boardFetcherFn = null;
async function cleanupStaleTempDirs() {
  try {
    const tmpBase = os7.tmpdir();
    const entries = await fs7.promises.readdir(tmpBase, { withFileTypes: true });
    const cutoff = Date.now() - 10 * 6e4;
    const prefixRe = /^riffan-(?:bg-goal|probe|mrecap|clip|livecap|trim|reel|thumbs|pub)-/;
    for (const entry of entries) {
      if (!prefixRe.test(entry.name)) continue;
      const full = path6.join(tmpBase, entry.name);
      const stat = await fs7.promises.stat(full).catch(() => null);
      if (stat && stat.mtimeMs < cutoff) {
        await fs7.promises.rm(full, { recursive: true, force: true }).catch(() => {
        });
      }
    }
  } catch {
  }
}
async function ensureStorageReady() {
  if (indexInitialized) return;
  indexInitialized = true;
  void cleanupStaleTempDirs();
  try {
    await fs7.promises.mkdir(CLIPS_DIR, { recursive: true });
    await fs7.promises.mkdir(RECAPS_DIR, { recursive: true });
    const mergedById = /* @__PURE__ */ new Map();
    const now = Date.now();
    const ingestCandidates = (items) => {
      if (!Array.isArray(items)) return;
      for (const rec of items) {
        if (!rec || !isValidAutoGoalClipId(rec.id)) continue;
        if (now - Number(rec.createdAt || 0) > MAX_CLIP_AGE_MS) continue;
        const mp4Path = path6.resolve(CLIPS_DIR, `${rec.id}.mp4`);
        if (mp4Path.startsWith(CLIPS_DIR + path6.sep) && fs7.existsSync(mp4Path)) {
          mergedById.set(rec.id, rec);
        }
      }
    };
    if (fs7.existsSync(INDEX_FILE)) {
      const raw = await fs7.promises.readFile(INDEX_FILE, "utf8");
      ingestCandidates(JSON.parse(raw));
    }
    const remoteIndex = await loadDistributedKey("auto-goals:index:v1").catch(() => null);
    if (remoteIndex) {
      ingestCandidates(remoteIndex);
    }
    storedRecords = Array.from(mergedById.values()).sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_STORED_CLIPS);
    if (fs7.existsSync(RECAPS_INDEX_FILE)) {
      const rawRecaps = await fs7.promises.readFile(RECAPS_INDEX_FILE, "utf8");
      const parsedRecaps = JSON.parse(rawRecaps);
      if (Array.isArray(parsedRecaps)) {
        storedRecaps = parsedRecaps.filter((rec) => {
          if (!rec || !isValidAutoGoalClipId(rec.id)) return false;
          if (now - Number(rec.createdAt || 0) > MAX_CLIP_AGE_MS) return false;
          const mp4Path = path6.resolve(RECAPS_DIR, `${rec.id}.mp4`);
          return mp4Path.startsWith(RECAPS_DIR + path6.sep) && fs7.existsSync(mp4Path);
        }).sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_STORED_RECAPS);
      }
    }
  } catch (err) {
    logger.warn({ err: err?.message }, "auto_goal_dvr_init_storage_failed");
  }
}
async function persistIndexAndPrune() {
  await fs7.promises.mkdir(CLIPS_DIR, { recursive: true });
  const now = Date.now();
  const sorted = [...storedRecords].sort((a, b) => b.createdAt - a.createdAt);
  const kept = [];
  const evicted = [];
  for (const rec of sorted) {
    if (now - rec.createdAt <= MAX_CLIP_AGE_MS && kept.length < MAX_STORED_CLIPS) {
      kept.push(rec);
    } else {
      evicted.push(rec);
    }
  }
  storedRecords = kept;
  for (const old of evicted) {
    if (!isValidAutoGoalClipId(old.id)) continue;
    const mp4Path = path6.resolve(CLIPS_DIR, `${old.id}.mp4`);
    const jpgPath = path6.resolve(CLIPS_DIR, `${old.id}.jpg`);
    if (mp4Path.startsWith(CLIPS_DIR + path6.sep)) {
      await fs7.promises.rm(mp4Path, { force: true }).catch(() => {
      });
    }
    if (jpgPath.startsWith(CLIPS_DIR + path6.sep)) {
      await fs7.promises.rm(jpgPath, { force: true }).catch(() => {
      });
    }
  }
  const tmpIndex = `${INDEX_FILE}.tmp`;
  await fs7.promises.writeFile(tmpIndex, JSON.stringify(kept, null, 2), "utf8");
  await fs7.promises.rename(tmpIndex, INDEX_FILE);
  void saveDistributedKey("auto-goals:index:v1", kept, Math.round(MAX_CLIP_AGE_MS / 1e3)).catch(() => {
  });
}
async function persistRecapsAndPrune() {
  await fs7.promises.mkdir(RECAPS_DIR, { recursive: true });
  const now = Date.now();
  const sorted = [...storedRecaps].sort((a, b) => b.createdAt - a.createdAt);
  const kept = [];
  const evicted = [];
  for (const rec of sorted) {
    if (now - rec.createdAt <= MAX_CLIP_AGE_MS && kept.length < MAX_STORED_RECAPS) {
      kept.push(rec);
    } else {
      evicted.push(rec);
    }
  }
  storedRecaps = kept;
  for (const old of evicted) {
    if (!isValidAutoGoalClipId(old.id)) continue;
    const mp4Path = path6.resolve(RECAPS_DIR, `${old.id}.mp4`);
    const jpgPath = path6.resolve(RECAPS_DIR, `${old.id}.jpg`);
    if (mp4Path.startsWith(RECAPS_DIR + path6.sep)) {
      await fs7.promises.rm(mp4Path, { force: true }).catch(() => {
      });
    }
    if (jpgPath.startsWith(RECAPS_DIR + path6.sep)) {
      await fs7.promises.rm(jpgPath, { force: true }).catch(() => {
      });
    }
  }
  const tmpIndex = `${RECAPS_INDEX_FILE}.tmp`;
  await fs7.promises.writeFile(tmpIndex, JSON.stringify(kept, null, 2), "utf8");
  await fs7.promises.rename(tmpIndex, RECAPS_INDEX_FILE);
}
function isMpegTsPayload(buf) {
  return buf.length >= 189 && buf[0] === 71 && buf[188] === 71;
}
function getLocalLoopbackOrigin() {
  return `http://127.0.0.1:${ENV.port}`;
}
function isTrustedLocalLoopbackUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return u.protocol === "http:" && u.hostname === "127.0.0.1" && Number(u.port || 80) === ENV.port && u.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}
function normalizeCandidateStreamUrl(rawUrl) {
  const clean = String(rawUrl || "").trim();
  if (clean.startsWith("/api/")) {
    return `${getLocalLoopbackOrigin()}${clean}`;
  }
  return clean;
}
async function fetchSafeText(url, referer, timeoutMs = 4500) {
  if (!isTrustedLocalLoopbackUrl(url)) {
    const safe = await validateSafeOutboundUrl(url).catch(() => ({ safe: false }));
    if (safe.safe) {
      const res2 = await streamingFetch(safe.url.href, {
        headers: {
          Referer: referer,
          "User-Agent": CHROME_UA,
          Accept: "*/*"
        },
        timeoutMs
      });
      if (!res2.ok) return null;
      const text2 = await res2.text();
      return { text: text2, finalUrl: res2.url || safe.url.href };
    }
  }
  const res = await fetch(url, {
    headers: {
      ...isTrustedLocalLoopbackUrl(url) ? {} : { Referer: referer },
      "User-Agent": CHROME_UA,
      Accept: "*/*"
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) return null;
  const text = await res.text();
  return { text, finalUrl: res.url || url };
}
async function fetchSafeBinary(url, referer, timeoutMs = 8e3) {
  if (!isTrustedLocalLoopbackUrl(url)) {
    const safe = await validateSafeOutboundUrl(url).catch(() => ({ safe: false }));
    if (safe.safe) {
      const res2 = await streamingFetch(safe.url.href, {
        headers: {
          Referer: referer,
          "User-Agent": CHROME_UA,
          Accept: "*/*"
        },
        timeoutMs
      });
      if (!res2.ok) return null;
      const arrBuf2 = await res2.arrayBuffer();
      if (!arrBuf2 || arrBuf2.byteLength === 0 || arrBuf2.byteLength > MAX_SEGMENT_BYTES) {
        return null;
      }
      return Buffer.from(arrBuf2);
    }
  }
  const res = await fetch(url, {
    headers: {
      ...isTrustedLocalLoopbackUrl(url) ? {} : { Referer: referer },
      "User-Agent": CHROME_UA,
      Accept: "*/*"
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) return null;
  const arrBuf = await res.arrayBuffer();
  if (!arrBuf || arrBuf.byteLength === 0 || arrBuf.byteLength > MAX_SEGMENT_BYTES) {
    return null;
  }
  return Buffer.from(arrBuf);
}
function isRealIptvOrTdtUrl(rawUrl) {
  const src = String(rawUrl || "").trim();
  return /^\/api\/(?:providers\/live|iptv\/live|belix\/stream)\//i.test(src) || /\/api\/(?:providers\/live|iptv\/live|belix\/stream)\//i.test(src) || /rtvelivestream|3catdirectes|eitb\.eus|rmtv\.akamaized/i.test(src);
}
function isScraperMirrorUrl(rawUrl, label) {
  const src = String(rawUrl || "").trim();
  const lbl = String(label || "").trim();
  return /(?:footunder\.online|streamxhd\.sbs|tilinhd\.|rojadirecta)/i.test(src) || /\brbtv\b/i.test(`${src} ${lbl}`);
}
function getPrioritizedChannels(match) {
  const raw = Array.isArray(match.channels) ? match.channels : [];
  const valid = raw.filter((ch) => ch?.sourceUrl && ch.health?.status !== "down");
  const hasRealIptvOrTdt = valid.some(
    (ch) => isRealIptvOrTdtUrl(ch.sourceUrl || "") && !isScraperMirrorUrl(ch.sourceUrl || "", ch.label)
  );
  const filtered = hasRealIptvOrTdt ? valid.filter((ch) => !isScraperMirrorUrl(ch.sourceUrl || "", ch.label)) : valid;
  return filtered.sort((a, b) => {
    const aReal = isRealIptvOrTdtUrl(a.sourceUrl || "") ? 0 : 1;
    const bReal = isRealIptvOrTdtUrl(b.sourceUrl || "") ? 0 : 1;
    if (aReal !== bReal) return aReal - bReal;
    const aEs = String(a.lang || "").toUpperCase() === "ES" ? 0 : 1;
    const bEs = String(b.lang || "").toUpperCase() === "ES" ? 0 : 1;
    return aEs - bEs;
  });
}
async function verifyPlayableHlsCandidate(candidateUrl, referer) {
  const direct = await fetchSafeText(candidateUrl, referer, 4500).catch(() => null);
  if (direct && direct.text.includes("#EXTM3U")) {
    return { m3u8Url: direct.finalUrl, referer };
  }
  if (!isTrustedLocalLoopbackUrl(candidateUrl) && candidateUrl.startsWith("http")) {
    const proxiedUrl = `${getLocalLoopbackOrigin()}/api/hls-proxy?url=${encodeURIComponent(candidateUrl)}${referer ? `&referer=${encodeURIComponent(referer)}` : ""}`;
    const proxied = await fetchSafeText(proxiedUrl, getLocalLoopbackOrigin(), 5e3).catch(() => null);
    if (proxied && proxied.text.includes("#EXTM3U")) {
      return { m3u8Url: proxied.finalUrl, referer: getLocalLoopbackOrigin() };
    }
  }
  return null;
}
async function isSlateWaitingStream(m3u8Url) {
  if (process.env.VITEST || process.env.NODE_ENV === "test") return false;
  const vis = await probeVisualStreamHealth({ sourceUrl: m3u8Url, force: true }).catch(() => null);
  return vis?.status === "slate_waiting";
}
async function resolveWorkerHlsStream(worker, startOffset = 0) {
  const channels = getPrioritizedChannels(worker.match);
  if (channels.length === 0) return null;
  if (!worker.failedCandidateUntil) {
    worker.failedCandidateUntil = /* @__PURE__ */ new Map();
  }
  const now = Date.now();
  for (let pass = 0; pass < 2; pass += 1) {
    const bypassCooldown = pass === 1;
    for (let offset = 0; offset < channels.length; offset += 1) {
      const idx = (worker.channelIndex + startOffset + offset) % channels.length;
      const ch = channels[idx];
      const rawSrc = String(ch?.sourceUrl || "").trim();
      if (!rawSrc) continue;
      const normalized = normalizeCandidateStreamUrl(rawSrc);
      if (!normalized.startsWith("http")) continue;
      const cooldownUntil = worker.failedCandidateUntil.get(normalized) || 0;
      if (!bypassCooldown && cooldownUntil > now) continue;
      if (isTrustedLocalLoopbackUrl(normalized) || /\.m3u8(\?|$)/i.test(normalized)) {
        const ref = isTrustedLocalLoopbackUrl(normalized) ? getLocalLoopbackOrigin() : new URL(normalized).origin + "/";
        const verified = await verifyPlayableHlsCandidate(normalized, ref);
        if (verified) {
          if (await isSlateWaitingStream(verified.m3u8Url)) {
            worker.failedCandidateUntil.set(normalized, Date.now() + FAILED_CANDIDATE_COOLDOWN_MS);
            continue;
          }
          worker.failedCandidateUntil.delete(normalized);
          worker.channelIndex = idx;
          return verified;
        }
        worker.failedCandidateUntil.set(normalized, Date.now() + FAILED_CANDIDATE_COOLDOWN_MS);
        continue;
      }
      try {
        const extracted = await extractLiveSportsHlsDirect(normalized);
        if (extracted?.streamUrl && !extracted.isBrokenGreenFeed) {
          const ref = extracted.referer || new URL(normalized).origin + "/";
          const verified = await verifyPlayableHlsCandidate(extracted.streamUrl, ref);
          if (verified) {
            if (await isSlateWaitingStream(verified.m3u8Url)) {
              worker.failedCandidateUntil.set(normalized, Date.now() + FAILED_CANDIDATE_COOLDOWN_MS);
              continue;
            }
            worker.failedCandidateUntil.delete(normalized);
            worker.channelIndex = idx;
            return verified;
          }
        }
      } catch {
      }
      worker.failedCandidateUntil.set(normalized, Date.now() + FAILED_CANDIDATE_COOLDOWN_MS);
    }
  }
  return null;
}
async function pollWorkerHlsOnce(worker) {
  if (worker.stopped || serviceStopped) return;
  if (!worker.resolvedStream) {
    worker.resolvedStream = await resolveWorkerHlsStream(worker);
    if (!worker.resolvedStream) return;
  }
  const { m3u8Url, referer } = worker.resolvedStream;
  const playlistRes = await fetchSafeText(m3u8Url, referer, 5e3).catch(() => null);
  if (!playlistRes || !playlistRes.text.includes("#EXTM3U")) {
    worker.consecutiveStreamErrors += 1;
    if (worker.consecutiveStreamErrors >= 5) {
      const backup = await resolveWorkerHlsStream(worker, 1);
      if (backup) {
        worker.resolvedStream = backup;
        worker.consecutiveStreamErrors = 0;
        worker.lastSn = -1;
        worker.initBytes = null;
        worker.lastNewSegmentAtMs = Date.now();
      } else {
        worker.resolvedStream = null;
        worker.channelIndex += 1;
        worker.consecutiveStreamErrors = 0;
        worker.lastSn = -1;
      }
    }
    return;
  }
  let parsed = parseHlsPlaylist(playlistRes.text, playlistRes.finalUrl);
  let activeBaseUrl = playlistRes.finalUrl;
  if (parsed.isMaster && parsed.variants.length > 0) {
    const chosen = [...parsed.variants].filter((v) => v.width === 0 || v.width <= 1920).sort((a, b) => b.bandwidth - a.bandwidth)[0] || parsed.variants[0];
    const variantRes = await fetchSafeText(chosen.url, referer, 5e3).catch(() => null);
    if (!variantRes || !variantRes.text.includes("#EXTM3U")) {
      worker.consecutiveStreamErrors += 1;
      return;
    }
    parsed = parseHlsPlaylist(variantRes.text, variantRes.finalUrl);
    activeBaseUrl = variantRes.finalUrl;
    worker.resolvedStream = { m3u8Url: activeBaseUrl, referer };
  }
  if (parsed.segments.length === 0) {
    worker.consecutiveStreamErrors += 1;
    return;
  }
  worker.consecutiveStreamErrors = 0;
  if (parsed.initMapUrl && !worker.initBytes) {
    const initBuf = await fetchSafeBinary(parsed.initMapUrl, referer, 5e3).catch(() => null);
    if (initBuf) worker.initBytes = initBuf;
  }
  const targetSegments = worker.lastSn < 0 ? parsed.segments.slice(-5) : parsed.segments.filter((s) => s.sn > worker.lastSn).slice(-6);
  let downloadedAny = false;
  for (const seg of targetSegments) {
    if (worker.stopped || serviceStopped) return;
    const bytes = await fetchSafeBinary(seg.url, referer, 7500).catch(() => null);
    if (!bytes || bytes.length < 1024) continue;
    downloadedAny = true;
    worker.lastNewSegmentAtMs = Date.now();
    worker.segments.push({
      sn: seg.sn,
      durationSec: seg.durationSec,
      receivedAtMs: Date.now(),
      bytes,
      isMpegTs: isMpegTsPayload(bytes)
    });
    worker.lastSn = Math.max(worker.lastSn, seg.sn);
  }
  const adaptiveStallMs = computeAdaptiveStallTimeoutMs(worker.segments);
  if (!downloadedAny) {
    if (worker.lastNewSegmentAtMs > 0 && Date.now() - worker.lastNewSegmentAtMs > adaptiveStallMs) {
      const backup = await resolveWorkerHlsStream(worker, 1);
      if (backup) {
        logger.info({ matchKey: worker.matchKey }, "server_auto_goal_stalled_stream_rotating");
        worker.resolvedStream = backup;
        worker.consecutiveStreamErrors = 0;
        worker.lastSn = -1;
        worker.initBytes = null;
        worker.lastNewSegmentAtMs = Date.now();
      } else {
        worker.lastNewSegmentAtMs = Date.now();
      }
    }
  }
  let totalSec = worker.segments.reduce((acc, s) => acc + s.durationSec, 0);
  let totalBytes = worker.segments.reduce((acc, s) => acc + s.bytes.length, 0);
  while (worker.segments.length > 4 && (totalSec > ROLLING_SEGMENT_SPAN_SEC || totalBytes > MAX_ROLLING_BYTES)) {
    const removed = worker.segments.shift();
    totalSec -= removed.durationSec;
    totalBytes -= removed.bytes.length;
  }
}
function buildCombinedSegmentSnapshot(worker, segmentsSlice) {
  if (segmentsSlice.length < 2) return null;
  const allTs = segmentsSlice.every((s) => s.isMpegTs);
  const inputFormat = allTs ? "ts" : "fmp4";
  const combinedBuf = Buffer.concat([
    ...!allTs && worker.initBytes ? [worker.initBytes] : [],
    ...segmentsSlice.map((s) => s.bytes)
  ]);
  if (combinedBuf.length < 16384) return null;
  const totalSpanSec = segmentsSlice.reduce((sum, s) => sum + s.durationSec, 0);
  const firstSeg = segmentsSlice[0];
  const bufferStartMs = firstSeg.receivedAtMs - firstSeg.durationSec * 1e3;
  return { combinedBuf, inputFormat, totalSpanSec, bufferStartMs };
}
async function probeBufferedRoarForGoal(worker, detectedAtMs) {
  const snapshotSegments = [...worker.segments];
  const snap = buildCombinedSegmentSnapshot(worker, snapshotSegments);
  if (!snap || snap.totalSpanSec < CLIP_DURATION_SEC + 2) {
    return { ready: false, startOffsetSec: 0 };
  }
  const probeDir = path6.join(os7.tmpdir(), `riffan-probe-${crypto4.randomUUID().slice(0, 8)}`);
  const ext = snap.inputFormat === "ts" ? "ts" : "mp4";
  const probeInput = path6.join(probeDir, `probe.${ext}`);
  try {
    await fs7.promises.mkdir(probeDir, { recursive: true });
    await fs7.promises.writeFile(probeInput, snap.combinedBuf);
    const probedDur = await probeClipDurationSec(probeInput) || snap.totalSpanSec;
    const earliestPlausibleSec = Math.max(
      0,
      (detectedAtMs - 22e3 - snap.bufferStartMs) / 1e3
    );
    const analysis = await detectRoarOffsetFromAudioFile(
      probeInput,
      snap.inputFormat,
      probedDur,
      earliestPlausibleSec
    );
    if (analysis.confident) {
      if (analysis.tailAfterPeakSec >= 9.5) {
        return { ready: true, startOffsetSec: analysis.offsetSec };
      }
      return {
        ready: false,
        startOffsetSec: analysis.offsetSec,
        waitMoreMs: Math.max(3500, Math.ceil((10.5 - analysis.tailAfterPeakSec) * 1e3))
      };
    }
    return { ready: false, startOffsetSec: analysis.offsetSec };
  } catch {
    return { ready: false, startOffsetSec: Math.max(0, snap.totalSpanSec - CLIP_DURATION_SEC) };
  } finally {
    await fs7.promises.rm(probeDir, { recursive: true, force: true }).catch(() => {
    });
  }
}
function resolveLatestGoalMetadata(worker, fallback) {
  const latest = worker.prevDetails;
  if (!latest) return fallback;
  const goals = (latest.events || []).filter((e) => e.type === "goal");
  const lastGoal = goals[goals.length - 1];
  if (!lastGoal) return fallback;
  const teamName = lastGoal.side === "home" ? latest.homeShort || latest.homeTeam || "" : lastGoal.side === "away" ? latest.awayShort || latest.awayTeam || "" : "";
  const enrichedScorer = lastGoal.playerName && lastGoal.playerName !== teamName ? teamName ? `${lastGoal.playerName} (${teamName})` : lastGoal.playerName : fallback.scorerLabel;
  return {
    minuteLabel: lastGoal.clock || fallback.minuteLabel,
    scorerLabel: enrichedScorer || fallback.scorerLabel,
    homeScore: fallback.homeScore,
    awayScore: fallback.awayScore
  };
}
async function renderAndPersistGoalFromWorker(worker, goalInfo) {
  const snapshotSegments = [...worker.segments];
  const snap = buildCombinedSegmentSnapshot(worker, snapshotSegments);
  if (!snap) {
    worker.capturedScoreSigs.delete(goalInfo.scoreSig);
    return;
  }
  const enrichedGoal = resolveLatestGoalMetadata(worker, goalInfo);
  const clipId = `bg_${Date.now()}_${crypto4.randomUUID().slice(0, 8)}`;
  const ext = snap.inputFormat === "ts" ? "ts" : "mp4";
  const jobDir = path6.join(os7.tmpdir(), `riffan-bg-goal-${clipId}`);
  const inputPath = path6.join(jobDir, `input.${ext}`);
  const tempMp4 = path6.join(jobDir, "output.mp4");
  const tempPoster = path6.join(jobDir, "poster.jpg");
  const hAbbr = worker.match.homeShort || worker.match.homeTeam.slice(0, 3).toUpperCase();
  const aAbbr = worker.match.awayShort || worker.match.awayTeam.slice(0, 3).toUpperCase();
  const scoreLabel = `${enrichedGoal.homeScore}-${enrichedGoal.awayScore}`;
  const scorebugLabel = sanitizeClipText(
    `${hAbbr} ${enrichedGoal.homeScore} - ${enrichedGoal.awayScore} ${aAbbr} \xB7 ${enrichedGoal.minuteLabel}`,
    28
  );
  const clipTitle = sanitizeClipText(
    enrichedGoal.scorerLabel ? `Gol ${enrichedGoal.scorerLabel} (${hAbbr} vs ${aAbbr})` : `Gol ${worker.match.homeTeam} vs ${worker.match.awayTeam}`,
    46
  );
  try {
    await ensureStorageReady();
    await fs7.promises.mkdir(jobDir, { recursive: true });
    await fs7.promises.writeFile(inputPath, snap.combinedBuf);
    const probedDur = await probeClipDurationSec(inputPath) || snap.totalSpanSec;
    const earliestPlausibleSec = Math.max(
      0,
      (goalInfo.detectedAtMs - 22e3 - snap.bufferStartMs) / 1e3
    );
    const roarAnalysis = await detectRoarOffsetFromAudioFile(
      inputPath,
      snap.inputFormat,
      probedDur,
      earliestPlausibleSec
    );
    const startOffsetSec = roarAnalysis.offsetSec;
    const fallbackStartOffset = Math.max(0, probedDur - CLIP_DURATION_SEC - 1);
    const resolvedOffset = startOffsetSec > 0.2 ? startOffsetSec : fallbackStartOffset;
    const hasLogoMark = fs7.existsSync(LOGO_MARK_PATH);
    await runWithClipRenderQueue(async () => {
      const args = buildClipFfmpegArgs({
        inputPath,
        inputFormat: snap.inputFormat,
        outputPath: tempMp4,
        aspect: "16:9",
        alreadyWatermarked: false,
        hasLogoMark,
        clipTitle,
        scoreLabel: scorebugLabel,
        sseofSec: null,
        startOffsetSec: resolvedOffset,
        durationSec: CLIP_DURATION_SEC,
        loudnorm: true
      });
      try {
        await runFfmpegClipRenderWithTextFallback(args);
      } catch {
        const retryArgs = buildClipFfmpegArgs({
          inputPath,
          inputFormat: snap.inputFormat,
          outputPath: tempMp4,
          aspect: "16:9",
          alreadyWatermarked: false,
          hasLogoMark,
          clipTitle,
          scoreLabel: scorebugLabel,
          sseofSec: null,
          startOffsetSec: fallbackStartOffset,
          durationSec: CLIP_DURATION_SEC,
          loudnorm: true
        });
        await runFfmpegClipRenderWithTextFallback(retryArgs);
      }
    });
    const outStat = await fs7.promises.stat(tempMp4).catch(() => null);
    const probedOutDuration = await probeClipDurationSec(tempMp4);
    if (!outStat || outStat.size < 32768 || !probedOutDuration || probedOutDuration < 6) {
      throw new Error("Rendered MP4 failed output integrity check");
    }
    const finalDuration = probedOutDuration;
    const posterBuf = await extractClipPosterBuffer(tempMp4, tempPoster, finalDuration, 18);
    const finalMp4Path = path6.resolve(CLIPS_DIR, `${clipId}.mp4`);
    const finalJpgPath = path6.resolve(CLIPS_DIR, `${clipId}.jpg`);
    if (!finalMp4Path.startsWith(CLIPS_DIR + path6.sep)) return;
    await fs7.promises.copyFile(tempMp4, finalMp4Path);
    if (posterBuf && finalJpgPath.startsWith(CLIPS_DIR + path6.sep)) {
      await fs7.promises.writeFile(finalJpgPath, posterBuf);
    }
    const record = {
      id: clipId,
      matchKey: worker.matchKey,
      scoreSig: goalInfo.scoreSig,
      homeTeam: worker.match.homeTeam,
      awayTeam: worker.match.awayTeam,
      homeShort: hAbbr,
      awayShort: aAbbr,
      title: enrichedGoal.scorerLabel ? `Gol \xB7 ${enrichedGoal.scorerLabel}` : `Gol \xB7 ${hAbbr} vs ${aAbbr}`,
      minuteLabel: enrichedGoal.minuteLabel || "EN VIVO",
      scoreLabel,
      aspectRatio: "16:9",
      durationSec: Math.round(finalDuration),
      createdAt: Date.now(),
      isDisallowedVar: false,
      fileName: `riffantv_${hAbbr}_${aAbbr}_${scoreLabel}.mp4`.replace(/[^a-zA-Z0-9._-]/g, "_"),
      hasPoster: Boolean(posterBuf)
    };
    storedRecords.unshift(record);
    await persistIndexAndPrune();
    livePushHub.broadcastPublic("auto_goal:saved", {
      ...record,
      videoUrl: `/api/clips/auto-goals/${encodeURIComponent(record.id)}/video.mp4`,
      posterUrl: record.hasPoster ? `/api/clips/auto-goals/${encodeURIComponent(record.id)}/poster.jpg` : null
    });
    logger.info(
      {
        clipId,
        match: `${worker.match.homeTeam} vs ${worker.match.awayTeam}`,
        scoreLabel,
        roarConfident: roarAnalysis.confident
      },
      "server_auto_goal_saved"
    );
  } catch (err) {
    worker.capturedScoreSigs.delete(goalInfo.scoreSig);
    logger.warn(
      { err: err?.message, match: worker.matchKey },
      "server_auto_goal_render_failed"
    );
  } finally {
    await fs7.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {
    });
  }
}
function scheduleAdaptiveGoalCapture(worker, goalInfo) {
  const scheduleCheck = (delayMs) => {
    const timer = setTimeout(() => {
      void (async () => {
        if (worker.stopped || serviceStopped) {
          worker.pendingGoals.delete(goalInfo.scoreSig);
          return;
        }
        const elapsedMs = Date.now() - goalInfo.detectedAtMs;
        const probe = await probeBufferedRoarForGoal(worker, goalInfo.detectedAtMs);
        if (probe.ready || elapsedMs >= MAX_ADAPTIVE_ROAR_WAIT_MS) {
          worker.pendingGoals.delete(goalInfo.scoreSig);
          await renderAndPersistGoalFromWorker(worker, goalInfo);
          return;
        }
        const nextDelay = probe.waitMoreMs ? Math.min(probe.waitMoreMs, MAX_ADAPTIVE_ROAR_WAIT_MS - elapsedMs + 500) : Math.min(7500, MAX_ADAPTIVE_ROAR_WAIT_MS - elapsedMs + 500);
        scheduleCheck(Math.max(2500, nextDelay));
      })();
    }, delayMs);
    worker.pendingGoals.set(goalInfo.scoreSig, { timer, scoreSig: goalInfo.scoreSig });
  };
  scheduleCheck(14e3);
}
async function pollWorkerScoreOnce(worker) {
  if (worker.stopped || serviceStopped) return;
  try {
    const details = await fetchRealFootballMatchDetails({
      eventId: worker.match.eventId,
      fotmobMatchId: worker.match.fotmobMatchId,
      leagueSlug: worker.match.leagueSlug,
      homeTeam: worker.match.homeTeam,
      awayTeam: worker.match.awayTeam,
      maxCacheAgeMs: 4e3
    });
    if (!details) return;
    if (details.statusState === "finished" && !worker.finishedAtMs) {
      worker.finishedAtMs = Date.now();
      if (!worker.recapScheduled) {
        worker.recapScheduled = true;
        setTimeout(() => {
          void (async () => {
            const existingRecap = storedRecaps.find(
              (r) => r.matchKey === worker.matchKey && r.autoGenerated
            );
            if (existingRecap) return;
            const matchGoals = storedRecords.filter(
              (r) => r.matchKey === worker.matchKey && !r.isDisallowedVar
            );
            if (matchGoals.length === 0 && worker.segments.length < 3) return;
            const hScore = details.homeScore ?? worker.match.homeScore ?? "0";
            const aScore = details.awayScore ?? worker.match.awayScore ?? "0";
            await compileMatchRecapFromClipsOrWorker({
              matchKey: worker.matchKey,
              homeTeam: worker.match.homeTeam,
              awayTeam: worker.match.awayTeam,
              scoreLabel: `${hScore}-${aScore}`,
              autoGenerated: true
            }).catch(() => null);
          })();
        }, 75e3).unref?.();
      }
    }
    if (!worker.prevDetails) {
      worker.prevDetails = details;
      const hScore = Number.parseInt(String(details.homeScore ?? "0"), 10) || 0;
      const aScore = Number.parseInt(String(details.awayScore ?? "0"), 10) || 0;
      if (details.statusState === "live" && hScore + aScore > 0) {
        const goalEvs = (details.events || []).filter((e) => e.type === "goal");
        const latestGoal = goalEvs[goalEvs.length - 1];
        const matchMin = parseFootballClockMinute(details.statusLabel);
        const goalMin = parseFootballClockMinute(latestGoal?.clock);
        const minDelta = matchMin !== null && goalMin !== null ? Math.max(0, matchMin - goalMin) : null;
        if (minDelta !== null && minDelta <= 4) {
          const scoreSig = `${worker.matchKey}_${hScore}_${aScore}`;
          const alreadyStored = storedRecords.some(
            (r) => r.scoreSig === scoreSig && !r.isDisallowedVar
          );
          if (!alreadyStored && !worker.capturedScoreSigs.has(scoreSig)) {
            worker.capturedScoreSigs.add(scoreSig);
            worker.lastCapturedScoreSig = scoreSig;
            const teamName = latestGoal?.side === "home" ? details.homeShort || details.homeTeam || "" : latestGoal?.side === "away" ? details.awayShort || details.awayTeam || "" : "";
            const scorerLabel = latestGoal?.playerName && latestGoal.playerName !== teamName ? teamName ? `${latestGoal.playerName} (${teamName})` : latestGoal.playerName : teamName;
            scheduleAdaptiveGoalCapture(worker, {
              scoreSig,
              detectedAtMs: Math.max(Date.now() - minDelta * 6e4, Date.now() - 45e3),
              minuteLabel: latestGoal?.clock || details.statusLabel || "EN VIVO",
              scorerLabel: scorerLabel || "",
              homeScore: hScore,
              awayScore: aScore
            });
          }
        }
      }
      return;
    }
    const diff = diffFootballMatchSnapshots(worker.matchKey, worker.prevDetails, details);
    worker.prevDetails = details;
    if (diff.disallowedGoalEvents.length > 0) {
      const hasExplicitVarEvent = diff.disallowedGoalEvents.some(
        (ev) => ev.reason && !/^VAR · Gol anulado$/i.test(ev.reason.trim())
      );
      worker.pendingScoreDropPolls += 1;
      if (hasExplicitVarEvent || worker.pendingScoreDropPolls >= 2) {
        worker.pendingScoreDropPolls = 0;
        for (const varEv of diff.disallowedGoalEvents) {
          if (worker.lastCapturedScoreSig) {
            const pending = worker.pendingGoals.get(worker.lastCapturedScoreSig);
            if (pending) {
              clearTimeout(pending.timer);
              worker.pendingGoals.delete(worker.lastCapturedScoreSig);
            }
            worker.capturedScoreSigs.delete(worker.lastCapturedScoreSig);
            const recentSaved = storedRecords.find(
              (r) => r.matchKey === worker.matchKey && r.scoreSig === worker.lastCapturedScoreSig && !r.isDisallowedVar && Date.now() - r.createdAt < 18e4
            );
            if (recentSaved) {
              recentSaved.isDisallowedVar = true;
              void persistIndexAndPrune().catch(() => {
              });
            }
            livePushHub.broadcastPublic("auto_goal:var_cancelled", {
              matchKey: worker.matchKey,
              scoreSig: worker.lastCapturedScoreSig,
              clipId: recentSaved?.id || null,
              reason: varEv.reason || "VAR: Gol anulado"
            });
            worker.lastCapturedScoreSig = "";
          }
          logger.info({ match: worker.matchKey, reason: varEv.reason }, "server_auto_goal_var_cancelled");
        }
      }
    } else {
      worker.pendingScoreDropPolls = 0;
    }
    for (const g of diff.goalEvents) {
      if (g.homeScore === 0 && g.awayScore === 0) continue;
      const scoreSig = `${worker.matchKey}_${g.homeScore}_${g.awayScore}`;
      if (worker.capturedScoreSigs.has(scoreSig)) continue;
      if (storedRecords.some((r) => r.scoreSig === scoreSig && !r.isDisallowedVar)) {
        worker.capturedScoreSigs.add(scoreSig);
        continue;
      }
      worker.capturedScoreSigs.add(scoreSig);
      worker.lastCapturedScoreSig = scoreSig;
      const scorerLabel = g.playerName && g.playerName !== g.teamName ? `${g.playerName} (${g.teamName})` : g.teamName || "";
      scheduleAdaptiveGoalCapture(worker, {
        scoreSig,
        detectedAtMs: g.detectedAt || Date.now(),
        minuteLabel: g.clock || details.statusLabel || "EN VIVO",
        scorerLabel,
        homeScore: g.homeScore,
        awayScore: g.awayScore
      });
    }
  } catch {
  }
}
function scheduleWorkerLoops(worker) {
  const runHls = async () => {
    if (worker.stopped || serviceStopped) return;
    await pollWorkerHlsOnce(worker);
    if (!worker.stopped && !serviceStopped) {
      worker.hlsTimer = setTimeout(() => void runHls(), HLS_POLL_INTERVAL_MS);
    }
  };
  const runScore = async () => {
    if (worker.stopped || serviceStopped) return;
    await pollWorkerScoreOnce(worker);
    if (!worker.stopped && !serviceStopped) {
      worker.scoreTimer = setTimeout(() => void runScore(), SCORE_POLL_INTERVAL_MS);
    }
  };
  void runHls();
  void runScore();
}
function stopMatchWorker(worker) {
  worker.stopped = true;
  if (worker.hlsTimer) clearTimeout(worker.hlsTimer);
  if (worker.scoreTimer) clearTimeout(worker.scoreTimer);
  for (const pending of worker.pendingGoals.values()) {
    clearTimeout(pending.timer);
  }
  worker.pendingGoals.clear();
  worker.segments = [];
  worker.initBytes = null;
}
async function scanTargetMatchesCycle() {
  if (serviceStopped || !boardFetcherFn) return;
  try {
    await ensureStorageReady();
    const board = await boardFetcherFn();
    const matches = Array.isArray(board?.matches) ? board.matches : [];
    const now = Date.now();
    const activeKeys = /* @__PURE__ */ new Set();
    for (const m of matches) {
      if (!isBarcelonaOrMadridMenMatch(m)) continue;
      const isStartingSoon = m.statusState === "upcoming" && typeof m.kickoffMs === "number" && m.kickoffMs - now <= 12 * 6e4 && now - m.kickoffMs <= 150 * 6e4;
      const isLiveNow = m.statusState === "live";
      if (!isLiveNow && !isStartingSoon) continue;
      if (!Array.isArray(m.channels) || m.channels.length === 0) continue;
      const matchKey = buildCanonicalWatchMatchKey({
        fotmobMatchId: m.fotmobMatchId,
        eventId: m.eventId,
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam
      });
      activeKeys.add(matchKey);
      const existing = activeWorkers.get(matchKey);
      if (existing) {
        existing.match = m;
        existing.lastActiveAt = now;
      } else {
        const worker = {
          matchKey,
          match: m,
          stopped: false,
          lastActiveAt: now,
          channelIndex: 0,
          resolvedStream: null,
          initBytes: null,
          segments: [],
          lastSn: -1,
          lastNewSegmentAtMs: now,
          consecutiveStreamErrors: 0,
          hlsTimer: null,
          scoreTimer: null,
          prevDetails: null,
          capturedScoreSigs: /* @__PURE__ */ new Set(),
          pendingGoals: /* @__PURE__ */ new Map(),
          lastCapturedScoreSig: "",
          pendingScoreDropPolls: 0,
          finishedAtMs: null
        };
        activeWorkers.set(matchKey, worker);
        scheduleWorkerLoops(worker);
        logger.info(
          { matchKey, homeTeam: m.homeTeam, awayTeam: m.awayTeam },
          "server_auto_goal_dvr_watcher_started"
        );
      }
    }
    for (const [key, worker] of activeWorkers.entries()) {
      const finishedGraceExpired = worker.finishedAtMs !== null && now - worker.finishedAtMs > 3e5;
      const boardDisappearedGraceExpired = !activeKeys.has(key) && now - worker.lastActiveAt > 3e5;
      if (finishedGraceExpired || boardDisappearedGraceExpired) {
        stopMatchWorker(worker);
        activeWorkers.delete(key);
        logger.info({ matchKey: key }, "server_auto_goal_dvr_watcher_stopped");
      }
    }
  } catch (err) {
    logger.warn({ err: err?.message }, "server_auto_goal_board_scan_failed");
  }
}
function startTeamAutoGoalDvrService(fetchBoard) {
  void ensureStorageReady();
  if (process.env.DISABLE_BACKGROUND_DVR === "1") {
    logger.info("server_auto_goal_dvr_delegated_to_media_plane");
    return;
  }
  serviceStopped = false;
  boardFetcherFn = fetchBoard;
  setTimeout(() => {
    if (!serviceStopped) void scanTargetMatchesCycle();
  }, 1500).unref?.();
  if (boardScanTimer) clearInterval(boardScanTimer);
  boardScanTimer = setInterval(() => {
    void scanTargetMatchesCycle();
  }, BOARD_SCAN_INTERVAL_MS);
  boardScanTimer.unref?.();
}
function stopTeamAutoGoalDvrService() {
  serviceStopped = true;
  if (boardScanTimer) {
    clearInterval(boardScanTimer);
    boardScanTimer = null;
  }
  for (const worker of activeWorkers.values()) {
    stopMatchWorker(worker);
  }
  activeWorkers.clear();
}
async function listServerAutoGoals(filter) {
  await ensureStorageReady();
  const hFilter = String(filter?.homeTeam || "").trim();
  const aFilter = String(filter?.awayTeam || "").trim();
  const tFilter = String(filter?.team || "").trim();
  return storedRecords.filter((rec) => {
    if (hFilter && aFilter) {
      const directMatch = doFootballTeamNamesMatch(rec.homeTeam, hFilter) && doFootballTeamNamesMatch(rec.awayTeam, aFilter);
      const swappedMatch = doFootballTeamNamesMatch(rec.homeTeam, aFilter) && doFootballTeamNamesMatch(rec.awayTeam, hFilter);
      return directMatch || swappedMatch;
    }
    if (tFilter) {
      return doFootballTeamNamesMatch(rec.homeTeam, tFilter) || doFootballTeamNamesMatch(rec.awayTeam, tFilter);
    }
    return true;
  });
}
async function getServerAutoGoalClipFile(clipId) {
  if (!isValidAutoGoalClipId(clipId)) return null;
  await ensureStorageReady();
  const filePath = path6.resolve(CLIPS_DIR, `${clipId}.mp4`);
  if (!filePath.startsWith(CLIPS_DIR + path6.sep)) return null;
  return fs7.existsSync(filePath) ? filePath : null;
}
async function getServerAutoGoalPosterFile(clipId) {
  if (!isValidAutoGoalClipId(clipId)) return null;
  await ensureStorageReady();
  const filePath = path6.resolve(CLIPS_DIR, `${clipId}.jpg`);
  if (!filePath.startsWith(CLIPS_DIR + path6.sep)) return null;
  return fs7.existsSync(filePath) ? filePath : null;
}
async function deleteServerAutoGoalClip(clipId) {
  if (!isValidAutoGoalClipId(clipId)) return false;
  await ensureStorageReady();
  const idx = storedRecords.findIndex((r) => r.id === clipId);
  if (idx < 0) return false;
  storedRecords.splice(idx, 1);
  const mp4Path = path6.resolve(CLIPS_DIR, `${clipId}.mp4`);
  const jpgPath = path6.resolve(CLIPS_DIR, `${clipId}.jpg`);
  if (mp4Path.startsWith(CLIPS_DIR + path6.sep)) {
    await fs7.promises.rm(mp4Path, { force: true }).catch(() => {
    });
  }
  if (jpgPath.startsWith(CLIPS_DIR + path6.sep)) {
    await fs7.promises.rm(jpgPath, { force: true }).catch(() => {
    });
  }
  await persistIndexAndPrune();
  return true;
}
function getTeamAutoGoalDvrStatus() {
  return {
    monitoredTeams: ["FC Barcelona", "Real Madrid"],
    activeWatchers: Array.from(activeWorkers.values()).map((w) => ({
      matchKey: w.matchKey,
      homeTeam: w.match.homeTeam,
      awayTeam: w.match.awayTeam,
      bufferedSeconds: Math.round(w.segments.reduce((acc, s) => acc + s.durationSec, 0)),
      hasStream: Boolean(w.resolvedStream)
    })),
    savedCount: storedRecords.length
  };
}
function parseGoalScoreTotal(scoreLabel) {
  const m = String(scoreLabel || "").match(/(\d+)\s*[-:]\s*(\d+)/);
  if (!m) return null;
  return Number.parseInt(m[1], 10) + Number.parseInt(m[2], 10);
}
function compareAutoGoalChronological(a, b) {
  const minA = parseFootballClockMinute(a.minuteLabel);
  const minB = parseFootballClockMinute(b.minuteLabel);
  if (minA !== null && minB !== null && minA !== minB) {
    return minA - minB;
  }
  const sumA = parseGoalScoreTotal(a.scoreLabel);
  const sumB = parseGoalScoreTotal(b.scoreLabel);
  if (sumA !== null && sumB !== null && sumA !== sumB) {
    return sumA - sumB;
  }
  return a.createdAt - b.createdAt;
}
async function compileMatchRecapFromClipsOrWorker(opts) {
  await ensureStorageReady();
  const homeTeam = sanitizeClipText(opts.homeTeam || "Local", 40) || "Local";
  const awayTeam = sanitizeClipText(opts.awayTeam || "Visitante", 40) || "Visitante";
  const scoreLabel = sanitizeClipText(opts.scoreLabel || "RESUMEN", 20) || "RESUMEN";
  const matchKey = opts.matchKey || `${homeTeam}__${awayTeam}`;
  const aspectRatio = opts.aspectRatio === "9:16" ? "9:16" : "16:9";
  const resolution = opts.resolution === "1080p" || opts.resolution === "576p" ? opts.resolution : "720p";
  const recapKind = opts.recapKind === "full_match" ? "full_match" : "goals_reel";
  const targetDurationSec = recapKind === "full_match" ? Math.min(480, Math.max(90, Math.round(Number(opts.targetDurationSec) || 360))) : 0;
  let sourceClips = [];
  let requestedExplicitCount = 0;
  if (Array.isArray(opts.clipIds) && opts.clipIds.length > 0) {
    requestedExplicitCount = opts.clipIds.length;
    const idSet = new Set(opts.clipIds);
    sourceClips = storedRecords.filter((r) => idSet.has(r.id) && !r.isDisallowedVar);
  }
  if (sourceClips.length === 0) {
    sourceClips = storedRecords.filter(
      (r) => !r.isDisallowedVar && (r.matchKey === matchKey || doFootballTeamNamesMatch(r.homeTeam, homeTeam) && doFootballTeamNamesMatch(r.awayTeam, awayTeam) || doFootballTeamNamesMatch(r.homeTeam, awayTeam) && doFootballTeamNamesMatch(r.awayTeam, homeTeam))
    );
  }
  const orderedClips = [...sourceClips].sort(compareAutoGoalChronological);
  const clipPaths = [];
  const validGoalClips = [];
  for (const c of orderedClips) {
    const p = path6.resolve(CLIPS_DIR, `${c.id}.mp4`);
    if (p.startsWith(CLIPS_DIR + path6.sep) && fs7.existsSync(p)) {
      clipPaths.push(p);
      validGoalClips.push(c);
    }
  }
  const missingGoalsCount = Math.max(
    requestedExplicitCount > 0 ? requestedExplicitCount - clipPaths.length : 0,
    orderedClips.length - clipPaths.length
  );
  const recapId = `recap_${Date.now()}_${crypto4.randomUUID().slice(0, 6)}`;
  const jobDir = path6.join(os7.tmpdir(), `riffan-mrecap-${recapId}`);
  const tempOut = path6.join(jobDir, "recap.mp4");
  const tempPoster = path6.join(jobDir, "poster.jpg");
  const bannerTitle = sanitizeClipText(
    recapKind === "full_match" ? `Resumen Partido ${homeTeam} vs ${awayTeam} (${scoreLabel})` : `Goles ${homeTeam} vs ${awayTeam} (${scoreLabel})`,
    48
  );
  try {
    await fs7.promises.mkdir(jobDir, { recursive: true });
    const extraHighlightPaths = [];
    const extraHighlightLabels = [];
    if (recapKind === "full_match") {
      const goalsTotalSec = validGoalClips.reduce((acc, c) => acc + Math.max(15, c.durationSec || 25), 0);
      const remainingNeedSec = Math.max(0, targetDurationSec - goalsTotalSec);
      const matchingWorker = Array.from(activeWorkers.values()).find(
        (w) => w.matchKey === matchKey || doFootballTeamNamesMatch(w.match.homeTeam, homeTeam) && doFootballTeamNamesMatch(w.match.awayTeam, awayTeam)
      );
      const workerSnap = matchingWorker && remainingNeedSec > 20 ? buildCombinedSegmentSnapshot(matchingWorker, [...matchingWorker.segments]) : null;
      if (workerSnap && workerSnap.combinedBuf.length >= 16384 && workerSnap.totalSpanSec >= 18) {
        const rawWorkerIn = path6.join(jobDir, `full_worker.${workerSnap.inputFormat === "ts" ? "ts" : "mp4"}`);
        await fs7.promises.writeFile(rawWorkerIn, workerSnap.combinedBuf);
        const sliceCount = workerSnap.totalSpanSec >= 90 ? 3 : workerSnap.totalSpanSec >= 50 ? 2 : 1;
        const perSliceDur = Math.min(60, Math.max(18, Math.floor(Math.min(remainingNeedSec, workerSnap.totalSpanSec) / sliceCount)));
        for (let idx = 0; idx < sliceCount; idx += 1) {
          const offset = Math.max(
            0,
            Math.min(
              workerSnap.totalSpanSec - perSliceDur,
              Math.round(workerSnap.totalSpanSec * idx / Math.max(1, sliceCount))
            )
          );
          const sliceOut = path6.join(jobDir, `hl_w_${idx}.mp4`);
          const ok = await runWithClipRenderQueue(async () => {
            await runFfmpegClipRenderWithTextFallback(
              buildClipFfmpegArgs({
                inputPath: rawWorkerIn,
                inputFormat: workerSnap.inputFormat,
                outputPath: sliceOut,
                aspect: aspectRatio,
                alreadyWatermarked: false,
                hasLogoMark: fs7.existsSync(LOGO_MARK_PATH),
                clipTitle: bannerTitle,
                scoreLabel,
                startOffsetSec: offset,
                sseofSec: null,
                durationSec: perSliceDur,
                loudnorm: true
              }),
              7e4
            );
            return fs7.existsSync(sliceOut) && fs7.statSync(sliceOut).size > 16384;
          }).catch(() => false);
          if (ok) {
            extraHighlightPaths.push(sliceOut);
            extraHighlightLabels.push(sanitizeClipText(`Jugada Destacada ${idx + 1}`, 36));
          }
        }
      } else if (remainingNeedSec > 20 && opts.streamUrl && clipPaths.length === 0) {
      }
    }
    const combinedPaths = [...extraHighlightPaths, ...clipPaths];
    const combinedLabels = [
      ...extraHighlightLabels,
      ...validGoalClips.map((c) => {
        const minStr = c.minuteLabel ? `${c.minuteLabel}` : "GOL";
        return sanitizeClipText(`${minStr} \xB7 ${c.scoreLabel} \xB7 ${c.title.replace(/^Gol\s*·\s*/i, "")}`, 42);
      })
    ];
    if (combinedPaths.length >= 2) {
      await runWithClipRenderQueue(async () => {
        await compileHighlightsConcatTurbo(combinedPaths, tempOut, bannerTitle, jobDir, {
          aspectRatio,
          resolution,
          chapterLabels: combinedLabels,
          insertTitleCards: true,
          titleCardDurationSec: 1.5,
          loudnorm: true,
          transitionSec: 0.5,
          threads: 1
        });
      });
    } else if (combinedPaths.length === 1) {
      const { width: outW, height: outH } = resolveHighlightsDimensions(aspectRatio, resolution);
      const bannerDraw = buildDrawtextFilter({
        text: bannerTitle,
        x: 18,
        y: aspectRatio === "9:16" ? "h-92" : "h-40",
        fontsize: outH >= 1080 ? 22 : outH >= 720 ? 18 : 15,
        fontcolor: "white@0.92",
        bold: true,
        box: true,
        boxcolor: "black@0.65",
        boxborderw: 7
      });
      await runWithClipRenderQueue(async () => {
        await runFfmpegClipRenderWithTextFallback(
          [
            "-y",
            "-threads",
            "1",
            "-i",
            combinedPaths[0],
            "-vf",
            `scale=${outW}:${outH}:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,${bannerDraw}`,
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-tune",
            "zerolatency",
            "-crf",
            resolution === "1080p" ? "21" : "23",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            tempOut
          ],
          75e3
        );
      });
    } else {
      const matchingWorker = Array.from(activeWorkers.values()).find(
        (w) => w.matchKey === matchKey || doFootballTeamNamesMatch(w.match.homeTeam, homeTeam) && doFootballTeamNamesMatch(w.match.awayTeam, awayTeam)
      );
      const snap = matchingWorker ? buildCombinedSegmentSnapshot(matchingWorker, [...matchingWorker.segments]) : null;
      if (snap && snap.combinedBuf.length >= 16384) {
        const rawIn = path6.join(jobDir, `worker.${snap.inputFormat === "ts" ? "ts" : "mp4"}`);
        await fs7.promises.writeFile(rawIn, snap.combinedBuf);
        const peakData = await detectAudioPeakEnvelope(rawIn, snap.inputFormat).catch(() => null);
        const targetDur = Math.min(45, Math.max(22, Math.round(snap.totalSpanSec)));
        const startOffset = peakData?.peakSec !== null && peakData?.peakSec !== void 0 && peakData.durationSec > targetDur + 4 ? Math.max(0, Math.min(peakData.durationSec - targetDur, peakData.peakSec - targetDur * 0.55)) : void 0;
        const hasLogo = fs7.existsSync(LOGO_MARK_PATH);
        await runWithClipRenderQueue(async () => {
          await runFfmpegClipRenderWithTextFallback(
            buildClipFfmpegArgs({
              inputPath: rawIn,
              inputFormat: snap.inputFormat,
              outputPath: tempOut,
              aspect: aspectRatio,
              alreadyWatermarked: false,
              hasLogoMark: hasLogo,
              clipTitle: bannerTitle,
              scoreLabel,
              startOffsetSec: startOffset ?? null,
              sseofSec: startOffset === void 0 ? targetDur : null,
              durationSec: targetDur
            }),
            8e4
          );
        });
      } else if (opts.streamUrl) {
        const candidateUrl = normalizeCandidateStreamUrl(opts.streamUrl);
        let hlsSavedPath = null;
        let hlsFormat = "ts";
        if (candidateUrl.includes(".m3u8") || candidateUrl.includes("/api/hls-proxy")) {
          try {
            const ref = isTrustedLocalLoopbackUrl(candidateUrl) ? getLocalLoopbackOrigin() : `${new URL(candidateUrl).origin}/`;
            let m3u8 = await fetchSafeText(candidateUrl, ref, 4500);
            if (m3u8 && m3u8.text.includes("#EXT-X-STREAM-INF")) {
              const lines = m3u8.text.split(/\r?\n/).map((l) => l.trim());
              let picked = null;
              for (let i = 0; i < lines.length; i += 1) {
                if (lines[i].startsWith("#EXT-X-STREAM-INF:") && lines[i + 1] && !lines[i + 1].startsWith("#")) {
                  picked = new URL(lines[i + 1], m3u8.finalUrl).href;
                  break;
                }
              }
              if (picked) {
                m3u8 = await fetchSafeText(picked, ref, 4500);
              }
            }
            if (m3u8 && m3u8.text.includes("#EXTM3U") && !/#EXT-X-KEY:/i.test(m3u8.text)) {
              const lines = m3u8.text.split(/\r?\n/).map((l) => l.trim());
              let initUrl = null;
              const segUrls = [];
              let pendingDur = 4;
              for (const line of lines) {
                if (line.startsWith("#EXT-X-MAP:")) {
                  const m = line.match(/URI="([^"]+)"/i);
                  if (m?.[1]) initUrl = new URL(m[1], m3u8.finalUrl).href;
                } else if (line.startsWith("#EXTINF:")) {
                  const m = line.match(/#EXTINF:([0-9.]+)/i);
                  pendingDur = m ? Math.max(0.5, Number(m[1])) : 4;
                } else if (line && !line.startsWith("#")) {
                  segUrls.push({ url: new URL(line, m3u8.finalUrl).href, dur: pendingDur });
                  pendingDur = 4;
                }
              }
              const tail = [];
              let acc = 0;
              for (let i = segUrls.length - 1; i >= 0; i -= 1) {
                tail.unshift(segUrls[i].url);
                acc += segUrls[i].dur;
                if (acc >= 45) break;
              }
              if (tail.length > 0) {
                const [initBuf, ...segBufs] = await Promise.all([
                  initUrl ? fetchSafeBinary(initUrl, ref, 5e3) : Promise.resolve(null),
                  ...tail.map((u) => fetchSafeBinary(u, ref, 6e3))
                ]);
                const bufs = [];
                if (initBuf && initBuf.length > 0) bufs.push(initBuf);
                for (const b of segBufs) {
                  if (b && b.length > 512) bufs.push(b);
                }
                if (bufs.length > 0) {
                  const joined = Buffer.concat(bufs);
                  hlsFormat = initBuf || !isMpegTsPayload(joined) ? "mp4" : "ts";
                  hlsSavedPath = path6.join(jobDir, `hls_tail.${hlsFormat}`);
                  await fs7.promises.writeFile(hlsSavedPath, joined);
                }
              }
            }
          } catch {
            hlsSavedPath = null;
          }
        }
        if (hlsSavedPath) {
          const peakData = await detectAudioPeakEnvelope(hlsSavedPath, hlsFormat).catch(() => null);
          const hasLogo = fs7.existsSync(LOGO_MARK_PATH);
          const startOffset = peakData?.peakSec !== null && peakData?.peakSec !== void 0 && peakData.durationSec > 38 ? Math.max(0, Math.min(peakData.durationSec - 35, peakData.peakSec - 18)) : void 0;
          await runWithClipRenderQueue(async () => {
            await runFfmpegClipRenderWithTextFallback(
              buildClipFfmpegArgs({
                inputPath: hlsSavedPath,
                inputFormat: hlsFormat,
                outputPath: tempOut,
                aspect: aspectRatio,
                alreadyWatermarked: false,
                hasLogoMark: hasLogo,
                clipTitle: bannerTitle,
                scoreLabel,
                startOffsetSec: startOffset ?? null,
                sseofSec: startOffset === void 0 ? 35 : null,
                durationSec: 35
              }),
              7e4
            );
          });
        } else {
          const outW = aspectRatio === "9:16" ? 576 : 1024;
          const outH = aspectRatio === "9:16" ? 1024 : 576;
          const bannerDraw = buildDrawtextFilter({
            text: bannerTitle,
            x: 18,
            y: aspectRatio === "9:16" ? "h-92" : "h-40",
            fontsize: 15,
            fontcolor: "white@0.92",
            bold: true,
            box: true,
            boxcolor: "black@0.65",
            boxborderw: 7
          });
          await runWithClipRenderQueue(async () => {
            await runFfmpegClipRenderWithTextFallback(
              [
                "-y",
                "-threads",
                "1",
                "-user_agent",
                CHROME_UA,
                "-i",
                candidateUrl,
                "-t",
                "35",
                "-vf",
                `scale=${outW}:${outH}:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,${bannerDraw}`,
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-tune",
                "zerolatency",
                "-crf",
                "23",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-movflags",
                "+faststart",
                tempOut
              ],
              8e4
            );
          });
        }
      } else {
        throw new Error("No hay goles guardados ni se\xF1al en directo activa para este partido");
      }
    }
    const outStat = await fs7.promises.stat(tempOut).catch(() => null);
    const outDuration = await probeClipDurationSec(tempOut);
    if (!outStat || outStat.size < 16384 || !outDuration || outDuration < 3) {
      throw new Error("El v\xEDdeo resumen del partido no super\xF3 la verificaci\xF3n");
    }
    const posterBuf = await extractClipPosterBuffer(tempOut, tempPoster, outDuration);
    const finalMp4 = path6.resolve(RECAPS_DIR, `${recapId}.mp4`);
    const finalJpg = path6.resolve(RECAPS_DIR, `${recapId}.jpg`);
    if (!finalMp4.startsWith(RECAPS_DIR + path6.sep)) {
      throw new Error("Ruta de archivo inv\xE1lida");
    }
    await fs7.promises.copyFile(tempOut, finalMp4);
    if (posterBuf && finalJpg.startsWith(RECAPS_DIR + path6.sep)) {
      await fs7.promises.writeFile(finalJpg, posterBuf);
    }
    const cleanName = (recapKind === "full_match" ? `RiffanTV_Resumen_Partido_${homeTeam}_vs_${awayTeam}_${scoreLabel}.mp4` : `RiffanTV_Goles_${homeTeam}_vs_${awayTeam}_${scoreLabel}.mp4`).replace(/[^a-zA-Z0-9._-]/g, "_");
    const record = {
      id: recapId,
      matchKey,
      homeTeam,
      awayTeam,
      title: recapKind === "full_match" ? `Resumen Partido \xB7 ${homeTeam} vs ${awayTeam}` : `Goles \xB7 ${homeTeam} vs ${awayTeam}`,
      scoreLabel,
      clipsCount: clipPaths.length,
      missingGoalsCount: missingGoalsCount > 0 ? missingGoalsCount : void 0,
      resolution,
      durationSec: Math.round(outDuration),
      createdAt: Date.now(),
      fileName: cleanName,
      hasPoster: Boolean(posterBuf),
      autoGenerated: Boolean(opts.autoGenerated),
      recapKind
    };
    storedRecaps.unshift(record);
    await persistRecapsAndPrune();
    livePushHub.broadcastPublic("match_recap:saved", {
      ...record,
      videoUrl: `/api/clips/match-recaps/${encodeURIComponent(record.id)}/video.mp4`,
      posterUrl: record.hasPoster ? `/api/clips/match-recaps/${encodeURIComponent(record.id)}/poster.jpg` : null
    });
    logger.info({ recapId, homeTeam, awayTeam, clipsCount: clipPaths.length }, "match_recap_saved");
    return record;
  } finally {
    await fs7.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {
    });
  }
}
async function listMatchRecaps(filter) {
  await ensureStorageReady();
  const h = String(filter?.homeTeam || "").trim();
  const a = String(filter?.awayTeam || "").trim();
  if (!h && !a) return [...storedRecaps];
  return storedRecaps.filter((rec) => {
    if (h && a) {
      return doFootballTeamNamesMatch(rec.homeTeam, h) && doFootballTeamNamesMatch(rec.awayTeam, a) || doFootballTeamNamesMatch(rec.homeTeam, a) && doFootballTeamNamesMatch(rec.awayTeam, h);
    }
    const q = h || a;
    return doFootballTeamNamesMatch(rec.homeTeam, q) || doFootballTeamNamesMatch(rec.awayTeam, q);
  });
}
async function getMatchRecapVideoFile(recapId) {
  if (!isValidAutoGoalClipId(recapId)) return null;
  await ensureStorageReady();
  const p = path6.resolve(RECAPS_DIR, `${recapId}.mp4`);
  if (!p.startsWith(RECAPS_DIR + path6.sep)) return null;
  return fs7.existsSync(p) ? p : null;
}
async function getMatchRecapPosterFile(recapId) {
  if (!isValidAutoGoalClipId(recapId)) return null;
  await ensureStorageReady();
  const p = path6.resolve(RECAPS_DIR, `${recapId}.jpg`);
  if (!p.startsWith(RECAPS_DIR + path6.sep)) return null;
  return fs7.existsSync(p) ? p : null;
}
async function deleteMatchRecap(recapId) {
  if (!isValidAutoGoalClipId(recapId)) return false;
  await ensureStorageReady();
  const idx = storedRecaps.findIndex((r) => r.id === recapId);
  if (idx < 0) return false;
  storedRecaps.splice(idx, 1);
  const mp4 = path6.resolve(RECAPS_DIR, `${recapId}.mp4`);
  const jpg = path6.resolve(RECAPS_DIR, `${recapId}.jpg`);
  if (mp4.startsWith(RECAPS_DIR + path6.sep)) {
    await fs7.promises.rm(mp4, { force: true }).catch(() => {
    });
  }
  if (jpg.startsWith(RECAPS_DIR + path6.sep)) {
    await fs7.promises.rm(jpg, { force: true }).catch(() => {
    });
  }
  await persistRecapsAndPrune();
  return true;
}

// server/services/movieRecapService.ts
init_env();
import crypto6 from "crypto";
import { EventEmitter } from "events";
import { execFile as execFile4 } from "child_process";
import fs8 from "fs";
import os8 from "os";
import path7 from "path";
import { Type } from "@google/genai";
init_logger();

// server/services/geminiKeyState.ts
init_logger();
import crypto5 from "crypto";
import { GoogleGenAI } from "@google/genai";

// server/services/featureFlags.ts
init_distributedStore();
init_logger();
var DEFAULT_FLAGS = {
  v2_design_system: {
    key: "v2_design_system",
    label: "Riffan OS v2 Design System",
    description: "Activa tokens Obsidian Cinematic (@theme), 4 radios oficiales y primitivos v2.",
    phase: "F1",
    enabled: true
  },
  v2_home: {
    key: "v2_home",
    label: "Home v2 Redise\xF1ada",
    description: "Ancho max-w-screen-2xl, HeroCinema 21:9, b\xFAsqueda unificada y carriles personalizados.",
    phase: "F3",
    enabled: true
  },
  v2_worldshell: {
    key: "v2_worldshell",
    label: "WorldShell & Navegaci\xF3n Unificada",
    description: "Sidebar colapsable Desktop, BottomBar M\xF3vil, WorldSwitcher y gesti\xF3n de foco TV.",
    phase: "F4",
    enabled: true
  },
  v2_mediacard: {
    key: "v2_mediacard",
    label: "MediaCard & Rail v2",
    description: "Tarjetas GPU 60fps con progreso de visionado y badges unificados.",
    phase: "F1",
    enabled: true
  },
  v2_command_palette: {
    key: "v2_command_palette",
    label: "Command Palette (Cmd+K)",
    description: "B\xFAsqueda global instant\xE1nea por teclado sobre mundos, canales, pel\xEDculas y partidos.",
    phase: "F3",
    enabled: true
  },
  gemini_ai_enabled: {
    key: "gemini_ai_enabled",
    label: "Integraci\xF3n Opcional Gemini AI",
    description: "Activa respuestas generativas con GEMINI_API_KEY; si est\xE1 inactivo usa planificador y anal\xEDtica locales.",
    phase: "OPS",
    enabled: Boolean(String(process.env.GEMINI_API_KEY || "").trim())
  },
  google_drive_enabled: {
    key: "google_drive_enabled",
    label: "Proxy Opcional Google Drive",
    description: "Habilita el proxy de reproducci\xF3n de Google Drive (requiere ENABLE_GOOGLE_DRIVE=true y OAuth externo).",
    phase: "OPS",
    enabled: String(process.env.ENABLE_GOOGLE_DRIVE || "").trim().toLowerCase() === "true"
  },
  youtube_catalog_enabled: {
    key: "youtube_catalog_enabled",
    label: "B\xFAsqueda P\xFAblica de Cat\xE1logo YouTube",
    description: "Permite buscar resultados p\xFAblicos de YouTube sin API Key de Google Cloud.",
    phase: "OPS",
    enabled: String(process.env.DISABLE_YOUTUBE_CATALOG || "").trim() !== "1"
  }
};
var memoryFlags = /* @__PURE__ */ new Map();
function ensureDefaults() {
  const now = Date.now();
  Object.keys(DEFAULT_FLAGS).forEach((key) => {
    if (!memoryFlags.has(key)) {
      memoryFlags.set(key, {
        ...DEFAULT_FLAGS[key],
        updatedAt: now
      });
    }
  });
}
ensureDefaults();
function isFeatureFlagEnabledSync(key) {
  ensureDefaults();
  return memoryFlags.get(key)?.enabled ?? DEFAULT_FLAGS[key].enabled;
}

// server/services/geminiKeyState.ts
var CIRCUIT_TTL_MS = 15 * 6e4;
var circuitBrokenUntil = 0;
var circuitKeyHash = "";
var circuitLoggedForHash = "";
function getSanitizedGeminiApiKey() {
  let raw = String(process.env.GEMINI_API_KEY || "").trim();
  if (raw.startsWith('"') && raw.endsWith('"') || raw.startsWith("'") && raw.endsWith("'")) {
    raw = raw.slice(1, -1).trim();
  }
  return raw;
}
function hashKey(key) {
  return crypto5.createHash("sha256").update(key).digest("hex").slice(0, 12);
}
function isGeminiKeyCircuitOpen() {
  const key = getSanitizedGeminiApiKey();
  if (!key) return true;
  const h = hashKey(key);
  if (h !== circuitKeyHash) {
    circuitBrokenUntil = 0;
    circuitKeyHash = "";
    circuitLoggedForHash = "";
    return false;
  }
  if (Date.now() >= circuitBrokenUntil) {
    circuitBrokenUntil = 0;
    circuitLoggedForHash = "";
    return false;
  }
  return true;
}
function isGeminiAuthOrKeyError(err) {
  const msg = err instanceof Error ? err.message : typeof err === "object" && err !== null ? JSON.stringify(err) : String(err || "");
  const statusFromErr = typeof err?.status === "number" ? err.status : 0;
  if (statusFromErr === 401 || statusFromErr === 403) return true;
  return /API_KEY_INVALID|API key not valid|API_KEY_EXPIRED|PERMISSION_DENIED|spending\s*cap|ai\.studio\/spend|\b401\b|\b403\b/i.test(
    msg
  );
}
function markGeminiKeyUnavailableIfAuthError(err, context) {
  if (!isGeminiAuthOrKeyError(err)) return false;
  const key = getSanitizedGeminiApiKey();
  const h = key ? hashKey(key) : "empty";
  circuitKeyHash = h;
  circuitBrokenUntil = Date.now() + CIRCUIT_TTL_MS;
  if (circuitLoggedForHash !== h) {
    circuitLoggedForHash = h;
    logger.info({ context }, "gemini_key_unavailable_local_fallback_active");
  }
  return true;
}
function createGeminiClientSafe(options) {
  if (!isFeatureFlagEnabledSync("gemini_ai_enabled")) return null;
  const apiKey = getSanitizedGeminiApiKey();
  if (!apiKey || isGeminiKeyCircuitOpen()) return null;
  return new GoogleGenAI({
    apiKey,
    ...options?.apiVersion ? { apiVersion: options.apiVersion } : {},
    httpOptions: {
      headers: {
        "User-Agent": "riffantv-server"
      }
    }
  });
}

// server/services/movieRecapService.ts
var STORAGE_ROOT2 = process.env.MOVIE_RECAP_STORAGE_DIR ? path7.resolve(process.env.MOVIE_RECAP_STORAGE_DIR) : path7.join(os8.tmpdir(), "riffantv-movie-recaps");
var INDEX_FILE2 = path7.resolve(STORAGE_ROOT2, "index.json");
var JOB_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;
var PART_KEY_RE = /^(?:part-[1-5]|master)(?:\.mp4)?$/i;
var MAX_STORED_JOBS = 12;
var MAX_JOB_AGE_MS = 48 * 60 * 60 * 1e3;
var ACT_LABELS_2 = ["Inicio y Conflicto", "Cl\xEDmax y Desenlace"];
var ACT_LABELS_3 = [
  "Planteamiento e Inicio",
  "Nudo y Punto de Giro",
  "Cl\xEDmax y Desenlace"
];
var ACT_LABELS_4 = [
  "Planteamiento",
  "Detonante y Nudo",
  "Giro Argumental",
  "Cl\xEDmax"
];
var ACT_LABELS_5 = [
  "Planteamiento",
  "Nudo Inicial",
  "Punto de Giro",
  "Tensi\xF3n M\xE1xima",
  "Cl\xEDmax y Final"
];
var ACT_LABELS_2_SPOILER_FREE = ["Planteamiento e Inicio", "Conflicto Central (Sin Spoilers)"];
var ACT_LABELS_3_SPOILER_FREE = [
  "Planteamiento e Inicio",
  "Presentaci\xF3n de Personajes",
  "Nudo Principal (Sin Spoilers)"
];
var ACT_LABELS_4_SPOILER_FREE = [
  "Planteamiento e Inicio",
  "Presentaci\xF3n de Personajes",
  "Conflicto Central",
  "Nudo Principal (Sin Spoilers)"
];
var ACT_LABELS_5_SPOILER_FREE = [
  "Planteamiento",
  "Contexto y Mundo",
  "Nudo Inicial",
  "Punto de Giro",
  "Cl\xEDmax Intermedio (Sin Spoilers)"
];
var jobsCache = [];
var storageInitialized = false;
var activeControllers = /* @__PURE__ */ new Map();
var jobEmitter = new EventEmitter();
jobEmitter.setMaxListeners(120);
function emitJobUpdate(job) {
  jobEmitter.emit(`job:${job.id}`, { ...job, parts: job.parts.map((p) => ({ ...p })) });
}
function subscribeMovieRecapUpdates(jobId, listener) {
  const event = `job:${jobId}`;
  jobEmitter.on(event, listener);
  return () => {
    jobEmitter.off(event, listener);
  };
}
var recapWorkerRunning = false;
var recapQueue = [];
function enqueueRecapTask(task) {
  recapQueue.push(task);
  if (!recapWorkerRunning) {
    void drainRecapQueue();
  }
}
async function drainRecapQueue() {
  if (recapWorkerRunning) return;
  recapWorkerRunning = true;
  try {
    while (recapQueue.length > 0) {
      const next = recapQueue.shift();
      if (next) {
        await next().catch(() => {
        });
      }
    }
  } finally {
    recapWorkerRunning = false;
  }
}
function isValidMovieRecapJobId(id) {
  return JOB_ID_RE.test(String(id || ""));
}
function isValidMovieRecapPartKey(partKey) {
  return PART_KEY_RE.test(String(partKey || ""));
}
function normalizeDurationMin(raw) {
  if (raw === void 0 || raw === null || raw === "") return 5;
  const n = Number(raw);
  if (n === 3) return 3;
  if (n === 4) return 4;
  if (n === 5) return 5;
  if (n === 6) return 6;
  return 10;
}
function resolveDefaultPartLayoutForDuration(durationMin) {
  if (durationMin === 3) return "2_parts";
  if (durationMin === 5) return "3_parts";
  return "4_parts";
}
function normalizePartLayout(raw, durationMin) {
  if (raw === "2_parts" || raw === "3_parts" || raw === "4_parts" || raw === "5_parts") {
    return raw;
  }
  return resolveDefaultPartLayoutForDuration(durationMin);
}
function sanitizeUserFacingMovieRecapError(raw) {
  const text = raw instanceof Error ? raw.message : String(raw || "");
  const low = text.toLowerCase();
  if (!text.trim()) {
    return "No se pudo completar el resumen de pel\xEDcula. Int\xE9ntalo de nuevo.";
  }
  if (/cancelled|cancelada|abort/i.test(low)) {
    return "Generaci\xF3n cancelada por el usuario.";
  }
  if (/ffmpeg|ffprobe|libav|127\.0\.0\.1|502 bad gateway|503 service|econnrefused|etimedout|hls-proxy|http error \d{3}/i.test(
    low
  )) {
    return "La se\xF1al de v\xEDdeo temporal de esta pel\xEDcula no respondi\xF3 correctamente. Cambia de servidor o vuelve a intentarlo.";
  }
  return text.replace(/https?:\/\/\S+/gi, "").replace(/\s+/g, " ").trim().slice(0, 180);
}
function getLayoutPartCount(layout) {
  if (layout === "2_parts") return 2;
  if (layout === "3_parts") return 3;
  if (layout === "5_parts") return 5;
  return 4;
}
function getActLabelsForLayout(layout, spoilerFree) {
  if (spoilerFree) {
    if (layout === "2_parts") return ACT_LABELS_2_SPOILER_FREE;
    if (layout === "3_parts") return ACT_LABELS_3_SPOILER_FREE;
    if (layout === "5_parts") return ACT_LABELS_5_SPOILER_FREE;
    return ACT_LABELS_4_SPOILER_FREE;
  }
  if (layout === "2_parts") return ACT_LABELS_2;
  if (layout === "3_parts") return ACT_LABELS_3;
  if (layout === "5_parts") return ACT_LABELS_5;
  return ACT_LABELS_4;
}
function normalizeAspectRatio(raw) {
  return raw === "9:16" ? "9:16" : "16:9";
}
function getJobDir(jobId) {
  if (!isValidMovieRecapJobId(jobId)) return null;
  const resolved = path7.resolve(STORAGE_ROOT2, jobId);
  if (!resolved.startsWith(STORAGE_ROOT2 + path7.sep)) return null;
  return resolved;
}
async function ensureStorageReady2() {
  if (storageInitialized) return;
  storageInitialized = true;
  try {
    await fs8.promises.mkdir(STORAGE_ROOT2, { recursive: true });
    if (fs8.existsSync(INDEX_FILE2)) {
      const raw = await fs8.promises.readFile(INDEX_FILE2, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const now = Date.now();
        jobsCache = parsed.filter(
          (j) => Boolean(j && isValidMovieRecapJobId(j.id) && now - Number(j.createdAt || 0) <= MAX_JOB_AGE_MS)
        ).map((j) => {
          if (j.status === "queued" || j.status === "resolving" || j.status === "rendering" || j.status === "stitching") {
            const allReady = j.parts.every((p) => p.status === "ready");
            const nextStatus = allReady && j.masterStatus === "ready" ? "completed" : "failed";
            return {
              ...j,
              status: nextStatus,
              statusMessage: allReady ? "Completado" : "Interrumpido por reinicio del servidor"
            };
          }
          return j;
        }).slice(0, MAX_STORED_JOBS);
      }
    }
  } catch (err) {
    logger.warn({ err: err?.message }, "movie_recap_storage_init_failed");
  }
}
async function persistJobsAndPrune() {
  await fs8.promises.mkdir(STORAGE_ROOT2, { recursive: true });
  const now = Date.now();
  const sorted = [...jobsCache].sort((a, b) => b.createdAt - a.createdAt);
  const kept = [];
  const evicted = [];
  for (const job of sorted) {
    if (now - job.createdAt <= MAX_JOB_AGE_MS && kept.length < MAX_STORED_JOBS) {
      kept.push(job);
    } else {
      evicted.push(job);
    }
  }
  jobsCache = kept;
  for (const old of evicted) {
    const dir = getJobDir(old.id);
    if (dir) {
      await fs8.promises.rm(dir, { recursive: true, force: true }).catch(() => {
      });
    }
  }
  const tmpFile = `${INDEX_FILE2}.tmp`;
  await fs8.promises.writeFile(tmpFile, JSON.stringify(kept, null, 2), "utf8");
  await fs8.promises.rename(tmpFile, INDEX_FILE2);
}
function getLocalOrigin() {
  return `http://127.0.0.1:${Number(ENV.port) || 3e3}`;
}
function normalizePlayableUrl(rawUrl) {
  const clean = String(rawUrl || "").trim();
  if (!clean) return "";
  if (clean.startsWith("/api/")) {
    return `${getLocalOrigin()}${clean}`;
  }
  return clean;
}
function isLocalLoopbackApiUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return u.protocol === "http:" && u.hostname === "127.0.0.1" && Number(u.port || 80) === (Number(ENV.port) || 3e3) && u.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}
function buildStreamCandidateFromUrl(rawUrl, preferLang, explicitHeaders) {
  const finalUrl = normalizePlayableUrl(rawUrl);
  if (!finalUrl) return null;
  if (isLocalLoopbackApiUrl(finalUrl)) {
    return {
      streamUrl: finalUrl,
      headersArgs: ["-user_agent", CHROME_UA],
      resolvedLang: preferLang
    };
  }
  try {
    const parsedFinal = new URL(finalUrl);
    if (parsedFinal.protocol !== "http:" && parsedFinal.protocol !== "https:") return null;
    const ref = explicitHeaders?.Referer || explicitHeaders?.referer || resolveKnownUpstreamReferer(finalUrl) || `${parsedFinal.origin}/`;
    const ua = explicitHeaders?.["User-Agent"] || explicitHeaders?.["user-agent"] || getPreferredUpstreamUa(finalUrl);
    const headersArgs = ["-user_agent", ua];
    if (ref) {
      headersArgs.push("-headers", `Referer: ${ref}\r
`);
    }
    return {
      streamUrl: parsedFinal.href,
      headersArgs,
      resolvedLang: preferLang
    };
  } catch {
    return null;
  }
}
async function probeRecapStreamCandidateHealth(cand, signal) {
  if (signal?.aborted) return { healthy: false, hlsTimeline: null, durationSec: null };
  if (cand.streamUrl.includes(".m3u8") || cand.streamUrl.includes("/api/hls-proxy")) {
    const timeline = await parseHlsMovieTimeline(cand.streamUrl).catch(() => null);
    if (timeline && timeline.segments.length >= 4) {
      const firstSeg = timeline.segments[0];
      const earlySeg = timeline.segments[Math.min(timeline.segments.length - 1, Math.floor(timeline.segments.length * 0.15))];
      const midSeg = timeline.segments[Math.floor(timeline.segments.length / 2)];
      const probeSegs = Array.from(/* @__PURE__ */ new Set([firstSeg, earlySeg, midSeg]));
      const results = await Promise.all(
        probeSegs.map(
          (seg) => fetchBinarySafe(seg.url, timeline.headers, seg.url.startsWith(getLocalOrigin())).catch(() => null)
        )
      );
      const isRealMediaSegment = (b) => {
        if (!b || b.length < 1536) return false;
        const head = b.subarray(0, 256).toString("utf8");
        if (/<!doctype|<html|<head|<title|502 bad gateway|404 not found|error code:/i.test(head)) return false;
        return true;
      };
      if (results.some((b) => isRealMediaSegment(b))) {
        return {
          healthy: true,
          hlsTimeline: timeline,
          durationSec: timeline.totalDurationSec
        };
      }
      return { healthy: false, hlsTimeline: null, durationSec: null };
    }
  }
  const dur = await probeRemoteStreamDurationSec(cand.streamUrl, cand.headersArgs);
  if (dur && dur > 120) {
    return { healthy: true, hlsTimeline: null, durationSec: dur };
  }
  try {
    const isLocal = isLocalLoopbackApiUrl(cand.streamUrl);
    const r = await fetch(cand.streamUrl, {
      headers: isLocal ? { Range: "bytes=0-4095" } : { Range: "bytes=0-4095", "User-Agent": CHROME_UA },
      signal: AbortSignal.timeout(7e3)
    });
    if (r.ok || r.status === 206) {
      const ct = (r.headers.get("content-type") || "").toLowerCase();
      if (!ct.includes("text/html") && !ct.includes("application/json")) {
        const ab = await r.arrayBuffer().catch(() => null);
        if (ab && ab.byteLength >= 512) {
          return { healthy: true, hlsTimeline: null, durationSec: dur || null };
        }
      }
    }
  } catch {
  }
  return { healthy: false, hlsTimeline: null, durationSec: null };
}
async function resolveMovieStreamCandidatesForRecap(params, signal) {
  if (signal?.aborted) return [];
  const candidates = [];
  const seenUrls = /* @__PURE__ */ new Set();
  const pushCandidate = (c) => {
    if (!c || seenUrls.has(c.streamUrl)) return;
    seenUrls.add(c.streamUrl);
    candidates.push(c);
  };
  const rawDirect = String(params.directUrl || "").trim();
  if (rawDirect) {
    pushCandidate(buildStreamCandidateFromUrl(rawDirect, params.preferLang || "ES"));
  }
  const buildQuery = (useDirectOnly) => {
    const qs = new URLSearchParams({
      mediaType: "movie",
      title: params.title,
      preferLang: params.preferLang || "ES"
    });
    if (useDirectOnly) qs.set("directOnly", "1");
    if (params.tmdbId && params.tmdbId > 0) qs.set("tmdbId", String(params.tmdbId));
    if (params.origTitle) qs.set("origTitle", params.origTitle);
    if (params.year) qs.set("year", params.year);
    if (params.movidyUrl) qs.set("movidyUrl", params.movidyUrl);
    if (params.gnulaUrl) qs.set("gnulaUrl", params.gnulaUrl);
    if (params.vestUrl) qs.set("vestUrl", params.vestUrl);
    if (params.directUrl) qs.set("directUrl", params.directUrl);
    return qs;
  };
  const tryExtract = async (query) => {
    const timeoutSig = AbortSignal.timeout(22e3);
    const mergedSig = signal ? AbortSignal.any([signal, timeoutSig]) : timeoutSig;
    const res = await fetch(`${getLocalOrigin()}/api/extract/stream?${query.toString()}`, {
      headers: { "User-Agent": CHROME_UA, Accept: "application/json" },
      signal: mergedSig
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  };
  const absorbExtractResult = (extracted) => {
    if (!extracted) return;
    if (extracted.streamUrl) {
      pushCandidate(
        buildStreamCandidateFromUrl(
          extracted.streamUrl,
          extracted.resolvedLang || params.preferLang || "ES",
          extracted.headers
        )
      );
    }
    if (Array.isArray(extracted.tracks)) {
      for (const tr of extracted.tracks.slice(0, 12)) {
        const trUrl = tr.resolvedStreamUrl || tr.url || tr.streamUrl;
        if (trUrl) {
          pushCandidate(
            buildStreamCandidateFromUrl(
              trUrl,
              tr.lang || extracted.resolvedLang || params.preferLang || "ES",
              tr.headers || extracted.headers
            )
          );
        }
      }
    }
  };
  if (!params.forceAllMirrors) {
    const fastExtracted = await tryExtract(buildQuery(true)).catch(() => null);
    absorbExtractResult(fastExtracted);
  }
  if ((params.forceAllMirrors || candidates.length === 0) && !signal?.aborted) {
    const fullExtracted = await tryExtract(buildQuery(false)).catch(() => null);
    absorbExtractResult(fullExtracted);
  }
  return candidates;
}
async function resolveMovieStreamForRecap(params, signal) {
  const candidates = await resolveMovieStreamCandidatesForRecap(params, signal);
  return candidates[0] || null;
}
async function probeRemoteStreamDurationSec(streamUrl, headersArgs) {
  if (!HAS_FFPROBE_BIN) {
    const info = await probeMediaViaFfmpeg(streamUrl, { headersArgs, timeoutMs: 12e3 });
    return info.probed && info.durationSec > 60 ? info.durationSec : null;
  }
  return new Promise((resolve) => {
    const args = [
      "-v",
      "error",
      ...headersArgs,
      "-show_entries",
      "format=duration",
      "-of",
      "default=nw=1:nk=1",
      streamUrl
    ];
    execFile4(FFPROBE_BIN, args, { timeout: 12e3 }, (err, stdout) => {
      if (err) {
        probeMediaViaFfmpeg(streamUrl, { headersArgs, timeoutMs: 12e3 }).then((info) => resolve(info.probed && info.durationSec > 60 ? info.durationSec : null)).catch(() => resolve(null));
        return;
      }
      const val = Number.parseFloat(String(stdout || "").trim());
      resolve(Number.isFinite(val) && val > 60 ? val : null);
    });
  });
}
async function fetchTextSafe(url, headers, isLocal) {
  if (!isLocal) {
    const check = await validateSafeOutboundUrl(url).catch(() => ({ safe: false }));
    if (check.safe) {
      const r2 = await streamingFetch(check.url.href, { headers, timeoutMs: 5500 });
      if (!r2.ok) return null;
      return { text: await r2.text(), finalUrl: r2.url || check.url.href };
    }
  }
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(5500) });
  if (!r.ok) return null;
  return { text: await r.text(), finalUrl: r.url || url };
}
async function fetchBinarySafe(url, headers, isLocal) {
  if (!isLocal) {
    const check = await validateSafeOutboundUrl(url).catch(() => ({ safe: false }));
    if (check.safe) {
      const r2 = await streamingFetch(check.url.href, { headers, timeoutMs: 8500 });
      if (!r2.ok) return null;
      const ab2 = await r2.arrayBuffer();
      if (ab2.byteLength === 0 || ab2.byteLength > 20 * 1024 * 1024) return null;
      return Buffer.from(ab2);
    }
  }
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(8500) });
  if (!r.ok) return null;
  const ab = await r.arrayBuffer();
  if (ab.byteLength === 0 || ab.byteLength > 20 * 1024 * 1024) return null;
  return Buffer.from(ab);
}
async function parseHlsMovieTimeline(streamUrl) {
  if (!streamUrl.includes(".m3u8") && !streamUrl.includes("/api/hls-proxy")) {
    return null;
  }
  const isLocal = streamUrl.startsWith(getLocalOrigin());
  const headers = {
    "User-Agent": getPreferredUpstreamUa(streamUrl),
    Accept: "*/*"
  };
  if (!isLocal) {
    headers.Referer = resolveKnownUpstreamReferer(streamUrl) || `${new URL(streamUrl).origin}/`;
  }
  try {
    let cur = await fetchTextSafe(streamUrl, headers, isLocal);
    if (!cur || !cur.text.includes("#EXTM3U")) return null;
    if (cur.text.includes("#EXT-X-STREAM-INF")) {
      const lines2 = cur.text.split(/\r?\n/).map((l) => l.trim());
      let bestUrl = null;
      let bestBw = -1;
      for (let i = 0; i < lines2.length; i += 1) {
        if (lines2[i].startsWith("#EXT-X-STREAM-INF:")) {
          const bwMatch = lines2[i].match(/BANDWIDTH=(\d+)/i);
          const bw = bwMatch ? Number(bwMatch[1]) : 12e5;
          const next = lines2[i + 1];
          if (next && !next.startsWith("#")) {
            const cand = new URL(next, cur.finalUrl).href;
            if (bw > bestBw && bw <= 65e5 || !bestUrl) {
              bestBw = bw;
              bestUrl = cand;
            }
          }
        }
      }
      if (!bestUrl) return null;
      cur = await fetchTextSafe(bestUrl, headers, bestUrl.startsWith(getLocalOrigin()));
      if (!cur || !cur.text.includes("#EXTM3U")) return null;
    }
    if (/#EXT-X-KEY:/i.test(cur.text)) {
      return null;
    }
    const lines = cur.text.split(/\r?\n/).map((l) => l.trim());
    let initUrl = null;
    const segments = [];
    let accSec = 0;
    let pendingDur = 4;
    for (const line of lines) {
      if (!line) continue;
      if (line.startsWith("#EXT-X-MAP:")) {
        const m = line.match(/URI="([^"]+)"/i);
        if (m?.[1]) initUrl = new URL(m[1], cur.finalUrl).href;
      } else if (line.startsWith("#EXTINF:")) {
        const m = line.match(/#EXTINF:([0-9.]+)/i);
        pendingDur = m ? Math.max(0.5, Number(m[1])) : 4;
      } else if (!line.startsWith("#")) {
        segments.push({
          url: new URL(line, cur.finalUrl).href,
          startSec: accSec,
          durationSec: pendingDur
        });
        accSec += pendingDur;
        pendingDur = 4;
      }
    }
    if (segments.length < 4 || accSec < 120) return null;
    return {
      initUrl,
      segments,
      totalDurationSec: accSec,
      headers,
      isLocal: cur.finalUrl.startsWith(getLocalOrigin())
    };
  } catch {
    return null;
  }
}
var ACT_WINDOWS_2 = [
  [0.05, 0.44],
  [0.52, 0.92]
];
var ACT_WINDOWS_3 = [
  [0.04, 0.28],
  [0.34, 0.64],
  [0.68, 0.92]
];
var ACT_WINDOWS_4 = [
  [0.04, 0.17],
  [0.24, 0.44],
  [0.52, 0.72],
  [0.77, 0.92]
];
var ACT_WINDOWS_5 = [
  [0.04, 0.15],
  [0.21, 0.36],
  [0.42, 0.58],
  [0.63, 0.76],
  [0.8, 0.92]
];
var ACT_WINDOWS_2_SPOILER_FREE = [
  [0.05, 0.34],
  [0.36, 0.66]
];
var ACT_WINDOWS_3_SPOILER_FREE = [
  [0.05, 0.24],
  [0.26, 0.46],
  [0.48, 0.68]
];
var ACT_WINDOWS_4_SPOILER_FREE = [
  [0.05, 0.19],
  [0.21, 0.36],
  [0.38, 0.52],
  [0.54, 0.68]
];
var ACT_WINDOWS_5_SPOILER_FREE = [
  [0.05, 0.16],
  [0.18, 0.3],
  [0.32, 0.44],
  [0.46, 0.57],
  [0.58, 0.68]
];
function getActWindowsForLayout(layout, spoilerFree) {
  if (spoilerFree) {
    if (layout === "2_parts") return ACT_WINDOWS_2_SPOILER_FREE;
    if (layout === "3_parts") return ACT_WINDOWS_3_SPOILER_FREE;
    if (layout === "5_parts") return ACT_WINDOWS_5_SPOILER_FREE;
    return ACT_WINDOWS_4_SPOILER_FREE;
  }
  if (layout === "2_parts") return ACT_WINDOWS_2;
  if (layout === "3_parts") return ACT_WINDOWS_3;
  if (layout === "5_parts") return ACT_WINDOWS_5;
  return ACT_WINDOWS_4;
}
function computePartScenePlan(sourceDurationSec, layout, opts) {
  const partCount = getLayoutPartCount(layout);
  const scenesPerPart = 3;
  const targetDurationMin = normalizeDurationMin(opts?.targetDurationMin);
  const totalTargetSec = targetDurationMin * 60;
  const partTargetSec = Math.round(totalTargetSec / partCount);
  const sceneDur = Math.max(10, Math.round(partTargetSec / scenesPerPart));
  const spoilerFree = Boolean(opts?.spoilerFree);
  const labels = getActLabelsForLayout(layout, spoilerFree);
  const actWindows = getActWindowsForLayout(layout, spoilerFree);
  const maxAllowedStartRatio = spoilerFree ? 0.68 : 0.94;
  const minAllowedStartRatio = 0.04;
  const plan = [];
  for (let p = 0; p < partCount; p += 1) {
    const partNum = p + 1;
    const partKey = `part-${partNum}`;
    const aiWin = opts?.aiChapterWindows?.find((w) => w.partKey === partKey);
    const defaultWin = actWindows[p] || [0.05, 0.68];
    const winStartFrac = aiWin && Number.isFinite(aiWin.startPct) && aiWin.startPct >= 0.02 && aiWin.startPct < maxAllowedStartRatio ? aiWin.startPct : defaultWin[0];
    const winEndFrac = aiWin && Number.isFinite(aiWin.endPct) && aiWin.endPct > winStartFrac + 0.05 ? Math.min(maxAllowedStartRatio, aiWin.endPct) : defaultWin[1];
    const minSec = Math.max(18, Math.round(sourceDurationSec * minAllowedStartRatio));
    const maxWindowEnd = Math.max(
      minSec + sceneDur,
      Math.round(sourceDurationSec * Math.min(maxAllowedStartRatio, winEndFrac)) - sceneDur
    );
    const winStart = Math.max(minSec, Math.round(sourceDurationSec * winStartFrac));
    const winEnd = Math.max(winStart, maxWindowEnd);
    const span = Math.max(0, winEnd - winStart);
    const scenes = [];
    for (let s = 0; s < scenesPerPart; s += 1) {
      const localFrac = scenesPerPart > 1 ? s / (scenesPerPart - 1) : 0.5;
      const rawStart = winStart + span * localFrac;
      const hardCap = Math.min(
        Math.max(18, sourceDurationSec - sceneDur - 8),
        Math.round(sourceDurationSec * maxAllowedStartRatio)
      );
      const clampedStart = Math.max(minSec, Math.min(Math.max(minSec, hardCap), rawStart));
      scenes.push({
        startSec: Math.round(clampedStart),
        durationSec: sceneDur
      });
    }
    plan.push({
      partNumber: partNum,
      partKey,
      actTitle: sanitizeClipText(aiWin?.actTitle || labels[p] || `Parte ${partNum}`, 42) || `Parte ${partNum}`,
      scenes
    });
  }
  return plan;
}
function wrapSubtitleLines(rawText, maxCharsPerLine = 44) {
  const clean = sanitizeClipText(rawText, maxCharsPerLine * 2 + 12);
  if (!clean) return [];
  if (clean.length <= maxCharsPerLine) return [clean];
  const words = clean.split(/\s+/);
  let line1 = "";
  let line2 = "";
  for (const w of words) {
    if (!line2 && (line1 ? `${line1} ${w}` : w).length <= maxCharsPerLine) {
      line1 = line1 ? `${line1} ${w}` : w;
    } else {
      const candidate = line2 ? `${line2} ${w}` : w;
      if (candidate.length <= maxCharsPerLine + 6) {
        line2 = candidate;
      } else {
        break;
      }
    }
  }
  return line2 ? [line1, line2] : [line1];
}
function buildFallbackNarrativePlan(opts) {
  const subtitles = {};
  const summaries = {};
  const defaultGuides = opts.spoilerFree ? [
    [
      `${opts.title}: conocemos el mundo inicial y la motivaci\xF3n del protagonista.`,
      "Se presenta la calma previa antes de que cambie el equilibrio de la historia."
    ],
    [
      "Surge el detonante principal que obliga a tomar una decisi\xF3n dif\xEDcil.",
      "Los primeros obst\xE1culos revelan las alianzas y tensiones entre personajes."
    ],
    [
      "El conflicto escala mientras se descubren pistas clave sin adelantar el final.",
      "La tensi\xF3n crece en el nudo central y prepara el desenlace de la pel\xEDcula."
    ],
    [
      "Los protagonistas asumen el reto mayor de la trama (resumen sin spoilers).",
      "Todo queda preparado para el desenlace final que descubrir\xE1s viendo la obra."
    ]
  ] : [
    [
      `${opts.title}: conocemos el escenario inicial y la meta del protagonista.`,
      "Una situaci\xF3n inesperada rompe la rutina y da comienzo al viaje narrativo."
    ],
    [
      "El detonante impulsa la acci\xF3n: nuevas alianzas, conflictos y decisiones clave.",
      "El nudo complica la misi\xF3n y eleva lo que est\xE1 en juego para cada personaje."
    ],
    [
      "Giro argumental: una revelaci\xF3n inesperada cambia por completo el rumbo.",
      "Las consecuencias del giro llevan a los protagonistas al l\xEDmite emocional."
    ],
    [
      "Cl\xEDmax decisivo: todo lo construido converge en el enfrentamiento final.",
      "Resoluci\xF3n de los arcos principales y cierre de la historia."
    ]
  ];
  opts.parts.forEach((p, idx) => {
    const cues = defaultGuides[Math.min(idx, defaultGuides.length - 1)] || defaultGuides[0];
    summaries[p.partKey] = `${p.actTitle}: ${cues[0]}`;
    subtitles[p.partKey] = cues.map((text) => ({ text }));
  });
  return {
    narrations: {},
    subtitles,
    summaries,
    chapterWindows: []
  };
}
async function planIntelligentMovieNarrativeWithGemini(opts) {
  const fallback = buildFallbackNarrativePlan({
    title: opts.title,
    parts: opts.parts,
    spoilerFree: opts.spoilerFree
  });
  const ai = !opts.signal?.aborted ? createGeminiClientSafe() : null;
  if (!ai) {
    return fallback;
  }
  try {
    const partsPrompt = opts.parts.map((p) => `${p.partKey} (${p.actTitle})`).join(", ");
    const spoilerInstruction = opts.spoilerFree ? "REGLA ESTRICTA: MODO SIN SPOILERS. No excedas startPct/endPct de 0.68 ni reveles el final." : "Cubre los 4 actos dram\xE1ticos reales: Planteamiento, Detonante y Nudo, Giro Argumental y Cl\xEDmax en orden cronol\xF3gico real.";
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: `Pel\xEDcula: "${opts.title}"${opts.origTitle ? ` (${opts.origTitle})` : ""}${opts.year ? ` [${opts.year}]` : ""}. Duraci\xF3n del resumen: ${opts.targetDurationMin} minutos en ${opts.parts.length} actos (${partsPrompt}). Dise\xF1a cap\xEDtulos narrativos coherentes (rangos porcentuales cronol\xF3gicos startPct..endPct entre 0.04 y ${opts.spoilerFree ? "0.68" : "0.94"}), un resumen breve (summary), y 3 subt\xEDtulos explicativos en espa\xF1ol por acto (subtitles: m\xE1ximo 82 caracteres por frase) que cuenten qu\xE9 ocurre en pantalla, motivaciones y giros clave.${opts.narrationEnabled ? " Incluye tambi\xE9n una narraci\xF3n hablada breve (m\xE1ximo 24 palabras)." : ""}`,
      config: {
        systemInstruction: `Eres un guionista y editor profesional de res\xFAmenes cinematogr\xE1ficos guiados en espa\xF1ol neutro. ${spoilerInstruction}`,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            chapters: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  partKey: { type: Type.STRING },
                  actTitle: { type: Type.STRING },
                  startPct: { type: Type.NUMBER },
                  endPct: { type: Type.NUMBER },
                  summary: { type: Type.STRING },
                  subtitles: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        text: { type: Type.STRING }
                      }
                    }
                  },
                  narration: { type: Type.STRING }
                }
              }
            }
          }
        }
      }
    });
    const rawText = (response.text ?? "{}").trim();
    const parsed = JSON.parse(rawText);
    const narrations = {};
    const subtitles = { ...fallback.subtitles };
    const summaries = { ...fallback.summaries };
    const chapterWindows = [];
    for (const item of parsed.chapters || []) {
      if (!item.partKey) continue;
      if (opts.narrationEnabled && item.narration) {
        narrations[item.partKey] = item.narration.trim();
      }
      if (item.summary && item.summary.trim()) {
        summaries[item.partKey] = item.summary.trim();
      }
      if (Array.isArray(item.subtitles)) {
        const cleanCues = item.subtitles.map((s) => ({ text: sanitizeClipText(s?.text || "", 88) })).filter((s) => s.text.length >= 10).slice(0, 3);
        if (cleanCues.length > 0) {
          subtitles[item.partKey] = cleanCues;
        }
      }
      if (typeof item.startPct === "number" && typeof item.endPct === "number") {
        chapterWindows.push({
          partKey: item.partKey,
          actTitle: item.actTitle || "",
          startPct: item.startPct,
          endPct: item.endPct
        });
      }
    }
    return { narrations, subtitles, summaries, chapterWindows };
  } catch (err) {
    if (!markGeminiKeyUnavailableIfAuthError(err, "movie_recap_script")) {
      logger.info({ reason: err?.message?.slice(0, 140) }, "movie_recap_ai_script_skipped");
    }
    return fallback;
  }
}
function buildSceneSubtitleCues(partCues, sceneIndex, totalScenes, sceneDurationSec) {
  if (!partCues.length || sceneDurationSec < 5) return [];
  const cue = partCues[sceneIndex % partCues.length];
  const nextCue = partCues[(sceneIndex + 1) % partCues.length];
  if (sceneDurationSec >= 16 && partCues.length >= 2 && nextCue && nextCue.text !== cue.text && totalScenes <= 3) {
    const mid = Math.round(sceneDurationSec * 0.5);
    return [
      { text: cue.text, startOffsetSec: 0.8, endOffsetSec: Math.max(4, mid - 0.5) },
      { text: nextCue.text, startOffsetSec: mid + 0.3, endOffsetSec: Math.max(mid + 3, sceneDurationSec - 0.8) }
    ];
  }
  return [
    {
      text: cue.text,
      startOffsetSec: 0.8,
      endOffsetSec: Math.max(4, sceneDurationSec - 0.8)
    }
  ];
}
function probeRemoteKeyframesNear(streamUrl, headersArgs, targetStartSec) {
  if (!HAS_FFPROBE_BIN) {
    return Promise.resolve([]);
  }
  return new Promise((resolve) => {
    const winStart = Math.max(0, Math.floor(targetStartSec - 4));
    const args = [
      "-v",
      "error",
      ...headersArgs,
      "-read_intervals",
      `${winStart}%+10`,
      "-skip_frame",
      "nokey",
      "-select_streams",
      "v:0",
      "-show_entries",
      "packet=pts_time",
      "-of",
      "csv=p=0",
      streamUrl
    ];
    execFile4(FFPROBE_BIN, args, { timeout: 4500 }, (err, stdout) => {
      if (err) {
        resolve([]);
        return;
      }
      const pts = String(stdout || "").split(/\r?\n/).map((l) => Number.parseFloat(l.trim())).filter((n) => Number.isFinite(n) && n >= 0);
      resolve(pts);
    });
  });
}
async function snapStartToKeyframeAndSceneCut(opts) {
  const clampTarget = (val) => Math.round(Math.max(opts.minSec, Math.min(opts.maxSec, val)));
  if (opts.hlsTimeline && opts.hlsTimeline.segments.length > 0) {
    let bestStart = opts.targetStartSec;
    let bestDist = Infinity;
    for (const seg of opts.hlsTimeline.segments) {
      const dist = Math.abs(seg.startSec - opts.targetStartSec);
      if (dist < bestDist) {
        bestDist = dist;
        bestStart = seg.startSec;
      }
    }
    if (bestDist <= 12) {
      return clampTarget(bestStart);
    }
  }
  const keyframes = await probeRemoteKeyframesNear(
    opts.streamUrl,
    opts.headersArgs,
    opts.targetStartSec
  ).catch(() => []);
  if (keyframes.length > 0) {
    let bestKf = opts.targetStartSec;
    let bestDist = Infinity;
    for (const kf of keyframes) {
      const dist = Math.abs(kf - opts.targetStartSec);
      if (dist < bestDist) {
        bestDist = dist;
        bestKf = kf;
      }
    }
    if (bestDist <= 6) {
      return clampTarget(bestKf);
    }
  }
  return clampTarget(opts.targetStartSec);
}
async function synthesizeAndMixPartNarration(opts) {
  if (!opts.narrationText || opts.signal?.aborted) return;
  const wavPath = path7.join(opts.workDir, `nar_${opts.partKey}.wav`);
  const mp3Path = path7.join(opts.workDir, `nar_${opts.partKey}.mp3`);
  const mixedPath = path7.join(opts.workDir, `mixed_${opts.partKey}.mp4`);
  try {
    let audioInputPath = null;
    const ttsAi = createGeminiClientSafe({ apiVersion: "v1beta" });
    if (ttsAi) {
      try {
        const ttsRes = await ttsAi.models.generateContent({
          model: "gemini-3.8-flash-lite-tts",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: opts.narrationText,
                  speechMetadata: {
                    style: "Warm cinematic movie recap narrator in Spanish"
                  }
                }
              ]
            }
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: "Charon" }
              }
            }
          }
        });
        const b64 = ttsRes.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (b64) {
          await fs8.promises.writeFile(wavPath, Buffer.from(b64, "base64"));
          audioInputPath = wavPath;
        }
      } catch (ttsErr) {
        if (!markGeminiKeyUnavailableIfAuthError(ttsErr, "movie_recap_tts")) {
          logger.info({ partKey: opts.partKey, reason: ttsErr?.message?.slice(0, 120) }, "movie_recap_gemini_tts_fallback_edge");
        }
      }
    }
    if (!audioInputPath) {
      try {
        const { Communicate } = await import("edge-tts-universal");
        const comm = new Communicate(opts.narrationText, {
          voice: "es-ES-AlvaroNeural",
          connectionTimeout: 3500
        });
        const streamEdge = async () => {
          const audioBufs = [];
          for await (const chunk of comm.stream()) {
            if (opts.signal?.aborted) return null;
            if (chunk.type === "audio" && chunk.data) audioBufs.push(chunk.data);
          }
          return audioBufs.length > 0 ? Buffer.concat(audioBufs) : null;
        };
        const edgeBuf = await Promise.race([
          streamEdge(),
          new Promise((resolve) => setTimeout(() => resolve(null), 4500))
        ]);
        if (edgeBuf) {
          await fs8.promises.writeFile(mp3Path, edgeBuf);
          audioInputPath = mp3Path;
        }
      } catch {
      }
    }
    if (opts.signal?.aborted || !audioInputPath) return;
    const spec = await probeClipVideoSpec(opts.partPath);
    const args = ["-y", "-threads", "2", "-i", opts.partPath, "-i", audioInputPath];
    if (spec?.hasAudio) {
      args.push(
        "-filter_complex",
        "[0:a]aformat=sample_rates=44100:channel_layouts=stereo[bg];[1:a]aresample=44100,aformat=channel_layouts=stereo,volume=1.18,apad=pad_dur=30,asplit=2[nar][nar_sc];[bg][nar_sc]sidechaincompress=threshold=0.03:ratio=3.5:attack=40:release=320[ducked];[ducked][nar]amix=inputs=2:duration=first:dropout_transition=2[aout]",
        "-map",
        "0:v:0",
        "-map",
        "[aout]",
        "-dn",
        "-sn",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-ar",
        "44100",
        "-movflags",
        "+faststart",
        mixedPath
      );
    } else {
      args.push(
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-ar",
        "44100",
        "-shortest",
        "-movflags",
        "+faststart",
        mixedPath
      );
    }
    await runFfmpegClipRender(args, 45e3, { signal: opts.signal });
    if (fs8.existsSync(mixedPath) && fs8.statSync(mixedPath).size > 16384) {
      await fs8.promises.rename(mixedPath, opts.partPath);
    }
  } catch (err) {
    logger.warn({ partKey: opts.partKey, err: err?.message }, "movie_recap_tts_mix_skipped");
  } finally {
    await fs8.promises.rm(wavPath, { force: true }).catch(() => {
    });
    await fs8.promises.rm(mp3Path, { force: true }).catch(() => {
    });
    await fs8.promises.rm(mixedPath, { force: true }).catch(() => {
    });
  }
}
async function runSceneTranscodeFfmpeg(opts) {
  const {
    inputPath,
    isLocalInput,
    headersArgs,
    startSec,
    durationSec,
    aspectRatio,
    badgeText,
    subtitleCues,
    outputPath,
    signal
  } = opts;
  const safeBadge = sanitizeClipText(badgeText, 46);
  const hasLogo = fs8.existsSync(LOGO_MARK_PATH);
  const isVertical = aspectRatio === "9:16";
  const args = [
    "-y",
    "-threads",
    "1",
    ...isLocalInput ? [] : [
      ...headersArgs,
      "-reconnect",
      "1",
      "-reconnect_streamed",
      "1",
      "-reconnect_delay_max",
      "3"
    ],
    "-ss",
    String(startSec),
    "-i",
    inputPath
  ];
  if (hasLogo) {
    args.push("-i", LOGO_MARK_PATH);
  }
  let vf = isVertical ? "[0:v]split=2[bg][fg];[bg]scale=144:256:force_original_aspect_ratio=increase,crop=144:256,boxblur=6:1,eq=brightness=-0.24,scale=576:1024:flags=fast_bilinear,setsar=1[bgblur];[fg]scale=576:-2:force_original_aspect_ratio=decrease,fps=25,setsar=1[fgscaled];[bgblur][fgscaled]overlay=(W-w)/2:(H-h)/2,setsar=1[base]" : "[0:v]scale=1280:720:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=#05060A,fps=25,setsar=1[base]";
  if (hasLogo) {
    const wmText = buildDrawtextFilter({
      text: "RIFFAN TV",
      x: 56,
      y: 28,
      fontsize: 15,
      fontcolor: "white@0.95",
      bold: true
    });
    vf += `;[base]drawbox=x=16:y=16:w=166:h=40:color=black@0.70:t=fill[bx];[1:v]scale=26:26,format=rgba[lg];[bx][lg]overlay=23:23[wlg];[wlg]${wmText}`;
  } else {
    const wmText = buildDrawtextFilter({
      text: "RIFFAN TV",
      x: 26,
      y: 26,
      fontsize: 16,
      fontcolor: "white@0.95",
      bold: true
    });
    vf += `;[base]drawbox=x=16:y=16:w=126:h=36:color=black@0.70:t=fill,${wmText}`;
  }
  if (safeBadge) {
    const badgeDraw = buildDrawtextFilter({
      text: safeBadge,
      x: 18,
      y: isVertical ? "h-54" : "h-38",
      fontsize: 15,
      fontcolor: "white@0.92",
      bold: true,
      box: true,
      boxcolor: "black@0.72",
      boxborderw: 6
    });
    vf += `,${badgeDraw}`;
  }
  if (subtitleCues && subtitleCues.length > 0) {
    for (const cue of subtitleCues) {
      const lines = wrapSubtitleLines(cue.text, isVertical ? 32 : 46);
      if (lines.length === 0) continue;
      const enableExpr = `between(t,${cue.startOffsetSec.toFixed(1)},${cue.endOffsetSec.toFixed(1)})`;
      if (lines.length === 1) {
        vf += `,${buildDrawtextFilter({
          text: lines[0],
          x: "(w-text_w)/2",
          y: isVertical ? "h-126" : "h-92",
          fontsize: isVertical ? 20 : 23,
          fontcolor: "white@0.98",
          bold: true,
          box: true,
          boxcolor: "black@0.80",
          boxborderw: 8,
          shadowcolor: "black@0.9",
          shadowx: 1,
          shadowy: 1,
          enableExpr
        })}`;
      } else {
        vf += `,${buildDrawtextFilter({
          text: lines[0],
          x: "(w-text_w)/2",
          y: isVertical ? "h-158" : "h-124",
          fontsize: isVertical ? 19 : 22,
          fontcolor: "white@0.98",
          bold: true,
          box: true,
          boxcolor: "black@0.80",
          boxborderw: 8,
          shadowcolor: "black@0.9",
          shadowx: 1,
          shadowy: 1,
          enableExpr
        })},${buildDrawtextFilter({
          text: lines[1],
          x: "(w-text_w)/2",
          y: isVertical ? "h-124" : "h-90",
          fontsize: isVertical ? 19 : 22,
          fontcolor: "white@0.98",
          bold: true,
          box: true,
          boxcolor: "black@0.80",
          boxborderw: 8,
          shadowcolor: "black@0.9",
          shadowx: 1,
          shadowy: 1,
          enableExpr
        })}`;
      }
    }
  }
  vf += "[vout]";
  args.push(
    "-t",
    String(durationSec),
    "-filter_complex",
    vf,
    "-map",
    "[vout]",
    "-map",
    "0:a?",
    "-af",
    "volume=0.82,loudnorm=I=-16:TP=-1.5:LRA=11",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-tune",
    "zerolatency",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-movflags",
    "+faststart",
    "-shortest",
    outputPath
  );
  await runFfmpegClipRenderWithTextFallback(args, isLocalInput ? 45e3 : 12e4, { signal });
}
async function renderSceneSegmentFast(opts) {
  const {
    streamUrl,
    headersArgs,
    hlsTimeline,
    speedMode,
    aspectRatio,
    startSec,
    durationSec,
    outputPath,
    workDir,
    badgeText,
    subtitleCues,
    signal
  } = opts;
  if (signal?.aborted) {
    throw new Error("FFmpeg render cancelled");
  }
  const hasSubtitles = Boolean(subtitleCues && subtitleCues.length > 0);
  const allowStreamCopy = speedMode === "turbo" && aspectRatio === "16:9" && !hasSubtitles;
  if (hlsTimeline) {
    const endSec = startSec + durationSec;
    const chosen = hlsTimeline.segments.filter(
      (seg) => seg.startSec + seg.durationSec > startSec && seg.startSec < endSec + 2
    );
    if (chosen.length > 0) {
      try {
        const initPromise = hlsTimeline.initUrl ? fetchBinarySafe(
          hlsTimeline.initUrl,
          hlsTimeline.headers,
          hlsTimeline.headers.Referer === void 0 ? hlsTimeline.isLocal : hlsTimeline.initUrl.startsWith(getLocalOrigin())
        ) : Promise.resolve(null);
        const segPromises = chosen.map(
          (s) => fetchBinarySafe(s.url, hlsTimeline.headers, s.url.startsWith(getLocalOrigin()))
        );
        const [initBuf, ...segBufs] = await Promise.all([initPromise, ...segPromises]);
        const bufs = [];
        if (initBuf && initBuf.length > 0) bufs.push(initBuf);
        for (const b of segBufs) {
          if (b && b.length > 512) bufs.push(b);
        }
        if (bufs.length > 0) {
          const joined = Buffer.concat(bufs);
          const isTsRaw = !initBuf && joined.length > 4 && joined[0] === 71;
          const rawPath = path7.join(
            workDir,
            `hls_raw_${crypto6.randomUUID().slice(0, 6)}.${isTsRaw ? "ts" : "mp4"}`
          );
          await fs8.promises.writeFile(rawPath, joined);
          try {
            if (allowStreamCopy) {
              const muxArgs = [
                "-y",
                "-threads",
                "1",
                "-i",
                rawPath,
                "-t",
                String(durationSec),
                "-map",
                "0:v:0",
                "-map",
                "0:a:0?",
                "-c",
                "copy",
                ...isTsRaw ? ["-bsf:a", "aac_adtstoasc"] : [],
                "-avoid_negative_ts",
                "make_zero",
                "-movflags",
                "+faststart",
                outputPath
              ];
              await runFfmpegClipRender(muxArgs, 25e3, { signal });
              const spec = await probeClipVideoSpec(outputPath);
              if (fs8.existsSync(outputPath) && fs8.statSync(outputPath).size > 16384 && spec && spec.codec === "h264") {
                return;
              }
            } else {
              const localStart = Math.max(0, startSec - chosen[0].startSec);
              await runSceneTranscodeFfmpeg({
                inputPath: rawPath,
                isLocalInput: true,
                headersArgs: [],
                startSec: localStart,
                durationSec,
                aspectRatio,
                badgeText,
                subtitleCues,
                outputPath,
                signal
              });
              if (fs8.existsSync(outputPath) && fs8.statSync(outputPath).size > 16384) {
                return;
              }
            }
          } finally {
            await fs8.promises.rm(rawPath, { force: true }).catch(() => {
            });
          }
        }
      } catch (err) {
        if (signal?.aborted) throw err;
      }
    }
  }
  if (allowStreamCopy) {
    try {
      await runFfmpegClipRender(
        [
          "-y",
          "-threads",
          "1",
          ...headersArgs,
          "-reconnect",
          "1",
          "-reconnect_streamed",
          "1",
          "-reconnect_delay_max",
          "3",
          "-ss",
          String(startSec),
          "-i",
          streamUrl,
          "-t",
          String(durationSec),
          "-map",
          "0:v:0",
          "-map",
          "0:a:0?",
          "-c",
          "copy",
          "-avoid_negative_ts",
          "make_zero",
          "-movflags",
          "+faststart",
          outputPath
        ],
        45e3,
        { signal }
      );
      const spec = await probeClipVideoSpec(outputPath);
      if (fs8.existsSync(outputPath) && fs8.statSync(outputPath).size > 16384 && spec && spec.codec === "h264") {
        return;
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }
  await runSceneTranscodeFfmpeg({
    inputPath: streamUrl,
    isLocalInput: false,
    headersArgs,
    startSec,
    durationSec,
    aspectRatio,
    badgeText,
    subtitleCues,
    outputPath,
    signal
  });
}
async function renderSceneWithSourceFailover(opts) {
  let lastErr = null;
  for (const entry of opts.candidates) {
    if (opts.signal?.aborted) throw new Error("Generaci\xF3n cancelada por el usuario");
    try {
      await renderSceneSegmentFast({
        streamUrl: entry.cand.streamUrl,
        headersArgs: entry.cand.headersArgs,
        hlsTimeline: entry.hlsTimeline,
        speedMode: opts.speedMode,
        aspectRatio: opts.aspectRatio,
        startSec: opts.startSec,
        durationSec: opts.durationSec,
        outputPath: opts.outputPath,
        workDir: opts.workDir,
        badgeText: opts.badgeText,
        subtitleCues: opts.subtitleCues,
        signal: opts.signal
      });
      return;
    } catch (err) {
      lastErr = err;
      if (opts.signal?.aborted) throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("No se pudo procesar esta escena");
}
async function concatMp4FilesSafe(inputFiles, outputPath, workDir, fallbackTitle, opts) {
  if (inputFiles.length === 1) {
    await fs8.promises.copyFile(inputFiles[0], outputPath);
    return;
  }
  const fastCopy = Boolean(opts?.fastCopy);
  await compileHighlightsConcatTurbo(inputFiles, outputPath, fallbackTitle, workDir, {
    aspectRatio: opts?.aspectRatio || "16:9",
    resolution: opts?.resolution,
    chapterLabels: fastCopy ? void 0 : opts?.chapterLabels,
    insertTitleCards: fastCopy ? false : Boolean(opts?.insertTitleCards),
    titleCardDurationSec: opts?.titleCardDurationSec ?? 1.5,
    loudnorm: fastCopy ? false : opts?.loudnorm ?? false,
    transitionSec: fastCopy ? 0 : opts?.transitionSec ?? 0.35,
    threads: 1,
    signal: opts?.signal
  });
}
async function processMovieRecapJob(jobId, params) {
  const ctrl = activeControllers.get(jobId);
  const jobDir = getJobDir(jobId);
  if (!ctrl || !jobDir) return;
  const updateJob = async (mutator) => {
    const target = jobsCache.find((j) => j.id === jobId);
    if (!target) return;
    mutator(target);
    target.updatedAt = Date.now();
    emitJobUpdate(target);
    await persistJobsAndPrune().catch(() => {
    });
  };
  const workDir = path7.join(os8.tmpdir(), `riffan-recap-${jobId}`);
  const targetDurationMin = normalizeDurationMin(params.targetDurationMin);
  const aspectRatio = normalizeAspectRatio(params.aspectRatio);
  const spoilerFree = Boolean(params.spoilerFree);
  const narrationEnabled = Boolean(params.narrationEnabled);
  try {
    await fs8.promises.mkdir(jobDir, { recursive: true });
    await fs8.promises.mkdir(workDir, { recursive: true });
    await updateJob((j) => {
      j.status = "resolving";
      j.stageKey = "narrative_analysis";
      j.progressPct = 4;
      j.statusMessage = `Buscando se\xF1al HD de "${params.title}" (${params.preferLang || "ES"})...`;
    });
    if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
    const allCandidates = await resolveMovieStreamCandidatesForRecap(params, ctrl.abortController.signal);
    if (allCandidates.length === 0) {
      throw new Error("No se encontr\xF3 un enlace de reproducci\xF3n compatible para generar el resumen.");
    }
    const healthyEntries = [];
    for (const cand of allCandidates.slice(0, 4)) {
      if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
      const health = await probeRecapStreamCandidateHealth(cand, ctrl.abortController.signal);
      if (health.healthy) {
        healthyEntries.push({
          cand,
          hlsTimeline: health.hlsTimeline,
          durationSec: health.durationSec
        });
        if (healthyEntries.length >= 2) break;
      }
    }
    const activeEntries = healthyEntries.length > 0 ? healthyEntries : allCandidates.slice(0, 2).map((cand) => ({ cand, hlsTimeline: null, durationSec: null }));
    const resolved = activeEntries[0].cand;
    if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
    await updateJob((j) => {
      j.preferLang = resolved.resolvedLang;
      j.stageKey = "narrative_analysis";
      j.progressPct = 8;
      j.statusMessage = "1. An\xE1lisis narrativo con Gemini...";
    });
    const speedMode = params.speedMode === "hd" ? "hd" : "turbo";
    const probedDuration = activeEntries[0].durationSec;
    const fallbackDuration = params.runtimeMin && params.runtimeMin > 20 ? params.runtimeMin * 60 : 5700;
    const sourceDurationSec = Math.max(720, Math.round(probedDuration || fallbackDuration));
    const layout = normalizePartLayout(params.layout, targetDurationMin);
    const baseLabels = getActLabelsForLayout(layout, spoilerFree);
    const aiPlan = await planIntelligentMovieNarrativeWithGemini({
      title: params.title,
      origTitle: params.origTitle,
      year: params.year,
      parts: baseLabels.map((actTitle, idx) => ({
        partKey: `part-${idx + 1}`,
        partNumber: idx + 1,
        actTitle
      })),
      spoilerFree,
      narrationEnabled,
      targetDurationMin,
      signal: ctrl.abortController.signal
    });
    await updateJob((j) => {
      j.stageKey = "key_moments";
      j.progressPct = 13;
      j.statusMessage = "2. Localizando momentos cumbre y cortes de plano (keyframes)...";
    });
    const plan = computePartScenePlan(sourceDurationSec, layout, {
      targetDurationMin,
      spoilerFree,
      aiChapterWindows: aiPlan.chapterWindows
    });
    const primaryEntry = activeEntries[0];
    const minBound = Math.max(12, Math.round(sourceDurationSec * 0.04));
    const maxBound = Math.round(sourceDurationSec * (spoilerFree ? 0.68 : 0.94));
    for (const partPlan of plan) {
      for (const sc of partPlan.scenes) {
        if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
        sc.startSec = await snapStartToKeyframeAndSceneCut({
          targetStartSec: sc.startSec,
          hlsTimeline: primaryEntry.hlsTimeline,
          streamUrl: primaryEntry.cand.streamUrl,
          headersArgs: primaryEntry.cand.headersArgs,
          minSec: minBound,
          maxSec: Math.max(minBound + 5, maxBound - sc.durationSec)
        });
      }
    }
    await updateJob((j) => {
      j.stageKey = "subtitles";
      j.progressPct = 17;
      j.statusMessage = "3. Preparando subt\xEDtulos explicativos sincronizados por acto...";
    });
    const totalScenes = plan.reduce((acc, p) => acc + p.scenes.length, 0);
    let completedScenes = 0;
    await updateJob((j) => {
      j.sourceDurationSec = sourceDurationSec;
      j.speedMode = speedMode;
      j.layout = layout;
      j.parts = j.parts.map((p) => {
        const planned = plan.find((pl) => pl.partKey === p.partKey);
        return planned ? { ...p, actTitle: planned.actTitle } : p;
      });
      j.status = "rendering";
      j.stageKey = "rendering_mp4";
      j.progressPct = 20;
      j.statusMessage = `4. Renderizando MP4 guiado \xB7 ${plan.length} actos (${targetDurationMin} min \xB7 ${aspectRatio})`;
    });
    const narrationScripts = aiPlan.narrations;
    const readyPartFiles = [];
    const partActualDurations = {};
    for (const partPlan of plan) {
      if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
      await updateJob((j) => {
        const partRec = j.parts.find((p) => p.partNumber === partPlan.partNumber);
        if (partRec) partRec.status = "rendering";
        j.stageKey = "rendering_mp4";
        j.statusMessage = `Renderizando Acto ${partPlan.partNumber}/${plan.length}: ${partPlan.actTitle}...`;
      });
      const badge = `Acto ${partPlan.partNumber}/${plan.length} \xB7 ${partPlan.actTitle}`;
      const partSubtitlePool = aiPlan.subtitles[partPlan.partKey] || [];
      const sceneFiles = [];
      for (let sIdx = 0; sIdx < partPlan.scenes.length; sIdx += 1) {
        if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
        const sc = partPlan.scenes[sIdx];
        const sceneOut = path7.join(workDir, `p${partPlan.partNumber}_s${sIdx + 1}.mp4`);
        const cues = buildSceneSubtitleCues(
          partSubtitlePool,
          sIdx,
          partPlan.scenes.length,
          sc.durationSec
        );
        await renderSceneWithSourceFailover({
          candidates: activeEntries,
          speedMode,
          aspectRatio,
          startSec: sc.startSec,
          durationSec: sc.durationSec,
          outputPath: sceneOut,
          workDir,
          badgeText: badge,
          subtitleCues: cues,
          signal: ctrl.abortController.signal
        });
        sceneFiles.push(sceneOut);
        completedScenes += 1;
        const pct = Math.min(89, 20 + Math.round(completedScenes / Math.max(1, totalScenes) * 69));
        await updateJob((j) => {
          j.progressPct = pct;
          j.statusMessage = `Acto ${partPlan.partNumber}/${plan.length} (${completedScenes}/${totalScenes} escenas con subt\xEDtulos)`;
        });
      }
      if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
      const partOutPath = path7.resolve(jobDir, `${partPlan.partKey}.mp4`);
      if (!partOutPath.startsWith(jobDir + path7.sep)) {
        throw new Error("Ruta de archivo inv\xE1lida");
      }
      await concatMp4FilesSafe(sceneFiles, partOutPath, workDir, badge, {
        aspectRatio,
        resolution: aspectRatio === "9:16" ? "576p" : "720p",
        loudnorm: false,
        transitionSec: 0.35,
        fastCopy: false,
        signal: ctrl.abortController.signal
      });
      for (const sf of sceneFiles) {
        await fs8.promises.rm(sf, { force: true }).catch(() => {
        });
      }
      if (narrationEnabled && narrationScripts[partPlan.partKey]) {
        await synthesizeAndMixPartNarration({
          partPath: partOutPath,
          narrationText: narrationScripts[partPlan.partKey],
          workDir,
          partKey: partPlan.partKey,
          signal: ctrl.abortController.signal
        });
      }
      const [partStat, partDur] = await Promise.all([
        fs8.promises.stat(partOutPath),
        probeClipDurationSec(partOutPath)
      ]);
      const plannedDur = partPlan.scenes.reduce((sum, sc) => sum + sc.durationSec, 0);
      partActualDurations[partPlan.partKey] = Math.round(partDur || plannedDur);
      let posterSaved = false;
      if (partPlan.partNumber === 1) {
        const posterPath = path7.resolve(jobDir, "poster.jpg");
        if (posterPath.startsWith(jobDir + path7.sep)) {
          await runFfmpegClipRender(
            [
              "-y",
              "-ss",
              "6",
              "-i",
              partOutPath,
              "-vframes",
              "1",
              "-vf",
              "scale=480:-2:flags=fast_bilinear",
              "-q:v",
              "6",
              posterPath
            ],
            1e4,
            { signal: ctrl.abortController.signal }
          ).catch(() => {
          });
          posterSaved = fs8.existsSync(posterPath);
        }
      }
      readyPartFiles.push(partOutPath);
      await updateJob((j) => {
        if (posterSaved) {
          j.hasPoster = true;
          j.posterUrl = `/api/clips/movie-recap/${encodeURIComponent(jobId)}/poster.jpg`;
        }
        const partRec = j.parts.find((p) => p.partNumber === partPlan.partNumber);
        if (partRec) {
          partRec.status = "ready";
          partRec.error = void 0;
          partRec.actualDurationSec = Math.round(partDur || partRec.targetDurationSec);
          partRec.sizeBytes = partStat.size;
          partRec.videoUrl = `/api/clips/movie-recap/${encodeURIComponent(jobId)}/video/${partPlan.partKey}.mp4`;
        }
      });
    }
    if (ctrl.cancelled || ctrl.abortController.signal.aborted) return;
    await updateJob((j) => {
      j.status = "stitching";
      j.stageKey = "rendering_mp4";
      j.masterStatus = "rendering";
      j.progressPct = 92;
      j.statusMessage = `4. Uniendo actos en Resumen Completo Guiado (${targetDurationMin} min)...`;
    });
    const masterOutPath = path7.resolve(jobDir, "master.mp4");
    if (masterOutPath.startsWith(jobDir + path7.sep) && readyPartFiles.length > 0) {
      const cardDur = 1.5;
      const xfadeDur = 0.4;
      await concatMp4FilesSafe(readyPartFiles, masterOutPath, workDir, `Resumen ${params.title}`, {
        aspectRatio,
        resolution: aspectRatio === "9:16" ? "576p" : "720p",
        fastCopy: false,
        insertTitleCards: true,
        titleCardDurationSec: cardDur,
        loudnorm: false,
        transitionSec: xfadeDur,
        chapterLabels: plan.map((p) => sanitizeClipText(`Acto ${p.partNumber} \xB7 ${p.actTitle}`, 40)),
        signal: ctrl.abortController.signal
      });
      const masterSpec = await probeClipVideoSpec(masterOutPath);
      if (!masterSpec || masterSpec.codec !== "h264") {
        await concatMp4FilesSafe(readyPartFiles, masterOutPath, workDir, `Resumen ${params.title}`, {
          aspectRatio,
          resolution: aspectRatio === "9:16" ? "576p" : "720p",
          fastCopy: false,
          signal: ctrl.abortController.signal
        });
      }
      const [masterStat, masterDur] = await Promise.all([
        fs8.promises.stat(masterOutPath),
        probeClipDurationSec(masterOutPath)
      ]);
      const chapters = [];
      let cursorSec = 0;
      for (let i = 0; i < plan.length; i += 1) {
        const p = plan[i];
        const plannedDur = p.scenes.reduce((sum, sc) => sum + sc.durationSec, 0);
        const partDur = Math.max(4, partActualDurations[p.partKey] || plannedDur);
        const chapterStart = i === 0 ? 0 : Math.max(0, Math.round(cursorSec));
        chapters.push({
          partKey: p.partKey,
          actTitle: p.actTitle,
          startSec: chapterStart,
          durationSec: partDur,
          summary: aiPlan.summaries[p.partKey]
        });
        cursorSec = chapterStart + cardDur - xfadeDur + partDur - xfadeDur;
      }
      await updateJob((j) => {
        j.status = "completed";
        j.stageKey = "completed";
        j.masterStatus = "ready";
        j.chapters = chapters;
        j.masterDurationSec = Math.round(masterDur || j.totalTargetSec);
        j.masterSizeBytes = masterStat.size;
        j.masterUrl = `/api/clips/movie-recap/${encodeURIComponent(jobId)}/video/master.mp4`;
        j.progressPct = 100;
        j.statusMessage = `Resumen guiado de ${targetDurationMin} min listo (${j.parts.length} actos + completo)`;
      });
    }
  } catch (err) {
    if (ctrl.cancelled || ctrl.abortController.signal.aborted) {
      await updateJob((j) => {
        j.status = "cancelled";
        j.statusMessage = "Generaci\xF3n cancelada por el usuario";
      });
      return;
    }
    const rawMsg = err?.message || "Error generando el resumen de pel\xEDcula";
    const msg = sanitizeUserFacingMovieRecapError(rawMsg);
    logger.warn({ jobId, err: rawMsg }, "movie_recap_job_failed");
    await updateJob((j) => {
      j.status = "failed";
      j.error = msg;
      j.statusMessage = msg;
      for (const p of j.parts) {
        if (p.status === "rendering") {
          p.status = "error";
          p.error = msg;
        }
      }
      if (j.masterStatus === "rendering") j.masterStatus = "error";
    });
  } finally {
    activeControllers.delete(jobId);
    await fs8.promises.rm(workDir, { recursive: true, force: true }).catch(() => {
    });
  }
}
async function startMovieRecapJob(params) {
  await ensureStorageReady2();
  const cleanTitle = sanitizeClipText(params.title || "Pel\xEDcula", 64) || "Pel\xEDcula";
  const targetDurationMin = normalizeDurationMin(params.targetDurationMin);
  const layout = normalizePartLayout(params.layout, targetDurationMin);
  const speedMode = params.speedMode === "hd" ? "hd" : "turbo";
  const aspectRatio = normalizeAspectRatio(params.aspectRatio);
  const spoilerFree = Boolean(params.spoilerFree);
  const narrationEnabled = Boolean(params.narrationEnabled);
  const preferLang = String(params.preferLang || "ES").toUpperCase();
  if (!params.force) {
    const existing = jobsCache.find((j) => {
      const sameMovie = params.tmdbId && params.tmdbId > 0 ? j.tmdbId === params.tmdbId : j.title.toLowerCase() === cleanTitle.toLowerCase();
      if (!sameMovie) return false;
      const sameOpts = j.layout === layout && (j.speedMode || "turbo") === speedMode && normalizeDurationMin(j.targetDurationMin) === targetDurationMin && normalizeAspectRatio(j.aspectRatio) === aspectRatio && Boolean(j.spoilerFree) === spoilerFree && Boolean(j.narrationEnabled) === narrationEnabled && j.preferLang === preferLang;
      if (!sameOpts) return false;
      if (j.status === "queued" || j.status === "resolving" || j.status === "rendering" || j.status === "stitching") {
        return true;
      }
      if (j.status === "completed" && j.masterUrl) {
        const dir = getJobDir(j.id);
        return Boolean(dir && fs8.existsSync(path7.join(dir, "master.mp4")));
      }
      return false;
    });
    if (existing) {
      return existing;
    }
  }
  const labels = getActLabelsForLayout(layout, spoilerFree);
  const totalTargetSec = targetDurationMin * 60;
  const partTargetSec = Math.round(totalTargetSec / labels.length);
  const safeBaseName = cleanTitle.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32) || "pelicula";
  const jobId = `mrecap_${Date.now()}_${crypto6.randomUUID().slice(0, 6)}`;
  const parts = labels.map((actTitle, idx) => {
    const partNum = idx + 1;
    const partKey = `part-${partNum}`;
    return {
      partKey,
      partNumber: partNum,
      actTitle,
      targetDurationSec: partTargetSec,
      actualDurationSec: 0,
      status: "pending",
      fileName: `RiffanTV_Resumen_${safeBaseName}_${targetDurationMin}min_Parte_${partNum}_de_${labels.length}.mp4`
    };
  });
  const job = {
    id: jobId,
    tmdbId: params.tmdbId,
    title: cleanTitle,
    origTitle: params.origTitle,
    year: params.year,
    poster: params.poster,
    preferLang,
    layout,
    speedMode,
    targetDurationMin,
    aspectRatio,
    spoilerFree,
    narrationEnabled,
    movidyUrl: params.movidyUrl,
    gnulaUrl: params.gnulaUrl,
    vestUrl: params.vestUrl,
    directUrl: params.directUrl,
    status: "queued",
    stageKey: "narrative_analysis",
    progressPct: 1,
    statusMessage: `En cola para procesar resumen guiado de ${targetDurationMin} min (${labels.length} actos)...`,
    sourceDurationSec: (params.runtimeMin || 95) * 60,
    totalTargetSec,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    hasPoster: false,
    parts,
    masterStatus: "pending",
    masterDurationSec: 0,
    masterFileName: `RiffanTV_Resumen_Completo_${targetDurationMin}min_${safeBaseName}.mp4`
  };
  jobsCache.unshift(job);
  await persistJobsAndPrune();
  activeControllers.set(jobId, {
    cancelled: false,
    abortController: new AbortController()
  });
  enqueueRecapTask(() => processMovieRecapJob(jobId, params));
  return job;
}
async function cancelMovieRecapJob(jobId) {
  if (!isValidMovieRecapJobId(jobId)) return null;
  await ensureStorageReady2();
  const ctrl = activeControllers.get(jobId);
  if (ctrl) {
    ctrl.cancelled = true;
    ctrl.abortController.abort();
  }
  const target = jobsCache.find((j) => j.id === jobId);
  if (!target) return null;
  if (target.status === "queued" || target.status === "resolving" || target.status === "rendering" || target.status === "stitching") {
    target.status = "cancelled";
    target.statusMessage = "Generaci\xF3n cancelada por el usuario";
    target.updatedAt = Date.now();
    emitJobUpdate(target);
    await persistJobsAndPrune().catch(() => {
    });
  }
  return target;
}
async function retryMovieRecapPart(jobId, partKey) {
  if (!isValidMovieRecapJobId(jobId) || !isValidMovieRecapPartKey(partKey) || partKey === "master") {
    return null;
  }
  await ensureStorageReady2();
  const target = jobsCache.find((j) => j.id === jobId);
  const jobDir = getJobDir(jobId);
  if (!target || !jobDir) return null;
  const partRec = target.parts.find((p) => p.partKey === partKey);
  if (!partRec) return null;
  const abortController = new AbortController();
  activeControllers.set(jobId, { cancelled: false, abortController });
  const updateJob = async (mutator) => {
    const j = jobsCache.find((x) => x.id === jobId);
    if (!j) return;
    mutator(j);
    j.updatedAt = Date.now();
    emitJobUpdate(j);
    await persistJobsAndPrune().catch(() => {
    });
  };
  await updateJob((j) => {
    j.status = "rendering";
    j.error = void 0;
    const p = j.parts.find((x) => x.partKey === partKey);
    if (p) {
      p.status = "rendering";
      p.error = void 0;
    }
    j.statusMessage = `Reintentando Parte ${partRec.partNumber}...`;
  });
  enqueueRecapTask(async () => {
    const workDir = path7.join(os8.tmpdir(), `riffan-recap-retry-${jobId}-${partKey}`);
    const ctrl = activeControllers.get(jobId);
    const sig = ctrl?.abortController.signal;
    try {
      await fs8.promises.mkdir(jobDir, { recursive: true });
      await fs8.promises.mkdir(workDir, { recursive: true });
      const resolved = await resolveMovieStreamForRecap(
        {
          tmdbId: target.tmdbId,
          title: target.title,
          origTitle: target.origTitle,
          year: target.year,
          preferLang: target.preferLang,
          movidyUrl: target.movidyUrl,
          gnulaUrl: target.gnulaUrl,
          vestUrl: target.vestUrl,
          directUrl: target.directUrl
        },
        sig
      );
      if (!resolved) {
        throw new Error("No se encontr\xF3 fuente compatible para reintentar esta parte.");
      }
      const targetDurationMin = normalizeDurationMin(target.targetDurationMin);
      const aspectRatio = normalizeAspectRatio(target.aspectRatio);
      const spoilerFree = Boolean(target.spoilerFree);
      const speedMode = target.speedMode === "hd" ? "hd" : "turbo";
      const hlsTimeline = speedMode === "turbo" && aspectRatio === "16:9" ? await parseHlsMovieTimeline(resolved.streamUrl).catch(() => null) : null;
      const plan = computePartScenePlan(target.sourceDurationSec, target.layout, {
        targetDurationMin,
        spoilerFree
      });
      const partPlan = plan.find((p) => p.partKey === partKey);
      if (!partPlan) throw new Error("Cap\xEDtulo no encontrado");
      const badge = `Acto ${partPlan.partNumber}/${plan.length} \xB7 ${partPlan.actTitle}`;
      const fallbackPlan = buildFallbackNarrativePlan({
        title: target.title,
        parts: [{ partKey: partPlan.partKey, partNumber: partPlan.partNumber, actTitle: partPlan.actTitle }],
        spoilerFree
      });
      const partSubtitlePool = fallbackPlan.subtitles[partPlan.partKey] || [];
      const sceneFiles = [];
      for (let sIdx = 0; sIdx < partPlan.scenes.length; sIdx += 1) {
        if (sig?.aborted) throw new Error("Operaci\xF3n cancelada");
        const sc = partPlan.scenes[sIdx];
        const sceneOut = path7.join(workDir, `p${partPlan.partNumber}_s${sIdx + 1}.mp4`);
        const snappedStart = await snapStartToKeyframeAndSceneCut({
          targetStartSec: sc.startSec,
          hlsTimeline,
          streamUrl: resolved.streamUrl,
          headersArgs: resolved.headersArgs,
          minSec: Math.max(12, Math.round(target.sourceDurationSec * 0.04)),
          maxSec: Math.max(
            24,
            Math.round(target.sourceDurationSec * (spoilerFree ? 0.68 : 0.94)) - sc.durationSec
          )
        });
        await renderSceneSegmentFast({
          streamUrl: resolved.streamUrl,
          headersArgs: resolved.headersArgs,
          hlsTimeline,
          speedMode,
          aspectRatio,
          startSec: snappedStart,
          durationSec: sc.durationSec,
          outputPath: sceneOut,
          workDir,
          badgeText: badge,
          subtitleCues: buildSceneSubtitleCues(
            partSubtitlePool,
            sIdx,
            partPlan.scenes.length,
            sc.durationSec
          ),
          signal: sig
        });
        sceneFiles.push(sceneOut);
      }
      const partOutPath = path7.resolve(jobDir, `${partKey}.mp4`);
      await concatMp4FilesSafe(sceneFiles, partOutPath, workDir, badge, {
        aspectRatio,
        resolution: aspectRatio === "9:16" ? "576p" : "720p",
        loudnorm: false,
        transitionSec: 0.35,
        fastCopy: false,
        signal: sig
      });
      for (const sf of sceneFiles) {
        await fs8.promises.rm(sf, { force: true }).catch(() => {
        });
      }
      const [partStat, partDur] = await Promise.all([
        fs8.promises.stat(partOutPath),
        probeClipDurationSec(partOutPath)
      ]);
      await updateJob((j) => {
        const p = j.parts.find((x) => x.partKey === partKey);
        if (p) {
          p.status = "ready";
          p.error = void 0;
          p.actualDurationSec = Math.round(partDur || p.targetDurationSec);
          p.sizeBytes = partStat.size;
          p.videoUrl = `/api/clips/movie-recap/${encodeURIComponent(jobId)}/video/${partKey}.mp4`;
        }
      });
      const currentJob = jobsCache.find((x) => x.id === jobId);
      if (currentJob && currentJob.parts.every((p) => p.status === "ready")) {
        const partPaths = currentJob.parts.map((p) => path7.resolve(jobDir, `${p.partKey}.mp4`));
        if (partPaths.every((p) => fs8.existsSync(p))) {
          await updateJob((j) => {
            j.status = "stitching";
            j.stageKey = "rendering_mp4";
            j.masterStatus = "rendering";
            j.statusMessage = "Uniendo todos los actos...";
          });
          const masterOutPath = path7.resolve(jobDir, "master.mp4");
          const cardDur = 1.5;
          const xfadeDur = 0.4;
          await concatMp4FilesSafe(partPaths, masterOutPath, workDir, `Resumen ${currentJob.title}`, {
            aspectRatio,
            resolution: aspectRatio === "9:16" ? "576p" : "720p",
            insertTitleCards: true,
            titleCardDurationSec: cardDur,
            loudnorm: false,
            transitionSec: xfadeDur,
            chapterLabels: currentJob.parts.map(
              (p) => sanitizeClipText(`Acto ${p.partNumber} \xB7 ${p.actTitle}`, 40)
            ),
            signal: sig
          });
          const [mStat, mDur] = await Promise.all([
            fs8.promises.stat(masterOutPath),
            probeClipDurationSec(masterOutPath)
          ]);
          const chapters = [];
          let cursorSec = 0;
          for (let i = 0; i < currentJob.parts.length; i += 1) {
            const p = currentJob.parts[i];
            const dur = Math.max(4, p.actualDurationSec || p.targetDurationSec);
            const chStart = i === 0 ? 0 : Math.max(0, Math.round(cursorSec));
            chapters.push({
              partKey: p.partKey,
              actTitle: p.actTitle,
              startSec: chStart,
              durationSec: dur
            });
            cursorSec = chStart + cardDur - xfadeDur + dur - xfadeDur;
          }
          await updateJob((j) => {
            j.status = "completed";
            j.stageKey = "completed";
            j.masterStatus = "ready";
            j.chapters = chapters;
            j.masterDurationSec = Math.round(mDur || j.totalTargetSec);
            j.masterSizeBytes = mStat.size;
            j.masterUrl = `/api/clips/movie-recap/${encodeURIComponent(jobId)}/video/master.mp4`;
            j.progressPct = 100;
            j.statusMessage = `Resumen guiado de ${targetDurationMin} min listo (${j.parts.length} actos + completo)`;
          });
          return;
        }
      }
      await updateJob((j) => {
        j.status = "failed";
        j.statusMessage = `Parte ${partPlan.partNumber} lista \xB7 quedan otras partes por completar`;
      });
    } catch (err) {
      const rawMsg = err?.message || "Error reintentando el cap\xEDtulo";
      const msg = sanitizeUserFacingMovieRecapError(rawMsg);
      await updateJob((j) => {
        j.status = ctrl?.cancelled ? "cancelled" : "failed";
        j.error = msg;
        j.statusMessage = msg;
        const p = j.parts.find((x) => x.partKey === partKey);
        if (p) {
          p.status = "error";
          p.error = msg;
        }
      });
    } finally {
      activeControllers.delete(jobId);
      await fs8.promises.rm(workDir, { recursive: true, force: true }).catch(() => {
      });
    }
  });
  return target;
}
async function listMovieRecapJobs() {
  await ensureStorageReady2();
  return [...jobsCache];
}
async function getMovieRecapJob(jobId) {
  if (!isValidMovieRecapJobId(jobId)) return null;
  await ensureStorageReady2();
  return jobsCache.find((j) => j.id === jobId) || null;
}
async function getMovieRecapFile(jobId, fileKeyRaw) {
  const job = await getMovieRecapJob(jobId);
  if (!job) return null;
  const dir = getJobDir(jobId);
  if (!dir) return null;
  if (fileKeyRaw === "poster.jpg") {
    const p = path7.resolve(dir, "poster.jpg");
    if (!p.startsWith(dir + path7.sep) || !fs8.existsSync(p)) return null;
    return { filePath: p, fileName: "poster.jpg" };
  }
  const fileKey = String(fileKeyRaw || "").replace(/\.mp4$/i, "");
  if (!isValidMovieRecapPartKey(fileKey)) return null;
  const filePath = path7.resolve(dir, `${fileKey}.mp4`);
  if (!filePath.startsWith(dir + path7.sep) || !fs8.existsSync(filePath)) return null;
  if (fileKey === "master") {
    return { filePath, fileName: job.masterFileName };
  }
  const partRec = job.parts.find((p) => p.partKey === fileKey);
  return { filePath, fileName: partRec?.fileName || `${jobId}_${fileKey}.mp4` };
}
async function deleteMovieRecapJob(jobId) {
  if (!isValidMovieRecapJobId(jobId)) return false;
  await ensureStorageReady2();
  const ctrl = activeControllers.get(jobId);
  if (ctrl) {
    ctrl.cancelled = true;
    ctrl.abortController.abort();
  }
  const idx = jobsCache.findIndex((j) => j.id === jobId);
  if (idx >= 0) {
    jobsCache.splice(idx, 1);
  }
  const dir = getJobDir(jobId);
  if (dir) {
    await fs8.promises.rm(dir, { recursive: true, force: true }).catch(() => {
    });
  }
  await persistJobsAndPrune();
  return idx >= 0;
}

// server/services/sharedGoalsStore.ts
init_logger();
init_localDataStore();
import crypto7 from "crypto";
import fs9 from "fs";
import path8 from "path";
var SHARED_ROOT = process.env.SHARED_GOALS_STORAGE_DIR ? path8.resolve(process.env.SHARED_GOALS_STORAGE_DIR) : resolveDataPath("shared-goals");
var CLIPS_DIR2 = path8.resolve(SHARED_ROOT, "clips");
var INDEX_FILE3 = path8.resolve(SHARED_ROOT, "index.json");
var CLIP_ID_RE2 = /^[a-zA-Z0-9_-]{4,80}$/;
var MAX_SHARED_CLIPS = 100;
var MAX_AGE_MS = 48 * 60 * 60 * 1e3;
var inMemoryIndex = null;
function isPathInsideDir(targetPath, baseDir) {
  const resolvedBase = path8.resolve(baseDir);
  const resolvedTarget = path8.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedBase + path8.sep);
}
async function ensureStorage() {
  await fs9.promises.mkdir(CLIPS_DIR2, { recursive: true });
}
async function readIndex() {
  if (inMemoryIndex) return inMemoryIndex;
  try {
    await ensureStorage();
    if (!fs9.existsSync(INDEX_FILE3)) {
      inMemoryIndex = [];
      return [];
    }
    const raw = await fs9.promises.readFile(INDEX_FILE3, "utf8");
    const parsed = JSON.parse(raw);
    inMemoryIndex = Array.isArray(parsed) ? parsed : [];
    return inMemoryIndex;
  } catch {
    inMemoryIndex = [];
    return [];
  }
}
async function writeIndex(records) {
  const cutoff = Date.now() - MAX_AGE_MS;
  const sorted = [...records].filter((r) => CLIP_ID_RE2.test(r.id) && r.createdAt >= cutoff).sort((a, b) => b.createdAt - a.createdAt);
  const kept = sorted.slice(0, MAX_SHARED_CLIPS);
  const pruned = sorted.slice(MAX_SHARED_CLIPS);
  inMemoryIndex = kept;
  try {
    await ensureStorage();
    await fs9.promises.writeFile(INDEX_FILE3, JSON.stringify(kept, null, 2), "utf8");
    for (const old of pruned) {
      const mp4 = path8.resolve(CLIPS_DIR2, `${old.id}.mp4`);
      const jpg = path8.resolve(CLIPS_DIR2, `${old.id}.jpg`);
      if (isPathInsideDir(mp4, CLIPS_DIR2)) {
        await fs9.promises.rm(mp4, { force: true }).catch(() => {
        });
      }
      if (isPathInsideDir(jpg, CLIPS_DIR2)) {
        await fs9.promises.rm(jpg, { force: true }).catch(() => {
        });
      }
    }
  } catch (err) {
    logger.warn({ err: err?.message }, "shared_goals_index_write_failed");
  }
}
function normalizeSafeClipId(raw) {
  const trimmed = String(raw || "").trim();
  if (!CLIP_ID_RE2.test(trimmed)) return null;
  return trimmed;
}
async function publishSharedGoalClip(opts) {
  await ensureStorage();
  const safeId = normalizeSafeClipId(opts.requestedId || "") || `gol_${Date.now()}_${crypto7.randomBytes(3).toString("hex")}`;
  const mp4Path = path8.resolve(CLIPS_DIR2, `${safeId}.mp4`);
  if (!isPathInsideDir(mp4Path, CLIPS_DIR2)) {
    throw new Error("Invalid shared clip path");
  }
  await fs9.promises.writeFile(mp4Path, opts.mp4Buffer);
  let hasPoster = false;
  if (opts.posterBuffer && opts.posterBuffer.length > 128) {
    const posterPath = path8.resolve(CLIPS_DIR2, `${safeId}.jpg`);
    if (isPathInsideDir(posterPath, CLIPS_DIR2)) {
      await fs9.promises.writeFile(posterPath, opts.posterBuffer);
      hasPoster = true;
    }
  }
  const record = {
    id: safeId,
    title: String(opts.title || "Gol en RiffanTV").slice(0, 80),
    matchTitle: String(opts.matchTitle || "RiffanTV").slice(0, 80),
    minuteLabel: String(opts.minuteLabel || "EN VIVO").slice(0, 24),
    scoreLabel: String(opts.scoreLabel || "").slice(0, 24),
    aspectRatio: opts.aspectRatio === "9:16" ? "9:16" : "16:9",
    cropMode: opts.cropMode === "smart_pan" ? "smart_pan" : "letterbox",
    durationSec: Math.max(1, Math.round(opts.durationSec || 28)),
    createdAt: Date.now(),
    fileName: String(opts.fileName || `${safeId}.mp4`).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 64),
    hasPoster
  };
  const current = await readIndex();
  const filtered = current.filter((r) => r.id !== safeId);
  await writeIndex([record, ...filtered]);
  return record;
}
async function getSharedGoalRecord(clipId) {
  const safeId = normalizeSafeClipId(clipId);
  if (!safeId) return null;
  const list = await readIndex();
  return list.find((r) => r.id === safeId) || null;
}
async function getSharedGoalVideoFile(clipId) {
  const safeId = normalizeSafeClipId(clipId);
  if (!safeId) return null;
  const filePath = path8.resolve(CLIPS_DIR2, `${safeId}.mp4`);
  if (!isPathInsideDir(filePath, CLIPS_DIR2)) return null;
  return fs9.existsSync(filePath) ? filePath : null;
}
async function getSharedGoalPosterFile(clipId) {
  const safeId = normalizeSafeClipId(clipId);
  if (!safeId) return null;
  const filePath = path8.resolve(CLIPS_DIR2, `${safeId}.jpg`);
  if (!isPathInsideDir(filePath, CLIPS_DIR2)) return null;
  return fs9.existsSync(filePath) ? filePath : null;
}

// server/routes/clipsRoutes.ts
var clipRenderRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 120,
  windowMs: 6e4,
  keyPrefix: "clip-render"
});
var clipPublishRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 120,
  windowMs: 6e4,
  keyPrefix: "clip-publish"
});
function sanitizeDownloadFilename(raw) {
  const cleaned = String(raw || "riffantv_clip").replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").slice(0, 48);
  return `${cleaned || "riffantv_clip"}.mp4`;
}
function streamMp4WithByteRanges(filePath, fileName, req, res) {
  let stat;
  try {
    stat = fs10.statSync(filePath);
  } catch {
    res.status(404).json({ ok: false, error: "Video file not accessible" });
    return;
  }
  const totalSize = stat.size;
  const rawSafe = fileName.replace(/["\r\n]/g, "_").trim() || "riffantv_video.mp4";
  const safeName = /\.mp4$/i.test(rawSafe) ? rawSafe : `${rawSafe}.mp4`;
  const forceAttachment = req.query.download === "1" || req.query.dl === "1" || String(req.query.download || "").toLowerCase() === "true";
  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Access-Control-Expose-Headers", "Content-Range, Content-Length, Accept-Ranges, Content-Disposition");
  res.setHeader(
    "Content-Disposition",
    `${forceAttachment ? "attachment" : "inline"}; filename="${safeName}"`
  );
  res.setHeader("Cache-Control", forceAttachment ? "no-store" : "public, max-age=3600");
  if (req.method === "HEAD") {
    res.setHeader("Content-Length", String(totalSize));
    res.status(200).end();
    return;
  }
  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(String(range).trim());
    if (!match) {
      res.setHeader("Content-Range", `bytes */${totalSize}`);
      res.status(416).end();
      return;
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(totalSize - 1, Number(match[2])) : totalSize - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= totalSize) {
      res.setHeader("Content-Range", `bytes */${totalSize}`);
      res.status(416).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);
    res.setHeader("Content-Length", String(chunkSize));
    const stream2 = fs10.createReadStream(filePath, { start, end });
    req.on("close", () => {
      try {
        stream2.destroy();
      } catch {
      }
    });
    stream2.on("error", () => {
      if (!res.headersSent) res.status(500).end();
    });
    stream2.pipe(res);
    return;
  }
  res.setHeader("Content-Length", String(totalSize));
  const stream = fs10.createReadStream(filePath);
  req.on("close", () => {
    try {
      stream.destroy();
    } catch {
    }
  });
  stream.on("error", () => {
    if (!res.headersSent) res.status(500).end();
  });
  stream.pipe(res);
}
function getLocalOrigin2() {
  return `http://127.0.0.1:${Number(ENV.port) || 3e3}`;
}
async function resolveSafeHlsFetch(rawUrl) {
  const clean = String(rawUrl || "").trim();
  if (!clean) return null;
  if (clean.startsWith("/api/")) {
    return {
      url: `${getLocalOrigin2()}${clean}`,
      headers: { "User-Agent": CHROME_UA, Accept: "*/*" },
      isLocal: true
    };
  }
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const isLocal = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "::1";
  const ref = resolveKnownUpstreamReferer(parsed.href) || `${parsed.origin}/`;
  return {
    url: parsed.href,
    headers: {
      "User-Agent": getPreferredUpstreamUa(parsed.href),
      Referer: ref,
      Accept: "*/*"
    },
    isLocal
  };
}
async function fetchHlsTextSafe(url, headers, isLocal) {
  if (!isLocal) {
    const check = await validateSafeOutboundUrl(url).catch(() => ({ safe: false }));
    if (check.safe) {
      const r2 = await streamingFetch(check.url.href, { headers, timeoutMs: 4500 });
      if (!r2.ok) return null;
      return { text: await r2.text(), finalUrl: r2.url || check.url.href };
    }
  }
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(4500) });
  if (!r.ok) return null;
  return { text: await r.text(), finalUrl: r.url || url };
}
async function fetchHlsBinarySafe(url, headers, isLocal) {
  if (!isLocal) {
    const check = await validateSafeOutboundUrl(url).catch(() => ({ safe: false }));
    if (check.safe) {
      const r2 = await streamingFetch(check.url.href, { headers, timeoutMs: 6500 });
      if (!r2.ok) return null;
      const ab2 = await r2.arrayBuffer();
      if (ab2.byteLength === 0 || ab2.byteLength > 14 * 1024 * 1024) return null;
      return Buffer.from(ab2);
    }
  }
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(6500) });
  if (!r.ok) return null;
  const ab = await r.arrayBuffer();
  if (ab.byteLength === 0 || ab.byteLength > 14 * 1024 * 1024) return null;
  return Buffer.from(ab);
}
async function downloadHlsTailBuffer(streamUrl, targetDurationSec) {
  const resolved = await resolveSafeHlsFetch(streamUrl);
  if (!resolved) return null;
  let curUrl = resolved.url;
  let playlistRes = await fetchHlsTextSafe(curUrl, resolved.headers, resolved.isLocal);
  if (!playlistRes || !playlistRes.text.includes("#EXTM3U")) return null;
  if (playlistRes.text.includes("#EXT-X-STREAM-INF")) {
    const lines2 = playlistRes.text.split(/\r?\n/).map((l) => l.trim());
    let bestUrl = null;
    let bestBw = -1;
    for (let i = 0; i < lines2.length; i += 1) {
      if (lines2[i].startsWith("#EXT-X-STREAM-INF:")) {
        const bwMatch = lines2[i].match(/BANDWIDTH=(\d+)/i);
        const bw = bwMatch ? Number(bwMatch[1]) : 1e6;
        const nextLine = lines2[i + 1];
        if (nextLine && !nextLine.startsWith("#")) {
          const cand = new URL(nextLine, playlistRes.finalUrl).href;
          if (bw > bestBw && bw <= 65e5) {
            bestBw = bw;
            bestUrl = cand;
          } else if (!bestUrl) {
            bestUrl = cand;
          }
        }
      }
    }
    if (!bestUrl) return null;
    curUrl = bestUrl;
    playlistRes = await fetchHlsTextSafe(
      curUrl,
      resolved.headers,
      curUrl.startsWith(getLocalOrigin2())
    );
    if (!playlistRes || !playlistRes.text.includes("#EXTM3U")) return null;
  }
  if (/#EXT-X-KEY:/i.test(playlistRes.text)) {
    return null;
  }
  const lines = playlistRes.text.split(/\r?\n/).map((l) => l.trim());
  let initUrl = null;
  const segs = [];
  let pendingDur = 4;
  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith("#EXT-X-MAP:")) {
      const m = line.match(/URI="([^"]+)"/i);
      if (m?.[1]) initUrl = new URL(m[1], playlistRes.finalUrl).href;
    } else if (line.startsWith("#EXTINF:")) {
      const m = line.match(/#EXTINF:([0-9.]+)/i);
      pendingDur = m ? Math.max(0.5, Number(m[1])) : 4;
    } else if (!line.startsWith("#")) {
      segs.push({ url: new URL(line, playlistRes.finalUrl).href, dur: pendingDur });
      pendingDur = 4;
    }
  }
  if (segs.length === 0) return null;
  const chosenSegs = [];
  let accDur = 0;
  for (let i = segs.length - 1; i >= 0; i -= 1) {
    chosenSegs.unshift(segs[i]);
    accDur += segs[i].dur;
    if (accDur >= targetDurationSec) break;
  }
  const initIsLocal = initUrl ? initUrl.startsWith(getLocalOrigin2()) : false;
  const initBuf = initUrl ? await fetchHlsBinarySafe(initUrl, resolved.headers, initIsLocal) : null;
  const segBuffers = await Promise.all(
    chosenSegs.map(
      (s) => fetchHlsBinarySafe(s.url, resolved.headers, s.url.startsWith(getLocalOrigin2()))
    )
  );
  const parts = [];
  if (initBuf && initBuf.length > 0) parts.push(initBuf);
  let validSegCount = 0;
  for (const b of segBuffers) {
    if (b && b.length > 512) {
      parts.push(b);
      validSegCount += 1;
    }
  }
  if (validSegCount === 0) return null;
  const combined = Buffer.concat(parts);
  const isTs = !initBuf && combined.length > 4 && combined[0] === 71;
  return {
    buffer: combined,
    inputFormat: isTs ? "ts" : "fmp4"
  };
}
async function resolveExistingClipPath(clipId) {
  const safeId = normalizeSafeClipId(clipId);
  if (!safeId) return null;
  return await getSharedGoalVideoFile(safeId) || await getServerAutoGoalClipFile(safeId);
}
function registerClipsRoutes(app2) {
  app2.post(
    "/api/clips/render-mp4",
    clipRenderRateLimit,
    express3.raw({
      type: ["video/*", "application/octet-stream", "application/x-riffan-av"],
      limit: "95mb"
    }),
    async (req, res) => {
      req.setTimeout(105e3);
      res.setTimeout(105e3);
      const rawBuffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!rawBuffer || rawBuffer.length < 1024) {
        res.status(400).json({ ok: false, error: "Clip buffer empty or invalid" });
        return;
      }
      const rawAspect = String(req.query.aspect || req.query.format || "16:9").toLowerCase();
      const aspect = rawAspect === "9:16" || rawAspect === "vertical" ? "9:16" : "16:9";
      const rawCrop = String(req.query.cropMode || "letterbox").toLowerCase();
      const cropMode = rawCrop === "smart_pan" ? "smart_pan" : "letterbox";
      const alreadyWatermarked = String(req.query.alreadyWatermarked || "0") === "1";
      const autoCenterAudio = String(req.query.autoCenterAudio || "0") === "1";
      const trimLastRaw = Number(req.query.trimLastSec || 0);
      const trimLastSec = Number.isFinite(trimLastRaw) && trimLastRaw > 0 ? Math.min(300, Math.max(3, Math.round(trimLastRaw))) : 0;
      const startOffsetRaw = Number(req.query.startOffsetSec ?? -1);
      let startOffsetSec = Number.isFinite(startOffsetRaw) && startOffsetRaw >= 0 ? startOffsetRaw : null;
      const durationRaw = Number(req.query.durationSec ?? 0);
      const explicitDurationSec = Number.isFinite(durationRaw) && durationRaw >= 3 ? Math.min(300, Math.round(durationRaw)) : null;
      const clipTitle = sanitizeClipText(String(req.query.title || ""), 46);
      const scoreLabel = sanitizeClipText(String(req.query.scoreLabel || ""), 28);
      const downloadName = sanitizeDownloadFilename(String(req.query.filename || "riffantv_goal"));
      const hasLogoMark = fs10.existsSync(LOGO_MARK_PATH);
      const contentType = String(req.headers["content-type"] || "").toLowerCase();
      const rawInputFormat = String(req.query.inputFormat || "").toLowerCase();
      const inputFormat = rawInputFormat === "ts" || contentType.includes("mp2t") ? "ts" : rawInputFormat === "fmp4" ? "fmp4" : rawInputFormat === "mp4" || contentType.includes("mp4") ? "mp4" : "webm";
      const { videoBuffer, audioBuffer } = parseDemuxedAvPacket(rawBuffer);
      const jobDir = path9.join(os9.tmpdir(), `riffan-clip-${crypto8.randomUUID()}`);
      const ext = inputFormat === "ts" ? "ts" : inputFormat === "fmp4" || inputFormat === "mp4" ? "mp4" : "webm";
      const inputPath = path9.join(jobDir, `input.${ext}`);
      const audioInputPath = audioBuffer ? path9.join(jobDir, `audio.${ext}`) : null;
      const outputPath = path9.join(jobDir, "output.mp4");
      const posterPath = path9.join(jobDir, "poster.jpg");
      let detectedAudioPeakSec = null;
      try {
        await runWithClipRenderQueue(async () => {
          await fs10.promises.mkdir(jobDir, { recursive: true });
          await fs10.promises.writeFile(inputPath, videoBuffer);
          if (audioBuffer && audioInputPath) {
            await fs10.promises.writeFile(audioInputPath, audioBuffer);
          }
          if (autoCenterAudio && startOffsetSec === null && trimLastSec === 0) {
            const audioEnvelope = await detectAudioPeakEnvelope(
              audioInputPath || inputPath,
              inputFormat
            ).catch(() => null);
            if (audioEnvelope?.peakSec !== null && audioEnvelope?.peakSec !== void 0) {
              detectedAudioPeakSec = audioEnvelope.peakSec;
              const targetWindow = explicitDurationSec || 28;
              const prePad = Math.min(18, Math.round(targetWindow * 0.64));
              const maxStart = Math.max(0, audioEnvelope.durationSec - targetWindow);
              startOffsetSec = Math.min(maxStart, Math.max(0, audioEnvelope.peakSec - prePad));
            }
          }
          let sseofSec = null;
          if (trimLastSec > 0 && startOffsetSec === null) {
            const probedDuration = await probeClipDurationSec(inputPath);
            if (probedDuration !== null && probedDuration > trimLastSec + 0.5) {
              sseofSec = trimLastSec;
            }
          }
          const panRatio = aspect === "9:16" && cropMode === "smart_pan" && !alreadyWatermarked ? await detectHorizontalActionPanRatio(inputPath, inputFormat).catch(() => 0.5) : 0.5;
          const primaryArgs = buildClipFfmpegArgs({
            inputPath,
            audioInputPath,
            inputFormat,
            outputPath,
            aspect,
            cropMode,
            panRatio,
            alreadyWatermarked,
            hasLogoMark,
            clipTitle,
            scoreLabel,
            sseofSec,
            startOffsetSec,
            durationSec: explicitDurationSec,
            loudnorm: true
          });
          try {
            await runFfmpegClipRenderWithTextFallback(primaryArgs);
          } catch (firstErr) {
            if (sseofSec !== null || startOffsetSec !== null) {
              const retryArgs = buildClipFfmpegArgs({
                inputPath,
                audioInputPath,
                inputFormat,
                outputPath,
                aspect,
                cropMode,
                panRatio,
                alreadyWatermarked,
                hasLogoMark,
                clipTitle,
                scoreLabel,
                sseofSec: null,
                startOffsetSec: null,
                durationSec: explicitDurationSec,
                loudnorm: true
              });
              await runFfmpegClipRenderWithTextFallback(retryArgs);
            } else {
              throw firstErr;
            }
          }
        });
        const [mp4Bytes, finalDuration] = await Promise.all([
          fs10.promises.readFile(outputPath),
          probeClipDurationSec(outputPath)
        ]);
        const posterBase64 = await extractClipPosterBase64(outputPath, posterPath, finalDuration, 18);
        res.setHeader("Content-Type", "video/mp4");
        res.setHeader("Content-Length", String(mp4Bytes.length));
        res.setHeader("Content-Disposition", `attachment; filename="${downloadName}"`);
        res.setHeader("Cache-Control", "no-store");
        res.setHeader(
          "Access-Control-Expose-Headers",
          "X-Clip-Poster-Base64, X-Clip-Duration-Sec, X-Clip-Audio-Peak-Sec"
        );
        if (posterBase64) {
          res.setHeader("X-Clip-Poster-Base64", posterBase64);
        }
        if (finalDuration && finalDuration > 0) {
          res.setHeader("X-Clip-Duration-Sec", String(Math.round(finalDuration)));
        }
        if (detectedAudioPeakSec !== null) {
          res.setHeader("X-Clip-Audio-Peak-Sec", String(detectedAudioPeakSec));
        }
        res.status(200).send(mp4Bytes);
      } catch (err) {
        logger.warn({ err: err?.message }, "clip_render_mp4_failed");
        res.status(500).json({ ok: false, error: "Unable to render MP4 clip" });
      } finally {
        await fs10.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {
        });
      }
    }
  );
  app2.post("/api/clips/capture-live", clipRenderRateLimit, express3.json({ limit: "16kb" }), async (req, res) => {
    req.setTimeout(7e4);
    res.setTimeout(7e4);
    const streamUrl = String(req.body?.streamUrl || "").trim();
    if (!streamUrl) {
      res.status(400).json({ ok: false, error: "streamUrl required" });
      return;
    }
    const rawAspect = String(req.body?.aspectRatio || "16:9").toLowerCase();
    const aspect = rawAspect === "9:16" || rawAspect === "vertical" ? "9:16" : "16:9";
    const rawCrop = String(req.body?.cropMode || "letterbox").toLowerCase();
    const cropMode = rawCrop === "smart_pan" ? "smart_pan" : "letterbox";
    const targetDuration = Math.min(60, Math.max(10, Math.round(Number(req.body?.durationSec) || 28)));
    const clipTitle = sanitizeClipText(String(req.body?.title || "RiffanTV"), 46);
    const matchTitle = sanitizeClipText(String(req.body?.matchTitle || clipTitle), 64);
    const scoreLabel = sanitizeClipText(String(req.body?.scoreLabel || ""), 28);
    const minuteLabel = sanitizeClipText(String(req.body?.minuteLabel || "EN VIVO"), 24);
    const hasLogoMark = fs10.existsSync(LOGO_MARK_PATH);
    const tail = await downloadHlsTailBuffer(streamUrl, targetDuration + 10).catch(() => null);
    if (!tail || tail.buffer.length < 4096) {
      res.status(422).json({ ok: false, error: "No hay segmentos HLS descargables en el servidor para esta se\xF1al" });
      return;
    }
    const jobDir = path9.join(os9.tmpdir(), `riffan-livecap-${crypto8.randomUUID()}`);
    const inputPath = path9.join(jobDir, `input.${tail.inputFormat === "ts" ? "ts" : "mp4"}`);
    const outputPath = path9.join(jobDir, "output.mp4");
    const posterPath = path9.join(jobDir, "poster.jpg");
    try {
      await runWithClipRenderQueue(async () => {
        await fs10.promises.mkdir(jobDir, { recursive: true });
        await fs10.promises.writeFile(inputPath, tail.buffer);
        const audioEnv = await detectAudioPeakEnvelope(inputPath, tail.inputFormat).catch(() => null);
        let startOffsetSec = null;
        if (audioEnv?.peakSec !== null && audioEnv?.peakSec !== void 0 && audioEnv.durationSec > targetDuration + 2) {
          const maxStart = Math.max(0, audioEnv.durationSec - targetDuration);
          startOffsetSec = Math.min(maxStart, Math.max(0, audioEnv.peakSec - Math.round(targetDuration * 0.64)));
        }
        const panRatio = aspect === "9:16" && cropMode === "smart_pan" ? await detectHorizontalActionPanRatio(inputPath, tail.inputFormat).catch(() => 0.5) : 0.5;
        const ffArgs = buildClipFfmpegArgs({
          inputPath,
          inputFormat: tail.inputFormat,
          outputPath,
          aspect,
          cropMode,
          panRatio,
          alreadyWatermarked: false,
          hasLogoMark,
          clipTitle,
          scoreLabel,
          sseofSec: startOffsetSec === null ? targetDuration : null,
          startOffsetSec,
          durationSec: targetDuration,
          loudnorm: true
        });
        await runFfmpegClipRenderWithTextFallback(ffArgs);
      });
      const [mp4Bytes, finalDuration] = await Promise.all([
        fs10.promises.readFile(outputPath),
        probeClipDurationSec(outputPath)
      ]);
      const posterBuf = await extractClipPosterBuffer(outputPath, posterPath, finalDuration, 18);
      const published = await publishSharedGoalClip({
        mp4Buffer: mp4Bytes,
        posterBuffer: posterBuf,
        title: clipTitle,
        matchTitle,
        minuteLabel,
        scoreLabel,
        aspectRatio: aspect,
        cropMode,
        durationSec: finalDuration || targetDuration
      }).catch(() => null);
      const posterBase64 = posterBuf && posterBuf.toString("base64").length <= 12e3 ? posterBuf.toString("base64") : null;
      res.setHeader("Content-Type", "video/mp4");
      res.setHeader("Content-Length", String(mp4Bytes.length));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader(
        "Access-Control-Expose-Headers",
        "X-Clip-Poster-Base64, X-Clip-Duration-Sec, X-Clip-Shared-Id"
      );
      if (posterBase64) res.setHeader("X-Clip-Poster-Base64", posterBase64);
      if (finalDuration && finalDuration > 0) {
        res.setHeader("X-Clip-Duration-Sec", String(Math.round(finalDuration)));
      }
      if (published?.id) {
        res.setHeader("X-Clip-Shared-Id", published.id);
      }
      res.status(200).send(mp4Bytes);
    } catch (err) {
      logger.warn({ err: err?.message }, "clip_capture_live_failed");
      res.status(500).json({ ok: false, error: "Error capturando se\xF1al en vivo desde servidor" });
    } finally {
      await fs10.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {
      });
    }
  });
  app2.post(
    "/api/clips/publish",
    clipPublishRateLimit,
    express3.raw({ type: ["video/mp4", "application/octet-stream"], limit: "35mb" }),
    async (req, res) => {
      const mp4Buffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!mp4Buffer || mp4Buffer.length < 1024) {
        res.status(400).json({ ok: false, error: "MP4 body required" });
        return;
      }
      const jobDir = path9.join(os9.tmpdir(), `riffan-pub-${crypto8.randomUUID()}`);
      const mp4Temp = path9.join(jobDir, "clip.mp4");
      const posterTemp = path9.join(jobDir, "poster.jpg");
      try {
        await fs10.promises.mkdir(jobDir, { recursive: true });
        await fs10.promises.writeFile(mp4Temp, mp4Buffer);
        const dur = await probeClipDurationSec(mp4Temp);
        const posterBuf = await extractClipPosterBuffer(mp4Temp, posterTemp, dur);
        const rec = await publishSharedGoalClip({
          requestedId: typeof req.query.clipId === "string" ? req.query.clipId : void 0,
          mp4Buffer,
          posterBuffer: posterBuf,
          title: sanitizeClipText(String(req.query.title || "Gol en RiffanTV"), 64),
          matchTitle: sanitizeClipText(String(req.query.matchTitle || "RiffanTV"), 64),
          minuteLabel: sanitizeClipText(String(req.query.minuteLabel || "EN VIVO"), 24),
          scoreLabel: sanitizeClipText(String(req.query.scoreLabel || ""), 24),
          aspectRatio: String(req.query.aspect || "16:9") === "9:16" ? "9:16" : "16:9",
          cropMode: String(req.query.cropMode || "letterbox") === "smart_pan" ? "smart_pan" : "letterbox",
          durationSec: dur || Number(req.query.durationSec) || 28,
          fileName: typeof req.query.filename === "string" ? req.query.filename : void 0
        });
        res.json({
          ok: true,
          clipId: rec.id,
          sharePath: `/gol/${encodeURIComponent(rec.id)}`,
          videoUrl: `/api/clips/shared/${encodeURIComponent(rec.id)}/video.mp4`,
          posterUrl: rec.hasPoster ? `/api/clips/shared/${encodeURIComponent(rec.id)}/poster.jpg` : void 0
        });
      } catch (err) {
        logger.warn({ err: err?.message }, "clip_publish_failed");
        res.status(500).json({ ok: false, error: "Failed to publish shared goal clip" });
      } finally {
        await fs10.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {
        });
      }
    }
  );
  app2.post(
    "/api/clips/thumbnails",
    clipRenderRateLimit,
    express3.raw({ type: ["video/*", "application/octet-stream"], limit: "35mb" }),
    async (req, res) => {
      const clipId = typeof req.query.clipId === "string" ? req.query.clipId : "";
      const jobDir = path9.join(os9.tmpdir(), `riffan-thumbs-${crypto8.randomUUID()}`);
      try {
        await fs10.promises.mkdir(jobDir, { recursive: true });
        let inputPath = clipId ? await resolveExistingClipPath(clipId) : null;
        if (!inputPath) {
          const rawBuf = Buffer.isBuffer(req.body) ? req.body : null;
          if (!rawBuf || rawBuf.length < 1024) {
            res.status(400).json({ ok: false, error: "Clip source missing" });
            return;
          }
          inputPath = path9.join(jobDir, "clip.mp4");
          await fs10.promises.writeFile(inputPath, rawBuf);
        }
        const analysis = await extractClipFilmstripAndPeaks(inputPath, jobDir, 7);
        res.setHeader("Cache-Control", "no-store");
        res.json({ ok: true, ...analysis });
      } catch (err) {
        logger.warn({ err: err?.message }, "clip_thumbnails_failed");
        res.status(500).json({ ok: false, error: "Unable to extract timeline thumbnails" });
      } finally {
        await fs10.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {
        });
      }
    }
  );
  app2.post(
    "/api/clips/trim-mp4",
    clipRenderRateLimit,
    express3.raw({ type: ["video/*", "application/octet-stream"], limit: "35mb" }),
    async (req, res) => {
      const startSec = Math.max(0, Number(req.query.startSec ?? 0));
      const endSec = Math.max(startSec + 3, Number(req.query.endSec ?? 28));
      const durSec = Math.min(180, Math.max(3, Number((endSec - startSec).toFixed(2))));
      const clipId = typeof req.query.clipId === "string" ? req.query.clipId : "";
      const jobDir = path9.join(os9.tmpdir(), `riffan-trim-${crypto8.randomUUID()}`);
      const outputPath = path9.join(jobDir, "trimmed.mp4");
      const posterPath = path9.join(jobDir, "poster.jpg");
      try {
        await fs10.promises.mkdir(jobDir, { recursive: true });
        let inputPath = clipId ? await resolveExistingClipPath(clipId) : null;
        if (!inputPath) {
          const rawBuf = Buffer.isBuffer(req.body) ? req.body : null;
          if (!rawBuf || rawBuf.length < 1024) {
            res.status(400).json({ ok: false, error: "Clip buffer missing" });
            return;
          }
          inputPath = path9.join(jobDir, "input.mp4");
          await fs10.promises.writeFile(inputPath, rawBuf);
        }
        await runWithClipRenderQueue(async () => {
          await runFfmpegClipRender(
            [
              "-y",
              "-threads",
              "1",
              "-ss",
              startSec.toFixed(2),
              "-i",
              inputPath,
              "-t",
              durSec.toFixed(2),
              "-c:v",
              "libx264",
              "-preset",
              "ultrafast",
              "-crf",
              "22",
              "-pix_fmt",
              "yuv420p",
              "-c:a",
              "aac",
              "-b:a",
              "128k",
              "-movflags",
              "+faststart",
              outputPath
            ],
            45e3
          );
        });
        const [mp4Bytes, finalDuration] = await Promise.all([
          fs10.promises.readFile(outputPath),
          probeClipDurationSec(outputPath)
        ]);
        const posterBase64 = await extractClipPosterBase64(outputPath, posterPath, finalDuration);
        res.setHeader("Content-Type", "video/mp4");
        res.setHeader("Content-Length", String(mp4Bytes.length));
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Access-Control-Expose-Headers", "X-Clip-Poster-Base64, X-Clip-Duration-Sec");
        if (posterBase64) res.setHeader("X-Clip-Poster-Base64", posterBase64);
        if (finalDuration && finalDuration > 0) {
          res.setHeader("X-Clip-Duration-Sec", String(Math.round(finalDuration)));
        }
        res.status(200).send(mp4Bytes);
      } catch (err) {
        logger.warn({ err: err?.message }, "clip_trim_mp4_failed");
        res.status(500).json({ ok: false, error: "Unable to trim MP4 clip" });
      } finally {
        await fs10.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {
        });
      }
    }
  );
  app2.post("/api/clips/compile-highlights", clipRenderRateLimit, express3.json({ limit: "32kb" }), async (req, res) => {
    req.setTimeout(105e3);
    res.setTimeout(105e3);
    const rawIds = Array.isArray(req.body?.clipIds) ? req.body.clipIds : [];
    const safeIds = rawIds.map((id) => normalizeSafeClipId(String(id || ""))).filter((id) => Boolean(id)).slice(0, 12);
    const resolvedFiles = [];
    const resolvedChapterLabels = [];
    const rawChapterLabels = Array.isArray(req.body?.chapterLabels) ? req.body.chapterLabels.map((l) => sanitizeClipText(String(l || ""), 40)).slice(0, 12) : [];
    for (let idx = 0; idx < safeIds.length; idx += 1) {
      const f = await resolveExistingClipPath(safeIds[idx]);
      if (f) {
        resolvedFiles.push(f);
        if (rawChapterLabels[idx]) {
          resolvedChapterLabels.push(rawChapterLabels[idx]);
        }
      }
    }
    const missingClipsCount = Math.max(0, safeIds.length - resolvedFiles.length);
    if (resolvedFiles.length === 0 || resolvedFiles.length < 2 && safeIds.length < 2) {
      res.status(400).json({ ok: false, error: "Se necesitan al menos 2 clips sincronizados para compilar el resumen" });
      return;
    }
    const title = sanitizeClipText(String(req.body?.title || "Resumen de Goles \xB7 RiffanTV"), 48);
    const matchTitle = sanitizeClipText(String(req.body?.matchTitle || title), 64);
    const scoreLabel = sanitizeClipText(String(req.body?.scoreLabel || "RESUMEN"), 24);
    const aspectRatio = String(req.body?.aspectRatio || "16:9") === "9:16" ? "9:16" : "16:9";
    const rawRes = String(req.body?.resolution || "720p");
    const resolution = rawRes === "1080p" || rawRes === "576p" ? rawRes : "720p";
    const chapterLabels = resolvedChapterLabels.length > 0 ? resolvedChapterLabels : void 0;
    const transitionSec = typeof req.body?.transitionSec === "number" && Number.isFinite(req.body.transitionSec) ? Math.min(0.6, Math.max(0, req.body.transitionSec)) : 0.5;
    const jobDir = path9.join(os9.tmpdir(), `riffan-reel-${crypto8.randomUUID()}`);
    const outputPath = path9.join(jobDir, "highlights.mp4");
    const posterPath = path9.join(jobDir, "poster.jpg");
    try {
      await runWithClipRenderQueue(async () => {
        await fs10.promises.mkdir(jobDir, { recursive: true });
        if (resolvedFiles.length >= 2) {
          await compileHighlightsConcatTurbo(resolvedFiles, outputPath, title, jobDir, {
            aspectRatio,
            resolution,
            chapterLabels,
            insertTitleCards: true,
            titleCardDurationSec: 1.5,
            loudnorm: true,
            transitionSec,
            threads: 1
          });
        } else {
          const { width: outW, height: outH } = resolveHighlightsDimensions(aspectRatio, resolution);
          const bannerDraw = buildDrawtextFilter({
            text: title,
            x: 18,
            y: aspectRatio === "9:16" ? "h-92" : "h-40",
            fontsize: outH >= 1080 ? 22 : outH >= 720 ? 18 : 15,
            fontcolor: "white@0.92",
            bold: true,
            box: true,
            boxcolor: "black@0.65",
            boxborderw: 7
          });
          await runFfmpegClipRenderWithTextFallback(
            [
              "-y",
              "-threads",
              "1",
              "-i",
              resolvedFiles[0],
              "-vf",
              `scale=${outW}:${outH}:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,${bannerDraw}`,
              "-c:v",
              "libx264",
              "-preset",
              "ultrafast",
              "-tune",
              "zerolatency",
              "-crf",
              resolution === "1080p" ? "21" : "23",
              "-pix_fmt",
              "yuv420p",
              "-c:a",
              "aac",
              "-b:a",
              "128k",
              "-movflags",
              "+faststart",
              outputPath
            ],
            75e3
          );
        }
      });
      const [mp4Bytes, finalDuration] = await Promise.all([
        fs10.promises.readFile(outputPath),
        probeClipDurationSec(outputPath)
      ]);
      const posterBuf = await extractClipPosterBuffer(outputPath, posterPath, finalDuration, 18);
      const published = await publishSharedGoalClip({
        mp4Buffer: mp4Bytes,
        posterBuffer: posterBuf,
        title,
        matchTitle,
        minuteLabel: `${resolvedFiles.length} GOLES`,
        scoreLabel,
        aspectRatio,
        durationSec: finalDuration || resolvedFiles.length * 25
      }).catch(() => null);
      const posterBase64 = posterBuf && posterBuf.toString("base64").length <= 12e3 ? posterBuf.toString("base64") : null;
      res.setHeader("Content-Type", "video/mp4");
      res.setHeader("Content-Length", String(mp4Bytes.length));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader(
        "Access-Control-Expose-Headers",
        "X-Clip-Poster-Base64, X-Clip-Duration-Sec, X-Clip-Shared-Id, X-Missing-Clips-Count"
      );
      if (posterBase64) res.setHeader("X-Clip-Poster-Base64", posterBase64);
      if (finalDuration && finalDuration > 0) {
        res.setHeader("X-Clip-Duration-Sec", String(Math.round(finalDuration)));
      }
      if (published?.id) {
        res.setHeader("X-Clip-Shared-Id", published.id);
      }
      if (missingClipsCount > 0) {
        res.setHeader("X-Missing-Clips-Count", String(missingClipsCount));
      }
      res.status(200).send(mp4Bytes);
    } catch (err) {
      logger.warn({ err: err?.message }, "clip_compile_highlights_failed");
      res.status(500).json({ ok: false, error: "Unable to compile highlights MP4" });
    } finally {
      await fs10.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {
      });
    }
  });
  app2.get("/api/clips/shared/:clipId", async (req, res) => {
    const clipId = String(req.params.clipId || "").trim();
    const shared = await getSharedGoalRecord(clipId);
    if (shared) {
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        success: true,
        clip: {
          ...shared,
          videoUrl: `/api/clips/shared/${encodeURIComponent(shared.id)}/video.mp4`,
          posterUrl: shared.hasPoster ? `/api/clips/shared/${encodeURIComponent(shared.id)}/poster.jpg` : void 0
        }
      });
      return;
    }
    const autoList = await listServerAutoGoals({});
    const autoFound = autoList.find((r) => r.id === clipId);
    if (autoFound) {
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        success: true,
        clip: {
          id: autoFound.id,
          title: autoFound.title,
          matchTitle: `${autoFound.homeTeam} vs ${autoFound.awayTeam}`,
          minuteLabel: autoFound.minuteLabel,
          scoreLabel: autoFound.scoreLabel,
          aspectRatio: autoFound.aspectRatio,
          durationSec: autoFound.durationSec,
          createdAt: autoFound.createdAt,
          fileName: autoFound.fileName,
          videoUrl: `/api/clips/auto-goals/${encodeURIComponent(autoFound.id)}/video.mp4`,
          posterUrl: autoFound.hasPoster ? `/api/clips/auto-goals/${encodeURIComponent(autoFound.id)}/poster.jpg` : void 0
        }
      });
      return;
    }
    res.status(404).json({ success: false, error: "Goal clip not found" });
  });
  app2.get("/api/clips/shared/:clipId/video.mp4", async (req, res) => {
    const clipId = String(req.params.clipId || "").trim();
    const filePath = await getSharedGoalVideoFile(clipId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: "Shared clip not found" });
      return;
    }
    streamMp4WithByteRanges(filePath, `${clipId}.mp4`, req, res);
  });
  app2.get("/api/clips/shared/:clipId/poster.jpg", async (req, res) => {
    const clipId = String(req.params.clipId || "").trim();
    const filePath = await getSharedGoalPosterFile(clipId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: "Shared poster not found" });
      return;
    }
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.sendFile(filePath);
  });
  app2.get("/api/clips/auto-goals/status", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ success: true, ...getTeamAutoGoalDvrStatus() });
  });
  app2.get("/api/clips/auto-goals", async (req, res) => {
    const homeTeam = String(req.query.homeTeam || "").trim().slice(0, 80);
    const awayTeam = String(req.query.awayTeam || "").trim().slice(0, 80);
    const team = String(req.query.team || "").trim().slice(0, 80);
    const records = await listServerAutoGoals({ homeTeam, awayTeam, team });
    res.setHeader("Cache-Control", "no-store");
    res.json({
      success: true,
      monitoredTeams: ["FC Barcelona", "Real Madrid"],
      clips: records.map((r) => ({
        ...r,
        videoUrl: `/api/clips/auto-goals/${encodeURIComponent(r.id)}/video.mp4`,
        posterUrl: r.hasPoster ? `/api/clips/auto-goals/${encodeURIComponent(r.id)}/poster.jpg` : void 0
      }))
    });
  });
  app2.get("/api/clips/auto-goals/:clipId/video.mp4", async (req, res) => {
    const clipId = String(req.params.clipId || "").trim();
    const filePath = await getServerAutoGoalClipFile(clipId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: "Goal clip not found" });
      return;
    }
    streamMp4WithByteRanges(filePath, `${clipId}.mp4`, req, res);
  });
  app2.get("/api/clips/auto-goals/:clipId/poster.jpg", async (req, res) => {
    const clipId = String(req.params.clipId || "").trim();
    const filePath = await getServerAutoGoalPosterFile(clipId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: "Poster not found" });
      return;
    }
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.sendFile(filePath);
  });
  app2.delete("/api/clips/auto-goals/:clipId", async (req, res) => {
    const clipId = String(req.params.clipId || "").trim();
    const deleted = await deleteServerAutoGoalClip(clipId);
    res.json({ success: deleted });
  });
  app2.get("/api/clips/match-recaps", async (req, res) => {
    const homeTeam = String(req.query.homeTeam || "").trim().slice(0, 80);
    const awayTeam = String(req.query.awayTeam || "").trim().slice(0, 80);
    const recaps = await listMatchRecaps({ homeTeam, awayTeam });
    res.setHeader("Cache-Control", "no-store");
    res.json({
      success: true,
      recaps: recaps.map((r) => ({
        ...r,
        videoUrl: `/api/clips/match-recaps/${encodeURIComponent(r.id)}/video.mp4`,
        posterUrl: r.hasPoster ? `/api/clips/match-recaps/${encodeURIComponent(r.id)}/poster.jpg` : void 0
      }))
    });
  });
  app2.post("/api/clips/match-recap", clipRenderRateLimit, express3.json({ limit: "32kb" }), async (req, res) => {
    req.setTimeout(105e3);
    res.setTimeout(105e3);
    const homeTeam = sanitizeClipText(String(req.body?.homeTeam || ""), 48);
    const awayTeam = sanitizeClipText(String(req.body?.awayTeam || ""), 48);
    if (!homeTeam || !awayTeam) {
      res.status(400).json({ ok: false, error: "homeTeam and awayTeam required" });
      return;
    }
    const matchKey = req.body?.matchKey ? String(req.body.matchKey).slice(0, 80) : void 0;
    const scoreLabel = req.body?.scoreLabel ? String(req.body.scoreLabel).slice(0, 24) : void 0;
    const streamUrl = req.body?.streamUrl ? String(req.body.streamUrl).slice(0, 512) : void 0;
    const aspectRatio = String(req.body?.aspectRatio || "16:9") === "9:16" ? "9:16" : "16:9";
    const rawRes = String(req.body?.resolution || "720p");
    const resolution = rawRes === "1080p" || rawRes === "576p" ? rawRes : "720p";
    const recapKind = req.body?.recapKind === "full_match" ? "full_match" : "goals_reel";
    const targetDurationSecRaw = Number(req.body?.targetDurationSec || 0);
    const targetDurationSec = Number.isFinite(targetDurationSecRaw) && targetDurationSecRaw > 0 ? targetDurationSecRaw : void 0;
    const clipIds = Array.isArray(req.body?.clipIds) ? req.body.clipIds.map((x) => String(x || "")).filter(Boolean).slice(0, 14) : void 0;
    try {
      const recap = await compileMatchRecapFromClipsOrWorker({
        matchKey,
        homeTeam,
        awayTeam,
        scoreLabel,
        clipIds,
        streamUrl,
        aspectRatio,
        resolution,
        autoGenerated: false,
        recapKind,
        targetDurationSec
      });
      res.json({
        success: true,
        recap: {
          ...recap,
          videoUrl: `/api/clips/match-recaps/${encodeURIComponent(recap.id)}/video.mp4`,
          posterUrl: recap.hasPoster ? `/api/clips/match-recaps/${encodeURIComponent(recap.id)}/poster.jpg` : void 0
        }
      });
    } catch (err) {
      res.status(422).json({
        success: false,
        error: sanitizeUserFacingMovieRecapError(err) || "No se pudo generar el resumen del partido"
      });
    }
  });
  app2.get("/api/clips/match-recaps/:recapId/video.mp4", async (req, res) => {
    const recapId = String(req.params.recapId || "").trim();
    const filePath = await getMatchRecapVideoFile(recapId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: "Match recap not found" });
      return;
    }
    streamMp4WithByteRanges(filePath, `resumen_${recapId}.mp4`, req, res);
  });
  app2.get("/api/clips/match-recaps/:recapId/poster.jpg", async (req, res) => {
    const recapId = String(req.params.recapId || "").trim();
    const filePath = await getMatchRecapPosterFile(recapId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: "Match recap poster not found" });
      return;
    }
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.sendFile(filePath);
  });
  app2.delete("/api/clips/match-recaps/:recapId", async (req, res) => {
    const recapId = String(req.params.recapId || "").trim();
    const deleted = await deleteMatchRecap(recapId);
    res.json({ success: deleted });
  });
  app2.post("/api/clips/movie-recap", clipRenderRateLimit, express3.json({ limit: "256kb" }), async (req, res) => {
    const title = String(req.body?.title || "").trim();
    if (!title) {
      res.status(400).json({ success: false, error: "Movie title required" });
      return;
    }
    const tmdbRaw = Number(req.body?.tmdbId || 0);
    const runtimeRaw = Number(req.body?.runtimeMin || 0);
    const targetDurationMin = normalizeDurationMin(req.body?.targetDurationMin);
    const layout = normalizePartLayout(req.body?.layout, targetDurationMin);
    const speedMode = req.body?.speedMode === "hd" ? "hd" : "turbo";
    const aspectRatio = req.body?.aspectRatio === "9:16" ? "9:16" : "16:9";
    const spoilerFree = Boolean(req.body?.spoilerFree);
    const narrationEnabled = Boolean(req.body?.narrationEnabled);
    const force = Boolean(req.body?.force);
    try {
      const job = await startMovieRecapJob({
        tmdbId: Number.isFinite(tmdbRaw) && tmdbRaw > 0 ? tmdbRaw : void 0,
        title,
        origTitle: typeof req.body?.origTitle === "string" ? req.body.origTitle : void 0,
        year: typeof req.body?.year === "string" ? req.body.year : void 0,
        poster: typeof req.body?.poster === "string" ? req.body.poster : void 0,
        runtimeMin: Number.isFinite(runtimeRaw) && runtimeRaw > 20 ? runtimeRaw : void 0,
        preferLang: typeof req.body?.preferLang === "string" ? req.body.preferLang : "ES",
        layout,
        speedMode,
        targetDurationMin,
        aspectRatio,
        spoilerFree,
        narrationEnabled,
        force,
        movidyUrl: typeof req.body?.movidyUrl === "string" ? req.body.movidyUrl : void 0,
        gnulaUrl: typeof req.body?.gnulaUrl === "string" ? req.body.gnulaUrl : void 0,
        vestUrl: typeof req.body?.vestUrl === "string" ? req.body.vestUrl : void 0,
        directUrl: typeof req.body?.directUrl === "string" ? req.body.directUrl : void 0
      });
      res.status(202).json({ success: true, job });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: sanitizeUserFacingMovieRecapError(err) || "No se pudo iniciar el resumen de pel\xEDcula"
      });
    }
  });
  app2.get(
    "/api/clips/movie-recap",
    asyncHandler(async (_req, res) => {
      const jobs = await listMovieRecapJobs();
      res.setHeader("Cache-Control", "no-store");
      res.json({ success: true, jobs });
    })
  );
  app2.get(
    "/api/clips/movie-recap/:jobId",
    asyncHandler(async (req, res) => {
      const job = await getMovieRecapJob(String(req.params.jobId || "").trim());
      if (!job) {
        res.status(404).json({ success: false, error: "Movie recap job not found" });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ success: true, job });
    })
  );
  app2.get(
    "/api/clips/movie-recap/:jobId/stream",
    asyncHandler(async (req, res) => {
      const jobId = String(req.params.jobId || "").trim();
      const initial = await getMovieRecapJob(jobId);
      if (!initial) {
        res.status(404).json({ success: false, error: "Movie recap job not found" });
        return;
      }
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();
      const sendEvent = (jobSnapshot) => {
        if (res.writableEnded) return;
        res.write(`data: ${JSON.stringify(jobSnapshot)}

`);
      };
      sendEvent(initial);
      const unsubscribe = subscribeMovieRecapUpdates(jobId, (updatedJob) => {
        sendEvent(updatedJob);
      });
      const heartbeat = setInterval(() => {
        if (!res.writableEnded) {
          res.write(": keepalive\n\n");
        }
      }, 15e3);
      req.on("close", () => {
        clearInterval(heartbeat);
        unsubscribe();
        if (!res.writableEnded) res.end();
      });
    })
  );
  app2.post(
    "/api/clips/movie-recap/:jobId/cancel",
    asyncHandler(async (req, res) => {
      const jobId = String(req.params.jobId || "").trim();
      const job = await cancelMovieRecapJob(jobId);
      if (!job) {
        res.status(404).json({ success: false, error: "Movie recap job not found" });
        return;
      }
      res.json({ success: true, job });
    })
  );
  app2.post(
    "/api/clips/movie-recap/:jobId/parts/:partKey/retry",
    asyncHandler(async (req, res) => {
      const jobId = String(req.params.jobId || "").trim();
      const partKey = String(req.params.partKey || "").trim();
      const job = await retryMovieRecapPart(jobId, partKey);
      if (!job) {
        res.status(404).json({ success: false, error: "Movie recap job or part not found" });
        return;
      }
      res.json({ success: true, job });
    })
  );
  app2.get(
    "/api/clips/movie-recap/:jobId/video/:partKey",
    asyncHandler(async (req, res) => {
      const found = await getMovieRecapFile(
        String(req.params.jobId || "").trim(),
        String(req.params.partKey || "").trim()
      );
      if (!found) {
        res.status(404).json({ ok: false, error: "Movie recap video part not found" });
        return;
      }
      streamMp4WithByteRanges(found.filePath, found.fileName, req, res);
    })
  );
  app2.get(
    "/api/clips/movie-recap/:jobId/poster.jpg",
    asyncHandler(async (req, res) => {
      const found = await getMovieRecapFile(String(req.params.jobId || "").trim(), "poster.jpg");
      if (!found) {
        res.status(404).json({ ok: false, error: "Poster not found" });
        return;
      }
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.sendFile(found.filePath);
    })
  );
  app2.delete(
    "/api/clips/movie-recap/:jobId",
    asyncHandler(async (req, res) => {
      const deleted = await deleteMovieRecapJob(String(req.params.jobId || "").trim());
      res.json({ success: deleted });
    })
  );
}

// server/routes/sports.ts
init_logger();
init_footballLiveService();
init_liveGoalStreamService();
init_liveScoreFallback();

// server/services/channelHealthMonitor.ts
init_logger();
init_distributedStore();
init_localDataStore();

// server/services/belix/belixXtreamClient.ts
init_env();

// server/services/belix/belixProxyHelpers.ts
var opaqueSubPlaylistCache = new LruTtlCache(2e3, 15 * 60 * 1e3);
var opaqueSegmentCache = new LruTtlCache(6e3, 8 * 60 * 1e3);

// server/services/belix/belixXtreamClient.ts
var DEFAULT_BELIX_SESSION_KEY = "default";
var BELIX_SESSION_TTL_MS = 6 * 60 * 60 * 1e3;
var belixSessionSlots = /* @__PURE__ */ new Map();
function getActiveSession(sessionKey = DEFAULT_BELIX_SESSION_KEY) {
  const key = String(sessionKey || DEFAULT_BELIX_SESSION_KEY).trim() || DEFAULT_BELIX_SESSION_KEY;
  const slot = belixSessionSlots.get(key);
  if (slot?.session) return slot.session;
  if (key !== DEFAULT_BELIX_SESSION_KEY) {
    return belixSessionSlots.get(DEFAULT_BELIX_SESSION_KEY)?.session || null;
  }
  return null;
}
function normalizeServerInput(rawServer) {
  const trimmed = String(rawServer || "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}
function isAnyBelixConnected(sessionKey = DEFAULT_BELIX_SESSION_KEY) {
  if (getActiveSession(sessionKey)) return true;
  if (belixBackupPortals.length > 0) return true;
  if (getFallbackBelixSessionCreds()) return true;
  for (const slot of belixSessionSlots.values()) {
    if (slot.session) return true;
  }
  return false;
}
var belixBackupPortals = [];
var DEFAULT_BUILTIN_BELIX_PORTAL = {
  server: "http://1.sharkpro.ink:80",
  user: "8996754342",
  pass: "4228202130"
};
function getFallbackBelixSessionCreds() {
  const srv = normalizeServerInput(ENV.belixXtreamServer || DEFAULT_BUILTIN_BELIX_PORTAL.server);
  const usr = String(ENV.belixXtreamUser || DEFAULT_BUILTIN_BELIX_PORTAL.user).trim();
  const pwd = String(ENV.belixXtreamPass || DEFAULT_BUILTIN_BELIX_PORTAL.pass).trim();
  if (!srv || !usr || !pwd) return null;
  try {
    const parsed = new URL(srv);
    return { origin: parsed.origin, username: usr, password: pwd };
  } catch {
    return null;
  }
}
var belixResolvedAliasCache = new LruTtlCache(200, 2e4);

// server/services/providers/xtreamMultiProviderService.ts
import { execFile as execFile5, spawn as spawn9 } from "node:child_process";
import { promisify } from "node:util";

// server/config/defaultProviders.ts
var STATIC_DEFAULT_PROVIDERS = [
  {
    id: "shark-pro",
    name: "Shark Pro",
    baseUrl: "http://1.sharkpro.ink:80",
    accentColor: "#F43F5E",
    accounts: [
      { username: "17518770", password: "98488775" },
      { username: "2C6B3523", password: "2377241482" },
      { username: "7561512170", password: "5952254616" }
    ]
  },
  {
    id: "vod-4k",
    name: "VOD 4K",
    baseUrl: "http://vod4k.cc:80",
    accentColor: "#8B5CF6",
    accounts: [
      { username: "3143047387607546", password: "7791912648" },
      { username: "3178886199166690", password: "8242297241" }
    ]
  },
  {
    id: "24tv",
    name: "24TV",
    baseUrl: "http://a1.24tv.tn:2052",
    accentColor: "#38BDF8",
    accounts: [
      { username: "2456431909037474", password: "8742359848318788" }
    ]
  },
  {
    id: "octopus-tv",
    name: "Octopus TV",
    baseUrl: "http://octopustv.xyz:80",
    accentColor: "#EC4899",
    accounts: [
      { username: "C974BC33", password: "CD7AC7C2" }
    ]
  },
  {
    id: "ultra-vip",
    name: "Ultra VIP",
    baseUrl: "http://ultra-vip.net:8080",
    accentColor: "#A855F7",
    accounts: [
      { username: "GzheRdD6J", password: "c78sXxk15" }
    ]
  },
  {
    id: "sult-vo",
    name: "Sult-Vo",
    baseUrl: "http://sult-vo.xyz:80",
    accentColor: "#14B8A6",
    accounts: [
      { username: "3178886199166690", password: "8242297241" },
      { username: "3143047387607546", password: "7791912648" },
      { username: "4426530274896970", password: "4426530274896970" }
    ]
  }
];
function loadConfiguredProviders() {
  const rawEnv = String(process.env.XTREAM_PROVIDERS_JSON || "").trim();
  if (!rawEnv) return STATIC_DEFAULT_PROVIDERS;
  try {
    const parsed = JSON.parse(rawEnv);
    if (!Array.isArray(parsed) || parsed.length === 0) return STATIC_DEFAULT_PROVIDERS;
    const valid = parsed.filter(
      (p) => Boolean(p && typeof p.id === "string" && typeof p.baseUrl === "string" && Array.isArray(p.accounts) && p.accounts.length > 0)
    );
    return valid.length > 0 ? valid : STATIC_DEFAULT_PROVIDERS;
  } catch {
    return STATIC_DEFAULT_PROVIDERS;
  }
}
var DEFAULT_PROVIDERS = loadConfiguredProviders();
var CANONICAL_TO_LEGACY_PROVIDER_ID = {};
function getDefaultProviderById(providerId) {
  const norm = String(providerId || "").trim().toLowerCase();
  if (!norm) return void 0;
  const direct = DEFAULT_PROVIDERS.find((p) => p.id === norm);
  if (direct) return direct;
  const legacyEntry = Object.entries(CANONICAL_TO_LEGACY_PROVIDER_ID).find(
    ([canonical, legacy]) => legacy === norm || canonical === norm
  );
  if (legacyEntry) {
    return DEFAULT_PROVIDERS.find((p) => p.id === legacyEntry[0]);
  }
  return void 0;
}
function buildXtreamPlayerApiUrl(baseUrl, account, action, extraParams) {
  const cleanOrigin = String(baseUrl || "").trim().replace(/\/+$/, "");
  const encodedUser = encodeURIComponent(account.username);
  const encodedPass = encodeURIComponent(account.password);
  const parts = [`username=${encodedUser}`, `password=${encodedPass}`];
  if (action) {
    parts.push(`action=${encodeURIComponent(action)}`);
  }
  if (extraParams) {
    for (const [k, v] of Object.entries(extraParams)) {
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    }
  }
  return `${cleanOrigin}/player_api.php?${parts.join("&")}`;
}

// server/services/providers/xtreamMultiProviderService.ts
init_logger();

// server/services/providerCircuitBreaker.ts
var DEFAULT_OPEN_COOLDOWN_MS = 5 * 60 * 1e3;
var FAILURE_THRESHOLD = 3;
var EWMA_ALPHA = 0.25;
var circuitStore = /* @__PURE__ */ new Map();
function getOrCreateBucket(bucketName) {
  const norm = String(bucketName || "default").trim().toLowerCase();
  let b = circuitStore.get(norm);
  if (!b) {
    b = {
      bucket: norm,
      state: "closed",
      consecutiveFailures: 0,
      successCount: 0,
      failureCount: 0,
      ewmaLatencyMs: 120,
      lastOutcomeAt: Date.now(),
      openUntil: 0,
      halfOpenProbing: false
    };
    circuitStore.set(norm, b);
  }
  return b;
}
function recordProviderOutcome(bucketName, success, latencyMs = 150, errorReason, now = Date.now()) {
  const b = getOrCreateBucket(bucketName);
  b.lastOutcomeAt = now;
  if (success) {
    b.successCount += 1;
    b.consecutiveFailures = 0;
    b.state = "closed";
    b.openUntil = 0;
    b.halfOpenProbing = false;
    b.lastError = void 0;
    if (latencyMs > 0) {
      b.ewmaLatencyMs = Math.round(b.ewmaLatencyMs * (1 - EWMA_ALPHA) + latencyMs * EWMA_ALPHA);
    }
  } else {
    b.failureCount += 1;
    b.consecutiveFailures += 1;
    b.lastError = errorReason;
    if (b.state === "half_open" || b.consecutiveFailures >= FAILURE_THRESHOLD) {
      b.state = "open";
      b.openUntil = now + DEFAULT_OPEN_COOLDOWN_MS;
      b.halfOpenProbing = false;
    }
  }
  return { ...b };
}
function isProviderCircuitOpen(bucketName, now = Date.now()) {
  const norm = String(bucketName || "default").trim().toLowerCase();
  const b = circuitStore.get(norm);
  if (!b) return false;
  if (b.state === "open") {
    if (now >= b.openUntil) {
      b.state = "half_open";
      b.halfOpenProbing = false;
      return false;
    }
    return true;
  }
  return false;
}

// server/services/providers/xtreamSignalSelector.ts
var TS_FIRST_PROVIDER_IDS = /* @__PURE__ */ new Set();
function chooseLiveStreamProtocol(providerId, learnedProto) {
  if (learnedProto === "m3u8" || learnedProto === "ts") return learnedProto;
  return TS_FIRST_PROVIDER_IDS.has(String(providerId || "").trim().toLowerCase()) ? "ts" : "m3u8";
}
function buildAccountMetaKey(providerId, account) {
  return `${providerId}:${account.username}`;
}
function rankProviderAccounts(providerId, accounts, metaMap, preferredIdx = 0, now = Date.now()) {
  if (!Array.isArray(accounts) || accounts.length === 0) return [];
  const entries = accounts.map((account, index) => {
    const meta = metaMap.get(buildAccountMetaKey(providerId, account));
    const cooling = Boolean(meta?.cooldownUntil && meta.cooldownUntil > now);
    const maxCons = typeof meta?.maxConnections === "number" && meta.maxConnections > 0 ? meta.maxConnections : 1;
    const activeCons = typeof meta?.activeCons === "number" && meta.activeCons >= 0 ? meta.activeCons : 0;
    const freeSlots = Math.max(0, maxCons - activeCons);
    return { account, index, freeSlots, cooling };
  });
  const nonCooling = entries.filter((e) => !e.cooling);
  const pool = nonCooling.length > 0 ? nonCooling : entries;
  return [...pool].sort((a, b) => {
    if (a.cooling !== b.cooling) return a.cooling ? 1 : -1;
    const aHasFree = a.freeSlots > 0 ? 1 : 0;
    const bHasFree = b.freeSlots > 0 ? 1 : 0;
    if (aHasFree !== bHasFree) return bHasFree - aHasFree;
    if (a.freeSlots !== b.freeSlots) return b.freeSlots - a.freeSlots;
    const aPreferred = a.index === preferredIdx ? 1 : 0;
    const bPreferred = b.index === preferredIdx ? 1 : 0;
    if (aPreferred !== bPreferred) return bPreferred - aPreferred;
    const aMeta = metaMap.get(buildAccountMetaKey(providerId, a.account));
    const bMeta = metaMap.get(buildAccountMetaKey(providerId, b.account));
    return (bMeta?.lastSuccessAt || 0) - (aMeta?.lastSuccessAt || 0) || a.index - b.index;
  });
}
var PROVIDER_RELIABILITY_SCORE = {
  "ultra-vip": 205,
  "vod-4k": 200,
  "shark-pro": 195,
  "octopus-tv": 185,
  "sult-vo": 175,
  "24tv": 60
};
function getProviderReliabilityScore(providerId) {
  const norm = String(providerId || "").trim().toLowerCase();
  return PROVIDER_RELIABILITY_SCORE[norm] ?? 90;
}

// server/services/providers/xtreamArtworkSeal.ts
import crypto9 from "node:crypto";
import fs11 from "node:fs";
import path10 from "node:path";
function resolvePersistentArtworkSecret() {
  const fromEnv = String(process.env.PROVIDER_ARTWORK_SECRET || "").trim();
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === "test" || Boolean(process.env.VITEST)) {
    return "test-artwork-seal-secret-key";
  }
  const keyDir = path10.resolve(process.cwd(), ".cache");
  const keyFile = path10.join(keyDir, "artwork-seal.key");
  try {
    if (fs11.existsSync(keyFile)) {
      const existing = fs11.readFileSync(keyFile, "utf8").trim();
      if (existing.length >= 32) return existing;
    }
    if (!fs11.existsSync(keyDir)) fs11.mkdirSync(keyDir, { recursive: true });
    const generated = crypto9.randomBytes(32).toString("hex");
    fs11.writeFileSync(keyFile, generated, { mode: 384 });
    return generated;
  } catch {
    return crypto9.randomBytes(32).toString("hex");
  }
}
var ARTWORK_SEAL_KEY = crypto9.createHash("sha256").update(resolvePersistentArtworkSecret()).digest();
var KNOWN_PROVIDER_HOSTNAMES = new Set(
  DEFAULT_PROVIDERS.map((p) => {
    try {
      return new URL(p.baseUrl).hostname.toLowerCase();
    } catch {
      return "";
    }
  }).filter(Boolean)
);
function createOpaqueToken(rawUrl) {
  return crypto9.createHash("sha1").update(rawUrl).digest("hex").slice(0, 20);
}
function encryptOpaqueArtworkToken(rawUrl) {
  const iv = crypto9.randomBytes(12);
  const cipher = crypto9.createCipheriv("aes-256-gcm", ARTWORK_SEAL_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(rawUrl, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}
function sanitizeProviderArtworkUrl(rawValue) {
  const trimmed = String(rawValue || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    if (parsed.username || parsed.password) return "";
    const hostname = parsed.hostname.toLowerCase();
    if (parsed.protocol === "https:" && !KNOWN_PROVIDER_HOSTNAMES.has(hostname)) {
      return parsed.href;
    }
    return `/api/providers/artwork?k=${encodeURIComponent(encryptOpaqueArtworkToken(parsed.href))}`;
  } catch {
    return "";
  }
}

// server/services/providers/xtreamMetadataHelpers.ts
var EXCLUDED_NON_ASIAN_NOW_RE = /\b(?:uk|gb|ie)\s*[:|]\s*now\s*tv\b|\bsky\s*(?:cinema|sports)\b|\bnow\s*(?:cinema|entertainment|kids|atlantic|comedy|documentaries|greats|sci-fi|action|thriller|romance)\b/i;
function normalizeSportsKeywordMatchText(raw) {
  return String(raw || "").toLowerCase().normalize("NFKC").replace(/^\s*(?:\[[^\]]{1,20}\]|\|[^|]{1,18}\|)\s*/g, "").replace(/\b(?:4k|uhd|fhd|hd|sd|1080p|720p|raw|hevc|h\.?265)\b/gi, " ").replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ").replace(/\b0+([1-9])\b/g, "$1").replace(/\s+/g, " ").trim();
}
function inferProviderTrackLang(categoryName, itemName) {
  const itemHay = ` ${itemName} `.toLowerCase();
  const hay = ` ${categoryName} ${itemName} `.toLowerCase();
  const nonAsianBroadcastLeakRe = /\bsky\s*cinema\b|\bsky\s*sports\b|\b(?:gb|uk|ie)\s*[:|]\s*now\s*tv\b|\bcn\s*(?:english|arabic|french|turk|kids|hd|fhd)\b|cartoon\s*network|\bk\s*::?\s*cn\b|\btv4\s*play\b|\bprime\s*us\b|\bdazn\s*(?:ca|us|be)\b|\bp\+\s*aus\b|\btod\s*ev\b|\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\)/i;
  const hkRe = /\b(?:bein\s*sports\s*(?:hk|hong\s*kong)|bein.*hong\s*kong|hong\s*kong|hkg|tvb|jade|pearl|viutv|viu\s*tv|rthk|hoy\s*tv|phoenix\s*hk)\b/i;
  const hkPrefixRe = /(?:^|[\s|\[:(])hk\s*(?:[|:\-\])]|$)/i;
  const hkCjkRe = /粵語|廣東話|香港|翡翠台?|明珠台?|無線|無綫|有線|鳳凰香港|港台/;
  const twRe = /\b(?:dazn\s*(?:tw|taiwan|taiwán)|elta(?:\s*sports|\s*tv)?|hami\s*video|chunghwa|mod.*(?:taiwan|tw)|eleven\s*sports\s*tw|videoland|tvbs|ttv|ctv|cts|ftv|ebc|cti|set\s*tv|pts|taiwan|taiwán|twn)\b/i;
  const twPrefixRe = /(?:^|[\s|\[:(])tw\s*(?:[|:\-\])]|$)/i;
  const twCjkRe = /愛爾達|愛爾達體育|繁體|台灣|臺灣|緯來|博斯|台視|中視|華視|民視|三立|東森|中天|公視|年代|壹電視|非凡/;
  const zhRe = /\b(?:cctv|cgtn|gdty|fyzq|migu|btv\s*\d+|beijing\s*tv|btv\s*sports?|tjtv|mandarin|china|chinese|chn|hunan|zhejiang|jiangsu|dragon\s*tv|phoenix\s*(?:tv|chinese)|shanghai|guangdong|beijing|shenzhen|anhui|sichuan|shandong|great\s*wall)\b/i;
  const zhPrefixRe = /(?:^|[\s|\[:(])(?:cn|chn)\s*[|:\-\])]/i;
  const zhCjkRe = /中文|汉语|漢語|國語|国语|央视|央視|卫视|衛視|风云足球|广东体育|五星体育|北京体育|天津体育|上海体育|东方|湖南|浙江|江苏|广东|咪咕|中国/;
  const explicitAsianItem = /(?:^|[\s|\[:(])(?:hk|tw|hkg|twn|cn|chn)\s*[|:\-\])]/i.test(itemHay) || /\b(?:hong\s*kong|taiwan|taiwán|elta\s*sports?|hami\s*video|migu|cctv|cgtn|tvb|viutv|rthk|hoy\s*tv)\b|[\u4e00-\u9fff]/.test(
    itemHay
  );
  const explicitNonAsianPrefix = nonAsianBroadcastLeakRe.test(hay) || /^\s*(?:\[[a-z]{2,3}\]|\|?(?:ca|pl|fr|de|it|es|uk|gb|ie|us|usa|pt|br|ar|ru|rus|gr|tr|nl|be|ro|bg|th|af|eg|in|pk|mx|co|cl|ch|bh|bd|cz|car|sw|dk|no|se|fi|au|nz|za|ae|sa|qa|kw|ua|hu|sk|rs|hr|al|mk|ba|si|me|mne|bih)\|?[\s:|\-]|rus:)/i.test(
    itemName
  ) || /\b(?:canada|greece|russia2?|poland|thailand|turkish|netherland|dstv|bangladesh|switzerland|caribbean|czech|montenegro|bosnia|serbia|croatia|uk:\s*now\s*tv|gb\|\s*now\s*tv)\b/i.test(
    categoryName
  );
  const isHkItem = hkRe.test(itemHay) || hkPrefixRe.test(itemHay) || hkCjkRe.test(itemHay);
  const isTwItem = twRe.test(itemHay) || twPrefixRe.test(itemHay) || twCjkRe.test(itemHay);
  const isZhItem = zhRe.test(itemHay) || zhPrefixRe.test(itemHay) || zhCjkRe.test(itemHay);
  if (!nonAsianBroadcastLeakRe.test(hay) && (!explicitNonAsianPrefix || explicitAsianItem)) {
    if (isHkItem && !isTwItem) return "HK";
    if (isTwItem && !isHkItem) return "TW";
    if (isZhItem && !isHkItem && !isTwItem) return "ZH";
    if (!explicitNonAsianPrefix) {
      if (hkRe.test(hay) || hkPrefixRe.test(hay) || hkCjkRe.test(hay)) {
        return "HK";
      }
      if (twRe.test(hay) || twPrefixRe.test(hay) || twCjkRe.test(hay)) {
        return "TW";
      }
      if (zhRe.test(hay) || zhPrefixRe.test(hay) || zhCjkRe.test(hay)) {
        return "ZH";
      }
    }
  }
  if (/\b(?:vose|subtitul|sub\s*esp|dual\s*sub)\b/i.test(hay)) return "VOSE";
  if (/\b(?:cat|catala|català|tv3|324|esport3|sx3|super3)\b/i.test(hay)) return "CAT";
  const itemPrefixSource = itemName.replace(/^\s*(?:\[[^\]]{1,20}\]|\|[^|]{1,18}\|)\s*/g, "").trim();
  const itemHeaderBeforePipe = (itemPrefixSource.match(/^([^|:\-]{1,36}?)\s*[|:]/)?.[1] || "").trim();
  if (/^(?:es|esp|p-es|es-z|es\s+ti)\s*[|:\-]/i.test(itemPrefixSource)) return "ES";
  if (/^(?:au|nz|uk|gb|ie|us|usa|ca|en|za)\s*[|:\-]/i.test(itemPrefixSource) || /(?:^|\b)(?:au|nz|uk|gb|ie|us|usa|ca|za)(?:\s+\d+)?$/i.test(itemHeaderBeforePipe) || /\bdazn\s+(?:uk|us|ca|au)\b/i.test(itemName) || /\b(?:kayo(?:\s+au)?|optus\s*sport|stan\s*sport|fox\s*sports?\s*au|dstv)\b/i.test(itemName)) {
    return "EN";
  }
  if (/^(?:de|at)\s*[|:\-]/i.test(itemPrefixSource) || /(?:^|\b)(?:de|at)(?:\s+\d+)?$/i.test(itemHeaderBeforePipe) || /\bdazn\s+(?:de|at)\b/i.test(itemName)) {
    return "DE";
  }
  if (/^(?:pt|br)\s*[|:\-]/i.test(itemPrefixSource) || /(?:^|\b)(?:pt|br)(?:\s+\d+)?$/i.test(itemHeaderBeforePipe) || /\bdazn\s+pt\b/i.test(itemName)) {
    return "PT";
  }
  if (/^(?:fr)\s*[|:\-]/i.test(itemPrefixSource) || /(?:^|\b)fr(?:\s+\d+)?$/i.test(itemHeaderBeforePipe) || /\bdazn\s+fr\b/i.test(itemName)) {
    return "FR";
  }
  if (/^(?:it)\s*[|:\-]/i.test(itemPrefixSource) || /(?:^|\b)it(?:\s+\d+)?$/i.test(itemHeaderBeforePipe) || /\bdazn\s+it\b/i.test(itemName)) {
    return "IT";
  }
  if (/^(?:me|mne|bih|rs|hr|ba|si|mk|al|pl|ro|bg|hu|cz|sk|ru|rus|gr|tr|nl|be|se|sw|swe|dk|no|fi|jp|kr|th|in|pk|af|ar)\s*[|:\-]/i.test(
    itemPrefixSource
  ) || /(?:^|\b)(?:me|mne|bih|rs|hr|ba|si|mk|al|pl|ro|bg|hu|cz|sk|ru|rus|gr|tr|nl|be|se|sw|swe|dk|no|fi|jp|kr|th|in|pk|af|ar)(?:\s+\d+)?$/i.test(
    itemHeaderBeforePipe
  ) || /\bdazn\s+(?:jp|nl|be|pl)\b/i.test(itemName)) {
    return /^(?:ar)\s*[|:\-]/i.test(itemPrefixSource) || /(?:^|\b)ar(?:\s+\d+)?$/i.test(itemHeaderBeforePipe) ? "AR" : "OTHER";
  }
  if (/\b(?:lat|latino|latin|mex|mexico|méxico|arg|argentina|argentine|col|colombia|chile|peru|perú|venezuela|uruguay|ecuador|bolivia|paraguay|canales?\s*latinos?|telemundo|univision|canal\s*de\s*las\s*estrellas)\b|(?:\|?\s*la\s*\|)|(?:^|[\s|\[])la\s*[|:\]]|(?:^|[\s|\[])(?:arg|mx|co|cl|pe|ve|uy|ec)(?:[\s|:\-\]])/i.test(
    hay
  )) {
    return "LAT";
  }
  const foreignPrefixOrCatRe = /^\s*(?:\|?4k\|?\s*)?(?:\[(?!es\b|esp\b)[a-z]{2,4}\]|\|?(?:se|sw|swe|sh|ch|dk|no|fi|nl|be|pl|ru|rus|gr|tr|ro|bg|hu|cz|sk|hr|rs|al|mk|ba|si|me|mne|bih|ua|th|in|pk|af|ir|at|car|dz|my|sg|lt|lv|ee|sp|au|nz|ie|ca|za)\|?[\s:|\-])/i;
  const foreignCatRe = /\b(?:nordic|scandi|scandinavia|swedish|svenska|sverige|norway|norsk|danish|dansk|finnish|suomi|dutch|nederland|holland|polish|polska|poland|turkish|turkiye|türkiye|greek|greece|russian|russia|romanian|romania|bulgaria|bulgarian|hungarian|czech|slovak|austria|suisse|swiss|switzerland|sunrise|caribbean|balkan|ex-yu|montenegro|bosnia|serbia|croatia|ukraine|hindi|indian|punjabi|go3\s*sport|malaysia|astro|brazil|brasil|australia|zealand|dstv|south\s*africa)\b/i;
  const hasExplicitSpanish = /\b(?:esp|españa|espana|castellano|spain|أسبانيا|espagne|tivify|zapi)\b|(?:^|[\s|\[])(?:es|esp|p-es|es-z|es\s+ti)(?:[\s|:\-\]])/i.test(
    hay
  );
  const hasForeignItemMarker = foreignPrefixOrCatRe.test(itemName) || foreignCatRe.test(hay);
  if ((/\b(?:eng|english|uk|usa|us|united\s*states|united\s*kingdom|australia|australian|new\s*zealand|canada|ireland|south\s*africa|dstv|bbc|itv|sky\s*sports|tnt\s*sports|nbc\s*miami|caribbean)\b|(?:^|[\s|\[])(?:en|uk|us|usa|au|nz|ca|ie|za|car)(?:[\s|:\-\]])/i.test(
    hay
  ) || /^\s*af\s*[|:\-].*\bdstv\b/i.test(hay)) && !hasExplicitSpanish) {
    return "EN";
  }
  if (/\b(?:fr|france|french|français|francais|canal\+|tf1|bein\s*sports\s*fr|rmc|suisse)\b|(?:^|[\s|\[])(?:fr|ch|sw|sh)(?:[\s|:\-\]])/i.test(hay) && !/\bitaliano|deutsch|españa|espana|spain\b/i.test(hay) && !hasExplicitSpanish) {
    return "FR";
  }
  if (/\b(?:pt|portugal|portugues|português|brasil|brazil|sport\s*tv|eleven\s*pt|mega\s*pix)\b|(?:^|[\s|\[])(?:pt|br)(?:[\s|:\-\]])/i.test(hay) && !hasExplicitSpanish) {
    return "PT";
  }
  if (/\b(?:ar|arab|arabic|arabe|árabe|mena|maroc|maghreb|mbc|shahid|ssc|algeria)\b|(?:^|[\s|\[])(?:ar|dz)(?:[\s|:\-\]])/i.test(hay) && !hasExplicitSpanish) {
    return "AR";
  }
  if (/\b(?:it|italy|italia|italian|italiano|rai|mediaset|sky\s*sport\s*it|rsi\s*la)\b|(?:^|[\s|\[])it(?:[\s|:\-\]])/i.test(hay) && !hasExplicitSpanish) {
    return "IT";
  }
  if (/\b(?:de|germany|deutsch|deutschland|dach|zdf|ard|austria|tele\s*5\s*\(d\))\b|(?:^|[\s|\[])(?:de|at|ch)(?:[\s|:\-\]])/i.test(hay) && !hasExplicitSpanish) {
    return "DE";
  }
  if (hasForeignItemMarker && !hasExplicitSpanish) {
    return "OTHER";
  }
  if (hasExplicitSpanish) return "ES";
  return hasForeignItemMarker ? "OTHER" : "ES";
}
function inferProviderQualityMeta(itemName, categoryName = "") {
  const hay = `${itemName} ${categoryName}`.toLowerCase();
  if (/\b(?:4k|uhd|2160p?|ultra\s*hd)\b/i.test(hay)) {
    return { qualityLabel: "4K UHD", score: 400, tier: "4k" };
  }
  if (/\b(?:fhd|1080p?|full\s*hd|raw|hevc|h\.?265|bluray|remux)\b/i.test(hay)) {
    return { qualityLabel: "1080p FHD", score: 300, tier: "fhd" };
  }
  if (/\b(?:hd|720p?)\b/i.test(hay)) {
    return { qualityLabel: "720p HD", score: 200, tier: "hd" };
  }
  if (/\b(?:sd|480p?|360p?|lq)\b/i.test(hay)) {
    return { qualityLabel: "SD", score: 100, tier: "sd" };
  }
  return { qualityLabel: "HD", score: 160, tier: "hd" };
}

// server/services/providers/xtreamWarmDiskCache.ts
var XTREAM_DISK_CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1e3;

// server/services/providers/xtreamMultiProviderService.ts
var execFileAsync = promisify(execFile5);
var ACCOUNT_COOLDOWN_MS = 15 * 60 * 1e3;
var TRANSIENT_COOLDOWN_MS = 45 * 1e3;
var SERVER_SYNC_TTL_MS = 20 * 60 * 1e3;
var XTREAM_PROBE_TIMEOUT_MS = 5e3;
var XTREAM_ACTION_TIMEOUT_MS = 1e4;
var activeAccountIndexMap = /* @__PURE__ */ new Map();
var accountMetaMap = /* @__PURE__ */ new Map();
var providerCooldownMap = /* @__PURE__ */ new Map();
var serverCatalogCache = /* @__PURE__ */ new Map();
var seriesInfoCache = new LruTtlCache(300, 15 * 60 * 1e3);
var vodCodecProbeCache = new LruTtlCache(600, 60 * 60 * 1e3);
var probeAliveCache = new LruTtlCache(800, 45e3);
var brokenLiveStreamCache = new LruTtlCache(400, 5 * 60 * 1e3);
var DEAD_XTREAM_STREAM_IDS = /* @__PURE__ */ new Set([
  "ultra-vip:646806",
  "ultra-vip:646563",
  "ultra-vip:720498",
  "ultra-vip:720496",
  "ultra-vip:733295",
  "ultra-vip:733296",
  "ultra-vip:733297",
  "ultra-vip:733298",
  "ultra-vip:733299",
  "ultra-vip:733300",
  "ultra-vip:733301",
  "ultra-vip:733302",
  "ultra-vip:733303",
  "ultra-vip:727250",
  "ultra-vip:646457",
  "ultra-vip:646663",
  "ultra-vip:646469",
  "ultra-vip:646456",
  "ultra-vip:646481",
  "ultra-vip:646482",
  "ultra-vip:646483",
  "ultra-vip:646484",
  "ultra-vip:728157",
  "ultra-vip:728158",
  "ultra-vip:646465",
  "ultra-vip:646463",
  "ultra-vip:676759",
  "ultra-vip:646475",
  "ultra-vip:720486",
  "ultra-vip:720487",
  "ultra-vip:646434",
  "ultra-vip:646409",
  "ultra-vip:646410",
  "ultra-vip:646452",
  "ultra-vip:646480",
  "ultra-vip:646405",
  "ultra-vip:646407",
  "ultra-vip:646439",
  "ultra-vip:646449",
  "vod-4k:423748",
  "vod-4k:423749",
  "vod-4k:423750",
  "vod-4k:423822",
  "vod-4k:83152",
  "vod-4k:83156",
  "vod-4k:397512",
  "vod-4k:397500",
  "vod-4k:397501",
  "vod-4k:397502",
  "vod-4k:397503",
  "vod-4k:397504",
  "vod-4k:397505",
  "vod-4k:397506",
  "vod-4k:397508",
  "vod-4k:397520",
  "vod-4k:397521",
  "vod-4k:397523",
  "vod-4k:397524",
  "vod-4k:397475",
  "vod-4k:397476",
  "vod-4k:397485",
  "vod-4k:397467",
  "vod-4k:397513",
  "vod-4k:397507",
  "vod-4k:397494",
  "vod-4k:397488",
  "vod-4k:397477",
  "vod-4k:397469",
  "vod-4k:397428",
  "vod-4k:397429",
  "sult-vo:423748",
  "sult-vo:423749",
  "sult-vo:423750",
  "sult-vo:423822",
  "sult-vo:83152",
  "sult-vo:83156",
  "sult-vo:397512",
  "sult-vo:397500",
  "sult-vo:397501",
  "sult-vo:397502",
  "sult-vo:397503",
  "sult-vo:397504",
  "sult-vo:397505",
  "sult-vo:397506",
  "sult-vo:397508",
  "sult-vo:397520",
  "sult-vo:397521",
  "sult-vo:397523",
  "sult-vo:397524",
  "sult-vo:397475",
  "sult-vo:397476",
  "sult-vo:397485",
  "sult-vo:397467",
  "sult-vo:397513",
  "sult-vo:397507",
  "sult-vo:397494",
  "sult-vo:397488",
  "sult-vo:397477",
  "sult-vo:397469",
  "sult-vo:397428",
  "sult-vo:397429",
  "shark-pro:742785",
  "shark-pro:742797",
  "octopus-tv:742785",
  "octopus-tv:742797",
  "ultra-vip:646564",
  "24tv:182822",
  "24tv:182823",
  "24tv:182824",
  "24tv:182825",
  "24tv:182826",
  "24tv:182827",
  "24tv:182828"
]);
var probeSkippedActiveViewerSet = new LruTtlCache(400, 15e3);
var liveHealthProbeCache = new LruTtlCache(400, 9e4);
async function runWithConcurrencyLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      try {
        results[idx] = { status: "fulfilled", value: await worker(items[idx]) };
      } catch (reason) {
        results[idx] = { status: "rejected", reason };
      }
    }
  });
  await Promise.all(workers);
  return results;
}
var opaqueSubPlaylistCache2 = new LruTtlCache(2500, 15 * 60 * 1e3);
var opaqueSegmentCache2 = new LruTtlCache(8e3, 8 * 60 * 1e3);
var liveManifestResponseCache = new LruTtlCache(400, 5500);
var inFlightLiveManifestMap = /* @__PURE__ */ new Map();
var providerLiveProtoPreference = /* @__PURE__ */ new Map();
var prefetchedProviderSegmentCache = new LruTtlCache(18, 25e3);
var inFlightProviderSegmentPrefetch = /* @__PURE__ */ new Map();
function markAccountCooldown(providerId, account, durationMs = ACCOUNT_COOLDOWN_MS) {
  const key = buildAccountMetaKey(providerId, account);
  const prev = accountMetaMap.get(key) || {};
  accountMetaMap.set(key, {
    ...prev,
    cooldownUntil: Date.now() + durationMs,
    failCount: (prev.failCount || 0) + 1
  });
}
function recordAccountSuccessMeta(providerId, account, userInfo) {
  const key = buildAccountMetaKey(providerId, account);
  const prev = accountMetaMap.get(key) || {};
  const activeCons = userInfo?.active_cons !== void 0 ? Number(userInfo.active_cons) : prev.activeCons;
  const maxConnections = userInfo?.max_connections !== void 0 ? Number(userInfo.max_connections) : prev.maxConnections;
  accountMetaMap.set(key, {
    activeCons: Number.isFinite(activeCons) ? activeCons : prev.activeCons,
    maxConnections: Number.isFinite(maxConnections) && maxConnections > 0 ? maxConnections : prev.maxConnections,
    cooldownUntil: 0,
    lastSuccessAt: Date.now(),
    failCount: 0
  });
}
function getRotatedAccountOrder(provider) {
  const preferred = activeAccountIndexMap.get(provider.id) ?? 0;
  return rankProviderAccounts(provider.id, provider.accounts, accountMetaMap, preferred).map(
    ({ account, index }) => ({ account, index })
  );
}
var warmCatalogUpdateListeners = /* @__PURE__ */ new Set();
function onWarmCatalogUpdated(cb) {
  warmCatalogUpdateListeners.add(cb);
  return () => {
    warmCatalogUpdateListeners.delete(cb);
  };
}
function notifyWarmCatalogUpdated() {
  warmLiveSportsIndexCache = null;
  for (const cb of warmCatalogUpdateListeners) {
    try {
      cb();
    } catch {
    }
  }
}
function isAccountRejectedPayload(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const rec = data;
  if (!rec.user_info) return false;
  if (Number(rec.user_info.auth) === 0) return true;
  const status = String(rec.user_info.status || "").trim().toLowerCase();
  return status === "expired" || status === "disabled" || status === "banned";
}
async function fetchXtreamJsonAction(baseUrl, account, action, extraParams, timeoutMs = XTREAM_ACTION_TIMEOUT_MS) {
  const targetUrl = buildXtreamPlayerApiUrl(baseUrl, account, action, extraParams);
  await assertSafeProxyUrl(targetUrl);
  const headers = {
    "User-Agent": "IPTVSmartersPlayer",
    Accept: "application/json, text/plain, */*",
    "Accept-Encoding": "gzip, deflate, br"
  };
  let abortedOnTimeout = false;
  try {
    const res = await streamingFetch(targetUrl, { headers, timeoutMs });
    if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 407 || res.status === 429) {
      void res.body?.cancel().catch(() => {
      });
      return { ok: false, accountRejected: true };
    }
    if (res.ok) {
      const rawText = await res.text();
      if (rawText && !/^\s*<!doctype|^\s*<html/i.test(rawText)) {
        const parsed = JSON.parse(rawText);
        if (isAccountRejectedPayload(parsed)) {
          return { ok: false, accountRejected: true };
        }
        return { ok: true, data: parsed };
      }
    }
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "AbortError" || name === "TimeoutError") {
      abortedOnTimeout = true;
    }
  }
  if (abortedOnTimeout && timeoutMs <= 4e3) {
    return { ok: false, accountRejected: false };
  }
  try {
    const curlSec = Math.min(18, Math.max(2, Math.ceil(timeoutMs / 1e3)));
    const fb = await curlGetText(targetUrl, headers, curlSec, false, true);
    if (fb.text && !/^\s*<!doctype|^\s*<html/i.test(fb.text)) {
      const parsed = JSON.parse(fb.text);
      if (isAccountRejectedPayload(parsed)) {
        return { ok: false, accountRejected: true };
      }
      return { ok: true, data: parsed };
    }
  } catch {
  }
  return { ok: false, accountRejected: false };
}
function normalizeCategories(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const r = row;
    const id = String(r.category_id ?? "").trim();
    const name = String(r.category_name ?? "").trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name });
  }
  return out;
}
function buildCategoryLookup(categories) {
  const map = /* @__PURE__ */ new Map();
  for (const cat of categories) {
    map.set(cat.id, cat.name);
  }
  return map;
}
function normalizeLiveStreams(provider, raw, catMap) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const r = row;
    const streamId = String(r.stream_id ?? r.id ?? "").trim();
    const name = String(r.name ?? "").trim();
    if (!streamId || !name) continue;
    const categoryId = String(r.category_id ?? "").trim();
    const categoryName = catMap.get(categoryId) || "TV en Vivo";
    if (/(?:^|[^0-9])1001(?:[^0-9]|$)/i.test(`${name} ${categoryName}`)) continue;
    const langTag = inferProviderTrackLang(categoryName, name);
    const qualityMeta = inferProviderQualityMeta(name, categoryName);
    out.push({
      id: `${provider.id}-live-${streamId}`,
      streamId,
      providerId: provider.id,
      providerName: provider.name,
      name,
      categoryId,
      categoryName,
      logo: sanitizeProviderArtworkUrl(r.stream_icon),
      playbackUrl: `/api/providers/live/${encodeURIComponent(provider.id)}/${encodeURIComponent(streamId)}.m3u8`,
      langTag,
      qualityTag: qualityMeta.qualityLabel,
      qualityScore: qualityMeta.score
    });
  }
  return out;
}
async function fetchLiveCatalogForAccount(provider, account, existing) {
  const [infoRes, probe] = await Promise.all([
    fetchXtreamJsonAction(provider.baseUrl, account, void 0, void 0, 2500).catch(() => ({
      ok: false,
      accountRejected: false
    })),
    fetchXtreamJsonAction(
      provider.baseUrl,
      account,
      "get_live_categories",
      void 0,
      XTREAM_PROBE_TIMEOUT_MS
    )
  ]);
  if (infoRes && !infoRes.ok && infoRes.accountRejected || !probe.ok && probe.accountRejected) {
    markAccountCooldown(provider.id, account);
    return { catalog: null, accountRejected: true };
  }
  if (!probe.ok) return { catalog: null, accountRejected: false };
  const userInfo = infoRes.ok && infoRes.data && typeof infoRes.data === "object" && !Array.isArray(infoRes.data) ? infoRes.data.user_info : void 0;
  recordAccountSuccessMeta(provider.id, account, userInfo);
  const liveStreamsRes = await fetchXtreamJsonAction(
    provider.baseUrl,
    account,
    "get_live_streams",
    void 0,
    12e3
  );
  if (!liveStreamsRes.ok) {
    if (liveStreamsRes.accountRejected) {
      markAccountCooldown(provider.id, account);
      return { catalog: null, accountRejected: true };
    }
    return { catalog: null, accountRejected: false };
  }
  const liveCategories = normalizeCategories(probe.data);
  const liveStreams = normalizeLiveStreams(
    provider,
    liveStreamsRes.data,
    buildCategoryLookup(liveCategories)
  );
  if (liveStreams.length === 0) {
    return { catalog: null, accountRejected: false };
  }
  const vodCategories = existing?.vodCategories || [];
  const seriesCategories = existing?.seriesCategories || [];
  const vodStreams = existing?.vodStreams || [];
  const seriesList = existing?.seriesList || [];
  return {
    accountRejected: false,
    catalog: {
      providerId: provider.id,
      providerName: provider.name,
      syncedAt: Date.now(),
      status: "ready",
      counts: {
        live: liveStreams.length,
        movies: vodStreams.length,
        series: seriesList.length
      },
      liveCategories,
      vodCategories,
      seriesCategories,
      liveStreams,
      vodStreams,
      seriesList
    }
  };
}
var inFlightLiveSyncMap = /* @__PURE__ */ new Map();
async function syncProviderLiveCatalogOnly(providerId, forceRefresh = false) {
  const provider = getDefaultProviderById(providerId);
  if (!provider) return null;
  const cached = serverCatalogCache.get(providerId);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() && cached.data.status === "ready" && cached.data.liveStreams.length > 0) {
    return cached.data;
  }
  const cooldownUntil = providerCooldownMap.get(providerId) || 0;
  if (!forceRefresh && cooldownUntil > Date.now()) {
    if (cached && cached.data.status === "ready" && cached.data.liveStreams.length > 0) {
      return cached.data;
    }
    return null;
  }
  const existingFlight = inFlightLiveSyncMap.get(providerId);
  if (existingFlight && !forceRefresh) return existingFlight;
  const flight = (async () => {
    const orderedAccounts = getRotatedAccountOrder(provider);
    let sawRejection = false;
    for (const { account, index } of orderedAccounts) {
      try {
        const res = await fetchLiveCatalogForAccount(provider, account, cached?.data);
        if (res.accountRejected) sawRejection = true;
        if (res.catalog) {
          providerCooldownMap.delete(provider.id);
          activeAccountIndexMap.set(provider.id, index);
          serverCatalogCache.set(provider.id, {
            data: res.catalog,
            expiresAt: Date.now() + SERVER_SYNC_TTL_MS
          });
          notifyWarmCatalogUpdated();
          return res.catalog;
        }
      } catch {
      }
    }
    if (cached && cached.data.status === "ready") return cached.data;
    providerCooldownMap.set(
      provider.id,
      Date.now() + (sawRejection ? ACCOUNT_COOLDOWN_MS : TRANSIENT_COOLDOWN_MS)
    );
    return null;
  })().finally(() => {
    if (inFlightLiveSyncMap.get(providerId) === flight) {
      inFlightLiveSyncMap.delete(providerId);
    }
  });
  inFlightLiveSyncMap.set(providerId, flight);
  return flight;
}
function getAllWarmProviderCatalogs() {
  const ready = [];
  for (const p of DEFAULT_PROVIDERS) {
    const cached = serverCatalogCache.get(p.id);
    if (cached && cached.data.status === "ready") {
      ready.push(cached.data);
    }
  }
  return ready;
}
var prewarmLiveRunningPromise = null;
async function prewarmAllLiveProviders() {
  if (prewarmLiveRunningPromise) return prewarmLiveRunningPromise;
  prewarmLiveRunningPromise = (async () => {
    await runWithConcurrencyLimit(
      DEFAULT_PROVIDERS,
      DEFAULT_PROVIDERS.length,
      (p) => syncProviderLiveCatalogOnly(p.id, false).catch(() => null)
    );
  })().finally(() => {
    prewarmLiveRunningPromise = null;
  });
  return prewarmLiveRunningPromise;
}
async function waitForWarmLiveCatalogs(timeoutMs = 2800) {
  let catalogs = getAllWarmProviderCatalogs().filter((c) => c.liveStreams.length > 0);
  const isTestEnv = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
  const targetMin = Math.min(4, DEFAULT_PROVIDERS.length);
  if (catalogs.length < targetMin && !isTestEnv) {
    await Promise.race([
      prewarmAllLiveProviders().catch(() => {
      }),
      new Promise((resolve) => setTimeout(resolve, timeoutMs))
    ]);
    catalogs = getAllWarmProviderCatalogs().filter((c) => c.liveStreams.length > 0);
  }
  return catalogs;
}
var warmLiveSportsIndexCache = null;
function getIndexedWarmLiveSportsEntries(catalogs) {
  const sig = catalogs.map((c) => `${c.providerId}:${c.syncedAt || 0}:${c.liveStreams.length}`).join("|");
  if (warmLiveSportsIndexCache && warmLiveSportsIndexCache.sig === sig) {
    return warmLiveSportsIndexCache;
  }
  const entries = [];
  for (const cat of catalogs) {
    for (const item of cat.liveStreams) {
      if (/[▼●★◆■►]{2}|---.*---|\*{3,}|={3,}/.test(item.name)) continue;
      if (EXCLUDED_NON_ASIAN_NOW_RE.test(`${item.categoryName} ${item.name}`)) continue;
      if (/\b1001\b/i.test(`${item.name} ${item.categoryName}`)) continue;
      const hay = normalizeSportsKeywordMatchText(`${item.name} ${item.categoryName}`);
      if (!hay) continue;
      const hayCompact = hay.replace(/\bla\s+liga\b/g, "laliga").replace(/\blcampeons\b/g, "liga de campeones");
      const lang = inferProviderTrackLang(item.categoryName, item.name);
      const quality = inferProviderQualityMeta(item.name, item.categoryName);
      const isTimedOrEventSlot = /^\s*end\s*\|/i.test(item.name) || /\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\)/.test(item.name) || /\s+-\s+.+\|/.test(item.name) || /\bvs\.?\b/i.test(item.name) || /\bdazn\s+0[1-9]\b|\bdazn\s+[1-9][0-9]\b/i.test(item.name);
      const isMultiplexEventCat = /\b(?:events?|ppv|max\s*sport)\b/i.test(item.categoryName);
      entries.push({
        item,
        hay,
        hayCompact,
        lang,
        quality,
        isTimedOrEventSlot,
        isMultiplexEventCat
      });
    }
  }
  warmLiveSportsIndexCache = { sig, entries, queryCache: /* @__PURE__ */ new Map() };
  return warmLiveSportsIndexCache;
}
function isWarmLiveItemKnownDead(item) {
  if (/\b1001\b/i.test(`${item.name} ${item.categoryName}`)) {
    return true;
  }
  const streamKey = `${item.providerId}:${item.streamId}`;
  if (DEAD_XTREAM_STREAM_IDS.has(streamKey) || brokenLiveStreamCache.get(streamKey)) {
    return true;
  }
  const probe = liveHealthProbeCache.get(streamKey);
  if (probe && !probe.ok) {
    return true;
  }
  const health = channelHealthMonitor.getTrackHealth(item.playbackUrl);
  if (health?.status === "down") {
    return true;
  }
  return false;
}
function findWarmSportsChannelTracks(keywords, preferredLangs = ["ES"], limit = 10, strictLangMatch = false) {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0 || keywords.length === 0) return [];
  const normKeywords = keywords.map((k) => normalizeSportsKeywordMatchText(k)).filter((k) => k.length >= 2);
  if (normKeywords.length === 0) return [];
  const prefList = preferredLangs.map((l) => l.toUpperCase());
  const { entries, queryCache } = getIndexedWarmLiveSportsEntries(catalogs);
  const queryKey = `${normKeywords.join("|")}::${prefList.join(",")}::${limit}::${strictLangMatch ? 1 : 0}`;
  const memoized = queryCache.get(queryKey);
  if (memoized) {
    const stillAlive = memoized.filter((t) => {
      const m = String(t.sourceUrl || "").match(/^\/api\/providers\/live\/([^/]+)\/([^.]+)/);
      if (m) {
        const key = `${decodeURIComponent(m[1])}:${decodeURIComponent(m[2])}`;
        if (DEAD_XTREAM_STREAM_IDS.has(key) || brokenLiveStreamCache.get(key)) return false;
        const p = liveHealthProbeCache.get(key);
        if (p && !p.ok) return false;
      }
      return channelHealthMonitor.getTrackHealth(t.sourceUrl)?.status !== "down";
    });
    if (stillAlive.length === memoized.length || stillAlive.length >= Math.max(4, Math.floor(limit / 2))) {
      return stillAlive.map((t) => ({ ...t }));
    }
  }
  const prefSet = new Set(prefList);
  const strictAsianOnly = prefSet.size > 0 && Array.from(prefSet).every((l) => l === "HK" || l === "TW" || l === "ZH");
  const candidates = [];
  const asksMotorSports = normKeywords.some((kw) => /\b(?:f1|formula\s*1|moto\s*gp|motogp|moto2|moto3)\b/i.test(kw));
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if ((strictAsianOnly || strictLangMatch) && prefSet.size > 0 && !prefSet.has(entry.lang)) continue;
    if (entry.isTimedOrEventSlot) continue;
    if (!asksMotorSports && /\b(?:f1|formula\s*1|moto\s*gp|motogp|moto2|moto3)\b/i.test(entry.item.name)) {
      continue;
    }
    if (isWarmLiveItemKnownDead(entry.item)) continue;
    let keywordScore = 0;
    let matchedMainUnnumbered = false;
    let matchedSubchannelPenalty = false;
    for (let j = 0; j < normKeywords.length; j++) {
      const kw = normKeywords[j];
      const kwCompact = kw.replace(/\bla\s+liga\b/g, "laliga").replace(/\blcampeons\b/g, "liga de campeones");
      const kwNumMatch = kw.match(/\b([1-9]|1[0-9])\b/);
      const entryNumMatch = entry.hay.match(/\b([1-9]|1[0-9])\b/);
      if (kwNumMatch && entryNumMatch && kwNumMatch[1] !== entryNumMatch[1]) {
        continue;
      }
      const isExact = entry.hay === kw || entry.hayCompact === kwCompact;
      const isIncl = entry.hay.includes(kw) || entry.hayCompact.includes(kwCompact);
      if (isExact) {
        keywordScore = Math.max(keywordScore, 420);
      } else if (isIncl) {
        keywordScore = Math.max(keywordScore, 240 + Math.min(80, kw.length * 4));
      }
      if ((isExact || isIncl) && !kwNumMatch) {
        if (!entryNumMatch && !/\bbar\b/i.test(entry.hay)) {
          matchedMainUnnumbered = true;
        } else {
          matchedSubchannelPenalty = true;
        }
      }
    }
    if (keywordScore === 0) continue;
    const langBonus = prefSet.has(entry.lang) ? 720 : entry.lang === "ES" ? 420 : entry.lang === "HK" || entry.lang === "TW" ? 240 : 40;
    const isHevcOrUhdOrHdr = /\b(?:hevc|h\.?265|x265|raw|4k|uhd|hdr)\b/i.test(
      `${entry.item.name} ${entry.item.categoryName}`
    );
    const effectiveQualityScore = isHevcOrUhdOrHdr ? 140 : entry.quality.score;
    const channelRoleAdj = (matchedMainUnnumbered ? 140 : matchedSubchannelPenalty ? -140 : 0) + (entry.isMultiplexEventCat ? -90 : 0) + (isHevcOrUhdOrHdr ? -260 : 0);
    const providerBonus = getProviderReliabilityScore(entry.item.providerId);
    candidates.push({
      item: entry.item,
      lang: entry.lang,
      quality: entry.quality,
      score: keywordScore + langBonus + effectiveQualityScore + providerBonus + channelRoleAdj
    });
  }
  candidates.sort((a, b) => b.score - a.score);
  const byProvider = /* @__PURE__ */ new Map();
  for (const c of candidates) {
    const list = byProvider.get(c.item.providerId) || [];
    list.push(c);
    byProvider.set(c.item.providerId, list);
  }
  const orderedDiversified = [];
  const usedUrls = /* @__PURE__ */ new Set();
  const providerQueues = Array.from(byProvider.values()).sort(
    (a, b) => (b[0]?.score ?? 0) - (a[0]?.score ?? 0)
  );
  for (let round = 0; round < 3 && orderedDiversified.length < limit; round++) {
    for (const q of providerQueues) {
      const c = q[round];
      if (!c || usedUrls.has(c.item.playbackUrl)) continue;
      usedUrls.add(c.item.playbackUrl);
      orderedDiversified.push(c);
      if (orderedDiversified.length >= limit) break;
    }
  }
  for (const c of candidates) {
    if (orderedDiversified.length >= limit) break;
    if (usedUrls.has(c.item.playbackUrl)) continue;
    usedUrls.add(c.item.playbackUrl);
    orderedDiversified.push(c);
  }
  const tracks = orderedDiversified.map((c) => ({
    id: `xt-${c.item.id}`,
    label: `${c.item.name.replace(/^\[[^\]]+\]\s*/g, "").trim()} \xB7 ${c.item.providerName}`,
    lang: c.lang,
    quality: c.quality.qualityLabel,
    sourceUrl: c.item.playbackUrl,
    resolvedStreamUrl: c.item.playbackUrl,
    resolverType: "tdt_hls"
  }));
  if (queryCache.size >= 256) {
    const oldest = queryCache.keys().next().value;
    if (oldest !== void 0) queryCache.delete(oldest);
  }
  queryCache.set(queryKey, tracks);
  return tracks.map((t) => ({ ...t }));
}
function cleanMatchEventStreamTitle(rawName) {
  let clean = String(rawName || "").trim();
  const pipeParts = clean.split("|").map((p) => p.trim()).filter(Boolean);
  if (pipeParts.length >= 2) {
    const matchPart = pipeParts.find((p) => /\s+(?:vs\.?|v\.?|contra|-)\s+/i.test(p));
    if (matchPart) clean = matchPart;
  }
  clean = clean.replace(/\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\)/g, " ").replace(/\[[^\]]*\]/g, " ").replace(/\((?:la\s+dazoneta|hd|fhd|4k|uhd|es|en|fr|live|ppv)\)/gi, " ").replace(/\b(?:round of \d+|matchday \d+|jornada \d+|laliga ea sports|premier league|champions league|serie a|bundesliga|copa del rey)\b/gi, " ").replace(/\s+/g, " ").trim();
  return clean;
}
function findWarmMatchEventTracks(opts) {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0) return [];
  const limit = opts.limit ?? 10;
  const prefList = (opts.preferredLangs || ["ES"]).map((l) => l.toUpperCase());
  const prefSet = new Set(prefList);
  const targetKickoffMs = opts.kickoffMs && opts.kickoffMs > 0 ? opts.kickoffMs : Date.now();
  const nonFootballEventRe = /\b(?:nba|basketball|baloncesto|euroleague|euroliga|acb|nfl|nhl|mlb|tennis|tenis|davis\s*cup|billie\s*jean|fed\s*cup|hopman|united\s*cup|atp|wta|grand\s*slam|wimbledon|roland\s*garros|golf|padel|f1|formula\s*1|motogp|moto\s*2|moto\s*3|nascar|indycar|supercars|boxeo|boxing|ufc|mma|cricket|rugby|cycling|ciclismo|handball|balonmano|volleyball|voleibol|waterpolo|snooker|darts|badminton|futsal|esports?|women|femenino|femenina|femeni)\b/i;
  const candidates = [];
  for (const cat of catalogs) {
    for (const item of cat.liveStreams) {
      if (/^\s*end\s*\|/i.test(item.name)) continue;
      if (/[▼●★◆■►]{2}|---.*---|\*{3,}|={3,}/.test(item.name)) continue;
      if (!/\s+(?:vs\.?|v\.?|contra|-)\s+/i.test(item.name)) continue;
      if (nonFootballEventRe.test(`${item.name} ${item.categoryName}`)) continue;
      if (isWarmLiveItemKnownDead(item)) continue;
      const dateTimeMatch = item.name.match(/\((\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})\)/);
      if (dateTimeMatch) {
        const parsedIso = `${dateTimeMatch[1]}T${dateTimeMatch[2]}Z`;
        const parsedMs = Date.parse(parsedIso);
        if (Number.isFinite(parsedMs) && Math.abs(parsedMs - targetKickoffMs) > 18 * 3600 * 1e3) {
          continue;
        }
      } else {
        const dateOnlyMatch = item.name.match(/\((\d{4}-\d{2}-\d{2})\)/);
        if (dateOnlyMatch) {
          const parsedMs = Date.parse(`${dateOnlyMatch[1]}T12:00:00Z`);
          if (Number.isFinite(parsedMs) && Math.abs(parsedMs - targetKickoffMs) > 30 * 3600 * 1e3) {
            continue;
          }
        }
      }
      const cleanTitle = cleanMatchEventStreamTitle(item.name);
      if (!cleanTitle || !opts.matchesFixtureTitle(cleanTitle)) continue;
      const lang = inferProviderTrackLang(item.categoryName, item.name);
      const quality = inferProviderQualityMeta(item.name, item.categoryName);
      const isHevcOrRaw = /\b(?:hevc|h\.?265|x265|raw)\b/i.test(item.name);
      const langBonus = prefSet.has(lang) ? 900 : lang === "ES" ? 850 : lang === "EN" ? 520 : lang === "FR" || lang === "IT" || lang === "PT" || lang === "DE" ? 180 : 60;
      const providerBonus = getProviderReliabilityScore(item.providerId);
      const codecBonus = isHevcOrRaw ? -240 : 120;
      candidates.push({
        item,
        lang,
        quality,
        score: langBonus + quality.score + providerBonus + codecBonus
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const seenUrls = /* @__PURE__ */ new Set();
  const byProvider = /* @__PURE__ */ new Map();
  for (const c of candidates) {
    if (seenUrls.has(c.item.playbackUrl)) continue;
    seenUrls.add(c.item.playbackUrl);
    const list = byProvider.get(c.item.providerId) || [];
    list.push(c);
    byProvider.set(c.item.providerId, list);
  }
  const ordered = [];
  const queues = Array.from(byProvider.values()).sort((a, b) => (b[0]?.score ?? 0) - (a[0]?.score ?? 0));
  for (let round = 0; round < 3 && ordered.length < limit; round++) {
    for (const q of queues) {
      if (q[round] && ordered.length < limit) ordered.push(q[round]);
    }
  }
  return ordered.map((c) => ({
    id: `xt-ev-${c.item.id}`,
    label: `${c.item.name.replace(/^\[[^\]]+\]\s*/g, "").replace(/\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\)/g, "").trim()} \xB7 ${c.item.providerName}`,
    lang: c.lang,
    quality: c.quality.qualityLabel,
    sourceUrl: c.item.playbackUrl,
    resolvedStreamUrl: c.item.playbackUrl,
    resolverType: "tdt_hls"
  }));
}
function rewriteProviderPlaylist(manifestText, baseUrl, referer, originPrefix = "", prefetchLiveSegment = false) {
  const lines = manifestText.split(/\r?\n/);
  let nextIsPlaylist = false;
  const now = Date.now();
  const out = [];
  const writtenSegmentTokens = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("#")) {
      if (trimmed.startsWith("#EXT-X-STREAM-INF")) nextIsPlaylist = true;
      const absSuffix = originPrefix ? "?abs=1" : "";
      if (trimmed.includes('URI="')) {
        const replaced = rawLine.replace(/URI="([^"]+)"/g, (_m, uriVal) => {
          try {
            const absUri = new URL(uriVal, baseUrl).href;
            const token = createOpaqueToken(absUri);
            if (trimmed.startsWith("#EXT-X-MEDIA") || /\.m3u8(\?|$)/i.test(absUri)) {
              opaqueSubPlaylistCache2.set(token, { rawUrl: absUri, referer, ts: now });
              return `URI="${originPrefix}/api/providers/sub/${token}.m3u8${absSuffix}"`;
            }
            opaqueSegmentCache2.set(token, { rawUrl: absUri, referer, ts: now });
            return `URI="${originPrefix}/api/providers/seg/${token}.bin"`;
          } catch {
            return _m;
          }
        });
        out.push(replaced);
        continue;
      }
      out.push(rawLine);
      continue;
    }
    try {
      const absUrl = new URL(trimmed, baseUrl).href;
      const isPlaylist = nextIsPlaylist || /\.m3u8(\?|$)/i.test(absUrl);
      nextIsPlaylist = false;
      const token = createOpaqueToken(absUrl);
      const absSuffix = originPrefix ? "?abs=1" : "";
      if (isPlaylist) {
        opaqueSubPlaylistCache2.set(token, { rawUrl: absUrl, referer, ts: now });
        out.push(`${originPrefix}/api/providers/sub/${token}.m3u8${absSuffix}`);
      } else {
        const extMatch = absUrl.match(/\.(m4s|mp4|aac|ts)(\?|$)/i);
        const ext = extMatch ? extMatch[1].toLowerCase() : "ts";
        opaqueSegmentCache2.set(token, { rawUrl: absUrl, referer, ts: now });
        writtenSegmentTokens.push({ token, rawUrl: absUrl, referer });
        out.push(`${originPrefix}/api/providers/seg/${token}.${ext}`);
      }
    } catch {
      nextIsPlaylist = false;
      out.push(rawLine);
    }
  }
  if (prefetchLiveSegment && writtenSegmentTokens.length > 0) {
    const targetSeg = writtenSegmentTokens[writtenSegmentTokens.length - 1];
    prefetchProviderSegmentBuffer(targetSeg.token, targetSeg.rawUrl, targetSeg.referer).catch(() => {
    });
  }
  return out.join("\n") + "\n";
}
function detectMpegTsStreamTypes(buf) {
  if (!buf || buf.length < 188) return [];
  let pmtPid = -1;
  const limit = Math.min(buf.length - 188, 188 * 600);
  const types = /* @__PURE__ */ new Set();
  for (let off = 0; off <= limit; off += 188) {
    if (buf[off] !== 71) {
      const next = buf.indexOf(71, off);
      if (next === -1 || next + 188 > buf.length) break;
      off = next - 188;
      continue;
    }
    const pusi = (buf[off + 1] & 64) !== 0;
    const pid = (buf[off + 1] & 31) << 8 | buf[off + 2];
    const afc = buf[off + 3] >> 4 & 3;
    if ((afc & 1) === 0 || !pusi) continue;
    let pos = off + 4;
    if (afc === 3) pos += 1 + buf[pos];
    if (pos >= off + 188) continue;
    pos += 1 + buf[pos];
    if (pos + 8 >= off + 188) continue;
    const tableId = buf[pos];
    if (pid === 0 && tableId === 0) {
      const secLen = (buf[pos + 1] & 15) << 8 | buf[pos + 2];
      const end = Math.min(off + 188, pos + 3 + secLen - 4);
      for (let p = pos + 8; p + 4 <= end; p += 4) {
        const progNum = buf[p] << 8 | buf[p + 1];
        const pPid = (buf[p + 2] & 31) << 8 | buf[p + 3];
        if (progNum !== 0) {
          pmtPid = pPid;
          break;
        }
      }
    } else if (pid === pmtPid && tableId === 2) {
      const secLen = (buf[pos + 1] & 15) << 8 | buf[pos + 2];
      const progInfoLen = (buf[pos + 10] & 15) << 8 | buf[pos + 11];
      const end = Math.min(off + 188, pos + 3 + secLen - 4);
      let p = pos + 12 + progInfoLen;
      while (p + 5 <= end) {
        const st = buf[p];
        const esInfoLen = (buf[p + 3] & 15) << 8 | buf[p + 4];
        types.add(st);
        p += 5 + esInfoLen;
      }
      if (types.size > 0) break;
    }
  }
  return Array.from(types);
}
function needsMpegTsAudioRemux(rawBuf) {
  const isTestEnv = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
  if (isTestEnv || !rawBuf || rawBuf.length < 376) return false;
  const types = detectMpegTsStreamTypes(rawBuf);
  if (types.length === 0) return false;
  return types.includes(27) && !types.includes(15);
}
async function remuxMpegTsBufferToAacIfNeeded(rawBuf) {
  if (!needsMpegTsAudioRemux(rawBuf)) return rawBuf;
  return await new Promise((resolve) => {
    const ff = spawn9(FFMPEG_BIN, [
      "-hide_banner",
      "-loglevel",
      "error",
      "-threads",
      "2",
      "-fflags",
      "+genpts+discardcorrupt",
      "-f",
      "mpegts",
      "-i",
      "pipe:0",
      "-map",
      "0:v:0",
      "-map",
      "0:a:0?",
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
    const chunks = [];
    const safetyTimer = setTimeout(() => {
      try {
        ff.kill("SIGKILL");
      } catch {
      }
      resolve(rawBuf);
    }, 4500);
    ff.stdout.on("data", (c) => chunks.push(c));
    ff.on("error", () => {
      clearTimeout(safetyTimer);
      resolve(rawBuf);
    });
    ff.on("close", (code) => {
      clearTimeout(safetyTimer);
      const out = Buffer.concat(chunks);
      resolve(code === 0 && out.length >= 376 && out[0] === 71 ? out : rawBuf);
    });
    ff.stdin.on("error", () => {
    });
    ff.stdin.end(rawBuf);
  });
}
async function prefetchProviderSegmentBuffer(token, rawUrl, referer) {
  const existingCached = prefetchedProviderSegmentCache.get(token);
  if (existingCached) return existingCached;
  const existingInFlight = inFlightProviderSegmentPrefetch.get(token);
  if (existingInFlight) return existingInFlight;
  const task = (async () => {
    try {
      await assertSafeProxyUrl(rawUrl);
      const res = await streamingFetch(rawUrl, {
        headers: {
          "User-Agent": "IPTVSmartersPlayer",
          Accept: "*/*",
          Referer: referer
        },
        timeoutMs: 4500
      }).catch(() => null);
      if (!res || !res.ok) return null;
      const cl = Number(res.headers.get("content-length") || 0);
      if (cl > 12 * 1024 * 1024) {
        void res.body?.cancel().catch(() => {
        });
        return null;
      }
      const rawBuf = Buffer.from(await res.arrayBuffer());
      if (rawBuf.length > 0 && rawBuf.length <= 12 * 1024 * 1024) {
        const cleanBuf = await remuxMpegTsBufferToAacIfNeeded(rawBuf);
        const entry = {
          status: res.status,
          contentType: res.headers.get("content-type") || "video/mp2t",
          buffer: cleanBuf
        };
        prefetchedProviderSegmentCache.set(token, entry);
        return entry;
      }
    } catch {
    } finally {
      inFlightProviderSegmentPrefetch.delete(token);
    }
    return null;
  })();
  inFlightProviderSegmentPrefetch.set(token, task);
  return task;
}
async function fetchProviderPlaylistText(targetUrl, referer, timeoutMs = 6500) {
  await assertSafeProxyUrl(targetUrl);
  const headers = {
    Accept: "*/*",
    Referer: referer,
    "User-Agent": "IPTVSmartersPlayer"
  };
  let httpResponded = false;
  let lastStatus;
  let lastReason = "network_error";
  let allowCurlFallbackOnHttp = false;
  const startedAt = Date.now();
  try {
    const res = await streamingFetch(targetUrl, { headers, timeoutMs });
    httpResponded = true;
    lastStatus = res.status;
    if (res.status === 401 || res.status === 403 || res.status === 407 || res.status === 429 || res.status === 451 || res.status === 458 || res.status === 509 || res.status === 512) {
      void res.body?.cancel().catch(() => {
      });
      lastReason = classifyStreamErrorReason(null, res.status);
      if (res.status === 403 && Date.now() - startedAt < timeoutMs - 900) {
        allowCurlFallbackOnHttp = true;
      } else {
        return {
          text: "",
          baseUrl: targetUrl,
          rejectedAuth: true,
          status: res.status,
          reason: lastReason
        };
      }
    } else if (res.status === 404) {
      void res.body?.cancel().catch(() => {
      });
      return {
        text: "",
        baseUrl: targetUrl,
        rejectedAuth: false,
        status: res.status,
        reason: "http_404_offline"
      };
    } else if (res.ok) {
      const text = await res.text();
      if (text.includes("#EXTM3U") && !/nosignal|<!doctype|<html/i.test(text)) {
        const finalUrl = res.url || targetUrl;
        await assertSafeProxyUrl(finalUrl);
        return { text, baseUrl: finalUrl, status: res.status };
      }
      return {
        text: "",
        baseUrl: targetUrl,
        rejectedAuth: false,
        status: res.status,
        reason: /nosignal/i.test(text) ? "nosignal_placeholder" : "invalid_manifest_html"
      };
    } else {
      void res.body?.cancel().catch(() => {
      });
      return {
        text: "",
        baseUrl: targetUrl,
        rejectedAuth: false,
        status: res.status,
        reason: classifyStreamErrorReason(null, res.status)
      };
    }
  } catch (err) {
    lastReason = classifyStreamErrorReason(err);
  }
  const remainingMs = timeoutMs - (Date.now() - startedAt);
  if (!allowCurlFallbackOnHttp && httpResponded || !allowCurlFallbackOnHttp && targetUrl.startsWith("http://") && lastReason === "timeout" || remainingMs < 500) {
    return {
      text: "",
      baseUrl: targetUrl,
      rejectedAuth: allowCurlFallbackOnHttp,
      status: lastStatus,
      reason: lastReason
    };
  }
  const curlTimeoutSec = Math.max(2, Math.min(5, Math.floor(remainingMs / 1e3)));
  const fb = await curlGetText(targetUrl, headers, curlTimeoutSec, false, true).catch(() => ({
    text: "",
    effectiveUrl: targetUrl
  }));
  if (fb.text && fb.text.includes("#EXTM3U") && !/nosignal|<!doctype|<html/i.test(fb.text)) {
    const finalUrl = fb.effectiveUrl || targetUrl;
    await assertSafeProxyUrl(finalUrl);
    return { text: fb.text, baseUrl: finalUrl };
  }
  return {
    text: "",
    baseUrl: targetUrl,
    rejectedAuth: allowCurlFallbackOnHttp,
    status: lastStatus,
    reason: lastReason
  };
}
var activeProviderViewerUntilMap = /* @__PURE__ */ new Map();
function markProviderViewerActive(providerId, ttlMs = 25e3) {
  const clean = String(providerId || "").trim();
  if (!clean) return;
  activeProviderViewerUntilMap.set(clean, Date.now() + ttlMs);
}
function isProviderViewerActive(providerId) {
  const clean = String(providerId || "").trim();
  if (!clean) return false;
  const until = activeProviderViewerUntilMap.get(clean) || 0;
  if (until > Date.now()) return true;
  if (until > 0) activeProviderViewerUntilMap.delete(clean);
  const provider = getDefaultProviderById(clean);
  return provider ? hasActiveDvbSessionForProviderHost(provider.baseUrl) : false;
}
function isCodecProbeMseIncompatible(probe) {
  const isInterlaced = /^(?:tt|bb|tb|bt|top|bottom|tff|bff)$/i.test(probe.fieldOrder || "");
  const isNonStandardPixFmt = Boolean(probe.pixFmt && !/^yuvj?420p$/i.test(probe.pixFmt));
  const isStandardAudio = probe.audioCodec === "aac" && /^(?:lc)$/i.test(probe.audioProfile || "") && (probe.audioSampleRate ?? 0) >= 44100 && (probe.audioChannels ?? 2) <= 2 || probe.audioCodec === "mp3" && (probe.audioChannels ?? 2) <= 2;
  return probe.videoCodec !== "h264" || isNonStandardPixFmt || !probe.hasAudio || (probe.audioStreamIndex ?? 0) > 0 || isInterlaced || !isStandardAudio;
}
var SIBLING_PROVIDER_MIRRORS = {
  "octopus-tv": ["shark-pro"],
  "shark-pro": ["octopus-tv"],
  "vod-4k": ["sult-vo"],
  "sult-vo": ["vod-4k"]
};
var DEAD_STREAM_LIVE_REPLACEMENTS = {
  // Dead ultra-vip (HTTP 512) -> live-verified Belix (shark-pro) / vod-4k equivalents
  "ultra-vip:646401": [{ providerId: "shark-pro", streamId: "742789" }, { providerId: "vod-4k", streamId: "397509" }],
  "ultra-vip:646404": [{ providerId: "shark-pro", streamId: "742788" }, { providerId: "vod-4k", streamId: "397508" }],
  "ultra-vip:646406": [{ providerId: "shark-pro", streamId: "742787" }, { providerId: "vod-4k", streamId: "397503" }],
  "ultra-vip:646408": [{ providerId: "shark-pro", streamId: "742786" }, { providerId: "vod-4k", streamId: "397502" }],
  "ultra-vip:646477": [{ providerId: "shark-pro", streamId: "742674" }, { providerId: "octopus-tv", streamId: "742674" }],
  "ultra-vip:646455": [{ providerId: "shark-pro", streamId: "729724" }, { providerId: "vod-4k", streamId: "397519" }],
  "ultra-vip:646460": [{ providerId: "shark-pro", streamId: "729724" }, { providerId: "vod-4k", streamId: "397519" }],
  "ultra-vip:692711": [{ providerId: "shark-pro", streamId: "742765" }, { providerId: "vod-4k", streamId: "397489" }],
  "ultra-vip:646471": [{ providerId: "shark-pro", streamId: "742765" }, { providerId: "vod-4k", streamId: "397489" }],
  "ultra-vip:646470": [{ providerId: "shark-pro", streamId: "769033" }, { providerId: "shark-pro", streamId: "742765" }],
  "ultra-vip:646472": [{ providerId: "shark-pro", streamId: "769035" }, { providerId: "shark-pro", streamId: "769033" }],
  "ultra-vip:646433": [{ providerId: "shark-pro", streamId: "742687" }, { providerId: "shark-pro", streamId: "742686" }],
  "ultra-vip:646432": [{ providerId: "shark-pro", streamId: "742687" }, { providerId: "shark-pro", streamId: "742686" }],
  "ultra-vip:646435": [{ providerId: "shark-pro", streamId: "742686" }, { providerId: "shark-pro", streamId: "742687" }],
  "ultra-vip:646437": [{ providerId: "shark-pro", streamId: "742685" }, { providerId: "shark-pro", streamId: "742687" }],
  "ultra-vip:646487": [{ providerId: "shark-pro", streamId: "743042" }, { providerId: "shark-pro", streamId: "743041" }],
  "ultra-vip:646486": [{ providerId: "shark-pro", streamId: "743041" }, { providerId: "shark-pro", streamId: "743042" }],
  "ultra-vip:646485": [{ providerId: "shark-pro", streamId: "743038" }, { providerId: "shark-pro", streamId: "743042" }],
  "ultra-vip:346252": [{ providerId: "shark-pro", streamId: "743038" }, { providerId: "shark-pro", streamId: "743042" }],
  "ultra-vip:720484": [{ providerId: "shark-pro", streamId: "743038" }, { providerId: "shark-pro", streamId: "743040" }],
  "ultra-vip:646421": [{ providerId: "shark-pro", streamId: "729721" }, { providerId: "shark-pro", streamId: "729724" }],
  "ultra-vip:646423": [{ providerId: "shark-pro", streamId: "742723" }, { providerId: "shark-pro", streamId: "742722" }],
  "ultra-vip:646445": [{ providerId: "shark-pro", streamId: "742723" }, { providerId: "shark-pro", streamId: "742722" }],
  "ultra-vip:646447": [{ providerId: "shark-pro", streamId: "742722" }, { providerId: "shark-pro", streamId: "742723" }],
  "ultra-vip:646415": [{ providerId: "shark-pro", streamId: "742667" }, { providerId: "vod-4k", streamId: "397523" }],
  "ultra-vip:646416": [{ providerId: "shark-pro", streamId: "742666" }, { providerId: "vod-4k", streamId: "397522" }],
  "ultra-vip:646417": [{ providerId: "shark-pro", streamId: "742666" }, { providerId: "vod-4k", streamId: "397522" }],
  "ultra-vip:646419": [{ providerId: "shark-pro", streamId: "742667" }, { providerId: "vod-4k", streamId: "397522" }],
  // Dead 24tv (HTTP 404) Champions League IDs -> Belix / vod-4k
  "24tv:182817": [{ providerId: "shark-pro", streamId: "742765" }, { providerId: "vod-4k", streamId: "397489" }],
  "24tv:182820": [{ providerId: "shark-pro", streamId: "742765" }, { providerId: "vod-4k", streamId: "397489" }],
  "24tv:182835": [{ providerId: "shark-pro", streamId: "729724" }, { providerId: "vod-4k", streamId: "397519" }],
  "24tv:182837": [{ providerId: "shark-pro", streamId: "729724" }, { providerId: "vod-4k", streamId: "397519" }],
  // UK TNT Sports 1-3 returning 503 on 103.163.132.49 -> live-verified vod-4k TNT Sports HD
  "octopus-tv:771635": [{ providerId: "vod-4k", streamId: "397641" }, { providerId: "sult-vo", streamId: "397641" }],
  "shark-pro:771635": [{ providerId: "vod-4k", streamId: "397641" }, { providerId: "sult-vo", streamId: "397641" }],
  "octopus-tv:771636": [{ providerId: "vod-4k", streamId: "397639" }, { providerId: "sult-vo", streamId: "397639" }],
  "shark-pro:771636": [{ providerId: "vod-4k", streamId: "397639" }, { providerId: "sult-vo", streamId: "397639" }],
  "octopus-tv:771637": [{ providerId: "vod-4k", streamId: "397640" }, { providerId: "sult-vo", streamId: "397640" }],
  "shark-pro:771637": [{ providerId: "vod-4k", streamId: "397640" }, { providerId: "sult-vo", streamId: "397640" }]
};
async function resolveProviderLiveManifest(providerId, streamId, originPrefix = "", options) {
  const allowDvbTranscode = options?.allowDvbTranscode !== false;
  const forceTranscode = Boolean(options?.forceTranscode);
  const preferAac = Boolean(options?.preferAac);
  const skipReplacements = Boolean(options?.skipReplacements);
  const maxBudgetMs = typeof options?.maxBudgetMs === "number" && options.maxBudgetMs > 0 ? options.maxBudgetMs : allowDvbTranscode ? 14e3 : 4200;
  const provider = getDefaultProviderById(providerId);
  const cleanId = String(streamId || "").replace(/\.m3u8$/i, "").trim();
  if (!provider || !/^[a-zA-Z0-9_-]{1,32}$/.test(cleanId)) return null;
  const streamKey = `${provider.id}:${cleanId}`;
  if (DEAD_XTREAM_STREAM_IDS.has(streamKey)) return null;
  const isTestEnv = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
  const replacementTargets = !skipReplacements && !isTestEnv ? DEAD_STREAM_LIVE_REPLACEMENTS[streamKey] : void 0;
  if (allowDvbTranscode && provider.id === "ultra-vip" && replacementTargets && replacementTargets.length > 0) {
    for (const repl of replacementTargets) {
      const replManifest = await resolveProviderLiveManifest(repl.providerId, repl.streamId, originPrefix, {
        ...options,
        skipReplacements: true,
        maxBudgetMs: Math.min(maxBudgetMs, 9e3)
      }).catch(() => null);
      if (replManifest) {
        return replManifest;
      }
    }
  }
  if (!allowDvbTranscode && !isTestEnv && (isProviderCircuitOpen(provider.id) || isProviderCircuitOpen(`${provider.id}:live`))) {
    return null;
  }
  if (allowDvbTranscode) {
    markProviderViewerActive(provider.id);
  }
  const cacheVariant = forceTranscode ? "trans" : "std";
  const cacheKey = `${provider.id}:${cleanId}:${originPrefix}:${allowDvbTranscode ? "dvb" : "nodvb"}:${cacheVariant}`;
  const cachedManifest = liveManifestResponseCache.get(cacheKey);
  if (cachedManifest) return cachedManifest;
  const existingInFlight = inFlightLiveManifestMap.get(cacheKey);
  if (existingInFlight) return existingInFlight;
  const task = (async () => {
    const startedAt = Date.now();
    const resolveDeadline = startedAt + maxBudgetMs;
    const feedbackTrackUrl = `/api/providers/live/${provider.id}/${cleanId}.m3u8`;
    const idEnc = encodeURIComponent(cleanId);
    const cachedCodecProbe = probedStreamCache.get(streamKey) || null;
    const cachedHealthProbe = liveHealthProbeCache.get(streamKey) || null;
    const baseIncompatibleCodec = Boolean(
      cachedCodecProbe ? isCodecProbeMseIncompatible(cachedCodecProbe) : cachedHealthProbe?.mseIncompatible
    );
    const recordSuccess = (manifest, resolvedProviderId) => {
      brokenLiveStreamCache.delete(streamKey);
      if (!isTestEnv) {
        recordProviderOutcome(resolvedProviderId, true, Math.max(1, Date.now() - startedAt));
        channelHealthMonitor.recordPlaybackFeedback(feedbackTrackUrl, {
          startupMs: Math.max(1, Date.now() - startedAt),
          failed: false
        });
      }
      return manifest;
    };
    const applyRejectedCooldown = (targetProvider, account, status) => {
      if (targetProvider.accounts.length <= 1 && status === 407) {
        return;
      }
      markAccountCooldown(
        targetProvider.id,
        account,
        targetProvider.accounts.length > 1 ? 15e3 : 12e3
      );
    };
    const candidates = [];
    const maxPrimaryAccounts = Math.min(2, provider.accounts.length);
    for (const entry of getRotatedAccountOrder(provider).slice(0, maxPrimaryAccounts)) {
      candidates.push({
        targetProvider: provider,
        account: entry.account,
        index: entry.index,
        isSiblingMirror: false
      });
    }
    if (allowDvbTranscode && !isTestEnv) {
      const siblingIds = SIBLING_PROVIDER_MIRRORS[provider.id] || [];
      for (const sibId of siblingIds) {
        if (candidates.length >= 3) break;
        if (isProviderCircuitOpen(sibId) || isProviderCircuitOpen(`${sibId}:live`)) continue;
        const sibProv = getDefaultProviderById(sibId);
        if (!sibProv) continue;
        for (const entry of getRotatedAccountOrder(sibProv).slice(0, 1)) {
          const duplicateCred = candidates.some(
            (c) => c.targetProvider.baseUrl === sibProv.baseUrl && c.account.username === entry.account.username
          );
          if (!duplicateCred) {
            candidates.push({
              targetProvider: sibProv,
              account: entry.account,
              index: entry.index,
              isSiblingMirror: true
            });
          }
        }
      }
    }
    if (!allowDvbTranscode && !isTestEnv && provider.accounts.length <= 1 && isProviderViewerActive(provider.id)) {
      probeSkippedActiveViewerSet.set(streamKey, true);
      return null;
    }
    let skippedForActiveViewer = false;
    let sawConfirmedOfflineStatus = false;
    let sawGlobalProvider512 = false;
    let lastHttpStatus = 0;
    let lastFailureReason = "upstream_unavailable";
    let accountsTried = 0;
    for (let attemptIdx = 0; attemptIdx < candidates.length; attemptIdx++) {
      const { targetProvider, account, index, isSiblingMirror } = candidates[attemptIdx];
      if (Date.now() > resolveDeadline) {
        lastFailureReason = "budget_timeout";
        break;
      }
      accountsTried += 1;
      const cleanOrigin = targetProvider.baseUrl.replace(/\/+$/, "");
      const referer = `${cleanOrigin}/`;
      const u = encodeURIComponent(account.username);
      const p = encodeURIComponent(account.password);
      const tsUrl = `${cleanOrigin}/live/${u}/${p}/${idEnc}.ts`;
      await assertSafeProxyUrl(tsUrl);
      const warmPath = getActiveDvbSessionPath(tsUrl, "hd", allowDvbTranscode);
      if (warmPath) {
        const warmManifest = readLiveDvbPlaylistForIptv(warmPath, originPrefix, {
          touchSession: allowDvbTranscode
        });
        if (warmManifest) {
          activeAccountIndexMap.set(targetProvider.id, index);
          recordAccountSuccessMeta(targetProvider.id, account);
          return recordSuccess(warmManifest, targetProvider.id);
        }
      }
      if (!allowDvbTranscode && !isTestEnv) {
        if (hasActiveDvbSessionForAccount(tsUrl)) {
          skippedForActiveViewer = true;
          continue;
        }
        if (targetProvider.accounts.length <= 1 && isProviderViewerActive(targetProvider.id)) {
          probeSkippedActiveViewerSet.set(streamKey, true);
          return null;
        }
      }
      const m3u8Url = `${cleanOrigin}/live/${u}/${p}/${idEnc}.m3u8`;
      const allowSegmentPrefetch = false;
      if (forceTranscode && allowDvbTranscode && !isTestEnv) {
        const dvbPath = await ensureLiveDvbCleanHlsSession(tsUrl, "hd", referer).catch(() => null);
        if (dvbPath) {
          const tsManifest = readLiveDvbPlaylistForIptv(dvbPath, originPrefix);
          if (tsManifest) {
            activeAccountIndexMap.set(targetProvider.id, index);
            recordAccountSuccessMeta(targetProvider.id, account);
            providerLiveProtoPreference.set(targetProvider.id, "ts");
            return recordSuccess(tsManifest, targetProvider.id);
          }
        }
      }
      const remainingMs = Math.max(1200, resolveDeadline - Date.now());
      const baseTimeout = isTestEnv ? 1800 : !allowDvbTranscode ? 3200 : attemptIdx === 0 ? 4400 : 3600;
      const m3u8Timeout = Math.min(baseTimeout, remainingMs);
      const loaded = await fetchProviderPlaylistText(m3u8Url, referer, m3u8Timeout).catch(() => null);
      if (loaded?.status) lastHttpStatus = loaded.status;
      if (loaded?.reason) lastFailureReason = loaded.reason;
      if (loaded && loaded.text) {
        const isMasterManifest = loaded.text.includes("#EXT-X-STREAM-INF");
        if (preferAac && baseIncompatibleCodec && allowDvbTranscode && !isTestEnv && !isMasterManifest && Date.now() <= resolveDeadline - 2500) {
          const dvbM3u8Path = await ensureLiveDvbCleanHlsSession(tsUrl, "hd", referer).catch(() => null);
          if (dvbM3u8Path) {
            const cleanM3u8Manifest = readLiveDvbPlaylistForIptv(dvbM3u8Path, originPrefix);
            if (cleanM3u8Manifest) {
              activeAccountIndexMap.set(targetProvider.id, index);
              recordAccountSuccessMeta(targetProvider.id, account);
              return recordSuccess(cleanM3u8Manifest, targetProvider.id);
            }
          }
        }
        activeAccountIndexMap.set(targetProvider.id, index);
        recordAccountSuccessMeta(targetProvider.id, account);
        providerLiveProtoPreference.set(targetProvider.id, "m3u8");
        const rewritten = rewriteProviderPlaylist(
          loaded.text,
          loaded.baseUrl,
          referer,
          originPrefix,
          allowSegmentPrefetch && !isMasterManifest
        );
        liveManifestResponseCache.set(cacheKey, rewritten);
        return recordSuccess(rewritten, targetProvider.id);
      }
      if (loaded?.status === 512 || loaded?.status === 451 || loaded?.status === 458) {
        sawGlobalProvider512 = true;
        applyRejectedCooldown(targetProvider, account, loaded.status);
        if (!isTestEnv && !isSiblingMirror) {
          recordProviderOutcome(
            targetProvider.id,
            false,
            Math.max(1, Date.now() - startedAt),
            `http_${loaded.status}_upstream`
          );
        }
        continue;
      }
      if (loaded?.status === 404 || loaded?.status === 410) {
        if (!isSiblingMirror) {
          sawConfirmedOfflineStatus = true;
        }
        if (attemptIdx + 1 >= candidates.length || !candidates[attemptIdx + 1]?.isSiblingMirror) {
          break;
        }
        continue;
      }
      if (loaded?.status === 502 || loaded?.status === 503) {
        applyRejectedCooldown(targetProvider, account, loaded.status);
        continue;
      }
      if (loaded?.rejectedAuth) {
        applyRejectedCooldown(targetProvider, account, loaded.status);
        continue;
      }
      const isLastCandidate = attemptIdx === candidates.length - 1;
      const chosenProto = chooseLiveStreamProtocol(
        targetProvider.id,
        providerLiveProtoPreference.get(targetProvider.id)
      );
      if ((isLastCandidate || chosenProto === "ts") && allowDvbTranscode && !isTestEnv && !sawGlobalProvider512 && Date.now() <= resolveDeadline - 2e3) {
        const dvbPath = await ensureLiveDvbCleanHlsSession(tsUrl, "hd", referer).catch(() => null);
        if (dvbPath) {
          const tsManifest = readLiveDvbPlaylistForIptv(dvbPath, originPrefix);
          if (tsManifest) {
            activeAccountIndexMap.set(targetProvider.id, index);
            recordAccountSuccessMeta(targetProvider.id, account);
            return recordSuccess(tsManifest, targetProvider.id);
          }
        }
      }
    }
    if (skippedForActiveViewer) {
      probeSkippedActiveViewerSet.set(streamKey, true);
      return null;
    }
    if (allowDvbTranscode && replacementTargets && replacementTargets.length > 0 && provider.id !== "ultra-vip") {
      const remainingBudget = Math.max(4500, resolveDeadline - Date.now());
      for (const repl of replacementTargets) {
        const replManifest = await resolveProviderLiveManifest(repl.providerId, repl.streamId, originPrefix, {
          ...options,
          skipReplacements: true,
          maxBudgetMs: Math.min(remainingBudget, 8e3)
        }).catch(() => null);
        if (replManifest) {
          return recordSuccess(replManifest, repl.providerId);
        }
      }
    }
    if (!isTestEnv) {
      const target = sanitizeUrlForDiagnosticLog(provider.baseUrl);
      logger.warn(
        {
          providerId: provider.id,
          streamId: cleanId,
          host: target.host,
          httpStatus: lastHttpStatus,
          reason: lastFailureReason,
          accountsTried,
          allowDvbTranscode,
          elapsedMs: Date.now() - startedAt
        },
        "provider_live_resolve_failed"
      );
    }
    if (sawConfirmedOfflineStatus) {
      brokenLiveStreamCache.set(streamKey, true);
      if (!isTestEnv) {
        channelHealthMonitor.recordPlaybackFeedback(feedbackTrackUrl, { failed: true });
      }
    } else if (sawGlobalProvider512 && !isTestEnv) {
      channelHealthMonitor.recordPlaybackFeedback(feedbackTrackUrl, { failed: true });
    }
    return null;
  })();
  inFlightLiveManifestMap.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightLiveManifestMap.delete(cacheKey);
  }
}
async function resolveProviderSubPlaylist(tokenWithExt, originPrefix = "") {
  const token = String(tokenWithExt || "").replace(/\.m3u8$/i, "").trim();
  const entry = opaqueSubPlaylistCache2.get(token);
  if (!entry) return null;
  const startedAt = Date.now();
  const loaded = await fetchProviderPlaylistText(entry.rawUrl, entry.referer, 4500).catch(() => null);
  if (!loaded || !loaded.text) {
    const target = sanitizeUrlForDiagnosticLog(entry.rawUrl);
    logger.warn(
      {
        host: target.host,
        path: target.path,
        httpStatus: loaded?.status ?? 0,
        reason: loaded?.reason || "sub_playlist_fetch_failed",
        elapsedMs: Date.now() - startedAt
      },
      "provider_sub_playlist_failed"
    );
    return null;
  }
  return rewriteProviderPlaylist(
    loaded.text,
    loaded.baseUrl,
    entry.referer,
    originPrefix,
    false
  );
}
function buildProviderSegmentHeaders(rawUrl, referer, rangeHeader, flipReferer = false) {
  let isRawIpHost = false;
  try {
    const parsed = new URL(rawUrl);
    isRawIpHost = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(parsed.hostname);
  } catch {
    isRawIpHost = false;
  }
  const sendReferer = flipReferer ? isRawIpHost : !isRawIpHost;
  const headers = {
    "User-Agent": "IPTVSmartersPlayer",
    Accept: "*/*"
  };
  if (sendReferer && referer) {
    headers["Referer"] = referer;
  }
  if (rangeHeader) {
    headers["Range"] = rangeHeader;
  }
  return headers;
}
async function fetchProviderOpaqueSegment(tokenWithExt, rangeHeader, opts) {
  const token = String(tokenWithExt || "").replace(/\.[a-z0-9]+$/i, "").trim();
  if (!rangeHeader) {
    const cachedSeg = prefetchedProviderSegmentCache.get(token);
    if (cachedSeg) {
      return cachedSeg;
    }
    const inFlightSeg = inFlightProviderSegmentPrefetch.get(token);
    if (inFlightSeg) {
      const awaitedSeg = await inFlightSeg.catch(() => null);
      if (awaitedSeg) {
        return awaitedSeg;
      }
    }
  }
  const entry = opaqueSegmentCache2.get(token);
  if (!entry) return null;
  await assertSafeProxyUrl(entry.rawUrl);
  const headers = buildProviderSegmentHeaders(entry.rawUrl, entry.referer, rangeHeader, false);
  let maxBytes = opts?.maxBytes || 0;
  if (!maxBytes && rangeHeader) {
    const rm = rangeHeader.match(/bytes=0-(\d+)/i);
    if (rm?.[1]) {
      const endByte = Number(rm[1]);
      if (Number.isFinite(endByte) && endByte > 0) {
        maxBytes = endByte + 1;
      }
    }
  }
  const startedAt = Date.now();
  const reqTimeoutMs = opts?.timeoutMs || 2e4;
  const controller = new AbortController();
  const hardTimer = setTimeout(() => controller.abort(), reqTimeoutMs);
  let lastHttpStatus = 0;
  let lastReason = "segment_fetch_failed";
  try {
    let res = await streamingFetch(entry.rawUrl, {
      headers,
      timeoutMs: reqTimeoutMs,
      signal: controller.signal
    });
    if (res.status === 403 && !controller.signal.aborted) {
      void res.body?.cancel().catch(() => {
      });
      res = await streamingFetch(entry.rawUrl, {
        headers: buildProviderSegmentHeaders(entry.rawUrl, entry.referer, rangeHeader, true),
        timeoutMs: Math.max(3500, reqTimeoutMs - (Date.now() - startedAt)),
        signal: controller.signal
      });
    }
    lastHttpStatus = res.status;
    if (res.ok || res.status === 206) {
      let buf;
      if (maxBytes > 0 && res.body) {
        const reader = res.body.getReader();
        const chunks = [];
        let total = 0;
        try {
          while (total < maxBytes) {
            const { done, value } = await reader.read();
            if (done || !value) break;
            const piece = Buffer.from(value);
            const remaining = maxBytes - total;
            if (piece.length > remaining) {
              chunks.push(piece.subarray(0, remaining));
              total += remaining;
              break;
            }
            chunks.push(piece);
            total += piece.length;
          }
        } finally {
          void reader.cancel().catch(() => {
          });
          controller.abort();
        }
        buf = Buffer.concat(chunks, total);
      } else {
        const rawBuf = Buffer.from(await res.arrayBuffer());
        buf = !rangeHeader ? await remuxMpegTsBufferToAacIfNeeded(rawBuf) : rawBuf;
      }
      if (buf.length > 0) {
        return {
          status: res.status,
          contentType: res.headers.get("content-type") || "video/mp2t",
          buffer: buf
        };
      }
      lastReason = "empty_segment_body";
    } else {
      lastReason = classifyStreamErrorReason(null, res.status);
      void res.body?.cancel().catch(() => {
      });
    }
  } catch (err) {
    lastReason = classifyStreamErrorReason(err);
  } finally {
    clearTimeout(hardTimer);
  }
  if (opts?.skipCurl || Date.now() - startedAt > reqTimeoutMs - 1500) {
    if (!opts?.skipCurl) {
      const target2 = sanitizeUrlForDiagnosticLog(entry.rawUrl);
      logger.warn(
        {
          host: target2.host,
          path: target2.path,
          httpStatus: lastHttpStatus,
          reason: lastReason,
          elapsedMs: Date.now() - startedAt
        },
        "provider_segment_fetch_failed"
      );
    }
    return null;
  }
  const curlHeaders = {
    "User-Agent": "IPTVSmartersPlayer",
    Accept: "*/*"
  };
  if (rangeHeader) curlHeaders["Range"] = rangeHeader;
  const curlRes = await curlGetBufferWithStatus(entry.rawUrl, curlHeaders, 6).catch(() => ({
    buf: Buffer.alloc(0),
    status: 502
  }));
  if (curlRes.buf.length > 0 && curlRes.status >= 200 && curlRes.status < 400) {
    const cleanBuf = !rangeHeader ? await remuxMpegTsBufferToAacIfNeeded(curlRes.buf) : curlRes.buf;
    return {
      status: curlRes.status,
      contentType: "video/mp2t",
      buffer: cleanBuf
    };
  }
  const target = sanitizeUrlForDiagnosticLog(entry.rawUrl);
  logger.warn(
    {
      host: target.host,
      path: target.path,
      httpStatus: curlRes.status || lastHttpStatus,
      reason: lastReason,
      elapsedMs: Date.now() - startedAt
    },
    "provider_segment_fetch_failed"
  );
  return null;
}

// server/services/channelHealthProbe.ts
function inspectHlsCodecManifest(manifestText) {
  const text = String(manifestText || "");
  const isVodEnded = /#EXT-X-ENDLIST/i.test(text);
  const codecsMatches = Array.from(text.matchAll(/CODECS="([^"]+)"/gi));
  if (codecsMatches.length === 0) {
    return {
      hasCodecAttr: false,
      hasVideo: true,
      hasAudio: true,
      audioOnly: false,
      isVodEnded
    };
  }
  let videoCodec;
  let audioCodec;
  for (const match of codecsMatches) {
    const tokens = match[1].split(",").map((t) => t.trim()).filter(Boolean);
    for (const token of tokens) {
      if (!videoCodec && /^(avc1|hev1|hvc1|vp09|vp9|vp8|av01|mp4v)/i.test(token)) {
        videoCodec = token;
      } else if (!audioCodec && /^(mp4a|ec-3|ac-3|opus|flac|vorbis)/i.test(token)) {
        audioCodec = token;
      }
    }
  }
  const hasVideo = Boolean(videoCodec);
  const hasAudio = Boolean(audioCodec);
  return {
    hasCodecAttr: true,
    hasVideo,
    hasAudio,
    audioOnly: !hasVideo && hasAudio,
    isVodEnded,
    ...videoCodec ? { videoCodec } : {},
    ...audioCodec ? { audioCodec } : {}
  };
}
var DEFAULT_CHROME_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var TDT_DVB_UA2 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36";
var STATUS_RANK = {
  up: 0,
  degraded: 1,
  unknown: 2,
  down: 3
};
var DEGRADED_LATENCY_MS = 2600;
var PROBE_TIMEOUT_MS = 3e3;
var DEFAULT_STALE_MS = 15e4;
function normalizeTrackUrl(sourceUrl) {
  return String(sourceUrl || "").trim().replace(/[?&]profile=(hd|fast)\b/gi, "");
}
function unwrapProxyTargetUrl(sourceUrl) {
  const clean = normalizeTrackUrl(sourceUrl);
  if (clean.startsWith("/api/hls-proxy") || clean.startsWith("/api/dvb-live")) {
    try {
      const inner = new URL(clean, "http://localhost").searchParams.get("url");
      if (inner) return normalizeTrackUrl(inner);
    } catch {
    }
  }
  return clean;
}
function resolveUpstreamReferer(urlStr, explicitReferer) {
  const cleanExplicit = String(explicitReferer || "").trim();
  if (/^https?:\/\//i.test(cleanExplicit)) return cleanExplicit;
  try {
    const u = new URL(urlStr);
    if (/(\.|^)stmify\.com$/i.test(u.hostname)) return "https://stmify.com/";
    if (/(\.|^)footunder\.online$/i.test(u.hostname)) return "https://footunder.online/";
    return `${u.origin}/`;
  } catch {
    return "";
  }
}
async function probeChannelTrack(track, options) {
  const cleanUrl = normalizeTrackUrl(track.sourceUrl);
  const now = Date.now();
  const prevFails = options?.previous?.failCount || 0;
  if (cleanUrl.startsWith("/api/belix/stream/")) {
    const belixReady = options?.belixConnected ?? isAnyBelixConnected();
    return belixReady ? { status: "up", latencyMs: 650, checkedAt: now, failCount: 0 } : { status: "down", statusCode: 503, latencyMs: 0, checkedAt: now, failCount: prevFails + 1 };
  }
  if (/^\/api\/(?:xtream\/stream\/|providers\/(?:stream|live)\/[^/]+\/|stream\b)/i.test(cleanUrl)) {
    const providerCacheWindowMs = options?.previous?.status === "up" ? 9e4 : 45e3;
    if (options?.previous?.checkedAt && now - options.previous.checkedAt < providerCacheWindowMs && typeof options.previous.latencyMs === "number") {
      return { ...options.previous, checkedAt: now };
    }
    const verifyProviderManifestPlayable = async (manifest2, t02, segTimeoutMs) => {
      let mediaManifest = manifest2;
      if (mediaManifest.includes("#EXT-X-STREAM-INF")) {
        const subMatch = mediaManifest.match(/\/api\/providers\/sub\/([a-f0-9]+)\.m3u8/i);
        if (subMatch?.[1]) {
          const subManifest = await Promise.race([
            resolveProviderSubPlaylist(subMatch[1]).catch(() => null),
            new Promise((resolve) => setTimeout(() => resolve(null), Math.min(2500, segTimeoutMs)))
          ]);
          if (subManifest && subManifest.includes("#EXTM3U")) {
            mediaManifest = subManifest;
          } else {
            return {
              status: "down",
              latencyMs: Math.max(1, Date.now() - t02),
              statusCode: 502,
              failureReason: "provider_sub_unreachable",
              failCount: prevFails + 1,
              checkedAt: Date.now()
            };
          }
        }
      }
      if (!/\/api\/dvb-live\//i.test(mediaManifest)) {
        const segMatch = mediaManifest.match(/\/api\/providers\/seg\/([a-f0-9]+)\.[a-z0-9]+/i);
        if (segMatch?.[1]) {
          const seg = await Promise.race([
            fetchProviderOpaqueSegment(segMatch[1], "bytes=0-4095", {
              maxBytes: 4096,
              timeoutMs: segTimeoutMs,
              skipCurl: true
            }).catch(() => null),
            new Promise((resolve) => setTimeout(() => resolve(null), segTimeoutMs + 100))
          ]);
          const validSeg = Boolean(seg && seg.buffer && seg.buffer.length >= 188);
          if (!validSeg) {
            return {
              status: "down",
              latencyMs: Math.max(1, Date.now() - t02),
              statusCode: 502,
              failureReason: "provider_segment_unreachable",
              failCount: prevFails + 1,
              checkedAt: Date.now()
            };
          }
          const headText = seg.buffer.subarray(0, Math.min(64, seg.buffer.length)).toString("utf8").trimStart().toLowerCase();
          if (headText.startsWith("<!doc") || headText.startsWith("<html") || headText.startsWith('{"')) {
            return {
              status: "down",
              latencyMs: Math.max(1, Date.now() - t02),
              statusCode: 502,
              failureReason: "provider_segment_html_error",
              failCount: prevFails + 1,
              checkedAt: Date.now()
            };
          }
        }
      }
      const latencyMs = Math.max(1, Date.now() - t02);
      return {
        status: latencyMs <= DEGRADED_LATENCY_MS ? "up" : "degraded",
        latencyMs,
        statusCode: 200,
        failCount: 0,
        checkedAt: Date.now()
      };
    };
    const provMatch = cleanUrl.match(/^\/api\/providers\/(?:stream|live)\/([^/]+)\/(?:live\/)?([^.?/]+)/i);
    if (provMatch) {
      const targetProviderId = decodeURIComponent(provMatch[1]);
      if (!options?.fetchImpl && isProviderViewerActive(targetProviderId)) {
        return options?.previous ? { ...options.previous, checkedAt: now } : { status: "unknown", checkedAt: now, failCount: prevFails };
      }
      const t02 = Date.now();
      const probeBudget2 = options?.timeoutMs ?? 3600;
      const manifest2 = await Promise.race([
        resolveProviderLiveManifest(targetProviderId, decodeURIComponent(provMatch[2]), "", {
          allowDvbTranscode: false,
          maxBudgetMs: probeBudget2
        }),
        new Promise((resolve) => setTimeout(() => resolve(null), probeBudget2 + 150))
      ]).catch(() => null);
      if (manifest2 && manifest2.includes("#EXTM3U")) {
        if (options?.fetchImpl) {
          const latencyMs = Math.max(1, Date.now() - t02);
          return {
            status: latencyMs <= DEGRADED_LATENCY_MS ? "up" : "degraded",
            latencyMs,
            statusCode: 200,
            failCount: 0,
            checkedAt: Date.now()
          };
        }
        return verifyProviderManifestPlayable(manifest2, t02, 2800);
      }
      return {
        status: "down",
        latencyMs: Math.max(1, Date.now() - t02),
        statusCode: 503,
        failureReason: "provider_manifest_unavailable",
        failCount: prevFails + 1,
        checkedAt: Date.now()
      };
    }
    let streamId = "";
    let providerId = "primary";
    try {
      const parsed = new URL(cleanUrl, "http://localhost");
      const mediaType = (parsed.searchParams.get("type") || "live").toLowerCase();
      if (mediaType !== "live") {
        return { status: "unknown", checkedAt: now, failCount: prevFails };
      }
      if (cleanUrl.startsWith("/api/xtream/stream/")) {
        streamId = parsed.pathname.split("/").pop()?.replace(/\.m3u8$/i, "") || "";
      } else {
        streamId = (parsed.searchParams.get("id") || "").replace(/\.m3u8$/i, "").trim();
      }
      providerId = parsed.searchParams.get("provider") || "primary";
    } catch {
      streamId = "";
    }
    if (!streamId) {
      return { status: "unknown", checkedAt: now, failCount: prevFails };
    }
    const t0 = Date.now();
    const probeBudget = options?.timeoutMs ?? 3400;
    const manifest = await Promise.race([
      resolveProviderLiveManifest(providerId, streamId, "", {
        allowDvbTranscode: false,
        maxBudgetMs: probeBudget
      }),
      new Promise((resolve) => setTimeout(() => resolve(null), probeBudget + 150))
    ]).catch(() => null);
    if (manifest && manifest.includes("#EXTM3U")) {
      if (options?.fetchImpl) {
        const latencyMs = Math.max(1, Date.now() - t0);
        return {
          status: latencyMs <= DEGRADED_LATENCY_MS ? "up" : "degraded",
          latencyMs,
          statusCode: 200,
          failCount: 0,
          checkedAt: Date.now()
        };
      }
      return verifyProviderManifestPlayable(manifest, t0, 2800);
    }
    return {
      status: "down",
      latencyMs: Math.max(1, Date.now() - t0),
      statusCode: 503,
      failureReason: "provider_manifest_unavailable",
      failCount: prevFails + 1,
      checkedAt: Date.now()
    };
  }
  const effectiveTargetUrl = unwrapProxyTargetUrl(cleanUrl);
  if (effectiveTargetUrl.includes("90.163.85.113:8093") && isDvbUpstreamCoolingDown(effectiveTargetUrl)) {
    return { status: "down", statusCode: 502, latencyMs: 0, checkedAt: now, failCount: prevFails + 1 };
  }
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
    return { status: "unknown", checkedAt: now, failCount: prevFails };
  }
  const isProbableResolver = track.resolverType === "tdt_hls" || track.resolverType === "direct_hls" || track.resolverType === "sports_channel" || track.resolverType === "web_embed" || /\.m3u8(\?|$)/i.test(cleanUrl);
  if (!isProbableResolver) {
    return { status: "unknown", checkedAt: now, failCount: prevFails };
  }
  const isHlsManifest = track.resolverType === "tdt_hls" || track.resolverType === "direct_hls" || /\.m3u8(\?|$)/i.test(cleanUrl);
  const isDvbHeadend = effectiveTargetUrl.includes("90.163.85.113:8093");
  if (isDvbHeadend && process.env.DISABLE_DVB_PROBE === "1" && !options?.fetchImpl) {
    return { status: "down", latencyMs: 0, checkedAt: now, failCount: prevFails + 1 };
  }
  const timeoutMs = options?.timeoutMs ?? (isDvbHeadend ? 4500 : PROBE_TIMEOUT_MS);
  const fetchFn = options?.fetchImpl ?? ((input, init) => streamingFetch(String(input), { ...init, timeoutMs }));
  const isCnStream = cleanUrl.includes("38.75.136.137") || cleanUrl.includes("63.141.230.178") || cleanUrl.includes("120.76.248.139") || cleanUrl.includes("153.0.171.163") || cleanUrl.includes("223.112.114.228") || cleanUrl.includes("gmxw.7766.org") || cleanUrl.includes("epg.pw/stream/");
  const referer = resolveUpstreamReferer(cleanUrl, track.referer);
  const headers = {
    "User-Agent": isDvbHeadend ? TDT_DVB_UA2 : isCnStream ? "okhttp/4.12.0" : DEFAULT_CHROME_UA,
    Accept: "*/*"
  };
  if (referer) {
    headers["Referer"] = referer;
    try {
      headers["Origin"] = new URL(referer).origin;
    } catch {
    }
  }
  let probeHostBucket = "";
  if (!options?.fetchImpl) {
    try {
      probeHostBucket = `probe:${new URL(cleanUrl).hostname.toLowerCase()}`;
    } catch {
      probeHostBucket = "";
    }
    if (probeHostBucket && isProviderCircuitOpen(probeHostBucket)) {
      return {
        status: "down",
        statusCode: 503,
        latencyMs: 0,
        checkedAt: now,
        failCount: prevFails + 1
      };
    }
  }
  const startedAt = Date.now();
  try {
    const res = await fetchFn(cleanUrl, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(timeoutMs)
    });
    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (probeHostBucket) {
      recordProviderOutcome(probeHostBucket, res.ok || res.status === 416, latencyMs, res.ok ? void 0 : `http_${res.status}`);
    }
    if (isHlsManifest) {
      if (!res.ok) {
        return {
          status: "down",
          latencyMs,
          statusCode: res.status,
          failureReason: classifyStreamErrorReason(null, res.status),
          failCount: prevFails + 1,
          checkedAt: Date.now()
        };
      }
      const bodyText = await res.text();
      const validManifest = bodyText.includes("#EXTM3U") && !/nosignal/i.test(bodyText);
      if (!validManifest) {
        return {
          status: "down",
          latencyMs,
          statusCode: res.status,
          failureReason: /nosignal/i.test(bodyText) ? "nosignal_placeholder" : "invalid_manifest_html",
          failCount: prevFails + 1,
          checkedAt: Date.now()
        };
      }
      const codecInfo = inspectHlsCodecManifest(bodyText);
      let effectiveStatus = latencyMs <= DEGRADED_LATENCY_MS ? "up" : "degraded";
      if (codecInfo.audioOnly) {
        effectiveStatus = "degraded";
      }
      if (!options?.fetchImpl && !isDvbHeadend) {
        try {
          let mediaText = bodyText;
          let mediaBase = cleanUrl;
          if (mediaText.includes("#EXT-X-STREAM-INF")) {
            const subLines = mediaText.split(/\r?\n/);
            let nextIsVar = false;
            let pickedVar = "";
            for (const sl of subLines) {
              const st = sl.trim();
              if (!st) continue;
              if (st.startsWith("#EXT-X-STREAM-INF")) {
                nextIsVar = true;
              } else if (nextIsVar && !st.startsWith("#")) {
                nextIsVar = false;
                try {
                  const candidate = new URL(st, mediaBase).href;
                  const vRes = await fetchFn(candidate, {
                    method: "GET",
                    headers,
                    signal: AbortSignal.timeout(timeoutMs)
                  });
                  if (vRes.ok) {
                    const vTxt = await vRes.text();
                    if (vTxt.includes("#EXTM3U") && !/nosignal/i.test(vTxt)) {
                      mediaText = vTxt;
                      mediaBase = candidate;
                      pickedVar = candidate;
                      break;
                    }
                  } else {
                    await vRes.body?.cancel?.().catch(() => {
                    });
                  }
                } catch {
                }
              }
            }
            if (!pickedVar) {
              return {
                status: "down",
                latencyMs,
                statusCode: 404,
                failCount: prevFails + 1,
                checkedAt: Date.now()
              };
            }
          }
          if (!mediaText.includes("#EXT-X-STREAM-INF")) {
            const mLines = mediaText.split(/\r?\n/);
            let segUrl = "";
            for (let i = mLines.length - 1; i >= 0; i--) {
              const tr = mLines[i].trim();
              if (!tr || tr.startsWith("#")) continue;
              try {
                segUrl = new URL(tr, mediaBase).href;
                break;
              } catch {
              }
            }
            if (segUrl) {
              const segRes = await fetchFn(segUrl, {
                method: "GET",
                headers: { ...headers, Range: "bytes=0-4095" },
                signal: AbortSignal.timeout(timeoutMs)
              });
              const segStatus = segRes.status;
              await segRes.body?.cancel?.().catch(() => {
              });
              if (!segRes.ok && segStatus !== 416) {
                return {
                  status: "down",
                  latencyMs,
                  statusCode: segStatus,
                  failureReason: `seg_${classifyStreamErrorReason(null, segStatus)}`,
                  failCount: prevFails + 1,
                  checkedAt: Date.now()
                };
              }
            } else if (!codecInfo.isVodEnded) {
              return {
                status: "degraded",
                latencyMs,
                statusCode: res.status,
                failureReason: "empty_playlist",
                failCount: prevFails + 1,
                checkedAt: Date.now()
              };
            }
          }
        } catch (segErr) {
          return {
            status: "down",
            latencyMs,
            failureReason: `seg_${classifyStreamErrorReason(segErr)}`,
            failCount: prevFails + 1,
            checkedAt: Date.now()
          };
        }
      }
      return {
        status: effectiveStatus,
        latencyMs,
        statusCode: res.status,
        failCount: 0,
        checkedAt: Date.now(),
        hasVideo: codecInfo.hasVideo,
        audioOnly: codecInfo.audioOnly,
        ...codecInfo.videoCodec ? { videoCodec: codecInfo.videoCodec } : {},
        ...codecInfo.audioCodec ? { audioCodec: codecInfo.audioCodec } : {}
      };
    }
    try {
      await res.body?.cancel?.();
    } catch {
    }
    if (res.status >= 400 || res.status === 0) {
      return {
        status: "down",
        latencyMs,
        statusCode: res.status,
        failureReason: classifyStreamErrorReason(null, res.status),
        failCount: prevFails + 1,
        checkedAt: Date.now()
      };
    }
    return {
      status: latencyMs <= DEGRADED_LATENCY_MS ? "up" : "degraded",
      latencyMs,
      statusCode: res.status,
      failCount: 0,
      checkedAt: Date.now()
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const reason = classifyStreamErrorReason(err);
    if (probeHostBucket) {
      recordProviderOutcome(probeHostBucket, false, latencyMs, reason);
    }
    return {
      status: "down",
      latencyMs,
      failureReason: reason,
      failCount: prevFails + 1,
      checkedAt: Date.now()
    };
  }
}

// server/services/channelHealthMonitor.ts
var CHANNEL_HEALTH_SNAPSHOT_REL_PATH = "channel-health.json";
var HEALTH_HYDRATE_MAX_AGE_MS = 20 * 60 * 1e3;
var ChannelHealthMonitor = class {
  trackHealth = /* @__PURE__ */ new Map();
  listeners = /* @__PURE__ */ new Set();
  sweepPromise = null;
  schedulerTimer = null;
  initialTimer = null;
  persistTimer = null;
  lastSweepAt = null;
  lastSweepDurationMs = 0;
  onHealthChange(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  emitHealthChange() {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
      }
    }
  }
  constructor() {
    this.hydrateFromDisk();
  }
  hydrateFromDisk() {
    if (process.env.VITEST) return;
    try {
      const parsed = readJsonFileSync(
        CHANNEL_HEALTH_SNAPSHOT_REL_PATH,
        null
      );
      if (parsed) {
        this.importTrackStatuses(parsed);
      }
    } catch {
    }
    void loadDistributedKey("channel-health:v1").then((remote) => {
      if (remote && this.trackHealth.size === 0) {
        this.importTrackStatuses(remote);
      }
    }).catch(() => {
    });
  }
  importTrackStatuses(statuses) {
    if (!statuses || typeof statuses !== "object") return;
    const now = Date.now();
    for (const [key, info] of Object.entries(statuses)) {
      if (!key || !info || typeof info.status !== "string") continue;
      if (info.checkedAt && now - info.checkedAt > HEALTH_HYDRATE_MAX_AGE_MS) continue;
      this.trackHealth.set(key, info);
    }
  }
  schedulePersist() {
    if (process.env.VITEST || this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      const snapshot = this.getAllTrackStatuses();
      if (Object.keys(snapshot).length === 0) return;
      void writeJsonFileAtomic(CHANNEL_HEALTH_SNAPSHOT_REL_PATH, snapshot).catch(() => {
      });
      void saveDistributedKey("channel-health:v1", snapshot, 1800).catch(() => {
      });
    }, 2e4);
    this.persistTimer.unref?.();
  }
  getTrackHealth(sourceUrl) {
    const key = normalizeTrackUrl(sourceUrl);
    return key ? this.trackHealth.get(key) : void 0;
  }
  setTrackHealth(sourceUrl, info) {
    const key = normalizeTrackUrl(sourceUrl);
    if (key) {
      this.trackHealth.set(key, info);
    }
  }
  clear() {
    this.trackHealth.clear();
    this.lastSweepAt = null;
    this.lastSweepDurationMs = 0;
  }
  recordPlaybackFeedback(sourceUrl, feedback) {
    const key = normalizeTrackUrl(sourceUrl);
    if (!key) return;
    const prev = this.trackHealth.get(key);
    const prevRebuffers = prev?.qoeRebuffers || 0;
    const prevQoeFails = prev?.qoeFailures || 0;
    const qoeFailures = feedback.failed ? prevQoeFails + 1 : Math.max(0, prevQoeFails - 1);
    const qoeRebuffers = prevRebuffers + (feedback.rebufferCount || 0);
    const nextStatus = feedback.failed && qoeFailures >= 2 ? "down" : feedback.failed || feedback.startupMs && feedback.startupMs > DEGRADED_LATENCY_MS || (feedback.rebufferCount || 0) >= 2 ? "degraded" : prev?.status || "up";
    this.trackHealth.set(key, {
      status: nextStatus,
      latencyMs: feedback.startupMs ?? prev?.latencyMs,
      failCount: feedback.failed ? (prev?.failCount || 0) + 1 : 0,
      checkedAt: Date.now(),
      statusCode: prev?.statusCode,
      qoeRebuffers,
      qoeFailures
    });
    this.schedulePersist();
    this.emitHealthChange();
  }
  markLiveFailover(sourceUrl) {
    this.recordPlaybackFeedback(sourceUrl, { failed: true });
  }
  prioritizeTracks(tracks, opts) {
    if (!Array.isArray(tracks) || tracks.length === 0) return [];
    const indexed = tracks.map((track, originalIndex) => {
      const unwrapped = unwrapProxyTargetUrl(track.sourceUrl);
      const rawHealth = this.getTrackHealth(track.sourceUrl) ?? (unwrapped !== track.sourceUrl ? this.getTrackHealth(unwrapped) : void 0) ?? track.health;
      const isCoolingDvb = unwrapped.includes("90.163.85.113:8093") && isDvbUpstreamCoolingDown(unwrapped);
      const health = isCoolingDvb ? {
        status: "down",
        statusCode: 502,
        latencyMs: rawHealth?.latencyMs ?? 0,
        failCount: (rawHealth?.failCount || 0) + 1,
        checkedAt: Date.now()
      } : rawHealth;
      const src = String(track.sourceUrl || "");
      const q = String(track.quality || "").toLowerCase();
      const resolver = String(track.resolverType || "").toLowerCase();
      const cleanLabelForUhd = String(track.label || "").replace(/\b(?:vod\s*4k|dana\s*4k(?:\s*pro)?|shark\s*pro|octopus\s*tv|ultra\s*vip|24tv|sult[\s-]*vo)\b/gi, " ").toLowerCase();
      const isUhdHevc = /90\.163\.85\.113:8093\/stream\/6[4568]\//i.test(unwrapped) || /\b(?:hevc|h\.?265|x265|4k|uhd)\b/i.test(`${q} ${cleanLabelForUhd}`) || /\/live\/ultra-vip\/(?:738727|738728|720483)\b/i.test(unwrapped);
      const isResidentialDvb = unwrapped.includes("90.163.85.113:8093");
      const isProvidersLive = src.startsWith("/api/providers/live/");
      const isBelix = src.startsWith("/api/belix/stream/");
      const isWebEmbed = (resolver === "web_embed" || resolver === "sports_channel") && !/\.m3u8(\?|$)/i.test(unwrapped) && !isProvidersLive && !isBelix;
      const isHttpsCdn = /^https:\/\//i.test(unwrapped) && !isResidentialDvb && !isWebEmbed;
      const qualityTier = isUhdHevc ? 4 : /576p|480p|360p/.test(q) || /azotosolutions\.com/i.test(src) ? 3 : /720p/.test(q) ? 2 : 0;
      const transportPenalty = /interactvty\.pro/i.test(src) ? 1500 : isWebEmbed ? 2500 : 0;
      const penaltyMs = (health?.qoeFailures || 0) * 1500 + (health?.qoeRebuffers || 0) * 250 + transportPenalty;
      const effectiveLatency = Math.max(
        1,
        (health?.latencyMs ?? (health?.status === "unknown" ? 1200 : 800)) + penaltyMs
      );
      const status = health?.status ?? "unknown";
      const isNativePrimary = isBelix || isHttpsCdn || isResidentialDvb;
      const effectiveStatusRank = status === "unknown" && isNativePrimary ? STATUS_RANK.up : STATUS_RANK[status];
      return {
        track: health ? { ...track, health } : { ...track },
        originalIndex,
        isUhdHevc,
        isResidentialDvb,
        isHttpsCdn,
        isWebEmbed,
        isBelix,
        isProvidersLive,
        status,
        effectiveStatusRank,
        qualityTier,
        latencyBucket: Math.floor(effectiveLatency / 750)
      };
    });
    const filtered = opts?.discardDownTracks ? indexed.filter((entry) => entry.status !== "down") : indexed;
    filtered.sort((a, b) => {
      if (a.status !== "down" && b.status !== "down" && a.isUhdHevc !== b.isUhdHevc) {
        return a.isUhdHevc ? 1 : -1;
      }
      if (a.status !== "down" && b.status !== "down" && a.isWebEmbed !== b.isWebEmbed) {
        return a.isWebEmbed ? 1 : -1;
      }
      const rankDiff = a.effectiveStatusRank - b.effectiveStatusRank;
      if (rankDiff !== 0) return rankDiff;
      if (a.isBelix && b.isBelix && a.status === b.status) {
        return a.originalIndex - b.originalIndex;
      }
      if (a.effectiveStatusRank === 0 && b.effectiveStatusRank === 0) {
        if (a.isHttpsCdn !== b.isHttpsCdn) {
          return a.isHttpsCdn ? -1 : 1;
        }
        if (a.isProvidersLive !== b.isProvidersLive) {
          return a.isProvidersLive ? 1 : -1;
        }
        if (a.isBelix !== b.isBelix) {
          return a.isBelix ? -1 : 1;
        }
        if (a.isResidentialDvb !== b.isResidentialDvb) {
          return a.isResidentialDvb ? -1 : 1;
        }
      }
      if (a.status !== "unknown") {
        if (a.qualityTier !== b.qualityTier) return a.qualityTier - b.qualityTier;
        if (a.latencyBucket !== b.latencyBucket) return a.latencyBucket - b.latencyBucket;
      }
      return a.originalIndex - b.originalIndex;
    });
    return filtered.map((entry) => entry.track);
  }
  prioritizeChannels(channels) {
    if (!Array.isArray(channels)) return [];
    return channels.map((ch) => {
      const sortedTracks = this.prioritizeTracks(ch.channels || []);
      let bestStatus = "unknown";
      let upCount = 0;
      let bestLatencyMs;
      for (const tr of sortedTracks) {
        const st = tr.health?.status ?? "unknown";
        if (st === "up") upCount += 1;
        if (STATUS_RANK[st] < STATUS_RANK[bestStatus]) {
          bestStatus = st;
        }
        if (typeof tr.health?.latencyMs === "number" && (st === "up" || st === "degraded") && (bestLatencyMs === void 0 || tr.health.latencyMs < bestLatencyMs)) {
          bestLatencyMs = tr.health.latencyMs;
        }
      }
      return {
        ...ch,
        channels: sortedTracks,
        healthSummary: {
          bestStatus,
          upCount,
          totalCount: sortedTracks.length,
          ...bestLatencyMs !== void 0 ? { bestLatencyMs } : {}
        }
      };
    });
  }
  async runSweep(channels, options) {
    if (this.sweepPromise) {
      return this.sweepPromise;
    }
    const execute = async () => {
      const startedAt = Date.now();
      const staleMs = options?.staleMs ?? DEFAULT_STALE_MS;
      const concurrency = Math.max(1, Math.min(16, options?.concurrency ?? 8));
      const uniqueTracks = /* @__PURE__ */ new Map();
      for (const ch of channels) {
        for (const tr of ch.channels || []) {
          const key = normalizeTrackUrl(tr.sourceUrl);
          if (!key || uniqueTracks.has(key)) continue;
          if (!options?.force) {
            const existing = this.trackHealth.get(key);
            if (existing?.checkedAt && Date.now() - existing.checkedAt < staleMs) {
              continue;
            }
          }
          uniqueTracks.set(key, tr);
        }
      }
      const normalQueue = [];
      const dvbQueue = [];
      const providerQueues = /* @__PURE__ */ new Map();
      for (const entry of uniqueTracks.entries()) {
        const provMatch = entry[0].match(/^\/api\/providers\/(?:stream|live)\/([^/]+)\//i);
        if (provMatch) {
          const provId = decodeURIComponent(provMatch[1]).toLowerCase();
          let q = providerQueues.get(provId);
          if (!q) {
            q = [];
            providerQueues.set(provId, q);
          }
          if (q.length < 6 || Boolean(options?.fetchImpl)) {
            q.push(entry);
          }
        } else if (entry[0].includes("90.163.85.113:8093")) {
          if (process.env.DISABLE_DVB_PROBE !== "1" || Boolean(options?.fetchImpl)) {
            dvbQueue.push(entry);
          }
        } else {
          normalQueue.push(entry);
        }
      }
      let cursor = 0;
      const worker = async () => {
        while (cursor < normalQueue.length) {
          const currentIndex = cursor++;
          const [key, track] = normalQueue[currentIndex];
          const previous = this.trackHealth.get(key);
          const result = await probeChannelTrack(track, {
            timeoutMs: options?.timeoutMs,
            fetchImpl: options?.fetchImpl,
            previous
          });
          this.trackHealth.set(key, result);
        }
      };
      const dvbWorker = async () => {
        for (const [key, track] of dvbQueue) {
          const previous = this.trackHealth.get(key);
          const result = await probeChannelTrack(track, {
            timeoutMs: options?.timeoutMs,
            fetchImpl: options?.fetchImpl,
            previous
          });
          this.trackHealth.set(key, result);
        }
      };
      const providerWorker = async (queue) => {
        for (let i = 0; i < queue.length; i++) {
          const [key, track] = queue[i];
          const previous = this.trackHealth.get(key);
          const result = await probeChannelTrack(track, {
            timeoutMs: options?.timeoutMs ?? 4200,
            fetchImpl: options?.fetchImpl,
            previous
          });
          this.trackHealth.set(key, result);
          if (!options?.fetchImpl && i + 1 < queue.length) {
            await new Promise((r) => setTimeout(r, 180));
          }
        }
      };
      const tasks = [];
      const workerCount = Math.min(concurrency, normalQueue.length);
      for (let i = 0; i < workerCount; i++) {
        tasks.push(worker());
      }
      if (dvbQueue.length > 0) {
        tasks.push(dvbWorker());
      }
      for (const queue of providerQueues.values()) {
        if (queue.length > 0) {
          tasks.push(providerWorker(queue));
        }
      }
      if (tasks.length > 0) {
        await Promise.all(tasks);
      }
      let totalProviderProbed = 0;
      for (const queue of providerQueues.values()) {
        totalProviderProbed += queue.length;
      }
      this.lastSweepAt = Date.now();
      this.lastSweepDurationMs = this.lastSweepAt - startedAt;
      this.schedulePersist();
      this.emitHealthChange();
      const summary = this.getSummary();
      const failureBreakdown = {};
      for (const info of this.trackHealth.values()) {
        if (info.status === "down" || info.status === "degraded") {
          const reasonKey = info.failureReason || (info.statusCode ? `http_${info.statusCode}` : info.status === "degraded" ? "high_latency" : "unknown");
          failureBreakdown[reasonKey] = (failureBreakdown[reasonKey] || 0) + 1;
        }
      }
      logger.info(
        {
          probed: normalQueue.length + dvbQueue.length + totalProviderProbed,
          durationMs: this.lastSweepDurationMs,
          counts: summary.counts,
          failureBreakdown
        },
        "channel_health_sweep_complete"
      );
    };
    this.sweepPromise = execute().finally(() => {
      this.sweepPromise = null;
    });
    return this.sweepPromise;
  }
  getSummary() {
    const counts = {
      up: 0,
      degraded: 0,
      down: 0,
      unknown: 0
    };
    for (const info of this.trackHealth.values()) {
      counts[info.status] = (counts[info.status] || 0) + 1;
    }
    return {
      isSweeping: Boolean(this.sweepPromise),
      lastSweepAt: this.lastSweepAt,
      lastSweepDurationMs: this.lastSweepDurationMs,
      totalTracked: this.trackHealth.size,
      counts
    };
  }
  getAllTrackStatuses() {
    const out = {};
    for (const [k, v] of this.trackHealth.entries()) {
      out[k] = v;
    }
    return out;
  }
  startScheduler(getChannels, intervalMs = 3 * 60 * 1e3, initialDelayMs = 8e3) {
    this.stopScheduler();
    const triggerSweep = async () => {
      try {
        const list = await getChannels();
        if (Array.isArray(list) && list.length > 0) {
          await this.runSweep(list);
        }
      } catch (err) {
        logger.warn({ err }, "channel_health_sweep_failed");
      }
    };
    this.initialTimer = setTimeout(() => {
      triggerSweep();
    }, initialDelayMs);
    this.initialTimer.unref?.();
    this.schedulerTimer = setInterval(() => {
      triggerSweep();
    }, intervalMs);
    this.schedulerTimer.unref?.();
  }
  async prewarmFlagshipSignals(channels, limit = 36, options) {
    if (!Array.isArray(channels) || channels.length === 0) return;
    const subset = channels.slice(0, Math.max(1, limit)).map((ch) => ({
      ...ch,
      channels: (ch.channels || []).filter(
        (tr) => !String(tr.sourceUrl || "").includes("90.163.85.113:8093")
      )
    }));
    await this.runSweep(subset, {
      concurrency: 8,
      timeoutMs: 3e3,
      force: options?.force,
      fetchImpl: options?.fetchImpl
    });
  }
  stopScheduler() {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }
};
var channelHealthMonitor = new ChannelHealthMonitor();

// server/routes/sports.ts
init_footballGoalPushService();

// server/services/famelackIptvService.ts
init_logger();
var SYNC_TTL_MS = 45 * 60 * 1e3;

// server/extractors/chineseSports.ts
function getChineseFootballMultiplexCard() {
  return {
    id: "mux-china-football",
    title: "\u4E2D\u56FD\u4F53\u80B2\u76F4\u64AD \xB7 \u6B27\u51A0 \xB7 \u897F\u7532 \xB7 \u82F1\u8D85 (CCTV-5 / \u98CE\u4E91\u8DB3\u7403 / \u5E7F\u4E1C\u4F53\u80B2 / BTV\u4F53\u80B2)",
    competition: "Champions \xB7 LaLiga \xB7 Premier League (\u4E2D\u6587)",
    sport: "soccer",
    time: "\u76F4\u64AD \xB7 \u4E2D\u6587",
    isLive: true,
    is247Channel: true,
    channels: [
      {
        id: "ch-cn-cctv5",
        label: "CCTV-5 \u4F53\u80B2 HD (\u4E2D\u6587)",
        lang: "ZH",
        quality: "1080p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqbv/cctv5hd.m3u8?auth=test20251009",
        resolverType: "tdt_hls"
      },
      {
        id: "ch-cn-fyzq",
        label: "CCTV \u98CE\u4E91\u8DB3\u7403 1080p (\u6B27\u51A0/\u897F\u7532/\u82F1\u8D85)",
        lang: "ZH",
        quality: "1080p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqpub/fyzq.m3u8?auth=testpub",
        resolverType: "tdt_hls"
      },
      {
        id: "ch-cn-gdty",
        label: "\u5E7F\u4E1C\u4F53\u80B2 HD (\u82F1\u8D85/\u897F\u7532 \u7CA4/\u4E2D\u6587)",
        lang: "ZH",
        quality: "720p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqpub/gdty.m3u8?auth=testpub",
        resolverType: "tdt_hls"
      },
      {
        id: "ch-cn-btv6",
        label: "\u5317\u4EAC\u4F53\u80B2 BTV-6 HD (\u82F1\u8D85/\u6B27\u51A0 \u4E2D\u6587)",
        lang: "ZH",
        quality: "720p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqpub/btv6.m3u8?auth=testpub",
        resolverType: "tdt_hls"
      },
      {
        id: "ch-cn-cctv5p",
        label: "CCTV-5+ \u4F53\u80B2\u8D5B\u4E8B (\u4E2D\u6587)",
        lang: "ZH",
        quality: "720p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqbv/cctv5p.m3u8?auth=test20251009",
        resolverType: "tdt_hls"
      },
      {
        id: "ch-cn-tjty",
        label: "\u5929\u6D25\u4F53\u80B2 HD (\u4E2D\u6587)",
        lang: "ZH",
        quality: "720p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqpub/tjtv5.m3u8?auth=testpub",
        resolverType: "tdt_hls"
      }
    ]
  };
}

// server/routes/sportsHelpers/sportsChannels247.ts
function getPermanent247SportsMatches() {
  return [
    {
      id: "mux-laliga",
      title: "LaLiga EA Sports & Hypermotion \xB7 DAZN + Movistar 24/7",
      competition: "F\xFAtbol Espa\xF1ol en Directo",
      sport: "soccer",
      time: "EN DIRECTO",
      isLive: true,
      is247Channel: true,
      channels: [
        {
          id: "ch-mlaliga-sharkpro",
          label: "M+ LaLiga FHD \xB7 Shark Pro (Belix)",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/shark-pro/729724.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-mlaliga-sultvo",
          label: "M+ LaLiga FHD \xB7 Sult-Vo",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/sult-vo/397519.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-mlaliga-vod4k",
          label: "M+ LaLiga FHD \xB7 VOD 4K",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/vod-4k/397519.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-laliga-octopus",
          label: "DAZN LaLiga FHD \xB7 Octopus TV",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/octopus-tv/742789.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-laliga-sultvo",
          label: "DAZN LaLiga FHD \xB7 Sult-Vo",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/sult-vo/397509.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-laliga-vod4k",
          label: "DAZN LaLiga FHD \xB7 VOD 4K",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/vod-4k/397509.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-mlaliga-ultravip",
          label: "M+ LaLiga FHD \xB7 Ultra VIP (Respaldo)",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/ultra-vip/646455.m3u8",
          resolverType: "tdt_hls"
        }
      ]
    },
    {
      id: "mux-f1-motor",
      title: "DAZN F1, DSports Motor & Motorsport \xB7 Circuito 24/7",
      competition: "F\xF3rmula 1 \xB7 MotoGP \xB7 Automovilismo",
      sport: "motor",
      time: "EN DIRECTO",
      isLive: true,
      is247Channel: true,
      channels: [
        {
          id: "ch-f1-octopus",
          label: "DAZN 1 Motor FHD \xB7 Octopus TV",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/octopus-tv/742789.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-f1-sharkpro",
          label: "DAZN 1 Motor FHD \xB7 Shark Pro (Belix)",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/shark-pro/742789.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-f1-sultvo",
          label: "DAZN 1 Motor FHD \xB7 Sult-Vo",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/sult-vo/397509.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-f1-vod4k",
          label: "DAZN 1 Motor FHD \xB7 VOD 4K",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/vod-4k/397509.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-f1-rb",
          label: "Red Bull TV Motor 1080p",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "https://rbmn-live.akamaized.net/hls/live/590964/BoRB-AT/master.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-f1-1",
          label: "DAZN F1 FHD \xB7 Ultra VIP (Respaldo)",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/ultra-vip/646477.m3u8",
          resolverType: "tdt_hls"
        }
      ]
    },
    {
      id: "mux-champions",
      title: "Champions, Libertadores & Internacional \xB7 beIN \xB7 ESPN \xB7 DSports \xB7 TNT",
      competition: "UEFA Champions \xB7 Libertadores \xB7 Ligas",
      sport: "soccer",
      time: "EN DIRECTO",
      isLive: true,
      is247Channel: true,
      channels: [
        {
          id: "ch-ucl-vod4k",
          label: "M+ Liga de Campeones HD \xB7 VOD 4K",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/vod-4k/397489.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-ucl-sultvo",
          label: "M+ Liga de Campeones HD \xB7 Sult-Vo",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/sult-vo/397489.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-ucl-octopus",
          label: "DAZN 1 Champions FHD \xB7 Octopus TV",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/octopus-tv/742789.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-ucl-sharkpro",
          label: "DAZN 1 Champions FHD \xB7 Shark Pro (Belix)",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/shark-pro/742789.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-bein-es",
          label: "beIN SPORTS \xD1 1080p",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "https://dc1644a9jazgj.cloudfront.net/beIN_Sports_Xtra_Espanol.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-ucl-1",
          label: "M+ Liga de Campeones FHD \xB7 Ultra VIP (Respaldo)",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/ultra-vip/692711.m3u8",
          resolverType: "tdt_hls"
        }
      ]
    },
    {
      id: "mux-nba-tennis",
      title: "Baloncesto, Tenis & Combate \xB7 Movistar Deportes \xB7 Eurosport \xB7 Teledeporte",
      competition: "NBA \xB7 ACB \xB7 ATP/WTA \xB7 Boxeo/UFC",
      sport: "basketball",
      time: "EN DIRECTO",
      isLive: true,
      is247Channel: true,
      channels: [
        {
          id: "ch-mdep-vod4k",
          label: "Movistar Deportes FHD \xB7 VOD 4K",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/vod-4k/397522.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-mdep-sultvo",
          label: "Movistar Deportes FHD \xB7 Sult-Vo",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/sult-vo/397522.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-nba-tdp",
          label: "Teledeporte RTVE 1080p",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "https://rtvelivestream.rtve.es/rtvesec/tdp/tdp_main.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-mdep-1",
          label: "Movistar Deportes FHD \xB7 Ultra VIP (Respaldo)",
          lang: "ES",
          quality: "1080p",
          sourceUrl: "/api/providers/live/ultra-vip/646433.m3u8",
          resolverType: "tdt_hls"
        }
      ]
    },
    {
      id: "mux-uk-sports",
      title: "Eurosport UK \xB7 MUTV \xB7 talkSPORT \xB7 FIFA+ (English 24/7)",
      competition: "F\xFAtbol Brit\xE1nico \xB7 Premier League \xB7 Tennis \xB7 Motor",
      sport: "soccer",
      time: "EN VIVO",
      isLive: true,
      is247Channel: true,
      channels: [
        {
          id: "ch-uk-es1",
          label: "Eurosport 1 Europe Live",
          lang: "EN",
          quality: "720p",
          sourceUrl: "https://r.eu.cdn-redge.media/livehls/oeu/mt/live/eurosport_1/live.livx/playlist.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-uk-mutv",
          label: "MUTV (Manchester Utd UK)",
          lang: "EN",
          quality: "720p",
          sourceUrl: "https://fastly.live.brightcove.com/6374054671112/eu-west-1/6058004203001/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJob3N0IjoiYXplMnp5LmVncmVzcy55ODN1ZWIiLCJhY2NvdW50X2lkIjoiNjA1ODAwNDIwMzAwMSIsImVobiI6ImZhc3RseS5saXZlLmJyaWdodGNvdmUuY29tIiwiaXNzIjoiYmxpdmUtcGxheWJhY2stc291cmNlLWFwaSIsInN1YiI6InBhdGhtYXB0b2tlbiIsImF1ZCI6WyI2MDU4MDA0MjAzMDAxIl0sImp0aSI6IjYzNzQwNTQ2NzExMTIifQ.3FmuTna3DAmY7xlhK5fk6LMrosrtrR5VsU2QOgYO5y4/playlist-hls.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-uk-talk",
          label: "talkSPORT UK 1080p",
          lang: "EN",
          quality: "1080p",
          sourceUrl: "https://af7a8b4e.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/TEctZ2JfdGFsa1NQT1JUX0hMUw/playlist.m3u8",
          resolverType: "tdt_hls"
        }
      ]
    },
    getChineseFootballMultiplexCard(),
    {
      id: "mux-cricket-world",
      title: "Cricket Mundial, Sportzfy & Global Sports \xB7 Willow \xB7 Sony \xB7 Star \xB7 Bahrain",
      competition: "Cricket IPL / T20 \xB7 Global Sports 24/7",
      sport: "other",
      time: "EN VIVO",
      isLive: true,
      is247Channel: true,
      channels: [
        {
          id: "ch-cricket-willow",
          label: "Willow Sports HD (Cricket)",
          lang: "EN",
          quality: "1080p",
          sourceUrl: "https://amg01269-amg01269c1-distrotv-us-5379.playouts.now.amagi.tv/playlist/amg01269-willowtvfast-willowplus-distrotvus/playlist.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-cricket-sony3",
          label: "Sony Sports Ten 3 HD",
          lang: "EN",
          quality: "1080p",
          sourceUrl: "https://r2.amml.in/sony-ten-3-hd/live.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-cricket-star2",
          label: "Star Sports 2 HD",
          lang: "EN",
          quality: "720p",
          sourceUrl: "https://real-vk.proxy.nellaiiptv.com/SDMEDIA/index.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-cricket-dd",
          label: "DD Sports India HD",
          lang: "EN",
          quality: "1080p",
          sourceUrl: "https://d3qs3d2rkhfqrt.cloudfront.net/out/v1/b17adfe543354fdd8d189b110617cddd/index.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-world-sport1-de",
          label: "Sport1 Alemania HD",
          lang: "DE",
          quality: "1080p",
          sourceUrl: "https://r.eu.cdn-redge.media/livehls/oeu/mt/live/sport1/live.livx/playlist.m3u8",
          resolverType: "tdt_hls"
        },
        {
          id: "ch-world-bahrain1",
          label: "Bahrain Sports 1 HD",
          lang: "AR",
          quality: "1080p",
          sourceUrl: "https://www.elahmad.ru/tv/arabic-tv-online.php?id=bahrainsport",
          resolverType: "elahmad_live"
        }
      ]
    }
  ];
}
var SOCCER_BOARD_LEAGUES = [
  { slug: "esp.1", regionName: "Espa\xF1a", leagueName: "LaLiga EA Sports", regionFlagUrl: "https://flagcdn.com/w40/es.png", priority: 1, broadcasterProfile: "laliga" },
  { slug: "uefa.champions", regionName: "Europa", leagueName: "Champions League", regionFlagUrl: "https://flagcdn.com/w40/eu.png", priority: 2, broadcasterProfile: "uefa" },
  { slug: "uefa.nations", regionName: "Europa", leagueName: "Liga de Naciones UEFA", regionFlagUrl: "https://flagcdn.com/w40/eu.png", priority: 3, broadcasterProfile: "spain_nt" },
  { slug: "fifa.world", regionName: "Internacional", leagueName: "Copa Mundial FIFA", regionFlagUrl: "https://flagcdn.com/w40/un.png", priority: 3, broadcasterProfile: "spain_nt" },
  { slug: "fifa.worldq.uefa", regionName: "Europa", leagueName: "Clasificaci\xF3n Mundial UEFA", regionFlagUrl: "https://flagcdn.com/w40/eu.png", priority: 4, broadcasterProfile: "spain_nt" },
  { slug: "uefa.euro", regionName: "Europa", leagueName: "Eurocopa UEFA", regionFlagUrl: "https://flagcdn.com/w40/eu.png", priority: 4, broadcasterProfile: "spain_nt" },
  { slug: "eng.1", regionName: "Inglaterra", leagueName: "Premier League", regionFlagUrl: "https://flagcdn.com/w40/gb-eng.png", priority: 5, broadcasterProfile: "europe" },
  { slug: "esp.copa_del_rey", regionName: "Espa\xF1a", leagueName: "Copa del Rey", regionFlagUrl: "https://flagcdn.com/w40/es.png", priority: 6, broadcasterProfile: "copa_rey" },
  { slug: "fifa.friendly", regionName: "Internacional", leagueName: "Amistosos Internacionales", regionFlagUrl: "https://flagcdn.com/w40/un.png", priority: 7, broadcasterProfile: "spain_nt" },
  { slug: "esp.2", regionName: "Espa\xF1a", leagueName: "LaLiga Hypermotion", regionFlagUrl: "https://flagcdn.com/w40/es.png", priority: 8, broadcasterProfile: "laliga" },
  { slug: "uefa.europa", regionName: "Europa", leagueName: "Europa League", regionFlagUrl: "https://flagcdn.com/w40/eu.png", priority: 9, broadcasterProfile: "uefa" },
  { slug: "uefa.europa.conf", regionName: "Europa", leagueName: "Conference League", regionFlagUrl: "https://flagcdn.com/w40/eu.png", priority: 10, broadcasterProfile: "uefa" },
  { slug: "uefa.wchampions", regionName: "Europa", leagueName: "Champions League Femenina", regionFlagUrl: "https://flagcdn.com/w40/eu.png", priority: 11, broadcasterProfile: "uefa" },
  { slug: "eng.fa", regionName: "Inglaterra", leagueName: "FA Cup", regionFlagUrl: "https://flagcdn.com/w40/gb-eng.png", priority: 12, broadcasterProfile: "europe" },
  { slug: "ita.1", regionName: "Italia", leagueName: "Serie A", regionFlagUrl: "https://flagcdn.com/w40/it.png", priority: 13, broadcasterProfile: "europe" },
  { slug: "ger.1", regionName: "Alemania", leagueName: "Bundesliga", regionFlagUrl: "https://flagcdn.com/w40/de.png", priority: 14, broadcasterProfile: "europe" },
  { slug: "fra.1", regionName: "Francia", leagueName: "Ligue 1", regionFlagUrl: "https://flagcdn.com/w40/fr.png", priority: 15, broadcasterProfile: "europe" },
  { slug: "fra.coupe_de_france", regionName: "Francia", leagueName: "Coupe de France", regionFlagUrl: "https://flagcdn.com/w40/fr.png", priority: 16, broadcasterProfile: "europe" },
  { slug: "por.1", regionName: "Portugal", leagueName: "Primeira Liga", regionFlagUrl: "https://flagcdn.com/w40/pt.png", priority: 17, broadcasterProfile: "europe" },
  { slug: "ned.1", regionName: "Pa\xEDses Bajos", leagueName: "Eredivisie", regionFlagUrl: "https://flagcdn.com/w40/nl.png", priority: 18, broadcasterProfile: "europe" },
  { slug: "fifa.worldq.conmebol", regionName: "Sudam\xE9rica", leagueName: "Eliminatorias CONMEBOL", regionFlagUrl: "https://flagcdn.com/w40/ar.png", priority: 19, broadcasterProfile: "americas" },
  { slug: "fifa.worldq.caf", regionName: "\xC1frica", leagueName: "Clasificaci\xF3n CAF", regionFlagUrl: "https://flagcdn.com/w40/ma.png", priority: 20, broadcasterProfile: "europe" },
  { slug: "conmebol.libertadores", regionName: "Sudam\xE9rica", leagueName: "Copa Libertadores", regionFlagUrl: "https://flagcdn.com/w40/br.png", priority: 21, broadcasterProfile: "americas" },
  { slug: "bra.1", regionName: "Brasil", leagueName: "Brasileirao Serie A", regionFlagUrl: "https://flagcdn.com/w40/br.png", priority: 22, broadcasterProfile: "americas" },
  { slug: "bra.2", regionName: "Brasil", leagueName: "Brasileirao Serie B", regionFlagUrl: "https://flagcdn.com/w40/br.png", priority: 23, broadcasterProfile: "americas" },
  { slug: "arg.1", regionName: "Argentina", leagueName: "Liga Profesional", regionFlagUrl: "https://flagcdn.com/w40/ar.png", priority: 24, broadcasterProfile: "americas" },
  { slug: "col.1", regionName: "Colombia", leagueName: "Liga BetPlay Dimayor", regionFlagUrl: "https://flagcdn.com/w40/co.png", priority: 24, broadcasterProfile: "americas" },
  { slug: "chi.1", regionName: "Chile", leagueName: "Primera Divisi\xF3n", regionFlagUrl: "https://flagcdn.com/w40/cl.png", priority: 25, broadcasterProfile: "americas" },
  { slug: "per.1", regionName: "Per\xFA", leagueName: "Liga 1", regionFlagUrl: "https://flagcdn.com/w40/pe.png", priority: 25, broadcasterProfile: "americas" },
  { slug: "uru.1", regionName: "Uruguay", leagueName: "Primera Divisi\xF3n", regionFlagUrl: "https://flagcdn.com/w40/uy.png", priority: 25, broadcasterProfile: "americas" },
  { slug: "mex.1", regionName: "M\xE9xico", leagueName: "Liga MX", regionFlagUrl: "https://flagcdn.com/w40/mx.png", priority: 25, broadcasterProfile: "americas" },
  { slug: "usa.1", regionName: "EE. UU.", leagueName: "MLS", regionFlagUrl: "https://flagcdn.com/w40/us.png", priority: 26, broadcasterProfile: "americas" }
];

// server/routes/sportsHelpers/sportsAgendaScraper.ts
import crypto10 from "crypto";
function detectSportKind(text) {
  const lower = text.toLowerCase();
  if (/baloncesto|basket|nba|eurocup|euroliga|acb|ncaa/.test(lower)) return "basketball";
  if (/tenis|tennis|atp|wta|roland|wimbledon/.test(lower)) return "tennis";
  if (/f1|formula|fórmula|motogp|motor|nascar|rally|indy/.test(lower)) return "motor";
  if (/\b(nhl|hockey|ice\s*hockey|nfl|american\s*football|mlb|baseball|beisbol|béisbol|ufc|mma|boxing|boxeo|rugby|cricket|golf|padel)\b/.test(lower)) {
    return "other";
  }
  return "soccer";
}
var cachedLiveAgendaFeeds = null;
var inFlightLiveAgendaPromise = null;
var rojaAgendaCooldownUntil = 0;
async function fetchLiveSportsAgendaFeeds() {
  if (cachedLiveAgendaFeeds && Date.now() - cachedLiveAgendaFeeds.ts < 90 * 1e3) {
    return cachedLiveAgendaFeeds;
  }
  if (inFlightLiveAgendaPromise) {
    return inFlightLiveAgendaPromise;
  }
  inFlightLiveAgendaPromise = (async () => {
    const liveGrouped = /* @__PURE__ */ new Map();
    const streamXhdFootball = [];
    await Promise.all([
      (async () => {
        for (const domain of ["https://streamxhd.sbs", "https://streamxhd.st"]) {
          try {
            const evRes = await fetch(`${domain}/eventos.json`, {
              headers: { "User-Agent": CHROME_UA },
              signal: AbortSignal.timeout(4500)
            });
            if (!evRes.ok) continue;
            const evJson = await evRes.json();
            for (const sp of evJson?.sports || []) {
              const sportId = String(sp?.id || "").toLowerCase();
              const sportName = String(sp?.name || "");
              const baseSport = sportId === "football" || sportId === "soccer" ? "soccer" : sportId === "basketball" ? "basketball" : sportId === "tennis" ? "tennis" : sportId === "motorsport" || sportId === "f1" ? "motor" : sportId === "hockey" || sportId === "ice_hockey" || sportId === "nhl" || sportId === "nfl" || sportId === "mlb" || sportId === "baseball" || sportId === "american_football" ? "other" : detectSportKind(sportName);
              for (const lg of sp?.leagues || []) {
                const leagueName = String(lg?.name || "En Directo").trim();
                const detectedLeagueSport = detectSportKind(`${sportName} ${leagueName}`);
                const mappedSport = detectedLeagueSport !== "soccer" ? detectedLeagueSport : baseSport;
                for (const ev of lg?.events || []) {
                  const servers = Array.isArray(ev?.servers) ? ev.servers : [];
                  const validTracks = [];
                  for (const srv of servers) {
                    const srvUrl = String(srv?.url || "").trim();
                    if (!srvUrl.startsWith("http")) continue;
                    if (validTracks.some((t) => t.sourceUrl === srvUrl)) continue;
                    validTracks.push({
                      id: `sxhd-${validTracks.length + 1}`,
                      label: String(srv?.name || `Se\xF1al ${validTracks.length + 1}`).trim(),
                      lang: "LIVE",
                      quality: "1080p",
                      sourceUrl: srvUrl,
                      resolverType: "sports_channel"
                    });
                  }
                  if (validTracks.length === 0) continue;
                  const homeTeam = String(ev?.homeTeam || "").trim();
                  const awayTeam = String(ev?.awayTeam || "").trim();
                  const matchTitle = homeTeam && awayTeam ? `${homeTeam} vs ${awayTeam}` : String(ev?.title || "Evento en Vivo").trim();
                  const rawTime = String(ev?.time || "").trim();
                  const parsedKickoffMs = rawTime ? Date.parse(rawTime) : NaN;
                  const hasValidKickoffMs = Number.isFinite(parsedKickoffMs) && parsedKickoffMs > 0;
                  const kickoffMs = hasValidKickoffMs ? parsedKickoffMs : void 0;
                  const kickoffIso = hasValidKickoffMs ? new Date(parsedKickoffMs).toISOString() : void 0;
                  const timeMatch = rawTime.match(/T(\d{2}:\d{2})/) || rawTime.match(/(\d{1,2}:\d{2})/);
                  const timeStr = timeMatch ? timeMatch[1] : "EN VIVO";
                  const nowMs = Date.now();
                  const isWindowLive = !hasValidKickoffMs || nowMs >= parsedKickoffMs - 15 * 60 * 1e3 && nowMs <= parsedKickoffMs + 130 * 60 * 1e3;
                  const key = `sxhd-${leagueName}-${timeStr}-${matchTitle}`;
                  liveGrouped.set(key, {
                    id: `live-${crypto10.createHash("sha1").update(key).digest("base64url").slice(0, 16)}`,
                    title: matchTitle,
                    homeTeam,
                    awayTeam,
                    competition: leagueName,
                    sport: mappedSport,
                    time: timeStr,
                    kickoffMs,
                    kickoffIso,
                    isLive: isWindowLive,
                    is247Channel: false,
                    channels: validTracks
                  });
                  if (mappedSport === "soccer" && homeTeam && awayTeam) {
                    streamXhdFootball.push({
                      homeTeam,
                      awayTeam,
                      homeLogo: String(ev?.homeLogo || "").trim() || void 0,
                      awayLogo: String(ev?.awayLogo || "").trim() || void 0,
                      leagueName,
                      code: String(ev?.code || "").trim(),
                      rawTime,
                      timeStr,
                      kickoffMs,
                      kickoffIso,
                      channels: validTracks
                    });
                  }
                }
              }
            }
            break;
          } catch {
          }
        }
      })(),
      (async () => {
        if (Date.now() < rojaAgendaCooldownUntil) return;
        let agendaHtml = "";
        for (const mirrorUrl of [
          "https://www.rojadirectv.live/",
          "https://rojadirectv.live/"
        ]) {
          try {
            const resp = await fetch(mirrorUrl, {
              headers: { "User-Agent": CHROME_UA },
              signal: AbortSignal.timeout(5500)
            });
            if (resp.ok) {
              const html = await resp.text();
              if (html && html.includes("btn-canal")) {
                agendaHtml = html;
                break;
              }
            }
          } catch {
          }
        }
        if (!agendaHtml) {
          rojaAgendaCooldownUntil = Date.now() + 5 * 60 * 1e3;
          return;
        }
        const rowRegex = /<tr>\s*<td><span class="t">([^<]+)<\/span><\/td>[\s\S]*?<td align="left">([\s\S]*?)<\/td>\s*<\/tr>/gi;
        for (const rowMatch of agendaHtml.matchAll(rowRegex)) {
          const timeStr = rowMatch[1].trim();
          const cellHtml = rowMatch[2];
          const titleMatch = cellHtml.match(/<b>([^<]+)<\/b>/i);
          const compPrefix = cellHtml.split("<a")[0].replace(/<[^>]+>/g, "").replace(/:\s*$/, "").trim();
          const b64Links = [
            ...cellHtml.matchAll(/\?r=([A-Za-z0-9+/=]+)"[^>]*class="btn-canal"[^>]*>([^<]+)</gi)
          ];
          if (!titleMatch || b64Links.length === 0) continue;
          const matchTitle = titleMatch[1].trim();
          const key = `${timeStr}-${matchTitle}`;
          let kickoffMs = 0;
          let isLiveComputed = true;
          const timeParts = timeStr.match(/^(\d{1,2}):(\d{2})$/);
          if (timeParts) {
            const now = /* @__PURE__ */ new Date();
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(timeParts[1]), Number(timeParts[2]), 0);
            kickoffMs = d.getTime();
            const nowMs = Date.now();
            isLiveComputed = nowMs >= kickoffMs - 15 * 6e4 && nowMs <= kickoffMs + 135 * 6e4;
          }
          if (!liveGrouped.has(key)) {
            liveGrouped.set(key, {
              id: `live-${crypto10.createHash("sha1").update(key).digest("base64url").slice(0, 16)}`,
              title: matchTitle,
              competition: compPrefix || "Agenda en Directo",
              sport: detectSportKind(`${compPrefix} ${matchTitle}`),
              time: timeStr,
              kickoffMs,
              isLive: isLiveComputed,
              is247Channel: false,
              channels: []
            });
          }
          const entry = liveGrouped.get(key);
          for (const link of b64Links) {
            try {
              const decodedChannelUrl = Buffer.from(link[1], "base64").toString("utf8").trim();
              if (!decodedChannelUrl.startsWith("http")) continue;
              if (entry.channels.some((c) => c.sourceUrl === decodedChannelUrl)) continue;
              entry.channels.push({
                id: `live-ch-${entry.channels.length + 1}`,
                label: link[2].trim() || `Se\xF1al ${entry.channels.length + 1}`,
                lang: "LIVE",
                quality: "HD",
                sourceUrl: decodedChannelUrl,
                resolverType: "sports_channel"
              });
            } catch {
            }
          }
        }
      })()
    ]);
    const rojaMatches = Array.from(liveGrouped.values()).filter(
      (ev) => Array.isArray(ev.channels) && ev.channels.length > 0
    );
    cachedLiveAgendaFeeds = {
      rojaMatches: rojaMatches.length > 0 ? rojaMatches : cachedLiveAgendaFeeds?.rojaMatches || [],
      streamXhdFootball: streamXhdFootball.length > 0 ? streamXhdFootball : cachedLiveAgendaFeeds?.streamXhdFootball || [],
      ts: Date.now()
    };
    return cachedLiveAgendaFeeds;
  })().finally(() => {
    inFlightLiveAgendaPromise = null;
  });
  return inFlightLiveAgendaPromise;
}

// server/services/epgService.ts
init_logger();
import https2 from "https";
import zlib3 from "zlib";
var EPG_CHANNEL_MAPPING = {
  "tdt-la1": { xmltv: ["La 1 HD", "La 1"], tdtJson: ["La1.TV"] },
  "tdt-la2": { xmltv: ["La 2", "La 2 HD"], tdtJson: ["La2.TV"] },
  "tdt-antena3": { xmltv: ["Antena 3 HD", "Antena 3"], tdtJson: ["Antena3.TV"] },
  "tdt-cuatro": { xmltv: ["Cuatro HD", "Cuatro"], tdtJson: ["Cuatro.TV"] },
  "tdt-telecinco": { xmltv: ["Telecinco HD", "Telecinco"], tdtJson: ["Telecinco.TV"] },
  "tdt-lasexta": { xmltv: ["La Sexta HD", "La Sexta"], tdtJson: ["LaSexta.TV"] },
  "mplus-canal": { xmltv: ["Movistar Plus HD", "M+ Cero"], tdtJson: [] },
  "mplus-vamos": { xmltv: ["M+ Vamos HD"], tdtJson: [] },
  "mplus-vamos2": { xmltv: ["M+ Vamos 2"], tdtJson: [] },
  "mplus-laliga": { xmltv: ["M+ LaLiga HD", "M+ LaLiga HDR"], tdtJson: [] },
  "mplus-laliga2": { xmltv: ["M+ LaLiga 2 HD", "M+ LaLiga 2"], tdtJson: [] },
  "mplus-hypermotion": { xmltv: ["LaLiga TV Hypermotion HD", "LaLiga TV Hypermotion"], tdtJson: [] },
  "mplus-hypermotion2": { xmltv: ["LaLiga TV Hypermotion 2"], tdtJson: [] },
  "mplus-champions": { xmltv: ["M+ Liga de Campeones HD"], tdtJson: [] },
  "mplus-champions2": { xmltv: ["M+ Liga de Campeones 2 HD", "M+ Liga de Campeones 2"], tdtJson: [] },
  "mplus-champions3": { xmltv: ["M+ Liga de Campeones 3 HD", "M+ Liga de Campeones 3"], tdtJson: [] },
  "mplus-deportes": { xmltv: ["M+ Deportes HD", "M+ Baloncesto"], tdtJson: [] },
  "mplus-deportes2": { xmltv: ["M+ Deportes 2 HD", "M+ Deportes 3"], tdtJson: [] },
  "mplus-golf": { xmltv: ["M+ Golf HD", "M+ Golf 2 HD"], tdtJson: [] },
  "mplus-eurosport1": { xmltv: ["Eurosport 1 HD"], tdtJson: [] },
  "mplus-eurosport2": { xmltv: ["Eurosport 2"], tdtJson: [] },
  "dazn-laliga": { xmltv: ["DAZN LALIGA EA SPORTS", "DAZN LaLiga HD"], tdtJson: [] },
  "dazn-laliga2": { xmltv: ["DAZN LaLiga 2 HD", "DAZN LaLiga 2"], tdtJson: [] },
  "dazn-f1": { xmltv: ["DAZN F1 HD"], tdtJson: [] },
  "dazn-1": { xmltv: ["DAZN 1 HD", "DAZN 1 BAR", "DAZN MotoGP", "DAZN Premier League"], tdtJson: [] },
  "dazn-2": { xmltv: ["DAZN 2 HD", "DAZN 2 BAR", "DAZN Baloncesto", "DAZN Premier League 2"], tdtJson: [] },
  "dazn-3": { xmltv: ["DAZN 3 HD", "DAZN Bundesliga", "DAZN Premier League 3"], tdtJson: [] },
  "dazn-4": { xmltv: ["DAZN 4 HD", "Unbeaten (DAZN)", "Red Bull TV (DAZN)"], tdtJson: [] },
  "tdt-neox": { xmltv: ["Neox"], tdtJson: ["Neox.TV"] },
  "tdt-fdf": { xmltv: ["Factor\xEDa de Ficci\xF3n"], tdtJson: ["FDF.TV"] },
  "tdt-nova": { xmltv: ["Nova"], tdtJson: ["Nova.TV"] },
  "tdt-energy": { xmltv: ["Energy"], tdtJson: ["Energy.TV"] },
  "tdt-atreseries": { xmltv: ["Atreseries"], tdtJson: ["Atreseries.TV"] },
  "tdt-bemad": { xmltv: ["Be Mad"], tdtJson: ["Bemad.TV"] },
  "tdt-paramount": { xmltv: ["Paramount Network", "Squirrel TV"], tdtJson: ["Paramount.TV"] },
  "tdt-squirrel": { xmltv: ["Squirrel 2", "Squirrel TV", "Squirrel"], tdtJson: ["Squirrel2.TV", "Squirrel.TV"] },
  "tdt-veo7": { xmltv: ["Veo 7", "Veo7"], tdtJson: ["Veo7.TV"] },
  "tdt-bomcine": { xmltv: ["BOM Cine"], tdtJson: ["BOM.TV"] },
  "tdt-mega": { xmltv: ["Mega"], tdtJson: ["Mega.TV"] },
  "tdt-dmax": { xmltv: ["DMAX"], tdtJson: ["DMax.TV"] },
  "tdt-divinity": { xmltv: ["Divinity"], tdtJson: ["Divinity.TV"] },
  "tdt-dkiss": { xmltv: ["DKISS"], tdtJson: ["DKISS.TV"] },
  "tdt-ten": { xmltv: ["Ten"], tdtJson: ["TEN.TV"] },
  "tdt-trece": { xmltv: ["TRECE", "TR3CE"], tdtJson: ["13.TV"] },
  "tdt-24h": { xmltv: ["24 Horas"], tdtJson: ["24Horas.TV"] },
  "tdt-teledeporte": { xmltv: ["Teledeporte"], tdtJson: ["TDP.TV"] },
  "tdt-rmtv": { xmltv: ["Real Madrid TV"], tdtJson: ["RMTV.TV"] },
  "tdt-clan": { xmltv: ["Clan"], tdtJson: ["Clan.TV"] },
  "tdt-boing": { xmltv: ["Boing"], tdtJson: ["Boing.TV"] },
  "tdt-canalsur": { xmltv: ["Canal Sur HD", "Canal Sur Andaluc\xEDa"], tdtJson: ["CanalSurA.TV"] },
  "tdt-3cat": { xmltv: ["TV3", "TV3 Catalunya"], tdtJson: ["TV3.TV"] },
  "tdt-etb1": { xmltv: ["etb1", "etb1 euskera"], tdtJson: ["ETB1.TV"] },
  "tdt-etb2": { xmltv: ["etb2", "etb2 euskera"], tdtJson: ["ETB2.TV"] },
  "tdt-tvcanaria": { xmltv: ["TV Canaria", "Atl\xE1ntico TV"], tdtJson: ["TVCanaria.TV"] },
  "tdt-tvg": { xmltv: ["TVG", "TVG Europa"], tdtJson: ["TVG.TV"] },
  "cat-sx3": { xmltv: ["SX3", "SX3 Catalunya"], tdtJson: ["SX3.TV"] },
  "cat-sx3-live": { xmltv: ["SX3", "SX3 Catalunya"], tdtJson: ["SX3.TV"] },
  "cat-tv3": { xmltv: ["TV3", "TV3 Catalunya"], tdtJson: ["TV3.TV"] },
  "cat-tv3-live": { xmltv: ["TV3", "TV3 Catalunya"], tdtJson: ["TV3.TV"] },
  "cat-esport3-live": { xmltv: ["Esport 3", "Esport3 Catalunya"], tdtJson: ["Esport3.TV"] },
  "cat-324": { xmltv: ["3CatInfo", "3CatInfo Catalunya"], tdtJson: ["324.TV"] },
  "cat-324-live": { xmltv: ["3CatInfo", "3CatInfo Catalunya"], tdtJson: ["324.TV"] },
  "cat-c33": { xmltv: ["El 33 Catalunya"], tdtJson: ["C33.TV"] },
  "tnt-vivo": { xmltv: ["Warner TV HD", "Warner TV"], tdtJson: [] },
  "tnt-sports": { xmltv: ["UK | TNT Sports 1"], tdtJson: [] },
  "dsports-1": { xmltv: ["DSPORTS"], tdtJson: [] },
  "dsports-2": { xmltv: ["DSPORTS 2"], tdtJson: [] },
  "dsports-plus": { xmltv: ["DSPORTS+"], tdtJson: [] },
  "dsports-motor": { xmltv: ["DSPORTS Motor"], tdtJson: [] },
  "dsports-fight": { xmltv: ["DSPORTS Fight"], tdtJson: [] },
  "espn-1": { xmltv: ["ESPN", "ESPN Argentina", "ESPN International"], tdtJson: [] },
  "espn-2": { xmltv: ["ESPN 2", "ESPN 2 Argentina"], tdtJson: [] },
  "espn-3": { xmltv: ["ESPN 3", "ESPN 3 Argentina"], tdtJson: [] },
  "espn-4": { xmltv: ["ESPN 4"], tdtJson: [] },
  "espn-5": { xmltv: ["ESPN Deportes", "ESPN International"], tdtJson: [] },
  "espn-6": { xmltv: ["ESPN International"], tdtJson: [] },
  "bein-es-n": { xmltv: ["beIN SPORTS en espa\xF1ol"], tdtJson: [] },
  "bein-xtra-hd": { xmltv: ["beIN SPORTS XTRA \xF1"], tdtJson: [] },
  "bein-1": { xmltv: ["FR \xB7 beIN SPORTS 1"], tdtJson: [] },
  "bein-2": { xmltv: ["FR \xB7 beIN SPORTS 2"], tdtJson: [] },
  "bein-3": { xmltv: ["FR \xB7 beIN SPORTS 3"], tdtJson: [] },
  "bein-4": { xmltv: ["FR \xB7 beIN SPORTS MAX 4"], tdtJson: [] },
  "bein-5": { xmltv: ["FR \xB7 beIN SPORTS MAX 5"], tdtJson: [] },
  "bein-6": { xmltv: ["FR \xB7 beIN SPORTS MAX 6"], tdtJson: [] },
  "bein-7": { xmltv: ["FR \xB7 beIN SPORTS MAX 7"], tdtJson: [] },
  "uk-sky-premier": { xmltv: ["UK | Sky Sports Premier League"], tdtJson: [] },
  "uk-sky-f1": { xmltv: ["UK | Sky Sports F1"], tdtJson: [] },
  "uk-sky-action": { xmltv: ["UK | Sky Sports NFL", "UK | Sky Sports Mix", "UK | Sky Sports Tennis"], tdtJson: [] },
  "uk-sky-sports-1": { xmltv: ["UK | Sky Sports Main Event", "UK | Sky Sports Football"], tdtJson: [] },
  "uk-sky-sports-2": { xmltv: ["UK | Sky Sports Mix", "UK | Sky Sports Cricket", "UK | Sky Sports Golf"], tdtJson: [] },
  "uk-eurosport-1": { xmltv: ["Eurosport 1 HD"], tdtJson: [] },
  "uk-eurosport-2": { xmltv: ["Eurosport 2"], tdtJson: [] },
  "uk-redbull": { xmltv: ["Red Bull TV (DAZN)", "Red Bull TV"], tdtJson: [] },
  "uk-fifa-plus": { xmltv: ["FIFA+"], tdtJson: [] },
  "uk-fifa-women": { xmltv: ["FIFA+"], tdtJson: [] },
  "uk-bellator-mma": { xmltv: ["MMA TV", "FightSports"], tdtJson: [] },
  "uk-dazn-combat": { xmltv: ["FightSports", "Fight Box HD"], tdtJson: [] },
  "uk-sky-racing": { xmltv: ["UK | Sky Sports Racing"], tdtJson: [] }
};
var EPG_CHANNEL_STREAM_INFO = {
  "mplus-laliga": {
    label: "M+ LaLiga FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646455.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-laliga2": {
    label: "M+ LaLiga 2 FHD \xB7 Shark Pro",
    lang: "ES",
    sourceUrl: "/api/providers/live/shark-pro/729721.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-laliga3": {
    label: "M+ LaLiga 3 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646460.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-canal": {
    label: "Movistar Plus+ FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646487.m3u8",
    resolverType: "tdt_hls"
  },
  "dazn-laliga": {
    label: "DAZN LaLiga FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646401.m3u8",
    resolverType: "tdt_hls"
  },
  "dazn-laliga2": {
    label: "DAZN LaLiga 2 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646404.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-champions": {
    label: "M+ Liga de Campeones FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/692711.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-champions2": {
    label: "M+ Liga de Campeones 2 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646470.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-champions3": {
    label: "M+ Liga de Campeones 3 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646472.m3u8",
    resolverType: "tdt_hls"
  },
  "dazn-1": {
    label: "DAZN 1 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646401.m3u8",
    resolverType: "tdt_hls"
  },
  "dazn-2": {
    label: "DAZN 2 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646404.m3u8",
    resolverType: "tdt_hls"
  },
  "dazn-3": {
    label: "DAZN 3 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646406.m3u8",
    resolverType: "tdt_hls"
  },
  "dazn-4": {
    label: "DAZN 4 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646408.m3u8",
    resolverType: "tdt_hls"
  },
  "dazn-f1": {
    label: "DAZN F1 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646477.m3u8",
    resolverType: "tdt_hls"
  },
  "tdt-teledeporte": {
    label: "Teledeporte RTVE HD",
    lang: "ES",
    sourceUrl: "https://rtvelivestream.rtve.es/rtvesec/tdp/tdp_main.m3u8",
    resolverType: "tdt_hls"
  },
  "tdt-la1": {
    label: "La 1 RTVE 1080p",
    lang: "ES",
    sourceUrl: "https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8",
    resolverType: "tdt_hls"
  },
  "cat-esport3-live": {
    label: "Esport3 HD",
    lang: "ES",
    sourceUrl: "https://directes-tv-int.3catdirectes.cat/live-origin/esport3-hls/master.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-vamos": {
    label: "Movistar Vamos FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/346252.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-vamos2": {
    label: "Movistar Vamos 2 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/720484.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-hypermotion": {
    label: "LaLiga Hypermotion FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646421.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-hypermotion2": {
    label: "LaLiga Hypermotion 2 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646423.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-deportes": {
    label: "M+ Deportes FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646433.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-deportes2": {
    label: "M+ Deportes 2 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646435.m3u8",
    resolverType: "tdt_hls"
  },
  "mplus-deportes3": {
    label: "M+ Deportes 3 FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646437.m3u8",
    resolverType: "tdt_hls"
  },
  "tdt-cuatro": {
    label: "Cuatro HD",
    lang: "ES",
    sourceUrl: "http://90.163.85.113:8093/stream/4/index.m3u8",
    resolverType: "tdt_hls"
  },
  "tdt-telecinco": {
    label: "Telecinco HD",
    lang: "ES",
    sourceUrl: "http://90.163.85.113:8093/stream/5/index.m3u8",
    resolverType: "tdt_hls"
  },
  "tdt-gol": {
    label: "GOL PLAY FHD \xB7 Ultra VIP",
    lang: "ES",
    sourceUrl: "/api/providers/live/ultra-vip/646419.m3u8",
    resolverType: "tdt_hls"
  },
  "tdt-rmtv": {
    label: "Real Madrid TV HD",
    lang: "ES",
    sourceUrl: "https://rmtv.akamaized.net/hls/live/2043153/rmtv-es-web/master.m3u8",
    resolverType: "tdt_hls"
  },
  "uk-eurosport-1": {
    label: "Eurosport 1 UK / Europe",
    lang: "EN",
    sourceUrl: "https://r.eu.cdn-redge.media/livehls/oeu/mt/live/eurosport_1/live.livx/playlist.m3u8",
    resolverType: "tdt_hls"
  },
  "uk-eurosport-2": {
    label: "Eurosport 2 UK / Europe",
    lang: "EN",
    sourceUrl: "https://r.eu.cdn-redge.media/livehls/oeu/mt/live/eurosport_2/live.livx/playlist.m3u8",
    resolverType: "tdt_hls"
  },
  "tnt-sports": {
    label: "TNT Sports UK \xB7 Shark Pro",
    lang: "EN",
    sourceUrl: "/api/providers/live/shark-pro/772143.m3u8",
    resolverType: "tdt_hls"
  }
};
var TEAM_EPG_KEYWORD_ALIASES = {
  vienna: ["vienna", "austria wien", "viena", "fkv"],
  austria_wien: ["austria wien", "vienna", "viena", "austria de viena"],
  bayern: ["bayern", "bayern munich", "bayern munchen", "fcb"],
  bayern_munich: ["bayern", "bayern munich", "bayern munchen"],
  bayern_munchen: ["bayern", "bayern munich", "bayern munchen"],
  koge: ["koge", "hb koge", "koege"],
  hb_koge: ["hb koge", "koge", "koege"],
  paris_fc: ["paris fc", "pfc"],
  lyon: ["lyon", "olympique lyon", "olympique lyonnais"],
  servette: ["servette", "chenois"],
  real_madrid: ["real madrid", "real madrid cf"],
  real_madrid_cf: ["real madrid", "real madrid cf"],
  barcelona: ["barcelona", "barca", "fc barcelona"],
  fc_barcelona: ["barcelona", "barca", "fc barcelona"],
  barca: ["barcelona", "barca", "fc barcelona"],
  atletico_madrid: ["atletico madrid", "atletico de madrid", "at madrid", "atletico", "atleti"],
  atletico_de_madrid: ["atletico madrid", "atletico de madrid", "at madrid", "atletico", "atleti"],
  celta: ["celta", "celta vigo", "celta de vigo", "rc celta"],
  celta_vigo: ["celta", "celta vigo", "celta de vigo", "rc celta"],
  alaves: ["alaves", "deportivo alaves"],
  deportivo_alaves: ["alaves", "deportivo alaves"],
  deportivo_la_coruna: ["deportivo la coruna", "deportivo a coruna", "coruna"],
  deportivo_a_coruna: ["deportivo la coruna", "deportivo a coruna", "coruna"],
  rayo_vallecano: ["rayo", "rayo vallecano"],
  osasuna: ["osasuna", "ca osasuna"],
  betis: ["betis", "real betis"],
  real_betis: ["betis", "real betis"],
  sevilla: ["sevilla", "sevilla fc"],
  valencia: ["valencia", "valencia cf"],
  espanyol: ["espanyol", "rcd espanyol"],
  mallorca: ["mallorca", "rcd mallorca"],
  athletic_club: ["athletic", "athletic bilbao", "athletic club"],
  athletic_bilbao: ["athletic", "athletic bilbao", "athletic club"],
  real_sociedad: ["real sociedad", "la real"],
  real_oviedo: ["real oviedo", "oviedo"],
  manchester_united: ["manchester united", "manchester utd", "man utd"],
  manchester_utd: ["manchester united", "manchester utd", "man utd"],
  man_utd: ["manchester united", "manchester utd", "man utd"],
  manchester_city: ["manchester city", "man city"],
  man_city: ["manchester city", "man city"],
  psg: ["psg", "paris saint germain", "paris st germain", "paris sg"],
  paris_saint_germain: ["psg", "paris saint germain", "paris st germain", "paris sg"],
  inter: ["inter", "inter milan", "internazionale"],
  inter_milan: ["inter", "inter milan", "internazionale"],
  milan: ["ac milan", "milan"],
  ac_milan: ["ac milan", "milan"],
  eintracht_frankfurt: ["eintracht", "frankfurt", "eintracht frankfurt"],
  psv_eindhoven: ["psv", "psv eindhoven"],
  espana: ["espana", "spain"],
  spain: ["espana", "spain"]
};
var AMBIGUOUS_CITY_OR_PREFIX_TOKENS = /* @__PURE__ */ new Set([
  "club",
  "real",
  "city",
  "united",
  "madrid",
  "manchester",
  "paris",
  "milan",
  "athletic",
  "atletico",
  "sporting",
  "deportivo",
  "racing",
  "union",
  "nacional",
  "america",
  "inter",
  "women",
  "femenino",
  "femenina",
  "futbol",
  "barca",
  "fc",
  "cf",
  "sc",
  "ac"
]);
function normalizeEpgMatchStr(raw) {
  return String(raw || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}
function escapeRegExpEpg(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function hasWholePhrase(normHay, phrase) {
  const cleanPhrase = normalizeEpgMatchStr(phrase);
  if (!cleanPhrase) return false;
  return new RegExp(`(?:^|\\s)${escapeRegExpEpg(cleanPhrase)}(?:$|\\s)`).test(normHay);
}
function extractTokensForEpgMatch(name) {
  const norm = normalizeEpgMatchStr(name);
  if (!norm) return [];
  const key = norm.replace(/\s+/g, "_");
  const aliases = TEAM_EPG_KEYWORD_ALIASES[key];
  if (aliases && aliases.length > 0) {
    return Array.from(/* @__PURE__ */ new Set([norm, ...aliases]));
  }
  const words = norm.split(" ").filter((w) => w.length >= 4 && !AMBIGUOUS_CITY_OR_PREFIX_TOKENS.has(w));
  return Array.from(/* @__PURE__ */ new Set([norm, ...words]));
}
function doesSingleTeamMatchEpgHay(normHay, teamRaw) {
  const normTeam = normalizeEpgMatchStr(teamRaw);
  if (!normHay || !normTeam) return false;
  const key = normTeam.replace(/\s+/g, "_");
  if (/^real_madrid/.test(key)) {
    return hasWholePhrase(normHay, "real madrid") || hasWholePhrase(normHay, "r madrid");
  }
  if (/^(?:club_)?atletico(?:_de)?_madrid$|^atl_madrid$|^atleti$/.test(key)) {
    return hasWholePhrase(normHay, "atletico madrid") || hasWholePhrase(normHay, "atletico de madrid") || hasWholePhrase(normHay, "at madrid") || hasWholePhrase(normHay, "atleti") || hasWholePhrase(normHay, "atletico") && !hasWholePhrase(normHay, "athletic");
  }
  if (/^(?:manchester_united|manchester_utd|man_utd)$/.test(key)) {
    return hasWholePhrase(normHay, "manchester united") || hasWholePhrase(normHay, "manchester utd") || hasWholePhrase(normHay, "man utd");
  }
  if (/^(?:manchester_city|man_city)$/.test(key)) {
    return hasWholePhrase(normHay, "manchester city") || hasWholePhrase(normHay, "man city");
  }
  if (/^(?:inter|inter_milan|fc_internazionale)$/.test(key)) {
    return hasWholePhrase(normHay, "inter milan") || hasWholePhrase(normHay, "internazionale") || hasWholePhrase(normHay, "inter") && !hasWholePhrase(normHay, "inter miami") && !hasWholePhrase(normHay, "inter city");
  }
  if (/^(?:ac_)?milan$/.test(key)) {
    if (hasWholePhrase(normHay, "ac milan")) return true;
    return hasWholePhrase(normHay, "milan") && !hasWholePhrase(normHay, "inter milan");
  }
  if (/^(?:psg|paris_saint_germain|paris_sg|paris_st_germain)$/.test(key)) {
    return hasWholePhrase(normHay, "psg") || hasWholePhrase(normHay, "paris saint germain") || hasWholePhrase(normHay, "paris st germain") || hasWholePhrase(normHay, "paris sg");
  }
  if (/^paris_fc$|^pfc$/.test(key)) {
    return hasWholePhrase(normHay, "paris fc") || hasWholePhrase(normHay, "pfc");
  }
  const tokens = extractTokensForEpgMatch(teamRaw);
  return tokens.some((tok) => hasWholePhrase(normHay, tok));
}
function doesEpgTextMatchFixture(rawText, homeTeam, awayTeam) {
  const normHay = normalizeEpgMatchStr(rawText);
  if (!normHay || !homeTeam || !awayTeam) return false;
  return doesSingleTeamMatchEpgHay(normHay, homeTeam) && doesSingleTeamMatchEpgHay(normHay, awayTeam);
}
function getCachedEpgStore() {
  return cachedEpgStore?.byChannel || null;
}
var EPG_NON_LIVE_REPLAY_RE = /\b(resumen|resumenes|highlights|historias|classic|classics|retro|legends|magazine|el dia despues|el tercer tiempo|previa\b|review|interview|xtra time|premier corner)\b/i;
function findEpgVerifiedBroadcastersForFixture(homeTeam, awayTeam, kickoffMs, epgStoreOverride) {
  const store = epgStoreOverride || cachedEpgStore?.byChannel;
  if (!store || store.size === 0) return [];
  if (!normalizeEpgMatchStr(homeTeam) || !normalizeEpgMatchStr(awayTeam)) return [];
  const targetTime = kickoffMs > 0 ? kickoffMs : Date.now();
  const earliestStart = targetTime - 60 * 60 * 1e3;
  const latestStart = targetTime + 35 * 60 * 1e3;
  const minStopMs = targetTime + 35 * 60 * 1e3;
  const channelsToCheck = [
    "dazn-laliga",
    "dazn-laliga2",
    "mplus-laliga",
    "mplus-laliga2",
    "mplus-laliga3",
    "mplus-canal",
    "mplus-champions",
    "mplus-champions2",
    "mplus-champions3",
    "mplus-hypermotion",
    "mplus-hypermotion2",
    "mplus-vamos",
    "mplus-vamos2",
    "mplus-deportes",
    "mplus-deportes2",
    "mplus-deportes3",
    "dazn-1",
    "dazn-2",
    "dazn-3",
    "dazn-4",
    "dazn-f1",
    "tdt-la1",
    "tdt-teledeporte",
    "tdt-cuatro",
    "tdt-telecinco",
    "tdt-gol",
    "tdt-rmtv",
    "cat-esport3-live",
    "uk-sky-premier",
    "uk-sky-sports-1",
    "uk-sky-sports-2",
    "tnt-sports"
  ];
  const found = [];
  for (const chId of channelsToCheck) {
    const streamDef = EPG_CHANNEL_STREAM_INFO[chId];
    if (!streamDef) continue;
    const events = store.get(chId) || [];
    for (const ev of events) {
      if (ev.startMs < earliestStart || ev.startMs > latestStart || ev.stopMs < minStopMs) {
        continue;
      }
      if (EPG_NON_LIVE_REPLAY_RE.test(ev.title)) continue;
      if (doesEpgTextMatchFixture(
        `${ev.title} ${ev.subtitle || ""} ${ev.description || ""}`,
        homeTeam,
        awayTeam
      )) {
        found.push({
          channelId: chId,
          channelLabel: streamDef.label,
          lang: streamDef.lang,
          sourceUrl: streamDef.sourceUrl,
          resolverType: streamDef.resolverType,
          programTitle: ev.title
        });
        break;
      }
    }
  }
  return found;
}
var madridTimeFormatter = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});
function decodeXmlEntities(str) {
  return str.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#039;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}
function parseXmltvTimeMs(raw) {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2}))?/);
  if (!m) return 0;
  const [, y, mo, d, h, mi, s, sign, offH, offM] = m;
  const utcBase = Date.UTC(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    Number(s)
  );
  if (!sign) return utcBase;
  const offsetMs = (Number(offH) * 60 + Number(offM)) * 6e4 * (sign === "+" ? 1 : -1);
  return utcBase - offsetMs;
}
function isSportsProgramText(title, category) {
  const txt = `${title} ${category}`.toLowerCase();
  return /fútbol|futbol|laliga|champions|premier|bundesliga|f1|fórmula 1|formula 1|motogp|baloncesto|nba|acb|euroliga|tenis|golf|ciclismo|boxeo|ufc|deporte|directo:\s| vs | - /i.test(
    txt
  );
}
var cachedEpgStore = null;
var lastEpgFailureAt = 0;
var inflightEpgPromise = null;
var XMLTV_EPG_MIRRORS = [
  "https://cdn.jsdelivr.net/gh/davidmuma/EPG_dobleM@master/guiatv_sincolor.xml.gz",
  "https://raw.githubusercontent.com/davidmuma/EPG_dobleM/master/guiatv_sincolor.xml.gz"
];
function openIpv4HttpsStream(targetUrl, timeoutMs, redirectsLeft = 3) {
  return new Promise((resolve, reject) => {
    const req = https2.get(
      targetUrl,
      {
        family: 4,
        timeout: timeoutMs,
        headers: {
          "User-Agent": CHROME_UA,
          Accept: "*/*"
        }
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          openIpv4HttpsStream(nextUrl, timeoutMs, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`HTTP ${status}`));
          return;
        }
        resolve(res);
      }
    );
    req.on("timeout", () => {
      req.destroy(new Error(`Request timeout (${timeoutMs}ms)`));
    });
    req.on("error", reject);
  });
}
async function fetchIpv4Json(targetUrl, timeoutMs) {
  const res = await openIpv4HttpsStream(targetUrl, timeoutMs);
  const chunks = [];
  for await (const chunk of res) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
async function loadSpanishEpgSchedule() {
  if (cachedEpgStore && Date.now() - cachedEpgStore.fetchedAt < 20 * 60 * 1e3) {
    return cachedEpgStore.byChannel;
  }
  if (Date.now() - lastEpgFailureAt < 2 * 60 * 1e3) {
    return cachedEpgStore?.byChannel || /* @__PURE__ */ new Map();
  }
  if (inflightEpgPromise) return inflightEpgPromise;
  inflightEpgPromise = (async () => {
    const result = /* @__PURE__ */ new Map();
    const now = Date.now();
    const minWindow = now - 6 * 60 * 60 * 1e3;
    const maxWindow = now + 7 * 24 * 60 * 60 * 1e3;
    const xmltvToOurIds = /* @__PURE__ */ new Map();
    const jsonToOurIds = /* @__PURE__ */ new Map();
    for (const [ourId, cfg] of Object.entries(EPG_CHANNEL_MAPPING)) {
      cfg.xmltv.forEach((xName, idx) => {
        const list = xmltvToOurIds.get(xName) || [];
        list.push({ ourId, priority: idx });
        xmltvToOurIds.set(xName, list);
      });
      cfg.tdtJson.forEach((jName) => {
        const list = jsonToOurIds.get(jName.toLowerCase()) || [];
        list.push(ourId);
        jsonToOurIds.set(jName.toLowerCase(), list);
      });
    }
    for (const mirrorUrl of XMLTV_EPG_MIRRORS) {
      try {
        const xmlByPriority = /* @__PURE__ */ new Map();
        const res = await openIpv4HttpsStream(mirrorUrl, 9e3);
        const gunzip = zlib3.createGunzip();
        gunzip.setEncoding("utf8");
        let leftover = "";
        await new Promise((resolve) => {
          gunzip.on("data", (chunk) => {
            leftover += chunk;
            let endIdx = leftover.indexOf("</programme>");
            while (endIdx !== -1) {
              const block = leftover.slice(0, endIdx + 12);
              leftover = leftover.slice(endIdx + 12);
              endIdx = leftover.indexOf("</programme>");
              const pStart = block.indexOf("<programme ");
              if (pStart === -1) continue;
              const tagEnd = block.indexOf(">", pStart);
              if (tagEnd === -1) continue;
              const header = block.slice(pStart, tagEnd);
              const chMatch = header.match(/channel="([^"]+)"/);
              if (!chMatch) continue;
              const chName = decodeXmlEntities(chMatch[1]);
              const targets = xmltvToOurIds.get(chName);
              if (!targets) continue;
              const startMatch = header.match(/start="([^"]+)"/);
              const stopMatch = header.match(/stop="([^"]+)"/);
              if (!startMatch || !stopMatch) continue;
              const startMs = parseXmltvTimeMs(startMatch[1]);
              const stopMs = parseXmltvTimeMs(stopMatch[1]);
              if (!startMs || !stopMs || stopMs < minWindow || startMs > maxWindow) continue;
              const body = block.slice(tagEnd + 1);
              const titleM = body.match(/<title[^>]*>([\s\S]*?)<\/title>/);
              if (!titleM) continue;
              const title = decodeXmlEntities(titleM[1]);
              if (!title) continue;
              const subM = body.match(/<sub-title[^>]*>([\s\S]*?)<\/sub-title>/);
              const descM = body.match(/<desc[^>]*>([\s\S]*?)<\/desc>/);
              const catM = body.match(/<category[^>]*>([\s\S]*?)<\/category>/);
              const iconM = body.match(/<icon[^>]+src="([^"]+)"/);
              const category = catM ? decodeXmlEntities(catM[1]) : void 0;
              const ev = {
                title,
                subtitle: subM ? decodeXmlEntities(subM[1]) : void 0,
                description: descM ? decodeXmlEntities(descM[1]) : void 0,
                category,
                icon: iconM ? iconM[1] : void 0,
                startMs,
                stopMs,
                isLiveSport: isSportsProgramText(title, category || "")
              };
              for (const t of targets) {
                const cur = xmlByPriority.get(t.ourId);
                if (!cur || t.priority < cur.priority) {
                  xmlByPriority.set(t.ourId, { priority: t.priority, events: [ev] });
                } else if (t.priority === cur.priority) {
                  cur.events.push(ev);
                }
              }
            }
            if (leftover.length > 25e4) {
              const lastProg = leftover.lastIndexOf("<programme ");
              leftover = lastProg !== -1 ? leftover.slice(lastProg) : leftover.slice(-6e4);
            }
          });
          gunzip.on("end", () => resolve());
          gunzip.on("error", () => resolve());
          res.on("error", () => resolve());
          res.pipe(gunzip);
        });
        for (const [ourId, data] of xmlByPriority.entries()) {
          if (data.events.length > 0) {
            data.events.sort((a, b) => a.startMs - b.startMs);
            result.set(ourId, data.events);
          }
        }
        if (result.size > 0) break;
      } catch {
      }
    }
    try {
      const missingJsonTargets = Array.from(jsonToOurIds.values()).some(
        (ids) => ids.some((id) => !result.has(id))
      );
      if (missingJsonTargets) {
        const jList = await fetchIpv4Json("https://www.tdtchannels.com/epg/TV.json", 8e3);
        if (Array.isArray(jList)) {
          for (const entry of jList) {
            const nameKey = String(entry?.name || "").toLowerCase();
            const ourIds = jsonToOurIds.get(nameKey);
            if (!ourIds || !Array.isArray(entry?.events)) continue;
            const parsed = [];
            for (const ev of entry.events) {
              const startMs = Number(ev.hi || 0) * 1e3;
              const stopMs = Number(ev.hf || 0) * 1e3;
              if (!startMs || !stopMs || stopMs < minWindow || startMs > maxWindow) continue;
              const title = String(ev.t || "").trim();
              if (!title) continue;
              const category = String(ev.g || "").trim() || void 0;
              parsed.push({
                title,
                description: String(ev.d || "").trim() || void 0,
                category,
                startMs,
                stopMs,
                isLiveSport: isSportsProgramText(title, category || "")
              });
            }
            if (parsed.length > 0) {
              parsed.sort((a, b) => a.startMs - b.startMs);
              for (const oid of ourIds) {
                if (!result.has(oid)) {
                  result.set(oid, parsed);
                }
              }
            }
          }
        }
      }
    } catch {
    }
    if (result.size > 0) {
      cachedEpgStore = { byChannel: result, fetchedAt: Date.now() };
      lastEpgFailureAt = 0;
    } else {
      lastEpgFailureAt = Date.now();
    }
    return result.size > 0 ? result : cachedEpgStore?.byChannel || result;
  })().finally(() => {
    inflightEpgPromise = null;
  });
  return inflightEpgPromise;
}

// server/services/providers/asianSportsBroadcasters.ts
var EXCLUDED_NON_ASIAN_NOW_RE2 = /\b(?:uk|gb|ie)\s*[:|]\s*now\s*tv\b|\bsky\s*(?:cinema|sports)\b|\bnow\s*(?:cinema|entertainment|kids|atlantic|comedy|documentaries|greats|sci-fi|action|thriller|romance)\b/i;
var HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS = [
  // Hong Kong
  {
    id: "hk-now-sports",
    region: "HK",
    lang: "HK",
    displayName: "Now TV (Now Sports)",
    shortMark: "NOWSP",
    brandTone: "#EA580C",
    rightsSummary: "Derechos completos de LaLiga e incluye se\xF1al beIN Sports para Champions League \xB7 Hong Kong",
    keywords: [
      "now sports",
      "now sports 1",
      "now sports 2",
      "now sports 3",
      "now sports 4",
      "now sports 5",
      "now sports 6",
      "now sports premier",
      "now tv hk",
      "now 620",
      "now 621",
      "now 630",
      "now 631",
      "now 632",
      "now 633",
      "now 634",
      "now 635"
    ],
    matchRegex: /\bnow\s*(?:sports?|premier|epl|football|tv\s*\(?\s*now\s*sports|tv\s*hk|62\d|63[0-79])\b|\bhk\b.*\bnow\s*(?:tv|sports?|62\d|63\d)\b/i
  },
  {
    id: "hk-now-player",
    region: "HK",
    lang: "HK",
    displayName: "Now Player",
    shortMark: "NOWPL",
    brandTone: "#F97316",
    rightsSummary: "Plataforma streaming oficial (web y app) de Now TV para directo y diferido \xB7 Hong Kong",
    keywords: ["now player", "now player hk", "now sports", "now tv hk"],
    matchRegex: /\bnow\s*player\b/i,
    carriageFallbackIds: ["hk-now-sports"]
  },
  {
    id: "hk-bein-connect",
    region: "HK",
    lang: "HK",
    displayName: "beIN SPORTS CONNECT Hong Kong",
    shortMark: "BEINC",
    brandTone: "#6D28D9",
    rightsSummary: "Plataforma streaming online UEFA Champions League en directo \xB7 Hong Kong",
    keywords: ["bein sports connect hk", "bein connect hk", "bein sports connect hong kong", "bein hk"],
    matchRegex: /\bbein\s*sports?\s*connect\b.*\b(?:hk|hong\s*kong)\b/i,
    carriageFallbackIds: ["hk-bein-sports"]
  },
  {
    id: "hk-bein-sports",
    region: "HK",
    lang: "HK",
    displayName: "beIN SPORTS Hong Kong",
    shortMark: "BEIN",
    brandTone: "#7C3AED",
    rightsSummary: "Cadena deportiva propietaria de los derechos de la UEFA Champions League \xB7 Hong Kong",
    keywords: ["bein sports hk", "bein sports hong kong", "bein hk", "bein sports 1 hk", "bein sports 2 hk", "now 638"],
    matchRegex: /\bbein\s*sports?\b(?!\s*connect).*\b(?:hk|hong\s*kong|now)\b|\bnow\s*638\b/i
  },
  // Taiwán
  {
    id: "tw-dazn",
    region: "TW",
    lang: "TW",
    displayName: "DAZN Taiw\xE1n",
    shortMark: "DAZN",
    brandTone: "#F59E0B",
    rightsSummary: "Todos los partidos de LaLiga en directo y bajo demanda \xB7 Taiw\xE1n",
    keywords: ["dazn taiwan", "dazn tw", "dazn 1 tw", "dazn 2 tw"],
    matchRegex: /\bdazn\b.*\b(?:tw|taiwan|taiw[aá]n)\b/i
  },
  {
    id: "tw-elta-1",
    region: "TW",
    lang: "TW",
    displayName: "ELTA Sports 1",
    shortMark: "ELTA1",
    brandTone: "#0284C7",
    rightsSummary: "LaLiga y UEFA Champions League \xB7 Taiw\xE1n",
    keywords: ["elta sports 1", "elta sport 1", "elta 1", "\u611B\u723E\u9054\u9AD4\u80B21", "\u7231\u5C14\u8FBE\u4F53\u80B21"],
    matchRegex: /\belta(?:\s*sports?)?\s*1\b|愛爾達體育\s*1|爱尔达体育\s*1/i
  },
  {
    id: "tw-elta-2",
    region: "TW",
    lang: "TW",
    displayName: "ELTA Sports 2",
    shortMark: "ELTA2",
    brandTone: "#0284C7",
    rightsSummary: "LaLiga y UEFA Champions League \xB7 Taiw\xE1n",
    keywords: ["elta sports 2", "elta sport 2", "elta 2", "\u611B\u723E\u9054\u9AD4\u80B22", "\u7231\u5C14\u8FBE\u4F53\u80B22"],
    matchRegex: /\belta(?:\s*sports?)?\s*2\b|愛爾達體育\s*2|爱尔达体育\s*2/i
  },
  {
    id: "tw-elta-3",
    region: "TW",
    lang: "TW",
    displayName: "ELTA Sports 3",
    shortMark: "ELTA3",
    brandTone: "#0284C7",
    rightsSummary: "LaLiga y UEFA Champions League \xB7 Taiw\xE1n",
    keywords: ["elta sports 3", "elta sport 3", "elta 3", "\u611B\u723E\u9054\u9AD4\u80B23", "\u7231\u5C14\u8FBE\u4F53\u80B23"],
    matchRegex: /\belta(?:\s*sports?)?\s*3\b|愛爾達體育\s*3|爱尔达体育\s*3/i
  },
  {
    id: "tw-elta-4",
    region: "TW",
    lang: "TW",
    displayName: "ELTA Sports 4",
    shortMark: "ELTA4",
    brandTone: "#0284C7",
    rightsSummary: "LaLiga y UEFA Champions League \xB7 Taiw\xE1n",
    keywords: ["elta sports 4", "elta sport 4", "elta 4", "\u611B\u723E\u9054\u9AD4\u80B24", "\u7231\u5C14\u8FBE\u4F53\u80B24"],
    matchRegex: /\belta(?:\s*sports?)?\s*4\b|愛爾達體育\s*4|爱尔达体育\s*4/i
  },
  {
    id: "tw-elta-tv",
    region: "TW",
    lang: "TW",
    displayName: "ELTA TV",
    shortMark: "ELTATV",
    brandTone: "#0369A1",
    rightsSummary: "Plataforma streaming oficial (web y app) de ELTA Sports \xB7 Taiw\xE1n",
    keywords: ["elta tv", "elta sports", "\u611B\u723E\u9054"],
    matchRegex: /\belta\s*tv\b|\belta\s*sports?\b|愛爾達/i,
    carriageFallbackIds: ["tw-elta-1", "tw-elta-2", "tw-elta-3", "tw-elta-4"]
  },
  {
    id: "tw-hami-video",
    region: "TW",
    lang: "TW",
    displayName: "Hami Video",
    shortMark: "HAMI",
    brandTone: "#0EA5E9",
    rightsSummary: "Chunghwa Telecom streaming retransmitiendo ELTA Sports (LaLiga y Champions)",
    keywords: ["hami video", "hamivideo", "hami", "elta sports"],
    matchRegex: /\bhami\s*video\b/i,
    carriageFallbackIds: ["tw-elta-1", "tw-elta-2", "tw-elta-3", "tw-elta-4"]
  },
  {
    id: "tw-chunghwa-mod",
    region: "TW",
    lang: "TW",
    displayName: "MOD (Multimedia on Demand)",
    shortMark: "MOD",
    brandTone: "#06B6D4",
    rightsSummary: "IPTV Chunghwa Telecom con canales ELTA Sports (LaLiga y Champions)",
    keywords: ["chunghwa mod", "mod taiwan", "multimedia on demand", "elta sports"],
    matchRegex: /\bmod\b.*\b(?:tw|taiwan|chunghwa|elta)\b|\bmultimedia\s*on\s*demand\b/i,
    carriageFallbackIds: ["tw-elta-1", "tw-elta-2", "tw-elta-3", "tw-elta-4"]
  }
];
function matchAsianBroadcasterDef(name) {
  const clean = String(name || "").trim();
  if (!clean) return null;
  if (EXCLUDED_NON_ASIAN_NOW_RE2.test(clean)) return null;
  for (const def of HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS) {
    if (def.matchRegex.test(clean)) return def;
  }
  const byId = (id) => HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS.find((d) => d.id === id) || null;
  const low = clean.toLowerCase();
  if (/\bnow\s*player\b/.test(low)) return byId("hk-now-player");
  if (/\bnow\b/.test(low)) return byId("hk-now-sports");
  if (/\bbein\b/.test(low)) return byId("hk-bein-sports");
  if (/\bdazn\b/.test(low)) return byId("tw-dazn");
  if (/\belta\b|愛爾達|爱尔达/.test(low)) return byId("tw-elta-1");
  if (/\bhami\b/.test(low)) return byId("tw-hami-video");
  if (/\bmod\b/.test(low)) return byId("tw-chunghwa-mod");
  return null;
}
function findWarmAsianBroadcasterTracks(broadcasterName, matchId, regionHint) {
  if (EXCLUDED_NON_ASIAN_NOW_RE2.test(broadcasterName)) return [];
  const matchedDef = matchAsianBroadcasterDef(broadcasterName);
  const keywords = matchedDef ? matchedDef.keywords : [broadcasterName.trim()].filter((k) => k.length >= 2);
  const region = matchedDef?.region || regionHint || "HK";
  const rawTracks = findWarmSportsChannelTracks(keywords, [region, "HK", "TW"], 6, true).filter(
    (tr) => !NON_HK_TW_PREFIX_RE.test(String(tr.label || ""))
  );
  return rawTracks.map((tr, idx) => ({
    ...tr,
    id: `${matchId}-${region.toLowerCase()}-${matchedDef?.id || "asian"}-${idx}`,
    lang: region,
    label: matchedDef ? `${matchedDef.displayName} \xB7 ${tr.quality || "HD"}` : `${broadcasterName} \xB7 ${tr.quality || "HD"}`
  }));
}
function escapeRegExp(raw) {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
var HK_TW_KEYWORD_REGEXES = new Map(
  HONG_KONG_AND_TAIWAN_BROADCASTER_DEFS.map((def) => [
    def.id,
    def.keywords.map((kw) => kw.trim().toLowerCase()).filter((kw) => kw.length >= 3).map(
      (kw) => /[\u4e00-\u9fff]/.test(kw) ? new RegExp(escapeRegExp(kw), "i") : new RegExp(`(?:^|\\b)${escapeRegExp(kw).replace(/\\s+/g, "\\s+")}(?:\\b|$)`, "i")
    )
  ])
);
var NON_HK_TW_PREFIX_RE = /^\s*(?:\[[A-Z]{2,3}\]|\|?(?:CA|PL|FR|DE|IT|ES|UK|GB|IE|US|USA|PT|BR|AR|RU|RUS|GR|TR|NL|BE|RO|BG|TH|AF|EG|IN|PK|MX|CO|CL|CH|BH|BD|CZ|CAR|SW|DK|NO|SE|FI|AU|NZ|ZA|AE|SA|QA|KW|UA|HU|SK|RS|HR|AL|MK|BA|SI|ME|MNE|BIH|BEIN\s*(?:AR|FR|TR|US|ES|EN))\|?[\s:|\-])|\b(?:CANADA|GREECE|RUSSIA|POLAND|THAILAND|ARABIC|TURKISH|NETHERLAND|FRANCE|SPAIN|ESPANA|GERMANY|ITALY|PORTUGAL|DSTV|BRASIL|SWITZERLAND|CARIBBEAN|BANGLADESH|CZECH|MONTENEGRO|BOSNIA)\b/i;

// server/services/rbtv/rbtvLiveCurator.ts
var DISALLOWED_HOST_OR_URL_RE = /(?:^|[./])(rbtv77\.com|wv11\.hkkmwtotalwypubook\.cfd|hkkmwtotalwypubook\.cfd|cdn\.stmify\.com|playouts\.now\.amagi\.tv)(?:[/:?]|$)/i;
function isDisallowedRbtvTrack(track) {
  if (!track) return true;
  const rt = String(track.resolverType || "").toLowerCase();
  if (rt === "web_embed" || rt === "cloud_browser" || rt === "youtube") {
    return true;
  }
  const sourceUrl = String(track.sourceUrl || "").trim();
  if (!sourceUrl) return true;
  if (DISALLOWED_HOST_OR_URL_RE.test(sourceUrl)) {
    return true;
  }
  const health = channelHealthMonitor.getTrackHealth(sourceUrl);
  if (health?.status === "down" && (health.failCount || 0) >= 1) {
    return true;
  }
  return false;
}
function curateSportsTracks(tracks) {
  if (!Array.isArray(tracks)) return [];
  const filtered = tracks.filter((t) => !isDisallowedRbtvTrack(t));
  return channelHealthMonitor.prioritizeTracks(filtered);
}
function makeShortMark(label) {
  const clean = String(label || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return clean.slice(0, 4) || "RBTV";
}
function pickSportTone(sport, label) {
  const txt = `${sport} ${label}`.toLowerCase();
  if (txt.includes("f1") || txt.includes("motor")) return "#F59E0B";
  if (txt.includes("dazn")) return "#06B6D4";
  if (txt.includes("movistar") || txt.includes("laliga") || txt.includes("champions")) return "#0EA5E9";
  if (txt.includes("bein")) return "#7C3AED";
  if (txt.includes("espn") || txt.includes("tnt")) return "#EF4444";
  return "#10B981";
}
function getCuratedRbtvChannels() {
  const permanent = getPermanent247SportsMatches();
  const curated = [];
  const seenUrls = /* @__PURE__ */ new Set();
  for (const mux of permanent) {
    const cleanTracks = curateSportsTracks(mux.channels);
    for (const tr of cleanTracks) {
      const urlKey = String(tr.sourceUrl || "").trim();
      if (!urlKey || seenUrls.has(urlKey)) continue;
      seenUrls.add(urlKey);
      const backups = cleanTracks.filter((other) => other.sourceUrl !== urlKey).slice(0, 3);
      curated.push({
        id: `rbtv-${tr.id || curated.length + 1}`,
        dial: 900 + curated.length,
        name: tr.label.replace(/\s*\(Satélite\)/i, "").trim(),
        shortMark: makeShortMark(tr.label),
        brandTone: pickSportTone(mux.sport || "", tr.label),
        network: mux.competition || "RBTV+ Deportes 24/7",
        category: "rbtv_sports",
        sourceHub: "rbtv",
        quality: tr.quality || "1080p HD",
        description: `RBTV+ Estable \xB7 ${mux.competition || "Deportes en Directo"}`,
        channels: [tr, ...backups]
      });
    }
  }
  return channelHealthMonitor.prioritizeChannels(curated);
}

// server/routes/sportsHelpers/footballTeamMatcher.ts
var COUNTRY_NAME_TO_ISO2 = {
  espana: "es",
  spain: "es",
  francia: "fr",
  france: "fr",
  italia: "it",
  italy: "it",
  alemania: "de",
  germany: "de",
  inglaterra: "gb-eng",
  england: "gb-eng",
  escocia: "gb-sct",
  gales: "gb-wls",
  portugal: "pt",
  croacia: "hr",
  croatia: "hr",
  republica_checa: "cz",
  chequia: "cz",
  czechia: "cz",
  montenegro: "me",
  letonia: "lv",
  latvia: "lv",
  albania: "al",
  finlandia: "fi",
  finland: "fi",
  san_marino: "sm",
  bielorrusia: "by",
  belarus: "by",
  paises_bajos: "nl",
  holanda: "nl",
  belgica: "be",
  suiza: "ch",
  austria: "at",
  dinamarca: "dk",
  suecia: "se",
  noruega: "no",
  polonia: "pl",
  turquia: "tr",
  grecia: "gr",
  serbia: "rs",
  rumania: "ro",
  ucrania: "ua",
  hungria: "hu",
  irlanda: "ie",
  islandia: "is",
  eslovaquia: "sk",
  eslovenia: "si",
  georgia: "ge",
  armenia: "am",
  chipre: "cy",
  rusia: "ru",
  brasil: "br",
  argentina: "ar",
  uruguay: "uy",
  colombia: "co",
  chile: "cl",
  paraguay: "py",
  peru: "pe",
  ecuador: "ec",
  venezuela: "ve",
  bolivia: "bo",
  mexico: "mx",
  estados_unidos: "us",
  canada: "ca",
  japon: "jp",
  marruecos: "ma",
  nigeria: "ng",
  senegal: "sn",
  egipto: "eg",
  camerun: "cm",
  ghana: "gh",
  argelia: "dz",
  tunez: "tn"
};
function normalizeTeamToken(raw) {
  const withoutStage = String(raw || "").split(/\s*\|\s*/)[0].replace(/\b(?:octavos|cuartos|semifinal(?:es)?|final(?:es)?|quarterfinal(?:s)?|round\s+of\s+\d+)\b.*$/i, "").trim();
  return withoutStage.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}
function resolveTeamBadgeUrl(teamObj, isInternational) {
  const directLogo = String(teamObj?.logo || teamObj?.logos?.[0]?.href || "").trim();
  if (directLogo.startsWith("http")) {
    return directLogo;
  }
  if (isInternational) {
    const slug = normalizeTeamToken(teamObj?.displayName || teamObj?.shortDisplayName || "");
    const iso = COUNTRY_NAME_TO_ISO2[slug];
    if (iso) return `https://flagcdn.com/w40/${iso}.png`;
  }
  return void 0;
}
var BILINGUAL_TEAM_ALIASES = {
  espana: ["espana", "spain"],
  francia: ["francia", "france"],
  italia: ["italia", "italy"],
  inglaterra: ["inglaterra", "england"],
  alemania: ["alemania", "germany"],
  paises_bajos: ["paises bajos", "holanda", "netherlands"],
  escocia: ["escocia", "scotland"],
  gales: ["gales", "wales"],
  suiza: ["suiza", "switzerland"],
  suecia: ["suecia", "sweden"],
  dinamarca: ["dinamarca", "denmark"],
  noruega: ["noruega", "norway"],
  polonia: ["polonia", "poland"],
  turquia: ["turquia", "turkey", "turkiye"],
  grecia: ["grecia", "greece"],
  hungria: ["hungria", "hungary"],
  belgica: ["belgica", "belgium"],
  croacia: ["croacia", "croatia"],
  republica_checa: ["republica checa", "chequia", "czech", "czechia"],
  letonia: ["letonia", "latvia"],
  finlandia: ["finlandia", "finland"],
  bielorrusia: ["bielorrusia", "belarus"],
  eslovaquia: ["eslovaquia", "slovakia"],
  eslovenia: ["eslovenia", "slovenia"],
  islandia: ["islandia", "iceland"],
  irlanda: ["irlanda", "ireland"],
  ucrania: ["ucrania", "ukraine"],
  rumania: ["rumania", "romania"],
  rusia: ["rusia", "russia"],
  chipre: ["chipre", "cyprus"],
  estados_unidos: ["estados unidos", "usa", "united states"],
  brasil: ["brasil", "brazil"],
  marruecos: ["marruecos", "morocco"],
  argelia: ["argelia", "algeria"],
  egipto: ["egipto", "egypt"],
  tunez: ["tunez", "tunisia"],
  camerun: ["camerun", "cameroon"],
  costa_de_marfil: ["costa de marfil", "ivory coast", "cote divoire"],
  sudafrica: ["sudafrica", "south africa"],
  japon: ["japon", "japan"],
  corea_del_sur: ["corea del sur", "south korea", "korea"],
  vienna: ["vienna", "austria wien", "viena", "fkv"],
  viena: ["vienna", "austria wien", "viena"],
  austria_wien: ["austria wien", "vienna", "viena", "austria vienna"],
  austria_vienna: ["austria wien", "vienna", "viena", "austria vienna"],
  koge: ["koge", "hb koge", "hb koege", "koge kvinder"],
  hb_koge: ["hb koge", "koge", "hb koege", "koge kvinder"],
  paris_fc: ["paris fc", "paris", "pfc"],
  lyon: ["lyon", "olympique lyonnais", "ol lyon"],
  servette: ["servette", "servette chenois"],
  bayern: ["bayern", "bayern munich", "bayern munchen"],
  bayern_munich: ["bayern", "bayern munich", "bayern munchen"],
  bayern_munchen: ["bayern", "bayern munich", "bayern munchen"],
  celta: ["celta", "celta de vigo", "celta vigo"],
  celta_vigo: ["celta", "celta de vigo", "celta vigo"],
  osasuna: ["osasuna", "ca osasuna"],
  betis: ["betis", "real betis"],
  sevilla: ["sevilla", "sevilla fc"],
  valencia: ["valencia", "valencia cf"],
  espanyol: ["espanyol", "rcd espanyol"],
  mallorca: ["mallorca", "rcd mallorca"],
  man_utd: ["manchester united", "manchester utd", "man utd"],
  manchester_utd: ["manchester united", "manchester utd", "man utd"],
  manchester_united: ["manchester united", "manchester utd", "man utd"],
  man_city: ["manchester city", "man city"],
  manchester_city: ["manchester city", "man city"],
  spurs: ["tottenham", "tottenham hotspur", "spurs"],
  tottenham: ["tottenham", "tottenham hotspur", "spurs"],
  tottenham_hotspur: ["tottenham", "tottenham hotspur", "spurs"],
  nottm_forest: ["nottingham forest", "nottm forest", "forest"],
  nottingham_forest: ["nottingham forest", "nottm forest", "forest"],
  wolves: ["wolverhampton", "wolverhampton wanderers", "wolves"],
  wolverhampton: ["wolverhampton", "wolverhampton wanderers", "wolves"],
  wolverhampton_wanderers: ["wolverhampton", "wolverhampton wanderers", "wolves"],
  brighton: ["brighton", "brighton and hove albion", "brighton hove"],
  newcastle: ["newcastle", "newcastle united", "newcastle utd"],
  newcastle_united: ["newcastle", "newcastle united", "newcastle utd"],
  west_ham: ["west ham", "west ham united"],
  aston_villa: ["aston villa", "villa"],
  crystal_palace: ["crystal palace", "palace"],
  hull: ["hull city", "hull"],
  hull_city: ["hull city", "hull"],
  leeds: ["leeds", "leeds united"],
  barcelona: ["barcelona", "fc barcelona", "fc barcelone", "barcelone", "barca"],
  fc_barcelona: ["barcelona", "fc barcelona", "fc barcelone", "barcelone", "barca"],
  fc_barcelone: ["barcelona", "fc barcelona", "fc barcelone", "barcelone", "barca"],
  barcelone: ["barcelona", "fc barcelona", "fc barcelone", "barcelone", "barca"],
  r_sociedad: ["real sociedad", "r sociedad"],
  real_sociedad: ["real sociedad", "r sociedad"],
  r_oviedo: ["real oviedo", "oviedo"],
  real_oviedo: ["real oviedo", "oviedo"],
  deportivo: ["deportivo", "deportivo la coruna", "deportivo a coruna"],
  alaves: ["alaves", "deportivo alaves"],
  deportivo_alaves: ["alaves", "deportivo alaves"],
  atletico: ["atletico madrid", "atletico de madrid", "atletico", "at madrid"],
  atl_madrid: ["atletico madrid", "atletico de madrid", "atletico"],
  atletico_madrid: ["atletico madrid", "atletico de madrid", "atletico"],
  athletic: ["athletic club", "athletic bilbao", "athletic"],
  athletic_club: ["athletic club", "athletic bilbao", "athletic"],
  ath_bilbao: ["athletic club", "athletic bilbao", "athletic"],
  rayo: ["rayo vallecano", "rayo"],
  rayo_vallecano: ["rayo vallecano", "rayo"],
  psg: ["paris saint germain", "paris st germain", "psg"],
  paris_saint_germain: ["paris saint germain", "paris st germain", "psg"],
  inter: ["inter", "inter milan", "internazionale"],
  inter_milan: ["inter", "inter milan", "internazionale"],
  milan: ["milan", "ac milan"],
  ac_milan: ["milan", "ac milan"],
  frankfurt: ["eintracht frankfurt", "frankfurt"],
  eintracht_frankfurt: ["eintracht frankfurt", "frankfurt"],
  stuttgart: ["vfb stuttgart", "stuttgart"],
  vfb_stuttgart: ["vfb stuttgart", "stuttgart"],
  sporting: ["sporting cp", "sporting lisbon", "sporting"],
  sporting_cp: ["sporting cp", "sporting lisbon", "sporting"],
  america_de_cali: ["america de cali", "america cali", "cd america"],
  america_cali: ["america de cali", "america cali", "cd america"],
  millonarios: ["millonarios", "millonarios fc"]
};
var GENERIC_TEAM_STOPWORDS = /* @__PURE__ */ new Set([
  "fc",
  "cf",
  "sc",
  "ac",
  "cd",
  "ud",
  "sd",
  "ca",
  "rc",
  "rcd",
  "club",
  "real",
  "united",
  "city",
  "sporting",
  "atletico",
  "deportivo",
  "nacional",
  "union",
  "america",
  "racing",
  "independiente",
  "republica",
  "san",
  "santa",
  "st",
  "al",
  "de",
  "del",
  "la",
  "el",
  "los",
  "las",
  "les",
  "the",
  "madrid",
  "manchester",
  "paris",
  "milan",
  "inter",
  "athletic",
  "barca",
  "women",
  "w",
  "femenino",
  "femenina",
  "fem",
  "feminines",
  "kvinder",
  "damen",
  "frauen",
  "damer",
  "u21",
  "u20",
  "u19",
  "u17",
  "final",
  "finals",
  "semifinal",
  "semifinals",
  "quarterfinal",
  "quarterfinals",
  "octavos",
  "cuartos",
  "round",
  "ronda",
  "matchday",
  "jornada",
  "cup",
  "copa",
  "world",
  "mundial",
  "league",
  "liga",
  "group",
  "grupo",
  "playoff",
  "playoffs",
  "davis",
  "open"
]);
function escapeRegExpTeam(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function hasWholeWordOrPhrase(spaceText, phrase) {
  const clean = String(phrase || "").trim();
  if (!clean) return false;
  return new RegExp(`(?:^|\\s)${escapeRegExpTeam(clean)}(?:$|\\s)`).test(spaceText);
}
function hasAmbiguousClubConflict(boardSpace, candSpace) {
  const bIsRealMadrid = /\breal madrid\b/.test(boardSpace);
  const cIsRealMadrid = /\breal madrid\b/.test(candSpace);
  const bIsAtleti = /\b(?:atletico(?: de)? madrid|atl madrid|at madrid|atleti)\b/.test(boardSpace);
  const cIsAtleti = /\b(?:atletico(?: de)? madrid|atl madrid|at madrid|atleti)\b/.test(candSpace);
  if (bIsRealMadrid && cIsAtleti && !cIsRealMadrid || cIsRealMadrid && bIsAtleti && !bIsRealMadrid) {
    return true;
  }
  const bIsManUtd = /\b(?:manchester united|manchester utd|man utd)\b/.test(boardSpace);
  const cIsManUtd = /\b(?:manchester united|manchester utd|man utd)\b/.test(candSpace);
  const bIsManCity = /\b(?:manchester city|man city)\b/.test(boardSpace);
  const cIsManCity = /\b(?:manchester city|man city)\b/.test(candSpace);
  if (bIsManUtd && cIsManCity || cIsManUtd && bIsManCity) return true;
  const bIsInter = /\b(?:inter milan|internazionale)\b|^inter$/.test(boardSpace);
  const cIsInter = /\b(?:inter milan|internazionale)\b|^inter$/.test(candSpace);
  const bIsAcMilan = /\bac milan\b|^milan$/.test(boardSpace);
  const cIsAcMilan = /\bac milan\b|^milan$/.test(candSpace);
  if (bIsInter && cIsAcMilan || cIsInter && bIsAcMilan) return true;
  const bIsPsg = /\b(?:psg|paris saint germain|paris st germain|paris sg)\b/.test(boardSpace);
  const cIsPsg = /\b(?:psg|paris saint germain|paris st germain|paris sg)\b/.test(candSpace);
  const bIsParisFc = /\bparis fc\b|\bpfc\b/.test(boardSpace);
  const cIsParisFc = /\bparis fc\b|\bpfc\b/.test(candSpace);
  if (bIsPsg && cIsParisFc || cIsPsg && bIsParisFc) return true;
  const bIsVillarreal = /\bvillarreal\b/.test(boardSpace);
  const cIsVillarreal = /\bvillarreal\b/.test(candSpace);
  const bIsVilla = /\b(?:aston )?villa\b/.test(boardSpace);
  const cIsVilla = /\b(?:aston )?villa\b/.test(candSpace);
  if (bIsVillarreal && cIsVilla && !cIsVillarreal || cIsVillarreal && bIsVilla && !bIsVillarreal) {
    return true;
  }
  const bIsWomen = /\b(?:women|femenino|femenina|femeni|fem|kvinder|damen|frauen|damer)\b/.test(boardSpace);
  const cIsWomen = /\b(?:women|femenino|femenina|femeni|fem|kvinder|damen|frauen|damer)\b/.test(candSpace);
  if (bIsWomen !== cIsWomen && (cIsWomen || bIsWomen)) {
    if (/\b(?:barcelona|real madrid|atletico|arsenal|chelsea|bayern|lyon|psg|manchester|juventus|roma|milan)\b/.test(boardSpace)) {
      return true;
    }
  }
  return false;
}
function doesSingleTeamMatchCandidate(boardTeamRaw, candidateSideRaw) {
  const boardSlug = normalizeTeamToken(boardTeamRaw);
  const candSlug = normalizeTeamToken(candidateSideRaw);
  const candSpace = candSlug.replace(/_/g, " ");
  const boardSpace = boardSlug.replace(/_/g, " ");
  if (!boardSpace || !candSpace) return false;
  if (hasAmbiguousClubConflict(boardSpace, candSpace)) return false;
  if (candSpace === boardSpace || hasWholeWordOrPhrase(candSpace, boardSpace) || hasWholeWordOrPhrase(boardSpace, candSpace)) {
    if (GENERIC_TEAM_STOPWORDS.has(candSpace) || GENERIC_TEAM_STOPWORDS.has(boardSpace)) {
      return candSpace === boardSpace;
    }
    return true;
  }
  const boardAliases = BILINGUAL_TEAM_ALIASES[boardSlug];
  if (boardAliases && boardAliases.some(
    (al) => candSpace === al || hasWholeWordOrPhrase(candSpace, al) || hasWholeWordOrPhrase(al, candSpace)
  )) {
    return true;
  }
  const candAliases = BILINGUAL_TEAM_ALIASES[candSlug];
  if (candAliases && candAliases.some(
    (al) => boardSpace === al || hasWholeWordOrPhrase(boardSpace, al) || hasWholeWordOrPhrase(al, boardSpace)
  )) {
    return true;
  }
  const distinctiveTokens = boardSpace.split(" ").filter((w) => w.length >= 4 && !GENERIC_TEAM_STOPWORDS.has(w));
  if (distinctiveTokens.length === 0) return false;
  return distinctiveTokens.some((tok) => {
    const aliasList = BILINGUAL_TEAM_ALIASES[tok] || [tok];
    return aliasList.some((al) => hasWholeWordOrPhrase(candSpace, al));
  });
}
function doesScrapedEventMatchFixture(homeTeam, awayTeam, scrapedEvent) {
  if (scrapedEvent.homeTeam && scrapedEvent.awayTeam) {
    return doesSingleTeamMatchCandidate(homeTeam, scrapedEvent.homeTeam) && doesSingleTeamMatchCandidate(awayTeam, scrapedEvent.awayTeam) || doesSingleTeamMatchCandidate(homeTeam, scrapedEvent.awayTeam) && doesSingleTeamMatchCandidate(awayTeam, scrapedEvent.homeTeam);
  }
  const rawTitle = String(scrapedEvent.title || "");
  const parts = rawTitle.split(/\s+(?:vs\.?|v\.?|-|contra)\s+/i);
  if (parts.length >= 2) {
    const sideA = parts[0].trim();
    const sideB = parts.slice(1).join(" ").trim();
    return doesSingleTeamMatchCandidate(homeTeam, sideA) && doesSingleTeamMatchCandidate(awayTeam, sideB) || doesSingleTeamMatchCandidate(homeTeam, sideB) && doesSingleTeamMatchCandidate(awayTeam, sideA);
  }
  return false;
}
function resolvePreferredSportsTrackLang(appLang) {
  const clean = String(appLang || "es").toLowerCase().trim();
  if (clean === "en" || clean.startsWith("en-")) return "EN";
  if (clean === "zh" || clean.startsWith("zh-")) return "ZH";
  return "ES";
}
var NON_FIRST_TEAM_TOKEN_RE = /(^|_)(b|c|w|ii|iii|u17|u19|u20|u21|u23|sub_?\d+|castilla|barca_atletic|atletic|madrileno|juvenil|femenino|femenina|femeni|women|woman|sc|guayaquil|ecuador|san_luis|mineiro|nacional|paranaense|tucuman|futsal|baloncesto|basketball)($|_)/;
function isFeaturedSpanishClubMatch(homeTeam, awayTeam, leagueSlugOrName) {
  const compTok = normalizeTeamToken(leagueSlugOrName || "");
  if (compTok && /(ecu_|conmebol_|liga_pro|copa_ecuador|barcelona_sc|guayaquil|femenin|women|u17|u19|u20|u21|u23|juvenil|futsal|basketball|baloncesto|euroliga|acb)/.test(
    compTok
  )) {
    return false;
  }
  const checkFeaturedSide = (rawTeam) => {
    const tok = normalizeTeamToken(rawTeam);
    if (!tok || NON_FIRST_TEAM_TOKEN_RE.test(tok)) return false;
    if (tok.includes("espanyol") || tok.includes("athletic")) return false;
    return /^(fc_)?barcelona$/.test(tok) || /^(fc_)?barca$/.test(tok) || /^real_madrid(_cf)?$/.test(tok) || /^(club_)?atletico(_de)?_madrid$|^atl_madrid$/.test(tok) || /(^|_)(espana|spain|seleccion_espanola|seleccion_de_espana|la_roja)($|_)/.test(tok);
  };
  return checkFeaturedSide(homeTeam) || checkFeaturedSide(awayTeam);
}
function sortTracksWithDaznPriority(tracks, leagueSlug, preferredLang = "ES") {
  const slugLower = String(leagueSlug || "").toLowerCase();
  const isLaLiga = slugLower === "esp.1";
  const isPremier = slugLower === "eng.1";
  const sorted = tracks.map((tr, idx) => {
    const idLow = String(tr.id || "").toLowerCase();
    const lbl = String(tr.label || "").toLowerCase();
    const srcLow = String(tr.resolvedStreamUrl || tr.sourceUrl || "").toLowerCase();
    const trLang = String(tr.lang || "").toUpperCase();
    const isHk = trLang === "HK" || /\b(?:now\s*tv|now\s*sports|now\s*player|bein.*hk|hong\s*kong|tvb|viutv|rthk|hoy)\b|香港|翡翠|明珠|粵語|廣東話/.test(
      lbl
    );
    const isTw = trLang === "TW" || /\b(?:elta|hami\s*video|dazn.*taiwan|taiwan|taiw[aá]n|eleven.*tw|videoland|mod)\b|愛爾達|緯來|博斯|繁體|台灣|臺灣/.test(
      lbl
    );
    const isZh = trLang === "ZH" || /中文|汉语|国语|cctv|风云|广东|btv|央视|东方|湖南|浙江|江苏|咪咕|migu|五星|体育|gdty|fyzq|tjtv/.test(
      lbl
    );
    const isEn = trLang === "EN" || /\(uk\)|\buk\b|sky sports|talksport|cbs sports|fifa\+|eurosport.*uk/i.test(lbl);
    const isDaznLaLiga = /\bdazn\b.*la\s*liga/.test(lbl);
    const isDazn = /\bdazn\b/.test(lbl);
    const isMovistar = /\bmovistar\b|\bm\+|\bla\s*liga\s*(?:tv|fhd|hd|1|2)\b/i.test(lbl);
    const isRtve = /\bla 1\b|\bteledeporte\b|\brtve\b/.test(lbl);
    const isEs = trLang === "ES" || trLang === "CAT" || !trLang && !isZh && !isEn && !isHk && !isTw;
    const isEpgVerifiedTrack = idLow.includes("-epg-") || lbl.includes("oficial \xB7 gu\xEDa tv");
    const isRbtvBackup = idLow.includes("-rbtv-") || lbl.startsWith("rbtv+");
    const isScrapedUnverified = /-live-\d+$/.test(idLow) || idLow.startsWith("sxhd-");
    const isDirectNative = tr.resolverType === "tdt_hls" || tr.resolverType === "direct_hls";
    const isWarmProviderServer = idLow.startsWith("xt-") || idLow.includes("-xt-") || srcLow.startsWith("/api/providers/live/") || srcLow.startsWith("/api/iptv/live/");
    const isOfficialTdt = isDirectNative && /(?:rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus|rmtv\.akamaized\.net)/i.test(srcLow);
    const isScraperHost = /(?:footunder\.online|streamxhd\.sbs|streamxhd1\.com|tilinhd|rojadirecta)/i.test(srcLow) || tr.resolverType === "sports_channel";
    const rawTitlePart = lbl.split(" \xB7 ")[0] || lbl;
    const qualityLower = String(tr.quality || "").toLowerCase();
    const mseRiskPenalty = isWarmProviderServer && (/\b(?:hevc|h\.?265|x265|raw)\b/i.test(lbl) || /^(?:4k|2160p?|uhd)\b/i.test(qualityLower) || /(?:\b4k\b|\buhd\b|\b2160p?\b|\|4k\|)/i.test(rawTitlePart)) ? 1 : 0;
    const qualityScore = inferProviderQualityMeta(String(tr.quality || tr.label || "")).score;
    const isMovistarChampions = /(?:m\+|movistar)\s*(?:liga\s*de\s*campeones|lcampeons|campeones)|\bliga\s*de\s*campeones\b|\blcampeons\b/i.test(
      lbl
    );
    const isMovistarPlus = /\b(?:movistar\s*plus\+?|m\+\s*plus|m\+\s*2\s*plus)\b/i.test(lbl);
    const isChampionsOrEuropa = slugLower.includes("champions") || slugLower.includes("europa");
    let tier = 6;
    if (preferredLang === "EN") {
      const isSkyPl = /sky sports premier league/.test(lbl);
      const isSky = /sky sports/.test(lbl);
      if (isEn) {
        if (isPremier && isSkyPl) tier = 0;
        else if (isSky) tier = 1;
        else tier = 2;
      } else if (isEs) {
        tier = 3;
      } else if (isHk || isTw) {
        tier = 4;
      } else {
        tier = 5;
      }
    } else if (preferredLang === "ZH") {
      if (isZh) {
        tier = /cctv|风云/.test(lbl) ? 0 : 1;
      } else if (isHk || isTw) {
        tier = 2;
      } else if (isEs) {
        tier = 3;
      } else if (isEn) {
        tier = 4;
      } else {
        tier = 5;
      }
    } else {
      if (isChampionsOrEuropa) {
        tier = isMovistarChampions ? 0 : isMovistarPlus ? 1 : isMovistar ? 2 : isDazn ? 3 : isRtve ? 4 : isEs ? 5 : isEn ? 6 : 7;
      } else if (isLaLiga) {
        tier = isDaznLaLiga ? 0 : isDazn ? 1 : isMovistar ? 2 : isEs ? 3 : isEn ? 4 : isHk || isTw ? 5 : 6;
      } else if (slugLower.startsWith("uefa.nations") || slugLower.startsWith("fifa.") || slugLower.startsWith("uefa.euro")) {
        tier = isRtve ? 0 : isDazn ? 1 : isMovistar ? 2 : isEs ? 3 : isEn ? 4 : isHk || isTw ? 5 : 6;
      } else {
        tier = isDazn ? 0 : isMovistar ? 1 : isRtve ? 2 : isEs ? 3 : isEn ? 4 : isHk || isTw ? 5 : 6;
      }
    }
    const langBucket = preferredLang === "EN" ? isEn ? 0 : isEs ? 1 : 2 : preferredLang === "ZH" ? isZh ? 0 : isHk || isTw ? 1 : isEs ? 2 : 3 : isEs ? 0 : isEn ? 1 : 2;
    if (isRbtvBackup) {
      if (preferredLang === "EN") {
        tier = Math.max(tier, isEn ? 2 : 3);
      } else {
        tier = Math.max(tier, isEn ? 4 : 3);
      }
    }
    const sourceTrustRank = isRbtvBackup ? 4 : isOfficialTdt || isWarmProviderServer ? 0 : isDirectNative && !isScraperHost ? 1 : isEpgVerifiedTrack || isScraperHost ? isScrapedUnverified ? 3 : 2 : isScrapedUnverified ? 3 : 1;
    return {
      tr,
      langBucket,
      tier,
      sourceTrustRank,
      mseRiskPenalty,
      rbtvPenalty: isRbtvBackup ? 1 : 0,
      directBonus: isDirectNative ? 0 : 1,
      qualityScore,
      idx
    };
  }).sort(
    (a, b) => a.rbtvPenalty - b.rbtvPenalty || a.langBucket - b.langBucket || a.sourceTrustRank - b.sourceTrustRank || a.mseRiskPenalty - b.mseRiskPenalty || a.tier - b.tier || a.directBonus - b.directBonus || b.qualityScore - a.qualityScore || a.idx - b.idx
  );
  const interleaved = [];
  let cursor = 0;
  while (cursor < sorted.length) {
    const head = sorted[cursor];
    let end = cursor + 1;
    while (end < sorted.length && sorted[end].rbtvPenalty === head.rbtvPenalty && sorted[end].langBucket === head.langBucket && sorted[end].sourceTrustRank === head.sourceTrustRank && sorted[end].mseRiskPenalty === head.mseRiskPenalty && sorted[end].tier === head.tier) {
      end += 1;
    }
    if (end - cursor > 2 && head.sourceTrustRank === 0) {
      const bucket = sorted.slice(cursor, end);
      const queues = /* @__PURE__ */ new Map();
      const queueOrder = [];
      bucket.forEach((entry, k) => {
        const src = String(entry.tr.resolvedStreamUrl || entry.tr.sourceUrl || "");
        const provMatch = src.match(/^\/api\/providers\/live\/([^/]+)\//);
        const provKey = provMatch ? decodeURIComponent(provMatch[1]).toLowerCase() : `other-${k}`;
        let list = queues.get(provKey);
        if (!list) {
          list = [];
          queues.set(provKey, list);
          queueOrder.push(provKey);
        }
        list.push(entry);
      });
      if (queueOrder.length > 1) {
        let addedAny = true;
        while (addedAny) {
          addedAny = false;
          for (const pk of queueOrder) {
            const list = queues.get(pk);
            const nextItem = list.shift();
            if (nextItem) {
              interleaved.push(nextItem);
              addedAny = true;
            }
          }
        }
      } else {
        interleaved.push(...bucket);
      }
    } else {
      for (let i = cursor; i < end; i++) {
        interleaved.push(sorted[i]);
      }
    }
    cursor = end;
  }
  return interleaved.map((x) => x.tr);
}
function cleanDisplayBroadcasterNames(rawNames, maxItems = 2) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const raw of rawNames) {
    let cleaned = String(raw || "").replace(/\s*\(Oficial\s*·\s*Guía\s*TV\)/gi, "").replace(/\bLaLiga TV Bar\b/gi, "").replace(/\bM\+\s*LALIGA HDR\b/gi, "M+ LaLiga").replace(/\bM\+\s*LALIGA\b/gi, "M+ LaLiga").replace(/\bM\+\s*#Vamos Bar\b/gi, "").replace(/\bOrange Fútbol \d+\b/gi, "").replace(/\bReplay(?:\s+YouTube)?\b/gi, "").replace(/\bSky Sports\+ app\b/gi, "").replace(/\bNOW\b/gi, "").replace(/\bSky Sports Main Event UHD\b/gi, "").replace(/\bSky Sports UHD \d+\b/gi, "").replace(/\bPremier Sports Player\b/gi, "Premier Sports").replace(/\s*1080p|\s*720p|\s*HD/gi, "").replace(/\s*\(UK\)/gi, "").trim();
    if (!cleaned) continue;
    if (/^dazn$/i.test(cleaned) && rawNames.some((n) => /dazn\s*(laliga|\d)/i.test(n))) {
      continue;
    }
    const normKey = cleaned.toLowerCase();
    if (seen.has(normKey)) continue;
    seen.add(normKey);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}
function resolveVerifiedSpanishBroadcasterBadge(verifiedSchedule) {
  if (!verifiedSchedule) return null;
  const rawEs = [
    ...verifiedSchedule.esBroadcasterNames,
    ...verifiedSchedule.epgMatches.filter((e) => e.lang === "ES").map((e) => e.channelLabel)
  ];
  if (rawEs.length === 0) return null;
  const joined = rawEs.join(" | ").toLowerCase();
  const hasDazn = /\bdazn\b/i.test(joined);
  const hasMovistar = /\b(movistar|m\+\s*laliga|m\+\s*liga|m\+\s*vamos|hypermotion)\b/i.test(joined);
  const hasRtve = /\b(la 1|teledeporte|rtve|esport3|cuatro|telecinco|la 2)\b/i.test(joined);
  const displayNames = cleanDisplayBroadcasterNames(rawEs, 2);
  if (displayNames.length === 0) return null;
  if (hasRtve && !hasDazn && !hasMovistar) {
    return { name: displayNames.join(" \xB7 "), brand: "rtve", badgeColor: "#38BDF8" };
  }
  if (hasDazn && hasMovistar) {
    return { name: displayNames.join(" \xB7 "), brand: "dazn_mplus", badgeColor: "#F59E0B" };
  }
  if (hasDazn) {
    return { name: displayNames.join(" \xB7 "), brand: "dazn", badgeColor: "#F59E0B" };
  }
  if (hasMovistar) {
    return { name: displayNames.join(" \xB7 "), brand: "movistar", badgeColor: "#00A9E0" };
  }
  return { name: displayNames.join(" \xB7 "), brand: "movistar", badgeColor: "#94A3B8" };
}
function buildVerifiedTvGuideSummary(verifiedSchedule) {
  if (!verifiedSchedule) return { checked: false };
  const es = cleanDisplayBroadcasterNames(
    [
      ...verifiedSchedule.esBroadcasterNames,
      ...verifiedSchedule.epgMatches.filter((e) => e.lang === "ES").map((e) => e.channelLabel)
    ],
    3
  );
  const en = cleanDisplayBroadcasterNames(
    [
      ...verifiedSchedule.enBroadcasterNames,
      ...verifiedSchedule.epgMatches.filter((e) => e.lang === "EN").map((e) => e.channelLabel)
    ],
    3
  );
  const zh = cleanDisplayBroadcasterNames(verifiedSchedule.zhBroadcasterNames, 3);
  const hk = cleanDisplayBroadcasterNames(verifiedSchedule.hkBroadcasterNames || [], 4);
  const tw = cleanDisplayBroadcasterNames(verifiedSchedule.twBroadcasterNames || [], 4);
  return {
    checked: verifiedSchedule.checked,
    ...es.length > 0 ? { es } : {},
    ...en.length > 0 ? { en } : {},
    ...zh.length > 0 ? { zh } : {},
    ...hk.length > 0 ? { hk } : {},
    ...tw.length > 0 ? { tw } : {}
  };
}
function sanitizeScrapedChannelLabel(rawLabel, idx = 1) {
  const lbl = String(rawLabel || "").trim();
  if (!lbl || /^(disney\s*\+?|star\s*\+?|vix\s*\+?|paramount\s*\+?|hbo\s*max|peacock|flow|directv\s*go)$/i.test(lbl)) {
    return `Se\xF1al Directo ${idx} (HD)`;
  }
  return lbl.replace(/\b(disney\s*\+|star\s*\+|vix\s*\+|paramount\s*\+|peacock)\b/gi, "Directo").replace(/\s+/g, " ").trim();
}
function mapConfirmedSpanishBroadcasterToTracks(matchId, broadcasterName, pushTrack, allowServerFallback = false) {
  const b = broadcasterName.toLowerCase();
  if (allowServerFallback && /\bdazn\s*laliga\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-daznll-ultravip`,
      label: "DAZN LaLiga / DAZN 1 FHD \xB7 Ultra VIP",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/ultra-vip/646401.m3u8",
      resolverType: "tdt_hls"
    });
    pushTrack({
      id: `${matchId}-es-daznll-sharkpro`,
      label: "DAZN LaLiga / DAZN 1 FHD \xB7 Shark Pro",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/shark-pro/742789.m3u8",
      resolverType: "tdt_hls"
    });
    pushTrack({
      id: `${matchId}-es-daznll-vod4k`,
      label: "DAZN LaLiga FHD \xB7 VOD 4K",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/vod-4k/397509.m3u8",
      resolverType: "tdt_hls"
    });
    pushTrack({
      id: `${matchId}-es-daznll-sultvo`,
      label: "DAZN LaLiga FHD \xB7 Sult-Vo",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/sult-vo/397509.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (allowServerFallback && /m\+\s*laliga|movistar\s*laliga/.test(b) && !/(?:m\+\s*laliga|movistar\s*laliga)\s*(?:[2-9]|1\d)\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-mlaliga-ultravip`,
      label: "M+ LaLiga FHD \xB7 Ultra VIP",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/ultra-vip/646455.m3u8",
      resolverType: "tdt_hls"
    });
    pushTrack({
      id: `${matchId}-es-mlaliga-vod4k`,
      label: "M+ LaLiga FHD \xB7 VOD 4K",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/vod-4k/397519.m3u8",
      resolverType: "tdt_hls"
    });
    pushTrack({
      id: `${matchId}-es-mlaliga-sharkpro`,
      label: "M+ LaLiga FHD \xB7 Shark Pro",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/shark-pro/729724.m3u8",
      resolverType: "tdt_hls"
    });
    pushTrack({
      id: `${matchId}-es-mlaliga-sultvo`,
      label: "M+ LaLiga FHD \xB7 Sult-Vo",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/sult-vo/397519.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (allowServerFallback && /movistar\s*plus\+|m\+\s*plus|^movistar\+$/.test(b)) {
    pushTrack({
      id: `${matchId}-es-mplus`,
      label: "Movistar Plus+ FHD \xB7 Ultra VIP",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/ultra-vip/646487.m3u8",
      resolverType: "tdt_hls"
    });
    pushTrack({
      id: `${matchId}-es-mplus-bk`,
      label: "Movistar Plus+ HD \xB7 Ultra VIP",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/ultra-vip/646486.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (allowServerFallback && /\bdazn\s*1\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-dazn1-ultravip`,
      label: "DAZN 1 FHD \xB7 Ultra VIP",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/ultra-vip/646401.m3u8",
      resolverType: "tdt_hls"
    });
    pushTrack({
      id: `${matchId}-es-dazn1-sharkpro`,
      label: "DAZN 1 FHD \xB7 Shark Pro",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/shark-pro/742789.m3u8",
      resolverType: "tdt_hls"
    });
    pushTrack({
      id: `${matchId}-es-dazn1-vod4k`,
      label: "DAZN 1 FHD \xB7 VOD 4K",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/vod-4k/397509.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (allowServerFallback && /\bdazn\s*2\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-dazn2`,
      label: "DAZN 2 FHD \xB7 Ultra VIP",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/ultra-vip/646404.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (allowServerFallback && /\bdazn\s*3\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-dazn3`,
      label: "DAZN 3 FHD \xB7 Ultra VIP",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/ultra-vip/646406.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (allowServerFallback && /\bdazn\s*4\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-dazn4`,
      label: "DAZN 4 FHD \xB7 Ultra VIP",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/ultra-vip/646408.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (allowServerFallback && /m\+\s*liga\s*de\s*campeones|movistar.*campeones|m\+\s*campeones/.test(b) && !/(?:liga\s*de\s*campeones|campeones)\s*(?:[2-9]|1\d)\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-mucl-ultravip`,
      label: "M+ Liga de Campeones FHD \xB7 Ultra VIP",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/ultra-vip/692711.m3u8",
      resolverType: "tdt_hls"
    });
    pushTrack({
      id: `${matchId}-es-mucl-vod4k`,
      label: "M+ Liga de Campeones HD \xB7 VOD 4K",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/vod-4k/397489.m3u8",
      resolverType: "tdt_hls"
    });
    pushTrack({
      id: `${matchId}-es-mucl-sultvo`,
      label: "M+ Liga de Campeones HD \xB7 Sult-Vo",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/sult-vo/397489.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (allowServerFallback && /vamos/.test(b) && !/bar/.test(b)) {
    pushTrack({
      id: `${matchId}-es-vamos`,
      label: "Movistar Vamos FHD \xB7 Ultra VIP",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/ultra-vip/346252.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (allowServerFallback && /hypermotion/.test(b)) {
    pushTrack({
      id: `${matchId}-es-mhyper`,
      label: "LaLiga TV Hypermotion FHD \xB7 Ultra VIP",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/ultra-vip/646421.m3u8",
      resolverType: "tdt_hls"
    });
    pushTrack({
      id: `${matchId}-es-mhyper2`,
      label: "LaLiga Hypermotion HD \xB7 VOD 4K",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "/api/providers/live/vod-4k/397469.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (/\bla\s*1\b|rtve\s*1|tve\s*1/.test(b)) {
    pushTrack({
      id: `${matchId}-es-la1`,
      label: "La 1 RTVE 1080p (Oficial)",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (/teledeporte|\btdp\b/.test(b)) {
    pushTrack({
      id: `${matchId}-es-tdp`,
      label: "Teledeporte RTVE HD (Oficial)",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "https://rtvelivestream.rtve.es/rtvesec/tdp/tdp_main.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (/esport\s*3/.test(b)) {
    pushTrack({
      id: `${matchId}-es-esport3`,
      label: "Esport3 HD (Catalunya)",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "https://directes-tv-int.3catdirectes.cat/live-origin/esport3-hls/master.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (/real\s*madrid\s*tv/.test(b)) {
    pushTrack({
      id: `${matchId}-es-rmtv`,
      label: "Real Madrid TV HD",
      lang: "ES",
      quality: "1080p",
      sourceUrl: "https://rmtv.akamaized.net/hls/live/2043153/rmtv-es-web/master.m3u8",
      resolverType: "tdt_hls"
    });
  }
}
function mapConfirmedEnglishBroadcasterToTracks(matchId, broadcasterName, pushTrack, allowServerFallback = false) {
  const b = broadcasterName.toLowerCase();
  if (allowServerFallback && /sky sports|tnt sports/.test(b) && !/tnt\s*sports\s*(?:[2-9]|1\d)\b/.test(b)) {
    const isSkyPremier = /sky\s*sports\s*premier/i.test(broadcasterName);
    pushTrack({
      id: `${matchId}-en-tnt`,
      label: isSkyPremier ? "Sky Sports Premier League / TNT Sports HD \xB7 Shark Pro" : "TNT Sports / UK Football HD \xB7 Shark Pro",
      lang: "EN",
      quality: "1080p",
      sourceUrl: "/api/providers/live/shark-pro/772143.m3u8",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (/fifa\+/.test(b)) {
    pushTrack({
      id: `${matchId}-en-fifaplus`,
      label: "FIFA+ English 1080p",
      lang: "EN",
      quality: "1080p",
      sourceUrl: "https://d2w9q46ikgrcwx.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-of5cbk3sav3w5/v1/sysdata_s_p_a_fifa_7/samsungheadend_us/latest/main/hls/playlist.m3u8",
      resolverType: "tdt_hls"
    });
  }
}
function mapConfirmedChineseBroadcasterToTracks(matchId, broadcasterName, pushTrack) {
  const b = broadcasterName.toLowerCase();
  if (/cctv-?5\+|cctv5\+|体育赛事/.test(b)) {
    pushTrack({
      id: `${matchId}-zh-cctv5p`,
      label: "\u4E2D\u6587\u76F4\u64AD \xB7 CCTV-5+ \u4F53\u80B2\u8D5B\u4E8B",
      lang: "ZH",
      quality: "720p",
      sourceUrl: "http://38.75.136.137:98/gslb/dsdqbv/cctv5p.m3u8?auth=test20251009",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (/cctv-?5|cctv5/.test(b)) {
    pushTrack({
      id: `${matchId}-zh-cctv5`,
      label: "\u4E2D\u6587\u76F4\u64AD \xB7 CCTV-5 \u4F53\u80B2 HD",
      lang: "ZH",
      quality: "1080p",
      sourceUrl: "http://38.75.136.137:98/gslb/dsdqbv/cctv5hd.m3u8?auth=test20251009",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (/cctv-?16|cctv16/.test(b)) {
    pushTrack({
      id: `${matchId}-zh-cctv16`,
      label: "\u4E2D\u6587\u76F4\u64AD \xB7 CCTV-16 HD",
      lang: "ZH",
      quality: "720p",
      sourceUrl: "http://38.75.136.137:98/gslb/dsdqbv/cctv16hd.m3u8?auth=test20251009",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (/风云足球/.test(b)) {
    pushTrack({
      id: `${matchId}-zh-fyzq`,
      label: "\u4E2D\u6587\u76F4\u64AD \xB7 \u98CE\u4E91\u8DB3\u7403 1080p",
      lang: "ZH",
      quality: "1080p",
      sourceUrl: "http://38.75.136.137:98/gslb/dsdqpub/fyzq.m3u8?auth=testpub",
      resolverType: "tdt_hls"
    });
    return;
  }
  if (/广东体育/.test(b)) {
    pushTrack({
      id: `${matchId}-zh-gdty`,
      label: "\u7CA4/\u4E2D\u6587 \xB7 \u5E7F\u4E1C\u4F53\u80B2 HD",
      lang: "ZH",
      quality: "720p",
      sourceUrl: "http://38.75.136.137:98/gslb/dsdqpub/gdty.m3u8?auth=testpub",
      resolverType: "tdt_hls"
    });
  }
}
function buildFootballMatchChannels(params) {
  const {
    matchId,
    homeTeam,
    awayTeam,
    statusState,
    league,
    scrapedMatches,
    kickoffMs,
    preferredLang = "ES",
    verifiedSchedule
  } = params;
  if (statusState === "finished") return [];
  const channels = [];
  const seenUrls = /* @__PURE__ */ new Set();
  const pushTrack = (track) => {
    const rawUrl = String(track.sourceUrl || "").trim();
    if (!rawUrl || seenUrls.has(rawUrl)) return;
    if (track.resolverType === "web_embed" || /(?:vidrock|vidsrc|2embed|vidfast|vidlink|embed|streamxhd\.sbs|streamxhd1\.com|footunder\.online|tilinhd|rojadirecta)/i.test(rawUrl)) {
      return;
    }
    if (/\bnow\s*(?:tv|sports|player|63\d|64\d)\b/i.test(String(track.label || ""))) {
      return;
    }
    if (/(?:^|[^0-9])1001(?:[^0-9]|$)/i.test(String(track.label || "")) || /\b1001\b/i.test(rawUrl)) {
      return;
    }
    seenUrls.add(rawUrl);
    channels.push(track);
  };
  const targetKickoff = kickoffMs && kickoffMs > 0 ? kickoffMs : Date.now();
  const isTargetYouthFixture = /\b(?:youth\s*league|u-?1[6-9]|u-?2[0-3]|sub-?\s*1[6-9]|sub-?\s*2[0-3]|juvenil)\b/i.test(
    `${league.slug || ""} ${league.leagueName || ""} ${homeTeam} ${awayTeam}`
  );
  const epgMatches = verifiedSchedule?.epgMatches && verifiedSchedule.epgMatches.length > 0 ? verifiedSchedule.epgMatches : findEpgVerifiedBroadcastersForFixture(homeTeam, awayTeam, targetKickoff);
  for (const xtEvent of findWarmMatchEventTracks({
    homeTeam,
    awayTeam,
    kickoffMs: targetKickoff,
    preferredLangs: [preferredLang],
    limit: 10,
    matchesFixtureTitle: (title) => {
      if (!isTargetYouthFixture && /\b(?:youth\s*league|u-?1[6-9]|u-?2[0-3]|juvenil)\b/i.test(title)) {
        return false;
      }
      return doesScrapedEventMatchFixture(homeTeam, awayTeam, { title });
    }
  })) {
    pushTrack({
      ...xtEvent,
      id: `${matchId}-${xtEvent.id}`
    });
  }
  const allEsNames = [
    ...verifiedSchedule?.esBroadcasterNames || [],
    ...epgMatches.filter((e) => e.lang === "ES").map((e) => e.channelLabel)
  ];
  if (allEsNames.length > 0) {
    const esKeywords = allEsNames.flatMap((name) => {
      const low = name.toLowerCase();
      const numMatch = low.match(/\b([2-9]|1\d)\b/);
      const numSuffix = numMatch ? numMatch[1] : "";
      if (/dazn\s*la\s*liga/.test(low)) {
        return numSuffix ? [`dazn laliga ${numSuffix}`, `dazn la liga ${numSuffix}`] : ["dazn laliga", "dazn la liga", "dazn 1", "m+ laliga"];
      }
      if (/m\+\s*la\s*liga|movistar\s*la\s*liga/.test(low)) {
        return numSuffix ? [
          `m+ laliga ${numSuffix}`,
          `m+ la liga ${numSuffix}`,
          `movistar laliga ${numSuffix}`,
          `movistar la liga ${numSuffix}`,
          `laliga ${numSuffix}`,
          `la liga ${numSuffix}`
        ] : [
          "m+ laliga",
          "m+ la liga",
          "movistar laliga",
          "movistar la liga",
          "laliga tv",
          "la liga tv",
          "es: la liga"
        ];
      }
      if (/copa\s*del\s*rey/.test(low)) {
        return ["m+ copa del rey", "copa del rey", "movistar copa del rey", "la 1", "teledeporte"];
      }
      if (/campeones/.test(low)) {
        return numSuffix ? [`liga de campeones ${numSuffix}`, `lcampeons ${numSuffix}`, `campeones ${numSuffix}`] : ["liga de campeones", "lcampeons", "m+ campeones", "movistar liga de campeones"];
      }
      if (/hypermotion/.test(low)) {
        return numSuffix ? [`hypermotion ${numSuffix}`] : ["hypermotion", "laliga smartbank"];
      }
      if (/dazn\s*[1-4]/.test(low)) return [low.replace(/\s+/g, " ").trim()];
      if (/vamos/.test(low)) return numSuffix ? [`vamos ${numSuffix}`] : ["movistar vamos", "vamos"];
      if (/movistar\s*plus|m\+\s*plus|movistar\+|#0/.test(low)) return ["movistar plus", "m+ plus", "m+ 2 plus", "m+"];
      if (/\bgol\b|gol\s*play|gol\s*mundial/.test(low)) return ["gol play", "gol mundial", "gol"];
      if (/la 1/.test(low)) return ["la 1", "tve 1"];
      if (/teledeporte|\btdp\b/.test(low)) return ["teledeporte", "tdp"];
      return [name];
    });
    for (const xt of findWarmSportsChannelTracks(esKeywords, ["ES"], 16, true)) {
      pushTrack({
        ...xt,
        id: `${matchId}-${xt.id}`
      });
    }
  }
  for (const epgMatch of epgMatches) {
    pushTrack({
      id: `${matchId}-epg-${epgMatch.channelId}`,
      label: `${epgMatch.channelLabel} (Gu\xEDa TV)`,
      lang: epgMatch.lang,
      quality: "1080p",
      sourceUrl: epgMatch.sourceUrl,
      resolverType: epgMatch.resolverType
    });
  }
  for (const esName of verifiedSchedule?.esBroadcasterNames || []) {
    mapConfirmedSpanishBroadcasterToTracks(matchId, esName, pushTrack, true);
  }
  const enNames = verifiedSchedule?.enBroadcasterNames || [];
  if (enNames.length > 0) {
    for (const xt of findWarmSportsChannelTracks(enNames, ["EN"], 6, true)) {
      pushTrack({
        ...xt,
        id: `${matchId}-${xt.id}`
      });
    }
  }
  for (const enName of enNames) {
    mapConfirmedEnglishBroadcasterToTracks(matchId, enName, pushTrack, true);
  }
  for (const hkName of verifiedSchedule?.hkBroadcasterNames || []) {
    if (/\bnow\s*(?:tv|sports|player|63\d|64\d)\b/i.test(hkName)) continue;
    for (const xt of findWarmAsianBroadcasterTracks(hkName, matchId, "HK")) {
      pushTrack(xt);
    }
  }
  for (const twName of verifiedSchedule?.twBroadcasterNames || []) {
    for (const xt of findWarmAsianBroadcasterTracks(twName, matchId, "TW")) {
      pushTrack(xt);
    }
  }
  const confirmedZhNames = verifiedSchedule?.zhBroadcasterNames || [];
  for (const zhName of confirmedZhNames) {
    mapConfirmedChineseBroadcasterToTracks(matchId, zhName, pushTrack);
  }
  if (confirmedZhNames.length > 0) {
    for (const xt of findWarmSportsChannelTracks(confirmedZhNames, ["ZH"], 4, true)) {
      pushTrack({
        ...xt,
        id: `${matchId}-${xt.id}`,
        lang: "ZH"
      });
    }
  }
  const isWarmIptvOrTdtUrl = (tr) => {
    const u = String(tr.sourceUrl || "").trim();
    const isScraperHost = /(?:streamxhd\.sbs|streamxhd1\.com|footunder\.online|tilinhd\.lol|rojadirecta|rbtv)/i.test(u);
    return !isScraperHost && tr.resolverType !== "sports_channel" && (/^\/api\/(?:providers\/live|iptv\/live|belix\/stream)\//i.test(u) || tr.resolverType === "tdt_hls" && (tr.lang === "ES" || tr.lang === "EN"));
  };
  const slugForFallback = String(league.slug || "").toLowerCase();
  const hasEsIptvYet = channels.some((tr) => tr.lang === "ES" && isWarmIptvOrTdtUrl(tr));
  const hasEnIptvYet = channels.some((tr) => tr.lang === "EN" && isWarmIptvOrTdtUrl(tr));
  if (!hasEsIptvYet && !(verifiedSchedule?.esBroadcasterNames && verifiedSchedule.esBroadcasterNames.length > 0)) {
    let leagueEsKeywords = [];
    if (slugForFallback === "esp.1") {
      leagueEsKeywords = ["dazn laliga", "dazn la liga", "dazn 1", "m+ laliga", "movistar laliga", "laliga tv"];
    } else if (slugForFallback === "esp.2") {
      leagueEsKeywords = ["hypermotion", "laliga hypermotion"];
    } else if (slugForFallback.includes("copa_del_rey") || slugForFallback.includes("super_cup")) {
      leagueEsKeywords = ["m+ copa del rey", "copa del rey", "m+ plus", "movistar plus", "vamos", "la 1", "teledeporte", "gol"];
    } else if (slugForFallback === "eng.1") {
      leagueEsKeywords = ["dazn 1", "dazn 2", "dazn 3", "dazn 4", "m+ plus", "movistar plus"];
    } else if (slugForFallback.startsWith("eng.")) {
      leagueEsKeywords = ["dazn 1", "dazn 2", "m+ plus", "vamos"];
    } else if (slugForFallback.includes("champions")) {
      leagueEsKeywords = ["liga de campeones", "lcampeons", "m+ plus", "movistar plus", "dazn 1", "dazn 2"];
    } else if (slugForFallback.includes("europa")) {
      leagueEsKeywords = ["liga de campeones", "lcampeons", "m+ plus", "vamos", "gol"];
    } else if (slugForFallback === "ita.1" || slugForFallback === "ger.1" || slugForFallback === "fra.1") {
      leagueEsKeywords = ["dazn 1", "dazn 2", "vamos", "m+ plus"];
    }
    if (leagueEsKeywords.length > 0) {
      for (const xt of findWarmSportsChannelTracks(leagueEsKeywords, ["ES"], 10, true)) {
        pushTrack({
          ...xt,
          id: `${matchId}-${xt.id}`
        });
      }
    }
  }
  if (!hasEnIptvYet && (slugForFallback.startsWith("eng.") || slugForFallback.includes("champions") || slugForFallback === "esp.1")) {
    const leagueEnKeywords = slugForFallback === "eng.1" ? ["sky sports premier league", "sky sports football", "tnt sports 1", "tnt sports 2", "sky sports main event"] : slugForFallback.startsWith("eng.") ? ["tnt sports 1", "tnt sports 2", "sky sports football", "itv 1", "bbc one"] : slugForFallback.includes("champions") ? ["tnt sports 1", "tnt sports 2", "tnt sports 3"] : ["premier sports 1", "laliga tv uk"];
    for (const xt of findWarmSportsChannelTracks(leagueEnKeywords, ["EN"], 6, true)) {
      pushTrack({
        ...xt,
        id: `${matchId}-${xt.id}`
      });
    }
  }
  const isPrimaryIptvOrTdtTrack = (tr) => {
    const u = String(tr.sourceUrl || "").trim();
    const isScraperHost = /(?:streamxhd\.sbs|streamxhd1\.com|footunder\.online|tilinhd\.lol|rojadirecta|rbtv)/i.test(u);
    return !isScraperHost && tr.resolverType !== "sports_channel" && (/^\/api\/(?:providers\/live|iptv\/live|belix\/stream)\//i.test(u) || tr.resolverType === "tdt_hls" && (tr.lang === "ES" || tr.lang === "EN"));
  };
  const hasPrimaryEsIptv = channels.some((tr) => tr.lang === "ES" && isPrimaryIptvOrTdtTrack(tr));
  const hasPrimaryEnIptv = channels.some((tr) => tr.lang === "EN" && isPrimaryIptvOrTdtTrack(tr));
  const hasPrimaryIptvOrTdt = hasPrimaryEsIptv || hasPrimaryEnIptv;
  if (!hasPrimaryIptvOrTdt) {
    let feedCounter = 1;
    for (const sm of scrapedMatches) {
      if (sm.is247Channel) continue;
      if (doesScrapedEventMatchFixture(homeTeam, awayTeam, sm)) {
        for (const ch of sm.channels || []) {
          const cleanedLabel = sanitizeScrapedChannelLabel(ch.label, feedCounter++);
          pushTrack({
            id: `${matchId}-live-${channels.length + 1}`,
            label: cleanedLabel,
            lang: ch.lang || "ES",
            quality: ch.quality || "1080p",
            sourceUrl: ch.sourceUrl,
            resolverType: ch.resolverType || "sports_channel"
          });
        }
      }
    }
    if (channels.length > 0) {
      try {
        const nonFootballSportRe = /\b(f1|formula\s*1|motogp|moto\s*2|moto\s*3|nba|cricket|ufc|boxing|boxeo|nfl|tenis|tennis|golf|padel|baloncesto|basketball|euroliga|acb|nhl|hockey|mlb|baseball|beisbol|rugby)\b/i;
        const slugLower = String(league.slug || "").toLowerCase();
        const matchSportBlob = `${slugLower} ${league.leagueName || ""} ${league.regionName || ""}`.toLowerCase();
        const isNonFootballMatch = nonFootballSportRe.test(matchSportBlob);
        if (!isNonFootballMatch) {
          const isSpanishLaLiga = slugLower === "esp.1";
          const isSpanishHypermotion = slugLower === "esp.2";
          const isSpanishCopa = slugLower.includes("copa_del_rey") || slugLower.includes("super_cup");
          const isUefaComp = slugLower.startsWith("uefa.");
          const isMajorEuroLeague = slugLower === "eng.1" || slugLower === "eng.fa" || slugLower === "ita.1" || slugLower === "ger.1" || slugLower === "fra.1";
          const isAmericasComp = league.broadcasterProfile === "americas" || /^(?:arg|bra|chi|col|mex|per|uru|usa|conmebol|fifa\.worldq\.conmebol)\b/i.test(slugLower);
          const isRelevantRbtvChannel = (chText) => {
            if (nonFootballSportRe.test(chText)) return false;
            if (isSpanishLaLiga) {
              return /\b(dazn\s*la\s*liga|m\+\s*la\s*liga|movistar\s*la\s*liga|laliga)\b/i.test(chText) && !/hypermotion/i.test(chText);
            }
            if (isSpanishHypermotion) {
              return /hypermotion/i.test(chText);
            }
            if (isSpanishCopa) {
              return /(copa\s*del\s*rey|movistar\s*plus|m\+\s*vamos|la\s*1|teledeporte|gol)/i.test(chText);
            }
            if (isUefaComp) {
              return /(campeones|champions|dazn\s*[12]\b|bein|tnt\s*sports)/i.test(chText) && !/laliga|hypermotion/i.test(chText);
            }
            if (isMajorEuroLeague) {
              return /(tnt\s*sports|sky\s*sports|dazn\s*[1-4]\b|eurosport)/i.test(chText) && !/laliga|hypermotion/i.test(chText);
            }
            if (isAmericasComp) {
              return /\b(espn\b|dsports|tnt\s*sports)\b/i.test(chText) && !/laliga|campeones|dazn|movistar|bein/i.test(chText);
            }
            return false;
          };
          const curatedRbtv = getCuratedRbtvChannels();
          let addedRbtv = 0;
          for (const rCh of curatedRbtv) {
            if (addedRbtv >= 3) break;
            const chText = `${rCh.name} ${rCh.network}`.toLowerCase();
            if (!isRelevantRbtvChannel(chText)) continue;
            const primaryTrack = (rCh.channels || []).find(
              (tr) => !isDisallowedRbtvTrack(tr) && isRelevantRbtvChannel(String(tr.label || chText).toLowerCase())
            );
            if (!primaryTrack) continue;
            const cleanLabel = String(primaryTrack.label || rCh.name).replace(/^RBTV\+\s*·\s*/i, "").trim();
            const inferredLang = primaryTrack.lang || (/\b(uk|sky sports|tnt|espn\b|bein english|fox|cbs)\b/i.test(cleanLabel) ? "EN" : "ES");
            const beforeLen = channels.length;
            pushTrack({
              ...primaryTrack,
              id: `${matchId}-rbtv-${addedRbtv + 1}`,
              label: `RBTV+ \xB7 ${cleanLabel}`,
              lang: inferredLang
            });
            if (channels.length > beforeLen) {
              addedRbtv += 1;
            }
          }
        }
      } catch {
      }
    }
  }
  if (channels.length === 0) return [];
  const hasDaznLaLigaSchedule = allEsNames.some((n) => /dazn\s*la\s*liga/i.test(n));
  const hasMovistarLaLigaSchedule = allEsNames.some((n) => /movistar\s*la\s*liga|m\+\s*la\s*liga/i.test(n));
  let finalChannels = channels;
  if (hasDaznLaLigaSchedule && !hasMovistarLaLigaSchedule) {
    finalChannels = channels.filter((tr) => !/movistar\s*la\s*liga|m\+\s*la\s*liga/i.test(tr.label || ""));
  } else if (hasMovistarLaLigaSchedule && !hasDaznLaLigaSchedule) {
    finalChannels = channels.filter((tr) => !/dazn\s*la\s*liga/i.test(tr.label || ""));
  }
  const isRbtvBackupTrack = (c) => {
    const idLow = String(c.id || "").toLowerCase();
    const lblLow = String(c.label || "").toLowerCase();
    return idLow.includes("-rbtv-") || lblLow.startsWith("rbtv+");
  };
  const sorted = sortTracksWithDaznPriority(finalChannels, league.slug, preferredLang);
  const primaryTracks = sorted.filter((c) => !isRbtvBackupTrack(c));
  const rbtvBackups = sorted.filter((c) => isRbtvBackupTrack(c)).slice(0, 3);
  const esTracks = primaryTracks.filter((c) => c.lang === "ES").slice(0, 16);
  const enTracks = primaryTracks.filter((c) => c.lang === "EN").slice(0, 6);
  const hkTwTracks = primaryTracks.filter((c) => c.lang === "HK" || c.lang === "TW").slice(0, 6);
  const zhTracks = primaryTracks.filter((c) => c.lang === "ZH").slice(0, 4);
  const others = primaryTracks.filter((c) => c.lang !== "ES" && c.lang !== "EN" && c.lang !== "ZH" && c.lang !== "HK" && c.lang !== "TW").slice(0, 4);
  return preferredLang === "EN" ? [...enTracks, ...esTracks, ...hkTwTracks, ...zhTracks, ...others, ...rbtvBackups] : preferredLang === "ZH" ? [...zhTracks, ...hkTwTracks, ...esTracks, ...enTracks, ...others, ...rbtvBackups] : [...esTracks, ...enTracks, ...hkTwTracks, ...zhTracks, ...others, ...rbtvBackups];
}

// server/routes/sportsHelpers/upcomingCalendarHelper.ts
init_footballLiveService();

// server/services/tvScheduleVerifier.ts
init_teamMatchingAndFotmobDay();
var fotmobTvCache = new LruTtlCache(600, 30 * 60 * 1e3);
var cntvDayCache = new LruTtlCache(60, 45 * 60 * 1e3);
var BEIJING_DATE_KEY_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai"
});
var TEAM_CN_ALIASES = {
  barcelona: ["\u5DF4\u585E\u7F57\u90A3", "\u5DF4\u8428"],
  fc_barcelona: ["\u5DF4\u585E\u7F57\u90A3", "\u5DF4\u8428"],
  barca: ["\u5DF4\u585E\u7F57\u90A3", "\u5DF4\u8428"],
  real_madrid: ["\u7687\u5BB6\u9A6C\u5FB7\u91CC", "\u7687\u9A6C"],
  atletico_madrid: ["\u9A6C\u5FB7\u91CC\u7ADE\u6280", "\u9A6C\u7ADE"],
  sevilla: ["\u585E\u7EF4\u5229\u4E9A"],
  real_betis: ["\u7687\u5BB6\u8D1D\u8482\u65AF", "\u8D1D\u8482\u65AF"],
  betis: ["\u7687\u5BB6\u8D1D\u8482\u65AF", "\u8D1D\u8482\u65AF"],
  valencia: ["\u74E6\u4F26\u897F\u4E9A", "\u5DF4\u4F26\u897F\u4E9A"],
  athletic_club: ["\u6BD5\u5C14\u5DF4\u9102"],
  real_sociedad: ["\u7687\u5BB6\u793E\u4F1A"],
  villarreal: ["\u6BD4\u5229\u4E9A\u96F7\u4E9A\u5C14"],
  celta_vigo: ["\u585E\u5C14\u5854"],
  celta: ["\u585E\u5C14\u5854"],
  rayo_vallecano: ["\u5DF4\u5217\u5361\u8BFA", "\u5DF4\u5217\u5361\u65AF"],
  osasuna: ["\u5965\u8428\u82CF\u7EB3"],
  girona: ["\u8D6B\u7F57\u7EB3"],
  espanyol: ["\u897F\u73ED\u7259\u4EBA"],
  rcd_espanyol: ["\u897F\u73ED\u7259\u4EBA"],
  mallorca: ["\u9A6C\u6D1B\u5361"],
  getafe: ["\u8D6B\u5854\u83F2"],
  alaves: ["\u963F\u62C9\u7EF4\u65AF"],
  deportivo_alaves: ["\u963F\u62C9\u7EF4\u65AF"],
  deportivo_a_coruna: ["\u62C9\u79D1\u9C81\u5C3C\u4E9A", "\u62C9\u79D1"],
  deportivo_la_coruna: ["\u62C9\u79D1\u9C81\u5C3C\u4E9A", "\u62C9\u79D1"],
  arsenal: ["\u963F\u68EE\u7EB3"],
  chelsea: ["\u5207\u5C14\u897F"],
  liverpool: ["\u5229\u7269\u6D66"],
  manchester_city: ["\u66FC\u57CE"],
  manchester_united: ["\u66FC\u8054"],
  tottenham_hotspur: ["\u70ED\u523A", "\u6258\u7279\u7EB3\u59C6"],
  tottenham: ["\u70ED\u523A"],
  newcastle_united: ["\u7EBD\u5361\u65AF\u5C14", "\u7EBD\u5361"],
  newcastle: ["\u7EBD\u5361\u65AF\u5C14", "\u7EBD\u5361"],
  aston_villa: ["\u963F\u65AF\u987F\u7EF4\u62C9", "\u7EF4\u62C9"],
  brighton: ["\u5E03\u83B1\u987F"],
  fulham: ["\u5BCC\u52D2\u59C6"],
  leeds_united: ["\u5229\u5179\u8054"],
  leeds: ["\u5229\u5179\u8054"],
  everton: ["\u57C3\u5F17\u987F"],
  nottingham_forest: ["\u8BFA\u4E01\u6C49\u68EE\u6797"],
  bournemouth: ["\u4F2F\u6069\u8305\u65AF"],
  crystal_palace: ["\u6C34\u6676\u5BAB"],
  paris_saint_germain: ["\u5DF4\u9ECE\u5723\u65E5\u8033\u66FC", "\u5927\u5DF4\u9ECE", "\u5DF4\u9ECE"],
  psg: ["\u5DF4\u9ECE\u5723\u65E5\u8033\u66FC", "\u5927\u5DF4\u9ECE"],
  nice: ["\u5C3C\u65AF"],
  lyon: ["\u91CC\u6602"],
  marseille: ["\u9A6C\u8D5B"],
  bayern_munich: ["\u62DC\u4EC1\u6155\u5C3C\u9ED1", "\u62DC\u4EC1"],
  bayern_munchen: ["\u62DC\u4EC1\u6155\u5C3C\u9ED1", "\u62DC\u4EC1"],
  borussia_dortmund: ["\u591A\u7279\u8499\u5FB7", "\u591A\u7279"],
  dortmund: ["\u591A\u7279\u8499\u5FB7", "\u591A\u7279"],
  bayer_leverkusen: ["\u52D2\u6C83\u5E93\u68EE", "\u836F\u5382"],
  eintracht_frankfurt: ["\u6CD5\u5170\u514B\u798F"],
  hoffenheim: ["\u970D\u82AC\u6D77\u59C6"],
  tsg_hoffenheim: ["\u970D\u82AC\u6D77\u59C6"],
  rb_leipzig: ["\u83B1\u6BD4\u9521"],
  stuttgart: ["\u65AF\u56FE\u52A0\u7279"],
  inter: ["\u56FD\u9645\u7C73\u5170", "\u56FD\u7C73"],
  inter_milan: ["\u56FD\u9645\u7C73\u5170", "\u56FD\u7C73"],
  ac_milan: ["AC\u7C73\u5170", "\u7C73\u5170"],
  milan: ["AC\u7C73\u5170", "\u7C73\u5170"],
  juventus: ["\u5C24\u6587\u56FE\u65AF", "\u5C24\u6587"],
  napoli: ["\u90A3\u4E0D\u52D2\u65AF"],
  roma: ["\u7F57\u9A6C"],
  as_roma: ["\u7F57\u9A6C"],
  lazio: ["\u62C9\u9F50\u5965"],
  atalanta: ["\u4E9A\u7279\u5170\u5927"],
  sporting_cp: ["\u8461\u8404\u7259\u4F53\u80B2"],
  benfica: ["\u672C\u83F2\u5361"],
  porto: ["\u6CE2\u5C14\u56FE"],
  psv_eindhoven: ["\u57C3\u56E0\u970D\u6E29"],
  psv: ["\u57C3\u56E0\u970D\u6E29"],
  feyenoord: ["\u8D39\u8036\u8BFA\u5FB7"],
  espana: ["\u897F\u73ED\u7259"],
  spain: ["\u897F\u73ED\u7259"],
  france: ["\u6CD5\u56FD"],
  francia: ["\u6CD5\u56FD"],
  germany: ["\u5FB7\u56FD"],
  alemania: ["\u5FB7\u56FD"],
  england: ["\u82F1\u683C\u5170"],
  inglaterra: ["\u82F1\u683C\u5170"],
  italy: ["\u610F\u5927\u5229"],
  italia: ["\u610F\u5927\u5229"],
  portugal: ["\u8461\u8404\u7259"],
  netherlands: ["\u8377\u5170"],
  paises_bajos: ["\u8377\u5170"],
  brazil: ["\u5DF4\u897F"],
  brasil: ["\u5DF4\u897F"],
  argentina: ["\u963F\u6839\u5EF7"],
  china: ["\u4E2D\u56FD"],
  serbia: ["\u585E\u5C14\u7EF4\u4E9A"],
  honduras: ["\u6D2A\u90FD\u62C9\u65AF"]
};
function normSlug(raw) {
  return String(raw || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}
function getCnAliasesForTeam(teamName) {
  const slug = normSlug(teamName);
  if (!slug) return [];
  if (TEAM_CN_ALIASES[slug]) return TEAM_CN_ALIASES[slug];
  for (const [key, list] of Object.entries(TEAM_CN_ALIASES)) {
    if (slug.includes(key) || key.includes(slug)) {
      return list;
    }
  }
  return [];
}
async function ensureEpgScheduleReady(timeoutMs = 3800) {
  const cached = getCachedEpgStore();
  if (cached && cached.size > 0) return;
  try {
    await Promise.race([
      loadSpanishEpgSchedule().catch(() => /* @__PURE__ */ new Map()),
      new Promise((resolve) => setTimeout(resolve, timeoutMs))
    ]);
  } catch {
  }
}
async function fetchFotmobMatchTvListing(fotmobMatchId, countryCode) {
  const id = String(fotmobMatchId || "").trim();
  if (!id) return [];
  const cacheKey = `${id}:${countryCode}`;
  const cached = fotmobTvCache.get(cacheKey);
  if (cached !== void 0) {
    return cached || [];
  }
  try {
    const res = await fetch(
      `https://www.fotmob.com/api/data/tvlisting?matchId=${encodeURIComponent(id)}&countryCode=${countryCode}`,
      {
        headers: FOTMOB_HEADERS,
        signal: AbortSignal.timeout(2600)
      }
    );
    if (!res.ok) {
      fotmobTvCache.set(cacheKey, null, 10 * 60 * 1e3);
      return [];
    }
    const json = await res.json();
    const rawName = String(json?.name || "").trim();
    if (!rawName) {
      fotmobTvCache.set(cacheKey, null, 10 * 60 * 1e3);
      return [];
    }
    const parsed = rawName.split(/\s+\/\s+/).map((s) => s.trim()).filter((s) => Boolean(s) && !/^replay(?:\s+youtube)?$/i.test(s));
    fotmobTvCache.set(cacheKey, parsed, 30 * 60 * 1e3);
    return parsed;
  } catch {
    return [];
  }
}
async function fetchCntvChannelDayEpg(channelCode, beijingDateKey) {
  const cacheKey = `${channelCode}:${beijingDateKey}`;
  const cached = cntvDayCache.get(cacheKey);
  if (cached) return cached;
  try {
    const res = await fetch(
      `https://api.cntv.cn/epg/getEpgInfoByChannelNew?c=${channelCode}&serviceId=tvcctv&d=${beijingDateKey}&t=json`,
      { signal: AbortSignal.timeout(2500) }
    );
    if (!res.ok) return [];
    const json = await res.json();
    const rawList = Array.isArray(json?.data?.[channelCode]?.list) ? json.data[channelCode].list : [];
    const parsed = rawList.map((p) => ({
      title: String(p?.title || "").trim(),
      startMs: Number(p?.startTime || 0) * 1e3,
      stopMs: Number(p?.endTime || 0) * 1e3
    })).filter((p) => p.title && p.startMs > 0 && p.stopMs > p.startMs);
    cntvDayCache.set(cacheKey, parsed);
    return parsed;
  } catch {
    return [];
  }
}
async function findVerifiedChineseBroadcastersForFixture(homeTeam, awayTeam, kickoffMs) {
  if (!kickoffMs || kickoffMs <= 0) return [];
  const diffDays = (kickoffMs - Date.now()) / 864e5;
  if (diffDays < -1 || diffDays > 4) return [];
  const homeCn = getCnAliasesForTeam(homeTeam);
  const awayCn = getCnAliasesForTeam(awayTeam);
  if (homeCn.length === 0 || awayCn.length === 0) return [];
  const beijingDateKey = BEIJING_DATE_KEY_FMT.format(new Date(kickoffMs)).replace(/-/g, "");
  const channels = [
    { code: "cctv5", name: "CCTV-5" },
    { code: "cctv5plus", name: "CCTV-5+" },
    { code: "cctv16", name: "CCTV-16" }
  ];
  const results = await Promise.all(
    channels.map(async (ch) => {
      const list = await fetchCntvChannelDayEpg(ch.code, beijingDateKey);
      const hit = list.find((prog) => {
        if (prog.startMs > kickoffMs + 45 * 6e4 || prog.stopMs < kickoffMs + 25 * 6e4) {
          return false;
        }
        if (/实况录像|集锦|精彩一刻|体育新闻|体坛快讯/.test(prog.title)) return false;
        const matchHome = homeCn.some((tok) => prog.title.includes(tok));
        const matchAway = awayCn.some((tok) => prog.title.includes(tok));
        return matchHome && matchAway;
      });
      return hit ? ch.name : null;
    })
  );
  return results.filter((x) => Boolean(x));
}
function extractEspnCompBroadcastNames(comp) {
  const names = /* @__PURE__ */ new Set();
  const addFromArr = (arr) => {
    for (const b of arr) {
      if (Array.isArray(b?.names)) {
        for (const n of b.names) {
          if (typeof n === "string" && n.trim()) names.add(n.trim());
        }
      }
      if (typeof b?.media?.shortName === "string" && b.media.shortName.trim()) {
        names.add(b.media.shortName.trim());
      }
      if (typeof b?.media?.name === "string" && b.media.name.trim()) {
        names.add(b.media.name.trim());
      }
    }
  };
  if (Array.isArray(comp?.broadcasts)) addFromArr(comp.broadcasts);
  if (Array.isArray(comp?.geoBroadcasts)) addFromArr(comp.geoBroadcasts);
  return Array.from(names);
}
async function runWithConcurrency(items, limit, worker) {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx]);
    }
  });
  await Promise.all(workers);
}
async function verifySingleFixtureTvSchedule(params) {
  const {
    homeTeam,
    awayTeam,
    kickoffMs,
    fotmobMatchId,
    espnBroadcasts = [],
    queryExternalListings = true
  } = params;
  const epgMatches = findEpgVerifiedBroadcastersForFixture(homeTeam, awayTeam, kickoffMs);
  const diffDays = kickoffMs > 0 ? (kickoffMs - Date.now()) / 864e5 : 0;
  const withinListingHorizon = diffDays >= -1 && diffDays <= 14;
  let fotmobEs = [];
  let fotmobEn = [];
  let fotmobHk = [];
  let fotmobTw = [];
  let zhNames = [];
  if (queryExternalListings && withinListingHorizon) {
    const [esList, gbList, hkList, twList, cnList] = await Promise.all([
      fotmobMatchId ? fetchFotmobMatchTvListing(fotmobMatchId, "ES") : Promise.resolve([]),
      fotmobMatchId ? fetchFotmobMatchTvListing(fotmobMatchId, "GB") : Promise.resolve([]),
      fotmobMatchId ? fetchFotmobMatchTvListing(fotmobMatchId, "HK") : Promise.resolve([]),
      fotmobMatchId ? fetchFotmobMatchTvListing(fotmobMatchId, "TW") : Promise.resolve([]),
      findVerifiedChineseBroadcastersForFixture(homeTeam, awayTeam, kickoffMs)
    ]);
    fotmobEs = esList;
    fotmobEn = gbList;
    fotmobHk = hkList;
    fotmobTw = twList;
    zhNames = cnList;
  }
  const esSet = new Set(fotmobEs);
  const enSet = new Set(fotmobEn);
  const hkSet = new Set(
    fotmobHk.filter((name) => !/\bnow\s*(?:tv|sports|player|63\d|64\d)\b/i.test(name))
  );
  const twSet = new Set(fotmobTw);
  for (const epg of epgMatches) {
    if (epg.lang === "EN") {
      enSet.add(epg.channelLabel);
    } else {
      esSet.add(epg.channelLabel);
    }
  }
  for (const eb of espnBroadcasts) {
    if (/\bnow\s*(?:tv|sports|player|63\d|64\d)\b/i.test(eb)) continue;
    if (/bein\s*sports.*(?:hk|hong\s*kong)|bein\s*sports\s*connect.*(?:hk|hong\s*kong)/i.test(eb)) {
      hkSet.add(eb);
    } else if (/dazn\s*(?:tw|taiwan|taiw[aá]n)|elta(?:\s*sports|\s*tv)?|hami\s*video|\bmod\b.*taiwan/i.test(eb)) {
      twSet.add(eb);
    } else if (/dazn|movistar|m\+|laliga|la 1|teledeporte|rtve|vamos|esport3|cuatro|telecinco/i.test(eb)) {
      esSet.add(eb);
    } else if (/sky sports|tnt sports|bbc|itv|channel 4|premier sports|cbs|espn\+|fifa\+/i.test(eb)) {
      enSet.add(eb);
    }
  }
  return {
    checked: true,
    esBroadcasterNames: Array.from(esSet),
    enBroadcasterNames: Array.from(enSet),
    zhBroadcasterNames: zhNames,
    hkBroadcasterNames: Array.from(hkSet),
    twBroadcasterNames: Array.from(twSet),
    espnBroadcasts,
    epgMatches
  };
}

// server/routes/sportsHelpers/upcomingCalendarHelper.ts
var extendedCalendarCache = new LruTtlCache(80, 5 * 60 * 1e3);
function sanitizeTimeZone(rawTz) {
  const candidate = String(rawTz || "").trim();
  if (!candidate) return "Europe/Madrid";
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: candidate }).format(/* @__PURE__ */ new Date());
    return candidate;
  } catch {
    return "Europe/Madrid";
  }
}
function getDateKeyInTimeZone(d = /* @__PURE__ */ new Date(), timeZone = "Europe/Madrid") {
  const tz = sanitizeTimeZone(timeZone);
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d).replace(/-/g, "");
}
function formatKickoffTimeInTimeZone(kickoffDate, timeZone = "Europe/Madrid") {
  if (Number.isNaN(kickoffDate.getTime())) return "20:45";
  const tz = sanitizeTimeZone(timeZone);
  const formatted = new Intl.DateTimeFormat("es-ES", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(kickoffDate);
  return formatted.startsWith("24:") ? `00:${formatted.slice(3)}` : formatted;
}
function formatDateLabelInTimeZone(kickoffDate, timeZone = "Europe/Madrid", todayKey = getDateKeyInTimeZone(/* @__PURE__ */ new Date(), timeZone)) {
  if (Number.isNaN(kickoffDate.getTime())) return "";
  const tz = sanitizeTimeZone(timeZone);
  const matchKey = getDateKeyInTimeZone(kickoffDate, tz);
  if (matchKey === todayKey) return "Hoy";
  const tomorrowKey = getDateKeyInTimeZone(new Date(Date.now() + 864e5), tz);
  if (matchKey === tomorrowKey) return "Ma\xF1ana";
  const yesterdayKey = getDateKeyInTimeZone(new Date(Date.now() - 864e5), tz);
  if (matchKey === yesterdayKey) return "Ayer";
  const raw = new Intl.DateTimeFormat("es-ES", {
    timeZone: tz,
    weekday: "short",
    day: "2-digit",
    month: "short"
  }).format(kickoffDate).replace(/\./g, "");
  return raw.replace(/\s+/g, " ").trim();
}
function normQuery(raw) {
  return String(raw || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}
function resolveCalendarScopeMode(params) {
  const cal = normQuery(params.calendar || "");
  const lg = normQuery(params.league || "");
  const tm = normQuery(params.team || "");
  const combined = [cal, lg, tm].filter(Boolean).join(" ");
  if (!combined) return null;
  if (combined.includes("barca_madrid") || combined.includes("barca madrid") || combined.includes("clasico") || combined.includes("barc") && combined.includes("madrid")) {
    return { kind: "team", key: "barca_madrid", teamIds: ["83", "86", "1068"] };
  }
  if (/\b(espana|spain|seleccion|seleccion espanola|la roja)\b/.test(combined) && !combined.includes("espanyol")) {
    return { kind: "team", key: "espana", teamIds: ["164"] };
  }
  if (/\b(atletico|atleti|atl madrid|atletico madrid|atletico de madrid)\b/.test(combined) && !combined.includes("athletic")) {
    return { kind: "team", key: "atletico", teamIds: ["1068"] };
  }
  if ((combined.includes("barcelona") || combined === "barca") && !combined.includes("ecuador") && !combined.includes("guayaquil") && !combined.includes("barcelona sc")) {
    return { kind: "team", key: "barcelona", teamIds: ["83"] };
  }
  if (combined.includes("real_madrid") || combined.includes("real madrid")) {
    return { kind: "team", key: "real_madrid", teamIds: ["86"] };
  }
  if (combined.includes("champions") || combined === "uefa.champions") {
    return { kind: "league", key: "champions", slug: "uefa.champions" };
  }
  if (combined.includes("europa") || combined === "uefa.europa") {
    return { kind: "league", key: "europa", slug: "uefa.europa" };
  }
  if (combined.includes("hypermotion") || combined === "esp.2") {
    return { kind: "league", key: "hypermotion", slug: "esp.2" };
  }
  if (combined.includes("laliga") || combined === "esp.1") {
    return { kind: "league", key: "laliga", slug: "esp.1" };
  }
  if (combined.includes("premier") || combined === "eng.1") {
    return { kind: "league", key: "premier", slug: "eng.1" };
  }
  if (combined.includes("serie a") || combined.includes("seriea") || combined === "ita.1") {
    return { kind: "league", key: "seriea", slug: "ita.1" };
  }
  if (combined.includes("bundesliga") || combined === "ger.1") {
    return { kind: "league", key: "bundesliga", slug: "ger.1" };
  }
  if (combined.includes("nations") || combined === "uefa.nations") {
    return { kind: "league", key: "nations", slug: "uefa.nations" };
  }
  if (combined === "world" || combined.includes("mundial") || combined === "fifa.world") {
    return { kind: "league", key: "world", slug: "fifa.world" };
  }
  return null;
}
function findLeagueMeta(slug, fallbackName) {
  const lower = String(slug || "").toLowerCase();
  const known = SOCCER_BOARD_LEAGUES.find((l) => l.slug.toLowerCase() === lower);
  if (known) return known;
  return {
    slug: lower || "soccer.all",
    regionName: lower.startsWith("esp.") ? "Espa\xF1a" : lower.startsWith("uefa.") ? "Europa" : lower.startsWith("eng.") ? "Inglaterra" : lower.startsWith("fifa.") ? "Internacional" : "F\xFAtbol",
    leagueName: fallbackName || "Competici\xF3n",
    regionFlagUrl: lower.startsWith("esp.") ? "https://flagcdn.com/w40/es.png" : lower.startsWith("eng.") ? "https://flagcdn.com/w40/gb-eng.png" : lower.startsWith("fifa.") ? "https://flagcdn.com/w40/un.png" : "https://flagcdn.com/w40/eu.png",
    priority: lower.startsWith("fifa.") || lower.startsWith("uefa.nations") ? 3 : 12,
    broadcasterProfile: lower.startsWith("esp.") ? "laliga" : lower.startsWith("fifa.") || lower.startsWith("uefa.nations") ? "spain_nt" : "europe"
  };
}
function formatSpanishMatchdayLabel(rawRound, _leagueSlug) {
  const txt = String(rawRound ?? "").trim();
  if (!txt) return void 0;
  if (/^\d+$/.test(txt)) return `Jornada ${txt}`;
  if (/league phase|fase de liga/i.test(txt)) return "Fase de Liga";
  if (/round of 16|octavos/i.test(txt)) return "Octavos";
  if (/quarterfinal|cuartos/i.test(txt)) return "Cuartos";
  if (/semifinal|semifinales/i.test(txt)) return "Semifinales";
  if (/^final$/i.test(txt)) return "Final";
  if (/knockout.*playoff|playoffs/i.test(txt)) return "Playoffs";
  if (/group stage|fase de grupos/i.test(txt)) return "Fase de Grupos";
  return void 0;
}
function translateFootballStatusLabel(rawStatus, state2) {
  const s = String(rawStatus || "").trim();
  if (/postponed|\bpst\b/i.test(s)) return "Aplazado";
  if (/cancel|\bcan\b/i.test(s)) return "Cancelado";
  if (/suspend|abandon/i.test(s)) return "Suspendido";
  if (state2 === "live") {
    if (/^(ht|half-time|half time)$/i.test(s)) return "Descanso";
    return s || "EN VIVO";
  }
  if (state2 === "finished") {
    if (/pen/i.test(s)) return "Penaltis";
    if (/aet/i.test(s)) return "Pr\xF3rroga";
    return "Final";
  }
  if (/tbd/i.test(s)) return "Por confirmar";
  return "Por empezar";
}
function mapEspnEventToBoardItem(ev, leagueDef, scrapedMatches, todayKey, espnLeagueLogo, timeZone = "Europe/Madrid") {
  const eventId = String(ev?.id || "").trim();
  const comp = ev?.competitions?.[0];
  const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
  const home = competitors.find((c) => c.homeAway === "home") || competitors[0];
  const away = competitors.find((c) => c.homeAway === "away") || competitors[1];
  if (!eventId || !home || !away) return null;
  const kickoffDate = ev?.date ? new Date(ev.date) : /* @__PURE__ */ new Date();
  const kickoffTime = Number.isNaN(kickoffDate.getTime()) ? "20:45" : formatKickoffTimeInTimeZone(kickoffDate, timeZone);
  const kickoffDateLabel = formatDateLabelInTimeZone(kickoffDate, timeZone, todayKey);
  const stType = comp?.status?.type || ev?.status?.type || {};
  const rawState = String(stType?.state || "").toLowerCase();
  const statusName = String(stType?.name || "");
  const statusState = rawState === "in" ? "live" : rawState === "post" ? "finished" : "upcoming";
  const rawLiveClock = String(
    comp?.status?.displayClock || ev?.status?.displayClock || stType?.shortDetail || ""
  ).trim();
  const statusLabel = statusState === "live" ? translateFootballStatusLabel(statusName.includes("HALFTIME") ? "HT" : rawLiveClock, "live") : translateFootballStatusLabel(statusName || stType?.shortDetail || "", statusState);
  const homeTeam = String(home.team?.shortDisplayName || home.team?.displayName || "Local").trim();
  const awayTeam = String(away.team?.shortDisplayName || away.team?.displayName || "Visitante").trim();
  const isInternational = leagueDef.slug.startsWith("uefa.nations") || leagueDef.slug.startsWith("uefa.euro") || leagueDef.slug.startsWith("fifa.");
  const kickoffMs = kickoffDate.getTime() || 0;
  const espnBroadcasts = extractEspnCompBroadcastNames(comp);
  const matchdayLabel = formatSpanishMatchdayLabel(
    comp?.round?.number ?? comp?.notes?.[0]?.text,
    leagueDef.slug
  );
  return {
    id: `fb-${eventId}`,
    eventId,
    leagueSlug: leagueDef.slug,
    regionName: leagueDef.regionName,
    leagueName: leagueDef.leagueName,
    groupTitle: `${leagueDef.regionName}: ${leagueDef.leagueName}`,
    regionFlagUrl: leagueDef.regionFlagUrl,
    leagueLogoUrl: espnLeagueLogo,
    priority: leagueDef.priority,
    kickoffIso: kickoffDate.toISOString(),
    kickoffTime,
    kickoffMs,
    kickoffDateLabel,
    statusState,
    statusLabel,
    matchdayLabel,
    spanishBroadcaster: null,
    verifiedTvGuide: { checked: false },
    homeTeam,
    awayTeam,
    homeShort: String(home.team?.abbreviation || homeTeam.slice(0, 3)).toUpperCase(),
    awayShort: String(away.team?.abbreviation || awayTeam.slice(0, 3)).toUpperCase(),
    homeLogo: resolveTeamBadgeUrl(home.team, isInternational),
    awayLogo: resolveTeamBadgeUrl(away.team, isInternational),
    homeScore: statusState === "upcoming" ? "-" : String(home.score?.displayValue ?? home.score ?? "0"),
    awayScore: statusState === "upcoming" ? "-" : String(away.score?.displayValue ?? away.score ?? "0"),
    homeRedCards: 0,
    awayRedCards: 0,
    channels: [],
    _leagueDef: leagueDef,
    _espnBroadcasts: espnBroadcasts
  };
}
async function fetchJsonSafe(url, timeoutMs = 4500) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}
async function fetchExtendedFootballCalendar(scope, scrapedMatches, timeZone = "Europe/Madrid") {
  const safeTz = sanitizeTimeZone(timeZone);
  const todayKey = getDateKeyInTimeZone(/* @__PURE__ */ new Date(), safeTz);
  const cacheKey = `${scope.key}:${todayKey}:${safeTz}`;
  const cached = extendedCalendarCache.get(cacheKey);
  if (cached) return cached;
  await ensureEpgScheduleReady(3500);
  const itemsMap = /* @__PURE__ */ new Map();
  const yesterdayKey = getDateKeyInTimeZone(new Date(Date.now() - 864e5), safeTz);
  if (scope.kind === "team") {
    const reqs = scope.teamIds.flatMap((teamId) => {
      const base = [
        fetchJsonSafe(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${teamId}/schedule?fixture=true&lang=es&region=es`),
        fetchJsonSafe(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${teamId}/schedule?lang=es&region=es`)
      ];
      if (teamId === "164") {
        base.push(
          fetchJsonSafe(`https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.nations/teams/164/schedule?lang=es&region=es`),
          fetchJsonSafe(`https://site.api.espn.com/apis/site/v2/sports/soccer/fifa.worldq.uefa/teams/164/schedule?lang=es&region=es`),
          fetchJsonSafe(`https://site.api.espn.com/apis/site/v2/sports/soccer/fifa.world/teams/164/schedule?lang=es&region=es`),
          fetchJsonSafe(`https://site.api.espn.com/apis/site/v2/sports/soccer/fifa.friendly/teams/164/schedule?lang=es&region=es`)
        );
      }
      return base;
    });
    const results = await Promise.all(reqs);
    for (const json of results) {
      const events = Array.isArray(json?.events) ? json.events : [];
      for (const ev of events) {
        const eventId = String(ev?.id || "").trim();
        if (!eventId || itemsMap.has(eventId)) continue;
        const defaultSlug = scope.key === "espana" ? "uefa.nations" : "esp.1";
        const leagueSlug = String(ev?.league?.slug || defaultSlug).toLowerCase();
        const leagueMeta = findLeagueMeta(
          leagueSlug,
          ev?.league?.shortName || ev?.league?.name
        );
        const mapped = mapEspnEventToBoardItem(
          ev,
          leagueMeta,
          scrapedMatches,
          todayKey,
          void 0,
          safeTz
        );
        if (!mapped) continue;
        if (!isFeaturedSpanishClubMatch(
          mapped.homeTeam,
          mapped.awayTeam,
          `${mapped.leagueSlug} ${mapped.leagueName}`
        )) {
          continue;
        }
        const evDateKey = mapped.kickoffMs ? getDateKeyInTimeZone(new Date(mapped.kickoffMs), safeTz) : todayKey;
        const allowSeasonHistory = scope.key === "espana" && evDateKey >= "20260101";
        if (mapped.statusState === "finished" && evDateKey < todayKey && !allowSeasonHistory) {
          continue;
        }
        itemsMap.set(eventId, mapped);
      }
    }
  } else {
    const leagueMeta = findLeagueMeta(scope.slug);
    const nowYear = (/* @__PURE__ */ new Date()).getUTCFullYear();
    const [wlCurr, wlNext, defaultBoard] = await Promise.all([
      fetchJsonSafe(`https://sports.core.api.espn.com/v2/sports/soccer/leagues/${scope.slug}/calendar/whitelist?dates=${nowYear}`),
      fetchJsonSafe(`https://sports.core.api.espn.com/v2/sports/soccer/leagues/${scope.slug}/calendar/whitelist?dates=${nowYear + 1}`),
      fetchJsonSafe(`https://site.api.espn.com/apis/site/v2/sports/soccer/${scope.slug}/scoreboard?lang=es&region=es`)
    ]);
    const dateKeySet = /* @__PURE__ */ new Set();
    const rawWhitelist = [
      ...Array.isArray(wlCurr?.eventDate?.dates) ? wlCurr.eventDate.dates : [],
      ...Array.isArray(wlNext?.eventDate?.dates) ? wlNext.eventDate.dates : []
    ];
    for (const iso of rawWhitelist) {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) continue;
      const k = getDateKeyInTimeZone(d, safeTz);
      if (k >= yesterdayKey) dateKeySet.add(k);
    }
    const fallbackCal = Array.isArray(defaultBoard?.leagues?.[0]?.calendar) ? defaultBoard.leagues[0].calendar : [];
    for (const entry of fallbackCal) {
      if (typeof entry === "string") {
        const d = new Date(entry);
        if (!Number.isNaN(d.getTime())) {
          const k = getDateKeyInTimeZone(d, safeTz);
          if (k >= yesterdayKey) dateKeySet.add(k);
        }
      }
    }
    if (dateKeySet.size === 0) {
      for (let dOffset = 0; dOffset <= 21; dOffset++) {
        dateKeySet.add(getDateKeyInTimeZone(new Date(Date.now() + dOffset * 864e5), safeTz));
      }
    }
    const upcomingKeys = Array.from(dateKeySet).sort().slice(0, 45);
    const scoreboards = [defaultBoard];
    for (let i = 0; i < upcomingKeys.length; i += 15) {
      const chunk = upcomingKeys.slice(i, i + 15);
      const batch = await Promise.all(
        chunk.map(
          (dk) => fetchJsonSafe(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${scope.slug}/scoreboard?dates=${dk}&lang=es&region=es`
          )
        )
      );
      scoreboards.push(...batch);
    }
    for (const board of scoreboards) {
      const espnLeagueLogo = String(board?.leagues?.[0]?.logos?.[0]?.href || "").trim() || void 0;
      const events = Array.isArray(board?.events) ? board.events : [];
      for (const ev of events) {
        const eventId = String(ev?.id || "").trim();
        if (!eventId || itemsMap.has(eventId)) continue;
        const mapped = mapEspnEventToBoardItem(
          ev,
          leagueMeta,
          scrapedMatches,
          todayKey,
          espnLeagueLogo,
          safeTz
        );
        if (!mapped) continue;
        const evDateKey = mapped.kickoffMs ? getDateKeyInTimeZone(new Date(mapped.kickoffMs), safeTz) : todayKey;
        if (mapped.statusState === "finished" && evDateKey < todayKey) continue;
        itemsMap.set(eventId, mapped);
      }
    }
  }
  const rawList = Array.from(itemsMap.values()).sort((a, b) => {
    const rank = (s) => s === "live" ? 0 : s === "upcoming" ? 1 : 2;
    if (rank(a.statusState) !== rank(b.statusState)) {
      return rank(a.statusState) - rank(b.statusState);
    }
    if (a.statusState === "finished") {
      return (b.kickoffMs || 0) - (a.kickoffMs || 0);
    }
    return (a.kickoffMs || 0) - (b.kickoffMs || 0);
  });
  const nearTermItems = rawList.filter((it) => {
    if (it.statusState === "finished") return false;
    const diffDays = it.kickoffMs ? (it.kickoffMs - Date.now()) / 864e5 : 0;
    return diffDays >= -1 && diffDays <= 10;
  });
  if (nearTermItems.length > 0) {
    const nearDates = Array.from(
      new Set(nearTermItems.map((it) => getDateKeyInTimeZone(new Date(it.kickoffMs || Date.now()), "Europe/Madrid")))
    ).slice(0, 8);
    const fotmobByDate = /* @__PURE__ */ new Map();
    await Promise.all(
      nearDates.map(async (dk) => {
        const list2 = await fetchFotmobDayIndex(dk).catch(() => []);
        fotmobByDate.set(dk, list2);
      })
    );
    await runWithConcurrency(nearTermItems, 8, async (it) => {
      const dk = getDateKeyInTimeZone(new Date(it.kickoffMs || Date.now()), "Europe/Madrid");
      const dayMatches = fotmobByDate.get(dk) || [];
      const itContext = `${it.leagueSlug || ""} ${it.leagueName || ""} ${it.homeTeam} ${it.awayTeam}`;
      const fm = dayMatches.find((m) => {
        const mContext = `${m.leagueName || ""} ${m.homeName} ${m.awayName}`;
        if (!areFootballFixtureCategoriesCompatible(itContext, mContext)) return false;
        if (it.kickoffMs > 0 && m.kickoffMs > 0 && Math.abs(it.kickoffMs - m.kickoffMs) > 2.5 * 36e5) {
          return false;
        }
        return doFootballTeamNamesMatch(it.homeTeam, m.homeName) && doFootballTeamNamesMatch(it.awayTeam, m.awayName) || doFootballTeamNamesMatch(it.homeTeam, m.awayName) && doFootballTeamNamesMatch(it.awayTeam, m.homeName);
      });
      if (fm?.fotmobId) {
        it.fotmobMatchId = fm.fotmobId;
        if (!it.homeLogo && fm.homeLogo) it.homeLogo = fm.homeLogo;
        if (!it.awayLogo && fm.awayLogo) it.awayLogo = fm.awayLogo;
      }
      const verifiedSchedule = await verifySingleFixtureTvSchedule({
        homeTeam: it.homeTeam,
        awayTeam: it.awayTeam,
        kickoffMs: it.kickoffMs,
        fotmobMatchId: it.fotmobMatchId,
        espnBroadcasts: it._espnBroadcasts,
        queryExternalListings: true
      });
      it.spanishBroadcaster = resolveVerifiedSpanishBroadcasterBadge(verifiedSchedule);
      it.verifiedTvGuide = buildVerifiedTvGuideSummary(verifiedSchedule);
      it.channels = buildFootballMatchChannels({
        matchId: it.id,
        homeTeam: it.homeTeam,
        awayTeam: it.awayTeam,
        statusState: it.statusState,
        league: it._leagueDef,
        scrapedMatches,
        kickoffMs: it.kickoffMs,
        verifiedSchedule
      });
    });
  }
  const list = rawList.map((it) => {
    const clean = { ...it };
    delete clean._leagueDef;
    delete clean._espnBroadcasts;
    return clean;
  });
  if (list.length > 0) {
    extendedCalendarCache.set(cacheKey, list);
  }
  return list;
}

// server/routes/sports.ts
init_standingsParser();

// server/data/tdtDaznSportsChannels.ts
var TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS = [
  // ==========================================================================
  // DAZN ESPAÑA EN VIVO (PRIORITARIO EN LALIGA, CHAMPIONS Y PREMIER LEAGUE)
  // ==========================================================================
  {
    id: "dazn-laliga",
    dial: 55,
    name: "DAZN LaLiga",
    shortMark: "DAZN LL",
    brandTone: "#F59E0B",
    network: "DAZN Espa\xF1a",
    category: "dazn",
    quality: "1080p HD",
    description: "Partidos exclusivos de LaLiga EA Sports en directo, previas a pie de campo y El Post",
    channels: [
      {
        id: "daznll-sharkpro",
        label: "Se\xF1al Principal LaLiga Directo FHD \xB7 Shark Pro (Belix)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/729724.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "daznll-sultvo",
        label: "Se\xF1al 2 DAZN LaLiga FHD \xB7 Sult-Vo",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/sult-vo/397509.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "daznll-vod4k",
        label: "Se\xF1al 3 DAZN LaLiga FHD \xB7 VOD 4K",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/vod-4k/397509.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "daznll-ultravip",
        label: "Se\xF1al 4 DAZN LaLiga / DAZN 1 FHD \xB7 Ultra VIP",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/ultra-vip/646401.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "dazn-1",
    dial: 70,
    name: "DAZN 1",
    shortMark: "DAZN 1",
    brandTone: "#F4F4F5",
    network: "DAZN Espa\xF1a",
    category: "dazn",
    quality: "1080p HD",
    description: "Premier League, Champions, MotoGP, Serie A, Bundesliga, Liga F y boxeo mundial en directo",
    channels: [
      {
        id: "dazn1-octopus",
        label: "Se\xF1al Principal DAZN 1 Espa\xF1a FHD \xB7 Octopus TV",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/octopus-tv/742789.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn1-sharkpro",
        label: "Se\xF1al 2 DAZN 1 Espa\xF1a FHD \xB7 Shark Pro (Belix)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742789.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn1-sultvo",
        label: "Se\xF1al 3 DAZN 1 FHD \xB7 Sult-Vo",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/sult-vo/397509.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn1-vod4k",
        label: "Se\xF1al 4 DAZN 1 FHD \xB7 VOD 4K",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/vod-4k/397509.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn1-ultravip",
        label: "Se\xF1al 5 DAZN 1 FHD \xB7 Ultra VIP (Respaldo)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/ultra-vip/646401.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "dazn-2",
    dial: 71,
    name: "DAZN 2",
    shortMark: "DAZN 2",
    brandTone: "#E4E4D7",
    network: "DAZN Espa\xF1a",
    category: "dazn",
    quality: "1080p HD",
    description: "Segundo canal lineal DAZN Espa\xF1a: Premier League, Champions, Moto2/Moto3 y ciclismo",
    channels: [
      {
        id: "dazn2-sharkpro",
        label: "Se\xF1al Principal DAZN 2 FHD \xB7 Shark Pro (Belix)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/729721.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn2-octopus",
        label: "Se\xF1al 2 DAZN 2 FHD \xB7 Octopus TV",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/octopus-tv/742789.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn2-sultvo",
        label: "Se\xF1al 3 DAZN 2 FHD \xB7 Sult-Vo",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/sult-vo/397509.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn2-ultravip1",
        label: "Se\xF1al 4 DAZN 2 FHD \xB7 Ultra VIP (Respaldo)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/ultra-vip/646404.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "dazn-3",
    dial: 196,
    name: "DAZN 3",
    shortMark: "DAZN 3",
    brandTone: "#D4D4D8",
    network: "DAZN Espa\xF1a",
    category: "dazn",
    quality: "1080p HD",
    description: "Canal multievento DAZN 3 para jornadas simult\xE1neas de f\xFAtbol europeo y motor",
    channels: [
      {
        id: "dazn3-sharkpro",
        label: "Se\xF1al Principal DAZN Espa\xF1a FHD \xB7 Shark Pro (Belix)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742789.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn3-sultvo",
        label: "Se\xF1al 2 DAZN Multievento FHD \xB7 Sult-Vo",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/sult-vo/397509.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn3-vod4k",
        label: "Se\xF1al 3 DAZN Multievento FHD \xB7 VOD 4K",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/vod-4k/397509.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn3-ultravip",
        label: "Se\xF1al 4 DAZN 3 FHD \xB7 Ultra VIP (Respaldo)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/ultra-vip/646406.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "dazn-4",
    dial: 197,
    name: "DAZN 4",
    shortMark: "DAZN 4",
    brandTone: "#A1A1AA",
    network: "DAZN Espa\xF1a",
    category: "dazn",
    quality: "1080p HD",
    description: "Cuarto canal lineal DAZN Espa\xF1a para retransmisiones simult\xE1neas en alta definici\xF3n",
    channels: [
      {
        id: "dazn4-sultvo",
        label: "Se\xF1al Principal DAZN Multievento FHD \xB7 Sult-Vo",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/sult-vo/397509.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn4-vod4k",
        label: "Se\xF1al 2 DAZN Multievento FHD \xB7 VOD 4K",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/vod-4k/397509.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn4-sharkpro",
        label: "Se\xF1al 3 DAZN Multievento FHD \xB7 Shark Pro (Belix)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742789.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "dazn4-ultravip",
        label: "Se\xF1al 4 DAZN 4 FHD \xB7 Ultra VIP (Respaldo)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/ultra-vip/646408.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "dazn-f1",
    dial: 69,
    name: "DAZN F1",
    shortMark: "DAZN F1",
    brandTone: "#EF4444",
    network: "DAZN Espa\xF1a",
    category: "dazn",
    quality: "1080p HD",
    description: "Mundial de F\xF3rmula 1 24/7: libres, clasificaci\xF3n, sprint, carreras y c\xE1maras onboard",
    channels: [
      {
        id: "daznf1-octopus",
        label: "Se\xF1al Principal DAZN 1 Motor FHD \xB7 Octopus TV",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/octopus-tv/742789.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "daznf1-sharkpro",
        label: "Se\xF1al 2 DAZN 1 Motor FHD \xB7 Shark Pro (Belix)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742789.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "daznf1-sultvo",
        label: "Se\xF1al 3 DAZN 1 Motor FHD \xB7 Sult-Vo",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/sult-vo/397509.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "daznf1-vod4k",
        label: "Se\xF1al 4 DAZN 1 Motor FHD \xB7 VOD 4K",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/vod-4k/397509.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "daznf1-ultravip-motor",
        label: "Se\xF1al 5 Motor / F1 FHD \xB7 Ultra VIP (Respaldo)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/ultra-vip/646477.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "dazn-combat",
    dial: 198,
    name: "DAZN Combat & Boxeo",
    shortMark: "DAZN BOX",
    brandTone: "#DC2626",
    network: "DAZN Global",
    category: "dazn",
    quality: "1080p HD",
    description: "Canal oficial DAZN de boxeo mundial, MMA, veladas hist\xF3ricas y combates 24/7",
    channels: [
      {
        id: "dazn-combat-1",
        label: "Se\xF1al Oficial DAZN Combat HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "/api/hls-proxy?url=https%3A%2F%2Fjmp2.uk%2Fplu-64d626ac9b414d000820e2fc.m3u8&referer=https%3A%2F%2Fjmp2.uk%2F",
        resolverType: "tdt_hls"
      }
    ]
  }
];

// server/data/tdtNationalAndPayChannels.ts
var TDT_NATIONAL_AND_PAY_CHANNELS = [
  {
    id: "tdt-la1",
    dial: 1,
    name: "La 1",
    shortMark: "1",
    brandTone: "#2563EB",
    network: "RTVE",
    category: "generalistas",
    quality: "1080p HD",
    description: "Telediario, cine, entretenimiento, selecci\xF3n espa\xF1ola y grandes eventos en directo",
    channels: [
      {
        id: "la1-ultra-fhd",
        label: "Ultra VIP \xB7 1080p FHD (La 1)",
        lang: "ES",
        quality: "1080p FHD",
        sourceUrl: "/api/providers/live/ultra-vip/720072.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "la1-ottera",
        label: "Se\xF1al Oficial FHD 1080p (La 1)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://lge-lgla1.otteravision.com/lge/lgla1/lgla1.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "la1-ottera-ads",
        label: "Se\xF1al Alternativa FHD 1080p (La 1)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://stream.ads.ottera.tv/playlist.m3u8?network_id=15619",
        resolverType: "tdt_hls"
      },
      {
        id: "la1-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p (La 1 HD)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Fstream%2F45%2Findex.m3u8&aac=1",
        resolverType: "direct_hls"
      },
      {
        id: "la1-rtve",
        label: "Se\xF1al Oficial RTVE HD (Espa\xF1a)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "la1-belix-fhd",
        label: "Se\xF1al Belix FHD (La 1)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743037.m3u8",
        resolverType: "direct_hls"
      }
    ]
  },
  {
    id: "tdt-la2",
    dial: 2,
    name: "La 2",
    shortMark: "2",
    brandTone: "#0EA5E9",
    network: "RTVE",
    category: "generalistas",
    quality: "1080p HD",
    description: "Documentales, cultura, cine cl\xE1sico e independiente y Saber y Ganar",
    channels: [
      {
        id: "la2-ottera",
        label: "Se\xF1al Oficial FHD 1080p (La 2)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://lge-lgla2.otteravision.com/lge/lgla2/lgla2.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "la2-ottera-ads",
        label: "Se\xF1al Alternativa FHD 1080p (La 2)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://stream.ads.ottera.tv/playlist.m3u8?network_id=15618",
        resolverType: "tdt_hls"
      },
      {
        id: "la2-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p (La 2 HD)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Fstream%2F48%2Findex.m3u8&aac=1",
        resolverType: "direct_hls"
      },
      {
        id: "la2-belix-fhd",
        label: "Se\xF1al Belix FHD (La 2)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743036.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "la2-rtve",
        label: "Se\xF1al Oficial RTVE HD (La 2)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://rtvelivestream.rtve.es/rtvesec/la2/la2_main.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-antena3",
    dial: 3,
    name: "Antena 3",
    shortMark: "A3",
    brandTone: "#F97316",
    network: "Atresmedia",
    category: "generalistas",
    quality: "1080p HD",
    description: "El Hormiguero, Pasapalabra, Antena 3 Noticias y series estelares",
    channels: [
      {
        id: "a3-ultra-fhd",
        label: "Ultra VIP \xB7 1080p FHD (Antena 3)",
        lang: "ES",
        quality: "1080p FHD",
        sourceUrl: "/api/providers/live/ultra-vip/274897.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "a3-vod4k-fhd",
        label: "VOD 4K \xB7 1080p FHD (Antena 3)",
        lang: "ES",
        quality: "1080p FHD",
        sourceUrl: "/api/providers/live/vod-4k/397605.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "a3-belix-hd",
        label: "Se\xF1al Respaldo Belix HD AAC (Antena 3)",
        lang: "ES",
        quality: "720p",
        sourceUrl: "/api/belix/stream/743056.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "a3-dvb-hd",
        label: "Se\xF1al Directa Espa\xF1a 1080p HD (Antena 3)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Fstream%2F20%2Findex.m3u8&aac=1",
        resolverType: "direct_hls"
      },
      {
        id: "a3-dvb-fast",
        label: "Se\xF1al Espa\xF1a Estabilidad 720p (Antena 3)",
        lang: "ES",
        quality: "720p",
        sourceUrl: "/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Fstream%2F20%2Findex.m3u8%3Fprofile%3Dfast&aac=1",
        resolverType: "direct_hls"
      },
      {
        id: "a3-belix-intl",
        label: "Se\xF1al Respaldo Edge 2 (Antena 3)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/531071.m3u8",
        resolverType: "direct_hls"
      }
    ]
  },
  {
    id: "tdt-cuatro",
    dial: 4,
    name: "Cuatro",
    shortMark: "4",
    brandTone: "#EF4444",
    network: "Mediaset",
    category: "generalistas",
    quality: "1080p HD",
    description: "First Dates, Horizonte, Cuarto Milenio, actualidad y cine de acci\xF3n",
    channels: [
      {
        id: "cuatro-dvb",
        label: "Se\xF1al Respaldo Belix FHD (Cuatro)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743022.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "cuatro-dvb-hd",
        label: "Se\xF1al Directa Espa\xF1a 1080p HD (Cuatro)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Fstream%2F42%2Findex.m3u8&aac=1",
        resolverType: "direct_hls"
      }
    ]
  },
  {
    id: "tdt-telecinco",
    dial: 5,
    name: "Telecinco",
    shortMark: "5",
    brandTone: "#0284C7",
    network: "Mediaset",
    category: "generalistas",
    quality: "1080p HD",
    description: "Realities en directo, Informativos Telecinco, entretenimiento y cine",
    channels: [
      {
        id: "t5-dvb",
        label: "Se\xF1al Respaldo Belix FHD (Telecinco)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743021.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "t5-belix-hd",
        label: "Se\xF1al Respaldo Belix HD (Telecinco)",
        lang: "ES",
        quality: "720p",
        sourceUrl: "/api/belix/stream/743054.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "t5-dvb-hd",
        label: "Se\xF1al Directa Espa\xF1a 1080p HD (Telecinco)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Fstream%2F41%2Findex.m3u8&aac=1",
        resolverType: "direct_hls"
      }
    ]
  },
  {
    id: "tdt-lasexta",
    dial: 6,
    name: "laSexta",
    shortMark: "6",
    brandTone: "#16A34A",
    network: "Atresmedia",
    category: "generalistas",
    quality: "1080p HD",
    description: "Al Rojo Vivo, El Intermedio, Zapeando, Equipo de Investigaci\xF3n y cine",
    channels: [
      {
        id: "lasexta-belix-fhd",
        label: "Se\xF1al Respaldo Belix FHD AAC (laSexta)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743002.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "lasexta-dvb",
        label: "Se\xF1al Respaldo Belix FHD (laSexta)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743035.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "lasexta-belix-sd",
        label: "Se\xF1al Respaldo Estable Audio AAC (laSexta)",
        lang: "ES",
        quality: "576p",
        sourceUrl: "/api/belix/stream/742989.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "lasexta-dvb-hd",
        label: "Se\xF1al Directa Espa\xF1a 1080p HD (laSexta)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Fstream%2F21%2Findex.m3u8&aac=1",
        resolverType: "direct_hls"
      },
      {
        id: "lasexta-dvb-fast",
        label: "Se\xF1al Espa\xF1a Estabilidad 720p (laSexta)",
        lang: "ES",
        quality: "720p",
        sourceUrl: "/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Fstream%2F21%2Findex.m3u8%3Fprofile%3Dfast&aac=1",
        resolverType: "direct_hls"
      }
    ]
  },
  ...TDT_DAZN_AND_MOVISTAR_SPORTS_CHANNELS,
  // ==========================================================================
  // MOVISTAR PLUS+ EN VIVO
  // ==========================================================================
  {
    id: "mplus-canal",
    dial: 7,
    name: "Movistar Plus+",
    shortMark: "M+",
    brandTone: "#00A9E0",
    network: "Movistar Plus+",
    category: "movistar",
    quality: "1080p HD",
    description: "Canal principal de Movistar Plus+ (#0): partido de la jornada, cine, series y programas propios",
    channels: [
      {
        id: "mplus-sharkpro-1",
        label: "Se\xF1al Principal M+ (#0) FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/743042.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mplus-sharkpro-2",
        label: "Se\xF1al 2 M+ Directo FHD [BK] \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/743041.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mplus-octopus-1",
        label: "Se\xF1al 3 M+ (#0) FHD \xB7 Octopus TV",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/octopus-tv/743042.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "mplus-vamos",
    dial: 8,
    name: "Movistar Vamos",
    shortMark: "VAMOS",
    brandTone: "#10B981",
    network: "Movistar Plus+",
    category: "movistar",
    quality: "1080p HD",
    description: "El D\xEDa Despu\xE9s, El Tercer Tiempo, noticias deportivas 24h y grandes citas en directo",
    channels: [
      {
        id: "mvamos-sharkpro-1",
        label: "Se\xF1al Principal Vamos FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/743038.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mvamos-octopus-1",
        label: "Se\xF1al 2 Vamos FHD \xB7 Octopus TV",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/octopus-tv/743038.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mvamos-mplus-bk",
        label: "Se\xF1al 3 M+ Plus FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/743042.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "mplus-laliga",
    dial: 54,
    name: "Movistar LaLiga TV",
    shortMark: "M+LIGA",
    brandTone: "#00A9E0",
    network: "Movistar Plus+",
    category: "movistar",
    quality: "1080p HD",
    description: "LaLiga EA Sports en directo, previas, postpartidos y res\xFAmenes oficiales 24/7",
    channels: [
      {
        id: "mlaliga-sharkpro",
        label: "Se\xF1al Principal M+ LaLiga FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/729724.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mlaliga-vod4k",
        label: "Se\xF1al 2 M+ LaLiga FHD \xB7 VOD 4K",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/vod-4k/397519.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mlaliga-sultvo",
        label: "Se\xF1al 3 M+ LaLiga FHD \xB7 Sult-Vo",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/sult-vo/397519.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mlaliga-sharkpro-bein",
        label: "Se\xF1al 4 beIN LaLiga HD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/769033.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "mplus-hypermotion",
    dial: 56,
    name: "LaLiga TV Hypermotion",
    shortMark: "LIGA2",
    brandTone: "#0284C7",
    network: "Movistar Plus+",
    category: "movistar",
    quality: "1080p HD",
    description: "Toda LaLiga Hypermotion, Copa del Rey y f\xFAtbol espa\xF1ol en directo 24/7",
    channels: [
      {
        id: "mhyper-sharkpro",
        label: "Se\xF1al Principal LaLiga 2 FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/729721.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mhyper-vod4k",
        label: "Se\xF1al 2 Hypermotion FHD \xB7 VOD 4K",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/vod-4k/397468.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mhyper-sultvo",
        label: "Se\xF1al 3 Hypermotion FHD \xB7 Sult-Vo",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/sult-vo/397468.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "mplus-champions",
    dial: 60,
    name: "M+ Liga de Campeones",
    shortMark: "M+UCL",
    brandTone: "#16A34A",
    network: "Movistar Plus+",
    category: "movistar",
    quality: "1080p HD",
    description: "UEFA Champions League, Europa League, Conference League y f\xFAtbol europeo en vivo",
    channels: [
      {
        id: "mucl-sharkpro",
        label: "Se\xF1al Principal M+ Liga de Campeones 4K \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742765.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mucl-vod4k",
        label: "Se\xF1al 2 M+ Liga de Campeones HD \xB7 VOD 4K",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/vod-4k/397489.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mucl-sultvo",
        label: "Se\xF1al 3 M+ Liga de Campeones HD \xB7 Sult-Vo",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/sult-vo/397489.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mucl-octopus",
        label: "Se\xF1al 4 M+ Liga de Campeones 4K \xB7 Octopus TV",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/octopus-tv/742765.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "mplus-deportes",
    dial: 63,
    name: "Movistar Deportes",
    shortMark: "M+DEP",
    brandTone: "#00A9E0",
    network: "Movistar Plus+",
    category: "movistar",
    quality: "1080p HD",
    description: "Liga Endesa ACB, Euroliga, NBA, ATP Masters 1000, Wimbledon, Rugby y NFL en directo",
    channels: [
      {
        id: "mdep1-sharkpro",
        label: "Se\xF1al Principal Movistar Deportes 1 FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742687.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mdep1-octopus",
        label: "Se\xF1al 2 Movistar Deportes 1 FHD \xB7 Octopus TV",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/octopus-tv/742687.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mdep1-sharkpro-hd",
        label: "Se\xF1al 3 Movistar Deportes 2 FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742686.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "mplus-deportes2",
    dial: 64,
    name: "Movistar Deportes 2",
    shortMark: "M+DEP2",
    brandTone: "#0EA5E9",
    network: "Movistar Plus+",
    category: "movistar",
    quality: "1080p HD",
    description: "Multideporte en directo: baloncesto ACB/Euroliga, tenis Grand Slam y atletismo",
    channels: [
      {
        id: "mdep2-sharkpro",
        label: "Se\xF1al Principal Movistar Deportes 2 FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742686.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mdep2-vod4k",
        label: "Se\xF1al 2 Movistar Deportes 2 HD \xB7 VOD 4K",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/vod-4k/397492.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mdep2-sharkpro-1",
        label: "Se\xF1al 3 Movistar Deportes 1 FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742687.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "mplus-golf",
    dial: 67,
    name: "Movistar Golf",
    shortMark: "M+GOLF",
    brandTone: "#059669",
    network: "Movistar Plus+",
    category: "movistar",
    quality: "1080p HD",
    description: "PGA Tour, DP World Tour, Ryder Cup, Masters de Augusta y LIV Golf 24 horas en vivo",
    channels: [
      {
        id: "mgolf-sharkpro",
        label: "Se\xF1al Principal Movistar Golf FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742723.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "mgolf-sharkpro-2",
        label: "Se\xF1al 2 Movistar Golf 2 FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742722.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "mplus-eurosport1",
    dial: 72,
    name: "Eurosport 1",
    shortMark: "EURO1",
    brandTone: "#2563EB",
    network: "Movistar+ \xB7 DAZN",
    category: "movistar",
    quality: "1080p HD",
    description: "Roland Garros, Open de Australia, Tour de Francia, La Vuelta, UFC y JJ.OO.",
    channels: [
      {
        id: "euro1-sharkpro",
        label: "Se\xF1al Principal Eurosport 1 FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742667.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "euro1-vod4k",
        label: "Se\xF1al 2 Eurosport 1 FHD \xB7 VOD 4K",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/vod-4k/397523.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "mplus-eurosport2",
    dial: 73,
    name: "Eurosport 2",
    shortMark: "EURO2",
    brandTone: "#E11D48",
    network: "Movistar+ \xB7 DAZN",
    category: "movistar",
    quality: "1080p HD",
    description: "Ciclismo mundial, WEC 24h Le Mans, tenis, snooker y deportes de invierno en vivo",
    channels: [
      {
        id: "euro2-sharkpro",
        label: "Se\xF1al Principal Eurosport 2 FHD \xB7 Belix",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/shark-pro/742666.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "euro2-vod4k",
        label: "Se\xF1al 2 Eurosport 2 HD \xB7 VOD 4K",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/providers/live/vod-4k/397522.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  }
];

// server/services/chiringuitoLiveService.ts
var resolutionCache = new LruTtlCache(12, 45 * 1e3);

// server/routes/sports.ts
init_livePushHub();
var championsHubCache = /* @__PURE__ */ new Map();
var cachedSportsSchedule = null;
var cachedFootballBoard = null;
var inFlightFootballBoards = /* @__PURE__ */ new Map();
var BLOCKED_1001_TRACK_RE = /(?:^|[^0-9])1001(?:[^0-9]|$)/i;
var THIRD_PARTY_SCRAPER_TRACK_RE = /(?:streamxhd\.sbs|streamxhd1\.com|footunder\.online|tilinhd|rojadirecta)/i;
function isBlocked1001Track(ch) {
  if (!ch) return true;
  return BLOCKED_1001_TRACK_RE.test(String(ch.label || "")) || /\b1001\b/i.test(String(ch.sourceUrl || ""));
}
function orderBoardChannels(channels, leagueSlug, preferredLang = "ES") {
  const clean = (channels || []).filter((c) => !isBlocked1001Track(c));
  const healthChecked = channelHealthMonitor.prioritizeTracks(clean);
  const alive = healthChecked.filter((c) => c.health?.status !== "down");
  const down = healthChecked.filter((c) => c.health?.status === "down");
  const prioritized = sortTracksWithDaznPriority(alive, leagueSlug, preferredLang);
  const healthRank = (c) => {
    const st = c?.health?.status;
    if (st === "up") return 0;
    if (st === "degraded") return 1;
    return 2;
  };
  const isRbtv = (c) => String(c?.id || "").toLowerCase().includes("-rbtv-") || String(c?.label || "").toLowerCase().startsWith("rbtv+");
  const langOrder = (c) => {
    const l = String(c?.lang || "ES").toUpperCase();
    if (preferredLang === "EN") return l === "EN" ? 0 : l === "ES" ? 1 : 2;
    if (preferredLang === "ZH") return l === "ZH" ? 0 : l === "HK" || l === "TW" ? 1 : l === "ES" ? 2 : 3;
    return l === "ES" || l === "CAT" ? 0 : l === "EN" ? 1 : 2;
  };
  const indexed = prioritized.map((c, idx) => ({
    c,
    idx,
    rbtv: isRbtv(c) ? 1 : 0,
    langRank: langOrder(c),
    hRank: healthRank(c),
    latBucket: healthRank(c) === 0 ? Math.floor(Number(c?.health?.latencyMs || 1200) / 400) : 0
  }));
  indexed.sort(
    (a, b) => a.rbtv - b.rbtv || a.langRank - b.langRank || a.hRank - b.hRank || a.latBucket - b.latBucket || a.idx - b.idx
  );
  return [...indexed.map((x) => x.c), ...down];
}
function shiftDateKey(dateKey, deltaDays) {
  const y = Number(dateKey.slice(0, 4));
  const m = Number(dateKey.slice(4, 6)) - 1;
  const d = Number(dateKey.slice(6, 8));
  const shifted = new Date(Date.UTC(y, m, d + deltaDays, 12, 0, 0));
  return shifted.toISOString().slice(0, 10).replace(/-/g, "");
}
var footballBoardByTzDateCache = /* @__PURE__ */ new Map();
onWarmCatalogUpdated(() => {
  footballBoardByTzDateCache.clear();
  championsHubCache.clear();
  cachedFootballBoard = null;
  cachedSportsSchedule = null;
});
async function getFootballBoardMatches(opts) {
  const safeTz = sanitizeTimeZone(opts?.tz);
  const requestedDate = String(opts?.date || "").replace(/\D/g, "").slice(0, 8);
  const localToday = getDateKeyInTimeZone(/* @__PURE__ */ new Date(), safeTz);
  const dateKey = requestedDate.length === 8 ? requestedDate : localToday;
  const isToday = dateKey === localToday;
  const cacheTtlMs = isToday ? 18 * 1e3 : 2 * 60 * 1e3;
  const preferredLang = resolvePreferredSportsTrackLang(opts?.lang);
  const calendarScope = resolveCalendarScopeMode({
    calendar: typeof opts?.calendar === "string" ? opts.calendar : "",
    league: typeof opts?.league === "string" ? opts.league : "",
    team: typeof opts?.team === "string" ? opts.team : ""
  });
  if (calendarScope) {
    try {
      const liveFeeds = await fetchLiveSportsAgendaFeeds().catch(() => ({
        rojaMatches: [],
        streamXhdFootball: []
      }));
      const calendarItems = await fetchExtendedFootballCalendar(
        calendarScope,
        liveFeeds.rojaMatches,
        safeTz
      );
      const prioritized = calendarItems.map((m) => ({
        ...m,
        channels: orderBoardChannels(m.channels || [], m.leagueSlug, preferredLang)
      }));
      return {
        dateKey,
        timeZone: safeTz,
        calendarScope: calendarScope.key,
        matches: prioritized
      };
    } catch (err) {
      logger.warn({ err, scope: calendarScope.key }, "extended_football_calendar_error");
    }
  }
  const staleWindowMs = isToday ? 10 * 60 * 1e3 : 15 * 60 * 1e3;
  const localizeAndPrioritizeBoard = (matches) => matches.map((m) => {
    const hasValidKickoff = Number(m.kickoffMs || 0) > 0;
    const d = hasValidKickoff ? new Date(m.kickoffMs) : m.kickoffIso ? new Date(m.kickoffIso) : null;
    const localizedTime = d && !Number.isNaN(d.getTime()) ? formatKickoffTimeInTimeZone(d, safeTz) : m.kickoffTime;
    const localizedDateLabel = d && !Number.isNaN(d.getTime()) ? formatDateLabelInTimeZone(d, safeTz, localToday) : m.kickoffDateLabel;
    return {
      ...m,
      kickoffTime: localizedTime,
      kickoffDateLabel: localizedDateLabel,
      channels: orderBoardChannels(m.channels || [], m.leagueSlug, preferredLang)
    };
  });
  const flightKey = `${dateKey}:${safeTz}`;
  const triggerSingleFlightFetch = () => {
    const existing = inFlightFootballBoards.get(flightKey);
    if (existing) return existing;
    const job = fetchAndCacheFootballBoard({
      dateKey,
      isToday,
      localToday,
      timeZone: safeTz,
      preferredLang
    }).finally(() => {
      if (inFlightFootballBoards.get(flightKey) === job) {
        inFlightFootballBoards.delete(flightKey);
      }
    });
    inFlightFootballBoards.set(flightKey, job);
    return job;
  };
  const currentWarmLiveCount = getAllWarmProviderCatalogs().filter(
    (c) => c.liveStreams.length > 0
  ).length;
  const cachedEntry = footballBoardByTzDateCache.get(flightKey);
  const cacheUnderWarmed = cachedEntry && (cachedEntry.warmCount || 0) < Math.min(4, currentWarmLiveCount);
  if (!opts?.forceRefresh && cachedEntry && cachedEntry.dateKey === dateKey && !cacheUnderWarmed) {
    const ageMs = Date.now() - cachedEntry.ts;
    if (ageMs < cacheTtlMs) {
      return { dateKey, timeZone: safeTz, matches: localizeAndPrioritizeBoard(cachedEntry.matches) };
    }
    if (ageMs < staleWindowMs && cachedEntry.matches.length > 0) {
      void triggerSingleFlightFetch().catch(() => void 0);
      return { dateKey, timeZone: safeTz, matches: localizeAndPrioritizeBoard(cachedEntry.matches) };
    }
  }
  const board = await triggerSingleFlightFetch();
  return { dateKey: board.dateKey, timeZone: safeTz, matches: localizeAndPrioritizeBoard(board.matches) };
}
async function fetchAndCacheFootballBoard(opts) {
  const { dateKey, isToday, localToday, timeZone, preferredLang } = opts;
  try {
    const fetchEspnDates = isToday ? [shiftDateKey(dateKey, -1), dateKey] : timeZone === "Europe/Madrid" ? [dateKey] : [shiftDateKey(dateKey, -1), dateKey, shiftDateKey(dateKey, 1)];
    const [
      liveFeeds,
      fotmobMatches,
      fotmobYesterdayMatches,
      liveScoreItems,
      espnGlobalItems,
      _epgReady,
      _warmLiveReady,
      ...responses
    ] = await Promise.all([
      isToday ? Promise.race([
        fetchLiveSportsAgendaFeeds(),
        new Promise(
          (resolve) => setTimeout(() => resolve({ rojaMatches: [], streamXhdFootball: [] }), 3200)
        )
      ]) : Promise.resolve({ rojaMatches: [], streamXhdFootball: [] }),
      Promise.race([
        fetchFotmobDayIndex(dateKey).catch(() => []),
        new Promise((resolve) => setTimeout(() => resolve([]), 2800))
      ]),
      isToday ? Promise.race([
        fetchFotmobDayIndex(shiftDateKey(dateKey, -1)).catch(() => []),
        new Promise((resolve) => setTimeout(() => resolve([]), 2400))
      ]) : Promise.resolve([]),
      isToday ? Promise.race([
        fetchLiveScoreLiveIndex().catch(() => []),
        new Promise((resolve) => setTimeout(() => resolve([]), 2800))
      ]) : Promise.resolve([]),
      isToday ? Promise.race([
        Promise.all([
          fetchEspnGlobalDayIndex(dateKey),
          fetchEspnGlobalDayIndex(shiftDateKey(dateKey, -1))
        ]).then(([todayList, prevList]) => [...todayList, ...prevList]).catch(() => []),
        new Promise((resolve) => setTimeout(() => resolve([]), 3e3))
      ]) : Promise.resolve([]),
      ensureEpgScheduleReady(2200),
      waitForWarmLiveCatalogs(2600).catch(() => []),
      ...SOCCER_BOARD_LEAGUES.flatMap(
        (league) => fetchEspnDates.map(
          (espnDate) => fetch(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${league.slug}/scoreboard?dates=${espnDate}&lang=es&region=es`,
            { signal: AbortSignal.timeout(3200) }
          ).then((r) => r.ok ? r.json() : null).then((json) => ({ league, json })).catch(() => ({ league, json: null }))
        )
      )
    ]);
    const scrapedMatches = liveFeeds.rojaMatches;
    const items = [];
    const seenEventIds = /* @__PURE__ */ new Set();
    const matchedFotmobIds = /* @__PURE__ */ new Set();
    const knownFinishedFixtures = [];
    const MAX_FEED_KICKOFF_DRIFT_MS2 = 2.5 * 60 * 60 * 1e3;
    const FUTURE_LIVE_GUARD_MS = 20 * 60 * 1e3;
    const boardBuildNowMs = Date.now();
    const findFotmobMatch = (homeName, awayName, pool = fotmobMatches, opts2) => {
      const targetKickoffMs = Number(opts2?.kickoffMs || 0);
      const targetContext = `${opts2?.competitionContext || ""} ${homeName} ${awayName}`;
      return pool.find((fm) => {
        const candidateContext = `${fm.leagueName || ""} ${fm.homeName} ${fm.awayName}`;
        if (!areFootballFixtureCategoriesCompatible(targetContext, candidateContext)) {
          return false;
        }
        if (targetKickoffMs > 0 && fm.kickoffMs > 0 && Math.abs(targetKickoffMs - fm.kickoffMs) > MAX_FEED_KICKOFF_DRIFT_MS2) {
          return false;
        }
        return doFootballTeamNamesMatch(homeName, fm.homeName) && doFootballTeamNamesMatch(awayName, fm.awayName) || doFootballTeamNamesMatch(homeName, fm.awayName) && doFootballTeamNamesMatch(awayName, fm.homeName);
      });
    };
    for (const { league, json } of responses) {
      const events = Array.isArray(json?.events) ? json.events : [];
      const espnLeagueLogo = String(json?.leagues?.[0]?.logos?.[0]?.href || "").trim() || void 0;
      const isInternational = league.slug.startsWith("uefa.nations") || league.slug.startsWith("fifa.");
      for (const ev of events) {
        const eventId = String(ev?.id || "").trim();
        if (!eventId || seenEventIds.has(eventId)) continue;
        seenEventIds.add(eventId);
        const comp = ev?.competitions?.[0];
        const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
        const home = competitors.find((c) => c.homeAway === "home") || competitors[0];
        const away = competitors.find((c) => c.homeAway === "away") || competitors[1];
        if (!home || !away) continue;
        const kickoffDate = ev?.date ? new Date(ev.date) : /* @__PURE__ */ new Date();
        const kickoffTime = Number.isNaN(kickoffDate.getTime()) ? "20:45" : formatKickoffTimeInTimeZone(kickoffDate, timeZone);
        const rawState = String(ev?.status?.type?.state || "").toLowerCase();
        const statusName = String(ev?.status?.type?.name || "");
        let statusState = rawState === "in" ? "live" : rawState === "post" ? "finished" : "upcoming";
        const rawHomeName = String(home.team?.shortDisplayName || home.team?.displayName || "").trim();
        const rawAwayName = String(away.team?.shortDisplayName || away.team?.displayName || "").trim();
        if (statusState === "finished" && rawHomeName && rawAwayName) {
          knownFinishedFixtures.push({ homeTeam: rawHomeName, awayTeam: rawAwayName });
        }
        if (fetchEspnDates.length > 1 && statusState !== "live" && !Number.isNaN(kickoffDate.getTime()) && getDateKeyInTimeZone(kickoffDate, timeZone) !== dateKey) {
          continue;
        }
        let statusLabel = translateFootballStatusLabel(
          statusState === "live" ? statusName.includes("HALFTIME") ? "HT" : String(ev?.status?.displayClock || ev?.status?.type?.shortDetail || "").trim() : statusName || String(ev?.status?.type?.shortDetail || ""),
          statusState
        );
        const homeTeam = String(
          home.team?.shortDisplayName || home.team?.displayName || "Local"
        ).trim();
        const awayTeam = String(
          away.team?.shortDisplayName || away.team?.displayName || "Visitante"
        ).trim();
        const espnKickoffMs = !Number.isNaN(kickoffDate.getTime()) ? kickoffDate.getTime() : 0;
        const espnCompetitionContext = `${league.slug} ${league.leagueName}`;
        const isAuthoritativelyFarInFuture = espnKickoffMs > 0 && rawState !== "in" && espnKickoffMs - boardBuildNowMs > FUTURE_LIVE_GUARD_MS;
        const fm = findFotmobMatch(homeTeam, awayTeam, fotmobMatches, {
          kickoffMs: espnKickoffMs,
          competitionContext: espnCompetitionContext
        });
        const ls = findLiveScoreMatchInPool(liveScoreItems, homeTeam, awayTeam, {
          kickoffMs: espnKickoffMs,
          competitionContext: espnCompetitionContext,
          nowMs: boardBuildNowMs
        });
        if (fm) {
          matchedFotmobIds.add(fm.fotmobId);
          if (!isAuthoritativelyFarInFuture) {
            if (fm.statusState === "live") {
              statusState = "live";
              if (fm.statusLabel) {
                statusLabel = normalizeSpanishLiveStatusLabel(fm.statusLabel, "live");
              }
            } else if (fm.statusState === "finished" && statusState !== "finished") {
              statusState = "finished";
              statusLabel = fm.statusLabel && !/^(ft|full-time)$/i.test(fm.statusLabel) ? translateFootballStatusLabel(fm.statusLabel, "finished") : "Final";
            }
          }
        }
        if (!isAuthoritativelyFarInFuture && ls && (ls.statusState === "live" || ls.statusState === "finished")) {
          if (statusState === "upcoming" || ls.statusState === "live" || ls.statusState === "finished") {
            statusState = ls.statusState;
            statusLabel = ls.statusLabel || statusLabel;
          }
        }
        if (isAuthoritativelyFarInFuture) {
          statusState = "upcoming";
          statusLabel = "Por empezar";
        }
        statusLabel = normalizeSpanishLiveStatusLabel(statusLabel, statusState);
        const resolvedHomeScore = statusState === "upcoming" ? "-" : ls && ls.statusState !== "upcoming" ? ls.homeScore : fm && fm.statusState !== "upcoming" ? fm.homeScore : String(home.score ?? "0");
        const resolvedAwayScore = statusState === "upcoming" ? "-" : ls && ls.statusState !== "upcoming" ? ls.awayScore : fm && fm.statusState !== "upcoming" ? fm.awayScore : String(away.score ?? "0");
        const kickoffMs = espnKickoffMs || fm?.kickoffMs || 0;
        const localizedKickoffDate = kickoffMs > 0 ? new Date(kickoffMs) : kickoffDate;
        const localizedTime = formatKickoffTimeInTimeZone(localizedKickoffDate, timeZone);
        const espnBroadcasts = extractEspnCompBroadcastNames(comp);
        const matchdayLabel = formatSpanishMatchdayLabel(
          comp?.round?.number ?? comp?.notes?.[0]?.text,
          league.slug
        );
        items.push({
          id: `fb-${eventId}`,
          eventId,
          fotmobMatchId: fm?.fotmobId,
          leagueSlug: league.slug,
          regionName: league.regionName,
          leagueName: league.leagueName,
          groupTitle: `${league.regionName}: ${league.leagueName}`,
          regionFlagUrl: league.regionFlagUrl,
          leagueLogoUrl: espnLeagueLogo,
          priority: league.priority,
          kickoffIso: localizedKickoffDate.toISOString(),
          kickoffTime: localizedTime || kickoffTime,
          kickoffMs,
          kickoffDateLabel: formatDateLabelInTimeZone(localizedKickoffDate, timeZone, localToday),
          statusState,
          statusLabel,
          matchdayLabel,
          spanishBroadcaster: null,
          verifiedTvGuide: { checked: false },
          homeTeam,
          awayTeam,
          homeShort: String(home.team?.abbreviation || homeTeam.slice(0, 3)).toUpperCase(),
          awayShort: String(away.team?.abbreviation || awayTeam.slice(0, 3)).toUpperCase(),
          homeLogo: resolveTeamBadgeUrl(home.team, isInternational) || fm?.homeLogo,
          awayLogo: resolveTeamBadgeUrl(away.team, isInternational) || fm?.awayLogo,
          homeScore: resolvedHomeScore,
          awayScore: resolvedAwayScore,
          homeRedCards: fm?.homeRedCards || 0,
          awayRedCards: fm?.awayRedCards || 0,
          channels: [],
          _leagueDef: league,
          _espnBroadcasts: espnBroadcasts
        });
      }
    }
    if (isToday && liveFeeds.streamXhdFootball.length > 0) {
      const nowMs = Date.now();
      for (let idx = 0; idx < liveFeeds.streamXhdFootball.length; idx++) {
        const sx = liveFeeds.streamXhdFootball[idx];
        const existingItem = items.find((it) => {
          if (it.kickoffMs && sx.kickoffMs && Math.abs(it.kickoffMs - sx.kickoffMs) > 6 * 36e5) {
            return false;
          }
          return doesScrapedEventMatchFixture(it.homeTeam, it.awayTeam, sx) || doFootballTeamNamesMatch(it.homeTeam, sx.homeTeam) && doFootballTeamNamesMatch(it.awayTeam, sx.awayTeam) || doFootballTeamNamesMatch(it.homeTeam, sx.awayTeam) && doFootballTeamNamesMatch(it.awayTeam, sx.homeTeam);
        });
        if (existingItem) {
          if (existingItem.statusState !== "finished" && Array.isArray(sx.channels)) {
            let fIdx = existingItem.channels.length + 1;
            for (const ch of sx.channels) {
              if (!existingItem.channels.some((c) => c.sourceUrl === ch.sourceUrl)) {
                existingItem.channels.push({
                  ...ch,
                  label: sanitizeScrapedChannelLabel(ch.label, fIdx++)
                });
              }
            }
          }
          continue;
        }
        const finishedOnEspn = knownFinishedFixtures.some(
          (kf) => doFootballTeamNamesMatch(kf.homeTeam, sx.homeTeam) && doFootballTeamNamesMatch(kf.awayTeam, sx.awayTeam) || doFootballTeamNamesMatch(kf.homeTeam, sx.awayTeam) && doFootballTeamNamesMatch(kf.awayTeam, sx.homeTeam)
        );
        if (finishedOnEspn) continue;
        const sxMatchOpts = {
          kickoffMs: Number(sx.kickoffMs || 0) || void 0,
          competitionContext: sx.leagueName || "",
          nowMs
        };
        const fmToday = findFotmobMatch(sx.homeTeam, sx.awayTeam, fotmobMatches, sxMatchOpts);
        const fmPrev = fmToday ? void 0 : findFotmobMatch(sx.homeTeam, sx.awayTeam, fotmobYesterdayMatches, sxMatchOpts);
        const fm = fmToday || fmPrev;
        if (fmToday) matchedFotmobIds.add(fmToday.fotmobId);
        const eg = findEspnGlobalMatchInPool(espnGlobalItems, sx.homeTeam, sx.awayTeam, sxMatchOpts);
        const ls = findLiveScoreMatchInPool(liveScoreItems, sx.homeTeam, sx.awayTeam, sxMatchOpts);
        if (fm?.statusState === "finished" || eg?.statusState === "finished" || ls?.statusState === "finished") {
          continue;
        }
        const sxKickoffMs = Number(sx.kickoffMs || 0);
        if (sxKickoffMs > 0 && nowMs - sxKickoffMs > 130 * 60 * 1e3 && fm?.statusState !== "live" && eg?.statusState !== "live" && ls?.statusState !== "live") {
          continue;
        }
        const resolvedKickoffMs = fm?.kickoffMs || eg?.kickoffMs || (sxKickoffMs > 0 ? sxKickoffMs : 0);
        let sxStatusState = ls?.statusState || fm?.statusState || eg?.statusState || "live";
        let sxStatusLabel = normalizeSpanishLiveStatusLabel(
          ls?.statusLabel || eg?.statusLabel || fm?.statusLabel || "EN VIVO",
          sxStatusState
        );
        if (!fm && !eg && !ls) {
          if (resolvedKickoffMs > 0) {
            if (resolvedKickoffMs - nowMs > 15 * 60 * 1e3) {
              sxStatusState = "upcoming";
              sxStatusLabel = "Por empezar";
            } else if (nowMs - resolvedKickoffMs > 130 * 60 * 1e3) {
              sxStatusState = "finished";
              sxStatusLabel = "Final";
            }
          } else if (/\b(?:laliga|champions|premier|serie\s*a|bundesliga|ligue\s*1|europa\s*league)\b/i.test(
            sx.leagueName || ""
          )) {
            continue;
          }
        }
        if (sxStatusState === "finished") continue;
        if (sxStatusState === "upcoming" && resolvedKickoffMs > 0 && getDateKeyInTimeZone(new Date(resolvedKickoffMs), timeZone) !== dateKey) {
          continue;
        }
        const resolvedDateObj = resolvedKickoffMs > 0 ? new Date(resolvedKickoffMs) : /* @__PURE__ */ new Date();
        const formattedLocalTime = resolvedKickoffMs > 0 ? formatKickoffTimeInTimeZone(resolvedDateObj, timeZone) : sx.timeStr || "EN VIVO";
        const sxId = `sxhd-${idx + 1}-${normalizeTeamToken(sx.homeTeam).slice(0, 8)}`;
        const codeUpper = String(sx.code || "").toUpperCase();
        const flagIso = codeUpper === "COL" ? "co" : codeUpper === "ARG" ? "ar" : codeUpper === "MEX" ? "mx" : codeUpper === "CHL" || codeUpper === "CHI" ? "cl" : codeUpper === "PER" ? "pe" : codeUpper === "BRA" ? "br" : codeUpper === "URU" ? "uy" : codeUpper === "ECU" ? "ec" : "un";
        const sanitizedSxChannels = (sx.channels || []).map((ch, cIdx) => ({
          ...ch,
          label: sanitizeScrapedChannelLabel(ch.label, cIdx + 1)
        }));
        const sxSlug = eg?.leagueSlug || (fm ? `fotmob.${fm.leagueId}` : `live.${normalizeTeamToken(sx.leagueName || "directo")}`);
        const sxRegion = fm ? getRegionLabelFromCcode(fm.ccode) : codeUpper || "Internacional";
        const sxLeagueName = eg?.tournamentName || fm?.leagueName || sx.leagueName || "F\xFAtbol en Vivo";
        const sxFlag = fm?.regionFlagUrl || `https://flagcdn.com/w40/${flagIso}.png`;
        const sxPriority = codeUpper === "ES" || fm?.ccode === "ESP" || fm?.ccode === "EUR" ? 5 : 22;
        const sxLeagueDef = {
          slug: sxSlug,
          regionName: sxRegion,
          leagueName: sxLeagueName,
          regionFlagUrl: sxFlag,
          priority: sxPriority,
          broadcasterProfile: /laliga/i.test(sxLeagueName) ? "laliga" : fm?.ccode === "ESP" ? "laliga" : fm?.ccode === "INT" ? "spain_nt" : "europe"
        };
        const resolvedHomeName = eg?.homeTeam || fm?.homeName || sx.homeTeam;
        const resolvedAwayName = eg?.awayTeam || fm?.awayName || sx.awayTeam;
        const sxHomeScore = ls && ls.statusState !== "upcoming" ? ls.homeScore : eg && eg.statusState !== "upcoming" ? eg.homeScore : fm && fm.statusState !== "upcoming" ? fm.homeScore : "-";
        const sxAwayScore = ls && ls.statusState !== "upcoming" ? ls.awayScore : eg && eg.statusState !== "upcoming" ? eg.awayScore : fm && fm.statusState !== "upcoming" ? fm.awayScore : "-";
        items.push({
          id: eg?.eventId ? `fb-${eg.eventId}` : `fb-${sxId}`,
          eventId: eg?.eventId || fm?.fotmobId || sxId,
          fotmobMatchId: fm?.fotmobId,
          leagueSlug: sxSlug,
          regionName: sxRegion,
          leagueName: sxLeagueName,
          groupTitle: `${codeUpper || "En Vivo"}: ${sxLeagueName}`,
          regionFlagUrl: sxFlag,
          priority: sxPriority,
          kickoffIso: fm?.utcTime || resolvedDateObj.toISOString(),
          kickoffTime: fm?.kickoffTime || formattedLocalTime,
          kickoffMs: resolvedKickoffMs || nowMs,
          statusState: sxStatusState,
          statusLabel: sxStatusLabel,
          homeTeam: resolvedHomeName,
          awayTeam: resolvedAwayName,
          homeShort: eg?.homeShort || resolvedHomeName.slice(0, 3).toUpperCase(),
          awayShort: eg?.awayShort || resolvedAwayName.slice(0, 3).toUpperCase(),
          homeLogo: fm?.homeLogo || sx.homeLogo || eg?.homeLogo,
          awayLogo: fm?.awayLogo || sx.awayLogo || eg?.awayLogo,
          homeScore: sxHomeScore,
          awayScore: sxAwayScore,
          homeRedCards: fm?.homeRedCards || 0,
          awayRedCards: fm?.awayRedCards || 0,
          channels: sanitizedSxChannels,
          _leagueDef: sxLeagueDef,
          _espnBroadcasts: []
        });
      }
    }
    for (const fm of fotmobMatches) {
      if (matchedFotmobIds.has(fm.fotmobId)) continue;
      const fmContext = `${fm.leagueName || ""} ${fm.homeName} ${fm.awayName}`;
      const alreadyInBoard = items.find((it) => {
        const itContext = `${it.leagueSlug || ""} ${it.leagueName || ""} ${it.homeTeam} ${it.awayTeam}`;
        if (!areFootballFixtureCategoriesCompatible(itContext, fmContext)) {
          return false;
        }
        if (it.kickoffMs > 0 && fm.kickoffMs > 0 && Math.abs(it.kickoffMs - fm.kickoffMs) > MAX_FEED_KICKOFF_DRIFT_MS2) {
          return false;
        }
        return doFootballTeamNamesMatch(it.homeTeam, fm.homeName) && doFootballTeamNamesMatch(it.awayTeam, fm.awayName) || doFootballTeamNamesMatch(it.homeTeam, fm.awayName) && doFootballTeamNamesMatch(it.awayTeam, fm.homeName);
      });
      if (alreadyInBoard) {
        matchedFotmobIds.add(fm.fotmobId);
        if (!alreadyInBoard.fotmobMatchId) alreadyInBoard.fotmobMatchId = fm.fotmobId;
        const boardFarInFuture = alreadyInBoard.kickoffMs > 0 && alreadyInBoard.kickoffMs - boardBuildNowMs > FUTURE_LIVE_GUARD_MS;
        if (fm.statusState === "live" && !boardFarInFuture) {
          alreadyInBoard.statusState = "live";
          if (fm.statusLabel) alreadyInBoard.statusLabel = fm.statusLabel;
          alreadyInBoard.homeScore = fm.homeScore;
          alreadyInBoard.awayScore = fm.awayScore;
        }
        continue;
      }
      if (fm.statusState !== "live" && fm.ccode !== "INT" && fm.ccode !== "ESP" && fm.ccode !== "EUR") {
        continue;
      }
      const pseudoLeague = {
        slug: `fotmob.${fm.leagueId}`,
        regionName: getRegionLabelFromCcode(fm.ccode),
        leagueName: fm.leagueName,
        regionFlagUrl: fm.regionFlagUrl,
        priority: fm.statusState === "live" ? 11 : 28,
        broadcasterProfile: fm.ccode === "ESP" ? "laliga" : fm.ccode === "INT" ? "spain_nt" : "europe"
      };
      items.push({
        id: `fb-fm-${fm.fotmobId}`,
        eventId: fm.fotmobId,
        fotmobMatchId: fm.fotmobId,
        leagueSlug: pseudoLeague.slug,
        regionName: pseudoLeague.regionName,
        leagueName: fm.leagueName,
        groupTitle: `${pseudoLeague.regionName}: ${fm.leagueName}`,
        regionFlagUrl: fm.regionFlagUrl,
        priority: pseudoLeague.priority,
        kickoffIso: fm.utcTime || (/* @__PURE__ */ new Date()).toISOString(),
        kickoffTime: fm.kickoffTime,
        kickoffMs: fm.kickoffMs,
        statusState: fm.statusState,
        statusLabel: fm.statusLabel,
        matchdayLabel: fm.leagueName || "F\xFAtbol en Directo",
        spanishBroadcaster: null,
        verifiedTvGuide: { checked: false },
        homeTeam: fm.homeName,
        awayTeam: fm.awayName,
        homeShort: fm.homeName.slice(0, 3).toUpperCase(),
        awayShort: fm.awayName.slice(0, 3).toUpperCase(),
        homeLogo: fm.homeLogo,
        awayLogo: fm.awayLogo,
        homeScore: fm.homeScore,
        awayScore: fm.awayScore,
        homeRedCards: fm.homeRedCards,
        awayRedCards: fm.awayRedCards,
        channels: [],
        _leagueDef: pseudoLeague,
        _espnBroadcasts: []
      });
    }
    const verifyTargets = items.filter((it) => it.statusState !== "finished" && it._leagueDef);
    await Promise.race([
      runWithConcurrency(verifyTargets, 12, async (it) => {
        const verifiedSchedule = await verifySingleFixtureTvSchedule({
          homeTeam: it.homeTeam,
          awayTeam: it.awayTeam,
          kickoffMs: it.kickoffMs,
          fotmobMatchId: it.fotmobMatchId,
          espnBroadcasts: it._espnBroadcasts || [],
          queryExternalListings: true
        });
        it.spanishBroadcaster = resolveVerifiedSpanishBroadcasterBadge(verifiedSchedule);
        it.verifiedTvGuide = buildVerifiedTvGuideSummary(verifiedSchedule);
        const verifiedChannels = buildFootballMatchChannels({
          matchId: it.id,
          homeTeam: it.homeTeam,
          awayTeam: it.awayTeam,
          statusState: it.statusState,
          league: it._leagueDef,
          scrapedMatches,
          kickoffMs: it.kickoffMs,
          preferredLang,
          verifiedSchedule
        });
        const existingUrls = new Set(verifiedChannels.map((c) => c.sourceUrl));
        const hasPrimaryDirectFeeds = verifiedChannels.some(
          (c) => c.resolverType === "tdt_hls" && !THIRD_PARTY_SCRAPER_TRACK_RE.test(String(c.sourceUrl || ""))
        );
        for (const extraCh of it.channels || []) {
          if (!extraCh?.sourceUrl || existingUrls.has(extraCh.sourceUrl)) continue;
          if (isBlocked1001Track(extraCh)) continue;
          if (hasPrimaryDirectFeeds && (extraCh.resolverType === "sports_channel" || THIRD_PARTY_SCRAPER_TRACK_RE.test(String(extraCh.sourceUrl || "")))) {
            continue;
          }
          existingUrls.add(extraCh.sourceUrl);
          verifiedChannels.push(extraCh);
        }
        it.channels = verifiedChannels;
        it._enriched = true;
      }),
      new Promise((resolve) => setTimeout(resolve, 2600))
    ]);
    for (const it of verifyTargets) {
      if (!it._enriched && it._leagueDef) {
        const fastSchedule = await verifySingleFixtureTvSchedule({
          homeTeam: it.homeTeam,
          awayTeam: it.awayTeam,
          kickoffMs: it.kickoffMs,
          fotmobMatchId: it.fotmobMatchId,
          espnBroadcasts: it._espnBroadcasts || [],
          queryExternalListings: false
        });
        it.spanishBroadcaster = resolveVerifiedSpanishBroadcasterBadge(fastSchedule);
        it.verifiedTvGuide = buildVerifiedTvGuideSummary(fastSchedule);
        const fallbackChannels = buildFootballMatchChannels({
          matchId: it.id,
          homeTeam: it.homeTeam,
          awayTeam: it.awayTeam,
          statusState: it.statusState,
          league: it._leagueDef,
          scrapedMatches,
          kickoffMs: it.kickoffMs,
          preferredLang,
          verifiedSchedule: fastSchedule
        });
        const seenFallback = new Set(fallbackChannels.map((c) => c.sourceUrl));
        const hasPrimaryDirectFallback = fallbackChannels.some(
          (c) => c.resolverType === "tdt_hls" && !THIRD_PARTY_SCRAPER_TRACK_RE.test(String(c.sourceUrl || ""))
        );
        for (const extraCh of it.channels || []) {
          if (!extraCh?.sourceUrl || seenFallback.has(extraCh.sourceUrl)) continue;
          if (isBlocked1001Track(extraCh)) continue;
          if (hasPrimaryDirectFallback && (extraCh.resolverType === "sports_channel" || THIRD_PARTY_SCRAPER_TRACK_RE.test(String(extraCh.sourceUrl || "")))) {
            continue;
          }
          seenFallback.add(extraCh.sourceUrl);
          fallbackChannels.push(extraCh);
        }
        it.channels = fallbackChannels;
        it._enriched = true;
      }
    }
    const cleanItems = items.map((it) => {
      const copy = { ...it };
      delete copy._leagueDef;
      delete copy._espnBroadcasts;
      delete copy._enriched;
      return copy;
    });
    cleanItems.sort((a, b) => {
      const rank = (s) => s === "live" ? 0 : s === "upcoming" ? 1 : 2;
      if (rank(a.statusState) !== rank(b.statusState)) {
        return rank(a.statusState) - rank(b.statusState);
      }
      const aFeat = isFeaturedSpanishClubMatch(a.homeTeam, a.awayTeam, `${a.leagueSlug} ${a.leagueName}`) ? 0 : 1;
      const bFeat = isFeaturedSpanishClubMatch(b.homeTeam, b.awayTeam, `${b.leagueSlug} ${b.leagueName}`) ? 0 : 1;
      if (aFeat !== bFeat) return aFeat - bFeat;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.kickoffMs - b.kickoffMs;
    });
    const warmCountNow = getAllWarmProviderCatalogs().filter((c) => c.liveStreams.length > 0).length;
    const boardEntry = { dateKey, matches: cleanItems, ts: Date.now(), warmCount: warmCountNow };
    footballBoardByTzDateCache.set(`${dateKey}:${timeZone}`, boardEntry);
    if (footballBoardByTzDateCache.size > 24) {
      const oldestKey = footballBoardByTzDateCache.keys().next().value;
      if (oldestKey) footballBoardByTzDateCache.delete(oldestKey);
    }
    if (isToday && timeZone === "Europe/Madrid") {
      cachedFootballBoard = boardEntry;
    } else if (isToday && !cachedFootballBoard) {
      cachedFootballBoard = boardEntry;
    }
    livePushHub.broadcastPublic("football-board:update", {
      dateKey,
      count: cleanItems.length,
      ts: boardEntry.ts
    });
    if (isToday) {
      void dispatchFootballBoardAlerts(cleanItems).catch(() => {
      });
    }
    const prioritizedItems = cleanItems.map((m) => ({
      ...m,
      channels: orderBoardChannels(m.channels || [], m.leagueSlug, preferredLang)
    }));
    return { dateKey, matches: prioritizedItems };
  } catch (err) {
    logger.warn({ err, dateKey }, "football_matchboard_fetch_error");
    const fallbackEntry = footballBoardByTzDateCache.get(`${dateKey}:${timeZone}`) || cachedFootballBoard;
    const fallbackItems = (fallbackEntry?.matches || []).map((m) => ({
      ...m,
      channels: orderBoardChannels(m.channels || [], m.leagueSlug, preferredLang)
    }));
    return { dateKey, matches: fallbackItems };
  }
}

// server/utils/gracefulShutdown.ts
init_logger();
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
var app = express4();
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
registerClipsRoutes(app);
var httpServer = createServer(app);
httpServer.listen(MEDIA_PORT, "0.0.0.0", () => {
  logger.info({ port: MEDIA_PORT }, "riffan_media_plane_started");
  if (process.env.MEDIA_PLANE_CLIPS === "1") {
    startTeamAutoGoalDvrService(() => getFootballBoardMatches({ lang: "ES" }));
  }
});
var shutdown = createGracefulShutdownHandler({
  httpServer,
  cleanupSessions: [
    () => {
      destroyAllLiveDvbSessions();
      stopTeamAutoGoalDvrService();
    }
  ]
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
