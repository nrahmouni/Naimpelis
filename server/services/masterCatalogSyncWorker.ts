/**
 * @module server/services/masterCatalogSyncWorker
 * @description Decoupled background workers with Redis distributed locks (`SET NX PX`)
 * to synchronize, normalize, deduplicate, and enrich PostgreSQL Master Catalog tables
 * (`providers`, `channels`, `stream_sources`, `movies`, `series`, `seasons`, `episodes`,
 * `sports_events`, `event_channels`, `epg_programs`, `stream_health`) without blocking the API.
 */
import { isPostgresReady, pgQuery } from '../db/postgresClient.ts';
import { redisAcquireRawLock, redisReleaseLock, redisExtendLock, redisGetJson, redisSetJson } from '../db/redisClient.ts';
import {
  extractProviderIdFromSourceUrl,
  linkChannelToSportsEvent,
  listMasterChannels,
  parseResolutionHeight,
  upsertEpgProgramsBatch,
  upsertMasterChannel,
  upsertMasterMovie,
  upsertMasterProvider,
  upsertMasterSeries,
  upsertMasterStreamSource,
  upsertSportsEvent,
} from '../db/masterCatalogRepository.ts';
import { DEFAULT_PROVIDERS } from '../config/defaultProviders.ts';
import { listProvidersForAdmin } from './providers/xtreamProvidersRepository.ts';
import { getLiveChannelsFromRegistry } from './liveChannelsRepository.ts';
import { SPANISH_TDT_CHANNELS } from '../data/tdtChannels.ts';
import { getCachedFootballBoardSnapshot, getCachedSportsMatches } from '../routes/sports.ts';
import { loadSpanishEpgSchedule } from './epgService.ts';
import {
  enrichVodTitleDeterministic,
  matchSportsEventToChannels,
  normalizeCompetitionDeterministic,
} from './catalogMetadataEnricher.ts';
import { refreshStreamHealthAndSignalScores } from './signalScoringEngine.ts';
import {
  invalidateRedisCatalogDomain,
  REDIS_V1_KEYS,
} from './redisCatalogCache.ts';
import { MOVISTAR_LALIGA_CHANNEL_ID, MOVISTAR_LALIGA_DIAL } from './streamWarmupService.ts';
import {
  buildEntryKey,
  getIndexedCatalogEntriesSnapshot,
  runRefreshCycle,
  yieldToEventLoop,
} from './catalogRefreshService.ts';
import { logger } from '../utils/logger.ts';

function toRecord(value: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out[k] = v;
    }
  }
  return out;
}

export type MasterSyncScope =
  | 'all'
  | 'providers'
  | 'channels'
  | 'vod'
  | 'sports'
  | 'epg'
  | 'health';

export interface MasterSyncRunSummary {
  ok: boolean;
  scope: MasterSyncScope;
  lockedByOther: boolean;
  lockBackend: 'redis' | 'memory';
  startedAt: number;
  finishedAt: number;
  durationMs: number;
  counts: {
    providers: number;
    channels: number;
    sources: number;
    movies: number;
    series: number;
    episodes: number;
    sportsEvents: number;
    eventLinks: number;
    epgPrograms: number;
    healthScored: number;
  };
  enrichedCount: number;
  errors: string[];
}

let lastSyncSummary: MasterSyncRunSummary | null = null;
let periodicTimer: ReturnType<typeof setInterval> | null = null;

export function getLastMasterSyncSummary(): MasterSyncRunSummary | null {
  return lastSyncSummary;
}

async function syncProvidersInternal(): Promise<number> {
  if (!isPostgresReady()) return 0;
  let count = 0;

  // Built-in core providers (RTVE/TDT/Belix/DVB + Xtream defaults)
  const coreProviders = [
    { id: 'tdt-official', kind: 'tdt', name: 'TDT Oficial España', baseUrl: '', accentColor: '#22C55E', maxConcurrency: 12, rateLimitRpm: 300 },
    { id: 'dvb-headend', kind: 'dvb', name: 'DVB Headend Transcoder', baseUrl: '', accentColor: '#F59E0B', maxConcurrency: 3, rateLimitRpm: 60 },
    { id: 'futbolvivo', kind: 'sports', name: 'FutbolVivo Live', baseUrl: '', accentColor: '#10B981', maxConcurrency: 6, rateLimitRpm: 120 },
  ];
  for (const p of coreProviders) {
    if (await upsertMasterProvider({ ...p, enabled: true, healthStatus: 'healthy', healthScore: 88 })) {
      count += 1;
    }
  }

  for (const p of DEFAULT_PROVIDERS) {
    const ok = await upsertMasterProvider({
      id: p.id,
      kind: p.kind,
      name: p.name,
      baseUrl: p.baseUrl,
      accentColor: p.accentColor,
      enabled: p.enabled !== false,
      maxConcurrency: p.id === 'vod-4k' ? 10 : 6,
      rateLimitRpm: p.id === 'vod-4k' ? 240 : 120,
      healthStatus: p.enabled !== false ? 'healthy' : 'disabled',
      healthScore: p.id === 'vod-4k' ? 95 : 80,
    });
    if (ok) count += 1;
  }

  const adminProviders = await listProvidersForAdmin().catch(() => []);
  for (const ap of adminProviders) {
    const ok = await upsertMasterProvider({
      id: ap.id,
      kind: ap.kind,
      name: ap.name,
      accentColor: ap.accentColor,
      enabled: ap.enabled,
      healthStatus: ap.enabled ? 'healthy' : 'disabled',
      healthScore: ap.enabled ? 82 : 0,
      manualOverride: ap.manualOverride,
    });
    if (ok) count += 1;
  }

  await invalidateRedisCatalogDomain('providers').catch(() => 0);
  return count;
}

async function syncChannelsAndSourcesInternal(): Promise<{ channels: number; sources: number }> {
  if (!isPostgresReady()) return { channels: 0, sources: 0 };
  const liveChannels = getLiveChannelsFromRegistry();
  const sourceList = liveChannels.length > 0 ? liveChannels : SPANISH_TDT_CHANNELS;
  let channelsCount = 0;
  let sourcesCount = 0;

  for (const ch of sourceList) {
    const isDial54 = ch.id === MOVISTAR_LALIGA_CHANNEL_ID;
    const chOk = await upsertMasterChannel({
      id: ch.id,
      externalId: ch.id,
      dial: isDial54 ? MOVISTAR_LALIGA_DIAL : ch.dial,
      name: ch.name,
      shortMark: ch.shortMark,
      brandTone: ch.brandTone,
      network: ch.network,
      category: ch.category,
      quality: ch.quality,
      description: ch.description,
      logoUrl: ch.logoUrl ?? null,
      countryCode: ch.countryCode ?? null,
      sourceHub: ch.sourceHub ?? null,
      priorityRank: isDial54 ? 1 : ch.dial + 10,
      enabled: true,
    });
    if (chOk) channelsCount += 1;

    const tracks = Array.isArray(ch.channels) ? ch.channels : [];
    for (let i = 0; i < tracks.length; i += 1) {
      const tr = tracks[i];
      if (!tr?.sourceUrl) continue;
      const srcId = await upsertMasterStreamSource({
        entityType: 'channel',
        entityId: ch.id,
        providerId: extractProviderIdFromSourceUrl(tr.sourceUrl),
        externalId: tr.id,
        sourceUrl: tr.sourceUrl,
        label: tr.label || ch.name,
        lang: tr.lang || 'ES',
        quality: tr.quality || ch.quality || '',
        resolutionHeight: parseResolutionHeight(tr.quality, tr.label),
        headers: tr.referer ? { Referer: tr.referer } : {},
        manualPriority: i + 2,
        isActive: true,
      });
      if (srcId) sourcesCount += 1;
    }
    if (channelsCount > 0 && channelsCount % 20 === 0) {
      await yieldToEventLoop();
    }
  }

  await invalidateRedisCatalogDomain('channels').catch(() => 0);
  return { channels: channelsCount, sources: sourcesCount };
}

// Rotate through seasons independently of catalog sort order. Never probe playback slots here.
async function updateEpisodeIndex() {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return 0;
  const { ENV } = await import('../config/env.ts');
  const { indexSeason } = await import('../db/episodeIndex.ts');
  const { fetchTvSeriesDetailsPayload } = await import('../routes/catalog/tvDetailsHandler.ts');
  const key = ENV.tmdbApiKey ? 'master:episodes:cursor:v1' : 'master:episodes:indexed:v1';
  const cursor = await redisGetJson<{id: string; season: number}>(key);
  const page = await pgQuery<{id: string; tmdb_id: number}>(
    `SELECT id, tmdb_id FROM series WHERE is_active AND merged_into_id IS NULL
       AND tmdb_id > 0 AND id >= $1
       AND ($2::boolean OR COALESCE(metadata->>'gnulaUrl', '') <> '')
       ORDER BY id LIMIT 13`,
    [cursor?.id || '', Boolean(ENV.tmdbApiKey)], 'episode_index_page');
  if (!page) return 0;
  let written = 0;
  let pos = 0;
  let season = page.rows[0]?.id === cursor?.id ? cursor?.season || 1 : 1;
  const deadline = Date.now() + 20000;
  for (let i = 0; i < 12 && pos < page.rows.length && Date.now() < deadline; i++) {
    const row = page.rows[pos];
    const details = await fetchTvSeriesDetailsPayload({
      cleanId: String(row.tmdb_id), season, backgroundIndex: true,
    }).catch(() => null);
    if (details && Number(details.tmdbId) === Number(row.tmdb_id) && details.activeSeason === season) {
      written += await indexSeason(row.id, season, details.episodes);
    }
    const next = Array.isArray(details?.seasons)
      ? Math.min(...details.seasons.map((item: {seasonNumber: number}) => item.seasonNumber)
          .filter((n: number) => Number.isSafeInteger(n) && n > season)) : Infinity;
    if (Number.isFinite(next)) season = next;
    else { pos++; season = 1; }
    await yieldToEventLoop();
  }
  await redisSetJson(key, { id: page.rows[pos]?.id || '', season }, 604800);
  return written;
}

async function syncVodCatalogInternal(opts?: {
  maxItems?: number;
  forceResync?: boolean;
}): Promise<{
  movies: number;
  series: number;
  episodes: number;
  enriched: number;
}> {
  if (!isPostgresReady()) return { movies: 0, series: 0, episodes: 0, enriched: 0 };
  const limit = Math.max(20, Math.min(400, opts?.maxItems ?? 180));

  if (opts?.forceResync) {
    await runRefreshCycle(true).catch(() => null);
  }

  const cursorKey = 'master:vod:entry:v1';
  const cursor = opts?.forceResync ? '' : (await redisGetJson<string>(cursorKey)) || '';
  const indexed = await pgQuery<{
    entry_key: string;
    media_type: string;
    title: string;
    tmdb_id: number | null;
    year: string | null;
    sources: unknown;
  }>(
    `SELECT entry_key, media_type, title, tmdb_id, year, sources
     FROM catalog_index_entries
     WHERE entry_key > $2 ORDER BY entry_key
     LIMIT $1`,
    [limit, cursor],
    'sync_vod_from_catalog_index'
  );

  const rowsToSync =
    indexed?.rows && (cursor || indexed.rows.length > 0)
      ? indexed.rows
      : getIndexedCatalogEntriesSnapshot(limit).map((entry) => ({
          entry_key: buildEntryKey(entry),
          media_type: entry.mediaType,
          title: entry.title,
          tmdb_id: entry.tmdbId && entry.tmdbId > 0 ? entry.tmdbId : null,
          year: entry.year || null,
          sources: entry.sources,
        }));

  let movies = 0;
  let series = 0;

  let enrichedCount = 0;
  let processed = 0;

  for (const row of rowsToSync) {
    const rawTitle = String(row.title || '').trim();
    if (!rawTitle) continue;
    const isSeries = row.media_type === 'tv' || row.media_type === 'series';
    const enriched = await enrichVodTitleDeterministic(rawTitle, isSeries ? 'series' : 'movie');
    if (enriched.enriched) {
      enrichedCount += 1;
    }
    const parsedYear =
      enriched.year ?? (row.year && /^\d{4}$/.test(row.year) ? Number.parseInt(row.year, 10) : null);
    const sourcesList = Array.isArray(row.sources)
      ? row.sources.filter((s): s is string => typeof s === 'string')
      : [];

    if (isSeries) {
      const serId = await upsertMasterSeries({
        externalId: row.entry_key,
        tmdbId: row.tmdb_id,
        title: enriched.canonicalTitle,
        year: parsedYear,
        languages: [],
        aiEnriched: enriched.enriched,
        popularity: row.tmdb_id ? 60 : 30,
        metadata: { indexedSources: sourcesList },
      });
      if (serId) {
        series += 1;
      }
    } else {
      const movId = await upsertMasterMovie({
        externalId: row.entry_key,
        tmdbId: row.tmdb_id,
        title: enriched.canonicalTitle,
        year: parsedYear,
        languages: [],
        aiEnriched: enriched.enriched,
        popularity: row.tmdb_id ? 65 : 35,
        metadata: { indexedSources: sourcesList },
      });
      if (movId) movies += 1;
    }
    processed += 1;
    if (processed % 20 === 0) {
      await yieldToEventLoop();
    }
  }

  if (indexed) {
    const next = indexed.rows.length === limit ? indexed.rows[limit - 1].entry_key : '';
    await redisSetJson(cursorKey, next, 604800);
  }
  await Promise.all([
    invalidateRedisCatalogDomain('movies').catch(() => 0),
    invalidateRedisCatalogDomain('series').catch(() => 0),
    invalidateRedisCatalogDomain('search').catch(() => 0),
  ]);
  const episodes = await updateEpisodeIndex();
  return { movies, series, episodes, enriched: enrichedCount };
}

async function syncSportsEventsInternal(): Promise<{
  sportsEvents: number;
  eventLinks: number;
  enriched: number;
}> {
  if (!isPostgresReady()) return { sportsEvents: 0, eventLinks: 0, enriched: 0 };

  const availableChannels = await listMasterChannels({ limit: 250 });
  const channelPool = availableChannels.map((c) => ({
    id: c.id,
    name: c.name,
    dial: c.dial,
    category: c.category,
  }));

  const footballSnap = getCachedFootballBoardSnapshot();
  const sportsMatches = getCachedSportsMatches();
  let sportsEvents = 0;
  let eventLinks = 0;
  let enrichedCount = 0;

  type CandidateMatch = {
    id: string;
    title: string;
    competition: string;
    homeTeam: string;
    awayTeam: string;
    status: string;
    scoreHome: number | null;
    scoreAway: number | null;
    minute: string | null;
    startTime: number;
    sport: string;
  };

  const candidates: CandidateMatch[] = [];
  for (const m of footballSnap?.matches || []) {
    const raw = toRecord(m);
    const home = String(raw.homeTeam || raw.home || '').trim();
    const away = String(raw.awayTeam || raw.away || '').trim();
    const title = String(raw.title || (home && away ? `${home} vs ${away}` : '')).trim();
    if (!title) continue;
    const startTs =
      typeof raw.kickoffMs === 'number'
        ? raw.kickoffMs
        : typeof raw.startTimeMs === 'number'
          ? raw.startTimeMs
          : typeof raw.timestamp === 'number'
            ? raw.timestamp
            : Date.now();
    const stRaw = String(raw.status || '').toLowerCase();
    const status = /live|in_play|playing|1h|2h|ht/.test(stRaw)
      ? 'live'
      : /ft|finished|ended/.test(stRaw)
        ? 'finished'
        : 'scheduled';
    candidates.push({
      id: `evt_fb_${String(raw.id || `${home}_${away}_${startTs}`).replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 80)}`,
      title,
      competition: String(raw.competition || raw.league || 'Fútbol'),
      homeTeam: home,
      awayTeam: away,
      status,
      scoreHome: typeof raw.homeScore === 'number' ? raw.homeScore : null,
      scoreAway: typeof raw.awayScore === 'number' ? raw.awayScore : null,
      minute: raw.minute ? String(raw.minute) : null,
      startTime: startTs,
      sport: 'football',
    });
  }

  for (const sm of sportsMatches || []) {
    const raw = toRecord(sm);
    const title = String(raw.title || raw.name || '').trim();
    if (!title) continue;
    const id = `evt_sp_${String(raw.id || title).replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 80)}`;
    if (candidates.some((c) => c.id === id)) continue;
    candidates.push({
      id,
      title,
      competition: String(raw.competition || raw.category || 'Deportes'),
      homeTeam: String(raw.homeTeam || ''),
      awayTeam: String(raw.awayTeam || ''),
      status: raw.isLive ? 'live' : 'scheduled',
      scoreHome: null,
      scoreAway: null,
      minute: null,
      startTime: typeof raw.startTime === 'number' ? raw.startTime : Date.now(),
      sport: String(raw.sport || 'football'),
    });
  }

  for (let i = 0; i < Math.min(candidates.length, 80); i += 1) {
    const ev = candidates[i];
    const compInfo = await normalizeCompetitionDeterministic(ev.competition, ev.sport);
    if (compInfo.enriched) {
      enrichedCount += 1;
    }

    const eventId = await upsertSportsEvent({
      id: ev.id,
      externalId: ev.id,
      sport: compInfo.sport,
      competition: ev.competition,
      competitionNormalized: compInfo.canonicalCompetition,
      homeTeam: ev.homeTeam,
      awayTeam: ev.awayTeam,
      title: ev.title,
      status: ev.status,
      scoreHome: ev.scoreHome,
      scoreAway: ev.scoreAway,
      matchMinute: ev.minute,
      startTime: ev.startTime,
      aiEnriched: compInfo.enriched,
    });
    if (!eventId) continue;
    sportsEvents += 1;

    const recs = await matchSportsEventToChannels({
      title: ev.title,
      competition: compInfo.canonicalCompetition,
      homeTeam: ev.homeTeam,
      awayTeam: ev.awayTeam,
      availableChannels: channelPool,
    });
    for (const rec of recs) {
      const linked = await linkChannelToSportsEvent({
        eventId,
        channelId: rec.channelId,
        priorityRank: rec.priorityRank,
        confidence: rec.confidence,
        matchReason: rec.reason,
      });
      if (linked) eventLinks += 1;
    }
    if ((i + 1) % 15 === 0) {
      await yieldToEventLoop();
    }
  }

  await invalidateRedisCatalogDomain('sports').catch(() => 0);
  return { sportsEvents, eventLinks, enriched: enrichedCount };
}

async function syncEpgInternal(): Promise<number> {
  if (!isPostgresReady()) return 0;
  const schedule = await loadSpanishEpgSchedule().catch(() => null);
  if (!schedule) return 0;

  const knownChannels = new Set((await listMasterChannels({ includeDisabled: true, limit: 400 })).map((c) => c.id));
  const batch: Array<{
    id: string;
    channelId: string;
    externalId: string | null;
    title: string;
    subtitle: string | null;
    description: string | null;
    category: string | null;
    iconUrl: string | null;
    isLiveSport: boolean;
    startTime: number;
    endTime: number;
  }> = [];
  const now = Date.now();
  const maxHorizon = now + 24 * 3_600_000;

  const entries = schedule instanceof Map ? Array.from(schedule.entries()) : Object.entries(schedule);
  for (const [channelId, programs] of entries) {
    if (!knownChannels.has(channelId) || !Array.isArray(programs)) continue;
    for (const p of programs) {
      if (!p || typeof p.startMs !== 'number' || typeof p.stopMs !== 'number') continue;
      if (p.stopMs < now - 30 * 60_000 || p.startMs > maxHorizon) continue;
      batch.push({
        id: `epg_${channelId}_${p.startMs}`,
        channelId,
        externalId: `${channelId}:${p.startMs}`,
        title: String(p.title || 'Programa'),
        subtitle: p.subtitle ? String(p.subtitle) : null,
        description: p.description ? String(p.description) : null,
        category: p.category ? String(p.category) : null,
        iconUrl: p.icon ? String(p.icon) : null,
        isLiveSport: Boolean(p.isLiveSport),
        startTime: p.startMs,
        endTime: p.stopMs,
      });
      if (batch.length >= 400) break;
    }
    if (batch.length % 50 === 0 && batch.length > 0) {
      await yieldToEventLoop();
    }
    if (batch.length >= 400) break;
  }

  const written = await upsertEpgProgramsBatch(batch);
  await invalidateRedisCatalogDomain('epg').catch(() => 0);
  return written;
}

/**
 * Runs a Redis-locked (`SET NX PX`) Master Catalog sync cycle without blocking HTTP serving.
 */
export async function runMasterCatalogSync(
  scope: MasterSyncScope = 'all',
  opts?: { lockTtlMs?: number; forceResync?: boolean }
): Promise<MasterSyncRunSummary> {
  const startedAt = Date.now();
  const lockKey = REDIS_V1_KEYS.workerLock(`master-sync:${scope}`);
  const ttl = Math.max(2000, opts?.lockTtlMs ?? 300_000);
  const lock = await redisAcquireRawLock(lockKey, ttl);

  const summary: MasterSyncRunSummary = {
    ok: true,
    scope,
    lockedByOther: !lock.acquired,
    lockBackend: lock.backend,
    startedAt,
    finishedAt: startedAt,
    durationMs: 0,
    counts: {
      providers: 0,
      channels: 0,
      sources: 0,
      movies: 0,
      series: 0,
      episodes: 0,
      sportsEvents: 0,
      eventLinks: 0,
      epgPrograms: 0,
      healthScored: 0,
    },
    enrichedCount: 0,
    errors: [],
  };

  if (!lock.acquired) {
    summary.finishedAt = Date.now();
    summary.durationMs = summary.finishedAt - startedAt;
    return summary;
  }

  const heartbeat = setInterval(() => {
    void redisExtendLock(lock, ttl).catch(() => false);
  }, Math.floor(ttl / 3));
  heartbeat.unref();
  try {
    if (scope === 'all' || scope === 'providers') {
      try {
        summary.counts.providers = await syncProvidersInternal();
      } catch (err) {
        summary.errors.push(`providers: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (scope === 'all' || scope === 'channels') {
      try {
        const res = await syncChannelsAndSourcesInternal();
        summary.counts.channels = res.channels;
        summary.counts.sources = res.sources;
      } catch (err) {
        summary.errors.push(`channels: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (scope === 'all' || scope === 'vod') {
      try {
        const res = await syncVodCatalogInternal({ forceResync: Boolean(opts?.forceResync) });
        summary.counts.movies = res.movies;
        summary.counts.series = res.series;
        summary.counts.episodes = res.episodes;
        summary.enrichedCount += res.enriched;
      } catch (err) {
        summary.errors.push(`vod: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (scope === 'all' || scope === 'sports') {
      try {
        const res = await syncSportsEventsInternal();
        summary.counts.sportsEvents = res.sportsEvents;
        summary.counts.eventLinks = res.eventLinks;
        summary.enrichedCount += res.enriched;
      } catch (err) {
        summary.errors.push(`sports: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (scope === 'all' || scope === 'epg') {
      try {
        summary.counts.epgPrograms = await syncEpgInternal();
      } catch (err) {
        summary.errors.push(`epg: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (scope === 'all' || scope === 'health') {
      try {
        const res = await refreshStreamHealthAndSignalScores();
        summary.counts.healthScored = res.sourcesScored;
      } catch (err) {
        summary.errors.push(`health: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    summary.ok = summary.errors.length === 0;
  } finally {
    clearInterval(heartbeat);
    await redisReleaseLock(lock).catch(() => false);
    summary.finishedAt = Date.now();
    summary.durationMs = summary.finishedAt - startedAt;
    lastSyncSummary = summary;
    logger.info(
      {
        scope,
        durationMs: summary.durationMs,
        counts: summary.counts,
        enrichedCount: summary.enrichedCount,
        lockBackend: lock.backend,
      },
      'master_catalog_sync_completed'
    );
  }

  return summary;
}

export function startMasterCatalogSyncScheduler(intervalMs = 10 * 60_000): void {
  if (process.env.VITEST || process.env.NODE_ENV === 'test' || periodicTimer) return;
  periodicTimer = setInterval(() => {
    void runMasterCatalogSync('all').catch((err) => {
      logger.warn({ err }, 'master_catalog_periodic_sync_failed');
    });
  }, Math.max(60_000, intervalMs));
  periodicTimer.unref?.();
}

export function stopMasterCatalogSyncScheduler(): void {
  if (periodicTimer) {
    clearInterval(periodicTimer);
    periodicTimer = null;
  }
}
