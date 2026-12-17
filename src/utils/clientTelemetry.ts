import { CLIENT_APP_VERSION, detectNativeApkContext } from './versionSync';

export type ClientPlatformKind =
  | 'web'
  | 'pwa'
  | 'android-mobile'
  | 'android-tv'
  | 'smart-tv'
  | 'music-app';

export type ClientVerticalKind =
  | 'cine'
  | 'futbol'
  | 'tv'
  | 'iptv'
  | 'music'
  | 'kids'
  | 'juegos'
  | 'admin';

let vitalsReported = false;

export function detectClientPlatformKind(): ClientPlatformKind {
  if (typeof window === 'undefined') return 'web';
  const nativeCtx = detectNativeApkContext();
  if (nativeCtx.isGoogleTvApk) return 'android-tv';
  if (nativeCtx.isMusicApk) return 'music-app';
  if (nativeCtx.isAndroidMobileApk) return 'android-mobile';

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/SMART-TV|SmartTV|Tizen|Web0S|WebOS|NetCast|BRAVIA|Viera|VIDAA/i.test(ua)) {
    return 'smart-tv';
  }
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean })?.standalone === true;
  if (standalone) return 'pwa';
  return 'web';
}

export function reportClientVitalsOnce(vertical: ClientVerticalKind = 'tv'): void {
  if (vitalsReported || typeof window === 'undefined') return;
  vitalsReported = true;

  let latestLcpMs: number | undefined;
  let cumulativeCls = 0;
  let hasClsSample = false;

  const observers: PerformanceObserver[] = [];
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      const lcpObs = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last && typeof last.startTime === 'number') {
          latestLcpMs = Math.max(0, Math.round(last.startTime));
        }
      });
      lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });
      observers.push(lcpObs);
    } catch {
      // LCP observer unsupported
    }
    try {
      const clsObs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Array<
          PerformanceEntry & { value?: number; hadRecentInput?: boolean }
        >) {
          if (!entry.hadRecentInput && typeof entry.value === 'number') {
            cumulativeCls += entry.value;
            hasClsSample = true;
          }
        }
      });
      clsObs.observe({ type: 'layout-shift', buffered: true });
      observers.push(clsObs);
    } catch {
      // CLS observer unsupported
    }
  }

  const sendBeacon = () => {
    try {
      for (const obs of observers) {
        try {
          obs.disconnect();
        } catch {
          // ignore
        }
      }
      const navEntry = performance.getEntriesByType('navigation')[0] as
        | PerformanceNavigationTiming
        | undefined;
      const paintEntries = performance.getEntriesByType('paint');
      const fcp = paintEntries.find((e) => e.name === 'first-contentful-paint');
      const conn = (navigator as unknown as {
        connection?: { effectiveType?: string; downlink?: number; rtt?: number };
      }).connection;
      const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
      const standalonePwa =
        window.matchMedia?.('(display-mode: standalone)').matches ||
        (navigator as unknown as { standalone?: boolean })?.standalone === true;

      const payload = {
        platform: detectClientPlatformKind(),
        vertical,
        ttfbMs: navEntry ? Math.max(0, Math.round(navEntry.responseStart - navEntry.requestStart)) : undefined,
        fcpMs: fcp ? Math.max(0, Math.round(fcp.startTime)) : undefined,
        lcpMs: latestLcpMs,
        cls: hasClsSample ? Number(cumulativeCls.toFixed(4)) : undefined,
        domInteractiveMs: navEntry ? Math.max(0, Math.round(navEntry.domInteractive)) : undefined,
        effectiveNetworkType: conn?.effectiveType,
        downlinkMbps: typeof conn?.downlink === 'number' ? conn.downlink : undefined,
        rttMs: typeof conn?.rtt === 'number' ? conn.rtt : undefined,
        swActive: Boolean(navigator.serviceWorker?.controller),
        standalonePwa: Boolean(standalonePwa),
        jsHeapMb: mem?.usedJSHeapSize ? Math.round(mem.usedJSHeapSize / (1024 * 1024)) : undefined,
        appVersion: CLIENT_APP_VERSION,
      };

      void fetch('/api/metrics/client-vitals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // non-fatal telemetry
    }
  };

  if (document.readyState === 'complete') {
    setTimeout(sendBeacon, 1500);
  } else {
    window.addEventListener('load', () => setTimeout(sendBeacon, 1500), { once: true });
  }
}

const MAX_CLIENT_ERROR_REPORTS = 6;
const TELEMETRY_RATE_WINDOW_MS = 60_000;
const TELEMETRY_MAX_IN_WINDOW = 10;
const ERROR_DEDUP_TTL_MS = 90_000;
const MAX_QUEUED_TELEMETRY_EVENTS = 15;
let errorReporterInstalled = false;
let onlineRetryListenerInstalled = false;
const recentTelemetryFingerprints = new Map<string, number>();
const pendingTelemetryQueue: Array<Record<string, unknown>> = [];
let windowStartedAt = 0;
let windowCount = 0;
let flushingPendingTelemetry = false;

export function buildClientErrorFingerprint(message: string, source = ''): string {
  return `${String(message || '').trim().slice(0, 120)}|${String(source || '').trim().slice(0, 80)}`;
}

export function shouldReportClientError(
  seenFingerprints: Set<string>,
  message: string,
  source = '',
  maxReports = MAX_CLIENT_ERROR_REPORTS
): boolean {
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) return false;
  if (/ResizeObserver loop|Script error\.?$/i.test(cleanMsg)) return false;
  if (seenFingerprints.size >= maxReports) return false;
  const fp = buildClientErrorFingerprint(cleanMsg, source);
  if (seenFingerprints.has(fp)) return false;
  seenFingerprints.add(fp);
  return true;
}

export function shouldReportClientErrorWithTtl(
  seenTimestamps: Map<string, number>,
  message: string,
  source = '',
  nowMs = Date.now(),
  ttlMs = ERROR_DEDUP_TTL_MS,
  maxActiveEntries = 32
): boolean {
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) return false;
  if (/ResizeObserver loop|Script error\.?$/i.test(cleanMsg)) return false;
  for (const [k, ts] of seenTimestamps.entries()) {
    if (nowMs - ts >= ttlMs) {
      seenTimestamps.delete(k);
    }
  }
  const fp = buildClientErrorFingerprint(cleanMsg, source);
  const prevAt = seenTimestamps.get(fp);
  if (prevAt !== undefined && nowMs - prevAt < ttlMs) return false;
  if (seenTimestamps.size >= maxActiveEntries) {
    const oldestKey = seenTimestamps.keys().next().value;
    if (oldestKey) seenTimestamps.delete(oldestKey);
  }
  seenTimestamps.set(fp, nowMs);
  return true;
}

function enqueuePendingTelemetry(payload: Record<string, unknown>): void {
  pendingTelemetryQueue.push(payload);
  while (pendingTelemetryQueue.length > MAX_QUEUED_TELEMETRY_EVENTS) {
    pendingTelemetryQueue.shift();
  }
}

export function getPendingTelemetryQueueSize(): number {
  return pendingTelemetryQueue.length;
}

export async function flushPendingTelemetryEvents(): Promise<number> {
  if (typeof window === 'undefined' || flushingPendingTelemetry || pendingTelemetryQueue.length === 0) {
    return 0;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 0;
  }
  flushingPendingTelemetry = true;
  let sentCount = 0;
  try {
    const batch = pendingTelemetryQueue.splice(0, MAX_QUEUED_TELEMETRY_EVENTS);
    for (let i = 0; i < batch.length; i += 1) {
      const item = batch[i];
      try {
        const res = await fetch('/api/metrics/client-errors', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
          keepalive: true,
        });
        if (!res.ok && res.status >= 500) {
          pendingTelemetryQueue.unshift(...batch.slice(i));
          while (pendingTelemetryQueue.length > MAX_QUEUED_TELEMETRY_EVENTS) {
            pendingTelemetryQueue.pop();
          }
          break;
        }
        sentCount += 1;
      } catch {
        pendingTelemetryQueue.unshift(...batch.slice(i));
        while (pendingTelemetryQueue.length > MAX_QUEUED_TELEMETRY_EVENTS) {
          pendingTelemetryQueue.pop();
        }
        break;
      }
    }
    return sentCount;
  } finally {
    flushingPendingTelemetry = false;
  }
}

function ensureOnlineTelemetryFlushListener(): void {
  if (onlineRetryListenerInstalled || typeof window === 'undefined') return;
  onlineRetryListenerInstalled = true;
  window.addEventListener('online', () => {
    void flushPendingTelemetryEvents();
  });
}

export function reportClientTelemetryEvent(input: {
  message: string;
  source?: string;
  stack?: string;
  component?: 'frontend' | 'stream';
  severity?: 'warn' | 'error';
  vertical?: ClientVerticalKind;
  durationMs?: number;
}): void {
  if (typeof window === 'undefined') return;
  ensureOnlineTelemetryFlushListener();
  const cleanMsg = String(input.message || '').trim();
  if (!cleanMsg || /ResizeObserver loop|Script error\.?$/i.test(cleanMsg)) return;

  const now = Date.now();
  if (now - windowStartedAt > TELEMETRY_RATE_WINDOW_MS) {
    windowStartedAt = now;
    windowCount = 0;
  }
  if (windowCount >= TELEMETRY_MAX_IN_WINDOW) return;

  const fp = buildClientErrorFingerprint(cleanMsg, input.source || input.component || '');
  const prevAt = recentTelemetryFingerprints.get(fp);
  if (prevAt && now - prevAt < 45_000) return;

  recentTelemetryFingerprints.set(fp, now);
  if (recentTelemetryFingerprints.size > 40) {
    const oldestKey = recentTelemetryFingerprints.keys().next().value;
    if (oldestKey) recentTelemetryFingerprints.delete(oldestKey);
  }
  windowCount += 1;

  const payload: Record<string, unknown> = {
    message: cleanMsg.slice(0, 380),
    source: input.source ? String(input.source).slice(0, 220) : undefined,
    stack: input.stack ? String(input.stack).slice(0, 1100) : undefined,
    platform: detectClientPlatformKind(),
    vertical: input.vertical || 'tv',
    component: input.component || 'frontend',
    severity: input.severity || 'error',
    durationMs: typeof input.durationMs === 'number' ? Math.max(0, Math.round(input.durationMs)) : undefined,
    appVersion: CLIENT_APP_VERSION,
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueuePendingTelemetry(payload);
    return;
  }

  void flushPendingTelemetryEvents();

  try {
    void fetch('/api/metrics/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    })
      .then((res) => {
        if (!res.ok && res.status >= 500) {
          enqueuePendingTelemetry(payload);
        }
      })
      .catch(() => {
        enqueuePendingTelemetry(payload);
      });
  } catch {
    enqueuePendingTelemetry(payload);
  }
}

export function installGlobalClientErrorReporter(): void {
  if (errorReporterInstalled || typeof window === 'undefined') return;
  errorReporterInstalled = true;
  ensureOnlineTelemetryFlushListener();
  const seenWithTtl = new Map<string, number>();

  const postError = (message: string, source?: string, stack?: string) => {
    if (!shouldReportClientErrorWithTtl(seenWithTtl, message, source)) return;
    reportClientTelemetryEvent({
      message,
      source,
      stack,
      component: 'frontend',
      severity: 'error',
    });
  };

  window.addEventListener('error', (event: ErrorEvent) => {
    const errObj = event.error as { stack?: string } | undefined;
    const src = event.filename ? `${event.filename}:${event.lineno || 0}` : undefined;
    postError(event.message || 'Unhandled window error', src, errObj?.stack);
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
        ? reason
        : 'Unhandled promise rejection';
    const stack = reason instanceof Error ? reason.stack : undefined;
    postError(msg, 'unhandledrejection', stack);
  });
}
