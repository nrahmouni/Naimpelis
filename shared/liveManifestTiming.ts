/** Keep the browser deadline outside the server's provider resolution window. */
export const liveBudgetsMs = { probe: 4500, automatic: 10500, manual: 11500 } as const;
/** Extra client headroom for TLS, reverse-proxy, and mobile RTT over server resolution budgets. */
export const liveProviderClientHeadroomMs = 3500;
/** Upper safety margin above server budget before hard-aborting an in-flight manifest resolve. */
export const liveServerHardDeadlineGraceMs = 450;

const SERVER_RESOLVED_LIVE_RE = /\/api\/(?:providers\/live|belix\/stream|iptv\/live)\//i;
const PROXIED_LIVE_MANIFEST_RE = /\/api\/(?:hls-proxy|turbostream\/media)\b/i;

export function isServerResolvedLiveUrl(url: string): boolean {
  return SERVER_RESOLVED_LIVE_RE.test(url);
}

/**
 * Clamp a sub-attempt timeout strictly to the remaining deadline budget.
 * Returns 0 when remaining time is below `minUsableMs` so callers stop immediately
 * instead of inflating past the request deadline.
 */
export function remainingManifestBudgetMs(
  deadlineMs: number,
  now = Date.now(),
  minUsableMs = 1_000,
  capMs?: number
): number {
  const remaining = deadlineMs - now;
  if (!Number.isFinite(remaining) || remaining < minUsableMs) return 0;
  return typeof capMs === 'number' && capMs > 0 ? Math.min(capMs, remaining) : remaining;
}

export function manifestTimeoutMs(url: string, live: boolean, dvb: boolean) {
  if (!live) return 6500;
  if (SERVER_RESOLVED_LIVE_RE.test(url)) {
    const manual = /[?&]manual=1(?:&|$)/.test(url);
    return (manual ? liveBudgetsMs.manual : liveBudgetsMs.automatic) + liveProviderClientHeadroomMs;
  }
  if (dvb || PROXIED_LIVE_MANIFEST_RE.test(url)) return 7500;
  return 4800;
}

/**
 * Server-resolved live endpoints already hedge accounts and mirrors inside their budget.
 * When alternative backup tracks exist, retrying a timed-out/424 manifest doubles wait time
 * to 13-20s before failover; fail over immediately instead while keeping retries for lone sources.
 */
export function liveManifestMaxRetries(url: string, live: boolean, hasBackupSignals: boolean): number {
  if (!live) return 2;
  if (hasBackupSignals && SERVER_RESOLVED_LIVE_RE.test(url)) return 0;
  return 1;
}

/**
 * Safety-net deadline for pre-manifest startup abort so it never preempts
 * hls.js's own manifestLoadPolicy timeout and configured retry attempts.
 */
export function manifestStartupWatchdogMs(
  manifestMs: number,
  maxNumRetry: number,
  retryDelayMs: number,
  live: boolean
) {
  const attempts = Math.max(1, maxNumRetry + 1);
  const retrySpan = Math.max(0, attempts - 1) * Math.max(0, retryDelayMs);
  return manifestMs * attempts + retrySpan + (live ? 1000 : 1200);
}
