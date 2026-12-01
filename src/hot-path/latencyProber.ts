import type {
  ChannelHealthStatus,
  ChannelTelemetrySnapshot,
  StreamProtocol,
  StreamSource,
} from '../core';
import { clientCircuitBreaker } from './circuitBreaker';
import { classifyChannelHealthStatus, ewmaStreamScorer } from './ewmaScorer';

const DIRECT_CORS_ALLOWLIST_HOSTS = [
  'rtvelivestream.rtve.es',
  'ztnr.rtve.es',
  'atresplayer.com',
  '3catdirectes.cat',
  'ccma.cat',
  'directes.ccma.cat',
  'eitb.eus',
  'commondatastorage.googleapis.com',
];

export function detectStreamProtocol(url: string): StreamProtocol {
  const clean = String(url || '').trim().toLowerCase();
  if (!clean) return 'hls_live';
  if (clean.includes('/embed') || clean.includes('iframe')) return 'embed';
  if (/\.(?:mp4|webm|m4v|mov)(?:\?|$)/i.test(clean)) return 'direct_mp4';
  if (clean.startsWith('/api/providers/vod/') || clean.startsWith('/api/xtream/vod/')) {
    return 'direct_mp4';
  }
  if (clean.includes('vod')) return 'hls_vod';
  return 'iptv_direct';
}

export function toBrowserPlayableUrl(rawUrl: string, referer?: string): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  if (clean.startsWith('/') || clean.startsWith('blob:') || clean.startsWith('data:')) {
    return clean;
  }

  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    const isDirectCorsAllowed =
      parsed.protocol === 'https:' &&
      DIRECT_CORS_ALLOWLIST_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));

    if (isDirectCorsAllowed && !referer) {
      return clean;
    }

    const params = new URLSearchParams();
    params.set('url', clean);
    if (referer) {
      params.set('referer', referer);
    }
    return `/api/hls-proxy?${params.toString()}`;
  } catch {
    return clean;
  }
}

export interface MirrorProbeResult {
  readonly ok: boolean;
  readonly index: number;
  readonly sourceId: string;
  readonly playableUrl: string;
  readonly latencyMs: number;
  readonly score: number;
}

function combineSignals(parent: AbortSignal | undefined, timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException('Probe timeout', 'TimeoutError'));
  }, timeoutMs);

  const onParentAbort = () => {
    controller.abort(parent?.reason);
  };
  if (parent) {
    if (parent.aborted) {
      onParentAbort();
    } else {
      parent.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      parent?.removeEventListener('abort', onParentAbort);
    },
  };
}

async function probeSinglePlayableUrl(
  playableUrl: string,
  timeoutMs: number,
  parentSignal: AbortSignal | undefined,
  fetchImpl: typeof fetch
): Promise<{ ok: boolean; latencyMs: number; parseMs: number }> {
  const startedAt = Date.now();
  const { signal, cleanup } = combineSignals(parentSignal, timeoutMs);

  try {
    const resp = await fetchImpl(playableUrl, {
      method: 'GET',
      signal,
    });
    const ttfbMs = Date.now() - startedAt;
    if (!resp.ok) {
      void resp.body?.cancel().catch(() => undefined);
      return { ok: false, latencyMs: ttfbMs, parseMs: 0 };
    }

    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('application/json')) {
      void resp.body?.cancel().catch(() => undefined);
      return { ok: false, latencyMs: ttfbMs, parseMs: 0 };
    }

    const parseStarted = Date.now();
    const isMediaStream =
      ct.startsWith('video/') ||
      ct.includes('mp4') ||
      /\.(?:mp4|webm|m4v)(?:\?|$)/i.test(playableUrl);

    if (isMediaStream) {
      void resp.body?.cancel().catch(() => undefined);
      return { ok: true, latencyMs: ttfbMs, parseMs: 5 };
    }

    const bodyText = await resp.text().catch(() => '');
    const parseMs = Date.now() - parseStarted;
    const validPlaylist = bodyText.includes('#EXTM3U');
    return {
      ok: validPlaylist,
      latencyMs: ttfbMs,
      parseMs,
    };
  } catch {
    return { ok: false, latencyMs: Date.now() - startedAt, parseMs: 0 };
  } finally {
    cleanup();
  }
}

export async function probeServerMirrorsParallel(
  sources: readonly StreamSource[],
  opts?: {
    timeoutMs?: number;
    parentSignal?: AbortSignal;
    fetchImpl?: typeof fetch;
  }
): Promise<MirrorProbeResult[]> {
  if (!Array.isArray(sources) || sources.length === 0) return [];
  const timeoutMs = Math.max(200, opts?.timeoutMs ?? 1500);
  const fetchImpl = opts?.fetchImpl ?? fetch;

  const jobs = sources.map(async (src, index): Promise<MirrorProbeResult> => {
    const raw = src.resolvedStreamUrl || src.sourceUrl;
    const playableUrl = toBrowserPlayableUrl(raw, src.referer);
    if (!clientCircuitBreaker.canAttempt(playableUrl)) {
      return {
        ok: false,
        index,
        sourceId: src.id,
        playableUrl,
        latencyMs: 9999,
        score: 0,
      };
    }

    const res = await probeSinglePlayableUrl(
      playableUrl,
      timeoutMs,
      opts?.parentSignal,
      fetchImpl
    );

    if (res.ok) {
      clientCircuitBreaker.recordSuccess(playableUrl);
      ewmaStreamScorer.recordProbe(playableUrl, {
        ttfbMs: res.latencyMs,
        manifestParseMs: res.parseMs,
        ok: true,
      });
    } else {
      clientCircuitBreaker.recordFailure(playableUrl, 'probe_failed');
      ewmaStreamScorer.recordProbe(playableUrl, {
        ttfbMs: res.latencyMs,
        ok: false,
      });
    }

    const score = ewmaStreamScorer.getScore(
      playableUrl,
      clientCircuitBreaker.getStatus(playableUrl)
    );

    return {
      ok: res.ok,
      index,
      sourceId: src.id,
      playableUrl,
      latencyMs: res.latencyMs,
      score,
    };
  });

  const results = await Promise.all(jobs);
  return results.sort((a, b) => {
    if (a.ok !== b.ok) return a.ok ? -1 : 1;
    if (a.score !== b.score) return b.score - a.score;
    return a.latencyMs - b.latencyMs;
  });
}

export function selectNextHealthySourceIndex(
  sources: readonly StreamSource[],
  currentIndex: number,
  failedIndices: ReadonlySet<number>
): number | null {
  let bestIdx: number | null = null;
  let bestScore = -1;

  for (let i = 0; i < sources.length; i += 1) {
    if (i === currentIndex || failedIndices.has(i)) continue;
    const src = sources[i];
    const playableUrl = toBrowserPlayableUrl(src.resolvedStreamUrl || src.sourceUrl, src.referer);
    const circuit = clientCircuitBreaker.getStatus(playableUrl);
    if (circuit === 'OPEN' || !clientCircuitBreaker.canAttempt(playableUrl)) continue;
    const score = ewmaStreamScorer.getScore(playableUrl, circuit);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx;
}

class ChannelStabilityProber {
  private telemetryByItemId: Record<string, ChannelTelemetrySnapshot> = {};
  private readonly listeners = new Set<() => void>();
  private readonly prewarmedLinks = new Set<string>();
  private activeBatchRunId = 0;

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): Readonly<Record<string, ChannelTelemetrySnapshot>> =>
    this.telemetryByItemId;

  public getStatus(itemId: string): ChannelTelemetrySnapshot | undefined {
    return this.telemetryByItemId[itemId];
  }

  private emit(): void {
    for (const l of this.listeners) {
      l();
    }
  }

  private recordSnapshot(itemId: string, snap: ChannelTelemetrySnapshot): void {
    this.telemetryByItemId = {
      ...this.telemetryByItemId,
      [itemId]: snap,
    };
    this.emit();
  }

  public scheduleBackgroundBatch(
    candidates: ReadonlyArray<{ itemId: string; sources: readonly StreamSource[] }>,
    opts?: { maxConcurrent?: number; timeoutMs?: number; fetchImpl?: typeof fetch }
  ): void {
    const runId = ++this.activeBatchRunId;
    const concurrency = Math.max(1, Math.min(6, opts?.maxConcurrent ?? 5));
    const timeoutMs = opts?.timeoutMs ?? 2200;
    const fetchImpl = opts?.fetchImpl ?? fetch;
    const queue = [...candidates];

    const worker = async () => {
      while (queue.length > 0 && runId === this.activeBatchRunId) {
        const next = queue.shift();
        if (!next) break;
        const primary = next.sources[0];
        if (!primary) {
          this.recordSnapshot(next.itemId, {
            itemId: next.itemId,
            status: 'OFFLINE',
            latencyMs: null,
            score: 0,
            checkedAtMs: Date.now(),
          });
          continue;
        }

        const playableUrl = toBrowserPlayableUrl(
          primary.resolvedStreamUrl || primary.sourceUrl,
          primary.referer
        );
        const probe = await probeSinglePlayableUrl(
          playableUrl,
          timeoutMs,
          undefined,
          fetchImpl
        );
        if (runId !== this.activeBatchRunId) return;

        if (probe.ok) {
          clientCircuitBreaker.recordSuccess(playableUrl);
        } else {
          clientCircuitBreaker.recordFailure(playableUrl, 'bg_probe_failed');
        }
        ewmaStreamScorer.recordProbe(playableUrl, {
          ttfbMs: probe.latencyMs,
          manifestParseMs: probe.parseMs,
          ok: probe.ok,
        });
        const circuit = clientCircuitBreaker.getStatus(playableUrl);
        const score = probe.ok ? ewmaStreamScorer.getScore(playableUrl, circuit) : 0;
        const status: ChannelHealthStatus = probe.ok
          ? classifyChannelHealthStatus(score, probe.latencyMs, circuit)
          : 'OFFLINE';

        this.recordSnapshot(next.itemId, {
          itemId: next.itemId,
          status,
          latencyMs: probe.ok ? probe.latencyMs : null,
          score,
          checkedAtMs: Date.now(),
        });
      }
    };

    const workerCount = Math.min(concurrency, queue.length);
    for (let i = 0; i < workerCount; i += 1) {
      void worker();
    }
  }

  public prewarmOnIntent(itemId: string, sources: readonly StreamSource[]): void {
    const primary = sources[0];
    if (!primary) return;
    const raw = primary.resolvedStreamUrl || primary.sourceUrl;
    const playable = toBrowserPlayableUrl(raw, primary.referer);

    if (typeof document !== 'undefined') {
      try {
        const origin = new URL(raw).origin;
        if (origin.startsWith('https://') && !this.prewarmedLinks.has(origin)) {
          this.prewarmedLinks.add(origin);
          const link = document.createElement('link');
          link.rel = 'preconnect';
          link.href = origin;
          document.head.appendChild(link);
        }
      } catch {
        // ignore relative or invalid URLs
      }
    }

    if (!this.prewarmedLinks.has(playable) && playable.startsWith('/api/hls-proxy')) {
      this.prewarmedLinks.add(playable);
      void probeSinglePlayableUrl(playable, 1500, undefined, fetch).then((probe) => {
        if (probe.ok) {
          const score = ewmaStreamScorer.getScore(
            playable,
            clientCircuitBreaker.getStatus(playable)
          );
          this.recordSnapshot(itemId, {
            itemId,
            status: 'STABLE',
            latencyMs: probe.latencyMs,
            score,
            checkedAtMs: Date.now(),
          });
        }
      });
    }
  }

  public resetForTests(): void {
    this.activeBatchRunId += 1;
    this.telemetryByItemId = {};
    this.prewarmedLinks.clear();
    clientCircuitBreaker.reset();
    ewmaStreamScorer.reset();
    this.emit();
  }
}

export const channelStabilityProber = new ChannelStabilityProber();
