/**
 * @module server/services/vodSourceMapService
 * @description Direct Source Mapping service for Movies & Series Episodes.
 * Persists and reuses verified candidate stream tracks with normalized languages
 * (`ES` Castellano, `LAT` Latino, `VOSE`, `EN`), host/provider attribution,
 * priority, and health/quarantine state across L1 memory, Redis 8, and PostgreSQL 18.
 */
import crypto from 'node:crypto';
import type { TrackRecord } from '../extractors/httpHelpers.ts';
import { isPostgresReady, pgExec } from '../db/postgresClient.ts';
import {
  extractProviderIdFromSourceUrl,
  listMasterStreamSources,
  parseResolutionHeight,
  upsertMasterStreamSource,
} from '../db/masterCatalogRepository.ts';
import { redisGetJson, redisSetJson } from '../db/redisClient.ts';
import { LruTtlCache } from '../utils/lruCache.ts';
import { normalizeCompactCatalogQuery, yieldToEventLoop } from './catalogRefreshHelpers/catalogIndexAndScoring.ts';

export type NormalizedVodLang = 'ES' | 'LAT' | 'VOSE' | 'EN';

export interface PersistedVodSourceRecord {
  id: string;
  label: string;
  lang: NormalizedVodLang;
  quality: string;
  sourceUrl: string;
  resolvedStreamUrl?: string;
  resolverType: TrackRecord['resolverType'];
  referer?: string;
  host: string;
  providerId: string | null;
  priority: number;
  healthy: boolean;
  updatedAt: number;
}

interface PersistedVodSourcePayload {
  version: 1;
  entityType: 'movie' | 'episode';
  entityId: string;
  savedAt: number;
  sources: PersistedVodSourceRecord[];
}

const SOURCE_MAP_L1_TTL_MS = 15 * 60 * 1000;
const SOURCE_MAP_REDIS_TTL_SEC = 15 * 60;
const QUARANTINE_TTL_MS = 15 * 60 * 1000;
const QUARANTINE_REDIS_TTL_SEC = 15 * 60;

const sourceMapL1Cache = new LruTtlCache<string, PersistedVodSourcePayload>(600, SOURCE_MAP_L1_TTL_MS);
const quarantinedUrlCache = new LruTtlCache<string, { reason: string; until: number }>(
  800,
  QUARANTINE_TTL_MS
);

/**
 * Normalizes any track language/label strictly into `ES` (Castellano), `LAT` (Latino),
 * `VOSE` (Subtitulado), or `EN` (English/Original) without ever mixing Castellano and Latino.
 */
export function normalizeVodLanguageCode(
  rawLang?: string | null,
  rawLabel?: string | null
): NormalizedVodLang {
  const langUpper = String(rawLang || '').trim().toUpperCase();
  const combined = `${langUpper} ${String(rawLabel || '').trim().toUpperCase()}`;

  // Latino must be checked before generic ES/Spanish so Latino never collides with Castellano
  if (
    langUpper === 'LAT' ||
    langUpper === 'LA' ||
    langUpper === 'MX' ||
    /\b(?:LATINO|LATINOAMERICA|LATINOAMÉRICA|ESPAÑOL\s+LATINO|ESPANOL\s+LATINO|ES-MX|ES-419|LAT)\b/.test(
      combined
    )
  ) {
    return 'LAT';
  }

  if (
    langUpper === 'VOSE' ||
    langUpper === 'SUB' ||
    langUpper === 'SUBS' ||
    /\b(?:VOSE|SUBTITULAD[OA]|SUB\s*ESPAÑOL|SUB\s*ESPANOL|SUB-ES|ES-SUB)\b/.test(combined)
  ) {
    return 'VOSE';
  }

  if (
    langUpper === 'ES' ||
    langUpper === 'ESP' ||
    langUpper === 'SPA' ||
    langUpper === 'CASTELLANO' ||
    langUpper === 'ES-ES' ||
    /\b(?:CASTELLANO|ESPAÑA|ESPANA|ES-ES|ESPAÑOL\s+DE\s+ESPAÑA|ESPANOL\s+DE\s+ESPANA)\b/.test(
      combined
    )
  ) {
    return 'ES';
  }

  if (
    langUpper === 'EN' ||
    langUpper === 'ENG' ||
    langUpper === 'VO' ||
    langUpper === 'ENGLISH' ||
    /\b(?:ENGLISH|INGLÉS|INGLES|ORIGINAL|VO\b|EN\s+1080|EN\s+HD)\b/.test(combined)
  ) {
    return 'EN';
  }

  return 'EN';
}

export function extractSourceHost(url: string): string {
  const clean = String(url || '').trim();
  if (!clean) return 'unknown';
  try {
    if (clean.startsWith('/api/hls-proxy') || clean.startsWith('/api/ts-proxy')) {
      const parsedProxy = new URL(clean, 'http://localhost');
      const inner = parsedProxy.searchParams.get('url');
      if (inner) return new URL(inner).hostname.toLowerCase();
    }
    if (clean.startsWith('/api/providers/')) {
      return 'xtream-provider';
    }
    if (/^https?:\/\//i.test(clean)) {
      return new URL(clean).hostname.toLowerCase();
    }
  } catch {
    // ignore malformed URL
  }
  return 'direct';
}

export function buildVodSourceEntityKey(opts: {
  mediaType: 'movie' | 'tv';
  tmdbId?: string | number | null;
  title?: string;
  season?: number;
  episode?: number;
}): { entityType: 'movie' | 'episode'; entityId: string; redisKey: string } {
  const cleanTmdb = String(opts.tmdbId || '').replace(/\D/g, '');
  const slug = normalizeCompactCatalogQuery(opts.title || '').slice(0, 48) || 'unknown';
  const base = cleanTmdb ? `tmdb:${cleanTmdb}` : `slug:${slug}`;
  if (opts.mediaType === 'tv') {
    const s = Math.max(1, Number(opts.season || 1));
    const e = Math.max(1, Number(opts.episode || 1));
    const entityId = `episode:${base}:s${s}e${e}`;
    return {
      entityType: 'episode',
      entityId,
      redisKey: `riffantv:v1:sources:${entityId}`,
    };
  }
  const entityId = `movie:${base}`;
  return {
    entityType: 'movie',
    entityId,
    redisKey: `riffantv:v1:sources:${entityId}`,
  };
}

function hashSourceUrl(url: string): string {
  return crypto.createHash('sha1').update(url.trim()).digest('hex').slice(0, 20);
}

export function isVodSourceUrlQuarantined(url: string | undefined | null): boolean {
  const clean = String(url || '').trim();
  if (!clean) return false;
  const hit = quarantinedUrlCache.get(clean);
  if (!hit) return false;
  if (hit.until <= Date.now()) {
    quarantinedUrlCache.delete(clean);
    return false;
  }
  return true;
}

export function quarantineVodSourceUrl(url: string | undefined | null, reason = 'playback_error'): void {
  const clean = String(url || '').trim();
  if (!clean) return;
  const entry = { reason: reason.slice(0, 80), until: Date.now() + QUARANTINE_TTL_MS };
  quarantinedUrlCache.set(clean, entry);

  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    const qKey = `riffantv:v1:sources:quarantine:${hashSourceUrl(clean)}`;
    void redisSetJson(qKey, entry, QUARANTINE_REDIS_TTL_SEC).catch(() => {});
    if (isPostgresReady()) {
      void pgExec(
        `UPDATE stream_sources
         SET is_active = FALSE, updated_at = NOW()
         WHERE source_url = $1`,
        [clean.slice(0, 1500)],
        'vod_source_quarantine_pg'
      ).catch(() => {});
    }
  }
}

export function clearVodSourceMapCachesForTests(): void {
  sourceMapL1Cache.clear();
  quarantinedUrlCache.clear();
}

function toTrackRecord(rec: PersistedVodSourceRecord): TrackRecord {
  return {
    id: rec.id,
    label: rec.label,
    lang: rec.lang,
    quality: rec.quality || '1080p HD',
    sourceUrl: rec.sourceUrl,
    ...(rec.resolvedStreamUrl ? { resolvedStreamUrl: rec.resolvedStreamUrl } : {}),
    resolverType: rec.resolverType,
    ...(rec.referer ? { referer: rec.referer } : {}),
  };
}

function inferResolverTypeFromUrl(url: string, protocol: string): TrackRecord['resolverType'] {
  if (/^\/api\/(?:hls-proxy|vod-manifest)\//i.test(url) || protocol === 'hls' || /\.m3u8(\?|$)/i.test(url)) {
    return 'direct_hls';
  }
  if (/^\/api\/providers\/(?:vod|series-stream)\//i.test(url) || protocol === 'mp4' || /\.mp4(\?|$)/i.test(url)) {
    return 'direct_mp4';
  }
  if (/vidhide|smoothpre|earnvids|morencius|byse|vidara|filelions|streamwish/i.test(url)) {
    return 'vidhide_hls';
  }
  return 'direct_hls';
}

/**
 * Loads previously mapped/verified candidate sources for a movie or episode from
 * L1 -> Redis 8 -> PostgreSQL 18, filtering out quarantined or excluded URLs.
 */
export async function loadPersistedVodSourceTracks(opts: {
  mediaType: 'movie' | 'tv';
  tmdbId?: string | number | null;
  title?: string;
  season?: number;
  episode?: number;
  excludeUrls?: Iterable<string>;
  preferLang?: string;
}): Promise<TrackRecord[]> {
  const { entityType, entityId, redisKey } = buildVodSourceEntityKey(opts);
  const excluded = new Set<string>(opts.excludeUrls ? Array.from(opts.excludeUrls) : []);
  const wantLang = normalizeVodLanguageCode(opts.preferLang || 'ES');

  const filterAndRank = (records: PersistedVodSourceRecord[]): TrackRecord[] => {
    const filtered = records.filter((rec) => {
      if (!rec.healthy) return false;
      const playUrl = rec.resolvedStreamUrl || rec.sourceUrl;
      if (!playUrl) return false;
      if (excluded.has(playUrl) || excluded.has(rec.sourceUrl)) return false;
      if (isVodSourceUrlQuarantined(playUrl) || isVodSourceUrlQuarantined(rec.sourceUrl)) return false;
      return true;
    });
    filtered.sort((a, b) => {
      const aMatch = a.lang === wantLang ? 0 : 1;
      const bMatch = b.lang === wantLang ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.priority - b.priority;
    });
    return filtered.map(toTrackRecord);
  };

  const l1 = sourceMapL1Cache.get(entityId);
  if (l1 && l1.sources.length > 0) {
    return filterAndRank(l1.sources);
  }

  let payload: PersistedVodSourcePayload | null = null;
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    payload = await redisGetJson<PersistedVodSourcePayload>(redisKey).catch(() => null);
    if (payload && Array.isArray(payload.sources) && payload.sources.length > 0) {
      sourceMapL1Cache.set(entityId, payload);
      return filterAndRank(payload.sources);
    }

    if (isPostgresReady()) {
      const pgSources = await listMasterStreamSources({
        entityType,
        entityId,
        activeOnly: true,
        limit: 24,
      }).catch(() => []);

      if (pgSources.length > 0) {
        const mapped: PersistedVodSourceRecord[] = pgSources.map((row, idx) => {
          const isDown = row.health?.status === 'down' || (row.health?.failCount ?? 0) >= 3;
          const resolverType = inferResolverTypeFromUrl(row.sourceUrl, row.protocol);
          const isPlayableDirect =
            row.sourceUrl.startsWith('/api/') ||
            resolverType === 'direct_hls' ||
            resolverType === 'direct_mp4';
          return {
            id: row.externalId || `pg-src-${row.id}`,
            label: row.label,
            lang: normalizeVodLanguageCode(row.lang, row.label),
            quality: row.quality || '1080p HD',
            sourceUrl: row.sourceUrl,
            ...(isPlayableDirect ? { resolvedStreamUrl: row.sourceUrl } : {}),
            resolverType,
            referer: typeof row.headers?.Referer === 'string' ? row.headers.Referer : undefined,
            host: extractSourceHost(row.sourceUrl),
            providerId: row.providerId,
            priority: row.manualPriority || idx + 1,
            healthy: !isDown,
            updatedAt: row.updatedAt || Date.now(),
          };
        });
        const rebuilt: PersistedVodSourcePayload = {
          version: 1,
          entityType,
          entityId,
          savedAt: Date.now(),
          sources: mapped,
        };
        sourceMapL1Cache.set(entityId, rebuilt);
        void redisSetJson(redisKey, rebuilt, SOURCE_MAP_REDIS_TTL_SEC).catch(() => {});
        return filterAndRank(mapped);
      }
    }
  }

  return [];
}

/**
 * Persists verified/ranked candidate tracks for a movie or episode across
 * L1 memory, Redis 8, and PostgreSQL 18 (`stream_sources`) without blocking HTTP responses.
 */
export async function persistVodSourceMap(opts: {
  mediaType: 'movie' | 'tv';
  tmdbId?: string | number | null;
  title?: string;
  season?: number;
  episode?: number;
  tracks: TrackRecord[];
}): Promise<number> {
  if (!Array.isArray(opts.tracks) || opts.tracks.length === 0) return 0;
  const { entityType, entityId, redisKey } = buildVodSourceEntityKey(opts);
  const now = Date.now();

  const records: PersistedVodSourceRecord[] = [];
  const seenUrls = new Set<string>();

  for (let i = 0; i < opts.tracks.length && records.length < 18; i += 1) {
    const tr = opts.tracks[i];
    if (!tr) continue;
    // Never persist short-lived signed authorized VOD tokens or iframe embeds
    if (
      String(tr.id || '').startsWith('authorized-vod-') ||
      tr.resolverType === 'web_embed' ||
      tr.resolverType === 'bingetrix_en'
    ) {
      continue;
    }
    const playableUrl = String(tr.resolvedStreamUrl || tr.sourceUrl || '').trim();
    if (!playableUrl || seenUrls.has(playableUrl) || isVodSourceUrlQuarantined(playableUrl)) {
      continue;
    }
    seenUrls.add(playableUrl);

    const normalizedLang = normalizeVodLanguageCode(tr.lang, tr.label);
    records.push({
      id: String(tr.id || `vod-src-${i}`).slice(0, 120),
      label: String(tr.label || normalizedLang).slice(0, 140),
      lang: normalizedLang,
      quality: String(tr.quality || '1080p HD').slice(0, 32),
      sourceUrl: String(tr.sourceUrl || playableUrl).slice(0, 1500),
      ...(tr.resolvedStreamUrl ? { resolvedStreamUrl: tr.resolvedStreamUrl.slice(0, 1500) } : {}),
      resolverType: tr.resolverType,
      ...(tr.referer ? { referer: tr.referer.slice(0, 500) } : {}),
      host: extractSourceHost(playableUrl),
      providerId: extractProviderIdFromSourceUrl(playableUrl),
      priority: i + 1,
      healthy: true,
      updatedAt: now,
    });
  }

  if (records.length === 0) return 0;

  const payload: PersistedVodSourcePayload = {
    version: 1,
    entityType,
    entityId,
    savedAt: now,
    sources: records,
  };

  sourceMapL1Cache.set(entityId, payload);

  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    void redisSetJson(redisKey, payload, SOURCE_MAP_REDIS_TTL_SEC).catch(() => {});
    if (isPostgresReady()) {
      for (let i = 0; i < records.length; i += 1) {
        const rec = records[i];
        const storeUrl = rec.resolvedStreamUrl || rec.sourceUrl;
        const protocol: 'hls' | 'mp4' =
          rec.resolverType === 'direct_mp4' || /\.mp4(\?|$)/i.test(storeUrl) ? 'mp4' : 'hls';
        await upsertMasterStreamSource({
          entityType,
          entityId,
          providerId: rec.providerId,
          externalId: rec.id,
          protocol,
          sourceUrl: storeUrl,
          label: rec.label,
          lang: rec.lang,
          quality: rec.quality,
          resolutionHeight: parseResolutionHeight(rec.quality, rec.label),
          headers: rec.referer ? { Referer: rec.referer } : {},
          priorityMode: 'auto',
          manualPriority: rec.priority,
          isActive: true,
        }).catch(() => null);
        if ((i + 1) % 6 === 0) {
          await yieldToEventLoop();
        }
      }
    }
  }

  return records.length;
}
