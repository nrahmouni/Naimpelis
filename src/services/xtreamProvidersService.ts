import {
  DEFAULT_PROVIDER_SUMMARIES,
  type PublicProviderSummary,
} from '../config/publicProviderSummaries';
import type {
  ProviderCatalogData,
  ProviderSeriesInfoResult,
} from '../types/providers';
import {
  clearCachedProviderCatalogs,
  readCachedProviderCatalog,
  writeCachedProviderCatalog,
} from './xtreamProvidersDb';

export interface ProgressiveProvidersSyncOptions {
  forceRefresh?: boolean;
  signal?: AbortSignal;
  onProviderResolved: (catalog: ProviderCatalogData) => void;
}

function createEmptyErrorCatalog(summary: PublicProviderSummary): ProviderCatalogData {
  return {
    providerId: summary.id,
    providerName: summary.name,
    syncedAt: Date.now(),
    status: 'error',
    errorMessage: 'No disponible temporalmente',
    counts: { live: 0, movies: 0, series: 0 },
    liveCategories: [],
    vodCategories: [],
    seriesCategories: [],
    liveStreams: [],
    vodStreams: [],
    seriesList: [],
  };
}

export async function syncSingleProviderCatalog(
  providerId: string,
  options: { forceRefresh?: boolean; signal?: AbortSignal } = {}
): Promise<ProviderCatalogData> {
  const summary =
    DEFAULT_PROVIDER_SUMMARIES.find((p) => p.id === providerId) || {
      id: providerId,
      name: 'Proveedor',
      accentColor: '#7C3AED',
      accountCount: 1,
    };

  if (!options.forceRefresh) {
    const cached = await readCachedProviderCatalog(providerId);
    if (
      cached &&
      cached.status === 'ready' &&
      cached.counts.live + cached.counts.movies + cached.counts.series > 0
    ) {
      return cached;
    }
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 16_000) : null;
  const onOuterAbort = () => controller?.abort();
  if (options.signal && controller) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', onOuterAbort, { once: true });
  }

  try {
    const res = await fetch('/api/providers/xtream/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providerId,
        forceRefresh: Boolean(options.forceRefresh),
        lite: true,
      }),
      signal: controller?.signal ?? options.signal,
    });

    if (!res.ok) {
      return createEmptyErrorCatalog(summary);
    }

    const payload = (await res.json().catch(() => null)) as
      | { success?: boolean; catalog?: ProviderCatalogData }
      | null;
    if (!payload?.success || !payload.catalog) {
      return createEmptyErrorCatalog(summary);
    }

    const catalog = payload.catalog;
    if (
      catalog.status === 'ready' &&
      catalog.counts.live + catalog.counts.movies + catalog.counts.series > 0
    ) {
      void writeCachedProviderCatalog(catalog);
    }
    return catalog;
  } catch {
    return createEmptyErrorCatalog(summary);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (options.signal) options.signal.removeEventListener('abort', onOuterAbort);
  }
}

export interface WarmProviderServerSummary {
  providerId: string;
  providerName: string;
  syncedAt: number;
  status: 'ready';
  counts: { live: number; movies: number; series: number };
}

export async function fetchWarmProviderSummaries(
  signal?: AbortSignal
): Promise<WarmProviderServerSummary[]> {
  try {
    const res = await fetch('/api/providers/warm-summary', { signal });
    if (!res.ok) return [];
    const json = (await res.json().catch(() => null)) as
      | { success?: boolean; servers?: WarmProviderServerSummary[] }
      | null;
    return Array.isArray(json?.servers) ? json.servers : [];
  } catch {
    return [];
  }
}

export async function syncAllDefaultProvidersProgressively(
  opts: ProgressiveProvidersSyncOptions & {
    onWarmSummaries?: (summaries: WarmProviderServerSummary[]) => void;
  }
): Promise<ProviderCatalogData[]> {
  if (opts.forceRefresh) {
    await clearCachedProviderCatalogs();
  }

  const results: ProviderCatalogData[] = new Array(DEFAULT_PROVIDER_SUMMARIES.length);
  const queueIndices: number[] = [];

  // Phase 1: Simultaneously read IndexedDB cache + fetch live warm backend server counts
  const [warmSummaries] = await Promise.all([
    fetchWarmProviderSummaries(opts.signal),
    Promise.all(
      DEFAULT_PROVIDER_SUMMARIES.map(async (summary, idx) => {
        if (!opts.forceRefresh) {
          const cached = await readCachedProviderCatalog(summary.id);
          if (
            cached &&
            cached.status === 'ready' &&
            cached.counts.live + cached.counts.movies + cached.counts.series > 0
          ) {
            results[idx] = cached;
            if (!opts.signal?.aborted) {
              opts.onProviderResolved(cached);
            }
            return;
          }
        }
        queueIndices.push(idx);
      })
    ),
  ]);

  const warmIdSet = new Set(warmSummaries.map((s) => s.providerId));
  if (warmSummaries.length > 0 && !opts.signal?.aborted) {
    opts.onWarmSummaries?.(warmSummaries);
  }

  // Sync already-warm backend servers first (<30ms each) before slower cold origin syncs
  queueIndices.sort((a, b) => {
    const aWarm = warmIdSet.has(DEFAULT_PROVIDER_SUMMARIES[a].id) ? 0 : 1;
    const bWarm = warmIdSet.has(DEFAULT_PROVIDER_SUMMARIES[b].id) ? 0 : 1;
    return aWarm - bWarm || a - b;
  });

  // Phase 2: Sync remaining servers with bounded concurrency (max 2 simultaneous to preserve browser connection pool)
  let cursor = 0;
  const workerCount = Math.min(2, queueIndices.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < queueIndices.length) {
        if (opts.signal?.aborted) return;
        const idx = queueIndices[cursor++];
        const summary = DEFAULT_PROVIDER_SUMMARIES[idx];
        const data = await syncSingleProviderCatalog(summary.id, {
          forceRefresh: opts.forceRefresh,
          signal: opts.signal,
        }).catch(() => createEmptyErrorCatalog(summary));
        results[idx] = data;
        if (!opts.signal?.aborted) {
          opts.onProviderResolved(data);
        }
      }
    })
  );

  return results.map((r, idx) => r || createEmptyErrorCatalog(DEFAULT_PROVIDER_SUMMARIES[idx]));
}

export async function fetchProviderSeriesEpisodes(
  providerId: string,
  seriesId: string,
  signal?: AbortSignal
): Promise<ProviderSeriesInfoResult | null> {
  try {
    const res = await fetch(
      `/api/providers/series-info/${encodeURIComponent(providerId)}/${encodeURIComponent(seriesId)}`,
      { signal }
    );
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as
      | { success?: boolean; info?: ProviderSeriesInfoResult }
      | null;
    if (!json?.success || !json.info) return null;
    return json.info;
  } catch {
    return null;
  }
}
