// server/turboEdgeServer.ts
import express from "express";

// server/routes/proxies/turboStreamProxy.ts
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Agent, fetch as undiciFetch } from "undici";

// server/services/turboStreamRouting.ts
import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";
function resolveGatewayOrigin() {
  const localBench = process.env.TURBOSTREAM_LOCAL_BENCHMARK_GATEWAY || "";
  if ((process.env.VITEST || process.env.TURBOSTREAM_BENCHMARK_LOCAL === "1") && /^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(localBench)) {
    return localBench;
  }
  return "http://riffan-turbostream:8901";
}
var GATEWAY = resolveGatewayOrigin();
var MEDIA_PATH = /^\/(?:m3u-stream|live|movie|series|video|hls)\//;
var kinds = /* @__PURE__ */ new Set(["live-hls", "vod-hls", "live-ts", "vod-mp4"]);
function safeTurboPath(raw, base = GATEWAY) {
  if (!raw || raw.length > 4096 || /[\u0000-\u0020\\]/.test(raw)) return null;
  try {
    const url = new URL(raw, base);
    if (url.origin !== GATEWAY || url.username || url.password || url.hash || !MEDIA_PATH.test(url.pathname)) {
      return null;
    }
    if (/%(?:2f|5c|00|2e)/i.test(url.pathname)) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}
function parseTurboRoutes(raw) {
  const result = /* @__PURE__ */ new Map();
  if (!raw || raw.length > 1e6) return result;
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list) || list.length > 2e3) return result;
    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;
      const rec = entry;
      const audience = rec.audience;
      const kind = rec.kind;
      const sourceUrl = rec.sourceUrl;
      const gatewayPath = rec.gatewayPath;
      if (audience !== "public-authorized" || typeof kind !== "string" || !kinds.has(kind)) {
        continue;
      }
      if (typeof sourceUrl !== "string" || sourceUrl.length > 4096 || typeof gatewayPath !== "string") {
        continue;
      }
      const source = new URL(sourceUrl);
      if (!["http:", "https:"].includes(source.protocol) || source.username || source.password || source.hash) {
        continue;
      }
      const path3 = safeTurboPath(gatewayPath);
      if (!path3 || path3.startsWith("/hls/")) continue;
      const typedKind = kind;
      const id = createHash("sha256").update(sourceUrl + "\0" + path3 + "\0" + typedKind).digest("hex").slice(0, 32);
      result.set(sourceUrl, {
        id,
        sourceUrl,
        gatewayPath: path3,
        kind: typedKind,
        audience: "public-authorized"
      });
    }
  } catch {
    return /* @__PURE__ */ new Map();
  }
  return result;
}
function isTurboHls(route) {
  return route.kind === "live-hls" || route.kind === "vod-hls";
}
function sealTurboTicket(key, route, path3, now = Date.now(), initial = false) {
  const safe = safeTurboPath(path3);
  if (!safe || key.length !== 32) throw new Error("Invalid gateway ticket");
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const data = Buffer.concat([
    cipher.update(JSON.stringify({ id: route.id, path: safe, exp: now + 8 * 60 * 6e4, initial }), "utf8"),
    cipher.final()
  ]);
  return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString("base64url");
}
function openTurboTicket(key, raw, now = Date.now()) {
  if (key.length !== 32 || raw.length > 8192 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const data = Buffer.from(raw, "base64url");
    if (data.length < 29) return null;
    const cipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
    cipher.setAuthTag(data.subarray(12, 28));
    const parsed = JSON.parse(
      Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString("utf8")
    );
    if (!parsed || typeof parsed !== "object") return null;
    const ticket = parsed;
    return typeof ticket.id === "string" && typeof ticket.path === "string" && typeof ticket.exp === "number" && Number.isFinite(ticket.exp) && ticket.exp > now && ticket.exp <= now + 8 * 60 * 6e4 && (ticket.initial === void 0 || typeof ticket.initial === "boolean") && safeTurboPath(ticket.path) === ticket.path ? { id: ticket.id, path: ticket.path, exp: ticket.exp, initial: ticket.initial } : null;
  } catch {
    return null;
  }
}
function rewriteTurboManifest(text, path3, makeUrl) {
  if (!text.trimStart().startsWith("#EXTM3U") || text.length > 512 * 1024 || !safeTurboPath(path3)) {
    throw new Error("Invalid HLS");
  }
  const base = GATEWAY + path3;
  const rewrite = (value) => {
    if (value.includes("{$")) throw new Error("Unsupported HLS variable");
    const target = safeTurboPath(value, base);
    if (!target) throw new Error("Foreign HLS resource");
    return makeUrl(target);
  };
  return text.split(/\r?\n/).map((line) => {
    if (!line.trim()) return line;
    if (!line.startsWith("#")) return rewrite(line.trim());
    if (/^#EXT-X-(?:SESSION-KEY|CONTENT-STEERING|DEFINE):/i.test(line) || /^#EXT-X-KEY:/i.test(line) && !/(?:^|[:,])METHOD=NONE(?:,|$)/i.test(line)) {
      throw new Error("Unsupported encrypted or dynamic HLS");
    }
    if (/(?:^|[,:])(?:[A-Z-]*URI)=/i.test(line)) {
      const updated = line.replace(
        /(\b(?:[A-Z-]*URI)=)"([^"]+)"/gi,
        (_all, prefix, value) => prefix + '"' + rewrite(value) + '"'
      );
      if (/(?:^|[,:])(?:[A-Z-]*URI)=(?!")/i.test(updated)) {
        throw new Error("Unsupported URI attribute");
      }
      return updated;
    }
    return line;
  }).join("\n");
}
function parseAttr(line, name) {
  const quoted = new RegExp(`(?:^|[:,])${name}="([^"]*)"`, "i").exec(line);
  if (quoted) return quoted[1];
  const bare = new RegExp(`(?:^|[:,])${name}=([^,\\s]+)`, "i").exec(line);
  return bare ? bare[1] : null;
}
function parseTurboMasterPlaylist(text, path3) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines[0] !== "#EXTM3U") {
    return { isMaster: false, variants: [], renditions: [], unsupportedReason: "Invalid HLS" };
  }
  const base = GATEWAY + path3;
  const variants = [];
  const renditions = [];
  let pendingStreamInf = null;
  let sawMasterTag = false;
  for (const line of lines.slice(1)) {
    if (/^#EXT-X-MEDIA:/i.test(line)) {
      sawMasterTag = true;
      const typeRaw = (parseAttr(line, "TYPE") || "").toUpperCase();
      const groupId = parseAttr(line, "GROUP-ID") || "";
      const name = parseAttr(line, "NAME") || "";
      const language = parseAttr(line, "LANGUAGE");
      const uriRaw = parseAttr(line, "URI");
      const isDefault = (parseAttr(line, "DEFAULT") || "").toUpperCase() === "YES";
      if (typeRaw !== "AUDIO" && typeRaw !== "SUBTITLES" && typeRaw !== "VIDEO" && typeRaw !== "CLOSED-CAPTIONS") {
        return { isMaster: true, variants, renditions, unsupportedReason: "Unsupported master layout" };
      }
      let safeRenditionPath = null;
      if (uriRaw) {
        safeRenditionPath = safeTurboPath(uriRaw, base);
        if (!safeRenditionPath || safeRenditionPath === path3) {
          return { isMaster: true, variants, renditions, unsupportedReason: "Foreign HLS resource" };
        }
      }
      renditions.push({
        type: typeRaw,
        groupId,
        name,
        language,
        path: safeRenditionPath,
        isDefault
      });
      continue;
    }
    if (/^#EXT-X-STREAM-INF:/i.test(line)) {
      sawMasterTag = true;
      if (pendingStreamInf !== null) {
        return { isMaster: true, variants, renditions, unsupportedReason: "Invalid HLS" };
      }
      pendingStreamInf = line;
      continue;
    }
    if (/^#EXT-X-(?:I-FRAME-STREAM-INF|IMAGE-STREAM-INF):/i.test(line)) {
      sawMasterTag = true;
      const uriRaw = parseAttr(line, "URI");
      if (uriRaw && !safeTurboPath(uriRaw, base)) {
        return { isMaster: true, variants, renditions, unsupportedReason: "Foreign HLS resource" };
      }
      continue;
    }
    if (!line.startsWith("#")) {
      if (pendingStreamInf === null) {
        if (sawMasterTag) {
          return { isMaster: true, variants, renditions, unsupportedReason: "Invalid HLS" };
        }
        continue;
      }
      const target = safeTurboPath(line, base);
      if (!target || target === path3) {
        return { isMaster: true, variants, renditions, unsupportedReason: "Foreign HLS resource" };
      }
      const bw = Number(parseAttr(pendingStreamInf, "BANDWIDTH") || 0);
      variants.push({
        path: target,
        bandwidth: Number.isFinite(bw) ? bw : 0,
        resolution: parseAttr(pendingStreamInf, "RESOLUTION"),
        codecs: parseAttr(pendingStreamInf, "CODECS"),
        audioGroup: parseAttr(pendingStreamInf, "AUDIO"),
        subtitleGroup: parseAttr(pendingStreamInf, "SUBTITLES")
      });
      pendingStreamInf = null;
    }
  }
  if (pendingStreamInf !== null) {
    return { isMaster: true, variants, renditions, unsupportedReason: "Invalid HLS" };
  }
  if (!sawMasterTag) {
    return { isMaster: false, variants: [], renditions: [] };
  }
  if (variants.length === 0) {
    return { isMaster: true, variants, renditions, unsupportedReason: "Invalid HLS" };
  }
  return { isMaster: true, variants, renditions };
}
function inspectTurboMediaPlaylist(text, path3) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const invalid = {
    valid: false,
    segmentCount: 0,
    isVod: false,
    hasDiscontinuity: false,
    hasInitMap: false,
    initMapPath: null,
    firstSegmentPath: null,
    mediaSequence: 0,
    targetDurationSec: null
  };
  if (lines[0] !== "#EXTM3U") return invalid;
  const base = path3 ? GATEWAY + path3 : null;
  let pending = false;
  let segments = 0;
  let isVod = false;
  let hasDiscontinuity = false;
  let hasInitMap = false;
  let initMapPath = null;
  let firstSegmentPath = null;
  let mediaSequence = 0;
  let targetDurationSec = null;
  for (const line of lines.slice(1)) {
    if (/^#EXT-X-(?:STREAM-INF|I-FRAME-STREAM-INF|MEDIA):/i.test(line)) return invalid;
    if (/^#EXT-X-ENDLIST$/i.test(line) || /^#EXT-X-PLAYLIST-TYPE:\s*VOD$/i.test(line)) {
      isVod = true;
      continue;
    }
    if (/^#EXT-X-DISCONTINUITY(?:-SEQUENCE:|$)/i.test(line)) {
      hasDiscontinuity = true;
      continue;
    }
    if (/^#EXT-X-MEDIA-SEQUENCE:(\d+)$/i.test(line)) {
      mediaSequence = Number.parseInt(line.split(":")[1] || "0", 10) || 0;
      continue;
    }
    if (/^#EXT-X-TARGETDURATION:(\d+(?:\.\d+)?)$/i.test(line)) {
      const td = Number(line.split(":")[1]);
      if (Number.isFinite(td) && td > 0) targetDurationSec = td;
      continue;
    }
    if (/^#EXT-X-MAP:/i.test(line)) {
      const uriRaw = parseAttr(line, "URI");
      if (!uriRaw) return invalid;
      hasInitMap = true;
      if (base && !initMapPath) {
        const resolved = safeTurboPath(uriRaw, base);
        if (!resolved) return invalid;
        initMapPath = resolved;
      }
      continue;
    }
    if (line.startsWith("#EXTINF:")) {
      const match = /^#EXTINF:(\d+(?:\.\d+)?)(?:,.*)?$/.exec(line);
      if (pending || !match || !Number.isFinite(Number(match[1])) || Number(match[1]) <= 0) {
        return invalid;
      }
      pending = true;
    } else if (!line.startsWith("#")) {
      if (!pending) return invalid;
      if (base && !firstSegmentPath) {
        const resolved = safeTurboPath(line, base);
        if (!resolved) return invalid;
        firstSegmentPath = resolved;
      }
      pending = false;
      segments++;
    }
  }
  if (segments <= 0 || pending) return invalid;
  return {
    valid: true,
    segmentCount: segments,
    isVod,
    hasDiscontinuity,
    hasInitMap,
    initMapPath,
    firstSegmentPath,
    mediaSequence,
    targetDurationSec
  };
}
var TURBO_GATEWAY_ORIGIN = GATEWAY;

// server/routes/proxies/proxyUtils.ts
import crypto from "crypto";
import fs from "fs";
import { createRequire } from "module";
var require2 = createRequire(import.meta.url);
function ensureExecutableFile(candidate) {
  const clean = String(candidate || "").trim();
  if (!clean) return null;
  try {
    if (!fs.existsSync(clean)) return null;
    try {
      fs.accessSync(clean, fs.constants.X_OK);
    } catch {
      fs.chmodSync(clean, 493);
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

// server/services/turboRecoveryPolicy.ts
var DECAY_WINDOW_MS = 15 * 6e4;
var BASE_BACKOFF_MS = 3e4;
var MAX_BACKOFF_MS = 5 * 6e4;
var REDIS_SYNC_MIN_REFRESH_MS = 1500;
var TurboRecoveryPolicy = class {
  failures = /* @__PURE__ */ new Map();
  lastRemoteSyncAt = /* @__PURE__ */ new Map();
  syncAdapter;
  onTripCallback;
  onRecoverCallback;
  constructor(options) {
    this.syncAdapter = options?.syncAdapter ?? null;
    this.onTripCallback = options?.onTrip;
    this.onRecoverCallback = options?.onRecover;
  }
  attachSyncAdapter(adapter) {
    this.syncAdapter = adapter;
  }
  isCooling(id, now = Date.now()) {
    const state = this.failures.get(id);
    if (!state) return false;
    if (now - state.lastFailure >= DECAY_WINDOW_MS) {
      this.failures.delete(id);
      return false;
    }
    return state.until > now;
  }
  /**
   * Non-blocking check that also hydrates cross-container cooldown state from Redis
   * (bounded rate per routeId so hot paths never spam Redis).
   */
  async isCoolingDistributed(id, now = Date.now()) {
    if (this.isCooling(id, now)) return true;
    const adapter = this.syncAdapter;
    if (!adapter) return false;
    const lastSync = this.lastRemoteSyncAt.get(id) ?? 0;
    if (now - lastSync < REDIS_SYNC_MIN_REFRESH_MS) return false;
    this.lastRemoteSyncAt.set(id, now);
    try {
      const remote = await adapter.read(id);
      if (remote && Number.isFinite(remote.until) && Number.isFinite(remote.lastFailure) && Number.isFinite(remote.count) && remote.until > now && now - remote.lastFailure < DECAY_WINDOW_MS) {
        this.failures.set(id, {
          count: Math.min(5, Math.max(1, Math.round(remote.count))),
          until: remote.until,
          lastFailure: remote.lastFailure
        });
        return true;
      }
    } catch {
    }
    return false;
  }
  fail(id, now = Date.now()) {
    if (this.isCooling(id, now)) return;
    const prev = this.failures.get(id);
    const count = Math.min(5, (prev?.count || 0) + 1);
    const delay = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (count - 1));
    const nextState = { count, until: now + delay, lastFailure: now };
    this.failures.set(id, nextState);
    this.lastRemoteSyncAt.set(id, now);
    const adapter = this.syncAdapter;
    if (adapter) {
      const ttlSec = Math.max(30, Math.ceil(DECAY_WINDOW_MS / 1e3));
      void adapter.write(id, nextState, ttlSec).then((synced) => this.onTripCallback?.(synced)).catch(() => this.onTripCallback?.(false));
    } else {
      this.onTripCallback?.(false);
    }
  }
  recover(id) {
    const hadState = this.failures.delete(id);
    this.lastRemoteSyncAt.delete(id);
    if (hadState) {
      this.onRecoverCallback?.();
    }
    const adapter = this.syncAdapter;
    if (adapter && hadState) {
      void adapter.clear(id).catch(() => void 0);
    }
  }
  getState(id, now = Date.now()) {
    const state = this.failures.get(id);
    if (!state) return null;
    if (now - state.lastFailure >= DECAY_WINDOW_MS) {
      this.failures.delete(id);
      return null;
    }
    return { ...state };
  }
  coolingCount(now = Date.now()) {
    let count = 0;
    for (const id of this.failures.keys()) {
      if (this.isCooling(id, now)) count++;
    }
    return count;
  }
};
function shouldPenalizeTurboFailure(error, clientClosed) {
  if (clientClosed) return false;
  const message = error instanceof Error ? error.message : "";
  return ![
    "Closed",
    "Gateway capacity",
    "Gateway cooling",
    "Unsupported range",
    "Unsupported manifest request"
  ].includes(message);
}

// server/services/turboCacheEngine.ts
var DEFAULT_MAX_ENTRIES = 256;
var DEFAULT_MAX_BYTES = 16 * 1024 * 1024;
var DEFAULT_MAX_SINGLE_ENTRY_BYTES = 512 * 1024;
var DEFAULT_LIVE_MASTER_TTL_MS = 1800;
var DEFAULT_LIVE_PLAYLIST_TTL_MS = 950;
var DEFAULT_VOD_PLAYLIST_TTL_MS = 3e4;
var DEFAULT_INIT_SEGMENT_TTL_MS = 6e4;
var TurboCacheEngine = class {
  maxEntries;
  maxBytes;
  maxSingleEntryBytes;
  ttlByType;
  entries = /* @__PURE__ */ new Map();
  inFlight = /* @__PURE__ */ new Map();
  bytesUsed = 0;
  hits = 0;
  misses = 0;
  coalescedWaiters = 0;
  evictions = 0;
  rejections = 0;
  constructor(config = {}) {
    this.maxEntries = Math.max(16, config.maxEntries ?? DEFAULT_MAX_ENTRIES);
    this.maxBytes = Math.max(256 * 1024, config.maxBytes ?? DEFAULT_MAX_BYTES);
    this.maxSingleEntryBytes = Math.max(
      32 * 1024,
      Math.min(this.maxBytes, config.maxSingleEntryBytes ?? DEFAULT_MAX_SINGLE_ENTRY_BYTES)
    );
    this.ttlByType = {
      master: Math.max(250, config.liveMasterTtlMs ?? DEFAULT_LIVE_MASTER_TTL_MS),
      "live-playlist": Math.max(200, config.livePlaylistTtlMs ?? DEFAULT_LIVE_PLAYLIST_TTL_MS),
      "vod-playlist": Math.max(1e3, config.vodPlaylistTtlMs ?? DEFAULT_VOD_PLAYLIST_TTL_MS),
      "init-segment": Math.max(1e3, config.initSegmentTtlMs ?? DEFAULT_INIT_SEGMENT_TTL_MS)
    };
  }
  /**
   * Compute adaptive TTL from HLS playlist semantics (target duration, ENDLIST/VOD).
   * Returns 0 if the manifest must never be cached.
   */
  computePlaylistTtlMs(manifestText, isMaster, isVodRoute) {
    const trimmed = manifestText.trimStart();
    if (!trimmed.startsWith("#EXTM3U")) return 0;
    if (Buffer.byteLength(manifestText, "utf8") > this.maxSingleEntryBytes) return 0;
    if (/^#EXT-X-(?:KEY|SESSION-KEY|DEFINE|CONTENT-STEERING):/mi.test(manifestText)) {
      if (!/^#EXT-X-KEY:[^\r\n]*METHOD=NONE\b/mi.test(manifestText)) return 0;
    }
    if (isMaster) {
      return isVodRoute ? this.ttlByType["vod-playlist"] : this.ttlByType.master;
    }
    const isVodPlaylist = isVodRoute || /^#EXT-X-ENDLIST\s*$/m.test(manifestText) || /^#EXT-X-PLAYLIST-TYPE:\s*VOD\s*$/mi.test(manifestText);
    if (isVodPlaylist) {
      return this.ttlByType["vod-playlist"];
    }
    const tdMatch = /^#EXT-X-TARGETDURATION:\s*(\d+(?:\.\d+)?)/m.exec(manifestText);
    if (tdMatch) {
      const tdMs = Number(tdMatch[1]) * 1e3;
      if (Number.isFinite(tdMs) && tdMs > 0) {
        return Math.max(500, Math.min(1400, Math.round(tdMs * 0.25)));
      }
    }
    return this.ttlByType["live-playlist"];
  }
  get(key, now = Date.now()) {
    const entry = this.entries.get(key);
    if (!entry) {
      this.misses++;
      return null;
    }
    if (entry.expiresAt <= now) {
      this.deleteEntry(key, entry);
      this.misses++;
      return null;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    this.hits++;
    return entry;
  }
  /**
   * Peek without incrementing hit/miss counters (used for startup prewarm checks).
   */
  peek(key, now = Date.now()) {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.deleteEntry(key, entry);
      return null;
    }
    return entry;
  }
  set(key, params) {
    const now = params.now ?? Date.now();
    const byteLength = params.body.byteLength;
    const ttlMs = params.ttlMs ?? this.ttlByType[params.resourceType];
    if (byteLength === 0 || byteLength > this.maxSingleEntryBytes || ttlMs <= 0) {
      this.rejections++;
      return false;
    }
    const existing = this.entries.get(key);
    if (existing) {
      this.deleteEntry(key, existing);
    }
    this.evictExpired(now);
    while ((this.entries.size >= this.maxEntries || this.bytesUsed + byteLength > this.maxBytes) && this.entries.size > 0) {
      const oldestKey = this.entries.keys().next().value;
      if (!oldestKey) break;
      const oldest = this.entries.get(oldestKey);
      if (oldest) {
        this.deleteEntry(oldestKey, oldest);
        this.evictions++;
      } else {
        this.entries.delete(oldestKey);
      }
    }
    if (this.bytesUsed + byteLength > this.maxBytes) {
      this.rejections++;
      return false;
    }
    const entry = {
      key,
      resourceType: params.resourceType,
      contentType: params.contentType,
      body: params.body,
      byteLength,
      createdAt: now,
      expiresAt: now + ttlMs
    };
    this.entries.set(key, entry);
    this.bytesUsed += byteLength;
    return true;
  }
  /**
   * Stampede-safe single-flight loader:
   * - Checks L1 cache first.
   * - If another identical shareable request is already in flight, awaits it (without
   *   double-fetching upstream).
   * - Waiter cancellations do not abort the shared leader fetch unless no waiters remain,
   *   and failed fetches are never cached.
   */
  async getOrLoad(key, loader, options = {}) {
    const cached = this.get(key, options.now);
    if (cached) {
      return { entry: cached, cacheState: "hit" };
    }
    const existingPromise = this.inFlight.get(key);
    if (existingPromise) {
      this.coalescedWaiters++;
      const entry2 = await this.awaitWithAbort(existingPromise, options.signal);
      return { entry: entry2, cacheState: "coalesced" };
    }
    const loadPromise = (async () => {
      const loaded = await loader();
      const now = Date.now();
      const ttlMs = loaded.ttlMs ?? this.ttlByType[loaded.resourceType];
      const entry2 = {
        key,
        resourceType: loaded.resourceType,
        contentType: loaded.contentType,
        body: loaded.body,
        byteLength: loaded.body.byteLength,
        createdAt: now,
        expiresAt: now + Math.max(0, ttlMs)
      };
      if (ttlMs > 0) {
        this.set(key, { ...loaded, ttlMs, now });
      }
      return entry2;
    })().finally(() => {
      this.inFlight.delete(key);
    });
    this.inFlight.set(key, loadPromise);
    const entry = await this.awaitWithAbort(loadPromise, options.signal);
    return { entry, cacheState: "miss" };
  }
  invalidatePrefix(prefix) {
    let removed = 0;
    for (const [key, entry] of this.entries.entries()) {
      if (key.startsWith(prefix)) {
        this.deleteEntry(key, entry);
        removed++;
      }
    }
    return removed;
  }
  clear() {
    this.entries.clear();
    this.inFlight.clear();
    this.bytesUsed = 0;
  }
  getStats(now = Date.now()) {
    this.evictExpired(now);
    const totalLookups = this.hits + this.misses;
    return {
      entries: this.entries.size,
      maxEntries: this.maxEntries,
      bytesUsed: this.bytesUsed,
      maxBytes: this.maxBytes,
      hits: this.hits,
      misses: this.misses,
      coalescedWaiters: this.coalescedWaiters,
      evictions: this.evictions,
      rejections: this.rejections,
      hitRatioPct: totalLookups > 0 ? Math.round(this.hits / totalLookups * 1e3) / 10 : 0
    };
  }
  evictExpired(now) {
    for (const [key, entry] of this.entries.entries()) {
      if (entry.expiresAt <= now) {
        this.deleteEntry(key, entry);
      }
    }
  }
  deleteEntry(key, entry) {
    if (this.entries.delete(key)) {
      this.bytesUsed = Math.max(0, this.bytesUsed - entry.byteLength);
    }
  }
  awaitWithAbort(promise, signal) {
    if (!signal) return promise;
    if (signal.aborted) return Promise.reject(new Error("Closed"));
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(new Error("Closed"));
      signal.addEventListener("abort", onAbort, { once: true });
      promise.then(
        (value) => {
          signal.removeEventListener("abort", onAbort);
          resolve(value);
        },
        (err) => {
          signal.removeEventListener("abort", onAbort);
          reject(err);
        }
      );
    });
  }
};

// server/services/turboSegmentValidator.ts
var ISO_BMFF_BOXES = /* @__PURE__ */ new Set([
  "ftyp",
  "styp",
  "moof",
  "moov",
  "sidx",
  "mdat",
  "free",
  "wide",
  "emsg",
  "prft"
]);
var TEXT_ERROR_PREFIXES = [
  "<!doctype",
  "<html",
  "<head",
  "<body",
  "<title",
  "<?xml",
  '{"error',
  '{"status',
  "error ",
  "404 ",
  "403 ",
  "502 ",
  "503 "
];
function looksLikeTextErrorPayload(bytes) {
  if (bytes.byteLength === 0) return true;
  const sampleLen = Math.min(bytes.byteLength, 128);
  const head = Buffer.from(bytes.subarray(0, sampleLen)).toString("utf8").trimStart().toLowerCase();
  if (!head) return false;
  return TEXT_ERROR_PREFIXES.some((prefix) => head.startsWith(prefix));
}
function isValidMpegTsBuffer(bytes) {
  if (bytes.byteLength < 188) return false;
  if (bytes[0] === 71) {
    if (bytes.byteLength < 376) return true;
    if (bytes[188] === 71) return true;
  }
  if (bytes.byteLength >= 192 && bytes[4] === 71) {
    if (bytes.byteLength < 384) return true;
    if (bytes[196] === 71) return true;
  }
  if (bytes.byteLength >= 376) {
    const limit = Math.min(188, bytes.byteLength - 189);
    for (let i = 1; i < limit; i++) {
      if (bytes[i] === 71 && bytes[i + 188] === 71) {
        return true;
      }
    }
  }
  return false;
}
function isValidIsoBmffBuffer(bytes) {
  if (bytes.byteLength < 8) return false;
  const boxType = Buffer.from(bytes.subarray(4, 8)).toString("ascii");
  return ISO_BMFF_BOXES.has(boxType);
}
function isValidWebVttBuffer(bytes) {
  if (bytes.byteLength < 6) return false;
  const head = Buffer.from(bytes.subarray(0, Math.min(bytes.byteLength, 64))).toString("utf8").replace(/^\uFEFF/, "").trimStart();
  return head.startsWith("WEBVTT");
}
function inspectMediaContainerHeader(bytes, options) {
  if (bytes.byteLength === 0) {
    return { valid: false, container: "unknown", reason: "Missing media body" };
  }
  const ct = options.contentType.toLowerCase();
  if (ct.includes("text/vtt") || ct.includes("webvtt")) {
    if (isValidWebVttBuffer(bytes)) {
      return { valid: true, container: "webvtt" };
    }
    return { valid: false, container: "unknown", reason: "Corrupt media segment" };
  }
  if (options.isPartialRange) {
    if (looksLikeTextErrorPayload(bytes)) {
      return { valid: false, container: "unknown", reason: "Non-media gateway response" };
    }
    const container = isValidIsoBmffBuffer(bytes) ? "mp4-bmff" : isValidMpegTsBuffer(bytes) ? "mpeg-ts" : options.expectedKind === "vod-mp4" ? "mp4-bmff" : "unknown";
    return { valid: true, container };
  }
  if (looksLikeTextErrorPayload(bytes)) {
    return { valid: false, container: "unknown", reason: "Non-media gateway response" };
  }
  if (isValidIsoBmffBuffer(bytes)) {
    return { valid: true, container: "mp4-bmff" };
  }
  if (isValidMpegTsBuffer(bytes)) {
    if (options.expectedKind === "vod-mp4") {
      return { valid: false, container: "mpeg-ts", reason: "Not MP4" };
    }
    return { valid: true, container: "mpeg-ts" };
  }
  if (bytes.byteLength >= 2 && bytes[0] === 255 && (bytes[1] & 240) === 240 || bytes.byteLength >= 3 && bytes[0] === 73 && bytes[1] === 68 && bytes[2] === 51) {
    if (options.expectedKind === "vod-mp4") {
      return { valid: false, container: "unknown", reason: "Not MP4" };
    }
    return { valid: true, container: "mpeg-ts" };
  }
  return {
    valid: false,
    container: "unknown",
    reason: options.expectedKind === "vod-mp4" ? "Not MP4" : "Corrupt media segment"
  };
}

// server/services/turboPerformanceMonitor.ts
var BoundedLatencyRing = class {
  buffer;
  capacity;
  cursor = 0;
  count = 0;
  constructor(capacity = 256) {
    this.capacity = Math.max(16, capacity);
    this.buffer = new Array(this.capacity);
  }
  record(ms) {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.buffer[this.cursor] = Math.round(ms * 10) / 10;
    this.cursor = (this.cursor + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }
  snapshot() {
    if (this.count === 0) {
      return { samples: 0, p50Ms: null, p95Ms: null, p99Ms: null, avgMs: null };
    }
    const values = this.buffer.slice(0, this.count).sort((a, b) => a - b);
    const sum = values.reduce((acc, v) => acc + v, 0);
    return {
      samples: values.length,
      p50Ms: percentile(values, 0.5),
      p95Ms: percentile(values, 0.95),
      p99Ms: percentile(values, 0.99),
      avgMs: Math.round(sum / values.length * 10) / 10
    };
  }
  reset() {
    this.cursor = 0;
    this.count = 0;
  }
};
function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[idx];
}
var TurboPerformanceMonitor = class {
  ttfb = new BoundedLatencyRing(256);
  manifest = new BoundedLatencyRing(256);
  segment = new BoundedLatencyRing(256);
  legacyFallback = new BoundedLatencyRing(128);
  manifestsDelivered = 0;
  verifiedMediaSegments = 0;
  verifiedMediaBytes = 0;
  mpegTsSegments = 0;
  mp4BmffSegments = 0;
  webVttSegments = 0;
  prewarmedChildHits = 0;
  turboServed = 0;
  nodeLegacyServed = 0;
  cooldownTrips = 0;
  cooldownRecoveries = 0;
  redisSyncedTrips = 0;
  corruptPayloadsBlocked = 0;
  recordTtfb(ms) {
    this.ttfb.record(ms);
  }
  recordManifestDelivered(ms, prewarmHit = false) {
    this.manifestsDelivered++;
    this.turboServed++;
    this.manifest.record(ms);
    if (prewarmHit) this.prewarmedChildHits++;
  }
  recordVerifiedMediaSegment(ms, bytes, container) {
    this.verifiedMediaSegments++;
    this.turboServed++;
    this.verifiedMediaBytes += Math.max(0, Math.round(bytes));
    this.segment.record(ms);
    if (container === "mpeg-ts") this.mpegTsSegments++;
    else if (container === "mp4-bmff") this.mp4BmffSegments++;
    else if (container === "webvtt") this.webVttSegments++;
  }
  recordNodeLegacyFallback(ms) {
    this.nodeLegacyServed++;
    if (typeof ms === "number") this.legacyFallback.record(ms);
  }
  recordCooldownTrip(redisSynced = false) {
    this.cooldownTrips++;
    if (redisSynced) this.redisSyncedTrips++;
  }
  recordCooldownRecovery() {
    this.cooldownRecoveries++;
  }
  recordCorruptPayloadBlocked() {
    this.corruptPayloadsBlocked++;
  }
  getSnapshot() {
    const totalTransport = this.turboServed + this.nodeLegacyServed;
    const mem = process.memoryUsage();
    return {
      latencies: {
        ttfb: this.ttfb.snapshot(),
        manifest: this.manifest.snapshot(),
        segment: this.segment.snapshot(),
        legacyFallback: this.legacyFallback.snapshot()
      },
      mediaDelivery: {
        manifestsDelivered: this.manifestsDelivered,
        verifiedMediaSegments: this.verifiedMediaSegments,
        verifiedMediaBytes: this.verifiedMediaBytes,
        mpegTsSegments: this.mpegTsSegments,
        mp4BmffSegments: this.mp4BmffSegments,
        webVttSegments: this.webVttSegments,
        prewarmedChildHits: this.prewarmedChildHits
      },
      transportShare: {
        turboServed: this.turboServed,
        nodeLegacyServed: this.nodeLegacyServed,
        rustSharePct: totalTransport > 0 ? Math.round(this.turboServed / totalTransport * 1e3) / 10 : 0
      },
      recovery: {
        cooldownTrips: this.cooldownTrips,
        cooldownRecoveries: this.cooldownRecoveries,
        redisSyncedTrips: this.redisSyncedTrips,
        corruptPayloadsBlocked: this.corruptPayloadsBlocked
      },
      process: {
        rssMb: Math.round(mem.rss / (1024 * 1024) * 10) / 10,
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024) * 10) / 10,
        uptimeSec: Math.round(process.uptime())
      }
    };
  }
  reset() {
    this.ttfb.reset();
    this.manifest.reset();
    this.segment.reset();
    this.legacyFallback.reset();
    this.manifestsDelivered = 0;
    this.verifiedMediaSegments = 0;
    this.verifiedMediaBytes = 0;
    this.mpegTsSegments = 0;
    this.mp4BmffSegments = 0;
    this.webVttSegments = 0;
    this.prewarmedChildHits = 0;
    this.turboServed = 0;
    this.nodeLegacyServed = 0;
    this.cooldownTrips = 0;
    this.cooldownRecoveries = 0;
    this.redisSyncedTrips = 0;
    this.corruptPayloadsBlocked = 0;
  }
};

// server/services/turboTransportRouter.ts
function detectClientDeviceClass(userAgent) {
  const ua = userAgent.toLowerCase();
  if (ua.includes("tizen")) return "tizen";
  if (ua.includes("web0s") || ua.includes("webos") || ua.includes("netcast")) return "webos";
  if (ua.includes("android tv") || ua.includes("aftt") || ua.includes("aftb") || ua.includes("aftm") || ua.includes("afts") || ua.includes("bravia") || ua.includes("shield") || ua.includes("googletv") || ua.includes("smarttv")) {
    return "android-tv";
  }
  if (ua.includes("iphone") || ua.includes("ipad") || ua.includes("ipod")) return "mobile-ios";
  if (ua.includes("android")) return "mobile-android";
  return "web";
}
function detectStreamKind(sourceUrl, format, route) {
  if (route) return route.kind;
  const lower = sourceUrl.toLowerCase();
  if (format === "hls" || /\.m3u8(?:\?|$)/i.test(lower)) {
    return /\/(?:movie|series|vod)\//i.test(lower) ? "vod-hls" : "live-hls";
  }
  if (/\.(?:m4s|cmfv|cmfa)(?:\?|$)/i.test(lower)) return "vod-fmp4";
  if (/\.mp4(?:\?|$)/i.test(lower)) return "vod-mp4";
  if (/\.ts(?:\?|$)/i.test(lower)) return "live-ts";
  return "unknown";
}
var SINGLE_RANGE_RE = /^bytes=(?:\d+-\d*|-\d+)$/i;
var MAX_TRACKED_ROUTE_HEALTH = 512;
var HEALTH_STALE_MS = 10 * 6e4;
var DEGRADED_MIN_SAMPLES = 6;
var DEGRADED_FAILURE_RATIO = 0.75;
var IntelligentStreamingRouter = class {
  routeHealth = /* @__PURE__ */ new Map();
  byDevice = {
    web: { turbo: 0, legacy: 0 },
    "mobile-ios": { turbo: 0, legacy: 0 },
    "mobile-android": { turbo: 0, legacy: 0 },
    "android-tv": { turbo: 0, legacy: 0 },
    tizen: { turbo: 0, legacy: 0 },
    webos: { turbo: 0, legacy: 0 }
  };
  byReason = {
    approved: 0,
    disabled: 0,
    excluded: 0,
    requiresLegacy: 0,
    unapproved: 0,
    formatMismatch: 0,
    cooling: 0,
    capacityBackpressure: 0,
    unsupportedRange: 0,
    degradedRoute: 0
  };
  evaluate(input, now = Date.now()) {
    const deviceClass = detectClientDeviceClass(input.userAgent);
    const detectedKind = detectStreamKind(input.sourceUrl, input.format, input.route);
    const decide = (target, reason) => {
      this.byReason[reason]++;
      if (target === "node-legacy") this.byDevice[deviceClass].legacy++;
      else this.byDevice[deviceClass].turbo++;
      return { target, reason, deviceClass, detectedKind };
    };
    if (input.method !== "GET" || input.excluded) {
      return decide("node-legacy", "excluded");
    }
    if (!input.enabled) {
      return decide("node-legacy", "disabled");
    }
    if (input.requiresLegacy) {
      return decide("node-legacy", "requiresLegacy");
    }
    if (!input.route) {
      return decide("node-legacy", "unapproved");
    }
    if (isTurboHls(input.route) !== (input.format === "hls")) {
      return decide("node-legacy", "formatMismatch");
    }
    if (input.rangeHeader && !SINGLE_RANGE_RE.test(input.rangeHeader)) {
      return decide("node-legacy", "unsupportedRange");
    }
    if (input.isCooling) {
      return decide("node-legacy", "cooling");
    }
    if (!input.edgeEnabled && input.activeInFlight >= input.maxInFlight) {
      return decide("node-legacy", "capacityBackpressure");
    }
    const health = this.getFreshHealth(input.route.id, now);
    if (health) {
      const total = health.recentSuccesses + health.recentFailures;
      if (total >= DEGRADED_MIN_SAMPLES && health.recentFailures / total >= DEGRADED_FAILURE_RATIO) {
        return decide("node-legacy", "degradedRoute");
      }
    }
    return decide(input.edgeEnabled ? "turbo-edge" : "turbo-inline", "approved");
  }
  recordOutcome(routeId, ok, latencyMs, now = Date.now()) {
    const current = this.getFreshHealth(routeId, now);
    if (!current) {
      if (this.routeHealth.size >= MAX_TRACKED_ROUTE_HEALTH) {
        const oldestKey = this.routeHealth.keys().next().value;
        if (oldestKey) this.routeHealth.delete(oldestKey);
      }
      this.routeHealth.set(routeId, {
        ewmaLatencyMs: Math.max(0, latencyMs),
        recentSuccesses: ok ? 1 : 0,
        recentFailures: ok ? 0 : 1,
        lastUpdatedAt: now
      });
      return;
    }
    const alpha = 0.25;
    current.ewmaLatencyMs = Math.round((current.ewmaLatencyMs * (1 - alpha) + Math.max(0, latencyMs) * alpha) * 10) / 10;
    if (current.recentSuccesses + current.recentFailures >= 20) {
      current.recentSuccesses = Math.floor(current.recentSuccesses * 0.6);
      current.recentFailures = Math.floor(current.recentFailures * 0.6);
    }
    if (ok) current.recentSuccesses++;
    else current.recentFailures++;
    current.lastUpdatedAt = now;
  }
  clearRouteHealth(routeId) {
    this.routeHealth.delete(routeId);
  }
  getSnapshot() {
    return {
      trackedRoutes: this.routeHealth.size,
      byReason: { ...this.byReason },
      byDevice: {
        web: { ...this.byDevice.web },
        "mobile-ios": { ...this.byDevice["mobile-ios"] },
        "mobile-android": { ...this.byDevice["mobile-android"] },
        "android-tv": { ...this.byDevice["android-tv"] },
        tizen: { ...this.byDevice.tizen },
        webos: { ...this.byDevice.webos }
      }
    };
  }
  getFreshHealth(routeId, now) {
    const sample = this.routeHealth.get(routeId);
    if (!sample) return null;
    if (now - sample.lastUpdatedAt > HEALTH_STALE_MS) {
      this.routeHealth.delete(routeId);
      return null;
    }
    return sample;
  }
};

// server/db/redisClient.ts
import Redis from "ioredis";

// server/config/env.ts
import dotenv from "dotenv";
import fs2 from "fs";
import path from "path";
import { fileURLToPath } from "url";
if (!process.env.VITEST && process.env.NODE_ENV !== "test") {
  dotenv.config();
}
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
function resolveWorkspaceRootDir() {
  const candidates = [
    process.cwd(),
    path.resolve(__dirname, "../.."),
    path.resolve(__dirname, "..")
  ];
  for (const dir of candidates) {
    try {
      if (fs2.existsSync(path.join(dir, "package.json")) && (fs2.existsSync(path.join(dir, "dist")) || fs2.existsSync(path.join(dir, "public")) || fs2.existsSync(path.join(dir, "server")))) {
        return dir;
      }
    } catch {
    }
  }
  return process.cwd();
}
var ROOT_DIR = resolveWorkspaceRootDir();
function resolvePackageVersion() {
  try {
    const pkgPath = path.join(ROOT_DIR, "package.json");
    if (fs2.existsSync(pkgPath)) {
      const parsed = JSON.parse(fs2.readFileSync(pkgPath, "utf8"));
      const clean = String(parsed.version || "").trim();
      if (clean) return clean;
    }
  } catch {
  }
  return "1.0.0";
}
var PACKAGE_APP_VERSION = resolvePackageVersion();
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
var isProdEnv = process.env.NODE_ENV === "production";
function parsePortFromArgvOrEnv() {
  const portArgIdx = process.argv.indexOf("--port");
  if (portArgIdx !== -1 && process.argv[portArgIdx + 1]) {
    const p = Number(process.argv[portArgIdx + 1]);
    if (Number.isFinite(p) && p > 0) return p;
  }
  if (!isProdEnv) {
    return 3e3;
  }
  const parsedEnvPort = Number(process.env.PORT);
  return Number.isFinite(parsedEnvPort) && parsedEnvPort > 0 ? parsedEnvPort : 3e3;
}
var resolvedPort = parsePortFromArgvOrEnv();
var rawProxyScope = String(process.env.RIFFAN_SPAIN_PROXY_SCOPE || "auto_spanish").trim().toLowerCase();
var resolvedProxyScope = rawProxyScope === "all_streaming" || rawProxyScope === "off" ? rawProxyScope : "auto_spanish";
var isTestEnv = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
var DEFAULT_PUBLIC_DOMAIN = "riffantv.duckdns.org";
var DEFAULT_PUBLIC_BASE_URL = `https://${DEFAULT_PUBLIC_DOMAIN}`;
var resolvedPublicBaseUrl = normalizePublicBaseUrl(
  String(
    process.env.PUBLIC_BASE_URL || (isTestEnv ? "" : DEFAULT_PUBLIC_BASE_URL)
  )
);
var resolvedLegacyAppUrl = normalizePublicBaseUrl(
  String(
    process.env.APP_URL || (isTestEnv ? "" : DEFAULT_PUBLIC_BASE_URL)
  )
);
var resolvedPublicDomain = String(process.env.PUBLIC_APP_DOMAIN || "").trim() || deriveHostFromUrl(resolvedPublicBaseUrl) || DEFAULT_PUBLIC_DOMAIN;
var defaultVapidHost = resolvedPublicDomain ? resolvedPublicDomain.replace(/:\d+$/, "") : "localhost";
var rawDataDir = String(process.env.DATA_DIR || "./data").trim() || "./data";
var resolvedDataDir = path.isAbsolute(rawDataDir) ? path.resolve(rawDataDir) : path.resolve(ROOT_DIR, rawDataDir);
var ENV = {
  port: resolvedPort,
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
  appVersionName: process.env.NAIM_APP_VERSION || PACKAGE_APP_VERSION,
  appVersionCodeMobile: Number(process.env.NAIM_MOBILE_VERSION_CODE) || 100,
  appVersionCodeTv: Number(process.env.NAIM_TV_VERSION_CODE) || 100,
  appVersionCodeMusic: Number(process.env.NAIM_MUSIC_VERSION_CODE) || 100,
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
  streamEgressProxyUrl: String(process.env.STREAM_EGRESS_PROXY_URL || "").trim(),
  streamEgressProxyDomains: Array.from(
    new Set(
      String(process.env.STREAM_EGRESS_PROXY_DOMAINS || "").split(/[,\s]+/).map((d) => d.trim().toLowerCase().replace(/^\*\./, "").replace(/^\./, "")).filter((d) => Boolean(d) && d !== "*" && !d.includes("*"))
    )
  ),
  extraIptvSourcesFile: String(process.env.EXTRA_IPTV_SOURCES_FILE || "").trim(),
  githubToken: String(process.env.GITHUB_TOKEN || "").trim(),
  urbanVpnApiUser: String(process.env.URBAN_VPN_API_USER || "").trim(),
  urbanVpnApiPass: String(process.env.URBAN_VPN_API_PASS || "").trim(),
  vapidPublicKey: String(process.env.VAPID_PUBLIC_KEY || "").trim(),
  vapidPrivateKey: String(process.env.VAPID_PRIVATE_KEY || "").trim(),
  vapidSubject: String(process.env.VAPID_SUBJECT || `mailto:admin@${defaultVapidHost}`).trim(),
  postgresPoolMax: Math.max(4, Math.min(32, Number(process.env.PG_POOL_MAX) || 20)),
  pgSslMode: String(process.env.PGSSLMODE || "disable").trim().toLowerCase() || "disable",
  redisUrl: String(process.env.REDIS_URL || "").trim(),
  redisHost: String(process.env.REDIS_HOST || "").trim(),
  redisPort: Math.max(1, Math.min(65535, Number(process.env.REDIS_PORT) || 6379)),
  redisUser: String(process.env.REDIS_USER || "default").trim() || "default",
  redisPassword: String(process.env.REDIS_PASSWORD || "").trim(),
  redisKeyPrefix: String(process.env.REDIS_KEY_PREFIX || "riffan").trim() || "riffan",
  redisConnectTimeoutMs: Math.max(800, Math.min(15e3, Number(process.env.REDIS_CONNECT_TIMEOUT_MS) || 5e3)),
  redisCommandTimeoutMs: Math.max(500, Math.min(12e3, Number(process.env.REDIS_COMMAND_TIMEOUT_MS) || 4e3)),
  googleClientId: String(process.env.GOOGLE_CLIENT_ID || "").trim(),
  googleClientSecret: String(process.env.GOOGLE_CLIENT_SECRET || "").trim(),
  googleRedirectUri: String(
    process.env.GOOGLE_REDIRECT_URI || (resolvedPublicBaseUrl ? `${resolvedPublicBaseUrl}/api/auth/google/callback` : "")
  ).trim(),
  cineMaxConcurrentRenders: Math.max(1, Math.min(2, Number(process.env.CINE_MAX_CONCURRENT_RENDERS) || 1)),
  dockerSocketPath: String(process.env.DOCKER_SOCKET_PATH || "/var/run/docker.sock").trim() || "/var/run/docker.sock"
};

// server/utils/logger.ts
import pino from "pino";

// server/services/observabilityService.ts
import fs3 from "fs";
import path2 from "path";
import crypto2 from "crypto";
var ALL_COMPONENTS = [
  { id: "stream", label: "Streaming / Proveedores" },
  { id: "hls-proxy", label: "Proxy HLS / TS" },
  { id: "ffmpeg", label: "FFmpeg / DVR" },
  { id: "catalog", label: "Cat\xE1logo VOD / IPTV" },
  { id: "database", label: "PostgreSQL 18" },
  { id: "redis", label: "Redis 8 (Cach\xE9/Locks)" },
  { id: "storage", label: "Disco / Datos (/app/data)" },
  { id: "http", label: "API HTTP / Servidor" },
  { id: "frontend", label: "Cliente / Reproductor" }
];
var MAX_RING_EVENTS = 600;
var RECENT_WINDOW_MS = 15 * 60 * 1e3;
var MAX_APP_LOG_BYTES = 4 * 1024 * 1024;
var MAX_ERR_LOG_BYTES = 2 * 1024 * 1024;
function getLogsDir() {
  const base = path2.resolve(ENV.dataDir);
  const logsDir = path2.resolve(base, "logs");
  if (logsDir !== base && !logsDir.startsWith(base + path2.sep)) {
    throw new Error("Invalid logs dir resolution");
  }
  return logsDir;
}
function extractUrlPassword(rawUrl) {
  if (!rawUrl) return "";
  try {
    return decodeURIComponent(new URL(rawUrl).password || "");
  } catch {
    return "";
  }
}
var extraRuntimeSecretTokens = /* @__PURE__ */ new Set();
function collectRuntimeSecretTokens() {
  const candidates = [
    ENV.jwtSecret,
    ENV.adminPassword,
    ENV.belixXtreamPass,
    ENV.urbanVpnApiPass,
    ENV.spainProxyUrl,
    extractUrlPassword(ENV.spainProxyUrl),
    ENV.streamEgressProxyUrl,
    extractUrlPassword(ENV.streamEgressProxyUrl),
    ENV.githubToken,
    ENV.spotifyClientSecret,
    ENV.vapidPrivateKey,
    ENV.googleClientSecret,
    ENV.redisPassword,
    extractUrlPassword(ENV.redisUrl),
    process.env.DATABASE_URL || "",
    extractUrlPassword(process.env.DATABASE_URL || ""),
    process.env.PGPASSWORD || "",
    process.env.SQL_PASSWORD || "",
    process.env.REDIS_URL || "",
    process.env.REDIS_PASSWORD || "",
    process.env.STREAM_EGRESS_PROXY_URL || "",
    process.env.GITHUB_TOKEN || "",
    process.env.GOOGLE_CLIENT_SECRET || "",
    process.env.GEMINI_API_KEY || "",
    process.env.ADMIN_PASSCODE || "",
    process.env.ADMIN_SESSION_SECRET || "",
    process.env.INTERNAL_METRICS_TOKEN || "",
    process.env.UPSTASH_REDIS_REST_TOKEN || "",
    ...extraRuntimeSecretTokens
  ];
  return Array.from(
    new Set(
      candidates.map((v) => String(v || "").trim()).filter((v) => v.length >= 5)
    )
  );
}
function redactSensitiveText(input) {
  if (typeof input !== "string") return "";
  let out = input.replace(
    /((?:postgres(?:ql)?|rediss?|socks5h?|https?):\/\/[^:@\s/]+:)([^@\s/]+)(@)/gi,
    "$1[REDACTED]$3"
  ).replace(
    /\b((?:DATABASE_URL|PGPASSWORD|SQL_PASSWORD|REDIS_URL|REDIS_PASSWORD|GOOGLE_CLIENT_SECRET|JWT_SECRET|ADMIN_PASSWORD|STREAM_EGRESS_PROXY_URL|RIFFAN_SPAIN_PROXY_URL|GITHUB_TOKEN)\s*=\s*)[^\s,;]+/gi,
    "$1[REDACTED]"
  ).replace(/\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g, "[REDACTED_TOKEN]").replace(
    /([?&](?:pass|password|pwd|access_token|refresh_token|client_secret|token|api_key|apikey|key|secret|jwt|session)=)[^&\s]+/gi,
    "$1[REDACTED]"
  ).replace(
    /(https?:\/\/[^/\s]+\/(?:live|movie|series|timeshift)\/)([^/\s]+)\/([^/\s]+)(\/)/gi,
    "$1[REDACTED]/[REDACTED]$4"
  ).replace(/(Authorization:\s*Bearer\s+)[^\s,;]+/gi, "$1[REDACTED]").replace(/(\bBearer\s+)[A-Za-z0-9._~+/-]{8,}=*/gi, "$1[REDACTED]").replace(/((?:Cookie|Set-Cookie):\s*)[^\r\n]+/gi, "$1[REDACTED]").replace(/\bGOCSPX-[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_SECRET]").replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED_KEY]").replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, "[REDACTED_KEY]").replace(/\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_JWT]").replace(/\b([a-zA-Z0-9._%+-]{2})[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, "$1***@$2");
  for (const secret of collectRuntimeSecretTokens()) {
    if (out.includes(secret)) {
      out = out.split(secret).join("[REDACTED]");
    }
  }
  return out;
}
var SENSITIVE_KEY_PATTERN = /^(?:password|pass|pwd|secret|token|jwt|jwtSecret|adminPassword|accessToken|refreshToken|clientSecret|googleClientSecret|databaseUrl|pgPassword|redisUrl|redisPassword|authorization|cookie|setCookie|apiKey|apikey|pin|pinCode|tvAuthToken|vapidPrivateKey)$/i;
function sanitizeContextValue(value, depth = 0) {
  if (value === null || value === void 0) return value;
  if (typeof value === "string") return redactSensitiveText(value).slice(0, 800);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactSensitiveText(value.message).slice(0, 500)
    };
  }
  if (depth >= 3) return "[truncated]";
  if (Array.isArray(value)) {
    return value.slice(0, 12).map((item) => sanitizeContextValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value).slice(0, 24)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeContextValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(value).slice(0, 200);
}
function sanitizeContextRecord(context) {
  if (!context) return void 0;
  const sanitized = sanitizeContextValue(context, 0);
  if (sanitized && typeof sanitized === "object" && !Array.isArray(sanitized)) {
    const rec = sanitized;
    return Object.keys(rec).length > 0 ? rec : void 0;
  }
  return void 0;
}
var ObservabilityService = class {
  ringBuffer = [];
  subsystems = /* @__PURE__ */ new Map();
  writeQueue = Promise.resolve();
  diskWritesDisabled = false;
  constructor() {
    for (const item of ALL_COMPONENTS) {
      this.subsystems.set(item.id, {
        component: item.id,
        label: item.label,
        lastEventAt: null,
        lastErrorAt: null,
        lastErrorMessage: null,
        totalErrors: 0,
        totalWarnings: 0,
        lastLatencyMs: null,
        latencySamples: [],
        recentEventTimestamps: []
      });
    }
    this.hydrateFromDiskSync();
  }
  hydrateFromDiskSync() {
    if (process.env.NODE_ENV === "test" || process.env.VITEST) return;
    try {
      const appLogPath = path2.join(getLogsDir(), "app.log");
      if (!fs3.existsSync(appLogPath)) return;
      const st = fs3.statSync(appLogPath);
      const readBytes = Math.min(st.size, 256 * 1024);
      if (readBytes <= 0) return;
      const fd = fs3.openSync(appLogPath, "r");
      try {
        const buf = Buffer.alloc(readBytes);
        fs3.readSync(fd, buf, 0, readBytes, st.size - readBytes);
        const lines = buf.toString("utf8").split("\n").filter((l) => l.trim().startsWith("{"));
        const now = Date.now();
        const cutoff = now - RECENT_WINDOW_MS;
        const parsed = [];
        for (let i = lines.length - 1; i >= 0 && parsed.length < 150; i--) {
          try {
            const obj = JSON.parse(lines[i]);
            if (obj && typeof obj.message === "string" && typeof obj.ts === "number") {
              parsed.push(obj);
            }
          } catch {
          }
        }
        for (let i = parsed.length - 1; i >= 0; i--) {
          const ev = parsed[i];
          const sub = this.subsystems.get(ev.component);
          if (!sub) continue;
          sub.lastEventAt = Math.max(sub.lastEventAt ?? 0, ev.ts);
          if (ev.ts >= cutoff) {
            sub.recentEventTimestamps.push({ ts: ev.ts, level: ev.level });
          }
          if (ev.level === "error") {
            sub.totalErrors += 1;
            sub.lastErrorAt = ev.ts;
            sub.lastErrorMessage = ev.message;
          } else if (ev.level === "warn") {
            sub.totalWarnings += 1;
            if (!sub.lastErrorAt || ev.ts - sub.lastErrorAt > 3e5) {
              sub.lastErrorAt = ev.ts;
              sub.lastErrorMessage = ev.message;
            }
          }
          if (typeof ev.durationMs === "number" && Number.isFinite(ev.durationMs)) {
            sub.lastLatencyMs = ev.durationMs;
            sub.latencySamples.push(ev.durationMs);
            if (sub.latencySamples.length > 40) {
              sub.latencySamples.shift();
            }
          }
        }
        this.ringBuffer.push(...parsed.slice(0, MAX_RING_EVENTS));
      } finally {
        fs3.closeSync(fd);
      }
    } catch {
    }
  }
  record(input) {
    const now = Date.now();
    const cleanDuration = typeof input.durationMs === "number" && Number.isFinite(input.durationMs) ? Math.max(0, Math.round(input.durationMs)) : void 0;
    const cleanRequestId = input.requestId ? redactSensitiveText(input.requestId).slice(0, 64) : void 0;
    const event = {
      id: `obs-${now}-${crypto2.randomBytes(3).toString("hex")}`,
      timestamp: new Date(now).toISOString(),
      ts: now,
      level: input.level,
      component: input.component,
      ...cleanRequestId ? { requestId: cleanRequestId } : {},
      ...cleanDuration !== void 0 ? { durationMs: cleanDuration } : {},
      message: redactSensitiveText(input.message).slice(0, 500),
      ...input.context ? { context: sanitizeContextRecord(input.context) } : {}
    };
    this.ringBuffer.unshift(event);
    if (this.ringBuffer.length > MAX_RING_EVENTS) {
      this.ringBuffer.pop();
    }
    const sub = this.subsystems.get(input.component);
    if (sub) {
      sub.lastEventAt = now;
      sub.recentEventTimestamps.push({ ts: now, level: input.level });
      if (sub.recentEventTimestamps.length > 200) {
        sub.recentEventTimestamps.shift();
      }
      if (input.level === "error") {
        sub.totalErrors += 1;
        sub.lastErrorAt = now;
        sub.lastErrorMessage = event.message;
      } else if (input.level === "warn") {
        sub.totalWarnings += 1;
        if (!sub.lastErrorMessage || !sub.lastErrorAt || now - sub.lastErrorAt > 3e5) {
          sub.lastErrorAt = now;
          sub.lastErrorMessage = event.message;
        }
      }
      if (cleanDuration !== void 0) {
        sub.lastLatencyMs = cleanDuration;
        sub.latencySamples.push(cleanDuration);
        if (sub.latencySamples.length > 40) {
          sub.latencySamples.shift();
        }
      }
    }
    if (!input.skipDisk && process.env.NODE_ENV !== "test" && !process.env.VITEST) {
      this.enqueueDiskAppend(event);
    }
    return event;
  }
  recordLatency(component, durationMs, meta) {
    const cleanMs = Math.max(0, Math.round(durationMs));
    const sub = this.subsystems.get(component);
    if (sub) {
      sub.lastLatencyMs = cleanMs;
      sub.latencySamples.push(cleanMs);
      if (sub.latencySamples.length > 40) {
        sub.latencySamples.shift();
      }
    }
    if (meta?.slowThresholdMs && cleanMs >= meta.slowThresholdMs) {
      this.record({
        level: "warn",
        component,
        durationMs: cleanMs,
        requestId: meta.requestId,
        message: meta.message || `Latencia alta detectada en ${component} (${cleanMs} ms)`,
        context: meta.context
      });
    }
  }
  enqueueDiskAppend(event) {
    if (this.diskWritesDisabled) return;
    const line = JSON.stringify(event) + "\n";
    const isErrOrWarn = event.level === "error" || event.level === "warn";
    this.writeQueue = this.writeQueue.catch(() => {
    }).then(async () => {
      try {
        const logsDir = getLogsDir();
        await fs3.promises.mkdir(logsDir, { recursive: true, mode: 488 });
        const appLogPath = path2.join(logsDir, "app.log");
        await this.appendWithRotation(appLogPath, line, MAX_APP_LOG_BYTES);
        if (isErrOrWarn) {
          const errLogPath = path2.join(logsDir, "errors.log");
          await this.appendWithRotation(errLogPath, line, MAX_ERR_LOG_BYTES);
        }
      } catch {
      }
    });
  }
  async appendWithRotation(filePath, line, maxBytes) {
    try {
      const st = await fs3.promises.stat(filePath);
      if (st.size + Buffer.byteLength(line, "utf8") > maxBytes) {
        const rotatedPath = `${filePath}.1`;
        await fs3.promises.rm(rotatedPath, { force: true }).catch(() => {
        });
        await fs3.promises.rename(filePath, rotatedPath).catch(() => {
        });
      }
    } catch {
    }
    await fs3.promises.appendFile(filePath, line, { encoding: "utf8", mode: 384 });
  }
  getSubsystemSummaries() {
    const now = Date.now();
    const cutoff = now - RECENT_WINDOW_MS;
    const summaries = [];
    for (const item of ALL_COMPONENTS) {
      const sub = this.subsystems.get(item.id);
      if (!sub) continue;
      let recentErrors = 0;
      let recentWarns = 0;
      for (const rec of sub.recentEventTimestamps) {
        if (rec.ts >= cutoff) {
          if (rec.level === "error") recentErrors += 1;
          else if (rec.level === "warn") recentWarns += 1;
        }
      }
      const status = recentErrors >= 3 || sub.lastErrorAt && now - sub.lastErrorAt < 12e4 && recentErrors >= 1 ? "error" : recentErrors >= 1 || recentWarns >= 3 ? "degraded" : "healthy";
      const avgLatencyMs = sub.latencySamples.length > 0 ? Math.round(sub.latencySamples.reduce((a, b) => a + b, 0) / sub.latencySamples.length) : null;
      summaries.push({
        component: sub.component,
        label: sub.label,
        status,
        lastEventAt: sub.lastEventAt,
        lastErrorAt: sub.lastErrorAt,
        lastErrorMessage: sub.lastErrorMessage,
        recentErrorCount: recentErrors,
        recentWarnCount: recentWarns,
        totalErrors: sub.totalErrors,
        totalWarnings: sub.totalWarnings,
        lastLatencyMs: sub.lastLatencyMs,
        avgLatencyMs
      });
    }
    return summaries;
  }
  getRecentEvents(limit = 80) {
    const cap = Math.max(1, Math.min(MAX_RING_EVENTS, limit));
    return this.ringBuffer.slice(0, cap);
  }
  async queryLogs(options = {}) {
    const limit = Math.max(1, Math.min(300, options.limit ?? 120));
    const levelFilter = options.level && options.level !== "all" ? options.level : null;
    const compFilter = options.component && options.component !== "all" ? options.component : null;
    const q = (options.q || "").trim().toLowerCase();
    let sourceEvents = [];
    if (options.source === "disk") {
      sourceEvents = await this.readDiskTail(350);
    } else {
      sourceEvents = this.ringBuffer;
      if (sourceEvents.length === 0) {
        sourceEvents = await this.readDiskTail(200);
      }
    }
    const filtered = [];
    for (const ev of sourceEvents) {
      if (levelFilter && ev.level !== levelFilter) continue;
      if (compFilter && ev.component !== compFilter) continue;
      if (q) {
        const hay = `${ev.message} ${ev.component} ${ev.requestId || ""} ${ev.context ? JSON.stringify(ev.context) : ""}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      filtered.push(ev);
      if (filtered.length >= limit) break;
    }
    return filtered;
  }
  async readDiskTail(maxLines) {
    try {
      const appLogPath = path2.join(getLogsDir(), "app.log");
      if (!fs3.existsSync(appLogPath)) return [];
      const st = await fs3.promises.stat(appLogPath);
      const readBytes = Math.min(st.size, 256 * 1024);
      if (readBytes <= 0) return [];
      const fh = await fs3.promises.open(appLogPath, "r");
      try {
        const buf = Buffer.alloc(readBytes);
        await fh.read(buf, 0, readBytes, st.size - readBytes);
        const lines = buf.toString("utf8").split("\n").filter((l) => l.trim().startsWith("{"));
        const parsed = [];
        for (let i = lines.length - 1; i >= 0 && parsed.length < maxLines; i--) {
          try {
            const obj = JSON.parse(lines[i]);
            if (obj && typeof obj.message === "string" && typeof obj.ts === "number") {
              parsed.push(obj);
            }
          } catch {
          }
        }
        return parsed;
      } finally {
        await fh.close();
      }
    } catch {
      return [];
    }
  }
  async getLogFilesStats() {
    const logsDir = getLogsDir();
    const statSize = async (name) => {
      try {
        const st = await fs3.promises.stat(path2.join(logsDir, name));
        return st.size;
      } catch {
        return 0;
      }
    };
    const [appLogBytes, appRotBytes, errorsLogBytes, errRotBytes] = await Promise.all([
      statSize("app.log"),
      statSize("app.log.1"),
      statSize("errors.log"),
      statSize("errors.log.1")
    ]);
    return {
      logsDir,
      appLogBytes: appLogBytes + appRotBytes,
      errorsLogBytes: errorsLogBytes + errRotBytes,
      totalLogBytes: appLogBytes + appRotBytes + errorsLogBytes + errRotBytes,
      maxAppLogBytes: MAX_APP_LOG_BYTES * 2,
      maxErrorsLogBytes: MAX_ERR_LOG_BYTES * 2
    };
  }
  async clearLogs(actor = "admin") {
    const clearedFiles = [];
    this.ringBuffer.length = 0;
    await this.writeQueue.catch(() => {
    });
    const logsDir = getLogsDir();
    const candidates = ["app.log", "app.log.1", "errors.log", "errors.log.1"];
    for (const file of candidates) {
      const fullPath = path2.join(logsDir, file);
      try {
        if (fs3.existsSync(fullPath)) {
          await fs3.promises.rm(fullPath, { force: true });
          clearedFiles.push(file);
        }
      } catch {
      }
    }
    for (const sub of this.subsystems.values()) {
      sub.recentEventTimestamps.length = 0;
      sub.lastErrorAt = null;
      sub.lastErrorMessage = null;
    }
    this.record({
      level: "info",
      component: "storage",
      message: `Logs rotados y limpiados por ${actor}`,
      context: { clearedFiles }
    });
    return { clearedFiles };
  }
};
var observability = new ObservabilityService();

// server/utils/logger.ts
function maskSensitiveText(val) {
  if (typeof val !== "string") return val;
  return redactSensitiveText(val);
}
function sanitizeRecord(obj, depth = 0) {
  const clean = sanitizeContextValue(obj, depth);
  if (clean && typeof clean === "object" && !Array.isArray(clean)) {
    return clean;
  }
  return {};
}
function inferObservabilityComponent(message, meta) {
  const explicit = typeof meta?.component === "string" ? meta.component : "";
  if (explicit === "stream" || explicit === "hls-proxy" || explicit === "ffmpeg" || explicit === "catalog" || explicit === "database" || explicit === "redis" || explicit === "storage" || explicit === "http" || explicit === "frontend") {
    return explicit;
  }
  const m = message.toLowerCase();
  if (m.includes("hls_proxy")) return "hls-proxy";
  if (m.includes("ts_proxy") || m.includes("provider_") || m.includes("stream_") || m.includes("iptv")) return "stream";
  if (m.includes("dvb") || m.includes("ffmpeg")) return "ffmpeg";
  if (m.includes("catalog")) return "catalog";
  if (m.includes("redis")) return "redis";
  if (m.includes("postgres") || m.includes("pg_") || m.includes("database")) return "database";
  if (m.includes("local_data") || m.includes("disk") || m.includes("storage")) return "storage";
  if (m.includes("client_runtime")) return "frontend";
  return "http";
}
function forwardPinoToObservability(level, args) {
  let meta;
  let message = "";
  for (const arg of args) {
    if (typeof arg === "string") {
      message = message ? `${message} ${arg}` : arg;
    } else if (arg instanceof Error) {
      message = message ? `${message}: ${arg.message}` : arg.message;
      meta = { ...meta || {}, errorName: arg.name, errorMessage: arg.message };
    } else if (arg && typeof arg === "object" && !Array.isArray(arg)) {
      meta = { ...meta || {}, ...arg };
    }
  }
  if (!message && meta && typeof meta.msg === "string") {
    message = meta.msg;
  }
  if (!message) message = `${level}_event`;
  if (level === "warn" || level === "error") {
    const reqId = typeof meta?.reqId === "string" ? meta.reqId : typeof meta?.requestId === "string" ? meta.requestId : void 0;
    const durationMs = typeof meta?.elapsedMs === "number" ? meta.elapsedMs : typeof meta?.durationMs === "number" ? meta.durationMs : void 0;
    observability.record({
      level,
      component: inferObservabilityComponent(message, meta),
      requestId: reqId,
      durationMs,
      message,
      context: meta
    });
  }
}
var logger = pino({
  level: process.env.LOG_LEVEL || "info",
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      'req.headers["x-api-key"]',
      'req.headers["x-internal-token"]',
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
      "*.googleClientSecret",
      "*.databaseUrl",
      "*.DATABASE_URL",
      "*.pgPassword",
      "*.PGPASSWORD",
      "*.redisUrl",
      "*.REDIS_URL",
      "*.redisPassword",
      "*.REDIS_PASSWORD",
      "*.secret",
      "*.jwtSecret",
      "*.adminPassword",
      "*.cookie",
      "*.setCookie",
      "*.email"
    ],
    censor: "[REDACTED]"
  },
  hooks: {
    logMethod(args, method, levelNum) {
      const sanitized = args.map((arg) => {
        if (typeof arg === "string") return maskSensitiveText(arg);
        if (arg instanceof Error) {
          return { name: arg.name, message: redactSensitiveText(arg.message) };
        }
        if (arg && typeof arg === "object" && !Array.isArray(arg)) {
          return sanitizeRecord(arg);
        }
        return arg;
      });
      if (levelNum >= 50) {
        forwardPinoToObservability("error", sanitized);
      } else if (levelNum >= 40) {
        forwardPinoToObservability("warn", sanitized);
      }
      return method.apply(this, sanitized);
    }
  },
  base: {
    service: "riffantv-engine"
  }
});
function emitStructuredLog(input) {
  const event = observability.record(input);
  const payload = {
    component: event.component,
    ...event.requestId ? { requestId: event.requestId } : {},
    ...event.durationMs !== void 0 ? { durationMs: event.durationMs } : {},
    ...event.context || {}
  };
  if (input.level === "info") {
    logger.info(payload, event.message);
  } else {
    const outStream = input.level === "error" ? process.stderr : process.stdout;
    outStream.write(
      JSON.stringify({
        level: input.level === "error" ? 50 : 40,
        time: event.ts,
        service: "riffantv-engine",
        component: event.component,
        ...event.requestId ? { requestId: event.requestId } : {},
        ...event.durationMs !== void 0 ? { durationMs: event.durationMs } : {},
        msg: event.message,
        ...event.context || {}
      }) + "\n"
    );
  }
}

// server/db/redisClient.ts
var MAX_MEMORY_CACHE_ENTRIES = 600;
var MAX_REDIS_JSON_BYTES = Math.round(1.5 * 1024 * 1024);
var INFO_REFRESH_MIN_MS = 1e4;
var REDIS_CLOSE_TIMEOUT_MS = 2e3;
var sharedClient = null;
var initInFlight = null;
var closeInFlight = null;
var pingInFlight = null;
var ready = false;
var closing = false;
var lastConnectedAt = null;
var lastError = null;
var reconnectAttempts = 0;
var lastLatencyMs = null;
var usedMemoryMb = null;
var connectedClients = null;
var lastInfoRefreshAt = 0;
var totalCommands = 0;
var failedCommands = 0;
var fallbackHits = 0;
var resolvedMeta = null;
var readyListeners = /* @__PURE__ */ new Set();
var memoryCache = /* @__PURE__ */ new Map();
var memoryLists = /* @__PURE__ */ new Map();
var memoryLocks = /* @__PURE__ */ new Map();
var memoryCounters = /* @__PURE__ */ new Map();
function clampInt(raw, fallback, min, max) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}
function resolveRedisConfig(envSource = process.env) {
  const keyPrefix = String(envSource.REDIS_KEY_PREFIX || ENV.redisKeyPrefix || "riffan").trim().replace(/:+$/, "") || "riffan";
  const connectTimeoutMs = clampInt(
    envSource.REDIS_CONNECT_TIMEOUT_MS,
    ENV.redisConnectTimeoutMs,
    800,
    15e3
  );
  const commandTimeoutMs = clampInt(
    envSource.REDIS_COMMAND_TIMEOUT_MS,
    ENV.redisCommandTimeoutMs,
    500,
    12e3
  );
  const buildBaseOptions = (params) => ({
    host: params.host,
    port: params.port,
    username: params.username || void 0,
    password: params.password || void 0,
    db: params.db,
    ...params.tls ? { tls: {} } : {},
    lazyConnect: true,
    enableOfflineQueue: false,
    enableAutoPipelining: true,
    maxRetriesPerRequest: 2,
    connectTimeout: connectTimeoutMs,
    commandTimeout: commandTimeoutMs,
    keepAlive: 1e4,
    retryStrategy(times) {
      if (closing || process.env.VITEST || process.env.NODE_ENV === "test") return null;
      reconnectAttempts = times;
      const baseDelay = Math.min(3e4, Math.round(1500 * Math.pow(1.6, Math.min(times - 1, 7))));
      const jitterFactor = 0.8 + Math.random() * 0.4;
      return Math.max(250, Math.round(baseDelay * jitterFactor));
    }
  });
  const directUrl = String(envSource.REDIS_URL || "").trim();
  if (directUrl) {
    let parsedHost = "";
    let parsedPort = 6379;
    let parsedUser = "default";
    let parsedPass = "";
    let parsedDb = 0;
    let tlsEnabled = false;
    try {
      const parsed = new URL(directUrl);
      tlsEnabled = parsed.protocol === "rediss:";
      parsedHost = parsed.hostname;
      parsedPort = Number(parsed.port || 6379) || 6379;
      parsedUser = decodeURIComponent(parsed.username || "") || "default";
      parsedPass = decodeURIComponent(parsed.password || "");
      const dbSegment = parsed.pathname.replace(/^\/+/, "");
      if (/^\d+$/.test(dbSegment)) {
        parsedDb = Number.parseInt(dbSegment, 10);
      }
    } catch {
      return {
        configured: false,
        source: "none",
        host: "",
        port: 6379,
        username: "default",
        db: 0,
        tls: false,
        keyPrefix,
        connectTimeoutMs,
        commandTimeoutMs,
        connectionOptions: null
      };
    }
    if (!parsedHost) {
      return {
        configured: false,
        source: "none",
        host: "",
        port: 6379,
        username: "default",
        db: 0,
        tls: false,
        keyPrefix,
        connectTimeoutMs,
        commandTimeoutMs,
        connectionOptions: null
      };
    }
    return {
      configured: true,
      source: "redis_url",
      host: parsedHost,
      port: parsedPort,
      username: parsedUser,
      db: parsedDb,
      tls: tlsEnabled,
      keyPrefix,
      connectTimeoutMs,
      commandTimeoutMs,
      connectionOptions: buildBaseOptions({
        host: parsedHost,
        port: parsedPort,
        username: parsedUser,
        password: parsedPass,
        db: parsedDb,
        tls: tlsEnabled
      })
    };
  }
  const host = String(envSource.REDIS_HOST || "").trim();
  if (host) {
    const port2 = clampInt(envSource.REDIS_PORT, 6379, 1, 65535);
    const username = String(envSource.REDIS_USER || "default").trim() || "default";
    const password = String(envSource.REDIS_PASSWORD || "").trim();
    const db = clampInt(envSource.REDIS_DB, 0, 0, 15);
    const tls = String(envSource.REDIS_TLS || "").trim() === "1";
    return {
      configured: true,
      source: "redis_env",
      host,
      port: port2,
      username,
      db,
      tls,
      keyPrefix,
      connectTimeoutMs,
      commandTimeoutMs,
      connectionOptions: buildBaseOptions({ host, port: port2, username, password, db, tls })
    };
  }
  return {
    configured: false,
    source: "none",
    host: "",
    port: 6379,
    username: "default",
    db: 0,
    tls: false,
    keyPrefix,
    connectTimeoutMs,
    commandTimeoutMs,
    connectionOptions: null
  };
}
function isRedisConfigured() {
  return resolveRedisConfig().configured;
}
function isRedisReady() {
  return ready && sharedClient !== null && sharedClient.status === "ready";
}
function getRedisClient() {
  return isRedisReady() ? sharedClient : null;
}
async function notifyReadyListeners() {
  for (const listener of Array.from(readyListeners)) {
    try {
      await listener();
    } catch {
    }
  }
}
var MAX_MEMORY_LISTS = 120;
var MAX_MEMORY_COUNTERS = 1e3;
function evictExpiredMemoryEntries() {
  const now = Date.now();
  if (memoryCache.size > MAX_MEMORY_CACHE_ENTRIES) {
    for (const [k, v] of memoryCache.entries()) {
      if (v.expiresAt <= now) {
        memoryCache.delete(k);
      }
      if (memoryCache.size <= MAX_MEMORY_CACHE_ENTRIES) break;
    }
    while (memoryCache.size > MAX_MEMORY_CACHE_ENTRIES) {
      const oldestKey = memoryCache.keys().next().value;
      if (!oldestKey) break;
      memoryCache.delete(oldestKey);
    }
  }
  if (memoryLists.size > MAX_MEMORY_LISTS) {
    for (const [k, v] of memoryLists.entries()) {
      if (v.expiresAt <= now) memoryLists.delete(k);
    }
    while (memoryLists.size > MAX_MEMORY_LISTS) {
      const oldestKey = memoryLists.keys().next().value;
      if (!oldestKey) break;
      memoryLists.delete(oldestKey);
    }
  }
  if (memoryCounters.size > MAX_MEMORY_COUNTERS) {
    for (const [k, v] of memoryCounters.entries()) {
      if (v.expiresAt <= now) memoryCounters.delete(k);
    }
    while (memoryCounters.size > MAX_MEMORY_COUNTERS) {
      const oldestKey = memoryCounters.keys().next().value;
      if (!oldestKey) break;
      memoryCounters.delete(oldestKey);
    }
  }
  for (const [k, v] of memoryLocks.entries()) {
    if (v.expiresAt <= now) memoryLocks.delete(k);
  }
}
async function pingRedisAndRefreshInfo(force = false) {
  const client = getRedisClient();
  if (!client) return null;
  const now = Date.now();
  if (!force && now - lastInfoRefreshAt < INFO_REFRESH_MIN_MS && lastLatencyMs !== null) {
    return lastLatencyMs;
  }
  if (pingInFlight) return pingInFlight;
  pingInFlight = (async () => {
    lastInfoRefreshAt = Date.now();
    const t0 = Date.now();
    totalCommands += 1;
    try {
      const pipe = client.pipeline();
      pipe.ping();
      pipe.info("memory");
      pipe.info("clients");
      const results = await pipe.exec();
      if (!results || results.length < 1) {
        throw new Error("Redis health pipeline returned empty");
      }
      const [pingErr] = results[0] || [];
      if (pingErr) {
        throw pingErr;
      }
      lastLatencyMs = Date.now() - t0;
      lastError = null;
      const [memErr, memRes] = results[1] || [];
      if (!memErr && typeof memRes === "string") {
        const memMatch = memRes.match(/used_memory:(\d+)/);
        if (memMatch) {
          usedMemoryMb = Number((Number(memMatch[1]) / (1024 * 1024)).toFixed(2));
        }
      }
      const [clientsErr, clientsRes] = results[2] || [];
      if (!clientsErr && typeof clientsRes === "string") {
        const clientsMatch = clientsRes.match(/connected_clients:(\d+)/);
        if (clientsMatch) {
          connectedClients = Number.parseInt(clientsMatch[1], 10);
        }
      }
      return lastLatencyMs;
    } catch (err) {
      failedCommands += 1;
      lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      pingInFlight = null;
    }
  })();
  return pingInFlight;
}
async function initializeRedis() {
  if (closing) return false;
  if (isRedisReady()) return true;
  if (initInFlight) return initInFlight;
  const cfg = resolveRedisConfig();
  resolvedMeta = {
    configured: cfg.configured,
    source: cfg.source,
    host: cfg.host,
    port: cfg.port,
    username: cfg.username,
    db: cfg.db,
    tls: cfg.tls,
    keyPrefix: cfg.keyPrefix,
    connectTimeoutMs: cfg.connectTimeoutMs,
    commandTimeoutMs: cfg.commandTimeoutMs
  };
  if (!cfg.configured || !cfg.connectionOptions) {
    ready = false;
    lastError = null;
    return false;
  }
  const runInit = async () => {
    const t0 = Date.now();
    const client = new Redis(cfg.connectionOptions);
    client.on("ready", () => {
      if (closing) {
        try {
          client.disconnect(false);
        } catch {
        }
        return;
      }
      ready = true;
      lastError = null;
      reconnectAttempts = 0;
      lastConnectedAt = Date.now();
      emitStructuredLog({
        level: "info",
        component: "redis",
        message: "redis_connection_ready",
        context: { source: cfg.source, host: cfg.host, port: cfg.port, keyPrefix: cfg.keyPrefix }
      });
      void pingRedisAndRefreshInfo(true);
      void notifyReadyListeners();
    });
    client.on("close", () => {
      if (sharedClient === client) ready = false;
    });
    client.on("end", () => {
      if (sharedClient === client) ready = false;
    });
    client.on("error", (err) => {
      const safeErr = redactSensitiveText(err.message || "Redis client error");
      const changed = lastError !== safeErr;
      lastError = safeErr;
      if (changed) {
        emitStructuredLog({
          level: "warn",
          component: "redis",
          message: "redis_client_error_using_memory_fallback",
          context: { host: cfg.host, port: cfg.port, error: safeErr }
        });
      }
    });
    const previousClient = sharedClient;
    sharedClient = client;
    if (previousClient && previousClient !== client) {
      try {
        previousClient.disconnect(false);
      } catch {
      }
    }
    try {
      await client.connect();
      if (closing) {
        if (sharedClient === client) sharedClient = null;
        ready = false;
        try {
          client.disconnect(false);
        } catch {
        }
        return false;
      }
      const pingMs = await pingRedisAndRefreshInfo(true);
      if (closing) {
        if (sharedClient === client) sharedClient = null;
        ready = false;
        try {
          client.disconnect(false);
        } catch {
        }
        return false;
      }
      ready = client.status === "ready";
      if (ready) {
        lastConnectedAt = Date.now();
        lastError = null;
        emitStructuredLog({
          level: "info",
          component: "redis",
          durationMs: Date.now() - t0,
          message: "redis_connected_and_ready",
          context: { source: cfg.source, host: cfg.host, port: cfg.port, pingMs, usedMemoryMb }
        });
      }
      return ready;
    } catch (err) {
      const safeErr = redactSensitiveText(err instanceof Error ? err.message : String(err));
      ready = false;
      lastError = safeErr;
      emitStructuredLog({
        level: "warn",
        component: "redis",
        durationMs: Date.now() - t0,
        message: "redis_connect_failed_using_memory_fallback",
        context: { host: cfg.host, port: cfg.port, error: safeErr }
      });
      return false;
    } finally {
      initInFlight = null;
    }
  };
  initInFlight = runInit();
  return initInFlight;
}
async function redisGetRawJson(exactKey) {
  const cleanKey = String(exactKey || "").trim();
  if (!cleanKey) return null;
  const client = getRedisClient();
  if (client) {
    const t0 = Date.now();
    totalCommands += 1;
    let raw = null;
    let redisOk = false;
    try {
      raw = await client.get(cleanKey);
      lastLatencyMs = Date.now() - t0;
      lastError = null;
      redisOk = true;
    } catch (err) {
      failedCommands += 1;
      fallbackHits += 1;
      lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
    }
    if (redisOk) {
      if (raw === null) return null;
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    }
  } else {
    fallbackHits += 1;
  }
  const entry = memoryCache.get(cleanKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memoryCache.delete(cleanKey);
    return null;
  }
  memoryCache.delete(cleanKey);
  memoryCache.set(cleanKey, entry);
  try {
    return JSON.parse(entry.raw);
  } catch {
    memoryCache.delete(cleanKey);
    return null;
  }
}
async function redisSetRawJson(exactKey, value, ttlSeconds = 300) {
  const cleanKey = String(exactKey || "").trim();
  if (!cleanKey) return false;
  const safeTtlSec = Math.max(5, Math.min(7 * 86400, Math.round(ttlSeconds)));
  let raw;
  try {
    raw = JSON.stringify(value);
  } catch {
    return false;
  }
  if (Buffer.byteLength(raw, "utf8") > MAX_REDIS_JSON_BYTES) {
    return false;
  }
  const client = getRedisClient();
  if (client) {
    const t0 = Date.now();
    totalCommands += 1;
    try {
      await client.set(cleanKey, raw, "EX", safeTtlSec);
      lastLatencyMs = Date.now() - t0;
      lastError = null;
      return true;
    } catch (err) {
      failedCommands += 1;
      fallbackHits += 1;
      lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
    }
  } else {
    fallbackHits += 1;
  }
  memoryCache.delete(cleanKey);
  memoryCache.set(cleanKey, {
    raw,
    expiresAt: Date.now() + safeTtlSec * 1e3
  });
  evictExpiredMemoryEntries();
  return true;
}
async function redisDelRaw(exactKey) {
  const cleanKey = String(exactKey || "").trim();
  if (!cleanKey) return;
  memoryCache.delete(cleanKey);
  memoryLists.delete(cleanKey);
  const client = getRedisClient();
  if (!client) return;
  totalCommands += 1;
  try {
    await client.del(cleanKey);
    lastError = null;
  } catch (err) {
    failedCommands += 1;
    lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
  }
}
async function closeRedis() {
  closing = true;
  if (closeInFlight) return closeInFlight;
  const runClose = async () => {
    const client = sharedClient;
    sharedClient = null;
    ready = false;
    if (!client) return;
    if (client.status === "ready") {
      let timer = null;
      let timedOut = false;
      try {
        await Promise.race([
          client.quit().catch(() => {
            try {
              client.disconnect(false);
            } catch {
            }
          }),
          new Promise((resolve) => {
            timer = setTimeout(() => {
              timedOut = true;
              resolve();
            }, REDIS_CLOSE_TIMEOUT_MS);
            timer.unref?.();
          })
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (timedOut) {
        try {
          client.disconnect(false);
        } catch {
        }
      }
    } else {
      try {
        client.disconnect(false);
      } catch {
      }
    }
  };
  closeInFlight = runClose().finally(() => {
    closeInFlight = null;
  });
  return closeInFlight;
}

// server/routes/proxies/turboStreamProxy.ts
var MODE = process.env.TURBOSTREAM_MODE === "on";
var EDGE = process.env.TURBOSTREAM_EDGE_ENABLED === "1";
function readPrivateRouting() {
  if (!MODE) return {};
  try {
    const file = process.env.TURBOSTREAM_PRIVATE_FILE || join(process.env.DATA_DIR || "/app/data", "turbostream-private.json");
    const info = lstatSync(file);
    if (!info.isFile() || info.size > 11e5 || (info.mode & 63) !== 0) return {};
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
var privateRouting = readPrivateRouting();
var KEY_HEX = process.env.TURBOSTREAM_TICKET_KEY || privateRouting.key || "";
var KEY = typeof KEY_HEX === "string" && /^[a-fA-F0-9]{64}$/.test(KEY_HEX) ? Buffer.from(KEY_HEX, "hex") : null;
var routes = MODE && KEY ? parseTurboRoutes(process.env.TURBOSTREAM_ROUTES_JSON || JSON.stringify(privateRouting.routes || [])) : /* @__PURE__ */ new Map();
var routesById = new Map([...routes.values()].map((route) => [route.id, route]));
var perfMonitor = new TurboPerformanceMonitor();
var transportRouter = new IntelligentStreamingRouter();
var turboCache = new TurboCacheEngine({
  maxEntries: Math.max(32, Math.min(1024, Number(process.env.TURBOSTREAM_CACHE_MAX_ENTRIES) || 256)),
  maxBytes: Math.max(
    1024 * 1024,
    Math.min(64 * 1024 * 1024, Number(process.env.TURBOSTREAM_CACHE_MAX_BYTES) || 16 * 1024 * 1024)
  )
});
var REDIS_BREAKER_PREFIX = "riffantv:v1:turbo:breaker:";
var redisBreakerAdapter = {
  async read(routeId) {
    if (!isRedisReady()) return null;
    return redisGetRawJson(`${REDIS_BREAKER_PREFIX}${routeId}`);
  },
  async write(routeId, state, ttlSec) {
    if (!isRedisReady()) return false;
    return redisSetRawJson(`${REDIS_BREAKER_PREFIX}${routeId}`, state, ttlSec);
  },
  async clear(routeId) {
    if (!isRedisReady()) return;
    await redisDelRaw(`${REDIS_BREAKER_PREFIX}${routeId}`);
  }
};
var recovery = new TurboRecoveryPolicy({
  syncAdapter: redisBreakerAdapter,
  onTrip: (redisSynced) => perfMonitor.recordCooldownTrip(redisSynced),
  onRecover: () => perfMonitor.recordCooldownRecovery()
});
var counters = {
  attempts: 0,
  successes: 0,
  initialFallbacks: 0,
  resourceFailures: 0,
  edgeHandoffs: 0,
  deliveredResources: 0
};
var routeDecisions = {
  hls: {
    disabled: 0,
    requiresLegacy: 0,
    excluded: 0,
    unapproved: 0,
    formatMismatch: 0,
    cooling: 0,
    approved: 0
  },
  binary: {
    disabled: 0,
    requiresLegacy: 0,
    excluded: 0,
    unapproved: 0,
    formatMismatch: 0,
    cooling: 0,
    approved: 0
  }
};
var MAX_MANIFEST = 512 * 1024;
var MAX_INIT_SEGMENT_CACHE = 512 * 1024;
var MAX_IN_FLIGHT = Math.max(8, Math.min(128, Number(process.env.TURBOSTREAM_MAX_IN_FLIGHT) || 32));
var ENTRY_TIMEOUT_MS = 2200;
var CHILD_MANIFEST_TIMEOUT_MS = 1e4;
var CHILD_MEDIA_TIMEOUT_MS = 8e3;
var SEGMENT_PROBE_TIMEOUT_MS = 4500;
var gatewayAgent = new Agent({
  connections: Math.max(8, Math.min(64, MAX_IN_FLIGHT)),
  keepAliveTimeout: 3e4,
  keepAliveMaxTimeout: 6e4,
  pipelining: 1,
  connect: { timeout: 3e3 }
});
var failureCounts = /* @__PURE__ */ new Map();
function recordFailure(error) {
  const known = error instanceof Error ? error.message : "";
  const reason = /^(?:Gateway HTTP [1-5][0-9]{2}|Gateway deadline|Gateway unavailable|Gateway capacity|Gateway cooling|Unsupported range|Unsupported manifest request|Unsupported master layout|Invalid HLS|Foreign HLS resource|Unsupported HLS variable|Unsupported encrypted or dynamic HLS|Unsupported URI attribute|Non-media gateway response|Corrupt media segment|Unexpected compression|Invalid range response|Missing media body|Empty manifest|Oversize manifest|Not MP4|Closed)$/.test(
    known
  ) ? known : "Gateway transport failure";
  const count = (failureCounts.get(reason) || 0) + 1;
  failureCounts.set(reason, count);
  if (reason === "Non-media gateway response" || reason === "Corrupt media segment" || reason === "Not MP4") {
    perfMonitor.recordCorruptPayloadBlocked();
  }
  if (count === 1 || count % 25 === 0) {
    console.warn("[TurboStream]", reason, "count", count);
  }
}
var active = 0;
async function fetchGateway(path3, options) {
  const url = TURBO_GATEWAY_ORIGIN + path3;
  const headers = {
    "Accept-Encoding": "identity",
    ...options.range ? { Range: options.range } : {}
  };
  if (process.env.VITEST || "mock" in globalThis.fetch) {
    return globalThis.fetch(url, {
      method: options.method,
      redirect: "error",
      signal: options.signal,
      headers
    });
  }
  return undiciFetch(url, {
    method: options.method,
    redirect: "error",
    signal: options.signal,
    headers,
    dispatcher: gatewayAgent
  });
}
function getTurboStreamSnapshot() {
  return {
    enabled: MODE && !!KEY,
    edgeRedirect: EDGE && MODE && !!KEY,
    approvedRoutes: routes.size,
    active,
    maxInFlight: MAX_IN_FLIGHT,
    coolingRoutes: recovery.coolingCount(),
    redisBreakerSyncReady: isRedisReady(),
    ...counters,
    routeDecisions: {
      hls: { ...routeDecisions.hls },
      binary: { ...routeDecisions.binary }
    },
    router: transportRouter.getSnapshot(),
    cache: turboCache.getStats(),
    performance: perfMonitor.getSnapshot(),
    failures: Object.fromEntries(failureCounts)
  };
}
async function closeTurboGatewayPool() {
  await gatewayAgent.close().catch(() => void 0);
}
function publicPrefix() {
  try {
    const url = new URL(process.env.PUBLIC_BASE_URL || "");
    return url.protocol === "https:" && !url.username && !url.password ? url.origin : "";
  } catch {
    return "";
  }
}
function manifestCacheScopeKey(route, path3) {
  return `m:${route.id}:${publicPrefix()}:${path3}`;
}
function initSegmentCacheScopeKey(route, path3) {
  return `init:${route.id}:${path3}`;
}
async function readBoundedBytes(response, limit, oversizeError) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Empty manifest");
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) throw new Error(oversizeError);
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  } finally {
    await reader.cancel().catch(() => void 0);
  }
}
async function readManifest(response) {
  const buf = await readBoundedBytes(response, MAX_MANIFEST, "Oversize manifest");
  return buf.toString("utf8");
}
async function probeInitialMediaSegment(route, targetPath, isInitMap, parentSignal) {
  if (isInitMap && turboCache.peek(initSegmentCacheScopeKey(route, targetPath))) {
    return;
  }
  const probeCtrl = new AbortController();
  const onParentAbort = () => probeCtrl.abort();
  if (parentSignal.aborted) throw new Error("Closed");
  parentSignal.addEventListener("abort", onParentAbort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    probeCtrl.abort();
  }, SEGMENT_PROBE_TIMEOUT_MS);
  timer.unref?.();
  let probeRes;
  try {
    probeRes = await fetchGateway(targetPath, { method: "GET", signal: probeCtrl.signal });
    if (!probeRes.ok) throw new Error("Gateway HTTP " + probeRes.status);
    const ct = (probeRes.headers.get("content-type") || "").toLowerCase();
    if (!/^(?:video\/|audio\/|application\/octet-stream|text\/vtt)/i.test(ct)) {
      throw new Error("Non-media gateway response");
    }
    const encoding = probeRes.headers.get("content-encoding");
    if (encoding && encoding !== "identity") throw new Error("Unexpected compression");
    const reader = probeRes.body?.getReader();
    if (!reader) throw new Error("Missing media body");
    const chunks = [];
    let total = 0;
    const cap = isInitMap ? MAX_INIT_SEGMENT_CACHE : 4096;
    const minProbeBytes = isInitMap ? 8 : 188;
    try {
      while (total < cap) {
        const { done, value } = await reader.read();
        if (done) break;
        const buf = Buffer.from(value);
        chunks.push(buf);
        total += buf.byteLength;
        if (!isInitMap && total >= minProbeBytes) break;
      }
    } finally {
      await reader.cancel().catch(() => void 0);
    }
    const sample = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
    const inspection = inspectMediaContainerHeader(sample, {
      expectedKind: route.kind,
      contentType: ct,
      isPartialRange: false
    });
    if (!inspection.valid) {
      throw new Error(inspection.reason || "Corrupt media segment");
    }
    if (isInitMap && sample.byteLength > 0 && sample.byteLength <= MAX_INIT_SEGMENT_CACHE) {
      turboCache.set(initSegmentCacheScopeKey(route, targetPath), {
        resourceType: "init-segment",
        contentType: ct || "video/mp4",
        body: sample
      });
    }
  } catch (err) {
    if (timedOut) throw new Error("Gateway deadline");
    throw err;
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener("abort", onParentAbort);
    if (probeRes?.body && !probeRes.body.locked) {
      await probeRes.body.cancel().catch(() => void 0);
    }
  }
}
async function loadValidatedMediaPlaylist(key, route, childPath, signal, timeoutMs) {
  const cacheKey = manifestCacheScopeKey(route, childPath);
  let lastInitMapPath = null;
  let lastFirstSegmentPath = null;
  const { entry, cacheState } = await turboCache.getOrLoad(
    cacheKey,
    async () => {
      const fetchCtrl = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        fetchCtrl.abort();
      }, timeoutMs);
      timer.unref?.();
      let childResponse;
      try {
        childResponse = await fetchGateway(childPath, {
          method: "GET",
          signal: fetchCtrl.signal
        });
        if (!childResponse.ok) throw new Error("Gateway HTTP " + childResponse.status);
        const media = await readManifest(childResponse);
        const timeline = inspectTurboMediaPlaylist(media, childPath);
        if (!timeline.valid) throw new Error("Invalid HLS");
        lastInitMapPath = timeline.initMapPath;
        lastFirstSegmentPath = timeline.firstSegmentPath;
        const rewrittenText = rewriteTurboManifest(
          media,
          childPath,
          (nested) => publicPrefix() + "/api/turbostream/media/" + sealTurboTicket(key, route, nested)
        );
        const ttlMs = turboCache.computePlaylistTtlMs(
          media,
          false,
          route.kind === "vod-hls" || timeline.isVod
        );
        return {
          resourceType: timeline.isVod || route.kind === "vod-hls" ? "vod-playlist" : "live-playlist",
          contentType: "application/vnd.apple.mpegurl; charset=utf-8",
          body: Buffer.from(rewrittenText, "utf8"),
          ttlMs
        };
      } catch (err) {
        if (timedOut) throw new Error("Gateway deadline");
        throw err;
      } finally {
        clearTimeout(timer);
        if (childResponse?.body && !childResponse.body.locked) {
          await childResponse.body.cancel().catch(() => void 0);
        }
      }
    },
    { signal }
  );
  return {
    rewritten: entry.body,
    cacheState,
    initMapPath: lastInitMapPath,
    firstSegmentPath: lastFirstSegmentPath
  };
}
async function readLeadingProbeFromStream(bodyStream, options) {
  const reader = bodyStream.getReader();
  const probeChunks = [];
  let probeBytes = 0;
  let doneAfterProbe = false;
  const minBytes = options.isPartialRange ? 1 : 188;
  try {
    while (probeBytes < minBytes) {
      const { done, value } = await reader.read();
      if (done) {
        doneAfterProbe = true;
        break;
      }
      if (value && value.byteLength > 0) {
        const buf = Buffer.from(value);
        probeChunks.push(buf);
        probeBytes += buf.byteLength;
        if (!options.isPartialRange && probeBytes >= 8) {
          const quick = inspectMediaContainerHeader(
            probeChunks.length === 1 ? probeChunks[0] : Buffer.concat(probeChunks),
            options
          );
          if (quick.valid && (quick.container === "mp4-bmff" || quick.container === "webvtt")) {
            break;
          }
          if (!quick.valid && quick.reason === "Non-media gateway response") {
            break;
          }
        }
      }
    }
  } catch (err) {
    await reader.cancel().catch(() => void 0);
    throw err;
  }
  const firstChunk = probeChunks.length === 1 ? probeChunks[0] : Buffer.concat(probeChunks);
  const inspection = inspectMediaContainerHeader(firstChunk, options);
  if (!inspection.valid) {
    await reader.cancel().catch(() => void 0);
    throw new Error(inspection.reason || "Corrupt media segment");
  }
  return { firstChunk, inspection, reader, doneAfterProbe };
}
function createPrefixedReadable(firstChunk, reader, doneAfterProbe) {
  let sentPrefix = false;
  return new Readable({
    async read() {
      if (!sentPrefix) {
        sentPrefix = true;
        if (firstChunk.byteLength > 0) {
          this.push(firstChunk);
          if (doneAfterProbe) this.push(null);
          return;
        }
      }
      if (doneAfterProbe) {
        this.push(null);
        return;
      }
      try {
        const { done, value } = await reader.read();
        if (done) {
          this.push(null);
          return;
        }
        this.push(Buffer.from(value));
      } catch (err) {
        this.destroy(err instanceof Error ? err : new Error("Gateway transport failure"));
      }
    },
    destroy(err, callback) {
      void reader.cancel().catch(() => void 0);
      callback(err);
    }
  });
}
async function deliver(req, res, route, path3, initial) {
  const key = KEY;
  if (!key || safeTurboPath(path3) !== path3) throw new Error("Gateway unavailable");
  if (active >= MAX_IN_FLIGHT) throw new Error("Gateway capacity");
  const range = typeof req.headers.range === "string" ? req.headers.range : "";
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/i.test(range)) throw new Error("Unsupported range");
  const startedAt = performance.now();
  const isManifestPath = /\.m3u8(?:\?|$)/i.test(path3);
  const isInitialHls = initial && isTurboHls(route);
  if (!initial && isManifestPath && req.method === "GET" && !range) {
    const ctrl2 = new AbortController();
    const closed2 = () => {
      if (!res.writableEnded) ctrl2.abort();
    };
    res.once("close", closed2);
    active++;
    try {
      const { rewritten, cacheState } = await loadValidatedMediaPlaylist(
        key,
        route,
        path3,
        ctrl2.signal,
        CHILD_MANIFEST_TIMEOUT_MS
      );
      if (ctrl2.signal.aborted || res.destroyed) throw new Error("Closed");
      const elapsedMs = performance.now() - startedAt;
      perfMonitor.recordTtfb(elapsedMs);
      perfMonitor.recordManifestDelivered(elapsedMs, cacheState === "hit");
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
      res.setHeader("X-Riffan-Media-Route", "turbostream");
      res.setHeader("X-Riffan-Turbo-Cache", cacheState);
      res.status(200).send(rewritten);
      return;
    } finally {
      res.off("close", closed2);
      active--;
    }
  }
  if (!initial && !isManifestPath && req.method === "GET" && !range) {
    const cachedInit = turboCache.get(initSegmentCacheScopeKey(route, path3));
    if (cachedInit) {
      const elapsedMs = performance.now() - startedAt;
      perfMonitor.recordTtfb(elapsedMs);
      perfMonitor.recordVerifiedMediaSegment(elapsedMs, cachedInit.byteLength, "mp4-bmff");
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Type", cachedInit.contentType);
      res.setHeader("Content-Length", String(cachedInit.byteLength));
      res.setHeader("X-Riffan-Media-Route", "turbostream");
      res.setHeader("X-Riffan-Turbo-Cache", "hit");
      res.status(200).send(cachedInit.body);
      return;
    }
  }
  const ctrl = new AbortController();
  const closed = () => {
    if (!res.writableEnded) ctrl.abort();
  };
  res.once("close", closed);
  const budget = initial ? ENTRY_TIMEOUT_MS : isManifestPath ? CHILD_MANIFEST_TIMEOUT_MS : CHILD_MEDIA_TIMEOUT_MS;
  let deadlineExpired = false;
  const timeout = setTimeout(() => {
    deadlineExpired = true;
    ctrl.abort();
  }, budget);
  timeout.unref?.();
  let upstream;
  let idleTimer;
  const resetIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => ctrl.abort(), 2e4);
    idleTimer.unref?.();
  };
  active++;
  try {
    upstream = await fetchGateway(path3, {
      method: req.method === "HEAD" ? "HEAD" : "GET",
      signal: ctrl.signal,
      range: range || void 0
    });
    if (!upstream.ok || range && upstream.status !== 206) {
      throw new Error("Gateway HTTP " + upstream.status);
    }
    const ct = (upstream.headers.get("content-type") || "").toLowerCase();
    const isManifest = ct.includes("mpegurl") || isManifestPath || isInitialHls;
    if (isManifest) {
      if (req.method === "HEAD" || range) throw new Error("Unsupported manifest request");
      const body = await readManifest(upstream);
      const rewritten = rewriteTurboManifest(
        body,
        path3,
        (child) => publicPrefix() + "/api/turbostream/media/" + sealTurboTicket(key, route, child)
      );
      if (isInitialHls) {
        const master = parseTurboMasterPlaylist(body, path3);
        if (master.unsupportedReason) {
          throw new Error(master.unsupportedReason);
        }
        if (master.isMaster) {
          clearTimeout(timeout);
          const primaryVariant = master.variants[0];
          if (!primaryVariant) throw new Error("Invalid HLS");
          const childResult = await loadValidatedMediaPlaylist(
            key,
            route,
            primaryVariant.path,
            ctrl.signal,
            5e3
          );
          if (childResult.initMapPath) {
            await probeInitialMediaSegment(route, childResult.initMapPath, true, ctrl.signal);
          } else if (childResult.firstSegmentPath) {
            await probeInitialMediaSegment(route, childResult.firstSegmentPath, false, ctrl.signal);
          }
        } else {
          const timeline = inspectTurboMediaPlaylist(body, path3);
          if (!timeline.valid) throw new Error("Invalid HLS");
          if (timeline.initMapPath) {
            clearTimeout(timeout);
            await probeInitialMediaSegment(route, timeline.initMapPath, true, ctrl.signal);
          } else if (timeline.firstSegmentPath) {
            clearTimeout(timeout);
            await probeInitialMediaSegment(route, timeline.firstSegmentPath, false, ctrl.signal);
          }
        }
      } else {
        const timeline = inspectTurboMediaPlaylist(body, path3);
        if (!timeline.valid) throw new Error("Invalid HLS");
      }
      if (ctrl.signal.aborted || res.destroyed) throw new Error("Closed");
      const elapsedMs = performance.now() - startedAt;
      perfMonitor.recordTtfb(elapsedMs);
      perfMonitor.recordManifestDelivered(elapsedMs, false);
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
      res.setHeader("X-Riffan-Media-Route", "turbostream");
      res.setHeader("X-Riffan-Turbo-Cache", "miss");
      res.status(200).send(rewritten);
      return;
    }
    if (!/^(?:video\/|audio\/|application\/octet-stream|text\/vtt)/i.test(ct)) {
      throw new Error("Non-media gateway response");
    }
    if (initial && route.kind === "vod-mp4" && !/^(?:video\/mp4|application\/octet-stream)/i.test(ct)) {
      throw new Error("Not MP4");
    }
    const encoding = upstream.headers.get("content-encoding");
    if (encoding && encoding !== "identity") throw new Error("Unexpected compression");
    const contentRange = upstream.headers.get("content-range");
    if (upstream.status === 206 && (!contentRange || !/^bytes \d+-\d+\/(?:\d+|\*)$/i.test(contentRange))) {
      throw new Error("Invalid range response");
    }
    if (req.method === "HEAD") {
      clearTimeout(timeout);
      if (ctrl.signal.aborted || res.destroyed) throw new Error("Closed");
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Type", ct);
      res.setHeader("X-Riffan-Media-Route", "turbostream");
      for (const header of ["content-length", "content-range", "accept-ranges"]) {
        const value = upstream.headers.get(header);
        if (value) res.setHeader(header, value);
      }
      res.status(upstream.status).end();
      return;
    }
    const bodyStream = upstream.body;
    if (!bodyStream) throw new Error("Missing media body");
    const { firstChunk, inspection, reader, doneAfterProbe } = await readLeadingProbeFromStream(
      bodyStream,
      {
        expectedKind: route.kind,
        contentType: ct,
        isPartialRange: upstream.status === 206
      }
    );
    clearTimeout(timeout);
    if (ctrl.signal.aborted || res.destroyed) {
      await reader.cancel().catch(() => void 0);
      throw new Error("Closed");
    }
    const ttfbMs = performance.now() - startedAt;
    perfMonitor.recordTtfb(ttfbMs);
    applyProxyCorsHeaders(res, getOrCreateRequestId(req));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Type", ct);
    res.setHeader("X-Riffan-Media-Route", "turbostream");
    res.setHeader("X-Riffan-Turbo-Cache", "bypass");
    for (const header of ["content-length", "content-range", "accept-ranges"]) {
      const value = upstream.headers.get(header);
      if (value) res.setHeader(header, value);
    }
    res.status(upstream.status);
    res.flushHeaders();
    resetIdle();
    let streamedBytes = 0;
    const watchdog = new Transform({
      transform(chunk, _encoding, callback) {
        resetIdle();
        streamedBytes += chunk.byteLength;
        callback(null, chunk);
      }
    });
    const sourceReadable = createPrefixedReadable(firstChunk, reader, doneAfterProbe);
    await pipeline(sourceReadable, watchdog, res, { signal: ctrl.signal });
    perfMonitor.recordVerifiedMediaSegment(
      performance.now() - startedAt,
      streamedBytes,
      inspection.container
    );
  } catch (error) {
    if (deadlineExpired) throw new Error("Gateway deadline");
    throw error;
  } finally {
    clearTimeout(timeout);
    clearTimeout(idleTimer);
    res.off("close", closed);
    if (upstream?.body && !upstream.body.locked) {
      await upstream.body.cancel().catch(() => void 0);
    }
    active--;
  }
}
async function handleTurboMedia(req, res) {
  const ticket = KEY ? openTurboTicket(KEY, String(req.params.ticket || "")) : null;
  const route = ticket ? routesById.get(ticket.id) : void 0;
  if (!ticket || !route || ticket.initial && ticket.path !== route.gatewayPath) {
    res.status(404).end();
    return;
  }
  const startedAt = performance.now();
  try {
    if (ticket.initial && await recovery.isCoolingDistributed(route.id)) {
      throw new Error("Gateway cooling");
    }
    await deliver(req, res, route, ticket.path, Boolean(ticket.initial));
    counters.deliveredResources++;
    transportRouter.recordOutcome(route.id, true, performance.now() - startedAt);
    if (ticket.initial) {
      recovery.recover(route.id);
      counters.successes++;
    }
  } catch (error) {
    const elapsedMs = performance.now() - startedAt;
    if (!res.destroyed && !req.aborted) {
      recordFailure(error);
      if (shouldPenalizeTurboFailure(error, false)) {
        recovery.fail(route.id);
        transportRouter.recordOutcome(route.id, false, elapsedMs);
      }
      counters.resourceFailures++;
    }
    if (res.headersSent || res.destroyed) {
      if (!res.destroyed) res.destroy();
      return;
    }
    if (ticket.initial) {
      counters.initialFallbacks++;
      perfMonitor.recordNodeLegacyFallback(elapsedMs);
      applyProxyCorsHeaders(res, getOrCreateRequestId(req));
      res.setHeader("Cache-Control", "private, no-store");
      const params = new URLSearchParams({ url: route.sourceUrl, turbo_bypass: "1" });
      const legacyPath = isTurboHls(route) ? "/api/hls-proxy" : "/api/ts-proxy/" + (route.kind === "vod-mp4" ? "segment.m4s" : "segment.ts");
      res.redirect(307, publicPrefix() + legacyPath + "?" + params.toString());
      return;
    }
    res.status(502).end();
  }
}

// server/turboEdgeServer.ts
var app = express();
app.disable("x-powered-by");
if (isRedisConfigured()) {
  void initializeRedis().catch(() => void 0);
}
app.use("/api/turbostream/media", (_req, res, next) => {
  res.setHeader("X-Riffan-Turbo-Edge", "1");
  next();
});
app.get("/health", (_req, res) => {
  const snap = getTurboStreamSnapshot();
  const ok = snap.enabled && snap.approvedRoutes > 0;
  res.status(ok ? 200 : 503).json({
    ok,
    role: "riffan-turbo-edge",
    approvedRoutes: snap.approvedRoutes,
    active: snap.active,
    coolingRoutes: snap.coolingRoutes,
    redisBreakerSyncReady: snap.redisBreakerSyncReady,
    cacheHitRatioPct: snap.cache.hitRatioPct,
    verifiedMediaSegments: snap.performance.mediaDelivery.verifiedMediaSegments,
    verifiedMediaBytes: snap.performance.mediaDelivery.verifiedMediaBytes
  });
});
app.get("/metrics", (_req, res) => {
  const snap = getTurboStreamSnapshot();
  res.setHeader("Cache-Control", "no-store");
  res.json({
    role: "riffan-turbo-edge",
    ...snap
  });
});
app.options("/api/turbostream/media/:ticket", (req, res) => {
  applyProxyCorsHeaders(res, getOrCreateRequestId(req));
  res.status(204).end();
});
app.get("/api/turbostream/media/:ticket", handleTurboMedia);
app.head("/api/turbostream/media/:ticket", handleTurboMedia);
app.use((_req, res) => {
  res.status(404).end();
});
var port = Math.max(1024, Math.min(65535, Number(process.env.TURBO_EDGE_PORT) || 3002));
var server = app.listen(port, "0.0.0.0");
var shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  server.close(() => {
    void Promise.allSettled([closeTurboGatewayPool(), closeRedis()]).finally(() => {
      process.exit(0);
    });
  });
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 1e4).unref();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
