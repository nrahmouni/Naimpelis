import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { getAllActiveProviders } from '../../config/defaultProviders.ts';
import { redisGetJson, redisSetJson } from '../../db/redisClient.ts';
import {
  loadProviderCatalogSnapshotFromPostgres,
  saveProviderCatalogSnapshotToPostgres,
} from './xtreamProvidersRepository.ts';
import type { ProviderCatalogData } from '../../../src/types/providers.ts';

const gzipAsync = promisify(zlib.gzip);
const gunzipAsync = promisify(zlib.gunzip);

const PERSISTENT_DATA_DIR = (process.env.DATA_DIR || '').trim();
export const XTREAM_DISK_CACHE_DIR = PERSISTENT_DATA_DIR
  ? path.join(PERSISTENT_DATA_DIR, 'riffan-xtream-cache')
  : '/tmp/riffan-xtream-cache';
export const XTREAM_DISK_CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const XTREAM_REDIS_TTL_SEC = 6 * 3600;
const XTREAM_MAX_DIRECT_REDIS_BYTES = 900 * 1024;
const XTREAM_REDIS_CHUNK_CHAR_SIZE = 700_000;

const XTREAM_MAX_REDIS_B64_CHARS = 6 * 1024 * 1024;
// Keep PostgreSQL xtream_catalog_cache strictly for small snapshots (<= 3 MB JSON).
// Multi-tens-of-MB provider catalogs live on the persistent DATA_DIR volume (.json.gz)
// so PostgreSQL never suffers statement timeouts or 270s WAL checkpoint storms.
const XTREAM_MAX_PG_SNAPSHOT_BYTES = 3 * 1024 * 1024;
const yieldLoop = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

interface RedisChunkedCatalogMeta {
  gzipBase64Chunks: number;
  syncedAt: number;
}

export type WarmCatalogMap = Map<string, { data: ProviderCatalogData; expiresAt: number }>;

async function writeCatalogToRedisChunkedOrDirect(
  catalog: ProviderCatalogData,
  serialized: string,
  precompressedGz?: Buffer
): Promise<void> {
  const bytes = Buffer.byteLength(serialized, 'utf8');
  if (bytes <= XTREAM_MAX_DIRECT_REDIS_BYTES) {
    await redisSetJson(`xtream:catalog:${catalog.providerId}`, catalog, XTREAM_REDIS_TTL_SEC).catch(
      () => {}
    );
    return;
  }

  try {
    const gz = precompressedGz || (await gzipAsync(Buffer.from(serialized, 'utf8'), { level: 3 }));
    await yieldLoop();
    const b64 = gz.toString('base64');
    if (b64.length > XTREAM_MAX_REDIS_B64_CHARS) {
      // Persistent disk .json.gz cache handles multi-MB snapshots cleanly without saturating Redis chunks
      return;
    }
    if (b64.length <= XTREAM_REDIS_CHUNK_CHAR_SIZE) {
      await redisSetJson(
        `xtream:catalog:${catalog.providerId}:gz`,
        { gzipBase64: b64, syncedAt: catalog.syncedAt },
        XTREAM_REDIS_TTL_SEC
      ).catch(() => {});
      return;
    }

    const chunkCount = Math.ceil(b64.length / XTREAM_REDIS_CHUNK_CHAR_SIZE);
    for (let i = 0; i < chunkCount; i++) {
      const slice = b64.slice(
        i * XTREAM_REDIS_CHUNK_CHAR_SIZE,
        (i + 1) * XTREAM_REDIS_CHUNK_CHAR_SIZE
      );
      await redisSetJson(
        `xtream:catalog:${catalog.providerId}:gz:${i}`,
        slice,
        XTREAM_REDIS_TTL_SEC
      ).catch(() => {});
      if (i % 3 === 2) await yieldLoop();
    }
    const meta: RedisChunkedCatalogMeta = {
      gzipBase64Chunks: chunkCount,
      syncedAt: catalog.syncedAt,
    };
    await redisSetJson(
      `xtream:catalog:${catalog.providerId}:gz:meta`,
      meta,
      XTREAM_REDIS_TTL_SEC
    ).catch(() => {});
  } catch {
    // non-fatal redis compression/chunk write failure
  }
}

async function readCatalogFromRedis(providerId: string): Promise<ProviderCatalogData | null> {
  const direct = await redisGetJson<ProviderCatalogData>(`xtream:catalog:${providerId}`).catch(
    () => null
  );
  if (direct && direct.providerId === providerId && direct.status === 'ready') {
    return direct;
  }

  const singleGz = await redisGetJson<{ gzipBase64?: string }>(
    `xtream:catalog:${providerId}:gz`
  ).catch(() => null);
  if (singleGz?.gzipBase64) {
    try {
      const jsonBuf = await gunzipAsync(Buffer.from(singleGz.gzipBase64, 'base64'));
      const parsed = JSON.parse(jsonBuf.toString('utf8')) as ProviderCatalogData;
      if (parsed && parsed.providerId === providerId && parsed.status === 'ready') {
        return parsed;
      }
    } catch {
      // ignore corrupt gzip redis entry
    }
  }

  const meta = await redisGetJson<RedisChunkedCatalogMeta>(
    `xtream:catalog:${providerId}:gz:meta`
  ).catch(() => null);
  if (meta && meta.gzipBase64Chunks > 0 && meta.gzipBase64Chunks <= 64) {
    try {
      const parts: string[] = [];
      for (let i = 0; i < meta.gzipBase64Chunks; i++) {
        const part = await redisGetJson<string>(`xtream:catalog:${providerId}:gz:${i}`).catch(
          () => null
        );
        if (typeof part !== 'string' || !part) {
          return null;
        }
        parts.push(part);
      }
      const jsonBuf = await gunzipAsync(Buffer.from(parts.join(''), 'base64'));
      const parsed = JSON.parse(jsonBuf.toString('utf8')) as ProviderCatalogData;
      if (parsed && parsed.providerId === providerId && parsed.status === 'ready') {
        return parsed;
      }
    } catch {
      // ignore incomplete chunked entry
    }
  }

  return null;
}

function parseCatalogDiskId(fileName: string): string | null {
  if (fileName.endsWith('.json.gz')) return fileName.slice(0, -8);
  if (fileName.endsWith('.json')) return fileName.slice(0, -5);
  return null;
}

async function readCatalogFromDiskAsync(providerId: string): Promise<ProviderCatalogData | null> {
  const gzPath = path.join(XTREAM_DISK_CACHE_DIR, `${providerId}.json.gz`);
  try {
    const gzBuf = await fs.promises.readFile(gzPath);
    await yieldLoop();
    const jsonBuf = await gunzipAsync(gzBuf);
    await yieldLoop();
    const parsed = JSON.parse(jsonBuf.toString('utf8')) as ProviderCatalogData;
    if (parsed && parsed.providerId === providerId && parsed.status === 'ready') {
      return parsed;
    }
  } catch {
    // fall back to legacy uncompressed .json
  }

  const jsonPath = path.join(XTREAM_DISK_CACHE_DIR, `${providerId}.json`);
  try {
    const rawText = await fs.promises.readFile(jsonPath, 'utf8');
    await yieldLoop();
    const parsed = JSON.parse(rawText) as ProviderCatalogData;
    if (parsed && parsed.providerId === providerId && parsed.status === 'ready') {
      return parsed;
    }
  } catch {
    // missing or corrupt legacy cache file
  }
  return null;
}

export function hydrateWarmProviderCachesFromDiskSync(
  serverCatalogCache: WarmCatalogMap,
  syncTtlMs: number
): number {
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return 0;
  let hydrated = 0;
  try {
    if (!fs.existsSync(XTREAM_DISK_CACHE_DIR)) return 0;
    const activeProviders = getAllActiveProviders({ includeBelix: true });
    const validProviderIds = new Set(activeProviders.map((p) => p.id));
    for (const fileName of fs.readdirSync(XTREAM_DISK_CACHE_DIR)) {
      const diskId = parseCatalogDiskId(fileName);
      if (!diskId) continue;
      if (!validProviderIds.has(diskId)) {
        try {
          fs.unlinkSync(path.join(XTREAM_DISK_CACHE_DIR, fileName));
        } catch {
          // ignore cleanup failure
        }
      }
    }
    const now = Date.now();
    for (const provider of activeProviders) {
      const gzPath = path.join(XTREAM_DISK_CACHE_DIR, `${provider.id}.json.gz`);
      const jsonPath = path.join(XTREAM_DISK_CACHE_DIR, `${provider.id}.json`);
      let raw: ProviderCatalogData | null = null;
      try {
        if (fs.existsSync(gzPath)) {
          raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(gzPath)).toString('utf8')) as ProviderCatalogData;
        } else if (fs.existsSync(jsonPath)) {
          raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as ProviderCatalogData;
        }
      } catch {
        raw = null;
      }
      if (
        !raw ||
        raw.providerId !== provider.id ||
        raw.status !== 'ready' ||
        now - Number(raw.syncedAt || 0) > XTREAM_DISK_CACHE_MAX_AGE_MS
      ) {
        continue;
      }
      serverCatalogCache.set(provider.id, {
        data: raw,
        expiresAt: Math.min(now + syncTtlMs, Number(raw.syncedAt || now) + syncTtlMs),
      });
      hydrated += 1;
    }
  } catch {
    // ignore fs errors
  }
  return hydrated;
}

export async function hydrateWarmProviderCachesFromDiskAsync(
  serverCatalogCache: WarmCatalogMap,
  syncTtlMs: number
): Promise<number> {
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return 0;
  let hydrated = 0;
  try {
    const activeProviders = getAllActiveProviders({ includeBelix: true });
    const validProviderIds = new Set(activeProviders.map((p) => p.id));
    const diskDirExists = fs.existsSync(XTREAM_DISK_CACHE_DIR);
    if (diskDirExists) {
      const entries = await fs.promises.readdir(XTREAM_DISK_CACHE_DIR).catch(() => []);
      for (const fileName of entries) {
        const diskId = parseCatalogDiskId(fileName);
        if (!diskId) continue;
        if (!validProviderIds.has(diskId)) {
          await fs.promises.unlink(path.join(XTREAM_DISK_CACHE_DIR, fileName)).catch(() => {});
        }
      }
    }

    const now = Date.now();
    // Pass 1: hydrate ALL local persistent disk (.json.gz / .json) caches first (<400ms total)
    // so warm full catalogs are in RAM immediately before any network/Redis/PG lookup runs.
    if (diskDirExists) {
      for (const provider of activeProviders) {
        if (serverCatalogCache.has(provider.id)) continue;
        const fromDisk = await readCatalogFromDiskAsync(provider.id).catch(() => null);
        if (
          fromDisk &&
          now - Number(fromDisk.syncedAt || 0) <= XTREAM_DISK_CACHE_MAX_AGE_MS
        ) {
          serverCatalogCache.set(provider.id, {
            data: fromDisk,
            expiresAt: Math.min(now + syncTtlMs, Number(fromDisk.syncedAt || now) + syncTtlMs),
          });
          hydrated += 1;
          await yieldLoop();
        }
      }
    }

    // Pass 2: fallback to Redis / compact PostgreSQL snapshots only for providers missing on disk.
    for (const provider of activeProviders) {
      if (serverCatalogCache.has(provider.id)) continue;

      // 2. Redis fallback (handles compact/chunked snapshots)
      const fromRedis = await readCatalogFromRedis(provider.id).catch(() => null);
      if (
        fromRedis &&
        fromRedis.providerId === provider.id &&
        fromRedis.status === 'ready' &&
        now - Number(fromRedis.syncedAt || 0) <= XTREAM_DISK_CACHE_MAX_AGE_MS
      ) {
        serverCatalogCache.set(provider.id, {
          data: fromRedis,
          expiresAt: Math.min(now + syncTtlMs, Number(fromRedis.syncedAt || now) + syncTtlMs),
        });
        hydrated += 1;
        await yieldLoop();
        continue;
      }

      // 3. PostgreSQL fallback (only for compact snapshots persisted in xtream_catalog_cache)
      const fromPg = await loadProviderCatalogSnapshotFromPostgres<ProviderCatalogData>(
        provider.id,
        XTREAM_DISK_CACHE_MAX_AGE_MS
      ).catch(() => null);
      if (
        fromPg?.payload &&
        fromPg.payload.providerId === provider.id &&
        fromPg.payload.status === 'ready' &&
        now - Number(fromPg.payload.syncedAt || fromPg.syncedAt || 0) <=
          XTREAM_DISK_CACHE_MAX_AGE_MS
      ) {
        const pgCatalog = fromPg.payload;
        serverCatalogCache.set(provider.id, {
          data: pgCatalog,
          expiresAt: Math.min(now + syncTtlMs, Number(pgCatalog.syncedAt || now) + syncTtlMs),
        });
        hydrated += 1;
        await yieldLoop();
        continue;
      }

      await yieldLoop();
    }
  } catch {
    // ignore fs errors
  }
  return hydrated;
}

const pendingPersistCatalogs = new Map<string, ProviderCatalogData>();
const persistQueueOrder: string[] = [];
let persistWorkerActive = false;

async function drainPersistQueue(): Promise<void> {
  if (persistWorkerActive) return;
  persistWorkerActive = true;
  try {
    while (persistQueueOrder.length > 0) {
      const nextId = persistQueueOrder.shift();
      if (!nextId) continue;
      const catalog = pendingPersistCatalogs.get(nextId);
      pendingPersistCatalogs.delete(nextId);
      if (!catalog || catalog.status !== 'ready') continue;
      try {
        await yieldLoop();
        const serialized = JSON.stringify(catalog);
        const serializedBytes = Buffer.byteLength(serialized, 'utf8');
        await yieldLoop();

        const gz = await gzipAsync(Buffer.from(serialized, 'utf8'), { level: 3 });
        await yieldLoop();

        await fs.promises.mkdir(XTREAM_DISK_CACHE_DIR, { recursive: true });
        const gzTargetPath = path.join(XTREAM_DISK_CACHE_DIR, `${catalog.providerId}.json.gz`);
        const tmpPath = `${gzTargetPath}.${process.pid}.tmp`;
        await fs.promises.writeFile(tmpPath, gz);
        await fs.promises.rename(tmpPath, gzTargetPath);
        // Clean up any legacy uncompressed file so disk footprint stays small
        const legacyJsonPath = path.join(XTREAM_DISK_CACHE_DIR, `${catalog.providerId}.json`);
        await fs.promises.unlink(legacyJsonPath).catch(() => {});
        await yieldLoop();

        await writeCatalogToRedisChunkedOrDirect(catalog, serialized, gz);
        await yieldLoop();

        if (serializedBytes <= XTREAM_MAX_PG_SNAPSHOT_BYTES) {
          await saveProviderCatalogSnapshotToPostgres({
            providerId: catalog.providerId,
            syncedAt: catalog.syncedAt,
            expiresAt: catalog.syncedAt + XTREAM_DISK_CACHE_MAX_AGE_MS,
            counts: {
              live: catalog.counts.live,
              movies: catalog.counts.movies,
              series: catalog.counts.series,
              total: catalog.counts.live + catalog.counts.movies + catalog.counts.series,
            },
            payload: catalog as unknown as Record<string, unknown>,
          }).catch(() => false);
        }
      } catch {
        // non-fatal disk/redis/pg persistence
      }
      await yieldLoop();
    }
  } finally {
    persistWorkerActive = false;
  }
}

export function persistWarmProviderCatalogToDisk(catalog: ProviderCatalogData): void {
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return;
  if (catalog.status !== 'ready') return;
  if (!pendingPersistCatalogs.has(catalog.providerId)) {
    persistQueueOrder.push(catalog.providerId);
  }
  pendingPersistCatalogs.set(catalog.providerId, catalog);
  setImmediate(() => {
    void drainPersistQueue();
  });
}
