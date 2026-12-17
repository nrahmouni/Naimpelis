import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { logger } from '../utils/logger.ts';

export interface PlaybackDiagnosticEvent {
  tMs: number;
  deltaMs: number;
  phase: string;
  detail?: Record<string, string | number | boolean | null>;
}

export interface ClientPlaybackTraceRecord {
  kind: 'client_playback_trace';
  traceId: string;
  receivedAt: string;
  receivedAtMs: number;
  startedAtIso: string;
  sessionStage: 'initial' | 'playing' | 'steady' | 'error' | 'final';
  outcome: 'playing' | 'failed' | 'abandoned' | 'switching' | 'recovering';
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
  ttffFromClickMs: number | null;
  ttffFromLoadMs: number | null;
  firstPresentedFrameMs: number | null;
  manifestLoadMs: number | null;
  levelLoadMs: number | null;
  firstFragLoadMs: number | null;
  rebufferCount: number;
  totalRebufferMs: number;
  failoverCount: number;
  errorCount: number;
  droppedFrames?: number;
  totalFrames?: number;
  bufferedAheadSec?: number;
  events: PlaybackDiagnosticEvent[];
}

export interface ServerProxySpanRecord {
  kind: 'server_proxy_span';
  ts: string;
  tsMs: number;
  traceId?: string;
  endpoint: 'hls-proxy' | 'ts-proxy' | 'turbo-media';
  method: string;
  isRange: boolean;
  isHead: boolean;
  sanitizedHost: string;
  routeMode: string;
  turboEdge: boolean;
  turboCache: string;
  statusCode: number;
  totalMs: number;
  upstreamMs?: number;
  bytes?: number;
  fallbackReason?: string;
}

export type DiagnosticLogEntry = ClientPlaybackTraceRecord | ServerProxySpanRecord;

const scalarDetailValueSchema = z.union([
  z.string().max(240),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);

export const playbackTraceBodySchema = z.object({
  traceId: z.string().trim().min(4).max(64),
  startedAtIso: z.string().trim().min(8).max(64).optional(),
  sessionStage: z.enum(['initial', 'playing', 'steady', 'error', 'final']).default('final'),
  outcome: z.enum(['playing', 'failed', 'abandoned', 'switching', 'recovering']).default('playing'),
  contentType: z.enum(['live', 'vod']).default('live'),
  trigger: z.string().trim().max(48).default('unknown'),
  channelId: z.string().trim().max(96).optional(),
  title: z.string().trim().min(1).max(160),
  platform: z.enum(['web', 'smart-tv', 'mobile', 'android-tv', 'tizen', 'webos']).default('web'),
  deviceSummary: z.string().trim().max(180).default('unknown'),
  network: z
    .object({
      effectiveType: z.string().trim().max(24).optional(),
      downlinkMbps: z.number().finite().min(0).max(10_000).optional(),
      rttMs: z.number().finite().min(0).max(60_000).optional(),
      saveData: z.boolean().optional(),
    })
    .optional(),
  viewport: z.string().trim().max(32).optional(),
  trackCount: z.number().int().min(0).max(200).default(1),
  initialTrackIndex: z.number().int().min(0).max(200).default(0),
  finalTrackIndex: z.number().int().min(0).max(200).default(0),
  activeTrackLabel: z.string().trim().max(140).optional(),
  sourceHost: z.string().trim().max(160).optional(),
  proxyEndpoint: z.string().trim().max(64).optional(),
  routeMode: z.string().trim().max(64).optional(),
  turboEdge: z.boolean().optional(),
  turboCache: z.string().trim().max(48).optional(),
  turboIntegrity: z.string().trim().max(48).optional(),
  failureReason: z.string().trim().max(180).optional(),
  resolution: z.string().trim().max(32).optional(),
  ttffFromClickMs: z.number().finite().min(0).max(180_000).nullable().optional(),
  ttffFromLoadMs: z.number().finite().min(0).max(180_000).nullable().optional(),
  firstPresentedFrameMs: z.number().finite().min(0).max(180_000).nullable().optional(),
  manifestLoadMs: z.number().finite().min(0).max(180_000).nullable().optional(),
  levelLoadMs: z.number().finite().min(0).max(180_000).nullable().optional(),
  firstFragLoadMs: z.number().finite().min(0).max(180_000).nullable().optional(),
  rebufferCount: z.number().int().min(0).max(500).default(0),
  totalRebufferMs: z.number().finite().min(0).max(3_600_000).default(0),
  failoverCount: z.number().int().min(0).max(100).default(0),
  errorCount: z.number().int().min(0).max(200).default(0),
  droppedFrames: z.number().int().min(0).max(1_000_000).optional(),
  totalFrames: z.number().int().min(0).max(10_000_000).optional(),
  bufferedAheadSec: z.number().finite().min(0).max(3600).optional(),
  events: z
    .array(
      z.object({
        tMs: z.number().finite().min(0).max(3_600_000),
        deltaMs: z.number().finite().min(0).max(3_600_000),
        phase: z.string().trim().min(1).max(64),
        detail: z.record(z.string().max(48), scalarDetailValueSchema).optional(),
      })
    )
    .max(120)
    .default([]),
});

export type PlaybackTracePayload = z.infer<typeof playbackTraceBodySchema>;

const MAX_IN_MEMORY_TRACES = 300;
const MAX_IN_MEMORY_SPANS = 600;
const MAX_LOG_FILE_BYTES = 15 * 1024 * 1024; // 15 MB per file
const MAX_ROTATED_FILES = 3;

const traceRing = new Map<string, ClientPlaybackTraceRecord>();
const serverSpanRing: ServerProxySpanRecord[] = [];
let customDiagDirForTests: string | null = null;
let hydratedFromDisk = false;
let pendingAppendChain: Promise<void> = Promise.resolve();

export function sanitizeDiagnosticHost(rawUrlOrHost: string | undefined): string {
  if (!rawUrlOrHost) return '';
  const trimmed = rawUrlOrHost.trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const u = new URL(trimmed);
      return u.hostname.toLowerCase().slice(0, 140);
    }
    if (trimmed.startsWith('/')) {
      const u = new URL(trimmed, 'https://local.invalid');
      const nested = u.searchParams.get('url');
      if (nested && /^https?:\/\//i.test(nested)) {
        return new URL(nested).hostname.toLowerCase().slice(0, 140);
      }
      return u.pathname.slice(0, 96);
    }
  } catch {
    // fall through to safe strip
  }
  return trimmed
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/[^a-zA-Z0-9._:-]/g, '')
    .toLowerCase()
    .slice(0, 140);
}

function getDiagnosticsDir(): string {
  if (customDiagDirForTests) return customDiagDirForTests;
  const baseDataDir = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
  return path.join(baseDataDir, 'diagnostics');
}

export function getPlaybackDiagnosticsFilePath(): string {
  return path.join(getDiagnosticsDir(), 'playback-traces.jsonl');
}

function isDiskPersistenceEnabled(): boolean {
  if (customDiagDirForTests) return true;
  return process.env.NODE_ENV !== 'test' && !process.env.VITEST;
}

async function rotateIfNeeded(filePath: string): Promise<void> {
  try {
    const stat = await fs.promises.stat(filePath);
    if (stat.size < MAX_LOG_FILE_BYTES) return;
    const dir = path.dirname(filePath);
    for (let idx = MAX_ROTATED_FILES; idx >= 1; idx -= 1) {
      const src =
        idx === 1 ? filePath : path.join(dir, `playback-traces.${idx - 1}.jsonl`);
      const dst = path.join(dir, `playback-traces.${idx}.jsonl`);
      try {
        await fs.promises.rename(src, dst);
      } catch {
        // ignore missing older rotations
      }
    }
  } catch {
    // file does not exist yet
  }
}

function appendJsonlBestEffort(entry: DiagnosticLogEntry): void {
  if (!isDiskPersistenceEnabled()) return;
  const line = `${JSON.stringify(entry)}\n`;
  pendingAppendChain = pendingAppendChain
    .then(async () => {
      const dir = getDiagnosticsDir();
      const filePath = getPlaybackDiagnosticsFilePath();
      await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
      await rotateIfNeeded(filePath);
      await fs.promises.appendFile(filePath, line, { encoding: 'utf8', mode: 0o600 });
    })
    .catch((err) => {
      logger.debug(
        { err: err instanceof Error ? err.message : String(err) },
        'playback_diagnostics_disk_append_failed'
      );
    });
}

function upsertInMemoryTrace(record: ClientPlaybackTraceRecord): void {
  if (traceRing.has(record.traceId)) {
    traceRing.delete(record.traceId);
  }
  traceRing.set(record.traceId, record);
  while (traceRing.size > MAX_IN_MEMORY_TRACES) {
    const oldestKey = traceRing.keys().next().value;
    if (!oldestKey) break;
    traceRing.delete(oldestKey);
  }
}

function pushInMemorySpan(span: ServerProxySpanRecord): void {
  serverSpanRing.push(span);
  if (serverSpanRing.length > MAX_IN_MEMORY_SPANS) {
    serverSpanRing.shift();
  }
}

function ensureHydratedFromDisk(): void {
  if (hydratedFromDisk || !isDiskPersistenceEnabled()) return;
  hydratedFromDisk = true;
  try {
    const filePath = getPlaybackDiagnosticsFilePath();
    if (!fs.existsSync(filePath)) return;
    const stat = fs.statSync(filePath);
    const maxTailBytes = 2 * 1024 * 1024;
    const startOffset = Math.max(0, stat.size - maxTailBytes);
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(stat.size - startOffset);
      fs.readSync(fd, buf, 0, buf.length, startOffset);
      const raw = buf.toString('utf8');
      const lines = raw.split('\n');
      if (startOffset > 0) lines.shift(); // drop possibly truncated first line
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as DiagnosticLogEntry;
          if (parsed && parsed.kind === 'client_playback_trace' && typeof parsed.traceId === 'string') {
            upsertInMemoryTrace(parsed);
          } else if (parsed && parsed.kind === 'server_proxy_span' && typeof parsed.tsMs === 'number') {
            pushInMemorySpan(parsed);
          }
        } catch {
          // ignore malformed line
        }
      }
    } finally {
      fs.closeSync(fd);
    }
  } catch (err) {
    logger.debug(
      { err: err instanceof Error ? err.message : String(err) },
      'playback_diagnostics_disk_hydrate_failed'
    );
  }
}

export function recordClientPlaybackTrace(payload: PlaybackTracePayload): ClientPlaybackTraceRecord {
  ensureHydratedFromDisk();
  const now = Date.now();
  const existing = traceRing.get(payload.traceId);

  // Merge events monotonically if this is a follow-up update for the same traceId
  const incomingEvents: PlaybackDiagnosticEvent[] = payload.events.map((ev) => ({
    tMs: Math.round(ev.tMs),
    deltaMs: Math.round(ev.deltaMs),
    phase: ev.phase,
    ...(ev.detail ? { detail: ev.detail } : {}),
  }));
  const mergedEvents =
    incomingEvents.length >= (existing?.events.length || 0)
      ? incomingEvents
      : existing?.events || incomingEvents;

  const record: ClientPlaybackTraceRecord = {
    kind: 'client_playback_trace',
    traceId: payload.traceId,
    receivedAt: new Date(now).toISOString(),
    receivedAtMs: now,
    startedAtIso: payload.startedAtIso || existing?.startedAtIso || new Date(now).toISOString(),
    sessionStage: payload.sessionStage,
    outcome: payload.outcome,
    contentType: payload.contentType,
    trigger: payload.trigger,
    channelId: payload.channelId ?? existing?.channelId,
    title: payload.title,
    platform: payload.platform,
    deviceSummary: payload.deviceSummary,
    network: payload.network ?? existing?.network,
    viewport: payload.viewport ?? existing?.viewport,
    trackCount: payload.trackCount,
    initialTrackIndex: payload.initialTrackIndex,
    finalTrackIndex: payload.finalTrackIndex,
    activeTrackLabel: payload.activeTrackLabel ?? existing?.activeTrackLabel,
    sourceHost: sanitizeDiagnosticHost(payload.sourceHost) || existing?.sourceHost,
    proxyEndpoint: payload.proxyEndpoint ?? existing?.proxyEndpoint,
    routeMode: payload.routeMode ?? existing?.routeMode,
    turboEdge: payload.turboEdge ?? existing?.turboEdge,
    turboCache: payload.turboCache ?? existing?.turboCache,
    turboIntegrity: payload.turboIntegrity ?? existing?.turboIntegrity,
    failureReason: payload.failureReason ?? existing?.failureReason,
    resolution: payload.resolution ?? existing?.resolution,
    ttffFromClickMs:
      payload.ttffFromClickMs !== undefined
        ? payload.ttffFromClickMs === null
          ? null
          : Math.round(payload.ttffFromClickMs)
        : existing?.ttffFromClickMs ?? null,
    ttffFromLoadMs:
      payload.ttffFromLoadMs !== undefined
        ? payload.ttffFromLoadMs === null
          ? null
          : Math.round(payload.ttffFromLoadMs)
        : existing?.ttffFromLoadMs ?? null,
    firstPresentedFrameMs:
      payload.firstPresentedFrameMs !== undefined
        ? payload.firstPresentedFrameMs === null
          ? null
          : Math.round(payload.firstPresentedFrameMs)
        : existing?.firstPresentedFrameMs ?? null,
    manifestLoadMs:
      payload.manifestLoadMs !== undefined
        ? payload.manifestLoadMs === null
          ? null
          : Math.round(payload.manifestLoadMs)
        : existing?.manifestLoadMs ?? null,
    levelLoadMs:
      payload.levelLoadMs !== undefined
        ? payload.levelLoadMs === null
          ? null
          : Math.round(payload.levelLoadMs)
        : existing?.levelLoadMs ?? null,
    firstFragLoadMs:
      payload.firstFragLoadMs !== undefined
        ? payload.firstFragLoadMs === null
          ? null
          : Math.round(payload.firstFragLoadMs)
        : existing?.firstFragLoadMs ?? null,
    rebufferCount: Math.max(payload.rebufferCount, existing?.rebufferCount || 0),
    totalRebufferMs: Math.round(Math.max(payload.totalRebufferMs, existing?.totalRebufferMs || 0)),
    failoverCount: Math.max(payload.failoverCount, existing?.failoverCount || 0),
    errorCount: Math.max(payload.errorCount, existing?.errorCount || 0),
    droppedFrames: payload.droppedFrames ?? existing?.droppedFrames,
    totalFrames: payload.totalFrames ?? existing?.totalFrames,
    bufferedAheadSec:
      typeof payload.bufferedAheadSec === 'number'
        ? Number(payload.bufferedAheadSec.toFixed(2))
        : existing?.bufferedAheadSec,
    events: mergedEvents,
  };

  upsertInMemoryTrace(record);
  appendJsonlBestEffort(record);
  return record;
}

export function recordServerProxySpan(input: {
  traceId?: string;
  endpoint: ServerProxySpanRecord['endpoint'];
  method: string;
  isRange: boolean;
  isHead: boolean;
  targetUrlOrHost: string;
  routeMode: string;
  turboEdge: boolean;
  turboCache: string;
  statusCode: number;
  totalMs: number;
  upstreamMs?: number;
  bytes?: number;
  fallbackReason?: string;
}): ServerProxySpanRecord {
  ensureHydratedFromDisk();
  const now = Date.now();
  const span: ServerProxySpanRecord = {
    kind: 'server_proxy_span',
    ts: new Date(now).toISOString(),
    tsMs: now,
    ...(input.traceId ? { traceId: input.traceId.slice(0, 64) } : {}),
    endpoint: input.endpoint,
    method: input.method.toUpperCase().slice(0, 8),
    isRange: Boolean(input.isRange),
    isHead: Boolean(input.isHead),
    sanitizedHost: sanitizeDiagnosticHost(input.targetUrlOrHost) || 'unknown',
    routeMode: (input.routeMode || 'legacy').slice(0, 64),
    turboEdge: Boolean(input.turboEdge),
    turboCache: (input.turboCache || 'none').slice(0, 48),
    statusCode: Math.max(0, Math.round(input.statusCode)),
    totalMs: Math.max(0, Math.round(input.totalMs)),
    ...(typeof input.upstreamMs === 'number' && Number.isFinite(input.upstreamMs)
      ? { upstreamMs: Math.max(0, Math.round(input.upstreamMs)) }
      : {}),
    ...(typeof input.bytes === 'number' && Number.isFinite(input.bytes)
      ? { bytes: Math.max(0, Math.round(input.bytes)) }
      : {}),
    ...(input.fallbackReason ? { fallbackReason: input.fallbackReason.slice(0, 120) } : {}),
  };
  pushInMemorySpan(span);
  appendJsonlBestEffort(span);
  return span;
}

function percentile(sortedValues: number[], p: number): number | null {
  if (sortedValues.length === 0) return null;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.floor((sortedValues.length - 1) * p))
  );
  return sortedValues[idx];
}

export interface PlaybackDiagnosticsQuery {
  hours?: number;
  limit?: number;
  channelFilter?: string;
  contentType?: 'live' | 'vod';
  minTtffMs?: number;
  onlyIssues?: boolean;
}

export interface PlaybackDiagnosticsReport {
  generatedAt: string;
  logFilePath: string;
  windowHours: number;
  summary: {
    totalTraces: number;
    playingTraces: number;
    failedTraces: number;
    abandonedTraces: number;
    ttffFromClickMs: { p50: number | null; p90: number | null; p95: number | null; max: number | null };
    firstPresentedFrameMs: { p50: number | null; p90: number | null; p95: number | null; max: number | null };
    manifestLoadMs: { p50: number | null; p90: number | null };
    firstFragLoadMs: { p50: number | null; p90: number | null };
    tracesWithFailover: number;
    tracesWithRebuffer: number;
    byRouteMode: Record<string, { count: number; p50TtffMs: number | null; failed: number }>;
    byPlatform: Record<string, { count: number; p50TtffMs: number | null }>;
    topFailureReasons: Array<{ reason: string; count: number }>;
    slowestChannels: Array<{
      title: string;
      samples: number;
      p50TtffMs: number | null;
      maxTtffMs: number | null;
      failovers: number;
      rebuffers: number;
      routeModes: string[];
    }>;
  };
  serverSpansSummary: {
    totalSpans: number;
    byRouteMode: Record<string, { count: number; p50Ms: number | null; p95Ms: number | null; errors: number }>;
    recentSlowOrFailedSpans: ServerProxySpanRecord[];
  };
  traces: ClientPlaybackTraceRecord[];
}

export function getPlaybackDiagnosticsDir(): string {
  return getDiagnosticsDir();
}

export function buildPlaybackDiagnosticsReportFromTraces(
  sourceTraces: ClientPlaybackTraceRecord[],
  query: PlaybackDiagnosticsQuery = {}
): PlaybackDiagnosticsReport {
  ensureHydratedFromDisk();
  const windowHours = Math.max(1, Math.min(168, Number(query.hours) || 24));
  const limit = Math.max(1, Math.min(200, Number(query.limit) || 40));
  const cutoffMs = Date.now() - windowHours * 3_600_000;
  const channelQuery = (query.channelFilter || '').trim().toLowerCase();
  const minTtff = typeof query.minTtffMs === 'number' && Number.isFinite(query.minTtffMs) ? query.minTtffMs : 0;

  // Deduplicate by traceId keeping the latest receivedAtMs
  const dedup = new Map<string, ClientPlaybackTraceRecord>();
  for (const t of sourceTraces) {
    const prev = dedup.get(t.traceId);
    if (!prev || t.receivedAtMs >= prev.receivedAtMs) {
      dedup.set(t.traceId, t);
    }
  }

  let filtered = Array.from(dedup.values()).filter((t) => t.receivedAtMs >= cutoffMs);
  if (query.contentType) {
    filtered = filtered.filter((t) => t.contentType === query.contentType);
  }
  if (channelQuery) {
    filtered = filtered.filter(
      (t) =>
        t.title.toLowerCase().includes(channelQuery) ||
        (t.channelId || '').toLowerCase().includes(channelQuery)
    );
  }
  if (minTtff > 0) {
    filtered = filtered.filter((t) => (t.ttffFromClickMs ?? 0) >= minTtff);
  }
  if (query.onlyIssues) {
    filtered = filtered.filter(
      (t) =>
        t.outcome === 'failed' ||
        t.failoverCount > 0 ||
        t.rebufferCount > 0 ||
        t.errorCount > 0 ||
        (t.ttffFromClickMs !== null && t.ttffFromClickMs >= 3000)
    );
  }

  filtered.sort((a, b) => b.receivedAtMs - a.receivedAtMs);

  const ttffVals = filtered
    .map((t) => t.ttffFromClickMs)
    .filter((v): v is number => typeof v === 'number' && v >= 0)
    .sort((a, b) => a - b);
  const frameVals = filtered
    .map((t) => t.firstPresentedFrameMs)
    .filter((v): v is number => typeof v === 'number' && v >= 0)
    .sort((a, b) => a - b);
  const manifestVals = filtered
    .map((t) => t.manifestLoadMs)
    .filter((v): v is number => typeof v === 'number' && v >= 0)
    .sort((a, b) => a - b);
  const fragVals = filtered
    .map((t) => t.firstFragLoadMs)
    .filter((v): v is number => typeof v === 'number' && v >= 0)
    .sort((a, b) => a - b);

  const routeBuckets = new Map<string, { ttffs: number[]; count: number; failed: number }>();
  const platformBuckets = new Map<string, { ttffs: number[]; count: number }>();
  const failureReasons = new Map<string, number>();
  const channelBuckets = new Map<
    string,
    { title: string; ttffs: number[]; samples: number; failovers: number; rebuffers: number; routes: Set<string> }
  >();

  for (const t of filtered) {
    const rKey = t.routeMode || 'unknown';
    const rb = routeBuckets.get(rKey) || { ttffs: [], count: 0, failed: 0 };
    rb.count += 1;
    if (t.outcome === 'failed') rb.failed += 1;
    if (typeof t.ttffFromClickMs === 'number') rb.ttffs.push(t.ttffFromClickMs);
    routeBuckets.set(rKey, rb);

    const pb = platformBuckets.get(t.platform) || { ttffs: [], count: 0 };
    pb.count += 1;
    if (typeof t.ttffFromClickMs === 'number') pb.ttffs.push(t.ttffFromClickMs);
    platformBuckets.set(t.platform, pb);

    if (t.failureReason) {
      failureReasons.set(t.failureReason, (failureReasons.get(t.failureReason) || 0) + 1);
    }

    const chKey = t.title.toLowerCase();
    const cb = channelBuckets.get(chKey) || {
      title: t.title,
      ttffs: [],
      samples: 0,
      failovers: 0,
      rebuffers: 0,
      routes: new Set<string>(),
    };
    cb.samples += 1;
    cb.failovers += t.failoverCount;
    cb.rebuffers += t.rebufferCount;
    cb.routes.add(rKey);
    if (typeof t.ttffFromClickMs === 'number') cb.ttffs.push(t.ttffFromClickMs);
    channelBuckets.set(chKey, cb);
  }

  const byRouteMode: Record<string, { count: number; p50TtffMs: number | null; failed: number }> = {};
  for (const [k, b] of routeBuckets.entries()) {
    b.ttffs.sort((a, c) => a - c);
    byRouteMode[k] = { count: b.count, p50TtffMs: percentile(b.ttffs, 0.5), failed: b.failed };
  }

  const byPlatform: Record<string, { count: number; p50TtffMs: number | null }> = {};
  for (const [k, b] of platformBuckets.entries()) {
    b.ttffs.sort((a, c) => a - c);
    byPlatform[k] = { count: b.count, p50TtffMs: percentile(b.ttffs, 0.5) };
  }

  const slowestChannels = Array.from(channelBuckets.values())
    .map((c) => {
      c.ttffs.sort((a, b) => a - b);
      return {
        title: c.title,
        samples: c.samples,
        p50TtffMs: percentile(c.ttffs, 0.5),
        maxTtffMs: c.ttffs.length > 0 ? c.ttffs[c.ttffs.length - 1] : null,
        failovers: c.failovers,
        rebuffers: c.rebuffers,
        routeModes: Array.from(c.routes),
      };
    })
    .sort((a, b) => (b.p50TtffMs ?? -1) - (a.p50TtffMs ?? -1))
    .slice(0, 15);

  const recentSpans = serverSpanRing.filter((s) => s.tsMs >= cutoffMs);
  const spanRouteBuckets = new Map<string, { ms: number[]; count: number; errors: number }>();
  for (const sp of recentSpans) {
    const sb = spanRouteBuckets.get(sp.routeMode) || { ms: [], count: 0, errors: 0 };
    sb.count += 1;
    if (sp.statusCode >= 400 || sp.statusCode === 0) sb.errors += 1;
    sb.ms.push(sp.totalMs);
    spanRouteBuckets.set(sp.routeMode, sb);
  }
  const spansByRoute: Record<string, { count: number; p50Ms: number | null; p95Ms: number | null; errors: number }> = {};
  for (const [k, b] of spanRouteBuckets.entries()) {
    b.ms.sort((a, c) => a - c);
    spansByRoute[k] = {
      count: b.count,
      p50Ms: percentile(b.ms, 0.5),
      p95Ms: percentile(b.ms, 0.95),
      errors: b.errors,
    };
  }
  const recentSlowOrFailedSpans = recentSpans
    .filter((s) => s.totalMs >= 1200 || s.statusCode >= 400 || Boolean(s.fallbackReason))
    .slice(-30)
    .reverse();

  return {
    generatedAt: new Date().toISOString(),
    logFilePath: getPlaybackDiagnosticsFilePath(),
    windowHours,
    summary: {
      totalTraces: filtered.length,
      playingTraces: filtered.filter((t) => t.outcome === 'playing').length,
      failedTraces: filtered.filter((t) => t.outcome === 'failed').length,
      abandonedTraces: filtered.filter((t) => t.outcome === 'abandoned' || t.outcome === 'switching').length,
      ttffFromClickMs: {
        p50: percentile(ttffVals, 0.5),
        p90: percentile(ttffVals, 0.9),
        p95: percentile(ttffVals, 0.95),
        max: ttffVals.length > 0 ? ttffVals[ttffVals.length - 1] : null,
      },
      firstPresentedFrameMs: {
        p50: percentile(frameVals, 0.5),
        p90: percentile(frameVals, 0.9),
        p95: percentile(frameVals, 0.95),
        max: frameVals.length > 0 ? frameVals[frameVals.length - 1] : null,
      },
      manifestLoadMs: {
        p50: percentile(manifestVals, 0.5),
        p90: percentile(manifestVals, 0.9),
      },
      firstFragLoadMs: {
        p50: percentile(fragVals, 0.5),
        p90: percentile(fragVals, 0.9),
      },
      tracesWithFailover: filtered.filter((t) => t.failoverCount > 0).length,
      tracesWithRebuffer: filtered.filter((t) => t.rebufferCount > 0).length,
      byRouteMode,
      byPlatform,
      topFailureReasons: Array.from(failureReasons.entries())
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
      slowestChannels,
    },
    serverSpansSummary: {
      totalSpans: recentSpans.length,
      byRouteMode: spansByRoute,
      recentSlowOrFailedSpans,
    },
    traces: filtered.slice(0, limit),
  };
}

export function queryPlaybackDiagnostics(query: PlaybackDiagnosticsQuery = {}): PlaybackDiagnosticsReport {
  ensureHydratedFromDisk();
  return buildPlaybackDiagnosticsReportFromTraces(Array.from(traceRing.values()), query);
}

export function formatPlaybackDiagnosticsMarkdown(report: PlaybackDiagnosticsReport): string {
  const s = report.summary;
  const lines: string[] = [
    `# RiffanTV End-to-End Playback Diagnostics (${report.windowHours}h)`,
    `Generated: ${report.generatedAt} | Log file: \`${report.logFilePath}\``,
    '',
    '## 1. Real User Click-to-Play Summary',
    `- Traces: **${s.totalTraces}** (playing: ${s.playingTraces}, failed: ${s.failedTraces}, abandoned/switched: ${s.abandonedTraces})`,
    `- Click -> playing (TTFF): p50=${s.ttffFromClickMs.p50 ?? 'n/a'}ms | p90=${s.ttffFromClickMs.p90 ?? 'n/a'}ms | p95=${s.ttffFromClickMs.p95 ?? 'n/a'}ms | max=${s.ttffFromClickMs.max ?? 'n/a'}ms`,
    `- Click -> first painted frame: p50=${s.firstPresentedFrameMs.p50 ?? 'n/a'}ms | p90=${s.firstPresentedFrameMs.p90 ?? 'n/a'}ms | p95=${s.firstPresentedFrameMs.p95 ?? 'n/a'}ms`,
    `- Manifest load: p50=${s.manifestLoadMs.p50 ?? 'n/a'}ms / p90=${s.manifestLoadMs.p90 ?? 'n/a'}ms | First frag: p50=${s.firstFragLoadMs.p50 ?? 'n/a'}ms / p90=${s.firstFragLoadMs.p90 ?? 'n/a'}ms`,
    `- Failovers: ${s.tracesWithFailover} traces | Rebuffers: ${s.tracesWithRebuffer} traces`,
    '',
    '## 2. Breakdown by Route Mode',
  ];

  const routeEntries = Object.entries(s.byRouteMode);
  if (routeEntries.length === 0) {
    lines.push('- No client traces captured yet.');
  } else {
    for (const [mode, stat] of routeEntries) {
      lines.push(`- \`${mode}\`: count=${stat.count}, p50TTFF=${stat.p50TtffMs ?? 'n/a'}ms, failed=${stat.failed}`);
    }
  }

  lines.push('', '## 3. Slowest Channels');
  if (s.slowestChannels.length === 0) {
    lines.push('- None yet.');
  } else {
    for (const ch of s.slowestChannels) {
      lines.push(
        `- **${ch.title}** (n=${ch.samples}): p50=${ch.p50TtffMs ?? 'n/a'}ms, max=${ch.maxTtffMs ?? 'n/a'}ms, failovers=${ch.failovers}, rebuffers=${ch.rebuffers}, routes=[${ch.routeModes.join(', ')}]`
      );
    }
  }

  if (s.topFailureReasons.length > 0) {
    lines.push('', '## 4. Top Failure Reasons');
    for (const f of s.topFailureReasons) {
      lines.push(`- \`${f.reason}\`: ${f.count}`);
    }
  }

  lines.push('', '## 5. Server Proxy Spans');
  lines.push(`- Total spans in window: ${report.serverSpansSummary.totalSpans}`);
  for (const [mode, stat] of Object.entries(report.serverSpansSummary.byRouteMode)) {
    lines.push(
      `- \`${mode}\`: count=${stat.count}, p50=${stat.p50Ms ?? 'n/a'}ms, p95=${stat.p95Ms ?? 'n/a'}ms, errors=${stat.errors}`
    );
  }
  if (report.serverSpansSummary.recentSlowOrFailedSpans.length > 0) {
    lines.push('', '### Recent Slow / Fallback / Failed Server Spans');
    for (const sp of report.serverSpansSummary.recentSlowOrFailedSpans.slice(0, 15)) {
      lines.push(
        `- [${sp.ts}] ${sp.endpoint} ${sp.method}${sp.isRange ? ' RANGE' : ''} host=\`${sp.sanitizedHost}\` route=\`${sp.routeMode}\` cache=${sp.turboCache} status=${sp.statusCode} total=${sp.totalMs}ms${sp.fallbackReason ? ` fallback=${sp.fallbackReason}` : ''}${sp.traceId ? ` trace=${sp.traceId}` : ''}`
      );
    }
  }

  lines.push('', '## 6. Detailed Click-to-Play Timelines (Latest / Worst)');
  for (const tr of report.traces.slice(0, 15)) {
    lines.push(
      '',
      `### ${tr.title} [\`${tr.traceId}\`] — ${tr.outcome.toUpperCase()} (${tr.contentType}, ${tr.platform})`,
      `- Started: ${tr.startedAtIso} | Trigger: ${tr.trigger} | Track: ${tr.initialTrackIndex}->${tr.finalTrackIndex}/${tr.trackCount} (${tr.activeTrackLabel || 'n/a'})`,
      `- Host: \`${tr.sourceHost || 'n/a'}\` | Route: \`${tr.routeMode || 'unknown'}\` | Edge: ${String(Boolean(tr.turboEdge))} | Cache: ${tr.turboCache || 'none'} | Integrity: ${tr.turboIntegrity || 'none'}`,
      `- Click->Playing: **${tr.ttffFromClickMs ?? 'n/a'}ms** | FirstFrame: **${tr.firstPresentedFrameMs ?? 'n/a'}ms** | Manifest: ${tr.manifestLoadMs ?? 'n/a'}ms | Level: ${tr.levelLoadMs ?? 'n/a'}ms | Frag1: ${tr.firstFragLoadMs ?? 'n/a'}ms | Res: ${tr.resolution || 'n/a'}`,
      `- Rebuffers: ${tr.rebufferCount} (${tr.totalRebufferMs}ms) | Failovers: ${tr.failoverCount} | Errors: ${tr.errorCount}${tr.failureReason ? ` | Failure: \`${tr.failureReason}\`` : ''}`
    );
    if (tr.network) {
      lines.push(
        `- Network: ${tr.network.effectiveType || 'n/a'} downlink=${tr.network.downlinkMbps ?? 'n/a'}Mbps rtt=${tr.network.rttMs ?? 'n/a'}ms | Device: ${tr.deviceSummary}`
      );
    }
    for (const ev of tr.events) {
      const detailStr =
        ev.detail && Object.keys(ev.detail).length > 0 ? ` ${JSON.stringify(ev.detail)}` : '';
      lines.push(`  - \`+${ev.tMs}ms\` (Δ${ev.deltaMs}ms) **${ev.phase}**${detailStr}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

export async function flushPlaybackDiagnosticsDiskWritesForTests(): Promise<void> {
  await pendingAppendChain;
}

export function resetPlaybackDiagnosticsForTests(customDir?: string | null): void {
  traceRing.clear();
  serverSpanRing.length = 0;
  hydratedFromDisk = false;
  customDiagDirForTests = customDir ?? null;
}
