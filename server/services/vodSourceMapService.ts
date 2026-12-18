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
import { LruTtlCache, SingleFlightRegistry } from '../utils/lruCache.ts';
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
  providerName?: string;
  priority: number;
  expiresAt?: number;
  healthy: boolean;
  updatedAt: number;
}

export interface VodMappedOptionItem extends PersistedVodSourceRecord {
  providerName: string;
  quarantined: boolean;
  quarantineReason?: string;
}

export interface VodMappedOptionTree {
  entityType: 'movie' | 'episode';
  entityId: string;
  cached: boolean;
  sourceLayer: 'l1' | 'redis' | 'postgres' | 'none';
  updatedAt: number;
  availableLanguages: NormalizedVodLang[];
  optionsByLanguage: Record<NormalizedVodLang, VodMappedOptionItem[]>;
  options: VodMappedOptionItem[];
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

type SharedLookup = { payload: PersistedVodSourcePayload; layer: 'redis' | 'postgres' | 'l1' };
const sourceReads = new SingleFlightRegistry<SharedLookup | null>();
const sourceMapL1Cache = new LruTtlCache<string, PersistedVodSourcePayload>(600, SOURCE_MAP_L1_TTL_MS);
const quarantinedUrlCache = new LruTtlCache<string, { reason: string; until: number }>(
  800,
  QUARANTINE_TTL_MS
);

const LANGUAGE_FALLBACK_ORDER: Record<NormalizedVodLang, readonly NormalizedVodLang[]> = {
  ES: ['ES', 'LAT', 'VOSE', 'EN'],
  LAT: ['LAT', 'ES', 'VOSE', 'EN'],
  VOSE: ['VOSE', 'EN', 'ES', 'LAT'],
  EN: ['EN', 'VOSE', 'ES', 'LAT'],
};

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
    /\b(?:CASTELLANO|ESPAÑA|ESPANA|ES-ES|ESPAÑOL\s+DE\s+ESPAÑA|ESPANOL\s+DE\s+ESPAÑA|ESPANOL\s+DE\s+ESPANA)\b/.test(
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

export function inferSourceProviderName(
  id: string,
  label: string,
  sourceUrl: string,
  providerId?: string | null
): string {
  const hay = `${id} ${label} ${sourceUrl}`.toLowerCase();
  if (hay.includes('seriesmetro') || hay.includes('series-metro')) return 'SeriesMetro';
  if (hay.includes('movidy')) return 'Movidy';
  if (hay.includes('gnula')) return 'GNULA';
  if (hay.includes('bingetrix') || hay.includes('vidbuzz')) return 'Bingetrix';
  if (hay.includes('clipbox')) return 'ClipBox';
  if (hay.includes('vidrock')) return 'VidRock';
  if (hay.includes('vest')) return 'Vest';
  if (providerId || sourceUrl.startsWith('/api/providers/')) return 'Provider';
  return 'Direct';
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

export function getVodSourceQuarantineInfo(
  url: string | undefined | null
): { reason: string; until: number } | null {
  const clean = String(url || '').trim();
  if (!clean) return null;
  const hit = quarantinedUrlCache.get(clean);
  if (!hit) return null;
  if (hit.until <= Date.now()) {
    quarantinedUrlCache.delete(clean);
    return null;
  }
  return hit;
}

export function isVodSourceUrlQuarantined(
  url: string | undefined | null,
  opts?: { ignoreSoftProbe?: boolean }
): boolean {
  const info = getVodSourceQuarantineInfo(url);
  if (!info) return false;
  if (opts?.ignoreSoftProbe && info.reason === 'track_probe_failed') {
    return false;
  }
  return true;
}

export function quarantineVodSourceUrl(url: string | undefined | null, reason = 'playback_error'): void {
  const clean = String(url || '').trim();
  if (!clean) return;
  const nowMs = Date.now();
  const transient = /^(?:track_probe_failed|timeout|network_unreachable|http_5\d\d|fragLoadError|client_playback_failover)$/i;
  const ttl = transient.test(reason) ? 30_000 : QUARANTINE_TTL_MS;
  const entry = { reason: reason.slice(0, 80), until: nowMs + ttl };
  quarantinedUrlCache.set(clean, entry);

  // Apply quarantine at read time. Mutating cached health would outlive the penalty.
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    const qKey = `riffantv:v1:sources:quarantine:${hashSourceUrl(clean)}`;
    void redisSetJson(qKey, entry, Math.min(QUARANTINE_REDIS_TTL_SEC, ttl / 1000)).catch(() => {});
    if (isPostgresReady()) {
      void pgExec(
        `UPDATE stream_sources
         SET is_active = FALSE, updated_at = $2
         WHERE source_url = $1`,
        [clean.slice(0, 1500), nowMs],
        'vod_source_quarantine_pg'
      ).catch(() => {});
    }
  }
}

function getPersistedVodOptionTier(item: VodMappedOptionItem): number {
  const idLower = String(item.id || '').toLowerCase();
  const provLower = String(item.providerName || '').toLowerCase();
  const urlLower = String(item.resolvedStreamUrl || item.sourceUrl || '').toLowerCase();
  if (
    item.resolverType === 'movidy_embed' ||
    item.resolverType === 'bingetrix_en' ||
    idLower.startsWith('movidy-') ||
    idLower.startsWith('gnula-') ||
    idLower.startsWith('seriesmetro-') ||
    idLower.startsWith('bingetrix-') ||
    idLower.startsWith('vidbuzz-') ||
    idLower.startsWith('vidrock-') ||
    provLower === 'movidy' ||
    provLower === 'gnula' ||
    provLower === 'seriesmetro' ||
    provLower === 'bingetrix' ||
    provLower === 'vidrock'
  ) {
    return 0;
  }
  if (
    item.providerId ||
    idLower.startsWith('provider-') ||
    idLower.startsWith('provider-clicked-') ||
    urlLower.startsWith('/api/providers/')
  ) {
    return 2;
  }
  return 1;
}

// Recognise explicit epoch expiries only. Never infer lifetime from opaque token contents.
function sourceExpiry(raw: string): number | undefined {
  try {
    const url = new URL(raw, 'https://local.invalid');
    for (const key of ['expires', 'exp', 'Expires', 'expire']) {
      const value = url.searchParams.get(key);
      if (value && /^(?:[0-9]{10}|[0-9]{13})$/.test(value)) {
        return Number(value) * (value.length === 10 ? 1000 : 1);
      }
    }
  } catch { return undefined; }
}

/**
 * Pure deterministic ranking of mapped VOD options by preferred language, health,
 * Core VOD source tier (Movidy/Gnula/SeriesMetro/BingeTrix strictly > Xtream),
 * direct playability, and priority without ever mixing Castellano (`ES`) and Latino (`LAT`).
 */
export function rankVodOptionsByPreference(
  records: readonly PersistedVodSourceRecord[],
  preferLangRaw = 'ES',
  excludeUrls?: Iterable<string>
): VodMappedOptionItem[] {
  const wantLang = normalizeVodLanguageCode(preferLangRaw);
  const langOrder = LANGUAGE_FALLBACK_ORDER[wantLang];
  const excluded = new Set<string>(
    excludeUrls ? Array.from(excludeUrls, (u) => String(u || '').trim()).filter(Boolean) : []
  );

  const now = Date.now();
  const enriched: VodMappedOptionItem[] = records.filter(rec => {
    const expiry = rec.expiresAt ?? sourceExpiry(rec.resolvedStreamUrl || rec.sourceUrl);
    return !expiry || expiry > now + 15_000;
  }).map((rec) => {
    const playUrl = rec.resolvedStreamUrl || rec.sourceUrl;
    const qInfo =
      getVodSourceQuarantineInfo(playUrl) || getVodSourceQuarantineInfo(rec.sourceUrl);
    const isExcluded =
      excluded.has(playUrl) || excluded.has(rec.sourceUrl);
    const quarantined = Boolean(qInfo || isExcluded);
    return {
      ...rec,
      providerName:
        rec.providerName ||
        inferSourceProviderName(rec.id, rec.label, playUrl, rec.providerId),
      healthy: rec.healthy && !quarantined,
      quarantined,
      ...(qInfo ? { quarantineReason: qInfo.reason } : isExcluded ? { quarantineReason: 'excluded' } : {}),
    };
  });

  enriched.sort((a, b) => {
    // 1. Healthy non-quarantined options strictly ahead of dead/quarantined ones
    if (a.healthy !== b.healthy) return a.healthy ? -1 : 1;
    // 2. Language preference rank (strict ES vs LAT separation)
    const aLangIdx = langOrder.indexOf(a.lang);
    const bLangIdx = langOrder.indexOf(b.lang);
    const safeALang = aLangIdx >= 0 ? aLangIdx : 99;
    const safeBLang = bLangIdx >= 0 ? bLangIdx : 99;
    if (safeALang !== safeBLang) return safeALang - safeBLang;
    // 3. Core VOD integrations strictly ahead of generic direct & Xtream backup sources
    const tierDiff = getPersistedVodOptionTier(a) - getPersistedVodOptionTier(b);
    if (tierDiff !== 0) return tierDiff;
    // 4. Immediately playable direct/resolved streams ahead of unresolved links
    const aReady = a.resolvedStreamUrl ? 0 : 1;
    const bReady = b.resolvedStreamUrl ? 0 : 1;
    if (aReady !== bReady) return aReady - bReady;
    // 5. Explicit priority order
    return a.priority - b.priority;
  });

  return enriched;
}

/**
 * Selects the next healthy option for automatic failover after a playback failure,
 * preferring same-language working mirrors first before falling back across languages.
 */
export function pickNextHealthyVodOption(
  options: readonly VodMappedOptionItem[],
  failedUrls: Iterable<string>,
  preferLangRaw = 'ES'
): VodMappedOptionItem | null {
  const ranked = rankVodOptionsByPreference(options, preferLangRaw, failedUrls);
  return ranked.find((opt) => opt.healthy && !opt.quarantined) || null;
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
    quality: rec.quality || '',
    sourceUrl: rec.sourceUrl,
    ...(rec.resolvedStreamUrl ? { resolvedStreamUrl: rec.resolvedStreamUrl } : {}),
    resolverType: rec.resolverType,
    ...(rec.referer ? { referer: rec.referer } : {}),
  };
}

function inferResolverTypeFromUrl(url: string, protocol: string): TrackRecord['resolverType'] {
  if (!/\.(?:m3u8|mp4)(?:[?#]|$)/i.test(url) && !url.startsWith('/api/') && /vidhide|smoothpre|earnvids|morencius|byse|vidara|filelions|streamwish/i.test(extractSourceHost(url))) {
    return 'vidhide_hls';
  }
  if (/^\/api\/(?:hls-proxy|vod-manifest)\//i.test(url) || protocol === 'hls' || /\.m3u8(\?|$)/i.test(url)) {
    return 'direct_hls';
  }
  if (/^\/api\/providers\/(?:vod|series-stream)\//i.test(url) || protocol === 'mp4' || /\.mp4(\?|$)/i.test(url)) {
    return 'direct_mp4';
  }
  return 'direct_hls';
}

function buildOptionTreeFromRecords(opts: {
  entityType: 'movie' | 'episode';
  entityId: string;
  sourceLayer: 'l1' | 'redis' | 'postgres' | 'none';
  updatedAt: number;
  records: readonly PersistedVodSourceRecord[];
  preferLang?: string;
  excludeUrls?: Iterable<string>;
}): VodMappedOptionTree {
  const ranked = rankVodOptionsByPreference(
    opts.records,
    opts.preferLang || 'ES',
    opts.excludeUrls
  );
  const optionsByLanguage: Record<NormalizedVodLang, VodMappedOptionItem[]> = {
    ES: [],
    LAT: [],
    VOSE: [],
    EN: [],
  };
  for (const item of ranked) {
    optionsByLanguage[item.lang].push(item);
  }
  const canonicalLangs: NormalizedVodLang[] = ['ES', 'LAT', 'VOSE', 'EN'];
  const availableLanguages = canonicalLangs.filter((langCode) =>
    optionsByLanguage[langCode].some((opt) => opt.healthy && !opt.quarantined)
  );
  return {
    entityType: opts.entityType,
    entityId: opts.entityId,
    cached: ranked.length > 0,
    sourceLayer: ranked.length > 0 ? opts.sourceLayer : 'none',
    updatedAt: opts.updatedAt,
    availableLanguages,
    optionsByLanguage,
    options: ranked,
  };
}

/**
 * Loads the complete mapped option/server/language tree for a movie or episode from
 * L1 memory -> Redis 8 -> PostgreSQL 18 (`stream_sources`), ranked by preferred language
 * and health status with quarantined hosts marked/deprioritized.
 */
export async function loadPersistedVodOptionTree(opts: {
  mediaType: 'movie' | 'tv';
  tmdbId?: string | number | null;
  title?: string;
  season?: number;
  episode?: number;
  excludeUrls?: Iterable<string>;
  preferLang?: string;
}): Promise<VodMappedOptionTree> {
  const { entityType, entityId, redisKey } = buildVodSourceEntityKey(opts);

  const l1 = sourceMapL1Cache.get(entityId);
  if (l1 && l1.sources.length > 0) {
    return buildOptionTreeFromRecords({
      entityType,
      entityId,
      sourceLayer: 'l1',
      updatedAt: l1.savedAt,
      records: l1.sources,
      preferLang: opts.preferLang,
      excludeUrls: opts.excludeUrls,
    });
  }

  // Single-flight only the raw read. Exclusions, health and language are per viewer.
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    const shared = await sourceReads.run(entityId, async (): Promise<SharedLookup | null> => {
      const current = () => sourceMapL1Cache.get(entityId);
      const payload = await Promise.race([
        redisGetJson<PersistedVodSourcePayload>(redisKey).catch(() => null),
        new Promise<null>(resolve => setTimeout(() => resolve(null), 100)),
      ]);
      const concurrent = current();
      if (concurrent) return { payload: concurrent, layer: 'l1' };
      if (payload?.entityId === entityId && payload.entityType === entityType &&
          Array.isArray(payload.sources) && payload.sources.length) {
        sourceMapL1Cache.set(entityId, payload);
        return { payload, layer: 'redis' };
      }
      if (!isPostgresReady()) return null;
      const pgSources = await listMasterStreamSources({
        entityType,
        entityId,
        activeOnly: true,
        limit: 24,
      }).catch(() => []);

      const newer = current();
      if (newer) return { payload: newer, layer: 'l1' };
      if (pgSources.length > 0) {
        const mapped: PersistedVodSourceRecord[] = pgSources.map((row, idx) => {
          const isDown = row.health?.status === 'down' && row.health.checkedAt >= Date.now() - 300_000;
          const resolverType = inferResolverTypeFromUrl(row.sourceUrl, row.protocol);
          const isPlayableDirect =
            row.sourceUrl.startsWith('/api/') ||
            resolverType === 'direct_hls' ||
            resolverType === 'direct_mp4';
          const sourceId = row.externalId || `pg-src-${row.id}`;
          return {
            id: sourceId,
            label: row.label,
            lang: normalizeVodLanguageCode(row.lang, row.label),
            quality: row.quality || '',
            sourceUrl: row.sourceUrl,
            ...(isPlayableDirect ? { resolvedStreamUrl: row.sourceUrl } : {}),
            resolverType,
            referer: typeof row.headers?.Referer === 'string' ? row.headers.Referer : undefined,
            host: extractSourceHost(row.sourceUrl),
            providerId: row.providerId,
            providerName: inferSourceProviderName(sourceId, row.label, row.sourceUrl, row.providerId),
            priority: row.manualPriority || idx + 1,
            expiresAt: row.tokenExpiresAt ?? sourceExpiry(row.sourceUrl),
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
        return { payload: rebuilt, layer: 'postgres' };
      }
      return null;
    });
    if (shared) return buildOptionTreeFromRecords({
      entityType, entityId, sourceLayer: shared.layer,
      updatedAt: shared.payload.savedAt, records: shared.payload.sources,
      preferLang: opts.preferLang, excludeUrls: opts.excludeUrls,
    });
  }

  return buildOptionTreeFromRecords({
    entityType,
    entityId,
    sourceLayer: 'none',
    updatedAt: 0,
    records: [],
    preferLang: opts.preferLang,
    excludeUrls: opts.excludeUrls,
  });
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
  const tree = await loadPersistedVodOptionTree(opts);
  return tree.options
    .filter((opt) => opt.healthy && !opt.quarantined)
    .map(toTrackRecord);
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
    const expiresAt = sourceExpiry(playableUrl);
    if ((expiresAt && expiresAt <= now + 15_000) || playableUrl.length > 16384 ||
        (tr.sourceUrl?.length || 0) > 16384 || !playableUrl || seenUrls.has(playableUrl) || isVodSourceUrlQuarantined(playableUrl)) {
      continue;
    }
    seenUrls.add(playableUrl);

    const normalizedLang = normalizeVodLanguageCode(tr.lang, tr.label);
    const idClean = String(tr.id || `vod-src-${i}`).slice(0, 120);
    const labelClean = String(tr.label || normalizedLang).slice(0, 140);
    const providerId = extractProviderIdFromSourceUrl(playableUrl);
    records.push({
      id: idClean,
      label: labelClean,
      lang: normalizedLang,
      quality: String(tr.quality || '').slice(0, 32),
      sourceUrl: String(tr.sourceUrl || playableUrl),
      ...(tr.resolvedStreamUrl ? { resolvedStreamUrl: tr.resolvedStreamUrl } : {}),
      resolverType: tr.resolverType,
      ...(tr.referer ? { referer: tr.referer.slice(0, 500) } : {}),
      host: extractSourceHost(playableUrl),
      providerId,
      providerName: inferSourceProviderName(idClean, labelClean, playableUrl, providerId),
      priority: i + 1,
      expiresAt,
      healthy: true,
      updatedAt: now,
    });
  }

  if (records.length === 0) return 0;

  // Fast extraction can finish after just one language. Keep other recent options
  // with their own timestamps, without re-writing them as fresh observations in PG.
  const refreshed = new Set(records.map(rec => rec.lang));
  const carried = (sourceMapL1Cache.get(entityId)?.sources || []).filter(rec =>
    !refreshed.has(rec.lang) && rec.updatedAt > now - SOURCE_MAP_L1_TTL_MS &&
    !seenUrls.has(rec.resolvedStreamUrl || rec.sourceUrl)
  );
  const payload: PersistedVodSourcePayload = {
    version: 1,
    entityType,
    entityId,
    savedAt: now,
    sources: [...records, ...carried].slice(0, 24),
  };

  sourceMapL1Cache.set(entityId, payload);

  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    void redisSetJson(redisKey, payload, SOURCE_MAP_REDIS_TTL_SEC).catch(() => {});
    if (isPostgresReady()) {
      for (let i = 0; i < records.length; i += 1) {
        const rec = records[i];
        const storeUrl = rec.resolvedStreamUrl || rec.sourceUrl;
        const protocol: 'hls' | 'mp4' | 'embed' =
          !rec.resolvedStreamUrl && rec.resolverType === 'vidhide_hls' ? 'embed' :
          rec.resolverType === 'direct_mp4' || /\.mp4(\?|$)/i.test(storeUrl) ? 'mp4' : 'hls';
        await upsertMasterStreamSource({
          entityType,
          entityId,
          providerId: rec.providerId,
          externalId: rec.id,
          protocol,
          sourceUrl: storeUrl,
          tokenExpiresAt: rec.expiresAt,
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
