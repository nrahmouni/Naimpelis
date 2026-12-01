/**
 * @module server/services/liveFastResolver
 * @description Fast hedged parallel live stream resolver with residential DVB deprioritization,
 * short TTL winner caching, and Wave 1 -> Wave 2 failover racing.
 */
import { channelHealthMonitor } from './channelHealthMonitor.ts';
import { probeProviderStreamAlive } from './providers/xtreamMultiProviderService.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { assertSafeProxyUrl } from '../utils/ssrfGuard.ts';

export interface FastLiveTrackCandidate {
  id: string;
  label: string;
  lang: string;
  quality?: string;
  providerId?: string;
  providerName?: string;
  sourceUrl: string;
  referer?: string;
  resolverType?: string;
  resolvedStreamUrl?: string;
  health?: {
    status?: string;
    latencyMs?: number;
  };
}

export interface FastLiveProbeOutcome {
  ok: boolean;
  streamUrl?: string;
  mode?: 'hls' | 'direct' | 'embed';
  latencyMs?: number;
}

export interface FastLiveResolveOptions {
  channelId?: string;
  titleHint?: string;
  broadcasters?: string[];
  competition?: string;
  preferLang?: string;
  preferQualityFirst?: boolean;
  publicOrigin?: string;
  timeoutMs?: number;
  hedgeDelayMs?: number;
  hedgeSecondaryDelayMs?: number;
  probeImpl?: (
    track: FastLiveTrackCandidate,
    signal: AbortSignal
  ) => Promise<FastLiveProbeOutcome>;
}

export interface FastLiveResolveResult {
  ok: boolean;
  streamUrl: string;
  backupStreamUrl?: string;
  mode: 'hls' | 'direct' | 'embed';
  winningIndex: number;
  winningTrack: FastLiveTrackCandidate | null;
  extraTracks?: FastLiveTrackCandidate[];
  latencyMs: number;
  fromCache?: boolean;
  checkedCount: number;
}

export interface OrderedFastCandidate {
  track: FastLiveTrackCandidate;
  index: number;
  score: number;
}

const fastResolveCache = new Map<
  string,
  { result: FastLiveResolveResult; expiresAt: number }
>();
const FAST_CACHE_TTL_MS = 20_000;

function unwrapUrl(raw: string): string {
  const clean = String(raw || '').trim();
  if (clean.startsWith('/api/hls-proxy') || clean.startsWith('/api/dvb-live')) {
    try {
      const inner = new URL(clean, 'http://localhost').searchParams.get('url');
      if (inner) return inner.trim();
    } catch {
      return clean;
    }
  }
  return clean;
}

export function isResidentialDvbCandidate(track: Pick<FastLiveTrackCandidate, 'sourceUrl' | 'resolvedStreamUrl'>): boolean {
  const combined = `${track.sourceUrl || ''} ${track.resolvedStreamUrl || ''} ${unwrapUrl(track.sourceUrl || '')}`.toLowerCase();
  return combined.includes('90.163.85.113:8093') || combined.includes('/api/dvb-live');
}

export function orderCandidatesForFastResolve(
  candidates: readonly FastLiveTrackCandidate[]
): OrderedFastCandidate[] {
  const scored: OrderedFastCandidate[] = candidates.map((track, index) => {
    const rawUrl = track.resolvedStreamUrl || track.sourceUrl;
    const unwrapped = unwrapUrl(rawUrl).toLowerCase();
    const healthInfo = channelHealthMonitor.getTrackHealth(rawUrl);

    let score = 0;
    if (isResidentialDvbCandidate(track)) {
      score -= 10_000;
    } else if (unwrapped.startsWith('https://')) {
      score += 450;
    }

    if (
      rawUrl.startsWith('/api/providers/live/') ||
      rawUrl.startsWith('/api/stream') ||
      rawUrl.startsWith('/api/belix/stream') ||
      /\.m3u8(?:\?|$)/i.test(unwrapped)
    ) {
      score += 320;
    }

    if (String(track.resolverType || '').toLowerCase() === 'web_embed') {
      score -= 600;
    }

    const q = `${track.quality || ''} ${track.label || ''}`.toUpperCase();
    if (q.includes('1080') || q.includes('FHD')) score += 60;
    else if (q.includes('720') || q.includes('HD')) score += 40;

    if (healthInfo) {
      if (healthInfo.status === 'down') score -= 4_000;
      else if (healthInfo.status === 'degraded') score -= 600;
      else if (healthInfo.status === 'up') score += 300;
      if (typeof healthInfo.latencyMs === 'number' && healthInfo.latencyMs > 0) {
        score -= Math.min(300, Math.floor(healthInfo.latencyMs / 20));
      }
    } else if (track.health?.status === 'down') {
      score -= 4_000;
    } else if (track.health?.status === 'up') {
      score += 180;
    }

    return { track, index, score };
  });

  return scored.sort((a, b) => b.score - a.score || a.index - b.index);
}

async function defaultProbeCandidate(
  track: FastLiveTrackCandidate,
  signal: AbortSignal
): Promise<FastLiveProbeOutcome> {
  const startedAt = Date.now();
  const targetUrl = String(track.resolvedStreamUrl || track.sourceUrl || '').trim();
  if (!targetUrl) {
    return { ok: false, latencyMs: 0 };
  }

  if (String(track.resolverType || '').toLowerCase() === 'web_embed') {
    return {
      ok: true,
      streamUrl: targetUrl,
      mode: 'embed',
      latencyMs: 10,
    };
  }

  if (/^\/api\/providers\/(?:live|vod|series-stream)\//i.test(targetUrl)) {
    const alive = await probeProviderStreamAlive(targetUrl).catch(() => false);
    const latencyMs = Date.now() - startedAt;
    if (alive) {
      channelHealthMonitor.recordPlaybackFeedback(targetUrl, {
        startupMs: latencyMs,
        rebufferCount: 0,
      });
      return { ok: true, streamUrl: targetUrl, mode: 'hls', latencyMs };
    }
    channelHealthMonitor.recordPlaybackFeedback(targetUrl, {
      startupMs: latencyMs,
      failed: true,
    });
    return { ok: false, latencyMs };
  }

  const probeUrl = unwrapUrl(targetUrl);
  if (probeUrl.startsWith('/api/')) {
    return {
      ok: true,
      streamUrl: targetUrl,
      mode: 'hls',
      latencyMs: 12,
    };
  }

  try {
    await assertSafeProxyUrl(probeUrl);
    const headers: Record<string, string> = {
      Accept: 'application/vnd.apple.mpegurl, application/x-mpegurl, */*',
    };
    if (track.referer) {
      headers.Referer = track.referer;
    }
    const resp = await streamingFetch(probeUrl, {
      method: 'GET',
      headers,
      signal,
      timeoutMs: 2800,
    });
    const latencyMs = Date.now() - startedAt;
    if (!resp.ok) {
      void resp.body?.cancel().catch(() => undefined);
      return { ok: false, latencyMs };
    }
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) {
      void resp.body?.cancel().catch(() => undefined);
      return { ok: false, latencyMs };
    }
    const text = await resp.text().catch(() => '');
    const isHlsManifest = text.includes('#EXTM3U') || /\.m3u8(?:\?|$)/i.test(probeUrl);
    const mode: 'hls' | 'direct' = isHlsManifest ? 'hls' : 'direct';
    if (!isHlsManifest && !ct.startsWith('video/') && !ct.includes('mpegurl')) {
      return { ok: false, latencyMs };
    }
    return {
      ok: true,
      streamUrl: targetUrl,
      mode,
      latencyMs,
    };
  } catch {
    return { ok: false, latencyMs: Date.now() - startedAt };
  }
}

export async function raceFastLiveTracks(
  candidates: readonly FastLiveTrackCandidate[],
  opts: FastLiveResolveOptions = {}
): Promise<FastLiveResolveResult> {
  const startedAt = Date.now();
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return {
      ok: false,
      streamUrl: '',
      mode: 'hls',
      winningIndex: 0,
      winningTrack: null,
      extraTracks: [],
      latencyMs: 0,
      fromCache: false,
      checkedCount: 0,
    };
  }

  const useCustomProbe = typeof opts.probeImpl === 'function';
  const cacheKey = opts.channelId ? `${opts.channelId}:${opts.preferLang || 'ES'}` : '';
  if (!useCustomProbe && cacheKey) {
    const hit = fastResolveCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return { ...hit.result, fromCache: true };
    }
  }

  const ordered = orderCandidatesForFastResolve(candidates);
  const pool = ordered.slice(0, 6);
  const probe = opts.probeImpl ?? defaultProbeCandidate;
  const timeoutMs = Math.max(250, opts.timeoutMs ?? 3600);
  const hedgeDelayMs = Math.max(20, opts.hedgeDelayMs ?? 180);
  const hedgeSecondaryDelayMs = Math.max(hedgeDelayMs + 20, opts.hedgeSecondaryDelayMs ?? 420);

  const wave1 = pool.slice(0, 1);
  const wave2 = pool.slice(1, 3);
  const wave3 = pool.slice(3, 6);

  return new Promise<FastLiveResolveResult>((resolve) => {
    let settled = false;
    let checkedCount = 0;
    let pendingCount = 0;
    let wave2Started = wave2.length === 0;
    let wave3Started = wave3.length === 0;
    const controllers: AbortController[] = [];
    const timers: Array<ReturnType<typeof setTimeout>> = [];

    const cleanup = () => {
      for (const t of timers) clearTimeout(t);
      for (const c of controllers) {
        try {
          c.abort();
        } catch {
          // ignore
        }
      }
    };

    const finish = (outcome: FastLiveResolveResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (!useCustomProbe && cacheKey && outcome.ok) {
        fastResolveCache.set(cacheKey, {
          result: outcome,
          expiresAt: Date.now() + FAST_CACHE_TTL_MS,
        });
      }
      resolve(outcome);
    };

    const launchEntry = (entry: OrderedFastCandidate) => {
      if (settled) return;
      const ctrl = new AbortController();
      controllers.push(ctrl);
      pendingCount += 1;

      void probe(entry.track, ctrl.signal)
        .then((res) => {
          checkedCount += 1;
          if (settled) return;
          if (res.ok) {
            const finalUrl = res.streamUrl || entry.track.resolvedStreamUrl || entry.track.sourceUrl;
            const backup = ordered.find((o) => o.index !== entry.index);
            const backupUrl = backup
              ? backup.track.resolvedStreamUrl || backup.track.sourceUrl
              : '';
            finish({
              ok: true,
              streamUrl: finalUrl,
              backupStreamUrl: backupUrl,
              mode: res.mode ?? 'hls',
              winningIndex: entry.index,
              winningTrack: {
                ...entry.track,
                resolvedStreamUrl: finalUrl,
              },
              extraTracks: [],
              latencyMs: res.latencyMs ?? Date.now() - startedAt,
              fromCache: false,
              checkedCount,
            });
            return;
          }
        })
        .catch(() => {
          checkedCount += 1;
        })
        .finally(() => {
          pendingCount -= 1;
          if (settled || pendingCount > 0) return;
          if (!wave2Started) {
            startWave2();
          } else if (!wave3Started) {
            startWave3();
          } else {
            const fallback = ordered[0];
            finish({
              ok: false,
              streamUrl: fallback?.track.resolvedStreamUrl || fallback?.track.sourceUrl || '',
              backupStreamUrl:
                ordered[1]?.track.resolvedStreamUrl || ordered[1]?.track.sourceUrl || '',
              mode: 'hls',
              winningIndex: fallback?.index ?? 0,
              winningTrack: fallback?.track ?? null,
              extraTracks: [],
              latencyMs: Date.now() - startedAt,
              fromCache: false,
              checkedCount,
            });
          }
        });
    };

    const startWave2 = () => {
      if (settled || wave2Started) return;
      wave2Started = true;
      for (const item of wave2) launchEntry(item);
    };

    const startWave3 = () => {
      if (settled || wave3Started) return;
      wave3Started = true;
      for (const item of wave3) launchEntry(item);
    };

    for (const item of wave1) launchEntry(item);
    if (!wave2Started) timers.push(setTimeout(startWave2, hedgeDelayMs));
    if (!wave3Started) timers.push(setTimeout(startWave3, hedgeSecondaryDelayMs));

    timers.push(
      setTimeout(() => {
        const fallback = ordered[0];
        finish({
          ok: false,
          streamUrl: fallback?.track.resolvedStreamUrl || fallback?.track.sourceUrl || '',
          backupStreamUrl:
            ordered[1]?.track.resolvedStreamUrl || ordered[1]?.track.sourceUrl || '',
          mode: 'hls',
          winningIndex: fallback?.index ?? 0,
          winningTrack: fallback?.track ?? null,
          extraTracks: [],
          latencyMs: Date.now() - startedAt,
          fromCache: false,
          checkedCount,
        });
      }, timeoutMs)
    );
  });
}
