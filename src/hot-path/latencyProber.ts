import type { StreamSource } from '../core';
import { hotMemoryStore } from './hotMemoryStore';

export interface LatencyProbeResult {
  readonly sourceId: string;
  readonly index: number;
  readonly ok: boolean;
  readonly latencyMs: number;
}

const DEFAULT_PROBE_TIMEOUT_MS = 2800;

/**
 * Probes multiple server/CDN mirrors in parallel with AbortController so failover
 * jumps immediately to the lowest-latency healthy source without UI stalls.
 */
export async function probeServerMirrorsParallel(
  sources: readonly StreamSource[],
  opts?: { timeoutMs?: number; parentSignal?: AbortSignal }
): Promise<LatencyProbeResult[]> {
  if (!sources || sources.length === 0) return [];
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;

  const jobs = sources.map(async (src, index): Promise<LatencyProbeResult> => {
    const candidate = src.resolvedStreamUrl || src.sourceUrl;
    if (!candidate) {
      return { sourceId: src.id, index, ok: false, latencyMs: 99_999 };
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const onParentAbort = () => ctrl.abort();
    opts?.parentSignal?.addEventListener('abort', onParentAbort, { once: true });

    const started = Date.now();
    try {
      const res = await fetch(candidate, {
        method: 'GET',
        headers: { Range: 'bytes=0-511' },
        signal: ctrl.signal,
      });
      const latencyMs = Math.max(1, Date.now() - started);
      try {
        await res.body?.cancel?.();
      } catch {
        // ignore cancel error
      }
      const ok = res.status >= 200 && res.status < 400;
      if (ok) {
        hotMemoryStore.pushTelemetry({
          kind: 'latency_probe',
          itemId: src.id,
          latencyMs,
          detail: `${src.protocol}:${latencyMs}ms`,
        });
      }
      return {
        sourceId: src.id,
        index,
        ok,
        latencyMs: ok ? latencyMs : 99_999,
      };
    } catch {
      return { sourceId: src.id, index, ok: false, latencyMs: 99_999 };
    } finally {
      clearTimeout(timer);
      opts?.parentSignal?.removeEventListener('abort', onParentAbort);
    }
  });

  const settled = await Promise.all(jobs);
  return settled.sort((a, b) => {
    if (a.ok !== b.ok) return a.ok ? -1 : 1;
    return a.latencyMs - b.latencyMs;
  });
}

export function selectNextHealthySourceIndex(
  sources: readonly StreamSource[],
  currentIndex: number,
  failedIndices: ReadonlySet<number>
): number | null {
  if (!sources || sources.length <= 1) return null;
  for (let offset = 1; offset < sources.length; offset++) {
    const candidate = (currentIndex + offset) % sources.length;
    if (!failedIndices.has(candidate) && sources[candidate]?.health !== 'down') {
      return candidate;
    }
  }
  return null;
}
