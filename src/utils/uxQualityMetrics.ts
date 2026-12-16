/**
 * @module uxQualityMetrics
 * @description Local lightweight product telemetry for RiffanTV quality gates (T-56):
 * playback errors, section load durations, and section bounce/abandon events.
 * Stored locally in localStorage and surfaced inside technical diagnostics.
 */

const STORAGE_KEY = 'rtv_ux_quality_metrics_v1';
const MAX_EVENTS = 60;

export interface UxMetricEvent {
  ts: number;
  kind: 'playback_error' | 'section_load' | 'section_abandon' | 'startup_ttff' | 'startup_presented_frame';
  section: string;
  detail?: string;
  durationMs?: number;
}

export interface StartupPercentiles {
  count:number;
  p50Ms:number|null;
  p95Ms:number|null;
}
export function summarizeStartupTimes(values:readonly number[]):StartupPercentiles {
  const valid=values.filter(v=>Number.isFinite(v)&&v>=0&&v<=60000).slice().sort((a,b)=>a-b);
  const at=(p:number)=>valid.length?valid[Math.ceil(valid.length*p)-1]:null;
  return {count:valid.length,p50Ms:at(.5),p95Ms:at(.95)};
}
export interface UxQualitySummary {
  playbackErrors: number;
  avgSectionLoadMs: number | null;
  lastTtffMs: number | null;
  avgTtffMs: number | null;
  sectionAbandons: number;
  startupPercentiles: { live: StartupPercentiles; vod: StartupPercentiles };
  presentedFramePercentiles: { live: StartupPercentiles; vod: StartupPercentiles };
  recentEvents: UxMetricEvent[];
}

function readEvents(): UxMetricEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeEvents(events: UxMetricEvent[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(events.slice(-MAX_EVENTS)));
  } catch {
    // Storage quota or private browsing
  }
}

export function recordPlaybackErrorMetric(section: string, detail?: string): void {
  const events = readEvents();
  events.push({
    ts: Date.now(),
    kind: 'playback_error',
    section: section || 'player',
    detail: detail ? detail.slice(0, 140) : undefined,
  });
  writeEvents(events);
}

export function recordSectionLoadMetric(section: string, durationMs: number): void {
  if (!Number.isFinite(durationMs) || durationMs < 0) return;
  const events = readEvents();
  events.push({
    ts: Date.now(),
    kind: 'section_load',
    section,
    durationMs: Math.round(durationMs),
  });
  writeEvents(events);
}

export function recordStartupTtffMetric(durationMs: number, isLive: boolean): void {
  if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > 60_000) return;
  const events = readEvents();
  events.push({
    ts: Date.now(),
    kind: 'startup_ttff',
    section: isLive ? 'live' : 'vod',
    durationMs: Math.round(durationMs),
  });
  writeEvents(events);
}

/** Actual compositor callback, kept separate from the legacy playing-event metric. */
export function recordPresentedFrameMetric(durationMs:number,isLive:boolean):void {
  if(!Number.isFinite(durationMs)||durationMs<0||durationMs>60000)return;
  const events=readEvents();
  events.push({ts:Date.now(),kind:'startup_presented_frame',section:isLive?'live':'vod',durationMs:Math.round(durationMs)});
  writeEvents(events);
}

export function recordSectionAbandonMetric(section: string, dwellMs: number): void {
  if (!Number.isFinite(dwellMs) || dwellMs < 0) return;
  const events = readEvents();
  events.push({
    ts: Date.now(),
    kind: 'section_abandon',
    section,
    durationMs: Math.round(dwellMs),
  });
  writeEvents(events);
}

export function getUxQualitySummary(): UxQualitySummary {
  const events = readEvents();
  const playbackErrors = events.filter((e) => e.kind === 'playback_error').length;
  const sectionAbandons = events.filter((e) => e.kind === 'section_abandon').length;
  const loadTimes = events
    .filter((e) => e.kind === 'section_load' && typeof e.durationMs === 'number')
    .map((e) => e.durationMs as number);
  const avgSectionLoadMs =
    loadTimes.length > 0
      ? Math.round(loadTimes.reduce((acc, v) => acc + v, 0) / loadTimes.length)
      : null;
  const ttffTimes = events
    .filter((e) => e.kind === 'startup_ttff' && typeof e.durationMs === 'number')
    .map((e) => e.durationMs as number);
  const lastTtffMs = ttffTimes.length > 0 ? ttffTimes[ttffTimes.length - 1] : null;
  const avgTtffMs =
    ttffTimes.length > 0
      ? Math.round(ttffTimes.reduce((acc, v) => acc + v, 0) / ttffTimes.length)
      : null;

  const summarize=(kind:UxMetricEvent['kind'],section:string)=>summarizeStartupTimes(events.filter(e=>e.kind===kind&&e.section===section).map(e=>e.durationMs??NaN));
  return {
    startupPercentiles:{live:summarize('startup_ttff','live'),vod:summarize('startup_ttff','vod')},
    presentedFramePercentiles:{live:summarize('startup_presented_frame','live'),vod:summarize('startup_presented_frame','vod')},
    playbackErrors,
    avgSectionLoadMs,
    lastTtffMs,
    avgTtffMs,
    sectionAbandons,
    recentEvents: events.slice(-10).reverse(),
  };
}

/**
 * Exponential-backoff retry helper for resilient fetches (T-49).
 */
export async function withExponentialBackoff<T>(
  task: () => Promise<T>,
  options: { retries?: number; baseDelayMs?: number } = {}
): Promise<T> {
  const retries = options.retries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 500;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await task();
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        const delay = baseDelayMs * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  throw lastError;
}
