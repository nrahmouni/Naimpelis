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
import path from "path";
import { fileURLToPath } from "url";
var __filename, __dirname, ROOT_DIR, isProdEnv, parsedEnvPort, rawProxyScope, resolvedProxyScope, ENV;
var init_env = __esm({
  "server/config/env.ts"() {
    __filename = fileURLToPath(import.meta.url);
    __dirname = path.dirname(__filename);
    ROOT_DIR = path.resolve(__dirname, "../..");
    isProdEnv = process.env.NODE_ENV === "production";
    parsedEnvPort = Number(process.env.PORT);
    rawProxyScope = String(process.env.RIFFAN_SPAIN_PROXY_SCOPE || "auto_spanish").trim().toLowerCase();
    resolvedProxyScope = rawProxyScope === "all_streaming" || rawProxyScope === "off" ? rawProxyScope : "auto_spanish";
    ENV = {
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
import os3 from "os";
import { monitorEventLoopDelay } from "perf_hooks";
var RuntimeMetricsCollector, runtimeMetrics;
var init_runtimeMetricsCollector = __esm({
  "server/services/runtimeMetricsCollector.ts"() {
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
    runtimeMetrics = new RuntimeMetricsCollector();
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
var UPSTASH_URL, UPSTASH_TOKEN, snapshotWriteQueue;
var init_distributedStore = __esm({
  "server/services/distributedStore.ts"() {
    init_logger();
    UPSTASH_URL = String(
      process.env.UPSTASH_REDIS_REST_URL || process.env.REDIS_REST_URL || ""
    ).trim().replace(/\/+$/, "");
    UPSTASH_TOKEN = String(
      process.env.UPSTASH_REDIS_REST_TOKEN || process.env.REDIS_REST_TOKEN || ""
    ).trim();
    snapshotWriteQueue = Promise.resolve();
  }
});

// server/services/footballHelpers/teamMatchingAndFotmobDay.ts
var init_teamMatchingAndFotmobDay = __esm({
  "server/services/footballHelpers/teamMatchingAndFotmobDay.ts"() {
  }
});

// server/services/footballHelpers/liveScoreFallback.ts
var init_liveScoreFallback = __esm({
  "server/services/footballHelpers/liveScoreFallback.ts"() {
    init_teamMatchingAndFotmobDay();
  }
});

// server/services/footballHelpers/espnSummaryFallback.ts
var init_espnSummaryFallback = __esm({
  "server/services/footballHelpers/espnSummaryFallback.ts"() {
    init_teamMatchingAndFotmobDay();
    init_liveScoreFallback();
  }
});

// server/services/footballHelpers/fotmobDetailsParsers.ts
var init_fotmobDetailsParsers = __esm({
  "server/services/footballHelpers/fotmobDetailsParsers.ts"() {
    init_teamMatchingAndFotmobDay();
  }
});

// server/services/footballHelpers/standingsParser.ts
var init_standingsParser = __esm({
  "server/services/footballHelpers/standingsParser.ts"() {
    init_teamMatchingAndFotmobDay();
  }
});

// server/services/footballLiveService.ts
var init_footballLiveService = __esm({
  "server/services/footballLiveService.ts"() {
    init_teamMatchingAndFotmobDay();
    init_espnSummaryFallback();
    init_fotmobDetailsParsers();
    init_standingsParser();
    init_liveScoreFallback();
    init_teamMatchingAndFotmobDay();
  }
});

// server/services/pushNotificationService.ts
import fs6 from "fs";
import { createRequire } from "module";
import path6 from "path";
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
function ensureCacheDir() {
  try {
    if (!fs6.existsSync(CACHE_DIR)) {
      fs6.mkdirSync(CACHE_DIR, { recursive: true });
    }
  } catch {
  }
}
function getOrInitVapidKeys() {
  if (cachedVapidKeys) return cachedVapidKeys;
  const subject = ENV.vapidSubject || "mailto:soporte@tvriffan.ai.studio";
  if (ENV.vapidPublicKey && ENV.vapidPrivateKey) {
    cachedVapidKeys = {
      publicKey: ENV.vapidPublicKey,
      privateKey: ENV.vapidPrivateKey,
      subject
    };
  } else {
    try {
      if (fs6.existsSync(VAPID_KEYS_FILE)) {
        const parsed = JSON.parse(fs6.readFileSync(VAPID_KEYS_FILE, "utf8"));
        if (parsed.publicKey && parsed.privateKey) {
          cachedVapidKeys = {
            publicKey: parsed.publicKey,
            privateKey: parsed.privateKey,
            subject
          };
        }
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
        ensureCacheDir();
        try {
          fs6.writeFileSync(VAPID_KEYS_FILE, JSON.stringify(cachedVapidKeys, null, 2), {
            mode: 384
          });
        } catch (err) {
          logger.warn({ err }, "vapid_keys_persist_failed");
        }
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
    if (fs6.existsSync(SUBSCRIPTIONS_FILE)) {
      const raw = JSON.parse(fs6.readFileSync(SUBSCRIPTIONS_FILE, "utf8"));
      mergeSubscriptions(raw);
    }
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
    const payload = JSON.stringify(entries);
    const tmpFile = `${SUBSCRIPTIONS_FILE}.tmp-${process.pid}`;
    persistChain = persistChain.then(async () => {
      await fs6.promises.mkdir(CACHE_DIR, { recursive: true });
      await fs6.promises.writeFile(tmpFile, payload, { mode: 384 });
      await fs6.promises.rename(tmpFile, SUBSCRIPTIONS_FILE);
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
var require2, webpush, CACHE_DIR, VAPID_KEYS_FILE, SUBSCRIPTIONS_FILE, MAX_STORED_SUBSCRIPTIONS, ALLOWED_PUSH_EXACT_HOSTS, ALLOWED_PUSH_SUFFIXES, cachedVapidKeys, vapidConfigured, subscriptions, diskLoaded, distributedSyncStarted, persistTimer, persistChain, PUSH_DISTRIBUTED_KEY;
var init_pushNotificationService = __esm({
  "server/services/pushNotificationService.ts"() {
    init_env();
    init_logger();
    init_distributedStore();
    require2 = createRequire(import.meta.url);
    webpush = require2("web-push");
    CACHE_DIR = path6.join(ROOT_DIR, ".cache");
    VAPID_KEYS_FILE = path6.join(CACHE_DIR, "vapid-keys.json");
    SUBSCRIPTIONS_FILE = path6.join(CACHE_DIR, "push-subscriptions.json");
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
import express3 from "express";
import compression from "compression";
import { createServer } from "http";

// server/middleware/errorHandler.ts
init_logger();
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
function verifyControlApiCaller(req) {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) return true;
  if (isLoopbackInternalProbe(req)) return true;
  const internalToken = String(process.env.INTERNAL_API_TOKEN || "").trim();
  const providedInternal = String(req.headers["x-internal-token"] || "").trim();
  if (internalToken && providedInternal) {
    const a = Buffer.from(internalToken, "utf8");
    const b = Buffer.from(providedInternal, "utf8");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  const originHeader = String(req.headers.origin || "").trim();
  const refererHeader = String(req.headers.referer || "").trim();
  if (originHeader || refererHeader) {
    return isTrustedAppOrigin(req);
  }
  if (req.headers.authorization || req.headers["x-riffan-user-id"] || req.headers["x-belix-session"] || req.headers["x-requested-with"]) {
    return true;
  }
  const ua = String(req.headers["user-agent"] || "");
  if (/\b(?:Tizen|Web0S|webOS|ExoPlayer|Dalvik|Android\s*TV|RiffanTV)\b/i.test(ua)) {
    return true;
  }
  const ip = String(req.ip || req.socket?.remoteAddress || "");
  if (ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1") {
    return true;
  }
  return false;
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

// server/utils/lruCache.ts
var SingleFlightRegistry = class {
  inflight = /* @__PURE__ */ new Map();
  async run(key, fn) {
    const existing = this.inflight.get(key);
    if (existing) return existing;
    const promise = fn().finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, promise);
    return promise;
  }
  get size() {
    return this.inflight.size;
  }
};

// server/routes/proxies/dvbTranscoder.ts
init_logger();

// server/routes/proxies/dvbCodecProbe.ts
import os2 from "os";
import { spawn } from "child_process";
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
    const path7 = u.pathname.toLowerCase();
    if (host === "ajax.googleapis.com") {
      return /^\/ajax\/libs\/(jquery|hls\.js|video\.js|plyr)\//i.test(path7);
    }
    if (host === "cdnjs.cloudflare.com") {
      return /^\/ajax\/libs\/(jquery|hls\.js|video\.js|plyr|font-awesome|clappr|shaka-player|dashjs)\//i.test(
        path7
      );
    }
    if (host === "cdn.jsdelivr.net" || host === "unpkg.com") {
      return /\/(jquery|hls\.js|video\.js|plyr|clappr|artplayer|shaka-player|dashjs)(?:@|\/)/i.test(
        path7
      );
    }
    if (host === "code.jquery.com") {
      return /^\/jquery-/i.test(path7);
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

// server/routes/proxies/hlsProxyHandler.ts
init_logger();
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

// server/services/liveSignalOrchestrator.ts
init_distributedStore();

// src/shared/canonicalChannelSeal.ts
var NOISE_QUALITY_RE = /\b(fhd|uhd|4k|hd|sd|hevc|h265|h\.265|h264|h\.264|1080p|720p|50fps|60fps|25fps|low|raw|bak|backup|vip|pro|ultra|fast|cdn|direct|hls|ts|mp4|mpegts|vod|live|tv|channel|stream|mirror|sat|satellite|iptv|acestream|dvb)\b/gi;
var PROVIDER_NOISE_RE = /\b(shark|belix|atresplayer|rtve|rbtv|rojadirecta|elcano|octopus|clipbox|daddylive|dlhd|streamxhd|stmify|iptv|xtream|ott|teleup|megaplay)\b/gi;
var FOREIGN_GEO_RE = /\b(latam|mexico|méxico|argentina|colombia|chile|peru|perú|ecuador|venezuela|uruguay|paraguay|bolivia|brasil|brazil|usa|eeuu|us|uk|en|english|france|fr|ital[iy]|germany|de\b|portugal|pt\b|arabic|ar\b|turk|tr\b|poland|pl\b|usa\s+hd)\b/i;
var MULTI_NUMBER_RE = /\b(?:canal|ch|multi|m\+|dazn|laliga|hypermotion|campeones|champions|deportes|vamos|eurosport|bein|espn|fox|tnt|sky|arena)?\s*([1-9][0-9]?)\b(?!\s*(?:k|p|fps|mbps)\b)/i;
var BRAND_GROUPS = [
  { key: "dazn_laliga", pattern: /\bdazn\s*(?:la\s*liga|laliga)\b/i },
  { key: "laliga_hypermotion", pattern: /\b(?:la\s*liga|laliga)?\s*hypermotion\b/i },
  { key: "movistar_laliga", pattern: /\b(?:m\+|movistar)?\s*(?:la\s*liga|laliga)\s*(?:tv|ea\s*sports)?\b/i },
  { key: "movistar_champions", pattern: /\b(?:m\+|movistar)?\s*(?:liga\s*de\s*)?(?:campeones|champions)\b/i },
  { key: "dazn_f1", pattern: /\bdazn\s*(?:f1|formula\s*1)\b/i },
  { key: "dazn_main", pattern: /\bdazn\b/i },
  { key: "movistar_vamos", pattern: /\b(?:m\+|movistar)?\s*(?:#\s*)?vamos\b/i },
  { key: "movistar_deportes", pattern: /\b(?:m\+|movistar)?\s*deportes\b/i },
  { key: "movistar_plus", pattern: /\b(?:m\+|movistar\s*plus\+?|#0)\b/i },
  { key: "eurosport", pattern: /\beurosport\b/i },
  { key: "teledeporte", pattern: /\b(?:teledeporte|tdp)\b/i },
  { key: "gol_play", pattern: /\bgol\s*(?:play|stadium|tv)?\b/i },
  { key: "real_madrid_tv", pattern: /\b(?:real\s*madrid\s*tv|rmtv)\b/i },
  { key: "esport3", pattern: /\b(?:esport\s*3|esport3)\b/i },
  { key: "la1", pattern: /\b(?:tve\s*)?la\s*1\b/i },
  { key: "la2", pattern: /\b(?:tve\s*)?la\s*2\b/i },
  { key: "antena3", pattern: /\bantena\s*3\b/i },
  { key: "cuatro", pattern: /\bcuatro\b/i },
  { key: "telecinco", pattern: /\btelecinco\b/i },
  { key: "lasexta", pattern: /\bla\s*sexta\b/i },
  { key: "tv3", pattern: /\btv\s*3\b/i }
];
function extractMultiplexNumber(rawText) {
  const cleaned = String(rawText || "").replace(/\b(?:1080p|720p|480p|576p|4k|h\.?264|h\.?265|x264|x265|50fps|60fps|25fps|24h)\b/gi, " ").replace(/\b(?:esport\s*3|tv\s*3|la\s*1|la\s*2|antena\s*3|la\s*sexta|canal\s*24|24\s*horas)\b/gi, " ");
  const m = cleaned.match(MULTI_NUMBER_RE);
  if (!m || !m[1]) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0 || n > 30) return null;
  return String(n);
}
function normalizeChannelIdentitySlug(idOrSlug, displayName) {
  const raw = `${displayName || ""} ${idOrSlug || ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  for (const brand of BRAND_GROUPS) {
    if (brand.pattern.test(raw)) {
      const multiBrands = /* @__PURE__ */ new Set([
        "movistar_laliga",
        "laliga_hypermotion",
        "movistar_champions",
        "dazn_laliga",
        "dazn_main",
        "movistar_vamos",
        "movistar_deportes",
        "eurosport"
      ]);
      if (multiBrands.has(brand.key)) {
        const num = extractMultiplexNumber(raw);
        return num ? `${brand.key}_${num}` : brand.key;
      }
      return brand.key;
    }
  }
  const stripped = raw.replace(/\[[^\]]*\]|\([^)]*\)/g, " ").replace(NOISE_QUALITY_RE, " ").replace(PROVIDER_NOISE_RE, " ").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return stripped || String(idOrSlug || "channel").toLowerCase().replace(/[^a-z0-9]+/g, "_");
}
function isForeignVariantChannel(label, url = "", lang = "") {
  const l = String(lang || "").trim().toUpperCase();
  if (l && l !== "ES" && l !== "CA" && l !== "ESP" && l !== "SPA") {
    if (/^(EN|FR|DE|IT|PT|AR|TR|PL|RU|LAT|MX|US|UK|BR)/.test(l)) return true;
  }
  const combined = `${label || ""} ${url || ""}`;
  return FOREIGN_GEO_RE.test(combined);
}
function createCanonicalChannelSeal(input) {
  const rawName = String(input.channelName || input.channelId || "").trim();
  const rawId = String(input.channelId || rawName).trim();
  const slug = normalizeChannelIdentitySlug(rawId, rawName);
  const multiplexNumber = extractMultiplexNumber(rawName || rawId);
  const targetRegion = input.targetRegion || (isForeignVariantChannel(rawName) ? "GLOBAL" : "ES");
  return {
    canonicalId: rawId || slug,
    canonicalSlug: slug,
    displayName: rawName || rawId || slug,
    multiplexNumber,
    targetRegion,
    expectedProgram: input.expectedProgram?.trim() || void 0,
    createdAt: Date.now()
  };
}
function isTrackMatchingChannelSeal(seal, track) {
  if (!seal || !seal.canonicalSlug) return true;
  const trackLabel = String(
    track.channelName || track.label || track.name || track.title || ""
  ).trim();
  const trackUrl = String(
    track.resolvedStreamUrl || track.sourceUrl || track.streamUrl || track.url || ""
  ).trim();
  if (seal.targetRegion === "ES" && isForeignVariantChannel(trackLabel, trackUrl, track.lang)) {
    return false;
  }
  const isGenericMirrorLabel = !trackLabel || /^(?:servidor|server|opci[oó]n|option|mirror|cdn|hd|fhd|4k|sd|auto|directo|live|canal|stream|vip|pro)\s*#?\d*$/i.test(
    trackLabel.replace(/\[[^\]]*\]/g, "").trim()
  );
  if (track.epgChannelId) {
    const epgSlug = normalizeChannelIdentitySlug(track.epgChannelId, track.epgChannelId);
    if (epgSlug && epgSlug !== seal.canonicalSlug) {
      const sealBase2 = seal.canonicalSlug.replace(/_\d+$/, "");
      const epgBase = epgSlug.replace(/_\d+$/, "");
      if (sealBase2 !== epgBase || extractMultiplexNumber(track.epgChannelId) !== seal.multiplexNumber) {
        return false;
      }
    }
  }
  if (isGenericMirrorLabel) {
    const urlBrandSlug = normalizeChannelIdentitySlug("", trackUrl);
    for (const brand of BRAND_GROUPS) {
      if (brand.pattern.test(trackUrl)) {
        const sealBase2 = seal.canonicalSlug.replace(/_\d+$/, "");
        if (brand.key !== sealBase2) return false;
        const urlMux = extractMultiplexNumber(trackUrl);
        if (seal.multiplexNumber && urlMux && urlMux !== seal.multiplexNumber) return false;
      }
    }
    void urlBrandSlug;
    return true;
  }
  const candidateSlug = normalizeChannelIdentitySlug(track.id || "", trackLabel);
  if (candidateSlug === seal.canonicalSlug) {
    return true;
  }
  const sealBase = seal.canonicalSlug.replace(/_\d+$/, "");
  const candBase = candidateSlug.replace(/_\d+$/, "");
  const candMux = extractMultiplexNumber(trackLabel);
  if (seal.multiplexNumber !== null || candMux !== null) {
    if (seal.multiplexNumber !== candMux) {
      const isImplicitOne = seal.multiplexNumber === null && candMux === "1" || seal.multiplexNumber === "1" && candMux === null;
      if (!isImplicitOne) {
        return false;
      }
    }
  }
  if (sealBase === candBase) {
    return true;
  }
  const sealTokens = new Set(sealBase.split("_").filter((t) => t.length >= 2));
  const candTokens = new Set(candBase.split("_").filter((t) => t.length >= 2));
  if (sealTokens.size === 0 || candTokens.size === 0) return false;
  let overlap = 0;
  for (const t of sealTokens) {
    if (candTokens.has(t)) overlap += 1;
  }
  const minRequired = Math.min(sealTokens.size, candTokens.size);
  return overlap >= minRequired && Math.abs(sealTokens.size - candTokens.size) <= 1;
}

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

// server/routes/proxies/liveSegmentCache.ts
var liveManifestCache = new LruTtlCache(800, 1e4);
var liveTsSegmentCache = new LruTtlCache(400, 3e4);
function setCachedLiveTsSegment(url, buf, contentType = "video/mp2t") {
  if (!url || !buf || buf.length === 0) return;
  liveTsSegmentCache.set(url, {
    buf,
    contentType,
    ts: Date.now()
  });
}
function deriveNextPredictedSegmentUrl(segmentUrl) {
  try {
    const parsed = new URL(segmentUrl);
    const match = parsed.pathname.match(/^(.*?)(\d+)(\.[a-z0-9]{1,5})$/i);
    if (!match) return null;
    const [, prefix, digits, ext] = match;
    const nextNum = Number(digits) + 1;
    const padded = digits.startsWith("0") && String(nextNum).length < digits.length ? String(nextNum).padStart(digits.length, "0") : String(nextNum);
    parsed.pathname = `${prefix}${padded}${ext}`;
    return parsed.href;
  } catch {
    return null;
  }
}

// server/routes/proxies/hlsProxyHandler.ts
var MANIFEST_ORIGIN_BUDGET_MS = Math.max(
  900,
  Number(process.env.HLS_MANIFEST_TIMEOUT_MS || 1500)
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
      const retryBudgetMs = Math.min(950, MANIFEST_ORIGIN_BUDGET_MS);
      upstream = await streamingFetch(targetUrl, {
        headers: noOriginHeaders,
        signal: AbortSignal.timeout(retryBudgetMs),
        timeoutMs: retryBudgetMs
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
          const predictedNextSeg = deriveNextPredictedSegmentUrl(latestSeg);
          if (predictedNextSeg) {
            prefetchSegmentToWarmCache(predictedNextSeg, effectiveReferer).catch(() => {
            });
          }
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
init_runtimeMetricsCollector();

// server/services/mpegtsNalParser.ts
var TS_PACKET_SIZE = 188;
var TS_SYNC_BYTE = 71;
var PTS_MODULO = 8589934592;
var CODEC_FINGERPRINT_TTL_MS = 12 * 60 * 60 * 1e3;
var codecFingerprintCache = new LruTtlCache(
  800,
  CODEC_FINGERPRINT_TTL_MS
);
var codecFingerprintStore = {
  get(key) {
    const clean = String(key || "").trim();
    if (!clean) return null;
    return codecFingerprintCache.get(clean) || null;
  },
  set(key, entry) {
    const clean = String(key || "").trim();
    if (!clean) return;
    codecFingerprintCache.set(
      clean,
      {
        ...entry,
        updatedAt: Date.now()
      },
      CODEC_FINGERPRINT_TTL_MS
    );
  },
  delete(key) {
    const clean = String(key || "").trim();
    if (clean) codecFingerprintCache.delete(clean);
  },
  clear() {
    codecFingerprintCache.clear();
  },
  size() {
    return codecFingerprintCache.size;
  }
};
function findAlignedTsOffset(buf) {
  if (!buf || buf.length < TS_PACKET_SIZE) return -1;
  const maxTripleOffset = Math.min(buf.length - TS_PACKET_SIZE * 2 - 1, 1024);
  for (let i = 0; i <= maxTripleOffset; i++) {
    if (buf[i] === TS_SYNC_BYTE && buf[i + TS_PACKET_SIZE] === TS_SYNC_BYTE && buf[i + TS_PACKET_SIZE * 2] === TS_SYNC_BYTE) {
      return i;
    }
  }
  const maxPairOffset = Math.min(buf.length - TS_PACKET_SIZE - 1, 1024);
  for (let i = 0; i <= maxPairOffset; i++) {
    if (buf[i] === TS_SYNC_BYTE && buf[i + TS_PACKET_SIZE] === TS_SYNC_BYTE) {
      return i;
    }
  }
  return buf[0] === TS_SYNC_BYTE ? 0 : -1;
}
function mapVideoStreamType(st) {
  if (st === 27) return "h264";
  if (st === 36) return "hevc";
  if (st === 1 || st === 2) return "mpeg2video";
  return "unknown";
}
function mapAudioStreamType(st) {
  if (st === 15) return "aac";
  if (st === 17) return "aac_latm";
  if (st === 3 || st === 4) return "mp3";
  if (st === 129) return "ac3";
  if (st === 135 || st === 6) return "eac3";
  return "unknown";
}
function isVideoStreamType(st) {
  return st === 27 || st === 36 || st === 1 || st === 2 || st === 16;
}
function isAudioStreamType(st) {
  return st === 15 || st === 17 || st === 3 || st === 4 || st === 129 || st === 135;
}
function getTsPayloadOffset(packet) {
  if (packet.length < TS_PACKET_SIZE || packet[0] !== TS_SYNC_BYTE) return -1;
  const afc = packet[3] >> 4 & 3;
  if (afc === 0 || afc === 2) return -1;
  let offset = 4;
  if (afc === 3) {
    const adaptLen = packet[4];
    offset = 5 + adaptLen;
  }
  return offset < TS_PACKET_SIZE ? offset : -1;
}
function parsePatPmtPid(payload, pusi) {
  let ptr = 0;
  if (pusi) {
    if (payload.length < 1) return null;
    ptr += 1 + payload[0];
  }
  if (ptr + 12 > payload.length) return null;
  if (payload[ptr] !== 0) return null;
  const sectionLength = (payload[ptr + 1] & 15) << 8 | payload[ptr + 2];
  const sectionEnd = Math.min(payload.length, ptr + 3 + sectionLength - 4);
  let pos = ptr + 8;
  while (pos + 4 <= sectionEnd) {
    const programNumber = payload[pos] << 8 | payload[pos + 1];
    const pid = (payload[pos + 2] & 31) << 8 | payload[pos + 3];
    if (programNumber !== 0 && pid >= 16) {
      return pid;
    }
    pos += 4;
  }
  return null;
}
function parsePmtStreams(payload, pusi) {
  let ptr = 0;
  if (pusi) {
    if (payload.length < 1) return null;
    ptr += 1 + payload[0];
  }
  if (ptr + 12 > payload.length) return null;
  if (payload[ptr] !== 2) return null;
  const sectionLength = (payload[ptr + 1] & 15) << 8 | payload[ptr + 2];
  const sectionEnd = Math.min(payload.length, ptr + 3 + sectionLength - 4);
  const programInfoLen = (payload[ptr + 10] & 15) << 8 | payload[ptr + 11];
  let pos = ptr + 12 + programInfoLen;
  let videoPid = null;
  let videoStreamType = null;
  let audioPid = null;
  let audioStreamType = null;
  while (pos + 5 <= sectionEnd) {
    const streamType = payload[pos];
    const esPid = (payload[pos + 1] & 31) << 8 | payload[pos + 2];
    const esInfoLen = (payload[pos + 3] & 15) << 8 | payload[pos + 4];
    if (isVideoStreamType(streamType) && videoPid === null) {
      videoPid = esPid;
      videoStreamType = streamType;
    } else if (isAudioStreamType(streamType) && audioPid === null) {
      audioPid = esPid;
      audioStreamType = streamType;
    }
    pos += 5 + esInfoLen;
  }
  return { videoPid, videoStreamType, audioPid, audioStreamType };
}
function decode33BitTimestamp(buf, offset) {
  if (offset + 5 > buf.length) return null;
  const b0 = buf[offset];
  const b1 = buf[offset + 1];
  const b2 = buf[offset + 2];
  const b3 = buf[offset + 3];
  const b4 = buf[offset + 4];
  const high = b0 >> 1 & 7;
  const mid = b1 << 7 | b2 >> 1 & 127;
  const low = b3 << 7 | b4 >> 1 & 127;
  return high * 1073741824 + mid * 32768 + low;
}
function encode33BitTimestamp(buf, offset, pts, markerTopNibble) {
  if (offset + 5 > buf.length) return;
  const modPts = (Math.floor(pts) % PTS_MODULO + PTS_MODULO) % PTS_MODULO;
  const b32_30 = Math.floor(modPts / 1073741824) & 7;
  const rem30 = modPts - b32_30 * 1073741824;
  const b29_15 = Math.floor(rem30 / 32768) & 32767;
  const b14_0 = rem30 % 32768;
  buf[offset] = (markerTopNibble & 15) << 4 | b32_30 << 1 | 1;
  buf[offset + 1] = b29_15 >> 7 & 255;
  buf[offset + 2] = (b29_15 & 127) << 1 | 1;
  buf[offset + 3] = b14_0 >> 7 & 255;
  buf[offset + 4] = (b14_0 & 127) << 1 | 1;
}
function parsePesPts(payload) {
  if (payload.length < 9 || payload[0] !== 0 || payload[1] !== 0 || payload[2] !== 1) {
    return { pts: null, dts: null, pesHeaderLen: 0 };
  }
  const streamId = payload[3];
  const hasOptHeader = streamId >= 192 && streamId <= 239 || streamId === 189;
  if (!hasOptHeader || payload.length < 9) {
    return { pts: null, dts: null, pesHeaderLen: 6 };
  }
  const ptsDtsFlags = payload[7] >> 6 & 3;
  const headerDataLen = payload[8];
  const pesHeaderLen = 9 + headerDataLen;
  let pts = null;
  let dts = null;
  if ((ptsDtsFlags === 2 || ptsDtsFlags === 3) && payload.length >= 14) {
    pts = decode33BitTimestamp(payload, 9);
  }
  if (ptsDtsFlags === 3 && payload.length >= 19) {
    dts = decode33BitTimestamp(payload, 14);
  }
  return { pts, dts, pesHeaderLen };
}
function scanAnnexBNals(data, codec) {
  let hasSps = false;
  let hasPps = false;
  let hasIdr = false;
  if (data.length < 5) return { hasSps, hasPps, hasIdr };
  for (let i = 0; i < data.length - 4; i++) {
    if (data[i] === 0 && data[i + 1] === 0) {
      let scLen = 0;
      if (data[i + 2] === 1) {
        scLen = 3;
      } else if (data[i + 2] === 0 && data[i + 3] === 1) {
        scLen = 4;
      }
      if (scLen > 0) {
        const nalBytePos = i + scLen;
        if (nalBytePos < data.length) {
          if (codec === "hevc") {
            const nalType = data[nalBytePos] >> 1 & 63;
            if (nalType === 32 || nalType === 33) hasSps = true;
            else if (nalType === 34) hasPps = true;
            else if (nalType === 19 || nalType === 20 || nalType === 21) hasIdr = true;
          } else {
            const nalType = data[nalBytePos] & 31;
            if (nalType === 7) hasSps = true;
            else if (nalType === 8) hasPps = true;
            else if (nalType === 5) hasIdr = true;
          }
        }
        i += scLen;
      }
    }
  }
  return { hasSps, hasPps, hasIdr };
}
function inspectMpegTsBuffer(buf) {
  const syncOffset = findAlignedTsOffset(buf);
  const empty = {
    validTs: false,
    syncOffset,
    packetCount: 0,
    pmtPid: null,
    videoPid: null,
    audioPid: null,
    videoStreamType: null,
    audioStreamType: null,
    videoCodec: "unknown",
    audioCodec: "unknown",
    hasVideo: false,
    hasAudio: false,
    hasPat: false,
    hasPmt: false,
    hasSps: false,
    hasPps: false,
    hasIdr: false,
    firstPatOffset: -1,
    firstPmtOffset: -1,
    firstIdrPacketOffset: -1,
    leadingOrphanVideoPackets: 0,
    firstPts: null,
    lastPts: null,
    durationSec: 0,
    mseCompatible: false,
    needsAacRemux: false
  };
  if (syncOffset < 0) return empty;
  let pmtPid = null;
  let videoPid = null;
  let audioPid = null;
  let videoStreamType = null;
  let audioStreamType = null;
  let hasPat = false;
  let hasPmt = false;
  let hasSps = false;
  let hasPps = false;
  let hasIdr = false;
  let firstPatOffset = -1;
  let firstPmtOffset = -1;
  let firstIdrPacketOffset = -1;
  let leadingOrphanVideoPackets = 0;
  let firstPts = null;
  let lastPts = null;
  let packetCount = 0;
  let currentVideoPesStartOffset = -1;
  let currentPesAccum = [];
  let currentPesBytes = 0;
  for (let off = syncOffset; off + TS_PACKET_SIZE <= buf.length; off += TS_PACKET_SIZE) {
    if (buf[off] !== TS_SYNC_BYTE) {
      const resync = buf.indexOf(TS_SYNC_BYTE, off + 1);
      if (resync < 0 || resync + TS_PACKET_SIZE > buf.length) break;
      off = resync - TS_PACKET_SIZE;
      continue;
    }
    packetCount += 1;
    const packet = buf.subarray(off, off + TS_PACKET_SIZE);
    const pusi = Boolean(packet[1] & 64);
    const pid = (packet[1] & 31) << 8 | packet[2];
    const payloadStart = getTsPayloadOffset(packet);
    if (payloadStart < 0) continue;
    const payload = packet.subarray(payloadStart);
    if (pid === 0) {
      const parsedPmt = parsePatPmtPid(payload, pusi);
      if (parsedPmt !== null) {
        hasPat = true;
        if (firstPatOffset < 0) firstPatOffset = off;
        if (pmtPid === null) pmtPid = parsedPmt;
      }
      continue;
    }
    if (pmtPid !== null && pid === pmtPid) {
      const pmt = parsePmtStreams(payload, pusi);
      if (pmt) {
        hasPmt = true;
        if (firstPmtOffset < 0) firstPmtOffset = off;
        if (pmt.videoPid !== null) {
          videoPid = pmt.videoPid;
          videoStreamType = pmt.videoStreamType;
        }
        if (pmt.audioPid !== null) {
          audioPid = pmt.audioPid;
          audioStreamType = pmt.audioStreamType;
        }
      }
      continue;
    }
    if (pusi) {
      const pesInfo = parsePesPts(payload);
      if (pesInfo.pts !== null) {
        if (firstPts === null) firstPts = pesInfo.pts;
        lastPts = pesInfo.pts;
      }
      if (videoPid === null && payload[0] === 0 && payload[1] === 0 && payload[2] === 1) {
        const sid = payload[3];
        if (sid >= 224 && sid <= 239) {
          videoPid = pid;
        } else if (sid >= 192 && sid <= 223 && audioPid === null) {
          audioPid = pid;
        }
      }
    }
    if (videoPid !== null && pid === videoPid) {
      const vCodecGuess = mapVideoStreamType(videoStreamType);
      if (pusi) {
        currentVideoPesStartOffset = off;
        currentPesAccum = [payload];
        currentPesBytes = payload.length;
      } else if (currentVideoPesStartOffset >= 0 && currentPesBytes < 16384) {
        currentPesAccum.push(payload);
        currentPesBytes += payload.length;
      }
      if (!hasIdr) {
        if (currentVideoPesStartOffset < 0) {
          leadingOrphanVideoPackets += 1;
        }
        const scanTarget = currentPesAccum.length === 1 ? currentPesAccum[0] : currentPesAccum.length > 1 ? Buffer.concat(currentPesAccum) : payload;
        const nalRes = scanAnnexBNals(
          scanTarget,
          vCodecGuess === "unknown" ? "h264" : vCodecGuess
        );
        if (nalRes.hasSps) hasSps = true;
        if (nalRes.hasPps) hasPps = true;
        if (nalRes.hasIdr) {
          hasIdr = true;
          firstIdrPacketOffset = currentVideoPesStartOffset >= 0 ? currentVideoPesStartOffset : off;
        } else if (pusi) {
          leadingOrphanVideoPackets += 1;
        }
      }
    }
  }
  const videoCodec = mapVideoStreamType(videoStreamType);
  const audioCodec = mapAudioStreamType(audioStreamType);
  const hasVideo = videoPid !== null;
  const hasAudio = audioPid !== null;
  let durationSec = 0;
  if (firstPts !== null && lastPts !== null) {
    let delta = lastPts - firstPts;
    if (delta < 0) delta += PTS_MODULO;
    if (delta > 0 && delta < 9e4 * 120) {
      durationSec = Number((delta / 9e4).toFixed(3));
    }
  }
  const needsAacRemux = Boolean(
    hasAudio && (audioCodec === "ac3" || audioCodec === "eac3" || audioCodec === "aac_latm")
  );
  const mseCompatible = Boolean(
    hasVideo && videoCodec !== "hevc" && videoCodec !== "mpeg2video" && !needsAacRemux
  );
  return {
    validTs: packetCount >= 2,
    syncOffset,
    packetCount,
    pmtPid,
    videoPid,
    audioPid,
    videoStreamType,
    audioStreamType,
    videoCodec,
    audioCodec,
    hasVideo,
    hasAudio,
    hasPat,
    hasPmt,
    hasSps,
    hasPps,
    hasIdr,
    firstPatOffset,
    firstPmtOffset,
    firstIdrPacketOffset,
    leadingOrphanVideoPackets,
    firstPts,
    lastPts,
    durationSec,
    mseCompatible,
    needsAacRemux
  };
}
function applyIdrGateToTsBuffer(buf, opts) {
  const inspection = inspectMpegTsBuffer(buf);
  if (!inspection.validTs || inspection.syncOffset < 0) {
    return {
      gatedBuffer: buf,
      didTrimOrphans: false,
      strippedPackets: 0,
      hadIdr: false,
      inspection
    };
  }
  const alignedBuf = inspection.syncOffset > 0 ? buf.subarray(inspection.syncOffset) : buf;
  if (!inspection.hasIdr || inspection.firstIdrPacketOffset < 0) {
    return {
      gatedBuffer: alignedBuf,
      didTrimOrphans: false,
      strippedPackets: 0,
      hadIdr: false,
      inspection
    };
  }
  const idrRelOffset = inspection.firstIdrPacketOffset - inspection.syncOffset;
  if (idrRelOffset <= 0 || opts?.stripLeadingOrphans === false) {
    return {
      gatedBuffer: alignedBuf,
      didTrimOrphans: inspection.syncOffset > 0,
      strippedPackets: 0,
      hadIdr: true,
      inspection
    };
  }
  let patPacket = null;
  let pmtPacket = null;
  const keptPackets = [];
  let strippedPackets = 0;
  for (let off = 0; off + TS_PACKET_SIZE <= alignedBuf.length; off += TS_PACKET_SIZE) {
    if (alignedBuf[off] !== TS_SYNC_BYTE) break;
    const pkt = alignedBuf.subarray(off, off + TS_PACKET_SIZE);
    const pid = (pkt[1] & 31) << 8 | pkt[2];
    if (pid === 0 && !patPacket) {
      patPacket = pkt;
    } else if (inspection.pmtPid !== null && pid === inspection.pmtPid && !pmtPacket) {
      pmtPacket = pkt;
    }
    if (off < idrRelOffset) {
      if (inspection.videoPid !== null && pid === inspection.videoPid) {
        strippedPackets += 1;
      }
      continue;
    }
    keptPackets.push(pkt);
  }
  if (keptPackets.length === 0) {
    return {
      gatedBuffer: alignedBuf,
      didTrimOrphans: false,
      strippedPackets: 0,
      hadIdr: true,
      inspection
    };
  }
  const prefix = [];
  const firstKeptPid = (keptPackets[0][1] & 31) << 8 | keptPackets[0][2];
  if (patPacket && firstKeptPid !== 0) {
    prefix.push(patPacket);
  }
  if (pmtPacket && (inspection.pmtPid === null || firstKeptPid !== inspection.pmtPid)) {
    const secondPid = keptPackets.length > 1 ? (keptPackets[1][1] & 31) << 8 | keptPackets[1][2] : -1;
    if (firstKeptPid !== inspection.pmtPid && secondPid !== inspection.pmtPid) {
      prefix.push(pmtPacket);
    }
  }
  if (prefix.length === 0 && strippedPackets === 0 && idrRelOffset === 0) {
    return {
      gatedBuffer: alignedBuf,
      didTrimOrphans: false,
      strippedPackets: 0,
      hadIdr: true,
      inspection
    };
  }
  const gatedBuffer = Buffer.concat([...prefix, ...keptPackets]);
  return {
    gatedBuffer,
    didTrimOrphans: strippedPackets > 0 || prefix.length > 0,
    strippedPackets,
    hadIdr: true,
    inspection
  };
}
var MonotonicPtsRebaser = class {
  ptsOffset = 0;
  lastOutPts = null;
  pendingDiscontinuity = false;
  onOriginDiscontinuity() {
    this.pendingDiscontinuity = true;
  }
  reset() {
    this.ptsOffset = 0;
    this.lastOutPts = null;
    this.pendingDiscontinuity = false;
  }
  getLastOutPts() {
    return this.lastOutPts;
  }
  rebaseTsBuffer(buf) {
    const syncOffset = findAlignedTsOffset(buf);
    if (syncOffset < 0) return buf;
    const out = Buffer.from(buf);
    let offsetResolvedForSegment = !this.pendingDiscontinuity;
    for (let off = syncOffset; off + TS_PACKET_SIZE <= out.length; off += TS_PACKET_SIZE) {
      if (out[off] !== TS_SYNC_BYTE) break;
      const packet = out.subarray(off, off + TS_PACKET_SIZE);
      const pusi = Boolean(packet[1] & 64);
      if (!pusi) continue;
      const payloadStart = getTsPayloadOffset(packet);
      if (payloadStart < 0) continue;
      const payload = packet.subarray(payloadStart);
      const pesInfo = parsePesPts(payload);
      if (pesInfo.pts === null) continue;
      if (!offsetResolvedForSegment) {
        if (this.lastOutPts !== null) {
          const targetStart = (this.lastOutPts + 3600) % PTS_MODULO;
          this.ptsOffset = (targetStart - pesInfo.pts + PTS_MODULO) % PTS_MODULO;
        }
        offsetResolvedForSegment = true;
        this.pendingDiscontinuity = false;
      }
      if (this.ptsOffset !== 0) {
        const rebasedPts = (pesInfo.pts + this.ptsOffset) % PTS_MODULO;
        const ptsDtsFlags = payload[7] >> 6 & 3;
        encode33BitTimestamp(payload, 9, rebasedPts, ptsDtsFlags === 3 ? 3 : 2);
        if (ptsDtsFlags === 3 && pesInfo.dts !== null && payload.length >= 19) {
          const rebasedDts = (pesInfo.dts + this.ptsOffset) % PTS_MODULO;
          encode33BitTimestamp(payload, 14, rebasedDts, 1);
        }
        this.lastOutPts = rebasedPts;
      } else {
        this.lastOutPts = pesInfo.pts;
      }
    }
    return out;
  }
};

// server/routes/proxies/tsProxyHandler.ts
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
      const alignedBuf = stripOffset > 0 ? warmSeg.buffer.subarray(stripOffset) : warmSeg.buffer;
      const shouldStripOrphans = req.query.idr === "1" || req.query.seq === "0";
      const idrRes = applyIdrGateToTsBuffer(alignedBuf, {
        stripLeadingOrphans: shouldStripOrphans
      });
      if (idrRes.inspection.validTs && idrRes.inspection.hasVideo) {
        codecFingerprintStore.set(targetUrl, {
          videoCodec: idrRes.inspection.videoCodec,
          audioCodec: idrRes.inspection.audioCodec,
          needsAacRemux: idrRes.inspection.needsAacRemux,
          needsVideoNormalize: idrRes.inspection.videoCodec === "mpeg2video",
          mseCompatible: idrRes.inspection.mseCompatible
        });
      }
      const outBuf = idrRes.inspection.validTs ? idrRes.gatedBuffer : alignedBuf;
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
        id: "daznll-sxhd",
        label: "Se\xF1al Principal DAZN LaLiga Directo HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live1.php?stream=daznlaliga",
        resolverType: "sports_channel"
      },
      {
        id: "daznll-sxhd2",
        label: "Se\xF1al 2 DAZN LaLiga Alternativa HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=daznlaliga",
        resolverType: "sports_channel"
      },
      {
        id: "daznll-tvtodo",
        label: "Se\xF1al 3 DAZN LaLiga Web HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/daznlaliga.php",
        resolverType: "sports_channel"
      },
      {
        id: "daznll-1",
        label: "Se\xF1al 4 DAZN LaLiga Sat 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/84",
        resolverType: "sports_channel"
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
        id: "dazn1-sxhd",
        label: "Se\xF1al Principal DAZN 1 Directo HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live1.php?stream=dazn1",
        resolverType: "sports_channel"
      },
      {
        id: "dazn1-sxhd2",
        label: "Se\xF1al 2 DAZN 1 Alternativa HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=dazn1",
        resolverType: "sports_channel"
      },
      {
        id: "dazn1-tvtodo",
        label: "Se\xF1al 3 DAZN 1 Web HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/dazn1.php",
        resolverType: "sports_channel"
      },
      {
        id: "dazn1-sat",
        label: "Se\xF1al 4 DAZN 1 Sat\xE9lite 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/445",
        resolverType: "sports_channel"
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
        id: "dazn2-sxhd",
        label: "Se\xF1al Principal DAZN 2 Directo HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live1.php?stream=dazn2",
        resolverType: "sports_channel"
      },
      {
        id: "dazn2-sxhd2",
        label: "Se\xF1al 2 DAZN 2 Alternativa HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=dazn2",
        resolverType: "sports_channel"
      },
      {
        id: "dazn2-tvtodo",
        label: "Se\xF1al 3 DAZN 2 Web HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/dazn2.php",
        resolverType: "sports_channel"
      },
      {
        id: "dazn2-sat",
        label: "Se\xF1al 4 DAZN 2 Sat\xE9lite 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/446",
        resolverType: "sports_channel"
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
        id: "dazn3-sxhd",
        label: "Se\xF1al Principal DAZN 3 Directo HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live1.php?stream=dazn3",
        resolverType: "sports_channel"
      },
      {
        id: "dazn3-sxhd2",
        label: "Se\xF1al 2 DAZN 3 Alternativa HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=dazn3",
        resolverType: "sports_channel"
      },
      {
        id: "dazn3-tvtodo",
        label: "Se\xF1al 3 DAZN 3 Web HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/dazn3.php",
        resolverType: "sports_channel"
      },
      {
        id: "dazn3-sat",
        label: "Se\xF1al 4 DAZN 3 Sat HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/447",
        resolverType: "sports_channel"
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
        id: "dazn4-sxhd",
        label: "Se\xF1al Principal DAZN 4 Directo HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live1.php?stream=dazn4",
        resolverType: "sports_channel"
      },
      {
        id: "dazn4-sxhd2",
        label: "Se\xF1al 2 DAZN 4 Alternativa HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=dazn4",
        resolverType: "sports_channel"
      },
      {
        id: "dazn4-tvtodo",
        label: "Se\xF1al 3 DAZN 4 Web HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/dazn4.php",
        resolverType: "sports_channel"
      },
      {
        id: "dazn4-sat",
        label: "Se\xF1al 4 DAZN 4 Sat\xE9lite 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/448",
        resolverType: "sports_channel"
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
        id: "daznf1-sxhd1",
        label: "Se\xF1al Principal DAZN F1 Directo HD (ES)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live1.php?stream=daznf1",
        resolverType: "sports_channel"
      },
      {
        id: "daznf1-sxhd2",
        label: "Se\xF1al 2 DAZN F1 Alternativa HD (ES)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=daznf1",
        resolverType: "sports_channel"
      },
      {
        id: "daznf1-2",
        label: "Se\xF1al 3 DAZN F1 1080p (ES)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/daznf1.php",
        resolverType: "sports_channel"
      },
      {
        id: "daznf1-sat",
        label: "Se\xF1al 4 DAZN F1 Sat\xE9lite HD (ES)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/436",
        resolverType: "sports_channel"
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
        sourceUrl: "https://jmp2.uk/plu-64d626ac9b414d000820e2fc.m3u8",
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
        id: "a3-belix-hd",
        label: "Se\xF1al Respaldo Belix HD AAC (Antena 3)",
        lang: "ES",
        quality: "720p",
        sourceUrl: "/api/belix/stream/743056.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "a3-uhd",
        label: "Se\xF1al Respaldo Belix FHD AAC (Antena 3)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743023.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "a3-hls-remux",
        label: "Se\xF1al Directa Espa\xF1a 1080p HD (Antena 3 DVB)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/20/index.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "a3-dvb-hd",
        label: "Se\xF1al Directa Espa\xF1a AAC 1080p HD (Antena 3)",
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
        id: "mplus-sat-5",
        label: "Se\xF1al Respaldo M+ (#0) HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/537",
        resolverType: "sports_channel"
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
        id: "mvamos-1",
        label: "Se\xF1al Principal Vamos HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/526",
        resolverType: "sports_channel"
      },
      {
        id: "mvamos-2",
        label: "Se\xF1al 2 M+ Deportes HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/438",
        resolverType: "sports_channel"
      },
      {
        id: "mvamos-3",
        label: "Se\xF1al 3 Vamos HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/529",
        resolverType: "sports_channel"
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
        id: "mlaliga-1",
        label: "Se\xF1al Respaldo M+ LaLiga Sat HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/434",
        resolverType: "sports_channel"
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
        id: "mhyper-1",
        label: "Se\xF1al Respaldo Hypermotion HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/522",
        resolverType: "sports_channel"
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
        id: "mucl-1",
        label: "Se\xF1al Respaldo M+ Campeones Sat HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/435",
        resolverType: "sports_channel"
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
        id: "mdep1-sat",
        label: "Se\xF1al Movistar Deportes HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/438",
        resolverType: "sports_channel"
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
        id: "mdep2-sat",
        label: "Se\xF1al Movistar Deportes 2 HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/527",
        resolverType: "sports_channel"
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
        id: "mgolf-1",
        label: "Se\xF1al Movistar Golf HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/528",
        resolverType: "sports_channel"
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
        id: "euro1-1",
        label: "Se\xF1al Eurosport 1 HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/231",
        resolverType: "sports_channel"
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
        id: "euro2-1",
        label: "Se\xF1al Eurosport 2 HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/232",
        resolverType: "sports_channel"
      }
    ]
  }
];

// server/data/tdtBeinSportsChannels.ts
var TDT_BEIN_SPORTS_CHANNELS = [
  // ==========================================================================
  // BEIN SPORTS EN VIVO (TODOS LOS CANALES BEIN SPORTS)
  // ==========================================================================
  {
    id: "bein-es-n",
    dial: 80,
    name: "beIN SPORTS en Espa\xF1ol (\xD1)",
    shortMark: "beIN \xD1",
    brandTone: "#7C3AED",
    network: "beIN SPORTS",
    category: "beinsports",
    quality: "1080p HD",
    description: "Ligue 1, Copa Libertadores, Copa Sudamericana, Copa Africana y f\xFAtbol internacional en espa\xF1ol",
    channels: [
      {
        id: "beines-1",
        label: "Se\xF1al Principal beIN Espa\xF1ol 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://dc1644a9jazgj.cloudfront.net/beIN_Sports_Xtra_Espanol.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "beines-2",
        label: "Se\xF1al 2 beIN SPORTS \xD1 HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/bein-sports.php",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "bein-xtra-hd",
    dial: 81,
    name: "beIN SPORTS XTRA",
    shortMark: "beIN XTRA",
    brandTone: "#6D28D9",
    network: "beIN SPORTS",
    category: "beinsports",
    quality: "1080p HD",
    description: "Partidos en vivo 24/7, Ligue 1, S\xFCper Lig, res\xFAmenes oficiales y f\xFAtbol europeo",
    channels: [
      {
        id: "beinxtra-1",
        label: "Se\xF1al Directa beIN XTRA 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://bein-xtra-bein.amagi.tv/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "bein-usa",
    dial: 82,
    name: "beIN SPORTS USA",
    shortMark: "beIN USA",
    brandTone: "#8B5CF6",
    network: "beIN SPORTS",
    category: "beinsports",
    quality: "1080p HD",
    description: "Canal principal de beIN SPORTS USA con f\xFAtbol europeo, sudamericano y motor en vivo",
    channels: [
      {
        id: "beinusa-1",
        label: "Se\xF1al Directa beIN USA HD",
        lang: "EN",
        quality: "HD",
        sourceUrl: "https://tvsen6.aynaott.com/beinsports/index.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "beinusa-2",
        label: "Se\xF1al 2 beIN SPORTS USA",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/61",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "bein-1",
    dial: 83,
    name: "beIN SPORTS 1",
    shortMark: "beIN 1",
    brandTone: "#7C3AED",
    network: "beIN SPORTS",
    category: "beinsports",
    quality: "1080p HD",
    description: "UEFA Champions League, LaLiga, Premier League y Ligue 1 en directo 24/7",
    channels: [
      {
        id: "bein1-1",
        label: "Se\xF1al Principal beIN SPORTS 1 HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/116",
        resolverType: "sports_channel"
      },
      {
        id: "bein1-2",
        label: "Se\xF1al 2 beIN SPORTS 1",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/173",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "bein-2",
    dial: 84,
    name: "beIN SPORTS 2",
    shortMark: "beIN 2",
    brandTone: "#7C3AED",
    network: "beIN SPORTS",
    category: "beinsports",
    quality: "1080p HD",
    description: "Segundo canal lineal beIN SPORTS: Champions League, LaLiga, Bundesliga y Serie A",
    channels: [
      {
        id: "bein2-1",
        label: "Se\xF1al beIN SPORTS 2 HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/117",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "bein-3",
    dial: 85,
    name: "beIN SPORTS 3",
    shortMark: "beIN 3",
    brandTone: "#7C3AED",
    network: "beIN SPORTS",
    category: "beinsports",
    quality: "1080p HD",
    description: "Tercer canal beIN SPORTS: f\xFAtbol europeo simult\xE1neo, NBA y tenis ATP/WTA",
    channels: [
      {
        id: "bein3-1",
        label: "Se\xF1al beIN SPORTS 3 HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/118",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "bein-4",
    dial: 86,
    name: "beIN SPORTS 4",
    shortMark: "beIN 4",
    brandTone: "#6D28D9",
    network: "beIN SPORTS",
    category: "beinsports",
    quality: "1080p HD",
    description: "beIN SPORTS 4 / MAX 4: partidos simult\xE1neos de ligas europeas y torneos UEFA",
    channels: [
      {
        id: "bein4-1",
        label: "Se\xF1al beIN SPORTS 4 HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/494",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "bein-5",
    dial: 87,
    name: "beIN SPORTS 5",
    shortMark: "beIN 5",
    brandTone: "#6D28D9",
    network: "beIN SPORTS",
    category: "beinsports",
    quality: "1080p HD",
    description: "beIN SPORTS 5 / MAX 5: cobertura multievento de f\xFAtbol internacional en vivo",
    channels: [
      {
        id: "bein5-1",
        label: "Se\xF1al beIN SPORTS 5 HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/495",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "bein-6",
    dial: 88,
    name: "beIN SPORTS 6",
    shortMark: "beIN 6",
    brandTone: "#6D28D9",
    network: "beIN SPORTS",
    category: "beinsports",
    quality: "1080p HD",
    description: "beIN SPORTS 6 / MAX 6: jornadas completas europeas y eliminatorias en directo",
    channels: [
      {
        id: "bein6-1",
        label: "Se\xF1al beIN SPORTS 6 HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/496",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "bein-7",
    dial: 89,
    name: "beIN SPORTS 7",
    shortMark: "beIN 7",
    brandTone: "#6D28D9",
    network: "beIN SPORTS",
    category: "beinsports",
    quality: "1080p HD",
    description: "beIN SPORTS 7 / MAX 7: retransmisiones simult\xE1neas en alta definici\xF3n",
    channels: [
      {
        id: "bein7-1",
        label: "Se\xF1al beIN SPORTS 7 HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/498",
        resolverType: "sports_channel"
      }
    ]
  }
];

// server/data/tdtUkSportsChannels.ts
var TDT_UK_SPORTS_CHANNELS = [
  // ==========================================================================
  // UK & ENGLISH SPORTS HUB (EUROSPORT UK · DAZN UK · MUTV · TALKSPORT · FIFA+)
  // ==========================================================================
  {
    id: "uk-eurosport-1",
    dial: 135,
    name: "Eurosport 1 UK / Europe",
    shortMark: "EUR1 UK",
    brandTone: "#1E3A8A",
    network: "Eurosport UK (EN)",
    category: "uk_sports",
    quality: "720p EN",
    description: "Eurosport 1 in English: Grand Slam Tennis, Cycling, Snooker & Athletics",
    channels: [
      {
        id: "uk-es1-eu",
        label: "Eurosport 1 Europe Live",
        lang: "EN",
        quality: "720p",
        sourceUrl: "https://r.eu.cdn-redge.media/livehls/oeu/mt/live/eurosport_1/live.livx/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-eurosport-2",
    dial: 136,
    name: "Eurosport 2 UK / Europe",
    shortMark: "EUR2 EN",
    brandTone: "#1E40AF",
    network: "Eurosport UK (EN)",
    category: "uk_sports",
    quality: "1080p EN",
    description: "Eurosport 2 live English feed: PGA Golf, Superbike, Motorsport & ATP Tennis",
    channels: [
      {
        id: "uk-es2-main",
        label: "Eurosport 2 HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://r.eu.cdn-redge.media/livehls/oeu/mt/live/eurosport_2/live.livx/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-mutv",
    dial: 137,
    name: "MUTV (Manchester Utd UK)",
    shortMark: "MUTV",
    brandTone: "#B91C1C",
    network: "UK Club TV (EN)",
    category: "uk_sports",
    quality: "720p EN",
    description: "Official Manchester United TV in English: matchday build-up, replays & Academy live",
    channels: [
      {
        id: "uk-mutv-live",
        label: "MUTV Official UK Stream",
        lang: "EN",
        quality: "720p",
        sourceUrl: "https://fastly.live.brightcove.com/6374054671112/eu-west-1/6058004203001/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJob3N0IjoiYXplMnp5LmVncmVzcy55ODN1ZWIiLCJhY2NvdW50X2lkIjoiNjA1ODAwNDIwMzAwMSIsImVobiI6ImZhc3RseS5saXZlLmJyaWdodGNvdmUuY29tIiwiaXNzIjoiYmxpdmUtcGxheWJhY2stc291cmNlLWFwaSIsInN1YiI6InBhdGhtYXB0b2tlbiIsImF1ZCI6WyI2MDU4MDA0MjAzMDAxIl0sImp0aSI6IjYzNzQwNTQ2NzExMTIifQ.3FmuTna3DAmY7xlhK5fk6LMrosrtrR5VsU2QOgYO5y4/playlist-hls.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-talksport",
    dial: 138,
    name: "talkSPORT TV (UK)",
    shortMark: "talkSP",
    brandTone: "#F59E0B",
    network: "talkSPORT UK (EN)",
    category: "uk_sports",
    quality: "1080p EN",
    description: "UK live Premier League & Football studio debate, breaking transfer news and match shows",
    channels: [
      {
        id: "uk-talksport-1080",
        label: "talkSPORT UK 1080p",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://af7a8b4e.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/TEctZ2JfdGFsa1NQT1JUX0hMUw/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-dazn-darts",
    dial: 139,
    name: "DAZN Darts UK (EN)",
    shortMark: "DAZN UK",
    brandTone: "#111827",
    network: "DAZN UK (EN)",
    category: "uk_sports",
    quality: "720p EN",
    description: "DAZN UK PDC Darts tournaments, Premier League Darts & World Championship in English",
    channels: [
      {
        id: "uk-dazn-darts-1",
        label: "DAZN Darts UK HD",
        lang: "EN",
        quality: "720p",
        sourceUrl: "https://jmp2.uk/plu-64b67f0424ade50008a3be17.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-dazn-combat",
    dial: 140,
    name: "DAZN Combat (EN)",
    shortMark: "DAZN CB",
    brandTone: "#18181B",
    network: "DAZN UK (EN)",
    category: "uk_sports",
    quality: "720p EN",
    description: "DAZN Combat live English boxing cards, PFL MMA & Matchroom fight nights",
    channels: [
      {
        id: "uk-dazn-combat-1",
        label: "DAZN Combat English HD",
        lang: "EN",
        quality: "720p",
        sourceUrl: "https://jmp2.uk/plu-64d626ac9b414d000820e2fc.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-redbull",
    dial: 141,
    name: "Red Bull TV UK (EN)",
    shortMark: "RB UK",
    brandTone: "#DC2626",
    network: "Red Bull UK (EN)",
    category: "uk_sports",
    quality: "1080p EN",
    description: "Red Bull TV UK live English motorsport, WRC, MTB & extreme world events",
    channels: [
      {
        id: "uk-redbull-1080",
        label: "Red Bull TV UK 1080p",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://1a3566cb46914c5499fbc86fbc4ac87e.mediatailor.us-west-2.amazonaws.com/v1/master/ba62fe743df0fe93366eba3a257d792884136c7f/LINEAR-932-WORBUKENFAST-WHALETVPLUS/932/whaletvplus/hls/master/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-fifa-plus",
    dial: 142,
    name: "FIFA+ Football (EN)",
    shortMark: "FIFA+",
    brandTone: "#0F172A",
    network: "FIFA+ UK (EN)",
    category: "uk_sports",
    quality: "1080p EN",
    description: "FIFA+ English live football matches, World Cup classics & documentaries",
    channels: [
      {
        id: "uk-fifaplus-1",
        label: "FIFA+ English 1080p",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://d2w9q46ikgrcwx.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-of5cbk3sav3w5/v1/sysdata_s_p_a_fifa_7/samsungheadend_us/latest/main/hls/playlist.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "uk-fifaplus-2",
        label: "FIFA+ UK Alternate Feed",
        lang: "EN",
        quality: "720p",
        sourceUrl: "https://jmp2.uk/plu-660c29b5aec9680008f5b4a4.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-fifa-women",
    dial: 143,
    name: "FIFA+ Women UK (EN)",
    shortMark: "FIFA W",
    brandTone: "#7C3AED",
    network: "FIFA+ UK (EN)",
    category: "uk_sports",
    quality: "720p EN",
    description: "FIFA+ Women UK live English women football competitions and highlights",
    channels: [
      {
        id: "uk-fifaw-1",
        label: "FIFA+ Women UK HD",
        lang: "EN",
        quality: "720p",
        sourceUrl: "https://cffda8ff.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/U2Ftc3VuZy1nYl9GSUZBUGx1c3dvbWVuX0hMUw/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-bellator-mma",
    dial: 144,
    name: "Bellator MMA (EN)",
    shortMark: "MMA EN",
    brandTone: "#991B1B",
    network: "Combat Sports (EN)",
    category: "uk_sports",
    quality: "720p EN",
    description: "Bellator MMA championship bouts and main events in English 24/7",
    channels: [
      {
        id: "uk-bellator-1",
        label: "Bellator MMA HD",
        lang: "EN",
        quality: "720p",
        sourceUrl: "https://jmp2.uk/plu-5ebc8688f3697d00072f7cf8.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-cbs-sports",
    dial: 145,
    name: "CBS Sports HQ (EN)",
    shortMark: "CBS HQ",
    brandTone: "#1D4ED8",
    network: "Sports News (EN)",
    category: "uk_sports",
    quality: "720p EN",
    description: "CBS Sports HQ 24/7 English coverage: UEFA Champions League, NFL, NBA & scores",
    channels: [
      {
        id: "uk-cbs-1",
        label: "CBS Sports HQ English HD",
        lang: "EN",
        quality: "720p",
        sourceUrl: "https://jmp2.uk/plu-5e9f2c05172a0f0007db4786.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-strongman",
    dial: 146,
    name: "Strongman Champions UK (EN)",
    shortMark: "STRONG",
    brandTone: "#B45309",
    network: "UK Sports (EN)",
    category: "uk_sports",
    quality: "720p EN",
    description: "UK Strongman Champions League competitions and strength athletics in English",
    channels: [
      {
        id: "uk-strong-1",
        label: "Strongman UK HD",
        lang: "EN",
        quality: "720p",
        sourceUrl: "https://rightsboosterltd-scl-1-eu.rakuten.wurl.tv/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-floracing",
    dial: 147,
    name: "FloRacing Motorsport (EN)",
    shortMark: "FLORA",
    brandTone: "#EA580C",
    network: "Motorsport (EN)",
    category: "uk_sports",
    quality: "1080p EN",
    description: "FloRacing English 24/7 oval racing, dirt track, sprint cars & UK/US motorsport",
    channels: [
      {
        id: "uk-flo-1",
        label: "FloRacing 1080p",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://amg02278-amg02278c1-flosports-worldwide-7592.playouts.now.amagi.tv/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-sky-racing",
    dial: 148,
    name: "Sky Racing 1 (EN)",
    shortMark: "SKYRAC",
    brandTone: "#047857",
    network: "Racing (EN)",
    category: "uk_sports",
    quality: "720p EN",
    description: "Sky Racing 1 English live horse racing & thoroughbred coverage",
    channels: [
      {
        id: "uk-skyrac-1",
        label: "Sky Racing 1 HD",
        lang: "EN",
        quality: "720p",
        sourceUrl: "https://636ffd31f0e12.streamlock.net/RacingStream1/RacingStream1/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "uk-tsn-ocho",
    dial: 149,
    name: "TSN The Ocho (EN)",
    shortMark: "OCHO",
    brandTone: "#E11D48",
    network: "Sports (EN)",
    category: "uk_sports",
    quality: "1080p EN",
    description: "TSN The Ocho English live alternative sports, championships & events 24/7",
    channels: [
      {
        id: "uk-tsn-1",
        label: "TSN The Ocho 1080p",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://d3pnbvng3bx2nj.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-rds8g35qfqrnv/TSN_The_Ocho.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  }
];

// server/data/tdtAmericasSportsChannels.ts
var TDT_AMERICAS_SPORTS_CHANNELS = [
  // ==========================================================================
  // ESPN EN VIVO (ESPN, ESPN 2, ESPN 3, ESPN 4, ESPN 5, ESPN 6, ESPN 7, PREMIUM)
  // ==========================================================================
  {
    id: "espn-1",
    dial: 101,
    name: "ESPN",
    shortMark: "ESPN",
    brandTone: "#DC2626",
    network: "ESPN En Vivo",
    category: "espn",
    quality: "1080p HD",
    description: "UEFA Champions League, Premier League, Serie A, Copa Libertadores y SportsCenter en vivo",
    channels: [
      {
        id: "espn1-sxhd",
        label: "Se\xF1al Principal ESPN 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=espn",
        resolverType: "sports_channel"
      },
      {
        id: "espn1-ar",
        label: "Se\xF1al 3 ESPN Sur HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live1.php?stream=espnar",
        resolverType: "sports_channel"
      },
      {
        id: "espn1-tvtodo",
        label: "Se\xF1al 4 ESPN Sat\xE9lite",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/espn.php",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "espn-2",
    dial: 102,
    name: "ESPN 2",
    shortMark: "ESPN 2",
    brandTone: "#DC2626",
    network: "ESPN En Vivo",
    category: "espn",
    quality: "1080p HD",
    description: "F\xFAtbol europeo, LaLiga, Bundesliga, NBA, tenis Grand Slam y debate futbolero en directo",
    channels: [
      {
        id: "espn2-sxhd",
        label: "Se\xF1al Principal ESPN 2 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=espn2",
        resolverType: "sports_channel"
      },
      {
        id: "espn2-tvtodo",
        label: "Se\xF1al 3 ESPN 2 Sat\xE9lite",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/espn-2.php",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "espn-3",
    dial: 103,
    name: "ESPN 3",
    shortMark: "ESPN 3",
    brandTone: "#B91C1C",
    network: "ESPN En Vivo",
    category: "espn",
    quality: "1080p HD",
    description: "Europa League, Conference League, ciclismo, motor y f\xFAtbol internacional en vivo",
    channels: [
      {
        id: "espn3-sxhd",
        label: "Se\xF1al Principal ESPN 3 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=espn3",
        resolverType: "sports_channel"
      },
      {
        id: "espn3-tvtodo",
        label: "Se\xF1al 3 ESPN 3 Sat\xE9lite",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/espn-3.php",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "espn-4",
    dial: 104,
    name: "ESPN 4",
    shortMark: "ESPN 4",
    brandTone: "#B91C1C",
    network: "ESPN En Vivo",
    category: "espn",
    quality: "1080p HD",
    description: "F\xF3rmula 1, MotoGP, Ligue 1, Eredivisie y grandes partidos europeos en directo",
    channels: [
      {
        id: "espn4-sxhd",
        label: "Se\xF1al Principal ESPN 4 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=espn4",
        resolverType: "sports_channel"
      },
      {
        id: "espn4-tvtodo",
        label: "Se\xF1al 3 ESPN 4 Sat\xE9lite",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/espn-4.php",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "espn-5",
    dial: 105,
    name: "ESPN 5",
    shortMark: "ESPN 5",
    brandTone: "#991B1B",
    network: "ESPN En Vivo",
    category: "espn",
    quality: "1080p HD",
    description: "Quinto canal ESPN en vivo: f\xFAtbol sudamericano, europeo, boxeo y UFC",
    channels: [
      {
        id: "espn5-sxhd",
        label: "Se\xF1al Principal ESPN 5 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=espn5",
        resolverType: "sports_channel"
      },
      {
        id: "espn5-tvtodo",
        label: "Se\xF1al 3 ESPN 5 Sat\xE9lite",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/espn-5.php",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "espn-6",
    dial: 106,
    name: "ESPN 6",
    shortMark: "ESPN 6",
    brandTone: "#991B1B",
    network: "ESPN En Vivo",
    category: "espn",
    quality: "1080p HD",
    description: "Sexto canal ESPN en vivo para jornadas simult\xE1neas de Champions, Libertadores y ligas",
    channels: [
      {
        id: "espn6-sxhd",
        label: "Se\xF1al Principal ESPN 6 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=espn6",
        resolverType: "sports_channel"
      },
      {
        id: "espn6-tvtodo",
        label: "Se\xF1al 3 ESPN 6 Sat\xE9lite",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/espn-6.php",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "espn-7",
    dial: 107,
    name: "ESPN 7",
    shortMark: "ESPN 7",
    brandTone: "#7F1D1D",
    network: "ESPN En Vivo",
    category: "espn",
    quality: "1080p HD",
    description: "S\xE9ptimo canal ESPN en directo: multievento de f\xFAtbol internacional, tenis y rugby",
    channels: [
      {
        id: "espn7-sxhd",
        label: "Se\xF1al Principal ESPN 7 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=espn7",
        resolverType: "sports_channel"
      },
      {
        id: "espn7-tvtodo",
        label: "Se\xF1al 3 ESPN 7 Sat\xE9lite",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/espn-7.php",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "espn-premium",
    dial: 108,
    name: "ESPN Premium",
    shortMark: "ESPN+",
    brandTone: "#F59E0B",
    network: "ESPN En Vivo",
    category: "espn",
    quality: "1080p HD",
    description: "Liga Profesional Argentina, supercl\xE1sicos y f\xFAtbol exclusivo en alta definici\xF3n 24/7",
    channels: [
      {
        id: "espnp-sxhd",
        label: "Se\xF1al Principal ESPN Premium 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=espnpremium",
        resolverType: "sports_channel"
      },
      {
        id: "espnp-tvtodo",
        label: "Se\xF1al 3 ESPN Premium Sat\xE9lite",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/espnpremiun.php",
        resolverType: "sports_channel"
      }
    ]
  },
  // ==========================================================================
  // DSPORTS EN VIVO (DSPORTS, DSPORTS 2, DSPORTS+, DSPORTS MOTOR, DSPORTS FIGHT)
  // ==========================================================================
  {
    id: "dsports-1",
    dial: 110,
    name: "DSports",
    shortMark: "DSPORTS",
    brandTone: "#0284C7",
    network: "DirecTV Sports",
    category: "dsports",
    quality: "1080p HD",
    description: "LaLiga EA Sports, Copa Sudamericana, Copa del Rey, Eliminatorias y F\xFAtbol Total en vivo",
    channels: [
      {
        id: "dsp1-sxhd",
        label: "Se\xF1al Principal DSports 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=dsports",
        resolverType: "sports_channel"
      },
      {
        id: "dsp1-tvtodo",
        label: "Se\xF1al 2 DSports HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/directv-sports.php",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "dsports-2",
    dial: 111,
    name: "DSports 2",
    shortMark: "DSP 2",
    brandTone: "#0369A1",
    network: "DirecTV Sports",
    category: "dsports",
    quality: "1080p HD",
    description: "Segundo canal DSports en vivo: LaLiga, Copa Sudamericana, baloncesto FIBA y ciclismo",
    channels: [
      {
        id: "dsp2-sxhd",
        label: "Se\xF1al Principal DSports 2 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=dsports2",
        resolverType: "sports_channel"
      },
      {
        id: "dsp2-tvtodo",
        label: "Se\xF1al 2 DSports 2 HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/directv-2.php",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "dsports-plus",
    dial: 112,
    name: "DSports+",
    shortMark: "DSP+",
    brandTone: "#0EA5E9",
    network: "DirecTV Sports",
    category: "dsports",
    quality: "1080p HD",
    description: "DSports Plus en directo: partidos exclusivos simult\xE1neos de f\xFAtbol europeo y sudamericano",
    channels: [
      {
        id: "dspp-sxhd",
        label: "Se\xF1al Principal DSports+ 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=dsportsplus",
        resolverType: "sports_channel"
      },
      {
        id: "dspp-tvtodo",
        label: "Se\xF1al 2 DSports+ HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/directv-plus.php",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "dsports-motor",
    dial: 113,
    name: "DSports Motor",
    shortMark: "DSP MOT",
    brandTone: "#EA580C",
    network: "DirecTV Sports",
    category: "dsports",
    quality: "1080p HD",
    description: "Automovilismo mundial 24/7: F\xF3rmula E, IndyCar, Superbike, Rally y especiales de motor",
    channels: [
      {
        id: "dspmot-1",
        label: "Se\xF1al Principal DSports Motor HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/96",
        resolverType: "sports_channel"
      },
      {
        id: "dspmot-2",
        label: "Se\xF1al 2 DSports Motor",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=dsportsmotor",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "dsports-fight",
    dial: 114,
    name: "DSports Fight",
    shortMark: "DSP FGT",
    brandTone: "#E11D48",
    network: "DirecTV Sports",
    category: "dsports",
    quality: "1080p HD",
    description: "Boxeo internacional, MMA, PFL, kickboxing y deportes de combate las 24 horas",
    channels: [
      {
        id: "dspfgt-1",
        label: "Se\xF1al Principal DSports Fight HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://pig.footunder.online/stream/98",
        resolverType: "sports_channel"
      },
      {
        id: "dspfgt-2",
        label: "Se\xF1al 2 DSports Fight",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=dsportsfight",
        resolverType: "sports_channel"
      }
    ]
  },
  // ==========================================================================
  // TNT, TNT SPORTS & SPACE EN VIVO
  // ==========================================================================
  {
    id: "tnt-sports",
    dial: 115,
    name: "TNT Sports",
    shortMark: "TNT SP",
    brandTone: "#EC4899",
    network: "TNT Sports",
    category: "tnt_space",
    quality: "1080p HD",
    description: "UEFA Champions League, Liga Profesional, Primera Divisi\xF3n y grandes finales en directo",
    channels: [
      {
        id: "tntsp-1",
        label: "Se\xF1al Principal TNT Sports 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://streamxhd.sbs/live2.php?stream=tntsports",
        resolverType: "sports_channel"
      },
      {
        id: "tntsp-2",
        label: "Se\xF1al 2 TNT Sports HD Directa",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://45.184.109.10/live/69393EAE6ADBC65A68F942022362A202/86.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "tntsp-3",
        label: "Se\xF1al 3 TNT Sports Sat\xE9lite",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://footunder.online/tvtodo/tnt-sports.php",
        resolverType: "sports_channel"
      }
    ]
  },
  {
    id: "tnt-vivo",
    dial: 116,
    name: "TNT",
    shortMark: "TNT",
    brandTone: "#DB2777",
    network: "Warner \xB7 TNT Sports",
    category: "tnt_space",
    quality: "1080p HD",
    description: "Champions League en vivo, eventos especiales, estrenos de Hollywood y gala de premios",
    channels: [
      {
        id: "tnt-1",
        label: "Se\xF1al Principal TNT 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://45.171.64.30:6060/play/a03i/index.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "tnt-2",
        label: "Se\xF1al 2 TNT HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://45.134.141.161:2200/ARG/TNT/index.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "tnt-3",
        label: "Se\xF1al 3 TNT Sur 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://181.78.211.244:8005/play/a09g/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "space-vivo",
    dial: 117,
    name: "Space",
    shortMark: "SPACE",
    brandTone: "#FACC15",
    network: "Warner \xB7 Space",
    category: "tnt_space",
    quality: "1080p HD",
    description: "UEFA Champions League, Combate Space (boxeo en vivo), cine de acci\xF3n y adrenalina 24/7",
    channels: [
      {
        id: "space-1",
        label: "Se\xF1al Principal Space 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://45.171.64.30:6060/play/a04n/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  }
];

// server/data/tdtThematicAndRegionalChannels.ts
var TDT_THEMATIC_AND_REGIONAL_CHANNELS = [
  {
    id: "tdt-neox",
    dial: 8,
    name: "Neox",
    shortMark: "NEOX",
    brandTone: "#F59E0B",
    network: "Atresmedia",
    category: "cine_series",
    quality: "1080p HD",
    description: "Los Simpson, The Big Bang Theory, comedia juvenil y cine taquillero",
    channels: [
      {
        id: "neox-belix-sd",
        label: "Se\xF1al Estable Audio AAC (Neox)",
        lang: "ES",
        quality: "576p",
        sourceUrl: "/api/belix/stream/742985.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "neox-fhd",
        label: "Se\xF1al Belix FHD (Neox)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743020.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "neox-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/22/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-nova",
    dial: 9,
    name: "Nova",
    shortMark: "NOVA",
    brandTone: "#EC4899",
    network: "Atresmedia",
    category: "cine_series",
    quality: "1080p HD",
    description: "Series internacionales, grandes estrenos rom\xE1nticos y cine familiar",
    channels: [
      {
        id: "nova-belix-hd",
        label: "Se\xF1al Principal HD Audio AAC (Nova)",
        lang: "ES",
        quality: "720p",
        sourceUrl: "/api/belix/stream/742954.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "nova-belix-sd",
        label: "Se\xF1al Estable Audio AAC (Nova)",
        lang: "ES",
        quality: "576p",
        sourceUrl: "/api/belix/stream/742879.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "nova-fhd",
        label: "Se\xF1al Belix FHD (Nova)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/742920.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "nova-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/23/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-energy",
    dial: 10,
    name: "Energy",
    shortMark: "E.",
    brandTone: "#6366F1",
    network: "Mediaset",
    category: "cine_series",
    quality: "1080p HD",
    description: "CSI, FBI, Mentes Criminales y las mejores series procedimentales",
    channels: [
      {
        id: "energy-fhd",
        label: "Se\xF1al Belix FHD (Energy)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743019.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "energy-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/18/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-atreseries",
    dial: 11,
    name: "Atreseries",
    shortMark: "A3S",
    brandTone: "#E11D48",
    network: "Atresmedia",
    category: "cine_series",
    quality: "1080p HD",
    description: "Series espa\xF1olas e internacionales en alta definici\xF3n",
    channels: [
      {
        id: "a3s-fhd",
        label: "Se\xF1al Belix FHD (Atreseries)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743033.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "a3s-belix-sd",
        label: "Se\xF1al Estable Audio AAC (Atreseries)",
        lang: "ES",
        quality: "576p",
        sourceUrl: "/api/belix/stream/742972.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "a3s-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/24/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-bemad",
    dial: 12,
    name: "Be Mad",
    shortMark: "BMAD",
    brandTone: "#D97706",
    network: "Mediaset",
    category: "cine_series",
    quality: "1080p HD",
    description: "Canal 100% cine de Hollywood en alta definici\xF3n",
    channels: [
      {
        id: "bemad-fhd",
        label: "Se\xF1al Belix FHD (Be Mad)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743018.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "bemad-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/25/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-fdf",
    dial: 13,
    name: "FDF (Factor\xEDa de Ficci\xF3n)",
    shortMark: "FDF",
    brandTone: "#16A34A",
    network: "Mediaset",
    category: "cine_series",
    quality: "1080p HD",
    description: "La que se avecina, A\xEDda, comedia espa\xF1ola y series 24 horas",
    channels: [
      {
        id: "fdf-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/39/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-divinity",
    dial: 14,
    name: "Divinity",
    shortMark: "DIV",
    brandTone: "#EC4899",
    network: "Mediaset",
    category: "cine_series",
    quality: "1080p HD",
    description: "Series de \xE9xito internacional, cine rom\xE1ntico, moda y entretenimiento",
    channels: [
      {
        id: "divinity-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/40/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-bomcine",
    dial: 15,
    name: "BOM Cine",
    shortMark: "BOM",
    brandTone: "#B91C1C",
    network: "TDT Cine",
    category: "cine_series",
    quality: "1080p HD",
    description: "Pel\xEDculas ininterrumpidas de todos los g\xE9neros las 24 horas",
    channels: [
      {
        id: "bom-fhd",
        label: "Se\xF1al Belix FHD (BOM Cine)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743034.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "bom-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/35/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-squirrel",
    dial: 16,
    name: "Squirrel Cine TV",
    shortMark: "SQRL",
    brandTone: "#2563EB",
    network: "Squirrel Media \xB7 TDT Cine",
    category: "cine_series",
    quality: "1080p HD",
    description: "Cine sin interrupciones, thrillers, acci\xF3n y grandes t\xEDtulos en TDT",
    channels: [
      {
        id: "squirrel-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/50/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-veo7",
    dial: 17,
    name: "Veo 7 Cine",
    shortMark: "VEO7",
    brandTone: "#0EA5E9",
    network: "Unidad Editorial \xB7 TDT",
    category: "cine_series",
    quality: "1080p HD",
    description: "Cine taquillero, series de ficci\xF3n y entretenimiento en directo HD",
    channels: [
      {
        id: "veo7-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/52/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-mega",
    dial: 18,
    name: "Mega",
    shortMark: "MEGA",
    brandTone: "#DC2626",
    network: "Atresmedia",
    category: "entretenimiento",
    quality: "1080p HD",
    description: "El Chiringuito de Jugones, Forjado a Fuego y docu-realities",
    channels: [
      {
        id: "mega-fhd",
        label: "Se\xF1al Belix FHD (Mega)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743032.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "mega-belix-sd",
        label: "Se\xF1al Estable Audio AAC (Mega)",
        lang: "ES",
        quality: "576p",
        sourceUrl: "/api/belix/stream/742987.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "mega-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/11/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-dmax",
    dial: 19,
    name: "DMAX",
    shortMark: "DMAX",
    brandTone: "#111827",
    network: "Warner Bros. Discovery",
    category: "documentales",
    quality: "1080p HD",
    description: "Factual, motor, ingenier\xEDa, misterio, historia y documentales 24h",
    channels: [
      {
        id: "dmax-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/51/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-dkiss",
    dial: 20,
    name: "DKISS",
    shortMark: "DKISS",
    brandTone: "#F43F5E",
    network: "Kiss Media \xB7 Discovery",
    category: "entretenimiento",
    quality: "1080p HD",
    description: "Crimen real, medicina, reformas, entretenimiento y lifestyle",
    channels: [
      {
        id: "dkiss-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/4/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-ten",
    dial: 21,
    name: "TEN",
    shortMark: "TEN",
    brandTone: "#14B8A6",
    network: "Secuoya",
    category: "entretenimiento",
    quality: "1080p HD",
    description: "Ni que fu\xE9ramos, investigaci\xF3n criminal, magacines y realities",
    channels: [
      {
        id: "ten-fhd",
        label: "Se\xF1al Belix FHD (TEN)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743013.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "ten-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/27/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-trece",
    dial: 22,
    name: "TRECE",
    shortMark: "13",
    brandTone: "#0D9488",
    network: "TRECE TV",
    category: "entretenimiento",
    quality: "1080p HD",
    description: "Cine western, cine cl\xE1sico espa\xF1ol, actualidad y tertulia",
    channels: [
      {
        id: "trece-oficial",
        label: "Se\xF1al Oficial FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://play.cdn.enetres.net/091DB7AFBD77442B9BA2F141DCC182F5021/021/playlist.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "trece-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/15/index.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "trece-fhd",
        label: "Se\xF1al Belix FHD (TRECE)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/742487.m3u8",
        resolverType: "direct_hls"
      }
    ]
  },
  {
    id: "tdt-24h",
    dial: 23,
    name: "24 Horas",
    shortMark: "24h",
    brandTone: "#EF4444",
    network: "RTVE Noticias",
    category: "noticias_deportes",
    quality: "1080p HD",
    description: "Informaci\xF3n continua nacional e internacional en tiempo real",
    channels: [
      {
        id: "24h-ottera",
        label: "Se\xF1al Oficial FHD 1080p (24 Horas)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://lge-lg24h.otteravision.com/lge/lg24h/lg24h.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "24h-rtve",
        label: "Se\xF1al Oficial RTVE HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://rtvelivestream.rtve.es/rtvesec/24h/24h_main.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "24h-redge",
        label: "Se\xF1al Alternativa CDN 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://n-5-2.eu.cdn-redge.media/livehls/oeu/mt/live/24h/live.livx/playlist.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "24h-ottera-ads",
        label: "Se\xF1al Alternativa Ottera FHD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://stream.ads.ottera.tv/playlist.m3u8?network_id=15621",
        resolverType: "tdt_hls"
      },
      {
        id: "24h-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/44/index.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "24h-fhd",
        label: "Se\xF1al Belix FHD (24h)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/743024.m3u8",
        resolverType: "direct_hls"
      }
    ]
  },
  {
    id: "tdt-teledeporte",
    dial: 24,
    name: "Teledeporte",
    shortMark: "TDP",
    brandTone: "#F97316",
    network: "RTVE Deportes",
    category: "noticias_deportes",
    quality: "1080p HD",
    description: "Tenis, ciclismo, f\xFAtbol, atletismo, motor y Estudio Estadio en vivo",
    channels: [
      {
        id: "tdp-ottera",
        label: "Se\xF1al Oficial FHD 1080p (Teledeporte)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://lge-lgtdp.otteravision.com/lge/lgtdp/lgtdp.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "tdp-ottera-ads",
        label: "Se\xF1al Alternativa HD (Teledeporte)",
        lang: "ES",
        quality: "720p",
        sourceUrl: "https://stream.ads.ottera.tv/playlist.m3u8?network_id=15601",
        resolverType: "tdt_hls"
      },
      {
        id: "tdp-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/43/index.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "tdp-rtve",
        label: "Se\xF1al Oficial RTVE HD (Espa\xF1a)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://rtvelivestream.rtve.es/rtvesec/tdp/tdp_main.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "tdp-fhd",
        label: "Se\xF1al Belix FHD (Teledeporte)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/742634.m3u8",
        resolverType: "direct_hls"
      }
    ]
  },
  {
    id: "tdt-rmtv",
    dial: 25,
    name: "Real Madrid TV",
    shortMark: "RMTV",
    brandTone: "#4F46E5",
    network: "Deportes TDT",
    category: "noticias_deportes",
    quality: "1080p HD",
    description: "Actualidad blanca, ruedas de prensa, cantera, tertulia y cine",
    channels: [
      {
        id: "rmtv-oficial",
        label: "Se\xF1al Oficial HD",
        lang: "ES",
        quality: "720p",
        sourceUrl: "https://rmtv.akamaized.net/hls/live/2043153/rmtv-es-web/master.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "rmtv-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/26/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-clan",
    dial: 26,
    name: "Clan RTVE",
    shortMark: "CLAN",
    brandTone: "#8B5CF6",
    network: "RTVE Infantil",
    category: "infantil_autonomicas",
    quality: "1080p HD",
    description: "Series infantiles, animaci\xF3n familiar y cine juvenil",
    channels: [
      {
        id: "clan-oficial-hd",
        label: "Se\xF1al Oficial FHD 1080p (Clan)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://lge-lgla2.otteravision.com/lge/lgcla/lgcla.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "clan-ottera-ads",
        label: "Se\xF1al Alternativa HD (Clan)",
        lang: "ES",
        quality: "720p",
        sourceUrl: "https://stream.ads.ottera.tv/playlist.m3u8?network_id=15620",
        resolverType: "tdt_hls"
      },
      {
        id: "clan-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/59/index.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "clan-rtve",
        label: "Se\xF1al Oficial RTVE HD (Espa\xF1a)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://rtvelivestream.rtve.es/rtvesec/clan/clan_main.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-boing",
    dial: 27,
    name: "Boing",
    shortMark: "BOING",
    brandTone: "#06B6D4",
    network: "Mediaset Infantil",
    category: "infantil_autonomicas",
    quality: "1080p HD",
    description: "Doraemon, Gumball, Dragon Ball, Teen Titans y Cartoon Network",
    channels: [
      {
        id: "boing-fhd",
        label: "Se\xF1al Belix FHD (Boing)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/742508.m3u8",
        resolverType: "direct_hls"
      },
      {
        id: "boing-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/hls-proxy?url=http%3A%2F%2F90.163.85.113%3A8093%2Fstream%2F19%2Findex.m3u8&aac=1",
        resolverType: "direct_hls"
      }
    ]
  },
  {
    id: "tdt-canalsur",
    dial: 28,
    name: "Canal Sur",
    shortMark: "CSUR",
    brandTone: "#16A34A",
    network: "RTVA Andaluc\xEDa",
    category: "infantil_autonomicas",
    quality: "1080p HD",
    description: "Televisi\xF3n p\xFAblica de Andaluc\xEDa: entretenimiento, cine e informativos",
    channels: [
      {
        id: "canalsur-oficial",
        label: "Se\xF1al Oficial Canal Sur FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://dfk2a268yviz9.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-ddiii1m6jt6of/CanalSurAndaluciaES.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "canalsur-dvb-hd",
        label: "Se\xF1al Directa TDT FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://90.163.85.113:8093/stream/34/index.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "canalsur-mas-dvb",
        label: "Se\xF1al 3 \xB7 Canal Sur M\xE1s HD",
        lang: "ES",
        quality: "720p",
        sourceUrl: "http://90.163.85.113:8093/stream/60/index.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "canalsur-fhd",
        label: "Se\xF1al Belix FHD (Canal Sur)",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "/api/belix/stream/742921.m3u8",
        resolverType: "direct_hls"
      }
    ]
  },
  {
    id: "tdt-3cat",
    dial: 29,
    name: "3Cat (TV3)",
    shortMark: "3CAT",
    brandTone: "#E11D48",
    network: "CCMA Catalunya",
    category: "infantil_autonomicas",
    quality: "1080p HD",
    description: "Emisi\xF3n en directo de TV3Cat \xB7 Informativos, series y entretenimiento",
    channels: [
      {
        id: "3cat-oficial",
        label: "Se\xF1al Oficial 3Cat FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://directes3-tv-int.3catdirectes.cat/live-content/tvi-hls/master.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "3cat-cmaf",
        label: "Se\xF1al 2 \xB7 TV3 FHD Alternativa",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://directes-tv-int-dev.3catdirectes.cat/live-content/tv3-uhd-cmaf/master.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-etb1",
    dial: 30,
    name: "ETB 1",
    shortMark: "ETB1",
    brandTone: "#0284C7",
    network: "EITB Euskadi",
    category: "infantil_autonomicas",
    quality: "1080p HD",
    description: "Primer canal auton\xF3mico vasco \xB7 Deporte, pelota y actualidad",
    channels: [
      {
        id: "etb1-oficial",
        label: "Se\xF1al Oficial EITB FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://multimedia.eitb.eus/live-content/etb1hd-hls/master.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "etb1-on",
        label: "Se\xF1al 2 \xB7 EITB On HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://cdn1.etbon.eus/etb1on/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-etb2",
    dial: 31,
    name: "ETB 2",
    shortMark: "ETB2",
    brandTone: "#2563EB",
    network: "EITB Euskadi",
    category: "infantil_autonomicas",
    quality: "1080p HD",
    description: "ETB 2 en castellano \xB7 Teleberri, concursos, cine y actualidad",
    channels: [
      {
        id: "etb2-oficial",
        label: "Se\xF1al Oficial EITB FHD 1080p",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://multimedia.eitb.eus/live-content/etb2hd-hls/master.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "etb2-on",
        label: "Se\xF1al 2 \xB7 EITB On HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://cdn1.etbon.eus/etb2on/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-tvcanaria",
    dial: 32,
    name: "TV Canaria",
    shortMark: "RTVC",
    brandTone: "#EAB308",
    network: "RTVC Canarias",
    category: "infantil_autonomicas",
    quality: "1080p HD",
    description: "Televisi\xF3n P\xFAblica de Canarias \xB7 Directos, cine e informativos",
    channels: [
      {
        id: "tvcanaria-cf",
        label: "Se\xF1al Oficial CloudFront HD",
        lang: "ES",
        quality: "720p",
        sourceUrl: "https://d1oyt3v08gcy18.cloudfront.net/index-events.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "tvcanaria-oficial",
        label: "Se\xF1al Oficial RTVC HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://rtvclive.flumotion.cloud/rtvc1live/smil:channel1PRG.smil/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "tdt-tvg",
    dial: 33,
    name: "TVG Galicia",
    shortMark: "TVG",
    brandTone: "#0284C7",
    network: "CRTVG Galicia",
    category: "infantil_autonomicas",
    quality: "720p HD",
    description: "Televisi\xF3n de Galicia \xB7 Informativos, cultura, entretenimiento y cine",
    channels: [
      {
        id: "tvg-oficial",
        label: "Se\xF1al Oficial CRTVG HD",
        lang: "ES",
        quality: "720p",
        sourceUrl: "https://crtvg-europa.flumotion.cloud/playlist_dvr.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  }
];

// server/data/internationalMenaChannels.ts
var INTERNATIONAL_MENA_CHANNELS = [
  // =========================================================================
  // BEIN SPORTS ÁRABE & DEPORTES MENA (العربية)
  // =========================================================================
  {
    id: "bein-ar-1",
    dial: 301,
    name: "beIN SPORTS 1 (\u0627\u0644\u0639\u0631\u0628\u064A\u0629)",
    shortMark: "beIN1",
    brandTone: "#6D28D9",
    network: "beIN MENA",
    category: "bein_arabic",
    quality: "1080p FHD",
    description: "F\xFAtbol internacional, Champions League y grandes partidos con narraci\xF3n en \xE1rabe",
    channels: [
      {
        id: "bein-ar-1-fhd",
        label: "beIN SPORTS 1 Arabic 1080p FHD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212325.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "bein-ar-1-hd",
        label: "beIN SPORTS 1 Arabic 720p HD",
        lang: "AR",
        quality: "720p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212337.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "bein-ar-2",
    dial: 302,
    name: "beIN SPORTS 2 (\u0627\u0644\u0639\u0631\u0628\u064A\u0629)",
    shortMark: "beIN2",
    brandTone: "#6D28D9",
    network: "beIN MENA",
    category: "bein_arabic",
    quality: "1080p FHD",
    description: "Premier League, LaLiga y UEFA Champions League en \xE1rabe",
    channels: [
      {
        id: "bein-ar-2-fhd",
        label: "beIN SPORTS 2 Arabic 1080p FHD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212326.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "bein-ar-2-hd",
        label: "beIN SPORTS 2 Arabic 720p HD",
        lang: "AR",
        quality: "720p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212338.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "bein-ar-3",
    dial: 303,
    name: "beIN SPORTS 3 (\u0627\u0644\u0639\u0631\u0628\u064A\u0629)",
    shortMark: "beIN3",
    brandTone: "#6D28D9",
    network: "beIN MENA",
    category: "bein_arabic",
    quality: "1080p FHD",
    description: "Partidos en directo de f\xFAtbol europeo e internacional en \xE1rabe",
    channels: [
      {
        id: "bein-ar-3-fhd",
        label: "beIN SPORTS 3 Arabic 1080p FHD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212328.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "bein-ar-3-hd",
        label: "beIN SPORTS 3 Arabic 720p HD",
        lang: "AR",
        quality: "720p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212340.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "bein-ar-4",
    dial: 304,
    name: "beIN SPORTS 4 (\u0627\u0644\u0639\u0631\u0628\u064A\u0629)",
    shortMark: "beIN4",
    brandTone: "#7C3AED",
    network: "beIN MENA",
    category: "bein_arabic",
    quality: "1080p FHD",
    description: "Ligas europeas, Europa League y tenis ATP en \xE1rabe",
    channels: [
      {
        id: "bein-ar-4-fhd",
        label: "beIN SPORTS 4 Arabic 1080p FHD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212329.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "bein-ar-4-hd",
        label: "beIN SPORTS 4 Arabic 720p HD",
        lang: "AR",
        quality: "720p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212341.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "bein-ar-5",
    dial: 305,
    name: "beIN SPORTS 5 (\u0627\u0644\u0639\u0631\u0628\u064A\u0629)",
    shortMark: "beIN5",
    brandTone: "#7C3AED",
    network: "beIN MENA",
    category: "bein_arabic",
    quality: "1080p FHD",
    description: "F\xFAtbol internacional y torneos continentales en \xE1rabe",
    channels: [
      {
        id: "bein-ar-5-fhd",
        label: "beIN SPORTS 5 Arabic 1080p FHD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212330.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "bein-ar-5-hd",
        label: "beIN SPORTS 5 Arabic 720p HD",
        lang: "AR",
        quality: "720p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212342.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "bein-ar-6",
    dial: 306,
    name: "beIN SPORTS 6 (\u0627\u0644\u0639\u0631\u0628\u064A\u0629)",
    shortMark: "beIN6",
    brandTone: "#7C3AED",
    network: "beIN MENA",
    category: "bein_arabic",
    quality: "1080p FHD",
    description: "Multi-cancha f\xFAtbol, Ligue 1 y tenis WTA/ATP en \xE1rabe",
    channels: [
      {
        id: "bein-ar-6-fhd",
        label: "beIN SPORTS 6 Arabic 1080p FHD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212331.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "bein-ar-6-hd",
        label: "beIN SPORTS 6 Arabic 720p HD",
        lang: "AR",
        quality: "720p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212343.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "bein-ar-7",
    dial: 307,
    name: "beIN SPORTS 7 (\u0627\u0644\u0639\u0631\u0628\u064A\u0629)",
    shortMark: "beIN7",
    brandTone: "#7C3AED",
    network: "beIN MENA",
    category: "bein_arabic",
    quality: "1080p FHD",
    description: "Cobertura deportiva simult\xE1nea y ligas de Asia y \xC1frica en \xE1rabe",
    channels: [
      {
        id: "bein-ar-7-fhd",
        label: "beIN SPORTS 7 Arabic 1080p FHD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212332.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "bein-ar-7-hd",
        label: "beIN SPORTS 7 Arabic 720p HD",
        lang: "AR",
        quality: "720p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212344.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "bein-ar-8",
    dial: 308,
    name: "beIN SPORTS 8 (\u0627\u0644\u0639\u0631\u0628\u064A\u0629)",
    shortMark: "beIN8",
    brandTone: "#5B21B6",
    network: "beIN MENA",
    category: "bein_arabic",
    quality: "1080p FHD",
    description: "Motor, rugby, balonmano y eventos polideportivos en \xE1rabe",
    channels: [
      {
        id: "bein-ar-8-fhd",
        label: "beIN SPORTS 8 Arabic 1080p FHD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212333.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "bein-ar-9",
    dial: 309,
    name: "beIN SPORTS 9 (\u0627\u0644\u0639\u0631\u0628\u064A\u0629)",
    shortMark: "beIN9",
    brandTone: "#5B21B6",
    network: "beIN MENA",
    category: "bein_arabic",
    quality: "1080p FHD",
    description: "Retransmisiones deportivas especiales y torneos internacionales en \xE1rabe",
    channels: [
      {
        id: "bein-ar-9-fhd",
        label: "beIN SPORTS 9 Arabic 1080p FHD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212334.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "bein-ar-news",
    dial: 310,
    name: "beIN SPORTS \u0627\u0644\u0625\u062E\u0628\u0627\u0631\u064A\u0629 (News AR)",
    shortMark: "beIN News",
    brandTone: "#8B5CF6",
    network: "beIN MENA",
    category: "bein_arabic",
    quality: "1080p FHD",
    description: "Actualidad deportiva 24h, tertulias, fichajes y res\xFAmenes en \xE1rabe",
    channels: [
      {
        id: "bein-ar-news-fhd",
        label: "beIN SPORTS News Arabic 1080p",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212312.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "bein-ar-free",
    dial: 311,
    name: "beIN SPORTS \u0627\u0644\u0645\u0641\u062A\u0648\u062D\u0629 (Free AR)",
    shortMark: "beIN Free",
    brandTone: "#7C3AED",
    network: "beIN MENA",
    category: "bein_arabic",
    quality: "1080p FHD",
    description: "Canal abierto de beIN MENA con previas, finales y eventos gratuitos en \xE1rabe",
    channels: [
      {
        id: "bein-ar-free-fhd",
        label: "beIN SPORTS Free-to-Air Arabic",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/212311.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ar-bahrain-sports1",
    dial: 312,
    name: "Bahrain Sports 1 (\u0627\u0644\u0628\u062D\u0631\u064A\u0646 \u0627\u0644\u0631\u064A\u0627\u0636\u064A\u0629)",
    shortMark: "BHR SP1",
    brandTone: "#DC2626",
    network: "Bahrain TV",
    category: "bein_arabic",
    quality: "1080p HD",
    description: "F\xFAtbol del Golfo, competiciones AFC y deporte en \xE1rabe",
    channels: [
      {
        id: "bahrain-sp1-cdn",
        label: "Se\xF1al Oficial Bahrain Sports 1",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://5c7b683162943.streamlock.net/live/ngrp:sportsone_all/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ar-bahrain-sports2",
    dial: 313,
    name: "Bahrain Sports 2 (\u0627\u0644\u0628\u062D\u0631\u064A\u0646 \u0627\u0644\u0631\u064A\u0627\u0636\u064A\u0629 2)",
    shortMark: "BHR SP2",
    brandTone: "#B91C1C",
    network: "Bahrain TV",
    category: "bein_arabic",
    quality: "1080p HD",
    description: "Baloncesto, voleibol, automovilismo y f\xFAtbol en \xE1rabe",
    channels: [
      {
        id: "bahrain-sp2-cdn",
        label: "Se\xF1al Oficial Bahrain Sports 2",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://5c7b683162943.streamlock.net/live/ngrp:bahrainsportstwo_all/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ar-oman-sports",
    dial: 314,
    name: "Oman Sports TV (\u0639\u0645\u0627\u0646 \u0627\u0644\u0631\u064A\u0627\u0636\u064A\u0629)",
    shortMark: "OMN SP",
    brandTone: "#16A34A",
    network: "Oman TV",
    category: "bein_arabic",
    quality: "720p HD",
    description: "Liga oman\xED, torneos \xE1rabes y actualidad deportiva en directo",
    channels: [
      {
        id: "oman-sp-cdn",
        label: "Se\xF1al Oficial Oman Sports",
        lang: "AR",
        quality: "720p",
        sourceUrl: "https://partneta.cdn.mgmlcdn.com/omsport/smil:omsport.stream.smil/chunklist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  // =========================================================================
  // CANALES MARROQUÍES (المغرب · MARRUECOS)
  // =========================================================================
  {
    id: "ma-alaoula",
    dial: 320,
    name: "Al Aoula (\u0627\u0644\u0623\u0648\u0644\u0649 \xB7 SNRT)",
    shortMark: "\u0627\u0644\u0623\u0648\u0644\u0649",
    brandTone: "#0284C7",
    network: "SNRT Marruecos",
    category: "marruecos",
    quality: "1080p HD",
    description: "Primer canal p\xFAblico nacional de Marruecos: informativos, series y cine",
    channels: [
      {
        id: "ma-alaoula-snrt",
        label: "Se\xF1al Oficial SNRT (Al Aoula)",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://cdn.live.easybroadcast.io/abr_corp/73_aloula_w1dqfwm/playlist.m3u8",
        referer: "https://snrt.player.easybroadcast.io/",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ma-arryadia",
    dial: 321,
    name: "Arryadia (\u0627\u0644\u0631\u064A\u0627\u0636\u064A\u0629 \xB7 SNRT)",
    shortMark: "\u0627\u0644\u0631\u064A\u0627\u0636\u064A\u0629",
    brandTone: "#16A34A",
    network: "SNRT Marruecos",
    category: "marruecos",
    quality: "1080p HD",
    description: "Canal deportivo de Marruecos: Botola Pro, selecci\xF3n marroqu\xED y competiciones africanas",
    channels: [
      {
        id: "ma-arryadia-snrt",
        label: "Se\xF1al Oficial SNRT (Arryadia)",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://cdn.live.easybroadcast.io/abr_corp/73_arryadia_k2tgcj0/playlist.m3u8",
        referer: "https://snrt.player.easybroadcast.io/",
        resolverType: "tdt_hls"
      },
      {
        id: "ma-arryadia-iptv",
        label: "Se\xF1al Alternativa HD (Arryadia)",
        lang: "AR",
        quality: "720p",
        sourceUrl: "http://149.100.11.252:8000/play/a065/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ma-2m",
    dial: 322,
    name: "2M Maroc (\u062F\u0648\u0632\u064A\u0645)",
    shortMark: "2M",
    brandTone: "#DC2626",
    network: "Soread 2M",
    category: "marruecos",
    quality: "1080p HD",
    description: "Televisi\xF3n l\xEDder marroqu\xED en directo con entretenimiento, noticias y ficci\xF3n",
    channels: [
      {
        id: "ma-2m-hd",
        label: "Se\xF1al 2M HD (1080p)",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://d2qh3gh0k5vp3v.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-n6pess5lwbghr/2M_ES.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "ma-2m-maroc",
        label: "Se\xF1al Nacional 2M Maroc",
        lang: "AR",
        quality: "720p",
        sourceUrl: "http://185.9.2.18/chid_218/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ma-2m-monde",
    dial: 323,
    name: "2M Monde (Internacional)",
    shortMark: "2M MND",
    brandTone: "#B91C1C",
    network: "Soread 2M",
    category: "marruecos",
    quality: "1080p HD",
    description: "Edici\xF3n internacional de 2M Maroc para Europa y Am\xE9rica",
    channels: [
      {
        id: "ma-2m-monde-cdn",
        label: "Se\xF1al Oficial 2M Monde",
        lang: "AR",
        quality: "720p",
        sourceUrl: "https://cdn-globecast.akamaized.net/live/eds/2m_monde/hls_video_ts_tuhawxpiemz257adfc/2m_monde.m3u8",
        referer: "http://www.radio2m.ma/",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ma-maghribia",
    dial: 324,
    name: "Al Maghribia (\u0627\u0644\u0645\u063A\u0631\u0628\u064A\u0629)",
    shortMark: "\u0627\u0644\u0645\u063A\u0631\u0628\u064A\u0629",
    brandTone: "#E11D48",
    network: "SNRT Marruecos",
    category: "marruecos",
    quality: "1080p HD",
    description: "Canal internacional de la SNRT con programaci\xF3n nacional, debates e informativos",
    channels: [
      {
        id: "ma-maghribia-hd",
        label: "Se\xF1al Al Maghribia HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://185.9.2.18/chid_205/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ma-assadissa",
    dial: 325,
    name: "Assadissa (\u0627\u0644\u0633\u0627\u062F\u0633\u0629 \xB7 SNRT)",
    shortMark: "\u0627\u0644\u0633\u0627\u062F\u0633\u0629",
    brandTone: "#047857",
    network: "SNRT Marruecos",
    category: "marruecos",
    quality: "720p HD",
    description: "Canal de cultura isl\xE1mica, Cor\xE1n y patrimonio religioso de Marruecos",
    channels: [
      {
        id: "ma-assadissa-snrt",
        label: "Se\xF1al Oficial SNRT (Assadissa)",
        lang: "AR",
        quality: "720p",
        sourceUrl: "https://cdn.live.easybroadcast.io/abr_corp/73_assadissa_7b7u5n1/playlist.m3u8",
        referer: "https://snrt.player.easybroadcast.io/",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ma-athaqafia",
    dial: 326,
    name: "Athaqafia (\u0627\u0644\u062B\u0642\u0627\u0641\u064A\u0629 \xB7 SNRT)",
    shortMark: "\u0627\u0644\u062B\u0642\u0627\u0641\u064A\u0629",
    brandTone: "#D97706",
    network: "SNRT Marruecos",
    category: "marruecos",
    quality: "720p HD",
    description: "Canal cultural y educativo marroqu\xED con documentales, artes y educaci\xF3n",
    channels: [
      {
        id: "ma-athaqafia-snrt",
        label: "Se\xF1al Oficial SNRT (Athaqafia)",
        lang: "AR",
        quality: "720p",
        sourceUrl: "https://cdn.live.easybroadcast.io/abr_corp/73_arrabia_hthcj4p/playlist.m3u8",
        referer: "https://snrt.player.easybroadcast.io/",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ma-tamazight",
    dial: 327,
    name: "Tamazight TV (\u062A\u0645\u0627\u0632\u064A\u063A\u062A \xB7 SNRT)",
    shortMark: "\u2D5C\u2D30\u2D4E\u2D30\u2D63\u2D49\u2D56\u2D5C",
    brandTone: "#2563EB",
    network: "SNRT Marruecos",
    category: "marruecos",
    quality: "720p HD",
    description: "Canal nacional amazigh de Marruecos con cultura, m\xFAsica y actualidad",
    channels: [
      {
        id: "ma-tamazight-snrt",
        label: "Se\xF1al Oficial SNRT (Tamazight)",
        lang: "AR",
        quality: "720p",
        sourceUrl: "https://cdn.live.easybroadcast.io/abr_corp/73_tamazight_tccybxt/playlist.m3u8",
        referer: "https://snrt.player.easybroadcast.io/",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ma-laayoune",
    dial: 328,
    name: "Laayoune TV (\u0627\u0644\u0639\u064A\u0648\u0646 \xB7 SNRT)",
    shortMark: "\u0627\u0644\u0639\u064A\u0648\u0646",
    brandTone: "#0D9488",
    network: "SNRT Marruecos",
    category: "marruecos",
    quality: "720p HD",
    description: "Televisi\xF3n regional del sur de Marruecos con actualidad, m\xFAsica y cultura saharaui",
    channels: [
      {
        id: "ma-laayoune-snrt",
        label: "Se\xF1al Oficial SNRT (Laayoune)",
        lang: "AR",
        quality: "720p",
        sourceUrl: "https://cdn.live.easybroadcast.io/abr_corp/73_laayoune_pgagr52/playlist.m3u8",
        referer: "https://snrt.player.easybroadcast.io/",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ma-medi1-ar",
    dial: 329,
    name: "Medi 1 TV Arabic (\u0645\u064A\u062F\u064A 1)",
    shortMark: "MEDI1 AR",
    brandTone: "#EA580C",
    network: "Medi 1 TV T\xE1nger",
    category: "marruecos",
    quality: "1080p HD",
    description: "Cadena informativa marroqu\xED desde T\xE1nger en \xE1rabe con noticias del Magreb y el mundo",
    channels: [
      {
        id: "ma-medi1-ar-cdn",
        label: "Se\xF1al Oficial Medi 1 Arabic",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://cdn.live.easybroadcast.io/abr_corp/83_medi1tv-arabic_g90v4ec/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ma-medi1-maghreb",
    dial: 330,
    name: "Medi 1 TV Maghreb (FR/AR)",
    shortMark: "MEDI1 MG",
    brandTone: "#F97316",
    network: "Medi 1 TV T\xE1nger",
    category: "marruecos",
    quality: "1080p HD",
    description: "Informativos biling\xFCes franc\xE9s-\xE1rabe y debates sobre el Magreb",
    channels: [
      {
        id: "ma-medi1-mg-cdn",
        label: "Se\xF1al Oficial Medi 1 Maghreb",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://cdn.live.easybroadcast.io/abr_corp/83_medi1tv-maghreb_jnbspmg/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "ma-chada",
    dial: 332,
    name: "Chada TV (\u0634\u0630\u0649 TV)",
    shortMark: "CHADA",
    brandTone: "#9333EA",
    network: "Chada FM TV",
    category: "marruecos",
    quality: "720p HD",
    description: "M\xFAsica marroqu\xED, entretenimiento, cultura urbana y entrevistas desde Casablanca",
    channels: [
      {
        id: "ma-chada-cdn",
        label: "Se\xF1al Oficial Chada TV",
        lang: "AR",
        quality: "720p",
        sourceUrl: "https://edge13.vedge.infomaniak.com/livecast/ik:chadatv/manifest.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  }
];

// server/data/internationalDocAndUsChannels.ts
var INTERNATIONAL_DOC_AND_US_CHANNELS = [
  // =========================================================================
  // DOCUMENTALES Y CIENCIA (NATIONAL GEOGRAPHIC · DISCOVERY · HISTORY)
  // =========================================================================
  {
    id: "doc-natgeo-us",
    dial: 340,
    name: "National Geographic (HD)",
    shortMark: "NAT GEO",
    brandTone: "#FACC15",
    network: "National Geographic",
    category: "documentales",
    quality: "1080p HD",
    description: "Documentales emblem\xE1ticos de ciencia, exploraci\xF3n espacial, historia y naturaleza",
    channels: [
      {
        id: "doc-natgeo-us-primary",
        label: "Se\xF1al National Geographic US HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "http://212.5.144.156:8080/natgeo/index.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "doc-natgeo-hd-alt",
        label: "Se\xF1al Alternativa FHD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/595705.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "doc-natgeo-latam",
    dial: 341,
    name: "National Geographic (Espa\xF1ol)",
    shortMark: "NATGEO ES",
    brandTone: "#EAB308",
    network: "National Geographic",
    category: "documentales",
    quality: "1080p HD",
    description: "National Geographic en espa\xF1ol: Mayday, ciencia extrema y fauna salvaje",
    channels: [
      {
        id: "doc-natgeo-latam-1",
        label: "Se\xF1al Espa\xF1ol LatAm HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://15.204.246.24:8080/NatGeoHD/index.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "doc-natgeo-mx-1",
        label: "Se\xF1al Espa\xF1ol M\xE9xico HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "http://138.121.15.230:9002/NAT-GEO/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "doc-natgeo-wild",
    dial: 342,
    name: "National Geographic Wild HD",
    shortMark: "NG WILD",
    brandTone: "#CA8A04",
    network: "Nat Geo Wild",
    category: "documentales",
    quality: "1080p FHD",
    description: "Vida salvaje, grandes depredadores y expediciones al reino animal",
    channels: [
      {
        id: "doc-natgeo-wild-fhd",
        label: "Se\xF1al Nat Geo Wild FHD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/595706.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "doc-natgeo-ad",
    dial: 343,
    name: "Nat Geo Abu Dhabi (\u0627\u0644\u0639\u0631\u0628\u064A\u0629)",
    shortMark: "NG AR",
    brandTone: "#F59E0B",
    network: "National Geographic MENA",
    category: "documentales",
    quality: "1080p FHD",
    description: "Documentales de National Geographic doblados y producidos en \xE1rabe",
    channels: [
      {
        id: "doc-natgeo-ad-fhd",
        label: "Se\xF1al Nat Geo Abu Dhabi HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "http://sa.xurvani.cfd/live/564500400/3839746022/595709.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "doc-discovery-us",
    dial: 344,
    name: "Discovery Channel (HD)",
    shortMark: "DISCOVERY",
    brandTone: "#2563EB",
    network: "Discovery",
    category: "documentales",
    quality: "1080p HD",
    description: "Ingenier\xEDa, supervivencia, motor y ciencia en directo",
    channels: [
      {
        id: "doc-discovery-us-hd",
        label: "Se\xF1al Discovery Channel US HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "http://212.5.144.156:8080/discovery/index.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "doc-discovery-it-hd",
        label: "Se\xF1al Discovery Italia CMAF HD",
        lang: "IT",
        quality: "1080p",
        sourceUrl: "https://streaming.aurora.enhanced.live/live/mpc/enl0eG1mLmVncmVzcy5mZDJ2eHI=/out/v1/IT_SIMULCAST/DISCOVERYCHANNEL/CMAF/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "doc-naturetime",
    dial: 346,
    name: "NatureTime Global",
    shortMark: "NATURE",
    brandTone: "#15803D",
    network: "NatureTime",
    category: "documentales",
    quality: "1080p HD",
    description: "Documentales inmersivos de fauna salvaje, oc\xE9anos y parques naturales",
    channels: [
      {
        id: "doc-naturetime-1",
        label: "Se\xF1al Oficial NatureTime HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://bamusa-naturetime-emea-eng-rakuten.amagi.tv/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "doc-pluto-naturaleza",
    dial: 347,
    name: "Pluto TV Naturaleza",
    shortMark: "NATURALEZA",
    brandTone: "#22C55E",
    network: "Pluto TV",
    category: "documentales",
    quality: "1080p HD",
    description: "Canal tem\xE1tico 24h de documentales sobre vida animal y planeta Tierra en espa\xF1ol",
    channels: [
      {
        id: "doc-pluto-nat-1",
        label: "Se\xF1al Oficial Pluto Naturaleza",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://jmp2.uk/plu-5dd85eac039bba0009e86d1d.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "doc-pluto-science",
    dial: 348,
    name: "Pluto TV Science",
    shortMark: "SCIENCE",
    brandTone: "#0EA5E9",
    network: "Pluto TV",
    category: "documentales",
    quality: "1080p HD",
    description: "Astronom\xEDa, f\xEDsica, tecnolog\xEDa y misterios del universo 24h",
    channels: [
      {
        id: "doc-pluto-sci-1",
        label: "Se\xF1al Oficial Science",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://jmp2.uk/plu-563a970aa1a1f7fe7c9daad7.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "doc-history",
    dial: 349,
    name: "History Channel",
    shortMark: "HISTORY",
    brandTone: "#B45309",
    network: "History",
    category: "documentales",
    quality: "1080p HD",
    description: "Historia mundial, civilizaciones antiguas, arqueolog\xEDa y grandes enigmas",
    channels: [
      {
        id: "doc-history-1",
        label: "Se\xF1al History Channel US HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "http://212.5.144.156:8080/history/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "doc-history-hit",
    dial: 350,
    name: "History Hit",
    shortMark: "HIST HIT",
    brandTone: "#92400E",
    network: "History Hit",
    category: "documentales",
    quality: "1080p HD",
    description: "Documentales hist\xF3ricos de alta producci\xF3n: Roma, Edad Media y Segunda Guerra Mundial",
    channels: [
      {
        id: "doc-history-hit-1",
        label: "Se\xF1al Oficial History Hit HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://lds-timeline-rakuten.amagi.tv/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "doc-smithsonian",
    dial: 351,
    name: "Smithsonian Channel",
    shortMark: "SMITH",
    brandTone: "#0369A1",
    network: "Smithsonian",
    category: "documentales",
    quality: "1080p HD",
    description: "Documentales premiados sobre historia, aviaci\xF3n, cultura y naturaleza",
    channels: [
      {
        id: "doc-smithsonian-1",
        label: "Se\xF1al Oficial Smithsonian HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://jmp2.uk/plu-6298bd10d88ef000073f16b7.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  // =========================================================================
  // CANALES ESTADOS UNIDOS (FOX · NBC · ABC · CBS · CNN · BLOOMBERG)
  // =========================================================================
  {
    id: "us-fox-livenow",
    dial: 360,
    name: "LiveNOW from FOX",
    shortMark: "FOX LIVE",
    brandTone: "#1D4ED8",
    network: "FOX Television Stations",
    category: "usa_tv",
    quality: "1080p HD",
    description: "Se\xF1al oficial de FOX en directo con \xFAltima hora de EE.UU., ruedas de prensa y eventos",
    channels: [
      {
        id: "us-fox-livenow-roku",
        label: "Se\xF1al Oficial LiveNOW from FOX",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://aka-live1050.delivery.roku.com/eaf7d889-16e0-4c14-a299-a2932df9f467/t2-origin/out/v1/live.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "us-fox-weather",
    dial: 361,
    name: "FOX Weather",
    shortMark: "FOX WX",
    brandTone: "#0284C7",
    network: "FOX Corporation",
    category: "usa_tv",
    quality: "1080p HD",
    description: "Canal oficial FOX de meteorolog\xEDa extrema, huracanes y seguimiento en directo",
    channels: [
      {
        id: "us-fox-weather-cdn",
        label: "Se\xF1al Oficial FOX Weather HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://247wlive.foxweather.com/stream/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "us-fox5-ny",
    dial: 362,
    name: "FOX 5 New York (WNYW)",
    shortMark: "FOX 5 NY",
    brandTone: "#1E40AF",
    network: "FOX 5 NYC",
    category: "usa_tv",
    quality: "1080p HD",
    description: "Noticias locales, deporte de Nueva York y magazines de FOX 5 en directo",
    channels: [
      {
        id: "us-fox5-ny-cdn",
        label: "Se\xF1al Oficial FOX 5 WNYW",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://cdn-uw2-prod.tsv2.amagi.tv/linear/amg00488-foxdigital-wnyw-lgus/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "us-fox-news",
    dial: 363,
    name: "FOX News Channel",
    shortMark: "FOX NEWS",
    brandTone: "#1E3A8A",
    network: "FOX News",
    category: "usa_tv",
    quality: "1080p HD",
    description: "Actualidad pol\xEDtica estadounidense, debates y noticias 24 horas",
    channels: [
      {
        id: "us-fox-news-1",
        label: "Se\xF1al FOX News US HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://p14.usnlive.com/stream/foxnews.m3u8",
        referer: "https://usnewson.com/",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "us-fox-sports1",
    dial: 364,
    name: "FOX Sports 1 (FS1)",
    shortMark: "FS1",
    brandTone: "#1D4ED8",
    network: "FOX Sports",
    category: "usa_tv",
    quality: "1080p HD",
    description: "F\xFAtbol, NFL, MLB, NASCAR, UFC y tertulias deportivas de EE.UU.",
    channels: [
      {
        id: "us-fox-sports1-1",
        label: "Se\xF1al FOX Sports 1 HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "http://85.237.89.160:9590/usa-s/FOX-SPORTS-1/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "us-abc-news",
    dial: 365,
    name: "ABC News Live",
    shortMark: "ABC",
    brandTone: "#18181B",
    network: "ABC News",
    category: "usa_tv",
    quality: "1080p HD",
    description: "Noticias 24h en directo desde Estados Unidos y el mundo por ABC",
    channels: [
      {
        id: "us-abc-news-1",
        label: "Se\xF1al Oficial ABC News Live",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://jmp2.uk/plu-6508be683a0d700008c534e4.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "us-cbs-news",
    dial: 366,
    name: "CBS News 24/7",
    shortMark: "CBS",
    brandTone: "#0F172A",
    network: "CBS News",
    category: "usa_tv",
    quality: "1080p HD",
    description: "Informativo continuo nacional e internacional de CBS News",
    channels: [
      {
        id: "us-cbs-news-1",
        label: "Se\xF1al Oficial CBS News 24/7",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://jmp2.uk/plu-6350fdd266e9ea0007bedec5.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "us-nbc-news",
    dial: 367,
    name: "NBC News NOW",
    shortMark: "NBC",
    brandTone: "#4338CA",
    network: "NBCUniversal",
    category: "usa_tv",
    quality: "1080p HD",
    description: "Cobertura en directo de \xFAltima hora e investigaci\xF3n de NBC News",
    channels: [
      {
        id: "us-nbc-news-1",
        label: "Se\xF1al Oficial NBC News NOW",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://d1bl6tskrpq9ze.cloudfront.net/hls/master.m3u8?ads.xumo_channelId=99984003",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "us-cnn-int",
    dial: 368,
    name: "CNN International",
    shortMark: "CNN",
    brandTone: "#DC2626",
    network: "CNN",
    category: "usa_tv",
    quality: "1080p HD",
    description: "Noticias globales en ingl\xE9s las 24 horas desde Atlanta y Londres",
    channels: [
      {
        id: "us-cnn-int-1",
        label: "Se\xF1al CNN International HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://d3bp6dwmpbdajl.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-ury0meh5m4nzm/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "us-cnn-es",
    dial: 369,
    name: "CNN en Espa\xF1ol",
    shortMark: "CNNE",
    brandTone: "#B91C1C",
    network: "CNN Espa\xF1ol",
    category: "usa_tv",
    quality: "1080p HD",
    description: "Informativos, an\xE1lisis y actualidad de EE.UU. y Latinoam\xE9rica en espa\xF1ol",
    channels: [
      {
        id: "us-cnn-es-1",
        label: "Se\xF1al Oficial CNN en Espa\xF1ol",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://amg00803-cnnfast-amg00803c3-lg-es-5477.playouts.now.amagi.tv/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "us-bloomberg",
    dial: 370,
    name: "Bloomberg TV US",
    shortMark: "BLOOM",
    brandTone: "#09090B",
    network: "Bloomberg",
    category: "usa_tv",
    quality: "1080p HD",
    description: "Mercados financieros, Wall Street, tecnolog\xEDa y econom\xEDa global en directo",
    channels: [
      {
        id: "us-bloomberg-1",
        label: "Se\xF1al Oficial Bloomberg US",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://bloomberg.com/media-manifest/streams/us.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "us-scripps",
    dial: 371,
    name: "Scripps News",
    shortMark: "SCRIPPS",
    brandTone: "#0284C7",
    network: "Scripps",
    category: "usa_tv",
    quality: "1080p HD",
    description: "Periodismo nacional de EE.UU. en directo con reportajes y \xFAltima hora",
    channels: [
      {
        id: "us-scripps-1",
        label: "Se\xF1al Oficial Scripps News",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://aka-live1050.delivery.roku.com/a48b72c9-5755-4ede-9dac-9e51e4ca5cc8/t2-origin/out/v1/live.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  }
];

// server/data/internationalEuroAndNewsChannels.ts
var INTERNATIONAL_EURO_AND_NEWS_CHANNELS = [
  // =========================================================================
  // CANALES EUROPEOS (BBC · EURONEWS · FRANCE 24 · DW · ARD · RAI · RTP)
  // =========================================================================
  {
    id: "eu-bbc-news",
    dial: 380,
    name: "BBC News",
    shortMark: "BBC",
    brandTone: "#B91C1C",
    network: "BBC World",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Informaci\xF3n internacional y an\xE1lisis de la BBC en ingl\xE9s 24 horas",
    channels: [
      {
        id: "eu-bbc-news-1",
        label: "Se\xF1al Oficial BBC News HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://vs-hls-push-ww-live.akamaized.net/x=4/i=urn:bbc:pips:service:bbc_news_channel_hd/t=3840/v=pv14/b=5070016/main.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-euronews-es",
    dial: 381,
    name: "Euronews Espa\xF1ol",
    shortMark: "EURO ES",
    brandTone: "#0284C7",
    network: "Euronews",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Noticias de Europa y el mundo 24h en espa\xF1ol",
    channels: [
      {
        id: "eu-euronews-es-1",
        label: "Se\xF1al Oficial Euronews Espa\xF1ol",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://cdn-euronews.akamaized.net/live/eds/euronews-es/25053/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-euronews-en",
    dial: 382,
    name: "Euronews English",
    shortMark: "EURO EN",
    brandTone: "#0369A1",
    network: "Euronews",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Actualidad europea e internacional en ingl\xE9s",
    channels: [
      {
        id: "eu-euronews-en-1",
        label: "Se\xF1al Oficial Euronews English",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://cdn-euronews.akamaized.net/live/eds/euronews-en/25002/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-euronews-fr",
    dial: 383,
    name: "Euronews Fran\xE7ais",
    shortMark: "EURO FR",
    brandTone: "#1D4ED8",
    network: "Euronews",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Noticias europeas 24h en franc\xE9s",
    channels: [
      {
        id: "eu-euronews-fr-1",
        label: "Se\xF1al Oficial Euronews Fran\xE7ais",
        lang: "FR",
        quality: "1080p",
        sourceUrl: "https://cdn-euronews.akamaized.net/live/eds/euronews-fr/25026/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-france24-es",
    dial: 384,
    name: "France 24 Espa\xF1ol",
    shortMark: "F24 ES",
    brandTone: "#0284C7",
    network: "France 24",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Informativos y reportajes internacionales desde Par\xEDs en espa\xF1ol",
    channels: [
      {
        id: "eu-france24-es-1",
        label: "Se\xF1al Oficial France 24 Espa\xF1ol",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://live.france24.com/hls/live/2037220-b/F24_ES_HI_HLS/master_5000.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-france24-en",
    dial: 385,
    name: "France 24 English",
    shortMark: "F24 EN",
    brandTone: "#0369A1",
    network: "France 24",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Actualidad internacional 24/7 en ingl\xE9s desde Par\xEDs",
    channels: [
      {
        id: "eu-france24-en-1",
        label: "Se\xF1al Oficial France 24 English",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://live.france24.com/hls/live/2037218-b/F24_EN_HI_HLS/master_5000.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-dw-es",
    dial: 386,
    name: "DW Espa\xF1ol",
    shortMark: "DW ES",
    brandTone: "#2563EB",
    network: "Deutsche Welle",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Televisi\xF3n p\xFAblica internacional de Alemania con documentales y noticias en espa\xF1ol",
    channels: [
      {
        id: "eu-dw-es-1",
        label: "Se\xF1al Oficial DW Espa\xF1ol",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "https://dwamdstream104.akamaized.net/hls/live/2015530/dwstream104/master.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-dw-en",
    dial: 387,
    name: "DW English",
    shortMark: "DW EN",
    brandTone: "#1D4ED8",
    network: "Deutsche Welle",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Documentales, ciencia, cultura europea y noticias desde Berl\xEDn en ingl\xE9s",
    channels: [
      {
        id: "eu-dw-en-1",
        label: "Se\xF1al Oficial DW English",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://dwamdstream102.akamaized.net/hls/live/2015525/dwstream102/master.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-dw-ar",
    dial: 388,
    name: "DW Arabic (\u062F\u0648\u064A\u062A\u0634\u0647 \u0641\u064A\u0644\u0647)",
    shortMark: "DW AR",
    brandTone: "#1E40AF",
    network: "Deutsche Welle",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Programaci\xF3n de Deutsche Welle con noticias y debates en \xE1rabe",
    channels: [
      {
        id: "eu-dw-ar-1",
        label: "Se\xF1al Oficial DW Arabic",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-bfmtv",
    dial: 389,
    name: "BFM TV France",
    shortMark: "BFMTV",
    brandTone: "#1D4ED8",
    network: "BFM TV",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Canal l\xEDder de noticias continuas en Francia en directo",
    channels: [
      {
        id: "eu-bfmtv-1",
        label: "Se\xF1al Oficial BFM TV HD",
        lang: "FR",
        quality: "1080p",
        sourceUrl: "https://live-cdn-stream-euw1.bfmtv.bct.nextradiotv.com/master.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-tv5monde",
    dial: 390,
    name: "TV5Monde Europe",
    shortMark: "TV5",
    brandTone: "#2563EB",
    network: "TV5Monde",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Cine franc\xE9s, cultura franc\xF3fona, magazines y noticias para toda Europa",
    channels: [
      {
        id: "eu-tv5monde-1",
        label: "Se\xF1al Oficial TV5Monde Europe",
        lang: "FR",
        quality: "1080p",
        sourceUrl: "https://ott.tv5monde.com/Content/HLS/Live/channel(europe)/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-tagesschau24",
    dial: 391,
    name: "Tagesschau 24 (Alemania)",
    shortMark: "TAG24",
    brandTone: "#0284C7",
    network: "ARD Alemania",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Canal informativo continuo de la televisi\xF3n p\xFAblica alemana ARD",
    channels: [
      {
        id: "eu-tagesschau24-1",
        label: "Se\xF1al Oficial Tagesschau 24",
        lang: "DE",
        quality: "1080p",
        sourceUrl: "https://tagesschau.akamaized.net/hls/live/2020115/tagesschau/tagesschau_1/master.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-daserste",
    dial: 392,
    name: "Das Erste (ARD Alemania)",
    shortMark: "ARD 1",
    brandTone: "#1E3A8A",
    network: "ARD Alemania",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Primer canal p\xFAblico nacional de Alemania: ficci\xF3n, directo y deporte",
    channels: [
      {
        id: "eu-daserste-1",
        label: "Se\xF1al Oficial Das Erste HD",
        lang: "DE",
        quality: "1080p",
        sourceUrl: "https://daserste-live.ard-mcdn.de/daserste/live/hls/de/master.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-rai1",
    dial: 393,
    name: "RAI 1 (Italia)",
    shortMark: "RAI 1",
    brandTone: "#2563EB",
    network: "RAI Italia",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Primer canal generalista p\xFAblico de Italia con entretenimiento, cine y directo",
    channels: [
      {
        id: "eu-rai1-1",
        label: "Se\xF1al RAI 1 HD",
        lang: "IT",
        quality: "1080p",
        sourceUrl: "https://d3k8wzt41aflvx.cloudfront.net/RAI1/Live.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "eu-rainews24",
    dial: 394,
    name: "RAI News 24 (Italia)",
    shortMark: "RAIN24",
    brandTone: "#1D4ED8",
    network: "RAI Italia",
    category: "europa_tv",
    quality: "1080p HD",
    description: "Informativo 24 horas de la radiotelevisi\xF3n p\xFAblica italiana RAI",
    channels: [
      {
        id: "eu-rainews24-1",
        label: "Se\xF1al RAI News 24 HD",
        lang: "IT",
        quality: "1080p",
        sourceUrl: "https://d3k8wzt41aflvx.cloudfront.net/RAINEWS24/Live.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  // =========================================================================
  // NOTICIAS INTERNACIONALES (AL JAZEERA · AL ARABIYA · SKY ARABIA · CNBC)
  // =========================================================================
  {
    id: "news-aj-en",
    dial: 400,
    name: "Al Jazeera English",
    shortMark: "AJ EN",
    brandTone: "#D97706",
    network: "Al Jazeera Media",
    category: "noticias_intl",
    quality: "1080p FHD",
    description: "Red internacional de noticias en ingl\xE9s desde Doha y corresponsal\xEDas globales",
    channels: [
      {
        id: "news-aj-en-1",
        label: "Se\xF1al Oficial Al Jazeera English HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://live-hls-apps-aje-fa.getaj.net/AJE/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "news-aj-ar",
    dial: 401,
    name: "Al Jazeera Arabic (\u0627\u0644\u062C\u0632\u064A\u0631\u0629)",
    shortMark: "\u0627\u0644\u062C\u0632\u064A\u0631\u0629",
    brandTone: "#F59E0B",
    network: "Al Jazeera Media",
    category: "noticias_intl",
    quality: "1080p FHD",
    description: "Canal insignia de noticias 24 horas en \xE1rabe desde Catar",
    channels: [
      {
        id: "news-aj-ar-1",
        label: "Se\xF1al Oficial Al Jazeera Arabic HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://live-hls-web-aja.getaj.net/AJA/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "news-aj-mubasher",
    dial: 402,
    name: "Al Jazeera Mubasher (\u0645\u0628\u0627\u0634\u0631)",
    shortMark: "\u0645\u0628\u0627\u0634\u0631",
    brandTone: "#B45309",
    network: "Al Jazeera Media",
    category: "noticias_intl",
    quality: "1080p FHD",
    description: "Cobertura en vivo sin cortes de eventos pol\xEDticos, cumbres y ruedas de prensa",
    channels: [
      {
        id: "news-aj-mubasher-1",
        label: "Se\xF1al Oficial Al Jazeera Mubasher",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://live-hls-web-ajm.getaj.net/AJM/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "news-alarabiya",
    dial: 403,
    name: "Al Arabiya (\u0627\u0644\u0639\u0631\u0628\u064A\u0629)",
    shortMark: "\u0627\u0644\u0639\u0631\u0628\u064A\u0629",
    brandTone: "#6D28D9",
    network: "Al Arabiya Network",
    category: "noticias_intl",
    quality: "1080p FHD",
    description: "Noticias de \xFAltima hora, Oriente Medio, econom\xEDa y an\xE1lisis en \xE1rabe",
    channels: [
      {
        id: "news-alarabiya-1",
        label: "Se\xF1al Oficial Al Arabiya HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://live.alarabiya.net/alarabiapublish/alarabiya.smil/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "news-alarabiya-en",
    dial: 404,
    name: "Al Arabiya English",
    shortMark: "AA EN",
    brandTone: "#7C3AED",
    network: "Al Arabiya Network",
    category: "noticias_intl",
    quality: "1080p HD",
    description: "Actualidad de Oriente Medio y an\xE1lisis geopol\xEDtico en ingl\xE9s",
    channels: [
      {
        id: "news-alarabiya-en-1",
        label: "Se\xF1al Oficial Al Arabiya English",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://live.alarabiya.net/alarabiapublish/english/playlist_dvr.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "news-alhadath",
    dial: 405,
    name: "Al Hadath (\u0627\u0644\u062D\u062F\u062B)",
    shortMark: "\u0627\u0644\u062D\u062F\u062B",
    brandTone: "#DC2626",
    network: "Al Arabiya Network",
    category: "noticias_intl",
    quality: "1080p FHD",
    description: "Cobertura de breaking news en tiempo real del mundo \xE1rabe",
    channels: [
      {
        id: "news-alhadath-1",
        label: "Se\xF1al Oficial Al Hadath 1080p",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://live.alarabiya.net/alarabiapublish/alhadath.smil/alarabiapublish/alhadath_1080p/chunks.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "news-sky-arabia",
    dial: 406,
    name: "Sky News Arabia (\u0633\u0643\u0627\u064A \u0646\u064A\u0648\u0632)",
    shortMark: "SKY AR",
    brandTone: "#B91C1C",
    network: "Sky News Arabia",
    category: "noticias_intl",
    quality: "1080p HD",
    description: "Informativo 24h desde Abu Dabi con noticias internacionales, deporte y econom\xEDa",
    channels: [
      {
        id: "news-sky-arabia-1",
        label: "Se\xF1al Oficial Sky News Arabia",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://live-stream.skynewsarabia.com/c-horizontal-channel/horizontal-stream/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "news-alaraby",
    dial: 407,
    name: "Al Araby TV (\u0627\u0644\u062A\u0644\u0641\u0632\u064A\u0648\u0646 \u0627\u0644\u0639\u0631\u0628\u064A)",
    shortMark: "\u0627\u0644\u0639\u0631\u0628\u064A",
    brandTone: "#0D9488",
    network: "Al Araby Network",
    category: "noticias_intl",
    quality: "1080p HD",
    description: "Noticias \xE1rabes, debates pol\xEDticos y sociedad en alta definici\xF3n",
    channels: [
      {
        id: "news-alaraby-1",
        label: "Se\xF1al Oficial Al Araby TV HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://live.kwikmotion.com/alaraby1live/alaraby_abr/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "news-alaraby-2",
    dial: 408,
    name: "Al Araby 2 (\u0627\u0644\u0639\u0631\u0628\u064A 2)",
    shortMark: "\u0627\u0644\u0639\u0631\u0628\u064A2",
    brandTone: "#0F766E",
    network: "Al Araby Network",
    category: "noticias_intl",
    quality: "1080p HD",
    description: "Cultura, m\xFAsica, cine \xE1rabe, documentales y entretenimiento en directo",
    channels: [
      {
        id: "news-alaraby-2-1",
        label: "Se\xF1al Oficial Al Araby 2 HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://live.kwikmotion.com/alaraby2live/alaraby2.smil/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "news-cnbc-arabia",
    dial: 409,
    name: "CNBC Arabiya (CNBC \u0639\u0631\u0628\u064A\u0629)",
    shortMark: "CNBC AR",
    brandTone: "#0369A1",
    network: "CNBC MENA",
    category: "noticias_intl",
    quality: "1080p HD",
    description: "Finanzas, mercados energ\xE9ticos y bolsa de Oriente Medio en \xE1rabe",
    channels: [
      {
        id: "news-cnbc-arabia-1",
        label: "Se\xF1al Oficial CNBC Arabiya",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://cnbc-live.akamaized.net/cnbc/master.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "news-cnbc-eu",
    dial: 410,
    name: "CNBC Europe",
    shortMark: "CNBC EU",
    brandTone: "#1E40AF",
    network: "CNBC",
    category: "noticias_intl",
    quality: "1080p HD",
    description: "Bolsas europeas, econom\xEDa internacional y entrevistas de negocios en directo",
    channels: [
      {
        id: "news-cnbc-eu-1",
        label: "Se\xF1al Oficial CNBC Europe",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://amg01079-nbcuuk-amg01079c1-samsung-es-1261.playouts.now.amagi.tv/playlist/amg01079-nbcuukfast-cnbcpe-samsunges/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  }
];

// server/data/internationalChannels.ts
var INTERNATIONAL_TV_CHANNELS = [
  ...INTERNATIONAL_MENA_CHANNELS,
  ...INTERNATIONAL_DOC_AND_US_CHANNELS,
  ...INTERNATIONAL_EURO_AND_NEWS_CHANNELS
];

// server/data/internationalSportsAndCricket.ts
var INTERNATIONAL_CRICKET_AND_SPORTS_CHANNELS = [
  {
    id: "sport-willow-cricket",
    dial: 401,
    name: "Willow Sports HD (Cricket & Live)",
    shortMark: "WILLOW",
    brandTone: "#16A34A",
    network: "Cricket Mundial \xB7 Sportzfy / CRICFy",
    category: "world_cricket",
    quality: "1080p HD",
    description: "Cricket en directo, IPL, T20 World Cup, Test Series y highlights 24/7 en ingl\xE9s",
    channels: [
      {
        id: "willow-sports-amagi",
        label: "Willow Sports HD (Amagi CDN)",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://amg01269-amg01269c1-distrotv-us-5379.playouts.now.amagi.tv/playlist/amg01269-willowtvfast-willowplus-distrotvus/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "sport-sony-ten3",
    dial: 402,
    name: "Sony Sports Ten 3 HD (Cricket)",
    shortMark: "SONY3",
    brandTone: "#1D4ED8",
    network: "Sony Sports Network \xB7 Cricket",
    category: "world_cricket",
    quality: "1080p HD",
    description: "Transmisi\xF3n continua de Sony Sports Ten 3: cricket internacional y f\xFAtbol UEFA",
    channels: [
      {
        id: "sony-ten3-hls",
        label: "Sony Sports Ten 3 HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://r2.amml.in/sony-ten-3-hd/live.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "sport-star-sports2",
    dial: 403,
    name: "Star Sports 2 HD (Cricket & Pro Kabaddi)",
    shortMark: "STAR2",
    brandTone: "#EA580C",
    network: "Star Sports India \xB7 Sportzfy / CRICFy",
    category: "world_cricket",
    quality: "720p HD",
    description: "Se\xF1al oficial Star Sports 2: cricket, IPL, torneos internacionales y multideporte",
    channels: [
      {
        id: "star-sports-2-hls",
        label: "Star Sports 2 Live",
        lang: "EN",
        quality: "720p",
        sourceUrl: "https://real-vk.proxy.nellaiiptv.com/SDMEDIA/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "sport-dd-sports",
    dial: 404,
    name: "DD Sports India HD",
    shortMark: "DDSP",
    brandTone: "#0284C7",
    network: "Prasar Bharati \xB7 Famelack Sports",
    category: "world_cricket",
    quality: "1080p HD",
    description: "Canal deportivo nacional de India: cricket, hockey, atletismo y grandes eventos",
    channels: [
      {
        id: "dd-sports-cloudfront",
        label: "DD Sports CloudFront HD",
        lang: "EN",
        quality: "1080p",
        sourceUrl: "https://d3qs3d2rkhfqrt.cloudfront.net/out/v1/b17adfe543354fdd8d189b110617cddd/index.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "sport-iraqia-sport",
    dial: 406,
    name: "Al Iraqia Sport HD",
    shortMark: "IRQSP",
    brandTone: "#15803D",
    network: "IMN Iraq \xB7 Famelack Sports",
    category: "world_cricket",
    countryCode: "iq",
    sourceHub: "famelack",
    quality: "1080p HD",
    description: "F\xFAtbol asi\xE1tico, Copa del Golfo y deportes \xE1rabes en directo sin cortes",
    channels: [
      {
        id: "iraqia-sport-hls",
        label: "Al Iraqia Sport HLS",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://imn-live.esite-lab.com/hls/iraqia-sports-1.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "sport-rta-sport",
    dial: 407,
    name: "RTA Sport HD (Cricket & Football)",
    shortMark: "RTASP",
    brandTone: "#059669",
    network: "RTA Sports \xB7 Famelack Sports",
    category: "world_cricket",
    sourceHub: "famelack",
    quality: "720p HD",
    description: "Emisi\xF3n deportiva internacional: cricket T20/ODI y torneos de f\xFAtbol",
    channels: [
      {
        id: "rta-sport-akamaized",
        label: "RTA Sport Akamaized HD",
        lang: "EN",
        quality: "720p",
        sourceUrl: "https://rta-tv.akamaized.net/live/SD/RTA-3/RTA/RTA-3.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "sport-bahrain-1",
    dial: 408,
    name: "Bahrain Sports 1 & 2 HD",
    shortMark: "BHSP1",
    brandTone: "#DC2626",
    network: "Bahrain TV \xB7 Elahmad & Famelack",
    category: "world_cricket",
    sourceHub: "elahmad",
    quality: "1080p HD",
    description: "Deportes del Golfo, f\xFAtbol internacional y competiciones en directo HD",
    channels: [
      {
        id: "bahrain-sport-elahmad",
        label: "Se\xF1al Elahmad Bahrain Sports 1",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://www.elahmad.ru/tv/arabic-tv-online.php?id=bahrainsport",
        resolverType: "elahmad_live"
      },
      {
        id: "bahrain-sport1-cdn",
        label: "Bahrain Sports 1 CDN",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://5c7b683162943.streamlock.net/live/ngrp:sportsone_all/playlist.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "bahrain-sport2-cdn",
        label: "Bahrain Sports 2 CDN",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://5c7b683162943.streamlock.net/live/ngrp:bahrainsportstwo_all/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "sport-ekol-tr",
    dial: 409,
    name: "Ekol Sports Turqu\xEDa HD",
    shortMark: "EKOL",
    brandTone: "#DC2626",
    network: "ADRAR Turqu\xEDa \xB7 Famelack Sports",
    category: "world_cricket",
    countryCode: "tr",
    sourceHub: "famelack",
    quality: "1080p HD",
    description: "Actualidad deportiva, S\xFCper Lig turca y f\xFAtbol internacional 24 horas",
    channels: [
      {
        id: "ekol-sport-hls",
        label: "Ekol Sports HD",
        lang: "TR",
        quality: "1080p",
        sourceUrl: "https://ekoltv-live.ercdn.net/ekolsport/ekolsport.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  }
];

// server/data/internationalElahmadAndAdrarChannels.ts
var INTERNATIONAL_ELAHMAD_AND_ADRAR_CHANNELS = [
  // === ELAHMAD MENA / MAGHREB / SPORTS / ENTERTAINMENT ===
  {
    id: "elahmad-dz-algerie3",
    dial: 420,
    name: "Alg\xE9rie 3 (A3) HD",
    shortMark: "DZ3",
    brandTone: "#15803D",
    network: "Elahmad TV \xB7 Argelia",
    category: "elahmad_mena",
    quality: "1080p HD",
    description: "Tercer canal p\xFAblico de Argelia con informaci\xF3n, magacines y deporte nacional",
    channels: [
      {
        id: "elahmad-thalitha-live",
        label: "Se\xF1al Elahmad Alg\xE9rie 3 HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://www.elahmad.ru/tv/arabic-tv-online.php?id=thalitha",
        resolverType: "elahmad_live"
      }
    ]
  },
  {
    id: "elahmad-dz-samiratv",
    dial: 421,
    name: "Samira TV Argelia",
    shortMark: "SAMIR",
    brandTone: "#E11D48",
    network: "Elahmad TV \xB7 Argelia",
    category: "elahmad_mena",
    quality: "720p HD",
    description: "Canal familiar argelino de gastronom\xEDa, estilo de vida y entretenimiento",
    channels: [
      {
        id: "elahmad-samira-live",
        label: "Se\xF1al Elahmad Samira TV",
        lang: "AR",
        quality: "720p",
        sourceUrl: "https://www.elahmad.ru/tv/arabic-tv-online.php?id=samiratv",
        resolverType: "elahmad_live"
      }
    ]
  },
  {
    id: "elahmad-kw-ktv3sport",
    dial: 422,
    name: "KTV Sport 3 Plus (\u0627\u0644\u0643\u0648\u064A\u062A \u0627\u0644\u0631\u064A\u0627\u0636\u064A\u0629)",
    shortMark: "KTVSP",
    brandTone: "#0284C7",
    network: "Elahmad Sports \xB7 Kuwait",
    category: "elahmad_mena",
    quality: "1080p HD",
    description: "Canal deportivo de Kuwait con retransmisiones de f\xFAtbol y ligas \xE1rabes en directo",
    channels: [
      {
        id: "elahmad-ktv3plus-live",
        label: "Se\xF1al Elahmad KTV Sport HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://www.elahmad.ru/tv/arabic-tv-online.php?id=ktv3plus",
        resolverType: "elahmad_live"
      }
    ]
  },
  {
    id: "elahmad-om-omansport",
    dial: 423,
    name: "Oman Sports TV (\u0639\u0645\u0627\u0646 \u0627\u0644\u0631\u064A\u0627\u0636\u064A\u0629)",
    shortMark: "OMNSP",
    brandTone: "#B91C1C",
    network: "Elahmad Sports \xB7 Om\xE1n",
    category: "elahmad_mena",
    quality: "1080p HD",
    description: "Deporte en directo de Om\xE1n, torneos del Golfo y f\xFAtbol internacional",
    channels: [
      {
        id: "elahmad-omansport-live",
        label: "Se\xF1al Elahmad Oman Sport HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://www.elahmad.ru/tv/arabic-tv-online.php?id=omansport",
        resolverType: "elahmad_live"
      }
    ]
  },
  {
    id: "elahmad-ae-yas",
    dial: 424,
    name: "Yas Sports TV (\u0623\u0628\u0648\u0638\u0628\u064A \u064A\u0627\u0633)",
    shortMark: "YAS",
    brandTone: "#047857",
    network: "Elahmad Sports \xB7 Emiratos",
    category: "elahmad_mena",
    quality: "1080p HD",
    description: "Canal deportivo de Abu Dhabi: competiciones, h\xEDpica, f\xFAtbol y eventos",
    channels: [
      {
        id: "elahmad-yas-live",
        label: "Se\xF1al Elahmad Yas TV HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://www.elahmad.ru/tv/arabic-tv-online.php?id=yas",
        resolverType: "elahmad_live"
      }
    ]
  },
  {
    id: "elahmad-eg-nilecinema",
    dial: 425,
    name: "Nile Cinema Egipto",
    shortMark: "NILEC",
    brandTone: "#7C3AED",
    network: "Elahmad Egipto \xB7 Cine",
    category: "elahmad_mena",
    quality: "720p HD",
    description: "Cine \xE1rabe e internacional continuo desde El Cairo 24 horas",
    channels: [
      {
        id: "elahmad-nilecinema-live",
        label: "Se\xF1al Elahmad Nile Cinema",
        lang: "AR",
        quality: "720p",
        sourceUrl: "https://www.elahmad.ru/tv/arabic-tv-online.php?id=nilecinema",
        resolverType: "elahmad_live"
      }
    ]
  },
  {
    id: "elahmad-eg-cima",
    dial: 426,
    name: "Cima TV (\u0633\u064A\u0646\u0645\u0627 \u0639\u0631\u0628\u064A)",
    shortMark: "CIMA",
    brandTone: "#EA580C",
    network: "Elahmad Egipto \xB7 Cine",
    category: "elahmad_mena",
    quality: "720p HD",
    description: "Pel\xEDculas cl\xE1sicas y modernas del cine egipcio y \xE1rabe sin interrupciones",
    channels: [
      {
        id: "elahmad-cima-live",
        label: "Se\xF1al Elahmad Cima TV",
        lang: "AR",
        quality: "720p",
        sourceUrl: "https://www.elahmad.ru/tv/arabic-tv-online.php?id=cima",
        resolverType: "elahmad_live"
      }
    ]
  },
  {
    id: "elahmad-sa-saudi1",
    dial: 427,
    name: "Al Saudiya TV 1 (\u0627\u0644\u0633\u0639\u0648\u062F\u064A\u0629 \u0627\u0644\u0623\u0648\u0644\u0649)",
    shortMark: "KSA1",
    brandTone: "#15803D",
    network: "Elahmad Arabia Saud\xED",
    category: "elahmad_mena",
    quality: "1080p HD",
    description: "Primer canal oficial de Arabia Saud\xED en directo",
    channels: [
      {
        id: "elahmad-saudi1-live",
        label: "Se\xF1al Elahmad Saudi 1 HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://www.elahmad.ru/tv/arabic-tv-online.php?id=saudiarabia1",
        resolverType: "elahmad_live"
      }
    ]
  },
  {
    id: "elahmad-kids-cnarabia",
    dial: 428,
    name: "Cartoon Network Arabia (\u0643\u0631\u062A\u0648\u0646 \u0639\u0631\u0628\u064A)",
    shortMark: "CN-AR",
    brandTone: "#0EA5E9",
    network: "Elahmad Kids \xB7 MENA",
    category: "kids_world",
    quality: "1080p HD",
    description: "Dibujos animados y series infantiles en \xE1rabe 24/7 (Ben 10, Gumball, Hora de Aventuras)",
    channels: [
      {
        id: "elahmad-cnarabia-live",
        label: "Se\xF1al Elahmad CN Arabia HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://www.elahmad.ru/tv/arabic-tv-online.php?id=cnarabia",
        resolverType: "elahmad_live"
      }
    ]
  },
  {
    id: "elahmad-qa-aljazeeradoc",
    dial: 429,
    name: "Al Jazeera Documentary (\u0627\u0644\u0648\u062B\u0627\u0626\u0642\u064A\u0629)",
    shortMark: "AJDOC",
    brandTone: "#D97706",
    network: "Elahmad Qatar \xB7 Documentales",
    category: "elahmad_mena",
    quality: "1080p HD",
    description: "Canal documental en \xE1rabe de Al Jazeera sobre historia, ciencia y cultura",
    channels: [
      {
        id: "elahmad-ajdoc-live",
        label: "Se\xF1al Elahmad Al Jazeera Doc HD",
        lang: "AR",
        quality: "1080p",
        sourceUrl: "https://www.elahmad.ru/tv/arabic-tv-online.php?id=aljazeeradocument",
        resolverType: "elahmad_live"
      }
    ]
  },
  // === ADRAR EUROPA VERIFIED CHANNELS (FR / DE / IT / TR / UK / NL / BE / RU) ===
  {
    id: "adrar-fr-arte",
    dial: 440,
    name: "ARTE France HD",
    shortMark: "ARTE",
    brandTone: "#EA580C",
    network: "ADRAR Francia \xB7 Famelack",
    category: "adrar_europa",
    countryCode: "fr",
    sourceHub: "famelack",
    quality: "1080p HD",
    description: "Cultura, cine europeo, documentales y reportajes en franc\xE9s 24/7",
    channels: [
      {
        id: "adrar-arte-fr-hls",
        label: "ARTE France Directo HD",
        lang: "FR",
        quality: "1080p",
        sourceUrl: "https://r.eu.cdn-redge.media/livehls/oeu/mt/live/arte_fr/live.livx/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "adrar-de-sport1",
    dial: 441,
    name: "Sport1 Alemania HD",
    shortMark: "SPRT1",
    brandTone: "#EAB308",
    network: "ADRAR Alemania \xB7 Famelack",
    category: "adrar_europa",
    countryCode: "de",
    sourceHub: "famelack",
    quality: "1080p HD",
    description: "F\xFAtbol alem\xE1n, Bundesliga 2, motor y deportes en directo (audio DE)",
    channels: [
      {
        id: "adrar-sport1-hls",
        label: "Sport1 DE HD",
        lang: "DE",
        quality: "1080p",
        sourceUrl: "https://r.eu.cdn-redge.media/livehls/oeu/mt/live/sport1/live.livx/playlist.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "adrar-mts-de-hls",
        label: "More Than Sports TV DE",
        lang: "DE",
        quality: "1080p",
        sourceUrl: "https://mts1.iptv-playoutcenter.de/mts/mts-web/playlist.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "adrar-it-rai2",
    dial: 443,
    name: "Rai 2 Italia HD",
    shortMark: "RAI2",
    brandTone: "#16A34A",
    network: "ADRAR Italia \xB7 Famelack",
    category: "adrar_europa",
    countryCode: "it",
    sourceHub: "famelack",
    quality: "1080p HD",
    description: "Segunda cadena p\xFAblica de la RAI italiana: cine, series y eventos en directo",
    channels: [
      {
        id: "adrar-rai2-hls",
        label: "Rai 2 HD Directo",
        lang: "IT",
        quality: "1080p",
        sourceUrl: "https://d3k8wzt41aflvx.cloudfront.net/RAI2/Live.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "adrar-it-la7",
    dial: 444,
    name: "LA7 Italia HD",
    shortMark: "LA7",
    brandTone: "#0284C7",
    network: "ADRAR Italia \xB7 Famelack",
    category: "adrar_europa",
    countryCode: "it",
    sourceHub: "famelack",
    quality: "1080p HD",
    description: "Televisi\xF3n generalista italiana con informaci\xF3n, cine y entretenimiento HD",
    channels: [
      {
        id: "adrar-la7-hls",
        label: "LA7 CloudFront HD",
        lang: "IT",
        quality: "1080p",
        sourceUrl: "https://d3k8wzt41aflvx.cloudfront.net/LA7HD/Live.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "adrar-tr-haberturk",
    dial: 445,
    name: "Habert\xFCrk & Haber Global TR",
    shortMark: "TRTV",
    brandTone: "#DC2626",
    network: "ADRAR Turqu\xEDa \xB7 Famelack",
    category: "adrar_europa",
    countryCode: "tr",
    sourceHub: "famelack",
    quality: "1080p HD",
    description: "Televisi\xF3n turca en directo con actualidad, deporte y an\xE1lisis 24h",
    channels: [
      {
        id: "adrar-haberturk-hls",
        label: "Habert\xFCrk Live HD",
        lang: "TR",
        quality: "1080p",
        sourceUrl: "https://tv.ensonhaber.com/haberturk/haberturk.m3u8",
        resolverType: "tdt_hls"
      },
      {
        id: "adrar-haberglobal-hls",
        label: "Haber Global Live HD",
        lang: "TR",
        quality: "1080p",
        sourceUrl: "https://tv.ensonhaber.com/haberglobal/haberglobal.m3u8",
        resolverType: "tdt_hls"
      }
    ]
  }
];

// server/services/providers/xtreamMultiProviderService.ts
import { execFile as execFile2, spawn as spawn4 } from "node:child_process";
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

// server/services/channelHealthMonitor.ts
init_logger();
init_distributedStore();
import fs4 from "fs";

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

// server/services/providerCircuitBreaker.ts
var DEFAULT_OPEN_COOLDOWN_MS = 5 * 60 * 1e3;
var FAILURE_THRESHOLD2 = 3;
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
    if (b.state === "half_open" || b.consecutiveFailures >= FAILURE_THRESHOLD2) {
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
var DEGRADED_LATENCY_MS = 1800;
var PROBE_TIMEOUT_MS = 1500;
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
    if (options?.previous?.checkedAt && now - options.previous.checkedAt < 5 * 60 * 1e3 && typeof options.previous.latencyMs === "number") {
      return { ...options.previous, checkedAt: now };
    }
    const provMatch = cleanUrl.match(/^\/api\/providers\/(?:stream|live)\/([^/]+)\/(?:live\/)?([^.?/]+)/i);
    if (provMatch) {
      const t02 = Date.now();
      const manifest2 = await Promise.race([
        resolveProviderLiveManifest(decodeURIComponent(provMatch[1]), decodeURIComponent(provMatch[2]), "", {
          allowDvbTranscode: false
        }),
        new Promise((resolve) => setTimeout(() => resolve(null), options?.timeoutMs ?? 2600))
      ]).catch(() => null);
      const latencyMs2 = Math.max(1, Date.now() - t02);
      if (manifest2 && manifest2.includes("#EXTM3U")) {
        return {
          status: latencyMs2 <= DEGRADED_LATENCY_MS ? "up" : "degraded",
          latencyMs: latencyMs2,
          statusCode: 200,
          failCount: 0,
          checkedAt: Date.now()
        };
      }
      return {
        status: "down",
        latencyMs: latencyMs2,
        statusCode: 503,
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
    const manifest = await Promise.race([
      resolveProviderLiveManifest(providerId, streamId, "", { allowDvbTranscode: false }),
      new Promise((resolve) => setTimeout(() => resolve(null), options?.timeoutMs ?? 2500))
    ]).catch(() => null);
    const latencyMs = Math.max(1, Date.now() - t0);
    if (manifest && manifest.includes("#EXTM3U")) {
      return {
        status: latencyMs <= DEGRADED_LATENCY_MS ? "up" : "degraded",
        latencyMs,
        statusCode: 200,
        failCount: 0,
        checkedAt: Date.now()
      };
    }
    return {
      status: "down",
      latencyMs,
      statusCode: 503,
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
                  failCount: prevFails + 1,
                  checkedAt: Date.now()
                };
              }
            } else if (!codecInfo.isVodEnded) {
              return {
                status: "degraded",
                latencyMs,
                statusCode: res.status,
                failCount: prevFails + 1,
                checkedAt: Date.now()
              };
            }
          }
        } catch {
          return {
            status: "down",
            latencyMs,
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
  } catch {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (probeHostBucket) {
      recordProviderOutcome(probeHostBucket, false, latencyMs, "probe_network_error");
    }
    return {
      status: "down",
      latencyMs,
      failCount: prevFails + 1,
      checkedAt: Date.now()
    };
  }
}

// server/services/channelHealthMonitor.ts
var CHANNEL_HEALTH_SNAPSHOT_PATH = "/tmp/naimcine-channel-health-v1.json";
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
      if (fs4.existsSync(CHANNEL_HEALTH_SNAPSHOT_PATH)) {
        const parsed = JSON.parse(fs4.readFileSync(CHANNEL_HEALTH_SNAPSHOT_PATH, "utf8"));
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
      void fs4.promises.writeFile(CHANNEL_HEALTH_SNAPSHOT_PATH, JSON.stringify(snapshot), "utf8").catch(() => {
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
      for (const entry of uniqueTracks.entries()) {
        if (entry[0].includes("90.163.85.113:8093")) {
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
      const tasks = [];
      const workerCount = Math.min(concurrency, normalQueue.length);
      for (let i = 0; i < workerCount; i++) {
        tasks.push(worker());
      }
      if (dvbQueue.length > 0) {
        tasks.push(dvbWorker());
      }
      if (tasks.length > 0) {
        await Promise.all(tasks);
      }
      this.lastSweepAt = Date.now();
      this.lastSweepDurationMs = this.lastSweepAt - startedAt;
      this.schedulePersist();
      this.emitHealthChange();
      const summary = this.getSummary();
      logger.info(
        {
          probed: normalQueue.length + dvbQueue.length,
          durationMs: this.lastSweepDurationMs,
          counts: summary.counts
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

// server/services/providers/xtreamSignalSelector.ts
var TS_FIRST_PROVIDER_IDS = /* @__PURE__ */ new Set(["octopus-tv"]);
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

// server/services/providers/xtreamArtworkSeal.ts
import crypto4 from "node:crypto";
import fs5 from "node:fs";
import path5 from "node:path";
function resolvePersistentArtworkSecret() {
  const fromEnv = String(process.env.PROVIDER_ARTWORK_SECRET || "").trim();
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === "test" || Boolean(process.env.VITEST)) {
    return "test-artwork-seal-secret-key";
  }
  const keyDir = path5.resolve(process.cwd(), ".cache");
  const keyFile = path5.join(keyDir, "artwork-seal.key");
  try {
    if (fs5.existsSync(keyFile)) {
      const existing = fs5.readFileSync(keyFile, "utf8").trim();
      if (existing.length >= 32) return existing;
    }
    if (!fs5.existsSync(keyDir)) fs5.mkdirSync(keyDir, { recursive: true });
    const generated = crypto4.randomBytes(32).toString("hex");
    fs5.writeFileSync(keyFile, generated, { mode: 384 });
    return generated;
  } catch {
    return crypto4.randomBytes(32).toString("hex");
  }
}
var ARTWORK_SEAL_KEY = crypto4.createHash("sha256").update(resolvePersistentArtworkSecret()).digest();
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
  return crypto4.createHash("sha1").update(rawUrl).digest("hex").slice(0, 20);
}

// server/services/providers/xtreamWarmDiskCache.ts
var XTREAM_DISK_CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1e3;

// server/services/providers/xtreamMultiProviderService.ts
var execFileAsync = promisify(execFile2);
var ACCOUNT_COOLDOWN_MS = 15 * 60 * 1e3;
var SERVER_SYNC_TTL_MS = 20 * 60 * 1e3;
var activeAccountIndexMap = /* @__PURE__ */ new Map();
var accountMetaMap = /* @__PURE__ */ new Map();
var seriesInfoCache = new LruTtlCache(300, 15 * 60 * 1e3);
var vodCodecProbeCache = new LruTtlCache(600, 60 * 60 * 1e3);
var probeAliveCache = new LruTtlCache(800, 45e3);
var brokenLiveStreamCache = new LruTtlCache(400, 5 * 60 * 1e3);
var DEAD_XTREAM_STREAM_IDS = /* @__PURE__ */ new Set([
  "ultra-vip:646806",
  "ultra-vip:646563",
  "ultra-vip:720498",
  "ultra-vip:720496"
]);
var liveHealthProbeCache = new LruTtlCache(400, 9e4);
var opaqueSubPlaylistCache2 = new LruTtlCache(2500, 15 * 60 * 1e3);
var opaqueSegmentCache2 = new LruTtlCache(8e3, 8 * 60 * 1e3);
var liveManifestResponseCache = new LruTtlCache(400, 5500);
var inFlightLiveManifestMap = /* @__PURE__ */ new Map();
var providerLiveProtoPreference = /* @__PURE__ */ new Map();
var prefetchedProviderSegmentCache = new LruTtlCache(36, 6e3);
var inFlightProviderSegmentPrefetch = /* @__PURE__ */ new Set();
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
async function prefetchProviderSegmentBuffer(token, rawUrl, referer) {
  if (prefetchedProviderSegmentCache.get(token) || inFlightProviderSegmentPrefetch.has(token)) {
    return;
  }
  inFlightProviderSegmentPrefetch.add(token);
  try {
    await assertSafeProxyUrl(rawUrl);
    const res = await streamingFetch(rawUrl, {
      headers: {
        "User-Agent": "IPTVSmartersPlayer",
        Accept: "*/*",
        Referer: referer
      },
      timeoutMs: 3500
    }).catch(() => null);
    if (!res || !res.ok) return;
    const cl = Number(res.headers.get("content-length") || 0);
    if (cl > 4 * 1024 * 1024) {
      void res.body?.cancel().catch(() => {
      });
      return;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 0 && buf.length <= 4 * 1024 * 1024) {
      prefetchedProviderSegmentCache.set(token, {
        status: res.status,
        contentType: res.headers.get("content-type") || "video/mp2t",
        buffer: buf
      });
    }
  } catch {
  } finally {
    inFlightProviderSegmentPrefetch.delete(token);
  }
}
async function fetchProviderPlaylistText(targetUrl, referer, timeoutMs = 2400) {
  await assertSafeProxyUrl(targetUrl);
  const headers = {
    Accept: "*/*",
    Referer: referer,
    "User-Agent": "IPTVSmartersPlayer"
  };
  let httpResponded = false;
  try {
    const res = await streamingFetch(targetUrl, { headers, timeoutMs });
    httpResponded = true;
    if (res.status === 401 || res.status === 403 || res.status === 407 || res.status === 429 || res.status === 509) {
      void res.body?.cancel().catch(() => {
      });
      return { text: "", baseUrl: targetUrl, rejectedAuth: true, status: res.status };
    }
    if (res.status === 404) {
      void res.body?.cancel().catch(() => {
      });
      return { text: "", baseUrl: targetUrl, rejectedAuth: false, status: res.status };
    }
    if (res.ok) {
      const text = await res.text();
      if (text.includes("#EXTM3U") && !/nosignal|<!doctype|<html/i.test(text)) {
        const finalUrl = res.url || targetUrl;
        await assertSafeProxyUrl(finalUrl);
        return { text, baseUrl: finalUrl };
      }
      return { text: "", baseUrl: targetUrl, rejectedAuth: false, status: res.status };
    }
    void res.body?.cancel().catch(() => {
    });
    return { text: "", baseUrl: targetUrl, rejectedAuth: false, status: res.status };
  } catch {
  }
  if (httpResponded) return null;
  const fb = await curlGetText(targetUrl, headers, 2, false, true).catch(() => ({
    text: "",
    effectiveUrl: targetUrl
  }));
  if (fb.text && fb.text.includes("#EXTM3U") && !/nosignal|<!doctype|<html/i.test(fb.text)) {
    const finalUrl = fb.effectiveUrl || targetUrl;
    await assertSafeProxyUrl(finalUrl);
    return { text: fb.text, baseUrl: finalUrl };
  }
  return null;
}
async function resolveProviderLiveManifest(providerId, streamId, originPrefix = "", options) {
  const allowDvbTranscode = options?.allowDvbTranscode !== false;
  const forceTranscode = Boolean(options?.forceTranscode);
  const preferAac = Boolean(options?.preferAac);
  const maxBudgetMs = typeof options?.maxBudgetMs === "number" && options.maxBudgetMs > 0 ? options.maxBudgetMs : 9500;
  const provider = getDefaultProviderById(providerId);
  const cleanId = String(streamId || "").replace(/\.m3u8$/i, "").trim();
  if (!provider || !/^[a-zA-Z0-9_-]{1,32}$/.test(cleanId)) return null;
  if (DEAD_XTREAM_STREAM_IDS.has(`${provider.id}:${cleanId}`)) return null;
  const cacheKey = `${providerId}:${cleanId}:${originPrefix}:${allowDvbTranscode ? "dvb" : "nodvb"}:${forceTranscode ? "trans" : preferAac ? "aac" : "raw"}`;
  const cachedManifest = liveManifestResponseCache.get(cacheKey);
  if (cachedManifest) return cachedManifest;
  const existingInFlight = inFlightLiveManifestMap.get(cacheKey);
  if (existingInFlight) return existingInFlight;
  const task = (async () => {
    const startedAt = Date.now();
    const resolveDeadline = startedAt + maxBudgetMs;
    const feedbackTrackUrl = `/api/providers/live/${provider.id}/${cleanId}.m3u8`;
    const cleanOrigin = provider.baseUrl.replace(/\/+$/, "");
    const referer = `${cleanOrigin}/`;
    const idEnc = encodeURIComponent(cleanId);
    const isTestEnv = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
    const streamCodecKey = `${provider.id}:${cleanId}`;
    const cachedCodecProbe = probedStreamCache.get(streamCodecKey) || null;
    const cachedHealthProbe = liveHealthProbeCache.get(streamCodecKey) || null;
    const hasKnownIncompatibleCodec = Boolean(
      cachedCodecProbe ? cachedCodecProbe.videoCodec !== "h264" || !cachedCodecProbe.hasAudio || (cachedCodecProbe.audioStreamIndex ?? 0) > 0 || !(cachedCodecProbe.audioCodec === "aac" && /^(?:lc)$/i.test(cachedCodecProbe.audioProfile || "") && (cachedCodecProbe.audioSampleRate ?? 0) >= 44100 && (cachedCodecProbe.audioChannels ?? 2) <= 2 || cachedCodecProbe.audioCodec === "mp3" && (cachedCodecProbe.audioChannels ?? 2) <= 2) : cachedHealthProbe?.mseIncompatible
    );
    const shouldEnsureCleanDvb = forceTranscode || preferAac && hasKnownIncompatibleCodec;
    const preferredProto = shouldEnsureCleanDvb ? "ts" : chooseLiveStreamProtocol(
      provider.id,
      providerLiveProtoPreference.get(provider.id)
    );
    const recordSuccess = (manifest) => {
      if (!isTestEnv) {
        channelHealthMonitor.recordPlaybackFeedback(feedbackTrackUrl, {
          startupMs: Math.max(1, Date.now() - startedAt),
          failed: false
        });
      }
      return manifest;
    };
    const applyRejectedCooldown = (account, status) => {
      markAccountCooldown(
        provider.id,
        account,
        status === 407 || status === 429 || status === 509 ? 45e3 : ACCOUNT_COOLDOWN_MS
      );
    };
    const maxAccountsToTry = options?.maxBudgetMs ? 2 : 4;
    const rotatedAccounts = getRotatedAccountOrder(provider).slice(0, maxAccountsToTry);
    for (let attemptIdx = 0; attemptIdx < rotatedAccounts.length; attemptIdx++) {
      const { account, index } = rotatedAccounts[attemptIdx];
      if (Date.now() > resolveDeadline) break;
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
          activeAccountIndexMap.set(provider.id, index);
          recordAccountSuccessMeta(provider.id, account);
          return recordSuccess(warmManifest);
        }
      }
      const accMeta = accountMetaMap.get(buildAccountMetaKey(provider.id, account));
      const accountIsCooling = Boolean(accMeta?.cooldownUntil && accMeta.cooldownUntil > Date.now());
      const m3u8Url = `${cleanOrigin}/live/${u}/${p}/${idEnc}.m3u8`;
      let m3u8AttemptedAndFailed = false;
      if (shouldEnsureCleanDvb && allowDvbTranscode && !isTestEnv) {
        const dvbPath = await ensureLiveDvbCleanHlsSession(tsUrl, "hd", referer).catch(() => null);
        if (dvbPath) {
          const tsManifest = readLiveDvbPlaylistForIptv(dvbPath, originPrefix);
          if (tsManifest) {
            activeAccountIndexMap.set(provider.id, index);
            recordAccountSuccessMeta(provider.id, account);
            providerLiveProtoPreference.set(provider.id, "ts");
            return recordSuccess(tsManifest);
          }
        }
      }
      if (preferredProto === "m3u8" || accountIsCooling) {
        const remainingMs = Math.max(400, resolveDeadline - Date.now());
        const baseTimeout = isTestEnv ? 1800 : accountIsCooling ? 1400 : attemptIdx === 0 ? 2900 : 1700;
        const m3u8Timeout = Math.min(baseTimeout, remainingMs);
        const loaded = await fetchProviderPlaylistText(
          m3u8Url,
          referer,
          m3u8Timeout
        ).catch(() => null);
        if (loaded && loaded.text) {
          if (shouldEnsureCleanDvb && allowDvbTranscode && !isTestEnv && Date.now() <= resolveDeadline - 800) {
            const dvbM3u8Path = await ensureLiveDvbCleanHlsSession(loaded.baseUrl, "hd", referer).catch(
              () => null
            );
            if (dvbM3u8Path) {
              const cleanM3u8Manifest = readLiveDvbPlaylistForIptv(dvbM3u8Path, originPrefix);
              if (cleanM3u8Manifest) {
                activeAccountIndexMap.set(provider.id, index);
                recordAccountSuccessMeta(provider.id, account);
                return recordSuccess(cleanM3u8Manifest);
              }
            }
          }
          activeAccountIndexMap.set(provider.id, index);
          recordAccountSuccessMeta(provider.id, account);
          providerLiveProtoPreference.set(provider.id, "m3u8");
          const isMasterManifest = loaded.text.includes("#EXT-X-STREAM-INF");
          const rewritten = rewriteProviderPlaylist(
            loaded.text,
            loaded.baseUrl,
            referer,
            originPrefix,
            !isTestEnv && !isMasterManifest
          );
          if (isMasterManifest) {
            liveManifestResponseCache.set(cacheKey, rewritten);
          }
          return recordSuccess(rewritten);
        }
        m3u8AttemptedAndFailed = true;
        if (loaded?.rejectedAuth) {
          applyRejectedCooldown(account, loaded.status);
          continue;
        }
      }
      if (allowDvbTranscode && !isTestEnv && Date.now() <= resolveDeadline - 800) {
        const dvbPath = await ensureLiveDvbCleanHlsSession(tsUrl, "hd", referer).catch(() => null);
        if (dvbPath) {
          const tsManifest = readLiveDvbPlaylistForIptv(dvbPath, originPrefix);
          if (tsManifest) {
            activeAccountIndexMap.set(provider.id, index);
            recordAccountSuccessMeta(provider.id, account);
            if (preferredProto === "ts" || m3u8AttemptedAndFailed) {
              providerLiveProtoPreference.set(provider.id, "ts");
            }
            return recordSuccess(tsManifest);
          }
        }
      }
      if ((preferredProto === "ts" || !allowDvbTranscode) && !accountIsCooling && Date.now() <= resolveDeadline) {
        const loaded = await fetchProviderPlaylistText(
          m3u8Url,
          referer,
          isTestEnv ? 2200 : !allowDvbTranscode ? 2400 : 1800
        ).catch(() => null);
        if (loaded && loaded.text) {
          if (shouldEnsureCleanDvb && allowDvbTranscode && !isTestEnv && Date.now() <= resolveDeadline - 800) {
            const dvbM3u8Path = await ensureLiveDvbCleanHlsSession(loaded.baseUrl, "hd", referer).catch(
              () => null
            );
            if (dvbM3u8Path) {
              const cleanM3u8Manifest = readLiveDvbPlaylistForIptv(dvbM3u8Path, originPrefix);
              if (cleanM3u8Manifest) {
                activeAccountIndexMap.set(provider.id, index);
                recordAccountSuccessMeta(provider.id, account);
                return recordSuccess(cleanM3u8Manifest);
              }
            }
          }
          activeAccountIndexMap.set(provider.id, index);
          recordAccountSuccessMeta(provider.id, account);
          providerLiveProtoPreference.set(provider.id, "m3u8");
          const isMasterManifest = loaded.text.includes("#EXT-X-STREAM-INF");
          const rewritten = rewriteProviderPlaylist(
            loaded.text,
            loaded.baseUrl,
            referer,
            originPrefix,
            !isTestEnv && !isMasterManifest
          );
          if (isMasterManifest) {
            liveManifestResponseCache.set(cacheKey, rewritten);
          }
          return recordSuccess(rewritten);
        }
        if (loaded?.rejectedAuth) {
          applyRejectedCooldown(account, loaded.status);
          continue;
        }
      }
    }
    if (!isTestEnv) {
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

// server/services/famelackIptvService.ts
init_logger();
var SYNC_TTL_MS = 45 * 60 * 1e3;

// server/extractors/chineseSports.ts
var CHINESE_FOOTBALL_CHANNELS = [
  {
    id: "cn-cctv5",
    dial: 150,
    name: "CCTV-5 \u4F53\u80B2 (\u4E2D\u6587 HD)",
    shortMark: "CCTV5",
    brandTone: "#DC2626",
    logoUrl: "https://raw.githubusercontent.com/fanmingming/live/main/tv/CCTV5.png",
    network: "\u592E\u89C6\u4F53\u80B2 \xB7 \u4E2D\u6587",
    category: "china_football",
    quality: "1080p \u4E2D\u6587",
    description: "CCTV-5 \u4F53\u80B2\u9891\u9053 \xB7 Emisi\xF3n nativa en chino: UEFA Champions League (\u6B27\u51A0), LaLiga (\u897F\u7532), Premier League (\u82F1\u8D85) y Mundial",
    channels: [
      {
        id: "cn-cctv5-1",
        label: "CCTV-5 HD \xB7 Se\xF1al Principal (\u4E2D\u6587)",
        lang: "ZH",
        quality: "720p/1080p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqbv/cctv5hd.m3u8?auth=test20251009",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "cn-fengyun-football",
    dial: 151,
    name: "CCTV \u98CE\u4E91\u8DB3\u7403 HD (\u6B27\u51A0/\u897F\u7532/\u82F1\u8D85)",
    shortMark: "\u98CE\u4E91\u8DB3\u7403",
    brandTone: "#16A34A",
    logoUrl: "https://raw.githubusercontent.com/fanmingming/live/main/tv/CCTV5.png",
    network: "\u592E\u89C6\u98CE\u4E91 \xB7 \u4E2D\u6587",
    category: "china_football",
    quality: "1080p \u4E2D\u6587",
    description: "Canal tem\xE1tico 24/7 de f\xFAtbol europeo en chino: \u6B27\u51A0 Champions League, \u897F\u7532 LaLiga, \u82F1\u8D85 Premier League y cl\xE1sicos",
    channels: [
      {
        id: "cn-fyzq-1",
        label: "\u98CE\u4E91\u8DB3\u7403 1080p \xB7 Se\xF1al Principal (\u4E2D\u6587)",
        lang: "ZH",
        quality: "1080p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqpub/fyzq.m3u8?auth=testpub",
        resolverType: "tdt_hls"
      },
      {
        id: "cn-fyzq-2",
        label: "\u98CE\u4E91\u8DB3\u7403 1080p \xB7 Respaldo Node 2 (\u4E2D\u6587)",
        lang: "ZH",
        quality: "1080p",
        sourceUrl: "http://63.141.230.178:82/gslb/zbdq5.m3u8?id=fyzq",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "cn-guangdong-sports",
    dial: 152,
    name: "\u5E7F\u4E1C\u4F53\u80B2 HD (\u82F1\u8D85/\u897F\u7532/\u6B27\u51A0 \u7CA4\u8BED/\u4E2D\u6587)",
    shortMark: "\u5E7F\u4E1C\u4F53\u80B2",
    brandTone: "#2563EB",
    logoUrl: "https://raw.githubusercontent.com/fanmingming/live/main/tv/GDTV3.png",
    network: "\u5E7F\u4E1C\u5E7F\u64AD \xB7 \u7CA4/\u4E2D\u6587",
    category: "china_football",
    quality: "720p \u7CA4/\u4E2D\u6587",
    description: "Guangdong Sports en directo: Premier League (\u82F1\u8D85), LaLiga (\u897F\u7532) y Champions League (\u6B27\u51A0) con narraci\xF3n en canton\xE9s/mandar\xEDn",
    channels: [
      {
        id: "cn-gdty-1",
        label: "\u5E7F\u4E1C\u4F53\u80B2 HD \xB7 Se\xF1al Principal (\u7CA4\u8BED/\u4E2D\u6587)",
        lang: "ZH",
        quality: "720p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqpub/gdty.m3u8?auth=testpub",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "cn-btv6-sports",
    dial: 153,
    name: "\u5317\u4EAC\u4F53\u80B2\u4F11\u95F2 BTV-6 HD (\u82F1\u8D85/\u6B27\u51A0/\u897F\u7532)",
    shortMark: "BTV\u4F53\u80B2",
    brandTone: "#9333EA",
    logoUrl: "https://raw.githubusercontent.com/BurningC4/tvg-logo/master/btv1.png",
    network: "\u5317\u4EAC\u5E7F\u64AD \xB7 \u4E2D\u6587",
    category: "china_football",
    quality: "720p \u4E2D\u6587",
    description: "Beijing Sports BTV-6 en directo en chino: Premier League (\u82F1\u8D85), Champions League (\u6B27\u51A0), LaLiga (\u897F\u7532) y Superliga China",
    channels: [
      {
        id: "cn-btv6-1",
        label: "\u5317\u4EAC\u4F53\u80B2 BTV-6 HD \xB7 Se\xF1al Principal (\u4E2D\u6587)",
        lang: "ZH",
        quality: "720p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqpub/btv6.m3u8?auth=testpub",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "cn-cctv5plus",
    dial: 154,
    name: "CCTV-5+ \u4F53\u80B2\u8D5B\u4E8B (\u4E2D\u6587 HD)",
    shortMark: "CCTV5+",
    brandTone: "#B91C1C",
    logoUrl: "https://raw.githubusercontent.com/fanmingming/live/main/tv/CCTV5%2B.png",
    network: "\u592E\u89C6\u4F53\u80B2+ \xB7 \u4E2D\u6587",
    category: "china_football",
    quality: "720p \u4E2D\u6587",
    description: "CCTV-5+ \u4F53\u80B2\u8D5B\u4E8B\u9891\u9053 \xB7 Segunda se\xF1al de la televisi\xF3n estatal china para Champions League (\u6B27\u51A0), \u897F\u7532, \u82F1\u8D85 y torneos internacionales",
    channels: [
      {
        id: "cn-cctv5p-1",
        label: "CCTV-5+ HD \xB7 Se\xF1al Principal (\u4E2D\u6587)",
        lang: "ZH",
        quality: "720p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqbv/cctv5p.m3u8?auth=test20251009",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "cn-tianjin-sports",
    dial: 155,
    name: "\u5929\u6D25\u4F53\u80B2 HD (\u4E2D\u8D85/\u6B27\u51A0/\u82F1\u8D85 \u4E2D\u6587)",
    shortMark: "\u5929\u6D25\u4F53\u80B2",
    brandTone: "#0284C7",
    logoUrl: "https://raw.githubusercontent.com/fanmingming/live/main/tv/tianjin.png",
    network: "\u5929\u6D25\u5E7F\u64AD \xB7 \u4E2D\u6587",
    category: "china_football",
    quality: "720p \u4E2D\u6587",
    description: "Tianjin TV-5 Sports en directo: Champions League (\u6B27\u51A0), Premier League (\u82F1\u8D85), LaLiga (\u897F\u7532) y Superliga China (\u4E2D\u8D85)",
    channels: [
      {
        id: "cn-tjty-1",
        label: "\u5929\u6D25\u4F53\u80B2 HD \xB7 Se\xF1al Principal (\u4E2D\u6587)",
        lang: "ZH",
        quality: "720p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqpub/tjtv5.m3u8?auth=testpub",
        resolverType: "tdt_hls"
      },
      {
        id: "cn-tjty-2",
        label: "\u5929\u6D25\u4F53\u80B2 HD \xB7 Respaldo Node 2 (\u4E2D\u6587)",
        lang: "ZH",
        quality: "720p",
        sourceUrl: "http://63.141.230.178:82/gslb/zbdq5.m3u8?id=tjtv5",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "cn-cctv16",
    dial: 156,
    name: "CCTV-16 \u5965\u6797\u5339\u514B HD (\u4E2D\u6587)",
    shortMark: "CCTV16",
    brandTone: "#E11D48",
    logoUrl: "https://raw.githubusercontent.com/fanmingming/live/main/tv/CCTV16.png",
    network: "\u592E\u89C6\u5965\u6797\u5339\u514B \xB7 \u4E2D\u6587",
    category: "china_football",
    quality: "720p \u4E2D\u6587",
    description: "CCTV-16 \u592E\u89C6\u5965\u6797\u5339\u514B\u9891\u9053 \xB7 Competiciones ol\xEDmpicas, torneos FIFA/UEFA y multideporte 24/7 en chino",
    channels: [
      {
        id: "cn-cctv16-1",
        label: "CCTV-16 HD \xB7 Se\xF1al Principal (\u4E2D\u6587)",
        lang: "ZH",
        quality: "720p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqbv/cctv16hd.m3u8?auth=test20251009",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "cn-cctv-golf",
    dial: 157,
    name: "CCTV \u9AD8\u5C14\u592B\u7F51\u7403 HD (Golf & Tennis)",
    shortMark: "\u9AD8\u5C14\u592B\u7F51\u7403",
    brandTone: "#059669",
    network: "\u592E\u89C6\u4F53\u80B2 \xB7 \u4E2D\u6587",
    category: "china_football",
    quality: "1080p \u4E2D\u6587",
    description: "CCTV \u9AD8\u5C14\u592B\xB7\u7F51\u7403 1080p \xB7 Golf, ATP/WTA Tenis y torneos internacionales en directo",
    channels: [
      {
        id: "cn-gefwq-1",
        label: "CCTV \u9AD8\u5C14\u592B\u7F51\u7403 1080p (\u4E2D\u6587)",
        lang: "ZH",
        quality: "1080p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqpub/gefwq.m3u8?auth=testpub",
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "cn-cctv-billiards",
    dial: 158,
    name: "CCTV \u592E\u89C6\u53F0\u7403 HD (Snooker/Billiards)",
    shortMark: "\u592E\u89C6\u53F0\u7403",
    brandTone: "#0D9488",
    network: "\u592E\u89C6\u53F0\u7403 \xB7 \u4E2D\u6587",
    category: "china_football",
    quality: "1080p \u4E2D\u6587",
    description: "CCTV \u592E\u89C6\u53F0\u7403 1080p \xB7 World Snooker Tour, 9-Ball y campeonatos en directo",
    channels: [
      {
        id: "cn-ystq-1",
        label: "CCTV \u592E\u89C6\u53F0\u7403 1080p (\u4E2D\u6587)",
        lang: "ZH",
        quality: "1080p",
        sourceUrl: "http://38.75.136.137:98/gslb/dsdqpub/ystq.m3u8?auth=testpub",
        resolverType: "tdt_hls"
      }
    ]
  }
];

// server/services/chiringuitoLiveService.ts
var MEGA_CHIRINGUITO_TV_URL = "/api/belix/stream/743032.m3u8";
var MEGA_CHIRINGUITO_FAST_URL = "/api/belix/stream/742987.m3u8";
var resolutionCache = new LruTtlCache(12, 45 * 1e3);

// server/data/chiringuitoChannels.ts
var MEGA_LOGO = "https://raw.githubusercontent.com/tv-logo/tv-logos/main/countries/spain/mega-es.png";
var CHIRINGUITO_CHANNELS = [
  {
    id: "chiringuito-inside-live",
    dial: 151,
    name: "Chiringuito Inside \xB7 Directo",
    shortMark: "CHIRINGUITO",
    brandTone: "#E11D48",
    network: "El Chiringuito de Jugones",
    category: "entretenimiento",
    quality: "1080p Live",
    logoUrl: MEGA_LOGO,
    description: "Directo de Chiringuito Inside entre tiempos (Bar\xE7a / Madrid) y tertulia deportiva en vivo",
    channels: [
      {
        id: "chiringuito-inside-yt",
        label: "Chiringuito Inside \xB7 YouTube Live",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "chiringuito://inside",
        resolverType: "youtube"
      },
      {
        id: "chiringuito-live-yt",
        label: "El Chiringuito Directo \xB7 YouTube",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "chiringuito://live",
        resolverType: "youtube"
      },
      {
        id: "chiringuito-mega-hd",
        label: "MEGA TV \xB7 Se\xF1al 1080p HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: MEGA_CHIRINGUITO_TV_URL,
        resolverType: "tdt_hls"
      },
      {
        id: "chiringuito-mega-fast",
        label: "MEGA TV \xB7 Ligera 720p",
        lang: "ES",
        quality: "720p",
        sourceUrl: MEGA_CHIRINGUITO_FAST_URL,
        resolverType: "tdt_hls"
      }
    ]
  },
  {
    id: "chiringuito-jugones-tv",
    dial: 152,
    name: "El Chiringuito de Jugones (TV)",
    shortMark: "MEGA",
    brandTone: "#DC2626",
    network: "Atresmedia \xB7 El Chiringuito",
    category: "entretenimiento",
    quality: "1080p HD",
    logoUrl: MEGA_LOGO,
    description: "Emisi\xF3n directa de El Chiringuito de Jugones (Se\xF1al YouTube Live + Mega TDT)",
    channels: [
      {
        id: "chiringuito-tv-yt",
        label: "YouTube Live \xB7 Oficial",
        lang: "ES",
        quality: "1080p",
        sourceUrl: "chiringuito://live",
        resolverType: "youtube"
      },
      {
        id: "chiringuito-tv-mega",
        label: "MEGA TDT 1080p HD",
        lang: "ES",
        quality: "1080p",
        sourceUrl: MEGA_CHIRINGUITO_TV_URL,
        resolverType: "tdt_hls"
      }
    ]
  }
];

// server/data/tdtChannels.ts
var SPANISH_TDT_CHANNELS = [
  ...TDT_NATIONAL_AND_PAY_CHANNELS,
  ...CHIRINGUITO_CHANNELS,
  ...TDT_BEIN_SPORTS_CHANNELS,
  ...TDT_UK_SPORTS_CHANNELS,
  // ==========================================================================
  // FÚTBOL CHINA NATIVO (中文 · 欧冠 CHAMPIONS / 西甲 LALIGA / 英超 PREMIER LEAGUE)
  // ==========================================================================
  ...CHINESE_FOOTBALL_CHANNELS,
  ...TDT_AMERICAS_SPORTS_CHANNELS,
  ...TDT_THEMATIC_AND_REGIONAL_CHANNELS,
  ...INTERNATIONAL_TV_CHANNELS,
  ...INTERNATIONAL_CRICKET_AND_SPORTS_CHANNELS,
  ...INTERNATIONAL_ELAHMAD_AND_ADRAR_CHANNELS
];

// server/data/catalaMoviesAndChannels.ts
var CATALA_MOVIES_AND_TOTSRUCS_REGISTRY = [
  {
    id: "bola-de-drac-especials",
    titleCat: "Bola de Drac \xB7 Pel\xB7l\xEDcules i Especials",
    originalTitle: "Dragon Ball Movies",
    tmdbId: 39100,
    tmdbType: "movie",
    category: "movies",
    eraTag: "Col\xB7lecci\xF3 Cinema \xB7 Catal\xE0",
    episodeHint: "Pel\xB7l\xEDcules i Especials TV",
    overviewCat: "Col\xB7lecci\xF3 de pel\xB7l\xEDcules cl\xE0ssiques i especials de televisi\xF3 de Bola de Drac i Bola de Drac Z en catal\xE0.",
    seasons: [
      { seasonNumber: 1, name: "Pel\xB7l\xEDcules i Especials", archiveId: "bola-de-drac-especials" }
    ]
  },
  {
    id: "conan-black-iron-submarine",
    titleCat: "Detectiu Conan: Black Iron Submarine",
    originalTitle: "Detective Conan: Black Iron Submarine",
    tmdbId: 1056360,
    tmdbType: "movie",
    category: "movies",
    eraTag: "Cinema en Catal\xE0 \xB7 HD",
    episodeHint: "Pel\xB7l\xEDcula en catal\xE0",
    overviewCat: "En Conan i l'Ai Haibara s'enfronten a l'Organitzaci\xF3 dels Homes de Negre a la instal\xB7laci\xF3 submarina d'Interpol.",
    seasons: [{ seasonNumber: 1, name: "Pel\xB7l\xEDcula Completa", archiveId: "1744246284468" }]
  },
  {
    id: "conan-million-dollar-pentagram",
    titleCat: "Detectiu Conan: The Million-dollar Pentagram",
    originalTitle: "Detective Conan: The Million-dollar Pentagram",
    tmdbId: 1211483,
    tmdbType: "movie",
    category: "movies",
    eraTag: "Estrena en Catal\xE0 \xB7 HD",
    episodeHint: "Pel\xB7l\xEDcula en catal\xE0",
    overviewCat: "En Kaito Kid, en Heiji Hattori i en Conan Edogawa a Hakodate darrere el misteri de les espases japoneses.",
    seasons: [{ seasonNumber: 1, name: "Pel\xB7l\xEDcula Completa", archiveId: "1766885273493_202602" }]
  },
  {
    id: "vull-menjar-me-el-teu-pancrees",
    titleCat: "Vull menjar-me el teu p\xE0ncrees",
    originalTitle: "Kimi no Suizou wo Tabetai",
    tmdbId: 504253,
    tmdbType: "movie",
    category: "movies",
    eraTag: "Cinema Anime \xB7 Catal\xE0",
    episodeHint: "Pel\xB7l\xEDcula completa",
    overviewCat: "Una de les pel\xB7l\xEDcules d\u2019animaci\xF3 japonesa m\xE9s emotives dels \xFAltims anys, \xEDntegra doblada en catal\xE0.",
    seasons: [{ seasonNumber: 1, name: "Pel\xB7l\xEDcula Completa", archiveId: "20200427_20200427_1958" }]
  },
  {
    id: "tomba-de-les-lluernes-cat",
    titleCat: "La tomba de les lluernes (Studio Ghibli)",
    originalTitle: "Hotaru no Haka",
    tmdbId: 12477,
    tmdbType: "movie",
    category: "movies",
    eraTag: "Studio Ghibli \xB7 Catal\xE0",
    episodeHint: "Pel\xB7l\xEDcula completa",
    overviewCat: "L'obra mestra d'Isao Takahata i Studio Ghibli amb doblatge en catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Pel\xB7l\xEDcula Completa",
        archiveId: "LaTumbaDeLasLuciernagasDVDripAC3EspCatJapwwwlokotorrentscom"
      }
    ]
  },
  {
    id: "ghost-in-the-shell-2-cat",
    titleCat: "Ghost in the Shell 2: Innocence",
    originalTitle: "Ghost in the Shell 2: Innocence",
    tmdbId: 12244,
    tmdbType: "movie",
    category: "movies",
    eraTag: "Mamoru Oshii \xB7 Catal\xE0",
    episodeHint: "Pel\xB7l\xEDcula completa",
    overviewCat: "En Batou i en Togusa de la Secci\xF3 9 investigant ginoides rebels en el cl\xE0ssic ciberpunk en catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Pel\xB7l\xEDcula Completa",
        archiveId: "ghost-in-the-shell-2-innocence-cat"
      }
    ]
  },
  {
    id: "alita-angel-combat-cat",
    titleCat: "Alita, \xC0ngel de Combat (OVA 1993)",
    originalTitle: "Gunnm",
    tmdbId: 37933,
    tmdbType: "movie",
    category: "movies",
    eraTag: "3XL \xB7 Cyberpunk Catal\xE0",
    episodeHint: "OVAs completes en catal\xE0",
    overviewCat: "Les OVAs cl\xE0ssiques de 1993 basades en el manga Gunnm amb el doblatge hist\xF2ric en catal\xE0.",
    seasons: [
      { seasonNumber: 1, name: "OVAs en Catal\xE0", archiveId: "alita-angel-de-combat-1993" }
    ]
  },
  {
    id: "dr-slump-pelis-ovas",
    titleCat: "Dr. Slump \xB7 Pel\xB7l\xEDcules i OVAs",
    originalTitle: "Dr. Slump Movies",
    tmdbId: 30723,
    tmdbType: "tv",
    category: "movies",
    eraTag: "TV3 \xB7 Especials Catal\xE0",
    episodeHint: "Col\xB7lecci\xF3 Pel\xB7l\xEDcules",
    overviewCat: "Totes les pel\xB7l\xEDcules i OVAs cl\xE0ssiques del Dr. Slump i l'Arale doblades al catal\xE0.",
    seasons: [{ seasonNumber: 1, name: "Pel\xB7l\xEDcules i OVAs", archiveId: "OVAS-PELIS-DR-SLUMP" }]
  },
  {
    id: "wicked-city-cat",
    titleCat: "La Ciutat Maldita (Wicked City \xB7 1080p)",
    originalTitle: "Youjuu Toshi",
    tmdbId: 20541,
    tmdbType: "movie",
    category: "movies",
    eraTag: "Yoshiaki Kawajiri \xB7 1080p",
    episodeHint: "Blu-ray 1080p Catal\xE0",
    overviewCat: "El cl\xE0ssic fosc de Yoshiaki Kawajiri restaurat en Blu-ray 1080p amb \xE0udio en catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Blu-ray 1080p Catal\xE0",
        archiveId: "wicked-city-1987-blu-ray-1440x-1080-cat"
      }
    ]
  },
  {
    id: "saint-seiya-santuari-cat",
    titleCat: "Saint Seiya: La Llegenda del Santuari",
    originalTitle: "Saint Seiya: Legend of Sanctuary",
    tmdbId: 227707,
    tmdbType: "movie",
    category: "movies",
    eraTag: "Cavallers del Zod\xEDac \xB7 Catal\xE0",
    episodeHint: "Pel\xB7l\xEDcula en catal\xE0",
    overviewCat: "La batalla de les Dotze Cases del Santuari amb en Seiya i els Cavallers de Bronze en catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Pel\xB7l\xEDcula Completa",
        archiveId: "saint-seiya-la-llegenda-del-santuari"
      }
    ]
  },
  // --- COL·LECCIÓ TOTSRUCS / MECANOSCRIT / 3XL / K3 EN CATALÀ ---
  {
    id: "serial-experiments-lain-cat",
    titleCat: "Serial Experiments Lain",
    originalTitle: "Serial Experiments Lain",
    aliases: "lain 3xl ciberpunk totsrucs",
    tmdbId: 1087,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "Canal 3XL \xB7 Obra de Culte",
    episodeHint: "13 cap\xEDtols HD en catal\xE0",
    overviewCat: "La Lain Iwakura endinsant-se al Wired en una de les obres mestres m\xE9s hipn\xF2tiques i llegend\xE0ries emeses al Canal 3XL en catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: "S\xE8rie Completa (1\u201313 HD Catal\xE0)",
        archiveId: "serial-experiments-lain-9-hd-catala-480p-24fps-h-264-128kbit-aac"
      }
    ]
  },
  {
    id: "candy-candy-cat",
    titleCat: "Candy Candy",
    originalTitle: "Candy Candy",
    aliases: "candy tv3 classic totsrucs",
    tmdbId: 9160,
    tmdbType: "tv",
    category: "classics",
    eraTag: "TV3 \xB7 Cl\xE0ssic Complet",
    episodeHint: "115 cap\xEDtols en catal\xE0",
    overviewCat: "La hist\xF2ria cl\xE0ssica i inoblidable de la Candy White amb els 115 cap\xEDtols \xEDntegres doblats en catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: "S\xE8rie Completa (1\u2013115 Catal\xE0)",
        archiveId: "CandyCandyCatalan"
      }
    ]
  },
  {
    id: "reboot-cat",
    titleCat: "ReBoot",
    originalTitle: "ReBoot",
    aliases: "reboot bob enzo mainframe k3 3xl totsrucs",
    tmdbId: 2121,
    tmdbType: "tv",
    category: "classics",
    eraTag: "K3 / 3XL \xB7 Cl\xE0ssic Digital",
    episodeHint: "39 cap\xEDtols en catal\xE0",
    overviewCat: "En Bob, la Dot i l\u2019Enzo defensant el sistema Mainframe dels virus Megabyte i Hexadecimal amb el doblatge m\xEDtic en catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: " Temporades en Catal\xE0 (39 cap.)",
        archiveId: "reboot_202601"
      }
    ]
  },
  {
    id: "dome-beisbol-cat",
    titleCat: "Dome, el petit geni del beisbol",
    originalTitle: "Miracle Giants Dome-kun",
    aliases: "dome beisbol tv3 k3 totsrucs",
    category: "classics",
    eraTag: "TV3 / K3 \xB7 Esports Cl\xE0ssic",
    episodeHint: "S\xE8rie completa en catal\xE0",
    overviewCat: "En Dome\u65B0\u57CE i els seus llan\xE7aments impossibles als Yomiuri Giants amb el doblatge cl\xE0ssic en catal\xE0 de TV3.",
    seasons: [
      {
        seasonNumber: 1,
        name: "S\xE8rie en Catal\xE0",
        archiveId: "dome-el-petit-geni-del-beisbol"
      }
    ]
  },
  {
    id: "os-gran-casa-blava-cat",
    titleCat: "L'\xF3s de la gran casa blava",
    originalTitle: "Bear in the Big Blue House",
    aliases: "os de la gran casa blava totsrucs super3 k3",
    tmdbId: 207,
    tmdbType: "tv",
    category: "classics",
    eraTag: "Club Super3 \xB7 TotsRucs",
    episodeHint: "44 cap\xEDtols en catal\xE0",
    overviewCat: "El cl\xE0ssic m\xE9s estimat del Club Super3 rescatat per TotsRucs amb 44 episodis complets en catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Col\xB7lecci\xF3 TotsRucs (44 cap. Catal\xE0)",
        archiveId: "los-de-la-gran-casa-blava"
      }
    ]
  },
  {
    id: "sagwa-cat",
    titleCat: "Sagwa, la gata siamesa",
    originalTitle: "Sagwa, the Chinese Siamese Cat",
    aliases: "sagwa k3 super3 totsrucs",
    tmdbId: 35104,
    tmdbType: "tv",
    category: "classics",
    eraTag: "K3 / Super3 \xB7 Catal\xE0",
    episodeHint: "17 episodis en catal\xE0",
    overviewCat: "Les aventures cal\xB7ligr\xE0fiques de la gata Sagwa amb l\u2019emissi\xF3 cl\xE0ssica en catal\xE0 de TV3 / K3.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Episodis TV3Rip en Catal\xE0",
        archiveId: "sagwa-la-gata-siamesa-catala"
      }
    ]
  },
  {
    id: "taro-alienigena-cat",
    titleCat: "Taro, l'alien\xEDgena",
    originalTitle: "Uchuuujin Tanaka Tarou",
    aliases: "taro alienigena k3 totsrucs",
    category: "classics",
    eraTag: "K3 \xB7 Humor Esbojarrat",
    episodeHint: "Cap\xEDtols en catal\xE0",
    overviewCat: "Les bogeries surrealistes d\u2019en Taro Tanaka a l\u2019escola prim\xE0ria amb el doblatge en catal\xE0 del K3.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Cap\xEDtols Conservats en Catal\xE0",
        archiveId: "taro-lalienigena-catala"
      }
    ]
  },
  {
    id: "castell-al-cel-ghibli-cat",
    titleCat: "El Castell al Cel (Studio Ghibli \xB7 1080p)",
    originalTitle: "Tenkuu no Shiro Laputa",
    aliases: "laputa castell al cel ghibli miyazaki totsrucs hakyra",
    tmdbId: 10515,
    tmdbType: "movie",
    category: "movies",
    eraTag: "Studio Ghibli \xB7 TotsRucs 1080p",
    episodeHint: "Blu-ray 1080p Catal\xE0",
    overviewCat: "L'aventura llegend\xE0ria d'en Pazu i la Sheeta cap a Laputa dirigida per Hayao Miyazaki, edici\xF3 TotsRucs Blu-ray 1080p en catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Edici\xF3 TotsRucs BD 1080p Catal\xE0",
        archiveId: "sg-01-el-castell-al-cel-1986-bd.-1080p.-cat-esp-jpn.-h-264.8bit.-25-fps-hakyra-t"
      }
    ]
  },
  {
    id: "akira-totsrucs-cat",
    titleCat: "Akira (1988 \xB7 Edici\xF3 TotsRucs 1080p)",
    originalTitle: "Akira",
    aliases: "akira kaneda tetsuo neo tokyo 3xl totsrucs",
    tmdbId: 149,
    tmdbType: "movie",
    category: "movies",
    eraTag: "3XL / TotsRucs \xB7 BDRip 1080p",
    episodeHint: "Pel\xB7l\xEDcula 1080p Catal\xE0",
    overviewCat: "Neo-Tokyo 2019: l\u2019obra mestra ciberpunk de Katsuhiro Otomo en edici\xF3 restaurada BDRip 1080p de TotsRucs amb \xE0udio catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: "BDRip 1080p TotsRucs",
        archiveId: "akira-bdrip-1080p-h-264-ac-3-multiaudio-subs-kyaneros-shippuden-sanin-sondela-89-tots-rucs"
      }
    ]
  },
  {
    id: "tortugues-ninja-1990-cat",
    titleCat: "Les Tortugues Ninja (1990 \xB7 TotsRucs 1080p)",
    originalTitle: "Teenage Mutant Ninja Turtles",
    aliases: "tortugues ninja tmnt totsrucs 1990",
    tmdbId: 1498,
    tmdbType: "movie",
    category: "movies",
    eraTag: "TotsRucs.cat \xB7 BDRip 1080p",
    episodeHint: "Pel\xB7l\xEDcula 1080p en catal\xE0",
    overviewCat: "El cl\xE0ssic de 1990 d\u2019en Leonardo, Raphael, Michelangelo i Donatello en 1080p amb el m\xEDtic doblatge en catal\xE0 (TotsRucs.cat).",
    seasons: [
      {
        seasonNumber: 1,
        name: "Pel\xB7l\xEDcula BDRip 1080p Catal\xE0 (TotsRucs)",
        archiveId: "les-tortugues-ninja-1990-teenage-mutant-ninja-turtles-bdrip-1080p-x-264-ac-3-cat"
      }
    ]
  },
  {
    id: "la-mascara-1994-cat",
    titleCat: "La M\xE0scara (1994 \xB7 Mecanoscrit / TotsRucs)",
    originalTitle: "The Mask",
    aliases: "la mascara jim carrey mecanoscrit totsrucs tv3",
    tmdbId: 854,
    tmdbType: "movie",
    category: "movies",
    eraTag: "TV3 / Mecanoscrit \xB7 720p",
    episodeHint: "Pel\xB7l\xEDcula HD en catal\xE0",
    overviewCat: "Jim Carrey amb l\u2019ic\xF2nic doblatge catal\xE0 de TV3 preservat per Mecanoscrit.cat i TotsRucs en alta definici\xF3.",
    seasons: [
      {
        seasonNumber: 1,
        name: "BRRip 720p Catal\xE0 (Mecanoscrit.cat)",
        archiveId: "la-mascara-1994-brrip-720p-x-264-catala-english-per-hal-9000-mecanoscrit.cat"
      }
    ]
  }
];

// server/data/catalaRegistry.ts
var CATALA_ANIME_REGISTRY = [
  {
    id: "combat-xiaolin",
    titleCat: "Combat Xiaolin (Combat Xaol\xEDn)",
    originalTitle: "Xiaolin Showdown",
    aliases: "combat xaolin combat xiaolin duelo xiaolin xiaolin showdown k3 3xl omi raimundo kimiko clay shen gong wu",
    tmdbId: 679,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "K3 / 3XL \xB7 Arxiu + S\xE8rie",
    episodeHint: "Arxiu Catal\xE0 K3 + 52 cap\xEDtols MP4",
    overviewCat: "L'Omi, en Raimundo, la Kimiko i en Clay entrenant al Temple Xiaolin per protegir els Shen Gong Wu contra en Jack Spicer i la Wuya. Inclou l'arxiu conservat en catal\xE0 del K3 i els 52 cap\xEDtols complets en reproducci\xF3 directa MP4.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Arxiu K3 en Catal\xE0 (Openings i Clips)",
        customEpisodes: [
          {
            id: "xiaolin-cat-op1",
            episodeNumber: 1,
            detectedNumber: 1,
            seasonNumber: 1,
            title: "Opening 1 Oficial en Catal\xE0 (Emissi\xF3 K3 / TV3)",
            overview: "Careta d\u2019entrada original en catal\xE0 emesa pel canal K3 / Super3.",
            still: "https://i.ytimg.com/vi/oRvYwMsGAZQ/hqdefault.jpg",
            runtime: 1,
            youtubeVideoId: "oRvYwMsGAZQ",
            streamUrl: "oRvYwMsGAZQ",
            audioNote: "Doblatge Original Catal\xE0 (K3)",
            sourceType: "youtube"
          },
          {
            id: "xiaolin-cat-intro2",
            episodeNumber: 2,
            detectedNumber: 2,
            seasonNumber: 1,
            title: "Intro Televisi\xF3 de Catalunya \xB7 Combat Xiaolin",
            overview: "Versi\xF3 televisiva conservada de la sintonia en catal\xE0 del canal K3.",
            still: "https://i.ytimg.com/vi/RO7SwnPHKAk/hqdefault.jpg",
            runtime: 1,
            youtubeVideoId: "RO7SwnPHKAk",
            streamUrl: "RO7SwnPHKAk",
            audioNote: "Doblatge Original Catal\xE0 (K3)",
            sourceType: "youtube"
          },
          {
            id: "xiaolin-cat-k3promo",
            episodeNumber: 3,
            detectedNumber: 3,
            seasonNumber: 1,
            title: "Especial K3 Arts Marcials \xB7 Combat Xiaolin & Jackie Chan",
            overview: "Fragment nost\xE0lgic d\u2019emissi\xF3 de les s\xE8ries d\u2019arts marcials en catal\xE0 al K3.",
            still: "https://i.ytimg.com/vi/J9fNCr05ij8/hqdefault.jpg",
            runtime: 2,
            youtubeVideoId: "J9fNCr05ij8",
            streamUrl: "J9fNCr05ij8",
            audioNote: "Arxiu Hist\xF2ric K3 Catal\xE0",
            sourceType: "youtube"
          },
          {
            id: "xiaolin-cat-op-alt",
            episodeNumber: 4,
            detectedNumber: 4,
            seasonNumber: 1,
            title: "Sintonia Cl\xE0ssica \xB7 Combat Xiaolin (Remaster)",
            overview: " Versi\xF3 neta de l\u2019opening de Combat Xiaolin.",
            still: "https://i.ytimg.com/vi/v9URlfv_JDI/hqdefault.jpg",
            runtime: 1,
            youtubeVideoId: "v9URlfv_JDI",
            streamUrl: "v9URlfv_JDI",
            audioNote: "Arxiu Catal\xE0 (K3)",
            sourceType: "youtube"
          }
        ]
      },
      {
        seasonNumber: 2,
        name: "S\xE8rie Completa \xB7 52 Cap\xEDtols (MP4 Directe)",
        archiveId: "Dueloxiaolinlat",
        audioNote: "S\xE8rie Completa MP4 (\xC0udio alternatiu \xB7 Rip K3 nom\xE9s a eMule TotsRucs)"
      }
    ]
  },
  {
    id: "bola-de-drac",
    titleCat: "Bola de Drac",
    originalTitle: "Dragon Ball",
    tmdbId: 12609,
    tmdbType: "tv",
    category: "classics",
    eraTag: "TV3 \xB7 Cl\xE0ssic Complet",
    episodeHint: "153 cap\xEDtols en catal\xE0",
    overviewCat: "Les aventures d'en Son Goku i la Bulma buscant les set Boles de Drac amb el doblatge hist\xF2ric en catal\xE0 de TV3.",
    seasons: [{ seasonNumber: 1, name: "S\xE8rie Completa (1\u2013153)", archiveId: "boladedrac-cat" }]
  },
  {
    id: "bola-de-drac-z",
    titleCat: "Bola de Drac Z",
    originalTitle: "Dragon Ball Z",
    tmdbId: 12971,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "TV3 / 3XL \xB7 HD Catal\xE0",
    episodeHint: "291 cap\xEDtols en catal\xE0",
    overviewCat: "Totes les sagues dels Saiyans, Freezer, C\xE8l\xB7lula i Majin Buu \xEDntegres amb \xE0udio en catal\xE0 i valenci\xE0.",
    seasons: [
      { seasonNumber: 1, name: "Temporada 1 \xB7 Saiyans i Namek", archiveId: "boladedracz-1" },
      { seasonNumber: 2, name: "Temporada 2 \xB7 Freezer i Androides", archiveId: "boladedracz-2" },
      {
        seasonNumber: 3,
        name: "Temporada 3 \xB7 C\xE8l\xB7lula i Majin Buu (1080p)",
        archiveId: "anime-en-valencia-bola-de-drac-z-hd-1080p-multi-214"
      }
    ]
  },
  {
    id: "bola-de-drac-gt",
    titleCat: "Bola de Drac GT",
    originalTitle: "Dragon Ball GT",
    tmdbId: 12697,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "K3 / 3XL \xB7 Catal\xE0",
    episodeHint: "64 cap\xEDtols en catal\xE0",
    overviewCat: "El gran viatge espacial d\u2019en Son Goku, la Pan i en Trunks contra Baby i els Dracs Malignes en catal\xE0.",
    seasons: [{ seasonNumber: 1, name: "S\xE8rie Completa (1\u201364)", archiveId: "bola-de-drac-gt" }]
  },
  {
    id: "bola-de-drac-super-sx3",
    titleCat: "Bola de Drac S\xFAper",
    originalTitle: "Dragon Ball Super",
    tmdbId: 62715,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "SX3 / 3Cat \xB7 Catal\xE0",
    episodeHint: "131 cap\xEDtols en catal\xE0",
    overviewCat: "La nova etapa oficial doblada en catal\xE0 pel SX3 (3Cat): el Torneig del Poder, Beerus, Goku Black i Ultra Instint.",
    seasons: [{ seasonNumber: 1, name: "SX3 Catal\xE0 (Cap\xEDtols Oficials)", ccmaProgramId: "73476" }]
  },
  {
    id: "one-piece-sx3",
    titleCat: "One Piece (Catal\xE0)",
    originalTitle: "One Piece",
    tmdbId: 37854,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "SX3 / K3 \xB7 Catal\xE0",
    episodeHint: "+220 cap\xEDtols en catal\xE0",
    overviewCat: "En Monkey D. Ruffy i la tripulaci\xF3 del Barret de Palla en catal\xE0 (emissi\xF3 oficial SX3 / 3Cat).",
    seasons: [
      { seasonNumber: 1, name: "SX3 Catal\xE0 (Sagues en Emissi\xF3)", ccmaProgramId: "201374971" }
    ]
  },
  {
    id: "dr-slump",
    titleCat: "Dr. Slump",
    originalTitle: "Dr. Slump Arale-chan",
    tmdbId: 30723,
    tmdbType: "tv",
    category: "classics",
    eraTag: "TV3 \xB7 M\xEDtic Catal\xE0",
    episodeHint: "243 cap\xEDtols en catal\xE0",
    overviewCat: "L'Arale Norimaki, en Senbei i tota la Vila del Ping\xFC\xED amb el llegendari doblatge catal\xE0 de TV3.",
    seasons: [
      { seasonNumber: 1, name: "Pack 1 (Cap\xEDtols 1\u201350)", archiveId: "drslump-1" },
      { seasonNumber: 2, name: "Pack 2 (Cap\xEDtols 51\u2013100)", archiveId: "drslump-2" },
      { seasonNumber: 3, name: "Pack 3 (Cap\xEDtols 101\u2013150)", archiveId: "drslump-3" },
      { seasonNumber: 4, name: "Pack 4 (Cap\xEDtols 151\u2013200)", archiveId: "dr-slump-4" },
      { seasonNumber: 5, name: "Pack 5 (Cap\xEDtols 201\u2013243)", archiveId: "drslump-cat-5" }
    ]
  },
  {
    id: "detectiu-conan",
    titleCat: "El Detectiu Conan",
    originalTitle: "Meitantei Conan",
    tmdbId: 30983,
    tmdbType: "tv",
    category: "classics",
    eraTag: "K3 / Super3 / SX3",
    episodeHint: "9 Temporades en catal\xE0",
    overviewCat: "En Shinichi Kudo convertit en Conan Edogawa resolent els casos m\xE9s complexos amb el m\xEDtic doblatge catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Temporada 1",
        archiveId: "episodi-1-el-detectiu-mes-famos-daquest-segle_202607"
      },
      {
        seasonNumber: 2,
        name: "Temporada 2",
        archiveId: "episodi-1-el-segrest-den-conan-edogawa"
      },
      { seasonNumber: 3, name: "Temporada 3", archiveId: "episodi-1-el-cas-del-segrest" },
      {
        seasonNumber: 4,
        name: "Temporada 9",
        archiveId: "episodi-14-el-petit-client-primera-part"
      },
      {
        seasonNumber: 5,
        name: "Temporada 10",
        archiveId: "episodi-1-lobjectiu-es-en-kogoro-mouri"
      },
      {
        seasonNumber: 6,
        name: "Temporada 11 \xB7 Impacte Negre",
        archiveId: "episodis-1-2-3-4-5-impacte-negre-a-labast-dels-bracos-de-la-organitzacio"
      },
      {
        seasonNumber: 7,
        name: "Temporada 12",
        archiveId: "episodi-1-la-gran-operacio-de-1r-b"
      },
      {
        seasonNumber: 8,
        name: "Temporada 13 \xB7 Vermell i Negre",
        archiveId: "episodi-1-el-xoc-entre-el-vermell-i-el-negre-lorigen"
      },
      {
        seasonNumber: 9,
        name: "Temporada 14",
        archiveId: "episodi-1-shinichi-kudo-lassassi-primera-part"
      }
    ]
  },
  {
    id: "sakura-cacadora-cartes",
    titleCat: "Sakura, la ca\xE7adora de cartes",
    originalTitle: "Cardcaptor Sakura",
    tmdbId: 46261,
    tmdbType: "tv",
    category: "classics",
    eraTag: "K3 / SX3 \xB7 S\xE8rie Completa",
    episodeHint: "70 cap\xEDtols en catal\xE0",
    overviewCat: "La Sakura Kinomoto i en Keroberos reunint totes les cartes de Clow amb el doblatge \xEDntegre en catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: "S\xE8rie Completa (1\u201370)",
        archiveId: "sakura-la-cacadora-de-cartes-episodi-1-sakura-i-el-misterios-llibre-magic"
      }
    ]
  },
  {
    id: "guardians-de-la-nit",
    titleCat: "Guardians de la Nit (Kimetsu no Yaiba)",
    originalTitle: "Kimetsu no Yaiba",
    tmdbId: 85937,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "SX3 \xB7 Doblatge Catal\xE0 HD",
    episodeHint: "Temporada 1 en catal\xE0",
    overviewCat: "En Tanjiro Kamado i la Nezuko en la seva lluita contra els dimonis amb doblatge en catal\xE0 d\u2019alta definici\xF3.",
    seasons: [{ seasonNumber: 1, name: "Temporada 1 (Catal\xE0 HD)", archiveId: "episodi-1-crueltat" }]
  },
  {
    id: "death-note-cat",
    titleCat: "Death Note",
    originalTitle: "Death Note",
    tmdbId: 13916,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "Canal 3XL \xB7 Complet",
    episodeHint: "37 cap\xEDtols en catal\xE0",
    overviewCat: "El duel psicol\xF2gic entre en Light Yagami (Kira) i L amb el doblatge oficial en catal\xE0 del m\xEDtic Canal 3XL.",
    seasons: [{ seasonNumber: 1, name: "S\xE8rie Completa (1\u201337)", archiveId: "Death-Note-cat" }]
  },
  {
    id: "evangelion-cat",
    titleCat: "Neon Genesis Evangelion",
    originalTitle: "Shinseiki Evangelion",
    tmdbId: 890,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "3XL \xB7 Obra Mestra",
    episodeHint: "26 cap\xEDtols en catal\xE0",
    overviewCat: "En Shinji Ikari, la Rei Ayanami i l\u2019Asuka pilotant els EVA a T\xF2quio-3 amb el doblatge cl\xE0ssic en catal\xE0.",
    seasons: [{ seasonNumber: 1, name: "S\xE8rie Completa (1\u201326)", archiveId: "ngecat-21" }]
  },
  {
    id: "ranma-cat",
    titleCat: "Ranma \xBD",
    originalTitle: "Ranma \xBD",
    tmdbId: 42501,
    tmdbType: "tv",
    category: "classics",
    eraTag: "TV3 / K3 \xB7 Complet",
    episodeHint: "161 cap\xEDtols en catal\xE0",
    overviewCat: "Arts marcials, humor i les fonts male\xEFdes de Jusenkyo amb en Ranma Saotome i l\u2019Akane Tendo en catal\xE0.",
    seasons: [{ seasonNumber: 1, name: "S\xE8rie Completa (1\u2013161)", archiveId: "ranma161cat" }]
  },
  {
    id: "shin-chan-cat",
    titleCat: "Shin-chan",
    originalTitle: "Crayon Shin-chan",
    tmdbId: 54041,
    tmdbType: "tv",
    category: "classics",
    eraTag: "K3 / 3XL \xB7 Catal\xE0",
    episodeHint: "458 cap\xEDtols en catal\xE0",
    overviewCat: "Les trapelleries d\u2019en Shinnosuke Nohara, la Misae, l\u2019Hiroshi i el Nevado amb el doblatge catal\xE0 m\xE9s estimat.",
    seasons: [
      { seasonNumber: 1, name: "Col\xB7lecci\xF3 Catal\xE0 (458 cap.)", archiveId: "shin-chan-catala-japanese" }
    ]
  },
  {
    id: "inuyasha-cat",
    titleCat: "Musculman (Kinnikuman)",
    originalTitle: "Kinnikuman",
    tmdbId: 44213,
    tmdbType: "tv",
    category: "classics",
    eraTag: "TV3 / 33 \xB7 Cl\xE0ssic",
    episodeHint: "136 cap\xEDtols en catal\xE0",
    overviewCat: "El superheroi m\xE9s esbojarrat del ring i l\u2019all amb arr\xF2s amb el doblatge llegendari en catal\xE0.",
    seasons: [
      { seasonNumber: 1, name: "S\xE8rie Completa (136 cap.)", archiveId: "musculman-audio-catala" }
    ]
  },
  {
    id: "yu-yu-hakusho-cat",
    titleCat: "Yu Yu Hakusho \xB7 Els Defensors del M\xE9s Enll\xE0",
    originalTitle: "Yu Yu Hakusho",
    tmdbId: 30669,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "K3 / 3XL \xB7 Catal\xE0",
    episodeHint: "Sagues completes en catal\xE0",
    overviewCat: "En Yusuke Urameshi, en Kuwabara, en Kurama i en Hiei al Torneig Fosc amb el doblatge m\xEDtic en catal\xE0.",
    seasons: [{ seasonNumber: 1, name: "Episodis en Catal\xE0", archiveId: "yu-yu-hakusho-part-2" }]
  },
  {
    id: "trigun-cat",
    titleCat: "Trigun '98",
    originalTitle: "Trigun",
    tmdbId: 46896,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "3XL \xB7 S\xE8rie Completa",
    episodeHint: "26 cap\xEDtols en catal\xE0",
    overviewCat: "En Vash l\u2019Estampida travessant el desert de Gunsmoke amb l\u2019emblem\xE0tic doblatge en catal\xE0 del 3XL.",
    seasons: [{ seasonNumber: 1, name: "S\xE8rie Completa (1\u201326)", archiveId: "05-el-puny-mortal" }]
  },
  {
    id: "bobobo-cat",
    titleCat: "Bo-Bobo",
    originalTitle: "Bobobo-bo Bo-bobo",
    tmdbId: 34857,
    tmdbType: "tv",
    category: "classics",
    eraTag: "K3 \xB7 Humor Absurd",
    episodeHint: "S\xE8rie en catal\xE0",
    overviewCat: "El combat pels cabells i l\u2019humor m\xE9s surrealista amb un dels doblatges catalans m\xE9s recordats del K3.",
    seasons: [{ seasonNumber: 1, name: "Cap\xEDtols en Catal\xE0", archiveId: "Bo-Bobo-cat" }]
  },
  {
    id: "flcl-cat",
    titleCat: "FLCL (Furi Kuri)",
    originalTitle: "FLCL",
    tmdbId: 21437,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "3XL \xB7 Gainax OVAs",
    episodeHint: "6 OVAs completes en catal\xE0",
    overviewCat: "La Haruko Haruhara, en Naota i la m\xFAsica de The Pillows en l\u2019obra de culte de Gainax doblada al catal\xE0.",
    seasons: [{ seasonNumber: 1, name: "OVAs Completes (1\u20136)", archiveId: "flcl-cat" }]
  },
  {
    id: "conan-noi-del-futur",
    titleCat: "Conan, el noi del futur",
    originalTitle: "Mirai Shonen Conan",
    tmdbId: 2004,
    tmdbType: "tv",
    category: "classics",
    eraTag: "Hayao Miyazaki \xB7 Catal\xE0",
    episodeHint: "26 cap\xEDtols en catal\xE0",
    overviewCat: "La primera gran s\xE8rie dirigida per Hayao Miyazaki, amb en Conan i la Lana en un m\xF3n postapocal\xEDptic en catal\xE0.",
    seasons: [{ seasonNumber: 1, name: "S\xE8rie Completa (1\u201326)", archiveId: "conan-el-noi-del-futur" }]
  },
  {
    id: "capita-harlock-cat",
    titleCat: "El Capit\xE0 Harlock",
    originalTitle: "Uchuu Kaizoku Captain Harlock",
    tmdbId: 20420,
    tmdbType: "tv",
    category: "classics",
    eraTag: "TV3 \xB7 Leiji Matsumoto",
    episodeHint: "S\xE8rie cl\xE0ssica en catal\xE0",
    overviewCat: "El pirata espacial de l\u2019Arc\xE0dia lluitant per la llibertat de la Terra amb el doblatge cl\xE0ssic catal\xE0.",
    seasons: [{ seasonNumber: 1, name: "S\xE8rie en Catal\xE0", archiveId: "el-capita-harlock-cat" }]
  },
  {
    id: "lamu-urusei-yatsura",
    titleCat: "Lamu (Urusei Yatsura)",
    originalTitle: "Urusei Yatsura",
    tmdbId: 34005,
    tmdbType: "tv",
    category: "classics",
    eraTag: "TV3 / 33 \xB7 Rumiko Takahashi",
    episodeHint: "Cap\xEDtols en catal\xE0",
    overviewCat: "L'extraterrestre Lamu i el malaurat Ataru Moroboshi en la com\xE8dia cl\xE0ssica de Rumiko Takahashi en catal\xE0.",
    seasons: [{ seasonNumber: 1, name: "Episodis en Catal\xE0", archiveId: "urusei-yatsura-lamu" }]
  },
  {
    id: "corrector-yui-cat",
    titleCat: "Corrector Yui",
    originalTitle: "Corrector Yui",
    tmdbId: 44903,
    tmdbType: "tv",
    category: "classics",
    eraTag: "K3 \xB7 S\xE8rie Completa",
    episodeHint: "2 Temporades en catal\xE0",
    overviewCat: "La Yui Kasuga viatjant per la xarxa ComNet per protegir el m\xF3n digital amb el doblatge del K3.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Box 1 (Temporada 1)",
        archiveId: "corrector-yui-16-box-1-dvd-4-01-c-cat-jap-by-el-millor-anime"
      },
      {
        seasonNumber: 2,
        name: "Box 2 (Temporada 2)",
        archiveId: "corrector-yui-33-box-2-dvd-2-02-c-cat-jap-by-el-millor-anime"
      }
    ]
  },
  {
    id: "magica-doremi-cat",
    titleCat: "La M\xE0gica DoReMi (+ Naisho i Pel\xB7l\xEDcula)",
    originalTitle: "Ojamajo Doremi",
    aliases: "doremi naisho totsrucs buscant la magica doremi",
    tmdbId: 42705,
    tmdbType: "tv",
    category: "classics",
    eraTag: "K3 / TotsRucs \xB7 1080p",
    episodeHint: "S\xE8rie + 13 OVAs + Pel\xB7l\xEDcula",
    overviewCat: "La Doremi, la Hazuki i l\u2019Aiko convertides en aprenentes de bruixa en catal\xE0, incloent les 13 OVAs de Naisho i la pel\xB7l\xEDcula de TotsRucs.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Edici\xF3 1080p Catal\xE0",
        archiveId: "buscant-la-magica-doremi-bdmv-1080p-cat-jap-by-el-millor-anime"
      },
      {
        seasonNumber: 2,
        name: "DoReMi Naisho \xB7 13 OVAs en Catal\xE0",
        archiveId: "doreminaisho.cat"
      },
      {
        seasonNumber: 3,
        name: "Pel\xB7l\xEDcula \xB7 Buscant la M\xE0gica DoReMi (TotsRucs)",
        archiveId: "buscando-a-la-magica-doremi-adria-tots-rucs_202609"
      }
    ]
  },
  {
    id: "fushigi-yuugi-cat",
    titleCat: "Fushigi Yuugi \xB7 El Joc Misteri\xF3s",
    originalTitle: "Fushigi Yuugi",
    tmdbId: 31687,
    tmdbType: "tv",
    category: "classics",
    eraTag: "3XL / K3 \xB7 2 Temporades",
    episodeHint: "52 cap\xEDtols en catal\xE0",
    overviewCat: "La Miaka i la Yui transportades a l\u2019interior del llibre dels Quatre D\xE9us amb doblatge \xEDntegre en catal\xE0.",
    seasons: [
      {
        seasonNumber: 1,
        name: "Temporada 1 (Catal\xE0)",
        archiveId: "fushigi-yuugi-o-el-joc-misterios-01-dvd-raw-480cat-jap-by-taketokun-el-millor-anime"
      },
      {
        seasonNumber: 2,
        name: "Temporada 2 (Catal\xE0)",
        archiveId: "fushigi-yuugi-o-el-joc-misterios-02-dvd-raw-480cat-jap-by-taketokun-el-millor-anime"
      }
    ]
  },
  {
    id: "cinturo-negre-yawara",
    titleCat: "Cintur\xF3 Negre (Yawara!)",
    originalTitle: "Yawara! A Fashionable Judo Girl",
    tmdbId: 42992,
    tmdbType: "tv",
    category: "classics",
    eraTag: "TV3 / Canal 9 \xB7 Judo",
    episodeHint: "117 cap\xEDtols",
    overviewCat: "L'obra de Naoki Urasawa sobre el talent prodigi\xF3s de la jove judoka Yawara Inokuma.",
    seasons: [
      {
        seasonNumber: 1,
        name: "S\xE8rie Completa (117 cap.)",
        archiveId: "cinturo-negre-ginger-yawara-117-val-dvd-vhs-by-angelus-oriol-per-a-ficcioenvalencia"
      }
    ]
  },
  {
    id: "street-fighter-2-v",
    titleCat: "Street Fighter II V",
    originalTitle: "Street Fighter II V",
    tmdbId: 19611,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "3XL \xB7 S\xE8rie Completa",
    episodeHint: "29 cap\xEDtols en catal\xE0",
    overviewCat: "En Ryu i en Ken recorrent el m\xF3n per perfeccionar el seu estil de lluita contra Shadaloo i M. Bison en catal\xE0.",
    seasons: [
      { seasonNumber: 1, name: "S\xE8rie Completa", archiveId: "street-fighter-2-audio-catala" }
    ]
  },
  {
    id: "haikyu-sx3",
    titleCat: "Haikyu!! (Catal\xE0)",
    originalTitle: "Haikyu!!",
    tmdbId: 60863,
    tmdbType: "tv",
    category: "shonen",
    eraTag: "SX3 \xB7 Voleibol HD",
    episodeHint: "Emissi\xF3 SX3 en catal\xE0",
    overviewCat: "En Shoyo Hinata i en Tobio Kageyama portant l\u2019institut Karasuno al cim del voleibol japon\xE8s en catal\xE0.",
    seasons: [{ seasonNumber: 1, name: "SX3 Catal\xE0 Oficial", ccmaProgramId: "64916" }]
  },
  ...CATALA_MOVIES_AND_TOTSRUCS_REGISTRY
];

// server/services/tmdbService.ts
import https2 from "node:https";
init_env();
init_logger();
var tmdbResponseCache = new LruTtlCache(400, 5 * 60 * 1e3);
var tmdbStaleFallbackCache = new LruTtlCache(400, 24 * 60 * 60 * 1e3);
var tmdbSingleFlight = new SingleFlightRegistry();
var tmdbIpv4KeepAliveAgent = new https2.Agent({
  keepAlive: true,
  family: 4,
  maxSockets: 6,
  keepAliveMsecs: 1e4
});

// server/services/catalogDiscoveryService.ts
var collectionsCache = new LruTtlCache(20, 10 * 60 * 1e3);
var discoverCache = new LruTtlCache(120, 5 * 60 * 1e3);
var latestReleasesCache = new LruTtlCache(10, 10 * 60 * 1e3);

// server/services/iptvPlaylistService.ts
init_logger();
var SYNC_INTERVAL_MS = 30 * 60 * 1e3;

// server/routes/sports.ts
init_logger();
init_footballLiveService();
init_liveGoalStreamService();
init_liveScoreFallback();
init_footballGoalPushService();

// server/services/epgService.ts
init_logger();
var madridTimeFormatter = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});

// server/services/providers/asianSportsBroadcasters.ts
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

// server/routes/sportsHelpers/upcomingCalendarHelper.ts
init_footballLiveService();

// server/services/tvScheduleVerifier.ts
init_teamMatchingAndFotmobDay();
var fotmobTvCache = new LruTtlCache(600, 30 * 60 * 1e3);
var cntvDayCache = new LruTtlCache(60, 45 * 60 * 1e3);
var BEIJING_DATE_KEY_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai"
});

// server/routes/sportsHelpers/upcomingCalendarHelper.ts
var extendedCalendarCache = new LruTtlCache(80, 5 * 60 * 1e3);

// server/routes/sports.ts
init_standingsParser();

// server/services/streamSnifferService.ts
init_logger();

// server/services/visualStreamVerifier.ts
init_env();
init_logger();
var FRAME_W = 160;
var FRAME_H = 90;
var SINGLE_FRAME_BYTES = FRAME_W * FRAME_H * 3;
var visualHealthCache = new LruTtlCache(400, 6e4);
var slateWaitingCooldownCache = new LruTtlCache(400, 12e4);

// server/extractors/h264FrameValidator.ts
var FRAME_W2 = 160;
var FRAME_H2 = 90;
var FRAME_BYTES = FRAME_W2 * FRAME_H2 * 3;
var liveFrameHealthCache = new LruTtlCache(350, 9e4);

// server/routes/sports.ts
init_livePushHub();
var championsHubCache = /* @__PURE__ */ new Map();
var cachedSportsSchedule = null;
var cachedFootballBoard = null;
var footballBoardByTzDateCache = /* @__PURE__ */ new Map();
onWarmCatalogUpdated(() => {
  footballBoardByTzDateCache.clear();
  championsHubCache.clear();
  cachedFootballBoard = null;
  cachedSportsSchedule = null;
});

// server/services/channelRingBuffer.ts
var MAX_SEGMENTS_PER_CHANNEL = 8;
var MAX_RING_SEGMENT_BYTES = 8 * 1024 * 1024;
var MAX_TOTAL_RING_BYTES = 128 * 1024 * 1024;
var WARM_STALENESS_MS = 28e3;
var ChannelRingBufferRegistry = class {
  channels = /* @__PURE__ */ new Map();
  totalGlobalBytes = 0;
  idrGateTrims = 0;
  ptsRebases = 0;
  warmHits = 0;
  originHotSwaps = 0;
  greenFramesBlockedClient = 0;
  normalizeChannelKey(channelId) {
    return String(channelId || "").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  }
  evictIfOverMemoryBudget(protectedKey) {
    if (this.totalGlobalBytes <= MAX_TOTAL_RING_BYTES) return;
    const entries = Array.from(this.channels.values()).filter((c) => c.channelId !== protectedKey).sort((a, b) => a.lastAccessAt - b.lastAccessAt);
    const targetBytes = Math.floor(MAX_TOTAL_RING_BYTES * 0.8);
    for (const ch of entries) {
      if (this.totalGlobalBytes <= targetBytes) break;
      this.totalGlobalBytes = Math.max(0, this.totalGlobalBytes - ch.totalBytes);
      this.channels.delete(ch.channelId);
    }
  }
  getOrCreateChannel(channelId, canonicalSlug) {
    const key = this.normalizeChannelKey(channelId);
    let ch = this.channels.get(key);
    if (!ch) {
      ch = {
        channelId: key,
        canonicalSlug: canonicalSlug || key,
        nextSeq: 1,
        lastAccessAt: Date.now(),
        lastIngestAt: 0,
        currentOriginKey: "",
        segments: [],
        totalBytes: 0,
        ptsRebaser: new MonotonicPtsRebaser()
      };
      this.channels.set(key, ch);
    }
    if (canonicalSlug) ch.canonicalSlug = canonicalSlug;
    return ch;
  }
  notifyOriginHotSwap(channelId, newOriginKey) {
    const key = this.normalizeChannelKey(channelId);
    const ch = this.channels.get(key);
    if (!ch) return;
    if (ch.currentOriginKey && ch.currentOriginKey !== newOriginKey) {
      ch.ptsRebaser.onOriginDiscontinuity();
      this.originHotSwaps += 1;
    }
    ch.currentOriginKey = newOriginKey;
  }
  /**
   * Pushes an MPEG-TS segment into the channel's RAM Ring Buffer.
   * Automatically enforces IDR-Gate (pat/pmt + leading orphan strip) and monotonic 33-bit PTS rebasing.
   */
  pushSegment(channelId, rawBuf, meta) {
    if (!rawBuf || rawBuf.length < 376 || rawBuf.length > MAX_RING_SEGMENT_BYTES) {
      return null;
    }
    const ch = this.getOrCreateChannel(channelId, meta.canonicalSlug);
    const originChanged = Boolean(ch.currentOriginKey) && ch.currentOriginKey !== meta.originKey;
    const discontinuity = Boolean(meta.forceDiscontinuity || originChanged);
    if (originChanged) {
      ch.ptsRebaser.onOriginDiscontinuity();
      this.originHotSwaps += 1;
    }
    ch.currentOriginKey = meta.originKey;
    const idrRes = applyIdrGateToTsBuffer(rawBuf, { stripLeadingOrphans: true });
    if (!idrRes.inspection.validTs) {
      return null;
    }
    if (idrRes.didTrimOrphans) {
      this.idrGateTrims += 1;
    }
    if (meta.sourceUrlForFingerprint && idrRes.inspection.hasVideo) {
      codecFingerprintStore.set(meta.sourceUrlForFingerprint, {
        videoCodec: idrRes.inspection.videoCodec,
        audioCodec: idrRes.inspection.audioCodec,
        needsAacRemux: idrRes.inspection.needsAacRemux,
        needsVideoNormalize: idrRes.inspection.videoCodec === "mpeg2video",
        mseCompatible: idrRes.inspection.mseCompatible
      });
    }
    const rebasedBuf = ch.ptsRebaser.rebaseTsBuffer(idrRes.gatedBuffer);
    if (discontinuity) {
      this.ptsRebases += 1;
    }
    const inferredDuration = typeof meta.durationSec === "number" && Number.isFinite(meta.durationSec) && meta.durationSec > 0.2 && meta.durationSec <= 15 ? Number(meta.durationSec.toFixed(3)) : idrRes.inspection.durationSec > 0.2 ? idrRes.inspection.durationSec : 2;
    const seg = {
      seq: ch.nextSeq++,
      durationSec: inferredDuration,
      buffer: rebasedBuf,
      hasIdr: idrRes.hadIdr,
      discontinuity,
      originKey: meta.originKey,
      createdAt: Date.now(),
      firstPts: idrRes.inspection.firstPts,
      lastPts: ch.ptsRebaser.getLastOutPts() ?? idrRes.inspection.lastPts
    };
    ch.segments.push(seg);
    ch.totalBytes += seg.buffer.byteLength;
    ch.lastIngestAt = seg.createdAt;
    this.totalGlobalBytes += seg.buffer.byteLength;
    while (ch.segments.length > MAX_SEGMENTS_PER_CHANNEL) {
      const dropped = ch.segments.shift();
      if (dropped) {
        ch.totalBytes = Math.max(0, ch.totalBytes - dropped.buffer.byteLength);
        this.totalGlobalBytes = Math.max(0, this.totalGlobalBytes - dropped.buffer.byteLength);
      }
    }
    this.evictIfOverMemoryBudget(ch.channelId);
    return seg;
  }
  hasWarmBuffer(channelId, maxAgeMs = WARM_STALENESS_MS) {
    const key = this.normalizeChannelKey(channelId);
    const ch = this.channels.get(key);
    if (!ch || ch.segments.length === 0) return false;
    const latest = ch.segments[ch.segments.length - 1];
    if (Date.now() - latest.createdAt > maxAgeMs) return false;
    return ch.segments.some((s) => s.hasIdr);
  }
  /**
   * Generates a valid Live HLS playlist directly from RAM in <1ms.
   * Ensures the exposed window always starts on an IDR-keyframed segment so new joiners never decode green P-frames.
   */
  getPlaylistM3u8(channelId, opts) {
    const key = this.normalizeChannelKey(channelId);
    const ch = this.channels.get(key);
    if (!ch || ch.segments.length === 0) return null;
    const latest = ch.segments[ch.segments.length - 1];
    if (Date.now() - latest.createdAt > WARM_STALENESS_MS * 2) {
      return null;
    }
    ch.lastAccessAt = Date.now();
    this.warmHits += 1;
    const windowSize = Math.max(2, Math.min(opts?.windowSize ?? 4, ch.segments.length));
    let sliceStart = Math.max(0, ch.segments.length - windowSize);
    if (!ch.segments[sliceStart]?.hasIdr) {
      let idrIdx = -1;
      for (let i = sliceStart - 1; i >= 0; i--) {
        if (ch.segments[i].hasIdr) {
          idrIdx = i;
          break;
        }
      }
      if (idrIdx < 0) {
        for (let i = sliceStart + 1; i < ch.segments.length; i++) {
          if (ch.segments[i].hasIdr) {
            idrIdx = i;
            break;
          }
        }
      }
      if (idrIdx >= 0) {
        sliceStart = idrIdx;
      }
    }
    const windowSegs = ch.segments.slice(sliceStart);
    if (windowSegs.length === 0) return null;
    const maxDur = Math.max(
      2,
      Math.ceil(windowSegs.reduce((mx, s) => Math.max(mx, s.durationSec), 2))
    );
    const originPrefix = String(opts?.publicOrigin || "").replace(/\/+$/, "");
    const lines = [
      "#EXTM3U",
      "#EXT-X-VERSION:3",
      "#EXT-X-INDEPENDENT-SEGMENTS",
      `#EXT-X-TARGETDURATION:${maxDur}`,
      `#EXT-X-MEDIA-SEQUENCE:${windowSegs[0].seq}`
    ];
    for (let i = 0; i < windowSegs.length; i++) {
      const seg = windowSegs[i];
      if (i > 0 && seg.discontinuity) {
        lines.push("#EXT-X-DISCONTINUITY");
      }
      lines.push(`#EXTINF:${seg.durationSec.toFixed(3)},`);
      lines.push(`${originPrefix}/api/live/ring/${encodeURIComponent(key)}/${seg.seq}.ts`);
    }
    return `${lines.join("\n")}
`;
  }
  getSegment(channelId, seq) {
    const key = this.normalizeChannelKey(channelId);
    const ch = this.channels.get(key);
    if (!ch) return null;
    ch.lastAccessAt = Date.now();
    const hit = ch.segments.find((s) => s.seq === seq) || null;
    if (hit) this.warmHits += 1;
    return hit;
  }
  getChannelState(channelId) {
    return this.channels.get(this.normalizeChannelKey(channelId)) || null;
  }
  recordClientGreenFrameBlocked() {
    this.greenFramesBlockedClient += 1;
  }
  listWarmChannelIds() {
    const now = Date.now();
    const out = [];
    for (const [key, ch] of this.channels.entries()) {
      const latest = ch.segments[ch.segments.length - 1];
      if (latest && now - latest.createdAt <= WARM_STALENESS_MS) {
        out.push(key);
      }
    }
    return out;
  }
  getMetrics() {
    const now = Date.now();
    let totalSegments = 0;
    let warmChannels = 0;
    for (const ch of this.channels.values()) {
      totalSegments += ch.segments.length;
      const latest = ch.segments[ch.segments.length - 1];
      if (latest && now - latest.createdAt <= WARM_STALENESS_MS) {
        warmChannels += 1;
      }
    }
    return {
      activeChannels: this.channels.size,
      warmChannels,
      totalSegments,
      totalBytes: this.totalGlobalBytes,
      maxBytes: MAX_TOTAL_RING_BYTES,
      idrGateTrims: this.idrGateTrims,
      ptsRebases: this.ptsRebases,
      warmHits: this.warmHits,
      originHotSwaps: this.originHotSwaps,
      greenFramesBlockedClient: this.greenFramesBlockedClient
    };
  }
  clearChannel(channelId) {
    const key = this.normalizeChannelKey(channelId);
    const ch = this.channels.get(key);
    if (!ch) return;
    this.totalGlobalBytes = Math.max(0, this.totalGlobalBytes - ch.totalBytes);
    this.channels.delete(key);
  }
  clearAll() {
    this.channels.clear();
    this.totalGlobalBytes = 0;
    this.idrGateTrims = 0;
    this.ptsRebases = 0;
    this.warmHits = 0;
    this.originHotSwaps = 0;
    this.greenFramesBlockedClient = 0;
  }
};
var channelRingBuffer = new ChannelRingBufferRegistry();

// server/services/canonicalChannelSeal.ts
var WRONG_CHANNEL_QUARANTINE_TTL_MS = 30 * 60 * 1e3;
var wrongChannelQuarantine = new LruTtlCache(
  1e3,
  WRONG_CHANNEL_QUARANTINE_TTL_MS
);
function buildQuarantineKey(canonicalSlug, sourceUrl) {
  const cleanSrc = String(sourceUrl || "").trim().replace(/[?#].*$/, "");
  return `${canonicalSlug.toLowerCase()}::${cleanSrc.toLowerCase()}`;
}
function isSourceQuarantined(canonicalSlug, sourceUrl) {
  const cleanSrc = String(sourceUrl || "").trim();
  if (!cleanSrc) return false;
  const key = buildQuarantineKey(canonicalSlug, cleanSrc);
  const entry = wrongChannelQuarantine.get(key);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    wrongChannelQuarantine.delete(key);
    return false;
  }
  return true;
}
function getWrongChannelQuarantineCount() {
  return wrongChannelQuarantine.size;
}
function enforceStrictChannelSelection(seal, tracks) {
  const accepted = [];
  const rejected = [];
  for (const track of tracks || []) {
    const src = String(
      track.resolvedStreamUrl || track.sourceUrl || track.streamUrl || track.url || ""
    ).trim();
    if (src && isSourceQuarantined(seal.canonicalSlug, src)) {
      rejected.push({ track, reason: "wrong_channel_quarantined" });
      continue;
    }
    if (!isTrackMatchingChannelSeal(seal, track)) {
      rejected.push({ track, reason: "canonical_channel_seal_mismatch" });
      continue;
    }
    accepted.push(track);
  }
  return { accepted, rejected };
}

// server/services/channelStreamSupervisor.ts
var channelSupervisors = /* @__PURE__ */ new Map();
var inFlightChannelWarm = /* @__PURE__ */ new Map();
var recentIngestedSegUrls = new LruTtlCache(600, 3e4);
function getGranularOriginCircuitKey(sourceUrl, accountIndex = 0) {
  const clean = String(sourceUrl || "").trim();
  const xtMatch = clean.match(
    /\/api\/providers\/(?:live|vod|series-stream)\/([^/?#]+)\/([^/?#]+)/i
  );
  if (xtMatch && xtMatch[1] && xtMatch[2]) {
    return `xtream:${decodeURIComponent(xtMatch[1]).toLowerCase()}:acct${accountIndex}:stream:${decodeURIComponent(xtMatch[2])}`;
  }
  try {
    const parsed = new URL(clean);
    const xtRawMatch = parsed.pathname.match(/^\/live\/([^/]+)\/[^/]+\/([^/]+)/i);
    if (xtRawMatch) {
      return `origin:${parsed.host.toLowerCase()}:acct${accountIndex}:stream:${xtRawMatch[2].replace(/\.\w+$/, "")}`;
    }
    const tailParts = parsed.pathname.split("/").filter(Boolean).slice(-2).join("/");
    return `origin:${parsed.host.toLowerCase()}:${tailParts || "root"}`;
  } catch {
    return `origin:${clean.slice(0, 64).toLowerCase()}`;
  }
}
function normalizeSupervisorId(channelId) {
  return String(channelId || "").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
}
function registerSupervisedChannel(input) {
  const key = normalizeSupervisorId(input.channelId || input.channelName);
  const seal = createCanonicalChannelSeal({
    channelId: input.channelId,
    channelName: input.channelName,
    expectedProgram: input.expectedProgram
  });
  const { accepted } = enforceStrictChannelSelection(seal, input.tracks);
  const origins = accepted.map((tr) => {
    const sourceUrl = String(tr.resolvedStreamUrl || tr.sourceUrl || tr.streamUrl || tr.url || "").trim();
    if (!sourceUrl) return null;
    return {
      originKey: getGranularOriginCircuitKey(sourceUrl),
      sourceUrl,
      referer: input.defaultReferer || "https://www.google.com/",
      track: tr,
      failures: 0
    };
  }).filter((item) => Boolean(item));
  const existing = channelSupervisors.get(key);
  const state2 = {
    channelId: key,
    seal,
    origins,
    activeOriginIndex: existing ? Math.min(existing.activeOriginIndex, Math.max(0, origins.length - 1)) : 0,
    lastIngestAt: existing?.lastIngestAt || 0,
    seenSegmentUrls: existing?.seenSegmentUrls || /* @__PURE__ */ new Set()
  };
  channelSupervisors.set(key, state2);
  return state2;
}
function getSupervisedChannel(channelId) {
  return channelSupervisors.get(normalizeSupervisorId(channelId)) || null;
}
async function resolveMediaPlaylistAndSegments(playlistUrl, referer, depth = 0) {
  if (!playlistUrl || depth > 2) return null;
  await assertSafeProxyUrl(playlistUrl);
  const resp = await streamingFetch(playlistUrl, {
    headers: {
      "User-Agent": getPreferredUpstreamUa(playlistUrl) || CHROME_UA,
      Referer: referer,
      Accept: "*/*"
    },
    timeoutMs: 2200
  }).catch(() => null);
  if (!resp || !resp.ok) {
    void resp?.body?.cancel?.().catch(() => {
    });
    return null;
  }
  const text = await resp.text().catch(() => "");
  const finalUrl = resp.url || playlistUrl;
  if (!text || !text.includes("#EXTM3U") || /nosignal/i.test(text)) {
    return null;
  }
  setWarmRawManifest(playlistUrl, { text, baseUrl: finalUrl, referer });
  if (text.includes("#EXT-X-STREAM-INF")) {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
    if (lines.length === 0) return null;
    const subUrl = new URL(lines[0], finalUrl).href;
    return resolveMediaPlaylistAndSegments(subUrl, referer, depth + 1);
  }
  const rawLines = text.split(/\r?\n/);
  const parsedSegments = [];
  let pendingDuration = 2;
  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF:")) {
      const m = line.match(/^#EXTINF:([0-9.]+)/);
      if (m) {
        const d = Number(m[1]);
        if (Number.isFinite(d) && d > 0.2 && d <= 20) pendingDuration = d;
      }
      continue;
    }
    if (line.startsWith("#")) continue;
    try {
      const absUrl = new URL(line, finalUrl).href;
      parsedSegments.push({ url: absUrl, durationSec: pendingDuration });
      pendingDuration = 2;
    } catch {
    }
  }
  if (parsedSegments.length === 0) return null;
  return {
    mediaPlaylistUrl: finalUrl,
    mediaPlaylistText: text,
    segments: parsedSegments
  };
}
async function warmChannelIntoRingBuffer(input) {
  const key = normalizeSupervisorId(input.channelId);
  if (!key || !input.playlistUrl) return false;
  const existingFlight = inFlightChannelWarm.get(key);
  if (existingFlight) return existingFlight;
  const task = (async () => {
    try {
      const referer = input.referer || "https://www.google.com/";
      const originKey = input.originKey || getGranularOriginCircuitKey(input.playlistUrl);
      if (!providerCircuitRegistry.canAttempt(originKey)) {
        return false;
      }
      const resolved = await resolveMediaPlaylistAndSegments(input.playlistUrl, referer);
      if (!resolved) {
        providerCircuitRegistry.recordFailure(originKey, "manifest_unavailable");
        return false;
      }
      const count = Math.max(1, Math.min(3, input.maxSegmentsToIngest ?? 2));
      const targetSegs = resolved.segments.slice(-count);
      let pushedAny = false;
      for (const segMeta of targetSegs) {
        const dedupeKey = `${key}::${segMeta.url}`;
        if (recentIngestedSegUrls.get(dedupeKey)) {
          pushedAny = true;
          continue;
        }
        const entry = await getOrFetchSharedSegment(segMeta.url, referer, 2800);
        if (!entry || entry.buffer.length < 376) continue;
        setCachedLiveTsSegment(segMeta.url, entry.buffer, entry.contentType);
        const pushed = channelRingBuffer.pushSegment(key, entry.buffer, {
          originKey,
          canonicalSlug: input.canonicalSlug || key,
          durationSec: segMeta.durationSec,
          sourceUrlForFingerprint: segMeta.url
        });
        if (pushed) {
          recentIngestedSegUrls.set(dedupeKey, true, 12e4);
          pushedAny = true;
        }
      }
      const lastSegUrl = targetSegs[targetSegs.length - 1]?.url;
      if (lastSegUrl) {
        const predictedNext = deriveNextPredictedSegmentUrl(lastSegUrl);
        if (predictedNext) {
          void prefetchSegmentToWarmCache(predictedNext, referer).catch(() => {
          });
        }
      }
      if (pushedAny) {
        providerCircuitRegistry.recordSuccess(originKey);
        return true;
      }
      providerCircuitRegistry.recordFailure(originKey, "empty_ts_segment");
      return false;
    } catch {
      return false;
    } finally {
      inFlightChannelWarm.delete(key);
    }
  })();
  inFlightChannelWarm.set(key, task);
  return task;
}

// server/services/preWarmScheduler.ts
var qoeStats = {
  totalStarts: 0,
  sub300msStarts: 0,
  lastTtffMs: 0,
  avgTtffMs: 0,
  clientRecoveries: 0,
  slateQuarantines: 0
};
var activeRefreshDebounce = new LruTtlCache(200, 1500);
function recordStartupLatencySample(ttffMs) {
  if (!Number.isFinite(ttffMs) || ttffMs <= 0 || ttffMs > 6e4) return;
  qoeStats.totalStarts += 1;
  if (ttffMs <= 300) qoeStats.sub300msStarts += 1;
  qoeStats.lastTtffMs = Math.round(ttffMs);
  qoeStats.avgTtffMs = qoeStats.avgTtffMs === 0 ? Math.round(ttffMs) : Math.round(qoeStats.avgTtffMs * 0.8 + ttffMs * 0.2);
}
function unwrapDirectHlsSource(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (s.startsWith("/api/hls-proxy") || s.startsWith("/api/ts-proxy")) {
    try {
      const inner = new URL(s, "http://localhost").searchParams.get("url");
      if (inner) return inner.trim();
    } catch {
    }
  }
  return s;
}
function registerLiveEngineRoutes(app2, deps) {
  app2.options(
    ["/api/live/ring/:channelId/:file", "/api/live/prefetch", "/api/live/qoe-snapshot", "/api/live/qoe-event"],
    (req, res) => {
      applyProxyCorsHeaders(res, getOrCreateRequestId(req), req);
      res.status(204).end();
    }
  );
  app2.get("/api/live/ring/:channelId/index.m3u8", (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId, req);
    const channelId = String(req.params.channelId || "").trim();
    const useAbs = req.query.abs === "1";
    const originPrefix = useAbs ? deps.getPublicOrigin(req) : "";
    const playlist = channelRingBuffer.getPlaylistM3u8(channelId, {
      publicOrigin: originPrefix,
      windowSize: 4
    });
    if (!playlist) {
      res.setHeader("X-Signal-Failover", "1");
      res.status(404).send("Ring buffer cold");
      return;
    }
    if (!activeRefreshDebounce.get(channelId)) {
      activeRefreshDebounce.set(channelId, true, 2500);
      const sup = getSupervisedChannel(channelId);
      const activeOrigin = sup?.origins[sup.activeOriginIndex];
      if (activeOrigin && /^https?:\/\//i.test(unwrapDirectHlsSource(activeOrigin.sourceUrl))) {
        const directUrl = unwrapDirectHlsSource(activeOrigin.sourceUrl);
        setImmediate(() => {
          void warmChannelIntoRingBuffer({
            channelId,
            playlistUrl: directUrl,
            referer: activeOrigin.referer,
            originKey: activeOrigin.originKey,
            canonicalSlug: sup?.seal.canonicalSlug,
            maxSegmentsToIngest: 2
          }).catch(() => {
          });
        });
      }
    }
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("Content-Length", String(Buffer.byteLength(playlist, "utf8")));
    res.status(200).send(playlist);
  });
  app2.head("/api/live/ring/:channelId/index.m3u8", (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId, req);
    const channelId = String(req.params.channelId || "").trim();
    const warm = channelRingBuffer.hasWarmBuffer(channelId);
    res.status(warm ? 200 : 404).end();
  });
  app2.get("/api/live/ring/:channelId/:seqFile", (req, res) => {
    const reqId = getOrCreateRequestId(req);
    applyProxyCorsHeaders(res, reqId, req);
    const channelId = String(req.params.channelId || "").trim();
    const seqMatch = String(req.params.seqFile || "").match(/^(\d+)\.ts$/i);
    if (!seqMatch) {
      res.status(404).end();
      return;
    }
    const seq = Number(seqMatch[1]);
    const seg = channelRingBuffer.getSegment(channelId, seq);
    if (!seg) {
      res.setHeader("X-Signal-Failover", "1");
      res.status(404).end();
      return;
    }
    res.setHeader("Content-Type", "video/mp2t");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "public, max-age=120, immutable");
    res.setHeader("Content-Length", String(seg.buffer.byteLength));
    res.status(200).end(seg.buffer);
  });
  app2.post("/api/live/prefetch", async (req, res) => {
    if (!verifyControlApiCaller(req)) {
      res.status(403).json({ success: false, error: "Unauthorized origin" });
      return;
    }
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const channelId = String(body.channelId || "").trim();
      const channelName = String(body.channelName || channelId || "").trim();
      const rawUrl = String(body.streamUrl || body.sourceUrl || "").trim();
      if (!channelId || !rawUrl) {
        res.status(400).json({ success: false, error: "Missing channelId or streamUrl" });
        return;
      }
      if (channelRingBuffer.hasWarmBuffer(channelId)) {
        res.json({
          success: true,
          warm: true,
          ringPlaylistUrl: `/api/live/ring/${encodeURIComponent(channelRingBuffer.getOrCreateChannel(channelId).channelId)}/index.m3u8`
        });
        return;
      }
      const directUrl = unwrapDirectHlsSource(rawUrl);
      if (!/^https?:\/\//i.test(directUrl)) {
        res.json({ success: true, warm: false });
        return;
      }
      registerSupervisedChannel({
        channelId,
        channelName,
        tracks: [{ id: channelId, label: channelName, sourceUrl: directUrl }]
      });
      const ok = await warmChannelIntoRingBuffer({
        channelId,
        playlistUrl: directUrl,
        referer: resolveKnownUpstreamReferer(directUrl, "https://www.google.com/"),
        maxSegmentsToIngest: 2
      }).catch(() => false);
      res.json({
        success: true,
        warm: ok,
        ...ok ? {
          ringPlaylistUrl: `/api/live/ring/${encodeURIComponent(channelRingBuffer.getOrCreateChannel(channelId).channelId)}/index.m3u8`
        } : {}
      });
    } catch {
      res.json({ success: true, warm: false });
    }
  });
  app2.post("/api/live/qoe-event", (req, res) => {
    if (!verifyControlApiCaller(req)) {
      res.status(403).json({ success: false });
      return;
    }
    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (typeof body.ttffMs === "number") {
      recordStartupLatencySample(body.ttffMs);
    }
    if (body.greenFrameBlocked) {
      channelRingBuffer.recordClientGreenFrameBlocked();
    }
    if (body.stallRecovered) {
      qoeStats.clientRecoveries += 1;
    }
    res.json({ ok: true });
  });
  app2.get("/api/live/qoe-snapshot", (_req, res) => {
    const ringMetrics = channelRingBuffer.getMetrics();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      ring: ringMetrics,
      quarantinedSources: getWrongChannelQuarantineCount(),
      startup: {
        ...qoeStats,
        sub300msRatio: qoeStats.totalStarts > 0 ? Number((qoeStats.sub300msStarts / qoeStats.totalStarts).toFixed(3)) : 1
      },
      ts: Date.now()
    });
  });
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
  registerLiveEngineRoutes(app2, { getPublicOrigin: getPublicOrigin2 });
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
var app = express3();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(
  compression({
    filter: (req, res) => {
      const p = (req.path || "").toLowerCase();
      if (p.endsWith(".ts") || p.endsWith(".m4s") || p.startsWith("/api/ts-proxy") || p.startsWith("/api/dvb-live/") || p.startsWith("/api/live/ring/")) {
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
