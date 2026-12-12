export interface ClientTelemetryPayload {
  event: string;
  category?: string;
  data?: Record<string, unknown>;
  ts?: number;
}

let vitalsReported = false;

export function reportClientTelemetryEvent(
  _eventOrPayload: string | ClientTelemetryPayload,
  _extra?: Record<string, unknown>
): void {
  // No-op in client bundle when telemetry collector endpoint is not mounted.
}

export function reportClientVitalsOnce(): void {
  if (vitalsReported || typeof window === 'undefined' || typeof performance === 'undefined') return;
  vitalsReported = true;
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (!nav) return;
    reportClientTelemetryEvent('client_vitals', {
      domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd - nav.startTime),
      loadEventMs: Math.round(nav.loadEventEnd - nav.startTime),
      ttfbMs: Math.round(nav.responseStart - nav.requestStart),
    });
  } catch {
    // ignore
  }
}
