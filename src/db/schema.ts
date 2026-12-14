import {
  bigint,
  bigserial,
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const qoeMetrics = pgTable('qoe_metrics', {
  id: serial('id').primaryKey(),
  sampleId: text('sample_id').notNull(),
  platform: text('platform').notNull(), // web | pwa | android-mobile | android-tv | smart-tv | music-app
  vertical: text('vertical').notNull().default('tv'), // cine | futbol | tv | music | kids | juegos | iptv
  startupMs: integer('startup_ms').notNull(),
  rebufferCount: integer('rebuffer_count').notNull().default(0),
  rebufferMs: integer('rebuffer_ms').notNull().default(0),
  resolution: text('resolution'),
  stallFailoverUsed: boolean('stall_failover_used').notNull().default(false),
  failed: boolean('failed').notNull().default(false),
  sourceUrl: text('source_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const channelHealthSnapshots = pgTable('channel_health_snapshots', {
  trackKey: text('track_key').primaryKey(),
  status: text('status').notNull(), // up | degraded | down | unknown
  latencyMs: integer('latency_ms'),
  failCount: integer('fail_count').notNull().default(0),
  hasVideo: boolean('has_video').notNull().default(true),
  audioOnly: boolean('audio_only').notNull().default(false),
  videoCodec: text('video_codec'),
  audioCodec: text('audio_codec'),
  checkedAt: timestamp('checked_at', { withTimezone: true }).defaultNow().notNull(),
});

export const catalogIndexEntries = pgTable('catalog_index_entries', {
  entryKey: text('entry_key').primaryKey(),
  mediaType: text('media_type').notNull(),
  title: text('title').notNull(),
  tmdbId: integer('tmdb_id'),
  year: text('year'),
  sources: jsonb('sources').$type<string[]>().notNull().default([]),
  indexedAt: timestamp('indexed_at', { withTimezone: true }).defaultNow().notNull(),
});

export const adminAuditEvents = pgTable('admin_audit_events', {
  id: serial('id').primaryKey(),
  eventId: text('event_id').notNull(),
  actor: text('actor').notNull(),
  action: text('action').notNull(),
  target: text('target').notNull(),
  severity: text('severity').notNull().default('info'), // info | warn | error
  details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export interface StoredXtreamAccountRecord {
  username: string;
  password: string;
  active: boolean;
}

export const xtreamProviders = pgTable('xtream_providers', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull().default('xtream'),
  name: text('name').notNull(),
  baseUrl: text('base_url').notNull(),
  accentColor: text('accent_color').notNull().default('#8B5CF6'),
  enabled: boolean('enabled').notNull().default(true),
  accounts: jsonb('accounts').$type<StoredXtreamAccountRecord[]>().notNull().default([]),
  seedVersion: integer('seed_version').notNull().default(1),
  manualOverride: boolean('manual_override').notNull().default(false),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const xtreamCatalogCache = pgTable('xtream_catalog_cache', {
  providerId: text('provider_id').primaryKey(),
  syncedAt: bigint('synced_at', { mode: 'number' }).notNull(),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
  counts: jsonb('counts').$type<Record<string, number>>().notNull().default({}),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
});

export interface StoredLiveChannelTrackRecord {
  id: string;
  label: string;
  lang: string;
  quality: string;
  sourceUrl: string;
  resolverType: string;
  referer?: string;
}

export const liveChannelsRegistry = pgTable('live_channels_registry', {
  id: text('id').primaryKey(),
  dial: integer('dial').notNull().default(999),
  name: text('name').notNull(),
  shortMark: text('short_mark').notNull().default('TV'),
  brandTone: text('brand_tone').notNull().default('#8B5CF6'),
  network: text('network').notNull().default('RiffanTV'),
  category: text('category').notNull().default('generalistas'),
  quality: text('quality').notNull().default('1080p HD'),
  description: text('description').notNull().default(''),
  logoUrl: text('logo_url'),
  countryCode: text('country_code'),
  sourceHub: text('source_hub'),
  tracks: jsonb('tracks').$type<StoredLiveChannelTrackRecord[]>().notNull().default([]),
  enabled: boolean('enabled').notNull().default(true),
  manualOverride: boolean('manual_override').notNull().default(false),
  seedVersion: integer('seed_version').notNull().default(1),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

// ============================================================================
// Master Catalog & Signal Intelligence Tables (Migration 010)
// ============================================================================

export const providersTable = pgTable('providers', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull().default('xtream'),
  name: text('name').notNull(),
  baseUrl: text('base_url').notNull().default(''),
  accentColor: text('accent_color').notNull().default('#8B5CF6'),
  enabled: boolean('enabled').notNull().default(true),
  maxConcurrency: integer('max_concurrency').notNull().default(6),
  rateLimitRpm: integer('rate_limit_rpm').notNull().default(120),
  healthStatus: text('health_status').notNull().default('unknown'),
  healthScore: real('health_score').notNull().default(75),
  lastHealthAt: bigint('last_health_at', { mode: 'number' }),
  lastError: text('last_error'),
  credentials: jsonb('credentials').$type<Record<string, unknown>>().notNull().default({}),
  manualOverride: boolean('manual_override').notNull().default(false),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const channelsTable = pgTable('channels', {
  id: text('id').primaryKey(),
  externalId: text('external_id'),
  canonicalSlug: text('canonical_slug').notNull(),
  dedupeHash: text('dedupe_hash').notNull(),
  dial: integer('dial').notNull().default(999),
  name: text('name').notNull(),
  shortMark: text('short_mark').notNull().default('TV'),
  brandTone: text('brand_tone').notNull().default('#8B5CF6'),
  network: text('network').notNull().default('RiffanTV'),
  category: text('category').notNull().default('generalistas'),
  quality: text('quality').notNull().default('1080p HD'),
  description: text('description').notNull().default(''),
  logoUrl: text('logo_url'),
  countryCode: text('country_code'),
  sourceHub: text('source_hub'),
  priorityRank: integer('priority_rank').notNull().default(100),
  priorityLocked: boolean('priority_locked').notNull().default(false),
  manualPriority: boolean('manual_priority').notNull().default(false),
  enabled: boolean('enabled').notNull().default(true),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const moviesTable = pgTable('movies', {
  id: text('id').primaryKey(),
  externalId: text('external_id'),
  tmdbId: integer('tmdb_id'),
  canonicalSlug: text('canonical_slug').notNull(),
  dedupeHash: text('dedupe_hash').notNull(),
  title: text('title').notNull(),
  originalTitle: text('original_title'),
  normalizedTitle: text('normalized_title').notNull(),
  year: integer('year'),
  overview: text('overview').notNull().default(''),
  posterUrl: text('poster_url'),
  backdropUrl: text('backdrop_url'),
  popularity: real('popularity').notNull().default(0),
  rating: real('rating').notNull().default(0),
  runtimeMin: integer('runtime_min'),
  genres: jsonb('genres').$type<string[]>().notNull().default([]),
  languages: jsonb('languages').$type<string[]>().notNull().default([]),
  audioTracks: jsonb('audio_tracks').$type<string[]>().notNull().default([]),
  aiEnriched: boolean('ai_enriched').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  mergedIntoId: text('merged_into_id'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const seriesTable = pgTable('series', {
  id: text('id').primaryKey(),
  externalId: text('external_id'),
  tmdbId: integer('tmdb_id'),
  canonicalSlug: text('canonical_slug').notNull(),
  dedupeHash: text('dedupe_hash').notNull(),
  title: text('title').notNull(),
  originalTitle: text('original_title'),
  normalizedTitle: text('normalized_title').notNull(),
  year: integer('year'),
  overview: text('overview').notNull().default(''),
  posterUrl: text('poster_url'),
  backdropUrl: text('backdrop_url'),
  popularity: real('popularity').notNull().default(0),
  rating: real('rating').notNull().default(0),
  status: text('status').notNull().default('returning'),
  genres: jsonb('genres').$type<string[]>().notNull().default([]),
  languages: jsonb('languages').$type<string[]>().notNull().default([]),
  aiEnriched: boolean('ai_enriched').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  mergedIntoId: text('merged_into_id'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const seasonsTable = pgTable('seasons', {
  id: text('id').primaryKey(),
  seriesId: text('series_id').notNull(),
  seasonNumber: integer('season_number').notNull(),
  title: text('title').notNull().default(''),
  overview: text('overview').notNull().default(''),
  posterUrl: text('poster_url'),
  airDate: text('air_date'),
  episodeCount: integer('episode_count').notNull().default(0),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const episodesTable = pgTable('episodes', {
  id: text('id').primaryKey(),
  seriesId: text('series_id').notNull(),
  seasonId: text('season_id').notNull(),
  externalId: text('external_id'),
  seasonNumber: integer('season_number').notNull(),
  episodeNumber: integer('episode_number').notNull(),
  title: text('title').notNull(),
  overview: text('overview').notNull().default(''),
  stillUrl: text('still_url'),
  runtimeMin: integer('runtime_min'),
  airDate: text('air_date'),
  languages: jsonb('languages').$type<string[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const streamSourcesTable = pgTable('stream_sources', {
  id: text('id').primaryKey(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  channelId: text('channel_id'),
  movieId: text('movie_id'),
  episodeId: text('episode_id'),
  providerId: text('provider_id'),
  externalId: text('external_id'),
  sourceHash: text('source_hash').notNull(),
  protocol: text('protocol').notNull().default('hls'),
  sourceUrl: text('source_url').notNull(),
  label: text('label').notNull().default('HD'),
  lang: text('lang').notNull().default('ES'),
  quality: text('quality').notNull().default('1080p'),
  resolutionHeight: integer('resolution_height'),
  videoCodec: text('video_codec'),
  audioCodec: text('audio_codec'),
  drmType: text('drm_type').notNull().default('none'),
  headers: jsonb('headers').$type<Record<string, string>>().notNull().default({}),
  tokenTtlSec: integer('token_ttl_sec'),
  tokenExpiresAt: bigint('token_expires_at', { mode: 'number' }),
  priorityMode: text('priority_mode').notNull().default('auto'),
  manualPriority: integer('manual_priority').notNull().default(100),
  priorityLocked: boolean('priority_locked').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const streamHealthTable = pgTable('stream_health', {
  sourceId: text('source_id').primaryKey(),
  status: text('status').notNull().default('unknown'),
  healthScore: real('health_score').notNull().default(50),
  ttffMs: integer('ttff_ms'),
  latencyMs: integer('latency_ms'),
  successRate: real('success_rate').notNull().default(1),
  successCount: integer('success_count').notNull().default(0),
  failCount: integer('fail_count').notNull().default(0),
  recentErrors: integer('recent_errors').notNull().default(0),
  stabilityScore: real('stability_score').notNull().default(80),
  resolutionWidth: integer('resolution_width'),
  resolutionHeight: integer('resolution_height'),
  videoCodec: text('video_codec'),
  audioCodec: text('audio_codec'),
  audioOnly: boolean('audio_only').notNull().default(false),
  deviceCompat: jsonb('device_compat')
    .$type<Record<string, boolean>>()
    .notNull()
    .default({ web: true, apk: true, 'tv-es5': true, tizen: true, lg: true }),
  lastHttpStatus: integer('last_http_status'),
  lastError: text('last_error'),
  checkedAt: bigint('checked_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const sportsEventsTable = pgTable('sports_events', {
  id: text('id').primaryKey(),
  externalId: text('external_id'),
  canonicalSlug: text('canonical_slug').notNull(),
  dedupeHash: text('dedupe_hash').notNull(),
  sport: text('sport').notNull().default('football'),
  competition: text('competition').notNull().default(''),
  competitionNormalized: text('competition_normalized').notNull().default(''),
  homeTeam: text('home_team').notNull().default(''),
  awayTeam: text('away_team').notNull().default(''),
  title: text('title').notNull(),
  status: text('status').notNull().default('scheduled'),
  scoreHome: integer('score_home'),
  scoreAway: integer('score_away'),
  matchMinute: text('match_minute'),
  startTime: bigint('start_time', { mode: 'number' }).notNull(),
  endTime: bigint('end_time', { mode: 'number' }),
  aiEnriched: boolean('ai_enriched').notNull().default(false),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const eventChannelsTable = pgTable(
  'event_channels',
  {
    eventId: text('event_id').notNull(),
    channelId: text('channel_id').notNull(),
    priorityRank: integer('priority_rank').notNull().default(50),
    manualPinned: boolean('manual_pinned').notNull().default(false),
    confidence: real('confidence').notNull().default(0.8),
    matchReason: text('match_reason').notNull().default(''),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.eventId, table.channelId] })]
);

export const epgProgramsTable = pgTable('epg_programs', {
  id: text('id').primaryKey(),
  channelId: text('channel_id').notNull(),
  externalId: text('external_id'),
  title: text('title').notNull(),
  subtitle: text('subtitle'),
  description: text('description'),
  category: text('category'),
  iconUrl: text('icon_url'),
  isLiveSport: boolean('is_live_sport').notNull().default(false),
  startTime: bigint('start_time', { mode: 'number' }).notNull(),
  endTime: bigint('end_time', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const playbackHistoryTable = pgTable(
  'playback_history',
  {
    uid: text('uid').notNull(),
    itemId: text('item_id').notNull(),
    mediaType: text('media_type').notNull().default('movie'),
    movieId: text('movie_id'),
    seriesId: text('series_id'),
    episodeId: text('episode_id'),
    channelId: text('channel_id'),
    tmdbId: integer('tmdb_id'),
    title: text('title').notNull().default(''),
    posterUrl: text('poster_url'),
    backdropUrl: text('backdrop_url'),
    seasonNumber: integer('season_number'),
    episodeNumber: integer('episode_number'),
    resumeTimeSec: integer('resume_time_sec').notNull().default(0),
    durationSec: integer('duration_sec').notNull().default(0),
    progressPct: real('progress_pct').notNull().default(0),
    deviceKind: text('device_kind'),
    watchedAt: bigint('watched_at', { mode: 'number' }).notNull(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.uid, table.itemId] })]
);

export const userFavoritesTable = pgTable(
  'user_favorites',
  {
    uid: text('uid').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    title: text('title').notNull().default(''),
    posterUrl: text('poster_url'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.uid, table.entityType, table.entityId] })]
);

export const playbackMetricsTable = pgTable('playback_metrics', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  sampleId: text('sample_id').notNull(),
  uid: text('uid'),
  platform: text('platform').notNull().default('web'),
  deviceProfile: text('device_profile').notNull().default('web'),
  vertical: text('vertical').notNull().default('tv'),
  entityType: text('entity_type').notNull().default('channel'),
  entityId: text('entity_id'),
  channelId: text('channel_id'),
  sourceId: text('source_id'),
  sourceUrl: text('source_url'),
  ttffMs: integer('ttff_ms').notNull().default(0),
  startupMs: integer('startup_ms').notNull().default(0),
  rebufferCount: integer('rebuffer_count').notNull().default(0),
  rebufferMs: integer('rebuffer_ms').notNull().default(0),
  bitrateKbps: integer('bitrate_kbps'),
  resolution: text('resolution'),
  failoverUsed: boolean('failover_used').notNull().default(false),
  failed: boolean('failed').notNull().default(false),
  errorCode: text('error_code'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});
