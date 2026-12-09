import { logger } from '../utils/logger.ts';
import {
  deleteDataFile,
  readJsonFile,
  readJsonFileSync,
  safeFileKey,
  writeJsonFileAtomic,
} from './localDataStore.ts';

/**
 * Room, KV, and Smart TV Pairing Persistence Adapter
 *
 * Persists rooms and KV records atomically to local disk under DATA_DIR by default,
 * and transparently replicates to Redis/Upstash REST when configured
 * (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` or `REDIS_REST_URL`).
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

export function isDistributedStoreEnabled(): boolean {
  return Boolean(UPSTASH_URL && UPSTASH_TOKEN);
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

export async function saveDistributedKey(
  key: string,
  value: unknown,
  ttlSeconds = 86400
): Promise<void> {
  if (isDistributedStoreEnabled()) {
    await redisRestCommand(['SET', `naimcine:${key}`, JSON.stringify(value), 'EX', ttlSeconds]);
  }
  if (process.env.VITEST) return;
  const expiresAt =
    Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
  const envelope: LocalKvEnvelope<unknown> = { value, expiresAt };
  await writeJsonFileAtomic(kvRelPath(key), envelope, { mode: 0o600 }).catch((err) => {
    logger.debug({ err, key }, 'local_kv_write_failed');
  });
}

export async function loadDistributedKey<T = unknown>(key: string): Promise<T | null> {
  if (isDistributedStoreEnabled()) {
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

const localRamLists = new Map<string, string[]>();

export async function pushDistributedList(
  key: string,
  value: unknown,
  maxItems = 120,
  ttlSeconds = 300
): Promise<boolean> {
  const fullKey = `naimcine:${key}`;
  const serialized = JSON.stringify(value);
  if (!isDistributedStoreEnabled()) {
    const current = localRamLists.get(fullKey) || [];
    current.push(serialized);
    if (current.length > maxItems) {
      localRamLists.set(fullKey, current.slice(-maxItems));
    } else {
      localRamLists.set(fullKey, current);
    }
    return true;
  }
  const res = await redisRestCommand<number>(['RPUSH', fullKey, serialized]);
  if (res === null) return false;
  void redisRestCommand(['LTRIM', fullKey, -Math.max(10, maxItems), -1]);
  void redisRestCommand(['EXPIRE', fullKey, ttlSeconds]);
  return true;
}

export async function readDistributedList<T = unknown>(
  key: string,
  start = -60,
  stop = -1
): Promise<T[]> {
  const fullKey = `naimcine:${key}`;
  if (!isDistributedStoreEnabled()) {
    const current = localRamLists.get(fullKey) || [];
    const normalizedStart = start < 0 ? Math.max(0, current.length + start) : start;
    const normalizedStop = stop < 0 ? current.length + stop + 1 : stop + 1;
    const sliced = current.slice(normalizedStart, normalizedStop);
    const out: T[] = [];
    for (const item of sliced) {
      try {
        out.push(JSON.parse(item) as T);
      } catch {
        // ignore
      }
    }
    return out;
  }
  const rawList = await redisRestCommand<unknown>(['LRANGE', fullKey, start, stop]);
  if (!Array.isArray(rawList)) return [];
  const out: T[] = [];
  for (const item of rawList) {
    if (typeof item === 'string') {
      try {
        out.push(JSON.parse(item) as T);
      } catch {
        // skip corrupted queue item
      }
    } else if (item && typeof item === 'object') {
      out.push(item as T);
    }
  }
  return out;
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
