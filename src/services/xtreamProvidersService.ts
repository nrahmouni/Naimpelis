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
  onCatalogSummary?: (summary: CatalogProvidersSummaryResponse) => void;
}

export interface CatalogProviderSummaryEntry {
  id: string;
  kind: 'belix' | 'xtream';
  name: string;
  accentColor: string;
  enabled: boolean;
  status: 'ready' | 'syncing' | 'error';
  syncedAt: number | null;
  counts: { live: number; movies: number; series: number; total: number };
  errorMessage?: string;
}

export interface CatalogProvidersSummaryResponse {
  providers: CatalogProviderSummaryEntry[];
  totals: {
    live: number;
    movies: number;
    series: number;
    total: number;
    readyCount: number;
    totalProviders: number;
  };
  updatedAt: number;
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

export async function fetchProvidersCatalogSummary(
  signal?: AbortSignal
): Promise<CatalogProvidersSummaryResponse | null> {
  try {
    const res = await fetch('/api/catalog/providers-summary', { signal });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as
      | (CatalogProvidersSummaryResponse & { success?: boolean })
      | null;
    if (!json?.success || !Array.isArray(json.providers)) return null;
    return {
      providers: json.providers,
      totals: json.totals,
      updatedAt: Number(json.updatedAt || Date.now()),
    };
  } catch {
    return null;
  }
}

export async function syncSingleProviderCatalog(
  providerId: string,
  options: { forceRefresh?: boolean; signal?: AbortSignal; summaryHint?: PublicProviderSummary; minimumSyncedAt?: number } = {}
): Promise<ProviderCatalogData> {
  const summary =
    options.summaryHint ||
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
      cached.syncedAt >= (options.minimumSyncedAt || 0) &&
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

  // Phase 1: Fetch dynamic provider summary (PG-backed registry) + warm counts + IndexedDB cache
  const [catalogSummary, warmSummaries] = await Promise.all([
    fetchProvidersCatalogSummary(opts.signal),
    fetchWarmProviderSummaries(opts.signal),
  ]);

  if (catalogSummary && !opts.signal?.aborted) {
    opts.onCatalogSummary?.(catalogSummary);
  }

  const effectiveSummaries: PublicProviderSummary[] =
    catalogSummary
      ? catalogSummary.providers
          .filter((p) => p.enabled !== false)
          .map((p) => ({
            id: p.id,
            name: p.name,
            accentColor: p.accentColor || '#7C3AED',
            accountCount: 1,
            kind: p.kind,
          }))
      : DEFAULT_PROVIDER_SUMMARIES;

  const currentServerTimes = new Map((catalogSummary?.providers || []).map(p => [p.id, p.syncedAt || 0]));
  const results: ProviderCatalogData[] = new Array(effectiveSummaries.length);
  const queueIndices: number[] = [];

  await Promise.all(
    effectiveSummaries.map(async (summary, idx) => {
      if (!opts.forceRefresh) {
        const cached = await readCachedProviderCatalog(summary.id);
        if (
          cached &&
          cached.status === 'ready' &&
          cached.syncedAt >= (currentServerTimes.get(summary.id) || 0) &&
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

  const warmIdSet = new Set(warmSummaries.map((s) => s.providerId));
  if (warmSummaries.length > 0 && !opts.signal?.aborted) {
    opts.onWarmSummaries?.(warmSummaries);
  }

  // Sync already-warm backend servers first (<30ms each) before slower cold origin syncs
  queueIndices.sort((a, b) => {
    const aWarm = warmIdSet.has(effectiveSummaries[a].id) ? 0 : 1;
    const bWarm = warmIdSet.has(effectiveSummaries[b].id) ? 0 : 1;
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
        const summary = effectiveSummaries[idx];
        const data = await syncSingleProviderCatalog(summary.id, {
          forceRefresh: opts.forceRefresh,
          signal: opts.signal,
          summaryHint: summary,
          minimumSyncedAt: currentServerTimes.get(summary.id),
        }).catch(() => createEmptyErrorCatalog(summary));
        results[idx] = data;
        if (!opts.signal?.aborted) {
          opts.onProviderResolved(data);
        }
      }
    })
  );

  return results.map((r, idx) => r || createEmptyErrorCatalog(effectiveSummaries[idx]));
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
