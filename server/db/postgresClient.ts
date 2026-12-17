import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { ENV } from '../config/env.ts';
import { emitStructuredLog } from '../utils/logger.ts';
import { redactSensitiveText } from '../services/observabilityService.ts';

export interface ResolvedPostgresConfig {
  configured: boolean;
  source: 'database_url' | 'pg_env' | 'sql_env' | 'none';
  host: string;
  port: number;
  database: string;
  user: string;
  poolMax: number;
  idleTimeoutMs: number;
  connectionTimeoutMs: number;
  statementTimeoutMs: number;
  queryTimeoutMs: number;
  sslMode: 'disable' | 'require' | 'no-verify';
  socketMissing?: boolean;
  discoveredSocketFallback?: boolean;
  poolConfig: pg.PoolConfig | null;
}

export interface PostgresHealthSnapshot {
  configured: boolean;
  ready: boolean;
  source: ResolvedPostgresConfig['source'];
  host: string | null;
  port: number | null;
  database: string | null;
  user: string | null;
  migrationsApplied: number;
  migrationsTotal: number;
  lastMigrationAt: number | null;
  lastConnectedAt: number | null;
  lastError: string | null;
  reconnectAttempts: number;
  reconnectScheduled: boolean;
  totalQueries: number;
  failedQueries: number;
  lastQueryLatencyMs: number | null;
  pool: {
    max: number;
    totalCount: number;
    idleCount: number;
    waitingCount: number;
  };
}

interface PostgresMigration {
  id: string;
  sql: string;
}

export const POSTGRES_MIGRATIONS: readonly PostgresMigration[] = [
  {
    id: '001_users_and_sync_state',
    sql: `
      CREATE TABLE IF NOT EXISTS app_users (
        uid TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        avatar TEXT NOT NULL DEFAULT '🍿',
        avatar_url TEXT,
        color TEXT NOT NULL DEFAULT '#9146FF',
        role TEXT NOT NULL DEFAULT 'user',
        auth_provider TEXT NOT NULL DEFAULT 'local',
        google_sub TEXT UNIQUE,
        email_verified BOOLEAN NOT NULL DEFAULT TRUE,
        password_salt TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL DEFAULT '',
        preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        last_login_at BIGINT
      );
      CREATE INDEX IF NOT EXISTS idx_app_users_email ON app_users (email);
      CREATE INDEX IF NOT EXISTS idx_app_users_google_sub ON app_users (google_sub);

      CREATE TABLE IF NOT EXISTS user_sync_state (
        uid TEXT PRIMARY KEY,
        payload JSONB NOT NULL,
        updated_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_user_sync_updated ON user_sync_state (updated_at DESC);
    `,
  },
  {
    id: '002_cine_studio_projects_and_kv',
    sql: `
      CREATE TABLE IF NOT EXISTS cine_studio_projects (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        tmdb_id INTEGER,
        status TEXT NOT NULL,
        progress_pct INTEGER NOT NULL DEFAULT 0,
        status_message TEXT NOT NULL DEFAULT '',
        error TEXT,
        aspect_ratio TEXT NOT NULL DEFAULT '9:16',
        resolution TEXT NOT NULL DEFAULT '720p',
        part_count INTEGER NOT NULL DEFAULT 1,
        media_dir TEXT NOT NULL DEFAULT '',
        output_master_path TEXT,
        output_vertical_path TEXT,
        payload JSONB NOT NULL,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_cine_studio_updated ON cine_studio_projects (updated_at DESC);

      CREATE TABLE IF NOT EXISTS app_kv_state (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        expires_at BIGINT,
        updated_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_app_kv_expires ON app_kv_state (expires_at);
    `,
  },
  {
    id: '003_telemetry_metrics_and_interruptions',
    sql: `
      CREATE TABLE IF NOT EXISTS server_metrics_samples (
        ts BIGINT PRIMARY KEY,
        cpu_percent REAL NOT NULL DEFAULT 0,
        system_cpu_percent REAL NOT NULL DEFAULT 0,
        load_1m REAL NOT NULL DEFAULT 0,
        load_5m REAL NOT NULL DEFAULT 0,
        load_15m REAL NOT NULL DEFAULT 0,
        rss_mb REAL NOT NULL DEFAULT 0,
        heap_used_mb REAL NOT NULL DEFAULT 0,
        heap_total_mb REAL NOT NULL DEFAULT 0,
        system_used_mb REAL NOT NULL DEFAULT 0,
        system_total_mb REAL NOT NULL DEFAULT 0,
        system_used_pct REAL NOT NULL DEFAULT 0,
        event_loop_p95_ms REAL NOT NULL DEFAULT 0,
        http_avg_ms REAL NOT NULL DEFAULT 0,
        pg_latency_ms REAL,
        pg_pool_active INTEGER NOT NULL DEFAULT 0,
        pg_pool_idle INTEGER NOT NULL DEFAULT 0,
        active_streams INTEGER NOT NULL DEFAULT 0,
        cine_rendering INTEGER NOT NULL DEFAULT 0,
        quarantines_active INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_server_metrics_ts ON server_metrics_samples (ts DESC);

      CREATE TABLE IF NOT EXISTS stream_interruptions (
        id BIGSERIAL PRIMARY KEY,
        session_key TEXT NOT NULL,
        channel_id TEXT,
        channel_name TEXT,
        stream_id TEXT,
        provider_id TEXT,
        cut_reason TEXT NOT NULL,
        was_healthy BOOLEAN NOT NULL DEFAULT FALSE,
        stable_duration_ms BIGINT NOT NULL DEFAULT 0,
        http_status INTEGER,
        created_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_stream_interruptions_created ON stream_interruptions (created_at DESC);
    `,
  },
  {
    id: '004_xtream_providers_and_catalog',
    sql: `
      CREATE TABLE IF NOT EXISTS xtream_providers (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL DEFAULT 'xtream',
        name TEXT NOT NULL,
        base_url TEXT NOT NULL,
        accent_color TEXT NOT NULL DEFAULT '#8B5CF6',
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        accounts JSONB NOT NULL DEFAULT '[]'::jsonb,
        seed_version INTEGER NOT NULL DEFAULT 1,
        manual_override BOOLEAN NOT NULL DEFAULT FALSE,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_xtream_providers_enabled ON xtream_providers (enabled, kind);

      CREATE TABLE IF NOT EXISTS xtream_catalog_cache (
        provider_id TEXT PRIMARY KEY,
        synced_at BIGINT NOT NULL,
        expires_at BIGINT NOT NULL,
        counts JSONB NOT NULL DEFAULT '{}'::jsonb,
        payload JSONB NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_xtream_catalog_expires ON xtream_catalog_cache (expires_at);
    `,
  },
  {
    id: '005_qoe_audit_health_and_catalog_tables',
    sql: `
      CREATE TABLE IF NOT EXISTS qoe_metrics (
        id SERIAL PRIMARY KEY,
        sample_id TEXT NOT NULL,
        platform TEXT NOT NULL,
        vertical TEXT NOT NULL DEFAULT 'tv',
        startup_ms INTEGER NOT NULL,
        rebuffer_count INTEGER NOT NULL DEFAULT 0,
        rebuffer_ms INTEGER NOT NULL DEFAULT 0,
        resolution TEXT,
        stall_failover_used BOOLEAN NOT NULL DEFAULT FALSE,
        failed BOOLEAN NOT NULL DEFAULT FALSE,
        source_url TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_qoe_metrics_created_at ON qoe_metrics (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_qoe_metrics_platform_created ON qoe_metrics (platform, created_at DESC);

      CREATE TABLE IF NOT EXISTS channel_health_snapshots (
        track_key TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        latency_ms INTEGER,
        fail_count INTEGER NOT NULL DEFAULT 0,
        has_video BOOLEAN NOT NULL DEFAULT TRUE,
        audio_only BOOLEAN NOT NULL DEFAULT FALSE,
        video_codec TEXT,
        audio_codec TEXT,
        checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_channel_health_checked_at ON channel_health_snapshots (checked_at DESC);

      CREATE TABLE IF NOT EXISTS catalog_index_entries (
        entry_key TEXT PRIMARY KEY,
        media_type TEXT NOT NULL,
        title TEXT NOT NULL,
        tmdb_id INTEGER,
        year TEXT,
        sources JSONB NOT NULL DEFAULT '[]'::jsonb,
        indexed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_catalog_index_type ON catalog_index_entries (media_type, indexed_at DESC);

      CREATE TABLE IF NOT EXISTS admin_audit_events (
        id SERIAL PRIMARY KEY,
        event_id TEXT NOT NULL,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'info',
        details JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_admin_audit_events_created_at ON admin_audit_events (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_admin_audit_events_event_id ON admin_audit_events (event_id);
    `,
  },
  {
    id: '006_ensure_server_metrics_and_audit_columns',
    sql: `
      ALTER TABLE IF EXISTS server_metrics_samples
        ADD COLUMN IF NOT EXISTS system_cpu_percent REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS load_1m REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS load_5m REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS load_15m REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS rss_mb REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS heap_used_mb REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS heap_total_mb REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS system_used_mb REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS system_total_mb REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS system_used_pct REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS event_loop_p95_ms REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS http_avg_ms REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS pg_latency_ms REAL,
        ADD COLUMN IF NOT EXISTS pg_pool_active INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS pg_pool_idle INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS active_streams INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS cine_rendering INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS quarantines_active INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    id: '007_live_channels_registry',
    sql: `
      CREATE TABLE IF NOT EXISTS live_channels_registry (
        id TEXT PRIMARY KEY,
        dial INTEGER NOT NULL DEFAULT 999,
        name TEXT NOT NULL,
        short_mark TEXT NOT NULL DEFAULT 'TV',
        brand_tone TEXT NOT NULL DEFAULT '#8B5CF6',
        network TEXT NOT NULL DEFAULT 'RiffanTV',
        category TEXT NOT NULL DEFAULT 'generalistas',
        quality TEXT NOT NULL DEFAULT '1080p HD',
        description TEXT NOT NULL DEFAULT '',
        logo_url TEXT,
        country_code TEXT,
        source_hub TEXT,
        tracks JSONB NOT NULL DEFAULT '[]'::jsonb,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        manual_override BOOLEAN NOT NULL DEFAULT FALSE,
        seed_version INTEGER NOT NULL DEFAULT 1,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_live_channels_registry_active
        ON live_channels_registry (enabled, category, dial);
    `,
  },
  {
    id: '008_performance_indexes',
    sql: `
      CREATE INDEX IF NOT EXISTS idx_app_users_updated_at
        ON app_users (updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_live_channels_registry_dial_id
        ON live_channels_registry (dial ASC, id ASC);
      CREATE INDEX IF NOT EXISTS idx_xtream_providers_created_at
        ON xtream_providers (created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_app_kv_expires_not_null
        ON app_kv_state (expires_at) WHERE expires_at IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_stream_interruptions_provider_created
        ON stream_interruptions (provider_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_catalog_index_tmdb_id
        ON catalog_index_entries (tmdb_id) WHERE tmdb_id IS NOT NULL;
    `,
  },
  {
    id: '009_recent_channels_and_resume',
    sql: `
      CREATE TABLE IF NOT EXISTS user_recent_channels (
        uid TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        channel_name TEXT NOT NULL DEFAULT '',
        source_url TEXT NOT NULL DEFAULT '',
        dial INTEGER,
        logo_url TEXT,
        watched_at BIGINT NOT NULL,
        PRIMARY KEY (uid, channel_id)
      );
      CREATE INDEX IF NOT EXISTS idx_user_recent_channels_uid_watched
        ON user_recent_channels (uid, watched_at DESC);
      CREATE TABLE IF NOT EXISTS user_vod_resume (
        uid TEXT NOT NULL,
        item_id TEXT NOT NULL,
        media_type TEXT NOT NULL DEFAULT 'movie',
        tmdb_id INTEGER,
        title TEXT NOT NULL DEFAULT '',
        poster TEXT,
        backdrop TEXT,
        season INTEGER,
        episode INTEGER,
        resume_time_sec INTEGER NOT NULL DEFAULT 0,
        duration_sec INTEGER NOT NULL DEFAULT 0,
        device_kind TEXT,
        updated_at BIGINT NOT NULL,
        PRIMARY KEY (uid, item_id)
      );
      CREATE INDEX IF NOT EXISTS idx_user_vod_resume_uid_updated
        ON user_vod_resume (uid, updated_at DESC);
    `,
  },
  {
    id: '010_master_catalog_and_intelligence',
    sql: `
      CREATE TABLE IF NOT EXISTS providers (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL DEFAULT 'xtream',
        name TEXT NOT NULL,
        base_url TEXT NOT NULL DEFAULT '',
        accent_color TEXT NOT NULL DEFAULT '#8B5CF6',
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        max_concurrency INTEGER NOT NULL DEFAULT 6,
        rate_limit_rpm INTEGER NOT NULL DEFAULT 120,
        health_status TEXT NOT NULL DEFAULT 'unknown',
        health_score REAL NOT NULL DEFAULT 75,
        last_health_at BIGINT,
        last_error TEXT,
        credentials JSONB NOT NULL DEFAULT '{}'::jsonb,
        manual_override BOOLEAN NOT NULL DEFAULT FALSE,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      ALTER TABLE IF EXISTS providers
        ADD COLUMN IF NOT EXISTS max_concurrency INTEGER NOT NULL DEFAULT 6,
        ADD COLUMN IF NOT EXISTS rate_limit_rpm INTEGER NOT NULL DEFAULT 120,
        ADD COLUMN IF NOT EXISTS health_status TEXT NOT NULL DEFAULT 'unknown',
        ADD COLUMN IF NOT EXISTS health_score REAL NOT NULL DEFAULT 75,
        ADD COLUMN IF NOT EXISTS last_health_at BIGINT,
        ADD COLUMN IF NOT EXISTS last_error TEXT,
        ADD COLUMN IF NOT EXISTS credentials JSONB NOT NULL DEFAULT '{}'::jsonb;
      CREATE INDEX IF NOT EXISTS idx_providers_enabled_health ON providers (enabled, health_score DESC);

      CREATE TABLE IF NOT EXISTS channels (
        id TEXT PRIMARY KEY,
        external_id TEXT,
        canonical_slug TEXT NOT NULL,
        dedupe_hash TEXT NOT NULL,
        dial INTEGER NOT NULL DEFAULT 999,
        name TEXT NOT NULL,
        short_mark TEXT NOT NULL DEFAULT 'TV',
        brand_tone TEXT NOT NULL DEFAULT '#8B5CF6',
        network TEXT NOT NULL DEFAULT 'RiffanTV',
        category TEXT NOT NULL DEFAULT 'generalistas',
        quality TEXT NOT NULL DEFAULT '1080p HD',
        description TEXT NOT NULL DEFAULT '',
        logo_url TEXT,
        country_code TEXT,
        source_hub TEXT,
        priority_rank INTEGER NOT NULL DEFAULT 100,
        priority_locked BOOLEAN NOT NULL DEFAULT FALSE,
        manual_priority BOOLEAN NOT NULL DEFAULT FALSE,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      ALTER TABLE IF EXISTS channels
        ADD COLUMN IF NOT EXISTS external_id TEXT,
        ADD COLUMN IF NOT EXISTS canonical_slug TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS dedupe_hash TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS priority_rank INTEGER NOT NULL DEFAULT 100,
        ADD COLUMN IF NOT EXISTS priority_locked BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS manual_priority BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_channels_canonical_slug ON channels (canonical_slug);
      CREATE INDEX IF NOT EXISTS idx_channels_dial_enabled ON channels (enabled, priority_rank ASC, dial ASC);
      CREATE INDEX IF NOT EXISTS idx_channels_category_dial ON channels (category, dial ASC);
      CREATE INDEX IF NOT EXISTS idx_channels_dedupe_hash ON channels (dedupe_hash);

      CREATE TABLE IF NOT EXISTS movies (
        id TEXT PRIMARY KEY,
        external_id TEXT,
        tmdb_id INTEGER,
        canonical_slug TEXT NOT NULL,
        dedupe_hash TEXT NOT NULL,
        title TEXT NOT NULL,
        original_title TEXT,
        normalized_title TEXT NOT NULL,
        year INTEGER,
        overview TEXT NOT NULL DEFAULT '',
        poster_url TEXT,
        backdrop_url TEXT,
        popularity REAL NOT NULL DEFAULT 0,
        rating REAL NOT NULL DEFAULT 0,
        runtime_min INTEGER,
        genres JSONB NOT NULL DEFAULT '[]'::jsonb,
        languages JSONB NOT NULL DEFAULT '[]'::jsonb,
        audio_tracks JSONB NOT NULL DEFAULT '[]'::jsonb,
        ai_enriched BOOLEAN NOT NULL DEFAULT FALSE,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        merged_into_id TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      ALTER TABLE IF EXISTS movies
        ADD COLUMN IF NOT EXISTS normalized_title TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS ai_enriched BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS merged_into_id TEXT,
        ADD COLUMN IF NOT EXISTS audio_tracks JSONB NOT NULL DEFAULT '[]'::jsonb;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_movies_canonical_slug ON movies (canonical_slug);
      CREATE INDEX IF NOT EXISTS idx_movies_tmdb_id ON movies (tmdb_id) WHERE tmdb_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_movies_dedupe_hash ON movies (dedupe_hash);
      CREATE INDEX IF NOT EXISTS idx_movies_active_popularity ON movies (is_active, popularity DESC, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_movies_normalized_title ON movies (normalized_title);

      CREATE TABLE IF NOT EXISTS series (
        id TEXT PRIMARY KEY,
        external_id TEXT,
        tmdb_id INTEGER,
        canonical_slug TEXT NOT NULL,
        dedupe_hash TEXT NOT NULL,
        title TEXT NOT NULL,
        original_title TEXT,
        normalized_title TEXT NOT NULL,
        year INTEGER,
        overview TEXT NOT NULL DEFAULT '',
        poster_url TEXT,
        backdrop_url TEXT,
        popularity REAL NOT NULL DEFAULT 0,
        rating REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'returning',
        genres JSONB NOT NULL DEFAULT '[]'::jsonb,
        languages JSONB NOT NULL DEFAULT '[]'::jsonb,
        ai_enriched BOOLEAN NOT NULL DEFAULT FALSE,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        merged_into_id TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      ALTER TABLE IF EXISTS series
        ADD COLUMN IF NOT EXISTS normalized_title TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS ai_enriched BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS merged_into_id TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_series_canonical_slug ON series (canonical_slug);
      CREATE INDEX IF NOT EXISTS idx_series_tmdb_id ON series (tmdb_id) WHERE tmdb_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_series_dedupe_hash ON series (dedupe_hash);
      CREATE INDEX IF NOT EXISTS idx_series_active_popularity ON series (is_active, popularity DESC, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_series_normalized_title ON series (normalized_title);

      CREATE TABLE IF NOT EXISTS seasons (
        id TEXT PRIMARY KEY,
        series_id TEXT NOT NULL REFERENCES series(id) ON DELETE CASCADE,
        season_number INTEGER NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        overview TEXT NOT NULL DEFAULT '',
        poster_url TEXT,
        air_date TEXT,
        episode_count INTEGER NOT NULL DEFAULT 0,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        UNIQUE (series_id, season_number)
      );
      CREATE INDEX IF NOT EXISTS idx_seasons_series_num ON seasons (series_id, season_number ASC);

      CREATE TABLE IF NOT EXISTS episodes (
        id TEXT PRIMARY KEY,
        series_id TEXT NOT NULL REFERENCES series(id) ON DELETE CASCADE,
        season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
        external_id TEXT,
        season_number INTEGER NOT NULL,
        episode_number INTEGER NOT NULL,
        title TEXT NOT NULL,
        overview TEXT NOT NULL DEFAULT '',
        still_url TEXT,
        runtime_min INTEGER,
        air_date TEXT,
        languages JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        UNIQUE (series_id, season_number, episode_number)
      );
      CREATE INDEX IF NOT EXISTS idx_episodes_series_season_ep ON episodes (series_id, season_number ASC, episode_number ASC);
      CREATE INDEX IF NOT EXISTS idx_episodes_season_id ON episodes (season_id);

      CREATE TABLE IF NOT EXISTS stream_sources (
        id TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        channel_id TEXT REFERENCES channels(id) ON DELETE CASCADE,
        movie_id TEXT REFERENCES movies(id) ON DELETE CASCADE,
        episode_id TEXT REFERENCES episodes(id) ON DELETE CASCADE,
        provider_id TEXT REFERENCES providers(id) ON DELETE SET NULL,
        external_id TEXT,
        source_hash TEXT NOT NULL,
        protocol TEXT NOT NULL DEFAULT 'hls',
        source_url TEXT NOT NULL,
        label TEXT NOT NULL DEFAULT 'HD',
        lang TEXT NOT NULL DEFAULT 'ES',
        quality TEXT NOT NULL DEFAULT '1080p',
        resolution_height INTEGER,
        video_codec TEXT,
        audio_codec TEXT,
        drm_type TEXT NOT NULL DEFAULT 'none',
        headers JSONB NOT NULL DEFAULT '{}'::jsonb,
        token_ttl_sec INTEGER,
        token_expires_at BIGINT,
        priority_mode TEXT NOT NULL DEFAULT 'auto',
        manual_priority INTEGER NOT NULL DEFAULT 100,
        priority_locked BOOLEAN NOT NULL DEFAULT FALSE,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      ALTER TABLE IF EXISTS stream_sources
        ADD COLUMN IF NOT EXISTS priority_mode TEXT NOT NULL DEFAULT 'auto',
        ADD COLUMN IF NOT EXISTS manual_priority INTEGER NOT NULL DEFAULT 100,
        ADD COLUMN IF NOT EXISTS priority_locked BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS token_ttl_sec INTEGER,
        ADD COLUMN IF NOT EXISTS token_expires_at BIGINT;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_stream_sources_entity_hash ON stream_sources (entity_type, entity_id, source_hash);
      CREATE INDEX IF NOT EXISTS idx_stream_sources_entity_active ON stream_sources (entity_type, entity_id, is_active, manual_priority ASC);
      CREATE INDEX IF NOT EXISTS idx_stream_sources_channel_active ON stream_sources (channel_id, is_active) WHERE channel_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_stream_sources_provider ON stream_sources (provider_id, is_active);

      CREATE TABLE IF NOT EXISTS stream_health (
        source_id TEXT PRIMARY KEY REFERENCES stream_sources(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'unknown',
        health_score REAL NOT NULL DEFAULT 50,
        ttff_ms INTEGER,
        latency_ms INTEGER,
        success_rate REAL NOT NULL DEFAULT 1,
        success_count INTEGER NOT NULL DEFAULT 0,
        fail_count INTEGER NOT NULL DEFAULT 0,
        recent_errors INTEGER NOT NULL DEFAULT 0,
        stability_score REAL NOT NULL DEFAULT 80,
        resolution_width INTEGER,
        resolution_height INTEGER,
        video_codec TEXT,
        audio_codec TEXT,
        audio_only BOOLEAN NOT NULL DEFAULT FALSE,
        device_compat JSONB NOT NULL DEFAULT '{"web":true,"apk":true,"tv-es5":true,"tizen":true,"lg":true}'::jsonb,
        last_http_status INTEGER,
        last_error TEXT,
        checked_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_stream_health_score ON stream_health (status, health_score DESC, checked_at DESC);

      CREATE TABLE IF NOT EXISTS sports_events (
        id TEXT PRIMARY KEY,
        external_id TEXT,
        canonical_slug TEXT NOT NULL,
        dedupe_hash TEXT NOT NULL,
        sport TEXT NOT NULL DEFAULT 'football',
        competition TEXT NOT NULL DEFAULT '',
        competition_normalized TEXT NOT NULL DEFAULT '',
        home_team TEXT NOT NULL DEFAULT '',
        away_team TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'scheduled',
        score_home INTEGER,
        score_away INTEGER,
        match_minute TEXT,
        start_time BIGINT NOT NULL,
        end_time BIGINT,
        ai_enriched BOOLEAN NOT NULL DEFAULT FALSE,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_sports_events_slug ON sports_events (canonical_slug);
      CREATE INDEX IF NOT EXISTS idx_sports_events_status_time ON sports_events (status, start_time ASC);
      CREATE INDEX IF NOT EXISTS idx_sports_events_dedupe ON sports_events (dedupe_hash);

      CREATE TABLE IF NOT EXISTS event_channels (
        event_id TEXT NOT NULL REFERENCES sports_events(id) ON DELETE CASCADE,
        channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
        priority_rank INTEGER NOT NULL DEFAULT 50,
        manual_pinned BOOLEAN NOT NULL DEFAULT FALSE,
        confidence REAL NOT NULL DEFAULT 0.8,
        match_reason TEXT NOT NULL DEFAULT '',
        updated_at BIGINT NOT NULL,
        PRIMARY KEY (event_id, channel_id)
      );
      CREATE INDEX IF NOT EXISTS idx_event_channels_event_prio ON event_channels (event_id, manual_pinned DESC, priority_rank ASC);
      CREATE INDEX IF NOT EXISTS idx_event_channels_channel ON event_channels (channel_id);

      CREATE TABLE IF NOT EXISTS epg_programs (
        id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
        external_id TEXT,
        title TEXT NOT NULL,
        subtitle TEXT,
        description TEXT,
        category TEXT,
        icon_url TEXT,
        is_live_sport BOOLEAN NOT NULL DEFAULT FALSE,
        start_time BIGINT NOT NULL,
        end_time BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_epg_programs_channel_window ON epg_programs (channel_id, start_time ASC, end_time ASC);
      CREATE INDEX IF NOT EXISTS idx_epg_programs_end_time ON epg_programs (end_time DESC);

      CREATE TABLE IF NOT EXISTS playback_history (
        uid TEXT NOT NULL,
        item_id TEXT NOT NULL,
        media_type TEXT NOT NULL DEFAULT 'movie',
        movie_id TEXT,
        series_id TEXT,
        episode_id TEXT,
        channel_id TEXT,
        tmdb_id INTEGER,
        title TEXT NOT NULL DEFAULT '',
        poster_url TEXT,
        backdrop_url TEXT,
        season_number INTEGER,
        episode_number INTEGER,
        resume_time_sec INTEGER NOT NULL DEFAULT 0,
        duration_sec INTEGER NOT NULL DEFAULT 0,
        progress_pct REAL NOT NULL DEFAULT 0,
        device_kind TEXT,
        watched_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL,
        PRIMARY KEY (uid, item_id)
      );
      CREATE INDEX IF NOT EXISTS idx_playback_history_uid_updated ON playback_history (uid, updated_at DESC);

      CREATE TABLE IF NOT EXISTS user_favorites (
        uid TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        poster_url TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at BIGINT NOT NULL,
        PRIMARY KEY (uid, entity_type, entity_id)
      );
      CREATE INDEX IF NOT EXISTS idx_user_favorites_uid_created ON user_favorites (uid, created_at DESC);

      CREATE TABLE IF NOT EXISTS playback_metrics (
        id BIGSERIAL PRIMARY KEY,
        sample_id TEXT NOT NULL,
        uid TEXT,
        platform TEXT NOT NULL DEFAULT 'web',
        device_profile TEXT NOT NULL DEFAULT 'web',
        vertical TEXT NOT NULL DEFAULT 'tv',
        entity_type TEXT NOT NULL DEFAULT 'channel',
        entity_id TEXT,
        channel_id TEXT,
        source_id TEXT,
        source_url TEXT,
        ttff_ms INTEGER NOT NULL DEFAULT 0,
        startup_ms INTEGER NOT NULL DEFAULT 0,
        rebuffer_count INTEGER NOT NULL DEFAULT 0,
        rebuffer_ms INTEGER NOT NULL DEFAULT 0,
        bitrate_kbps INTEGER,
        resolution TEXT,
        failover_used BOOLEAN NOT NULL DEFAULT FALSE,
        failed BOOLEAN NOT NULL DEFAULT FALSE,
        error_code TEXT,
        created_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_playback_metrics_created ON playback_metrics (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_playback_metrics_source_created ON playback_metrics (source_id, created_at DESC) WHERE source_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_playback_metrics_platform_created ON playback_metrics (platform, created_at DESC);
    `,
  },
  {
    id: '011_sports_editorial_standings_and_insights',
    sql: `
      CREATE TABLE IF NOT EXISTS sports_standings (
        league_slug TEXT PRIMARY KEY,
        league_name TEXT NOT NULL,
        season TEXT NOT NULL DEFAULT '2025-26',
        rows_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        legend_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        updated_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sports_standings_updated ON sports_standings (updated_at DESC);

      CREATE TABLE IF NOT EXISTS sports_news (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        category TEXT NOT NULL DEFAULT 'news',
        league_slug TEXT NOT NULL DEFAULT 'all',
        title TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        image_url TEXT,
        source_name TEXT NOT NULL DEFAULT 'RiffanTV Deportes',
        source_url TEXT,
        tags JSONB NOT NULL DEFAULT '[]'::jsonb,
        ai_enriched BOOLEAN NOT NULL DEFAULT FALSE,
        published_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sports_news_league_pub ON sports_news (league_slug, published_at DESC);

      CREATE TABLE IF NOT EXISTS sports_match_insights (
        event_id TEXT PRIMARY KEY,
        league_slug TEXT NOT NULL DEFAULT '',
        home_team TEXT NOT NULL DEFAULT '',
        away_team TEXT NOT NULL DEFAULT '',
        h2h_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        form_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        lineups_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        stats_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        momentum_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        facts_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        updated_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sports_match_insights_updated ON sports_match_insights (updated_at DESC);
    `,
  },
  {
    id: '012_search_trgm_indexes',
    sql: `
      CREATE INDEX IF NOT EXISTS idx_movies_title_lower ON movies (lower(title));
      CREATE INDEX IF NOT EXISTS idx_movies_orig_title_lower ON movies (lower(original_title));
      CREATE INDEX IF NOT EXISTS idx_series_title_lower ON series (lower(title));
      CREATE INDEX IF NOT EXISTS idx_series_orig_title_lower ON series (lower(original_title));
      CREATE INDEX IF NOT EXISTS idx_channels_name_lower ON channels (lower(name));
      CREATE INDEX IF NOT EXISTS idx_sports_events_teams_lower ON sports_events (lower(home_team), lower(away_team));
      DO $$
      BEGIN
        CREATE EXTENSION IF NOT EXISTS pg_trgm;
        CREATE INDEX IF NOT EXISTS idx_movies_title_trgm ON movies USING gin (title gin_trgm_ops);
        CREATE INDEX IF NOT EXISTS idx_movies_orig_title_trgm ON movies USING gin (original_title gin_trgm_ops);
        CREATE INDEX IF NOT EXISTS idx_series_title_trgm ON series USING gin (title gin_trgm_ops);
        CREATE INDEX IF NOT EXISTS idx_series_orig_title_trgm ON series USING gin (original_title gin_trgm_ops);
        CREATE INDEX IF NOT EXISTS idx_channels_name_trgm ON channels USING gin (name gin_trgm_ops);
        CREATE INDEX IF NOT EXISTS idx_sports_events_title_trgm ON sports_events USING gin (title gin_trgm_ops);
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END
      $$;
    `,
  },
  {
    id: '013_compat_schema_migrations_and_metrics_indexes',
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_playback_metrics_sample_id ON playback_metrics (sample_id);
      INSERT INTO schema_migrations (id, applied_at)
      SELECT id, applied_at FROM riffan_schema_migrations
      ON CONFLICT (id) DO NOTHING;
    `,
  },
  {
    id: '014_playback_diagnostic_traces_and_reports',
    sql: `
      CREATE TABLE IF NOT EXISTS playback_diagnostic_traces (
        trace_id TEXT PRIMARY KEY,
        started_at_iso TEXT NOT NULL,
        received_at_ms BIGINT NOT NULL,
        session_stage TEXT NOT NULL DEFAULT 'final',
        outcome TEXT NOT NULL DEFAULT 'playing',
        content_type TEXT NOT NULL DEFAULT 'live',
        trigger TEXT NOT NULL DEFAULT 'unknown',
        channel_id TEXT,
        title TEXT NOT NULL,
        platform TEXT NOT NULL DEFAULT 'web',
        route_mode TEXT,
        turbo_edge BOOLEAN NOT NULL DEFAULT FALSE,
        turbo_cache TEXT,
        source_host TEXT,
        ttff_from_click_ms INTEGER,
        first_presented_frame_ms INTEGER,
        manifest_load_ms INTEGER,
        first_frag_load_ms INTEGER,
        rebuffer_count INTEGER NOT NULL DEFAULT 0,
        total_rebuffer_ms INTEGER NOT NULL DEFAULT 0,
        failover_count INTEGER NOT NULL DEFAULT 0,
        error_count INTEGER NOT NULL DEFAULT 0,
        failure_reason TEXT,
        resolution TEXT,
        payload_json JSONB NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pb_diag_traces_received ON playback_diagnostic_traces (received_at_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_pb_diag_traces_outcome ON playback_diagnostic_traces (outcome, received_at_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_pb_diag_traces_title ON playback_diagnostic_traces (lower(title), received_at_ms DESC);

      CREATE TABLE IF NOT EXISTS playback_diagnostic_reports (
        id TEXT PRIMARY KEY,
        trigger_type TEXT NOT NULL DEFAULT 'auto-hourly',
        window_hours INTEGER NOT NULL DEFAULT 24,
        total_traces INTEGER NOT NULL DEFAULT 0,
        playing_traces INTEGER NOT NULL DEFAULT 0,
        failed_traces INTEGER NOT NULL DEFAULT 0,
        p50_ttff_ms INTEGER,
        p90_ttff_ms INTEGER,
        p95_ttff_ms INTEGER,
        p50_first_frame_ms INTEGER,
        traces_with_failover INTEGER NOT NULL DEFAULT 0,
        traces_with_rebuffer INTEGER NOT NULL DEFAULT 0,
        summary_json JSONB NOT NULL,
        markdown_report TEXT NOT NULL,
        created_at_ms BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pb_diag_reports_created ON playback_diagnostic_reports (created_at_ms DESC);
    `,
  },
  {
    id: '015_deploy_signal_audits',
    sql: `
      CREATE TABLE IF NOT EXISTS deploy_signal_audits (
        id TEXT PRIMARY KEY,
        deploy_id TEXT NOT NULL,
        trigger_type TEXT NOT NULL DEFAULT 'post-deploy',
        scope TEXT NOT NULL DEFAULT 'tdt+football',
        status TEXT NOT NULL DEFAULT 'completed',
        started_at_ms BIGINT NOT NULL,
        finished_at_ms BIGINT,
        duration_ms INTEGER,
        channels_total INTEGER NOT NULL DEFAULT 0,
        channels_playable INTEGER NOT NULL DEFAULT 0,
        channels_degraded INTEGER NOT NULL DEFAULT 0,
        channels_down INTEGER NOT NULL DEFAULT 0,
        tracks_total INTEGER NOT NULL DEFAULT 0,
        tracks_up INTEGER NOT NULL DEFAULT 0,
        tracks_degraded INTEGER NOT NULL DEFAULT 0,
        tracks_down INTEGER NOT NULL DEFAULT 0,
        p50_manifest_ms INTEGER,
        p95_manifest_ms INTEGER,
        p50_segment_ms INTEGER,
        p95_segment_ms INTEGER,
        better_alternatives INTEGER NOT NULL DEFAULT 0,
        provider_summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        group_summary_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        diff_vs_prev_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        user_correlation_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        markdown_report TEXT NOT NULL DEFAULT '',
        created_at_ms BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_deploy_signal_audits_created ON deploy_signal_audits (created_at_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_deploy_signal_audits_deploy ON deploy_signal_audits (deploy_id, trigger_type, created_at_ms DESC);

      CREATE TABLE IF NOT EXISTS deploy_signal_audit_tracks (
        audit_id TEXT NOT NULL REFERENCES deploy_signal_audits(id) ON DELETE CASCADE,
        channel_id TEXT NOT NULL,
        channel_name TEXT NOT NULL,
        channel_group TEXT NOT NULL,
        provider_id TEXT NOT NULL,
        track_label TEXT NOT NULL,
        source_url TEXT NOT NULL,
        is_current_primary BOOLEAN NOT NULL DEFAULT FALSE,
        recommended_rank INTEGER NOT NULL DEFAULT 0,
        score INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'unknown',
        http_status INTEGER,
        failure_stage TEXT NOT NULL DEFAULT 'none',
        failure_reason TEXT,
        manifest_ms INTEGER,
        segment_ms INTEGER,
        throughput_kbps INTEGER,
        estimated_bitrate_kbps INTEGER,
        buffer_margin_ratio REAL,
        video_codec TEXT,
        audio_codec TEXT,
        needs_remux BOOLEAN NOT NULL DEFAULT FALSE,
        container_valid BOOLEAN,
        historical_cuts INTEGER NOT NULL DEFAULT 0,
        measured_at_ms BIGINT NOT NULL,
        PRIMARY KEY (audit_id, channel_id, source_url)
      );
      CREATE INDEX IF NOT EXISTS idx_deploy_audit_tracks_group_status ON deploy_signal_audit_tracks (audit_id, channel_group, status);
      CREATE INDEX IF NOT EXISTS idx_deploy_audit_tracks_channel_time ON deploy_signal_audit_tracks (channel_id, measured_at_ms DESC);
    `,
  },
  {
    id: '016_signal_learning_intelligence',
    sql: `
      CREATE TABLE IF NOT EXISTS signal_learning_state (
        domain TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_key TEXT NOT NULL,
        context_bucket TEXT NOT NULL DEFAULT 'global',
        alpha_ok REAL NOT NULL DEFAULT 0,
        beta_fail REAL NOT NULL DEFAULT 0,
        ewma_fast_ms INTEGER NOT NULL DEFAULT 350,
        ewma_slow_ms INTEGER NOT NULL DEFAULT 350,
        p95_ms INTEGER NOT NULL DEFAULT 350,
        consecutive_fails INTEGER NOT NULL DEFAULT 0,
        total_ok INTEGER NOT NULL DEFAULT 0,
        total_fail INTEGER NOT NULL DEFAULT 0,
        cooldown_until_ms BIGINT NOT NULL DEFAULT 0,
        backoff_level INTEGER NOT NULL DEFAULT 0,
        last_error_class TEXT NOT NULL DEFAULT 'none',
        last_success_at_ms BIGINT NOT NULL DEFAULT 0,
        last_failure_at_ms BIGINT NOT NULL DEFAULT 0,
        learned_score INTEGER NOT NULL DEFAULT 50,
        updated_at_ms BIGINT NOT NULL,
        PRIMARY KEY (domain, entity_type, entity_key, context_bucket)
      );
      CREATE INDEX IF NOT EXISTS idx_signal_learning_state_updated ON signal_learning_state (updated_at_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_signal_learning_state_score ON signal_learning_state (domain, entity_type, learned_score DESC);

      CREATE TABLE IF NOT EXISTS signal_learning_events (
        id BIGSERIAL PRIMARY KEY,
        source TEXT NOT NULL DEFAULT 'runtime',
        domain TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_key TEXT NOT NULL,
        phase TEXT NOT NULL DEFAULT 'default',
        ok BOOLEAN NOT NULL,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        http_status INTEGER,
        error_class TEXT NOT NULL DEFAULT 'none',
        deploy_id TEXT NOT NULL DEFAULT 'runtime',
        context_bucket TEXT NOT NULL DEFAULT 'global',
        created_at_ms BIGINT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_signal_learning_events_created ON signal_learning_events (created_at_ms DESC);
      CREATE INDEX IF NOT EXISTS idx_signal_learning_events_entity ON signal_learning_events (domain, entity_type, entity_key, created_at_ms DESC);

      CREATE TABLE IF NOT EXISTS vod_identity_memory (
        media_type TEXT NOT NULL,
        tmdb_id TEXT NOT NULL,
        source_family TEXT NOT NULL,
        canonical_url TEXT NOT NULL,
        slug TEXT NOT NULL DEFAULT '',
        verified_langs JSONB NOT NULL DEFAULT '[]'::jsonb,
        ok_count INTEGER NOT NULL DEFAULT 0,
        fail_count INTEGER NOT NULL DEFAULT 0,
        consecutive_fails INTEGER NOT NULL DEFAULT 0,
        last_verified_at_ms BIGINT NOT NULL DEFAULT 0,
        updated_at_ms BIGINT NOT NULL,
        PRIMARY KEY (media_type, tmdb_id, source_family)
      );
      CREATE INDEX IF NOT EXISTS idx_vod_identity_memory_updated ON vod_identity_memory (updated_at_ms DESC);
    `,
  },
];

type ReadyListener = () => void | Promise<void>;

const RECONNECT_BASE_MS = 5_000;
const RECONNECT_MAX_MS = 30_000;
const PG_CLOSE_TIMEOUT_MS = 4_000;

let sharedPool: pg.Pool | null = null;
let initInFlight: Promise<boolean> | null = null;
let closeInFlight: Promise<void> | null = null;
let ready = false;
let closing = false;
let migrationsApplied = 0;
let lastMigrationAt: number | null = null;
let lastConnectedAt: number | null = null;
let lastError: string | null = null;
let reconnectAttempts = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let fallbackNoticeLogged = false;
let totalQueries = 0;
let failedQueries = 0;
let lastQueryLatencyMs: number | null = null;
let resolvedMeta: Omit<ResolvedPostgresConfig, 'poolConfig'> | null = null;

const readyListeners = new Set<ReadyListener>();

function resolveUnixSocketHost(
  rawHost: string,
  port: number
): { host: string; socketMissing: boolean; discoveredSocketFallback: boolean } {
  if (!rawHost.startsWith('/')) {
    return { host: rawHost, socketMissing: false, discoveredSocketFallback: false };
  }
  const socketFilename = `.s.PGSQL.${port}`;
  try {
    if (fs.existsSync(path.join(rawHost, socketFilename))) {
      return { host: rawHost, socketMissing: false, discoveredSocketFallback: false };
    }
  } catch {
    // fall through to Cloud SQL directory lookup
  }

  if (rawHost.startsWith('/app/cloudsql/')) {
    try {
      const parentDir = '/app/cloudsql';
      const configuredBase = path.basename(rawHost);
      const colonIdx = configuredBase.indexOf(':');
      const regionInstanceSuffix = colonIdx >= 0 ? configuredBase.slice(colonIdx) : '';
      const entries = fs.existsSync(parentDir) ? fs.readdirSync(parentDir) : [];
      const liveDirs = entries.filter((entry) => {
        try {
          return fs.existsSync(path.join(parentDir, entry, socketFilename));
        } catch {
          return false;
        }
      });
      const suffixMatch = regionInstanceSuffix
        ? liveDirs.find((entry) => entry.endsWith(regionInstanceSuffix))
        : undefined;
      const chosen = suffixMatch || (liveDirs.length === 1 ? liveDirs[0] : undefined);
      if (chosen) {
        return {
          host: path.join(parentDir, chosen),
          socketMissing: false,
          discoveredSocketFallback: true,
        };
      }
    } catch {
      // ignore fs lookup failures
    }
  }

  return { host: rawHost, socketMissing: true, discoveredSocketFallback: false };
}

function clampInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function resolveSslOption(rawSslMode: string | undefined): {
  sslMode: 'disable' | 'require' | 'no-verify';
  ssl: pg.PoolConfig['ssl'];
} {
  const mode = String(rawSslMode || ENV.pgSslMode || 'disable')
    .trim()
    .toLowerCase();
  if (mode === 'require' || mode === 'true' || mode === '1') {
    return { sslMode: 'require', ssl: { rejectUnauthorized: true } };
  }
  if (mode === 'no-verify' || mode === 'prefer') {
    return { sslMode: 'no-verify', ssl: { rejectUnauthorized: false } };
  }
  return { sslMode: 'disable', ssl: false };
}

export function resolvePostgresConfig(
  envSource: NodeJS.ProcessEnv = process.env
): ResolvedPostgresConfig {
  const poolMax = clampInt(envSource.PG_POOL_MAX, ENV.postgresPoolMax, 2, 32);
  const idleTimeoutMs = clampInt(envSource.PG_IDLE_TIMEOUT_MS, 30_000, 5_000, 120_000);
  const connectionTimeoutMs = clampInt(envSource.PG_CONNECT_TIMEOUT_MS, 12_000, 1_500, 25_000);
  const statementTimeoutMs = clampInt(envSource.PG_STATEMENT_TIMEOUT_MS, 10_000, 2_000, 45_000);
  const rawQueryTimeout = clampInt(envSource.PG_QUERY_TIMEOUT_MS, 12_000, 2_000, 45_000);
  const queryTimeoutMs = Math.max(rawQueryTimeout, statementTimeoutMs + 1_000);
  const { sslMode, ssl } = resolveSslOption(envSource.PGSSLMODE);

  const directUrl = String(envSource.DATABASE_URL || '').trim();
  if (directUrl) {
    let host = '';
    let port = 5432;
    let database = 'riffan';
    let user = 'admin';
    try {
      const parsed = new URL(directUrl);
      host = parsed.hostname;
      port = Number(parsed.port || 5432) || 5432;
      database = decodeURIComponent(parsed.pathname.replace(/^\/+/, '')) || 'riffan';
      user = decodeURIComponent(parsed.username || '') || 'admin';
    } catch {
      // keep defaults if URL has non-standard characters
    }
    return {
      configured: true,
      source: 'database_url',
      host,
      port,
      database,
      user,
      poolMax,
      idleTimeoutMs,
      connectionTimeoutMs,
      statementTimeoutMs,
      queryTimeoutMs,
      sslMode,
      poolConfig: {
        connectionString: directUrl,
        max: poolMax,
        maxUses: 7500,
        idleTimeoutMillis: idleTimeoutMs,
        connectionTimeoutMillis: connectionTimeoutMs,
        statement_timeout: statementTimeoutMs,
        query_timeout: queryTimeoutMs,
        idle_in_transaction_session_timeout: 15_000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
        ssl,
        application_name: 'riffantv-engine',
      },
    };
  }

  const pgHost = String(envSource.PGHOST || '').trim();
  const pgDb = String(envSource.PGDATABASE || '').trim();
  const pgUser = String(envSource.PGUSER || '').trim();
  const pgPass = String(envSource.PGPASSWORD || '').trim();
  const pgPort = clampInt(envSource.PGPORT, 5432, 1, 65535);
  if (pgHost && pgDb && pgUser) {
    const resolvedSocket = resolveUnixSocketHost(pgHost, pgPort);
    return {
      configured: true,
      source: 'pg_env',
      host: resolvedSocket.host,
      port: pgPort,
      database: pgDb,
      user: pgUser,
      poolMax,
      idleTimeoutMs,
      connectionTimeoutMs,
      statementTimeoutMs,
      queryTimeoutMs,
      sslMode,
      socketMissing: resolvedSocket.socketMissing,
      discoveredSocketFallback: resolvedSocket.discoveredSocketFallback,
      poolConfig: {
        host: resolvedSocket.host,
        port: pgPort,
        database: pgDb,
        user: pgUser,
        password: pgPass || undefined,
        max: poolMax,
        maxUses: 7500,
        idleTimeoutMillis: idleTimeoutMs,
        connectionTimeoutMillis: connectionTimeoutMs,
        statement_timeout: statementTimeoutMs,
        query_timeout: queryTimeoutMs,
        idle_in_transaction_session_timeout: 15_000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
        ssl,
        application_name: 'riffantv-engine',
      },
    };
  }

  const sqlHost = String(envSource.SQL_HOST || '').trim();
  const sqlDb = String(envSource.SQL_DB_NAME || '').trim();
  const sqlUser = String(envSource.SQL_USER || '').trim();
  const sqlPass = String(envSource.SQL_PASSWORD || '').trim();
  const sqlPort = clampInt(envSource.SQL_PORT, 5432, 1, 65535);
  if (sqlHost && sqlDb && sqlUser) {
    const resolvedSocket = resolveUnixSocketHost(sqlHost, sqlPort);
    return {
      configured: true,
      source: 'sql_env',
      host: resolvedSocket.host,
      port: sqlPort,
      database: sqlDb,
      user: sqlUser,
      poolMax,
      idleTimeoutMs,
      connectionTimeoutMs,
      statementTimeoutMs,
      queryTimeoutMs,
      sslMode,
      socketMissing: resolvedSocket.socketMissing,
      discoveredSocketFallback: resolvedSocket.discoveredSocketFallback,
      poolConfig: {
        host: resolvedSocket.host,
        port: sqlPort,
        database: sqlDb,
        user: sqlUser,
        password: sqlPass || undefined,
        max: poolMax,
        maxUses: 7500,
        idleTimeoutMillis: idleTimeoutMs,
        connectionTimeoutMillis: connectionTimeoutMs,
        statement_timeout: statementTimeoutMs,
        query_timeout: queryTimeoutMs,
        idle_in_transaction_session_timeout: 15_000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10_000,
        ssl,
        application_name: 'riffantv-engine',
      },
    };
  }

  return {
    configured: false,
    source: 'none',
    host: '',
    port: 5432,
    database: '',
    user: '',
    poolMax,
    idleTimeoutMs,
    connectionTimeoutMs,
    statementTimeoutMs,
    queryTimeoutMs,
    sslMode,
    poolConfig: null,
  };
}

export function isPostgresConfigured(): boolean {
  return resolvePostgresConfig().configured;
}

export function isPostgresReady(): boolean {
  return ready && sharedPool !== null;
}

export function getPostgresPool(): pg.Pool | null {
  return isPostgresReady() ? sharedPool : null;
}

export function onPostgresReady(listener: ReadyListener): () => void {
  readyListeners.add(listener);
  if (isPostgresReady()) {
    void Promise.resolve(listener()).catch(() => {});
  }
  return () => {
    readyListeners.delete(listener);
  };
}

async function notifyReadyListeners(): Promise<void> {
  for (const listener of Array.from(readyListeners)) {
    try {
      await listener();
    } catch {
      // isolate listener failures
    }
  }
}

let schemaRepairInFlight: Promise<boolean> | null = null;
const verifiedSchemaPools = new WeakSet<pg.Pool>();

const REQUIRED_CORE_TABLES = [
  'app_users',
  'user_sync_state',
  'cine_studio_projects',
  'app_kv_state',
  'server_metrics_samples',
  'stream_interruptions',
  'xtream_providers',
  'xtream_catalog_cache',
  'qoe_metrics',
  'channel_health_snapshots',
  'catalog_index_entries',
  'admin_audit_events',
  'live_channels_registry',
  'providers',
  'channels',
  'movies',
  'series',
  'seasons',
  'episodes',
  'stream_sources',
  'stream_health',
  'sports_events',
  'event_channels',
  'epg_programs',
  'playback_history',
  'user_favorites',
  'playback_metrics',
  'sports_standings',
  'sports_news',
  'sports_match_insights',
] as const;

async function hasMissingCoreTable(pool: pg.Pool): Promise<boolean> {
  const regChecks = REQUIRED_CORE_TABLES.map((t) => `to_regclass('public.${t}') AS "${t}"`).join(', ');
  const res = await pool.query<Record<string, string | null>>(`SELECT ${regChecks}`);
  const row = res.rows[0] || {};
  return REQUIRED_CORE_TABLES.some((tableName) => !row[tableName]);
}

async function runMigrations(pool: pg.Pool, forceVerifyTables = false): Promise<number> {
  const client = await pool.connect();
  let lockAcquired = false;
  try {
    await client.query('SELECT pg_advisory_lock(884210771)');
    lockAcquired = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS riffan_schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at BIGINT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at BIGINT NOT NULL
      );
    `);
    const appliedRes = await client.query<{ id: string }>('SELECT id FROM riffan_schema_migrations');
    const appliedSet = new Set(appliedRes.rows.map((r) => r.id));

    // If to_regclass check fails transiently, assume core tables may be missing so CREATE TABLE IF NOT EXISTS always runs
    const missingCore = forceVerifyTables || (await hasMissingCoreTable(pool).catch(() => true));

    for (const migration of POSTGRES_MIGRATIONS) {
      if (appliedSet.has(migration.id) && !missingCore) continue;
      const appliedAt = Date.now();
      await client.query(migration.sql);
      await client.query(
        'INSERT INTO riffan_schema_migrations (id, applied_at) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
        [migration.id, appliedAt]
      );
      await client.query(
        'INSERT INTO schema_migrations (id, applied_at) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
        [migration.id, appliedAt]
      );
      appliedSet.add(migration.id);
    }
    verifiedSchemaPools.add(pool);
    lastMigrationAt = Date.now();
    return appliedSet.size;
  } finally {
    if (lockAcquired) {
      await client.query('SELECT pg_advisory_unlock(884210771)').catch(() => {});
    }
    client.release();
  }
}

export async function ensureCoreSchemaForActivePool(): Promise<boolean> {
  const pool = getPostgresPool();
  if (!pool) return false;
  if (verifiedSchemaPools.has(pool)) return true;
  return ensurePostgresSchemaTables();
}

export async function ensurePostgresSchemaTables(): Promise<boolean> {
  const pool = getPostgresPool();
  if (!pool) return false;
  if (schemaRepairInFlight) return schemaRepairInFlight;

  schemaRepairInFlight = (async () => {
    try {
      migrationsApplied = await runMigrations(pool, true);
      emitStructuredLog({
        level: 'info',
        component: 'database',
        message: 'postgres_schema_tables_verified_and_repaired',
        context: { migrationsApplied },
      });
      return true;
    } catch (err) {
      const safeErr = redactSensitiveText(err instanceof Error ? err.message : String(err));
      lastError = safeErr;
      emitStructuredLog({
        level: 'warn',
        component: 'database',
        message: 'postgres_schema_repair_failed',
        context: { error: safeErr },
      });
      return false;
    } finally {
      schemaRepairInFlight = null;
    }
  })();

  return schemaRepairInFlight;
}

export function isUndefinedTableError(err: unknown): boolean {
  let cursor: unknown = err;
  for (let depth = 0; depth < 4 && cursor && typeof cursor === 'object'; depth += 1) {
    const e = cursor as { code?: unknown; message?: unknown; cause?: unknown };
    if (e.code === '42P01' || e.code === '42703') {
      return true;
    }
    if (
      typeof e.message === 'string' &&
      /relation\s+"[^"]+"\s+does\s+not\s+exist|column\s+"[^"]+"\s+of\s+relation\s+"[^"]+"\s+does\s+not\s+exist/i.test(
        e.message
      )
    ) {
      return true;
    }
    cursor = e.cause;
  }
  return false;
}

export function recordPostgresOperationError(label: string, err: unknown): void {
  failedQueries += 1;
  const safeErr = redactSensitiveText(err instanceof Error ? err.message : String(err));
  lastError = safeErr;
  emitStructuredLog({
    level: 'warn',
    component: 'database',
    message: `postgres_operation_failed:${label}`,
    context: { error: safeErr },
  });
}

export function isNonRetryablePostgresInitError(err: unknown, cfg: ResolvedPostgresConfig): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  // Only permanent credential / permissions / missing database errors should disable reconnects.
  // Transient socket ENOENT or unexpected termination during sidecar startup can recover with backoff.
  if (code === 'EACCES' || code === '28P01' || code === '28000' || code === '3D000') {
    return true;
  }
  if (/password authentication failed|database\s+"[^"]+"\s+does not exist/i.test(msg)) {
    return true;
  }
  void cfg;
  return false;
}

function scheduleReconnect(): void {
  if (
    closing ||
    reconnectTimer ||
    process.env.VITEST ||
    process.env.NODE_ENV === 'test'
  ) {
    return;
  }
  reconnectAttempts += 1;
  const exp = Math.min(reconnectAttempts - 1, 6);
  const baseDelayMs = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * Math.pow(2, exp));
  const jitterFactor = 0.8 + Math.random() * 0.4; // ±20% jitter
  const delayMs = Math.max(1_000, Math.round(baseDelayMs * jitterFactor));
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void initializePostgres();
  }, delayMs);
  reconnectTimer.unref?.();
}

export async function initializePostgres(): Promise<boolean> {
  if (closing) return false;
  if (isPostgresReady()) return true;
  if (initInFlight) return initInFlight;

  const cfg = resolvePostgresConfig();
  resolvedMeta = {
    configured: cfg.configured,
    source: cfg.source,
    host: cfg.host,
    port: cfg.port,
    database: cfg.database,
    user: cfg.user,
    poolMax: cfg.poolMax,
    idleTimeoutMs: cfg.idleTimeoutMs,
    connectionTimeoutMs: cfg.connectionTimeoutMs,
    statementTimeoutMs: cfg.statementTimeoutMs,
    queryTimeoutMs: cfg.queryTimeoutMs,
    sslMode: cfg.sslMode,
    socketMissing: cfg.socketMissing,
    discoveredSocketFallback: cfg.discoveredSocketFallback,
  };

  if (!cfg.configured || !cfg.poolConfig) {
    ready = false;
    lastError = null;
    return false;
  }

  if (cfg.socketMissing) {
    ready = false;
    lastError = null;
    if (!fallbackNoticeLogged) {
      fallbackNoticeLogged = true;
      emitStructuredLog({
        level: 'info',
        component: 'database',
        message: 'postgres_socket_absent_using_fallback',
        context: { host: cfg.host, port: cfg.port, database: cfg.database },
      });
    }
    if (!closing && reconnectAttempts < 8) {
      scheduleReconnect();
    }
    return false;
  }

  const poolConfig = cfg.poolConfig;
  const runInit = async (): Promise<boolean> => {
    const t0 = Date.now();
    const pool = new pg.Pool(poolConfig);
    pool.on('error', (err: Error) => {
      const safeErr = redactSensitiveText(err.message || 'PostgreSQL pool error');
      lastError = safeErr;
      emitStructuredLog({
        level: 'warn',
        component: 'database',
        message: 'postgres_pool_background_error',
        context: { host: cfg.host, database: cfg.database, error: safeErr },
      });
    });

    try {
      await pool.query('SELECT 1');
      if (closing) {
        await pool.end().catch(() => {});
        return false;
      }
      migrationsApplied = await runMigrations(pool);
      if (closing) {
        await pool.end().catch(() => {});
        return false;
      }
      const oldPool = sharedPool;
      sharedPool = pool;
      if (oldPool && oldPool !== pool) {
        await oldPool.end().catch(() => {});
      }
      ready = true;
      lastConnectedAt = Date.now();
      lastQueryLatencyMs = Date.now() - t0;
      lastError = null;
      reconnectAttempts = 0;
      fallbackNoticeLogged = false;

      emitStructuredLog({
        level: 'info',
        component: 'database',
        durationMs: lastQueryLatencyMs,
        message: 'postgres_connected_and_migrated',
        context: {
          source: cfg.source,
          host: cfg.host,
          port: cfg.port,
          database: cfg.database,
          poolMax: cfg.poolMax,
          migrationsApplied,
        },
      });
      void notifyReadyListeners();
      return true;
    } catch (err) {
      const safeErr = redactSensitiveText(err instanceof Error ? err.message : String(err));
      const permanent = isNonRetryablePostgresInitError(err, cfg);
      ready = false;
      lastError = permanent ? null : safeErr;
      await pool.end().catch(() => {});
      if (!fallbackNoticeLogged) {
        fallbackNoticeLogged = true;
        emitStructuredLog({
          level: 'info',
          component: 'database',
          durationMs: Date.now() - t0,
          message: 'postgres_unavailable_using_fallback',
          context: {
            host: cfg.host,
            port: cfg.port,
            database: cfg.database,
            permanent,
            error: safeErr,
          },
        });
      }
      if (!permanent && !closing) {
        scheduleReconnect();
      }
      return false;
    } finally {
      initInFlight = null;
    }
  };

  initInFlight = runInit();
  return initInFlight;
}

function isTransientPgConnectionError(err: unknown): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === 'ETIMEDOUT' ||
    code === '57P01' ||
    /connection terminated|connection reset|timeout exceeded when trying to connect/i.test(msg)
  );
}

export async function pgQuery<T extends pg.QueryResultRow = pg.QueryResultRow>(
  sql: string,
  params: unknown[] = [],
  label = 'query'
): Promise<pg.QueryResult<T> | null> {
  const pool = getPostgresPool();
  if (!pool) return null;
  if (label !== 'schema_repair' && !verifiedSchemaPools.has(pool)) {
    await ensurePostgresSchemaTables();
  }
  const t0 = Date.now();
  totalQueries += 1;
  try {
    const res = await pool.query<T>(sql, params);
    lastQueryLatencyMs = Date.now() - t0;
    lastError = null;
    return res;
  } catch (err) {
    if (isUndefinedTableError(err) && label !== 'schema_repair') {
      verifiedSchemaPools.delete(pool);
      const repaired = await ensurePostgresSchemaTables();
      if (repaired) {
        try {
          const retryRes = await pool.query<T>(sql, params);
          lastQueryLatencyMs = Date.now() - t0;
          lastError = null;
          return retryRes;
        } catch (retryErr) {
          err = retryErr;
        }
      }
    } else if (isTransientPgConnectionError(err) && !closing) {
      try {
        const retryRes = await pool.query<T>(sql, params);
        lastQueryLatencyMs = Date.now() - t0;
        lastError = null;
        return retryRes;
      } catch (retryErr) {
        err = retryErr;
      }
    }
    failedQueries += 1;
    const safeErr = redactSensitiveText(err instanceof Error ? err.message : String(err));
    lastError = safeErr;
    emitStructuredLog({
      level: 'warn',
      component: 'database',
      durationMs: Date.now() - t0,
      message: `postgres_query_failed:${label}`,
      context: {
        error: safeErr,
        poolTotal: pool.totalCount,
        poolIdle: pool.idleCount,
        poolWaiting: pool.waitingCount,
      },
    });
    return null;
  }
}

export async function pgExec(
  sql: string,
  params: unknown[] = [],
  label = 'exec'
): Promise<boolean> {
  const res = await pgQuery(sql, params, label);
  return res !== null;
}

export function getPostgresHealthSnapshot(): PostgresHealthSnapshot {
  const cfg = resolvedMeta || resolvePostgresConfig();
  return {
    configured: cfg.configured,
    ready: isPostgresReady(),
    source: cfg.source,
    host: cfg.configured ? cfg.host : null,
    port: cfg.configured ? cfg.port : null,
    database: cfg.configured ? cfg.database : null,
    user: cfg.configured ? cfg.user : null,
    migrationsApplied,
    migrationsTotal: POSTGRES_MIGRATIONS.length,
    lastMigrationAt,
    lastConnectedAt,
    lastError,
    reconnectAttempts,
    reconnectScheduled: reconnectTimer !== null,
    totalQueries,
    failedQueries,
    lastQueryLatencyMs,
    pool: {
      max: cfg.poolMax,
      totalCount: sharedPool ? sharedPool.totalCount : 0,
      idleCount: sharedPool ? sharedPool.idleCount : 0,
      waitingCount: sharedPool ? sharedPool.waitingCount : 0,
    },
  };
}

export async function closePostgres(): Promise<void> {
  closing = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (closeInFlight) return closeInFlight;

  const runClose = async (): Promise<void> => {
    const pool = sharedPool;
    sharedPool = null;
    ready = false;
    if (pool) {
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        await Promise.race([
          pool.end().catch(() => {}),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, PG_CLOSE_TIMEOUT_MS);
            timer.unref?.();
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  };

  closeInFlight = runClose().finally(() => {
    closeInFlight = null;
  });
  return closeInFlight;
}

export async function resetPostgresForTest(): Promise<void> {
  await closePostgres();
  closing = false;
  initInFlight = null;
  closeInFlight = null;
  migrationsApplied = 0;
  lastMigrationAt = null;
  lastConnectedAt = null;
  lastError = null;
  reconnectAttempts = 0;
  fallbackNoticeLogged = false;
  totalQueries = 0;
  failedQueries = 0;
  lastQueryLatencyMs = null;
  resolvedMeta = null;
}
