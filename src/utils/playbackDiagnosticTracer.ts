export interface ClientPlaybackTraceEvent {
  tMs: number;
  deltaMs: number;
  phase: string;
  detail?: Record<string, string | number | boolean | null>;
}

export interface BeginPlaybackTraceInput {
  channelId?: string;
  title: string;
  contentType: 'live' | 'vod';
  trigger: string;
  trackCount?: number;
  activeTrackIndex?: number;
  activeTrackLabel?: string;
  sourceUrl?: string;
  isTvMode?: boolean;
}

interface ActivePlaybackTrace {
  traceId: string;
  startedAtIso: string;
  clickPerfMs: number;
  loadStartPerfMs: number | null;
  lastEventPerfMs: number;
  contentType: 'live' | 'vod';
  trigger: string;
  channelId?: string;
  title: string;
  platform: 'web' | 'smart-tv' | 'mobile' | 'android-tv' | 'tizen' | 'webos';
  deviceSummary: string;
  network?: {
    effectiveType?: string;
    downlinkMbps?: number;
    rttMs?: number;
    saveData?: boolean;
  };
  viewport?: string;
  trackCount: number;
  initialTrackIndex: number;
  finalTrackIndex: number;
  activeTrackLabel?: string;
  sourceHost?: string;
  proxyEndpoint?: string;
  routeMode?: string;
  turboEdge?: boolean;
  turboCache?: string;
  turboIntegrity?: string;
  failureReason?: string;
  resolution?: string;
  outcome: 'playing' | 'failed' | 'abandoned' | 'switching' | 'recovering';
  ttffFromClickMs: number | null;
  ttffFromLoadMs: number | null;
  firstPresentedFrameMs: number | null;
  manifestLoadMs: number | null;
  levelLoadMs: number | null;
  firstFragLoadMs: number | null;
  rebufferCount: number;
  totalRebufferMs: number;
  rebufferStartedAtPerfMs: number | null;
  failoverCount: number;
  errorCount: number;
  droppedFrames?: number;
  totalFrames?: number;
  bufferedAheadSec?: number;
  events: ClientPlaybackTraceEvent[];
  sentPlayingSnapshot: boolean;
  sentSteadySnapshot: boolean;
  steadyTimer: ReturnType<typeof setTimeout> | null;
  fragEventsRecorded: number;
}

const MAX_EVENTS_PER_TRACE = 110;
const TRACE_ENDPOINT = '/api/metrics/playback-trace';

let activeTrace: ActivePlaybackTrace | null = null;
let lifecycleListenersBound = false;

function nowPerf(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function generateTraceId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `pb-${Date.now().toString(36)}-${rand}`;
}

function sanitizeHostFromUrl(rawUrl: string | undefined): { host: string; proxyEndpoint: string } {
  if (!rawUrl) return { host: '', proxyEndpoint: '' };
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://local.invalid';
    const parsed = new URL(rawUrl, base);
    const pathname = parsed.pathname || '';
    let proxyEndpoint = 'direct';
    if (pathname.startsWith('/api/hls-proxy')) proxyEndpoint = 'hls-proxy';
    else if (pathname.startsWith('/api/ts-proxy')) proxyEndpoint = 'ts-proxy';
    else if (pathname.startsWith('/api/turbostream/media/')) proxyEndpoint = 'turbo-media';
    else if (pathname.startsWith('/api/providers/')) proxyEndpoint = 'providers-proxy';
    else if (pathname.startsWith('/api/belix/')) proxyEndpoint = 'belix-proxy';

    const innerUrl = parsed.searchParams.get('url');
    if (innerUrl && /^https?:\/\//i.test(innerUrl)) {
      const innerParsed = new URL(innerUrl);
      return { host: innerParsed.hostname.toLowerCase(), proxyEndpoint };
    }
    return { host: parsed.hostname.toLowerCase(), proxyEndpoint };
  } catch {
    return { host: '', proxyEndpoint: '' };
  }
}

function detectPlatform(isTvMode?: boolean): ActivePlaybackTrace['platform'] {
  if (typeof navigator === 'undefined') return isTvMode ? 'smart-tv' : 'web';
  const ua = navigator.userAgent || '';
  if (/Tizen/i.test(ua)) return 'tizen';
  if (/Web0S|webOS/i.test(ua)) return 'webos';
  if (/Android TV|GoogleTV|BRAVIA|AFT|MIBOX|SHIELD/i.test(ua)) return 'android-tv';
  if (isTvMode) return 'smart-tv';
  if (/Mobi|Android|iPhone|iPad/i.test(ua)) return 'mobile';
  return 'web';
}

function buildDeviceSummary(): string {
  if (typeof navigator === 'undefined') return 'non-browser';
  const ua = navigator.userAgent || '';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
    ? 'Chrome'
    : /Firefox\//.test(ua)
    ? 'Firefox'
    : /Safari\//.test(ua)
    ? 'Safari'
    : 'Other';
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad/i.test(ua)
    ? 'iOS'
    : /Windows/i.test(ua)
    ? 'Windows'
    : /Mac OS X/i.test(ua)
    ? 'macOS'
    : /Linux/i.test(ua)
    ? 'Linux'
    : 'Other';
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 0;
  return `${browser}/${os} cores=${cores}`;
}

function readNetworkSnapshot(): ActivePlaybackTrace['network'] {
  if (typeof navigator === 'undefined') return undefined;
  const conn = (
    navigator as Navigator & {
      connection?: {
        effectiveType?: string;
        downlink?: number;
        rtt?: number;
        saveData?: boolean;
      };
    }
  ).connection;
  if (!conn) return undefined;
  return {
    ...(typeof conn.effectiveType === 'string' ? { effectiveType: conn.effectiveType } : {}),
    ...(typeof conn.downlink === 'number' && Number.isFinite(conn.downlink)
      ? { downlinkMbps: Number(conn.downlink.toFixed(1)) }
      : {}),
    ...(typeof conn.rtt === 'number' && Number.isFinite(conn.rtt) ? { rttMs: Math.round(conn.rtt) } : {}),
    ...(typeof conn.saveData === 'boolean' ? { saveData: conn.saveData } : {}),
  };
}

function buildPayload(
  trace: ActivePlaybackTrace,
  sessionStage: 'initial' | 'playing' | 'steady' | 'error' | 'final'
) {
  return {
    traceId: trace.traceId,
    startedAtIso: trace.startedAtIso,
    sessionStage,
    outcome: trace.outcome,
    contentType: trace.contentType,
    trigger: trace.trigger,
    ...(trace.channelId ? { channelId: trace.channelId } : {}),
    title: trace.title,
    platform: trace.platform,
    deviceSummary: trace.deviceSummary,
    ...(trace.network ? { network: trace.network } : {}),
    ...(trace.viewport ? { viewport: trace.viewport } : {}),
    trackCount: trace.trackCount,
    initialTrackIndex: trace.initialTrackIndex,
    finalTrackIndex: trace.finalTrackIndex,
    ...(trace.activeTrackLabel ? { activeTrackLabel: trace.activeTrackLabel } : {}),
    ...(trace.sourceHost ? { sourceHost: trace.sourceHost } : {}),
    ...(trace.proxyEndpoint ? { proxyEndpoint: trace.proxyEndpoint } : {}),
    ...(trace.routeMode ? { routeMode: trace.routeMode } : {}),
    ...(typeof trace.turboEdge === 'boolean' ? { turboEdge: trace.turboEdge } : {}),
    ...(trace.turboCache ? { turboCache: trace.turboCache } : {}),
    ...(trace.turboIntegrity ? { turboIntegrity: trace.turboIntegrity } : {}),
    ...(trace.failureReason ? { failureReason: trace.failureReason } : {}),
    ...(trace.resolution ? { resolution: trace.resolution } : {}),
    ttffFromClickMs: trace.ttffFromClickMs,
    ttffFromLoadMs: trace.ttffFromLoadMs,
    firstPresentedFrameMs: trace.firstPresentedFrameMs,
    manifestLoadMs: trace.manifestLoadMs,
    levelLoadMs: trace.levelLoadMs,
    firstFragLoadMs: trace.firstFragLoadMs,
    rebufferCount: trace.rebufferCount,
    totalRebufferMs: Math.round(trace.totalRebufferMs),
    failoverCount: trace.failoverCount,
    errorCount: trace.errorCount,
    ...(typeof trace.droppedFrames === 'number' ? { droppedFrames: trace.droppedFrames } : {}),
    ...(typeof trace.totalFrames === 'number' ? { totalFrames: trace.totalFrames } : {}),
    ...(typeof trace.bufferedAheadSec === 'number' ? { bufferedAheadSec: trace.bufferedAheadSec } : {}),
    events: trace.events,
  };
}

function sendTracePayload(
  trace: ActivePlaybackTrace,
  sessionStage: 'initial' | 'playing' | 'steady' | 'error' | 'final',
  useBeacon = false
): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(buildPayload(trace, sessionStage));
    if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([serialized], { type: 'application/json' });
      if (navigator.sendBeacon(TRACE_ENDPOINT, blob)) return;
    }
    if (typeof fetch === 'function') {
      void fetch(TRACE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: serialized,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // telemetry must never break playback
  }
}

function appendEvent(
  trace: ActivePlaybackTrace,
  phase: string,
  detail?: Record<string, string | number | boolean | null>
): void {
  // Preserve startup and a rolling tail, including cuts late in a match.
  if (trace.events.length >= MAX_EVENTS_PER_TRACE) trace.events.splice(20, 1);
  const now = nowPerf();
  const tMs = Math.max(0, Math.round(now - trace.clickPerfMs));
  const deltaMs = Math.max(0, Math.round(now - trace.lastEventPerfMs));
  trace.lastEventPerfMs = now;
  trace.events.push({
    tMs,
    deltaMs,
    phase,
    ...(detail && Object.keys(detail).length > 0 ? { detail } : {}),
  });
}

function clearSteadyTimer(trace: ActivePlaybackTrace): void {
  if (trace.steadyTimer) {
    clearTimeout(trace.steadyTimer);
    trace.steadyTimer = null;
  }
}

function bindLifecycleListenersOnce(): void {
  if (lifecycleListenersBound || typeof window === 'undefined') return;
  lifecycleListenersBound = true;
  const onPageHide = () => {
    if (!activeTrace) return;
    if (activeTrace.outcome !== 'playing' && activeTrace.outcome !== 'failed') {
      activeTrace.outcome = 'abandoned';
    }
    appendEvent(activeTrace, 'page_hide');
    sendTracePayload(activeTrace, 'final', true);
  };
  window.addEventListener('pagehide', onPageHide);
}

export function beginPlaybackTrace(input: BeginPlaybackTraceInput): string {
  bindLifecycleListenersOnce();

  if (activeTrace) {
    clearSteadyTimer(activeTrace);
    if (activeTrace.rebufferStartedAtPerfMs !== null) {
      activeTrace.totalRebufferMs += Math.max(0, nowPerf() - activeTrace.rebufferStartedAtPerfMs);
      activeTrace.rebufferStartedAtPerfMs = null;
    }
    if (activeTrace.ttffFromClickMs === null && activeTrace.outcome !== 'failed') {
      activeTrace.outcome = 'switching';
    }
    appendEvent(activeTrace, 'switched_away', { nextTitle: input.title.slice(0, 80) });
    sendTracePayload(activeTrace, 'final', true);
  }

  const now = nowPerf();
  const parsedSrc = sanitizeHostFromUrl(input.sourceUrl);
  const trace: ActivePlaybackTrace = {
    traceId: generateTraceId(),
    startedAtIso: new Date().toISOString(),
    clickPerfMs: now,
    loadStartPerfMs: null,
    lastEventPerfMs: now,
    contentType: input.contentType,
    trigger: input.trigger,
    channelId: input.channelId,
    title: input.title.slice(0, 150) || 'Unknown',
    platform: detectPlatform(input.isTvMode),
    deviceSummary: buildDeviceSummary(),
    network: readNetworkSnapshot(),
    viewport:
      typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : undefined,
    trackCount: Math.max(0, input.trackCount ?? 1),
    initialTrackIndex: Math.max(0, input.activeTrackIndex ?? 0),
    finalTrackIndex: Math.max(0, input.activeTrackIndex ?? 0),
    activeTrackLabel: input.activeTrackLabel?.slice(0, 120),
    sourceHost: parsedSrc.host || undefined,
    proxyEndpoint: parsedSrc.proxyEndpoint || undefined,
    outcome: 'recovering',
    ttffFromClickMs: null,
    ttffFromLoadMs: null,
    firstPresentedFrameMs: null,
    manifestLoadMs: null,
    levelLoadMs: null,
    firstFragLoadMs: null,
    rebufferCount: 0,
    totalRebufferMs: 0,
    rebufferStartedAtPerfMs: null,
    failoverCount: 0,
    errorCount: 0,
    events: [],
    sentPlayingSnapshot: false,
    sentSteadySnapshot: false,
    steadyTimer: null,
    fragEventsRecorded: 0,
  };

  appendEvent(trace, 'user_click', {
    trigger: input.trigger,
    trackCount: trace.trackCount,
    trackIdx: trace.initialTrackIndex,
    ...(trace.sourceHost ? { host: trace.sourceHost } : {}),
    ...(trace.proxyEndpoint ? { proxy: trace.proxyEndpoint } : {}),
  });

  activeTrace = trace;
  return trace.traceId;
}

export function ensureActivePlaybackTrace(input: BeginPlaybackTraceInput): string {
  // Reuse the click-originated trace if it was started within the last 12 seconds for the same title
  if (
    activeTrace &&
    activeTrace.title.toLowerCase() === input.title.trim().toLowerCase() &&
    nowPerf() - activeTrace.clickPerfMs < 12_000
  ) {
    const parsedSrc = sanitizeHostFromUrl(input.sourceUrl);
    if (parsedSrc.host) activeTrace.sourceHost = parsedSrc.host;
    if (parsedSrc.proxyEndpoint) activeTrace.proxyEndpoint = parsedSrc.proxyEndpoint;
    if (typeof input.trackCount === 'number' && input.trackCount > 0) {
      activeTrace.trackCount = input.trackCount;
    }
    if (typeof input.activeTrackIndex === 'number') {
      activeTrace.finalTrackIndex = input.activeTrackIndex;
    }
    if (input.activeTrackLabel) {
      activeTrace.activeTrackLabel = input.activeTrackLabel.slice(0, 120);
    }
    return activeTrace.traceId;
  }
  return beginPlaybackTrace(input);
}

export function getActivePlaybackTraceId(): string | null {
  return activeTrace?.traceId ?? null;
}

export function markPlaybackTraceEvent(
  phase: string,
  detail?: Record<string, string | number | boolean | null>
): void {
  if (!activeTrace) return;
  if (phase === 'engine_load_start' && activeTrace.loadStartPerfMs === null) {
    activeTrace.loadStartPerfMs = nowPerf();
  }
  appendEvent(activeTrace, phase, detail);
}

export function recordPlaybackTraceNetworkEvent(
  phase: 'manifest_loaded' | 'level_loaded' | 'frag_loaded',
  info: {
    routeMode?: string | null;
    turboEdge?: boolean;
    turboCache?: string | null;
    turboIntegrity?: string | null;
    failureReason?: string | null;
    httpStatus?: number;
    ttfbMs?: number;
    loadMs?: number;
    byteLength?: number;
    fragSn?: number | string;
    level?: number;
    responseUrl?: string;
  }
): void {
  if (!activeTrace) return;

  if (info.routeMode) activeTrace.routeMode = info.routeMode.toLowerCase();
  if (typeof info.turboEdge === 'boolean') activeTrace.turboEdge = info.turboEdge;
  if (info.turboCache) activeTrace.turboCache = info.turboCache;
  if (info.turboIntegrity) activeTrace.turboIntegrity = info.turboIntegrity;
  if (info.failureReason) activeTrace.failureReason = info.failureReason;

  if (phase === 'manifest_loaded' && activeTrace.manifestLoadMs === null && typeof info.loadMs === 'number') {
    activeTrace.manifestLoadMs = Math.round(info.loadMs);
  }
  if (phase === 'level_loaded' && activeTrace.levelLoadMs === null && typeof info.loadMs === 'number') {
    activeTrace.levelLoadMs = Math.round(info.loadMs);
  }
  if (phase === 'frag_loaded') {
    activeTrace.fragEventsRecorded += 1;
    if (activeTrace.firstFragLoadMs === null && typeof info.loadMs === 'number') {
      activeTrace.firstFragLoadMs = Math.round(info.loadMs);
    }
    // Keep trace compact: log first 4 fragments and any slow fragment (>1200ms)
    if (activeTrace.fragEventsRecorded > 4 && (info.loadMs ?? 0) < 1200) {
      return;
    }
  }

  const parsedResp = sanitizeHostFromUrl(info.responseUrl);
  const detail: Record<string, string | number | boolean | null> = {};
  if (info.routeMode) detail.route = info.routeMode.toLowerCase();
  if (typeof info.turboEdge === 'boolean') detail.edge = info.turboEdge;
  if (info.turboCache) detail.cache = info.turboCache;
  if (info.turboIntegrity) detail.integrity = info.turboIntegrity;
  if (typeof info.httpStatus === 'number' && info.httpStatus > 0) detail.status = info.httpStatus;
  if (typeof info.ttfbMs === 'number' && Number.isFinite(info.ttfbMs)) detail.ttfbMs = Math.round(info.ttfbMs);
  if (typeof info.loadMs === 'number' && Number.isFinite(info.loadMs)) detail.loadMs = Math.round(info.loadMs);
  if (typeof info.byteLength === 'number' && info.byteLength > 0) detail.bytes = Math.round(info.byteLength);
  if (info.fragSn !== undefined) detail.sn = String(info.fragSn);
  if (typeof info.level === 'number') detail.level = info.level;
  if (parsedResp.proxyEndpoint) detail.endpoint = parsedResp.proxyEndpoint;

  appendEvent(activeTrace, phase, detail);
}

function hasUnrecoveredNonFatalError(trace: ActivePlaybackTrace): boolean {
  for (let i = trace.events.length - 1; i >= 0; i -= 1) {
    const phase = trace.events[i].phase;
    if (
      phase === 'playing_first_time' ||
      phase === 'rebuffer_end' ||
      phase === 'playback_recovered'
    ) {
      return false;
    }
    if (phase === 'fatal_error') return false;
    if (phase === 'recoverable_error') return true;
  }
  return false;
}

export function markPlaybackTracePlaying(info: {
  videoWidth?: number;
  videoHeight?: number;
  readyState?: number;
  bufferedAheadSec?: number;
  videoElement?: HTMLVideoElement | null;
}): void {
  if (!activeTrace) return;
  const now = nowPerf();
  const isFirstPlay = activeTrace.ttffFromClickMs === null;

  if (activeTrace.rebufferStartedAtPerfMs !== null) {
    const dur = Math.max(0, Math.round(now - activeTrace.rebufferStartedAtPerfMs));
    activeTrace.totalRebufferMs += dur;
    activeTrace.rebufferStartedAtPerfMs = null;
    activeTrace.failureReason = undefined;
    appendEvent(activeTrace, 'rebuffer_end', { durationMs: dur });
  } else if (!isFirstPlay && hasUnrecoveredNonFatalError(activeTrace)) {
    activeTrace.failureReason = undefined;
    appendEvent(activeTrace, 'playback_recovered', {
      ...(typeof info.readyState === 'number' ? { readyState: info.readyState } : {}),
    });
  }

  if (info.videoHeight && info.videoHeight > 0) {
    activeTrace.resolution = `${info.videoWidth || 0}x${info.videoHeight}`;
  }
  if (typeof info.bufferedAheadSec === 'number' && Number.isFinite(info.bufferedAheadSec)) {
    activeTrace.bufferedAheadSec = Number(info.bufferedAheadSec.toFixed(2));
  }

  if (isFirstPlay) {
    activeTrace.ttffFromClickMs = Math.max(0, Math.round(now - activeTrace.clickPerfMs));
    if (activeTrace.loadStartPerfMs !== null) {
      activeTrace.ttffFromLoadMs = Math.max(0, Math.round(now - activeTrace.loadStartPerfMs));
    }
    activeTrace.outcome = 'playing';
    activeTrace.failureReason = undefined;
    appendEvent(activeTrace, 'playing_first_time', {
      ttffFromClickMs: activeTrace.ttffFromClickMs,
      ...(activeTrace.ttffFromLoadMs !== null ? { ttffFromLoadMs: activeTrace.ttffFromLoadMs } : {}),
      ...(activeTrace.resolution ? { res: activeTrace.resolution } : {}),
      ...(typeof info.readyState === 'number' ? { readyState: info.readyState } : {}),
      ...(typeof activeTrace.bufferedAheadSec === 'number' ? { bufSec: activeTrace.bufferedAheadSec } : {}),
    });

    const traceRef = activeTrace;
    if (!traceRef.sentPlayingSnapshot) {
      traceRef.sentPlayingSnapshot = true;
      // Short delay (900ms) allows firstPaintedFrame (requestVideoFrameCallback) to land in the same flush
      clearSteadyTimer(traceRef);
      traceRef.steadyTimer = setTimeout(() => {
        if (activeTrace !== traceRef) return;
        sendTracePayload(traceRef, 'playing', false);
        traceRef.steadyTimer = setTimeout(() => {
          if (activeTrace !== traceRef || traceRef.sentSteadySnapshot) return;
          traceRef.sentSteadySnapshot = true;
          const v = info.videoElement;
          if (v && typeof v.getVideoPlaybackQuality === 'function') {
            const q = v.getVideoPlaybackQuality();
            traceRef.droppedFrames = q.droppedVideoFrames;
            traceRef.totalFrames = q.totalVideoFrames;
          }
          if (v && v.buffered.length > 0) {
            const end = v.buffered.end(v.buffered.length - 1);
            traceRef.bufferedAheadSec = Number(Math.max(0, end - v.currentTime).toFixed(2));
          }
          appendEvent(traceRef, 'steady_12s', {
            rebuffers: traceRef.rebufferCount,
            rebufferMs: Math.round(traceRef.totalRebufferMs),
            ...(typeof traceRef.droppedFrames === 'number' ? { dropped: traceRef.droppedFrames } : {}),
            ...(typeof traceRef.totalFrames === 'number' ? { totalFrames: traceRef.totalFrames } : {}),
            ...(typeof traceRef.bufferedAheadSec === 'number' ? { bufSec: traceRef.bufferedAheadSec } : {}),
          });
          sendTracePayload(traceRef, 'steady', false);
        }, 12_000);
      }, 900);
    }
  }
}

export function markPlaybackTracePresentedFrame(): void {
  if (!activeTrace || activeTrace.firstPresentedFrameMs !== null) return;
  const elapsed = Math.max(0, Math.round(nowPerf() - activeTrace.clickPerfMs));
  activeTrace.firstPresentedFrameMs = elapsed;
  appendEvent(activeTrace, 'first_painted_frame', { firstFrameMs: elapsed });
}

export function markPlaybackTraceRebuffer(kind: 'waiting' | 'stalled', detail?: Record<string, string | number | boolean | null>): void {
  if (!activeTrace) return;
  // Only count as rebuffer after first frame has started; before that it's startup buffering
  if (activeTrace.ttffFromClickMs !== null && activeTrace.rebufferStartedAtPerfMs === null) {
    activeTrace.rebufferCount += 1;
    activeTrace.rebufferStartedAtPerfMs = nowPerf();
  }
  appendEvent(activeTrace, `video_${kind}`, detail);
}

export function markPlaybackTraceFailover(info: {
  reason: string;
  fromTrackIndex: number;
  toTrackIndex?: number;
  nextTrackLabel?: string;
  nextSourceUrl?: string;
}): void {
  if (!activeTrace) return;
  activeTrace.failoverCount += 1;
  activeTrace.failureReason = info.reason.slice(0, 160);
  if (typeof info.toTrackIndex === 'number') {
    activeTrace.finalTrackIndex = info.toTrackIndex;
  }
  if (info.nextTrackLabel) {
    activeTrace.activeTrackLabel = info.nextTrackLabel.slice(0, 120);
  }
  if (info.nextSourceUrl) {
    const parsed = sanitizeHostFromUrl(info.nextSourceUrl);
    if (parsed.host) activeTrace.sourceHost = parsed.host;
    if (parsed.proxyEndpoint) activeTrace.proxyEndpoint = parsed.proxyEndpoint;
  }
  appendEvent(activeTrace, 'track_failover', {
    reason: info.reason.slice(0, 100),
    fromIdx: info.fromTrackIndex,
    ...(typeof info.toTrackIndex === 'number' ? { toIdx: info.toTrackIndex } : {}),
    ...(info.nextTrackLabel ? { nextLabel: info.nextTrackLabel.slice(0, 80) } : {}),
  });
  sendTracePayload(activeTrace, 'error', false);
}

export function markPlaybackTraceError(
  source: string,
  detail?: Record<string, string | number | boolean | null>,
  fatal = false
): void {
  if (!activeTrace) return;
  activeTrace.errorCount += 1;
  const reason = String(detail?.details || detail?.reason || source).slice(0, 160);
  if (fatal) {
    activeTrace.failureReason = reason;
    if (activeTrace.ttffFromClickMs === null) {
      activeTrace.outcome = 'failed';
    }
  }
  appendEvent(activeTrace, fatal ? 'fatal_error' : 'recoverable_error', {
    source,
    ...detail,
  });
  if (fatal) {
    sendTracePayload(activeTrace, 'error', false);
  }
}

export function getActivePlaybackDiagnosticError(): string | null {
  if (!activeTrace) return null;
  for (let i = activeTrace.events.length - 1; i >= 0; i -= 1) {
    const ev = activeTrace.events[i];
    if (
      ev.phase === 'playing_first_time' ||
      ev.phase === 'rebuffer_end' ||
      ev.phase === 'playback_recovered'
    ) {
      return null;
    }
    if (ev.phase === 'track_failover') {
      return activeTrace.outcome === 'playing' ? null : activeTrace.failureReason || null;
    }
    if (ev.phase !== 'fatal_error' && ev.phase !== 'recoverable_error') continue;
    const d = ev.detail;
    const status =
      typeof d?.status === 'number' && d.status > 0
        ? d.status
        : typeof d?.code === 'number' && d.code > 0
          ? d.code
          : null;
    const label = String(d?.failureReason || d?.details || d?.reason || d?.source || '').trim();
    if (status && label) return `HTTP ${status} · ${label}`;
    if (status) return `HTTP ${status}`;
    if (label) return label;
  }
  return activeTrace.failureReason || null;
}

export function resetPlaybackTracerForTests(): void {
  if (activeTrace) clearSteadyTimer(activeTrace);
  activeTrace = null;
}
