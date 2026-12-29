import crypto from 'crypto';
import Redis, { type RedisOptions } from 'ioredis';
import { ENV } from '../config/env.ts';
import { emitStructuredLog } from '../utils/logger.ts';
import { redactSensitiveText } from '../services/observabilityService.ts';

export interface ResolvedRedisConfig {
  configured: boolean;
  source: 'redis_url' | 'redis_env' | 'none';
  host: string;
  port: number;
  username: string;
  db: number;
  tls: boolean;
  keyPrefix: string;
  connectTimeoutMs: number;
  commandTimeoutMs: number;
  connectionOptions: RedisOptions | null;
}

export interface RedisHealthSnapshot {
  configured: boolean;
  ready: boolean;
  mode: 'redis' | 'memory-fallback';
  source: ResolvedRedisConfig['source'];
  host: string | null;
  port: number | null;
  username: string | null;
  keyPrefix: string;
  lastConnectedAt: number | null;
  lastError: string | null;
  reconnectAttempts: number;
  lastLatencyMs: number | null;
  usedMemoryMb: number | null;
  connectedClients: number | null;
  totalCommands: number;
  failedCommands: number;
  fallbackHits: number;
  memoryCacheEntries: number;
  activeMemoryLocks: number;
}

export interface DistributedLockHandle {
  key: string;
  token: string;
  acquired: boolean;
  backend: 'redis' | 'memory';
}

interface MemoryCacheEntry {
  raw: string;
  bytes: number;
  expiresAt: number;
}

interface MemoryListEntry {
  items: string[];
  expiresAt: number;
}

interface MemoryLockEntry {
  token: string;
  expiresAt: number;
}

interface MemoryCounterEntry {
  count: number;
  expiresAt: number;
}

type ReadyListener = () => void | Promise<void>;

const MAX_MEMORY_CACHE_ENTRIES = 600;
const MAX_MEMORY_CACHE_BYTES = Math.max(
  4 * 1024 * 1024,
  (Number(process.env.REDIS_MEMORY_FALLBACK_MAX_MB) || 48) * 1024 * 1024
);
const MAX_REDIS_JSON_BYTES = Math.round(1.5 * 1024 * 1024);
const INFO_REFRESH_MIN_MS = 10_000;
let memoryCacheTotalBytes = 0;

function setMemoryCacheEntry(key: string, raw: string, expiresAt: number): void {
  const existing = memoryCache.get(key);
  if (existing) {
    memoryCacheTotalBytes = Math.max(0, memoryCacheTotalBytes - existing.bytes);
    memoryCache.delete(key);
  }
  const bytes = Buffer.byteLength(raw, 'utf8');
  memoryCache.set(key, { raw, bytes, expiresAt });
  memoryCacheTotalBytes += bytes;
}

function deleteMemoryCacheEntry(key: string): boolean {
  const existing = memoryCache.get(key);
  if (!existing) return false;
  memoryCacheTotalBytes = Math.max(0, memoryCacheTotalBytes - existing.bytes);
  return memoryCache.delete(key);
}

function touchMemoryCacheEntry(key: string, entry: MemoryCacheEntry): void {
  memoryCache.delete(key);
  memoryCache.set(key, entry);
}

function clearMemoryCache(): void {
  memoryCache.clear();
  memoryCacheTotalBytes = 0;
}

const LUA_RELEASE_LOCK = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
else
  return 0
end
`;

const LUA_EXTEND_LOCK = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("PEXPIRE", KEYS[1], ARGV[2])
else
  return 0
end
`;

const LUA_INCR_WINDOW = `
local count = redis.call("INCR", KEYS[1])
local pttl = redis.call("PTTL", KEYS[1])
if count == 1 or pttl < 0 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
  pttl = tonumber(ARGV[1])
end
return {count, pttl}
`;

const LUA_TURBO_BREAKER_TRIP = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local decayMs = tonumber(ARGV[2])
local baseMs = tonumber(ARGV[3])
local maxMs = tonumber(ARGV[4])
local raw = redis.call("GET", key)
local count = 0
local untilTs = 0
local lastFailure = 0
if raw then
  local ok, decoded = pcall(cjson.decode, raw)
  if ok and type(decoded) == "table" then
    count = tonumber(decoded["count"]) or 0
    untilTs = tonumber(decoded["until"]) or 0
    lastFailure = tonumber(decoded["lastFailure"]) or 0
  end
end
if lastFailure > 0 and (now - lastFailure) >= decayMs then
  count = 0
  untilTs = 0
  lastFailure = 0
end
if untilTs > now then
  return raw
end
count = math.min(5, count + 1)
local delay = math.min(maxMs, baseMs * (2 ^ (count - 1)))
local nextObj = cjson.encode({ count = count, ["until"] = now + delay, lastFailure = now })
redis.call("SET", key, nextObj, "PX", decayMs)
return nextObj
`;

const REDIS_CLOSE_TIMEOUT_MS = 2_000;

let sharedClient: Redis | null = null;
let initInFlight: Promise<boolean> | null = null;
let closeInFlight: Promise<void> | null = null;
let pingInFlight: Promise<number | null> | null = null;
let ready = false;
let closing = false;
let lastConnectedAt: number | null = null;
let lastError: string | null = null;
let reconnectAttempts = 0;
let lastLatencyMs: number | null = null;
let usedMemoryMb: number | null = null;
let connectedClients: number | null = null;
let lastInfoRefreshAt = 0;
let totalCommands = 0;
let failedCommands = 0;
let fallbackHits = 0;
let resolvedMeta: Omit<ResolvedRedisConfig, 'connectionOptions'> | null = null;

const readyListeners = new Set<ReadyListener>();
const memoryCache = new Map<string, MemoryCacheEntry>();
const memoryLists = new Map<string, MemoryListEntry>();
const memoryLocks = new Map<string, MemoryLockEntry>();
const memoryCounters = new Map<string, MemoryCounterEntry>();

function clampInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function getKeyPrefix(): string {
  const raw = resolvedMeta?.keyPrefix || ENV.redisKeyPrefix || 'riffan';
  return raw.replace(/:+$/, '') || 'riffan';
}

export function buildRedisKey(key: string): string {
  const cleanKey = key.replace(/^:+/, '');
  const prefix = getKeyPrefix();
  if (cleanKey.startsWith(`${prefix}:`)) return cleanKey;
  return `${prefix}:${cleanKey}`;
}

export function resolveRedisConfig(
  envSource: NodeJS.ProcessEnv = process.env
): ResolvedRedisConfig {
  const keyPrefix =
    String(envSource.REDIS_KEY_PREFIX || ENV.redisKeyPrefix || 'riffan')
      .trim()
      .replace(/:+$/, '') || 'riffan';
  const connectTimeoutMs = clampInt(
    envSource.REDIS_CONNECT_TIMEOUT_MS,
    ENV.redisConnectTimeoutMs,
    800,
    15_000
  );
  const commandTimeoutMs = clampInt(
    envSource.REDIS_COMMAND_TIMEOUT_MS,
    ENV.redisCommandTimeoutMs,
    500,
    12_000
  );

  const buildBaseOptions = (params: {
    host: string;
    port: number;
    username: string;
    password: string;
    db: number;
    tls: boolean;
  }): RedisOptions => ({
    host: params.host,
    port: params.port,
    username: params.username || undefined,
    password: params.password || undefined,
    db: params.db,
    ...(params.tls ? { tls: {} } : {}),
    lazyConnect: true,
    enableOfflineQueue: false,
    enableAutoPipelining: true,
    maxRetriesPerRequest: 2,
    connectTimeout: connectTimeoutMs,
    commandTimeout: commandTimeoutMs,
    keepAlive: 10_000,
    retryStrategy(times: number): number | null {
      if (closing || process.env.VITEST || process.env.NODE_ENV === 'test') return null;
      reconnectAttempts = times;
      const baseDelay = Math.min(30_000, Math.round(1_500 * Math.pow(1.6, Math.min(times - 1, 7))));
      const jitterFactor = 0.8 + Math.random() * 0.4; // ±20% jitter
      return Math.max(250, Math.round(baseDelay * jitterFactor));
    },
  });

  const directUrl = String(envSource.REDIS_URL || '').trim();
  if (directUrl) {
    let parsedHost = '';
    let parsedPort = 6379;
    let parsedUser = 'default';
    let parsedPass = '';
    let parsedDb = 0;
    let tlsEnabled = false;
    try {
      const parsed = new URL(directUrl);
      tlsEnabled = parsed.protocol === 'rediss:';
      parsedHost = parsed.hostname;
      parsedPort = Number(parsed.port || 6379) || 6379;
      parsedUser = decodeURIComponent(parsed.username || '') || 'default';
      parsedPass = decodeURIComponent(parsed.password || '');
      const dbSegment = parsed.pathname.replace(/^\/+/, '');
      if (/^\d+$/.test(dbSegment)) {
        parsedDb = Number.parseInt(dbSegment, 10);
      }
    } catch {
      return {
        configured: false,
        source: 'none',
        host: '',
        port: 6379,
        username: 'default',
        db: 0,
        tls: false,
        keyPrefix,
        connectTimeoutMs,
        commandTimeoutMs,
        connectionOptions: null,
      };
    }

    if (!parsedHost) {
      return {
        configured: false,
        source: 'none',
        host: '',
        port: 6379,
        username: 'default',
        db: 0,
        tls: false,
        keyPrefix,
        connectTimeoutMs,
        commandTimeoutMs,
        connectionOptions: null,
      };
    }

    return {
      configured: true,
      source: 'redis_url',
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
        tls: tlsEnabled,
      }),
    };
  }

  const host = String(envSource.REDIS_HOST || '').trim();
  if (host) {
    const port = clampInt(envSource.REDIS_PORT, 6379, 1, 65535);
    const username = String(envSource.REDIS_USER || 'default').trim() || 'default';
    const password = String(envSource.REDIS_PASSWORD || '').trim();
    const db = clampInt(envSource.REDIS_DB, 0, 0, 15);
    const tls = String(envSource.REDIS_TLS || '').trim() === '1';

    return {
      configured: true,
      source: 'redis_env',
      host,
      port,
      username,
      db,
      tls,
      keyPrefix,
      connectTimeoutMs,
      commandTimeoutMs,
      connectionOptions: buildBaseOptions({ host, port, username, password, db, tls }),
    };
  }

  return {
    configured: false,
    source: 'none',
    host: '',
    port: 6379,
    username: 'default',
    db: 0,
    tls: false,
    keyPrefix,
    connectTimeoutMs,
    commandTimeoutMs,
    connectionOptions: null,
  };
}

export function isRedisConfigured(): boolean {
  return resolveRedisConfig().configured;
}

export function isRedisReady(): boolean {
  return ready && sharedClient !== null && sharedClient.status === 'ready';
}

function getRedisClient(): Redis | null {
  return isRedisReady() ? sharedClient : null;
}

export function onRedisReady(listener: ReadyListener): () => void {
  readyListeners.add(listener);
  if (isRedisReady()) {
    void Promise.resolve(listener()).catch(() => {});
  }
  return () => {
    readyListeners.delete(listener);
  };
}

async function notifyReadyListeners(): Promise<void> {
  for (const listener of Array.from(readyListeners)) {
    try {
      await listener();
    } catch {
      // isolate listener failures
    }
  }
}

const MAX_MEMORY_LISTS = 120;
const MAX_MEMORY_COUNTERS = 1000;

function evictExpiredMemoryEntries(): void {
  const now = Date.now();
  if (memoryCache.size > MAX_MEMORY_CACHE_ENTRIES || memoryCacheTotalBytes > MAX_MEMORY_CACHE_BYTES) {
    for (const [k, v] of memoryCache.entries()) {
      if (v.expiresAt <= now) {
        deleteMemoryCacheEntry(k);
      }
      if (memoryCache.size <= MAX_MEMORY_CACHE_ENTRIES && memoryCacheTotalBytes <= MAX_MEMORY_CACHE_BYTES) {
        break;
      }
    }
    while (memoryCache.size > MAX_MEMORY_CACHE_ENTRIES || memoryCacheTotalBytes > MAX_MEMORY_CACHE_BYTES) {
      const oldestKey = memoryCache.keys().next().value;
      if (!oldestKey) break;
      deleteMemoryCacheEntry(oldestKey);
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

export async function pingRedisAndRefreshInfo(force = false): Promise<number | null> {
  const client = getRedisClient();
  if (!client) return null;
  const now = Date.now();
  if (!force && now - lastInfoRefreshAt < INFO_REFRESH_MIN_MS && lastLatencyMs !== null) {
    return lastLatencyMs;
  }
  if (pingInFlight) return pingInFlight;

  pingInFlight = (async (): Promise<number | null> => {
    lastInfoRefreshAt = Date.now();
    const t0 = Date.now();
    totalCommands += 1;
    try {
      const pipe = client.pipeline();
      pipe.ping();
      pipe.info('memory');
      pipe.info('clients');
      const results = await pipe.exec();
      if (!results || results.length < 1) {
        throw new Error('Redis health pipeline returned empty');
      }
      const [pingErr] = results[0] || [];
      if (pingErr) {
        throw pingErr;
      }
      lastLatencyMs = Date.now() - t0;
      lastError = null;

      const [memErr, memRes] = results[1] || [];
      if (!memErr && typeof memRes === 'string') {
        const memMatch = memRes.match(/used_memory:(\d+)/);
        if (memMatch) {
          usedMemoryMb = Number((Number(memMatch[1]) / (1024 * 1024)).toFixed(2));
        }
      }

      const [clientsErr, clientsRes] = results[2] || [];
      if (!clientsErr && typeof clientsRes === 'string') {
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

export async function initializeRedis(): Promise<boolean> {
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
    commandTimeoutMs: cfg.commandTimeoutMs,
  };

  if (!cfg.configured || !cfg.connectionOptions) {
    ready = false;
    lastError = null;
    return false;
  }

  const runInit = async (): Promise<boolean> => {
    const t0 = Date.now();
    const client = new Redis(cfg.connectionOptions!);

    client.on('ready', () => {
      if (closing) {
        try {
          client.disconnect(false);
        } catch {
          // ignore
        }
        return;
      }
      ready = true;
      lastError = null;
      reconnectAttempts = 0;
      lastConnectedAt = Date.now();
      emitStructuredLog({
        level: 'info',
        component: 'redis',
        message: 'redis_connection_ready',
        context: { source: cfg.source, host: cfg.host, port: cfg.port, keyPrefix: cfg.keyPrefix },
      });
      void pingRedisAndRefreshInfo(true);
      void notifyReadyListeners();
    });

    client.on('close', () => {
      if (sharedClient === client) ready = false;
    });

    client.on('end', () => {
      if (sharedClient === client) ready = false;
    });

    client.on('error', (err: Error) => {
      const safeErr = redactSensitiveText(err.message || 'Redis client error');
      const changed = lastError !== safeErr;
      lastError = safeErr;
      if (changed) {
        emitStructuredLog({
          level: 'warn',
          component: 'redis',
          message: 'redis_client_error_using_memory_fallback',
          context: { host: cfg.host, port: cfg.port, error: safeErr },
        });
      }
    });

    const previousClient = sharedClient;
    sharedClient = client;
    if (previousClient && previousClient !== client) {
      try {
        previousClient.disconnect(false);
      } catch {
        // ignore old teardown error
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
          // ignore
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
          // ignore
        }
        return false;
      }
      ready = client.status === 'ready';
      if (ready) {
        lastConnectedAt = Date.now();
        lastError = null;
        emitStructuredLog({
          level: 'info',
          component: 'redis',
          durationMs: Date.now() - t0,
          message: 'redis_connected_and_ready',
          context: { source: cfg.source, host: cfg.host, port: cfg.port, pingMs, usedMemoryMb },
        });
      }
      return ready;
    } catch (err) {
      const safeErr = redactSensitiveText(err instanceof Error ? err.message : String(err));
      ready = false;
      lastError = safeErr;
      emitStructuredLog({
        level: 'warn',
        component: 'redis',
        durationMs: Date.now() - t0,
        message: 'redis_connect_failed_using_memory_fallback',
        context: { host: cfg.host, port: cfg.port, error: safeErr },
      });
      return false;
    } finally {
      initInFlight = null;
    }
  };

  initInFlight = runInit();
  return initInFlight;
}

export async function redisGetJson<T>(key: string): Promise<T | null> {
  const fullKey = buildRedisKey(key);
  const client = getRedisClient();
  if (client) {
    const t0 = Date.now();
    totalCommands += 1;
    let raw: string | null = null;
    let redisOk = false;
    try {
      raw = await client.get(fullKey);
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
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    }
  } else {
    fallbackHits += 1;
  }

  const entry = memoryCache.get(fullKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    deleteMemoryCacheEntry(fullKey);
    return null;
  }
  // Refresh LRU recency order
  touchMemoryCacheEntry(fullKey, entry);
  try {
    return JSON.parse(entry.raw) as T;
  } catch {
    deleteMemoryCacheEntry(fullKey);
    return null;
  }
}

export async function redisSetJson(
  key: string,
  value: unknown,
  ttlSeconds = 300
): Promise<boolean> {
  const fullKey = buildRedisKey(key);
  const safeTtlSec = Math.max(5, Math.min(7 * 86_400, Math.round(ttlSeconds)));
  let raw: string;
  try {
    raw = JSON.stringify(value);
  } catch {
    return false;
  }
  if (Buffer.byteLength(raw, 'utf8') > MAX_REDIS_JSON_BYTES) {
    return false;
  }

  const client = getRedisClient();
  if (client) {
    const t0 = Date.now();
    totalCommands += 1;
    try {
      await client.set(fullKey, raw, 'EX', safeTtlSec);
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

  // Refresh LRU recency order with byte-bounded eviction
  setMemoryCacheEntry(fullKey, raw, Date.now() + safeTtlSec * 1000);
  evictExpiredMemoryEntries();
  return true;
}

export async function redisDel(key: string): Promise<void> {
  const fullKey = buildRedisKey(key);
  deleteMemoryCacheEntry(fullKey);
  memoryLists.delete(fullKey);
  const client = getRedisClient();
  if (!client) return;
  totalCommands += 1;
  try {
    await client.del(fullKey);
    lastError = null;
  } catch (err) {
    failedCommands += 1;
    lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
  }
}

export async function redisGetRawJson<T>(exactKey: string): Promise<T | null> {
  const cleanKey = String(exactKey || '').trim();
  if (!cleanKey) return null;
  const client = getRedisClient();
  if (client) {
    const t0 = Date.now();
    totalCommands += 1;
    let raw: string | null = null;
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
        return JSON.parse(raw) as T;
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
    deleteMemoryCacheEntry(cleanKey);
    return null;
  }
  touchMemoryCacheEntry(cleanKey, entry);
  try {
    return JSON.parse(entry.raw) as T;
  } catch {
    deleteMemoryCacheEntry(cleanKey);
    return null;
  }
}

export async function redisSetRawJson(
  exactKey: string,
  value: unknown,
  ttlSeconds = 300
): Promise<boolean> {
  const cleanKey = String(exactKey || '').trim();
  if (!cleanKey) return false;
  const safeTtlSec = Math.max(5, Math.min(7 * 86_400, Math.round(ttlSeconds)));
  let raw: string;
  try {
    raw = JSON.stringify(value);
  } catch {
    return false;
  }
  if (Buffer.byteLength(raw, 'utf8') > MAX_REDIS_JSON_BYTES) {
    return false;
  }

  const client = getRedisClient();
  if (client) {
    const t0 = Date.now();
    totalCommands += 1;
    try {
      await client.set(cleanKey, raw, 'EX', safeTtlSec);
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

  setMemoryCacheEntry(cleanKey, raw, Date.now() + safeTtlSec * 1000);
  evictExpiredMemoryEntries();
  return true;
}

export async function redisDelRaw(exactKey: string): Promise<void> {
  const cleanKey = String(exactKey || '').trim();
  if (!cleanKey) return;
  deleteMemoryCacheEntry(cleanKey);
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

export async function redisDelByPatternRaw(pattern: string, maxKeys = 500): Promise<number> {
  const cleanPattern = String(pattern || '').trim();
  if (!cleanPattern) return 0;
  const prefix = cleanPattern.endsWith('*') ? cleanPattern.slice(0, -1) : cleanPattern;
  let removed = 0;

  for (const key of Array.from(memoryCache.keys())) {
    if (prefix ? key.startsWith(prefix) : key === cleanPattern) {
      deleteMemoryCacheEntry(key);
      removed += 1;
    }
  }

  const client = getRedisClient();
  if (!client) return removed;

  try {
    let cursor = '0';
    let scannedDeleted = 0;
    do {
      totalCommands += 1;
      const [nextCursor, keys] = await client.scan(cursor, 'MATCH', cleanPattern, 'COUNT', 100);
      cursor = nextCursor;
      if (keys.length > 0) {
        const toDel = keys.slice(0, Math.max(1, maxKeys - scannedDeleted));
        if (toDel.length > 0) {
          totalCommands += 1;
          await client.del(...toDel);
          scannedDeleted += toDel.length;
        }
      }
      if (scannedDeleted >= maxKeys) break;
    } while (cursor !== '0');
    lastError = null;
    return Math.max(removed, scannedDeleted);
  } catch (err) {
    failedCommands += 1;
    lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
    return removed;
  }
}

export async function redisAcquireRawLock(
  exactKey: string,
  ttlMs: number
): Promise<DistributedLockHandle> {
  const cleanKey = String(exactKey || '').trim();
  const safeTtlMs = Math.max(2_000, Math.round(ttlMs));
  const token = `${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const client = getRedisClient();

  if (client) {
    const t0 = Date.now();
    totalCommands += 1;
    try {
      const res = await client.set(cleanKey, token, 'PX', safeTtlMs, 'NX');
      lastLatencyMs = Date.now() - t0;
      lastError = null;
      return { key: cleanKey, token, acquired: res === 'OK', backend: 'redis' };
    } catch (err) {
      failedCommands += 1;
      fallbackHits += 1;
      lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
    }
  } else {
    fallbackHits += 1;
  }

  const now = Date.now();
  for (const [k, v] of memoryLocks.entries()) {
    if (v.expiresAt <= now) memoryLocks.delete(k);
  }
  const existing = memoryLocks.get(cleanKey);
  if (existing && existing.expiresAt > now) {
    return { key: cleanKey, token, acquired: false, backend: 'memory' };
  }
  memoryLocks.set(cleanKey, { token, expiresAt: now + safeTtlMs });
  return { key: cleanKey, token, acquired: true, backend: 'memory' };
}

export async function redisScanRawKeyCounts(
  prefix: string,
  maxScan = 1000
): Promise<{ total: number; bySegment: Record<string, number> }> {
  const bySegment: Record<string, number> = {};
  let total = 0;
  const cleanPrefix = String(prefix || 'riffantv:v1:').trim();
  const client = getRedisClient();

  const tallyKey = (key: string) => {
    total += 1;
    const rest = key.startsWith(cleanPrefix) ? key.slice(cleanPrefix.length) : key;
    const seg = rest.split(':')[0] || 'other';
    bySegment[seg] = (bySegment[seg] || 0) + 1;
  };

  if (client) {
    try {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await client.scan(cursor, 'MATCH', `${cleanPrefix}*`, 'COUNT', 200);
        cursor = nextCursor;
        for (const k of keys) {
          tallyKey(k);
          if (total >= maxScan) break;
        }
        if (total >= maxScan) break;
      } while (cursor !== '0');
      return { total, bySegment };
    } catch {
      // fall through to memory keys
    }
  }

  const now = Date.now();
  for (const [k, v] of memoryCache.entries()) {
    if (v.expiresAt > now && k.startsWith(cleanPrefix)) {
      tallyKey(k);
    }
  }
  return { total, bySegment };
}

export async function redisRpushTrim(
  key: string,
  value: unknown,
  maxItems = 120,
  ttlSeconds = 600
): Promise<boolean> {
  const fullKey = buildRedisKey(key);
  const safeMax = Math.max(1, Math.min(500, Math.round(maxItems)));
  const safeTtlSec = Math.max(10, Math.min(7 * 86_400, Math.round(ttlSeconds)));
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return false;
  }

  const client = getRedisClient();
  if (client) {
    const t0 = Date.now();
    totalCommands += 1;
    try {
      const pipe = client.pipeline();
      pipe.rpush(fullKey, serialized);
      pipe.ltrim(fullKey, -safeMax, -1);
      pipe.expire(fullKey, safeTtlSec);
      const results = await pipe.exec();
      if (!results) {
        throw new Error('Redis pipeline returned null');
      }
      for (const [cmdErr] of results) {
        if (cmdErr) {
          throw cmdErr;
        }
      }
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

  const now = Date.now();
  const existing = memoryLists.get(fullKey);
  const items = existing && existing.expiresAt > now ? existing.items : [];
  items.push(serialized);
  const trimmed = items.length > safeMax ? items.slice(-safeMax) : items;
  memoryLists.set(fullKey, { items: trimmed, expiresAt: now + safeTtlSec * 1000 });
  evictExpiredMemoryEntries();
  return true;
}

export async function redisLrangeJson<T>(key: string, start = -40, stop = -1): Promise<T[]> {
  const fullKey = buildRedisKey(key);
  const client = getRedisClient();
  if (client) {
    const t0 = Date.now();
    totalCommands += 1;
    try {
      const rawItems = await client.lrange(fullKey, start, stop);
      lastLatencyMs = Date.now() - t0;
      lastError = null;
      const parsed: T[] = [];
      for (const item of rawItems) {
        try {
          parsed.push(JSON.parse(item) as T);
        } catch {
          // skip malformed
        }
      }
      return parsed;
    } catch (err) {
      failedCommands += 1;
      fallbackHits += 1;
      lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
    }
  } else {
    fallbackHits += 1;
  }

  const entry = memoryLists.get(fullKey);
  if (!entry || entry.expiresAt <= Date.now()) {
    memoryLists.delete(fullKey);
    return [];
  }
  const len = entry.items.length;
  const normStart = start < 0 ? Math.max(0, len + start) : Math.min(len, start);
  const normStop = stop < 0 ? Math.max(-1, len + stop) : Math.min(len - 1, stop);
  if (normStart > normStop) return [];
  const slice = entry.items.slice(normStart, normStop + 1);
  const out: T[] = [];
  for (const item of slice) {
    try {
      out.push(JSON.parse(item) as T);
    } catch {
      // skip malformed
    }
  }
  return out;
}

export async function redisAcquireLock(
  lockKey: string,
  ttlMs: number
): Promise<DistributedLockHandle> {
  const fullKey = buildRedisKey(lockKey);
  const safeTtlMs = Math.max(2_000, Math.round(ttlMs));
  const token = `${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const client = getRedisClient();

  if (client) {
    const t0 = Date.now();
    totalCommands += 1;
    try {
      const res = await client.set(fullKey, token, 'PX', safeTtlMs, 'NX');
      lastLatencyMs = Date.now() - t0;
      lastError = null;
      return { key: fullKey, token, acquired: res === 'OK', backend: 'redis' };
    } catch (err) {
      failedCommands += 1;
      fallbackHits += 1;
      lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
    }
  } else {
    fallbackHits += 1;
  }

  const now = Date.now();
  for (const [k, v] of memoryLocks.entries()) {
    if (v.expiresAt <= now) memoryLocks.delete(k);
  }
  const existing = memoryLocks.get(fullKey);
  if (existing && existing.expiresAt > now) {
    return { key: fullKey, token, acquired: false, backend: 'memory' };
  }
  memoryLocks.set(fullKey, { token, expiresAt: now + safeTtlMs });
  return { key: fullKey, token, acquired: true, backend: 'memory' };
}

export async function redisExtendLock(
  handle: DistributedLockHandle,
  ttlMs: number
): Promise<boolean> {
  const safeTtlMs = Math.max(2_000, Math.round(ttlMs));
  if (handle.backend === 'redis') {
    const client = getRedisClient();
    if (!client) return false;
    totalCommands += 1;
    try {
      const res = await client.eval(LUA_EXTEND_LOCK, 1, handle.key, handle.token, String(safeTtlMs));
      lastError = null;
      return Number(res) === 1;
    } catch (err) {
      failedCommands += 1;
      lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
      return false;
    }
  }
  const existing = memoryLocks.get(handle.key);
  if (!existing || existing.token !== handle.token) return false;
  existing.expiresAt = Date.now() + safeTtlMs;
  return true;
}

export async function redisReleaseLock(handle: DistributedLockHandle): Promise<boolean> {
  if (handle.backend === 'redis') {
    const client = getRedisClient();
    if (!client) return false;
    totalCommands += 1;
    try {
      const res = await client.eval(LUA_RELEASE_LOCK, 1, handle.key, handle.token);
      lastError = null;
      return Number(res) === 1;
    } catch (err) {
      failedCommands += 1;
      lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
      return false;
    }
  }
  const existing = memoryLocks.get(handle.key);
  if (!existing || existing.token !== handle.token) return false;
  memoryLocks.delete(handle.key);
  return true;
}

export async function redisIncrWindow(
  key: string,
  windowMs: number
): Promise<{ count: number; ttlMs: number; backend: 'redis' | 'memory' }> {
  const fullKey = buildRedisKey(key);
  const safeWindowMs = Math.max(1_000, Math.round(windowMs));
  const client = getRedisClient();
  if (client) {
    const t0 = Date.now();
    totalCommands += 1;
    try {
      const raw = (await client.eval(
        LUA_INCR_WINDOW,
        1,
        fullKey,
        String(safeWindowMs)
      )) as [number | string, number | string];
      const count = Number(raw?.[0]) || 1;
      const pttl = Number(raw?.[1]);
      lastLatencyMs = Date.now() - t0;
      lastError = null;
      return {
        count,
        ttlMs: Number.isFinite(pttl) && pttl > 0 ? pttl : safeWindowMs,
        backend: 'redis',
      };
    } catch (err) {
      failedCommands += 1;
      fallbackHits += 1;
      lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
    }
  } else {
    fallbackHits += 1;
  }

  const now = Date.now();
  const existing = memoryCounters.get(fullKey);
  if (!existing || existing.expiresAt <= now) {
    memoryCounters.set(fullKey, { count: 1, expiresAt: now + safeWindowMs });
    evictExpiredMemoryEntries();
    return { count: 1, ttlMs: safeWindowMs, backend: 'memory' };
  }
  existing.count += 1;
  return { count: existing.count, ttlMs: Math.max(1, existing.expiresAt - now), backend: 'memory' };
}

export async function redisAtomicTurboBreakerTrip<T>(
  exactKey: string,
  params: { now: number; decayMs: number; baseMs: number; maxMs: number; timeoutMs?: number }
): Promise<T | null> {
  const cleanKey = String(exactKey || '').trim();
  if (!cleanKey) return null;
  const client = getRedisClient();
  if (!client) return null;

  const timeoutMs = Math.max(25, Math.min(500, params.timeoutMs ?? 120));
  const t0 = Date.now();
  totalCommands += 1;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const raw = await Promise.race([
      client.eval(
        LUA_TURBO_BREAKER_TRIP,
        1,
        cleanKey,
        String(params.now),
        String(params.decayMs),
        String(params.baseMs),
        String(params.maxMs)
      ),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
        timer.unref?.();
      }),
    ]);
    if (typeof raw !== 'string') return null;
    lastLatencyMs = Date.now() - t0;
    lastError = null;
    return JSON.parse(raw) as T;
  } catch (err) {
    failedCommands += 1;
    fallbackHits += 1;
    lastError = redactSensitiveText(err instanceof Error ? err.message : String(err));
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function getRedisHealthSnapshot(): RedisHealthSnapshot {
  const now = Date.now();
  for (const [k, v] of memoryLocks.entries()) {
    if (v.expiresAt <= now) memoryLocks.delete(k);
  }
  const cfg = resolvedMeta || resolveRedisConfig();
  const isReadyNow = isRedisReady();
  return {
    configured: cfg.configured,
    ready: isReadyNow,
    mode: isReadyNow ? 'redis' : 'memory-fallback',
    source: cfg.source,
    host: cfg.configured ? cfg.host : null,
    port: cfg.configured ? cfg.port : null,
    username: cfg.configured ? cfg.username : null,
    keyPrefix: cfg.keyPrefix,
    lastConnectedAt,
    lastError,
    reconnectAttempts,
    lastLatencyMs,
    usedMemoryMb,
    connectedClients,
    totalCommands,
    failedCommands,
    fallbackHits,
    memoryCacheEntries: memoryCache.size,
    activeMemoryLocks: memoryLocks.size,
  };
}

export async function closeRedis(): Promise<void> {
  closing = true;
  if (closeInFlight) return closeInFlight;

  const runClose = async (): Promise<void> => {
    const client = sharedClient;
    sharedClient = null;
    ready = false;
    if (!client) return;

    if (client.status === 'ready') {
      let timer: ReturnType<typeof setTimeout> | null = null;
      let timedOut = false;
      try {
        await Promise.race([
          client.quit().catch(() => {
            try {
              client.disconnect(false);
            } catch {
              // ignore
            }
          }),
          new Promise<void>((resolve) => {
            timer = setTimeout(() => {
              timedOut = true;
              resolve();
            }, REDIS_CLOSE_TIMEOUT_MS);
            timer.unref?.();
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (timedOut) {
        try {
          client.disconnect(false);
        } catch {
          // ignore
        }
      }
    } else {
      try {
        client.disconnect(false);
      } catch {
        // ignore
      }
    }
  };

  closeInFlight = runClose().finally(() => {
    closeInFlight = null;
  });
  return closeInFlight;
}

export async function resetRedisForTest(): Promise<void> {
  await closeRedis();
  closing = false;
  initInFlight = null;
  closeInFlight = null;
  pingInFlight = null;
  lastConnectedAt = null;
  lastError = null;
  reconnectAttempts = 0;
  lastLatencyMs = null;
  usedMemoryMb = null;
  connectedClients = null;
  lastInfoRefreshAt = 0;
  totalCommands = 0;
  failedCommands = 0;
  fallbackHits = 0;
  resolvedMeta = null;
  clearMemoryCache();
  memoryLists.clear();
  memoryLocks.clear();
  memoryCounters.clear();
}

export function getRedisMemoryCacheStats() {
  return {
    entries: memoryCache.size,
    totalBytes: memoryCacheTotalBytes,
    maxEntries: MAX_MEMORY_CACHE_ENTRIES,
    maxBytes: MAX_MEMORY_CACHE_BYTES,
  };
}

// One-use grants must never switch to a stale in-memory copy during a Redis outage.
export async function exchangeExpiringJson(
  key: string, expected: object | null, next: object | null, ttlSeconds: number
): Promise<boolean> {
  const full = buildRedisKey(key);
  const old = expected === null ? '' : JSON.stringify(expected);
  const value = next === null ? '' : JSON.stringify(next);
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 1 || Buffer.byteLength(value) > MAX_REDIS_JSON_BYTES) return false;
  const client = getRedisClient();
  if (client) {
    return (await client.eval(`
      if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return 0 end
      if ARGV[2] == '' then redis.call('DEL', KEYS[1])
      else redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3]) end
      return 1
    `, 1, full, old, value, ttlSeconds)) === 1;
  }
  if (isRedisConfigured()) throw new Error('Redis unavailable');
  const current = memoryCache.get(full);
  if ((current && current.expiresAt > Date.now() ? current.raw : '') !== old) return false;
  if (value) setMemoryCacheEntry(full, value, Date.now() + ttlSeconds * 1000);
  else deleteMemoryCacheEntry(full);
  evictExpiredMemoryEntries();
  return true;
}
