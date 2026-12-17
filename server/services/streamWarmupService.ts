/**
 * @module server/services/streamWarmupService
 * @description Ultra-fast post-login warmup, N-1/N+1 zapping neighbor prewarm,
 * and health-score transparent failover engine for RiffanTV.
 *
 * Fixed Exclusive Priority #1:
 *   Movistar LaLiga TV / DIAL 54 (`mplus-laliga`, track `mlaliga-vod4k` -> `/api/providers/live/vod-4k/397519.m3u8`)
 */
import { SPANISH_TDT_CHANNELS, type SpanishTdtChannelDef } from '../data/tdtChannels.ts';
import type { TrackRecord } from '../extractors/httpHelpers.ts';
import {
  channelHealthMonitor,
  type ChannelHealthStatus,
  type TrackHealthInfo,
} from './channelHealthMonitor.ts';
import { loadUserRecentChannels } from '../db/repositories.ts';
import {
  getCachedLiveManifest,
  setCachedLiveManifest,
  setCachedLiveTsSegment,
} from '../routes/proxies/liveSegmentCache.ts';
import {
  storeWarmSegmentEntry,
  setWarmRawManifest,
} from '../routes/proxies/liveManifestWarmCache.ts';
import { getActiveDvbSessionCount } from '../routes/proxies/dvbTranscoder.ts';
import { logger } from '../utils/logger.ts';
import { BoundedWarmupQueue } from './boundedWarmupQueue.ts';
import { isProviderViewerActive } from './providers/xtreamMultiProviderService.ts';

import { MOVISTAR_LALIGA_CHANNEL_ID, MOVISTAR_LALIGA_DIAL, MOVISTAR_LALIGA_NAME, MOVISTAR_LALIGA_PRIMARY_TRACK_ID, MOVISTAR_LALIGA_PRIMARY_TRACK_URL, MOVISTAR_LALIGA_PRIMARY_LABEL } from '../data/priorityChannelConstants.ts';
export { MOVISTAR_LALIGA_CHANNEL_ID, MOVISTAR_LALIGA_DIAL, MOVISTAR_LALIGA_NAME, MOVISTAR_LALIGA_PRIMARY_TRACK_ID, MOVISTAR_LALIGA_PRIMARY_TRACK_URL, MOVISTAR_LALIGA_PRIMARY_LABEL } from '../data/priorityChannelConstants.ts';

const DEFAULT_MAX_WARM_TARGETS = 6;
const WARM_CONCURRENCY = 3;
const globalWarmupQueue = new BoundedWarmupQueue(WARM_CONCURRENCY,12,2500);
const WARM_MANIFEST_TIMEOUT_MS = 3200;
const WARM_SEGMENT_TIMEOUT_MS = 2400;
const POST_LOGIN_DEBOUNCE_MS = 12_000;

export interface WarmupTarget {
  channelId: string;
  dial: number;
  name: string;
  priority: number;
  reason: 'priority_1_dial54' | 'current' | 'neighbor_prev' | 'neighbor_next' | 'recent' | 'requested';
  primaryTrackId: string;
  primaryTrackName: string;
  primarySourceUrl: string;
  backupTrackUrls: string[];
  healthStatus: ChannelHealthStatus | 'healthy';
}

export interface WarmupPlanInput {
  channels?: ReadonlyArray<SpanishTdtChannelDef>;
  currentChannelId?: string;
  requestedIds?: ReadonlyArray<string>;
  recentChannelIds?: ReadonlyArray<string>;
  neighborChannelIds?: ReadonlyArray<string>;
  maxTargets?: number;
  /** When true (e.g. hover_intent / zapping), warm requested/current/neighbor channels FIRST before background LaLiga. */
  prioritizeFocused?: boolean;
  getTrackHealth?: (sourceUrl: string) => TrackHealthInfo | undefined;
}

export interface WarmupPlanResult {
  priorityOne: WarmupTarget;
  neighbors: {
    prevChannelId: string | null;
    nextChannelId: string | null;
  };
  targets: WarmupTarget[];
}

export interface WarmupFetchLike {
  (url: string, init?: RequestInit): Promise<Response>;
}

export interface WarmupExecutionResult {
  ok: true;
  reason: string;
  durationMs: number;
  priorityOne: WarmupTarget;
  neighbors: {
    prevChannelId: string | null;
    nextChannelId: string | null;
  };
  targets: WarmupTarget[];
  warmedCount: number;
  warmedChannelIds: string[];
  segmentsPrefetched: number;
}

const lastUserWarmupAt = new Map<string, number>();

function isMovistarLaLigaPrimaryTrack(track: TrackRecord): boolean {
  const id = String(track.id || '').trim().toLowerCase();
  const url = String(track.sourceUrl || '').trim().toLowerCase();
  return (
    id === MOVISTAR_LALIGA_PRIMARY_TRACK_ID ||
    url === MOVISTAR_LALIGA_PRIMARY_TRACK_URL.toLowerCase() ||
    url.includes('/api/providers/live/vod-4k/397519')
  );
}

function getEffectiveHealthStatus(
  track: TrackRecord,
  getTrackHealth: (sourceUrl: string) => TrackHealthInfo | undefined
): ChannelHealthStatus {
  const info = getTrackHealth(String(track.sourceUrl || ''));
  if (!info) return 'unknown';
  return info.status;
}

function getHealthRank(status: ChannelHealthStatus): number {
  switch (status) {
    case 'up':
      return 0;
    case 'unknown':
      return 1;
    case 'degraded':
      return 2;
    case 'down':
    default:
      return 3;
  }
}

/**
 * Ranks a channel's tracks by live health score with transparent failover:
 * - Never keeps a `down` track first when any healthy/unknown/degraded track exists.
 * - For `mplus-laliga` (DIAL 54), pins `mlaliga-vod4k` first unless explicitly `down`.
 */
export function selectBestHealthyTrack(
  channelId: string,
  tracks: ReadonlyArray<TrackRecord>,
  getTrackHealth: (sourceUrl: string) => TrackHealthInfo | undefined = (u) =>
    channelHealthMonitor.getTrackHealth(u),
  excludeUrls?: ReadonlySet<string>
): { primary: TrackRecord | null; ordered: TrackRecord[]; primaryStatus: ChannelHealthStatus } {
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return { primary: null, ordered: [], primaryStatus: 'unknown' };
  }

  const normalizedChannelId = String(channelId || '').trim().toLowerCase();
  const candidates = tracks.filter((t) => {
    const src = String(t.sourceUrl || '').trim();
    if (!src) return false;
    if (excludeUrls && excludeUrls.has(src)) return false;
    return true;
  });

  const scored = candidates.map((track, idx) => {
    const info = getTrackHealth(String(track.sourceUrl || ''));
    const status = getEffectiveHealthStatus(track, getTrackHealth);
    const rank = getHealthRank(status);
    const isLaLigaPinned =
      normalizedChannelId === MOVISTAR_LALIGA_CHANNEL_ID &&
      isMovistarLaLigaPrimaryTrack(track) &&
      status !== 'down';
    const latencyMs = typeof info?.latencyMs === 'number' ? info.latencyMs : 1200;
    return { track, status, rank, isLaLigaPinned, latencyMs, idx };
  });

  scored.sort((a, b) => {
    if (a.isLaLigaPinned !== b.isLaLigaPinned) return a.isLaLigaPinned ? -1 : 1;
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.status !== 'unknown' && b.status !== 'unknown') {
      const latDiff = a.latencyMs - b.latencyMs;
      if (Math.abs(latDiff) > 250) return latDiff;
    }
    return a.idx - b.idx;
  });

  return {
    primary: scored[0]?.track ?? null,
    ordered: scored.map((entry) => entry.track),
    primaryStatus: scored[0]?.status ?? 'unknown',
  };
}

/**
 * Resolves immediate N-1 and N+1 neighbor channels for instant zapping.
 */
export function resolveNeighborChannelIds(
  channels: ReadonlyArray<SpanishTdtChannelDef>,
  currentChannelId?: string
): { prevChannelId: string | null; nextChannelId: string | null } {
  const targetId = String(currentChannelId || '').trim();
  if (!targetId || channels.length < 2) {
    return { prevChannelId: null, nextChannelId: null };
  }
  const index = channels.findIndex((c) => c.id === targetId);
  if (index === -1) {
    return { prevChannelId: null, nextChannelId: null };
  }
  const prevIdx = (index - 1 + channels.length) % channels.length;
  const nextIdx = (index + 1) % channels.length;
  const prevId = channels[prevIdx]?.id ?? null;
  const nextId = channels[nextIdx]?.id ?? null;
  return {
    prevChannelId: prevId && prevId !== targetId ? prevId : null,
    nextChannelId: nextId && nextId !== targetId && nextId !== prevId ? nextId : null,
  };
}

function buildFallbackLaLigaChannel(): SpanishTdtChannelDef {
  return {
    id: MOVISTAR_LALIGA_CHANNEL_ID,
    dial: MOVISTAR_LALIGA_DIAL,
    name: MOVISTAR_LALIGA_NAME,
    shortMark: 'MLIGA',
    brandTone: '#00a8e8',
    network: 'Movistar Plus+',
    category: 'movistar',
    quality: '1080p FHD',
    description: MOVISTAR_LALIGA_PRIMARY_LABEL,
    channels: [
      {
        id: MOVISTAR_LALIGA_PRIMARY_TRACK_ID,
        label: MOVISTAR_LALIGA_PRIMARY_LABEL,
        lang: 'ES',
        sourceUrl: MOVISTAR_LALIGA_PRIMARY_TRACK_URL,
        quality: '1080p FHD',
        resolverType: 'tdt_hls',
      },
    ],
  };
}

/**
 * Builds the deterministic warmup plan:
 * - Index 0 is ALWAYS Movistar LaLiga TV / DIAL 54 (`mplus-laliga`).
 * - Followed by current channel, N-1 / N+1 neighbors, user recents, and requested IDs.
 */
export function buildWarmupPlan(input: WarmupPlanInput = {}): WarmupPlanResult {
  const catalog = input.channels && input.channels.length > 0 ? input.channels : SPANISH_TDT_CHANNELS;
  const getHealth =
    input.getTrackHealth ?? ((url: string) => channelHealthMonitor.getTrackHealth(url));
  const maxTargets = Math.max(1, Math.min(12, input.maxTargets ?? DEFAULT_MAX_WARM_TARGETS));

  const byId = new Map<string, SpanishTdtChannelDef>();
  for (const ch of catalog) {
    if (ch && ch.id) byId.set(ch.id, ch);
  }

  const laLigaChannel =
    byId.get(MOVISTAR_LALIGA_CHANNEL_ID) ??
    catalog.find((ch) => ch.dial === MOVISTAR_LALIGA_DIAL) ??
    buildFallbackLaLigaChannel();

  const resolvedNeighbors = resolveNeighborChannelIds(catalog, input.currentChannelId);
  const explicitNeighbors = (input.neighborChannelIds ?? []).filter(Boolean);
  const prevNeighborId = explicitNeighbors[0] ?? resolvedNeighbors.prevChannelId;
  const nextNeighborId = explicitNeighbors[1] ?? resolvedNeighbors.nextChannelId;

  const toTarget = (
    channel: SpanishTdtChannelDef,
    priority: number,
    reason: WarmupTarget['reason']
  ): WarmupTarget => {
    const selection = selectBestHealthyTrack(channel.id, channel.channels || [], getHealth);
    const primary = selection.primary;
    const primarySourceUrl = String(
      primary?.sourceUrl ||
        (channel.id === MOVISTAR_LALIGA_CHANNEL_ID ? MOVISTAR_LALIGA_PRIMARY_TRACK_URL : '')
    );
    const backupTrackUrls = selection.ordered
      .slice(1, 4)
      .map((t) => String(t.sourceUrl || '').trim())
      .filter(Boolean);

    return {
      channelId: channel.id,
      dial: channel.dial,
      name: channel.name,
      priority,
      reason,
      primaryTrackId: String(
        primary?.id ||
          (channel.id === MOVISTAR_LALIGA_CHANNEL_ID ? MOVISTAR_LALIGA_PRIMARY_TRACK_ID : `${channel.id}-0`)
      ),
      primaryTrackName: String(
        primary?.label ||
          (channel.id === MOVISTAR_LALIGA_CHANNEL_ID ? MOVISTAR_LALIGA_PRIMARY_LABEL : channel.name)
      ),
      primarySourceUrl,
      backupTrackUrls,
      healthStatus: selection.primaryStatus,
    };
  };

  const targets: WarmupTarget[] = [];
  const seen = new Set<string>();

  const pushChannel = (channel: SpanishTdtChannelDef | undefined, reason: WarmupTarget['reason']) => {
    if (!channel || !channel.id || seen.has(channel.id)) return;
    if (targets.length >= maxTargets) return;
    seen.add(channel.id);
    targets.push(toTarget(channel, targets.length + 1, reason));
  };

  const laLigaTarget = toTarget(laLigaChannel, 1, 'priority_1_dial54');
  const prioritizeFocused = Boolean(input.prioritizeFocused);

  if (prioritizeFocused) {
    // Hover / zapping intent: warm explicitly focused channel(s) and immediate neighbors FIRST
    for (const reqId of input.requestedIds ?? []) {
      pushChannel(byId.get(reqId), 'requested');
    }
    if (input.currentChannelId) {
      pushChannel(byId.get(input.currentChannelId), 'current');
    }
    if (prevNeighborId) pushChannel(byId.get(prevNeighborId), 'neighbor_prev');
    if (nextNeighborId) pushChannel(byId.get(nextNeighborId), 'neighbor_next');
    for (const recentId of input.recentChannelIds ?? []) {
      pushChannel(byId.get(recentId), 'recent');
    }
    // Keep Movistar LaLiga TV warmed in background tail if slots remain
    pushChannel(laLigaChannel, 'priority_1_dial54');
  } else {
    // Fixed Exclusive Priority #1: Movistar LaLiga TV / DIAL 54 (post-login / global warmup)
    pushChannel(laLigaChannel, 'priority_1_dial54');

    // Current active channel (if different from mplus-laliga)
    if (input.currentChannelId) {
      pushChannel(byId.get(input.currentChannelId), 'current');
    }

    // Immediate N-1 and N+1 zapping neighbors
    if (prevNeighborId) pushChannel(byId.get(prevNeighborId), 'neighbor_prev');
    if (nextNeighborId) pushChannel(byId.get(nextNeighborId), 'neighbor_next');

    // Recently watched channels
    for (const recentId of input.recentChannelIds ?? []) {
      pushChannel(byId.get(recentId), 'recent');
    }

    // Explicitly requested channel IDs
    for (const reqId of input.requestedIds ?? []) {
      pushChannel(byId.get(reqId), 'requested');
    }
  }

  return {
    priorityOne: prioritizeFocused ? laLigaTarget : targets[0] || laLigaTarget,
    neighbors: {
      prevChannelId: prevNeighborId ?? null,
      nextChannelId: nextNeighborId ?? null,
    },
    targets,
  };
}

function resolveWarmableUrl(sourceUrl: string, localOrigin: string): string {
  const trimmed = String(sourceUrl || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) {
    return `${localOrigin.replace(/\/+$/, '')}${trimmed}`;
  }
  return '';
}

function unwrapWarmProxyUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.pathname.includes('/api/ts-proxy') ||
      parsed.pathname.includes('/api/hls-proxy')
    ) {
      const inner = parsed.searchParams.get('url');
      if (inner && /^https?:\/\//i.test(inner)) {
        return inner;
      }
    }
  } catch {
    // Not a valid absolute proxy URL
  }
  return null;
}

function extractFirstMediaOrSegmentUrl(manifestText: string, baseUrl: string): string | null {
  const lines = manifestText.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    try {
      return new URL(line, baseUrl).toString();
    } catch {
      continue;
    }
  }
  return null;
}

function extractLiveEdgeSegmentUrls(
  manifestText: string,
  baseUrl: string,
  count = 2
): string[] {
  const lines = manifestText.split(/\r?\n/);
  const urls: string[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    try {
      urls.push(new URL(line, baseUrl).toString());
    } catch {
      continue;
    }
  }
  if (urls.length === 0) return [];
  return urls.slice(-Math.max(1, count));
}

/** Bound the entire read, including chunked live responses without a Content-Length. */
async function readWarmupResource(
  url: string,
  timeoutMs: number,
  byteLimit: number,
  fetchImpl: WarmupFetchLike
): Promise<{ buffer: Buffer; finalUrl: string; contentType: string; status: number } | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  timer.unref?.();
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      signal: ctrl.signal,
      headers: {
        Accept: 'application/vnd.apple.mpegurl, application/x-mpegURL, video/mp2t, */*',
        'User-Agent': 'RiffanTV-Warmup/5.0',
      },
    });
    if (!response.ok || !response.body || Number(response.headers.get('content-length')) > byteLimit) {
      await response.body?.cancel();
      return null;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > byteLimit) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    return {
      buffer: Buffer.concat(chunks, size),
      finalUrl: response.url || url,
      contentType: response.headers.get('content-type') || '',
      status: response.status,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function cacheWarmManifestUnderKeys(
  url: string,
  text: string,
  baseUrl: string
): void {
  setWarmRawManifest(url, { text, baseUrl, referer: '' });
  setCachedLiveManifest(url, { text, baseUrl });
  const unwrapped = unwrapWarmProxyUrl(url);
  if (unwrapped && unwrapped !== url) {
    setWarmRawManifest(unwrapped, { text, baseUrl, referer: '' });
    setCachedLiveManifest(unwrapped, { text, baseUrl });
  }
}

async function warmLiveEdgeSegments(
  manifestText: string,
  baseUrl: string,
  fetchImpl: WarmupFetchLike
): Promise<boolean> {
  const edgeSegUrls = extractLiveEdgeSegmentUrls(manifestText, baseUrl, 2);
  if (edgeSegUrls.length === 0) return false;
  const results = await Promise.all(
    edgeSegUrls.map((segUrl) => warmSingleSegment(segUrl, fetchImpl))
  );
  return results.some(Boolean);
}

// Auth hook, browser login and simultaneous viewers can request the same
// manifest and its segments concurrently. Share only identical active jobs.
const warming = new Map<string, ReturnType<typeof runPreheat>>();
function preheatSingleTarget(target: WarmupTarget, origin: string, fetchImpl: WarmupFetchLike) {
  const key = JSON.stringify([origin, target.primarySourceUrl, target.backupTrackUrls[0]]);
  const running = warming.get(key);
  if (running) return running;
  const job = globalWarmupQueue.submit(()=>runPreheat(target, origin, fetchImpl))
    .then(result=>result??{warmed:false,segmentPrefetched:false})
    .finally(() => warming.delete(key));
  warming.set(key, job);
  return job;
}

async function runPreheat(
  target: WarmupTarget,
  localOrigin: string,
  fetchImpl: WarmupFetchLike
): Promise<{ warmed: boolean; segmentPrefetched: boolean }> {
  const candidateUrls = [target.primarySourceUrl, ...target.backupTrackUrls].filter(Boolean);
  for (const rawUrl of candidateUrls.slice(0, 2)) {
    // Avoid spinning up heavy DVB/Xtream background warmup sessions when 3+ live sessions are active
    if (
      rawUrl.startsWith('/api/providers/live/') &&
      target.reason !== 'priority_1_dial54' &&
      target.reason !== 'current' &&
      getActiveDvbSessionCount() >= 3
    ) {
      continue;
    }
    const resolvedUrl = resolveWarmableUrl(rawUrl, localOrigin);
    if (!resolvedUrl) continue;

    // Skip network fetch if manifest is already hot in liveSegmentCache
    const alreadyCached = getCachedLiveManifest(resolvedUrl);
    if (alreadyCached && alreadyCached.text.includes('#EXTM3U')) {
      return { warmed: true, segmentPrefetched: false };
    }

    // A speculative connection must never evict a real viewer, even for
    // priority channels or warmup jobs queued before playback started.
    const providerId = rawUrl.match(/\/api\/providers\/live\/([^/?#]+)\//i)?.[1];
    if (providerId && isProviderViewerActive(providerId)) {
      continue;
    }
    const res = await readWarmupResource(resolvedUrl, WARM_MANIFEST_TIMEOUT_MS, 512 * 1024, fetchImpl);
    if (!res) continue;

    const text = res.buffer.toString('utf8');
    if (!text || !text.includes('#EXTM3U')) continue;

    const finalBaseUrl = res.finalUrl;
    cacheWarmManifestUnderKeys(resolvedUrl, text, finalBaseUrl);

    const firstChildUrl = extractFirstMediaOrSegmentUrl(text, finalBaseUrl);
    if (!firstChildUrl) {
      return { warmed: true, segmentPrefetched: false };
    }

    // If master playlist points to a variant .m3u8, warm the variant manifest + its last 2 live-edge segments
    if (/\.m3u8(?:$|\?)/i.test(firstChildUrl)) {
      const varRes = await readWarmupResource(firstChildUrl, WARM_MANIFEST_TIMEOUT_MS, 512 * 1024, fetchImpl);
      if (varRes) {
        const varText = varRes.buffer.toString('utf8');
        if (varText.includes('#EXTM3U')) {
          const varBaseUrl = varRes.finalUrl;
          cacheWarmManifestUnderKeys(firstChildUrl, varText, varBaseUrl);
          const segOk = await warmLiveEdgeSegments(varText, varBaseUrl, fetchImpl);
          return { warmed: true, segmentPrefetched: segOk };
        }
      }
      return { warmed: true, segmentPrefetched: false };
    }

    const segOk = await warmLiveEdgeSegments(text, finalBaseUrl, fetchImpl);
    return { warmed: true, segmentPrefetched: segOk };
  }

  return { warmed: false, segmentPrefetched: false };
}

async function warmSingleSegment(segUrl: string, fetchImpl: WarmupFetchLike): Promise<boolean> {
  const resource = await readWarmupResource(segUrl, WARM_SEGMENT_TIMEOUT_MS, 6 * 1024 * 1024, fetchImpl);
  if (!resource?.buffer.length) return false;
  const contentType = resource.contentType || 'video/mp2t';
  setCachedLiveTsSegment(segUrl, resource.buffer, contentType);
  storeWarmSegmentEntry(segUrl, { status: resource.status, buffer: resource.buffer, contentType });
  // Also index by unwrapped upstream URL so tsProxyHandler gets an instant RAM cache HIT
  const unwrapped = unwrapWarmProxyUrl(segUrl);
  if (unwrapped && unwrapped !== segUrl) {
    setCachedLiveTsSegment(unwrapped, resource.buffer, contentType);
    storeWarmSegmentEntry(unwrapped, { status: resource.status, buffer: resource.buffer, contentType });
  }
  return true;
}

export interface ExecuteStreamWarmupOptions extends WarmupPlanInput {
  reason?: string;
  localOrigin?: string;
  fetchImpl?: WarmupFetchLike;
  /** When false, returns the plan immediately and warms in background (ideal for instant API response). */
  awaitNetwork?: boolean;
}

/**
 * Executes the warmup plan with bounded concurrency, always warming Priority #1 (`mplus-laliga` / DIAL 54) first.
 */
export async function executeStreamWarmup(
  options: ExecuteStreamWarmupOptions = {}
): Promise<WarmupExecutionResult> {
  const startedAt = Date.now();
  const reason = String(options.reason || 'manual');
  const shouldPrioritizeFocused =
    options.prioritizeFocused === true ||
    reason === 'hover_intent' ||
    reason === 'zapping_neighbor' || reason === 'zapping_neighbors';
  const plan = buildWarmupPlan({
    ...options,
    prioritizeFocused: shouldPrioritizeFocused,
  });
  if (reason === 'zapping_neighbor' || reason === 'zapping_neighbors') {
    // Playback owns the current connection. Never start a second stream for
    // this provider, even if a neighboring channel points to the same account.
    const providerOf = (url: string) => url.match(/^\/api\/(providers\/live\/[^/]+|belix\/stream)\//i)?.[1];
    const current = plan.targets.find(t => t.channelId === options.currentChannelId);
    const activeUrls = current ? [current.primarySourceUrl, ...current.backupTrackUrls] : [];
    const activeProviders = new Set(activeUrls.map(providerOf).filter(Boolean));
    plan.targets = plan.targets.filter(t =>
      (t.reason === 'neighbor_prev' || t.reason === 'neighbor_next') &&
      t.channelId !== options.currentChannelId &&
      ![t.primarySourceUrl, ...t.backupTrackUrls].some(url =>
        activeUrls.includes(url) || (providerOf(url) && activeProviders.has(providerOf(url)))
      )
    );
  }
  const localOrigin =
    options.localOrigin || `http://127.0.0.1:${process.env.PORT || '3000'}`;
  const fetchImpl: WarmupFetchLike = options.fetchImpl ?? ((url, init) => fetch(url, init));

  const warmedChannelIds: string[] = [];
  let segmentsPrefetched = 0;

  const runQueue = async () => {
    // Always launch Priority #1 first before dispatching the remaining batch
    const [firstTarget, ...restTargets] = plan.targets;
    if (firstTarget) {
      const r1 = await preheatSingleTarget(firstTarget, localOrigin, fetchImpl);
      if (r1.warmed) warmedChannelIds.push(firstTarget.channelId);
      if (r1.segmentPrefetched) segmentsPrefetched += 1;
    }

    let cursor = 0;
    const workers = Array.from({ length: Math.min(WARM_CONCURRENCY, restTargets.length) }, async () => {
      while (cursor < restTargets.length) {
        const idx = cursor++;
        const item = restTargets[idx];
        if (!item) break;
        const r = await preheatSingleTarget(item, localOrigin, fetchImpl);
        if (r.warmed) warmedChannelIds.push(item.channelId);
        if (r.segmentPrefetched) segmentsPrefetched += 1;
      }
    });
    await Promise.all(workers);
  };

  if (options.awaitNetwork === false) {
    void runQueue().catch((err) => {
      logger.debug({ err, reason }, 'stream_warmup_background_error');
    });
  } else {
    await runQueue();
  }

  return {
    ok: true,
    reason,
    durationMs: Date.now() - startedAt,
    priorityOne: plan.priorityOne,
    neighbors: plan.neighbors,
    targets: plan.targets,
    warmedCount: warmedChannelIds.length,
    warmedChannelIds,
    segmentsPrefetched,
  };
}

/**
 * Non-blocking post-login warmup hook called automatically from authRoutes
 * on login, register, Google OAuth callback, and authenticated /api/auth/me.
 */
export function triggerPostLoginWarmup(uid: string, localOrigin?: string): void {
  const safeUid = String(uid || '').trim();
  if (!safeUid) return;

  const now = Date.now();
  const prev = lastUserWarmupAt.get(safeUid) || 0;
  if (now - prev < POST_LOGIN_DEBOUNCE_MS) return;
  lastUserWarmupAt.set(safeUid, now);

  // Keep debounce map bounded
  if (lastUserWarmupAt.size > 500) {
    const oldestKey = lastUserWarmupAt.keys().next().value;
    if (oldestKey) lastUserWarmupAt.delete(oldestKey);
  }

  void (async () => {
    try {
      const recents = await loadUserRecentChannels(safeUid, 4).catch(() => []);
      const recentChannelIds = recents.map((item) => item.channelId).filter(Boolean);
      await executeStreamWarmup({
        reason: 'post_login',
        recentChannelIds,
        localOrigin,
        awaitNetwork: true,
      });
    } catch (err) {
      logger.debug({ err, uid: safeUid }, 'post_login_warmup_failed');
    }
  })();
}
