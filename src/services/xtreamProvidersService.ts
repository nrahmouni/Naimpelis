import {
  DEFAULT_PROVIDERS,
  DEFAULT_PROVIDER_SUMMARIES,
  type PublicProviderSummary,
} from '../config/defaultProviders';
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

  try {
    const res = await fetch('/api/providers/xtream/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providerId,
        forceRefresh: Boolean(options.forceRefresh),
      }),
      signal: options.signal,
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
  }
}

export async function syncAllDefaultProvidersProgressively(
  opts: ProgressiveProvidersSyncOptions
): Promise<ProviderCatalogData[]> {
  if (opts.forceRefresh) {
    await clearCachedProviderCatalogs();
  }

  const results: ProviderCatalogData[] = new Array(DEFAULT_PROVIDERS.length);
  const queueIndices: number[] = [];

  // Phase 1: Immediately emit any warm IndexedDB-cached providers at 0ms
  await Promise.all(
    DEFAULT_PROVIDERS.map(async (provider, idx) => {
      if (!opts.forceRefresh) {
        const cached = await readCachedProviderCatalog(provider.id);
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
  );

  // Phase 2: Sync uncached servers cleanly with bounded concurrency (max 3 simultaneous)
  let cursor = 0;
  const workerCount = Math.min(3, queueIndices.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < queueIndices.length) {
        if (opts.signal?.aborted) return;
        const idx = queueIndices[cursor++];
        const provider = DEFAULT_PROVIDERS[idx];
        const data = await syncSingleProviderCatalog(provider.id, {
          forceRefresh: opts.forceRefresh,
          signal: opts.signal,
        }).catch(() => createEmptyErrorCatalog(DEFAULT_PROVIDER_SUMMARIES[idx]));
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
