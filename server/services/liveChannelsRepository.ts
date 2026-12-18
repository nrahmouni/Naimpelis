import { isRetiredMovistarLaLigaOctopusSignal } from '../../shared/retiredLiveSignals.ts';
/**
 * @module server/services/liveChannelsRepository
 * @description PostgreSQL 18 + Drizzle repository for live TV channels (TDT, Movistar+, DAZN, sports, international)
 * with idempotent boot auto-seed, manual_override protection for admin edits, zero-latency RAM cache,
 * SSRF validation on external track URLs, and automatic dead-provider track sanitization.
 */

import { asc, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import {
  liveChannelsRegistry,
  type StoredLiveChannelTrackRecord,
} from '../../src/db/schema.ts';
import { getDefaultProviderById } from '../config/defaultProviders.ts';
import { SPANISH_TDT_CHANNELS, type SpanishTdtChannelDef } from '../data/tdtChannels.ts';
import type { TrackRecord } from '../extractors/httpHelpers.ts';
import {
  ensurePostgresSchemaTables,
  getPostgresPool,
  isPostgresReady,
  isUndefinedTableError,
  recordPostgresOperationError,
} from '../db/postgresClient.ts';
import { assertSafeProxyUrl } from '../utils/ssrfGuard.ts';
import { logger } from '../utils/logger.ts';

export const CURRENT_LIVE_CHANNELS_SEED_VERSION = 6;

const VALID_CHANNEL_CATEGORIES = new Set<SpanishTdtChannelDef['category']>([
  'movistar',
  'dazn',
  'uk_sports',
  'china_football',
  'beinsports',
  'bein_arabic',
  'marruecos',
  'documentales',
  'usa_tv',
  'europa_tv',
  'noticias_intl',
  'espn',
  'dsports',
  'tnt_space',
  'generalistas',
  'cine_series',
  'entretenimiento',
  'noticias_deportes',
  'infantil_autonomicas',
  'world_cricket',
  'elahmad_mena',
  'adrar_europa',
  'famelack_movies',
  'kids_world',
]);

const VALID_SOURCE_HUBS = new Set<NonNullable<SpanishTdtChannelDef['sourceHub']>>([
  'tdt',
  'famelack',
  'elahmad',
  'freetv',
  'iptvorg',
  'sportzfy',
]);

export interface LiveChannelAdminRecord extends SpanishTdtChannelDef {
  enabled: boolean;
  manualOverride: boolean;
  seedVersion: number;
  createdAt: number;
  updatedAt: number;
}

export interface UpsertLiveChannelInput {
  id: string;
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
  enabled?: boolean;
  tracks: Array<{
    id: string;
    label: string;
    lang?: string;
    quality?: string;
    sourceUrl: string;
    resolverType?: string;
    referer?: string;
  }>;
}

type RegistryChangeListener = () => void;

const changeListeners = new Set<RegistryChangeListener>();
let seedPromise: Promise<SpanishTdtChannelDef[]> | null = null;

function isTrackProviderActive(sourceUrl: string): boolean {
  const match = String(sourceUrl || '').trim().match(/^\/api\/providers\/(?:live|stream)\/([^/]+)\//i);
  if (!match?.[1]) return true;
  const providerId = decodeURIComponent(match[1]).toLowerCase();
  const cfg = getDefaultProviderById(providerId);
  return Boolean(cfg && cfg.enabled !== false);
}

function sanitizeChannelTracks(
  tracks: ReadonlyArray<TrackRecord | StoredLiveChannelTrackRecord>,
  channelId?: string
): TrackRecord[] {
  const seen = new Set<string>();
  const clean: TrackRecord[] = [];
  for (const tr of tracks) {
    const sourceUrl = String(tr.sourceUrl || '').trim();
    if (!sourceUrl) continue;
    if (isRetiredMovistarLaLigaOctopusSignal(tr, channelId)) continue;
    if (
      channelId === 'mplus-laliga' &&
      (tr.id === 'mlaliga-sharkpro' ||
        /\/api\/providers\/live\/shark-pro\/729724(?:\.m3u8)?$/i.test(sourceUrl) ||
        /Señal Principal M\+\s*LaLiga\s*FHD\s*·\s*Belix/i.test(String(tr.label || '')))
    ) {
      continue;
    }
    if (
      channelId === 'dazn-laliga' &&
      (tr.id === 'daznll-sharkpro' ||
        /\/api\/providers\/live\/shark-pro\/729724(?:\.m3u8)?$/i.test(sourceUrl) ||
        /Señal 3 LaLiga Directo FHD\s*·\s*Shark Pro/i.test(String(tr.label || '')))
    ) {
      continue;
    }
    if (
      channelId === 'tdt-lasexta' &&
      /\/api\/providers\/live\/vod-4k\/397604(?:\.m3u8)?$/i.test(sourceUrl)
    ) {
      continue;
    }
    if (!isTrackProviderActive(sourceUrl)) continue;
    if (seen.has(sourceUrl)) continue;
    seen.add(sourceUrl);
    const rawLang = String(tr.lang || 'ES').trim().toUpperCase();
    const lang: TrackRecord['lang'] =
      rawLang === 'EN' || rawLang === 'FR' || rawLang === 'AR' || rawLang === 'CAT' || rawLang === 'MULTI'
        ? rawLang
        : 'ES';
    const rawResolver = String(tr.resolverType || 'tdt_hls').trim();
    const resolverType: TrackRecord['resolverType'] =
      rawResolver === 'direct_hls' ||
      rawResolver === 'direct_mp4' ||
      rawResolver === 'sports_channel' ||
      rawResolver === 'web_embed' ||
      rawResolver === 'embed_sniff' ||
      rawResolver === 'mediaset_live' ||
      rawResolver === 'elahmad_live' ||
      rawResolver === 'youtube'
        ? rawResolver
        : 'tdt_hls';
    clean.push({
      id: String(tr.id || `tr-${clean.length + 1}`).trim(),
      label: String(tr.label || 'HD').trim(),
      lang,
      quality: String(tr.quality || '1080p').trim(),
      sourceUrl,
      resolverType,
      ...(tr.referer ? { referer: String(tr.referer).trim() } : {}),
    });
  }
  if (channelId === 'mplus-laliga' && clean.length > 1) {
    const primaryIdx = clean.findIndex(
      (tr) =>
        /\/api\/providers\/live\/vod-4k\/397519(?:\.m3u8)?$/i.test(tr.sourceUrl) ||
        tr.id === 'mlaliga-vod4k' ||
        /M\+\s*LaLiga\s*FHD\s*·\s*VOD\s*4K/i.test(tr.label)
    );
    if (primaryIdx > 0) {
      const [primary] = clean.splice(primaryIdx, 1);
      clean.unshift(primary);
    }
  }
  return clean;
}

function normalizeCategory(raw: string | undefined | null): SpanishTdtChannelDef['category'] {
  const val = String(raw || '').trim() as SpanishTdtChannelDef['category'];
  return VALID_CHANNEL_CATEGORIES.has(val) ? val : 'generalistas';
}

function normalizeSourceHub(raw: string | undefined | null): SpanishTdtChannelDef['sourceHub'] | undefined {
  const val = String(raw || '').trim() as NonNullable<SpanishTdtChannelDef['sourceHub']>;
  return VALID_SOURCE_HUBS.has(val) ? val : undefined;
}

function buildSanitizedSeedChannels(): SpanishTdtChannelDef[] {
  const out: SpanishTdtChannelDef[] = [];
  const seenIds = new Set<string>();
  for (const ch of SPANISH_TDT_CHANNELS) {
    if (!ch?.id || seenIds.has(ch.id)) continue;
    seenIds.add(ch.id);
    const activeTracks = sanitizeChannelTracks(ch.channels || [], ch.id);
    out.push({
      ...ch,
      channels: activeTracks.length > 0 ? activeTracks : ch.channels || [],
    });
  }
  return out;
}

let cachedChannels: SpanishTdtChannelDef[] = buildSanitizedSeedChannels();
let cachedChannelsById = new Map<string, SpanishTdtChannelDef>(
  cachedChannels.map((ch) => [ch.id, ch])
);
let cachedAdminRecords: LiveChannelAdminRecord[] = cachedChannels.map((ch) => ({
  ...ch,
  enabled: true,
  manualOverride: false,
  seedVersion: CURRENT_LIVE_CHANNELS_SEED_VERSION,
  createdAt: Date.now(),
  updatedAt: Date.now(),
}));

function notifyRegistryChanged(): void {
  for (const listener of Array.from(changeListeners)) {
    try {
      listener();
    } catch {
      // isolate listener errors
    }
  }
}

function updateInMemoryCache(records: LiveChannelAdminRecord[]): void {
  cachedAdminRecords = records;
  const active: SpanishTdtChannelDef[] = [];
  const byId = new Map<string, SpanishTdtChannelDef>();
  for (const rec of records) {
    if (!rec.enabled) continue;
    const activeTracks = sanitizeChannelTracks(rec.channels, rec.id);
    const def: SpanishTdtChannelDef = {
      id: rec.id,
      dial: rec.dial,
      name: rec.name,
      shortMark: rec.shortMark,
      brandTone: rec.brandTone,
      network: rec.network,
      category: rec.category,
      quality: rec.quality,
      description: rec.description,
      ...(rec.logoUrl ? { logoUrl: rec.logoUrl } : {}),
      ...(rec.countryCode ? { countryCode: rec.countryCode } : {}),
      ...(rec.sourceHub ? { sourceHub: rec.sourceHub } : {}),
      channels: activeTracks.length > 0 ? activeTracks : rec.channels,
    };
    active.push(def);
    byId.set(def.id, def);
  }
  cachedChannels = active;
  cachedChannelsById = byId;
  notifyRegistryChanged();
}

function rowToAdminRecord(row: typeof liveChannelsRegistry.$inferSelect): LiveChannelAdminRecord {
  const tracks = sanitizeChannelTracks(Array.isArray(row.tracks) ? row.tracks : [], row.id);
  return {
    id: row.id,
    dial: Number.isFinite(row.dial) ? row.dial : 999,
    name: row.name,
    shortMark: row.shortMark || 'TV',
    brandTone: row.brandTone || '#8B5CF6',
    network: row.network || 'RiffanTV',
    category: normalizeCategory(row.category),
    quality: row.quality || '1080p HD',
    description: row.description || '',
    ...(row.logoUrl ? { logoUrl: row.logoUrl } : {}),
    ...(row.countryCode ? { countryCode: row.countryCode } : {}),
    ...(normalizeSourceHub(row.sourceHub) ? { sourceHub: normalizeSourceHub(row.sourceHub) } : {}),
    channels: tracks,
    enabled: row.enabled !== false,
    manualOverride: Boolean(row.manualOverride),
    seedVersion: Number(row.seedVersion || 1),
    createdAt: Number(row.createdAt || Date.now()),
    updatedAt: Number(row.updatedAt || Date.now()),
  };
}

function getDrizzleDb() {
  const pool = getPostgresPool();
  if (!pool) return null;
  return drizzle(pool);
}

async function validateTrackUrl(rawUrl: string): Promise<string> {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Track sourceUrl cannot be empty.');
  }
  if (trimmed.startsWith('/api/')) {
    if (/[\s\r\n<>]/.test(trimmed)) {
      throw new Error(`Invalid internal track path: ${trimmed}`);
    }
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    await assertSafeProxyUrl(trimmed);
    return trimmed;
  }
  throw new Error(`Unsupported track URL protocol: ${trimmed}`);
}

export function onLiveChannelsRegistryChanged(listener: RegistryChangeListener): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

export function getLiveChannelsFromRegistry(): SpanishTdtChannelDef[] {
  return cachedChannels;
}

export function getLiveChannelByIdFromRegistry(id: string): SpanishTdtChannelDef | undefined {
  return cachedChannelsById.get(id);
}

export async function ensureSeededLiveChannels(): Promise<SpanishTdtChannelDef[]> {
  if (seedPromise) return seedPromise;

  const task = (async (): Promise<SpanishTdtChannelDef[]> => {
    const seedChannels = buildSanitizedSeedChannels();
    if (!isPostgresReady()) {
      return cachedChannels;
    }

    const db = getDrizzleDb();
    if (!db) return cachedChannels;

    const runSync = async (): Promise<LiveChannelAdminRecord[]> => {
      const existingRows = await db
        .select()
        .from(liveChannelsRegistry)
        .orderBy(asc(liveChannelsRegistry.dial), asc(liveChannelsRegistry.id));

      const existingById = new Map(existingRows.map((row) => [row.id, row]));
      const now = Date.now();
      let insertedCount = 0;
      let updatedCount = 0;

      for (const ch of seedChannels) {
        const existing = existingById.get(ch.id);
        const serializedTracks: StoredLiveChannelTrackRecord[] = ch.channels.map((tr) => ({
          id: tr.id,
          label: tr.label,
          lang: tr.lang || 'ES',
          quality: tr.quality || '1080p',
          sourceUrl: tr.sourceUrl,
          resolverType: tr.resolverType || 'tdt_hls',
          ...(tr.referer ? { referer: tr.referer } : {}),
        }));

        if (!existing) {
          await db
            .insert(liveChannelsRegistry)
            .values({
              id: ch.id,
              dial: ch.dial,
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
              tracks: serializedTracks,
              enabled: true,
              manualOverride: false,
              seedVersion: CURRENT_LIVE_CHANNELS_SEED_VERSION,
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoNothing();
          insertedCount += 1;
        } else if (
          !existing.manualOverride &&
          Number(existing.seedVersion || 0) < CURRENT_LIVE_CHANNELS_SEED_VERSION
        ) {
          await db
            .update(liveChannelsRegistry)
            .set({
              dial: ch.dial,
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
              tracks: serializedTracks,
              seedVersion: CURRENT_LIVE_CHANNELS_SEED_VERSION,
              updatedAt: now,
            })
            .where(eq(liveChannelsRegistry.id, ch.id));
          updatedCount += 1;
        }
      }

      const freshRows = await db
        .select()
        .from(liveChannelsRegistry)
        .orderBy(asc(liveChannelsRegistry.dial), asc(liveChannelsRegistry.id));

      if (insertedCount > 0 || updatedCount > 0) {
        logger.info(
          { insertedCount, updatedCount, total: freshRows.length },
          'live_channels_registry_synced_to_postgres'
        );
      }

      return freshRows.map(rowToAdminRecord);
    };

    try {
      const records = await runSync();
      updateInMemoryCache(records);
      return cachedChannels;
    } catch (err) {
      if (isUndefinedTableError(err)) {
        const repaired = await ensurePostgresSchemaTables();
        if (repaired) {
          try {
            const records = await runSync();
            updateInMemoryCache(records);
            return cachedChannels;
          } catch (retryErr) {
            recordPostgresOperationError('live_channels_seed_retry', retryErr);
          }
        }
      } else {
        recordPostgresOperationError('live_channels_seed', err);
      }
      logger.warn({ err }, 'live_channels_registry_seed_fallback_to_memory');
      return cachedChannels;
    }
  })();

  seedPromise = task.finally(() => {
    seedPromise = null;
  });

  return seedPromise;
}

export async function listLiveChannelsForAdmin(): Promise<LiveChannelAdminRecord[]> {
  if (isPostgresReady()) {
    const db = getDrizzleDb();
    if (db) {
      try {
        const rows = await db
          .select()
          .from(liveChannelsRegistry)
          .orderBy(asc(liveChannelsRegistry.dial), asc(liveChannelsRegistry.id));
        const mapped = rows.map(rowToAdminRecord);
        if (mapped.length > 0) {
          updateInMemoryCache(mapped);
          return mapped;
        }
      } catch (err) {
        if (isUndefinedTableError(err)) {
          await ensurePostgresSchemaTables();
        } else {
          recordPostgresOperationError('live_channels_list', err);
        }
      }
    }
  }
  return cachedAdminRecords;
}

export async function upsertLiveChannelInRegistry(
  input: UpsertLiveChannelInput
): Promise<LiveChannelAdminRecord> {
  const cleanId = String(input.id || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-');
  if (!cleanId || cleanId.length < 2 || cleanId.length > 96) {
    throw new Error('Channel ID must be 2-96 alphanumeric/dash characters.');
  }
  const cleanName = String(input.name || '').trim();
  if (!cleanName || cleanName.length > 140) {
    throw new Error('Channel name is required (max 140 chars).');
  }
  if (!Array.isArray(input.tracks) || input.tracks.length === 0) {
    throw new Error('At least one stream track is required.');
  }

  const validatedTracks: StoredLiveChannelTrackRecord[] = [];
  for (let i = 0; i < input.tracks.length; i += 1) {
    const tr = input.tracks[i];
    const safeUrl = await validateTrackUrl(tr.sourceUrl);
    if (tr.referer) {
      await assertSafeProxyUrl(tr.referer);
    }
    validatedTracks.push({
      id: String(tr.id || `${cleanId}-tr-${i + 1}`).trim().slice(0, 96),
      label: String(tr.label || `${cleanName} HD`).trim().slice(0, 120),
      lang: String(tr.lang || 'ES').trim().toUpperCase().slice(0, 10),
      quality: String(tr.quality || '1080p').trim().slice(0, 24),
      sourceUrl: safeUrl,
      resolverType: String(tr.resolverType || 'tdt_hls').trim().slice(0, 32),
      ...(tr.referer ? { referer: tr.referer.trim() } : {}),
    });
  }

  const sanitizedTracks = sanitizeChannelTracks(validatedTracks);
  if (sanitizedTracks.length === 0) {
    throw new Error('All provided tracks point to disabled or unregistered providers.');
  }

  const now = Date.now();
  const category = normalizeCategory(input.category);
  const sourceHub = normalizeSourceHub(input.sourceHub);
  const dial = Number.isFinite(input.dial) ? Math.max(1, Math.min(9999, Math.round(Number(input.dial)))) : 999;
  const shortMark = String(input.shortMark || cleanName.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'TV');
  const brandTone = /^#[0-9A-Fa-f]{6}$/.test(String(input.brandTone || '')) ? String(input.brandTone) : '#8B5CF6';
  const network = String(input.network || 'RiffanTV').trim().slice(0, 80);
  const quality = String(input.quality || '1080p HD').trim().slice(0, 32);
  const description = String(input.description || '').trim().slice(0, 360);
  const logoUrl = input.logoUrl ? String(input.logoUrl).trim().slice(0, 500) : null;
  if (logoUrl && /^https?:\/\//i.test(logoUrl)) {
    await assertSafeProxyUrl(logoUrl);
  }
  const countryCode = input.countryCode ? String(input.countryCode).trim().toUpperCase().slice(0, 8) : null;
  const enabled = input.enabled !== false;

  const record: LiveChannelAdminRecord = {
    id: cleanId,
    dial,
    name: cleanName,
    shortMark,
    brandTone,
    network,
    category,
    quality,
    description,
    ...(logoUrl ? { logoUrl } : {}),
    ...(countryCode ? { countryCode } : {}),
    ...(sourceHub ? { sourceHub } : {}),
    channels: sanitizedTracks,
    enabled,
    manualOverride: true,
    seedVersion: CURRENT_LIVE_CHANNELS_SEED_VERSION,
    createdAt: now,
    updatedAt: now,
  };

  if (isPostgresReady()) {
    const db = getDrizzleDb();
    if (db) {
      const writeRow = async () => {
        await db
          .insert(liveChannelsRegistry)
          .values({
            id: cleanId,
            dial,
            name: cleanName,
            shortMark,
            brandTone,
            network,
            category,
            quality,
            description,
            logoUrl,
            countryCode,
            sourceHub: sourceHub ?? null,
            tracks: validatedTracks,
            enabled,
            manualOverride: true,
            seedVersion: CURRENT_LIVE_CHANNELS_SEED_VERSION,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: liveChannelsRegistry.id,
            set: {
              dial,
              name: cleanName,
              shortMark,
              brandTone,
              network,
              category,
              quality,
              description,
              logoUrl,
              countryCode,
              sourceHub: sourceHub ?? null,
              tracks: validatedTracks,
              enabled,
              manualOverride: true,
              updatedAt: now,
            },
          });
      };

      try {
        await writeRow();
      } catch (err) {
        if (isUndefinedTableError(err)) {
          await ensurePostgresSchemaTables();
          await writeRow();
        } else {
          recordPostgresOperationError('live_channels_upsert', err);
          throw err;
        }
      }
    }
  }

  const nextRecords = [...cachedAdminRecords.filter((r) => r.id !== cleanId), record].sort(
    (a, b) => a.dial - b.dial || a.id.localeCompare(b.id)
  );
  updateInMemoryCache(nextRecords);
  return record;
}

export async function deleteLiveChannelInRegistry(
  id: string
): Promise<{ deleted: boolean; id: string }> {
  const cleanId = String(id || '').trim().toLowerCase();
  if (!cleanId) {
    return { deleted: false, id: '' };
  }

  const existed = cachedAdminRecords.some((r) => r.id === cleanId);

  if (isPostgresReady()) {
    const db = getDrizzleDb();
    if (db) {
      try {
        await db
          .update(liveChannelsRegistry)
          .set({
            enabled: false,
            manualOverride: true,
            updatedAt: Date.now(),
          })
          .where(eq(liveChannelsRegistry.id, cleanId));
      } catch (err) {
        recordPostgresOperationError('live_channels_delete', err);
        throw err;
      }
    }
  }

  const nextRecords = cachedAdminRecords.map((rec) =>
    rec.id === cleanId
      ? { ...rec, enabled: false, manualOverride: true, updatedAt: Date.now() }
      : rec
  );
  updateInMemoryCache(nextRecords);
  return { deleted: existed, id: cleanId };
}
