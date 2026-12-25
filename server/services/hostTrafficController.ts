/**
 * @module server/services/hostTrafficController
 * @description Priority-aware per-host outbound concurrency semaphore & jitter pacer,
 * plus per-stage streaming failure telemetry (`dns_tcp`, `tls`, `manifest_http`, `segment_http`, `ffmpeg_startup`).
 */

export type TrafficPriority = 'interactive' | 'prefetch' | 'background';
export type StreamStageName = 'dns_tcp' | 'tls' | 'manifest_http' | 'segment_http' | 'ffmpeg_startup';

interface QueuedWaiter {
  priority: TrafficPriority;
  enqueuedAt: number;
  resolve: (release: () => void) => void;
}

interface HostTrafficState {
  activeInteractive: number;
  activeNonInteractive: number;
  maxConcurrent: number;
  lastGrantedAt: number;
  cooldownUntil: number;
  waiters: QueuedWaiter[];
}

interface StageStatsEntry {
  stage: StreamStageName;
  failures: number;
  successes: number;
  lastError: string | null;
  lastHost: string | null;
  lastStatusCode: number | null;
  lastLatencyMs: number | null;
  lastUpdatedAt: number | null;
}

const DEFAULT_HOST_MAX_CONCURRENT = 4;
const STRICT_PANEL_MAX_CONCURRENT = 2;
const PRIORITY_RANK: Record<TrafficPriority, number> = {
  interactive: 0,
  prefetch: 1,
  background: 2,
};

const hostTrafficMap = new Map<string, HostTrafficState>();
const stageTelemetryMap = new Map<StreamStageName, StageStatsEntry>();

const ALL_STAGES: StreamStageName[] = [
  'dns_tcp',
  'tls',
  'manifest_http',
  'segment_http',
  'ffmpeg_startup',
];

function initStageMap(): void {
  for (const stage of ALL_STAGES) {
    if (!stageTelemetryMap.has(stage)) {
      stageTelemetryMap.set(stage, {
        stage,
        failures: 0,
        successes: 0,
        lastError: null,
        lastHost: null,
        lastStatusCode: null,
        lastLatencyMs: null,
        lastUpdatedAt: null,
      });
    }
  }
}
initStageMap();

function extractNormalizedHost(targetOrHost: string): string {
  const clean = String(targetOrHost || '').trim();
  if (!clean) return 'unknown';
  try {
    if (/^https?:\/\//i.test(clean)) {
      return new URL(clean).host.toLowerCase() || 'unknown';
    }
  } catch {
    // fallback below
  }
  return clean.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase() || 'unknown';
}

export function isHostInteractiveActive(urlOrHost: string): boolean {
  const host = extractNormalizedHost(urlOrHost);
  const state = hostTrafficMap.get(host);
  return state ? state.activeInteractive > 0 : false;
}

function getHostLimit(host: string): number {
  if (
    /90\.163\.85\.113|sharkpro|vod4k|octopustv|2m2h|dana4kpro|activecdns|24tv|xurvani|97bf1\.com|vidaraa?\.[a-z]+|ibra\.lat|vimeos\.net/i.test(
      host
    )
  ) {
    return STRICT_PANEL_MAX_CONCURRENT;
  }
  return DEFAULT_HOST_MAX_CONCURRENT;
}

function pruneIdleHostStates(now = Date.now()): void {
  if (hostTrafficMap.size <= 300) return;
  for (const [k, st] of hostTrafficMap.entries()) {
    if (
      st.activeInteractive === 0 &&
      st.activeNonInteractive === 0 &&
      st.waiters.length === 0 &&
      st.cooldownUntil < now &&
      now - st.lastGrantedAt > 60_000
    ) {
      hostTrafficMap.delete(k);
    }
    if (hostTrafficMap.size <= 240) return;
  }
  if (hostTrafficMap.size > 400) {
    for (const [k, st] of hostTrafficMap.entries()) {
      if (st.activeInteractive === 0 && st.activeNonInteractive === 0 && st.waiters.length === 0) {
        hostTrafficMap.delete(k);
        if (hostTrafficMap.size <= 400) break;
      }
    }
  }
}

function getOrCreateHostState(host: string): HostTrafficState {
  let state = hostTrafficMap.get(host);
  if (!state) {
    pruneIdleHostStates();
    state = {
      activeInteractive: 0,
      activeNonInteractive: 0,
      maxConcurrent: getHostLimit(host),
      lastGrantedAt: 0,
      cooldownUntil: 0,
      waiters: [],
    };
    hostTrafficMap.set(host, state);
  }
  return state;
}

function totalActive(state: HostTrafficState): number {
  return state.activeInteractive + state.activeNonInteractive;
}

function dispatchNextWaiter(host: string, state: HostTrafficState): void {
  if (state.waiters.length === 0) return;

  // Interactive requests jump ahead of prefetch/background, and pause background
  // slots whenever interactive waiters are queued or interactive streams are active.
  state.waiters.sort((a, b) => {
    const rankDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (rankDiff !== 0) return rankDiff;
    return a.enqueuedAt - b.enqueuedAt;
  });

  const hasInteractiveWaiter = state.waiters.some((w) => w.priority === 'interactive');
  while (state.waiters.length > 0 && totalActive(state) < state.maxConcurrent) {
    const next = state.waiters[0];
    if (!next) break;
    if (next.priority === 'background' && (state.activeInteractive > 0 || hasInteractiveWaiter)) {
      break;
    }
    state.waiters.shift();
    grantSlot(host, state, next.priority, next.resolve);
  }
}

function grantSlot(
  host: string,
  state: HostTrafficState,
  priority: TrafficPriority,
  resolve: (release: () => void) => void
): void {
  if (priority === 'interactive') {
    state.activeInteractive += 1;
  } else {
    state.activeNonInteractive += 1;
  }
  state.lastGrantedAt = Date.now();
  let released = false;
  resolve(() => {
    if (released) return;
    released = true;
    if (priority === 'interactive') {
      state.activeInteractive = Math.max(0, state.activeInteractive - 1);
    } else {
      state.activeNonInteractive = Math.max(0, state.activeNonInteractive - 1);
    }
    dispatchNextWaiter(host, state);
  });
}

export interface AcquireTrafficSlotOptions {
  priority?: TrafficPriority;
  jitterMs?: number;
  signal?: AbortSignal;
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) {
    return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    timer.unref?.();
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function acquireHostTrafficSlot(
  targetOrHost: string,
  options?: AcquireTrafficSlotOptions
): Promise<() => void> {
  const host = extractNormalizedHost(targetOrHost);
  const priority: TrafficPriority = options?.priority ?? 'interactive';
  const state = getOrCreateHostState(host);

  if (options?.signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }

  const jitter = options?.jitterMs ?? 0;
  if (jitter > 0 && priority !== 'interactive') {
    const waitJitter = Math.floor(Math.random() * jitter);
    if (waitJitter > 0) {
      await sleepAbortable(waitJitter, options?.signal);
    }
  }

  if (priority === 'background' && state.cooldownUntil > Date.now()) {
    const cooldownWait = Math.min(800, state.cooldownUntil - Date.now());
    if (cooldownWait > 0) {
      await sleepAbortable(cooldownWait, options?.signal);
    }
  }

  if (options?.signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }

  const interactiveBlocked =
    priority === 'background' &&
    (state.activeInteractive > 0 || state.waiters.some((w) => w.priority === 'interactive'));

  if (!interactiveBlocked && totalActive(state) < state.maxConcurrent) {
    return new Promise<() => void>((resolve) => {
      grantSlot(host, state, priority, resolve);
    });
  }

  return new Promise<() => void>((resolve, reject) => {
    const waiter: QueuedWaiter = {
      priority,
      enqueuedAt: Date.now(),
      resolve: (rel) => {
        if (options?.signal && onAbort) {
          options.signal.removeEventListener('abort', onAbort);
        }
        resolve(rel);
      },
    };
    const onAbort = () => {
      const idx = state.waiters.indexOf(waiter);
      if (idx >= 0) state.waiters.splice(idx, 1);
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    if (options?.signal) {
      options.signal.addEventListener('abort', onAbort, { once: true });
    }
    state.waiters.push(waiter);
    dispatchNextWaiter(host, state);
  });
}

export function markHostRateLimitCooldown(targetOrHost: string, cooldownMs = 3_000): void {
  const host = extractNormalizedHost(targetOrHost);
  const state = getOrCreateHostState(host);
  state.cooldownUntil = Math.max(state.cooldownUntil, Date.now() + Math.max(500, cooldownMs));
}

export function hasActiveInteractiveHostTraffic(targetOrHost?: string): boolean {
  if (targetOrHost) {
    const host = extractNormalizedHost(targetOrHost);
    const state = hostTrafficMap.get(host);
    return Boolean(state && (state.activeInteractive > 0 || state.waiters.some((w) => w.priority === 'interactive')));
  }
  for (const state of hostTrafficMap.values()) {
    if (state.activeInteractive > 0) return true;
  }
  return false;
}

export function classifyTransportStageFromError(
  stageHint: StreamStageName,
  err: unknown,
  statusCode?: number
): StreamStageName {
  if (typeof statusCode === 'number' && statusCode >= 400) {
    return stageHint;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  if (/(?:ERR_TLS|CERT|SSL|UNABLE_TO_VERIFY|SELF_SIGNED|ALPN|HANDSHAKE)/i.test(msg)) {
    return 'tls';
  }
  if (/(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|Timeout)/i.test(msg)) {
    return stageHint === 'ffmpeg_startup' ? 'ffmpeg_startup' : 'dns_tcp';
  }
  return stageHint;
}

export function recordStreamStageEvent(input: {
  stage: StreamStageName;
  ok: boolean;
  targetOrHost?: string;
  statusCode?: number;
  error?: string;
  latencyMs?: number;
}): void {
  initStageMap();
  const entry = stageTelemetryMap.get(input.stage);
  if (!entry) return;
  const host = input.targetOrHost ? extractNormalizedHost(input.targetOrHost) : null;
  entry.lastUpdatedAt = Date.now();
  if (typeof input.latencyMs === 'number' && Number.isFinite(input.latencyMs)) {
    entry.lastLatencyMs = Math.max(0, Math.round(input.latencyMs));
  }
  if (input.ok) {
    entry.successes += 1;
  } else {
    entry.failures += 1;
    if (host) entry.lastHost = host;
    if (typeof input.statusCode === 'number') entry.lastStatusCode = input.statusCode;
    if (input.error) entry.lastError = input.error.slice(0, 180);
  }
}

export function getStreamStageTelemetrySnapshot(): {
  stages: Record<StreamStageName, StageStatsEntry>;
  activeHostQueues: number;
  totalInteractiveInFlight: number;
  totalBackgroundInFlight: number;
} {
  initStageMap();
  let totalInteractiveInFlight = 0;
  let totalBackgroundInFlight = 0;
  let activeHostQueues = 0;
  for (const state of hostTrafficMap.values()) {
    totalInteractiveInFlight += state.activeInteractive;
    totalBackgroundInFlight += state.activeNonInteractive;
    if (totalActive(state) > 0 || state.waiters.length > 0) {
      activeHostQueues += 1;
    }
  }
  return {
    stages: {
      dns_tcp: { ...stageTelemetryMap.get('dns_tcp')! },
      tls: { ...stageTelemetryMap.get('tls')! },
      manifest_http: { ...stageTelemetryMap.get('manifest_http')! },
      segment_http: { ...stageTelemetryMap.get('segment_http')! },
      ffmpeg_startup: { ...stageTelemetryMap.get('ffmpeg_startup')! },
    },
    activeHostQueues,
    totalInteractiveInFlight,
    totalBackgroundInFlight,
  };
}

export function resetHostTrafficControllerForTest(): void {
  hostTrafficMap.clear();
  stageTelemetryMap.clear();
  initStageMap();
}
