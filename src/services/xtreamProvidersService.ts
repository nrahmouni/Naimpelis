import type { ProviderSeriesInfoResult } from '../types/providers';

export interface WarmProviderServerSummary {
  providerId: string;
  providerName?: string;
  accentColor?: string;
  kind?: string;
  status?: 'ready' | 'syncing' | 'error' | 'idle' | 'partial';
  counts: {
    live: number;
    movies: number;
    series: number;
  };
  syncedAt?: number;
}

export async function fetchWarmProviderSummaries(
  signal?: AbortSignal
): Promise<WarmProviderServerSummary[]> {
  try {
    const res = await fetch('/api/providers/warm-summary', { signal });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      providers?: WarmProviderServerSummary[];
      summaries?: WarmProviderServerSummary[];
      servers?: WarmProviderServerSummary[];
    };
    const list = data.providers ?? data.summaries ?? data.servers;
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function fetchProviderSeriesEpisodes(
  providerId: string,
  seriesId: string,
  signal?: AbortSignal
): Promise<ProviderSeriesInfoResult | null> {
  if (!providerId || !seriesId) return null;
  try {
    const res = await fetch(
      `/api/providers/${encodeURIComponent(providerId)}/series/${encodeURIComponent(seriesId)}`,
      { signal }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as ProviderSeriesInfoResult & {
      info?: ProviderSeriesInfoResult;
    };
    const resolved = data.info ?? data;
    if (!resolved || !Array.isArray(resolved.seasons)) return null;
    return resolved;
  } catch {
    return null;
  }
}
