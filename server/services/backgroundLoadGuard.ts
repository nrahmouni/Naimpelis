/**
 * @module server/services/backgroundLoadGuard
 * @description Isolates media playback & API responsiveness from heavy background sync/scraping jobs.
 * - Supports `RIFFAN_WORKER_MODE=api|worker|all` (default `all`) so Dokploy can split API and Worker containers cleanly.
 * - Dynamically yields background sweeps whenever Node event-loop p95 > 90ms so `/api/health` and HLS proxy stay <30ms.
 */
import { runtimeMetrics } from './runtimeMetricsCollector.ts';
import { videoTranscodeGuard } from './videoTranscodeGuard.ts';

export type WorkerPlaneMode = 'api' | 'worker' | 'all';

const BG_YIELD_RSS_BYTES =
  Math.max(512, Number(process.env.BG_LOAD_GUARD_RSS_MB) || 1900) * 1024 * 1024;

export function getWorkerPlaneMode(): WorkerPlaneMode {
  const raw = String(process.env.RIFFAN_WORKER_MODE || 'all').trim().toLowerCase();
  if (raw === 'api' || raw === 'worker') return raw;
  return 'all';
}

export function shouldRunBackgroundWorkerTasks(): boolean {
  return getWorkerPlaneMode() !== 'api';
}

export function isServerUnderMediaLoad(
  maxP95Ms = 90,
  rssCapBytes = BG_YIELD_RSS_BYTES
): boolean {
  const snap = runtimeMetrics.getSnapshot();
  if (snap.eventLoop.p95Ms > maxP95Ms) return true;
  if (videoTranscodeGuard.getActiveCount() >= 2) return true;
  if (process.memoryUsage().rss > rssCapBytes) return true;
  return false;
}

export async function yieldIfServerBusy(maxWaitMs = 2_500): Promise<boolean> {
  if (!isServerUnderMediaLoad()) return false;
  const started = Date.now();
  while (isServerUnderMediaLoad() && Date.now() - started < maxWaitMs) {
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return isServerUnderMediaLoad();
}
