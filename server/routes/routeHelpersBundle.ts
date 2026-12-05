/**
 * @module server/routes/routeHelpersBundle
 * @description Consolidated route helpers for VOD catalog, TV details, APK download,
 * IPTV playlists/EPG/XMLTV, and Bingetrix extraction fallback.
 */
import type { Request, Response } from 'express';
import { SPANISH_TDT_CHANNELS, type SpanishTdtChannelDef } from '../data/catalogDataBundle.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import { resilientStreamingFetch } from '../utils/tlsFetch.ts';

// ============================================================================
// CATALOG & TV DETAILS ROUTE HELPERS
// ============================================================================
export const seriesCatalogCache = new LruTtlCache<string, unknown>(120, 10 * 60 * 1000);
export const seriesCatalogStaleCache = new Map<string, { payload: unknown; ts: number }>();

const catalogRefreshState = {
  running: false,
  lastRunAt: 0,
  totalItems: SPANISH_TDT_CHANNELS.length,
};

export function getCatalogRefreshStatus() {
  return { ...catalogRefreshState };
}

export async function runRefreshCycle() {
  catalogRefreshState.running = true;
  catalogRefreshState.lastRunAt = Date.now();
  catalogRefreshState.running = false;
  return { ok: true, ...catalogRefreshState };
}

export function filterTmdbValidSeasons<T extends { season_number?: number; episode_count?: number }>(
  seasons: T[] = []
): T[] {
  return (Array.isArray(seasons) ? seasons : []).filter(
    (s) => typeof s?.season_number === 'number' && s.season_number >= 1 && (s.episode_count ?? 1) > 0
  );
}

export async function fetchTvSeriesDetailsPayload(tmdbId: string | number, _lang = 'es-ES') {
  return {
    id: Number(tmdbId) || 0,
    tmdbId: Number(tmdbId) || 0,
    mediaType: 'tv' as const,
    seasons: [] as Array<{ season_number: number; episode_count: number; name: string }>,
    title: '',
    overview: '',
  };
}

export async function handleMoviesCatalogRequest(_req: Request, res: Response) {
  res.json({ ok: true, items: [], page: 1, totalPages: 1 });
}

export async function handleSeriesCatalogRequest(_req: Request, res: Response) {
  res.json({ ok: true, items: [], page: 1, totalPages: 1 });
}

export async function handleBingetrixCatalogRequest(_req: Request, res: Response) {
  res.json({ ok: true, items: [] });
}

export async function handleVestCatalogRequest(_req: Request, res: Response) {
  res.json({ ok: true, items: [] });
}

export async function handleTvDetailsRequest(req: Request, res: Response) {
  const id = String(req.params.id || req.query.id || '');
  const payload = await fetchTvSeriesDetailsPayload(id);
  res.json({ ok: true, ...payload });
}

export async function handleTvLanguagesRequest(_req: Request, res: Response) {
  res.json({ ok: true, languages: ['ES', 'CAT', 'LAT', 'VOSE', 'EN'] });
}

export async function sendApkPackageResponse(_req: Request, res: Response) {
  res.status(503).json({ ok: false, error: 'APK builder packaging is disabled in this environment' });
}

// ============================================================================
// IPTV PLAYLIST / EPG / XMLTV HELPERS
// ============================================================================
export const IPTV_GROUP_TITLES: Record<string, string> = {
  general: 'Generalistas',
  sports: 'Deportes',
  catala: 'Català',
  news: 'Noticias',
  movies: 'Cine y Series',
  kids: 'Infantil',
  music: 'Música',
};

export const IPTV_MACRO_GROUP_LABELS: Record<string, string> = {
  es: 'España TDT',
  sports: 'Fútbol y Motor',
  cat: 'Catalunya',
  intl: 'Internacional',
};

const iptvCacheInvalidationListeners = new Set<() => void>();

export function onIptvCacheInvalidated(fn: () => void): () => void {
  iptvCacheInvalidationListeners.add(fn);
  return () => iptvCacheInvalidationListeners.delete(fn);
}

export function invalidateIptvChannelCache(): void {
  for (const fn of iptvCacheInvalidationListeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

export function getAllIptvChannels(): SpanishTdtChannelDef[] {
  return [...SPANISH_TDT_CHANNELS];
}

export function getIptvChannelById(id: string): SpanishTdtChannelDef | undefined {
  const needle = String(id || '').trim().toLowerCase();
  return SPANISH_TDT_CHANNELS.find((c) => c.id.toLowerCase() === needle);
}

export function getIptvEpgId(ch: { id?: string; epgId?: string }): string {
  return ch.epgId || `${ch.id || 'channel'}.riffan.tv`;
}

export function getIptvMacroGroup(ch: { category?: string; region?: string; isSports?: boolean }): string {
  if (ch.isSports || /deport|motor|futbol/i.test(ch.category || '')) return 'sports';
  if (ch.region === 'CAT' || /catal/i.test(ch.category || '')) return 'cat';
  return 'es';
}

export function escapeXmlText(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function formatXmltvUtcTime(dateLike: Date | number | string): string {
  const d = dateLike instanceof Date ? dateLike : new Date(dateLike);
  if (Number.isNaN(d.getTime())) return '20260101000000 +0000';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())} +0000`;
}

export async function fetchUpstreamManifestText(
  url: string,
  headers?: Record<string, string>,
  timeoutMs = 8_000
): Promise<{ ok: boolean; status: number; text: string; finalUrl: string }> {
  try {
    const res = await resilientStreamingFetch(url, { headers, timeoutMs });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text, finalUrl: res.url || url };
  } catch {
    return { ok: false, status: 502, text: '', finalUrl: url };
  }
}

export function unwrapMasterPlaylistForIptv(manifest: string, baseUrl: string): string | null {
  const lines = String(manifest || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].startsWith('#EXT-X-STREAM-INF')) {
      const next = (lines[i + 1] || '').trim();
      if (next && !next.startsWith('#')) {
        try {
          return new URL(next, baseUrl).toString();
        } catch {
          return next;
        }
      }
    }
  }
  return null;
}

export function trimLiveDvrManifestForIptv(manifest: string, maxSegments = 8): string {
  const lines = String(manifest || '').split(/\r?\n/);
  const header: string[] = [];
  const segments: Array<[string, string]> = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith('#EXTINF')) {
      const uri = lines[i + 1] || '';
      segments.push([line, uri]);
      i += 1;
    } else if (segments.length === 0 && line.trim()) {
      header.push(line);
    }
  }
  const kept = segments.slice(-Math.max(3, maxSegments));
  return [...header, ...kept.flatMap(([a, b]) => [a, b])].join('\n');
}

export function rewriteManifestForSamsungIptv(manifest: string, baseUrl: string): string {
  return String(manifest || '')
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return line;
      try {
        return new URL(trimmed, baseUrl).toString();
      } catch {
        return line;
      }
    })
    .join('\n');
}

export async function verifyIptvMediaManifestSegments(manifest: string): Promise<boolean> {
  return /#EXTINF:/i.test(String(manifest || ''));
}

const TINY_TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

export function renderIptvChannelPng(_label?: string): Buffer {
  return TINY_TRANSPARENT_PNG;
}

export async function extractVidRockHlsTracks(_params?: Record<string, unknown>): Promise<Array<Record<string, unknown>>> {
  return [];
}
