import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createProviderSessionMemo, createProviderSingleFlight } from './providerSessionMemo.ts';
import { promisify } from 'node:util';
import type express from 'express';
import { Readable } from 'node:stream';
import {
  buildXtreamPlayerApiUrl,
  getActiveProviderAccounts,
  getAllActiveProviders,
  getDefaultProviderById,
  type DefaultProviderConfig,
  type XtreamAccountCredential,
} from '../../config/defaultProviders.ts';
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
import type { SpanishTdtChannel } from '../../../src/typesMediaAndSports.ts';
import { damerauLevenshteinDistance } from '../../../src/shared/universalSearch.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { logger } from '../../utils/logger.ts';
import { assertSafeProxyUrl } from '../../utils/ssrfGuard.ts';
import { streamingFetch } from '../../utils/tlsFetch.ts';
import { SegmentCollector, SegmentWindow } from './segmentWindow.ts';
import { ProviderPlaylistWindow, playlistTtlMs } from './playlistWindow.ts';
import { normalizeProviderPlaylist, inspectHlsPlaylistStructure } from '../../routes/proxies/hlsPlaylistValidation.ts';
import { curlGetBufferWithStatus, curlGetText } from '../../extractors/httpHelpers.ts';
import {
  ensureLiveDvbCleanHlsSession,
  readLiveDvbPlaylistForIptv,
} from '../../routes/proxies/dvbTranscoder.ts';
import {
  getActiveDvbSessionPath,
  hasActiveDvbSessionForAccount,
  hasActiveDvbSessionForProviderHost,
} from '../dvbLiveSessionStore.ts';
import {
  probeDvbStreamFromBuffer,
  probedStreamCache,
  type ProbedStreamCodecInfo,
} from '../../routes/proxies/dvbCodecProbe.ts';
import {
  applyProxyCorsHeaders,
  classifyStreamErrorReason,
  FFMPEG_BIN,
  FFPROBE_BIN,
  getOrCreateRequestId,
  HAS_FFPROBE_BIN,
  probeMediaViaFfmpeg,
  sanitizeLiveSegmentPayload,
  sanitizeUrlForDiagnosticLog,
} from '../../routes/proxies/proxyUtils.ts';
import { channelHealthMonitor } from '../channelHealthMonitor.ts';
import {
  isProviderCircuitOpen,
  recordProviderOutcome,
} from '../providerCircuitBreaker.ts';
import {
  buildAccountMetaKey,
  chooseLiveStreamProtocol,
  computeLiveCandidateBudget,
  decideVodPlaybackStrategy,
  getProviderReliabilityScore,
  isIndependentFallbackProvider,
  isNonZeroByteRangeRequest,
  matchPrioritySpanishChannelKey,
  normalizeProviderOrigin,
  normalizeVodRangeHeaders,
  raceHedgedCandidates,
  rankProviderAccounts,
  scorePriorityLiveTrack,
  shouldSkipOriginAfterTimeouts,
  type AccountRuntimeMeta,
  type ProbedVodCodec,
} from './xtreamSignalSelector.ts';
import {
  createOpaqueToken,
  decryptOpaqueArtworkToken,
  encryptOpaqueArtworkToken,
  sanitizeProviderArtworkUrl,
} from './xtreamArtworkSeal.ts';
import {
  normalizeLiveSegmentKey,
  stabilizeLivePlaylistSequence,
} from './livePlaylistSequence.ts';
import {
  liveServerHardDeadlineGraceMs,
  remainingManifestBudgetMs,
} from '../../../shared/liveManifestTiming.ts';
import {
  doesStrictTitleMatch,
  EXCLUDED_NON_ASIAN_NOW_RE,
  extractStrictNormalizedVariants,
  inferProviderChannelCountryAndCategory,
  inferProviderQualityMeta,
  inferProviderTrackLang,
  normalizeAsianChannelGroupingKey,
  normalizeProviderSearchText,
  normalizeSportsKeywordMatchText,
  type ProviderQualityMeta,
  type ProviderTrackLang,
} from './xtreamMetadataHelpers.ts';
import {
  hydrateWarmProviderCachesFromDiskAsync as hydrateDiskAsync,
  hydrateWarmProviderCachesFromDiskSync as hydrateDiskSync,
  persistWarmProviderCatalogToDisk,
} from './xtreamWarmDiskCache.ts';
import {
  getStreamStabilitySnapshot,
  isPromoTrapStream,
  markStreamHealthy,
  quarantinePromoTrapStream,
  reportStreamInterruption,
} from '../streamStabilityTracker.ts';

import type { TrackRecord } from '../../extractors/httpHelpers.ts';

export {
  decryptOpaqueArtworkToken,
  encryptOpaqueArtworkToken,
  sanitizeProviderArtworkUrl,
  extractStrictNormalizedVariants,
  inferProviderQualityMeta,
  inferProviderTrackLang,
  normalizeAsianChannelGroupingKey,
  normalizeProviderSearchText,
  type ProviderQualityMeta,
  type ProviderTrackLang,
};

const execFileAsync = promisify(execFile);
const ACCOUNT_COOLDOWN_MS = 15 * 60 * 1000;
const TRANSIENT_COOLDOWN_MS = 45 * 1000;
const SERVER_SYNC_TTL_MS = 6 * 60 * 60 * 1000;
const XTREAM_PROBE_TIMEOUT_MS = 5_000;
const XTREAM_BULK_TIMEOUT_MS = 18_000;
const XTREAM_ACTION_TIMEOUT_MS = 10_000;

// Short-lived account information, not an upstream authorization token.
type AccountInfoResult = Awaited<ReturnType<typeof fetchXtreamJsonAction>>;
const providerAccountInfo = createProviderSessionMemo<AccountInfoResult>(256, 30_000);
const providerHealthFlights = createProviderSingleFlight<LiveHealthProbeResult>();
function providerAccountInfoKey(baseUrl: string, account: XtreamAccountCredential): string {
  return createHash('sha256').update(JSON.stringify([baseUrl.replace(/\/+$/, ''), account.username, account.password])).digest('hex');
}
function invalidateProviderAccountInfo(providerId: string, account: XtreamAccountCredential): void {
  const provider = getDefaultProviderById(providerId);
  if (provider) providerAccountInfo.invalidate(providerAccountInfoKey(provider.baseUrl, account));
}

const activeAccountIndexMap = new Map<string, number>();
const accountMetaMap = new Map<string, AccountRuntimeMeta>();
const providerCooldownMap = new Map<string, number>();
const serverCatalogCache = new Map<string, { data: ProviderCatalogData; expiresAt: number }>();
const inFlightSyncMap = new Map<string, Promise<ProviderCatalogData>>();
const seriesInfoCache = new LruTtlCache<string, ProviderSeriesInfoResult>(300, 15 * 60 * 1000);
const vodCodecProbeCache = new LruTtlCache<string, ProbedVodCodec>(600, 60 * 60 * 1000);
const probeAliveCache = new LruTtlCache<string, boolean>(800, 45_000);
const brokenLiveStreamCache = new LruTtlCache<string, boolean>(400, 5 * 60 * 1000);
const transientLiveTimeoutCache = new LruTtlCache<string, number>(400, 45_000);
const providerDistinctFailingStreams = new Map<string, Map<string, number>>();
const DISTINCT_FAIL_WINDOW_MS = 2 * 60 * 1000;
const DISTINCT_FAIL_THRESHOLD = 3;

function recordDistinctLiveStreamFailure(providerId: string, streamId: string, now = Date.now()): number {
  let map = providerDistinctFailingStreams.get(providerId);
  if (!map) {
    map = new Map<string, number>();
    providerDistinctFailingStreams.set(providerId, map);
  }
  for (const [sid, ts] of map.entries()) {
    if (now - ts > DISTINCT_FAIL_WINDOW_MS) {
      map.delete(sid);
    }
  }
  map.set(streamId, now);
  return map.size;
}

const DEAD_XTREAM_STREAM_IDS = new Set<string>([
  'vod-4k:397605', // Antena 3 CNN Romania (not Spanish Antena 3)
  'shark-pro:742789',
  'octopus-tv:742789',
  'ultra-vip:646806',
  'ultra-vip:646563',
  'ultra-vip:720498',
  'ultra-vip:720496',
  'ultra-vip:733295',
  'ultra-vip:733296',
  'ultra-vip:733297',
  'ultra-vip:733298',
  'ultra-vip:733299',
  'ultra-vip:733300',
  'ultra-vip:733301',
  'ultra-vip:733302',
  'ultra-vip:733303',
  'ultra-vip:727250',
  'ultra-vip:646457',
  'ultra-vip:646663',
  'ultra-vip:646469',
  'ultra-vip:646456',
  'ultra-vip:646481',
  'ultra-vip:646482',
  'ultra-vip:646483',
  'ultra-vip:646484',
  'ultra-vip:728157',
  'ultra-vip:728158',
  'ultra-vip:646465',
  'ultra-vip:646463',
  'ultra-vip:676759',
  'ultra-vip:646475',
  'ultra-vip:720486',
  'ultra-vip:720487',
  'ultra-vip:646434',
  'ultra-vip:646409',
  'ultra-vip:646410',
  'ultra-vip:646452',
  'ultra-vip:646480',
  'ultra-vip:646405',
  'ultra-vip:646407',
  'ultra-vip:646439',
  'ultra-vip:646449',
  'vod-4k:423748',
  'vod-4k:423749',
  'vod-4k:423750',
  'vod-4k:423822',
  'vod-4k:83152',
  'vod-4k:83156',
  'vod-4k:397512',
  'vod-4k:397500',
  'vod-4k:397501',
  'vod-4k:397502',
  'vod-4k:397504',
  'vod-4k:397505',
  'vod-4k:397520',
  'vod-4k:397521',
  'vod-4k:397523',
  'vod-4k:397524',
  'vod-4k:397475',
  'vod-4k:397476',
  'vod-4k:397485',
  'vod-4k:397467',
  'vod-4k:397513',
  'vod-4k:397507',
  'vod-4k:397494',
  'vod-4k:397488',
  'vod-4k:397477',
  'vod-4k:397469',
  'vod-4k:397428',
  'vod-4k:397429',
  'sult-vo:423748',
  'sult-vo:423749',
  'sult-vo:423750',
  'sult-vo:423822',
  'sult-vo:83152',
  'sult-vo:83156',
  'sult-vo:397512',
  'sult-vo:397500',
  'sult-vo:397501',
  'sult-vo:397502',
  'sult-vo:397503',
  'sult-vo:397504',
  'sult-vo:397505',
  'sult-vo:397506',
  'sult-vo:397508',
  'sult-vo:397520',
  'sult-vo:397521',
  'sult-vo:397523',
  'sult-vo:397524',
  'sult-vo:397475',
  'sult-vo:397476',
  'sult-vo:397485',
  'sult-vo:397467',
  'sult-vo:397513',
  'sult-vo:397507',
  'sult-vo:397494',
  'sult-vo:397488',
  'sult-vo:397477',
  'sult-vo:397469',
  'sult-vo:397428',
  'sult-vo:397429',
  'shark-pro:742785',
  'shark-pro:742797',
  'octopus-tv:742785',
  'octopus-tv:742797',
  'ultra-vip:646564',
  'shark-pro:729721',
  'octopus-tv:729721',
]);
const providerServerInfoOriginMap = new Map<string, string>();
const probeSkippedActiveViewerSet = new LruTtlCache<string, boolean>(400, 15_000);

export function isKnownDeadOrBrokenProviderStream(providerId: string, streamId: string): boolean {
  const cleanId = String(streamId || '').replace(/\.m3u8$/i, '').trim();
  const streamKey = `${providerId}:${cleanId}`;
  return (
    DEAD_XTREAM_STREAM_IDS.has(streamKey) ||
    Boolean(DEAD_STREAM_LIVE_REPLACEMENTS[streamKey]) ||
    Boolean(brokenLiveStreamCache.get(streamKey)) ||
    isPromoTrapStream(streamKey)
  );
}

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
  deferred?: boolean;
}
const liveHealthProbeCache = new LruTtlCache<string, LiveHealthProbeResult>(400, 90_000);

let activeSyncCount = 0;
const syncWaitQueue: Array<() => void> = [];
const MAX_CONCURRENT_PROVIDER_SYNCS = 2;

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
  providerId?: string;
  streamId?: string;
}

const PROVIDER_SEG_MAX_ENTRIES = 12;
const PROVIDER_SEG_MAX_SINGLE_BYTES = 4 * 1024 * 1024;
const PROVIDER_SEG_MAX_TOTAL_BYTES = 24 * 1024 * 1024;
const PROVIDER_REMUX_MAX_BYTES = 16 * 1024 * 1024;

interface PrefetchedProviderSegmentEntry {
  status: number;
  contentType: string;
  buffer: Buffer;
}

const opaqueSubPlaylistCache = new LruTtlCache<string, OpaqueProxyEntry>(1200, 10 * 60 * 1000);
const opaqueSegmentCache = new LruTtlCache<string, OpaqueProxyEntry>(3500, 5 * 60 * 1000);
const liveManifestResponseCache = new LruTtlCache<string, string>(400, 5_500);
/** Last-known-good live manifests kept 35s to absorb single-poll Xtream refresh hiccups without triggering HTTP 424 stalls. */
const staleLiveManifestCache = new LruTtlCache<string, string>(400, 35_000);
const inFlightLiveManifestMap = new Map<string, Promise<string | null>>();
const providerLiveProtoPreference = new Map<string, 'm3u8' | 'ts'>();
const prefetchedProviderSegmentCache = new LruTtlCache<string, PrefetchedProviderSegmentEntry>(
  PROVIDER_SEG_MAX_ENTRIES,
  25_000
);
const prefetchedSegmentByteOrder: Array<{ key: string; bytes: number }> = [];
let prefetchedSegmentTotalBytes = 0;

function setBoundedPrefetchedProviderSegment(
  token: string,
  entry: PrefetchedProviderSegmentEntry
): void {
  const bytes = entry.buffer.length;
  if (bytes <= 0 || bytes > PROVIDER_SEG_MAX_SINGLE_BYTES) return;
  const existingIdx = prefetchedSegmentByteOrder.findIndex((item) => item.key === token);
  if (existingIdx >= 0) {
    prefetchedSegmentTotalBytes = Math.max(
      0,
      prefetchedSegmentTotalBytes - prefetchedSegmentByteOrder[existingIdx].bytes
    );
    prefetchedSegmentByteOrder.splice(existingIdx, 1);
  }
  while (
    prefetchedSegmentByteOrder.length >= PROVIDER_SEG_MAX_ENTRIES ||
    (prefetchedSegmentByteOrder.length > 0 &&
      prefetchedSegmentTotalBytes + bytes > PROVIDER_SEG_MAX_TOTAL_BYTES)
  ) {
    const oldest = prefetchedSegmentByteOrder.shift();
    if (!oldest) break;
    prefetchedProviderSegmentCache.delete(oldest.key);
    prefetchedSegmentTotalBytes = Math.max(0, prefetchedSegmentTotalBytes - oldest.bytes);
  }
  prefetchedProviderSegmentCache.set(token, entry);
  prefetchedSegmentByteOrder.push({ key: token, bytes });
  prefetchedSegmentTotalBytes += bytes;
}

const inFlightProviderSegmentPrefetch = new Map<
  string,
  Promise<PrefetchedProviderSegmentEntry | null>
>();

function markAccountCooldown(providerId: string, account: XtreamAccountCredential, durationMs = ACCOUNT_COOLDOWN_MS): void {
  invalidateProviderAccountInfo(providerId, account);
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
  const activeAccounts = getActiveProviderAccounts(provider);
  const preferred = activeAccountIndexMap.get(provider.id) ?? 0;
  return rankProviderAccounts(provider.id, activeAccounts, accountMetaMap, preferred).map(
    ({ account, index }) => ({ account, index })
  );
}

export function clearProviderRuntimeStateForTest(): void {
  probeAliveCache.clear();
  providerAccountInfo.clear();
  providerHealthFlights.clear();
  liveHealthProbeCache.clear();
  activeAccountIndexMap.clear();
  accountMetaMap.clear();
  providerCooldownMap.clear();
  serverCatalogCache.clear();
  inFlightSyncMap.clear();
  inFlightLiveSyncMap.clear();
  warmLiveSportsIndexCache = null;
  seriesInfoCache.clear();
  vodCodecProbeCache.clear();
  opaqueSubPlaylistCache.clear();
  opaqueSegmentCache.clear();
  prefetchedProviderSegmentCache.clear();
  prefetchedSegmentByteOrder.length = 0;
  prefetchedSegmentTotalBytes = 0;
  latestProviderStreamSegmentsMap.clear();
}

const warmCatalogUpdateListeners = new Set<() => void>();

export function onWarmCatalogUpdated(cb: () => void): () => void {
  warmCatalogUpdateListeners.add(cb);
  return () => {
    warmCatalogUpdateListeners.delete(cb);
  };
}

function notifyWarmCatalogUpdated(): void {
  warmLiveSportsIndexCache = null;
  for (const cb of warmCatalogUpdateListeners) {
    try {
      cb();
    } catch {
      // ignore subscriber errors
    }
  }
}

export function hydrateWarmProviderCachesFromDiskSync(): number {
  const count = hydrateDiskSync(serverCatalogCache, SERVER_SYNC_TTL_MS);
  if (count > 0) notifyWarmCatalogUpdated();
  return count;
}

export async function hydrateWarmProviderCachesFromDiskAsync(): Promise<number> {
  const count = await hydrateDiskAsync(serverCatalogCache, SERVER_SYNC_TTL_MS);
  if (count > 0) {
    for (const entry of serverCatalogCache.values()) {
      if (entry.data.status === 'ready') {
        scheduleWarmCatalogTitleIndex(entry.data);
      }
    }
    notifyWarmCatalogUpdated();
  }
  return count;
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
): Promise<{ ok: true; data: unknown } | { ok: false; accountRejected: boolean; status?: number }> {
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
    if ([404, 410, 502, 503, 504].includes(res.status)) {
      void res.body?.cancel().catch(() => {});
      return { ok: false, accountRejected: false, status: res.status };
    }
    if (
      res.status === 401 ||
      res.status === 403 ||
      res.status === 407 ||
      res.status === 429
    ) {
      void res.body?.cancel().catch(() => {});
      providerAccountInfo.invalidate(providerAccountInfoKey(baseUrl, account));
      return { ok: false, accountRejected: true, status: res.status };
    }
    if (res.ok) {
      const rawText = await res.text();
      if (rawText && !/^\s*<!doctype|^\s*<html/i.test(rawText)) {
        const parsed = JSON.parse(rawText) as unknown;
        if (isAccountRejectedPayload(parsed)) {
          providerAccountInfo.invalidate(providerAccountInfoKey(baseUrl, account));
          return { ok: false, accountRejected: true, status: res.status };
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
        providerAccountInfo.invalidate(providerAccountInfoKey(baseUrl, account));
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
    if (/(?:^|[^0-9])1001(?:[^0-9]|$)/i.test(`${name} ${categoryName}`)) continue;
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

function extractTmdbIdFromRecord(r: Record<string, unknown>): string | undefined {
  const raw = String(r.tmdb_id ?? r.tmdb ?? r.tmdbId ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return undefined;
  const num = Number(digits);
  return Number.isSafeInteger(num) && num > 0 ? String(num) : undefined;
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
    const langTag = inferProviderTrackLang(categoryName, name, { strictSpanish: true });
    const qualityMeta = inferProviderQualityMeta(name, categoryName);
    const tmdbId = extractTmdbIdFromRecord(r);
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
      ...(tmdbId ? { tmdbId } : {}),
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
    const langTag = inferProviderTrackLang(categoryName, name, { strictSpanish: true });
    const qualityMeta = inferProviderQualityMeta(name, categoryName);
    const tmdbId = extractTmdbIdFromRecord(r);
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
      ...(tmdbId ? { tmdbId } : {}),
    });
  }
  return out;
}

// Share the informational authentication query, retaining only the fields
// used by catalog sync. Stream requests still authenticate at the origin.
async function getProviderAccountInfo(provider: DefaultProviderConfig, account: XtreamAccountCredential): Promise<AccountInfoResult> {
  const key = providerAccountInfoKey(provider.baseUrl, account);
  return providerAccountInfo.get(key, async () => {
    const result = await fetchXtreamJsonAction(provider.baseUrl, account, undefined, undefined, 2_500);
    if (!result.ok || !result.data || typeof result.data !== 'object') return result;
    const raw = result.data as { user_info?: Record<string, unknown>; server_info?: Record<string, unknown> };
    const u = raw.user_info;
    const s = raw.server_info;
    return { ok: true, data: {
      user_info: u ? { auth: u.auth, status: u.status, active_cons: u.active_cons, max_connections: u.max_connections, exp_date: u.exp_date } : undefined,
      server_info: s ? { url: s.url, port: s.port, https_port: s.https_port, server_protocol: s.server_protocol } : undefined,
    } };
  }, result => {
    if (!result.ok) return false;
    const u = (result.data as { user_info?: { auth?: unknown; status?: unknown; exp_date?: unknown } } | null)?.user_info;
    if (!u || Number(u.auth) !== 1 || String(u.status || '').toLowerCase() !== 'active') return false;
    const expires = Number(u.exp_date);
    return !Number.isFinite(expires) || expires <= 0 || expires * 1000 > Date.now() + 30_000;
  });
}

async function fetchLiveCatalogForAccount(
  provider: DefaultProviderConfig,
  account: XtreamAccountCredential,
  existing?: ProviderCatalogData
): Promise<{ catalog: ProviderCatalogData | null; accountRejected: boolean }> {
  const [infoRes, probe] = await Promise.all([
    getProviderAccountInfo(provider, account).catch(() => ({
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

  const infoPayload =
    infoRes.ok && infoRes.data && typeof infoRes.data === 'object' && !Array.isArray(infoRes.data)
      ? (infoRes.data as {
          user_info?: { active_cons?: unknown; max_connections?: unknown };
          server_info?: { url?: unknown; port?: unknown; https_port?: unknown; server_protocol?: unknown };
        })
      : undefined;
  const userInfo = infoPayload?.user_info;
  const serverInfo = infoPayload?.server_info;
  if (serverInfo?.url) {
    const rawHost = String(serverInfo.url).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    const proto = String(serverInfo.server_protocol || 'http').trim().toLowerCase() === 'https' ? 'https' : 'http';
    const rawPort = String((proto === 'https' ? serverInfo.https_port : serverInfo.port) || serverInfo.port || '').trim();
    if (rawHost && /^[a-z0-9.-]+$/i.test(rawHost)) {
      const portSuffix = rawPort && /^\d{1,5}$/.test(rawPort) && rawPort !== (proto === 'https' ? '443' : '80') ? `:${rawPort}` : '';
      const resolvedOrigin = `${proto}://${rawHost}${portSuffix}`;
      if (resolvedOrigin !== provider.baseUrl.replace(/\/+$/, '')) {
        providerServerInfoOriginMap.set(provider.id, resolvedOrigin);
      }
    }
  }
  recordAccountSuccessMeta(provider.id, account, userInfo);

  const activeConsNum = userInfo?.active_cons !== undefined ? Number(userInfo.active_cons) : 0;
  const maxConsNum = userInfo?.max_connections !== undefined ? Number(userInfo.max_connections) : 0;
  const isSaturated =
    Number.isFinite(maxConsNum) &&
    maxConsNum >= 1 &&
    Number.isFinite(activeConsNum) &&
    activeConsNum >= maxConsNum;

  const liveStreamsRes = await fetchXtreamJsonAction(
    provider.baseUrl,
    account,
    'get_live_streams',
    undefined,
    12_000
  );
  if (!liveStreamsRes.ok) {
    if (liveStreamsRes.accountRejected || isSaturated) {
      markAccountCooldown(provider.id, account);
      return { catalog: null, accountRejected: true };
    }
    return { catalog: null, accountRejected: false };
  }

  const liveCategories = normalizeCategories(probe.data);
  const liveStreams = normalizeLiveStreams(
    provider,
    liveStreamsRes.data,
    buildCategoryLookup(liveCategories)
  );
  if (liveStreams.length === 0) {
    return { catalog: null, accountRejected: false };
  }

  const vodCategories = existing?.vodCategories || [];
  const seriesCategories = existing?.seriesCategories || [];
  const vodStreams = existing?.vodStreams || [];
  const seriesList = existing?.seriesList || [];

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

async function fetchFullCatalogForAccount(
  provider: DefaultProviderConfig,
  account: XtreamAccountCredential,
  onLiveReady?: (liveCatalog: ProviderCatalogData) => void
): Promise<{ catalog: ProviderCatalogData | null; accountRejected: boolean }> {
  const livePhase = await fetchLiveCatalogForAccount(provider, account);
  if (livePhase.accountRejected) {
    return { catalog: null, accountRejected: true };
  }
  if (!livePhase.catalog) {
    return { catalog: null, accountRejected: false };
  }
  onLiveReady?.(livePhase.catalog);

  const actions = [
    { action: 'get_vod_categories', timeoutMs: XTREAM_PROBE_TIMEOUT_MS },
    { action: 'get_series_categories', timeoutMs: XTREAM_PROBE_TIMEOUT_MS },
    { action: 'get_vod_streams', timeoutMs: XTREAM_BULK_TIMEOUT_MS },
    { action: 'get_series', timeoutMs: XTREAM_BULK_TIMEOUT_MS },
  ];

  const [vodCatsRes, seriesCatsRes, vodStreamsRes, seriesRes] =
    await runWithConcurrencyLimit(actions, 2, (item) =>
      fetchXtreamJsonAction(provider.baseUrl, account, item.action, undefined, item.timeoutMs)
    );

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

  const vodCategories = normalizeCategories(rawVodCats);
  const seriesCategories = normalizeCategories(rawSeriesCats);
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

  return {
    accountRejected: false,
    catalog: {
      ...livePhase.catalog,
      syncedAt: Date.now(),
      counts: {
        live: livePhase.catalog.liveStreams.length,
        movies: vodStreams.length,
        series: seriesList.length,
      },
      vodCategories,
      seriesCategories,
      vodStreams,
      seriesList,
    },
  };
}

const inFlightLiveSyncMap = new Map<string, Promise<ProviderCatalogData | null>>();

export async function syncProviderLiveCatalogOnly(
  providerId: string,
  forceRefresh = false
): Promise<ProviderCatalogData | null> {
  const provider = getDefaultProviderById(providerId);
  if (!provider || provider.enabled === false) return null;

  const cached = serverCatalogCache.get(providerId);
  if (
    !forceRefresh &&
    cached &&
    cached.expiresAt > Date.now() &&
    cached.data.status === 'ready' &&
    cached.data.liveStreams.length > 0
  ) {
    return cached.data;
  }

  const cooldownUntil = providerCooldownMap.get(providerId) || 0;
  if (!forceRefresh && cooldownUntil > Date.now()) {
    if (cached && cached.data.status === 'ready' && cached.data.liveStreams.length > 0) {
      return cached.data;
    }
    return null;
  }

  // A refresh request can join existing work; it must not start another
  // account session while the same provider is already synchronizing.
  const fullFlight = inFlightSyncMap.get(providerId);
  if (fullFlight) return fullFlight;
  const existingFlight = inFlightLiveSyncMap.get(providerId);
  if (existingFlight) return existingFlight;

  const flight = (async () => {
    const orderedAccounts = getRotatedAccountOrder(provider);
    let sawRejection = false;
    for (const { account, index } of orderedAccounts) {
      try {
        const res = await fetchLiveCatalogForAccount(provider, account, cached?.data);
        if (res.accountRejected) sawRejection = true;
        if (res.catalog) {
          providerCooldownMap.delete(provider.id);
          activeAccountIndexMap.set(provider.id, index);
          const latest = serverCatalogCache.get(provider.id)?.data;
          const mergedCatalog: ProviderCatalogData =
            latest &&
            latest.status === 'ready' &&
            (latest.vodStreams.length > 0 || latest.seriesList.length > 0) &&
            res.catalog.vodStreams.length === 0 &&
            res.catalog.seriesList.length === 0
              ? {
                  ...res.catalog,
                  vodCategories: latest.vodCategories,
                  seriesCategories: latest.seriesCategories,
                  vodStreams: latest.vodStreams,
                  seriesList: latest.seriesList,
                  counts: {
                    live: res.catalog.counts.live,
                    movies: latest.counts.movies,
                    series: latest.counts.series,
                  },
                }
              : res.catalog;
          serverCatalogCache.set(provider.id, {
            data: mergedCatalog,
            expiresAt: Date.now() + SERVER_SYNC_TTL_MS,
          });
          notifyWarmCatalogUpdated();
          return mergedCatalog;
        }
      } catch {
        // Rotate to next configured account silently
      }
    }
    if (cached && cached.data.status === 'ready') return cached.data;
    providerCooldownMap.set(
      provider.id,
      Date.now() + (sawRejection ? ACCOUNT_COOLDOWN_MS : TRANSIENT_COOLDOWN_MS)
    );
    return null;
  })().finally(() => {
    if (inFlightLiveSyncMap.get(providerId) === flight) {
      inFlightLiveSyncMap.delete(providerId);
    }
  });

  inFlightLiveSyncMap.set(providerId, flight);
  return flight;
}

export async function syncProviderCatalog(
  providerId: string,
  forceRefresh = false
): Promise<ProviderCatalogData | null> {
  const provider = getDefaultProviderById(providerId);
  if (!provider || provider.enabled === false) return null;

  const cached = serverCatalogCache.get(providerId);
  const hasFullSections =
    cached &&
    cached.data.status === 'ready' &&
    cached.data.liveStreams.length > 0 &&
    (cached.data.vodStreams.length > 0 || cached.data.seriesList.length > 0);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() && hasFullSections) {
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
  if (existingFlight) return existingFlight;
  const priorLiveFlight = inFlightLiveSyncMap.get(providerId);

  const flight = withProviderSyncSlot(async (): Promise<ProviderCatalogData> => {
    // Capture only the pre-existing live flight so the two paths cannot
    // wait on one another. Keep the provider's catalog requests serialized.
    if (priorLiveFlight) await priorLiveFlight.catch(() => null);
    const orderedAccounts = getRotatedAccountOrder(provider);
    let sawRejection = false;
    for (const { account, index } of orderedAccounts) {
      try {
        const res = await fetchFullCatalogForAccount(provider, account, (liveCatalog) => {
          const prev = serverCatalogCache.get(provider.id)?.data;
          const mergedLive: ProviderCatalogData = {
            ...liveCatalog,
            vodCategories: prev?.vodCategories?.length ? prev.vodCategories : liveCatalog.vodCategories,
            seriesCategories: prev?.seriesCategories?.length
              ? prev.seriesCategories
              : liveCatalog.seriesCategories,
            vodStreams: prev?.vodStreams?.length ? prev.vodStreams : liveCatalog.vodStreams,
            seriesList: prev?.seriesList?.length ? prev.seriesList : liveCatalog.seriesList,
            counts: {
              live: liveCatalog.liveStreams.length,
              movies: prev?.vodStreams?.length || liveCatalog.vodStreams.length,
              series: prev?.seriesList?.length || liveCatalog.seriesList.length,
            },
          };
          providerCooldownMap.delete(provider.id);
          activeAccountIndexMap.set(provider.id, index);
          serverCatalogCache.set(provider.id, {
            data: mergedLive,
            expiresAt: Date.now() + SERVER_SYNC_TTL_MS,
          });
          notifyWarmCatalogUpdated();
        });
        if (res.accountRejected) sawRejection = true;
        if (res.catalog) {
          providerCooldownMap.delete(provider.id);
          activeAccountIndexMap.set(provider.id, index);
          serverCatalogCache.set(provider.id, {
            data: res.catalog,
            expiresAt: Date.now() + SERVER_SYNC_TTL_MS,
          });
          persistWarmProviderCatalogToDisk(res.catalog);
          notifyWarmCatalogUpdated();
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

    providerCooldownMap.set(
      provider.id,
      Date.now() + (sawRejection ? ACCOUNT_COOLDOWN_MS : TRANSIENT_COOLDOWN_MS)
    );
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

export function purgeProviderFromCache(providerId: string): void {
  const cleanId = String(providerId || '').trim();
  if (!cleanId) return;
  serverCatalogCache.delete(cleanId);
  providerCooldownMap.delete(cleanId);
  const provider = getDefaultProviderById(cleanId);
  if (provider) for (const account of provider.accounts) providerAccountInfo.invalidate(providerAccountInfoKey(provider.baseUrl, account));
  notifyWarmCatalogUpdated();
}

interface WarmCatalogTitleIndex {
  movieReady: boolean;
  seriesReady: boolean;
  building: boolean;
  movieByVariant: Map<string, ProviderMovieItem[]>;
  seriesByVariant: Map<string, ProviderSeriesItem[]>;
}

const warmCatalogTitleIndexMap = new WeakMap<ProviderCatalogData, WarmCatalogTitleIndex>();

function scheduleWarmCatalogTitleIndex(cat: ProviderCatalogData): WarmCatalogTitleIndex {
  let idx = warmCatalogTitleIndexMap.get(cat);
  if (idx) return idx;
  idx = {
    movieReady: false,
    seriesReady: false,
    building: true,
    movieByVariant: new Map<string, ProviderMovieItem[]>(),
    seriesByVariant: new Map<string, ProviderSeriesItem[]>(),
  };
  warmCatalogTitleIndexMap.set(cat, idx);
  const targetIdx = idx;

  // Build series index first (smaller, ~9k items), then movies (~33-92k items),
  // yielding to the event loop every 1,500 items so HTTP requests never stall.
  const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  if (isTest || (cat.vodStreams.length + cat.seriesList.length) <= 2_500) {
    for (const s of cat.seriesList) {
      for (const v of extractStrictNormalizedVariants(s.name).variants) {
        if (!v) continue;
        const arr = targetIdx.seriesByVariant.get(v);
        if (arr) arr.push(s);
        else targetIdx.seriesByVariant.set(v, [s]);
      }
    }
    targetIdx.seriesReady = true;
    for (const m of cat.vodStreams) {
      for (const v of extractStrictNormalizedVariants(m.name).variants) {
        if (!v) continue;
        const arr = targetIdx.movieByVariant.get(v);
        if (arr) arr.push(m);
        else targetIdx.movieByVariant.set(v, [m]);
      }
    }
    targetIdx.movieReady = true;
    targetIdx.building = false;
    return targetIdx;
  }

  let sCursor = 0;
  let mCursor = 0;
  const CHUNK_SIZE = 1_500;
  const step = () => {
    if (!targetIdx.seriesReady) {
      const end = Math.min(cat.seriesList.length, sCursor + CHUNK_SIZE);
      for (; sCursor < end; sCursor += 1) {
        const s = cat.seriesList[sCursor];
        for (const v of extractStrictNormalizedVariants(s.name).variants) {
          if (!v) continue;
          const arr = targetIdx.seriesByVariant.get(v);
          if (arr) arr.push(s);
          else targetIdx.seriesByVariant.set(v, [s]);
        }
      }
      if (sCursor >= cat.seriesList.length) {
        targetIdx.seriesReady = true;
      }
      setImmediate(step);
      return;
    }
    if (!targetIdx.movieReady) {
      const end = Math.min(cat.vodStreams.length, mCursor + CHUNK_SIZE);
      for (; mCursor < end; mCursor += 1) {
        const m = cat.vodStreams[mCursor];
        for (const v of extractStrictNormalizedVariants(m.name).variants) {
          if (!v) continue;
          const arr = targetIdx.movieByVariant.get(v);
          if (arr) arr.push(m);
          else targetIdx.movieByVariant.set(v, [m]);
        }
      }
      if (mCursor >= cat.vodStreams.length) {
        targetIdx.movieReady = true;
        targetIdx.building = false;
        return;
      }
      setImmediate(step);
      return;
    }
    targetIdx.building = false;
  };
  setImmediate(step);
  return targetIdx;
}

export function getAllWarmProviderCatalogs(): ProviderCatalogData[] {
  const ready: ProviderCatalogData[] = [];
  for (const p of getAllActiveProviders({ includeBelix: true })) {
    const cached = serverCatalogCache.get(p.id);
    if (cached && cached.data.status === 'ready') {
      scheduleWarmCatalogTitleIndex(cached.data);
      ready.push(cached.data);
    }
  }
  return ready;
}

export interface ProviderCatalogSummaryEntry {
  id: string;
  kind: 'belix' | 'xtream';
  name: string;
  accentColor: string;
  enabled: boolean;
  status: 'ready' | 'syncing' | 'error';
  syncedAt: number | null;
  counts: { live: number; movies: number; series: number; total: number };
  errorMessage?: string;
}

export interface ProvidersCatalogSummarySnapshot {
  providers: ProviderCatalogSummaryEntry[];
  totals: {
    live: number;
    movies: number;
    series: number;
    total: number;
    readyCount: number;
    totalProviders: number;
  };
  updatedAt: number;
}

export function getProvidersCatalogSummary(): ProvidersCatalogSummarySnapshot {
  const allActive = getAllActiveProviders({ includeBelix: true });
  const totals = {
    live: 0,
    movies: 0,
    series: 0,
    total: 0,
    readyCount: 0,
    totalProviders: allActive.length,
  };
  const providers: ProviderCatalogSummaryEntry[] = allActive.map((p) => {
    const cached = serverCatalogCache.get(p.id);
    if (cached && cached.data.status === 'ready') {
      const live = cached.data.counts.live;
      const movies = cached.data.counts.movies;
      const series = cached.data.counts.series;
      const total = live + movies + series;
      totals.live += live;
      totals.movies += movies;
      totals.series += series;
      totals.total += total;
      totals.readyCount += 1;
      return {
        id: p.id,
        kind: p.kind === 'belix' ? 'belix' : 'xtream',
        name: p.name,
        accentColor: p.accentColor,
        enabled: p.enabled !== false,
        status: 'ready',
        syncedAt: cached.data.syncedAt,
        counts: { live, movies, series, total },
      };
    }
    const inFlight = inFlightSyncMap.has(p.id) || inFlightLiveSyncMap.has(p.id);
    const cooldown = providerCooldownMap.get(p.id) || 0;
    return {
      id: p.id,
      kind: p.kind === 'belix' ? 'belix' : 'xtream',
      name: p.name,
      accentColor: p.accentColor,
      enabled: p.enabled !== false,
      status: inFlight ? 'syncing' : cooldown > Date.now() ? 'error' : 'syncing',
      syncedAt: null,
      counts: { live: 0, movies: 0, series: 0, total: 0 },
      ...(cooldown > Date.now() ? { errorMessage: 'No disponible temporalmente' } : {}),
    };
  });
  return { providers, totals, updatedAt: Date.now() };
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

let prewarmLiveRunningPromise: Promise<void> | null = null;
export async function prewarmAllLiveProviders(): Promise<void> {
  if (prewarmLiveRunningPromise) return prewarmLiveRunningPromise;
  prewarmLiveRunningPromise = (async () => {
    const activeProviders = getAllActiveProviders({ includeBelix: true });
    await runWithConcurrencyLimit(activeProviders, MAX_CONCURRENT_PROVIDER_SYNCS, async (p) => {
      await syncProviderLiveCatalogOnly(p.id, false).catch(() => null);
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
  })().finally(() => {
    prewarmLiveRunningPromise = null;
  });
  return prewarmLiveRunningPromise;
}

export async function waitForWarmLiveCatalogs(timeoutMs = 2_800): Promise<ProviderCatalogData[]> {
  let catalogs = getAllWarmProviderCatalogs().filter((c) => c.liveStreams.length > 0);
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  const targetMin = Math.min(4, getAllActiveProviders({ includeBelix: true }).length);
  if (catalogs.length < targetMin && !isTestEnv) {
    await Promise.race([
      prewarmAllLiveProviders().catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
    catalogs = getAllWarmProviderCatalogs().filter((c) => c.liveStreams.length > 0);
  }
  return catalogs;
}

let prewarmRunningPromise: Promise<void> | null = null;
export async function prewarmAllDefaultProviders(): Promise<void> {
  if (prewarmRunningPromise) return prewarmRunningPromise;
  prewarmRunningPromise = (async () => {
    await prewarmAllLiveProviders();
    const activeProviders = getAllActiveProviders({ includeBelix: true });
    for (const p of activeProviders) {
      const existing = serverCatalogCache.get(p.id);
      const alreadyWarmFull = Boolean(
        existing &&
          existing.expiresAt > Date.now() &&
          existing.data.status === 'ready' &&
          existing.data.liveStreams.length > 0 &&
          (existing.data.vodStreams.length > 0 || existing.data.seriesList.length > 0)
      );
      if (alreadyWarmFull) continue;
      await syncProviderCatalog(p.id, false).catch(() => null);
      // Stagger cold provider full syncs one-by-one so JSON parsing never starves live playback requests.
      await new Promise<void>((resolve) => setTimeout(resolve, 2_500));
    }
  })().finally(() => {
    prewarmRunningPromise = null;
  });
  return prewarmRunningPromise;
}

export async function waitForWarmCatalogs(timeoutMs = 2600): Promise<ProviderCatalogData[]> {
  let catalogs = getAllWarmProviderCatalogs();
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  if (
    catalogs.length < Math.min(4, getAllActiveProviders({ includeBelix: true }).length) &&
    !isTestEnv
  ) {
    await Promise.race([
      prewarmAllLiveProviders().catch(() => {}),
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

function getProviderFreeSlotsFast(providerId: string): number {
  const cfg = getDefaultProviderById(providerId);
  const rankedAcc = cfg ? getRotatedAccountOrder(cfg)[0] : undefined;
  const accMeta = rankedAcc
    ? accountMetaMap.get(buildAccountMetaKey(providerId, rankedAcc.account))
    : undefined;
  return accMeta
    ? Math.max(0, (accMeta.maxConnections || 1) - (accMeta.activeCons || 0))
    : 1;
}

function computeLiveBrowserRankScore(opts: {
  providerId: string;
  streamId: string;
  name: string;
  categoryName: string;
  playbackUrl: string;
  lang: ProviderTrackLang;
  qualityTag: string;
  qScore: number;
  tier?: '4k' | 'fhd' | 'hd' | 'sd';
}): {
  effectiveQScore: number;
  healthBonus: number;
  freeSlotsBonus: number;
} {
  const hay = `${opts.name} ${opts.categoryName}`.toLowerCase();
  const isHevcOrRaw = /\b(?:hevc|h\.?265|x265|raw)\b/i.test(hay);
  const is4k = opts.tier === '4k' || opts.qScore >= 390 || /\b(?:4k|uhd|2160)\b/i.test(opts.qualityTag);
  let effectiveQScore = 240;
  if (isHevcOrRaw) {
    effectiveQScore = 90;
  } else if (opts.tier === 'fhd' || opts.qScore >= 280) {
    effectiveQScore = 360;
  } else if (opts.tier === 'hd' && /720/i.test(opts.qualityTag)) {
    effectiveQScore = 310;
  } else if (is4k) {
    effectiveQScore = 150;
  } else if (opts.qScore <= 110) {
    effectiveQScore = 110;
  }

  const streamKey = `${opts.providerId}:${opts.streamId}`;
  const isBroken = Boolean(brokenLiveStreamCache.get(streamKey));
  const probe = liveHealthProbeCache.get(streamKey);
  const chHealth = channelHealthMonitor.getTrackHealth(opts.playbackUrl);

  let healthBonus = 0;
  if (isBroken || (probe && !probe.ok) || chHealth?.status === 'down') {
    healthBonus -= 500_000;
  } else if (chHealth?.status === 'degraded') {
    healthBonus -= 10_000;
  } else if (probe?.ok) {
    healthBonus += probe.mseIncompatible ? -40_000 : 80_000;
    if ((probe.fps || 0) >= 45) healthBonus += 15_000;
    if ((probe.height || 0) >= 1000) healthBonus += 10_000;
  }

  const freeSlots = getProviderFreeSlotsFast(opts.providerId);
  const isSingleSlotStrict = opts.providerId === 'sult-vo';
  const freeSlotsBonus = freeSlots > 0 ? (isSingleSlotStrict ? 25 : 150) : -250;

  return { effectiveQScore, healthBonus, freeSlotsBonus };
}

function buildBrowseGroupKey(
  tab: 'live' | 'movies' | 'series',
  item: ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem,
  lang?: ProviderTrackLang
): string {
  const parsed = extractStrictNormalizedVariants(item.name);
  let base = parsed.variants[0] || normalizeProviderSearchText(item.name);
  if (!base) base = String(item.name || '').trim().toLowerCase();
  base = base
    .replace(/\b(?:50fps|60fps|25fps|hdr10?\+?|dolby\s*vision|h264|h265|hevc|raw|backup|alt|option\s*\d+)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (tab === 'live') {
    const resolvedLang =
      lang || (item.langTag as ProviderTrackLang | undefined) || inferProviderTrackLang(item.categoryName, item.name);
    const langScope =
      resolvedLang === 'CAT' || resolvedLang === 'VOSE' ? 'ES' : resolvedLang || 'OTHER';
    return `${langScope}::${base || item.id}`;
  }
  if ('year' in item && item.year) {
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

const itemSearchMetaWeakCache = new WeakMap<
  object,
  { normName: string; lowerName: string; lowerCat: string; lowerProv: string }
>();

function getCachedItemSearchMeta(
  item: ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem
): { normName: string; lowerName: string; lowerCat: string; lowerProv: string } {
  const hit = itemSearchMetaWeakCache.get(item);
  if (hit) return hit;
  const computed = {
    normName: normalizeProviderSearchText(item.name),
    lowerName: item.name.toLowerCase(),
    lowerCat: item.categoryName.toLowerCase(),
    lowerProv: item.providerName.toLowerCase(),
  };
  itemSearchMetaWeakCache.set(item, computed);
  return computed;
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
      if (tab === 'live') {
        const liveItem = item as ProviderLiveItem;
        if (DEAD_XTREAM_STREAM_IDS.has(`${liveItem.providerId}:${liveItem.streamId}`)) {
          continue;
        }
      }
      fullListForCategories.push(item);
      if (categoryFilter !== 'all' && item.categoryName.trim().toLowerCase() !== categoryFilter) {
        continue;
      }

      const lang =
        (item.langTag as ProviderTrackLang | undefined) ||
        inferProviderTrackLang(item.categoryName, item.name);
      if (!matchesLangBucket(lang)) continue;

      if (rawQ) {
        const meta = getCachedItemSearchMeta(item);
        if (
          !meta.lowerName.includes(rawQ) &&
          !meta.lowerCat.includes(rawQ) &&
          !meta.lowerProv.includes(rawQ) &&
          (!normQ || !meta.normName.includes(normQ))
        ) {
          continue;
        }
      }

      const qScore = item.qualityScore ?? inferProviderQualityMeta(item.name, item.categoryName).score;
      const qualityTag = item.qualityTag || 'HD';
      const tier = qScore >= 850 ? ('4k' as const) : qScore >= 600 ? ('fhd' as const) : ('hd' as const);
      const langPrio = getBrowseLangPriority(lang);
      const relScore = getProviderReliabilityScore(item.providerId);
      let rank: number;
      if (tab === 'live') {
        const liveItem = item as ProviderLiveItem;
        const { effectiveQScore, healthBonus, freeSlotsBonus } = computeLiveBrowserRankScore({
          providerId: liveItem.providerId,
          streamId: liveItem.streamId,
          name: liveItem.name,
          categoryName: liveItem.categoryName,
          playbackUrl: liveItem.playbackUrl,
          lang,
          qualityTag,
          qScore,
          tier,
        });
        rank =
          sortMode === 'castellano'
            ? langPrio * 100_000 + effectiveQScore * 100 + relScore + freeSlotsBonus + healthBonus
            : effectiveQScore * 1_000 + langPrio * 300 + relScore + freeSlotsBonus + healthBonus;
      } else {
        rank =
          sortMode === 'castellano'
            ? langPrio * 100_000 + qScore * 100 + relScore
            : qScore * 1_000 + langPrio * 300 + relScore;
      }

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
      const key = buildBrowseGroupKey(tab, entry.item, entry.lang);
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
  if (!cfg || cfg.enabled === false) return null;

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

const warmProviderSearchCache = new LruTtlCache<
  string,
  { live: ProviderLiveItem[]; movies: ProviderMovieItem[]; series: ProviderSeriesItem[] }
>(250, 90 * 1000);

export function searchProviderCatalogsByQuery(
  catalogs: ProviderCatalogData[],
  query: string,
  kind: 'live' | 'movie' | 'series' | 'all' = 'all',
  limit = 20
): {
  live: ProviderLiveItem[];
  movies: ProviderMovieItem[];
  series: ProviderSeriesItem[];
  truncated: boolean;
} {
  const normQ = normalizeProviderSearchText(query);
  if (!normQ || normQ.length < 2 || catalogs.length === 0) {
    return { live: [], movies: [], series: [], truncated: false };
  }

  const tokens = normQ.split(' ').filter((t) => t.length >= 2);
  let truncated = false;

  const scoreItem = (
    item: ProviderLiveItem | ProviderMovieItem | ProviderSeriesItem
  ): number => {
    const meta = getCachedItemSearchMeta(item);
    const normN = meta.normName;
    if (!normN) return 0;

    let base = 0;
    if (normN === normQ) {
      base = 340;
    } else if (normN.includes(normQ)) {
      const strictVariants = extractStrictNormalizedVariants(item.name).variants;
      if (strictVariants.some((v) => v === normQ)) {
        base = 335;
      } else if (
        normN.startsWith(`${normQ} `) ||
        strictVariants.some((v) => v.startsWith(`${normQ} `))
      ) {
        base = 240;
      } else {
        base = 180;
      }
    } else if (tokens.length > 0 && tokens.every((tok) => normN.includes(tok))) {
      base = 140;
    } else if (meta.lowerCat.includes(normQ)) {
      base = 90;
    }

    if (base === 0) return 0;
    const lang =
      (item.langTag as ProviderTrackLang | undefined) ||
      inferProviderTrackLang(item.categoryName, item.name);
    const qScore = item.qualityScore ?? 400;
    const langBonus = lang === 'ES' ? 36 : lang === 'LAT' ? 18 : 0;
    const qualityBonus = Math.round(qScore / 20);
    return base + langBonus + qualityBonus;
  };

  const liveHits: Array<{ item: ProviderLiveItem; score: number }> = [];
  const movieHits: Array<{ item: ProviderMovieItem; score: number }> = [];
  const seriesHits: Array<{ item: ProviderSeriesItem; score: number }> = [];

  // Scan each media kind with its OWN independent budget (movies & series before live)
  // and NEVER break early on partial substring matches so exact titles are never skipped.
  if (kind === 'all' || kind === 'movie') {
    const movieDeadlineMs = Date.now() + 240;
    for (const cat of catalogs) {
      if (Date.now() > movieDeadlineMs) {
        truncated = true;
        break;
      }
      for (let i = 0; i < cat.vodStreams.length; i += 1) {
        if ((i & 1023) === 0 && Date.now() > movieDeadlineMs) {
          truncated = true;
          break;
        }
        const item = cat.vodStreams[i];
        const sc = scoreItem(item);
        if (sc > 0) movieHits.push({ item, score: sc });
      }
    }
  }

  if (kind === 'all' || kind === 'series') {
    const seriesDeadlineMs = Date.now() + 180;
    for (const cat of catalogs) {
      if (Date.now() > seriesDeadlineMs) {
        truncated = true;
        break;
      }
      for (let i = 0; i < cat.seriesList.length; i += 1) {
        if ((i & 1023) === 0 && Date.now() > seriesDeadlineMs) {
          truncated = true;
          break;
        }
        const item = cat.seriesList[i];
        const sc = scoreItem(item);
        if (sc > 0) seriesHits.push({ item, score: sc });
      }
    }
  }

  if (kind === 'all' || kind === 'live') {
    const liveDeadlineMs = Date.now() + 140;
    for (const cat of catalogs) {
      if (Date.now() > liveDeadlineMs) {
        truncated = true;
        break;
      }
      for (let i = 0; i < cat.liveStreams.length; i += 1) {
        if ((i & 1023) === 0 && Date.now() > liveDeadlineMs) {
          truncated = true;
          break;
        }
        const item = cat.liveStreams[i];
        const sc = scoreItem(item);
        if (sc > 0) liveHits.push({ item, score: sc });
      }
    }
  }

  // Bounded typo-tolerant fallback for movies & series when exact/substring pass found 0 VOD hits.
  if (
    (kind === 'all' || kind === 'movie' || kind === 'series') &&
    movieHits.length === 0 &&
    seriesHits.length === 0 &&
    normQ.length >= 4
  ) {
    const fuzzyDeadlineMs = Date.now() + 110;
    const maxDist = normQ.length >= 7 ? 2 : 1;
    const qFirstChar = normQ.charCodeAt(0);
    const scoreFuzzy = (
      item: ProviderMovieItem | ProviderSeriesItem
    ): number => {
      const meta = getCachedItemSearchMeta(item);
      const normN = meta.normName;
      if (!normN) return 0;
      let candidate = normN;
      if (Math.abs(candidate.length - normQ.length) > maxDist) {
        if (candidate.length > normQ.length + 8) return 0;
        const primaryVariant = extractStrictNormalizedVariants(item.name).variants[0];
        if (!primaryVariant || Math.abs(primaryVariant.length - normQ.length) > maxDist) return 0;
        candidate = primaryVariant;
      }
      if (candidate.charCodeAt(0) !== qFirstChar && normQ.length <= 6) return 0;
      const dist = damerauLevenshteinDistance(normQ, candidate, maxDist);
      if (dist > maxDist) return 0;
      const lang =
        (item.langTag as ProviderTrackLang | undefined) ||
        inferProviderTrackLang(item.categoryName, item.name);
      const qScore = item.qualityScore ?? 400;
      const langBonus = lang === 'ES' ? 36 : lang === 'LAT' ? 18 : 0;
      return (dist === 1 ? 210 : 165) + langBonus + Math.round(qScore / 20);
    };

    if (kind === 'all' || kind === 'movie') {
      for (const cat of catalogs) {
        if (Date.now() > fuzzyDeadlineMs) break;
        for (let i = 0; i < cat.vodStreams.length; i += 1) {
          if ((i & 1023) === 0 && Date.now() > fuzzyDeadlineMs) break;
          const item = cat.vodStreams[i];
          const sc = scoreFuzzy(item);
          if (sc > 0) movieHits.push({ item, score: sc });
        }
      }
    }
    if (kind === 'all' || kind === 'series') {
      for (const cat of catalogs) {
        if (Date.now() > fuzzyDeadlineMs) break;
        for (let i = 0; i < cat.seriesList.length; i += 1) {
          if ((i & 1023) === 0 && Date.now() > fuzzyDeadlineMs) break;
          const item = cat.seriesList[i];
          const sc = scoreFuzzy(item);
          if (sc > 0) seriesHits.push({ item, score: sc });
        }
      }
    }
  }

  return {
    live: liveHits.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.item),
    movies: movieHits.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.item),
    series: seriesHits.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.item),
    truncated,
  };
}

export function searchWarmProviderCatalog(
  query: string,
  kind: 'live' | 'movie' | 'series' | 'all' = 'all',
  limit = 20
): { live: ProviderLiveItem[]; movies: ProviderMovieItem[]; series: ProviderSeriesItem[] } {
  const normQ = normalizeProviderSearchText(query);
  if (!normQ || normQ.length < 2) return { live: [], movies: [], series: [] };
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0) return { live: [], movies: [], series: [] };

  const cacheSig = `${kind}|${limit}|${normQ}|${catalogs.map((c) => c.syncedAt || 0).join(',')}`;
  const cached = warmProviderSearchCache.get(cacheSig);
  if (cached) return cached;

  const result = searchProviderCatalogsByQuery(catalogs, query, kind, limit);
  const out = {
    live: result.live,
    movies: result.movies,
    series: result.series,
  };
  if (!result.truncated) {
    warmProviderSearchCache.set(cacheSig, out);
  }
  return out;
}

let curatedMoviesCache: { sig: string; ts: number; items: ProviderMovieItem[] } | null = null;
let curatedSeriesCache: { sig: string; ts: number; items: ProviderSeriesItem[] } | null = null;

export function getCuratedWarmProviderMovies(limit = 30): ProviderMovieItem[] {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0) return [];
  const sig = catalogs.map((c) => `${c.providerId}:${c.syncedAt || 0}:${c.vodStreams.length}`).join('|');
  if (
    curatedMoviesCache &&
    curatedMoviesCache.sig === sig &&
    Date.now() - curatedMoviesCache.ts < 5 * 60 * 1000 &&
    curatedMoviesCache.items.length >= limit
  ) {
    return curatedMoviesCache.items.slice(0, limit);
  }
  const candidates: Array<{ item: ProviderMovieItem; score: number }> = [];
  for (const cat of catalogs) {
    for (const item of cat.vodStreams) {
      const lang =
        (item.langTag as ProviderTrackLang | undefined) ||
        inferProviderTrackLang(item.categoryName, item.name);
      const qScore = item.qualityScore ?? inferProviderQualityMeta(item.name, item.categoryName).score;
      if (lang !== 'ES' && qScore < 850) continue;
      const extBonus = item.ext === 'mp4' || item.ext === 'm3u8' ? 50 : 0;
      const langBonus = lang === 'ES' ? 500 : lang === 'LAT' ? 180 : 120;
      candidates.push({ item, score: langBonus + qScore + extBonus });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const maxCacheLimit = Math.max(limit, 60);
  const out: ProviderMovieItem[] = [];
  const seen = new Set<string>();
  for (const { item } of candidates) {
    const norm = getCachedItemSearchMeta(item).normName;
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(item);
    if (out.length >= maxCacheLimit) break;
  }
  curatedMoviesCache = { sig, ts: Date.now(), items: out };
  return out.slice(0, limit);
}

export function getCuratedWarmProviderSeries(limit = 30): ProviderSeriesItem[] {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0) return [];
  const sig = catalogs.map((c) => `${c.providerId}:${c.syncedAt || 0}:${c.seriesList.length}`).join('|');
  if (
    curatedSeriesCache &&
    curatedSeriesCache.sig === sig &&
    Date.now() - curatedSeriesCache.ts < 5 * 60 * 1000 &&
    curatedSeriesCache.items.length >= limit
  ) {
    return curatedSeriesCache.items.slice(0, limit);
  }
  const candidates: Array<{ item: ProviderSeriesItem; score: number }> = [];
  for (const cat of catalogs) {
    for (const item of cat.seriesList) {
      const lang =
        (item.langTag as ProviderTrackLang | undefined) ||
        inferProviderTrackLang(item.categoryName, item.name);
      const qScore = item.qualityScore ?? inferProviderQualityMeta(item.name, item.categoryName).score;
      if (lang !== 'ES' && qScore < 850) continue;
      const langBonus = lang === 'ES' ? 500 : lang === 'LAT' ? 180 : 120;
      candidates.push({ item, score: langBonus + qScore });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const maxCacheLimit = Math.max(limit, 60);
  const out: ProviderSeriesItem[] = [];
  const seen = new Set<string>();
  for (const { item } of candidates) {
    const norm = getCachedItemSearchMeta(item).normName;
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(item);
    if (out.length >= maxCacheLimit) break;
  }
  curatedSeriesCache = { sig, ts: Date.now(), items: out };
  return out.slice(0, limit);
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
      const probe = liveHealthProbeCache.get(streamKey);
      const chHealth = channelHealthMonitor.getTrackHealth(item.playbackUrl);
      if (
        DEAD_XTREAM_STREAM_IDS.has(streamKey) ||
        brokenLiveStreamCache.get(streamKey) ||
        (probe && !probe.ok) ||
        chHealth?.status === 'down'
      ) {
        continue;
      }
      if (/\b(?:adult|xxx|18\+|porn|erotic)\b/i.test(`${item.categoryName} ${item.name}`)) continue;
      if (EXCLUDED_NON_ASIAN_NOW_RE.test(`${item.categoryName} ${item.name}`)) continue;
      if (/(?:^|[^0-9])1001(?:[^0-9]|$)/i.test(`${item.categoryName} ${item.name}`)) continue;
      const normName = normalizeAsianChannelGroupingKey(item.name);
      if (!normName || normName.length < 2) continue;
      if (cleanQ && !normName.includes(cleanQ) && !item.categoryName.toLowerCase().includes(cleanQ)) {
        continue;
      }
      const lang = inferProviderTrackLang(item.categoryName, item.name);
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
      const freeSlotsBonus = getProviderFreeSlotsFast(cat.providerId) > 0 && cat.providerId !== 'sult-vo' ? 120 : 0;
      const probeBonus = probe?.ok ? (probe.mseIncompatible ? -200 : 160) : 0;
      const rank =
        (lang === 'ES' ? 650 : lang === 'HK' || lang === 'TW' || lang === 'ZH' ? 420 : isSportsOrEs ? 300 : 0) +
        effectiveQualityScore +
        freeSlotsBonus +
        probeBonus +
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
  hayCompact: string;
  lang: ProviderTrackLang;
  quality: ProviderQualityMeta;
  isTimedOrEventSlot: boolean;
  isMultiplexEventCat: boolean;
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
      if (/\b1001\b/i.test(`${item.name} ${item.categoryName}`)) continue;
      const hay = normalizeSportsKeywordMatchText(`${item.name} ${item.categoryName}`);
      if (!hay) continue;
      const hayCompact = hay
        .replace(/\bla\s+liga\b/g, 'laliga')
        .replace(/\blcampeons\b/g, 'liga de campeones');
      const lang: ProviderTrackLang = inferProviderTrackLang(item.categoryName, item.name);
      const quality = inferProviderQualityMeta(item.name, item.categoryName);
      const isTimedOrEventSlot =
        /^\s*end\s*\|/i.test(item.name) ||
        /\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\)/.test(item.name) ||
        /\s+-\s+.+\|/.test(item.name) ||
        /\bvs\.?\b/i.test(item.name) ||
        /\bdazn\s+0[1-9]\b|\bdazn\s+[1-9][0-9]\b/i.test(item.name);
      const isMultiplexEventCat = /\b(?:events?|ppv|max\s*sport)\b/i.test(item.categoryName);
      entries.push({
        item,
        hay,
        hayCompact,
        lang,
        quality,
        isTimedOrEventSlot,
        isMultiplexEventCat,
      });
    }
  }
  warmLiveSportsIndexCache = { sig, entries, queryCache: new Map() };
  return warmLiveSportsIndexCache;
}

function isWarmLiveItemKnownDead(item: ProviderLiveItem): boolean {
  if (/\b1001\b/i.test(`${item.name} ${item.categoryName}`)) {
    return true;
  }
  const streamKey = `${item.providerId}:${item.streamId}`;
  if (DEAD_XTREAM_STREAM_IDS.has(streamKey) || brokenLiveStreamCache.get(streamKey)) {
    return true;
  }
  const probe = liveHealthProbeCache.get(streamKey);
  if (probe && !probe.ok) {
    return true;
  }
  const health = channelHealthMonitor.getTrackHealth(item.playbackUrl);
  if (health?.status === 'down') {
    return true;
  }
  return false;
}

export function findWarmSportsChannelTracks(
  keywords: string[],
  preferredLangs: string[] = ['ES'],
  limit = 10,
  strictLangMatch = false
): TrackRecord[] {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0 || keywords.length === 0) return [];
  const normKeywords = keywords
    .map((k) => normalizeSportsKeywordMatchText(k))
    .filter((k) => k.length >= 2);
  if (normKeywords.length === 0) return [];

  const prefList = preferredLangs.map((l) => l.toUpperCase());
  const { entries, queryCache } = getIndexedWarmLiveSportsEntries(catalogs);
  const queryKey = `${normKeywords.join('|')}::${prefList.join(',')}::${limit}::${strictLangMatch ? 1 : 0}`;
  const memoized = queryCache.get(queryKey);
  if (memoized) {
    const stillAlive = memoized.filter((t) => {
      const m = String(t.sourceUrl || '').match(/^\/api\/providers\/live\/([^/]+)\/([^.]+)/);
      if (m) {
        const key = `${decodeURIComponent(m[1])}:${decodeURIComponent(m[2])}`;
        if (DEAD_XTREAM_STREAM_IDS.has(key) || brokenLiveStreamCache.get(key)) return false;
        const p = liveHealthProbeCache.get(key);
        if (p && !p.ok) return false;
      }
      return channelHealthMonitor.getTrackHealth(t.sourceUrl)?.status !== 'down';
    });
    if (stillAlive.length === memoized.length || stillAlive.length >= Math.max(4, Math.floor(limit / 2))) {
      return stillAlive.map((t) => ({ ...t }));
    }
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
    if (entry.item.providerId === 'octopus-tv') continue;
    if ((strictAsianOnly || strictLangMatch) && prefSet.size > 0 && !prefSet.has(entry.lang)) continue;
    if (entry.isTimedOrEventSlot) continue;
    if (!asksMotorSports && /\b(?:f1|formula\s*1|moto\s*gp|motogp|moto2|moto3)\b/i.test(entry.item.name)) {
      continue;
    }
    if (isWarmLiveItemKnownDead(entry.item)) continue;
    let keywordScore = 0;
    let matchedMainUnnumbered = false;
    let matchedSubchannelPenalty = false;
    for (let j = 0; j < normKeywords.length; j++) {
      const kw = normKeywords[j];
      const kwCompact = kw
        .replace(/\bla\s+liga\b/g, 'laliga')
        .replace(/\blcampeons\b/g, 'liga de campeones');
      const kwNumMatch = kw.match(/\b([1-9]|1[0-9])\b/);
      const entryNumMatch = entry.hay.match(/\b([1-9]|1[0-9])\b/);
      if (kwNumMatch && entryNumMatch && kwNumMatch[1] !== entryNumMatch[1]) {
        continue;
      }
      const kwAsksLaLiga = /\blaliga\b/.test(kwCompact);
      const entryHasLaLiga = /\blaliga\b/.test(entry.hayCompact);
      const kwAsksNumberedDazn = /\bdazn\s*[1-4]\b/.test(kw) && !kwAsksLaLiga;
      if (kwAsksLaLiga && !entryHasLaLiga) {
        continue;
      }
      if (kwAsksNumberedDazn && (entryHasLaLiga || /\bhypermotion\b/.test(entry.hayCompact))) {
        continue;
      }
      const isExact = entry.hay === kw || entry.hayCompact === kwCompact;
      const isIncl = entry.hay.includes(kw) || entry.hayCompact.includes(kwCompact);
      if (isExact) {
        keywordScore = Math.max(keywordScore, 420);
      } else if (isIncl) {
        keywordScore = Math.max(keywordScore, 240 + Math.min(80, kw.length * 4));
      }
      if ((isExact || isIncl) && !kwNumMatch) {
        if (!entryNumMatch && !/\bbar\b/i.test(entry.hay)) {
          matchedMainUnnumbered = true;
        } else {
          matchedSubchannelPenalty = true;
        }
      }
    }
    if (keywordScore === 0) continue;

    const langBonus = prefSet.has(entry.lang)
      ? 720
      : entry.lang === 'ES'
      ? 420
      : entry.lang === 'HK' || entry.lang === 'TW'
      ? 240
      : 40;
    const isHevcOrUhdOrHdr = /\b(?:hevc|h\.?265|x265|raw|4k|uhd|hdr)\b/i.test(
      `${entry.item.name} ${entry.item.categoryName}`
    );
    const effectiveQualityScore = isHevcOrUhdOrHdr ? 140 : entry.quality.score;
    const channelRoleAdj =
      (matchedMainUnnumbered ? 140 : matchedSubchannelPenalty ? -140 : 0) +
      (entry.isMultiplexEventCat ? -90 : 0) +
      (isHevcOrUhdOrHdr ? -260 : 0);
    const providerBonus = getProviderReliabilityScore(entry.item.providerId);
    candidates.push({
      item: entry.item,
      lang: entry.lang,
      quality: entry.quality,
      score: keywordScore + langBonus + effectiveQualityScore + providerBonus + channelRoleAdj,
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  // Diversify across providers (up to 3 top candidates per provider in round-robin, then fill remaining slots)
  const byProvider = new Map<string, typeof candidates>();
  for (const c of candidates) {
    const list = byProvider.get(c.item.providerId) || [];
    list.push(c);
    byProvider.set(c.item.providerId, list);
  }
  const orderedDiversified: typeof candidates = [];
  const usedUrls = new Set<string>();
  const providerQueues = Array.from(byProvider.values()).sort(
    (a, b) => (b[0]?.score ?? 0) - (a[0]?.score ?? 0)
  );
  for (let round = 0; round < 3 && orderedDiversified.length < limit; round++) {
    for (const q of providerQueues) {
      const c = q[round];
      if (!c || usedUrls.has(c.item.playbackUrl)) continue;
      usedUrls.add(c.item.playbackUrl);
      orderedDiversified.push(c);
      if (orderedDiversified.length >= limit) break;
    }
  }
  for (const c of candidates) {
    if (orderedDiversified.length >= limit) break;
    if (usedUrls.has(c.item.playbackUrl)) continue;
    usedUrls.add(c.item.playbackUrl);
    orderedDiversified.push(c);
  }

  const tracks: TrackRecord[] = orderedDiversified.map((c) => ({
    id: `xt-${c.item.id}`,
    label: `${c.item.name.replace(/^\[[^\]]+\]\s*/g, '').trim()} · ${c.item.providerName}`,
    lang: c.lang,
    quality: c.quality.qualityLabel,
    sourceUrl: c.item.playbackUrl,
    resolvedStreamUrl: c.item.playbackUrl,
    resolverType: 'tdt_hls',
  }));

  if (queryCache.size >= 256) {
    const oldest = queryCache.keys().next().value;
    if (oldest !== undefined) queryCache.delete(oldest);
  }
  queryCache.set(queryKey, tracks);
  return tracks.map((t) => ({ ...t }));
}

function cleanMatchEventStreamTitle(rawName: string): string {
  let clean = String(rawName || '').trim();
  // Strip leading channel prefix like "DAZN ES 07| " or "PRIME ES 14| "
  const pipeParts = clean.split('|').map((p) => p.trim()).filter(Boolean);
  if (pipeParts.length >= 2) {
    const matchPart = pipeParts.find((p) => /\s+(?:vs\.?|v\.?|contra|-)\s+/i.test(p));
    if (matchPart) clean = matchPart;
  }
  clean = clean
    .replace(/\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((?:la\s+dazoneta|hd|fhd|4k|uhd|es|en|fr|live|ppv)\)/gi, ' ')
    .replace(/\b(?:round of \d+|matchday \d+|jornada \d+|laliga ea sports|premier league|champions league|serie a|bundesliga|copa del rey)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean;
}

export function findWarmMatchEventTracks(opts: {
  homeTeam: string;
  awayTeam: string;
  kickoffMs?: number;
  preferredLangs?: string[];
  limit?: number;
  matchesFixtureTitle: (title: string) => boolean;
}): TrackRecord[] {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0) return [];
  const limit = opts.limit ?? 10;
  const prefList = (opts.preferredLangs || ['ES']).map((l) => l.toUpperCase());
  const prefSet = new Set(prefList);
  const targetKickoffMs = opts.kickoffMs && opts.kickoffMs > 0 ? opts.kickoffMs : Date.now();
  const nonFootballEventRe =
    /\b(?:nba|basketball|baloncesto|euroleague|euroliga|acb|nfl|nhl|mlb|tennis|tenis|davis\s*cup|billie\s*jean|fed\s*cup|hopman|united\s*cup|atp|wta|grand\s*slam|wimbledon|roland\s*garros|golf|padel|f1|formula\s*1|motogp|moto\s*2|moto\s*3|nascar|indycar|supercars|boxeo|boxing|ufc|mma|cricket|rugby|cycling|ciclismo|handball|balonmano|volleyball|voleibol|waterpolo|snooker|darts|badminton|futsal|esports?|women|femenino|femenina|femeni)\b/i;

  const candidates: Array<{
    item: ProviderLiveItem;
    lang: ProviderTrackLang;
    quality: ProviderQualityMeta;
    score: number;
  }> = [];

  for (const cat of catalogs) {
    if (cat.providerId === 'octopus-tv') continue;
    for (const item of cat.liveStreams) {
      if (/^\s*end\s*\|/i.test(item.name)) continue;
      if (/[▼●★◆■►]{2}|---.*---|\*{3,}|={3,}/.test(item.name)) continue;
      if (!/\s+(?:vs\.?|v\.?|contra|-)\s+/i.test(item.name)) continue;
      if (nonFootballEventRe.test(`${item.name} ${item.categoryName}`)) continue;
      if (isWarmLiveItemKnownDead(item)) continue;

      const dateTimeMatch = item.name.match(/\((\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})\)/);
      if (dateTimeMatch) {
        const parsedIso = `${dateTimeMatch[1]}T${dateTimeMatch[2]}Z`;
        const parsedMs = Date.parse(parsedIso);
        if (Number.isFinite(parsedMs) && Math.abs(parsedMs - targetKickoffMs) > 18 * 3600 * 1000) {
          continue;
        }
      } else {
        const dateOnlyMatch = item.name.match(/\((\d{4}-\d{2}-\d{2})\)/);
        if (dateOnlyMatch) {
          const parsedMs = Date.parse(`${dateOnlyMatch[1]}T12:00:00Z`);
          if (Number.isFinite(parsedMs) && Math.abs(parsedMs - targetKickoffMs) > 30 * 3600 * 1000) {
            continue;
          }
        }
      }

      const cleanTitle = cleanMatchEventStreamTitle(item.name);
      if (!cleanTitle || !opts.matchesFixtureTitle(cleanTitle)) continue;

      const lang = inferProviderTrackLang(item.categoryName, item.name);
      const quality = inferProviderQualityMeta(item.name, item.categoryName);
      const isHevcOrRaw = /\b(?:hevc|h\.?265|x265|raw)\b/i.test(item.name);
      const langBonus = prefSet.has(lang)
        ? 900
        : lang === 'ES'
        ? 850
        : lang === 'EN'
        ? 520
        : lang === 'FR' || lang === 'IT' || lang === 'PT' || lang === 'DE'
        ? 180
        : 60;
      const providerBonus = getProviderReliabilityScore(item.providerId);
      const codecBonus = isHevcOrRaw ? -240 : 120;
      candidates.push({
        item,
        lang,
        quality,
        score: langBonus + quality.score + providerBonus + codecBonus,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const seenUrls = new Set<string>();
  const byProvider = new Map<string, typeof candidates>();
  for (const c of candidates) {
    if (seenUrls.has(c.item.playbackUrl)) continue;
    seenUrls.add(c.item.playbackUrl);
    const list = byProvider.get(c.item.providerId) || [];
    list.push(c);
    byProvider.set(c.item.providerId, list);
  }
  const ordered: typeof candidates = [];
  const queues = Array.from(byProvider.values()).sort((a, b) => (b[0]?.score ?? 0) - (a[0]?.score ?? 0));
  for (let round = 0; round < 3 && ordered.length < limit; round++) {
    for (const q of queues) {
      if (q[round] && ordered.length < limit) ordered.push(q[round]);
    }
  }
  return ordered.map((c) => ({
    id: `xt-ev-${c.item.id}`,
    label: `${c.item.name.replace(/^\[[^\]]+\]\s*/g, '').replace(/\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\)/g, '').trim()} · ${c.item.providerName}`,
    lang: c.lang,
    quality: c.quality.qualityLabel,
    sourceUrl: c.item.playbackUrl,
    resolvedStreamUrl: c.item.playbackUrl,
    resolverType: 'tdt_hls',
  }));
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
    const lang = inferProviderTrackLang(categoryName, itemName, { strictSpanish: true });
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
        ? -120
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
      const titleIdx = scheduleWarmCatalogTitleIndex(cat);
      if (titleIdx.movieReady) {
        const seenMovieItems = new Set<ProviderMovieItem>();
        for (const hint of targetHintSet) {
          const bucket = titleIdx.movieByVariant.get(hint);
          if (!bucket) continue;
          for (const item of bucket) {
            if (seenMovieItems.has(item)) continue;
            seenMovieItems.add(item);
            const strict = doesStrictTitleMatch(item.name, item.year ?? '', targetHintSet, targetYear);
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
      } else {
        for (let i = 0; i < cat.vodStreams.length; i += 1) {
          if (i > 0 && (i & 2047) === 0) {
            await new Promise<void>((r) => setImmediate(r));
          }
          const item = cat.vodStreams[i];
          const strict = doesStrictTitleMatch(item.name, item.year ?? '', targetHintSet, targetYear);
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
    }

    const knownLangMovies = candidates.filter((c) => c.lang !== 'OTHER');
    const finalMoviePool = knownLangMovies.length > 0 ? knownLangMovies : candidates;
    finalMoviePool.sort((a, b) => b.score - a.score);
    for (const cand of finalMoviePool.slice(0, limit)) {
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
    const titleIdx = scheduleWarmCatalogTitleIndex(cat);
    if (titleIdx.seriesReady) {
      const seenSeriesItems = new Set<ProviderSeriesItem>();
      for (const hint of targetHintSet) {
        const bucket = titleIdx.seriesByVariant.get(hint);
        if (!bucket) continue;
        for (const item of bucket) {
          if (seenSeriesItems.has(item)) continue;
          seenSeriesItems.add(item);
          const strict = doesStrictTitleMatch(item.name, item.year ?? '', targetHintSet, targetYear);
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
    } else {
      for (let i = 0; i < cat.seriesList.length; i += 1) {
        if (i > 0 && (i & 2047) === 0) {
          await new Promise<void>((r) => setImmediate(r));
        }
        const item = cat.seriesList[i];
        const strict = doesStrictTitleMatch(item.name, item.year ?? '', targetHintSet, targetYear);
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
  }

  seriesCandidates.sort((a, b) => b.score - a.score);
  const topSeries = seriesCandidates.slice(0, 6);
  // Collect series info incrementally so one slow/offline Xtream panel never blocks fast providers
  const infoResults: Array<Awaited<ReturnType<typeof fetchProviderSeriesInfo>> | null> = new Array(
    topSeries.length
  ).fill(null);
  if (topSeries.length > 0) {
    await new Promise<void>((resolve) => {
      let remaining = topSeries.length;
      let matchedCount = 0;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(hardTimer);
        if (graceTimer) clearTimeout(graceTimer);
        resolve();
      };
      const hardTimer = setTimeout(finish, 2_400);
      let graceTimer: ReturnType<typeof setTimeout> | null = null;

      topSeries.forEach(({ item }, idx) => {
        Promise.race([
          fetchProviderSeriesInfo(item.providerId, item.seriesId).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 2_200)),
        ]).then((info) => {
          infoResults[idx] = info;
          if (info) {
            const seasonEps = info.episodesBySeason[String(season)] || [];
            if (seasonEps.some((e) => e.episodeNum === episode)) {
              matchedCount += 1;
              if (matchedCount === 1 && !graceTimer) {
                const firstLangMatchesPref = topSeries[idx]?.lang === preferredLang;
                // Wait longer when the first responding provider is not the preferred language (e.g. LAT before ES).
                graceTimer = setTimeout(finish, firstLangMatchesPref ? 450 : 1250);
              }
            }
          }
          remaining -= 1;
          if (remaining <= 0) finish();
        });
      });
    });
  }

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
    const resolvedEpLang = meta.lang !== 'OTHER' ? meta.lang : cand.lang;
    episodeCandidates.push({
      ep,
      seriesItem: cand.item,
      lang: resolvedEpLang,
      quality: epQuality.score >= cand.quality.score ? epQuality : cand.quality,
      score: cand.score + meta.bonus,
    });
  }

  const knownLangEpisodes = episodeCandidates.filter((c) => c.lang !== 'OTHER');
  const finalEpisodePool = knownLangEpisodes.length > 0 ? knownLangEpisodes : episodeCandidates;
  finalEpisodePool.sort((a, b) => b.score - a.score);
  for (const { ep, seriesItem, lang, quality } of finalEpisodePool) {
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

let priorityXtreamTracksCache: {
  sig: string;
  ts: number;
  byChannelId: Map<string, Array<{ baseScore: number; streamKey: string; track: TrackRecord }>>;
} | null = null;

export function injectPriorityXtreamTracksIntoChannels(
  channels: SpanishTdtChannel[]
): SpanishTdtChannel[] {
  const catalogs = getAllWarmProviderCatalogs();
  if (catalogs.length === 0 || !Array.isArray(channels) || channels.length === 0) {
    return channels;
  }

  const catalogSig = catalogs
    .map((c) => `${c.providerId}:${c.syncedAt || 0}:${c.liveStreams.length}`)
    .join('|');

  let baseByChannelId =
    priorityXtreamTracksCache &&
    priorityXtreamTracksCache.sig === catalogSig &&
    Date.now() - priorityXtreamTracksCache.ts < 45_000
      ? priorityXtreamTracksCache.byChannelId
      : null;

  if (!baseByChannelId) {
    baseByChannelId = new Map<
      string,
      Array<{ baseScore: number; streamKey: string; track: TrackRecord }>
    >();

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
        if (DEAD_XTREAM_STREAM_IDS.has(streamKey)) {
          continue;
        }
        const targetId = matchPrioritySpanishChannelKey(item.name, item.categoryName);
        if (!targetId) continue;
        if (
          cat.providerId === 'octopus-tv' &&
          /^(?:dazn|mplus-(?:laliga|hypermotion|champions|deportes|vamos|golf|eurosport)|bein|espn|dsports|tnt-sports)/i.test(
            targetId
          )
        ) {
          continue;
        }
        if ((targetId === 'mplus-laliga' || targetId === 'dazn-laliga') && streamKey === 'shark-pro:729724') {
          continue;
        }

        const lang =
          (item.langTag as ProviderTrackLang | undefined) ||
          inferProviderTrackLang(item.categoryName, item.name);
        if (lang !== 'ES' && lang !== 'CAT' && lang !== 'VOSE') {
          continue;
        }
        const qLabel = item.qualityTag || inferProviderQualityMeta(item.name, item.categoryName).qualityLabel;
        const isKnownHevc =
          /\/live\/ultra-vip\/(?:738727|738728|738729|720483)\b/i.test(item.playbackUrl) ||
          /\b(?:hevc|h\.?265|x265|4k|uhd)\b/i.test(`${item.name} ${item.categoryName}`);
        const baseScore = scorePriorityLiveTrack({
          name: isKnownHevc && !/\bhevc\b/i.test(item.name) ? `${item.name} HEVC` : item.name,
          categoryName: item.categoryName,
          langTag: lang,
          qualityLabel: qLabel,
          providerScore: getProviderReliabilityScore(cat.providerId),
          freeSlots: cat.providerId === 'sult-vo' && freeSlots <= 1 ? 0 : freeSlots,
        });

        const list = baseByChannelId.get(targetId) || [];
        list.push({
          baseScore,
          streamKey,
          track: {
            id: `xt-prio-${item.id}`,
            label: `${item.providerName} · ${qLabel}`,
            lang,
            quality: qLabel,
            sourceUrl: item.playbackUrl,
            resolvedStreamUrl: item.playbackUrl,
            resolverType: 'tdt_hls',
          },
        });
        baseByChannelId.set(targetId, list);
      }
    }

    priorityXtreamTracksCache = {
      sig: catalogSig,
      ts: Date.now(),
      byChannelId: baseByChannelId,
    };
  }

  if (baseByChannelId.size === 0) return channels;

  const byChannelId = new Map<string, Array<{ score: number; track: TrackRecord }>>();
  for (const [chId, rawList] of baseByChannelId.entries()) {
    const scoredList: Array<{ score: number; track: TrackRecord }> = [];
    for (const entry of rawList) {
      const knownHealth = channelHealthMonitor.getTrackHealth(entry.track.sourceUrl);
      const isTempBroken = Boolean(
        brokenLiveStreamCache.get(entry.streamKey) || knownHealth?.status === 'down'
      );
      const knownProbe = liveHealthProbeCache.get(entry.streamKey);
      let score = entry.baseScore;
      if (knownHealth?.latencyMs) {
        score += Math.max(0, Math.round((1500 - Math.min(1500, knownHealth.latencyMs)) / 25));
      }
      if (isTempBroken || (knownProbe && !knownProbe.ok)) {
        score -= 1_200;
      } else if (knownProbe?.ok && !knownProbe.mseIncompatible) {
        score += 180;
      }
      scoredList.push({ score, track: entry.track });
    }
    byChannelId.set(chId, scoredList);
  }

  return channels.map((ch) => {
    const extra = byChannelId.get(ch.id);
    if (!extra || extra.length === 0) return ch;
    const sortedExtra = [...extra].sort((a, b) => b.score - a.score);
    const seenUrls = new Set(ch.channels.map((tr) => tr.sourceUrl));
    const addedExtraUrls = new Set<string>();
    const seenProviderSlot = new Set<string>(
      ch.channels.map((tr) => `${tr.label.toLowerCase()}|${(tr.lang || 'ES').toUpperCase()}`)
    );
    const uniqueExtras: TrackRecord[] = [];
    for (const entry of sortedExtra) {
      const tr = entry.track;
      if (seenUrls.has(tr.sourceUrl)) continue;
      const slotKey = `${tr.label.toLowerCase()}|${(tr.lang || 'ES').toUpperCase()}`;
      if (seenProviderSlot.has(slotKey)) continue;
      seenUrls.add(tr.sourceUrl);
      addedExtraUrls.add(tr.sourceUrl);
      seenProviderSlot.add(slotKey);
      uniqueExtras.push(tr);
      if (uniqueExtras.length >= 6) break;
    }
    if (uniqueExtras.length === 0) return ch;
    // PREFERENCIA ABSOLUTA A LOS 6 SERVIDORES IPTV EN TODOS LOS CANALES (MÓVIL Y TV):
    // Las señales de nuestros 6 servidores (VOD 4K, Shark Pro, Sult-Vo, Octopus TV, Ultra VIP, 24TV)
    // van siempre primero (posiciones 0, 1, 2, 3...). Las fuentes públicas/DVB quedan como fallback real.
    const fallbackExisting = ch.channels.filter((tr) => !addedExtraUrls.has(tr.sourceUrl));
    return {
      ...ch,
      channels: [...uniqueExtras, ...fallbackExisting],
    };
  });
}

async function readUpstreamHeadChunkValid(upstream: Response, timeoutMs = 2_200): Promise<boolean> {
  if (!upstream.body) return false;
  const reader = upstream.body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Network packet boundaries are not media boundaries. Keep a single deadline
    // and a bounded prefix even if the first read only contains a few bytes.
    const deadline = new Promise<null>(resolve => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    const prefix = Buffer.alloc(96);
    let offset = 0;
    while (offset < 16) {
      const chunk = await Promise.race([reader.read(), deadline]);
      if (!chunk || chunk.done || !chunk.value.length) return false;
      const bytes = chunk.value.subarray(0, prefix.length - offset);
      prefix.set(bytes, offset);
      offset += bytes.length;
    }
    const sample = prefix.toString('utf8', 0, offset).trimStart().toLowerCase();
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
    clearTimeout(timer);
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
    probeAliveCache.set(cacheKey, ok, ok ? 45_000 : 2_000);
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

  // A transient miss must not poison a fresh playback attempt.
  probeAliveCache.set(cacheKey, false, 2_000);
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
  prefetchLiveSegment = false,
  meta?: { providerId?: string; streamId?: string; sequenceKey?: string }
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
              opaqueSubPlaylistCache.set(token, {
                rawUrl: absUri,
                referer,
                ts: now,
                providerId: meta?.providerId,
                streamId: meta?.streamId,
              });
              return `URI="${originPrefix}/api/providers/sub/${token}.m3u8${absSuffix}"`;
            }
            opaqueSegmentCache.set(token, {
              rawUrl: absUri,
              referer,
              ts: now,
              providerId: meta?.providerId,
              streamId: meta?.streamId,
            });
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
        opaqueSubPlaylistCache.set(token, {
          rawUrl: absUrl,
          referer,
          ts: now,
          providerId: meta?.providerId,
          streamId: meta?.streamId,
        });
        out.push(`${originPrefix}/api/providers/sub/${token}.m3u8${absSuffix}`);
      } else {
        const extMatch = absUrl.match(/\.(m4s|mp4|aac|ts)(\?|$)/i);
        const ext = extMatch ? extMatch[1].toLowerCase() : 'ts';
        opaqueSegmentCache.set(token, {
          rawUrl: absUrl,
          referer,
          ts: now,
          providerId: meta?.providerId,
          streamId: meta?.streamId,
        });
        writtenSegmentTokens.push({ token, rawUrl: absUrl, referer });
        out.push(`${originPrefix}/api/providers/seg/${token}.${ext}`);
      }
    } catch {
      nextIsPlaylist = false;
      out.push(rawLine);
    }
  }

  if (meta?.providerId && meta?.streamId && writtenSegmentTokens.length > 0) {
    latestProviderStreamSegmentsMap.set(
      `${meta.providerId}:${meta.streamId}`,
      writtenSegmentTokens.map((item) => ({
        token: item.token,
        rawUrl: item.rawUrl,
        referer: item.referer,
      }))
    );
  }

  if (prefetchLiveSegment && writtenSegmentTokens.length > 0) {
    const targetSeg = writtenSegmentTokens[writtenSegmentTokens.length - 1];
    prefetchProviderSegmentBuffer(targetSeg.token, targetSeg.rawUrl, targetSeg.referer).catch(() => {});
  }

  const seqStreamKey =
    meta?.sequenceKey ||
    (meta?.providerId && meta?.streamId ? `${meta.providerId}:${meta.streamId}` : '');
  const finalizedLines =
    seqStreamKey && writtenSegmentTokens.length > 0
      ? stabilizeLivePlaylistSequence(
          seqStreamKey,
          out,
          writtenSegmentTokens.map((item) => normalizeLiveSegmentKey(item.rawUrl, item.token)),
          now
        )
      : out;

  return finalizedLines.join('\n') + '\n';
}

const latestProviderStreamSegmentsMap = new LruTtlCache<
  string,
  Array<{ token: string; rawUrl: string; referer: string }>
>(200, 10 * 60 * 1000);

export function getCachedProviderSegmentBufferForVisualProbe(
  providerId: string,
  streamId: string
): Buffer | null {
  const cleanId = String(streamId || '').replace(/\.m3u8$/i, '').trim();
  const cleanProv = decodeURIComponent(String(providerId || '')).trim();
  if (!cleanId || !cleanProv) return null;
  const list = latestProviderStreamSegmentsMap.get(`${cleanProv}:${cleanId}`);
  if (!list || list.length === 0) return null;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const entry = list[i];
    const cached = entry?.token ? prefetchedProviderSegmentCache.get(entry.token) : undefined;
    if (cached && cached.buffer && cached.buffer.length >= 4096) {
      return cached.buffer;
    }
  }
  return null;
}

function evictLiveManifestCacheForStream(providerId: string, streamId: string): void {
  const cleanId = String(streamId || '').replace(/\.m3u8$/i, '').trim();
  const prefixes = ['', 'http://127.0.0.1:3000', 'http://localhost:3000', 'https://riffantv.duckdns.org'];
  for (const originPrefix of prefixes) {
    for (const dvbMode of ['dvb', 'nodvb']) {
      for (const variant of ['std', 'trans']) {
        liveManifestResponseCache.delete(`${providerId}:${cleanId}:${originPrefix}:${dvbMode}:${variant}`);
      }
    }
  }
}

function getAnyCachedLiveManifestForStream(
  providerId: string,
  cleanId: string,
  originPrefix: string,
  cacheVariant: string
): string | null {
  return (
    liveManifestResponseCache.get(`${providerId}:${cleanId}:${originPrefix}:dvb:${cacheVariant}`) ||
    liveManifestResponseCache.get(`${providerId}:${cleanId}:${originPrefix}:nodvb:${cacheVariant}`) ||
    liveManifestResponseCache.get(`${providerId}:${cleanId}::dvb:${cacheVariant}`) ||
    liveManifestResponseCache.get(`${providerId}:${cleanId}::nodvb:${cacheVariant}`) ||
    null
  );
}

function detectMpegTsStreamTypes(buf: Buffer): number[] {
  if (!buf || buf.length < 188) return [];
  let pmtPid = -1;
  const limit = Math.min(buf.length - 188, 188 * 600);
  const types = new Set<number>();
  for (let off = 0; off <= limit; off += 188) {
    if (buf[off] !== 0x47) {
      const next = buf.indexOf(0x47, off);
      if (next === -1 || next + 188 > buf.length) break;
      off = next - 188;
      continue;
    }
    const pusi = (buf[off + 1] & 0x40) !== 0;
    const pid = ((buf[off + 1] & 0x1f) << 8) | buf[off + 2];
    const afc = (buf[off + 3] >> 4) & 0x03;
    if ((afc & 0x01) === 0 || !pusi) continue;
    let pos = off + 4;
    if (afc === 3) pos += 1 + buf[pos];
    if (pos >= off + 188) continue;
    pos += 1 + buf[pos];
    if (pos + 8 >= off + 188) continue;
    const tableId = buf[pos];
    if (pid === 0 && tableId === 0x00) {
      const secLen = ((buf[pos + 1] & 0x0f) << 8) | buf[pos + 2];
      const end = Math.min(off + 188, pos + 3 + secLen - 4);
      for (let p = pos + 8; p + 4 <= end; p += 4) {
        const progNum = (buf[p] << 8) | buf[p + 1];
        const pPid = ((buf[p + 2] & 0x1f) << 8) | buf[p + 3];
        if (progNum !== 0) {
          pmtPid = pPid;
          break;
        }
      }
    } else if (pid === pmtPid && tableId === 0x02) {
      const secLen = ((buf[pos + 1] & 0x0f) << 8) | buf[pos + 2];
      const progInfoLen = ((buf[pos + 10] & 0x0f) << 8) | buf[pos + 11];
      const end = Math.min(off + 188, pos + 3 + secLen - 4);
      let p = pos + 12 + progInfoLen;
      while (p + 5 <= end) {
        const st = buf[p];
        const esInfoLen = ((buf[p + 3] & 0x0f) << 8) | buf[p + 4];
        types.add(st);
        p += 5 + esInfoLen;
      }
      if (types.size > 0) break;
    }
  }
  return Array.from(types);
}

function needsMpegTsAudioRemux(rawBuf: Buffer): boolean {
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  if (isTestEnv || !rawBuf || rawBuf.length < 376) return false;
  const types = detectMpegTsStreamTypes(rawBuf);
  if (types.length === 0) return false;
  // 0x1b = H.264, 0x0f = ADTS AAC. Remux only when H.264 carries non-AAC audio (MP2/AC-3/EAC-3/LATM).
  return types.includes(0x1b) && !types.includes(0x0f);
}

async function remuxMpegTsBufferToAacIfNeeded(rawBuf: Buffer): Promise<Buffer> {
  if (!needsMpegTsAudioRemux(rawBuf)) return rawBuf;

  return await new Promise<Buffer>((resolve) => {
    const ff = spawn(FFMPEG_BIN, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-threads',
      '2',
      '-fflags',
      '+genpts+discardcorrupt',
      '-f',
      'mpegts',
      '-i',
      'pipe:0',
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-c:v',
      'copy',
      '-bsf:v',
      'dump_extra',
      '-c:a',
      'aac',
      '-ac',
      '2',
      '-ar',
      '48000',
      '-b:a',
      '160k',
      '-sn',
      '-dn',
      '-copyts',
      '-mpegts_copyts',
      '1',
      '-muxdelay',
      '0',
      '-muxpreload',
      '0',
      '-f',
      'mpegts',
      'pipe:1',
    ]);
    const chunks: Buffer[] = [];
    let stdoutBytes = 0;
    let overflowed = false;
    const safetyTimer = setTimeout(() => {
      try {
        ff.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve(rawBuf);
    }, 4_500);
    ff.stdout.on('data', (c: Buffer) => {
      if (overflowed) return;
      stdoutBytes += c.length;
      if (stdoutBytes > PROVIDER_REMUX_MAX_BYTES) {
        overflowed = true;
        chunks.length = 0;
        try {
          ff.kill('SIGKILL');
        } catch {
          // ignore
        }
        return;
      }
      chunks.push(c);
    });
    ff.on('error', () => {
      clearTimeout(safetyTimer);
      resolve(rawBuf);
    });
    ff.on('close', (code) => {
      clearTimeout(safetyTimer);
      if (overflowed) {
        resolve(rawBuf);
        return;
      }
      const out = Buffer.concat(chunks, stdoutBytes);
      resolve(code === 0 && out.length >= 376 && out[0] === 0x47 ? out : rawBuf);
    });
    ff.stdin.on('error', () => {});
    ff.stdin.end(rawBuf);
  });
}

async function prefetchProviderSegmentBuffer(
  token: string,
  rawUrl: string,
  referer: string
): Promise<{ status: number; contentType: string; buffer: Buffer } | null> {
  const existingCached = prefetchedProviderSegmentCache.get(token);
  if (existingCached) return existingCached;
  const existingInFlight = inFlightProviderSegmentPrefetch.get(token);
  if (existingInFlight) return existingInFlight;

  const task = (async (): Promise<{ status: number; contentType: string; buffer: Buffer } | null> => {
    try {
      await assertSafeProxyUrl(rawUrl);
      const res = await streamingFetch(rawUrl, {
        headers: {
          'User-Agent': 'IPTVSmartersPlayer',
          Accept: '*/*',
          Referer: referer,
        },
        timeoutMs: 4_500,
      }).catch(() => null);
      if (!res || res.status !== 200 || res.headers.has('content-range')) {
        void res?.body?.cancel().catch(() => {});
        return null;
      }
      const cl = Number(res.headers.get('content-length') || 0);
      if (cl > PROVIDER_SEG_MAX_SINGLE_BYTES) {
        void res.body?.cancel().catch(() => {});
        return null;
      }
      const rawBuf = Buffer.from(await res.arrayBuffer());
      if ((!cl || rawBuf.length === cl) && rawBuf.length > 0 && rawBuf.length <= PROVIDER_SEG_MAX_SINGLE_BYTES) {
        const sanitized = sanitizeLiveSegmentPayload(rawBuf);
        if (!sanitized.ok) {
          return null;
        }
        const alignedBuf = sanitized.offset > 0 ? rawBuf.subarray(sanitized.offset) : rawBuf;
        const cleanBuf = await remuxMpegTsBufferToAacIfNeeded(alignedBuf);
        const entry = {
          status: res.status,
          contentType: res.headers.get('content-type') || 'video/mp2t',
          buffer: cleanBuf,
        };
        setBoundedPrefetchedProviderSegment(token, entry);
        return entry;
      }
    } catch {
      // non-fatal warm-up
    } finally {
      inFlightProviderSegmentPrefetch.delete(token);
    }
    return null;
  })();

  inFlightProviderSegmentPrefetch.set(token, task);
  return task;
}

async function fetchProviderPlaylistText(
  targetUrl: string,
  referer: string,
  timeoutMs = 6500,
  externalSignal?: AbortSignal
): Promise<{
  text: string;
  baseUrl: string;
  rejectedAuth?: boolean;
  status?: number;
  reason?: string;
} | null> {
  if (externalSignal?.aborted) {
    return {
      text: '',
      baseUrl: targetUrl,
      rejectedAuth: false,
      status: undefined,
      reason: 'aborted',
    };
  }
  await assertSafeProxyUrl(targetUrl);
  const headers: Record<string, string> = {
    Accept: '*/*',
    Referer: referer,
    'User-Agent': 'IPTVSmartersPlayer',
  };

  let httpResponded = false;
  let lastStatus: number | undefined;
  let lastReason = 'network_error';
  let allowCurlFallbackOnHttp = false;
  const startedAt = Date.now();
  const controller = new AbortController();
  const onExternalAbort = () => {
    controller.abort(new DOMException('Playlist fetch cancelled by hedged winner', 'AbortError'));
  };
  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const abortTimer = setTimeout(() => {
    controller.abort(new DOMException(`Playlist fetch timeout (${timeoutMs}ms)`, 'TimeoutError'));
  }, timeoutMs);

  try {
    try {
      const res = await streamingFetch(targetUrl, {
        headers,
        timeoutMs,
        signal: controller.signal,
      });
      httpResponded = true;
      lastStatus = res.status;
      if (
        res.status === 400 ||
        res.status === 401 ||
        res.status === 403 ||
        res.status === 407 ||
        res.status === 429 ||
        res.status === 451 ||
        res.status === 458 ||
        res.status === 503 ||
        res.status === 509 ||
        res.status === 512
      ) {
        void res.body?.cancel().catch(() => {});
        lastReason = classifyStreamErrorReason(null, res.status);
        // Some IPTV edges/WAFs reject Referer or IPTVSmartersPlayer with 403 on datacenter IPs; retry cleanly without Referer first
        if (res.status === 403 && Date.now() - startedAt < timeoutMs - 950) {
          const cleanRetryRes = await streamingFetch(targetUrl, {
            headers: { Accept: '*/*', 'User-Agent': 'Lavf/60.16.100' },
            timeoutMs: Math.max(900, timeoutMs - (Date.now() - startedAt)),
            signal: controller.signal,
          }).catch(() => null);
          if (cleanRetryRes && cleanRetryRes.ok) {
            const retryText = normalizeProviderPlaylist(await cleanRetryRes.text());
            if (inspectHlsPlaylistStructure(retryText).valid && !/nosignal|<!doctype|<html/i.test(retryText)) {
              const finalUrl = cleanRetryRes.url || targetUrl;
              await assertSafeProxyUrl(finalUrl);
              return { text: retryText, baseUrl: finalUrl, status: cleanRetryRes.status };
            }
          } else if (cleanRetryRes) {
            void cleanRetryRes.body?.cancel().catch(() => {});
          }
          if (Date.now() - startedAt < timeoutMs - 1_400) {
            allowCurlFallbackOnHttp = true;
          } else {
            return {
              text: '',
              baseUrl: targetUrl,
              rejectedAuth: true,
              status: res.status,
              reason: lastReason,
            };
          }
        } else {
          return {
            text: '',
            baseUrl: targetUrl,
            rejectedAuth: true,
            status: res.status,
            reason: lastReason,
          };
        }
      } else if (res.status === 404) {
        void res.body?.cancel().catch(() => {});
        return {
          text: '',
          baseUrl: targetUrl,
          rejectedAuth: false,
          status: res.status,
          reason: 'http_404_offline',
        };
      } else if (res.ok) {
        const text = normalizeProviderPlaylist(await res.text());
        if (inspectHlsPlaylistStructure(text).valid && !/nosignal|<!doctype|<html/i.test(text)) {
          // Detect stale VOD-placeholder loops on live Xtream streams (e.g. #EXT-X-ENDLIST + TARGETDURATION >= 30)
          const tdMatch = text.match(/#EXT-X-TARGETDURATION:(\d+)/i);
          const targetDuration = tdMatch ? Number.parseInt(tdMatch[1], 10) : 0;
          if (/\/live\//i.test(targetUrl) && /#EXT-X-ENDLIST/i.test(text) && targetDuration >= 30) {
            return {
              text: '',
              baseUrl: targetUrl,
              rejectedAuth: false,
              status: 424,
              reason: 'stale_ended_live_manifest',
            };
          }
          const finalUrl = res.url || targetUrl;
          await assertSafeProxyUrl(finalUrl);
          return { text, baseUrl: finalUrl, status: res.status };
        }
        return {
          text: '',
          baseUrl: targetUrl,
          rejectedAuth: false,
          status: res.status,
          reason: /nosignal/i.test(text) ? 'nosignal_placeholder' : 'invalid_manifest_html',
        };
      } else {
        void res.body?.cancel().catch(() => {});
        return {
          text: '',
          baseUrl: targetUrl,
          rejectedAuth: false,
          status: res.status,
          reason: classifyStreamErrorReason(null, res.status),
        };
      }
    } catch (err) {
      if (externalSignal?.aborted) {
        lastReason = 'aborted';
      } else {
        lastReason = controller.signal.aborted ? 'timeout' : classifyStreamErrorReason(err);
      }
    }

    const remainingMs = timeoutMs - (Date.now() - startedAt);
    if (
      controller.signal.aborted ||
      (!allowCurlFallbackOnHttp && httpResponded) ||
      (!allowCurlFallbackOnHttp && lastReason === 'timeout') ||
      remainingMs < 1_400
    ) {
      return {
        text: '',
        baseUrl: targetUrl,
        rejectedAuth: allowCurlFallbackOnHttp,
        status: lastStatus,
        reason: lastReason,
      };
    }

    const curlTimeoutSec = Math.max(1, Math.min(4, Math.floor(remainingMs / 1000)));
    const preferCurlCli = targetUrl.startsWith('http://');
    const fb = await curlGetText(
      targetUrl,
      headers,
      curlTimeoutSec,
      preferCurlCli,
      true,
      controller.signal
    ).catch(() => ({
      text: '',
      effectiveUrl: targetUrl,
    }));
    const fallbackText = normalizeProviderPlaylist(fb.text || '');
    if (fallbackText && inspectHlsPlaylistStructure(fallbackText).valid && !/nosignal|<!doctype|<html/i.test(fallbackText)) {
      const finalUrl = fb.effectiveUrl || targetUrl;
      await assertSafeProxyUrl(finalUrl);
      return { text: fallbackText, baseUrl: finalUrl };
    }
    return {
      text: '',
      baseUrl: targetUrl,
      rejectedAuth: allowCurlFallbackOnHttp,
      status: lastStatus,
      reason: externalSignal?.aborted ? 'aborted' : controller.signal.aborted ? 'timeout' : lastReason,
    };
  } finally {
    clearTimeout(abortTimer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

const activeProviderViewerUntilMap = new Map<string, number>();

export function markProviderViewerActive(providerId: string, ttlMs = 45_000): void {
  const clean = String(providerId || '').trim();
  if (!clean) return;
  const expiresAt = Date.now() + ttlMs;
  activeProviderViewerUntilMap.set(clean, expiresAt);
  // Also protect sibling mirror providers that share the same Xtream edge accounts (e.g. sult-vo <-> vod-4k, shark-pro <-> octopus-tv)
  const siblings = SIBLING_PROVIDER_MIRRORS[clean] || [];
  for (const sib of siblings) {
    activeProviderViewerUntilMap.set(sib, expiresAt);
  }
}

export function isProviderViewerActive(providerId: string): boolean {
  const clean = String(providerId || '').trim();
  if (!clean) return false;
  const now = Date.now();
  const until = activeProviderViewerUntilMap.get(clean) || 0;
  if (until > now) return true;
  if (until > 0) activeProviderViewerUntilMap.delete(clean);
  const siblings = SIBLING_PROVIDER_MIRRORS[clean] || [];
  for (const sib of siblings) {
    const sibUntil = activeProviderViewerUntilMap.get(sib) || 0;
    if (sibUntil > now) return true;
  }
  const provider = getDefaultProviderById(clean);
  return provider ? hasActiveDvbSessionForProviderHost(provider.baseUrl) : false;
}

export function wasProviderSkippedActiveViewer(streamKey: string): boolean {
  return Boolean(probeSkippedActiveViewerSet.get(String(streamKey || '').trim()));
}

function isCodecProbeMseIncompatible(probe: ProbedStreamCodecInfo): boolean {
  const isInterlaced = /^(?:tt|bb|tb|bt|top|bottom|tff|bff)$/i.test(probe.fieldOrder || '');
  const isNonStandardPixFmt = Boolean(probe.pixFmt && !/^yuvj?420p$/i.test(probe.pixFmt));
  const isStandardAudio =
    (probe.audioCodec === 'aac' &&
      /^(?:lc)$/i.test(probe.audioProfile || '') &&
      (probe.audioSampleRate ?? 0) >= 44100 &&
      (probe.audioChannels ?? 2) <= 2) ||
    (probe.audioCodec === 'mp3' && (probe.audioChannels ?? 2) <= 2);
  return (
    probe.videoCodec !== 'h264' ||
    isNonStandardPixFmt ||
    !probe.hasAudio ||
    (probe.audioStreamIndex ?? 0) > 0 ||
    isInterlaced ||
    !isStandardAudio
  );
}

export async function probeInlinePlaylistFirstSegmentCodec(
  playlistText: string,
  baseUrl: string,
  referer: string,
  streamKey: string
): Promise<ProbedStreamCodecInfo | null> {
  const existing = probedStreamCache.get(streamKey);
  if (existing) return existing;
  const firstSegLine = playlistText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('#'));
  if (!firstSegLine) return null;
  let segUrl = firstSegLine;
  try {
    segUrl = new URL(firstSegLine, baseUrl).toString();
    await assertSafeProxyUrl(segUrl);
  } catch {
    return null;
  }
  const fetched = await fetchProviderOpaqueSegment(segUrl, referer).catch(() => null);
  if (!fetched || fetched.buffer.length < 188) return null;
  const info = await probeDvbStreamFromBuffer(fetched.buffer.subarray(0, 65_536), streamKey).catch(() => null);
  if (info) {
    probedStreamCache.set(streamKey, info);
  }
  return info;
}

const SIBLING_PROVIDER_MIRRORS: Record<string, readonly string[]> = {
  'octopus-tv': ['shark-pro', 'belix'],
  'shark-pro': ['belix', 'octopus-tv'],
  belix: ['shark-pro'],
};

interface LiveStreamReplacementTarget {
  readonly providerId: string;
  readonly streamId: string;
}

const DEAD_STREAM_LIVE_REPLACEMENTS: Record<string, readonly LiveStreamReplacementTarget[]> = {
  // Dead ultra-vip (HTTP 512) -> live-verified Octopus TV / Shark Pro / VOD 4K equivalents
  'ultra-vip:274897': [
    { providerId: 'octopus-tv', streamId: '743023' },
    { providerId: 'shark-pro', streamId: '743023' },
    { providerId: 'shark-pro', streamId: '743056' },
  ],
  'ultra-vip:720072': [
    { providerId: 'shark-pro', streamId: '743037' },
    { providerId: 'octopus-tv', streamId: '743037' },
  ],
  'ultra-vip:646401': [{ providerId: 'vod-4k', streamId: '397509' }, { providerId: 'shark-pro', streamId: '729724' }],
  'ultra-vip:646404': [{ providerId: 'shark-pro', streamId: '742788' }, { providerId: 'vod-4k', streamId: '397508' }],
  'ultra-vip:646406': [{ providerId: 'shark-pro', streamId: '742787' }, { providerId: 'vod-4k', streamId: '397503' }],
  'ultra-vip:646408': [{ providerId: 'shark-pro', streamId: '742786' }, { providerId: 'vod-4k', streamId: '397502' }],
  'ultra-vip:646477': [{ providerId: 'shark-pro', streamId: '742674' }, { providerId: 'octopus-tv', streamId: '742674' }],
  'ultra-vip:646455': [{ providerId: 'vod-4k', streamId: '397519' }, { providerId: '24tv', streamId: '182848' }],
  'ultra-vip:646460': [{ providerId: 'vod-4k', streamId: '397519' }, { providerId: '24tv', streamId: '182848' }],
  'ultra-vip:692711': [{ providerId: 'vod-4k', streamId: '397489' }, { providerId: 'shark-pro', streamId: '742765' }],
  'ultra-vip:646471': [{ providerId: 'vod-4k', streamId: '397489' }, { providerId: 'shark-pro', streamId: '742765' }],
  'ultra-vip:646470': [{ providerId: 'vod-4k', streamId: '397489' }, { providerId: 'shark-pro', streamId: '742765' }],
  'ultra-vip:646472': [{ providerId: 'vod-4k', streamId: '397489' }, { providerId: 'shark-pro', streamId: '742765' }],
  'ultra-vip:646433': [{ providerId: 'shark-pro', streamId: '742687' }, { providerId: 'shark-pro', streamId: '742686' }],
  'ultra-vip:646432': [{ providerId: 'shark-pro', streamId: '742687' }, { providerId: 'shark-pro', streamId: '742686' }],
  'ultra-vip:646435': [{ providerId: 'shark-pro', streamId: '742686' }, { providerId: 'shark-pro', streamId: '742687' }],
  'ultra-vip:646437': [{ providerId: 'shark-pro', streamId: '742685' }, { providerId: 'shark-pro', streamId: '742687' }],
  'ultra-vip:646487': [{ providerId: 'shark-pro', streamId: '743042' }, { providerId: 'shark-pro', streamId: '743041' }],
  'ultra-vip:646486': [{ providerId: 'shark-pro', streamId: '743041' }, { providerId: 'shark-pro', streamId: '743042' }],
  'ultra-vip:646485': [{ providerId: 'shark-pro', streamId: '743038' }, { providerId: 'shark-pro', streamId: '743042' }],
  'ultra-vip:346252': [{ providerId: 'shark-pro', streamId: '743038' }, { providerId: 'shark-pro', streamId: '743042' }],
  'ultra-vip:720484': [{ providerId: 'shark-pro', streamId: '743038' }, { providerId: 'shark-pro', streamId: '743040' }],
  'ultra-vip:646421': [{ providerId: 'vod-4k', streamId: '397468' }, { providerId: 'shark-pro', streamId: '742723' }],
  'ultra-vip:646423': [{ providerId: 'shark-pro', streamId: '742723' }, { providerId: 'shark-pro', streamId: '742722' }],
  'ultra-vip:646445': [{ providerId: 'shark-pro', streamId: '742723' }, { providerId: 'shark-pro', streamId: '742722' }],
  'ultra-vip:646447': [{ providerId: 'shark-pro', streamId: '742722' }, { providerId: 'shark-pro', streamId: '742723' }],
  'ultra-vip:646415': [{ providerId: 'shark-pro', streamId: '742667' }, { providerId: 'vod-4k', streamId: '397523' }],
  'ultra-vip:646416': [{ providerId: 'shark-pro', streamId: '742666' }, { providerId: 'vod-4k', streamId: '397522' }],
  'ultra-vip:646417': [{ providerId: 'shark-pro', streamId: '742666' }, { providerId: 'vod-4k', streamId: '397522' }],
  'ultra-vip:646419': [{ providerId: 'shark-pro', streamId: '742667' }, { providerId: 'vod-4k', streamId: '397522' }],
  // UK TNT Sports 1-3 returning 503 on 103.163.132.49 -> live-verified vod-4k TNT Sports HD
  'octopus-tv:771635': [{ providerId: 'vod-4k', streamId: '397641' }, { providerId: 'shark-pro', streamId: '772143' }],
  'shark-pro:771635': [{ providerId: 'vod-4k', streamId: '397641' }, { providerId: 'octopus-tv', streamId: '772143' }],
  'octopus-tv:771636': [{ providerId: 'vod-4k', streamId: '397639' }, { providerId: 'shark-pro', streamId: '772144' }],
  'shark-pro:771636': [{ providerId: 'vod-4k', streamId: '397639' }, { providerId: 'octopus-tv', streamId: '772144' }],
  'octopus-tv:771637': [{ providerId: 'vod-4k', streamId: '397640' }, { providerId: 'shark-pro', streamId: '772145' }],
  'shark-pro:771637': [{ providerId: 'vod-4k', streamId: '397640' }, { providerId: 'octopus-tv', streamId: '772145' }],
};

// Post-failure cross-provider fallbacks (consulted ONLY after primary attempts fail, also works on cold boot before warm catalogs populate)
const LIVE_FAILOVER_FALLBACK_TARGETS: Record<string, readonly LiveStreamReplacementTarget[]> = {
  'shark-pro:729724': [{ providerId: 'vod-4k', streamId: '397509' }],
  'octopus-tv:729724': [{ providerId: 'vod-4k', streamId: '397509' }],
  'shark-pro:742788': [{ providerId: 'vod-4k', streamId: '397508' }, { providerId: 'vod-4k', streamId: '397506' }],
  'octopus-tv:742788': [{ providerId: 'vod-4k', streamId: '397508' }, { providerId: 'vod-4k', streamId: '397506' }],
  'shark-pro:742787': [{ providerId: 'vod-4k', streamId: '397503' }],
  'octopus-tv:742787': [{ providerId: 'vod-4k', streamId: '397503' }],
  'shark-pro:742765': [{ providerId: 'vod-4k', streamId: '397489' }],
  'belix:742765': [{ providerId: 'vod-4k', streamId: '397489' }],
  'octopus-tv:742765': [{ providerId: 'vod-4k', streamId: '397489' }],
  'shark-pro:742723': [{ providerId: 'vod-4k', streamId: '397468' }],
  'octopus-tv:742723': [{ providerId: 'vod-4k', streamId: '397468' }],
  'shark-pro:742666': [{ providerId: 'vod-4k', streamId: '397522' }],
  // Bidirectional VOD 4K -> Shark Pro / Belix fallbacks when vod4k.cc slots stall
  'vod-4k:397489': [{ providerId: 'shark-pro', streamId: '742765' }, { providerId: 'belix', streamId: '742765' }],
  'vod-4k:397509': [{ providerId: 'shark-pro', streamId: '742788' }, { providerId: 'belix', streamId: '742788' }],
  'vod-4k:397506': [{ providerId: 'shark-pro', streamId: '742788' }, { providerId: 'belix', streamId: '742788' }],
  'vod-4k:397519': [{ providerId: 'vod-4k', streamId: '397518' }],
  // Dead/404 24TV sports feeds -> verified live VOD 4K / Shark Pro / Belix equivalents
  '24tv:182817': [{ providerId: 'vod-4k', streamId: '397489' }, { providerId: 'shark-pro', streamId: '742765' }],
  '24tv:182820': [{ providerId: 'vod-4k', streamId: '397489' }, { providerId: 'shark-pro', streamId: '742765' }],
  '24tv:182848': [{ providerId: 'vod-4k', streamId: '397519' }, { providerId: 'vod-4k', streamId: '397518' }],
  '24tv:182838': [{ providerId: 'vod-4k', streamId: '397519' }, { providerId: 'vod-4k', streamId: '397518' }],
  '24tv:182835': [{ providerId: 'vod-4k', streamId: '397509' }, { providerId: 'shark-pro', streamId: '742788' }],
  '24tv:182837': [{ providerId: 'vod-4k', streamId: '397506' }, { providerId: 'shark-pro', streamId: '742788' }],
  '24tv:182839': [{ providerId: 'vod-4k', streamId: '397509' }, { providerId: 'shark-pro', streamId: '742787' }],
};

// Short-lived sticky mirror cache so HLS playlist polls every 2-4s stay on a healthy fallback without re-timing out
const activeLiveMirrorOverrideCache = new LruTtlCache<string, LiveStreamReplacementTarget>(128, 90_000);

const liveStreamRelookupCooldown = new LruTtlCache<string, number>(64, 15_000);

function normalizeChannelRelookupName(val: string): string {
  return String(val || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(?:f?hd|uhd|4k|1080p|720p|es|esp|vip|backup|raw|hevc)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function reResolveProviderStreamIdByName(
  targetProvider: DefaultProviderConfig,
  account: XtreamAccountCredential,
  oldStreamId: string,
  sourceProviderId: string,
  timeoutMs = 2_200
): Promise<string | null> {
  const sourceCatalog =
    serverCatalogCache.get(targetProvider.id)?.data ||
    serverCatalogCache.get(sourceProviderId)?.data;
  const knownItem = sourceCatalog?.liveStreams.find((s) => s.streamId === oldStreamId);
  const hint = normalizeChannelRelookupName(knownItem?.name || '');
  if (!hint) return null;

  const cooldownKey = `${targetProvider.id}:${account.username}`;
  if (liveStreamRelookupCooldown.get(cooldownKey)) return null;
  liveStreamRelookupCooldown.set(cooldownKey, Date.now());

  const liveRes = await fetchXtreamJsonAction(
    targetProvider.baseUrl,
    account,
    'get_live_streams',
    undefined,
    Math.max(800, Math.min(3_000, timeoutMs))
  ).catch(() => ({ ok: false as const, accountRejected: false }));
  if (!liveRes.ok || !Array.isArray(liveRes.data)) return null;

  let partialId: string | null = null;
  for (const row of liveRes.data) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const sid = String(r.stream_id ?? r.id ?? '').trim();
    const norm = normalizeChannelRelookupName(String(r.name ?? ''));
    if (!sid || sid === oldStreamId || !norm) continue;
    if (norm === hint) {
      if (knownItem) {
        knownItem.streamId = sid;
        knownItem.playbackUrl = `/api/providers/live/${encodeURIComponent(
          knownItem.providerId
        )}/${encodeURIComponent(sid)}.m3u8`;
      }
      return sid;
    }
    if (!partialId && (norm.includes(hint) || hint.includes(norm))) {
      partialId = sid;
    }
  }
  if (partialId && knownItem) {
    knownItem.streamId = partialId;
    knownItem.playbackUrl = `/api/providers/live/${encodeURIComponent(
      knownItem.providerId
    )}/${encodeURIComponent(partialId)}.m3u8`;
  }
  return partialId;
}

export async function resolveProviderLiveManifest(
  providerId: string,
  streamId: string,
  originPrefix = '',
  options?: {
    allowDvbTranscode?: boolean;
    preferAac?: boolean;
    forceTranscode?: boolean;
    maxBudgetMs?: number;
    skipReplacements?: boolean;
    manualSelection?: boolean;
    isBackgroundProbe?: boolean;
    foreground?: boolean;
  }
): Promise<string | null> {
  const allowDvbTranscode = options?.allowDvbTranscode !== false;
  const foreground = Boolean(options?.foreground);
  const allowFailoverMirrors = allowDvbTranscode || foreground;
  const forceTranscode = Boolean(options?.forceTranscode);
  const preferAac = Boolean(options?.preferAac);
  const manualSelection = Boolean(options?.manualSelection);
  const skipReplacements = Boolean(options?.skipReplacements) || manualSelection;
  const isBackgroundProbe = Boolean(options?.isBackgroundProbe) && !foreground;
  const maxBudgetMs =
    typeof options?.maxBudgetMs === 'number' && options.maxBudgetMs > 0
      ? options.maxBudgetMs
      : allowDvbTranscode
      ? 7_500
      : foreground
      ? 4_800
      : 2_800;
  const provider = getDefaultProviderById(providerId);
  const cleanId = String(streamId || '').replace(/\.m3u8$/i, '').trim();
  if (!provider || provider.enabled === false || !/^[a-zA-Z0-9_-]{1,32}$/.test(cleanId)) return null;
  const streamKey = `${provider.id}:${cleanId}`;
  if (DEAD_XTREAM_STREAM_IDS.has(streamKey) || (!manualSelection && isPromoTrapStream(streamKey))) return null;
  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

  // Immediately reroute known dead/503/512 streams (ultra-vip 512, 103.163.132.49 TNT 503)
  // to live-verified equivalents during automatic playback and foreground preplay.
  // Never reroute when the user explicitly selected a signal manually (manualSelection / skipReplacements).
  const replacementTargets = !skipReplacements && !isTestEnv ? DEAD_STREAM_LIVE_REPLACEMENTS[streamKey] : undefined;
  if (replacementTargets && replacementTargets.length > 0) {
    if (!allowFailoverMirrors) {
      return null;
    }
    const replDeadline = Date.now() + maxBudgetMs;
    for (const repl of replacementTargets) {
      const replBudgetMs = remainingManifestBudgetMs(
        replDeadline,
        Date.now(),
        1_200,
        allowDvbTranscode ? maxBudgetMs : Math.min(maxBudgetMs, 4_800)
      );
      if (replBudgetMs <= 0) break;
      const replManifest = await resolveProviderLiveManifest(repl.providerId, repl.streamId, originPrefix, {
        ...options,
        skipReplacements: true,
        maxBudgetMs: replBudgetMs,
      }).catch(() => null);
      if (replManifest) {
        return replManifest;
      }
    }
  }

  // Skip hammering providers whose upstream panel is down/returning 512 during background probes
  if (
    !allowFailoverMirrors &&
    !manualSelection &&
    !isTestEnv &&
    (isProviderCircuitOpen(provider.id) || isProviderCircuitOpen(`${provider.id}:live`))
  ) {
    return null;
  }

  // Deduplicate overlapping requests for the same stream so single-slot Xtream edges don't get double-hit
  const cacheVariant = forceTranscode ? 'trans' : manualSelection ? 'manual' : 'std';
  const cacheKey = `${provider.id}:${cleanId}:${originPrefix}:${allowDvbTranscode ? 'dvb' : 'nodvb'}:${cacheVariant}`;
  if (manualSelection) {
    brokenLiveStreamCache.delete(streamKey);
    liveManifestResponseCache.delete(cacheKey);
    activeLiveMirrorOverrideCache.delete(streamKey);
  }
  const cachedManifest = manualSelection
    ? null
    : liveManifestResponseCache.get(cacheKey) ||
      (!allowDvbTranscode
        ? getAnyCachedLiveManifestForStream(provider.id, cleanId, originPrefix, cacheVariant)
        : null);
  if (cachedManifest) return cachedManifest;

  const existingInFlight =
    inFlightLiveManifestMap.get(cacheKey) ||
    (!allowDvbTranscode
      ? inFlightLiveManifestMap.get(`${provider.id}:${cleanId}:${originPrefix}:dvb:${cacheVariant}`)
      : undefined);
  if (existingInFlight) return existingInFlight;

  const task = (async (): Promise<string | null> => {
    const startedAt = Date.now();
    const resolveDeadline = startedAt + maxBudgetMs;
    const feedbackTrackUrl = `/api/providers/live/${provider.id}/${cleanId}.m3u8`;
    const idEnc = encodeURIComponent(cleanId);
    const cachedCodecProbe = probedStreamCache.get(streamKey) || null;
    const cachedHealthProbe = liveHealthProbeCache.get(streamKey) || null;
    const baseIncompatibleCodec = Boolean(
      cachedCodecProbe
        ? isCodecProbeMseIncompatible(cachedCodecProbe)
        : cachedHealthProbe?.mseIncompatible
    );

    const recordSuccess = (manifest: string, resolvedProviderId: string) => {
      staleLiveManifestCache.set(cacheKey, manifest);
      brokenLiveStreamCache.delete(streamKey);
      probeSkippedActiveViewerSet.delete(streamKey);
      if (liveHealthProbeCache.get(streamKey)?.ok === false) liveHealthProbeCache.delete(streamKey);
      transientLiveTimeoutCache.delete(streamKey);
      if (!isTestEnv) {
        const elapsedMs = Math.max(1, Date.now() - startedAt);
        recordProviderOutcome(resolvedProviderId, true, elapsedMs);
        recordProviderOutcome(`${resolvedProviderId}:live`, true, elapsedMs);
        channelHealthMonitor.recordPlaybackFeedback(feedbackTrackUrl, {
          startupMs: elapsedMs,
          failed: false,
        });
        if (allowDvbTranscode) {
          markProviderViewerActive(resolvedProviderId);
          if (resolvedProviderId !== provider.id) {
            markProviderViewerActive(provider.id);
          }
          markStreamHealthy(`prov:${streamKey}`, {
            component: 'stream',
            providerId: resolvedProviderId,
            streamId: cleanId,
            url: feedbackTrackUrl,
          });
        }
      }
      return manifest;
    };

    const applyRejectedCooldown = (
      targetProvider: DefaultProviderConfig,
      account: XtreamAccountCredential,
      status?: number
    ) => {
      if (targetProvider.accounts.length <= 1 && status === 407) {
        return;
      }
      markAccountCooldown(
        targetProvider.id,
        account,
        targetProvider.accounts.length > 1 ? 15_000 : 12_000
      );
    };

    // Build candidate pool: primary provider accounts first (including server_info streaming origin if distinct),
    // then sibling edge mirror accounts only for automatic playback (never when user explicitly selected a provider).
    interface AttemptCandidate {
      targetProvider: DefaultProviderConfig;
      account: XtreamAccountCredential;
      index: number;
      isSiblingMirror: boolean;
      overrideOrigin?: string;
    }

    const candidates: AttemptCandidate[] = [];
    const rotatedPrimary = getRotatedAccountOrder(provider);
    const siblingIds =
      allowFailoverMirrors && !isTestEnv && !skipReplacements
        ? SIBLING_PROVIDER_MIRRORS[provider.id] || []
        : [];
    const maxPrimaryAccounts = siblingIds.length > 0
      ? Math.min(4, rotatedPrimary.length)
      : Math.min(6, rotatedPrimary.length);
    const altServerInfoOrigin = providerServerInfoOriginMap.get(provider.id);
    for (const entry of rotatedPrimary.slice(0, maxPrimaryAccounts)) {
      candidates.push({
        targetProvider: provider,
        account: entry.account,
        index: entry.index,
        isSiblingMirror: false,
      });
      if (altServerInfoOrigin && altServerInfoOrigin !== provider.baseUrl.replace(/\/+$/, '')) {
        candidates.push({
          targetProvider: provider,
          account: entry.account,
          index: entry.index,
          isSiblingMirror: false,
          overrideOrigin: altServerInfoOrigin,
        });
      }
    }

    if (siblingIds.length > 0) {
      let siblingAdded = 0;
      for (const sibId of siblingIds) {
        if (siblingAdded >= 2) break;
        if (isProviderCircuitOpen(sibId) || isProviderCircuitOpen(`${sibId}:live`)) continue;
        const sibProv = getDefaultProviderById(sibId);
        if (!sibProv) continue;
        for (const entry of getRotatedAccountOrder(sibProv).slice(0, 1)) {
          const duplicateCred = candidates.some(
            (c) =>
              c.targetProvider.baseUrl === sibProv.baseUrl &&
              c.account.username === entry.account.username
          );
          if (!duplicateCred) {
            candidates.push({
              targetProvider: sibProv,
              account: entry.account,
              index: entry.index,
              isSiblingMirror: true,
            });
            siblingAdded += 1;
          }
        }
      }
    }

    if (!allowFailoverMirrors && !isTestEnv && isProviderViewerActive(provider.id)) {
      const activeCached = getAnyCachedLiveManifestForStream(
        provider.id,
        cleanId,
        originPrefix,
        cacheVariant
      );
      if (activeCached) {
        return activeCached;
      }
      probeSkippedActiveViewerSet.set(streamKey, true);
      return null;
    }

    if (allowFailoverMirrors && !isTestEnv && !skipReplacements && !manualSelection) {
      const stickyMirror = activeLiveMirrorOverrideCache.get(streamKey);
      if (stickyMirror) {
        const stickyBudgetMs = remainingManifestBudgetMs(
          resolveDeadline,
          Date.now(),
          1_200,
          Math.min(4_500, Math.floor(maxBudgetMs * 0.65))
        );
        if (stickyBudgetMs > 0) {
          const stickyManifest = await resolveProviderLiveManifest(
            stickyMirror.providerId,
            stickyMirror.streamId,
            originPrefix,
            {
              ...options,
              skipReplacements: true,
              maxBudgetMs: stickyBudgetMs,
            }
          ).catch(() => null);
          if (stickyManifest) {
            liveManifestResponseCache.set(cacheKey, stickyManifest, playlistTtlMs(stickyManifest));
            return recordSuccess(stickyManifest, stickyMirror.providerId);
          }
          activeLiveMirrorOverrideCache.delete(streamKey);
        }
      }
    }

    let skippedForActiveViewer = false;
    let sawConfirmedOfflineStatus = false;
    let sawGlobalProvider512 = false;
    let lastHttpStatus = 0;
    let lastFailureReason = 'upstream_unavailable';
    let accountsTried = 0;
    const originTimeouts = new Map<string, number>();
    const triedOrigins = new Set<string>([normalizeProviderOrigin(provider.baseUrl)]);
    const triedProviderIds = new Set<string>([provider.id.toLowerCase(), ...siblingIds.map((s) => s.toLowerCase())]);
    const reserveForCrossProviderFallback = allowFailoverMirrors && !isTestEnv && !skipReplacements;

    // Fast tail-at-scale hedged path for multi-account live providers (e.g. shark-pro + belix sibling):
    // Launches candidate 0 alone (0 extra slots when healthy), hedges distinct accounts after 650ms or fast failure,
    // and immediately aborts losing requests so one congested account never stalls playback for 6+ seconds.
    const distinctHedgeCandidates: AttemptCandidate[] = [];
    const seenHedgeUsernames = new Set<string>();
    for (const c of candidates) {
      const unameKey = `${c.targetProvider.id}:${c.account.username}`;
      if (!seenHedgeUsernames.has(unameKey)) {
        seenHedgeUsernames.add(unameKey);
        distinctHedgeCandidates.push(c);
      }
    }
    const useHedgedMultiAccountRace =
      allowFailoverMirrors &&
      !isTestEnv &&
      !forceTranscode &&
      distinctHedgeCandidates.length > 1;

    if (useHedgedMultiAccountRace) {
      // Zero-cost check for an already warm DVB session on any candidate before opening upstream sockets
      for (const cand of distinctHedgeCandidates) {
        const cleanOrigin = (cand.overrideOrigin || cand.targetProvider.baseUrl).replace(/\/+$/, '');
        const u = encodeURIComponent(cand.account.username);
        const p = encodeURIComponent(cand.account.password);
        const tsUrl = `${cleanOrigin}/live/${u}/${p}/${idEnc}.ts`;
        await assertSafeProxyUrl(tsUrl);
        const warmPath = getActiveDvbSessionPath(tsUrl, 'hd', allowDvbTranscode);
        if (warmPath) {
          const warmManifest = readLiveDvbPlaylistForIptv(warmPath, originPrefix, {
            touchSession: allowDvbTranscode,
          });
          if (warmManifest) {
            activeAccountIndexMap.set(cand.targetProvider.id, cand.index);
            recordAccountSuccessMeta(cand.targetProvider.id, cand.account);
            return recordSuccess(warmManifest, cand.targetProvider.id);
          }
        }
      }

      const totalBudgetSpanMs = Math.max(0, resolveDeadline - startedAt);
      const hedgeReserveMs =
        reserveForCrossProviderFallback && totalBudgetSpanMs >= 10_000
          ? 4_500
          : reserveForCrossProviderFallback && totalBudgetSpanMs >= 5_000
            ? Math.min(2_300, Math.floor(totalBudgetSpanMs * 0.35))
            : 250;
      const hedgeDeadline = resolveDeadline - hedgeReserveMs;
      const hedgeTotalTimeoutMs = remainingManifestBudgetMs(hedgeDeadline, Date.now(), 900);
      const perAttemptCapMs = Math.min(6_500, hedgeTotalTimeoutMs);
      const promoManifestRe =
        /(?:1001tv|canal_?1001|promo[_-]?1001|channel[_-]?1001|app[_-]?1001|1001[_-]?app|\/1001\/|\/1001\.(?:ts|m3u8)\b)/i;

      interface HedgedWin {
        candidate: AttemptCandidate;
        text: string;
        baseUrl: string;
        tsUrl: string;
        referer: string;
      }

      const raceResult = hedgeTotalTimeoutMs > 0
        ? await raceHedgedCandidates<HedgedWin>(
        distinctHedgeCandidates.length,
        async (candIdx, signal) => {
          const cand = distinctHedgeCandidates[candIdx];
          const { targetProvider, account, isSiblingMirror, overrideOrigin } = cand;
          const cleanOrigin = (overrideOrigin || targetProvider.baseUrl).replace(/\/+$/, '');
          const normOrigin = normalizeProviderOrigin(cleanOrigin);
          triedOrigins.add(normOrigin);
          triedProviderIds.add(targetProvider.id.toLowerCase());
          accountsTried += 1;
          const referer = `${cleanOrigin}/`;
          const u = encodeURIComponent(account.username);
          const p = encodeURIComponent(account.password);
          const tsUrl = `${cleanOrigin}/live/${u}/${p}/${idEnc}.ts`;
          const m3u8Url = `${cleanOrigin}/live/${u}/${p}/${idEnc}.m3u8`;
          const remainingForAttempt = remainingManifestBudgetMs(hedgeDeadline, Date.now(), 600, perAttemptCapMs);
          if (remainingForAttempt <= 0) {
            lastFailureReason = 'budget_timeout';
            return null;
          }
          const loaded = await fetchProviderPlaylistText(
            m3u8Url,
            referer,
            remainingForAttempt,
            signal
          ).catch(() => null);

          if (signal.aborted || loaded?.reason === 'aborted') {
            return null;
          }

          if (loaded) {
            lastHttpStatus = typeof loaded.status === 'number' ? loaded.status : 0;
            if (loaded.reason) lastFailureReason = loaded.reason;
          } else {
            lastHttpStatus = 0;
            lastFailureReason = 'timeout';
          }

          if (loaded && loaded.text) {
            if (promoManifestRe.test(`${loaded.baseUrl}\n${loaded.text}`)) {
              lastFailureReason = 'promo_trap_1001';
              quarantinePromoTrapStream(streamKey, 'manifest_1001_promo_trap', {
                providerId: targetProvider.id,
                streamId: cleanId,
                sourceUrl: feedbackTrackUrl,
              });
              channelHealthMonitor.recordPlaybackFeedback(feedbackTrackUrl, { failed: true });
              return null;
            }
            return {
              candidate: cand,
              text: loaded.text,
              baseUrl: loaded.baseUrl,
              tsUrl,
              referer,
            };
          }

          if (loaded?.status === 512 || loaded?.status === 451 || loaded?.status === 458) {
            sawGlobalProvider512 = true;
            applyRejectedCooldown(targetProvider, account, loaded.status);
            if (!isSiblingMirror && !isBackgroundProbe) {
              recordProviderOutcome(
                targetProvider.id,
                false,
                Math.max(1, Date.now() - startedAt),
                `http_${loaded.status}_upstream`
              );
            }
            return null;
          }

          if (loaded?.status === 404 || loaded?.status === 410) {
            brokenLiveStreamCache.delete(streamKey);
            liveManifestResponseCache.delete(cacheKey);
            if (!isSiblingMirror) {
              sawConfirmedOfflineStatus = true;
            }
            return null;
          }

          if (loaded?.status === 502 || loaded?.status === 503 || loaded?.rejectedAuth) {
            applyRejectedCooldown(targetProvider, account, loaded.status);
            return null;
          }

          if (!loaded || (!loaded.text && (loaded.reason === 'timeout' || loaded.reason === 'network_error'))) {
            originTimeouts.set(normOrigin, (originTimeouts.get(normOrigin) || 0) + 1);
            if (targetProvider.accounts.length > 1) {
              markAccountCooldown(targetProvider.id, account, 90_000);
            }
          }
          return null;
        },
        {
          hedgeDelayMs: 650,
          maxConcurrent: Math.min(3, distinctHedgeCandidates.length),
          totalTimeoutMs: hedgeTotalTimeoutMs,
        }
      )
        : { winner: null, winnerIndex: -1 };

      if (raceResult.winner) {
        const { candidate: winCand, text: winText, baseUrl: winBaseUrl, tsUrl: winTsUrl, referer: winReferer } =
          raceResult.winner;
        const isMasterManifest = winText.includes('#EXT-X-STREAM-INF');
        const dvbBudgetMs = remainingManifestBudgetMs(resolveDeadline - 350, Date.now(), 3_200);
        if (
          preferAac &&
          baseIncompatibleCodec &&
          !isMasterManifest &&
          dvbBudgetMs > 0
        ) {
          const dvbM3u8Path = await ensureLiveDvbCleanHlsSession(
            winTsUrl,
            'hd',
            winReferer,
            0,
            dvbBudgetMs
          ).catch(() => null);
          if (dvbM3u8Path) {
            const cleanM3u8Manifest = readLiveDvbPlaylistForIptv(dvbM3u8Path, originPrefix);
            if (cleanM3u8Manifest) {
              activeAccountIndexMap.set(winCand.targetProvider.id, winCand.index);
              recordAccountSuccessMeta(winCand.targetProvider.id, winCand.account);
              return recordSuccess(cleanM3u8Manifest, winCand.targetProvider.id);
            }
          }
        }

        activeAccountIndexMap.set(winCand.targetProvider.id, winCand.index);
        recordAccountSuccessMeta(winCand.targetProvider.id, winCand.account);
        providerLiveProtoPreference.set(winCand.targetProvider.id, 'm3u8');
        const rewritten = rewriteProviderPlaylist(
          winText,
          winBaseUrl,
          winReferer,
          originPrefix,
          false,
          { providerId: winCand.targetProvider.id, streamId: cleanId, sequenceKey: streamKey }
        );
        liveManifestResponseCache.set(cacheKey, rewritten, playlistTtlMs(rewritten));
        return recordSuccess(rewritten, winCand.targetProvider.id);
      }

      // If every hedged account returned 404 and enough budget remains, try one bounded name re-resolution
      if (sawConfirmedOfflineStatus && resolveDeadline - Date.now() >= 3_200) {
        const primaryCand = distinctHedgeCandidates[0];
        const freshStreamId = await reResolveProviderStreamIdByName(
          primaryCand.targetProvider,
          primaryCand.account,
          cleanId,
          provider.id,
          Math.min(2_000, resolveDeadline - Date.now() - 2_200)
        ).catch(() => null);
        if (freshStreamId && freshStreamId !== cleanId) {
          const cleanOrigin = (primaryCand.overrideOrigin || primaryCand.targetProvider.baseUrl).replace(/\/+$/, '');
          const u = encodeURIComponent(primaryCand.account.username);
          const p = encodeURIComponent(primaryCand.account.password);
          const freshM3u8Url = `${cleanOrigin}/live/${u}/${p}/${encodeURIComponent(freshStreamId)}.m3u8`;
          const retryBudgetMs = remainingManifestBudgetMs(resolveDeadline, Date.now(), 800, 2_400);
          const retried = retryBudgetMs > 0
            ? await fetchProviderPlaylistText(
                freshM3u8Url,
                `${cleanOrigin}/`,
                retryBudgetMs
              ).catch(() => null)
            : null;
          if (retried?.text) {
            activeAccountIndexMap.set(primaryCand.targetProvider.id, primaryCand.index);
            recordAccountSuccessMeta(primaryCand.targetProvider.id, primaryCand.account);
            providerLiveProtoPreference.set(primaryCand.targetProvider.id, 'm3u8');
            const rewritten = rewriteProviderPlaylist(
              retried.text,
              retried.baseUrl,
              `${cleanOrigin}/`,
              originPrefix,
              false,
              { providerId: primaryCand.targetProvider.id, streamId: freshStreamId, sequenceKey: streamKey }
            );
            liveManifestResponseCache.set(cacheKey, rewritten, playlistTtlMs(rewritten));
            return recordSuccess(rewritten, primaryCand.targetProvider.id);
          }
        }
      }
    }

    for (let attemptIdx = 0; !useHedgedMultiAccountRace && attemptIdx < candidates.length; attemptIdx++) {
      const { targetProvider, account, index, isSiblingMirror, overrideOrigin } = candidates[attemptIdx];
      const cleanOrigin = (overrideOrigin || targetProvider.baseUrl).replace(/\/+$/, '');
      const normOrigin = normalizeProviderOrigin(cleanOrigin);
      triedOrigins.add(normOrigin);
      triedProviderIds.add(targetProvider.id.toLowerCase());
      if (shouldSkipOriginAfterTimeouts(originTimeouts, normOrigin, isSiblingMirror)) {
        continue;
      }
      const budget = computeLiveCandidateBudget({
        startedAt,
        resolveDeadline,
        now: Date.now(),
        candidatesLeft: candidates.length - attemptIdx,
        attemptIdx,
        isTestEnv,
        allowDvbTranscode,
        reserveForCrossProviderFallback,
      });
      if (budget.exhausted) {
        lastFailureReason =
          accountsTried > 0 && lastFailureReason === 'timeout' ? 'timeout' : 'budget_timeout';
        break;
      }
      accountsTried += 1;
      const referer = `${cleanOrigin}/`;
      const u = encodeURIComponent(account.username);
      const p = encodeURIComponent(account.password);
      const tsUrl = `${cleanOrigin}/live/${u}/${p}/${idEnc}.ts`;
      await assertSafeProxyUrl(tsUrl);

      const warmPath = getActiveDvbSessionPath(tsUrl, 'hd', allowDvbTranscode);
      if (warmPath) {
        const warmManifest = readLiveDvbPlaylistForIptv(warmPath, originPrefix, {
          touchSession: allowDvbTranscode,
        });
        if (warmManifest) {
          activeAccountIndexMap.set(targetProvider.id, index);
          recordAccountSuccessMeta(targetProvider.id, account);
          return recordSuccess(warmManifest, targetProvider.id);
        }
      }

      if (!allowFailoverMirrors && !isTestEnv) {
        if (hasActiveDvbSessionForAccount(tsUrl)) {
          skippedForActiveViewer = true;
          continue;
        }
        if (isProviderViewerActive(targetProvider.id)) {
          const activeCached = getAnyCachedLiveManifestForStream(
            targetProvider.id,
            cleanId,
            originPrefix,
            cacheVariant
          );
          if (activeCached) {
            return activeCached;
          }
          probeSkippedActiveViewerSet.set(streamKey, true);
          return null;
        }
      }

      const m3u8Url = `${cleanOrigin}/live/${u}/${p}/${idEnc}.m3u8`;
      // Never prefetch Xtream live segments in the background: edges like 192.142.30.82 and 103.163.132.49
      // bind HLS tokens to active slots and revoke them with HTTP 403 when hit concurrently.
      const allowSegmentPrefetch = false;

      // Only run FFmpeg DVB relay BEFORE .m3u8 when explicitly requested via ?transcode=1 / ?aac=1
      if (forceTranscode && allowDvbTranscode && !isTestEnv) {
        const dvbBudgetMs = remainingManifestBudgetMs(resolveDeadline - 350, Date.now(), 3_200);
        if (dvbBudgetMs > 0) {
          const dvbPath = await ensureLiveDvbCleanHlsSession(tsUrl, 'hd', referer, 0, dvbBudgetMs).catch(() => null);
          if (dvbPath) {
            const tsManifest = readLiveDvbPlaylistForIptv(dvbPath, originPrefix);
            if (tsManifest) {
              activeAccountIndexMap.set(targetProvider.id, index);
              recordAccountSuccessMeta(targetProvider.id, account);
              providerLiveProtoPreference.set(targetProvider.id, 'ts');
              return recordSuccess(tsManifest, targetProvider.id);
            }
          }
        }
      }

      // Always prefer fast native .m3u8 first (0.3-3.5s vs 11.5s libx264 FFmpeg startup on VPS CPUs).
      // Per-segment remuxMpegTsBufferToAacIfNeeded automatically upgrades MP2/AC-3 audio to AAC-LC with -c:v copy.
      const m3u8Timeout = budget.m3u8Timeout;
      const loaded = await fetchProviderPlaylistText(m3u8Url, referer, m3u8Timeout).catch(() => null);
      if (loaded) {
        lastHttpStatus = typeof loaded.status === 'number' ? loaded.status : 0;
        if (loaded.reason) lastFailureReason = loaded.reason;
      } else {
        lastHttpStatus = 0;
        lastFailureReason = 'timeout';
      }

      if (loaded && loaded.text) {
        const promoManifestRe =
          /(?:1001tv|canal_?1001|promo[_-]?1001|channel[_-]?1001|app[_-]?1001|1001[_-]?app|\/1001\/|\/1001\.(?:ts|m3u8)\b)/i;
        if (promoManifestRe.test(`${loaded.baseUrl}\n${loaded.text}`)) {
          lastFailureReason = 'promo_trap_1001';
          quarantinePromoTrapStream(streamKey, 'manifest_1001_promo_trap', {
            providerId: targetProvider.id,
            streamId: cleanId,
            sourceUrl: feedbackTrackUrl,
          });
          if (!isTestEnv) {
            channelHealthMonitor.recordPlaybackFeedback(feedbackTrackUrl, { failed: true });
          }
          continue;
        }
        const isMasterManifest = loaded.text.includes('#EXT-X-STREAM-INF');
        // On strict Smart TV / iOS Safari UAs, only attempt fast DVB remux if codec is ALREADY confirmed
        // incompatible and enough budget remains; if FFmpeg fails/times out, ALWAYS fall back to loaded.text!
        const inlineDvbBudgetMs = remainingManifestBudgetMs(resolveDeadline - 350, Date.now(), 3_200);
        if (
          preferAac &&
          baseIncompatibleCodec &&
          allowDvbTranscode &&
          !isTestEnv &&
          !isMasterManifest &&
          inlineDvbBudgetMs > 0
        ) {
          const dvbM3u8Path = await ensureLiveDvbCleanHlsSession(tsUrl, 'hd', referer, 0, inlineDvbBudgetMs).catch(() => null);
          if (dvbM3u8Path) {
            const cleanM3u8Manifest = readLiveDvbPlaylistForIptv(dvbM3u8Path, originPrefix);
            if (cleanM3u8Manifest) {
              activeAccountIndexMap.set(targetProvider.id, index);
              recordAccountSuccessMeta(targetProvider.id, account);
              return recordSuccess(cleanM3u8Manifest, targetProvider.id);
            }
          }
        }

        activeAccountIndexMap.set(targetProvider.id, index);
        recordAccountSuccessMeta(targetProvider.id, account);
        providerLiveProtoPreference.set(targetProvider.id, 'm3u8');
        const rewritten = rewriteProviderPlaylist(
          loaded.text,
          loaded.baseUrl,
          referer,
          originPrefix,
          allowSegmentPrefetch && !isMasterManifest,
          { providerId: targetProvider.id, streamId: cleanId, sequenceKey: streamKey }
        );
        liveManifestResponseCache.set(cacheKey, rewritten, playlistTtlMs(rewritten));
        return recordSuccess(rewritten, targetProvider.id);
      }

      if (loaded?.status === 512 || loaded?.status === 451 || loaded?.status === 458) {
        sawGlobalProvider512 = true;
        applyRejectedCooldown(targetProvider, account, loaded.status);
        if (!isTestEnv && !isSiblingMirror && !isBackgroundProbe) {
          recordProviderOutcome(
            targetProvider.id,
            false,
            Math.max(1, Date.now() - startedAt),
            `http_${loaded.status}_upstream`
          );
        }
        continue;
      }

      if (loaded?.status === 404 || loaded?.status === 410) {
        brokenLiveStreamCache.delete(streamKey);
        liveManifestResponseCache.delete(cacheKey);
        const remainingForRelookup = resolveDeadline - Date.now();
        if (remainingForRelookup >= 3_200) {
          const freshStreamId = await reResolveProviderStreamIdByName(
            targetProvider,
            account,
            cleanId,
            provider.id,
            Math.min(2_000, remainingForRelookup - 2_200)
          ).catch(() => null);
          if (freshStreamId && freshStreamId !== cleanId) {
            const freshM3u8Url = `${cleanOrigin}/live/${u}/${p}/${encodeURIComponent(freshStreamId)}.m3u8`;
            const retryBudgetMs = remainingManifestBudgetMs(resolveDeadline, Date.now(), 800, 2_600);
            const retried = retryBudgetMs > 0
              ? await fetchProviderPlaylistText(
                  freshM3u8Url,
                  referer,
                  retryBudgetMs
                ).catch(() => null)
              : null;
            if (retried?.text) {
              const isMasterManifest = retried.text.includes('#EXT-X-STREAM-INF');
              activeAccountIndexMap.set(targetProvider.id, index);
              recordAccountSuccessMeta(targetProvider.id, account);
              providerLiveProtoPreference.set(targetProvider.id, 'm3u8');
              const rewritten = rewriteProviderPlaylist(
                retried.text,
                retried.baseUrl,
                referer,
                originPrefix,
                false && !isMasterManifest,
                { providerId: targetProvider.id, streamId: freshStreamId, sequenceKey: streamKey }
              );
              liveManifestResponseCache.set(cacheKey, rewritten, playlistTtlMs(rewritten));
              return recordSuccess(rewritten, targetProvider.id);
            }
          }
        }
        if (!isSiblingMirror) {
          sawConfirmedOfflineStatus = true;
        }
        // Continue to next account or sibling mirror before giving up on 404
        if (attemptIdx + 1 >= candidates.length) {
          break;
        }
        continue;
      }

      if (loaded?.status === 502 || loaded?.status === 503) {
        if (!isBackgroundProbe || targetProvider.accounts.length > 1) {
          applyRejectedCooldown(targetProvider, account, loaded.status);
        }
        continue;
      }

      if (loaded?.rejectedAuth) {
        applyRejectedCooldown(targetProvider, account, loaded.status);
        continue;
      }

      const isLastCandidate = attemptIdx === candidates.length - 1;
      if (!loaded || (!loaded.text && (loaded.reason === 'timeout' || loaded.reason === 'network_error'))) {
        originTimeouts.set(normOrigin, (originTimeouts.get(normOrigin) || 0) + 1);
        if (!isBackgroundProbe && targetProvider.accounts.length > 1) {
          markAccountCooldown(targetProvider.id, account, 90_000);
        }
        if (!isLastCandidate) {
          continue;
        }
      }

      // If .m3u8 failed cleanly with a non-offline, non-timeout error on the final candidate and budget allows, try .ts DVB relay as last resort
      const chosenProto = chooseLiveStreamProtocol(
        targetProvider.id,
        providerLiveProtoPreference.get(targetProvider.id)
      );
      const fallbackDvbBudgetMs = remainingManifestBudgetMs(resolveDeadline - 350, Date.now(), 3_200);
      if (
        (isLastCandidate || chosenProto === 'ts') &&
        allowDvbTranscode &&
        !isTestEnv &&
        !sawGlobalProvider512 &&
        lastFailureReason !== 'timeout' &&
        fallbackDvbBudgetMs > 0
      ) {
        const dvbPath = await ensureLiveDvbCleanHlsSession(tsUrl, 'hd', referer, 0, fallbackDvbBudgetMs).catch(() => null);
        if (dvbPath) {
          const tsManifest = readLiveDvbPlaylistForIptv(dvbPath, originPrefix);
          if (tsManifest) {
            activeAccountIndexMap.set(targetProvider.id, index);
            recordAccountSuccessMeta(targetProvider.id, account);
            return recordSuccess(tsManifest, targetProvider.id);
          }
        }
      }
    }

    if (skippedForActiveViewer) {
      probeSkippedActiveViewerSet.set(streamKey, true);
      return null;
    }
    // Seamless failover to live-verified replacement (e.g. 503 TNT Sports -> vod-4k, 404 24tv -> Belix shark-pro)
    if (replacementTargets && replacementTargets.length > 0) {
      for (const repl of replacementTargets) {
        const replBudgetMs = remainingManifestBudgetMs(resolveDeadline, Date.now(), 1_200, 4_500);
        if (replBudgetMs <= 0) break;
        const replManifest = await resolveProviderLiveManifest(repl.providerId, repl.streamId, originPrefix, {
          ...options,
          skipReplacements: true,
          maxBudgetMs: replBudgetMs,
        }).catch(() => null);
        if (replManifest) {
          return recordSuccess(replManifest, repl.providerId);
        }
      }
    }
    // Dynamic cross-provider live mirror fallback on real viewer playback & foreground preplay:
    // Never substitute another provider behind the user's back when manualSelection / skipReplacements is active.
    if (allowFailoverMirrors && !isTestEnv && !skipReplacements) {
      const remainingDynamicBudget = resolveDeadline - Date.now();
      if (remainingDynamicBudget >= 1_200) {
        const dynamicMirrors: Array<{ providerId: string; streamId: string; score: number }> = [];
        const triedMirrorKeys = new Set<string>([streamKey]);

        const sourceCatalog = serverCatalogCache.get(provider.id)?.data;
        const sourceEntry = sourceCatalog?.liveStreams.find((s) => String(s.streamId) === cleanId);
        const sourceSpanishKey = sourceEntry
          ? matchPrioritySpanishChannelKey(sourceEntry.name || '', sourceEntry.categoryName || '')
          : null;
        const sourceNorm = sourceEntry?.name ? normalizeAsianChannelGroupingKey(sourceEntry.name) : '';
        if (sourceSpanishKey || (sourceNorm && sourceNorm.length >= 4)) {
          for (const [otherProvId, otherEntry] of serverCatalogCache.entries()) {
            const otherProvConfig = getDefaultProviderById(otherProvId);
            if (
              !isIndependentFallbackProvider(
                otherProvId,
                otherProvConfig?.baseUrl,
                triedProviderIds,
                triedOrigins
              )
            ) {
              continue;
            }
            if (isProviderCircuitOpen(otherProvId) || isProviderCircuitOpen(`${otherProvId}:live`)) continue;
            const otherCat = otherEntry.data;
            const hit = otherCat.liveStreams.find((s) => {
              const sid = String(s.streamId || '').trim();
              if (!sid) return false;
              const k = `${otherProvId}:${sid}`;
              if (
                triedMirrorKeys.has(k) ||
                DEAD_XTREAM_STREAM_IDS.has(k) ||
                brokenLiveStreamCache.get(k) ||
                isPromoTrapStream(k)
              ) {
                return false;
              }
              if (sourceSpanishKey) {
                return matchPrioritySpanishChannelKey(s.name || '', s.categoryName || '') === sourceSpanishKey;
              }
              return normalizeAsianChannelGroupingKey(s.name || '') === sourceNorm;
            });
            if (hit) {
              const sid = String(hit.streamId).trim();
              triedMirrorKeys.add(`${otherProvId}:${sid}`);
              dynamicMirrors.push({
                providerId: otherProvId,
                streamId: sid,
                score: getProviderReliabilityScore(otherProvId),
              });
            }
          }
        }

        const staticFallbacks = LIVE_FAILOVER_FALLBACK_TARGETS[streamKey] || [];
        for (const fb of staticFallbacks) {
          const fbProv = getDefaultProviderById(fb.providerId);
          if (
            !isIndependentFallbackProvider(
              fb.providerId,
              fbProv?.baseUrl,
              triedProviderIds,
              triedOrigins
            )
          ) {
            continue;
          }
          const k = `${fb.providerId}:${fb.streamId}`;
          if (
            triedMirrorKeys.has(k) ||
            DEAD_XTREAM_STREAM_IDS.has(k) ||
            brokenLiveStreamCache.get(k) ||
            isPromoTrapStream(k)
          ) {
            continue;
          }
          if (isProviderCircuitOpen(fb.providerId) || isProviderCircuitOpen(`${fb.providerId}:live`)) continue;
          triedMirrorKeys.add(k);
          dynamicMirrors.push({
            providerId: fb.providerId,
            streamId: fb.streamId,
            score: getProviderReliabilityScore(fb.providerId),
          });
        }

        dynamicMirrors.sort((a, b) => b.score - a.score);
        for (const mirror of dynamicMirrors.slice(0, 3)) {
          const perMirrorBudget = remainingManifestBudgetMs(resolveDeadline, Date.now(), 1_200, 4_500);
          if (perMirrorBudget <= 0) break;
          const mirrorManifest = await resolveProviderLiveManifest(
            mirror.providerId,
            mirror.streamId,
            originPrefix,
            {
              ...options,
              skipReplacements: true,
              maxBudgetMs: perMirrorBudget,
            }
          ).catch(() => null);
          if (mirrorManifest) {
            activeLiveMirrorOverrideCache.set(streamKey, {
              providerId: mirror.providerId,
              streamId: mirror.streamId,
            });
            liveManifestResponseCache.set(cacheKey, mirrorManifest, playlistTtlMs(mirrorManifest));
            return recordSuccess(mirrorManifest, mirror.providerId);
          }
        }
      }
    }
    const isTransientTimeoutOnly =
      !sawConfirmedOfflineStatus &&
      !sawGlobalProvider512 &&
      lastHttpStatus === 0 &&
      (lastFailureReason === 'timeout' || lastFailureReason === 'budget_timeout');
    if (
      !isTestEnv &&
      allowDvbTranscode &&
      !isBackgroundProbe &&
      !manualSelection &&
      !sawConfirmedOfflineStatus &&
      !sawGlobalProvider512 &&
      isTransientTimeoutOnly
    ) {
      const staleManifest = staleLiveManifestCache.get(cacheKey);
      if (staleManifest) {
        logger.warn(
          { providerId: provider.id, streamId: cleanId, reason: lastFailureReason, elapsedMs: Math.max(1, Date.now() - startedAt) },
          'provider_live_serving_stale_manifest'
        );
        return staleManifest;
      }
    }
    const shouldQuarantineBrokenStream = (() => {
      if (sawConfirmedOfflineStatus || sawGlobalProvider512) return true;
      if (lastHttpStatus >= 400) return true;
      if (isTransientTimeoutOnly) {
        const nextCount = (transientLiveTimeoutCache.get(streamKey) || 0) + 1;
        transientLiveTimeoutCache.set(streamKey, nextCount);
        return nextCount >= 2;
      }
      return allowDvbTranscode && !isBackgroundProbe;
    })();

    if (!isTestEnv) {
      const elapsedMs = Math.max(1, Date.now() - startedAt);
      // Quarantine hard-failed streams (404/410/512/repeated timeouts) without 5-min banning healthy streams on one timeout.
      // Track distinct failing streamIds even on 404 so a mass-404 dead provider (e.g. 24tv) self-heals via circuit breaker after >= 3 distinct streams.
      if (!isBackgroundProbe && allowDvbTranscode && shouldQuarantineBrokenStream) {
        brokenLiveStreamCache.set(streamKey, true);
      }
      if (!isBackgroundProbe && !manualSelection && (allowDvbTranscode || sawGlobalProvider512)) {
        const distinctFailCount = recordDistinctLiveStreamFailure(provider.id, cleanId);
        if (sawGlobalProvider512 || distinctFailCount >= DISTINCT_FAIL_THRESHOLD) {
          recordProviderOutcome(`${provider.id}:live`, false, elapsedMs, lastFailureReason);
        }
      }
      const target = sanitizeUrlForDiagnosticLog(provider.baseUrl);
      const provStabilityKey = `prov:${streamKey}`;
      const wasHealthy = Boolean(getStreamStabilitySnapshot(provStabilityKey));
      if (wasHealthy && allowDvbTranscode) {
        reportStreamInterruption(provStabilityKey, {
          cutReason: lastFailureReason,
          component: 'stream',
          level: 'error',
          message: 'provider_live_sudden_stop',
          providerId: provider.id,
          streamId: cleanId,
          url: feedbackTrackUrl,
          httpStatus: lastHttpStatus,
          extraContext: { host: target.host, accountsTried, elapsedMs },
        });
      } else if (allowDvbTranscode) {
        logger.warn(
          {
            providerId: provider.id,
            streamId: cleanId,
            host: target.host,
            httpStatus: lastHttpStatus,
            reason: lastFailureReason,
            accountsTried,
            allowDvbTranscode,
            elapsedMs,
          },
          'provider_live_resolve_failed'
        );
      } else {
        logger.debug(
          {
            providerId: provider.id,
            streamId: cleanId,
            host: target.host,
            httpStatus: lastHttpStatus,
            reason: lastFailureReason,
            accountsTried,
            allowDvbTranscode,
            elapsedMs,
          },
          'provider_live_probe_failed'
        );
      }
    }
    // Quarantine and demote failed viewer live streams immediately on hard failure (or repeated timeout).
    if (sawConfirmedOfflineStatus) {
      brokenLiveStreamCache.set(streamKey, true);
      if (!isTestEnv) {
        channelHealthMonitor.recordPlaybackFeedback(feedbackTrackUrl, { failed: true });
      }
    } else if (!isTestEnv && (sawGlobalProvider512 || (allowDvbTranscode && !isBackgroundProbe))) {
      if (shouldQuarantineBrokenStream && allowDvbTranscode && !isBackgroundProbe) {
        brokenLiveStreamCache.set(streamKey, true);
      }
      channelHealthMonitor.recordPlaybackFeedback(feedbackTrackUrl, { failed: true });
    }
    return null;
  })();

  let hardDeadlineTimer: ReturnType<typeof setTimeout> | null = null;
  const boundedTask = Promise.race<string | null>([
    task,
    new Promise<null>((resolve) => {
      hardDeadlineTimer = setTimeout(() => resolve(null), maxBudgetMs + liveServerHardDeadlineGraceMs);
    }),
  ]).finally(() => {
    if (hardDeadlineTimer) {
      clearTimeout(hardDeadlineTimer);
      hardDeadlineTimer = null;
    }
    if (inFlightLiveManifestMap.get(cacheKey) === boundedTask) {
      inFlightLiveManifestMap.delete(cacheKey);
    }
  });

  inFlightLiveManifestMap.set(cacheKey, boundedTask);
  return boundedTask;
}

const subPlaylistWindow = new ProviderPlaylistWindow();

export async function resolveProviderSubPlaylist(
  tokenWithExt: string,
  originPrefix = '',
  options?: { markViewerActive?: boolean }
): Promise<string | null> {
  const token = String(tokenWithExt || '').replace(/\.m3u8$/i, '').trim();
  const entry = opaqueSubPlaylistCache.get(token);
  if (!entry) return null;
  if (entry.providerId && options?.markViewerActive !== false) {
    markProviderViewerActive(entry.providerId, 45_000);
  }
  const key = JSON.stringify([token, entry.providerId, entry.streamId, entry.rawUrl, entry.referer, originPrefix]);
  return subPlaylistWindow.read(key, async () => {
    const startedAt = Date.now();
    const loaded = await fetchProviderPlaylistText(entry.rawUrl, entry.referer, 4500).catch(() => null);
    if (!loaded || !loaded.text) {
      const target = sanitizeUrlForDiagnosticLog(entry.rawUrl);
      logger.warn(
        {
          host: target.host,
          path: target.path,
          httpStatus: loaded?.status ?? 0,
          reason: loaded?.reason || 'sub_playlist_fetch_failed',
          elapsedMs: Date.now() - startedAt,
        },
        'provider_sub_playlist_failed'
      );
      return null;
    }
    return rewriteProviderPlaylist(
      loaded.text,
      loaded.baseUrl,
      entry.referer,
      originPrefix,
      false,
      {
        providerId: entry.providerId,
        streamId: entry.streamId,
        sequenceKey: `${entry.providerId || 'provider'}:${entry.streamId || 'sub'}:sub:${token}`,
      }
    );
  });
}

function buildProviderSegmentHeaders(
  rawUrl: string,
  referer: string,
  rangeHeader?: string,
  flipReferer = false
): Record<string, string> {
  let isRawIpHost = false;
  try {
    const parsed = new URL(rawUrl);
    isRawIpHost = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(parsed.hostname);
  } catch {
    isRawIpHost = false;
  }
  const sendReferer = flipReferer ? isRawIpHost : !isRawIpHost;
  const headers: Record<string, string> = {
    'User-Agent': 'IPTVSmartersPlayer',
    Accept: '*/*',
  };
  if (sendReferer && referer) {
    headers['Referer'] = referer;
  }
  if (rangeHeader) {
    headers['Range'] = rangeHeader;
  }
  return headers;
}

function waitForExpressDrain(res: express.Response, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted || res.destroyed || res.writableEnded) {
      resolve();
      return;
    }
    const done = () => {
      res.off('drain', done);
      res.off('close', done);
      res.off('error', done);
      signal.removeEventListener('abort', done);
      resolve();
    };
    res.once('drain', done);
    res.once('close', done);
    res.once('error', done);
    signal.addEventListener('abort', done, { once: true });
  });
}

const segmentWindow = new SegmentWindow();

export async function streamProviderOpaqueSegment(
  req: express.Request,
  res: express.Response,
  tokenWithExt: string,
  reqId: string,
  options?: { markViewerActive?: boolean }
): Promise<boolean> {
  const token = String(tokenWithExt || '').replace(/\.[a-z0-9]+$/i, '').trim();
  const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;

  const serve = () => serveProviderSegment(req, res, tokenWithExt, reqId, options);
  return rangeHeader || req.method !== 'GET' ? serve() : segmentWindow.run(token, serve);
}

async function serveProviderSegment(
  req: express.Request,
  res: express.Response,
  tokenWithExt: string,
  reqId: string,
  options?: { markViewerActive?: boolean }
): Promise<boolean> {
  const token = String(tokenWithExt || '').replace(/\.[a-z0-9]+$/i, '').trim();
  const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : undefined;

  if (res.destroyed || req.aborted) return true;
  if (!rangeHeader) {
    const cachedSeg = prefetchedProviderSegmentCache.get(token);
    if (cachedSeg) {
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('Content-Type', cachedSeg.contentType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', String(cachedSeg.buffer.length));
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.setHeader('X-Accel-Buffering', 'no');
      res.status(cachedSeg.status).send(cachedSeg.buffer);
      return true;
    }
  }

  const entry = opaqueSegmentCache.get(token);
  if (!entry) return false;
  if (entry.providerId && options?.markViewerActive !== false) {
    markProviderViewerActive(entry.providerId, 45_000);
  }

  await assertSafeProxyUrl(entry.rawUrl);
  const startedAt = Date.now();
  const connectTimeoutMs = 10_000;
  const idleStallMs = 12_000;
  const maxTotalMs = 38_000;
  const HEAD_PROBE_BYTES = 65_536;
  const MAX_CACHEABLE_BYTES = PROVIDER_SEG_MAX_SINGLE_BYTES;

  const controller = new AbortController();
  let stallReason: string | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const totalTimer = setTimeout(() => {
    stallReason = 'timeout';
    controller.abort();
  }, maxTotalMs);

  const resetIdleTimer = (ms: number) => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      stallReason = 'timeout';
      controller.abort();
    }, ms);
  };

  let clientClosed = false;
  const onClientClose = () => {
    if (!res.writableEnded) {
      clientClosed = true;
      controller.abort();
    }
  };
  res.once('close', onClientClose);

  let lastHttpStatus = 0;
  let lastReason = 'segment_fetch_failed';
  let bytesReceived = 0;
  let headersSent = false;

  try {
    resetIdleTimer(connectTimeoutMs);
    let upstreamRes = await streamingFetch(entry.rawUrl, {
      headers: buildProviderSegmentHeaders(entry.rawUrl, entry.referer, rangeHeader, false),
      timeoutMs: connectTimeoutMs,
      signal: controller.signal,
    });
    if (upstreamRes.status === 403 && !controller.signal.aborted) {
      void upstreamRes.body?.cancel().catch(() => {});
      // If an Xtream edge rotated its short-lived /hls/<md5>/<streamId>_<seq>.ts token, transparently
      // refresh the live manifest, update this segment token in opaqueSegmentCache, and fetch the fresh segment URL!
      if (entry.providerId && entry.streamId) {
        evictLiveManifestCacheForStream(entry.providerId, entry.streamId);
        const oldTail = entry.rawUrl.split('/').pop() || '';
        await resolveProviderLiveManifest(entry.providerId, entry.streamId, '', {
          allowDvbTranscode: true,
          maxBudgetMs: 6_500,
        }).catch(() => null);
        const refreshedSegs =
          latestProviderStreamSegmentsMap.get(`${entry.providerId}:${entry.streamId}`) || [];
        const matchedFresh =
          (oldTail && refreshedSegs.find((s) => s.rawUrl.endsWith(`/${oldTail}`))) ||
          refreshedSegs[refreshedSegs.length - 1];
        if (matchedFresh && matchedFresh.rawUrl !== entry.rawUrl) {
          await assertSafeProxyUrl(matchedFresh.rawUrl);
          entry.rawUrl = matchedFresh.rawUrl;
          entry.referer = matchedFresh.referer;
          opaqueSegmentCache.set(token, entry);
        }
      }
      resetIdleTimer(connectTimeoutMs);
      upstreamRes = await streamingFetch(entry.rawUrl, {
        headers: buildProviderSegmentHeaders(entry.rawUrl, entry.referer, undefined, true),
        timeoutMs: connectTimeoutMs,
        signal: controller.signal,
      });
      if ((upstreamRes.status === 403 || upstreamRes.status === 401) && !controller.signal.aborted) {
        void upstreamRes.body?.cancel().catch(() => {});
        resetIdleTimer(connectTimeoutMs);
        upstreamRes = await streamingFetch(entry.rawUrl, {
          headers: { 'User-Agent': 'Lavf/60.16.100', Accept: '*/*' },
          timeoutMs: 6_500,
          signal: controller.signal,
        });
      }
    }

    lastHttpStatus = upstreamRes.status;
    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      lastReason = classifyStreamErrorReason(null, upstreamRes.status);
      void upstreamRes.body?.cancel().catch(() => {});
    } else if (upstreamRes.body) {
      const contentType = upstreamRes.headers.get('content-type') || 'video/mp2t';
      const upstreamContentLength = upstreamRes.headers.get('content-length');
      const upstreamContentRange = upstreamRes.headers.get('content-range');
      const reader = upstreamRes.body.getReader();

      try {
        // Read only the first 64 KB to check MPEG-TS PMT audio codec before deciding pass-through vs remux
        const headChunks: Buffer[] = [];
        let headBytes = 0;
        let streamDone = false;

        while (headBytes < HEAD_PROBE_BYTES) {
          resetIdleTimer(idleStallMs);
          const { done, value } = await reader.read();
          if (done || !value) {
            streamDone = true;
            break;
          }
          const piece = Buffer.from(value);
          if (piece.length > 0) {
            headChunks.push(piece);
            headBytes += piece.length;
            bytesReceived += piece.length;
          }
        }

        const headBuf = headChunks.length === 1 ? headChunks[0] : Buffer.concat(headChunks, headBytes);
        const sanitized = sanitizeLiveSegmentPayload(headBuf, { isRangeRequest: Boolean(rangeHeader) });
        if (!sanitized.ok) {
          lastReason = sanitized.reason;
          void reader.cancel().catch(() => {});
          if (!res.headersSent) {
            applyProxyCorsHeaders(res, reqId);
            res.setHeader('X-Riffan-Failure-Reason', sanitized.reason);
            res.status(424).end();
          }
          return false;
        }

        const cleanHead = sanitized.offset > 0 ? headBuf.subarray(sanitized.offset) : headBuf;
        const needsRemux = !rangeHeader && sanitized.kind === 'ts' && needsMpegTsAudioRemux(cleanHead);

        if (!needsRemux) {
          // Fast zero-buffering streaming passthrough: flush HTTP 200 + first 64 KB immediately!
          applyProxyCorsHeaders(res, reqId);
          res.setHeader('Content-Type', contentType);
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('Cache-Control', 'public, max-age=120');
          res.setHeader('X-Accel-Buffering', 'no');
          if (upstreamContentLength) {
            const parsedLen = Number.parseInt(upstreamContentLength, 10);
            if (Number.isFinite(parsedLen) && parsedLen > sanitized.offset) {
              res.setHeader('Content-Length', String(parsedLen - sanitized.offset));
            }
          }
          if (upstreamRes.status === 206 && upstreamContentRange && sanitized.offset === 0) {
            res.setHeader('Content-Range', upstreamContentRange);
          }
          res.status(upstreamRes.status);
          res.flushHeaders();
          headersSent = true;

            const collector = !rangeHeader && upstreamRes.status === 200 && !upstreamContentRange
              ? new SegmentCollector(MAX_CACHEABLE_BYTES) : null;
            collector?.append(cleanHead);

            if (!res.write(cleanHead)) {
              await waitForExpressDrain(res, controller.signal);
            }

            while (!streamDone && !controller.signal.aborted && !res.destroyed) {
              resetIdleTimer(idleStallMs);
              const { done, value } = await reader.read();
              if (done || !value) {
                streamDone = true;
                break;
              }
              const piece = Buffer.from(value);
              if (piece.length === 0) continue;
              bytesReceived += piece.length;
              collector?.append(piece);
              if (!res.write(piece)) {
                await waitForExpressDrain(res, controller.signal);
              }
            }

            if (!res.writableEnded && !res.destroyed) {
              res.end();
            }
            const expectedLen = upstreamContentLength ? Number(upstreamContentLength) : 0;
            const segStabilityKey =
              entry.providerId && entry.streamId
                ? `prov:${entry.providerId}:${entry.streamId}`
                : `seg:${token}`;
            if (streamDone && expectedLen > 0 && bytesReceived < expectedLen && !clientClosed && !controller.signal.aborted) {
              reportStreamInterruption(segStabilityKey, {
                cutReason: 'provider_segment_truncated',
                component: 'hls-proxy',
                requestId: reqId,
                providerId: entry.providerId,
                streamId: entry.streamId,
                url: entry.rawUrl,
                bytesDelivered: bytesReceived,
                level: 'warn',
                extraContext: { expectedBytes: expectedLen },
              });
            } else if (streamDone && !clientClosed && !controller.signal.aborted) {
              markStreamHealthy(segStabilityKey, {
                component: 'stream',
                providerId: entry.providerId,
                streamId: entry.streamId,
                url: entry.rawUrl,
                bytes: bytesReceived,
              });
            }
            if (streamDone && !clientClosed && !controller.signal.aborted && collector) {
              const buffer = collector.finish(upstreamContentLength ? expectedLen - sanitized.offset : null);
              if (buffer) setBoundedPrefetchedProviderSegment(token, { status: 200, contentType, buffer });
            }
            return true;
          }

          // Remux path (only when PMT genuinely shows H.264 + MP2/AC-3/EAC-3 audio)
          const allChunks: Buffer[] = [cleanHead];
          let totalBytes = cleanHead.length;
          while (!streamDone && !controller.signal.aborted && totalBytes < PROVIDER_REMUX_MAX_BYTES) {
            resetIdleTimer(idleStallMs);
            const { done, value } = await reader.read();
            if (done || !value) {
              streamDone = true;
              break;
            }
            const piece = Buffer.from(value);
            if (piece.length > 0) {
              if (totalBytes + piece.length > PROVIDER_REMUX_MAX_BYTES) {
                break;
              }
              allChunks.push(piece);
              totalBytes += piece.length;
              bytesReceived += piece.length;
            }
          }
          if (streamDone && totalBytes > 0 && !clientClosed && !controller.signal.aborted &&
              (!upstreamContentLength || bytesReceived === Number(upstreamContentLength))) {
            const rawBuf = Buffer.concat(allChunks, totalBytes);
            const cleanBuf = await remuxMpegTsBufferToAacIfNeeded(rawBuf);
            if (upstreamRes.status === 200 && !upstreamContentRange && cleanBuf.length <= MAX_CACHEABLE_BYTES) {
              setBoundedPrefetchedProviderSegment(token, {
                status: upstreamRes.status,
                contentType,
                buffer: cleanBuf,
              });
            }
            markStreamHealthy(
              entry.providerId && entry.streamId
                ? `prov:${entry.providerId}:${entry.streamId}`
                : `seg:${token}`,
              {
                component: 'stream',
                providerId: entry.providerId,
                streamId: entry.streamId,
                url: entry.rawUrl,
                bytes: cleanBuf.length,
              }
            );
            applyProxyCorsHeaders(res, reqId);
            res.setHeader('Content-Type', contentType);
            res.setHeader('Accept-Ranges', 'bytes');
            res.setHeader('Content-Length', String(cleanBuf.length));
            res.setHeader('Cache-Control', 'public, max-age=120');
            res.setHeader('X-Accel-Buffering', 'no');
            res.status(upstreamRes.status).send(cleanBuf);
            return true;
          }
      } finally {
        void reader.cancel().catch(() => {});
      }
    }
  } catch (err) {
    lastReason = stallReason || classifyStreamErrorReason(err);
    if (headersSent) {
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
      if (!clientClosed) {
        const segStabilityKey =
          entry.providerId && entry.streamId
            ? `prov:${entry.providerId}:${entry.streamId}`
            : `seg:${token}`;
        reportStreamInterruption(segStabilityKey, {
          cutReason: lastReason,
          component: 'hls-proxy',
          level: 'warn',
          message: 'provider_segment_stream_interrupted',
          requestId: reqId,
          providerId: entry.providerId,
          streamId: entry.streamId,
          url: entry.rawUrl,
          httpStatus: lastHttpStatus,
          bytesDelivered: bytesReceived,
        });
      }
      return true;
    }
  } finally {
    res.off('close', onClientClose);
    if (idleTimer) clearTimeout(idleTimer);
    clearTimeout(totalTimer);
  }

  if (clientClosed || headersSent) {
    return true;
  }

  if (entry.providerId && entry.streamId) {
    const isQuarantineWorthyStatus =
      lastHttpStatus === 400 ||
      lastHttpStatus === 403 ||
      lastHttpStatus === 404 ||
      lastHttpStatus === 410 ||
      lastHttpStatus === 424 ||
      lastHttpStatus === 503 ||
      bytesReceived === 0;
    if (isQuarantineWorthyStatus) {
      evictLiveManifestCacheForStream(entry.providerId, entry.streamId);
      if (lastHttpStatus === 400 || lastHttpStatus === 404 || lastHttpStatus === 410) {
        brokenLiveStreamCache.set(`${entry.providerId}:${entry.streamId}`, true);
      }
      if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
        channelHealthMonitor.recordPlaybackFeedback(
          `/api/providers/live/${encodeURIComponent(entry.providerId)}/${encodeURIComponent(entry.streamId)}.m3u8`,
          { failed: true }
        );
      }
    }
  }

  const target = sanitizeUrlForDiagnosticLog(entry.rawUrl);
  logger.warn(
    {
      providerId: entry.providerId,
      streamId: entry.streamId,
      host: target.host,
      path: target.path,
      httpStatus: lastHttpStatus,
      reason: bytesReceived === 0 && lastHttpStatus === 200 ? 'bytes_zero' : lastReason,
      bytesReceived,
      elapsedMs: Date.now() - startedAt,
    },
    'provider_segment_fetch_failed'
  );
  return false;
}

export async function fetchProviderOpaqueSegment(
  tokenWithExt: string,
  rangeHeader?: string,
  opts?: { maxBytes?: number; timeoutMs?: number; skipCurl?: boolean }
): Promise<{ status: number; contentType: string; buffer: Buffer } | null> {
  const token = String(tokenWithExt || '').replace(/\.[a-z0-9]+$/i, '').trim();
  if (!rangeHeader) {
    const cachedSeg = prefetchedProviderSegmentCache.get(token);
    if (cachedSeg) {
      return cachedSeg;
    }
    const inFlightSeg = inFlightProviderSegmentPrefetch.get(token);
    if (inFlightSeg) {
      const awaitedSeg = await inFlightSeg.catch(() => null);
      if (awaitedSeg) {
        return awaitedSeg;
      }
    }
  }
  const entry = opaqueSegmentCache.get(token);
  if (!entry) return null;

  await assertSafeProxyUrl(entry.rawUrl);
  const headers = buildProviderSegmentHeaders(entry.rawUrl, entry.referer, rangeHeader, false);

  let maxBytes = opts?.maxBytes || 0;
  if (!maxBytes && rangeHeader) {
    const rm = rangeHeader.match(/bytes=0-(\d+)/i);
    if (rm?.[1]) {
      const endByte = Number(rm[1]);
      if (Number.isFinite(endByte) && endByte > 0) {
        maxBytes = endByte + 1;
      }
    }
  }

  const startedAt = Date.now();
  const reqTimeoutMs = opts?.timeoutMs || 20_000;
  const controller = new AbortController();
  const hardTimer = setTimeout(() => controller.abort(), reqTimeoutMs);
  let lastHttpStatus = 0;
  let lastReason = 'segment_fetch_failed';

  try {
    let res = await streamingFetch(entry.rawUrl, {
      headers,
      timeoutMs: reqTimeoutMs,
      signal: controller.signal,
    });
    if (res.status === 403 && !controller.signal.aborted) {
      void res.body?.cancel().catch(() => {});
      res = await streamingFetch(entry.rawUrl, {
        headers: buildProviderSegmentHeaders(entry.rawUrl, entry.referer, rangeHeader, true),
        timeoutMs: Math.max(3_500, reqTimeoutMs - (Date.now() - startedAt)),
        signal: controller.signal,
      });
    }
    lastHttpStatus = res.status;
    if (res.ok || res.status === 206) {
      let buf: Buffer;
      if (maxBytes > 0 && res.body) {
        const reader = res.body.getReader();
        const chunks: Buffer[] = [];
        let total = 0;
        try {
          while (total < maxBytes) {
            const { done, value } = await reader.read();
            if (done || !value) break;
            const piece = Buffer.from(value);
            const remaining = maxBytes - total;
            if (piece.length > remaining) {
              chunks.push(piece.subarray(0, remaining));
              total += remaining;
              break;
            }
            chunks.push(piece);
            total += piece.length;
          }
        } finally {
          void reader.cancel().catch(() => {});
          controller.abort();
        }
        buf = Buffer.concat(chunks, total);
      } else {
        const rawBuf = Buffer.from(await res.arrayBuffer());
        const sanitized = sanitizeLiveSegmentPayload(rawBuf, { isRangeRequest: Boolean(rangeHeader) });
        if (!sanitized.ok) {
          lastReason = sanitized.reason;
          buf = Buffer.alloc(0);
        } else {
          const aligned = sanitized.offset > 0 ? rawBuf.subarray(sanitized.offset) : rawBuf;
          buf = !rangeHeader && sanitized.kind === 'ts' ? await remuxMpegTsBufferToAacIfNeeded(aligned) : aligned;
        }
      }
      if (buf.length > 0) {
        return {
          status: res.status,
          contentType: res.headers.get('content-type') || 'video/mp2t',
          buffer: buf,
        };
      }
      if (!lastReason || lastReason === 'segment_fetch_failed') {
        lastReason = 'empty_segment_body';
      }
    } else {
      lastReason = classifyStreamErrorReason(null, res.status);
      void res.body?.cancel().catch(() => {});
    }
  } catch (err) {
    lastReason = classifyStreamErrorReason(err);
  } finally {
    clearTimeout(hardTimer);
  }

  if (opts?.skipCurl || Date.now() - startedAt > reqTimeoutMs - 1_500) {
    if (!opts?.skipCurl) {
      const target = sanitizeUrlForDiagnosticLog(entry.rawUrl);
      logger.warn(
        {
          host: target.host,
          path: target.path,
          httpStatus: lastHttpStatus,
          reason: lastReason,
          elapsedMs: Date.now() - startedAt,
        },
        'provider_segment_fetch_failed'
      );
    }
    return null;
  }

  const curlHeaders: Record<string, string> = {
    'User-Agent': 'IPTVSmartersPlayer',
    Accept: '*/*',
  };
  if (rangeHeader) curlHeaders['Range'] = rangeHeader;
  const curlRes = await curlGetBufferWithStatus(entry.rawUrl, curlHeaders, 6).catch(() => ({
    buf: Buffer.alloc(0),
    status: 502,
  }));
  if (curlRes.buf.length > 0 && curlRes.status >= 200 && curlRes.status < 400) {
    const sanitized = sanitizeLiveSegmentPayload(curlRes.buf, { isRangeRequest: Boolean(rangeHeader) });
    if (sanitized.ok) {
      const aligned = sanitized.offset > 0 ? curlRes.buf.subarray(sanitized.offset) : curlRes.buf;
      const cleanBuf =
        !rangeHeader && sanitized.kind === 'ts' ? await remuxMpegTsBufferToAacIfNeeded(aligned) : aligned;
      return {
        status: curlRes.status,
        contentType: 'video/mp2t',
        buffer: cleanBuf,
      };
    }
    lastReason = sanitized.reason;
  }
  const target = sanitizeUrlForDiagnosticLog(entry.rawUrl);
  logger.warn(
    {
      host: target.host,
      path: target.path,
      httpStatus: curlRes.status || lastHttpStatus,
      reason: lastReason,
      elapsedMs: Date.now() - startedAt,
    },
    'provider_segment_fetch_failed'
  );
  return null;
}

const activeVodFfmpegKills = new Map<string, () => Promise<void>>();

async function probeVodCodecCached(
  cacheKey: string,
  targetUrl: string,
  referer: string
): Promise<ProbedVodCodec | null> {
  const cached = vodCodecProbeCache.get(cacheKey);
  if (cached) return cached;
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return null;

  const probeWithFfmpeg = async (): Promise<ProbedVodCodec | null> => {
    const headersArgs = ['-user_agent', 'IPTVSmartersPlayer', '-headers', `Referer: ${referer}\r\n`];
    const infoProbe = await probeMediaViaFfmpeg(targetUrl, {
      headersArgs,
      timeoutMs: 4_500,
    });
    if (!infoProbe.probed) return null;
    const videoCodec = infoProbe.video?.codec || '';
    const audioCodec = infoProbe.audioStreams[0]?.codec || '';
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
  };

  if (!HAS_FFPROBE_BIN) {
    return probeWithFfmpeg();
  }

  try {
    const { stdout } = await execFileAsync(
      FFPROBE_BIN,
      [
        '-v',
        'quiet',
        '-probesize',
        '1000000',
        '-analyzeduration',
        '2000000',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        '-user_agent',
        'IPTVSmartersPlayer',
        '-headers',
        `Referer: ${referer}\r\n`,
        targetUrl,
      ],
      { timeout: 4_500, maxBuffer: 256 * 1024 }
    );
    const parsed = JSON.parse(stdout) as {
      format?: { format_name?: string };
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        pix_fmt?: string;
        profile?: string;
      }>;
    };
    const streams = Array.isArray(parsed?.streams) ? parsed.streams : [];
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const audioStream = streams.find((s) => s.codec_type === 'audio');
    const videoCodec = String(videoStream?.codec_name || '').toLowerCase();
    const audioCodec = String(audioStream?.codec_name || '').toLowerCase();
    const pixFmt = String(videoStream?.pix_fmt || '').toLowerCase();
    const profile = String(videoStream?.profile || '');
    const formatName = String(parsed?.format?.format_name || '').toLowerCase();
    const strategy = decideVodPlaybackStrategy('mp4', {
      videoCodec,
      audioCodec,
      pixFmt,
      profile,
      formatName,
      compatibleDirect: false,
    });
    const info: ProbedVodCodec = {
      videoCodec,
      audioCodec,
      pixFmt,
      profile,
      formatName,
      compatibleDirect: strategy === 'direct_range',
    };
    vodCodecProbeCache.set(cacheKey, info);
    return info;
  } catch {
    return probeWithFfmpeg();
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
        const manifest = rewriteProviderPlaylist(loaded.text, loaded.baseUrl, referer, originPrefix, false, {
          providerId: provider.id,
          streamId,
          sequenceKey: `${provider.id}:${kind}:${streamId}`,
        });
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
    logger.warn(
      { reqId, kind, providerId: provider.id, streamId, ext, strategy: 'm3u8', reason: 'm3u8_manifest_unavailable' },
      'provider_vod_stream_failed'
    );
    res.status(424).json({ success: false, error: 'Stream no disponible temporalmente' });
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
  const forceTranscode = req.query.transcode === '1';
  const forceLite = req.query.lite === '1';
  const rawSeekParam = Number(req.query.t);
  const requestedSeekSec =
    Number.isFinite(rawSeekParam) && rawSeekParam > 0 && rawSeekParam <= 43200
      ? Math.floor(rawSeekParam)
      : 0;
  let cachedProbe = vodCodecProbeCache.get(probeCacheKey) || null;
  let didFreshProbe = false;
  let strategy: 'direct_range' | 'ffmpeg_audio_aac' | 'ffmpeg_transcode_h264' | 'ffmpeg_remux_aac' =
    forceTranscode
      ? 'ffmpeg_transcode_h264'
      : forceRemux
      ? cachedProbe && decideVodPlaybackStrategy(ext, cachedProbe) === 'ffmpeg_transcode_h264'
        ? 'ffmpeg_transcode_h264'
        : 'ffmpeg_remux_aac'
      : decideVodPlaybackStrategy(ext, cachedProbe);

  // Only run a separate preflight ffprobe when direct_range is being considered (no ?remux=1 / ?transcode=1).
  // When ?remux=1 is active, skipping preflight ffprobe avoids a 4s extra round-trip + 2nd concurrent socket
  // on 1-connection Xtream accounts; the player auto-escalates to &transcode=1 in ~1.2s if videoWidth===0 (HEVC/10-bit).
  if (
    req.method !== 'HEAD' &&
    req.query.raw !== '1' &&
    !forceRemux &&
    !forceTranscode &&
    (ext === 'mp4' || ext === 'mkv' || ext === 'avi' || ext === 'ts' || ext === 'flv') &&
    !cachedProbe
  ) {
    const firstAcc = getRotatedAccountOrder(provider)[0];
    if (firstAcc) {
      const probeTarget = `${cleanOrigin}/${kind}/${encodeURIComponent(
        firstAcc.account.username
      )}/${encodeURIComponent(firstAcc.account.password)}/${encodeURIComponent(streamId)}.${ext}`;
      try {
        await assertSafeProxyUrl(probeTarget);
        didFreshProbe = true;
        const probed = await Promise.race([
          probeVodCodecCached(probeCacheKey, probeTarget, referer),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4_200)),
        ]);
        if (probed) {
          cachedProbe = probed;
          strategy = decideVodPlaybackStrategy(ext, probed);
        }
      } catch {
        // fallback cleanly to default strategy
      }
    }
  }
  const isActuallyDirectMp4 =
    Boolean(cachedProbe?.compatibleDirect) &&
    /\b(?:mp4|mov|m4a)\b/i.test(String(cachedProbe?.formatName || '')) &&
    !/\bmatroska\b/i.test(String(cachedProbe?.formatName || ''));
  if (forceRemux && strategy === 'direct_range') {
    strategy = 'ffmpeg_remux_aac';
  }

  if (strategy !== 'direct_range' && req.method !== 'HEAD' && req.query.raw !== '1') {
    // Fragmented empty_moov MP4 pipes are sequential (seek via ?t=seconds, not HTTP byte Range).
    // Rejecting non-zero Range probes prevents Chrome from opening a 2nd concurrent Xtream connection
    // that triggers 1-connection kicks at ~20s.
    if (isNonZeroByteRangeRequest(rangeHeader)) {
      applyProxyCorsHeaders(res, reqId);
      res.setHeader('Accept-Ranges', 'none');
      res.status(416).end();
      return;
    }

    const seekSec = requestedSeekSec;
    const clientIp = String(req.headers['x-forwarded-for'] || req.ip || 'local').split(',')[0].trim();
    const clientStreamKey = `client:${clientIp}`;
    const prevClientKill = activeVodFfmpegKills.get(clientStreamKey);
    if (prevClientKill) {
      activeVodFfmpegKills.delete(clientStreamKey);
      await prevClientKill();
    } else if (didFreshProbe) {
      // Allow 1-connection Xtream panels to release the ffprobe TCP socket before FFmpeg connects.
      await new Promise((r) => setTimeout(r, 160));
    }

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

      const accountStreamKey = `acct:${cleanOrigin}:${account.username}:${clientIp}`;
      const prevAcctKill = activeVodFfmpegKills.get(accountStreamKey);
      if (prevAcctKill) {
        activeVodFfmpegKills.delete(accountStreamKey);
        await prevAcctKill();
      }

      const videoArgs =
        strategy === 'ffmpeg_transcode_h264'
          ? [
              '-vf',
              forceLite ? 'scale=-2:min(540\\,ih)' : 'scale=-2:min(720\\,ih)',
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-crf',
              forceLite ? '26' : '24',
              '-maxrate',
              forceLite ? '750k' : '1500k',
              '-bufsize',
              forceLite ? '1300k' : '2600k',
              '-g',
              '24',
              '-profile:v',
              'main',
              '-level',
              '4.0',
              '-pix_fmt',
              'yuv420p',
              '-threads',
              '2',
              '-tag:v',
              'avc1',
            ]
          : ['-c:v', 'copy', '-tag:v', 'avc1'];

      const audioBitrate = forceLite ? '96k' : '128k';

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
          '20000000',
          '-reconnect',
          '1',
          '-reconnect_streamed',
          '1',
          '-reconnect_on_network_error',
          '1',
          '-reconnect_delay_max',
          '4',
          '-probesize',
          '750000',
          '-analyzeduration',
          '1000000',
          '-fflags',
          '+genpts',
          ...(seekSec > 0 ? ['-ss', String(seekSec)] : []),
          '-i',
          targetUrl,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-dn',
          '-sn',
          '-map_chapters',
          '-1',
          '-map_metadata',
          '-1',
          ...videoArgs,
          '-c:a',
          'aac',
          '-ar',
          '48000',
          '-ac',
          '2',
          '-b:a',
          audioBitrate,
          '-max_muxing_queue_size',
          '1024',
          '-avoid_negative_ts',
          'make_zero',
          '-movflags',
          'empty_moov+default_base_moof',
          '-frag_duration',
          '400000',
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
        let clientAborted = false;
        let vodBytesSent = 0;
        let stderrTail = '';
        let forceKillTimer: ReturnType<typeof setTimeout> | null = null;
        let vodIdleTimer: ReturnType<typeof setTimeout> | null = null;
        let killPromise: Promise<void> | null = null;
        const vodSessionKey = `vod:${provider.id}:${streamId}`;

        const onStderrData = (chunk: Buffer) => {
          const text = chunk.toString('utf8');
          if (!text) return;
          stderrTail = (stderrTail + text).slice(-512);
        };
        ff.stderr.on('data', onStderrData);

        const isProcessAlive = () => ff.exitCode === null && ff.signalCode === null;

        const killChild = (): Promise<void> => {
          if (killPromise) return killPromise;
          killPromise = new Promise<void>((doneKill) => {
            let resolvedKill = false;
            const finishKill = () => {
              if (!resolvedKill) {
                resolvedKill = true;
                doneKill();
              }
            };
            if (!isProcessAlive()) {
              finishKill();
              return;
            }
            ff.once('close', finishKill);
            try {
              ff.stdout.destroy();
              ff.stderr.destroy();
            } catch {
              // ignore
            }
            try {
              ff.kill('SIGTERM');
            } catch {
              // ignore
            }
            if (!forceKillTimer) {
              forceKillTimer = setTimeout(() => {
                try {
                  // Never check ff.killed here: Node sets ff.killed=true as soon as SIGTERM is sent!
                  if (isProcessAlive()) {
                    ff.kill('SIGKILL');
                  }
                } catch {
                  // ignore
                }
              }, 350);
              forceKillTimer.unref?.();
            }
            const safetyCap = setTimeout(finishKill, 500);
            safetyCap.unref?.();
          });
          return killPromise;
        };
        activeVodFfmpegKills.set(clientStreamKey, killChild);
        activeVodFfmpegKills.set(accountStreamKey, killChild);

        const armVodIdleTimer = () => {
          if (vodIdleTimer) clearTimeout(vodIdleTimer);
          vodIdleTimer = setTimeout(() => {
            if (headersSent && !clientAborted) {
              reportStreamInterruption(vodSessionKey, {
                cutReason: 'vod_ffmpeg_idle_timeout',
                component: 'ffmpeg',
                requestId: reqId,
                providerId: provider.id,
                streamId,
                bytesDelivered: vodBytesSent,
                level: 'warn',
              });
            }
            void killChild();
          }, 45_000);
        };

        const startupBudgetMs =
          strategy === 'ffmpeg_transcode_h264'
            ? seekSec > 0
              ? 17_000
              : 13_000
            : seekSec > 0
            ? 15_000
            : 10_000;
        const startupTimer = setTimeout(() => {
          if (!headersSent && !settled) {
            settled = true;
            void killChild();
            cleanupListeners();
            resolve('failed');
          }
        }, startupBudgetMs);

        const cleanupListeners = () => {
          clearTimeout(startupTimer);
          if (vodIdleTimer) {
            clearTimeout(vodIdleTimer);
            vodIdleTimer = null;
          }
          // IMPORTANT: Do NOT cancel forceKillTimer here — FFmpeg may still be blocked in network I/O
          // after SIGTERM and requires forceKillTimer to escalate to SIGKILL if it hasn't exited yet.
          if (activeVodFfmpegKills.get(clientStreamKey) === killChild) {
            activeVodFfmpegKills.delete(clientStreamKey);
          }
          if (activeVodFfmpegKills.get(accountStreamKey) === killChild) {
            activeVodFfmpegKills.delete(accountStreamKey);
          }
          res.off('close', onResClose);
          res.off('drain', onResDrain);
        };

        const onClientClose = () => {
          clientAborted = true;
          void killChild();
          if (!settled) {
            settled = true;
            cleanupListeners();
            resolve('aborted');
          }
        };

        const onResClose = () => {
          // Only treat close as client disconnect if the response did not end cleanly.
          // Avoid req.on('close'), which fires in Node 18+ once the GET body is consumed.
          if (!res.writableEnded && !res.writableFinished) {
            onClientClose();
          }
        };

        const onResDrain = () => {
          if (!ff.stdout.destroyed) {
            ff.stdout.resume();
          }
        };

        res.on('close', onResClose);
        res.on('drain', onResDrain);

        ff.stdout.on('data', (chunk: Buffer) => {
          if (req.destroyed || res.writableEnded) {
            killChild();
            return;
          }
          armVodIdleTimer();
          vodBytesSent += chunk.length;
          if (vodBytesSent >= 65_536) {
            markStreamHealthy(vodSessionKey, {
              component: 'ffmpeg',
              providerId: provider.id,
              streamId,
              bytes: chunk.length,
            });
          }
          if (!headersSent) {
            headersSent = true;
            clearTimeout(startupTimer);
            activeAccountIndexMap.set(provider.id, index);
            recordAccountSuccessMeta(provider.id, account);
            applyProxyCorsHeaders(res, reqId);
            req.setTimeout(0);
            res.setTimeout(0);
            res.setHeader('Content-Type', 'video/mp4');
            res.setHeader('Accept-Ranges', 'none');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Accel-Buffering', 'no');
            if (req.query.download === '1') {
              res.setHeader('Content-Disposition', `attachment; filename="movie_${encodeURIComponent(streamId)}.mp4"`);
            }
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

        ff.on('error', (ffErr) => {
          if (headersSent && !clientAborted) {
            reportStreamInterruption(vodSessionKey, {
              cutReason: classifyStreamErrorReason(ffErr),
              component: 'ffmpeg',
              requestId: reqId,
              providerId: provider.id,
              streamId,
              bytesDelivered: vodBytesSent,
              level: 'warn',
            });
          }
          if (!settled) {
            settled = true;
            cleanupListeners();
            resolve(headersSent ? 'streamed' : 'failed');
          }
        });

        ff.on('close', (code) => {
          if (forceKillTimer) {
            clearTimeout(forceKillTimer);
            forceKillTimer = null;
          }
          if (headersSent && code !== 0 && code !== null && !clientAborted) {
            reportStreamInterruption(vodSessionKey, {
              cutReason: 'vod_ffmpeg_midstream_exit',
              component: 'ffmpeg',
              requestId: reqId,
              providerId: provider.id,
              streamId,
              bytesDelivered: vodBytesSent,
              level: 'warn',
              extraContext: {
                exitCode: code,
                ...(stderrTail ? { stderrTail: stderrTail.trim() } : {}),
              },
            });
          } else if (!headersSent && code !== 0 && code !== null && !clientAborted && stderrTail) {
            logger.warn(
              { reqId, kind, providerId: provider.id, streamId, ext, strategy, exitCode: code, stderrTail: stderrTail.trim() },
              'provider_vod_ffmpeg_startup_error'
            );
          }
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
      logger.warn(
        { reqId, kind, providerId: provider.id, streamId, ext, strategy, reason: 'ffmpeg_remux_failed' },
        'provider_vod_stream_failed'
      );
      res.status(424).json({ success: false, error: 'Stream VOD no disponible temporalmente' });
    }
    return;
  }

  if (didFreshProbe && req.method !== 'HEAD') {
    // Allow 1-connection Xtream panels (e.g. Shark Pro) to release the ffprobe TCP socket before direct_range connects.
    await new Promise((r) => setTimeout(r, 160));
    if (req.destroyed || res.writableEnded) return;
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

      if (upstream.status === 404) {
        void upstream.body?.cancel().catch(() => {});
        continue;
      }

      if (
        upstream.status === 401 ||
        upstream.status === 403 ||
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
        isActuallyDirectMp4 && req.query.raw !== '1'
          ? 'video/mp4'
          : upstream.headers.get('content-type') || contentTypeFallback
      );
      const cl = upstream.headers.get('content-length');
      const normalizedRanges = normalizeVodRangeHeaders({
        upstreamStatus: upstream.status,
        requestRangeHeader: rangeHeader,
        upstreamAcceptRanges: upstream.headers.get('accept-ranges'),
        upstreamContentRange: upstream.headers.get('content-range'),
        upstreamContentLength: cl,
      });
      res.setHeader('Accept-Ranges', normalizedRanges.acceptRanges);
      if (cl && req.method !== 'HEAD') res.setHeader('Content-Length', cl);
      if (normalizedRanges.contentRange && req.method !== 'HEAD') {
        res.setHeader('Content-Range', normalizedRanges.contentRange);
      }

      if (req.method === 'HEAD' || !upstream.body) {
        void upstream.body?.cancel().catch(() => {});
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as never);
      const vodDirectKey = `vod:${provider.id}:${streamId}`;
      const expectedDirectCl = cl && Number.isFinite(Number(cl)) ? Number(cl) : 0;
      let directBytesSent = 0;
      let directClientClosed = false;
      let directIdleTimer: ReturnType<typeof setTimeout> | null = null;
      const armDirectIdle = () => {
        if (directIdleTimer) clearTimeout(directIdleTimer);
        directIdleTimer = setTimeout(() => {
          if (!directClientClosed) {
            reportStreamInterruption(vodDirectKey, {
              cutReason: 'vod_direct_idle_timeout',
              component: 'stream',
              requestId: reqId,
              providerId: provider.id,
              streamId,
              bytesDelivered: directBytesSent,
              level: 'warn',
            });
          }
          nodeStream.destroy();
        }, 25_000);
      };
      armDirectIdle();
      res.once('close', () => {
        if (directIdleTimer) clearTimeout(directIdleTimer);
        if (!res.writableEnded) directClientClosed = true;
      });
      nodeStream.on('data', (chunk: Buffer) => {
        armDirectIdle();
        const len = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk || ''));
        directBytesSent += len;
        if (directBytesSent >= 65_536) {
          markStreamHealthy(vodDirectKey, {
            component: 'stream',
            providerId: provider.id,
            streamId,
            bytes: len,
          });
        }
      });
      nodeStream.once('end', () => {
        if (directIdleTimer) clearTimeout(directIdleTimer);
        if (!directClientClosed && expectedDirectCl > 0 && directBytesSent < expectedDirectCl) {
          reportStreamInterruption(vodDirectKey, {
            cutReason: 'vod_direct_truncated_body',
            component: 'stream',
            requestId: reqId,
            providerId: provider.id,
            streamId,
            bytesDelivered: directBytesSent,
            level: 'warn',
            extraContext: { expectedBytes: expectedDirectCl },
          });
        }
      });
      nodeStream.on('error', (streamErr) => {
        if (directIdleTimer) clearTimeout(directIdleTimer);
        if (!directClientClosed) {
          reportStreamInterruption(vodDirectKey, {
            cutReason: classifyStreamErrorReason(streamErr),
            component: 'stream',
            requestId: reqId,
            providerId: provider.id,
            streamId,
            bytesDelivered: directBytesSent,
            level: 'warn',
          });
        }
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
    logger.warn(
      { reqId, kind, providerId: provider.id, streamId, ext, strategy, reason: 'all_accounts_failed' },
      'provider_vod_stream_failed'
    );
    res.status(424).json({ success: false, error: 'Stream no disponible temporalmente' });
  }
}

export async function probeProviderLiveHealth(
  providerId: string,
  streamId: string,
  opts?: { foreground?: boolean }
): Promise<LiveHealthProbeResult> {
  const cleanId = String(streamId || '').replace(/\.m3u8$/i, '').trim();
  const foreground = Boolean(opts?.foreground);
  return providerHealthFlights.run(
    JSON.stringify([providerId, cleanId, foreground ? 'fg' : 'bg']),
    () => probeProviderLiveHealthOnce(providerId, cleanId, foreground)
  );
}

async function probeProviderLiveHealthOnce(
  providerId: string,
  streamId: string,
  foreground = false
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

  const manifestBudgetMs = foreground ? 4_800 : 3_600;
  const manifestRaceMs = foreground ? 5_000 : 3_750;
  const probeDeadline = startedAt + (foreground ? 6_200 : 5_000);
  try {
    let manifestTimedOut = false;
    const manifest = await Promise.race([
      resolveProviderLiveManifest(providerId, cleanId, '', {
        allowDvbTranscode: false,
        foreground,
        isBackgroundProbe: !foreground,
        maxBudgetMs: manifestBudgetMs,
      }),
      new Promise<null>((resolve) =>
        setTimeout(() => {
          manifestTimedOut = true;
          resolve(null);
        }, manifestRaceMs)
      ),
    ]);
    if (!manifest || !manifest.includes('#EXTM3U')) {
      if (!foreground && (probeSkippedActiveViewerSet.get(streamKey) || isProviderViewerActive(providerId))) {
        return {
          ok: false,
          deferred: true,
          latencyMs: Math.max(1, Date.now() - startedAt),
          reason: 'Comprobación aplazada para proteger una reproducción activa',
        };
      }
      // A protected slot, open circuit or exhausted probe budget is not an offline channel.
      const unavailable = Boolean(brokenLiveStreamCache.get(streamKey));
      return {
        ok: false,
        deferred: !unavailable,
        latencyMs: Date.now() - startedAt,
        reason: unavailable ? 'Origen temporalmente no disponible'
          : manifestTimedOut ? 'Tiempo agotado al consultar al proveedor'
          : 'El proveedor aún no ha confirmado la emisión',
      };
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
      const subBudgetMs = Math.min(1_200, Math.max(400, probeDeadline - Date.now()));
      if (subTokenMatch?.[1] && probeDeadline - Date.now() > 450) {
        const subText = await Promise.race([
          resolveProviderSubPlaylist(subTokenMatch[1]).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), subBudgetMs)),
        ]);
        if (subText && subText.includes('#EXTM3U')) {
          mediaManifest = subText;
        }
      }
    }

    // The oldest segment in a rolling playlist may already be evicted.
    const segmentTokens = Array.from(mediaManifest.matchAll(/\/api\/providers\/seg\/([a-f0-9]+)\.[a-z0-9]+/gi));
    const segTokenMatch = segmentTokens[Math.max(0, segmentTokens.length - 2)];
    let videoCodec: string | undefined;
    let audioCodec: string | undefined;
    let mseIncompatible = false;

    const remainingForSegMs = probeDeadline - Date.now();
    if (!segTokenMatch?.[1]) {
      return {
        ok: false, deferred: true, latencyMs: Date.now() - startedAt,
        reason: 'Lista recibida, pendiente de verificar el vídeo',
      };
    }
    if (remainingForSegMs >= 450) {
      const segTimeoutMs = Math.min(1_650, remainingForSegMs);
      let segTimedOut = false;
      const seg = await Promise.race([
        fetchProviderOpaqueSegment(segTokenMatch[1], 'bytes=0-524287', {
          maxBytes: 524_288,
          timeoutMs: segTimeoutMs,
          skipCurl: true,
        }).catch(() => null),
        new Promise<null>((r) =>
          setTimeout(() => {
            segTimedOut = true;
            r(null);
          }, segTimeoutMs + 80)
        ),
      ]);
      if (seg && seg.buffer && seg.buffer.length >= 564) {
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
          return {
            ok: false, deferred: true, latencyMs: Date.now() - startedAt,
            reason: 'El servidor devolvió un error en lugar de vídeo',
          };
        }

        const probeKey = `${providerId}:${cleanId}`;
        const codecInfo =
          probedStreamCache.get(probeKey) ||
          (await probeDvbStreamFromBuffer(
            seg.buffer.subarray(0, Math.min(524_288, seg.buffer.length)),
            probeKey
          ).catch(() => null));

        if (codecInfo) {
          const hasDeclaredAudioCodec = Boolean(codecInfo.hasAudio && codecInfo.audioCodec);
          const missingAudioTrack =
            !codecInfo.hasAudio ||
            (!hasDeclaredAudioCodec &&
              ((codecInfo.audioSampleRate !== undefined && codecInfo.audioSampleRate <= 0) ||
                (codecInfo.audioChannels !== undefined && codecInfo.audioChannels <= 0)));
          if (missingAudioTrack && (!foreground || seg.buffer.length >= 393_216)) {
            const noAudioRes: LiveHealthProbeResult = {
              ok: false,
              latencyMs: Date.now() - startedAt,
              width: codecInfo.width || width,
              height: codecInfo.height || height,
              fps: codecInfo.fps ? Math.round(codecInfo.fps) : fps,
              reason: 'Señal descartada por llegar sin pista de audio válida.',
            };
            liveHealthProbeCache.set(streamKey, noAudioRes);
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
          const isBrowserAudio =
            !codecInfo.audioCodec ||
            ['aac', 'mp3', 'opus', 'vorbis', 'mp2', 'ac3', 'eac3'].includes(codecInfo.audioCodec);
          const isInterlaced = /^(?:tt|bb|tb|bt|top|bottom|tff|bff)$/i.test(codecInfo.fieldOrder || '');
          // Provider segments served via /api/providers/seg/ automatically remux MP2/AC-3/E-AC-3 to AAC-LC.
          // Interlaced feeds and non-browser codecs are flagged mseIncompatible.
          mseIncompatible = Boolean(isHevcOr10Bit || !isBrowserAudio || isInterlaced);
          if (isInterlaced && height) {
            // Ensure progressive H.264+AAC feeds always outrank 1080i interlaced streams
            height = Math.max(480, height - 180);
          }
        }
      } else if (!foreground && !segTimedOut) {
        // In background probes, keep strict segment confirmation; in foreground, a valid live #EXTM3U with segments is playable.
        return {
          ok: false, deferred: true, latencyMs: Date.now() - startedAt,
          reason: 'Segmento no confirmado. Actualizando la emisión.',
        };
      }
    } else if (!foreground) {
      return {
        ok: false, deferred: true, latencyMs: Date.now() - startedAt,
        reason: 'Lista recibida, pendiente de verificar el vídeo',
      };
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
      ok: false, deferred: true,
      latencyMs: Date.now() - startedAt,
      reason: 'Sin respuesta del servidor IPTV',
    };
  }
}
