import { isPostgresReady } from '../db/postgresClient.ts';
import {
  isRedisConfigured,
  isRedisReady,
  redisGetJson,
  redisLrangeJson,
  redisRpushTrim,
  redisSetJson,
} from '../db/redisClient.ts';
import { loadAppKvFromPostgres, upsertAppKvInPostgres } from '../db/repositories.ts';
import { logger } from '../utils/logger.ts';
import {
  deleteDataFile,
  readJsonFile,
  readJsonFileSync,
  safeFileKey,
  writeJsonFileAtomic,
} from './localDataStore.ts';

/**
 * Unified Room, KV, and Smart TV Pairing Persistence Adapter
 *
 * Priority:
 *  1. Native Redis 8 (ioredis) for fast TTL cache & real-time lists (with memory fallback)
 *  2. PostgreSQL 18 (`app_kv_state`) for durable cross-restart KV persistence
 *  3. Optional legacy Upstash REST (if explicitly configured)
 *  4. Local atomic JSON files under DATA_DIR
 */
const UPSTASH_URL = String(
  process.env.UPSTASH_REDIS_REST_URL || process.env.REDIS_REST_URL || ''
)
  .trim()
  .replace(/\/+$/, '');
const UPSTASH_TOKEN = String(
  process.env.UPSTASH_REDIS_REST_TOKEN || process.env.REDIS_REST_TOKEN || ''
).trim();

const ROOMS_SNAPSHOT_REL_PATH = 'rooms.json';

interface LocalKvEnvelope<T> {
  value: T;
  expiresAt: number | null;
}

function isUpstashRestEnabled(): boolean {
  return Boolean(UPSTASH_URL && UPSTASH_TOKEN);
}

export function isDistributedStoreEnabled(): boolean {
  return isRedisReady() || isRedisConfigured() || isPostgresReady() || isUpstashRestEnabled();
}

async function redisRestCommand<T = unknown>(args: Array<string | number>): Promise<T | null> {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return null;
  try {
    const res = await fetch(UPSTASH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: T };
    return data.result ?? null;
  } catch (err) {
    logger.debug({ err }, 'distributed_store_redis_rest_error');
    return null;
  }
}

function kvRelPath(key: string): string {
  return `kv/${safeFileKey(key)}.json`;
}

const EPHEMERAL_REDIS_ONLY_PREFIXES = [
  'channel-health:',
  'qoe:',
  'extract:',
  'tvpair:',
  'tvtoken:',
  'catalog:',
  'sports:',
] as const;

interface PendingPgKvUpsert {
  value: unknown;
  ttlSeconds: number;
}

const MAX_PG_KV_BYTES = 160_000;
const inFlightPgKvUpserts = new Map<string, Promise<void>>();
const pendingPgKvUpserts = new Map<string, PendingPgKvUpsert>();

function schedulePgKvUpsert(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const existing = inFlightPgKvUpserts.get(key);
  if (existing) {
    pendingPgKvUpserts.set(key, { value, ttlSeconds });
    return existing;
  }

  const drainLoop = (async () => {
    let currentValue = value;
    let currentTtl = ttlSeconds;
    for (;;) {
      await upsertAppKvInPostgres(key, currentValue, currentTtl).catch(() => false);
      const next = pendingPgKvUpserts.get(key);
      if (!next) break;
      pendingPgKvUpserts.delete(key);
      currentValue = next.value;
      currentTtl = next.ttlSeconds;
    }
  })().finally(() => {
    inFlightPgKvUpserts.delete(key);
    const latePending = pendingPgKvUpserts.get(key);
    if (latePending) {
      pendingPgKvUpserts.delete(key);
      void schedulePgKvUpsert(key, latePending.value, latePending.ttlSeconds);
    }
  });

  inFlightPgKvUpserts.set(key, drainLoop);
  return drainLoop;
}

function isEphemeralCacheKey(key: string): boolean {
  return EPHEMERAL_REDIS_ONLY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function estimateSerializedBytes(value: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(value), 'utf8');
  } catch {
    return MAX_PG_KV_BYTES + 1;
  }
}

export async function saveDistributedKey(
  key: string,
  value: unknown,
  ttlSeconds = 86400
): Promise<void> {
  const redisReady = isRedisReady();
  await redisSetJson(`kv:${key}`, value, ttlSeconds).catch(() => {});

  const isEphemeral = isEphemeralCacheKey(key);
  const shouldPersistInPostgres =
    isPostgresReady() &&
    !(redisReady && isEphemeral) &&
    estimateSerializedBytes(value) <= MAX_PG_KV_BYTES;

  if (shouldPersistInPostgres) {
    await schedulePgKvUpsert(key, value, ttlSeconds);
  }

  if (isUpstashRestEnabled()) {
    await redisRestCommand(['SET', `naimcine:${key}`, JSON.stringify(value), 'EX', ttlSeconds]);
  }

  if (process.env.VITEST) return;
  if (redisReady && isEphemeral) return;
  const expiresAt =
    Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
  const envelope: LocalKvEnvelope<unknown> = { value, expiresAt };
  await writeJsonFileAtomic(kvRelPath(key), envelope, { mode: 0o600 }).catch((err) => {
    logger.debug({ err, key }, 'local_kv_write_failed');
  });
}

export async function loadDistributedKey<T = unknown>(key: string): Promise<T | null> {
  const cached = await redisGetJson<T>(`kv:${key}`).catch(() => null);
  if (cached !== null) return cached;

  const skipPgLookup = isRedisReady() && isEphemeralCacheKey(key);
  if (isPostgresReady() && !skipPgLookup) {
    const pgVal = await loadAppKvFromPostgres<T>(key).catch(() => null);
    if (pgVal !== null) {
      void redisSetJson(`kv:${key}`, pgVal, 600).catch(() => {});
      return pgVal;
    }
  }

  if (isUpstashRestEnabled()) {
    const raw = await redisRestCommand<string>(['GET', `naimcine:${key}`]);
    if (raw && typeof raw === 'string') {
      try {
        return JSON.parse(raw) as T;
      } catch {
        // fall through to local disk
      }
    }
  }

  if (process.env.VITEST) return null;
  const rel = kvRelPath(key);
  const envelope = await readJsonFile<LocalKvEnvelope<T> | null>(rel, null);
  if (!envelope || typeof envelope !== 'object' || !('value' in envelope)) return null;
  if (typeof envelope.expiresAt === 'number' && Date.now() > envelope.expiresAt) {
    void deleteDataFile(rel);
    return null;
  }
  return envelope.value;
}

export async function pushDistributedList(
  key: string,
  value: unknown,
  maxItems = 120,
  ttlSeconds = 300
): Promise<boolean> {
  const pushed = await redisRpushTrim(`list:${key}`, value, maxItems, ttlSeconds).catch(
    () => false
  );
  if (isUpstashRestEnabled()) {
    const fullKey = `naimcine:${key}`;
    const serialized = JSON.stringify(value);
    const res = await redisRestCommand<number>(['RPUSH', fullKey, serialized]);
    if (res !== null) {
      void redisRestCommand(['LTRIM', fullKey, -Math.max(10, maxItems), -1]);
      void redisRestCommand(['EXPIRE', fullKey, ttlSeconds]);
    }
  }
  return pushed;
}

export async function readDistributedList<T = unknown>(
  key: string,
  start = -60,
  stop = -1
): Promise<T[]> {
  const fromRedis = await redisLrangeJson<T>(`list:${key}`, start, stop).catch(() => []);
  if (fromRedis.length > 0) return fromRedis;

  if (isUpstashRestEnabled()) {
    const rawList = await redisRestCommand<unknown>(['LRANGE', `naimcine:${key}`, start, stop]);
    if (Array.isArray(rawList)) {
      const out: T[] = [];
      for (const item of rawList) {
        if (typeof item === 'string') {
          try {
            out.push(JSON.parse(item) as T);
          } catch {
            // skip malformed item
          }
        } else if (item && typeof item === 'object') {
          out.push(item as T);
        }
      }
      return out;
    }
  }
  return [];
}

export function loadRoomsSnapshotFromDisk<T extends { id: string }>(
  onRoomLoaded: (room: T) => void
): void {
  if (process.env.VITEST) return;
  try {
    const parsed = readJsonFileSync<unknown>(ROOMS_SNAPSHOT_REL_PATH, []);
    if (!Array.isArray(parsed)) return;
    for (const item of parsed.slice(0, 120)) {
      if (item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string') {
        onRoomLoaded(item as T);
      }
    }
  } catch {
    // ignore corrupted snapshot
  }
}

export function writeRoomsSnapshotToDisk(serializable: unknown[]): void {
  if (process.env.VITEST) return;
  void writeJsonFileAtomic(ROOMS_SNAPSHOT_REL_PATH, serializable, { mode: 0o600 }).catch(() => {
    // ignore disk write error
  });
}
