import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type express from 'express';
import { Readable } from 'node:stream';
import {
  buildXtreamPlayerApiUrl,
  DEFAULT_PROVIDERS,
  getDefaultProviderById,
  type DefaultProviderConfig,
  type XtreamAccountCredential,
} from '../../../src/config/defaultProviders.ts';
import type {
  ProviderCatalogData,
  ProviderCategoryItem,
  ProviderLiveItem,
  ProviderMovieItem,
  ProviderSeriesEpisodeItem,
  ProviderSeriesInfoResult,
  ProviderSeriesItem,
  ProviderStreamAlternative,
} from '../../../src/types/providers.ts';
import type { SpanishTdtChannel, TdtCategory } from '../../../src/typesMediaAndSports.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { curlGetBufferWithStatus, curlGetText } from '../../extractors/httpHelpers.ts';
import {
  ensureLiveDvbCleanHlsSession,
  getActiveDvbSessionPath,
  readLiveDvbPlaylistForIptv,
} from '../../routes/proxies/dvbTranscoder.ts';
import {
  probeDvbStreamFromBuffer,
  probedStreamCache,
} from '../../routes/proxies/dvbCodecProbe.ts';
import {
  applyProxyCorsHeaders,
  FFMPEG_BIN,
  FFPROBE_BIN,
  getOrCreateRequestId,
} from '../../routes/proxies/proxyUtils.ts';
import { channelHealthMonitor } from '../channelHealthMonitor.ts';
import {
  buildAccountMetaKey,
  chooseLiveStreamProtocol,
  decideVodPlaybackStrategy,
  getProviderReliabilityScore,
  matchPrioritySpanishChannelKey,
  rankProviderAccounts,
  scorePriorityLiveTrack,
  type AccountRuntimeMeta,
  type ProbedVodCodec,
} from './xtreamSignalSelector.ts';

import type { TrackRecord } from '../../extractors/httpHelpers.ts';

const execFileAsync = promisify(execFile);
const XTREAM_DISK_CACHE_DIR = '/tmp/riffan-xtream-cache';
const XTREAM_DISK_CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const ACCOUNT_COOLDOWN_MS = 15 * 60 * 1000;
const SERVER_SYNC_TTL_MS = 20 * 60 * 1000;
const XTREAM_PROBE_TIMEOUT_MS = 2_400;
const XTREAM_BULK_TIMEOUT_MS = 18_000;
const XTREAM_ACTION_TIMEOUT_MS = 10_000;
const EPHEMERAL_ARTWORK_FALLBACK = crypto.randomBytes(32).toString('hex');
const ARTWORK_SEAL_KEY = crypto
  .createHash('sha256')
  .update(process.env.PROVIDER_ARTWORK_SECRET || EPHEMERAL_ARTWORK_FALLBACK)
  .digest();

const activeAccountIndexMap = new Map<string, number>();
const accountMetaMap = new Map<string, AccountRuntimeMeta>();
const providerCooldownMap = new Map<string, number>();
const serverCatalogCache = new Map<string, { data: ProviderCatalogData; expiresAt: number }>();
const inFlightSyncMap = new Map<string, Promise<ProviderCatalogData>>();
const seriesInfoCache = new LruTtlCache<string, ProviderSeriesInfoResult>(300, 15 * 60 * 1000);
const vodCodecProbeCache = new LruTtlCache<string, ProbedVodCodec>(600, 60 * 60 * 1000);
const probeAliveCache = new LruTtlCache<string, boolean>(800, 45_000);
const brokenLiveStreamCache = new LruTtlCache<string, boolean>(400, 5 * 60 * 1000);
const DEAD_XTREAM_STREAM_IDS = new Set<string>([
  'ultra-vip:646806',
  'ultra-vip:646563',
  'ultra-vip:720498',
  'ultra-vip:720496',
]);
export interface LiveHealthProbeResult {
  ok: boolean;
  latencyMs: number;
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
  qualityScore?: number;
  macroblockErrors?: number;
  mseIncompatible?: boolean;
  videoCodec?: string;
  audioCodec?: string;
  reason?: string;
}
const liveHealthProbeCache = new LruTtlCache<string, LiveHealthProbeResult>(400, 90_000);
const EXCLUDED_NON_ASIAN_NOW_RE =
  /\b(?:uk|gb|ie)\s*[:|]\s*now\s*tv\b|\bsky\s*(?:cinema|sports)\b|\bnow\s*(?:cinema|entertainment|kids|atlantic|comedy|documentaries|greats|sci-fi|action|thriller|romance)\b/i;

let activeSyncCount = 0;
const syncWaitQueue: Array<() => void> = [];
const MAX_CONCURRENT_PROVIDER_SYNCS = 6;

async function withProviderSyncSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeSyncCount >= MAX_CONCURRENT_PROVIDER_SYNCS) {
    await new Promise<void>((resolve) => syncWaitQueue.push(resolve));
  }
  activeSyncCount += 1;
  try {
    return await fn();
  } finally {
    activeSyncCount = Math.max(0, activeSyncCount - 1);
    const next = syncWaitQueue.shift();
    if (next) next();
  }
}

async function runWithConcurrencyLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      try {
        results[idx] = { status: 'fulfilled', value: await worker(items[idx]) };
      } catch (reason) {
        results[idx] = { status: 'rejected', reason };
      }
    }
  });
  await Promise.all(workers);
  return results;
}

interface OpaqueProxyEntry {
  rawUrl: string;
  referer: string;
  ts: number;
}

const opaqueSubPlaylistCache = new LruTtlCache<string, OpaqueProxyEntry>(2500, 15 * 60 * 1000);
const opaqueSegmentCache = new LruTtlCache<string, OpaqueProxyEntry>(8000, 8 * 60 * 1000);
const liveManifestResponseCache = new LruTtlCache<string, string>(400, 5_500);
const inFlightLiveManifestMap = new Map<string, Promise<string | null>>();
const providerLiveProtoPreference = new Map<string, 'm3u8' | 'ts'>();
const prefetchedProviderSegmentCache = new LruTtlCache<
  string,
  { status: number; contentType: string; buffer: Buffer }
>(36, 6_000);
const inFlightProviderSegmentPrefetch = new Set<string>();

const KNOWN_PROVIDER_HOSTNAMES = new Set(
  DEFAULT_PROVIDERS.map((p) => {
    try {
      return new URL(p.baseUrl).hostname.toLowerCase();
    } catch {
      return '';
    }
  }).filter(Boolean)
);

function createOpaqueToken(rawUrl: string): string {
  return crypto.createHash('sha1').update(rawUrl).digest('hex').slice(0, 20);
}

export function encryptOpaqueArtworkToken(rawUrl: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ARTWORK_SEAL_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(rawUrl, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

export function decryptOpaqueArtworkToken(token: string): string | null {
  try {
    const raw = Buffer.from(String(token || '').trim(), 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', ARTWORK_SEAL_KEY, iv);
    decipher.setAuthTag(tag);
    const decoded = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = new URL(decoded);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function sanitizeProviderArtworkUrl(rawValue: unknown): string {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    if (parsed.username || parsed.password) return '';
    const hostname = parsed.hostname.toLowerCase();
    if (parsed.protocol === 'https:' && !KNOWN_PROVIDER_HOSTNAMES.has(hostname)) {
      return parsed.href;
    }
    return `/api/providers/artwork?k=${encodeURIComponent(encryptOpaqueArtworkToken(parsed.href))}`;
  } catch {
    return '';
  }
}

function markAccountCooldown(providerId: string, account: XtreamAccountCredential, durationMs = ACCOUNT_COOLDOWN_MS): void {
  const key = buildAccountMetaKey(providerId, account);
  const prev = accountMetaMap.get(key) || {};
  accountMetaMap.set(key, {
    ...prev,
    cooldownUntil: Date.now() + durationMs,
    failCount: (prev.failCount || 0) + 1,
  });
}

function recordAccountSuccessMeta(
  providerId: string,
  account: XtreamAccountCredential,
  userInfo?: { active_cons?: unknown; max_connections?: unknown }
): void {
  const key = buildAccountMetaKey(providerId, account);
  const prev = accountMetaMap.get(key) || {};
  const activeCons = userInfo?.active_cons !== undefined ? Number(userInfo.active_cons) : prev.activeCons;
  const maxConnections =
    userInfo?.max_connections !== undefined ? Number(userInfo.max_connections) : prev.maxConnections;
  accountMetaMap.set(key, {
    activeCons: Number.isFinite(activeCons) ? activeCons : prev.activeCons,
    maxConnections: Number.isFinite(maxConnections) && (maxConnections as number) > 0 ? maxConnections : prev.maxConnections,
    cooldownUntil: 0,
    lastSuccessAt: Date.now(),
    failCount: 0,
  });
}

export function getRotatedAccountOrder(provider: DefaultProviderConfig): Array<{
  account: XtreamAccountCredential;
  index: number;
}> {
  const preferred = activeAccountIndexMap.get(provider.id) ?? 0;
  return rankProviderAccounts(provider.id, provider.accounts, accountMetaMap, preferred).map(
    ({ account, index }) => ({ account, index })
  );
}

export function clearProviderRuntimeStateForTest(): void {
  activeAccountIndexMap.clear();
  accountMetaMap.clear();
  providerCooldownMap.clear();
  serverCatalogCache.clear();
  inFlightSyncMap.clear();
  seriesInfoCache.clear();
  vodCodecProbeCache.clear();
  opaqueSubPlaylistCache.clear();
  opaqueSegmentCache.clear();
}

export function hydrateWarmProviderCachesFromDiskSync(): number {
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return 0;
  let hydrated = 0;
  try {
    if (!fs.existsSync(XTREAM_DISK_CACHE_DIR)) return 0;
    const validProviderIds = new Set(DEFAULT_PROVIDERS.map((p) => p.id));
    for (const fileName of fs.readdirSync(XTREAM_DISK_CACHE_DIR)) {
      if (!fileName.endsWith('.json')) continue;
      const diskId = fileName.slice(0, -5);
      if (!validProviderIds.has(diskId)) {
        try {
          fs.unlinkSync(path.join(XTREAM_DISK_CACHE_DIR, fileName));
        } catch {
          // ignore cleanup failure
        }
      }
    }
    const now = Date.now();
    for (const provider of DEFAULT_PROVIDERS) {
      const filePath = path.join(XTREAM_DISK_CACHE_DIR, `${provider.id}.json`);
      if (!fs.existsSync(filePath)) continue;
      try {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as ProviderCatalogData;
        if (
          !raw ||
          raw.providerId !== provider.id ||
          raw.status !== 'ready' ||
          now - Number(raw.syncedAt || 0) > XTREAM_DISK_CACHE_MAX_AGE_MS
        ) {
          continue;
        }
        serverCatalogCache.set(provider.id, {
          data: raw,
          expiresAt: Math.min(now + SERVER_SYNC_TTL_MS, Number(raw.syncedAt || now) + SERVER_SYNC_TTL_MS),
        });
        hydrated += 1;
      } catch {
        // ignore corrupt cache file
      }
    }
  } catch {
    // ignore fs errors
  }
  return hydrated;
}

function persistWarmProviderCatalogToDisk(catalog: ProviderCatalogData): void {
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return;
  if (catalog.status !== 'ready') return;
  void (async () => {
    try {
      await fs.promises.mkdir(XTREAM_DISK_CACHE_DIR, { recursive: true });
      const targetPath = path.join(XTREAM_DISK_CACHE_DIR, `${catalog.providerId}.json`);
      const tmpPath = `${targetPath}.${process.pid}.tmp`;
      await fs.promises.writeFile(tmpPath, JSON.stringify(catalog), 'utf8');
      await fs.promises.rename(tmpPath, targetPath);
    } catch {
      // non-fatal disk persistence
    }
  })();
}

function isAccountRejectedPayload(data: unknown): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const rec = data as { user_info?: { auth?: unknown; status?: unknown } };
  if (!rec.user_info) return false;
  if (Number(rec.user_info.auth) === 0) return true;
  const status = String(rec.user_info.status || '').trim().toLowerCase();
  return status === 'expired' || status === 'disabled' || status === 'banned';
}

export async function fetchXtreamJsonAction(
  baseUrl: string,
  account: XtreamAccountCredential,
  action?: string,
  extraParams?: Record<string, string | number>,
  timeoutMs = XTREAM_ACTION_TIMEOUT_MS
): Promise<{ ok: true; data: unknown } | { ok: false; accountRejected: boolean }> {
  const targetUrl = buildXtreamPlayerApiUrl(baseUrl, account, action, extraParams);
  await assertSafeProxyUrl(targetUrl);

  const headers: Record<string, string> = {
    'User-Agent': 'IPTVSmartersPlayer',
    Accept: 'application/json, text/plain, */*',
    'Accept-Encoding': 'gzip, deflate, br',
  };

  let abortedOnTimeout = false;
  try {
    const res = await streamingFetch(targetUrl, { headers, timeoutMs });
    if (
      res.status === 401 ||
      res.status === 403 ||
      res.status === 404 ||
      res.status === 407 ||
      res.status === 429
    ) {
      void res.body?.cancel().catch(() => {});
      return { ok: false, accountRejected: true };
    }
    if (res.ok) {
      const rawText = await res.text();
      if (rawText && !/^\s*<!doctype|^\s*<html/i.test(rawText)) {
        const parsed = JSON.parse(rawText) as unknown;
        if (isAccountRejectedPayload(parsed)) {
          return { ok: false, accountRejected: true };
        }
        return { ok: true, data: parsed };
      }
    }
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'AbortError' || name === 'TimeoutError') {
      abortedOnTimeout = true;
    }
  }

  if (abortedOnTimeout && timeoutMs <= 4_000) {
    return { ok: false, accountRejected: false };
  }

  try {
    const curlSec = Math.min(18, Math.max(2, Math.ceil(timeoutMs / 1000)));
    const fb = await curlGetText(targetUrl, headers, curlSec, false, true);
    if (fb.text && !/^\s*<!doctype|^\s*<html/i.test(fb.text)) {
      const parsed = JSON.parse(fb.text) as unknown;
      if (isAccountRejectedPayload(parsed)) {
        return { ok: false, accountRejected: true };
      }
      return { ok: true, data: parsed };
    }
  } catch {
    // ignore parse failure
  }

  return { ok: false, accountRejected: false };
}

function normalizeCategories(raw: unknown): ProviderCategoryItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ProviderCategoryItem[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const id = String(r.category_id ?? '').trim();
    const name = String(r.category_name ?? '').trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name });
  }
  return out;
}

function buildCategoryLookup(categories: ProviderCategoryItem[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const cat of categories) {
    map.set(cat.id, cat.name);
  }
  return map;
}

function sanitizeExt(raw: unknown, fallback = 'mp4'): string {
  const cleaned = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (cleaned === 'mp4' || cleaned === 'mkv' || cleaned === 'avi' || cleaned === 'webm' || cleaned === 'm3u8' || cleaned === 'ts') {
    return cleaned;
  }
  return fallback;
}

function normalizeLiveStreams(
  provider: DefaultProviderConfig,
  raw: unknown,
  catMap: Map<string, string>
): ProviderLiveItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ProviderLiveItem[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const streamId = String(r.stream_id ?? r.id ?? '').trim();
    const name = String(r.name ?? '').trim();
    if (!streamId || !name) continue;
    const categoryId = String(r.category_id ?? '').trim();
    const categoryName = catMap.get(categoryId) || 'TV en Vivo';
    const langTag = inferProviderTrackLang(categoryName, name);
    const qualityMeta = inferProviderQualityMeta(name, categoryName);
    out.push({
      id: `${provider.id}-live-${streamId}`,
      streamId,
      providerId: provider.id,
      providerName: provider.name,
      name,
      categoryId,
      categoryName,
      logo: sanitizeProviderArtworkUrl(r.stream_icon),
      playbackUrl: `/api/providers/live/${encodeURIComponent(provider.id)}/${encodeURIComponent(streamId)}.m3u8`,
      langTag,
      qualityTag: qualityMeta.qualityLabel,
      qualityScore: qualityMeta.score,
    });
  }
  return out;
}

function extractYearFromRecord(r: Record<string, unknown>): string {
  const candidate = String(r.releaseDate ?? r.releasedate ?? r.year ?? r.added ?? '').trim();
  const m = candidate.match(/\b(19\d{2}|20\d{2})\b/);
  return m ? m[1] : '';
}

function normalizeVodStreams(
  provider: DefaultProviderConfig,
  raw: unknown,
  catMap: Map<string, string>
): ProviderMovieItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ProviderMovieItem[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const streamId = String(r.stream_id ?? r.id ?? '').trim();
    const name = String(r.name ?? r.title ?? '').trim();
    if (!streamId || !name) continue;
    const categoryId = String(r.category_id ?? '').trim();
    const categoryName = catMap.get(categoryId) || 'Películas';
    const ext = sanitizeExt(r.container_extension, 'mp4');
    const langTag = inferProviderTrackLang(categoryName, name);
    const qualityMeta = inferProviderQualityMeta(name, categoryName);
    out.push({
      id: `${provider.id}-vod-${streamId}`,
      streamId,
      providerId: provider.id,
      providerName: provider.name,
      name,
      categoryId,
      categoryName,
      poster: sanitizeProviderArtworkUrl(r.stream_icon ?? r.cover),
      rating: String(r.rating ?? r.rating_5based ?? '').trim(),
      year: extractYearFromRecord(r),
      ext,
      playbackUrl: `/api/providers/vod/${encodeURIComponent(provider.id)}/${encodeURIComponent(streamId)}.${ext}`,
      langTag,
      qualityTag: qualityMeta.qualityLabel,
      qualityScore: qualityMeta.score,
    });
  }
  return out;
}

function normalizeSeriesList(
  provider: DefaultProviderConfig,
  raw: unknown,
  catMap: Map<string, string>
): ProviderSeriesItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ProviderSeriesItem[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const seriesId = String(r.series_id ?? r.id ?? '').trim();
    const name = String(r.name ?? r.title ?? '').trim();
    if (!seriesId || !name) continue;
    const categoryId = String(r.category_id ?? '').trim();
    const categoryName = catMap.get(categoryId) || 'Series';
    const langTag = inferProviderTrackLang(categoryName, name);
    const qualityMeta = inferProviderQualityMeta(name, categoryName);
    out.push({
      id: `${provider.id}-series-${seriesId}`,
      seriesId,
      providerId: provider.id,
      providerName: provider.name,
      name,
      categoryId,
      categoryName,
      poster: sanitizeProviderArtworkUrl(r.cover ?? r.stream_icon),
      rating: String(r.rating ?? r.rating_5based ?? '').trim(),
      year: extractYearFromRecord(r),
      plot: String(r.plot ?? '').trim().slice(0, 280),
      langTag,
      qualityTag: qualityMeta.qualityLabel,
      qualityScore: qualityMeta.score,
    });
  }
  return out;
}

async function fetchFullCatalogForAccount(
  provider: DefaultProviderConfig,
  account: XtreamAccountCredential
): Promise<{ catalog: ProviderCatalogData | null; accountRejected: boolean }> {
  const [infoRes, probe] = await Promise.all([
    fetchXtreamJsonAction(provider.baseUrl, account, undefined, undefined, 2_000).catch(() => ({
      ok: false as const,
      accountRejected: false,
    })),
    fetchXtreamJsonAction(
      provider.baseUrl,
      account,
      'get_live_categories',
      undefined,
      XTREAM_PROBE_TIMEOUT_MS
    ),
  ]);

  if ((infoRes && !infoRes.ok && infoRes.accountRejected) || (!probe.ok && probe.accountRejected)) {
    markAccountCooldown(provider.id, account);
    return { catalog: null, accountRejected: true };
  }
  if (!probe.ok) return { catalog: null, accountRejected: false };

  const userInfo =
    infoRes.ok && infoRes.data && typeof infoRes.data === 'object' && !Array.isArray(infoRes.data)
      ? (infoRes.data as { user_info?: { active_cons?: unknown; max_connections?: unknown } }).user_info
      : undefined;
  recordAccountSuccessMeta(provider.id, account, userInfo);

  const actions = [
    { action: 'get_vod_categories', timeoutMs: XTREAM_PROBE_TIMEOUT_MS },
    { action: 'get_series_categories', timeoutMs: XTREAM_PROBE_TIMEOUT_MS },
    { action: 'get_live_streams', timeoutMs: XTREAM_BULK_TIMEOUT_MS },
    { action: 'get_vod_streams', timeoutMs: XTREAM_BULK_TIMEOUT_MS },
    { action: 'get_series', timeoutMs: XTREAM_BULK_TIMEOUT_MS },
  ];

  const [vodCatsRes, seriesCatsRes, liveStreamsRes, vodStreamsRes, seriesRes] =
    await runWithConcurrencyLimit(actions, 2, (item) =>
      fetchXtreamJsonAction(provider.baseUrl, account, item.action, undefined, item.timeoutMs)
    );

  const rawLiveStreams =
    liveStreamsRes.status === 'fulfilled' && liveStreamsRes.value.ok
      ? liveStreamsRes.value.data
      : [];
  const rawVodCats =
    vodCatsRes.status === 'fulfilled' && vodCatsRes.value.ok ? vodCatsRes.value.data : [];
  const rawVodStreams =
    vodStreamsRes.status === 'fulfilled' && vodStreamsRes.value.ok
      ? vodStreamsRes.value.data
      : [];
  const rawSeriesCats =
    seriesCatsRes.status === 'fulfilled' && seriesCatsRes.value.ok
      ? seriesCatsRes.value.data
      : [];
  const rawSeries =
    seriesRes.status === 'fulfilled' && seriesRes.value.ok ? seriesRes.value.data : [];

  const liveCategories = normalizeCategories(probe.data);
  const vodCategories = normalizeCategories(rawVodCats);
  const seriesCategories = normalizeCategories(rawSeriesCats);

  const liveStreams = normalizeLiveStreams(
    provider,
    rawLiveStreams,
    buildCategoryLookup(liveCategories)
  );
  const vodStreams = normalizeVodStreams(
    provider,
    rawVodStreams,
    buildCategoryLookup(vodCategories)
  );
  const seriesList = normalizeSeriesList(
    provider,
    rawSeries,
    buildCategoryLookup(seriesCategories)
  );

  if (liveStreams.length === 0 && vodStreams.length === 0 && seriesList.length === 0) {
    return { catalog: null, accountRejected: false };
  }

  return {
    accountRejected: false,
    catalog: {
      providerId: provider.id,
      providerName: provider.name,
      syncedAt: Date.now(),
      status: 'ready',
      counts: {
        live: liveStreams.length,
        movies: vodStreams.length,
        series: seriesList.length,
      },
      liveCategories,
      vodCategories,
      seriesCategories,
      liveStreams,
      vodStreams,
      seriesList,
    },
  };
}

export async function syncProviderCatalog(
  providerId: string,
  forceRefresh = false
): Promise<ProviderCatalogData | null> {
  const provider = getDefaultProviderById(providerId);
  if (!provider) return null;

  const cached = serverCatalogCache.get(providerId);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() && cached.data.status === 'ready') {
    return cached.data;
  }

  const cooldownUntil = providerCooldownMap.get(providerId) || 0;
  if (!forceRefresh && cooldownUntil > Date.now()) {
    if (cached && cached.data.status === 'ready') return cached.data;
    return {
      providerId: provider.id,
      providerName: provider.name,
      syncedAt: Date.now(),
      status: 'error',
      errorMessage: 'Sin conexión temporalmente',
      counts: { live: 0, movies: 0, series: 0 },
      liveCategories: [],
      vodCategories: [],
      seriesCategories: [],
      liveStreams: [],
      vodStreams: [],
      seriesList: [],
    };
  }

  const existingFlight = inFlightSyncMap.get(providerId);
  if (existingFlight && !forceRefresh) {
    return existingFlight;
  }

  const flight = withProviderSyncSlot(async (): Promise<ProviderCatalogData> => {
    const orderedAccounts = getRotatedAccountOrder(provider);
    for (const { account, index } of orderedAccounts) {
      try {
        const res = await fetchFullCatalogForAccount(provider, account);
        if (res.catalog) {
          providerCooldownMap.delete(provider.id);
          activeAccountIndexMap.set(provider.id, index);
          serverCatalogCache.set(provider.id, {
            data: res.catalog,
            expiresAt: Date.now() + SERVER_SYNC_TTL_MS,
          });
          persistWarmProviderCatalogToDisk(res.catalog);
          return res.catalog;
        }
      } catch {
        // Rotate to next configured account silently
      }
    }

    // Preserve last healthy snapshot if transient failure occurred during background refresh
    if (cached && cached.data.status === 'ready') {
      return cached.data;
    }

    providerCooldownMap.set(provider.id, Date.now() + ACCOUNT_COOLDOWN_MS);
    return {
      providerId: provider.id,
      providerName: provider.name,
      syncedAt: Date.now(),
      status: 'error',
      errorMessage: 'No disponible temporalmente',
      counts: { live: 0, movies: 0, series: 0 },
      liveCategories: [],
      vodCategories: [],
      seriesCategories: [],
      liveStreams: [],
      vodStreams: [],
      seriesList: [],
    };
  });

  inFlightSyncMap.set(providerId, flight);
  try {
    return await flight;
  } finally {
    if (inFlightSyncMap.get(providerId) === flight) {
      inFlightSyncMap.delete(providerId);
    }
  }
}

export function getAllWarmProviderCatalogs(): ProviderCatalogData[] {
  const ready: ProviderCatalogData[] = [];
  for (const p of DEFAULT_PROVIDERS) {
    const cached = serverCatalogCache.get(p.id);
    if (cached && cached.data.status === 'ready') {
      ready.push(cached.data);
    }
  }
  return ready;
}

export interface WarmProviderServerSummary {
  providerId: string;
  providerName: string;
  syncedAt: number;
  status: 'ready';
  counts: { live: number; movies: number; series: number };
}

export function getWarmProviderServerSummaries(): {
  servers: WarmProviderServerSummary[];
  totals: { live: number; movies: number; series: number; readyCount: number };
} {
  const warm = getAllWarmProviderCatalogs();
  const servers: WarmProviderServerSummary[] = [];
  const totals = { live: 0, movies: 0, series: 0, readyCount: 0 };
  for (const cat of warm) {
    servers.push({
      providerId: cat.providerId,
      providerName: cat.providerName,
      syncedAt: cat.syncedAt,
      status: 'ready',
      counts: { ...cat.counts },
    });
    totals.live += cat.counts.live;
    totals.movies += cat.counts.movies;
    totals.series += cat.counts.series;
    totals.readyCount += 1;
  }
  return { servers, totals };
}

let prewarmRunningPromise: Promise<void> | null = null;
export async function prewarmAllDefaultProviders(): Promise<void> {
  if (prewarmRunningPromise) return prewarmRunningPromise;
  prewarmRunningPromise = (async () => {
    await runWithConcurrencyLimit(DEFAULT_PROVIDERS, 4, (p) =>
      syncProviderCatalog(p.id, false).catch(() => null)
    );
  })().finally(() => {
    prewarmRunningPromise = null;
  });
  return prewarmRunningPromise;
}

export async function waitForWarmCatalogs(timeoutMs = 2600): Promise<ProviderCatalogData[]> {
  let catalogs = getAllWarmProviderCatalogs();
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  if (catalogs.length === 0 && !isTestEnv) {
    await Promise.race([
      prewarmAllDefaultProviders().catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
    catalogs = getAllWarmProviderCatalogs();
  }
  return catalogs;
}

function getPreviewItemRank(item: {
  name: string;
  categoryName: string;
  langTag?: string;
  qualityScore?: number;
}): number {
  const lang = item.langTag || inferProviderTrackLang(item.categoryName, item.name);
  const qScore = item.qualityScore ?? inferProviderQualityMeta(item.name, item.categoryName).score;
  const langWeight =
    lang === 'ES'
      ? 600
      : lang === 'CAT' || lang === 'VOSE'
      ? 450
      : lang === 'HK' || lang === 'TW'
      ? 320
      : lang === 'LAT'
      ? 240
      : 100;
  return langWeight + qScore;
}

function selectTopPreviewItems<
  T extends { name: string; categoryName: string; langTag?: string; qualityScore?: number },
>(items: T[], limit: number): T[] {
  if (items.length <= limit) return items;
  const picked: Array<{ item: T; rank: number }> = [];
  const step = items.length > 8000 ? Math.floor(items.length / 4000) : 1;
  for (let i = 0; i < items.length; i += step) {
    const item = items[i];
    const rank = getPreviewItemRank(item);
    if (picked.length < limit) {
      picked.push({ item, rank });
      if (picked.length === limit) picked.sort((a, b) => a.rank - b.rank);
    } else if (rank > picked[0].rank) {
      picked[0] = { item, rank };
      picked.sort((a, b) => a.rank - b.rank);
    }
  }
  return picked.sort((a, b) => b.rank - a.rank).map((x) => x.item);
}

export function buildLiteProviderCatalogSnapshot(
  catalog: ProviderCatalogData,
  previewLimit = 80
): ProviderCatalogData {
  if (catalog.status !== 'ready') return catalog;
  return {
    providerId: catalog.providerId,
    providerName: catalog.providerName,
    syncedAt: catalog.syncedAt,
    status: catalog.status,
    errorMessage: catalog.errorMessage,
    counts: { ...catalog.counts },
    liveCategories: catalog.liveCategories.slice(0, 160),
    vodCategories: catalog.vodCategories.slice(0, 160),
    seriesCategories: catalog.seriesCategories.slice(0, 160),
    liveStreams: selectTopPreviewItems(catalog.liveStreams, previewLimit),
    vodStreams: selectTopPreviewItems(catalog.vodStreams, previewLimit),
    seriesList: selectTopPreviewItems(catalog.seriesList, previewLimit),
  };
}

export interface BrowseWarmProviderCatalogOptions {
  scope?: string;
  tab: 'live' | 'movies' | 'series';
  q?: string;
  category?: string;
  lang?: string;
  sort?: 'quality' | 'castellano';
  offset?: number;
  limit?: number;
  grouped?: boolean;
}

function scoreCategoryPriority(name: string): number {
  const n = name.toLowerCase();
  let score = 0;
  if (/\b(?:es|esp|spain|espana|españa|castellano|tdt|movistar|dazn)\b/.test(n)) score += 600;
  if (/\b(?:deport|sport|futbol|fútbol|laliga|champions|f1|motor|nba|ufc)\b/.test(n)) score += 350;
  if (/\b(?:4k|uhd|2160|estrenos?|premiere|recientes|2025|2026)\b/.test(n)) score += 260;
  if (/\b(?:cine|pelis|peliculas|películas|series|netflix|hbo|disney|prime|apple|anime)\b/.test(n)) score += 160;
  if (/\b(?:hk|hong kong|tw|taiwan|taiwán|elta)\b/.test(n)) score += 120;
  if (/\b(?:lat|latino|uk|usa|fr|de|it)\b/.test(n)) score += 40;
  if (/\b(?:adult|xxx|18\+|porn)\b/.test(n)) score -= 1000;
  return score;
}

function buildSortedCategoryList<T extends { categoryName: string }>(
  items: T[],
  declaredCategories: ProviderCategoryItem[],
  limit: number
): ProviderCategoryItem[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const c of declaredCategories) {
    const cleanName = c.name.trim();
    const key = cleanName.toLowerCase();
    if (key && !counts.has(key)) {
      counts.set(key, { name: cleanName, count: 0 });
    }
  }
  for (let i = 0; i < items.length; i++) {
    const cleanName = String(items[i].categoryName || '').trim();
    const key = cleanName.toLowerCase();
    if (!key) continue;
    const entry = counts.get(key);
    if (entry) {
      entry.count += 1;
    } else {
      counts.set(key, { name: cleanName, count: 1 });
    }
  }
  return Array.from(counts.entries())
    .filter(([, val]) => val.count > 0 || counts.size <= 40)
    .sort((a, b) => {
      const pA = scoreCategoryPriority(a[1].name);
      const pB = scoreCategoryPriority(b[1].name);
      if (pB !== pA) return pB - pA;
      if (b[1].count !== a[1].count) return b[1].count - a[1].count;
      return a[1].name.localeCompare(b[1].name, 'es');
    })
    .slice(0, limit)
    .map(([id, val]) => ({ id, name: val.name, count: val.count }));
}

function buildBrowseGroupKey(
  tab: 'live' | 'movies' | 'series',
  item: ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem
): string {
  const parsed = extractStrictNormalizedVariants(item.name);
  let base = parsed.variants[0] || normalizeProviderSearchText(item.name);
  if (!base) base = String(item.name || '').trim().toLowerCase();
  base = base
    .replace(/\b(?:50fps|60fps|25fps|hdr10?\+?|dolby\s*vision|h264|h265|hevc|raw|backup|alt|option\s*\d+)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (tab !== 'live' && 'year' in item && item.year) {
    return `${base}::${item.year}`;
  }
  return base || item.id;
}

function getBrowseLangPriority(lang: ProviderTrackLang): number {
  if (lang === 'ES') return 6;
  if (lang === 'CAT') return 5;
  if (lang === 'VOSE') return 4;
  if (lang === 'LAT') return 3;
  if (lang === 'HK' || lang === 'TW') return 2;
  if (lang === 'EN') return 1;
  return 0;
}

function toBrowseAlternative(
  tab: 'live' | 'movies' | 'series',
  item: ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem,
  langTag: ProviderTrackLang,
  qualityTag: string,
  qualityScore: number
): ProviderStreamAlternative {
  if (tab === 'live') {
    const live = item as ProviderLiveItem;
    return {
      id: live.id,
      providerId: live.providerId,
      providerName: live.providerName,
      name: live.name,
      categoryName: live.categoryName,
      playbackUrl: live.playbackUrl,
      langTag,
      qualityTag,
      qualityScore,
    };
  }
  if (tab === 'movies') {
    const movie = item as ProviderMovieItem;
    return {
      id: movie.id,
      providerId: movie.providerId,
      providerName: movie.providerName,
      name: movie.name,
      categoryName: movie.categoryName,
      playbackUrl: movie.playbackUrl,
      langTag,
      qualityTag,
      qualityScore,
      ext: movie.ext,
    };
  }
  const series = item as ProviderSeriesItem;
  return {
    id: series.id,
    providerId: series.providerId,
    providerName: series.providerName,
    name: series.name,
    categoryName: series.categoryName,
    playbackUrl: `/api/providers/series-info/${encodeURIComponent(series.providerId)}/${encodeURIComponent(series.seriesId)}`,
    langTag,
    qualityTag,
    qualityScore,
    seriesId: series.seriesId,
  };
}

export function browseWarmProviderCatalog(opts: BrowseWarmProviderCatalogOptions): {
  items: Array<ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem>;
  total: number;
  categories: ProviderCategoryItem[];
  warmServers: number;
  warmServerSummaries: WarmProviderServerSummary[];
  warmTotals: { live: number; movies: number; series: number; readyCount: number };
} {
  const allWarm = getAllWarmProviderCatalogs();
  const { servers: warmServerSummaries, totals: warmTotals } = getWarmProviderServerSummaries();
  const scope = String(opts.scope || 'all').trim();
  const scopedCatalogs =
    scope === 'all' ? allWarm : allWarm.filter((c) => c.providerId === scope);

  const tab = opts.tab === 'movies' || opts.tab === 'series' ? opts.tab : 'live';
  const rawQ = String(opts.q || '').trim().toLowerCase();
  const normQ = normalizeProviderSearchText(rawQ);
  const categoryFilter = String(opts.category || 'all').trim().toLowerCase();
  const langFilter = String(opts.lang || 'ALL').trim().toUpperCase();
  const sortMode = opts.sort === 'castellano' ? 'castellano' : 'quality';
  const grouped = opts.grouped !== false;
  const offset = Math.max(0, Number(opts.offset || 0) || 0);
  const limit = Math.max(12, Math.min(120, Number(opts.limit || 48) || 48));

  const declaredCats: ProviderCategoryItem[] = [];
  const fullListForCategories: Array<ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem> = [];
  const matched: Array<{
    item: ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem;
    rank: number;
    lang: ProviderTrackLang;
    qualityTag: string;
    qualityScore: number;
  }> = [];

  const matchesLangBucket = (lang: ProviderTrackLang): boolean => {
    if (langFilter === 'ALL') return true;
    if (langFilter === 'HK_TW') return lang === 'HK' || lang === 'TW';
    if (langFilter === 'ES') return lang === 'ES' || lang === 'CAT' || lang === 'VOSE';
    return lang === langFilter;
  };

  for (const catalog of scopedCatalogs) {
    const cats =
      tab === 'live'
        ? catalog.liveCategories
        : tab === 'movies'
        ? catalog.vodCategories
        : catalog.seriesCategories;
    declaredCats.push(...cats);

    const list: Array<ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem> =
      tab === 'live'
        ? catalog.liveStreams
        : tab === 'movies'
        ? catalog.vodStreams
        : catalog.seriesList;

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      fullListForCategories.push(item);
      if (categoryFilter !== 'all' && item.categoryName.trim().toLowerCase() !== categoryFilter) {
        continue;
      }

      const lang =
        (item.langTag as ProviderTrackLang | undefined) ||
        inferProviderTrackLang(item.categoryName, item.name);
      if (!matchesLangBucket(lang)) continue;

      if (rawQ) {
        const lowerName = item.name.toLowerCase();
        const lowerCat = item.categoryName.toLowerCase();
        const lowerProv = item.providerName.toLowerCase();
        if (
          !lowerName.includes(rawQ) &&
          !lowerCat.includes(rawQ) &&
          !lowerProv.includes(rawQ) &&
          (!normQ || !normalizeProviderSearchText(item.name).includes(normQ))
        ) {
          continue;
        }
      }

      const qualityMeta = inferProviderQualityMeta(item.name, item.categoryName);
      const qScore = item.qualityScore ?? qualityMeta.score;
      const qualityTag = item.qualityTag || qualityMeta.qualityLabel;
      const langPrio = getBrowseLangPriority(lang);
      const relScore = getProviderReliabilityScore(item.providerId);
      const rank =
        sortMode === 'castellano'
          ? langPrio * 100_000 + qScore * 100 + relScore
          : qScore * 1_000 + langPrio * 300 + relScore;

      matched.push({ item, rank, lang, qualityTag, qualityScore: qScore });
    }
  }

  let finalItems: Array<ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem> = [];
  let totalCount = matched.length;

  if (grouped && matched.length > 0) {
    const groups = new Map<
      string,
      Array<{
        item: ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem;
        rank: number;
        lang: ProviderTrackLang;
        qualityTag: string;
        qualityScore: number;
      }>
    >();
    for (const entry of matched) {
      const key = buildBrowseGroupKey(tab, entry.item);
      const bucket = groups.get(key);
      if (bucket) {
        bucket.push(entry);
      } else {
        groups.set(key, [entry]);
      }
    }

    const groupedEntries: Array<{
      item: ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem;
      rank: number;
    }> = [];

    for (const bucket of groups.values()) {
      bucket.sort((a, b) => b.rank - a.rank);
      const primary = bucket[0];
      if (bucket.length === 1) {
        groupedEntries.push({ item: primary.item, rank: primary.rank });
      } else {
        const seenAltIds = new Set<string>();
        const alts: ProviderStreamAlternative[] = [];
        for (const cand of bucket) {
          if (seenAltIds.has(cand.item.id)) continue;
          seenAltIds.add(cand.item.id);
          alts.push(
            toBrowseAlternative(tab, cand.item, cand.lang, cand.qualityTag, cand.qualityScore)
          );
          if (alts.length >= 16) break;
        }
        groupedEntries.push({
          item: {
            ...primary.item,
            alternatives: alts,
          },
          rank: primary.rank + Math.min(alts.length, 6) * 5,
        });
      }
    }

    groupedEntries.sort((a, b) => b.rank - a.rank);
    totalCount = groupedEntries.length;
    finalItems = groupedEntries.slice(offset, offset + limit).map((e) => e.item);
  } else {
    matched.sort((a, b) => b.rank - a.rank);
    finalItems = matched.slice(offset, offset + limit).map((m) => m.item);
  }

  const catLimit = scope === 'all' ? 140 : 220;

  return {
    items: finalItems,
    total: totalCount,
    categories: buildSortedCategoryList(fullListForCategories, declaredCats, catLimit),
    warmServers: allWarm.length,
    warmServerSummaries,
    warmTotals,
  };
}

export interface ProviderServerOverviewResult {
  providerId: string;
  providerName: string;
  accentColor: string;
  status: 'ready' | 'error';
  errorMessage?: string;
  syncedAt: number;
  counts: { live: number; movies: number; series: number };
  featuredLive: ProviderLiveItem[];
  featuredMovies: ProviderMovieItem[];
  featuredSeries: ProviderSeriesItem[];
  categories: {
    live: ProviderCategoryItem[];
    movies: ProviderCategoryItem[];
    series: ProviderCategoryItem[];
  };
}

export async function getProviderServerOverview(
  providerId: string,
  forceRefresh = false
): Promise<ProviderServerOverviewResult | null> {
  const scope = String(providerId || '').trim().toLowerCase();
  if (scope === 'all') {
    const allWarm = getAllWarmProviderCatalogs();
    const mergedLive = allWarm.flatMap((c) => c.liveStreams);
    const mergedMovies = allWarm.flatMap((c) => c.vodStreams);
    const mergedSeries = allWarm.flatMap((c) => c.seriesList);
    const counts = allWarm.reduce(
      (acc, c) => {
        acc.live += c.counts.live;
        acc.movies += c.counts.movies;
        acc.series += c.counts.series;
        return acc;
      },
      { live: 0, movies: 0, series: 0 }
    );
    return {
      providerId: 'all',
      providerName: 'Catálogo Total',
      accentColor: '#7C3AED',
      status: 'ready',
      syncedAt: Date.now(),
      counts,
      featuredLive: selectTopPreviewItems(mergedLive, 12),
      featuredMovies: selectTopPreviewItems(mergedMovies, 12),
      featuredSeries: selectTopPreviewItems(mergedSeries, 12),
      categories: {
        live: buildSortedCategoryList(mergedLive, allWarm.flatMap((c) => c.liveCategories), 36),
        movies: buildSortedCategoryList(mergedMovies, allWarm.flatMap((c) => c.vodCategories), 36),
        series: buildSortedCategoryList(mergedSeries, allWarm.flatMap((c) => c.seriesCategories), 36),
      },
    };
  }

  const cfg = getDefaultProviderById(scope);
  if (!cfg) return null;

  const catalog = await syncProviderCatalog(cfg.id, forceRefresh);
  if (!catalog || catalog.status !== 'ready') {
    return {
      providerId: cfg.id,
      providerName: cfg.name,
      accentColor: cfg.accentColor,
      status: 'error',
      errorMessage: catalog?.errorMessage || 'No disponible temporalmente',
      syncedAt: Date.now(),
      counts: { live: 0, movies: 0, series: 0 },
      featuredLive: [],
      featuredMovies: [],
      featuredSeries: [],
      categories: { live: [], movies: [], series: [] },
    };
  }

  return {
    providerId: cfg.id,
    providerName: cfg.name,
    accentColor: cfg.accentColor,
    status: 'ready',
    syncedAt: catalog.syncedAt,
    counts: { ...catalog.counts },
    featuredLive: selectTopPreviewItems(catalog.liveStreams, 12),
    featuredMovies: selectTopPreviewItems(catalog.vodStreams, 12),
    featuredSeries: selectTopPreviewItems(catalog.seriesList, 12),
    categories: {
      live: buildSortedCategoryList(catalog.liveStreams, catalog.liveCategories, 40),
      movies: buildSortedCategoryList(catalog.vodStreams, catalog.vodCategories, 40),
      series: buildSortedCategoryList(catalog.seriesList, catalog.seriesCategories, 40),
    },
  };
}

export function normalizeProviderSearchText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^\[[^\]]+\]\s*/g, '')
    .replace(/\b(?:es|lat|castellano|espanol|sub|vose|4k|uhd|hd|fhd|sd|1080p|720p)\b/g, ' ')
    .replace(/\((?:19|20)\d{2}\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeAsianChannelGroupingKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/^\s*(?:\[[^\]]{1,20}\]|\|[^|]{1,18}\|)\s*/g, '')
    .replace(/^\s*(?:(?:hk|tw|cn|chn|hkg|twn|sg|my|us|uk|gb|ie|ca|es|fr|de|it|pt|ar|ru|gr|tr|nl|be|ro|bg|th|af|eg|in|pk|mx|co|cl|bd|bh|ch|cz|se|no|dk|fi|au|nz|me|as|eu)\s*[|:\-–]+\s*)+/i, '')
    .replace(/\b(?:hk|tw|cn|chn|twn|hkg|4k|uhd|fhd|hd|sd|1080p|720p|raw|hevc|h\.?265)\b/gi, ' ')
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSportsKeywordMatchText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/^\s*(?:\[[^\]]{1,20}\]|\|[^|]{1,18}\|)\s*/g, '')
    .replace(/\b(?:4k|uhd|fhd|hd|sd|1080p|720p|raw|hevc|h\.?265)\b/gi, ' ')
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TRAILING_TAG_WORDS_RE =
  /\s*(?:\b(?:4k|uhd|2160p?|1080p?|720p?|480p?|fhd|hd|sd|hevc|h\.?265|x265|x264|bluray|bdrip|brrip|webrip|web-dl|webdl|remux|hdr10?\+?|dolby\s*vision|dv|dual|multi|castellano|espanol|esp|spain|latino|lat|vose|subtitulada|sub|subs|subesp|raw|cam|ts|hdcam|extended|extendida|unrated)\b)+\s*$/gi;

function normalizeStrictFragment(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`´]/g, '')
    .replace(/[&+]/g, ' y ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractStrictNormalizedVariants(raw: string): {
  variants: string[];
  year: string;
} {
  let working = String(raw || '').trim();
  if (!working) return { variants: [], year: '' };

  // Strip leading server/country/language bracketed or piped prefixes like [ES], |4K|, ES -, ES |, SPAIN:
  for (let i = 0; i < 4; i++) {
    const before = working;
    working = working
      .replace(/^\s*(?:\[[^\]]{1,24}\]|\((?:4k|uhd|fhd|hd|sd|es|esp|lat|vo|vose|sub|dual|cast|spain|latino|cine|estrenos?)[^)]*\))\s*/i, '')
      .replace(/^\s*(?:[A-Z]{2,6}(?:\s+[A-Z0-9]{1,6})?\s*[|:\-–—]+\s*)+(?=\S)/, '')
      .replace(/^\s*\|\s*[a-z0-9\s]{1,18}\|\s*/i, '')
      .trim();
    if (working === before) break;
  }

  let extractedYear = '';
  const parenYearMatches = Array.from(working.matchAll(/\(((?:19|20)\d{2})\)/g));
  if (parenYearMatches.length > 0) {
    extractedYear = parenYearMatches[parenYearMatches.length - 1][1];
    working = working.replace(/\((?:19|20)\d{2}\)/g, ' ').trim();
  } else {
    const trailingYear = working.match(/[\s\-–—]+((?:19|20)\d{2})\s*$/);
    if (trailingYear && working.slice(0, trailingYear.index).trim().length >= 2) {
      extractedYear = trailingYear[1];
      working = working.slice(0, trailingYear.index).trim();
    }
  }

  // Strip trailing bracketed/parenthetical quality or language markers e.g. [4K], (Castellano), (Dual)
  for (let i = 0; i < 4; i++) {
    const before = working;
    working = working
      .replace(
        /\s*(?:\[(?:4k|uhd|fhd|hd|sd|es|esp|lat|vo|vose|sub|subs|dual|hevc|hdr|1080p|720p|2160p|castellano|latino|bluray)[^\]]*\]|\((?:4k|uhd|fhd|hd|sd|es|esp|lat|vo|vose|sub|subs|dual|hevc|hdr|1080p|720p|2160p|castellano|latino|bluray)[^)]*\))\s*$/i,
        ''
      )
      .replace(TRAILING_TAG_WORDS_RE, '')
      .trim();
    if (working === before) break;
  }

  const rawForms = new Set<string>([working]);
  if (working.includes(' / ') || working.includes(' | ')) {
    for (const part of working.split(/\s+[\/|]\s+/)) {
      const p = part.trim();
      if (p.length >= 2) rawForms.add(p);
    }
  }

  const variants = new Set<string>();
  for (const form of rawForms) {
    const norm = normalizeStrictFragment(form);
    if (norm.length >= 1) variants.add(norm);
    // Also strip a leading year-free trailing tag inside sub-parts
    const stripped = normalizeStrictFragment(form.replace(TRAILING_TAG_WORDS_RE, '').trim());
    if (stripped.length >= 1) variants.add(stripped);
  }

  return {
    variants: Array.from(variants),
    year: extractedYear,
  };
}

function doesStrictTitleMatch(
  itemTitle: string,
  itemYearField: string,
  targetNormalizedHints: Set<string>,
  targetYear: string
): { matched: boolean; score: number } {
  const parsed = extractStrictNormalizedVariants(itemTitle);
  if (parsed.variants.length === 0) return { matched: false, score: 0 };

  const itemYear = String(itemYearField || parsed.year || '').trim();
  if (/^(?:19|20)\d{2}$/.test(targetYear) && /^(?:19|20)\d{2}$/.test(itemYear)) {
    if (Math.abs(Number(targetYear) - Number(itemYear)) > 1) {
      return { matched: false, score: 0 };
    }
  }

  const exactHit = parsed.variants.some((v) => targetNormalizedHints.has(v));
  if (!exactHit) return { matched: false, score: 0 };

  let score = 900;
  if (targetYear && itemYear && targetYear === itemYear) score += 160;
  else if (targetYear && itemYear && Math.abs(Number(targetYear) - Number(itemYear)) === 1) score += 80;
  return { matched: true, score };
}

export type ProviderTrackLang =
  | 'ES'
  | 'LAT'
  | 'VOSE'
  | 'EN'
  | 'CAT'
  | 'FR'
  | 'PT'
  | 'AR'
  | 'IT'
  | 'DE'
  | 'HK'
  | 'TW'
  | 'ZH'
  | 'OTHER';

export interface ProviderQualityMeta {
  qualityLabel: '4K UHD' | '1080p FHD' | '720p HD' | 'HD' | 'SD';
  score: number;
  tier: '4k' | 'fhd' | 'hd' | 'sd';
}

export function inferProviderTrackLang(categoryName: string, itemName: string): ProviderTrackLang {
  const itemHay = ` ${itemName} `.toLowerCase();
  const hay = ` ${categoryName} ${itemName} `.toLowerCase();
  const nonAsianBroadcastLeakRe =
    /\bsky\s*cinema\b|\bsky\s*sports\b|\b(?:gb|uk|ie)\s*[:|]\s*now\s*tv\b|\bcn\s*(?:english|arabic|french|turk|kids|hd|fhd)\b|cartoon\s*network|\bk\s*::?\s*cn\b|\btv4\s*play\b|\bprime\s*us\b|\bdazn\s*(?:ca|us|be)\b|\bp\+\s*aus\b|\btod\s*ev\b|\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\)/i;
  const hkRe =
    /\b(?:bein\s*sports\s*(?:hk|hong\s*kong)|bein.*hong\s*kong|hong\s*kong|hkg|tvb|jade|pearl|viutv|viu\s*tv|rthk|hoy\s*tv|phoenix\s*hk)\b/i;
  const hkPrefixRe = /(?:^|[\s|\[:(])hk\s*(?:[|:\-\])]|$)/i;
  const hkCjkRe = /粵語|廣東話|香港|翡翠台?|明珠台?|無線|無綫|有線|鳳凰香港|港台/;
  const twRe =
    /\b(?:dazn\s*(?:tw|taiwan|taiwán)|elta(?:\s*sports|\s*tv)?|hami\s*video|chunghwa|mod.*(?:taiwan|tw)|eleven\s*sports\s*tw|videoland|tvbs|ttv|ctv|cts|ftv|ebc|cti|set\s*tv|pts|taiwan|taiwán|twn)\b/i;
  const twPrefixRe = /(?:^|[\s|\[:(])tw\s*(?:[|:\-\])]|$)/i;
  const twCjkRe = /愛爾達|愛爾達體育|繁體|台灣|臺灣|緯來|博斯|台視|中視|華視|民視|三立|東森|中天|公視|年代|壹電視|非凡/;
  const zhRe =
    /\b(?:cctv|cgtn|gdty|fyzq|migu|btv\s*\d+|beijing\s*tv|btv\s*sports?|tjtv|mandarin|china|chinese|chn|hunan|zhejiang|jiangsu|dragon\s*tv|phoenix\s*(?:tv|chinese)|shanghai|guangdong|beijing|shenzhen|anhui|sichuan|shandong|great\s*wall)\b/i;
  const zhPrefixRe = /(?:^|[\s|\[:(])(?:cn|chn)\s*[|:\-\])]/i;
  const zhCjkRe = /中文|汉语|漢語|國語|国语|央视|央視|卫视|衛視|风云足球|广东体育|五星体育|北京体育|天津体育|上海体育|东方|湖南|浙江|江苏|广东|咪咕|中国/;

  const explicitAsianItem =
    /(?:^|[\s|\[:(])(?:hk|tw|hkg|twn|cn|chn)\s*[|:\-\])]/i.test(itemHay) ||
    /\b(?:hong\s*kong|taiwan|taiwán|elta\s*sports?|hami\s*video|migu|cctv|cgtn|tvb|viutv|rthk|hoy\s*tv)\b|[\u4e00-\u9fff]/.test(
      itemHay
    );
  const explicitNonAsianPrefix =
    nonAsianBroadcastLeakRe.test(hay) ||
    /^\s*(?:\[[a-z]{2,3}\]|\|?(?:ca|pl|fr|de|it|es|uk|gb|ie|us|usa|pt|br|ar|ru|rus|gr|tr|nl|be|ro|bg|th|af|eg|in|pk|mx|co|cl|ch|bh|bd|cz|car|sw|dk|no|se|fi|au|nz|za|ae|sa|qa|kw|ua|hu|sk|rs|hr|al|mk|ba|si)\|?[\s:|\-]|rus:)/i.test(
      itemName
    ) ||
    /\b(?:canada|greece|russia2?|poland|thailand|turkish|netherland|dstv|bangladesh|switzerland|caribbean|czech|uk:\s*now\s*tv|gb\|\s*now\s*tv)\b/i.test(
      categoryName
    );

  const isHkItem = hkRe.test(itemHay) || hkPrefixRe.test(itemHay) || hkCjkRe.test(itemHay);
  const isTwItem = twRe.test(itemHay) || twPrefixRe.test(itemHay) || twCjkRe.test(itemHay);
  const isZhItem = zhRe.test(itemHay) || zhPrefixRe.test(itemHay) || zhCjkRe.test(itemHay);

  if (!nonAsianBroadcastLeakRe.test(hay) && (!explicitNonAsianPrefix || explicitAsianItem)) {
    if (isHkItem && !isTwItem) return 'HK';
    if (isTwItem && !isHkItem) return 'TW';
    if (isZhItem && !isHkItem && !isTwItem) return 'ZH';

    if (!explicitNonAsianPrefix) {
      if (hkRe.test(hay) || hkPrefixRe.test(hay) || hkCjkRe.test(hay)) {
        return 'HK';
      }
      if (twRe.test(hay) || twPrefixRe.test(hay) || twCjkRe.test(hay)) {
        return 'TW';
      }
      if (zhRe.test(hay) || zhPrefixRe.test(hay) || zhCjkRe.test(hay)) {
        return 'ZH';
      }
    }
  }
  if (/\b(?:vose|subtitul|sub\s*esp|dual\s*sub)\b/i.test(hay)) return 'VOSE';
  if (/\b(?:cat|catala|català|tv3|324|esport3|sx3|super3)\b/i.test(hay)) return 'CAT';
  if (/\b(?:lat|latino|latin|mex|mexico|méxico|arg|argentina|col|colombia|chile|peru|perú)\b|(?:\|?\s*la\s*\|)/i.test(hay)) return 'LAT';
  if (/\b(?:esp|españa|espana|castellano|spain)\b|(?:^|[\s|\[])es(?:[\s|:\-\]])/i.test(hay)) return 'ES';
  if (/\b(?:eng|english|uk|usa|us|united\s*states|united\s*kingdom|bbc|itv|sky\s*sports|tnt\s*sports)\b|(?:^|[\s|\[])(?:en|uk|us)(?:[\s|:\-\]])/i.test(hay)) return 'EN';
  if (/\b(?:fr|france|french|français|francais|canal\+|tf1|bein\s*sports\s*fr|rmc)\b|(?:^|[\s|\[])fr(?:[\s|:\-\]])/i.test(hay)) return 'FR';
  if (/\b(?:pt|portugal|portugues|português|brasil|brazil|sport\s*tv|eleven\s*pt)\b|(?:^|[\s|\[])(?:pt|br)(?:[\s|:\-\]])/i.test(hay)) return 'PT';
  if (/\b(?:ar|arab|arabic|arabe|árabe|mena|maroc|maghreb|mbc|shahid|ssc)\b|(?:^|[\s|\[])ar(?:[\s|:\-\]])/i.test(hay)) return 'AR';
  if (/\b(?:it|italy|italia|italian|rai|mediaset|sky\s*sport\s*it)\b|(?:^|[\s|\[])it(?:[\s|:\-\]])/i.test(hay)) return 'IT';
  if (/\b(?:de|germany|deutsch|deutschland|dach|zdf|ard)\b|(?:^|[\s|\[])de(?:[\s|:\-\]])/i.test(hay)) return 'DE';
  if (
    /^\s*(?:\[[a-z]{2,3}\]|\|?(?:se|sw|swe|dk|no|fi|nl|be|pl|ru|rus|gr|tr|ro|bg|hu|cz|sk|hr|rs|al|ua|th|in|pk|af|ir)\|?[\s:|\-])/i.test(
      itemName
    ) ||
    /\b(?:nordic|scandi|scandinavia|swedish|svenska|sverige|norway|norsk|danish|dansk|finnish|suomi|dutch|nederland|holland|polish|polska|poland|turkish|turkiye|türkiye|greek|greece|russian|russia|romanian|romania|hungarian|czech|balkan|ex-yu|ukraine|hindi|indian|punjabi)\b/i.test(
      hay
    )
  ) {
    return 'OTHER';
  }
  return 'ES';
}

export function inferProviderQualityMeta(itemName: string, categoryName = ''): ProviderQualityMeta {
  const hay = `${itemName} ${categoryName}`.toLowerCase();
  if (/\b(?:4k|uhd|2160p?|ultra\s*hd)\b/i.test(hay)) {
    return { qualityLabel: '4K UHD', score: 400, tier: '4k' };
  }
  if (/\b(?:fhd|1080p?|full\s*hd|raw|hevc|h\.?265|bluray|remux)\b/i.test(hay)) {
    return { qualityLabel: '1080p FHD', score: 300, tier: 'fhd' };
  }
  if (/\b(?:hd|720p?)\b/i.test(hay)) {
    return { qualityLabel: '720p HD', score: 200, tier: 'hd' };
  }
  if (/\b(?:sd|480p?|360p?|lq)\b/i.test(hay)) {
    return { qualityLabel: 'SD', score: 100, tier: 'sd' };
  }
  return { qualityLabel: 'HD', score: 160, tier: 'hd' };
}

function inferProviderChannelCountryAndCategory(
  name: string,
  categoryName: string,
  lang: ProviderTrackLang
): { countryCode: string; category: TdtCategory } {
  const hay = `${categoryName} ${name}`.toLowerCase();
  const isAsianSportsKeyword =
    /\b(?:sport|deporte|now\s*sports|now\s*tv|now\s*player|now\s*63\d|now\s*64\d|elta|hami\s*video|dazn\s*(?:tw|taiwan)|bein|eleven\s*sports|fox\s*sports|espn|nba|golf|tennis|horseracing)\b/i.test(
      hay
    ) || /體育|体育|運動|运动|緯來體育|緯來育樂|博斯|愛爾達|高爾夫|賽馬/.test(hay);
  const isHkTwSport =
    ((lang === 'HK' || lang === 'TW') && isAsianSportsKeyword) ||
    /\b(?:now\s*sports|now\s*player|elta(?:\s*sports|\s*tv)?|hami\s*video|dazn\s*(?:tw|taiwan)|bein.*(?:hk|hong\s*kong))\b/i.test(
      hay
    );
  const isChinaSport =
    lang === 'ZH' &&
    (/\b(?:cctv\s*5|cctv5|cctv\s*16|cctv16|gdty|fyzq|migu|btv\s*6|tjtv5|sport|football|soccer)\b/i.test(
      hay
    ) ||
      /体育|足球|风云|五星体育|咪咕|奥林匹克/.test(hay));
  const isSports =
    /\b(?:sport|deporte|deportes|futbol|fútbol|laliga|la\s*liga|dazn|movistar\s*liga|champions|uefa|bein|espn|fox\s*sports|sky\s*sports|tnt\s*sports|f1|formula|motogp|eurosport|nba|ufc|boxeo|tenis|golf)\b/i.test(
      hay
    );
  const isCinema = /\b(?:cine|pelicula|película|movie|cinema|series|estreno|hollywood|hbo|tnt|axn|warner|syfy|fox)\b/i.test(hay) || /電影|电影|劇集|剧集|戲劇|戏剧/.test(hay);
  const isDocs = /\b(?:docu|documental|discovery|national\s*geographic|natgeo|historia|caza|pesca|viajar)\b/i.test(hay) || /紀錄|纪录|探索|地理|歷史|历史/.test(hay);
  const isKids = /\b(?:kids|infantil|disney|nick|cartoon|boing|clan|super3|sx3|baby)\b/i.test(hay) || /少兒|少儿|卡通|兒童|儿童|動漫|动漫/.test(hay);

  let category: TdtCategory = 'entretenimiento';
  if (isHkTwSport) category = 'hk_tw_sports';
  else if (isChinaSport) category = 'china_football';
  else if (/\b(?:movistar|m\+\s*liga|m\.\s*laliga|vamos)\b/i.test(hay)) category = 'movistar';
  else if (/\bdazn\b/i.test(hay)) category = 'dazn';
  else if (/\bbein\b/i.test(hay) && lang === 'AR') category = 'bein_arabic';
  else if (/\bbein\b/i.test(hay)) category = 'beinsports';
  else if (/\bespn\b/i.test(hay)) category = 'espn';
  else if (isSports) category = 'noticias_deportes';
  else if (isCinema) category = 'cine_series';
  else if (isDocs) category = 'documentales';
  else if (isKids) category = 'infantil_autonomicas';

  const countryCodeMap: Record<ProviderTrackLang, string> = {
    ES: 'ES',
    CAT: 'ES',
    VOSE: 'ES',
    LAT: 'LAT',
    EN: /\b(?:usa|us|espn|fox|cnn)\b/i.test(hay) ? 'US' : 'GB',
    FR: 'FR',
    PT: 'PT',
    AR: 'MA',
    IT: 'IT',
    DE: 'DE',
    HK: 'HK',
    TW: 'TW',
    ZH: 'CN',
    OTHER: 'INT',
  };

  return {
    countryCode: countryCodeMap[lang] || 'ES',
    category,
  };
}

export function searchWarmProviderCatalog(
  query: string,
  kind: 'live' | 'movie' | 'series' | 'all' = 'all',
  limit = 20
): { live: ProviderLiveItem[]; movies: ProviderMovieItem[]; series: ProviderSeriesItem[] } {
  const normQ = normalizeProviderSearchText(query);
  if (!normQ || normQ.length < 2) return { live: [], movies: [], series: [] };
  const tokens = normQ.split(' ').filter((t) => t.length >= 2);
  const catalogs = getAllWarmProviderCatalogs();

  const scoreItem = (name: string, category: string): number => {
    const normN = normalizeProviderSearchText(name);
    if (!normN) return 0;
    let base = 0;
    if (normN === normQ) base = 300;
    else if (normN.startsWith(`${normQ} `) || normN === normQ) base = 240;
    else if (normN.includes(normQ)) base = 180;
    else {
      const matched = tokens.filter((tok) => normN.includes(tok));
      if (matched.length === tokens.length && tokens.length > 0) base = 140;
      else if (category.toLowerCase().includes(normQ)) base = 90;
    }
    if (base === 0) return 0;
    const lang = inferProviderTrackLang(category, name);
    const qMeta = inferProviderQualityMeta(name, category);
    const langBonus = lang === 'ES' ? 36 : lang === 'LAT' ? 18 : 0;
    const qualityBonus = Math.round(qMeta.score / 20);
    return base + langBonus + qualityBonus;
  };

  const liveHits: Array<{ item: ProviderLiveItem; score: number }> = [];
  const movieHits: Array<{ item: ProviderMovieItem; score: number }> = [];
  const seriesHits: Array<{ item: ProviderSeriesItem; score: number }> = [];

  for (const cat of catalogs) {
    if (kind === 'all' || kind === 'live') {
      for (const item of cat.liveStreams) {
        const sc = scoreItem(item.name, item.categoryName);
        if (sc > 0) liveHits.push({ item, score: sc });
      }
    }
    if (kind === 'all' || kind === 'movie') {
      for (const item of cat.vodStreams) {
        const sc = scoreItem(item.name, item.categoryName);
        if (sc > 0) movieHits.push({ item, score: sc });
      }
    }
    if (kind === 'all' || kind === 'series') {
      for (const item of cat.seriesList) {
        const sc = scoreItem(item.name, item.categoryName);
        if (sc > 0) seriesHits.push({ item, score: sc });
      }
    }
  }

  return {
    live: liveHits.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.item),
    movies: movieHits.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.item),
    series: seriesHits.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.item),
  };
}

export function getCuratedWarmProviderMovies(limit = 30): ProviderMovieItem[] {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0) return [];
  const candidates: Array<{ item: ProviderMovieItem; score: number }> = [];
  for (const cat of catalogs) {
    for (const item of cat.vodStreams) {
      const lang = inferProviderTrackLang(item.categoryName, item.name);
      const qMeta = inferProviderQualityMeta(item.name, item.categoryName);
      if (lang !== 'ES' && qMeta.tier !== '4k') continue;
      const extBonus = item.ext === 'mp4' || item.ext === 'm3u8' ? 50 : 0;
      const langBonus = lang === 'ES' ? 500 : lang === 'LAT' ? 180 : 120;
      candidates.push({ item, score: langBonus + qMeta.score + extBonus });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const out: ProviderMovieItem[] = [];
  const seen = new Set<string>();
  for (const { item } of candidates) {
    const norm = normalizeProviderSearchText(item.name);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

export function getCuratedWarmProviderSeries(limit = 30): ProviderSeriesItem[] {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0) return [];
  const candidates: Array<{ item: ProviderSeriesItem; score: number }> = [];
  for (const cat of catalogs) {
    for (const item of cat.seriesList) {
      const lang = inferProviderTrackLang(item.categoryName, item.name);
      const qMeta = inferProviderQualityMeta(item.name, item.categoryName);
      if (lang !== 'ES' && qMeta.tier !== '4k') continue;
      const langBonus = lang === 'ES' ? 500 : lang === 'LAT' ? 180 : 120;
      candidates.push({ item, score: langBonus + qMeta.score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const out: ProviderSeriesItem[] = [];
  const seen = new Set<string>();
  for (const { item } of candidates) {
    const norm = normalizeProviderSearchText(item.name);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

export function getCuratedWarmProviderLiveChannels(limit = 36): ProviderLiveItem[] {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0) return [];
  const candidates: Array<{ item: ProviderLiveItem; rank: number }> = [];
  const seenNames = new Set<string>();
  const spanishOrSportsRe = /\b(es\||spain|españa|espana|dazn|movistar|la 1|la 2|antena 3|cuatro|telecinco|lasexta|laliga|champions|eurosport|tnt sports|sky sports)\b/i;

  for (const cat of catalogs) {
    for (const item of cat.liveStreams) {
      if (!spanishOrSportsRe.test(`${item.categoryName} ${item.name}`)) continue;
      const lang = inferProviderTrackLang(item.categoryName, item.name);
      const qMeta = inferProviderQualityMeta(item.name, item.categoryName);
      const rank = (lang === 'ES' ? 500 : 0) + qMeta.score;
      candidates.push({ item, rank });
    }
  }

  candidates.sort((a, b) => b.rank - a.rank);
  const preferred: ProviderLiveItem[] = [];
  for (const { item } of candidates) {
    const key = normalizeProviderSearchText(item.name);
    if (!key || seenNames.has(key)) continue;
    seenNames.add(key);
    preferred.push(item);
    if (preferred.length >= limit) break;
  }
  return preferred;
}

const unifiedBestQualityLiveCache = new Map<
  string,
  { sig: string; ts: number; channels: SpanishTdtChannel[] }
>();

export function getUnifiedBestQualityLiveChannels(opts?: {
  query?: string;
  limit?: number;
  langFilter?: string;
}): SpanishTdtChannel[] {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0) return [];

  const cleanQ = normalizeProviderSearchText(opts?.query || '');
  const limit = opts?.limit ?? 400;
  const langFilter = String(opts?.langFilter || '').trim().toUpperCase();
  const catalogSig = catalogs
    .map((c) => `${c.providerId}:${c.syncedAt || 0}:${c.liveStreams.length}`)
    .join('|');
  const cacheKey = `${cleanQ}::${limit}::${langFilter}`;
  const cached = unifiedBestQualityLiveCache.get(cacheKey);
  if (cached && cached.sig === catalogSig && Date.now() - cached.ts < 3 * 60 * 1000) {
    return cached.channels;
  }

  interface GroupedChannelBucket {
    normKey: string;
    bestScore: number;
    bestItem: ProviderLiveItem;
    bestLang: ProviderTrackLang;
    bestQuality: ProviderQualityMeta;
    variants: Array<{ item: ProviderLiveItem; lang: ProviderTrackLang; quality: ProviderQualityMeta; rank: number }>;
  }

  const buckets = new Map<string, GroupedChannelBucket>();

  for (const cat of catalogs) {
    for (const item of cat.liveStreams) {
      const streamKey = `${cat.providerId}:${item.streamId}`;
      if (DEAD_XTREAM_STREAM_IDS.has(streamKey) || brokenLiveStreamCache.get(streamKey)) {
        continue;
      }
      if (/\b(?:adult|xxx|18\+|porn|erotic)\b/i.test(`${item.categoryName} ${item.name}`)) continue;
      if (EXCLUDED_NON_ASIAN_NOW_RE.test(`${item.categoryName} ${item.name}`)) continue;
      const normName = normalizeAsianChannelGroupingKey(item.name);
      if (!normName || normName.length < 2) continue;
      if (cleanQ && !normName.includes(cleanQ) && !item.categoryName.toLowerCase().includes(cleanQ)) {
        continue;
      }
      const lang = (item.langTag as ProviderTrackLang) || inferProviderTrackLang(item.categoryName, item.name);
      if (langFilter && langFilter !== 'ALL' && lang !== langFilter) continue;

      const quality = inferProviderQualityMeta(item.name, item.categoryName);
      const isHevcOr4k =
        /\b(?:hevc|h\.?265|x265)\b/i.test(`${item.categoryName} ${item.name}`) ||
        quality.tier === '4k';
      const isSportsOrEs =
        lang === 'ES' ||
        lang === 'HK' ||
        lang === 'TW' ||
        lang === 'ZH' ||
        /\b(?:dazn|movistar|laliga|champions|eurosport|tnt|sky\s*sports|la\s*1|antena|telecinco|cuatro|lasexta|elta|hami|cctv)\b/i.test(
          `${item.categoryName} ${item.name}`
        );
      const effectiveQualityScore = isHevcOr4k ? 140 : quality.score;
      const rank =
        (lang === 'ES' ? 650 : lang === 'HK' || lang === 'TW' || lang === 'ZH' ? 420 : isSportsOrEs ? 300 : 0) +
        effectiveQualityScore +
        getProviderReliabilityScore(cat.providerId);
      const bucketKey = `${lang}:${normName}`;

      const existing = buckets.get(bucketKey);
      if (!existing) {
        buckets.set(bucketKey, {
          normKey: bucketKey,
          bestScore: rank,
          bestItem: item,
          bestLang: lang,
          bestQuality: quality,
          variants: [{ item, lang, quality, rank }],
        });
      } else {
        existing.variants.push({ item, lang, quality, rank });
        if (rank > existing.bestScore) {
          existing.bestScore = rank;
          existing.bestItem = item;
          existing.bestLang = lang;
          existing.bestQuality = quality;
        }
      }
    }
  }

  const sortedBuckets = Array.from(buckets.values())
    .sort((a, b) => b.bestScore - a.bestScore || b.variants.length - a.variants.length)
    .slice(0, limit);

  const result = sortedBuckets.map((bucket, idx) => {
    const dedupedVariants: typeof bucket.variants = [];
    const seenVariantKey = new Set<string>();
    for (const v of [...bucket.variants].sort((a, b) => b.rank - a.rank)) {
      const vKey = `${v.item.providerId}:${v.quality.qualityLabel}:${v.lang}`;
      if (seenVariantKey.has(vKey)) continue;
      seenVariantKey.add(vKey);
      dedupedVariants.push(v);
      if (dedupedVariants.length >= 16) break;
    }

    const primary = bucket.bestItem;
    const { countryCode, category } = inferProviderChannelCountryAndCategory(
      primary.name,
      primary.categoryName,
      bucket.bestLang
    );
    const cleanMark = primary.name
      .replace(/^\[[^\]]+\]\s*/g, '')
      .replace(/\b(?:4k|uhd|fhd|hd|sd|es|esp|spain)\b/gi, '')
      .trim()
      .slice(0, 3)
      .toUpperCase();

    return {
      id: `prov-${bucket.bestLang.toLowerCase()}-${primary.providerId}-${primary.streamId}`,
      dial: 700 + idx,
      name: primary.name.replace(/^\[[^\]]+\]\s*/g, '').trim() || primary.name,
      shortMark: cleanMark || 'TV',
      brandTone: bucket.bestQuality.tier === '4k' ? '#F59E0B' : '#7C3AED',
      logoUrl: primary.logo || undefined,
      network: `${primary.providerName} · ${bucket.bestQuality.qualityLabel}`,
      category,
      quality: bucket.bestQuality.qualityLabel,
      description: `${bucket.bestQuality.qualityLabel} · ${bucket.bestLang} · ${dedupedVariants.length} fuente${dedupedVariants.length > 1 ? 's' : ''}`,
      countryCode,
      sourceHub: 'xtream' as const,
      channels: dedupedVariants.map((v, vIdx) => ({
        id: `${v.item.id}-m${vIdx}`,
        label: `${v.item.providerName} · ${v.quality.qualityLabel}`,
        lang: v.lang,
        quality: v.quality.qualityLabel,
        sourceUrl: v.item.playbackUrl,
        resolvedStreamUrl: v.item.playbackUrl,
        resolverType: 'tdt_hls' as const,
      })),
    };
  });

  if (unifiedBestQualityLiveCache.size >= 24) {
    const oldestKey = unifiedBestQualityLiveCache.keys().next().value;
    if (oldestKey !== undefined) unifiedBestQualityLiveCache.delete(oldestKey);
  }
  unifiedBestQualityLiveCache.set(cacheKey, {
    sig: catalogSig,
    ts: Date.now(),
    channels: result,
  });

  return result;
}

interface IndexedWarmLiveEntry {
  item: ProviderLiveItem;
  hay: string;
  lang: ProviderTrackLang;
  quality: ProviderQualityMeta;
}

let warmLiveSportsIndexCache: {
  sig: string;
  entries: IndexedWarmLiveEntry[];
  queryCache: Map<string, TrackRecord[]>;
} | null = null;

function getIndexedWarmLiveSportsEntries(catalogs: ProviderCatalogData[]): {
  entries: IndexedWarmLiveEntry[];
  queryCache: Map<string, TrackRecord[]>;
} {
  const sig = catalogs.map((c) => `${c.providerId}:${c.syncedAt || 0}:${c.liveStreams.length}`).join('|');
  if (warmLiveSportsIndexCache && warmLiveSportsIndexCache.sig === sig) {
    return warmLiveSportsIndexCache;
  }
  const entries: IndexedWarmLiveEntry[] = [];
  for (const cat of catalogs) {
    for (const item of cat.liveStreams) {
      if (/[▼●★◆■►]{2}|---.*---|\*{3,}|={3,}/.test(item.name)) continue;
      if (EXCLUDED_NON_ASIAN_NOW_RE.test(`${item.categoryName} ${item.name}`)) continue;
      const hay = normalizeSportsKeywordMatchText(`${item.name} ${item.categoryName}`);
      if (!hay) continue;
      const lang = (item.langTag as ProviderTrackLang) || inferProviderTrackLang(item.categoryName, item.name);
      const quality = inferProviderQualityMeta(item.name, item.categoryName);
      entries.push({ item, hay, lang, quality });
    }
  }
  warmLiveSportsIndexCache = { sig, entries, queryCache: new Map() };
  return warmLiveSportsIndexCache;
}

export function findWarmSportsChannelTracks(
  keywords: string[],
  preferredLangs: string[] = ['ES'],
  limit = 10
): TrackRecord[] {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0 || keywords.length === 0) return [];
  const normKeywords = keywords
    .map((k) => normalizeSportsKeywordMatchText(k))
    .filter((k) => k.length >= 2);
  if (normKeywords.length === 0) return [];

  const prefList = preferredLangs.map((l) => l.toUpperCase());
  const { entries, queryCache } = getIndexedWarmLiveSportsEntries(catalogs);
  const queryKey = `${normKeywords.join('|')}::${prefList.join(',')}::${limit}`;
  const memoized = queryCache.get(queryKey);
  if (memoized) {
    return memoized.map((t) => ({ ...t }));
  }

  const prefSet = new Set(prefList);
  const strictAsianOnly =
    prefSet.size > 0 && Array.from(prefSet).every((l) => l === 'HK' || l === 'TW' || l === 'ZH');
  const candidates: Array<{
    item: ProviderLiveItem;
    lang: ProviderTrackLang;
    quality: ProviderQualityMeta;
    score: number;
  }> = [];

  const asksMotorSports = normKeywords.some((kw) => /\b(?:f1|formula\s*1|moto\s*gp|motogp|moto2|moto3)\b/i.test(kw));
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (strictAsianOnly && !prefSet.has(entry.lang)) continue;
    if (!asksMotorSports && /\b(?:f1|formula\s*1|moto\s*gp|motogp|moto2|moto3)\b/i.test(entry.item.name)) {
      continue;
    }
    const knownHealth = channelHealthMonitor.getTrackHealth(entry.item.playbackUrl);
    if (knownHealth?.status === 'down') continue;
    let keywordScore = 0;
    for (let j = 0; j < normKeywords.length; j++) {
      const kw = normKeywords[j];
      const kwNumMatch = kw.match(/\b([1-9]|1[0-9])\b/);
      const entryNumMatch = entry.hay.match(/\b([1-9]|1[0-9])\b/);
      if (kwNumMatch && entryNumMatch && kwNumMatch[1] !== entryNumMatch[1]) {
        continue;
      }
      if (entry.hay === kw) keywordScore = Math.max(keywordScore, 400);
      else if (entry.hay.includes(kw)) keywordScore = Math.max(keywordScore, 240 + Math.min(80, kw.length * 4));
    }
    if (keywordScore === 0) continue;

    const langBonus = prefSet.has(entry.lang)
      ? 550
      : entry.lang === 'ES'
      ? 420
      : entry.lang === 'HK' || entry.lang === 'TW'
      ? 280
      : 120;
    const providerBonus = getProviderReliabilityScore(entry.item.providerId);
    candidates.push({
      item: entry.item,
      lang: entry.lang,
      quality: entry.quality,
      score: keywordScore + langBonus + entry.quality.score + providerBonus,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const tracks: TrackRecord[] = [];
  for (const c of candidates) {
    if (seen.has(c.item.playbackUrl)) continue;
    seen.add(c.item.playbackUrl);
    tracks.push({
      id: `xt-${c.item.id}`,
      label: `${c.item.name.replace(/^\[[^\]]+\]\s*/g, '').trim()} · ${c.item.providerName}`,
      lang: c.lang,
      quality: c.quality.qualityLabel,
      sourceUrl: c.item.playbackUrl,
      resolvedStreamUrl: c.item.playbackUrl,
      resolverType: 'tdt_hls',
    });
    if (tracks.length >= limit) break;
  }
  if (queryCache.size >= 256) {
    const oldest = queryCache.keys().next().value;
    if (oldest !== undefined) queryCache.delete(oldest);
  }
  queryCache.set(queryKey, tracks);
  return tracks.map((t) => ({ ...t }));
}

export async function findBestWarmProviderStreams(opts: {
  titleHints: string[];
  year?: string;
  mediaType: 'movie' | 'tv';
  season?: number;
  episode?: number;
  preferLang?: string;
  limit?: number;
}): Promise<TrackRecord[]> {
  let catalogs = getAllWarmProviderCatalogs();
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  if (catalogs.length === 0 && !isTestEnv) {
    await Promise.race([
      prewarmAllDefaultProviders().catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 2200)),
    ]);
    catalogs = getAllWarmProviderCatalogs();
  }
  if (catalogs.length === 0) return [];

  const targetHintSet = new Set<string>();
  for (const h of opts.titleHints) {
    const parsed = extractStrictNormalizedVariants(h);
    for (const v of parsed.variants) {
      if (v.length >= 1) targetHintSet.add(v);
    }
  }
  if (targetHintSet.size === 0) return [];

  const targetYear = String(opts.year || '').trim();
  const preferredLang = String(opts.preferLang || 'ES').trim().toUpperCase();
  const limit = opts.limit ?? 14;
  const tracks: TrackRecord[] = [];
  const seenUrls = new Set<string>();

  const scoreLangAndQuality = (
    itemName: string,
    categoryName: string,
    ext: string
  ): { lang: ProviderTrackLang; quality: ProviderQualityMeta; bonus: number } => {
    const lang = inferProviderTrackLang(categoryName, itemName);
    const quality = inferProviderQualityMeta(itemName, categoryName);
    let langBonus = 0;
    if (lang === preferredLang) langBonus = 480;
    else if (lang === 'ES') langBonus = 360;
    else if (lang === 'LAT') langBonus = 180;
    else if (lang === 'VOSE') langBonus = 140;
    else if (lang === 'EN') langBonus = 100;
    else if (lang === 'OTHER') langBonus = -240;

    const cleanExt = String(ext || '').toLowerCase();
    const containerBonus =
      cleanExt === 'm3u8'
        ? 150
        : cleanExt === 'mp4'
        ? 135
        : cleanExt === 'webm'
        ? 60
        : cleanExt === 'mkv' || cleanExt === 'avi'
        ? -20
        : 0;
    return {
      lang,
      quality,
      bonus: langBonus + quality.score + containerBonus,
    };
  };

  if (opts.mediaType === 'movie') {
    const candidates: Array<{
      item: ProviderMovieItem;
      score: number;
      lang: ProviderTrackLang;
      quality: ProviderQualityMeta;
    }> = [];

    for (const cat of catalogs) {
      for (const item of cat.vodStreams) {
        const strict = doesStrictTitleMatch(item.name, item.year, targetHintSet, targetYear);
        if (!strict.matched) continue;
        const meta = scoreLangAndQuality(item.name, item.categoryName, item.ext);
        candidates.push({
          item,
          score: strict.score + meta.bonus,
          lang: meta.lang,
          quality: meta.quality,
        });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    for (const cand of candidates.slice(0, limit)) {
      if (seenUrls.has(cand.item.playbackUrl)) continue;
      seenUrls.add(cand.item.playbackUrl);
      const extUpper = String(cand.item.ext || 'mp4').toUpperCase();
      const formatTag = extUpper === 'MKV' || extUpper === 'AVI' ? ` · ${extUpper}` : extUpper === 'M3U8' ? ' · HLS' : '';
      tracks.push({
        id: `provider-${cand.item.id}`,
        label: `${cand.item.providerName} · ${cand.quality.qualityLabel}${formatTag}`,
        lang: cand.lang,
        quality: cand.quality.qualityLabel,
        sourceUrl: cand.item.playbackUrl,
        resolvedStreamUrl: cand.item.playbackUrl,
        resolverType: cand.item.ext === 'm3u8' ? 'direct_hls' : 'direct_mp4',
      });
    }
    return tracks;
  }

  const season = Number(opts.season || 1);
  const episode = Number(opts.episode || 1);
  const seriesCandidates: Array<{
    item: ProviderSeriesItem;
    score: number;
    lang: ProviderTrackLang;
    quality: ProviderQualityMeta;
  }> = [];

  for (const cat of catalogs) {
    for (const item of cat.seriesList) {
      const strict = doesStrictTitleMatch(item.name, item.year, targetHintSet, targetYear);
      if (!strict.matched) continue;
      const meta = scoreLangAndQuality(item.name, item.categoryName, 'mp4');
      seriesCandidates.push({
        item,
        score: strict.score + meta.bonus,
        lang: meta.lang,
        quality: meta.quality,
      });
    }
  }

  seriesCandidates.sort((a, b) => b.score - a.score);
  const topSeries = seriesCandidates.slice(0, 8);
  const infoResults = await Promise.all(
    topSeries.map(({ item }) =>
      fetchProviderSeriesInfo(item.providerId, item.seriesId).catch(() => null)
    )
  );

  const episodeCandidates: Array<{
    ep: ProviderSeriesEpisodeItem;
    seriesItem: ProviderSeriesItem;
    lang: ProviderTrackLang;
    quality: ProviderQualityMeta;
    score: number;
  }> = [];

  for (let i = 0; i < infoResults.length; i++) {
    const info = infoResults[i];
    const cand = topSeries[i];
    if (!info) continue;
    const seasonEps = info.episodesBySeason[String(season)] || [];
    const ep = seasonEps.find((e) => e.episodeNum === episode);
    if (!ep) continue;
    const epQuality = inferProviderQualityMeta(`${cand.item.name} ${ep.title}`, cand.item.categoryName);
    const meta = scoreLangAndQuality(`${cand.item.name} ${ep.title}`, cand.item.categoryName, ep.ext);
    episodeCandidates.push({
      ep,
      seriesItem: cand.item,
      lang: cand.lang,
      quality: epQuality.score >= cand.quality.score ? epQuality : cand.quality,
      score: cand.score + meta.bonus,
    });
  }

  episodeCandidates.sort((a, b) => b.score - a.score);
  for (const { ep, seriesItem, lang, quality } of episodeCandidates) {
    if (seenUrls.has(ep.playbackUrl)) continue;
    seenUrls.add(ep.playbackUrl);
    const extUpper = String(ep.ext || 'mp4').toUpperCase();
    const formatTag = extUpper === 'MKV' || extUpper === 'AVI' ? ` · ${extUpper}` : extUpper === 'M3U8' ? ' · HLS' : '';
    tracks.push({
      id: `provider-${ep.id}`,
      label: `${seriesItem.providerName} · ${quality.qualityLabel}${formatTag} · ${season}x${String(episode).padStart(2, '0')}`,
      lang,
      quality: quality.qualityLabel,
      sourceUrl: ep.playbackUrl,
      resolvedStreamUrl: ep.playbackUrl,
      resolverType: ep.ext === 'm3u8' ? 'direct_hls' : 'direct_mp4',
    });
    if (tracks.length >= limit) break;
  }

  return tracks;
}

export function injectPriorityXtreamTracksIntoChannels(
  channels: SpanishTdtChannel[]
): SpanishTdtChannel[] {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0 || !Array.isArray(channels) || channels.length === 0) {
    return channels;
  }

  const byChannelId = new Map<string, Array<{ score: number; track: TrackRecord }>>();

  for (const cat of catalogs) {
    const cfg = getDefaultProviderById(cat.providerId);
    const rankedAcc = cfg ? getRotatedAccountOrder(cfg)[0] : undefined;
    const accMeta = rankedAcc
      ? accountMetaMap.get(buildAccountMetaKey(cat.providerId, rankedAcc.account))
      : undefined;
    const freeSlots = accMeta
      ? Math.max(0, (accMeta.maxConnections || 1) - (accMeta.activeCons || 0))
      : 1;

    for (const item of cat.liveStreams) {
      const streamKey = `${cat.providerId}:${item.streamId}`;
      if (DEAD_XTREAM_STREAM_IDS.has(streamKey) || brokenLiveStreamCache.get(streamKey)) {
        continue;
      }
      const targetId = matchPrioritySpanishChannelKey(item.name, item.categoryName);
      if (!targetId) continue;

      const lang =
        (item.langTag as ProviderTrackLang) ||
        inferProviderTrackLang(item.categoryName, item.name);
      const qMeta = inferProviderQualityMeta(item.name, item.categoryName);
      const knownHealth = channelHealthMonitor.getTrackHealth(item.playbackUrl);
      if (knownHealth?.status === 'down') continue;
      const baseScore = scorePriorityLiveTrack({
        name: item.name,
        categoryName: item.categoryName,
        langTag: lang,
        qualityLabel: qMeta.qualityLabel,
        providerScore: getProviderReliabilityScore(cat.providerId),
        freeSlots,
        latencyMs: knownHealth?.latencyMs,
      });
      const isAntena3Shark720 =
        targetId === 'tdt-antena3' &&
        cat.providerId === 'shark-pro' &&
        (qMeta.qualityLabel === '720p HD' ||
          qMeta.qualityLabel === 'HD' ||
          (/\b(?:720p?|hd)\b/i.test(item.name) && !/\b(?:1080|fhd|4k|uhd|2160|sd)\b/i.test(item.name)));
      const isLasextaUltra4k =
        targetId === 'tdt-lasexta' &&
        cat.providerId === 'ultra-vip' &&
        (qMeta.qualityLabel === '4K UHD' || /\b(?:4k|uhd|2160)\b/i.test(`${item.name} ${item.categoryName}`));
      const score = baseScore + (isAntena3Shark720 || isLasextaUltra4k ? 50_000 : 0);

      const list = byChannelId.get(targetId) || [];
      list.push({
        score,
        track: {
          id: `xt-prio-${item.id}`,
          label: `${item.providerName} · ${qMeta.qualityLabel}`,
          lang,
          quality: qMeta.qualityLabel,
          sourceUrl: item.playbackUrl,
          resolvedStreamUrl: item.playbackUrl,
          resolverType: 'tdt_hls',
        },
      });
      byChannelId.set(targetId, list);
    }
  }

  if (byChannelId.size === 0) return channels;

  return channels.map((ch) => {
    const extra = byChannelId.get(ch.id);
    if (!extra || extra.length === 0) return ch;
    const sortedExtra = [...extra].sort((a, b) => b.score - a.score);
    const existingUrls = new Set(ch.channels.map((tr) => tr.sourceUrl));
    const seenProviderSlot = new Set<string>(
      ch.channels.map((tr) => `${tr.label.toLowerCase()}|${(tr.lang || 'ES').toUpperCase()}`)
    );
    const uniqueExtras: TrackRecord[] = [];
    for (const entry of sortedExtra) {
      const tr = entry.track;
      if (existingUrls.has(tr.sourceUrl)) continue;
      const slotKey = `${tr.label.toLowerCase()}|${(tr.lang || 'ES').toUpperCase()}`;
      if (seenProviderSlot.has(slotKey)) continue;
      existingUrls.add(tr.sourceUrl);
      seenProviderSlot.add(slotKey);
      uniqueExtras.push(tr);
      if (uniqueExtras.length >= 6) break;
    }
    if (uniqueExtras.length === 0) return ch;
    const isPriorityDirect =
      ch.id.startsWith('dazn-') ||
      ch.id.startsWith('mplus-') ||
      ch.id === 'tdt-antena3' ||
      ch.id === 'tdt-lasexta' ||
      ch.id === 'tdt-telecinco' ||
      ch.id === 'tdt-cuatro';
    if (!isPriorityDirect) {
      return {
        ...ch,
        channels: [...ch.channels, ...uniqueExtras],
      };
    }
    const fastNativeExisting = ch.channels.filter(
      (tr) => tr.resolverType !== 'web_embed' && tr.resolverType !== 'sports_channel'
    );
    const webEmbedExisting = ch.channels.filter(
      (tr) => tr.resolverType === 'web_embed' || tr.resolverType === 'sports_channel'
    );
    return {
      ...ch,
      channels: [...fastNativeExisting, ...uniqueExtras, ...webEmbedExisting],
    };
  });
}

async function readUpstreamHeadChunkValid(upstream: Response, timeoutMs = 2_200): Promise<boolean> {
  if (!upstream.body) return false;
  const reader = upstream.body.getReader();
  try {
    const first = await Promise.race([
      reader.read(),
      new Promise<{ done: true; value: undefined }>((resolve) =>
        setTimeout(() => resolve({ done: true, value: undefined }), timeoutMs)
      ),
    ]);
    if (first.done || !first.value || first.value.byteLength < 16) {
      return false;
    }
    const sample = Buffer.from(first.value.subarray(0, Math.min(96, first.value.byteLength)))
      .toString('utf8')
      .trimStart()
      .toLowerCase();
    if (
      sample.startsWith('<!doc') ||
      sample.startsWith('<html') ||
      sample.startsWith('{"') ||
      sample.startsWith('404 ') ||
      sample.startsWith('error')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  } finally {
    void reader.cancel().catch(() => {});
  }
}

export async function probeProviderStreamAlive(playbackUrl: string): Promise<boolean> {
  const m = String(playbackUrl || '')
    .trim()
    .match(/^\/api\/providers\/(vod|series-stream|live)\/([^/]+)\/([a-zA-Z0-9_-]+)(?:\.([a-z0-9]+))?/i);
  if (!m) return true;

  const routeKind = m[1].toLowerCase();
  const providerId = decodeURIComponent(m[2]);
  const streamId = decodeURIComponent(m[3]);
  const ext = sanitizeExt(m[4], routeKind === 'live' ? 'm3u8' : 'mp4');
  const cacheKey = `${routeKind}:${providerId}:${streamId}.${ext}`;
  const cachedAlive = probeAliveCache.get(cacheKey);
  if (typeof cachedAlive === 'boolean') return cachedAlive;

  const provider = getDefaultProviderById(providerId);
  if (!provider) return false;

  if (routeKind === 'live') {
    const manifest = await resolveProviderLiveManifest(providerId, streamId).catch(() => null);
    const ok = Boolean(manifest);
    probeAliveCache.set(cacheKey, ok);
    return ok;
  }

  const upstreamKind = routeKind === 'vod' ? 'movie' : 'series';
  const cleanOrigin = provider.baseUrl.replace(/\/+$/, '');
  const referer = `${cleanOrigin}/`;

  for (const { account, index } of getRotatedAccountOrder(provider)) {
    const u = encodeURIComponent(account.username);
    const p = encodeURIComponent(account.password);
    const targetUrl = `${cleanOrigin}/${upstreamKind}/${u}/${p}/${encodeURIComponent(streamId)}.${ext}`;
    try {
      await assertSafeProxyUrl(targetUrl);
      if (ext === 'm3u8') {
        const loaded = await fetchProviderPlaylistText(targetUrl, referer, 2200).catch(() => null);
        if (loaded && loaded.text) {
          activeAccountIndexMap.set(provider.id, index);
          recordAccountSuccessMeta(provider.id, account);
          probeAliveCache.set(cacheKey, true);
          return true;
        }
        if (loaded?.rejectedAuth) {
          markAccountCooldown(provider.id, account);
        }
        continue;
      }

      const upstream = await streamingFetch(targetUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'IPTVSmartersPlayer',
          Accept: '*/*',
          Referer: referer,
          Range: 'bytes=0-65535',
        },
        timeoutMs: 2600,
      });
      if (
        upstream.status === 401 ||
        upstream.status === 403 ||
        upstream.status === 404 ||
        upstream.status === 407 ||
        upstream.status === 429
      ) {
        void upstream.body?.cancel().catch(() => {});
        markAccountCooldown(
          provider.id,
          account,
          upstream.status === 407 || upstream.status === 429 ? 45_000 : ACCOUNT_COOLDOWN_MS
        );
        continue;
      }
      const ct = String(upstream.headers.get('content-type') || '').toLowerCase();
      if ((!upstream.ok && upstream.status !== 206) || ct.includes('text/html') || ct.includes('application/json')) {
        void upstream.body?.cancel().catch(() => {});
        continue;
      }
      const hasValidBytes = await readUpstreamHeadChunkValid(upstream, 2_200);
      if (hasValidBytes) {
        activeAccountIndexMap.set(provider.id, index);
        recordAccountSuccessMeta(provider.id, account);
        probeAliveCache.set(cacheKey, true);
        return true;
      }
    } catch {
      // rotate to next account
    }
  }

  probeAliveCache.set(cacheKey, false);
  return false;
}

export async function fetchProviderSeriesInfo(
  providerId: string,
  seriesId: string
): Promise<ProviderSeriesInfoResult | null> {
  const provider = getDefaultProviderById(providerId);
  const cleanSeriesId = String(seriesId || '').trim();
  if (!provider || !/^[a-zA-Z0-9_-]{1,32}$/.test(cleanSeriesId)) return null;

  const cacheKey = `${providerId}:${cleanSeriesId}`;
  const cachedInfo = seriesInfoCache.get(cacheKey);
  if (cachedInfo) return cachedInfo;

  const orderedAccounts = getRotatedAccountOrder(provider);
  for (const { account, index } of orderedAccounts) {
    try {
      const res = await fetchXtreamJsonAction(provider.baseUrl, account, 'get_series_info', {
        series_id: cleanSeriesId,
      });
      if (!res.ok || !res.data || typeof res.data !== 'object') continue;
      const raw = res.data as {
        info?: Record<string, unknown>;
        episodes?: Record<string, unknown[]>;
      };
      if (!raw.episodes || typeof raw.episodes !== 'object') continue;

      activeAccountIndexMap.set(provider.id, index);
      const episodesBySeason: Record<string, ProviderSeriesEpisodeItem[]> = {};
      const seasonNums: number[] = [];

      for (const [seasonKey, epList] of Object.entries(raw.episodes)) {
        if (!Array.isArray(epList)) continue;
        const seasonNum = Number(seasonKey) || 1;
        const normalizedEps: ProviderSeriesEpisodeItem[] = [];
        for (const epRaw of epList) {
          if (!epRaw || typeof epRaw !== 'object') continue;
          const ep = epRaw as Record<string, unknown>;
          const episodeId = String(ep.id ?? '').trim();
          if (!episodeId) continue;
          const epInfo = (ep.info && typeof ep.info === 'object' ? ep.info : {}) as Record<
            string,
            unknown
          >;
          const ext = sanitizeExt(ep.container_extension, 'mp4');
          const episodeNum = Number(ep.episode_num ?? 0) || normalizedEps.length + 1;
          const rawSubs = Array.isArray(ep.subtitles)
            ? ep.subtitles
            : Array.isArray(epInfo.subtitles)
            ? epInfo.subtitles
            : [];
          const normalizedSubs: Array<{ lang: string; label: string; url: string }> = [];
          for (const subRaw of rawSubs) {
            if (!subRaw || typeof subRaw !== 'object') continue;
            const sr = subRaw as Record<string, unknown>;
            const subUrl = String(sr.url ?? sr.file ?? sr.path ?? '').trim();
            if (!/^https?:\/\//i.test(subUrl)) continue;
            const subLang = String(sr.lang ?? sr.language ?? 'ES').trim().toUpperCase() || 'ES';
            const subLabel = String(sr.label ?? sr.name ?? subLang).trim() || subLang;
            normalizedSubs.push({
              lang: subLang,
              label: subLabel,
              url: `/api/subtitles/proxy?url=${encodeURIComponent(subUrl)}`,
            });
          }
          normalizedEps.push({
            id: `${provider.id}-ep-${episodeId}`,
            episodeId,
            season: seasonNum,
            episodeNum,
            title: String(ep.title ?? `Episodio ${episodeNum}`).trim(),
            duration: String(epInfo.duration ?? '').trim(),
            poster: sanitizeProviderArtworkUrl(epInfo.movie_image ?? raw.info?.cover),
            ext,
            playbackUrl: `/api/providers/series-stream/${encodeURIComponent(
              provider.id
            )}/${encodeURIComponent(episodeId)}.${ext}`,
            ...(normalizedSubs.length > 0 ? { subtitles: normalizedSubs } : {}),
          });
        }
        if (normalizedEps.length > 0) {
          normalizedEps.sort((a, b) => a.episodeNum - b.episodeNum);
          episodesBySeason[String(seasonNum)] = normalizedEps;
          seasonNums.push(seasonNum);
        }
      }

      seasonNums.sort((a, b) => a - b);
      const result: ProviderSeriesInfoResult = {
        providerId: provider.id,
        providerName: provider.name,
        seriesId: cleanSeriesId,
        title: String(raw.info?.name ?? 'Serie').trim(),
        poster: sanitizeProviderArtworkUrl(raw.info?.cover),
        plot: String(raw.info?.plot ?? '').trim(),
        seasons: seasonNums,
        episodesBySeason,
      };
      seriesInfoCache.set(cacheKey, result);
      return result;
    } catch {
      // rotate
    }
  }
  return null;
}

export function rewriteProviderPlaylist(
  manifestText: string,
  baseUrl: string,
  referer: string,
  originPrefix = '',
  prefetchLiveSegment = false
): string {
  const lines = manifestText.split(/\r?\n/);
  let nextIsPlaylist = false;
  const now = Date.now();
  const out: string[] = [];
  const writtenSegmentTokens: Array<{ token: string; rawUrl: string; referer: string }> = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('#')) {
      if (trimmed.startsWith('#EXT-X-STREAM-INF')) nextIsPlaylist = true;
      const absSuffix = originPrefix ? '?abs=1' : '';
      if (trimmed.includes('URI="')) {
        const replaced = rawLine.replace(/URI="([^"]+)"/g, (_m, uriVal) => {
          try {
            const absUri = new URL(uriVal, baseUrl).href;
            const token = createOpaqueToken(absUri);
            if (trimmed.startsWith('#EXT-X-MEDIA') || /\.m3u8(\?|$)/i.test(absUri)) {
              opaqueSubPlaylistCache.set(token, { rawUrl: absUri, referer, ts: now });
              return `URI="${originPrefix}/api/providers/sub/${token}.m3u8${absSuffix}"`;
            }
            opaqueSegmentCache.set(token, { rawUrl: absUri, referer, ts: now });
            return `URI="${originPrefix}/api/providers/seg/${token}.bin"`;
          } catch {
            return _m;
          }
        });
        out.push(replaced);
        continue;
      }
      out.push(rawLine);
      continue;
    }

    try {
      const absUrl = new URL(trimmed, baseUrl).href;
      const isPlaylist = nextIsPlaylist || /\.m3u8(\?|$)/i.test(absUrl);
      nextIsPlaylist = false;
      const token = createOpaqueToken(absUrl);
      const absSuffix = originPrefix ? '?abs=1' : '';
      if (isPlaylist) {
        opaqueSubPlaylistCache.set(token, { rawUrl: absUrl, referer, ts: now });
        out.push(`${originPrefix}/api/providers/sub/${token}.m3u8${absSuffix}`);
      } else {
        const extMatch = absUrl.match(/\.(m4s|mp4|aac|ts)(\?|$)/i);
        const ext = extMatch ? extMatch[1].toLowerCase() : 'ts';
        opaqueSegmentCache.set(token, { rawUrl: absUrl, referer, ts: now });
        writtenSegmentTokens.push({ token, rawUrl: absUrl, referer });
        out.push(`${originPrefix}/api/providers/seg/${token}.${ext}`);
      }
    } catch {
      nextIsPlaylist = false;
      out.push(rawLine);
    }
  }

  if (prefetchLiveSegment && writtenSegmentTokens.length > 0) {
    const targetSeg = writtenSegmentTokens[writtenSegmentTokens.length - 1];
    prefetchProviderSegmentBuffer(targetSeg.token, targetSeg.rawUrl, targetSeg.referer).catch(() => {});
  }

  return out.join('\n') + '\n';
}

async function prefetchProviderSegmentBuffer(
  token: string,
  rawUrl: string,
  referer: string
): Promise<void> {
  if (
    prefetchedProviderSegmentCache.get(token) ||
    inFlightProviderSegmentPrefetch.has(token)
  ) {
    return;
  }
  inFlightProviderSegmentPrefetch.add(token);
  try {
    await assertSafeProxyUrl(rawUrl);
    const res = await streamingFetch(rawUrl, {
      headers: {
        'User-Agent': 'IPTVSmartersPlayer',
        Accept: '*/*',
        Referer: referer,
      },
      timeoutMs: 3_500,
    }).catch(() => null);
    if (!res || !res.ok) return;
    const cl = Number(res.headers.get('content-length') || 0);
    if (cl > 4 * 1024 * 1024) {
      void res.body?.cancel().catch(() => {});
      return;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 0 && buf.length <= 4 * 1024 * 1024) {
      prefetchedProviderSegmentCache.set(token, {
        status: res.status,
        contentType: res.headers.get('content-type') || 'video/mp2t',
        buffer: buf,
      });
    }
  } catch {
    // non-fatal warm-up
  } finally {
    inFlightProviderSegmentPrefetch.delete(token);
  }
}

async function fetchProviderPlaylistText(
  targetUrl: string,
  referer: string,
  timeoutMs = 2400
): Promise<{ text: string; baseUrl: string; rejectedAuth?: boolean; status?: number } | null> {
  await assertSafeProxyUrl(targetUrl);
  const headers: Record<string, string> = {
    Accept: '*/*',
    Referer: referer,
    'User-Agent': 'IPTVSmartersPlayer',
  };

  let httpResponded = false;
  try {
    const res = await streamingFetch(targetUrl, { headers, timeoutMs });
    httpResponded = true;
    if (
      res.status === 401 ||
      res.status === 403 ||
      res.status === 404 ||
      res.status === 407 ||
      res.status === 429 ||
      res.status === 509
    ) {
      void res.body?.cancel().catch(() => {});
      return { text: '', baseUrl: targetUrl, rejectedAuth: true, status: res.status };
    }
    if (res.ok) {
      const text = await res.text();
      if (text.includes('#EXTM3U') && !/nosignal|<!doctype|<html/i.test(text)) {
        const finalUrl = res.url || targetUrl;
        await assertSafeProxyUrl(finalUrl);
        return { text, baseUrl: finalUrl };
      }
      return { text: '', baseUrl: targetUrl, rejectedAuth: false, status: res.status };
    }
    void res.body?.cancel().catch(() => {});
    return { text: '', baseUrl: targetUrl, rejectedAuth: false, status: res.status };
  } catch {
    // fallback to curl only on network/TLS failure
  }

  if (httpResponded) return null;

  const fb = await curlGetText(targetUrl, headers, 2, false, true).catch(() => ({
    text: '',
    effectiveUrl: targetUrl,
  }));
  if (fb.text && fb.text.includes('#EXTM3U') && !/nosignal|<!doctype|<html/i.test(fb.text)) {
    const finalUrl = fb.effectiveUrl || targetUrl;
    await assertSafeProxyUrl(finalUrl);
    return { text: fb.text, baseUrl: finalUrl };
  }
  return null;
}

export async function resolveProviderLiveManifest(
  providerId: string,
  streamId: string,
  originPrefix = ''
): Promise<string | null> {
  const provider = getDefaultProviderById(providerId);
  const cleanId = String(streamId || '').replace(/\.m3u8$/i, '').trim();
  if (!provider || !/^[a-zA-Z0-9_-]{1,32}$/.test(cleanId)) return null;
  if (DEAD_XTREAM_STREAM_IDS.has(`${provider.id}:${cleanId}`)) return null;

  const cacheKey = `${providerId}:${cleanId}:${originPrefix}`;
  const cachedManifest = liveManifestResponseCache.get(cacheKey);
  if (cachedManifest) return cachedManifest;

  const existingInFlight = inFlightLiveManifestMap.get(cacheKey);
  if (existingInFlight) return existingInFlight;

  const task = (async (): Promise<string | null> => {
    const startedAt = Date.now();
    const resolveDeadline = startedAt + 11_500;
    const feedbackTrackUrl = `/api/providers/live/${provider.id}/${cleanId}.m3u8`;
    const cleanOrigin = provider.baseUrl.replace(/\/+$/, '');
    const referer = `${cleanOrigin}/`;
    const idEnc = encodeURIComponent(cleanId);
    const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
    const preferredProto = chooseLiveStreamProtocol(
      provider.id,
      providerLiveProtoPreference.get(provider.id)
    );

    const recordSuccess = (manifest: string) => {
      if (!isTestEnv) {
        channelHealthMonitor.recordPlaybackFeedback(feedbackTrackUrl, {
          startupMs: Math.max(1, Date.now() - startedAt),
          failed: false,
        });
      }
      return manifest;
    };

    const applyRejectedCooldown = (account: XtreamAccountCredential, status?: number) => {
      markAccountCooldown(
        provider.id,
        account,
        status === 407 || status === 429 || status === 509 ? 45_000 : ACCOUNT_COOLDOWN_MS
      );
    };

    const rotatedAccounts = getRotatedAccountOrder(provider).slice(0, 4);
    for (let attemptIdx = 0; attemptIdx < rotatedAccounts.length; attemptIdx++) {
      const { account, index } = rotatedAccounts[attemptIdx];
      if (Date.now() > resolveDeadline) break;
      const u = encodeURIComponent(account.username);
      const p = encodeURIComponent(account.password);
      const tsUrl = `${cleanOrigin}/live/${u}/${p}/${idEnc}.ts`;
      await assertSafeProxyUrl(tsUrl);

      const warmPath = getActiveDvbSessionPath(tsUrl, 'hd');
      if (warmPath) {
        const warmManifest = readLiveDvbPlaylistForIptv(warmPath, originPrefix);
        if (warmManifest) {
          activeAccountIndexMap.set(provider.id, index);
          recordAccountSuccessMeta(provider.id, account);
          return recordSuccess(warmManifest);
        }
      }

      const accMeta = accountMetaMap.get(buildAccountMetaKey(provider.id, account));
      const accountIsCooling = Boolean(accMeta?.cooldownUntil && accMeta.cooldownUntil > Date.now());
      const m3u8Url = `${cleanOrigin}/live/${u}/${p}/${idEnc}.m3u8`;
      let m3u8AttemptedAndFailed = false;

      if (preferredProto === 'm3u8' || accountIsCooling) {
        const m3u8Timeout = isTestEnv
          ? 1800
          : accountIsCooling
          ? 1400
          : attemptIdx === 0
          ? 2200
          : 1600;
        const loaded = await fetchProviderPlaylistText(
          m3u8Url,
          referer,
          m3u8Timeout
        ).catch(() => null);
        if (loaded && loaded.text) {
          activeAccountIndexMap.set(provider.id, index);
          recordAccountSuccessMeta(provider.id, account);
          providerLiveProtoPreference.set(provider.id, 'm3u8');
          const isMasterManifest = loaded.text.includes('#EXT-X-STREAM-INF');
          const rewritten = rewriteProviderPlaylist(
            loaded.text,
            loaded.baseUrl,
            referer,
            originPrefix,
            !isTestEnv && !isMasterManifest
          );
          if (isMasterManifest) {
            liveManifestResponseCache.set(cacheKey, rewritten);
          }
          return recordSuccess(rewritten);
        }
        m3u8AttemptedAndFailed = true;
        if (loaded?.rejectedAuth) {
          applyRejectedCooldown(account, loaded.status);
          continue;
        }
      }

      if (!isTestEnv && Date.now() <= resolveDeadline - 800) {
        const dvbPath = await ensureLiveDvbCleanHlsSession(tsUrl, 'hd', referer).catch(() => null);
        if (dvbPath) {
          const tsManifest = readLiveDvbPlaylistForIptv(dvbPath, originPrefix);
          if (tsManifest) {
            activeAccountIndexMap.set(provider.id, index);
            recordAccountSuccessMeta(provider.id, account);
            if (preferredProto === 'ts' || m3u8AttemptedAndFailed) {
              providerLiveProtoPreference.set(provider.id, 'ts');
            }
            return recordSuccess(tsManifest);
          }
        }
      }

      if (preferredProto === 'ts' && !accountIsCooling && Date.now() <= resolveDeadline) {
        const loaded = await fetchProviderPlaylistText(
          m3u8Url,
          referer,
          isTestEnv ? 2200 : 1500
        ).catch(() => null);
        if (loaded && loaded.text) {
          activeAccountIndexMap.set(provider.id, index);
          recordAccountSuccessMeta(provider.id, account);
          providerLiveProtoPreference.set(provider.id, 'm3u8');
          const isMasterManifest = loaded.text.includes('#EXT-X-STREAM-INF');
          const rewritten = rewriteProviderPlaylist(
            loaded.text,
            loaded.baseUrl,
            referer,
            originPrefix,
            !isTestEnv && !isMasterManifest
          );
          if (isMasterManifest) {
            liveManifestResponseCache.set(cacheKey, rewritten);
          }
          return recordSuccess(rewritten);
        }
        if (loaded?.rejectedAuth) {
          applyRejectedCooldown(account, loaded.status);
          continue;
        }
      }

      // Cool down unresponsive account briefly so subsequent polls immediately rotate to a healthy one
      markAccountCooldown(provider.id, account, 20_000);
    }

    if (!isTestEnv) {
      channelHealthMonitor.recordPlaybackFeedback(feedbackTrackUrl, { failed: true });
    }
    return null;
  })();

  inFlightLiveManifestMap.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightLiveManifestMap.delete(cacheKey);
  }
}

export async function resolveProviderSubPlaylist(
  tokenWithExt: string,
  originPrefix = ''
): Promise<string | null> {
  const token = String(tokenWithExt || '').replace(/\.m3u8$/i, '').trim();
  const entry = opaqueSubPlaylistCache.get(token);
  if (!entry) return null;
  const loaded = await fetchProviderPlaylistText(entry.rawUrl, entry.referer, 1200).catch(() => null);
  if (!loaded || !loaded.text) return null;
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  return rewriteProviderPlaylist(
    loaded.text,
    loaded.baseUrl,
    entry.referer,
    originPrefix,
    !isTestEnv && !loaded.text.includes('#EXT-X-STREAM-INF')
  );
}

export async function fetchProviderOpaqueSegment(
  tokenWithExt: string,
  rangeHeader?: string
): Promise<{ status: number; contentType: string; buffer: Buffer } | null> {
  const token = String(tokenWithExt || '').replace(/\.[a-z0-9]+$/i, '').trim();
  if (!rangeHeader) {
    const cachedSeg = prefetchedProviderSegmentCache.get(token);
    if (cachedSeg) {
      prefetchedProviderSegmentCache.delete(token);
      return cachedSeg;
    }
  }
  const entry = opaqueSegmentCache.get(token);
  if (!entry) return null;

  await assertSafeProxyUrl(entry.rawUrl);
  const headers: Record<string, string> = {
    'User-Agent': 'IPTVSmartersPlayer',
    Accept: '*/*',
    Referer: entry.referer,
  };
  if (rangeHeader) headers['Range'] = rangeHeader;

  try {
    const res = await streamingFetch(entry.rawUrl, { headers, timeoutMs: 12_000 });
    if (res.ok || res.status === 206) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 0) {
        return {
          status: res.status,
          contentType: res.headers.get('content-type') || 'video/mp2t',
          buffer: buf,
        };
      }
    }
  } catch {
    // curl fallback
  }

  const curlRes = await curlGetBufferWithStatus(entry.rawUrl, headers, 12).catch(() => ({
    buf: Buffer.alloc(0),
    status: 502,
  }));
  if (curlRes.buf.length > 0 && curlRes.status >= 200 && curlRes.status < 400) {
    return {
      status: curlRes.status,
      contentType: 'video/mp2t',
      buffer: curlRes.buf,
    };
  }
  return null;
}

async function probeVodCodecCached(
  cacheKey: string,
  targetUrl: string,
  referer: string
): Promise<ProbedVodCodec | null> {
  const cached = vodCodecProbeCache.get(cacheKey);
  if (cached) return cached;
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST) || !FFPROBE_BIN) return null;
  try {
    const { stdout } = await execFileAsync(
      FFPROBE_BIN,
      [
        '-v',
        'quiet',
        '-print_format',
        'json',
        '-show_streams',
        '-user_agent',
        'IPTVSmartersPlayer',
        '-headers',
        `Referer: ${referer}\r\n`,
        targetUrl,
      ],
      { timeout: 2_300, maxBuffer: 256 * 1024 }
    );
    const parsed = JSON.parse(stdout) as { streams?: Array<{ codec_type?: string; codec_name?: string }> };
    const streams = Array.isArray(parsed?.streams) ? parsed.streams : [];
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const audioStream = streams.find((s) => s.codec_type === 'audio');
    const videoCodec = String(videoStream?.codec_name || '').toLowerCase();
    const audioCodec = String(audioStream?.codec_name || '').toLowerCase();
    const strategy = decideVodPlaybackStrategy('mp4', {
      videoCodec,
      audioCodec,
      compatibleDirect: false,
    });
    const info: ProbedVodCodec = {
      videoCodec,
      audioCodec,
      compatibleDirect: strategy === 'direct_range',
    };
    vodCodecProbeCache.set(cacheKey, info);
    return info;
  } catch {
    return null;
  }
}

export async function streamProviderVodOrSeries(
  req: express.Request,
  res: express.Response,
  kind: 'movie' | 'series',
  providerId: string,
  rawIdWithExt: string,
  originPrefix = ''
): Promise<void> {
  const reqId = getOrCreateRequestId(req);
  const provider = getDefaultProviderById(providerId);
  const cleaned = String(rawIdWithExt || '').trim();
  const match = cleaned.match(/^([a-zA-Z0-9_-]{1,32})(?:\.([a-zA-Z0-9]{2,5}))?$/);
  if (!provider || !match) {
    res.status(404).json({ success: false, error: 'Contenido no disponible' });
    return;
  }

  const streamId = match[1];
  const ext = sanitizeExt(match[2], 'mp4');
  const cleanOrigin = provider.baseUrl.replace(/\/+$/, '');
  const referer = `${cleanOrigin}/`;

  if (ext === 'm3u8') {
    for (const { account, index } of getRotatedAccountOrder(provider)) {
      const u = encodeURIComponent(account.username);
      const p = encodeURIComponent(account.password);
      const targetUrl = `${cleanOrigin}/${kind}/${u}/${p}/${encodeURIComponent(streamId)}.m3u8`;
      const loaded = await fetchProviderPlaylistText(targetUrl, referer, 3500).catch(() => null);
      if (loaded && loaded.text) {
        activeAccountIndexMap.set(provider.id, index);
        recordAccountSuccessMeta(provider.id, account);
        const manifest = rewriteProviderPlaylist(loaded.text, loaded.baseUrl, referer, originPrefix, false);
        applyProxyCorsHeaders(res, reqId);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).send(manifest);
        return;
      }
      if (loaded?.rejectedAuth) {
        markAccountCooldown(
          provider.id,
          account,
          loaded.status === 407 || loaded.status === 429 ? 45_000 : ACCOUNT_COOLDOWN_MS
        );
      }
    }
    res.status(502).json({ success: false, error: 'Stream no disponible temporalmente' });
    return;
  }

  const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : '';
  const contentTypeFallback =
    ext === 'mkv'
      ? 'video/x-matroska'
      : ext === 'webm'
      ? 'video/webm'
      : ext === 'ts'
      ? 'video/mp2t'
      : 'video/mp4';

  const probeCacheKey = `${providerId}:${kind}:${streamId}.${ext}`;
  const forceRemux = req.query.remux === '1';
  let strategy = forceRemux
    ? 'ffmpeg_remux_aac'
    : decideVodPlaybackStrategy(ext, vodCodecProbeCache.get(probeCacheKey) || null);

  if (
    req.method !== 'HEAD' &&
    req.query.raw !== '1' &&
    !forceRemux &&
    ext === 'mp4' &&
    !vodCodecProbeCache.get(probeCacheKey)
  ) {
    const firstAcc = getRotatedAccountOrder(provider)[0];
    if (firstAcc) {
      const probeTarget = `${cleanOrigin}/${kind}/${encodeURIComponent(
        firstAcc.account.username
      )}/${encodeURIComponent(firstAcc.account.password)}/${encodeURIComponent(streamId)}.${ext}`;
      try {
        await assertSafeProxyUrl(probeTarget);
        const probed = await probeVodCodecCached(probeCacheKey, probeTarget, referer);
        if (probed) {
          strategy = decideVodPlaybackStrategy(ext, probed);
        }
      } catch {
        // fallback cleanly to default strategy
      }
    }
  }

  if (strategy !== 'direct_range' && req.method !== 'HEAD' && req.query.raw !== '1') {
    const rawSeek = Number(req.query.t);
    const seekSec = Number.isFinite(rawSeek) && rawSeek > 0 && rawSeek <= 43200 ? Math.floor(rawSeek) : 0;

    // Avoid opening duplicate preflight sockets on 1-connection Xtream accounts: spawn FFmpeg directly on the rotated account.
    for (const { account, index } of getRotatedAccountOrder(provider)) {
      if (req.destroyed || res.writableEnded) return;
      const u = encodeURIComponent(account.username);
      const p = encodeURIComponent(account.password);
      const targetUrl = `${cleanOrigin}/${kind}/${u}/${p}/${encodeURIComponent(streamId)}.${ext}`;
      try {
        await assertSafeProxyUrl(targetUrl);
      } catch {
        continue;
      }

      const videoArgs =
        strategy === 'ffmpeg_transcode_h264'
          ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p']
          : ['-c:v', 'copy'];

      const outcome = await new Promise<'streamed' | 'failed' | 'aborted'>((resolve) => {
        const ffArgs: string[] = [
          '-hide_banner',
          '-loglevel',
          'error',
          '-user_agent',
          'IPTVSmartersPlayer',
          '-headers',
          `Referer: ${referer}\r\n`,
          '-rw_timeout',
          '8000000',
          '-reconnect',
          '1',
          '-reconnect_streamed',
          '1',
          '-reconnect_delay_max',
          '4',
          ...(seekSec > 0 ? ['-ss', String(seekSec)] : []),
          '-i',
          targetUrl,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          ...videoArgs,
          '-c:a',
          'aac',
          '-ac',
          '2',
          '-b:a',
          '160k',
          '-movflags',
          'frag_keyframe+empty_moov+default_base_moof',
          '-f',
          'mp4',
          'pipe:1',
        ];

        const ff = spawn(FFMPEG_BIN || 'ffmpeg', ffArgs, {
          shell: false,
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        let headersSent = false;
        let settled = false;
        let forceKillTimer: ReturnType<typeof setTimeout> | null = null;

        const killChild = () => {
          try {
            if (!ff.killed) ff.kill('SIGTERM');
          } catch {
            // ignore
          }
          if (!forceKillTimer) {
            forceKillTimer = setTimeout(() => {
              try {
                if (!ff.killed) ff.kill('SIGKILL');
              } catch {
                // ignore
              }
            }, 500);
          }
        };

        const startupTimer = setTimeout(() => {
          if (!headersSent && !settled) {
            settled = true;
            killChild();
            resolve('failed');
          }
        }, 11_000);

        const cleanupListeners = () => {
          clearTimeout(startupTimer);
          if (forceKillTimer) {
            clearTimeout(forceKillTimer);
            forceKillTimer = null;
          }
          req.off('close', onClientClose);
          res.off('close', onClientClose);
          res.off('drain', onResDrain);
        };

        const onClientClose = () => {
          killChild();
          if (!settled) {
            settled = true;
            cleanupListeners();
            resolve('aborted');
          }
        };

        const onResDrain = () => {
          ff.stdout.resume();
        };

        req.on('close', onClientClose);
        res.on('close', onClientClose);
        res.on('drain', onResDrain);

        ff.stdout.on('data', (chunk: Buffer) => {
          if (req.destroyed || res.writableEnded) {
            killChild();
            return;
          }
          if (!headersSent) {
            headersSent = true;
            clearTimeout(startupTimer);
            activeAccountIndexMap.set(provider.id, index);
            recordAccountSuccessMeta(provider.id, account);
            applyProxyCorsHeaders(res, reqId);
            res.setHeader('Content-Type', 'video/mp4');
            res.setHeader('Cache-Control', 'no-store');
            res.status(200);
          }
          if (!res.write(chunk)) {
            ff.stdout.pause();
          }
        });

        ff.stdout.on('end', () => {
          if (headersSent && !res.writableEnded) {
            res.end();
          }
        });

        ff.on('error', () => {
          if (!settled) {
            settled = true;
            cleanupListeners();
            resolve(headersSent ? 'streamed' : 'failed');
          }
        });

        ff.on('close', () => {
          if (headersSent && !res.writableEnded) {
            res.end();
          }
          if (!settled) {
            settled = true;
            cleanupListeners();
            resolve(headersSent ? 'streamed' : 'failed');
          }
        });
      });

      if (outcome === 'streamed' || outcome === 'aborted') {
        return;
      }
    }

    if (!res.writableEnded) {
      res.status(502).json({ success: false, error: 'Stream VOD no disponible temporalmente' });
    }
    return;
  }

  for (const { account, index } of getRotatedAccountOrder(provider)) {
    const u = encodeURIComponent(account.username);
    const p = encodeURIComponent(account.password);
    const targetUrl = `${cleanOrigin}/${kind}/${u}/${p}/${encodeURIComponent(streamId)}.${ext}`;
    try {
      await assertSafeProxyUrl(targetUrl);
      const controller = new AbortController();
      const onDirectClose = () => {
        if (!res.writableEnded && !res.writableFinished) {
          controller.abort();
        }
      };
      res.once('close', onDirectClose);
      const headers: Record<string, string> = {
        'User-Agent': 'IPTVSmartersPlayer',
        Accept: '*/*',
        Referer: referer,
      };
      if (rangeHeader) {
        headers['Range'] = rangeHeader;
      } else if (req.method === 'HEAD') {
        headers['Range'] = 'bytes=0-1023';
      }

      // Use GET with small byte range even for HEAD so Xtream panels blocking HTTP HEAD (405/502) succeed cleanly
      const upstream = await streamingFetch(targetUrl, {
        method: 'GET',
        headers,
        signal: controller.signal,
        timeoutMs: 12_000,
      });

      if (
        upstream.status === 401 ||
        upstream.status === 403 ||
        upstream.status === 404 ||
        upstream.status === 407 ||
        upstream.status === 429
      ) {
        void upstream.body?.cancel().catch(() => {});
        markAccountCooldown(
          provider.id,
          account,
          upstream.status === 407 || upstream.status === 429 ? 45_000 : ACCOUNT_COOLDOWN_MS
        );
        continue;
      }

      const upstreamCt = String(upstream.headers.get('content-type') || '').toLowerCase();
      if (
        (!upstream.ok && upstream.status !== 206) ||
        upstreamCt.includes('text/html') ||
        upstreamCt.includes('application/json')
      ) {
        void upstream.body?.cancel().catch(() => {});
        continue;
      }

      activeAccountIndexMap.set(provider.id, index);
      recordAccountSuccessMeta(provider.id, account);
      applyProxyCorsHeaders(res, reqId);
      res.status(req.method === 'HEAD' ? 200 : upstream.status);
      res.setHeader(
        'Content-Type',
        upstream.headers.get('content-type') || contentTypeFallback
      );
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      const cl = upstream.headers.get('content-length');
      if (cl && req.method !== 'HEAD') res.setHeader('Content-Length', cl);
      const cr = upstream.headers.get('content-range');
      if (cr && req.method !== 'HEAD') res.setHeader('Content-Range', cr);

      if (req.method === 'HEAD' || !upstream.body) {
        void upstream.body?.cancel().catch(() => {});
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as never);
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
      return;
    } catch {
      if (req.destroyed || res.writableEnded) return;
      // try next rotated account
    }
  }

  if (!res.writableEnded) {
    res.status(502).json({ success: false, error: 'Stream no disponible temporalmente' });
  }
}

export async function probeProviderLiveHealth(
  providerId: string,
  streamId: string
): Promise<LiveHealthProbeResult> {
  const startedAt = Date.now();
  const cleanId = String(streamId || '').replace(/\.m3u8$/i, '').trim();
  const streamKey = `${providerId}:${cleanId}`;

  if (DEAD_XTREAM_STREAM_IDS.has(streamKey) || brokenLiveStreamCache.get(streamKey)) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      reason: 'Canal inactivo temporalmente en este servidor',
    };
  }

  const cachedProbe = liveHealthProbeCache.get(streamKey);
  if (cachedProbe) {
    return { ...cachedProbe, latencyMs: Math.max(1, cachedProbe.latencyMs) };
  }

  try {
    let manifestTimedOut = false;
    const manifest = await Promise.race([
      resolveProviderLiveManifest(providerId, cleanId),
      new Promise<null>((resolve) =>
        setTimeout(() => {
          manifestTimedOut = true;
          resolve(null);
        }, 5_600)
      ),
    ]);
    if (!manifest || !manifest.includes('#EXTM3U')) {
      if (!manifestTimedOut) {
        brokenLiveStreamCache.set(streamKey, true);
      }
      const failRes: LiveHealthProbeResult = {
        ok: false,
        latencyMs: Date.now() - startedAt,
        reason: manifestTimedOut
          ? 'Tiempo de espera agotado al conectar con el servidor IPTV'
          : 'Canal del proveedor sin señal activa',
      };
      if (!manifestTimedOut) {
        liveHealthProbeCache.set(streamKey, failRes);
      }
      return failRes;
    }

    let width: number | undefined;
    let height: number | undefined;
    let fps: number | undefined;
    let bitrateKbps: number | undefined;
    const resMatch = manifest.match(/RESOLUTION=(\d{2,5})x(\d{2,5})/i);
    if (resMatch) {
      width = Number(resMatch[1]) || undefined;
      height = Number(resMatch[2]) || undefined;
    }
    const fpsMatch = manifest.match(/FRAME-RATE=([0-9]+(?:\.[0-9]+)?)/i);
    if (fpsMatch) fps = Math.round(Number(fpsMatch[1])) || undefined;
    const bwMatch = manifest.match(/(?:AVERAGE-)?BANDWIDTH=(\d+)/i);
    if (bwMatch) bitrateKbps = Math.round(Number(bwMatch[1]) / 1000) || undefined;

    // If backed by continuous /api/dvb-live transcoder, video+audio are already probed and converted to progressive H.264+AAC
    if (/\/api\/dvb-live\//i.test(manifest)) {
      const okRes: LiveHealthProbeResult = {
        ok: true,
        latencyMs: Date.now() - startedAt,
        width,
        height: height || 720,
        fps: fps || 25,
        bitrateKbps,
        qualityScore: (height || 720) + (fps && fps >= 48 ? 220 : 0),
        macroblockErrors: 0,
        mseIncompatible: false,
        videoCodec: 'h264',
        audioCodec: 'aac',
      };
      liveHealthProbeCache.set(streamKey, okRes);
      return okRes;
    }

    // Inspect real media playlist + first TS segment bytes to catch HTTP 502/404, silent streams, HEVC 10-bit, & E-AC3
    let mediaManifest = manifest;
    if (mediaManifest.includes('#EXT-X-STREAM-INF')) {
      const subTokenMatch = mediaManifest.match(/\/api\/providers\/sub\/([a-f0-9]+)\.m3u8/i);
      if (subTokenMatch?.[1]) {
        const subText = await Promise.race([
          resolveProviderSubPlaylist(subTokenMatch[1]).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 2_200)),
        ]);
        if (subText && subText.includes('#EXTM3U')) {
          mediaManifest = subText;
        }
      }
    }

    const segTokenMatch = mediaManifest.match(/\/api\/providers\/seg\/([a-f0-9]+)\.[a-z0-9]+/i);
    let videoCodec: string | undefined;
    let audioCodec: string | undefined;
    let mseIncompatible = false;

    if (segTokenMatch?.[1]) {
      let segTimedOut = false;
      let seg = await Promise.race([
        fetchProviderOpaqueSegment(segTokenMatch[1], 'bytes=0-655359').catch(() => null),
        new Promise<null>((r) =>
          setTimeout(() => {
            segTimedOut = true;
            r(null);
          }, 3_400)
        ),
      ]);
      if (!seg || !seg.buffer || seg.buffer.length < 564) {
        if (!segTimedOut) {
          brokenLiveStreamCache.set(streamKey, true);
        }
        const deadSegRes: LiveHealthProbeResult = {
          ok: false,
          latencyMs: Date.now() - startedAt,
          reason: segTimedOut
            ? 'Tiempo de espera agotado al recibir segmento inicial'
            : 'Segmento de vídeo inaccesible o error 502 en origen',
        };
        if (!segTimedOut) {
          liveHealthProbeCache.set(streamKey, deadSegRes);
        }
        return deadSegRes;
      }

      const headText = seg.buffer
        .subarray(0, Math.min(96, seg.buffer.length))
        .toString('utf8')
        .trimStart()
        .toLowerCase();
      if (
        headText.startsWith('<!doc') ||
        headText.startsWith('<html') ||
        headText.startsWith('{"')
      ) {
        brokenLiveStreamCache.set(streamKey, true);
        const badBodyRes: LiveHealthProbeResult = {
          ok: false,
          latencyMs: Date.now() - startedAt,
          reason: 'El servidor devolvió un error en lugar de vídeo',
        };
        liveHealthProbeCache.set(streamKey, badBodyRes);
        return badBodyRes;
      }

      const probeKey = `${providerId}:${cleanId}`;
      let codecInfo =
        probedStreamCache.get(probeKey) ||
        (await probeDvbStreamFromBuffer(
          seg.buffer.subarray(0, Math.min(655_360, seg.buffer.length)),
          probeKey
        ).catch(() => null));

      if (
        codecInfo?.hasAudio &&
        ((codecInfo.audioSampleRate !== undefined && codecInfo.audioSampleRate <= 0) ||
          (codecInfo.audioChannels !== undefined && codecInfo.audioChannels <= 0)) &&
        seg.buffer.length <= 700_000
      ) {
        const widerSeg = await Promise.race([
          fetchProviderOpaqueSegment(segTokenMatch[1], 'bytes=0-1572863').catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 2_200)),
        ]);
        if (widerSeg?.buffer && widerSeg.buffer.length > seg.buffer.length) {
          seg = widerSeg;
          codecInfo =
            (await probeDvbStreamFromBuffer(
              seg.buffer.subarray(0, Math.min(1_572_864, seg.buffer.length)),
              probeKey
            ).catch(() => null)) || codecInfo;
        }
      }

      if (codecInfo) {
        if (
          !codecInfo.hasAudio ||
          (codecInfo.audioSampleRate !== undefined && codecInfo.audioSampleRate <= 0) ||
          (codecInfo.audioChannels !== undefined && codecInfo.audioChannels <= 0)
        ) {
          const noAudioRes: LiveHealthProbeResult = {
            ok: false,
            latencyMs: Date.now() - startedAt,
            width: codecInfo.width || width,
            height: codecInfo.height || height,
            fps: codecInfo.fps ? Math.round(codecInfo.fps) : fps,
            reason: 'Señal descartada por llegar sin pista de audio válida.',
          };
          if (!codecInfo.hasAudio) {
            liveHealthProbeCache.set(streamKey, noAudioRes);
          }
          return noAudioRes;
        }

        if (codecInfo.width > 0) width = codecInfo.width;
        if (codecInfo.height > 0) height = codecInfo.height;
        if (codecInfo.fps > 0) fps = Math.round(codecInfo.fps);
        videoCodec = codecInfo.videoCodec || undefined;
        audioCodec = codecInfo.audioCodec || undefined;

        const isHevcOr10Bit =
          videoCodec === 'hevc' ||
          videoCodec === 'h265' ||
          codecInfo.pixFmt.includes('10le') ||
          codecInfo.pixFmt.includes('10be');
        const isBrowserAudio = ['aac', 'mp3', 'mp4a', 'opus', 'vorbis'].includes(
          codecInfo.audioCodec || ''
        );
        const isInterlaced = /^(tt|bb|tb|bt)$/i.test(codecInfo.fieldOrder || '');
        mseIncompatible = Boolean(isHevcOr10Bit || !isBrowserAudio);
        if (isInterlaced && !mseIncompatible && height) {
          // Mild penalty so progressive H.264 wins over interlaced H.264 (e.g. 1080i)
          height = Math.max(540, height - 120);
        }
      }
    }

    const baseHeightScore = (height || 720) + (fps && fps >= 48 ? 220 : 0);
    const qualityScore = mseIncompatible
      ? Math.max(100, Math.floor(baseHeightScore / 10))
      : baseHeightScore;

    const okRes: LiveHealthProbeResult = {
      ok: true,
      latencyMs: Date.now() - startedAt,
      width,
      height,
      fps,
      bitrateKbps,
      qualityScore,
      macroblockErrors: 0,
      mseIncompatible,
      videoCodec,
      audioCodec,
    };
    liveHealthProbeCache.set(streamKey, okRes);
    return okRes;
  } catch {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      reason: 'Sin respuesta del servidor IPTV',
    };
  }
}
