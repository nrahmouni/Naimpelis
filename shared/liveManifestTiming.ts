/** Keep the browser deadline outside the server's provider resolution window. */
export const liveBudgetsMs = { probe: 3800, automatic: 6500, manual: 7500 } as const;
/** Extra client headroom for TLS, reverse-proxy, and mobile RTT over server resolution budgets. */
export const liveProviderClientHeadroomMs = 3500;

export function manifestTimeoutMs(url: string, live: boolean, dvb: boolean) {
  if (!live) return 6500;
  if (/\/api\/(?:providers\/live|belix\/stream|iptv\/live)\//i.test(url)) {
    const manual = /[?&]manual=1(?:&|$)/.test(url);
    return (manual ? liveBudgetsMs.manual : liveBudgetsMs.automatic) + liveProviderClientHeadroomMs;
  }
  return dvb ? 7500 : 4800;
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
