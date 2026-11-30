import type { MediaItem, MediaKind } from '../core';

export interface CatalogPageResult {
  readonly items: readonly MediaItem[];
  readonly page: number;
  readonly hasMore: boolean;
}

export async function fetchPaginatedCatalog(params: {
  endpoint: '/api/catalog/movies' | '/api/catalog/series' | '/api/catalog/anime';
  kind: MediaKind;
  page: number;
  signal?: AbortSignal;
}): Promise<CatalogPageResult> {
  const res = await fetch(`${params.endpoint}?page=${Math.max(1, params.page)}`, {
    signal: params.signal,
  });
  if (!res.ok) {
    throw new Error(`Catalog HTTP ${res.status}`);
  }
  const json = (await res.json()) as { items?: unknown[]; hasMore?: boolean };
  const rawItems = Array.isArray(json.items) ? json.items : [];
  const items: MediaItem[] = rawItems.map((raw, idx) => {
    const rec = raw as Record<string, unknown>;
    return {
      id: String(rec.id || `${params.kind}-${params.page}-${idx}`),
      kind: params.kind,
      title: String(rec.title || 'Sin título'),
      subtitle: typeof rec.subtitle === 'string' ? rec.subtitle : undefined,
      year: typeof rec.year === 'string' ? rec.year : undefined,
      rating: typeof rec.rating === 'string' ? rec.rating : undefined,
      poster: String(rec.poster || ''),
      backdrop: typeof rec.backdrop === 'string' ? rec.backdrop : undefined,
      tmdbId: typeof rec.tmdbId === 'number' ? rec.tmdbId : undefined,
      languages: Array.isArray(rec.languages)
        ? rec.languages.filter((x): x is string => typeof x === 'string')
        : ['ES'],
      sources: [],
    };
  });

  return {
    items,
    page: Math.max(1, params.page),
    hasMore: Boolean(json.hasMore),
  };
}
