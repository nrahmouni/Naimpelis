/**
 * Lightweight RUM metrics collector (LCP / CLS / INP).
 *
 * - Zero dependencies: uses native PerformanceObserver + Event Timing API.
 * - Max 3 reports per browser session (guarded by sessionStorage so a page
 *   reload does not bypass the cap).
 * - Delivery via navigator.sendBeacon (preferred) or fetch keepalive fallback.
 * - Fire-and-forget: never throws, never blocks rendering.
 */

const RUM_ENDPOINT = '/api/rum';
const RUM_SESSION_KEY = 'riffan_rum_reports';
const MAX_REPORTS_PER_SESSION = 3;

interface RumPayload {
  lcp: number;
  cls: number;
  inp: number;
  ua?: string;
}

let lcpMs = 0;
let clsScore = 0;
let inpMs = 0;
let reported = false;
const observers: PerformanceObserver[] = [];

function readReportCount(): number {
  try {
    return parseInt(sessionStorage.getItem(RUM_SESSION_KEY) || '0', 10) || 0;
  } catch {
    // storage unavailable (private mode / Smart TV browsers)
    return 0;
  }
}

function incrementReportCount(): void {
  try {
    sessionStorage.setItem(RUM_SESSION_KEY, String(readReportCount() + 1));
  } catch {
    // best effort only
  }
}

function canReport(): boolean {
  return readReportCount() < MAX_REPORTS_PER_SESSION;
}

function observeLcp(): void {
  if (typeof PerformanceObserver === 'undefined') return;
  try {
    const obs = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last && typeof last.startTime === 'number') {
        lcpMs = Math.max(lcpMs, Math.round(last.startTime));
      }
    });
    obs.observe({ type: 'largest-contentful-paint', buffered: true });
    observers.push(obs);
  } catch {
    // LCP observer unsupported
  }
}

function observeCls(): void {
  if (typeof PerformanceObserver === 'undefined') return;
  try {
    const obs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<
        PerformanceEntry & { value?: number; hadRecentInput?: boolean }
      >) {
        if (!entry.hadRecentInput && typeof entry.value === 'number') {
          clsScore += entry.value;
        }
      }
    });
    obs.observe({ type: 'layout-shift', buffered: true });
    observers.push(obs);
  } catch {
    // CLS observer unsupported
  }
}

function observeInp(): void {
  if (typeof PerformanceObserver === 'undefined') return;
  try {
    const obs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<
        PerformanceEntry & { duration?: number; processingStart?: number }
      >) {
        const delay =
          typeof entry.processingStart === 'number'
            ? entry.processingStart - entry.startTime
            : 0;
        const total = (entry.duration || 0) + delay;
        if (total > inpMs) {
          inpMs = Math.round(total);
        }
      }
    });
    // Event Timing API when available (durationThreshold cast: not yet in DOM lib);
    // fallback to long-animation-frame as interaction-duration proxy.
    try {
      obs.observe({
        type: 'event',
        buffered: true,
      } as PerformanceObserverInit & { durationThreshold?: number });
    } catch {
      obs.observe({
        type: 'long-animation-frame',
        buffered: true,
      } as PerformanceObserverInit);
    }
    observers.push(obs);
  } catch {
    // INP observer unsupported
  }
}

function sendBeacon(payload: RumPayload): void {
  const body = JSON.stringify(payload);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon(RUM_ENDPOINT, blob)) return;
    }
  } catch {
    // fall through to fetch keepalive
  }
  try {
    void fetch(RUM_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // non-fatal telemetry
  }
}

function flush(): void {
  if (reported || typeof window === 'undefined') return;
  if (!canReport()) return;
  // Do not send before the page is being left or has stabilized; on hidden
  // (visibilitychange) we always flush to capture final INP.
  if (document.visibilityState !== 'hidden' && lcpMs === 0) return;

  reported = true;
  incrementReportCount();
  for (const obs of observers) {
    try {
      obs.disconnect();
    } catch {
      // ignore
    }
  }

  const payload: RumPayload = {
    lcp: Math.max(0, lcpMs),
    cls: Number(Math.max(0, clsScore).toFixed(4)),
    inp: Math.max(0, inpMs),
    ua: navigator.userAgent ? navigator.userAgent.slice(0, 300) : undefined,
  };
  sendBeacon(payload);
}

/**
 * Starts RUM collection. Call once at app boot; safe to call multiple times.
 */
export function startRumCollection(): void {
  if (typeof window === 'undefined' || reported) return;
  if (!canReport()) return;

  observeLcp();
  observeCls();
  observeInp();

  // INP finalizes when the page is hidden; LCP/CLS are complete by then too.
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'hidden') flush();
    },
    { capture: true }
  );

  // Final send when leaving the page or navigating away.
  window.addEventListener('pagehide', () => flush(), { once: true });
  // Fallback: if the tab stays open, send after a stabilization window.
  setTimeout(() => flush(), 30_000);
}

/** Alias used by main.tsx boot — same as startRumCollection(). */
export function initRum(): void {
  startRumCollection();
}