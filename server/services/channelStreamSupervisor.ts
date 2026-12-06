/**
 * @module server/services/channelStreamSupervisor
 * @description Origin-Edge Fan-Out Supervisor (MediaMTX / OvenMediaEngine / iptv-proxy pattern):
 * - Enforces Strict CanonicalChannelSeal on all origin pools
 * - Provides granular (providerId, accountIndex, streamId) circuit breaker keys
 * - Handles Single-Flight HLS ingestion into ChannelRingBuffer with n+1 segment prefetch
 * - Executes seamless origin hot-swap with monotonic PTS & EXT-X-DISCONTINUITY
 */
import { LruTtlCache } from '../utils/lruCache.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { assertSafeProxyUrl } from '../utils/ssrfGuard.ts';
import { CHROME_UA, getPreferredUpstreamUa } from '../extractors/httpHelpers.ts';
import { deriveNextPredictedSegmentUrl, setCachedLiveTsSegment } from '../routes/proxies/liveSegmentCache.ts';
import {
  getOrFetchSharedSegment,
  prefetchSegmentToWarmCache,
  setWarmRawManifest,
} from '../routes/proxies/liveManifestWarmCache.ts';
import {
  createCanonicalChannelSeal,
  enforceStrictChannelSelection,
  isSourceQuarantined,
  type CanonicalChannelSeal,
  type SealTrackCandidate,
} from './canonicalChannelSeal.ts';
import { channelRingBuffer } from './channelRingBuffer.ts';
import { providerCircuitRegistry } from './liveSignalOrchestrator.ts';

export interface SupervisedOriginEntry<T extends SealTrackCandidate = SealTrackCandidate> {
  originKey: string;
  sourceUrl: string;
  referer: string;
  track: T;
  failures: number;
  lastError?: string;
}

export interface ChannelSupervisorState {
  channelId: string;
  seal: CanonicalChannelSeal;
  origins: SupervisedOriginEntry[];
  activeOriginIndex: number;
  lastIngestAt: number;
  lastPlaylistText?: string;
  seenSegmentUrls: Set<string>;
}

const channelSupervisors = new Map<string, ChannelSupervisorState>();
const inFlightChannelWarm = new Map<string, Promise<boolean>>();
const recentIngestedSegUrls = new LruTtlCache<string, boolean>(600, 30_000);

/**
 * Granular Circuit Breaker key isolating (providerId, accountIndex, streamId)
 * instead of tripping an entire provider across all unrelated channels.
 */
export function getGranularOriginCircuitKey(sourceUrl: string, accountIndex = 0): string {
  const clean = String(sourceUrl || '').trim();
  const xtMatch = clean.match(
    /\/api\/providers\/(?:live|vod|series-stream)\/([^/?#]+)\/([^/?#]+)/i
  );
  if (xtMatch && xtMatch[1] && xtMatch[2]) {
    return `xtream:${decodeURIComponent(xtMatch[1]).toLowerCase()}:acct${accountIndex}:stream:${decodeURIComponent(xtMatch[2])}`;
  }

  try {
    const parsed = new URL(clean);
    const xtRawMatch = parsed.pathname.match(/^\/live\/([^/]+)\/[^/]+\/([^/]+)/i);
    if (xtRawMatch) {
      return `origin:${parsed.host.toLowerCase()}:acct${accountIndex}:stream:${xtRawMatch[2].replace(/\.\w+$/, '')}`;
    }
    const tailParts = parsed.pathname.split('/').filter(Boolean).slice(-2).join('/');
    return `origin:${parsed.host.toLowerCase()}:${tailParts || 'root'}`;
  } catch {
    return `origin:${clean.slice(0, 64).toLowerCase()}`;
  }
}

function normalizeSupervisorId(channelId: string): string {
  return String(channelId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function registerSupervisedChannel<T extends SealTrackCandidate>(input: {
  channelId: string;
  channelName: string;
  expectedProgram?: string;
  tracks: T[];
  defaultReferer?: string;
}): ChannelSupervisorState {
  const key = normalizeSupervisorId(input.channelId || input.channelName);
  const seal = createCanonicalChannelSeal({
    channelId: input.channelId,
    channelName: input.channelName,
    expectedProgram: input.expectedProgram,
  });

  const { accepted } = enforceStrictChannelSelection(seal, input.tracks);
  const origins: SupervisedOriginEntry<T>[] = accepted
    .map((tr) => {
      const sourceUrl = String(tr.resolvedStreamUrl || tr.sourceUrl || tr.streamUrl || tr.url || '').trim();
      if (!sourceUrl) return null;
      return {
        originKey: getGranularOriginCircuitKey(sourceUrl),
        sourceUrl,
        referer: input.defaultReferer || 'https://www.google.com/',
        track: tr,
        failures: 0,
      };
    })
    .filter((item): item is SupervisedOriginEntry<T> => Boolean(item));

  const existing = channelSupervisors.get(key);
  const state: ChannelSupervisorState = {
    channelId: key,
    seal,
    origins,
    activeOriginIndex: existing ? Math.min(existing.activeOriginIndex, Math.max(0, origins.length - 1)) : 0,
    lastIngestAt: existing?.lastIngestAt || 0,
    seenSegmentUrls: existing?.seenSegmentUrls || new Set<string>(),
  };
  channelSupervisors.set(key, state);
  return state;
}

export function getSupervisedChannel(channelId: string): ChannelSupervisorState | null {
  return channelSupervisors.get(normalizeSupervisorId(channelId)) || null;
}

/**
 * Hot-swaps the active origin inside a channel supervisor to the next non-quarantined,
 * closed-circuit verified source matching the CanonicalChannelSeal.
 * Calls notifyOriginHotSwap so the Ring Buffer inserts EXT-X-DISCONTINUITY + monotonic PTS.
 */
export function hotSwapSupervisedOrigin(
  channelId: string,
  reason: string
): SupervisedOriginEntry | null {
  const state = getSupervisedChannel(channelId);
  if (!state || state.origins.length === 0) return null;

  const current = state.origins[state.activeOriginIndex];
  if (current) {
    current.failures += 1;
    current.lastError = reason;
    providerCircuitRegistry.recordFailure(current.originKey, reason);
  }

  for (let offset = 1; offset <= state.origins.length; offset++) {
    const idx = (state.activeOriginIndex + offset) % state.origins.length;
    const candidate = state.origins[idx];
    if (!candidate) continue;
    if (isSourceQuarantined(state.seal.canonicalSlug, candidate.sourceUrl)) continue;
    if (!providerCircuitRegistry.canAttempt(candidate.originKey)) continue;

    state.activeOriginIndex = idx;
    channelRingBuffer.notifyOriginHotSwap(state.channelId, candidate.originKey);
    return candidate;
  }

  return null;
}

async function resolveMediaPlaylistAndSegments(
  playlistUrl: string,
  referer: string,
  depth = 0
): Promise<{
  mediaPlaylistUrl: string;
  mediaPlaylistText: string;
  segments: Array<{ url: string; durationSec: number }>;
} | null> {
  if (!playlistUrl || depth > 2) return null;
  await assertSafeProxyUrl(playlistUrl);
  const resp = await streamingFetch(playlistUrl, {
    headers: {
      'User-Agent': getPreferredUpstreamUa(playlistUrl) || CHROME_UA,
      Referer: referer,
      Accept: '*/*',
    },
    timeoutMs: 2_200,
  }).catch(() => null);

  if (!resp || !resp.ok) {
    void resp?.body?.cancel?.().catch(() => {});
    return null;
  }

  const text = await resp.text().catch(() => '');
  const finalUrl = resp.url || playlistUrl;
  if (!text || !text.includes('#EXTM3U') || /nosignal/i.test(text)) {
    return null;
  }

  setWarmRawManifest(playlistUrl, { text, baseUrl: finalUrl, referer });

  if (text.includes('#EXT-X-STREAM-INF')) {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    if (lines.length === 0) return null;
    const subUrl = new URL(lines[0], finalUrl).href;
    return resolveMediaPlaylistAndSegments(subUrl, referer, depth + 1);
  }

  const rawLines = text.split(/\r?\n/);
  const parsedSegments: Array<{ url: string; durationSec: number }> = [];
  let pendingDuration = 2.0;

  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF:')) {
      const m = line.match(/^#EXTINF:([0-9.]+)/);
      if (m) {
        const d = Number(m[1]);
        if (Number.isFinite(d) && d > 0.2 && d <= 20) pendingDuration = d;
      }
      continue;
    }
    if (line.startsWith('#')) continue;
    try {
      const absUrl = new URL(line, finalUrl).href;
      parsedSegments.push({ url: absUrl, durationSec: pendingDuration });
      pendingDuration = 2.0;
    } catch {
      // skip invalid line
    }
  }

  if (parsedSegments.length === 0) return null;
  return {
    mediaPlaylistUrl: finalUrl,
    mediaPlaylistText: text,
    segments: parsedSegments,
  };
}

/**
 * Fetches latest segments from an upstream HLS playlist (single-flight per channelId),
 * runs IDR-Gate + PTS rebaser into ChannelRingBuffer, and prefetches n+1.
 */
export async function warmChannelIntoRingBuffer(input: {
  channelId: string;
  playlistUrl: string;
  referer?: string;
  originKey?: string;
  canonicalSlug?: string;
  maxSegmentsToIngest?: number;
}): Promise<boolean> {
  const key = normalizeSupervisorId(input.channelId);
  if (!key || !input.playlistUrl) return false;

  const existingFlight = inFlightChannelWarm.get(key);
  if (existingFlight) return existingFlight;

  const task = (async (): Promise<boolean> => {
    try {
      const referer = input.referer || 'https://www.google.com/';
      const originKey = input.originKey || getGranularOriginCircuitKey(input.playlistUrl);

      if (!providerCircuitRegistry.canAttempt(originKey)) {
        return false;
      }

      const resolved = await resolveMediaPlaylistAndSegments(input.playlistUrl, referer);
      if (!resolved) {
        providerCircuitRegistry.recordFailure(originKey, 'manifest_unavailable');
        return false;
      }

      // Take the last 2 segments for fast warm window + prefetch predicted n+1
      const count = Math.max(1, Math.min(3, input.maxSegmentsToIngest ?? 2));
      const targetSegs = resolved.segments.slice(-count);
      let pushedAny = false;

      for (const segMeta of targetSegs) {
        const dedupeKey = `${key}::${segMeta.url}`;
        if (recentIngestedSegUrls.get(dedupeKey)) {
          pushedAny = true;
          continue;
        }
        const entry = await getOrFetchSharedSegment(segMeta.url, referer, 2_800);
        if (!entry || entry.buffer.length < 376) continue;

        setCachedLiveTsSegment(segMeta.url, entry.buffer, entry.contentType);
        const pushed = channelRingBuffer.pushSegment(key, entry.buffer, {
          originKey,
          canonicalSlug: input.canonicalSlug || key,
          durationSec: segMeta.durationSec,
          sourceUrlForFingerprint: segMeta.url,
        });
        if (pushed) {
          recentIngestedSegUrls.set(dedupeKey, true, 120_000);
          pushedAny = true;
        }
      }

      const lastSegUrl = targetSegs[targetSegs.length - 1]?.url;
      if (lastSegUrl) {
        const predictedNext = deriveNextPredictedSegmentUrl(lastSegUrl);
        if (predictedNext) {
          void prefetchSegmentToWarmCache(predictedNext, referer).catch(() => {});
        }
      }

      if (pushedAny) {
        providerCircuitRegistry.recordSuccess(originKey);
        return true;
      }
      providerCircuitRegistry.recordFailure(originKey, 'empty_ts_segment');
      return false;
    } catch {
      return false;
    } finally {
      inFlightChannelWarm.delete(key);
    }
  })();

  inFlightChannelWarm.set(key, task);
  return task;
}
