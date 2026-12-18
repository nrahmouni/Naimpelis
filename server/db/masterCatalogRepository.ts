/**
 * @module server/db/masterCatalogRepository
 * @description Master PostgreSQL catalog repository (`movies`, `series`, `seasons`, `episodes`,
 * `channels`, `stream_sources`, `stream_health`, `providers`, `sports_events`, `event_channels`,
 * `epg_programs`, `playback_history`, `user_favorites`, `playback_metrics`) with canonical slugs,
 * deduplication hashes, duplicate merge support, and immutable Priority #1 protection for DIAL 54.
 */
import crypto from 'node:crypto';
import { pgExec, pgQuery, isPostgresReady } from './postgresClient.ts';
import {
  MOVISTAR_LALIGA_CHANNEL_ID,
  MOVISTAR_LALIGA_DIAL,
  MOVISTAR_LALIGA_PRIMARY_TRACK_ID,
  MOVISTAR_LALIGA_PRIMARY_TRACK_URL,
} from '../data/priorityChannelConstants.ts';
import { parseUniversalSearchQuery } from '../../src/shared/universalSearch.ts';

export type StreamProtocol = 'hls' | 'dash' | 'mp4' | 'dvb' | 'embed';
export type StreamEntityType = 'channel' | 'movie' | 'episode';
export type PriorityMode = 'auto' | 'manual';

export interface MasterProviderRecord {
  id: string;
  kind: string;
  name: string;
  baseUrl: string;
  accentColor: string;
  enabled: boolean;
  maxConcurrency: number;
  rateLimitRpm: number;
  healthStatus: string;
  healthScore: number;
  lastHealthAt: number | null;
  lastError: string | null;
  credentials: Record<string, unknown>;
  manualOverride: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface MasterChannelRecord {
  id: string;
  externalId: string | null;
  canonicalSlug: string;
  dedupeHash: string;
  dial: number;
  name: string;
  shortMark: string;
  brandTone: string;
  network: string;
  category: string;
  quality: string;
  description: string;
  logoUrl: string | null;
  countryCode: string | null;
  sourceHub: string | null;
  priorityRank: number;
  priorityLocked: boolean;
  manualPriority: boolean;
  enabled: boolean;
  metadata: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export interface MasterStreamSourceRecord {
  id: string;
  entityType: StreamEntityType;
  entityId: string;
  channelId: string | null;
  movieId: string | null;
  episodeId: string | null;
  providerId: string | null;
  externalId: string | null;
  sourceHash: string;
  protocol: StreamProtocol;
  sourceUrl: string;
  label: string;
  lang: string;
  quality: string;
  resolutionHeight: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  drmType: string;
  headers: Record<string, string>;
  tokenTtlSec: number | null;
  tokenExpiresAt: number | null;
  priorityMode: PriorityMode;
  manualPriority: number;
  priorityLocked: boolean;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface MasterStreamHealthRecord {
  sourceId: string;
  status: 'up' | 'degraded' | 'down' | 'unknown';
  healthScore: number;
  ttffMs: number | null;
  latencyMs: number | null;
  successRate: number;
  successCount: number;
  failCount: number;
  recentErrors: number;
  stabilityScore: number;
  resolutionWidth: number | null;
  resolutionHeight: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  audioOnly: boolean;
  deviceCompat: Record<string, boolean>;
  lastHttpStatus: number | null;
  lastError: string | null;
  checkedAt: number;
  updatedAt: number;
}

export interface MasterMovieRecord {
  id: string;
  externalId: string | null;
  tmdbId: number | null;
  canonicalSlug: string;
  dedupeHash: string;
  title: string;
  originalTitle: string | null;
  normalizedTitle: string;
  year: number | null;
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  popularity: number;
  rating: number;
  runtimeMin: number | null;
  genres: string[];
  languages: string[];
  audioTracks: string[];
  aiEnriched: boolean;
  isActive: boolean;
  mergedIntoId: string | null;
  metadata: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export interface MasterSeriesRecord {
  id: string;
  externalId: string | null;
  tmdbId: number | null;
  canonicalSlug: string;
  dedupeHash: string;
  title: string;
  originalTitle: string | null;
  normalizedTitle: string;
  year: number | null;
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  popularity: number;
  rating: number;
  status: string;
  genres: string[];
  languages: string[];
  aiEnriched: boolean;
  isActive: boolean;
  mergedIntoId: string | null;
  metadata: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export interface MasterSeasonRecord {
  id: string;
  seriesId: string;
  seasonNumber: number;
  title: string;
  overview: string;
  posterUrl: string | null;
  airDate: string | null;
  episodeCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface MasterEpisodeRecord {
  id: string;
  seriesId: string;
  seasonId: string;
  externalId: string | null;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  overview: string;
  stillUrl: string | null;
  runtimeMin: number | null;
  airDate: string | null;
  languages: string[];
  isActive: boolean;
  metadata: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export interface MasterSportsEventRecord {
  id: string;
  externalId: string | null;
  canonicalSlug: string;
  dedupeHash: string;
  sport: string;
  competition: string;
  competitionNormalized: string;
  homeTeam: string;
  awayTeam: string;
  title: string;
  status: string;
  scoreHome: number | null;
  scoreAway: number | null;
  matchMinute: string | null;
  startTime: number;
  endTime: number | null;
  aiEnriched: boolean;
  metadata: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  linkedChannels?: Array<{
    channelId: string;
    channelName: string;
    dial: number;
    priorityRank: number;
    manualPinned: boolean;
    confidence: number;
    matchReason: string;
  }>;
}

export interface MasterEpgProgramRecord {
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
  updatedAt: number;
}

export interface MasterPlaybackMetricInput {
  sampleId: string;
  uid?: string | null;
  platform: string;
  deviceProfile?: string;
  vertical?: string;
  entityType?: string;
  entityId?: string | null;
  channelId?: string | null;
  sourceId?: string | null;
  sourceUrl?: string | null;
  ttffMs?: number;
  startupMs: number;
  rebufferCount?: number;
  rebufferMs?: number;
  bitrateKbps?: number | null;
  resolution?: string | null;
  failoverUsed?: boolean;
  failed?: boolean;
  errorCode?: string | null;
  createdAt?: number;
}

export interface DuplicateCatalogGroup {
  entityType: 'movie' | 'series';
  groupKey: string;
  reason: 'tmdb_id' | 'dedupe_hash' | 'normalized_title';
  suggestedWinnerId: string;
  items: Array<{
    id: string;
    title: string;
    year: number | null;
    tmdbId: number | null;
    popularity: number;
    sourceCount: number;
    languages: string[];
    posterUrl: string | null;
    updatedAt: number;
  }>;
}

// ============================================================================
// Normalization & Stable Identifier Helpers
// ============================================================================

export function normalizeTextForDedupe(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(?:1080p|720p|480p|2160p|4k|uhd|fhd|hdrip|bluray|webrip|web-dl|castellano|latino|vose|subtitulada|dual|multi|espa[nñ]ol|hevc|x264|x265|h264|h265)\b/gi, ' ')
    .replace(/\((?:19|20)\d{2}\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function buildCanonicalSlug(title: string, suffix?: string | number | null): string {
  const base = normalizeTextForDedupe(title)
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72) || 'item';
  if (suffix !== undefined && suffix !== null && String(suffix).trim() !== '') {
    const cleanSuffix = String(suffix)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24);
    if (cleanSuffix) return `${base}-${cleanSuffix}`;
  }
  return base;
}

export function buildDedupeHash(parts: Array<string | number | null | undefined>): string {
  const joined = parts
    .map((p) => normalizeTextForDedupe(String(p ?? '')))
    .filter(Boolean)
    .join('|');
  return crypto.createHash('sha1').update(joined || 'empty').digest('hex').slice(0, 20);
}

export function buildSourceHash(url: string): string {
  return crypto
    .createHash('sha1')
    .update(String(url || '').trim().toLowerCase())
    .digest('hex')
    .slice(0, 24);
}

export function isDial54ProtectedChannel(channelId?: string | null, dial?: number | null): boolean {
  const cleanId = String(channelId || '').trim().toLowerCase();
  return cleanId === MOVISTAR_LALIGA_CHANNEL_ID || dial === MOVISTAR_LALIGA_DIAL;
}

export function isDial54ProtectedSource(channelId?: string | null, sourceUrl?: string | null, trackId?: string | null): boolean {
  if (String(channelId || '').trim().toLowerCase() !== MOVISTAR_LALIGA_CHANNEL_ID) return false;
  const url = String(sourceUrl || '').trim().toLowerCase();
  const id = String(trackId || '').trim().toLowerCase();
  return (
    id === MOVISTAR_LALIGA_PRIMARY_TRACK_ID ||
    url === MOVISTAR_LALIGA_PRIMARY_TRACK_URL.toLowerCase() ||
    url.includes('/api/providers/live/vod-4k/397519')
  );
}

export function detectProtocolFromUrl(sourceUrl: string, resolverType?: string): StreamProtocol {
  const low = String(sourceUrl || '').toLowerCase();
  const res = String(resolverType || '').toLowerCase();
  if (res === 'web_embed' || res === 'embed_sniff' || res === 'youtube') return 'embed';
  if (low.startsWith('/api/dvb-live/') || low.includes(':8093/')) return 'dvb';
  if (/\.mpd(?:\?|$)/i.test(low)) return 'dash';
  if (/\.mp4(?:\?|$)/i.test(low) || res === 'direct_mp4') return 'mp4';
  return 'hls';
}

export function parseResolutionHeight(quality?: string | null, label?: string | null): number | null {
  const hay = `${quality || ''} ${label || ''}`.toLowerCase();
  if (/\b(?:2160|4k|uhd)\b/.test(hay)) return 2160;
  if (/\b(?:1080|fhd|full\s*hd)\b/.test(hay)) return 1080;
  if (/\b(?:720|hd)\b/.test(hay)) return 720;
  if (/\b(?:576|540|480|sd)\b/.test(hay)) return 480;
  return null;
}

export function extractProviderIdFromSourceUrl(sourceUrl: string): string | null {
  const match = String(sourceUrl || '').trim().match(/^\/api\/providers\/(?:live|vod|series-stream|stream)\/([^/?#]+)/i);
  if (match?.[1]) return decodeURIComponent(match[1]).toLowerCase();
  if (sourceUrl.startsWith('/api/belix/')) return 'belix';
  if (sourceUrl.startsWith('/api/futbolvivo/')) return 'futbolvivo';
  if (sourceUrl.startsWith('/api/dvb-live/')) return 'dvb-headend';
  return null;
}

// ============================================================================
// Providers
// ============================================================================

export async function upsertMasterProvider(input: {
  id: string;
  kind?: string;
  name: string;
  baseUrl?: string;
  accentColor?: string;
  enabled?: boolean;
  maxConcurrency?: number;
  rateLimitRpm?: number;
  healthStatus?: string;
  healthScore?: number;
  lastHealthAt?: number | null;
  lastError?: string | null;
  credentials?: Record<string, unknown>;
  manualOverride?: boolean;
}): Promise<boolean> {
  const now = Date.now();
  return pgExec(
    `INSERT INTO providers (
      id, kind, name, base_url, accent_color, enabled,
      max_concurrency, rate_limit_rpm, health_status, health_score,
      last_health_at, last_error, credentials, manual_override,
      created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9, $10,
      $11, $12, $13::jsonb, $14,
      $15, $16
    )
    ON CONFLICT (id) DO UPDATE SET
      kind = EXCLUDED.kind,
      name = EXCLUDED.name,
      base_url = CASE WHEN EXCLUDED.base_url <> '' THEN EXCLUDED.base_url ELSE providers.base_url END,
      accent_color = EXCLUDED.accent_color,
      enabled = EXCLUDED.enabled,
      max_concurrency = COALESCE(EXCLUDED.max_concurrency, providers.max_concurrency),
      rate_limit_rpm = COALESCE(EXCLUDED.rate_limit_rpm, providers.rate_limit_rpm),
      health_status = EXCLUDED.health_status,
      health_score = EXCLUDED.health_score,
      last_health_at = COALESCE(EXCLUDED.last_health_at, providers.last_health_at),
      last_error = EXCLUDED.last_error,
      credentials = CASE WHEN EXCLUDED.credentials <> '{}'::jsonb THEN EXCLUDED.credentials ELSE providers.credentials END,
      manual_override = providers.manual_override OR EXCLUDED.manual_override,
      updated_at = EXCLUDED.updated_at`,
    [
      input.id.trim().toLowerCase(),
      input.kind || 'xtream',
      input.name.slice(0, 120),
      String(input.baseUrl || '').slice(0, 512),
      input.accentColor || '#8B5CF6',
      input.enabled !== false,
      Math.max(1, Math.min(64, Math.round(input.maxConcurrency ?? 6))),
      Math.max(10, Math.min(2000, Math.round(input.rateLimitRpm ?? 120))),
      input.healthStatus || 'unknown',
      Math.max(0, Math.min(100, Number(input.healthScore ?? 75))),
      input.lastHealthAt ?? null,
      input.lastError ? String(input.lastError).slice(0, 300) : null,
      JSON.stringify(input.credentials || {}),
      Boolean(input.manualOverride),
      now,
      now,
    ],
    'master_provider_upsert'
  );
}

export async function listMasterProviders(): Promise<MasterProviderRecord[]> {
  const res = await pgQuery<Record<string, unknown>>(
    `SELECT * FROM providers ORDER BY enabled DESC, health_score DESC, name ASC`,
    [],
    'master_providers_list'
  );
  if (!res) return [];
  return res.rows.map((r) => ({
    id: String(r.id),
    kind: String(r.kind || 'xtream'),
    name: String(r.name || r.id),
    baseUrl: String(r.base_url || ''),
    accentColor: String(r.accent_color || '#8B5CF6'),
    enabled: Boolean(r.enabled),
    maxConcurrency: Number(r.max_concurrency) || 6,
    rateLimitRpm: Number(r.rate_limit_rpm) || 120,
    healthStatus: String(r.health_status || 'unknown'),
    healthScore: Number(r.health_score ?? 75),
    lastHealthAt: r.last_health_at !== null ? Number(r.last_health_at) : null,
    lastError: r.last_error ? String(r.last_error) : null,
    credentials: (r.credentials && typeof r.credentials === 'object' ? r.credentials : {}) as Record<string, unknown>,
    manualOverride: Boolean(r.manual_override),
    createdAt: Number(r.created_at) || 0,
    updatedAt: Number(r.updated_at) || 0,
  }));
}

export async function patchMasterProvider(
  id: string,
  patch: {
    enabled?: boolean;
    maxConcurrency?: number;
    rateLimitRpm?: number;
    healthStatus?: string;
    healthScore?: number;
    lastError?: string | null;
    baseUrl?: string;
    name?: string;
  }
): Promise<boolean> {
  const cleanId = id.trim().toLowerCase();
  const sets: string[] = ['updated_at = $2', 'manual_override = TRUE'];
  const params: unknown[] = [cleanId, Date.now()];
  let idx = 3;
  if (typeof patch.enabled === 'boolean') {
    sets.push(`enabled = $${idx++}`);
    params.push(patch.enabled);
  }
  if (typeof patch.maxConcurrency === 'number') {
    sets.push(`max_concurrency = $${idx++}`);
    params.push(Math.max(1, Math.min(64, Math.round(patch.maxConcurrency))));
  }
  if (typeof patch.rateLimitRpm === 'number') {
    sets.push(`rate_limit_rpm = $${idx++}`);
    params.push(Math.max(10, Math.min(2000, Math.round(patch.rateLimitRpm))));
  }
  if (typeof patch.healthStatus === 'string') {
    sets.push(`health_status = $${idx++}`);
    params.push(patch.healthStatus.slice(0, 32));
  }
  if (typeof patch.healthScore === 'number') {
    sets.push(`health_score = $${idx++}`);
    params.push(Math.max(0, Math.min(100, patch.healthScore)));
  }
  if (patch.lastError !== undefined) {
    sets.push(`last_error = $${idx++}`);
    params.push(patch.lastError ? String(patch.lastError).slice(0, 300) : null);
  }
  if (typeof patch.baseUrl === 'string' && patch.baseUrl.trim()) {
    sets.push(`base_url = $${idx++}`);
    params.push(patch.baseUrl.trim().slice(0, 512));
  }
  if (typeof patch.name === 'string' && patch.name.trim()) {
    sets.push(`name = $${idx++}`);
    params.push(patch.name.trim().slice(0, 120));
  }
  return pgExec(`UPDATE providers SET ${sets.join(', ')} WHERE id = $1`, params, 'master_provider_patch');
}

// ============================================================================
// Channels & Stream Sources
// ============================================================================

export async function upsertMasterChannel(input: {
  id: string;
  externalId?: string | null;
  dial?: number;
  name: string;
  shortMark?: string;
  brandTone?: string;
  network?: string;
  category?: string;
  quality?: string;
  description?: string;
  logoUrl?: string | null;
  countryCode?: string | null;
  sourceHub?: string | null;
  priorityRank?: number;
  manualPriority?: boolean;
  enabled?: boolean;
  metadata?: Record<string, unknown>;
}): Promise<boolean> {
  const cleanId = input.id.trim().toLowerCase();
  const isProtected = cleanId === MOVISTAR_LALIGA_CHANNEL_ID;
  const dial = isProtected ? MOVISTAR_LALIGA_DIAL : Math.max(1, Math.min(9999, Math.round(input.dial ?? 999)));
  const priorityRank = isProtected
    ? 1
    : Math.max(2, Math.min(9999, Math.round(input.priorityRank ?? dial + 10)));
  const priorityLocked = isProtected;
  const enabled = isProtected ? true : input.enabled !== false;
  const canonicalSlug = buildCanonicalSlug(cleanId);
  const dedupeHash = buildDedupeHash([input.name, input.network || '', input.countryCode || 'ES']);
  const now = Date.now();

  return pgExec(
    `INSERT INTO channels (
      id, external_id, canonical_slug, dedupe_hash, dial, name, short_mark,
      brand_tone, network, category, quality, description, logo_url,
      country_code, source_hub, priority_rank, priority_locked, manual_priority,
      enabled, metadata, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7,
      $8, $9, $10, $11, $12, $13,
      $14, $15, $16, $17, $18,
      $19, $20::jsonb, $21, $22
    )
    ON CONFLICT (id) DO UPDATE SET
      external_id = COALESCE(EXCLUDED.external_id, channels.external_id),
      dial = CASE WHEN channels.priority_locked THEN ${MOVISTAR_LALIGA_DIAL} ELSE EXCLUDED.dial END,
      name = EXCLUDED.name,
      short_mark = EXCLUDED.short_mark,
      brand_tone = EXCLUDED.brand_tone,
      network = EXCLUDED.network,
      category = EXCLUDED.category,
      quality = EXCLUDED.quality,
      description = EXCLUDED.description,
      logo_url = COALESCE(EXCLUDED.logo_url, channels.logo_url),
      country_code = COALESCE(EXCLUDED.country_code, channels.country_code),
      source_hub = COALESCE(EXCLUDED.source_hub, channels.source_hub),
      priority_rank = CASE WHEN channels.priority_locked THEN 1 ELSE EXCLUDED.priority_rank END,
      priority_locked = channels.priority_locked OR EXCLUDED.priority_locked,
      manual_priority = EXCLUDED.manual_priority OR channels.manual_priority,
      enabled = CASE WHEN channels.priority_locked THEN TRUE ELSE EXCLUDED.enabled END,
      metadata = channels.metadata || EXCLUDED.metadata,
      updated_at = EXCLUDED.updated_at`,
    [
      cleanId,
      input.externalId ?? null,
      canonicalSlug,
      dedupeHash,
      dial,
      input.name.slice(0, 140),
      String(input.shortMark || 'TV').slice(0, 16),
      String(input.brandTone || '#8B5CF6').slice(0, 16),
      String(input.network || 'RiffanTV').slice(0, 80),
      String(input.category || 'generalistas').slice(0, 48),
      String(input.quality || '1080p HD').slice(0, 32),
      String(input.description || '').slice(0, 360),
      input.logoUrl ? String(input.logoUrl).slice(0, 500) : null,
      input.countryCode ? String(input.countryCode).slice(0, 8) : null,
      input.sourceHub ? String(input.sourceHub).slice(0, 32) : null,
      priorityRank,
      priorityLocked,
      Boolean(input.manualPriority || isProtected),
      enabled,
      JSON.stringify(input.metadata || {}),
      now,
      now,
    ],
    'master_channel_upsert'
  );
}

export async function listMasterChannels(opts?: {
  includeDisabled?: boolean;
  category?: string;
  q?: string;
  limit?: number;
}): Promise<MasterChannelRecord[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  let idx = 1;
  if (!opts?.includeDisabled) {
    conditions.push('enabled = TRUE');
  }
  if (opts?.category && opts.category !== 'all') {
    conditions.push(`category = $${idx++}`);
    params.push(opts.category);
  }
  if (opts?.q && opts.q.trim()) {
    conditions.push(`(LOWER(name) LIKE $${idx} OR LOWER(id) LIKE $${idx} OR CAST(dial AS TEXT) = $${idx + 1})`);
    params.push(`%${opts.q.trim().toLowerCase()}%`, opts.q.trim());
    idx += 2;
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = Math.max(1, Math.min(500, opts?.limit ?? 300));
  params.push(limit);

  const res = await pgQuery<Record<string, unknown>>(
    `SELECT * FROM channels ${where}
     ORDER BY priority_locked DESC, priority_rank ASC, dial ASC, name ASC
     LIMIT $${idx}`,
    params,
    'master_channels_list'
  );
  if (!res) return [];
  return res.rows.map(mapMasterChannelRow);
}

function mapMasterChannelRow(r: Record<string, unknown>): MasterChannelRecord {
  return {
    id: String(r.id),
    externalId: r.external_id ? String(r.external_id) : null,
    canonicalSlug: String(r.canonical_slug || r.id),
    dedupeHash: String(r.dedupe_hash || ''),
    dial: Number(r.dial) || 999,
    name: String(r.name || ''),
    shortMark: String(r.short_mark || 'TV'),
    brandTone: String(r.brand_tone || '#8B5CF6'),
    network: String(r.network || 'RiffanTV'),
    category: String(r.category || 'generalistas'),
    quality: String(r.quality || '1080p HD'),
    description: String(r.description || ''),
    logoUrl: r.logo_url ? String(r.logo_url) : null,
    countryCode: r.country_code ? String(r.country_code) : null,
    sourceHub: r.source_hub ? String(r.source_hub) : null,
    priorityRank: Number(r.priority_rank) || 100,
    priorityLocked: Boolean(r.priority_locked),
    manualPriority: Boolean(r.manual_priority),
    enabled: r.enabled !== false,
    metadata: (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<string, unknown>,
    createdAt: Number(r.created_at) || 0,
    updatedAt: Number(r.updated_at) || 0,
  };
}

export async function reorderMasterChannels(
  items: Array<{ id: string; dial: number; priorityRank?: number }>
): Promise<{ updated: number; protectedSkipped: string[] }> {
  let updated = 0;
  const protectedSkipped: string[] = [];
  const now = Date.now();
  for (const item of items) {
    const cleanId = String(item.id || '').trim().toLowerCase();
    if (!cleanId) continue;
    if (cleanId === MOVISTAR_LALIGA_CHANNEL_ID) {
      // DIAL 54 / Priority #1 is strictly locked
      protectedSkipped.push(cleanId);
      await pgExec(
        `UPDATE channels SET dial = $1, priority_rank = 1, priority_locked = TRUE, enabled = TRUE, updated_at = $2 WHERE id = $3`,
        [MOVISTAR_LALIGA_DIAL, now, cleanId],
        'master_channel_enforce_dial54'
      );
      continue;
    }
    const safeDial =
      Math.round(item.dial) === MOVISTAR_LALIGA_DIAL
        ? MOVISTAR_LALIGA_DIAL + 1
        : Math.max(1, Math.min(9999, Math.round(item.dial)));
    const safeRank = Math.max(2, Math.min(9999, Math.round(item.priorityRank ?? safeDial + 10)));
    const ok = await pgExec(
      `UPDATE channels
       SET dial = $1, priority_rank = $2, manual_priority = TRUE, updated_at = $3
       WHERE id = $4 AND priority_locked = FALSE`,
      [safeDial, safeRank, now, cleanId],
      'master_channel_reorder'
    );
    if (ok) updated += 1;
  }
  return { updated, protectedSkipped };
}

export async function upsertMasterStreamSource(input: {
  id?: string;
  entityType: StreamEntityType;
  entityId: string;
  providerId?: string | null;
  externalId?: string | null;
  protocol?: StreamProtocol;
  sourceUrl: string;
  label?: string;
  lang?: string;
  quality?: string;
  resolutionHeight?: number | null;
  videoCodec?: string | null;
  audioCodec?: string | null;
  drmType?: string;
  headers?: Record<string, string>;
  tokenTtlSec?: number | null;
  tokenExpiresAt?: number | null;
  priorityMode?: PriorityMode;
  manualPriority?: number;
  isActive?: boolean;
}): Promise<string | null> {
  const cleanUrl = String(input.sourceUrl || '').trim();
  if (!cleanUrl) return null;
  const sourceHash = buildSourceHash(cleanUrl);
  const id = (input.id || `src_${input.entityType}_${input.entityId}_${sourceHash.slice(0, 10)}`)
    .replace(/[^a-zA-Z0-9:_-]+/g, '-')
    .slice(0, 128);
  const locked =
    input.entityType === 'channel' &&
    isDial54ProtectedSource(input.entityId, cleanUrl, input.externalId || input.id);
  const manualPriority = locked ? 1 : Math.max(2, Math.min(999, Math.round(input.manualPriority ?? 100)));
  const priorityMode: PriorityMode = locked ? 'manual' : input.priorityMode === 'manual' ? 'manual' : 'auto';
  const isActive = locked ? true : input.isActive !== false;
  const providerId = input.providerId ?? extractProviderIdFromSourceUrl(cleanUrl);
  const protocol = input.protocol || detectProtocolFromUrl(cleanUrl);
  const resHeight = input.resolutionHeight ?? parseResolutionHeight(input.quality, input.label);
  const now = Date.now();

  const channelId = input.entityType === 'channel' ? input.entityId : null;
  const movieId = input.entityType === 'movie' ? input.entityId : null;
  const episodeId = input.entityType === 'episode' ? input.entityId : null;

  // Ensure provider exists if referenced so FK constraint never fails
  if (providerId) {
    await upsertMasterProvider({
      id: providerId,
      kind: providerId === 'dvb-headend' ? 'dvb' : providerId === 'belix' ? 'belix' : 'xtream',
      name: providerId,
      enabled: true,
    });
  }

  const res = await pgQuery<{ id: string }>(
    `INSERT INTO stream_sources (
      id, entity_type, entity_id, channel_id, movie_id, episode_id,
      provider_id, external_id, source_hash, protocol, source_url,
      label, lang, quality, resolution_height, video_codec, audio_codec,
      drm_type, headers, token_ttl_sec, token_expires_at,
      priority_mode, manual_priority, priority_locked, is_active,
      created_at, updated_at
    ) VALUES (
      $1, $2, $3,
      (SELECT id FROM channels WHERE id = $4 LIMIT 1),
      (SELECT id FROM movies
       WHERE id = $5
          OR ($2 = 'movie' AND $5 ~ '^movie:tmdb:[0-9]+$' AND tmdb_id = NULLIF(substring($5 from '^movie:tmdb:([0-9]+)$'), '')::integer)
       ORDER BY (id = $5) DESC
       LIMIT 1),
      COALESCE((SELECT id FROM episodes WHERE id = $6 LIMIT 1),
       (SELECT e.id FROM episodes e JOIN series sr ON sr.id = e.series_id
        WHERE sr.tmdb_id = substring($6 from '^episode:tmdb:([0-9]{1,9}):s[0-9]+e[0-9]+$')::int
          AND e.season_number = substring($6 from ':s([0-9]{1,6})e')::int
          AND e.episode_number = substring($6 from 'e([0-9]{1,6})$')::int
          AND sr.is_active AND sr.merged_into_id IS NULL AND e.is_active
        ORDER BY sr.updated_at DESC LIMIT 1)),
      $7, $8, $9, $10, $11,
      $12, $13, $14, $15, $16, $17,
      $18, $19::jsonb, $20, $21,
      $22, $23, $24, $25,
      $26, $27
    )
    ON CONFLICT (entity_type, entity_id, source_hash) DO UPDATE SET
      channel_id = COALESCE(stream_sources.channel_id, EXCLUDED.channel_id),
      movie_id = COALESCE(stream_sources.movie_id, EXCLUDED.movie_id),
      episode_id = COALESCE(stream_sources.episode_id, EXCLUDED.episode_id),
      provider_id = COALESCE(EXCLUDED.provider_id, stream_sources.provider_id),
      protocol = EXCLUDED.protocol,
      source_url = EXCLUDED.source_url,
      label = EXCLUDED.label,
      lang = EXCLUDED.lang,
      quality = EXCLUDED.quality,
      resolution_height = COALESCE(EXCLUDED.resolution_height, stream_sources.resolution_height),
      video_codec = COALESCE(EXCLUDED.video_codec, stream_sources.video_codec),
      audio_codec = COALESCE(EXCLUDED.audio_codec, stream_sources.audio_codec),
      drm_type = EXCLUDED.drm_type,
      headers = CASE WHEN EXCLUDED.headers <> '{}'::jsonb THEN EXCLUDED.headers ELSE stream_sources.headers END,
      token_ttl_sec = COALESCE(EXCLUDED.token_ttl_sec, stream_sources.token_ttl_sec),
      token_expires_at = COALESCE(EXCLUDED.token_expires_at, stream_sources.token_expires_at),
      priority_mode = CASE WHEN stream_sources.priority_locked THEN 'manual' ELSE stream_sources.priority_mode END,
      manual_priority = CASE WHEN stream_sources.priority_locked THEN 1 ELSE stream_sources.manual_priority END,
      priority_locked = stream_sources.priority_locked OR EXCLUDED.priority_locked,
      is_active = CASE WHEN stream_sources.priority_locked THEN TRUE ELSE stream_sources.is_active END,
      updated_at = EXCLUDED.updated_at
    RETURNING id`,
    [
      id,
      input.entityType,
      input.entityId,
      channelId,
      movieId,
      episodeId,
      providerId,
      input.externalId ?? null,
      sourceHash,
      protocol,
      cleanUrl,
      String(input.label || 'HD').slice(0, 140),
      String(input.lang || 'ES').slice(0, 16),
      String(input.quality || '').slice(0, 32),
      resHeight,
      input.videoCodec ?? null,
      input.audioCodec ?? null,
      input.drmType || 'none',
      JSON.stringify(input.headers || {}),
      input.tokenTtlSec ?? null,
      input.tokenExpiresAt ?? null,
      priorityMode,
      manualPriority,
      locked,
      isActive,
      now,
      now,
    ],
    'master_stream_source_upsert'
  );
  return res?.rows[0]?.id ?? null;
}

export async function listMasterStreamSources(opts?: {
  afterId?: string;
  entityType?: StreamEntityType;
  entityId?: string;
  providerId?: string;
  activeOnly?: boolean;
  limit?: number;
}): Promise<Array<MasterStreamSourceRecord & { health: MasterStreamHealthRecord | null }>> {
  const conds: string[] = [];
  const params: unknown[] = [];
  let idx = 1;
  if (opts?.afterId !== undefined) {
    conds.push(`s.id > $${idx++}`);
    params.push(opts.afterId);
  }
  if (opts?.entityType) {
    conds.push(`s.entity_type = $${idx++}`);
    params.push(opts.entityType);
  }
  if (opts?.entityId) {
    conds.push(`s.entity_id = $${idx++}`);
    params.push(opts.entityId);
  }
  if (opts?.providerId) {
    conds.push(`s.provider_id = $${idx++}`);
    params.push(opts.providerId);
  }
  if (opts?.activeOnly) {
    conds.push('s.is_active = TRUE');
  }
  const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const limit = Math.max(1, Math.min(500, opts?.limit ?? 200));
  params.push(limit);

  const res = await pgQuery<Record<string, unknown>>(
    `SELECT
       s.*,
       h.status AS h_status,
       h.health_score AS h_score,
       h.ttff_ms AS h_ttff_ms,
       h.latency_ms AS h_latency_ms,
       h.success_rate AS h_success_rate,
       h.success_count AS h_success_count,
       h.fail_count AS h_fail_count,
       h.recent_errors AS h_recent_errors,
       h.stability_score AS h_stability_score,
       h.resolution_width AS h_width,
       h.resolution_height AS h_height,
       h.video_codec AS h_video_codec,
       h.audio_codec AS h_audio_codec,
       h.audio_only AS h_audio_only,
       h.device_compat AS h_device_compat,
       h.last_http_status AS h_http_status,
       h.last_error AS h_last_error,
       h.checked_at AS h_checked_at,
       h.updated_at AS h_updated_at
     FROM stream_sources s
     LEFT JOIN stream_health h ON h.source_id = s.id
     ${where}
     ORDER BY ${opts?.afterId !== undefined ? 's.id ASC,' : ''} s.priority_locked DESC,
              CASE WHEN s.priority_mode = 'manual' THEN 0 ELSE 1 END ASC,
              s.manual_priority ASC,
              COALESCE(h.health_score, 50) DESC
     LIMIT $${idx}`,
    params,
    'master_stream_sources_list'
  );
  if (!res) return [];
  return res.rows.map((r) => ({
    id: String(r.id),
    entityType: String(r.entity_type) as StreamEntityType,
    entityId: String(r.entity_id),
    channelId: r.channel_id ? String(r.channel_id) : null,
    movieId: r.movie_id ? String(r.movie_id) : null,
    episodeId: r.episode_id ? String(r.episode_id) : null,
    providerId: r.provider_id ? String(r.provider_id) : null,
    externalId: r.external_id ? String(r.external_id) : null,
    sourceHash: String(r.source_hash),
    protocol: String(r.protocol || 'hls') as StreamProtocol,
    sourceUrl: String(r.source_url),
    label: String(r.label || 'HD'),
    lang: String(r.lang || 'ES'),
    quality: String(r.quality || ''),
    resolutionHeight: r.resolution_height !== null ? Number(r.resolution_height) : null,
    videoCodec: r.video_codec ? String(r.video_codec) : null,
    audioCodec: r.audio_codec ? String(r.audio_codec) : null,
    drmType: String(r.drm_type || 'none'),
    headers: (r.headers && typeof r.headers === 'object' ? r.headers : {}) as Record<string, string>,
    tokenTtlSec: r.token_ttl_sec !== null ? Number(r.token_ttl_sec) : null,
    tokenExpiresAt: r.token_expires_at !== null ? Number(r.token_expires_at) : null,
    priorityMode: (r.priority_mode === 'manual' ? 'manual' : 'auto') as PriorityMode,
    manualPriority: Number(r.manual_priority) || 100,
    priorityLocked: Boolean(r.priority_locked),
    isActive: r.is_active !== false,
    createdAt: Number(r.created_at) || 0,
    updatedAt: Number(r.updated_at) || 0,
    health: r.h_checked_at
      ? {
          sourceId: String(r.id),
          status: (String(r.h_status || 'unknown') as MasterStreamHealthRecord['status']),
          healthScore: Number(r.h_score ?? 50),
          ttffMs: r.h_ttff_ms !== null ? Number(r.h_ttff_ms) : null,
          latencyMs: r.h_latency_ms !== null ? Number(r.h_latency_ms) : null,
          successRate: Number(r.h_success_rate ?? 1),
          successCount: Number(r.h_success_count ?? 0),
          failCount: Number(r.h_fail_count ?? 0),
          recentErrors: Number(r.h_recent_errors ?? 0),
          stabilityScore: Number(r.h_stability_score ?? 80),
          resolutionWidth: r.h_width !== null ? Number(r.h_width) : null,
          resolutionHeight: r.h_height !== null ? Number(r.h_height) : null,
          videoCodec: r.h_video_codec ? String(r.h_video_codec) : null,
          audioCodec: r.h_audio_codec ? String(r.h_audio_codec) : null,
          audioOnly: Boolean(r.h_audio_only),
          deviceCompat: (r.h_device_compat && typeof r.h_device_compat === 'object'
            ? r.h_device_compat
            : { web: true, apk: true, 'tv-es5': true, tizen: true, lg: true }) as Record<string, boolean>,
          lastHttpStatus: r.h_http_status !== null ? Number(r.h_http_status) : null,
          lastError: r.h_last_error ? String(r.h_last_error) : null,
          checkedAt: Number(r.h_checked_at) || 0,
          updatedAt: Number(r.h_updated_at) || 0,
        }
      : null,
  }));
}

export async function patchMasterStreamSource(
  sourceId: string,
  patch: {
    sourceUrl?: string;
    label?: string;
    isActive?: boolean;
    priorityMode?: PriorityMode;
    manualPriority?: number;
    tokenTtlSec?: number | null;
    headers?: Record<string, string>;
  }
): Promise<{ ok: boolean; protectedLocked?: boolean }> {
  const existing = await pgQuery<{ priority_locked: boolean; entity_id: string }>(
    `SELECT priority_locked, entity_id FROM stream_sources WHERE id = $1 LIMIT 1`,
    [sourceId],
    'master_stream_source_get'
  );
  const row = existing?.rows[0];
  if (!row) return { ok: false };
  if (row.priority_locked && patch.isActive === false) {
    return { ok: false, protectedLocked: true };
  }
  const sets: string[] = ['updated_at = $2'];
  const params: unknown[] = [sourceId, Date.now()];
  let idx = 3;
  if (typeof patch.sourceUrl === 'string' && patch.sourceUrl.trim() && !row.priority_locked) {
    sets.push(`source_url = $${idx++}`);
    params.push(patch.sourceUrl.trim().slice(0, 1500));
    sets.push(`source_hash = $${idx++}`);
    params.push(buildSourceHash(patch.sourceUrl.trim()));
  }
  if (typeof patch.label === 'string' && patch.label.trim()) {
    sets.push(`label = $${idx++}`);
    params.push(patch.label.trim().slice(0, 140));
  }
  if (typeof patch.isActive === 'boolean' && !row.priority_locked) {
    sets.push(`is_active = $${idx++}`);
    params.push(patch.isActive);
  }
  if (patch.priorityMode && !row.priority_locked) {
    sets.push(`priority_mode = $${idx++}`);
    params.push(patch.priorityMode);
  }
  if (typeof patch.manualPriority === 'number' && !row.priority_locked) {
    sets.push(`manual_priority = $${idx++}`);
    params.push(Math.max(2, Math.min(999, Math.round(patch.manualPriority))));
  }
  if (patch.tokenTtlSec !== undefined) {
    sets.push(`token_ttl_sec = $${idx++}`);
    params.push(patch.tokenTtlSec);
  }
  if (patch.headers) {
    sets.push(`headers = $${idx++}::jsonb`);
    params.push(JSON.stringify(patch.headers));
  }
  const ok = await pgExec(`UPDATE stream_sources SET ${sets.join(', ')} WHERE id = $1`, params, 'master_stream_source_patch');
  return { ok };
}

export async function upsertStreamHealth(input: Omit<MasterStreamHealthRecord, 'updatedAt'>): Promise<boolean> {
  const now = Date.now();
  return pgExec(
    `INSERT INTO stream_health (
      source_id, status, health_score, ttff_ms, latency_ms,
      success_rate, success_count, fail_count, recent_errors,
      stability_score, resolution_width, resolution_height,
      video_codec, audio_codec, audio_only, device_compat,
      last_http_status, last_error, checked_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9,
      $10, $11, $12,
      $13, $14, $15, $16::jsonb,
      $17, $18, $19, $20
    )
    ON CONFLICT (source_id) DO UPDATE SET
      status = EXCLUDED.status,
      health_score = EXCLUDED.health_score,
      ttff_ms = COALESCE(EXCLUDED.ttff_ms, stream_health.ttff_ms),
      latency_ms = COALESCE(EXCLUDED.latency_ms, stream_health.latency_ms),
      success_rate = EXCLUDED.success_rate,
      success_count = EXCLUDED.success_count,
      fail_count = EXCLUDED.fail_count,
      recent_errors = EXCLUDED.recent_errors,
      stability_score = EXCLUDED.stability_score,
      resolution_width = COALESCE(EXCLUDED.resolution_width, stream_health.resolution_width),
      resolution_height = COALESCE(EXCLUDED.resolution_height, stream_health.resolution_height),
      video_codec = COALESCE(EXCLUDED.video_codec, stream_health.video_codec),
      audio_codec = COALESCE(EXCLUDED.audio_codec, stream_health.audio_codec),
      audio_only = EXCLUDED.audio_only,
      device_compat = EXCLUDED.device_compat,
      last_http_status = COALESCE(EXCLUDED.last_http_status, stream_health.last_http_status),
      last_error = EXCLUDED.last_error,
      checked_at = EXCLUDED.checked_at,
      updated_at = EXCLUDED.updated_at`,
    [
      input.sourceId,
      input.status,
      Math.max(0, Math.min(100, Number(input.healthScore) || 0)),
      input.ttffMs,
      input.latencyMs,
      Math.max(0, Math.min(1, Number(input.successRate) || 0)),
      Math.max(0, Math.round(input.successCount || 0)),
      Math.max(0, Math.round(input.failCount || 0)),
      Math.max(0, Math.round(input.recentErrors || 0)),
      Math.max(0, Math.min(100, Number(input.stabilityScore) || 0)),
      input.resolutionWidth,
      input.resolutionHeight,
      input.videoCodec,
      input.audioCodec,
      Boolean(input.audioOnly),
      JSON.stringify(input.deviceCompat || { web: true, apk: true, 'tv-es5': true, tizen: true, lg: true }),
      input.lastHttpStatus,
      input.lastError ? String(input.lastError).slice(0, 300) : null,
      input.checkedAt || now,
      now,
    ],
    'master_stream_health_upsert'
  );
}

// ============================================================================
// Movies, Series, Seasons, Episodes & Deduplication
// ============================================================================

const UNSTREAMABLE_MOVIE_TITLE_RE =
  /\b(?:parody|drum derby|making of|behind the scenes|featurette|b-roll|bonus features|short film)\b/i;
const UNSTREAMABLE_SERIES_TITLE_RE =
  /\b(?:tonight show|late show|late night with|daily show|watch what happens|tagesschau|good morning america|noticiero|telediario|coronation street|binnelanders|goede tijden|sturm der liebe|malhação)\b/i;
const UNSTREAMABLE_SERIES_GENRE_RE = /\b(?:talk|news|soap|noticias|entrevistas|telenovela)\b/i;

export function isUnstreamableCatalogNoise(params: {
  mediaType: 'movie' | 'tv';
  title: string;
  originalTitle?: string | null;
  year?: number | null;
  rating?: number | null;
  popularity?: number | null;
  genres?: string[];
  metadata?: Record<string, unknown>;
}): boolean {
  const meta = params.metadata || {};
  // Never block entries with verified playable URLs or explicit admin keep flags
  if (meta.movidyUrl || meta.gnulaUrl || meta.vestUrl || meta.forceKeep === true) {
    return false;
  }
  const combinedTitle = `${params.title || ''} ${params.originalTitle || ''}`.trim();
  const rating = Number(params.rating) || 0;
  const popularity = Number(params.popularity) || 0;
  const year = typeof params.year === 'number' && Number.isFinite(params.year) ? params.year : null;

  if (params.mediaType === 'movie') {
    if (UNSTREAMABLE_MOVIE_TITLE_RE.test(combinedTitle)) return true;
    if (year !== null && year < 1980 && rating < 6.8) return true;
    if (rating > 0 && rating < 4.5 && popularity < 25) return true;
    if (rating === 0 && popularity < 15 && (year === null || year < new Date().getUTCFullYear())) return true;
    return false;
  }

  // TV series noise filter: skip daily news, talk shows, soaps, and obscure pre-1985 shows
  const genresText = Array.isArray(params.genres) ? params.genres.join(' ') : '';
  if (UNSTREAMABLE_SERIES_GENRE_RE.test(genresText)) return true;
  if (UNSTREAMABLE_SERIES_TITLE_RE.test(combinedTitle)) return true;
  if (year !== null && year < 1985 && rating < 7.2) return true;
  if (rating > 0 && rating < 5.0 && popularity < 25) return true;
  return false;
}

export async function upsertMasterMovie(input: {
  id?: string;
  externalId?: string | null;
  tmdbId?: number | null;
  title: string;
  originalTitle?: string | null;
  year?: number | null;
  overview?: string;
  posterUrl?: string | null;
  backdropUrl?: string | null;
  popularity?: number;
  rating?: number;
  runtimeMin?: number | null;
  genres?: string[];
  languages?: string[];
  audioTracks?: string[];
  aiEnriched?: boolean;
  isActive?: boolean;
  metadata?: Record<string, unknown>;
}): Promise<string | null> {
  const normalizedTitle = normalizeTextForDedupe(input.title);
  if (!normalizedTitle) return null;
  const yearNum = typeof input.year === 'number' && Number.isFinite(input.year) ? Math.round(input.year) : null;
  if (
    input.isActive !== false &&
    isUnstreamableCatalogNoise({
      mediaType: 'movie',
      title: input.title,
      originalTitle: input.originalTitle,
      year: yearNum,
      rating: input.rating,
      popularity: input.popularity,
      genres: input.genres,
      metadata: input.metadata,
    })
  ) {
    return null;
  }
  const dedupeHash = buildDedupeHash([normalizedTitle, yearNum ?? '']);
  const canonicalSlug = buildCanonicalSlug(input.title, input.tmdbId ?? yearNum ?? dedupeHash.slice(0, 6));
  const id = (input.tmdbId ? `mov_tmdb_${input.tmdbId}` : `mov_${dedupeHash.slice(0, 14)}`).slice(0, 96);
  const now = Date.now();

  const existingMovie = await pgQuery<{ id: string; canonical_slug: string }>(
    `SELECT id, canonical_slug
     FROM movies
     WHERE id = $1 OR canonical_slug = $2
     ORDER BY (id = $1) DESC
     LIMIT 1`,
    [id, canonicalSlug],
    'master_movie_lookup'
  );
  const effectiveId = existingMovie?.rows[0]?.id ?? id;
  const effectiveSlug = existingMovie?.rows[0]?.canonical_slug ?? canonicalSlug;

  const res = await pgQuery<{ id: string }>(
    `INSERT INTO movies (
      id, external_id, tmdb_id, canonical_slug, dedupe_hash, title, original_title,
      normalized_title, year, overview, poster_url, backdrop_url, popularity, rating,
      runtime_min, genres, languages, audio_tracks, ai_enriched, is_active, metadata,
      created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7,
      $8, $9, $10, $11, $12, $13, $14,
      $15, $16::jsonb, $17::jsonb, $18::jsonb, $19, $20, $21::jsonb,
      $22, $23
    )
    ON CONFLICT (id) DO UPDATE SET
      external_id = COALESCE(EXCLUDED.external_id, movies.external_id),
      tmdb_id = COALESCE(EXCLUDED.tmdb_id, movies.tmdb_id),
      title = EXCLUDED.title,
      original_title = COALESCE(EXCLUDED.original_title, movies.original_title),
      normalized_title = EXCLUDED.normalized_title,
      year = COALESCE(EXCLUDED.year, movies.year),
      overview = CASE WHEN EXCLUDED.overview <> '' THEN EXCLUDED.overview ELSE movies.overview END,
      poster_url = COALESCE(EXCLUDED.poster_url, movies.poster_url),
      backdrop_url = COALESCE(EXCLUDED.backdrop_url, movies.backdrop_url),
      popularity = GREATEST(movies.popularity, EXCLUDED.popularity),
      rating = CASE WHEN EXCLUDED.rating > 0 THEN EXCLUDED.rating ELSE movies.rating END,
      runtime_min = COALESCE(EXCLUDED.runtime_min, movies.runtime_min),
      genres = CASE WHEN jsonb_array_length(EXCLUDED.genres) > 0 THEN EXCLUDED.genres ELSE movies.genres END,
      languages = CASE WHEN jsonb_array_length(EXCLUDED.languages) > 0 THEN EXCLUDED.languages ELSE movies.languages END,
      audio_tracks = CASE WHEN jsonb_array_length(EXCLUDED.audio_tracks) > 0 THEN EXCLUDED.audio_tracks ELSE movies.audio_tracks END,
      ai_enriched = movies.ai_enriched OR EXCLUDED.ai_enriched,
      is_active = EXCLUDED.is_active,
      metadata = movies.metadata || EXCLUDED.metadata,
      updated_at = EXCLUDED.updated_at
    RETURNING id`,
    [
      effectiveId,
      input.externalId ?? null,
      input.tmdbId ?? null,
      effectiveSlug,
      dedupeHash,
      input.title.trim().slice(0, 220),
      input.originalTitle ? input.originalTitle.trim().slice(0, 220) : null,
      normalizedTitle.slice(0, 220),
      yearNum,
      String(input.overview || '').slice(0, 2000),
      input.posterUrl ? String(input.posterUrl).slice(0, 600) : null,
      input.backdropUrl ? String(input.backdropUrl).slice(0, 600) : null,
      Number(input.popularity) || 0,
      Number(input.rating) || 0,
      input.runtimeMin ?? null,
      JSON.stringify(input.genres || []),
      JSON.stringify(input.languages || []),
      JSON.stringify(input.audioTracks || []),
      Boolean(input.aiEnriched),
      input.isActive !== false,
      JSON.stringify(input.metadata || {}),
      now,
      now,
    ],
    'master_movie_upsert'
  );
  return res?.rows[0]?.id ?? null;
}

export async function upsertMasterSeries(input: {
  id?: string;
  externalId?: string | null;
  tmdbId?: number | null;
  title: string;
  originalTitle?: string | null;
  year?: number | null;
  overview?: string;
  posterUrl?: string | null;
  backdropUrl?: string | null;
  popularity?: number;
  rating?: number;
  status?: string;
  genres?: string[];
  languages?: string[];
  aiEnriched?: boolean;
  isActive?: boolean;
  metadata?: Record<string, unknown>;
}): Promise<string | null> {
  const normalizedTitle = normalizeTextForDedupe(input.title);
  if (!normalizedTitle) return null;
  const yearNum = typeof input.year === 'number' && Number.isFinite(input.year) ? Math.round(input.year) : null;
  if (
    input.isActive !== false &&
    isUnstreamableCatalogNoise({
      mediaType: 'tv',
      title: input.title,
      originalTitle: input.originalTitle,
      year: yearNum,
      rating: input.rating,
      popularity: input.popularity,
      genres: input.genres,
      metadata: input.metadata,
    })
  ) {
    return null;
  }
  const dedupeHash = buildDedupeHash([normalizedTitle, yearNum ?? '']);
  const canonicalSlug = buildCanonicalSlug(input.title, input.tmdbId ?? yearNum ?? dedupeHash.slice(0, 6));
  const id = (input.tmdbId ? `ser_tmdb_${input.tmdbId}` : `ser_${dedupeHash.slice(0, 14)}`).slice(0, 96);
  const now = Date.now();

  const existingSeries = await pgQuery<{ id: string; canonical_slug: string }>(
    `SELECT id, canonical_slug
     FROM series
     WHERE id = $1 OR canonical_slug = $2
     ORDER BY (id = $1) DESC
     LIMIT 1`,
    [id, canonicalSlug],
    'master_series_lookup'
  );
  const effectiveId = existingSeries?.rows[0]?.id ?? id;
  const effectiveSlug = existingSeries?.rows[0]?.canonical_slug ?? canonicalSlug;

  const res = await pgQuery<{ id: string }>(
    `INSERT INTO series (
      id, external_id, tmdb_id, canonical_slug, dedupe_hash, title, original_title,
      normalized_title, year, overview, poster_url, backdrop_url, popularity, rating,
      status, genres, languages, ai_enriched, is_active, metadata,
      created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7,
      $8, $9, $10, $11, $12, $13, $14,
      $15, $16::jsonb, $17::jsonb, $18, $19, $20::jsonb,
      $21, $22
    )
    ON CONFLICT (id) DO UPDATE SET
      external_id = COALESCE(EXCLUDED.external_id, series.external_id),
      tmdb_id = COALESCE(EXCLUDED.tmdb_id, series.tmdb_id),
      title = EXCLUDED.title,
      original_title = COALESCE(EXCLUDED.original_title, series.original_title),
      normalized_title = EXCLUDED.normalized_title,
      year = COALESCE(EXCLUDED.year, series.year),
      overview = CASE WHEN EXCLUDED.overview <> '' THEN EXCLUDED.overview ELSE series.overview END,
      poster_url = COALESCE(EXCLUDED.poster_url, series.poster_url),
      backdrop_url = COALESCE(EXCLUDED.backdrop_url, series.backdrop_url),
      popularity = GREATEST(series.popularity, EXCLUDED.popularity),
      rating = CASE WHEN EXCLUDED.rating > 0 THEN EXCLUDED.rating ELSE series.rating END,
      status = EXCLUDED.status,
      genres = CASE WHEN jsonb_array_length(EXCLUDED.genres) > 0 THEN EXCLUDED.genres ELSE series.genres END,
      languages = CASE WHEN jsonb_array_length(EXCLUDED.languages) > 0 THEN EXCLUDED.languages ELSE series.languages END,
      ai_enriched = series.ai_enriched OR EXCLUDED.ai_enriched,
      is_active = EXCLUDED.is_active,
      metadata = series.metadata || EXCLUDED.metadata,
      updated_at = EXCLUDED.updated_at
    RETURNING id`,
    [
      effectiveId,
      input.externalId ?? null,
      input.tmdbId ?? null,
      effectiveSlug,
      dedupeHash,
      input.title.trim().slice(0, 220),
      input.originalTitle ? input.originalTitle.trim().slice(0, 220) : null,
      normalizedTitle.slice(0, 220),
      yearNum,
      String(input.overview || '').slice(0, 2000),
      input.posterUrl ? String(input.posterUrl).slice(0, 600) : null,
      input.backdropUrl ? String(input.backdropUrl).slice(0, 600) : null,
      Number(input.popularity) || 0,
      Number(input.rating) || 0,
      String(input.status || 'returning').slice(0, 32),
      JSON.stringify(input.genres || []),
      JSON.stringify(input.languages || []),
      Boolean(input.aiEnriched),
      input.isActive !== false,
      JSON.stringify(input.metadata || {}),
      now,
      now,
    ],
    'master_series_upsert'
  );
  return res?.rows[0]?.id ?? null;
}

export async function upsertMasterSeasonAndEpisode(input: {
  seriesId: string;
  seasonNumber: number;
  episodeNumber: number;
  seasonTitle?: string;
  episodeTitle: string;
  externalId?: string | null;
  overview?: string;
  stillUrl?: string | null;
  runtimeMin?: number | null;
  airDate?: string | null;
  languages?: string[];
  metadata?: Record<string, unknown>;
}): Promise<{ seasonId: string; episodeId: string } | null> {
  const sNum = Math.max(0, Math.round(input.seasonNumber));
  const eNum = Math.max(1, Math.round(input.episodeNumber));
  const seasonId = `${input.seriesId}_s${String(sNum).padStart(2, '0')}`.slice(0, 110);
  const episodeId = `${seasonId}_e${String(eNum).padStart(3, '0')}`.slice(0, 128);
  const now = Date.now();

  const sRes = await pgQuery<{ id: string }>(
    `INSERT INTO seasons (id, series_id, season_number, title, episode_count, created_at, updated_at)
     VALUES ($1, $2, $3, $4, 1, $5, $6)
     ON CONFLICT (series_id, season_number) DO UPDATE SET
       title = CASE WHEN EXCLUDED.title <> '' THEN EXCLUDED.title ELSE seasons.title END,
       updated_at = EXCLUDED.updated_at
     RETURNING id`,
    [seasonId, input.seriesId, sNum, input.seasonTitle || `Temporada ${sNum}`, now, now],
    'master_season_upsert'
  );
  const resolvedSeasonId = sRes?.rows[0]?.id;
  if (!resolvedSeasonId) return null;

  const eRes = await pgQuery<{ id: string }>(
    `INSERT INTO episodes (
      id, series_id, season_id, external_id, season_number, episode_number,
      title, overview, still_url, runtime_min, air_date, languages, is_active,
      metadata, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9, $10, $11, $12::jsonb, TRUE,
      $13::jsonb, $14, $15
    )
    ON CONFLICT (series_id, season_number, episode_number) DO UPDATE SET
      title = EXCLUDED.title,
      overview = CASE WHEN EXCLUDED.overview <> '' THEN EXCLUDED.overview ELSE episodes.overview END,
      still_url = COALESCE(EXCLUDED.still_url, episodes.still_url),
      runtime_min = COALESCE(EXCLUDED.runtime_min, episodes.runtime_min),
      air_date = COALESCE(EXCLUDED.air_date, episodes.air_date),
      languages = CASE WHEN jsonb_array_length(EXCLUDED.languages) > 0 THEN EXCLUDED.languages ELSE episodes.languages END,
      metadata = episodes.metadata || EXCLUDED.metadata,
      updated_at = EXCLUDED.updated_at
    RETURNING id`,
    [
      episodeId,
      input.seriesId,
      resolvedSeasonId,
      input.externalId ?? null,
      sNum,
      eNum,
      input.episodeTitle.trim().slice(0, 220),
      String(input.overview || '').slice(0, 2000),
      input.stillUrl ? String(input.stillUrl).slice(0, 600) : null,
      input.runtimeMin ?? null,
      input.airDate ?? null,
      JSON.stringify(input.languages || []),
      JSON.stringify(input.metadata || {}),
      now,
      now,
    ],
    'master_episode_upsert'
  );
  const resolvedEpisodeId = eRes?.rows[0]?.id;
  if (!resolvedEpisodeId) return null;

  await pgExec(
    `UPDATE seasons SET episode_count = (SELECT COUNT(*)::int FROM episodes WHERE season_id = $1 AND is_active = TRUE), updated_at = $2 WHERE id = $1`,
    [resolvedSeasonId, now],
    'master_season_recount'
  );
  return { seasonId: resolvedSeasonId, episodeId: resolvedEpisodeId };
}

export async function listMasterMovies(opts?: {
  q?: string;
  includeInactive?: boolean;
  limit?: number;
  offset?: number;
  skipCount?: boolean;
}): Promise<{ items: MasterMovieRecord[]; total: number }> {
  const conds: string[] = [];
  const params: unknown[] = [];
  let idx = 1;
  if (!opts?.includeInactive) {
    conds.push('is_active = TRUE AND merged_into_id IS NULL');
  }
  let whereParamCount = 0;
  let orderBy = 'ORDER BY popularity DESC, updated_at DESC';
  if (opts?.q && opts.q.trim()) {
    const parsed = parseUniversalSearchQuery(opts.q);
    const rawTerm = (parsed.cleanQuery || opts.q.trim()).toLowerCase();
    const norm = normalizeTextForDedupe(parsed.cleanQuery || opts.q);
    const orParts: string[] = [
      `normalized_title LIKE $${idx}`,
      `LOWER(title) LIKE $${idx + 1}`,
      `LOWER(COALESCE(original_title, '')) LIKE $${idx + 1}`,
      `LOWER(COALESCE(metadata->>'altTitle', '')) LIKE $${idx + 1}`,
    ];
    params.push(`%${norm}%`, `%${rawTerm}%`);
    idx += 2;
    if (parsed.tmdbId) {
      orParts.push(`tmdb_id = $${idx}`);
      params.push(parsed.tmdbId);
      idx += 1;
    }
    if (parsed.imdbId) {
      orParts.push(`LOWER(COALESCE(metadata->>'imdbId', '')) = $${idx}`);
      params.push(parsed.imdbId);
      idx += 1;
    }
    conds.push(`(${orParts.join(' OR ')})`);
    whereParamCount = params.length;

    const exactIdx = idx;
    const prefixIdx = idx + 1;
    params.push(norm, `${norm}%`);
    idx += 2;
    if (parsed.explicitYear) {
      const yearIdx = idx;
      params.push(Number(parsed.explicitYear));
      idx += 1;
      orderBy = `ORDER BY CASE WHEN normalized_title = $${exactIdx} AND year = $${yearIdx} THEN 0 WHEN normalized_title = $${exactIdx} THEN 1 WHEN normalized_title LIKE $${prefixIdx} THEN 2 ELSE 3 END, popularity DESC, updated_at DESC`;
    } else {
      orderBy = `ORDER BY CASE WHEN normalized_title = $${exactIdx} THEN 0 WHEN normalized_title LIKE $${prefixIdx} THEN 1 ELSE 2 END, popularity DESC, updated_at DESC`;
    }
  }
  const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const limit = Math.max(1, Math.min(200, opts?.limit ?? 50));
  const offset = Math.max(0, opts?.offset ?? 0);

  const [countRes, rowsRes] = await Promise.all([
    opts?.skipCount
      ? Promise.resolve(null)
      : pgQuery<{ total: string }>(`SELECT COUNT(*)::text AS total FROM movies ${where}`, params.slice(0, whereParamCount), 'master_movies_count'),
    pgQuery<Record<string, unknown>>(
      `SELECT * FROM movies ${where}
       ${orderBy}
       LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset],
      'master_movies_list'
    ),
  ]);
  const total = opts?.skipCount ? rowsRes?.rows.length || 0 : Number(countRes?.rows[0]?.total || 0);
  const items: MasterMovieRecord[] = (rowsRes?.rows || []).map((r) => ({
    id: String(r.id),
    externalId: r.external_id ? String(r.external_id) : null,
    tmdbId: r.tmdb_id !== null ? Number(r.tmdb_id) : null,
    canonicalSlug: String(r.canonical_slug),
    dedupeHash: String(r.dedupe_hash),
    title: String(r.title),
    originalTitle: r.original_title ? String(r.original_title) : null,
    normalizedTitle: String(r.normalized_title),
    year: r.year !== null ? Number(r.year) : null,
    overview: String(r.overview || ''),
    posterUrl: r.poster_url ? String(r.poster_url) : null,
    backdropUrl: r.backdrop_url ? String(r.backdrop_url) : null,
    popularity: Number(r.popularity) || 0,
    rating: Number(r.rating) || 0,
    runtimeMin: r.runtime_min !== null ? Number(r.runtime_min) : null,
    genres: Array.isArray(r.genres) ? (r.genres as string[]) : [],
    languages: Array.isArray(r.languages) ? (r.languages as string[]) : [],
    audioTracks: Array.isArray(r.audio_tracks) ? (r.audio_tracks as string[]) : [],
    aiEnriched: Boolean(r.ai_enriched),
    isActive: r.is_active !== false,
    mergedIntoId: r.merged_into_id ? String(r.merged_into_id) : null,
    metadata: (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<string, unknown>,
    createdAt: Number(r.created_at) || 0,
    updatedAt: Number(r.updated_at) || 0,
  }));
  return { items, total };
}

export async function listMasterSeries(opts?: {
  q?: string;
  includeInactive?: boolean;
  limit?: number;
  offset?: number;
  skipCount?: boolean;
}): Promise<{ items: MasterSeriesRecord[]; total: number }> {
  const conds: string[] = [];
  const params: unknown[] = [];
  let idx = 1;
  if (!opts?.includeInactive) {
    conds.push('is_active = TRUE AND merged_into_id IS NULL');
  }
  let whereParamCount = 0;
  let orderBy = 'ORDER BY popularity DESC, updated_at DESC';
  if (opts?.q && opts.q.trim()) {
    const parsed = parseUniversalSearchQuery(opts.q);
    const rawTerm = (parsed.cleanQuery || opts.q.trim()).toLowerCase();
    const norm = normalizeTextForDedupe(parsed.cleanQuery || opts.q);
    const orParts: string[] = [
      `normalized_title LIKE $${idx}`,
      `LOWER(title) LIKE $${idx + 1}`,
      `LOWER(COALESCE(original_title, '')) LIKE $${idx + 1}`,
      `LOWER(COALESCE(metadata->>'altTitle', '')) LIKE $${idx + 1}`,
    ];
    params.push(`%${norm}%`, `%${rawTerm}%`);
    idx += 2;
    if (parsed.tmdbId) {
      orParts.push(`tmdb_id = $${idx}`);
      params.push(parsed.tmdbId);
      idx += 1;
    }
    if (parsed.imdbId) {
      orParts.push(`LOWER(COALESCE(metadata->>'imdbId', '')) = $${idx}`);
      params.push(parsed.imdbId);
      idx += 1;
    }
    conds.push(`(${orParts.join(' OR ')})`);
    whereParamCount = params.length;

    const exactIdx = idx;
    const prefixIdx = idx + 1;
    params.push(norm, `${norm}%`);
    idx += 2;
    if (parsed.explicitYear) {
      const yearIdx = idx;
      params.push(Number(parsed.explicitYear));
      idx += 1;
      orderBy = `ORDER BY CASE WHEN normalized_title = $${exactIdx} AND year = $${yearIdx} THEN 0 WHEN normalized_title = $${exactIdx} THEN 1 WHEN normalized_title LIKE $${prefixIdx} THEN 2 ELSE 3 END, popularity DESC, updated_at DESC`;
    } else {
      orderBy = `ORDER BY CASE WHEN normalized_title = $${exactIdx} THEN 0 WHEN normalized_title LIKE $${prefixIdx} THEN 1 ELSE 2 END, popularity DESC, updated_at DESC`;
    }
  }
  const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const limit = Math.max(1, Math.min(200, opts?.limit ?? 50));
  const offset = Math.max(0, opts?.offset ?? 0);

  const [countRes, rowsRes] = await Promise.all([
    opts?.skipCount
      ? Promise.resolve(null)
      : pgQuery<{ total: string }>(`SELECT COUNT(*)::text AS total FROM series ${where}`, params.slice(0, whereParamCount), 'master_series_count'),
    pgQuery<Record<string, unknown>>(
      `SELECT * FROM series ${where}
       ${orderBy}
       LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset],
      'master_series_list'
    ),
  ]);
  const total = opts?.skipCount ? rowsRes?.rows.length || 0 : Number(countRes?.rows[0]?.total || 0);
  const items: MasterSeriesRecord[] = (rowsRes?.rows || []).map((r) => ({
    id: String(r.id),
    externalId: r.external_id ? String(r.external_id) : null,
    tmdbId: r.tmdb_id !== null ? Number(r.tmdb_id) : null,
    canonicalSlug: String(r.canonical_slug),
    dedupeHash: String(r.dedupe_hash),
    title: String(r.title),
    originalTitle: r.original_title ? String(r.original_title) : null,
    normalizedTitle: String(r.normalized_title),
    year: r.year !== null ? Number(r.year) : null,
    overview: String(r.overview || ''),
    posterUrl: r.poster_url ? String(r.poster_url) : null,
    backdropUrl: r.backdrop_url ? String(r.backdrop_url) : null,
    popularity: Number(r.popularity) || 0,
    rating: Number(r.rating) || 0,
    status: String(r.status || 'returning'),
    genres: Array.isArray(r.genres) ? (r.genres as string[]) : [],
    languages: Array.isArray(r.languages) ? (r.languages as string[]) : [],
    aiEnriched: Boolean(r.ai_enriched),
    isActive: r.is_active !== false,
    mergedIntoId: r.merged_into_id ? String(r.merged_into_id) : null,
    metadata: (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<string, unknown>,
    createdAt: Number(r.created_at) || 0,
    updatedAt: Number(r.updated_at) || 0,
  }));
  return { items, total };
}

export async function getMasterSeriesHierarchy(seriesId: string): Promise<{
  series: MasterSeriesRecord | null;
  seasons: Array<MasterSeasonRecord & { episodes: MasterEpisodeRecord[] }>;
}> {
  const sRes = await pgQuery<Record<string, unknown>>(
    `SELECT * FROM series WHERE id = $1 LIMIT 1`,
    [seriesId],
    'master_series_get'
  );
  if (!sRes || !sRes.rows[0]) return { series: null, seasons: [] };
  const r = sRes.rows[0];
  const series: MasterSeriesRecord = {
    id: String(r.id),
    externalId: r.external_id ? String(r.external_id) : null,
    tmdbId: r.tmdb_id !== null ? Number(r.tmdb_id) : null,
    canonicalSlug: String(r.canonical_slug),
    dedupeHash: String(r.dedupe_hash),
    title: String(r.title),
    originalTitle: r.original_title ? String(r.original_title) : null,
    normalizedTitle: String(r.normalized_title),
    year: r.year !== null ? Number(r.year) : null,
    overview: String(r.overview || ''),
    posterUrl: r.poster_url ? String(r.poster_url) : null,
    backdropUrl: r.backdrop_url ? String(r.backdrop_url) : null,
    popularity: Number(r.popularity) || 0,
    rating: Number(r.rating) || 0,
    status: String(r.status || 'returning'),
    genres: Array.isArray(r.genres) ? (r.genres as string[]) : [],
    languages: Array.isArray(r.languages) ? (r.languages as string[]) : [],
    aiEnriched: Boolean(r.ai_enriched),
    isActive: r.is_active !== false,
    mergedIntoId: r.merged_into_id ? String(r.merged_into_id) : null,
    metadata: (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<string, unknown>,
    createdAt: Number(r.created_at) || 0,
    updatedAt: Number(r.updated_at) || 0,
  };

  const [seasonsRes, episodesRes] = await Promise.all([
    pgQuery<Record<string, unknown>>(
      `SELECT * FROM seasons WHERE series_id = $1 ORDER BY season_number ASC`,
      [seriesId],
      'master_seasons_list'
    ),
    pgQuery<Record<string, unknown>>(
      `SELECT * FROM episodes WHERE series_id = $1 AND is_active = TRUE ORDER BY season_number ASC, episode_number ASC`,
      [seriesId],
      'master_episodes_list'
    ),
  ]);
  const epsBySeason = new Map<string, MasterEpisodeRecord[]>();
  for (const er of episodesRes?.rows || []) {
    const ep: MasterEpisodeRecord = {
      id: String(er.id),
      seriesId: String(er.series_id),
      seasonId: String(er.season_id),
      externalId: er.external_id ? String(er.external_id) : null,
      seasonNumber: Number(er.season_number) || 0,
      episodeNumber: Number(er.episode_number) || 1,
      title: String(er.title || ''),
      overview: String(er.overview || ''),
      stillUrl: er.still_url ? String(er.still_url) : null,
      runtimeMin: er.runtime_min !== null ? Number(er.runtime_min) : null,
      airDate: er.air_date ? String(er.air_date) : null,
      languages: Array.isArray(er.languages) ? (er.languages as string[]) : [],
      isActive: er.is_active !== false,
      metadata: (er.metadata && typeof er.metadata === 'object' ? er.metadata : {}) as Record<string, unknown>,
      createdAt: Number(er.created_at) || 0,
      updatedAt: Number(er.updated_at) || 0,
    };
    const arr = epsBySeason.get(ep.seasonId) || [];
    arr.push(ep);
    epsBySeason.set(ep.seasonId, arr);
  }
  const seasons = (seasonsRes?.rows || []).map((sr) => {
    const id = String(sr.id);
    return {
      id,
      seriesId: String(sr.series_id),
      seasonNumber: Number(sr.season_number) || 0,
      title: String(sr.title || ''),
      overview: String(sr.overview || ''),
      posterUrl: sr.poster_url ? String(sr.poster_url) : null,
      airDate: sr.air_date ? String(sr.air_date) : null,
      episodeCount: Number(sr.episode_count) || 0,
      createdAt: Number(sr.created_at) || 0,
      updatedAt: Number(sr.updated_at) || 0,
      episodes: epsBySeason.get(id) || [],
    };
  });

  return { series, seasons };
}

export async function findDuplicateCatalogGroups(limit = 40): Promise<DuplicateCatalogGroup[]> {
  if (!isPostgresReady()) return [];
  const groups: DuplicateCatalogGroup[] = [];

  for (const entityType of ['movie', 'series'] as const) {
    const table = entityType === 'movie' ? 'movies' : 'series';
    const srcFk = entityType === 'movie' ? 'movie_id' : 'entity_id';
    const res = await pgQuery<Record<string, unknown>>(
      `SELECT
         t.id, t.title, t.year, t.tmdb_id, t.normalized_title, t.dedupe_hash,
         t.popularity, t.languages, t.poster_url, t.updated_at,
         (SELECT COUNT(*)::int FROM stream_sources s WHERE s.${srcFk} = t.id AND s.is_active = TRUE) AS source_count
       FROM ${table} t
       WHERE t.is_active = TRUE AND t.merged_into_id IS NULL
         AND (
           t.normalized_title IN (
             SELECT normalized_title FROM ${table}
             WHERE is_active = TRUE AND merged_into_id IS NULL AND normalized_title <> ''
             GROUP BY normalized_title HAVING COUNT(*) > 1
           )
           OR (t.tmdb_id IS NOT NULL AND t.tmdb_id IN (
             SELECT tmdb_id FROM ${table}
             WHERE is_active = TRUE AND merged_into_id IS NULL AND tmdb_id IS NOT NULL
             GROUP BY tmdb_id HAVING COUNT(*) > 1
           ))
         )
       ORDER BY t.popularity DESC, t.updated_at DESC
       LIMIT 200`,
      [],
      `master_${table}_find_dupes`
    );
    if (!res || res.rows.length === 0) continue;

    const bucket = new Map<string, { reason: DuplicateCatalogGroup['reason']; items: DuplicateCatalogGroup['items'] }>();
    for (const r of res.rows) {
      const tmdbId = r.tmdb_id !== null ? Number(r.tmdb_id) : null;
      const norm = String(r.normalized_title || '');
      const key = tmdbId ? `tmdb:${tmdbId}` : `norm:${norm}`;
      const reason: DuplicateCatalogGroup['reason'] = tmdbId ? 'tmdb_id' : 'normalized_title';
      const cur = bucket.get(key) || { reason, items: [] };
      cur.items.push({
        id: String(r.id),
        title: String(r.title),
        year: r.year !== null ? Number(r.year) : null,
        tmdbId,
        popularity: Number(r.popularity) || 0,
        sourceCount: Number(r.source_count) || 0,
        languages: Array.isArray(r.languages) ? (r.languages as string[]) : [],
        posterUrl: r.poster_url ? String(r.poster_url) : null,
        updatedAt: Number(r.updated_at) || 0,
      });
      bucket.set(key, cur);
    }

    for (const [groupKey, entry] of bucket.entries()) {
      if (entry.items.length < 2) continue;
      const sorted = [...entry.items].sort(
        (a, b) =>
          (b.tmdbId ? 1 : 0) - (a.tmdbId ? 1 : 0) ||
          b.sourceCount - a.sourceCount ||
          b.popularity - a.popularity ||
          b.updatedAt - a.updatedAt
      );
      groups.push({
        entityType,
        groupKey,
        reason: entry.reason,
        suggestedWinnerId: sorted[0].id,
        items: sorted,
      });
      if (groups.length >= limit) break;
    }
  }
  return groups.slice(0, limit);
}

export async function mergeDuplicateCatalogEntries(params: {
  entityType: 'movie' | 'series';
  winnerId: string;
  loserIds: string[];
}): Promise<{ mergedCount: number; reassignedSources: number }> {
  const table = params.entityType === 'movie' ? 'movies' : 'series';
  const cleanLosers = params.loserIds.filter((id) => id && id !== params.winnerId);
  if (!params.winnerId || cleanLosers.length === 0) {
    return { mergedCount: 0, reassignedSources: 0 };
  }
  const now = Date.now();
  let mergedCount = 0;
  let reassignedSources = 0;

  for (const loserId of cleanLosers) {
    // Reassign stream sources (ignoring collisions on unique source_hash)
    if (params.entityType === 'movie') {
      const moved = await pgQuery<{ id: string }>(
        `UPDATE stream_sources s
         SET entity_id = $1, movie_id = $1, updated_at = $2
         WHERE s.entity_type = 'movie' AND s.entity_id = $3
           AND NOT EXISTS (
             SELECT 1 FROM stream_sources existing
             WHERE existing.entity_type = 'movie'
               AND existing.entity_id = $1
               AND existing.source_hash = s.source_hash
           )
         RETURNING id`,
        [params.winnerId, now, loserId],
        'master_movie_merge_sources'
      );
      reassignedSources += moved?.rows.length || 0;
    } else {
      // Reassign seasons/episodes when non-conflicting
      await pgExec(
        `UPDATE seasons s
         SET series_id = $1, updated_at = $2
         WHERE s.series_id = $3
           AND NOT EXISTS (
             SELECT 1 FROM seasons existing
             WHERE existing.series_id = $1 AND existing.season_number = s.season_number
           )`,
        [params.winnerId, now, loserId],
        'master_series_merge_seasons'
      );
    }

    // Merge languages and metadata into winner
    await pgExec(
      `UPDATE ${table} w
       SET languages = (
             SELECT COALESCE(jsonb_agg(DISTINCT val), '[]'::jsonb)
             FROM (
               SELECT jsonb_array_elements_text(w.languages) AS val
               UNION
               SELECT jsonb_array_elements_text(l.languages) AS val
             ) merged
           ),
           tmdb_id = COALESCE(w.tmdb_id, l.tmdb_id),
           poster_url = COALESCE(w.poster_url, l.poster_url),
           backdrop_url = COALESCE(w.backdrop_url, l.backdrop_url),
           popularity = GREATEST(w.popularity, l.popularity),
           updated_at = $3
       FROM ${table} l
       WHERE w.id = $1 AND l.id = $2`,
      [params.winnerId, loserId, now],
      `master_${table}_merge_meta`
    );

    const ok = await pgExec(
      `UPDATE ${table} SET is_active = FALSE, merged_into_id = $1, updated_at = $2 WHERE id = $3`,
      [params.winnerId, now, loserId],
      `master_${table}_mark_merged`
    );
    if (ok) mergedCount += 1;
  }

  return { mergedCount, reassignedSources };
}

// ============================================================================
// Sports Events & Event-Channel Relations
// ============================================================================

export async function upsertSportsEvent(input: {
  id: string;
  externalId?: string | null;
  sport?: string;
  competition: string;
  competitionNormalized?: string;
  homeTeam?: string;
  awayTeam?: string;
  title: string;
  status?: string;
  scoreHome?: number | null;
  scoreAway?: number | null;
  matchMinute?: string | null;
  startTime: number;
  endTime?: number | null;
  aiEnriched?: boolean;
  metadata?: Record<string, unknown>;
}): Promise<string | null> {
  const dayBucket = new Date(input.startTime || Date.now()).toISOString().slice(0, 10);
  const dedupeHash = buildDedupeHash([input.homeTeam || input.title, input.awayTeam || '', dayBucket]);
  const canonicalSlug = buildCanonicalSlug(`${input.title}-${dayBucket}`, input.externalId || dedupeHash.slice(0, 6));
  const now = Date.now();

  const res = await pgQuery<{ id: string }>(
    `INSERT INTO sports_events (
      id, external_id, canonical_slug, dedupe_hash, sport, competition,
      competition_normalized, home_team, away_team, title, status,
      score_home, score_away, match_minute, start_time, end_time,
      ai_enriched, metadata, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9, $10, $11,
      $12, $13, $14, $15, $16,
      $17, $18::jsonb, $19, $20
    )
    ON CONFLICT (id) DO UPDATE SET
      competition = EXCLUDED.competition,
      competition_normalized = EXCLUDED.competition_normalized,
      home_team = EXCLUDED.home_team,
      away_team = EXCLUDED.away_team,
      title = EXCLUDED.title,
      status = EXCLUDED.status,
      score_home = EXCLUDED.score_home,
      score_away = EXCLUDED.score_away,
      match_minute = EXCLUDED.match_minute,
      start_time = EXCLUDED.start_time,
      end_time = EXCLUDED.end_time,
      ai_enriched = sports_events.ai_enriched OR EXCLUDED.ai_enriched,
      metadata = sports_events.metadata || EXCLUDED.metadata,
      updated_at = EXCLUDED.updated_at
    RETURNING id`,
    [
      input.id.slice(0, 120),
      input.externalId ?? null,
      canonicalSlug,
      dedupeHash,
      String(input.sport || 'football').slice(0, 32),
      String(input.competition || '').slice(0, 140),
      String(input.competitionNormalized || input.competition || '').slice(0, 140),
      String(input.homeTeam || '').slice(0, 100),
      String(input.awayTeam || '').slice(0, 100),
      String(input.title || '').slice(0, 220),
      String(input.status || 'scheduled').slice(0, 32),
      input.scoreHome ?? null,
      input.scoreAway ?? null,
      input.matchMinute ? String(input.matchMinute).slice(0, 24) : null,
      input.startTime || now,
      input.endTime ?? null,
      Boolean(input.aiEnriched),
      JSON.stringify(input.metadata || {}),
      now,
      now,
    ],
    'master_sports_event_upsert'
  );
  return res?.rows[0]?.id ?? null;
}

export async function linkChannelToSportsEvent(input: {
  eventId: string;
  channelId: string;
  priorityRank?: number;
  manualPinned?: boolean;
  confidence?: number;
  matchReason?: string;
}): Promise<boolean> {
  const cleanChannelId = input.channelId.trim().toLowerCase();
  const isDial54 = cleanChannelId === MOVISTAR_LALIGA_CHANNEL_ID;
  const rank = isDial54
    ? 1
    : Math.max(1, Math.min(999, Math.round(input.priorityRank ?? 50)));
  return pgExec(
    `INSERT INTO event_channels (
      event_id, channel_id, priority_rank, manual_pinned, confidence, match_reason, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7)
    ON CONFLICT (event_id, channel_id) DO UPDATE SET
      priority_rank = CASE WHEN EXCLUDED.manual_pinned OR NOT event_channels.manual_pinned THEN EXCLUDED.priority_rank ELSE event_channels.priority_rank END,
      manual_pinned = event_channels.manual_pinned OR EXCLUDED.manual_pinned,
      confidence = GREATEST(event_channels.confidence, EXCLUDED.confidence),
      match_reason = CASE WHEN EXCLUDED.match_reason <> '' THEN EXCLUDED.match_reason ELSE event_channels.match_reason END,
      updated_at = EXCLUDED.updated_at`,
    [
      input.eventId,
      cleanChannelId,
      rank,
      Boolean(input.manualPinned || isDial54),
      Math.max(0, Math.min(1, Number(input.confidence ?? 0.85))),
      String(input.matchReason || '').slice(0, 200),
      Date.now(),
    ],
    'master_event_channel_link'
  );
}

export async function unlinkChannelFromSportsEvent(eventId: string, channelId: string): Promise<boolean> {
  return pgExec(
    `DELETE FROM event_channels WHERE event_id = $1 AND channel_id = $2`,
    [eventId, channelId.trim().toLowerCase()],
    'master_event_channel_unlink'
  );
}

export async function listMasterSportsEvents(opts?: {
  status?: string;
  limit?: number;
}): Promise<MasterSportsEventRecord[]> {
  const conds: string[] = [];
  const params: unknown[] = [];
  let idx = 1;
  if (opts?.status && opts.status !== 'all') {
    conds.push(`status = $${idx++}`);
    params.push(opts.status);
  }
  const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const limit = Math.max(1, Math.min(150, opts?.limit ?? 60));
  params.push(limit);

  const eventsRes = await pgQuery<Record<string, unknown>>(
    `SELECT * FROM sports_events ${where}
     ORDER BY CASE WHEN status = 'live' THEN 0 WHEN status = 'scheduled' THEN 1 ELSE 2 END ASC,
              start_time ASC
     LIMIT $${idx}`,
    params,
    'master_sports_events_list'
  );
  if (!eventsRes || eventsRes.rows.length === 0) return [];

  const eventIds = eventsRes.rows.map((r) => String(r.id));
  const linksRes = await pgQuery<Record<string, unknown>>(
    `SELECT ec.event_id, ec.channel_id, ec.priority_rank, ec.manual_pinned, ec.confidence, ec.match_reason,
            c.name AS channel_name, c.dial
     FROM event_channels ec
     INNER JOIN channels c ON c.id = ec.channel_id
     WHERE ec.event_id = ANY($1::text[])
     ORDER BY c.priority_locked DESC, ec.manual_pinned DESC, ec.priority_rank ASC, c.dial ASC`,
    [eventIds],
    'master_event_channels_batch'
  );

  const linksByEvent = new Map<string, NonNullable<MasterSportsEventRecord['linkedChannels']>>();
  for (const lr of linksRes?.rows || []) {
    const eid = String(lr.event_id);
    const list = linksByEvent.get(eid) || [];
    list.push({
      channelId: String(lr.channel_id),
      channelName: String(lr.channel_name || lr.channel_id),
      dial: Number(lr.dial) || 999,
      priorityRank: Number(lr.priority_rank) || 50,
      manualPinned: Boolean(lr.manual_pinned),
      confidence: Number(lr.confidence) || 0.8,
      matchReason: String(lr.match_reason || ''),
    });
    linksByEvent.set(eid, list);
  }

  return eventsRes.rows.map((r) => {
    const id = String(r.id);
    return {
      id,
      externalId: r.external_id ? String(r.external_id) : null,
      canonicalSlug: String(r.canonical_slug),
      dedupeHash: String(r.dedupe_hash),
      sport: String(r.sport || 'football'),
      competition: String(r.competition || ''),
      competitionNormalized: String(r.competition_normalized || r.competition || ''),
      homeTeam: String(r.home_team || ''),
      awayTeam: String(r.away_team || ''),
      title: String(r.title || ''),
      status: String(r.status || 'scheduled'),
      scoreHome: r.score_home !== null ? Number(r.score_home) : null,
      scoreAway: r.score_away !== null ? Number(r.score_away) : null,
      matchMinute: r.match_minute ? String(r.match_minute) : null,
      startTime: Number(r.start_time) || 0,
      endTime: r.end_time !== null ? Number(r.end_time) : null,
      aiEnriched: Boolean(r.ai_enriched),
      metadata: (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<string, unknown>,
      createdAt: Number(r.created_at) || 0,
      updatedAt: Number(r.updated_at) || 0,
      linkedChannels: linksByEvent.get(id) || [],
    };
  });
}

// ============================================================================
// EPG Programs
// ============================================================================

export async function upsertEpgProgramsBatch(
  programs: Array<Omit<MasterEpgProgramRecord, 'updatedAt'>>
): Promise<number> {
  if (!isPostgresReady() || programs.length === 0) return 0;
  const now = Date.now();
  let written = 0;
  for (const p of programs.slice(0, 600)) {
    const ok = await pgExec(
      `INSERT INTO epg_programs (
        id, channel_id, external_id, title, subtitle, description,
        category, icon_url, is_live_sport, start_time, end_time, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12
      )
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        subtitle = EXCLUDED.subtitle,
        description = EXCLUDED.description,
        category = EXCLUDED.category,
        icon_url = EXCLUDED.icon_url,
        is_live_sport = EXCLUDED.is_live_sport,
        start_time = EXCLUDED.start_time,
        end_time = EXCLUDED.end_time,
        updated_at = EXCLUDED.updated_at`,
      [
        p.id.slice(0, 140),
        p.channelId,
        p.externalId ?? null,
        p.title.slice(0, 220),
        p.subtitle ? p.subtitle.slice(0, 220) : null,
        p.description ? p.description.slice(0, 1200) : null,
        p.category ? p.category.slice(0, 64) : null,
        p.iconUrl ? p.iconUrl.slice(0, 500) : null,
        Boolean(p.isLiveSport),
        p.startTime,
        p.endTime,
        now,
      ],
      'master_epg_program_upsert'
    );
    if (ok) written += 1;
  }
  return written;
}

export async function listActiveEpgPrograms(opts?: {
  channelId?: string;
  windowHours?: number;
  limit?: number;
}): Promise<Array<MasterEpgProgramRecord & { channelName?: string; dial?: number }>> {
  const now = Date.now();
  const windowMs = Math.max(1, Math.min(72, opts?.windowHours ?? 24)) * 3_600_000;
  const conds = ['p.end_time >= $1', 'p.start_time <= $2'];
  const params: unknown[] = [now - 30 * 60_000, now + windowMs];
  let idx = 3;
  if (opts?.channelId) {
    conds.push(`p.channel_id = $${idx++}`);
    params.push(opts.channelId);
  }
  const limit = Math.max(1, Math.min(400, opts?.limit ?? 120));
  params.push(limit);

  const res = await pgQuery<Record<string, unknown>>(
    `SELECT p.*, c.name AS channel_name, c.dial
     FROM epg_programs p
     LEFT JOIN channels c ON c.id = p.channel_id
     WHERE ${conds.join(' AND ')}
     ORDER BY p.start_time ASC, COALESCE(c.dial, 999) ASC
     LIMIT $${idx}`,
    params,
    'master_epg_active_list'
  );
  if (!res) return [];
  return res.rows.map((r) => ({
    id: String(r.id),
    channelId: String(r.channel_id),
    externalId: r.external_id ? String(r.external_id) : null,
    title: String(r.title || ''),
    subtitle: r.subtitle ? String(r.subtitle) : null,
    description: r.description ? String(r.description) : null,
    category: r.category ? String(r.category) : null,
    iconUrl: r.icon_url ? String(r.icon_url) : null,
    isLiveSport: Boolean(r.is_live_sport),
    startTime: Number(r.start_time) || 0,
    endTime: Number(r.end_time) || 0,
    updatedAt: Number(r.updated_at) || 0,
    channelName: r.channel_name ? String(r.channel_name) : undefined,
    dial: r.dial !== null ? Number(r.dial) : undefined,
  }));
}

// ============================================================================
// Playback History, User Favorites & Playback Metrics
// ============================================================================

export async function upsertPlaybackHistory(input: {
  uid: string;
  itemId: string;
  mediaType: string;
  movieId?: string | null;
  seriesId?: string | null;
  episodeId?: string | null;
  channelId?: string | null;
  tmdbId?: number | null;
  title: string;
  posterUrl?: string | null;
  backdropUrl?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  resumeTimeSec?: number;
  durationSec?: number;
  deviceKind?: string | null;
  watchedAt?: number;
}): Promise<boolean> {
  const now = Date.now();
  const resume = Math.max(0, Math.round(input.resumeTimeSec ?? 0));
  const duration = Math.max(0, Math.round(input.durationSec ?? 0));
  const progressPct = duration > 0 ? Math.min(100, Number(((resume / duration) * 100).toFixed(2))) : 0;
  return pgExec(
    `INSERT INTO playback_history (
      uid, item_id, media_type, movie_id, series_id, episode_id, channel_id,
      tmdb_id, title, poster_url, backdrop_url, season_number, episode_number,
      resume_time_sec, duration_sec, progress_pct, device_kind, watched_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7,
      $8, $9, $10, $11, $12, $13,
      $14, $15, $16, $17, $18, $19
    )
    ON CONFLICT (uid, item_id) DO UPDATE SET
      media_type = EXCLUDED.media_type,
      movie_id = COALESCE(EXCLUDED.movie_id, playback_history.movie_id),
      series_id = COALESCE(EXCLUDED.series_id, playback_history.series_id),
      episode_id = COALESCE(EXCLUDED.episode_id, playback_history.episode_id),
      channel_id = COALESCE(EXCLUDED.channel_id, playback_history.channel_id),
      tmdb_id = COALESCE(EXCLUDED.tmdb_id, playback_history.tmdb_id),
      title = EXCLUDED.title,
      poster_url = COALESCE(EXCLUDED.poster_url, playback_history.poster_url),
      backdrop_url = COALESCE(EXCLUDED.backdrop_url, playback_history.backdrop_url),
      season_number = COALESCE(EXCLUDED.season_number, playback_history.season_number),
      episode_number = COALESCE(EXCLUDED.episode_number, playback_history.episode_number),
      resume_time_sec = EXCLUDED.resume_time_sec,
      duration_sec = EXCLUDED.duration_sec,
      progress_pct = EXCLUDED.progress_pct,
      device_kind = COALESCE(EXCLUDED.device_kind, playback_history.device_kind),
      watched_at = EXCLUDED.watched_at,
      updated_at = EXCLUDED.updated_at`,
    [
      input.uid.slice(0, 80),
      input.itemId.slice(0, 160),
      input.mediaType.slice(0, 24),
      input.movieId ?? null,
      input.seriesId ?? null,
      input.episodeId ?? null,
      input.channelId ?? null,
      input.tmdbId ?? null,
      input.title.slice(0, 240),
      input.posterUrl ? input.posterUrl.slice(0, 1024) : null,
      input.backdropUrl ? input.backdropUrl.slice(0, 1024) : null,
      input.seasonNumber ?? null,
      input.episodeNumber ?? null,
      resume,
      duration,
      progressPct,
      input.deviceKind ? input.deviceKind.slice(0, 32) : null,
      input.watchedAt ?? now,
      now,
    ],
    'master_playback_history_upsert'
  );
}

export async function upsertUserFavorite(input: {
  uid: string;
  entityType: 'channel' | 'movie' | 'series' | 'sports_event';
  entityId: string;
  title: string;
  posterUrl?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<boolean> {
  return pgExec(
    `INSERT INTO user_favorites (uid, entity_type, entity_id, title, poster_url, metadata, created_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
     ON CONFLICT (uid, entity_type, entity_id) DO UPDATE SET
       title = EXCLUDED.title,
       poster_url = COALESCE(EXCLUDED.poster_url, user_favorites.poster_url),
       metadata = user_favorites.metadata || EXCLUDED.metadata`,
    [
      input.uid.slice(0, 80),
      input.entityType,
      input.entityId.slice(0, 160),
      input.title.slice(0, 220),
      input.posterUrl ? input.posterUrl.slice(0, 1024) : null,
      JSON.stringify(input.metadata || {}),
      Date.now(),
    ],
    'master_user_favorite_upsert'
  );
}

export async function insertPlaybackMetric(input: MasterPlaybackMetricInput): Promise<boolean> {
  const now = input.createdAt ?? Date.now();
  return pgExec(
    `INSERT INTO playback_metrics (
      sample_id, uid, platform, device_profile, vertical,
      entity_type, entity_id, channel_id, source_id, source_url,
      ttff_ms, startup_ms, rebuffer_count, rebuffer_ms, bitrate_kbps,
      resolution, failover_used, failed, error_code, created_at
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9, $10,
      $11, $12, $13, $14, $15,
      $16, $17, $18, $19, $20
    )`,
    [
      input.sampleId.slice(0, 80),
      input.uid ? input.uid.slice(0, 80) : null,
      String(input.platform || 'web').slice(0, 32),
      String(input.deviceProfile || input.platform || 'web').slice(0, 32),
      String(input.vertical || 'tv').slice(0, 32),
      String(input.entityType || 'channel').slice(0, 24),
      input.entityId ? input.entityId.slice(0, 128) : null,
      input.channelId ? input.channelId.slice(0, 96) : null,
      input.sourceId ? input.sourceId.slice(0, 128) : null,
      input.sourceUrl ? input.sourceUrl.slice(0, 1024) : null,
      Math.max(0, Math.round(input.ttffMs ?? input.startupMs ?? 0)),
      Math.max(0, Math.round(input.startupMs ?? 0)),
      Math.max(0, Math.round(input.rebufferCount ?? 0)),
      Math.max(0, Math.round(input.rebufferMs ?? 0)),
      input.bitrateKbps ?? null,
      input.resolution ? input.resolution.slice(0, 32) : null,
      Boolean(input.failoverUsed),
      Boolean(input.failed),
      input.errorCode ? input.errorCode.slice(0, 80) : null,
      now,
    ],
    'master_playback_metric_insert'
  );
}

export async function getPlaybackMetricsSummary(windowHours = 24): Promise<{
  totalSamples: number;
  avgTtffMs: number;
  p95TtffMs: number;
  avgRebufferCount: number;
  failoverRatePct: number;
  errorRatePct: number;
  byPlatform: Array<{
    platform: string;
    samples: number;
    avgTtffMs: number;
    failures: number;
    failovers: number;
  }>;
  recentErrors: Array<{
    id: number;
    platform: string;
    channelId: string | null;
    sourceId: string | null;
    errorCode: string | null;
    startupMs: number;
    createdAt: number;
  }>;
}> {
  const cutoff = Date.now() - Math.max(1, Math.min(168, windowHours)) * 3_600_000;
  const [aggRes, platRes, errRes] = await Promise.all([
    pgQuery<Record<string, unknown>>(
      `SELECT
         COUNT(*)::int AS total_samples,
         COALESCE(AVG(ttff_ms), 0)::float AS avg_ttff,
         COALESCE(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY ttff_ms), 0)::float AS p95_ttff,
         COALESCE(AVG(rebuffer_count), 0)::float AS avg_rebuffers,
         COALESCE(AVG(CASE WHEN failover_used THEN 1.0 ELSE 0.0 END) * 100, 0)::float AS failover_rate,
         COALESCE(AVG(CASE WHEN failed THEN 1.0 ELSE 0.0 END) * 100, 0)::float AS error_rate
       FROM playback_metrics
       WHERE created_at >= $1`,
      [cutoff],
      'master_playback_metrics_agg'
    ),
    pgQuery<Record<string, unknown>>(
      `SELECT
         platform,
         COUNT(*)::int AS samples,
         COALESCE(AVG(ttff_ms), 0)::float AS avg_ttff,
         COUNT(*) FILTER (WHERE failed)::int AS failures,
         COUNT(*) FILTER (WHERE failover_used)::int AS failovers
       FROM playback_metrics
       WHERE created_at >= $1
       GROUP BY platform
       ORDER BY samples DESC`,
      [cutoff],
      'master_playback_metrics_by_platform'
    ),
    pgQuery<Record<string, unknown>>(
      `SELECT id, platform, channel_id, source_id, error_code, startup_ms, created_at
       FROM playback_metrics
       WHERE created_at >= $1 AND (failed = TRUE OR failover_used = TRUE)
       ORDER BY created_at DESC
       LIMIT 30`,
      [cutoff],
      'master_playback_metrics_errors'
    ),
  ]);

  const a = aggRes?.rows[0];
  return {
    totalSamples: Number(a?.total_samples || 0),
    avgTtffMs: Math.round(Number(a?.avg_ttff || 0)),
    p95TtffMs: Math.round(Number(a?.p95_ttff || 0)),
    avgRebufferCount: Number(Number(a?.avg_rebuffers || 0).toFixed(2)),
    failoverRatePct: Number(Number(a?.failover_rate || 0).toFixed(2)),
    errorRatePct: Number(Number(a?.error_rate || 0).toFixed(2)),
    byPlatform: (platRes?.rows || []).map((r) => ({
      platform: String(r.platform),
      samples: Number(r.samples || 0),
      avgTtffMs: Math.round(Number(r.avg_ttff || 0)),
      failures: Number(r.failures || 0),
      failovers: Number(r.failovers || 0),
    })),
    recentErrors: (errRes?.rows || []).map((r) => ({
      id: Number(r.id),
      platform: String(r.platform),
      channelId: r.channel_id ? String(r.channel_id) : null,
      sourceId: r.source_id ? String(r.source_id) : null,
      errorCode: r.error_code ? String(r.error_code) : null,
      startupMs: Number(r.startup_ms || 0),
      createdAt: Number(r.created_at || 0),
    })),
  };
}

export async function getMasterCatalogTableCounts(): Promise<Record<string, number>> {
  const res = await pgQuery<Record<string, unknown>>(
    `SELECT
       (SELECT COUNT(*)::int FROM movies WHERE is_active = TRUE AND merged_into_id IS NULL) AS movies,
       (SELECT COUNT(*)::int FROM series WHERE is_active = TRUE AND merged_into_id IS NULL) AS series,
       (SELECT COUNT(*)::int FROM seasons) AS seasons,
       (SELECT COUNT(*)::int FROM episodes WHERE is_active = TRUE) AS episodes,
       (SELECT COUNT(*)::int FROM channels WHERE enabled = TRUE) AS channels,
       (SELECT COUNT(*)::int FROM stream_sources WHERE is_active = TRUE) AS stream_sources,
       (SELECT COUNT(*)::int FROM stream_health) AS stream_health,
       (SELECT COUNT(*)::int FROM providers WHERE enabled = TRUE) AS providers,
       (SELECT COUNT(*)::int FROM sports_events) AS sports_events,
       (SELECT COUNT(*)::int FROM event_channels) AS event_channels,
       (SELECT COUNT(*)::int FROM epg_programs) AS epg_programs,
       (SELECT COUNT(*)::int FROM playback_history) AS playback_history,
       (SELECT COUNT(*)::int FROM user_favorites) AS user_favorites,
       (SELECT COUNT(*)::int FROM playback_metrics) AS playback_metrics`,
    [],
    'master_catalog_counts'
  );
  const r = res?.rows[0];
  if (!r) return {};
  return {
    movies: Number(r.movies || 0),
    series: Number(r.series || 0),
    seasons: Number(r.seasons || 0),
    episodes: Number(r.episodes || 0),
    channels: Number(r.channels || 0),
    stream_sources: Number(r.stream_sources || 0),
    stream_health: Number(r.stream_health || 0),
    providers: Number(r.providers || 0),
    sports_events: Number(r.sports_events || 0),
    event_channels: Number(r.event_channels || 0),
    epg_programs: Number(r.epg_programs || 0),
    playback_history: Number(r.playback_history || 0),
    user_favorites: Number(r.user_favorites || 0),
    playback_metrics: Number(r.playback_metrics || 0),
  };
}

export async function searchMasterCatalog(q: string, limit = 25): Promise<{
  movies: MasterMovieRecord[];
  series: MasterSeriesRecord[];
  channels: MasterChannelRecord[];
}> {
  const clean = String(q || '').trim();
  if (!clean) return { movies: [], series: [], channels: [] };
  const [moviesRes, seriesRes, channelsRes] = await Promise.all([
    listMasterMovies({ q: clean, limit, skipCount: true }),
    listMasterSeries({ q: clean, limit, skipCount: true }),
    listMasterChannels({ q: clean, limit }),
  ]);
  return {
    movies: moviesRes.items,
    series: seriesRes.items,
    channels: channelsRes,
  };
}

export async function prunePlaybackMetrics(opts?: {
  maxAgeDays?: number;
  sampleIdPrefix?: string;
}): Promise<number> {
  if (opts?.sampleIdPrefix) {
    const safePrefix = String(opts.sampleIdPrefix).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    if (!safePrefix) return 0;
    const res = await pgQuery<{ deleted_count: string }>(
      `WITH doomed AS (
         SELECT id FROM playback_metrics WHERE sample_id LIKE $1 LIMIT 5000
       ), removed AS (
         DELETE FROM playback_metrics WHERE id IN (SELECT id FROM doomed) RETURNING 1
       )
       SELECT COUNT(*)::text AS deleted_count FROM removed`,
      [`${safePrefix}%`],
      'master_playback_metrics_prune_prefix'
    );
    return Number(res?.rows[0]?.deleted_count || 0);
  }
  const days = Math.max(1, Math.min(90, Math.round(opts?.maxAgeDays ?? 30)));
  const cutoffMs = Date.now() - days * 86_400_000;
  const res = await pgQuery<{ deleted_count: string }>(
    `WITH doomed AS (
       SELECT id FROM playback_metrics WHERE created_at < $1 LIMIT 5000
     ), removed AS (
       DELETE FROM playback_metrics WHERE id IN (SELECT id FROM doomed) RETURNING 1
     )
     SELECT COUNT(*)::text AS deleted_count FROM removed`,
    [cutoffMs],
    'master_playback_metrics_prune_age'
  );
  return Number(res?.rows[0]?.deleted_count || 0);
}

