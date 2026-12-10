import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_PROVIDERS } from '../../config/defaultProviders.ts';
import { redisGetJson, redisSetJson } from '../../db/redisClient.ts';
import type { ProviderCatalogData } from '../../../src/types/providers.ts';

export const XTREAM_DISK_CACHE_DIR = '/tmp/riffan-xtream-cache';
export const XTREAM_DISK_CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const XTREAM_REDIS_TTL_SEC = 1800;

export type WarmCatalogMap = Map<string, { data: ProviderCatalogData; expiresAt: number }>;

export function hydrateWarmProviderCachesFromDiskSync(
  serverCatalogCache: WarmCatalogMap,
  syncTtlMs: number
): number {
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return 0;
  let hydrated = 0;
  try {
    if (!fs.existsSync(XTREAM_DISK_CACHE_DIR)) return 0;
    const validProviderIds = new Set(DEFAULT_PROVIDERS.map((p) => p.id));
    for (const fileName of fs.readdirSync(XTREAM_DISK_CACHE_DIR)) {
      if (!fileName.endsWith('.json')) continue;
      const diskId = fileName.slice(0, -5);
      if (!validProviderIds.has(diskId)) {
        try {
          fs.unlinkSync(path.join(XTREAM_DISK_CACHE_DIR, fileName));
        } catch {
          // ignore cleanup failure
        }
      }
    }
    const now = Date.now();
    for (const provider of DEFAULT_PROVIDERS) {
      const filePath = path.join(XTREAM_DISK_CACHE_DIR, `${provider.id}.json`);
      if (!fs.existsSync(filePath)) continue;
      try {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as ProviderCatalogData;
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
      } catch {
        // ignore corrupt cache file
      }
    }
  } catch {
    // ignore fs errors
  }
  return hydrated;
}

const XTREAM_MAX_REDIS_PAYLOAD_BYTES = Math.round(1.2 * 1024 * 1024);

export async function hydrateWarmProviderCachesFromDiskAsync(
  serverCatalogCache: WarmCatalogMap,
  syncTtlMs: number
): Promise<number> {
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return 0;
  let hydrated = 0;
  try {
    const validProviderIds = new Set(DEFAULT_PROVIDERS.map((p) => p.id));
    const diskDirExists = fs.existsSync(XTREAM_DISK_CACHE_DIR);
    if (diskDirExists) {
      const entries = await fs.promises.readdir(XTREAM_DISK_CACHE_DIR).catch(() => []);
      for (const fileName of entries) {
        if (!fileName.endsWith('.json')) continue;
        const diskId = fileName.slice(0, -5);
        if (!validProviderIds.has(diskId)) {
          await fs.promises.unlink(path.join(XTREAM_DISK_CACHE_DIR, fileName)).catch(() => {});
        }
      }
    }

    const now = Date.now();
    for (const provider of DEFAULT_PROVIDERS) {
      if (serverCatalogCache.has(provider.id)) continue;
      const fromRedis = await redisGetJson<ProviderCatalogData>(
        `xtream:catalog:${provider.id}`
      ).catch(() => null);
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
        await new Promise<void>((resolve) => setImmediate(resolve));
        continue;
      }

      if (!diskDirExists) {
        await new Promise<void>((resolve) => setImmediate(resolve));
        continue;
      }

      const filePath = path.join(XTREAM_DISK_CACHE_DIR, `${provider.id}.json`);
      try {
        const rawText = await fs.promises.readFile(filePath, 'utf8');
        await new Promise<void>((resolve) => setImmediate(resolve));
        const raw = JSON.parse(rawText) as ProviderCatalogData;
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
        if (Buffer.byteLength(rawText, 'utf8') <= XTREAM_MAX_REDIS_PAYLOAD_BYTES) {
          void redisSetJson(`xtream:catalog:${provider.id}`, raw, XTREAM_REDIS_TTL_SEC).catch(
            () => {}
          );
        }
        hydrated += 1;
      } catch {
        // ignore missing or corrupt cache file
      }
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  } catch {
    // ignore fs errors
  }
  return hydrated;
}

export function persistWarmProviderCatalogToDisk(catalog: ProviderCatalogData): void {
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return;
  if (catalog.status !== 'ready') return;
  setImmediate(() => {
    void (async () => {
      try {
        const serialized = JSON.stringify(catalog);
        const bytes = Buffer.byteLength(serialized, 'utf8');
        if (bytes <= XTREAM_MAX_REDIS_PAYLOAD_BYTES) {
          void redisSetJson(`xtream:catalog:${catalog.providerId}`, catalog, XTREAM_REDIS_TTL_SEC).catch(
            () => {}
          );
        }
        await fs.promises.mkdir(XTREAM_DISK_CACHE_DIR, { recursive: true });
        const targetPath = path.join(XTREAM_DISK_CACHE_DIR, `${catalog.providerId}.json`);
        const tmpPath = `${targetPath}.${process.pid}.tmp`;
        await fs.promises.writeFile(tmpPath, serialized, 'utf8');
        await fs.promises.rename(tmpPath, targetPath);
      } catch {
        // non-fatal disk persistence
      }
    })();
  });
}
