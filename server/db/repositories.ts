import type { CineStudioProject } from '../../shared/cineStudioTypes.ts';
import { pgExec, pgQuery } from './postgresClient.ts';
import { redisDel, redisGetJson, redisSetJson } from './redisClient.ts';
import { upsertPlaybackHistory } from './masterCatalogRepository.ts';

export interface UsersStatsSummary {
  totalUsers: number;
  googleLinkedUsers: number;
  adminUsers: number;
  activeLast24h: number;
}

const USERS_STATS_REDIS_KEY = 'stats:users:v1';
const USERS_STATS_REDIS_TTL_SEC = 30;
const USERS_STATS_MEM_TTL_MS = 15_000;
let cachedUsersStats: { value: UsersStatsSummary; ts: number } | null = null;
let inFlightUsersStats: Promise<UsersStatsSummary | null> | null = null;

export interface PgUserRow {
  uid: string;
  email: string;
  display_name: string;
  avatar: string;
  avatar_url: string | null;
  color: string;
  role: string;
  auth_provider: string;
  google_sub: string | null;
  email_verified: boolean;
  password_salt: string;
  password_hash: string;
  preferences: Record<string, unknown>;
  created_at: string | number;
  updated_at: string | number;
  last_login_at: string | number | null;
}

export interface UpsertPgUserInput {
  uid: string;
  email: string;
  displayName: string;
  avatar: string;
  avatarUrl?: string | null;
  color: string;
  role: 'user' | 'admin';
  authProvider: 'local' | 'google' | 'hybrid';
  googleSub?: string | null;
  emailVerified?: boolean;
  passwordSalt: string;
  passwordHash: string;
  preferences?: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  lastLoginAt?: number | null;
}

export interface PersistedServerMetricsPoint {
  ts: number;
  cpuPercent: number;
  systemCpuPercent: number;
  load1m: number;
  load5m: number;
  load15m: number;
  rssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
  systemUsedMb: number;
  systemTotalMb: number;
  systemUsedPct: number;
  eventLoopP95Ms: number;
  httpAvgMs: number;
  pgLatencyMs: number | null;
  pgPoolActive: number;
  pgPoolIdle: number;
  activeStreams: number;
  cineRendering: number;
  quarantinesActive: number;
}

export interface PersistedStreamInterruption {
  id: number;
  sessionKey: string;
  channelId: string | null;
  channelName: string | null;
  streamId: string | null;
  providerId: string | null;
  cutReason: string;
  wasHealthy: boolean;
  stableDurationMs: number;
  httpStatus: number | null;
  createdAt: number;
}

export async function upsertUserInPostgres(user: UpsertPgUserInput): Promise<boolean> {
  const normalizedEmail = user.email.trim().toLowerCase();
  const displayName = user.displayName.slice(0, 80);
  const avatar = user.avatar.slice(0, 32);
  const avatarUrl = user.avatarUrl ? user.avatarUrl.slice(0, 500) : null;
  const color = user.color.slice(0, 16);
  const googleSub = user.googleSub ? user.googleSub.slice(0, 128) : null;
  const emailVerified = user.emailVerified !== false;
  const prefsJson = JSON.stringify(user.preferences || {});
  const lastLoginAt = user.lastLoginAt ?? null;

  // Check by email or uid first so syncing a local user never violates UNIQUE(email) (`app_users_email_key`)
  const existing = await pgQuery<{ uid: string }>(
    'SELECT uid FROM app_users WHERE email = $1 OR uid = $2 ORDER BY CASE WHEN email = $1 THEN 0 ELSE 1 END LIMIT 1',
    [normalizedEmail, user.uid],
    'user_upsert_lookup'
  );

  let ok = false;
  if (existing && existing.rows[0]?.uid) {
    const canonicalUid = existing.rows[0].uid;
    ok = await pgExec(
      `UPDATE app_users SET
        email = $2,
        display_name = $3,
        avatar = $4,
        avatar_url = $5,
        color = $6,
        role = $7,
        auth_provider = $8,
        google_sub = COALESCE($9, google_sub),
        email_verified = $10,
        password_salt = $11,
        password_hash = $12,
        preferences = $13::jsonb,
        updated_at = $14,
        last_login_at = COALESCE($15, last_login_at)
       WHERE uid = $1`,
      [
        canonicalUid,
        normalizedEmail,
        displayName,
        avatar,
        avatarUrl,
        color,
        user.role,
        user.authProvider,
        googleSub,
        emailVerified,
        user.passwordSalt,
        user.passwordHash,
        prefsJson,
        user.updatedAt,
        lastLoginAt,
      ],
      'user_upsert_update'
    );
  } else {
    ok = await pgExec(
      `INSERT INTO app_users (
        uid, email, display_name, avatar, avatar_url, color, role,
        auth_provider, google_sub, email_verified, password_salt, password_hash,
        preferences, created_at, updated_at, last_login_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12,
        $13::jsonb, $14, $15, $16
      )
      ON CONFLICT (email) DO UPDATE SET
        display_name = EXCLUDED.display_name,
        avatar = EXCLUDED.avatar,
        avatar_url = EXCLUDED.avatar_url,
        color = EXCLUDED.color,
        role = EXCLUDED.role,
        auth_provider = EXCLUDED.auth_provider,
        google_sub = COALESCE(EXCLUDED.google_sub, app_users.google_sub),
        email_verified = EXCLUDED.email_verified,
        password_salt = EXCLUDED.password_salt,
        password_hash = EXCLUDED.password_hash,
        preferences = EXCLUDED.preferences,
        updated_at = EXCLUDED.updated_at,
        last_login_at = COALESCE(EXCLUDED.last_login_at, app_users.last_login_at)`,
      [
        user.uid,
        normalizedEmail,
        displayName,
        avatar,
        avatarUrl,
        color,
        user.role,
        user.authProvider,
        googleSub,
        emailVerified,
        user.passwordSalt,
        user.passwordHash,
        prefsJson,
        user.createdAt,
        user.updatedAt,
        lastLoginAt,
      ],
      'user_upsert'
    );
  }
  if (ok) {
    cachedUsersStats = null;
    void redisDel(USERS_STATS_REDIS_KEY).catch(() => {});
  }
  return ok;
}

export async function loadAllUsersFromPostgres(limit = 500): Promise<PgUserRow[] | null> {
  const res = await pgQuery<PgUserRow>(
    `SELECT
       uid, email, display_name, avatar, avatar_url, color, role,
       auth_provider, google_sub, email_verified, password_salt, password_hash,
       preferences, created_at, updated_at, last_login_at
     FROM app_users
     ORDER BY updated_at DESC
     LIMIT $1`,
    [Math.max(1, Math.min(2000, limit))],
    'users_load_all'
  );
  return res ? res.rows : null;
}

export async function getUsersStatsFromPostgres(): Promise<UsersStatsSummary | null> {
  const now = Date.now();
  if (cachedUsersStats && now - cachedUsersStats.ts < USERS_STATS_MEM_TTL_MS) {
    return cachedUsersStats.value;
  }
  if (inFlightUsersStats) {
    return inFlightUsersStats;
  }

  const runFetch = async (): Promise<UsersStatsSummary | null> => {
    const fromRedis = await redisGetJson<UsersStatsSummary>(USERS_STATS_REDIS_KEY).catch(() => null);
    if (
      fromRedis &&
      typeof fromRedis.totalUsers === 'number' &&
      typeof fromRedis.adminUsers === 'number'
    ) {
      cachedUsersStats = { value: fromRedis, ts: Date.now() };
      return fromRedis;
    }

    const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
    const res = await pgQuery<{
      total_users: string;
      google_linked: string;
      admin_users: string;
      active_24h: string;
    }>(
      `SELECT
        COUNT(*)::text AS total_users,
        COUNT(*) FILTER (WHERE google_sub IS NOT NULL OR auth_provider IN ('google', 'hybrid'))::text AS google_linked,
        COUNT(*) FILTER (WHERE role = 'admin')::text AS admin_users,
        COUNT(*) FILTER (WHERE COALESCE(last_login_at, updated_at) >= $1)::text AS active_24h
       FROM app_users`,
      [cutoff24h],
      'users_stats'
    );
    if (!res || !res.rows[0]) {
      return cachedUsersStats ? cachedUsersStats.value : null;
    }
    const r = res.rows[0];
    const summary: UsersStatsSummary = {
      totalUsers: Number(r.total_users) || 0,
      googleLinkedUsers: Number(r.google_linked) || 0,
      adminUsers: Number(r.admin_users) || 0,
      activeLast24h: Number(r.active_24h) || 0,
    };
    cachedUsersStats = { value: summary, ts: Date.now() };
    void redisSetJson(USERS_STATS_REDIS_KEY, summary, USERS_STATS_REDIS_TTL_SEC).catch(() => {});
    return summary;
  };

  inFlightUsersStats = runFetch().finally(() => {
    inFlightUsersStats = null;
  });
  return inFlightUsersStats;
}

export async function loadUserSyncFromPostgres<T>(uid: string): Promise<T | null> {
  const res = await pgQuery<{ payload: T }>(
    'SELECT payload FROM user_sync_state WHERE uid = $1 LIMIT 1',
    [uid.slice(0, 80)],
    'user_sync_load'
  );
  if (!res || !res.rows[0]) return null;
  return res.rows[0].payload;
}

export async function saveUserSyncInPostgres(
  uid: string,
  payload: unknown,
  updatedAt = Date.now()
): Promise<boolean> {
  return pgExec(
    `INSERT INTO user_sync_state (uid, payload, updated_at)
     VALUES ($1, $2::jsonb, $3)
     ON CONFLICT (uid) DO UPDATE SET
       payload = EXCLUDED.payload,
       updated_at = EXCLUDED.updated_at`,
    [uid.slice(0, 80), JSON.stringify(payload), updatedAt],
    'user_sync_upsert'
  );
}

export async function upsertAppKvInPostgres(
  key: string,
  value: unknown,
  ttlSeconds?: number
): Promise<boolean> {
  const now = Date.now();
  const expiresAt =
    typeof ttlSeconds === 'number' && Number.isFinite(ttlSeconds) && ttlSeconds > 0
      ? now + Math.round(ttlSeconds * 1000)
      : null;
  return pgExec(
    `INSERT INTO app_kv_state (key, value, expires_at, updated_at)
     VALUES ($1, $2::jsonb, $3, $4)
     ON CONFLICT (key) DO UPDATE SET
       value = EXCLUDED.value,
       expires_at = EXCLUDED.expires_at,
       updated_at = EXCLUDED.updated_at`,
    [key.slice(0, 180), JSON.stringify(value), expiresAt, now],
    'kv_upsert'
  );
}

export async function loadAppKvFromPostgres<T>(key: string): Promise<T | null> {
  const safeKey = key.slice(0, 180);
  const now = Date.now();
  const res = await pgQuery<{ value: T | null; expires_at: string | number | null }>(
    `SELECT
       CASE WHEN expires_at IS NOT NULL AND expires_at <= $2 THEN NULL ELSE value END AS value,
       expires_at
     FROM app_kv_state
     WHERE key = $1
     LIMIT 1`,
    [safeKey, now],
    'kv_load'
  );
  if (!res || !res.rows[0]) return null;
  const row = res.rows[0];
  if (row.expires_at !== null && Number(row.expires_at) <= now) {
    void pgExec('DELETE FROM app_kv_state WHERE key = $1', [safeKey], 'kv_expire');
    return null;
  }
  return row.value;
}

export async function upsertCineStudioProjectInPostgres(
  project: CineStudioProject,
  mediaDir: string
): Promise<boolean> {
  return pgExec(
    `INSERT INTO cine_studio_projects (
      id, title, tmdb_id, status, progress_pct, status_message, error,
      aspect_ratio, resolution, part_count, media_dir,
      output_master_path, output_vertical_path, payload, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7,
      $8, $9, $10, $11,
      $12, $13, $14::jsonb, $15, $16
    )
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      tmdb_id = EXCLUDED.tmdb_id,
      status = EXCLUDED.status,
      progress_pct = EXCLUDED.progress_pct,
      status_message = EXCLUDED.status_message,
      error = EXCLUDED.error,
      aspect_ratio = EXCLUDED.aspect_ratio,
      resolution = EXCLUDED.resolution,
      part_count = EXCLUDED.part_count,
      media_dir = EXCLUDED.media_dir,
      output_master_path = EXCLUDED.output_master_path,
      output_vertical_path = EXCLUDED.output_vertical_path,
      payload = EXCLUDED.payload,
      updated_at = EXCLUDED.updated_at`,
    [
      project.id.slice(0, 80),
      project.title.slice(0, 140),
      typeof project.tmdbId === 'number' && project.tmdbId > 0 ? Math.round(project.tmdbId) : null,
      project.status,
      Math.max(0, Math.min(100, Math.round(project.progressPct || 0))),
      String(project.statusMessage || '').slice(0, 300),
      project.error ? String(project.error).slice(0, 400) : null,
      project.aspectRatio,
      project.resolution,
      project.partCount,
      mediaDir.slice(0, 300),
      project.outputs?.masterUrl ? `${mediaDir}/master.mp4`.slice(0, 340) : null,
      project.outputs?.verticalMasterUrl ? `${mediaDir}/vertical_9_16.mp4`.slice(0, 340) : null,
      JSON.stringify(project),
      project.createdAt || Date.now(),
      project.updatedAt || Date.now(),
    ],
    'cinestudio_project_upsert'
  );
}

export async function loadCineStudioProjectsFromPostgres(
  limit = 32
): Promise<CineStudioProject[] | null> {
  const res = await pgQuery<{ payload: CineStudioProject }>(
    'SELECT payload FROM cine_studio_projects ORDER BY updated_at DESC LIMIT $1',
    [Math.max(1, Math.min(64, limit))],
    'cinestudio_projects_load'
  );
  if (!res) return null;
  return res.rows
    .map((r) => r.payload)
    .filter((p): p is CineStudioProject => Boolean(p && typeof p.id === 'string'));
}

export async function deleteCineStudioProjectFromPostgres(projectId: string): Promise<boolean> {
  return pgExec(
    'DELETE FROM cine_studio_projects WHERE id = $1',
    [projectId.slice(0, 80)],
    'cinestudio_project_delete'
  );
}

function finiteReal(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function finiteInt(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function finiteNullableReal(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function insertServerMetricsSample(
  point: PersistedServerMetricsPoint
): Promise<boolean> {
  return pgExec(
    `INSERT INTO server_metrics_samples (
      ts, cpu_percent, system_cpu_percent, load_1m, load_5m, load_15m,
      rss_mb, heap_used_mb, heap_total_mb, system_used_mb, system_total_mb, system_used_pct,
      event_loop_p95_ms, http_avg_ms, pg_latency_ms, pg_pool_active, pg_pool_idle,
      active_streams, cine_rendering, quarantines_active
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9, $10, $11, $12,
      $13, $14, $15, $16, $17,
      $18, $19, $20
    ) ON CONFLICT (ts) DO NOTHING`,
    [
      finiteInt(point.ts, Date.now()),
      finiteReal(point.cpuPercent),
      finiteReal(point.systemCpuPercent),
      finiteReal(point.load1m),
      finiteReal(point.load5m),
      finiteReal(point.load15m),
      finiteReal(point.rssMb),
      finiteReal(point.heapUsedMb),
      finiteReal(point.heapTotalMb),
      finiteReal(point.systemUsedMb),
      finiteReal(point.systemTotalMb),
      finiteReal(point.systemUsedPct),
      finiteReal(point.eventLoopP95Ms),
      finiteReal(point.httpAvgMs),
      finiteNullableReal(point.pgLatencyMs),
      Math.max(0, finiteInt(point.pgPoolActive)),
      Math.max(0, finiteInt(point.pgPoolIdle)),
      Math.max(0, finiteInt(point.activeStreams)),
      Math.max(0, finiteInt(point.cineRendering)),
      Math.max(0, finiteInt(point.quarantinesActive)),
    ],
    'server_metrics_insert'
  );
}

export async function loadRecentServerMetricsSamples(
  windowMinutes = 60,
  limit = 240
): Promise<PersistedServerMetricsPoint[] | null> {
  const cutoffTs = Date.now() - Math.max(5, Math.min(1440, windowMinutes)) * 60_000;
  const res = await pgQuery<{
    ts: string | number;
    cpu_percent: number;
    system_cpu_percent: number;
    load_1m: number;
    load_5m: number;
    load_15m: number;
    rss_mb: number;
    heap_used_mb: number;
    heap_total_mb: number;
    system_used_mb: number;
    system_total_mb: number;
    system_used_pct: number;
    event_loop_p95_ms: number;
    http_avg_ms: number;
    pg_latency_ms: number | null;
    pg_pool_active: number;
    pg_pool_idle: number;
    active_streams: number;
    cine_rendering: number;
    quarantines_active: number;
  }>(
    `SELECT
       ts, cpu_percent, system_cpu_percent, load_1m, load_5m, load_15m,
       rss_mb, heap_used_mb, heap_total_mb, system_used_mb, system_total_mb, system_used_pct,
       event_loop_p95_ms, http_avg_ms, pg_latency_ms, pg_pool_active, pg_pool_idle,
       active_streams, cine_rendering, quarantines_active
     FROM server_metrics_samples
     WHERE ts >= $1
     ORDER BY ts DESC
     LIMIT $2`,
    [cutoffTs, Math.max(10, Math.min(360, limit))],
    'server_metrics_load'
  );
  if (!res) return null;
  return res.rows
    .map((r) => ({
      ts: Number(r.ts),
      cpuPercent: Number(r.cpu_percent) || 0,
      systemCpuPercent: Number(r.system_cpu_percent) || 0,
      load1m: Number(r.load_1m) || 0,
      load5m: Number(r.load_5m) || 0,
      load15m: Number(r.load_15m) || 0,
      rssMb: Number(r.rss_mb) || 0,
      heapUsedMb: Number(r.heap_used_mb) || 0,
      heapTotalMb: Number(r.heap_total_mb) || 0,
      systemUsedMb: Number(r.system_used_mb) || 0,
      systemTotalMb: Number(r.system_total_mb) || 0,
      systemUsedPct: Number(r.system_used_pct) || 0,
      eventLoopP95Ms: Number(r.event_loop_p95_ms) || 0,
      httpAvgMs: Number(r.http_avg_ms) || 0,
      pgLatencyMs: r.pg_latency_ms !== null ? Number(r.pg_latency_ms) : null,
      pgPoolActive: Number(r.pg_pool_active) || 0,
      pgPoolIdle: Number(r.pg_pool_idle) || 0,
      activeStreams: Number(r.active_streams) || 0,
      cineRendering: Number(r.cine_rendering) || 0,
      quarantinesActive: Number(r.quarantines_active) || 0,
    }))
    .reverse();
}

export async function loadRecentStreamInterruptions(
  limit = 40
): Promise<PersistedStreamInterruption[] | null> {
  const res = await pgQuery<{
    id: string | number;
    session_key: string;
    channel_id: string | null;
    channel_name: string | null;
    stream_id: string | null;
    provider_id: string | null;
    cut_reason: string;
    was_healthy: boolean;
    stable_duration_ms: string | number;
    http_status: number | null;
    created_at: string | number;
  }>(
    `SELECT
       id, session_key, channel_id, channel_name, stream_id, provider_id,
       cut_reason, was_healthy, stable_duration_ms, http_status, created_at
     FROM stream_interruptions
     ORDER BY created_at DESC
     LIMIT $1`,
    [Math.max(1, Math.min(100, limit))],
    'stream_interruptions_load'
  );
  if (!res) return null;
  return res.rows.map((r) => ({
    id: Number(r.id),
    sessionKey: r.session_key,
    channelId: r.channel_id,
    channelName: r.channel_name,
    streamId: r.stream_id,
    providerId: r.provider_id,
    cutReason: r.cut_reason,
    wasHealthy: Boolean(r.was_healthy),
    stableDurationMs: Number(r.stable_duration_ms) || 0,
    httpStatus: r.http_status !== null ? Number(r.http_status) : null,
    createdAt: Number(r.created_at),
  }));
}

export async function prunePostgresTelemetryRows(maxAgeDays = 14): Promise<void> {
  const now = Date.now();
  const cutoffMs = now - Math.max(1, Math.min(90, maxAgeDays)) * 86_400_000;
  const catalogExpiryCutoffMs = now - 86_400_000;

  await pgExec(
    `DELETE FROM server_metrics_samples
     WHERE ctid IN (
       SELECT ctid FROM server_metrics_samples WHERE ts < $1 LIMIT 5000
     )`,
    [cutoffMs],
    'metrics_prune'
  );
  await pgExec(
    `DELETE FROM stream_interruptions
     WHERE ctid IN (
       SELECT ctid FROM stream_interruptions WHERE created_at < $1 LIMIT 5000
     )`,
    [cutoffMs],
    'cuts_prune'
  );
  await pgExec(
    `DELETE FROM app_kv_state
     WHERE ctid IN (
       SELECT ctid FROM app_kv_state WHERE expires_at IS NOT NULL AND expires_at < $1 LIMIT 5000
     )`,
    [now],
    'kv_prune'
  );
  await pgExec(
    `DELETE FROM xtream_catalog_cache
     WHERE ctid IN (
       SELECT ctid FROM xtream_catalog_cache WHERE expires_at < $1 LIMIT 5000
     )`,
    [catalogExpiryCutoffMs],
    'xtream_catalog_prune'
  );
  await pgExec(
    `DELETE FROM playback_metrics
     WHERE ctid IN (
       SELECT ctid FROM playback_metrics WHERE created_at < $1 LIMIT 5000
     )`,
    [cutoffMs],
    'playback_metrics_prune'
  );
}

// ============================================================================
// Recent channels & VOD resume (PG + Redis cache + in-RAM LRU fallback)
// ============================================================================
export interface UserRecentChannel {
  channelId: string;
  channelName: string;
  sourceUrl: string;
  dial: number | null;
  logoUrl: string | null;
  watchedAt: number;
}

export interface UserVodResumeItem {
  itemId: string;
  mediaType: string;
  tmdbId: number | null;
  title: string;
  poster: string | null;
  backdrop: string | null;
  season: number | null;
  episode: number | null;
  resumeTimeSec: number;
  durationSec: number;
  deviceKind: string | null;
  updatedAt: number;
}

const USER_LIST_TTL_SEC = 120;
const LRU_MAX_USERS = 500;
const LRU_MAX_ITEMS_PER_USER = 60;
const recentChannelsLru = new Map<string, UserRecentChannel[]>();
const vodResumeLru = new Map<string, UserVodResumeItem[]>();

function lruGet<T>(m: Map<string, T[]>, uid: string): T[] {
  const v = m.get(uid);
  if (!v) return [];
  m.delete(uid);
  m.set(uid, v);
  return v;
}

function lruSet<T>(m: Map<string, T[]>, uid: string, list: T[]): void {
  m.delete(uid);
  m.set(uid, list.slice(0, LRU_MAX_ITEMS_PER_USER));
  while (m.size > LRU_MAX_USERS) {
    const oldest = m.keys().next().value;
    if (oldest === undefined) break;
    m.delete(oldest);
  }
}

function safeUid(uid: string): string {
  return String(uid || '').slice(0, 80);
}

function nInt(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? n : null;
}

function mapRecentChannelRow(r: Record<string, unknown>): UserRecentChannel {
  return {
    channelId: String(r.channel_id ?? ''),
    channelName: String(r.channel_name ?? ''),
    sourceUrl: String(r.source_url ?? ''),
    dial: nInt(r.dial),
    logoUrl: r.logo_url ? String(r.logo_url) : null,
    watchedAt: Number(r.watched_at) || 0,
  };
}

function mapVodResumeRow(r: Record<string, unknown>): UserVodResumeItem {
  return {
    itemId: String(r.item_id ?? ''),
    mediaType: String(r.media_type ?? 'movie'),
    tmdbId: nInt(r.tmdb_id),
    title: String(r.title ?? ''),
    poster: r.poster ? String(r.poster) : null,
    backdrop: r.backdrop ? String(r.backdrop) : null,
    season: nInt(r.season),
    episode: nInt(r.episode),
    resumeTimeSec: Math.max(0, nInt(r.resume_time_sec) ?? 0),
    durationSec: Math.max(0, nInt(r.duration_sec) ?? 0),
    deviceKind: r.device_kind ? String(r.device_kind) : null,
    updatedAt: Number(r.updated_at) || 0,
  };
}

export async function recordUserRecentChannel(
  uid: string,
  input: Omit<UserRecentChannel, 'watchedAt'> & { watchedAt?: number }
): Promise<UserRecentChannel> {
  const u = safeUid(uid);
  const channel: UserRecentChannel = {
    channelId: input.channelId.slice(0, 160),
    channelName: input.channelName.slice(0, 200),
    sourceUrl: input.sourceUrl.slice(0, 2048),
    dial: input.dial ?? null,
    logoUrl: input.logoUrl ? input.logoUrl.slice(0, 2048) : null,
    watchedAt: input.watchedAt ?? Date.now(),
  };
  const mem = lruGet(recentChannelsLru, u).filter((c) => c.channelId !== channel.channelId);
  lruSet(recentChannelsLru, u, [channel, ...mem]);
  await pgExec(
    `INSERT INTO user_recent_channels (uid, channel_id, channel_name, source_url, dial, logo_url, watched_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (uid, channel_id) DO UPDATE SET
       channel_name = EXCLUDED.channel_name,
       source_url = EXCLUDED.source_url,
       dial = EXCLUDED.dial,
       logo_url = EXCLUDED.logo_url,
       watched_at = EXCLUDED.watched_at`,
    [u, channel.channelId, channel.channelName, channel.sourceUrl, channel.dial, channel.logoUrl, channel.watchedAt],
    'user_recent_channel_upsert'
  ).catch(() => false);
  await redisDel(`user:recent-channels:${u}`).catch(() => {});
  void upsertPlaybackHistory({
    uid: u,
    itemId: `channel:${channel.channelId}`,
    mediaType: 'channel',
    channelId: channel.channelId,
    title: channel.channelName,
    posterUrl: channel.logoUrl,
    watchedAt: channel.watchedAt,
  }).catch(() => {});
  return channel;
}

export async function loadUserRecentChannels(uid: string, limit = 12): Promise<UserRecentChannel[]> {
  const u = safeUid(uid);
  const lim = Math.max(1, Math.min(50, Math.floor(limit) || 12));
  const key = `user:recent-channels:${u}`;
  const cached = await redisGetJson<UserRecentChannel[]>(key).catch(() => null);
  if (Array.isArray(cached)) return cached.slice(0, lim);
  const res = await pgQuery<Record<string, unknown>>(
    `SELECT channel_id, channel_name, source_url, dial, logo_url, watched_at
       FROM user_recent_channels WHERE uid = $1 ORDER BY watched_at DESC LIMIT 50`,
    [u],
    'user_recent_channels_load'
  ).catch(() => null);
  if (!res) return lruGet(recentChannelsLru, u).slice(0, lim);
  const rows = res.rows.map(mapRecentChannelRow);
  lruSet(recentChannelsLru, u, rows);
  await redisSetJson(key, rows, USER_LIST_TTL_SEC).catch(() => false);
  return rows.slice(0, lim);
}

export async function upsertUserVodResume(
  uid: string,
  input: Omit<UserVodResumeItem, 'updatedAt'> & { updatedAt?: number }
): Promise<UserVodResumeItem> {
  const u = safeUid(uid);
  const item: UserVodResumeItem = {
    ...input,
    itemId: input.itemId.slice(0, 160),
    mediaType: input.mediaType.slice(0, 20),
    title: input.title.slice(0, 300),
    poster: input.poster ? input.poster.slice(0, 2048) : null,
    backdrop: input.backdrop ? input.backdrop.slice(0, 2048) : null,
    deviceKind: input.deviceKind ? input.deviceKind.slice(0, 20) : null,
    updatedAt: input.updatedAt ?? Date.now(),
  };
  const mem = lruGet(vodResumeLru, u).filter((c) => c.itemId !== item.itemId);
  lruSet(vodResumeLru, u, [item, ...mem]);
  await pgExec(
    `INSERT INTO user_vod_resume
       (uid, item_id, media_type, tmdb_id, title, poster, backdrop, season, episode,
        resume_time_sec, duration_sec, device_kind, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     ON CONFLICT (uid, item_id) DO UPDATE SET
       media_type = EXCLUDED.media_type, tmdb_id = EXCLUDED.tmdb_id, title = EXCLUDED.title,
       poster = EXCLUDED.poster, backdrop = EXCLUDED.backdrop, season = EXCLUDED.season,
       episode = EXCLUDED.episode, resume_time_sec = EXCLUDED.resume_time_sec,
       duration_sec = EXCLUDED.duration_sec, device_kind = EXCLUDED.device_kind,
       updated_at = EXCLUDED.updated_at`,
    [u, item.itemId, item.mediaType, item.tmdbId, item.title, item.poster, item.backdrop, item.season,
      item.episode, item.resumeTimeSec, item.durationSec, item.deviceKind, item.updatedAt],
    'user_vod_resume_upsert'
  ).catch(() => false);
  await redisDel(`user:vod-resume:${u}`).catch(() => {});
  void upsertPlaybackHistory({
    uid: u,
    itemId: item.itemId,
    mediaType: item.mediaType,
    tmdbId: item.tmdbId,
    title: item.title,
    posterUrl: item.poster,
    backdropUrl: item.backdrop,
    seasonNumber: item.season,
    episodeNumber: item.episode,
    resumeTimeSec: item.resumeTimeSec,
    durationSec: item.durationSec,
    deviceKind: item.deviceKind,
    watchedAt: item.updatedAt,
  }).catch(() => {});
  return item;
}

export async function loadUserVodResume(uid: string, limit = 24): Promise<UserVodResumeItem[]> {
  const u = safeUid(uid);
  const lim = Math.max(1, Math.min(60, Math.floor(limit) || 24));
  const key = `user:vod-resume:${u}`;
  const cached = await redisGetJson<UserVodResumeItem[]>(key).catch(() => null);
  if (Array.isArray(cached)) return cached.slice(0, lim);
  const res = await pgQuery<Record<string, unknown>>(
    `SELECT item_id, media_type, tmdb_id, title, poster, backdrop, season, episode,
            resume_time_sec, duration_sec, device_kind, updated_at
       FROM user_vod_resume WHERE uid = $1 ORDER BY updated_at DESC LIMIT 60`,
    [u],
    'user_vod_resume_load'
  ).catch(() => null);
  if (!res) return lruGet(vodResumeLru, u).slice(0, lim);
  const rows = res.rows.map(mapVodResumeRow);
  lruSet(vodResumeLru, u, rows);
  await redisSetJson(key, rows, USER_LIST_TTL_SEC).catch(() => false);
  return rows.slice(0, lim);
}
