import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BenchmarkChannelGroup,
  ChannelBenchmarkGroupSummary,
  ChannelBenchmarkSnapshot,
  TrackBenchmarkMetrics,
} from '../../src/shared/channelBenchmarkTypes.ts';
import { ENV } from '../config/env.ts';
import { isPostgresReady, pgQuery } from '../db/postgresClient.ts';
import { redisAcquireLock, redisReleaseLock } from '../db/redisClient.ts';
import { logger } from '../utils/logger.ts';
import {
  getLastBenchmarkRunTimestamp,
  runChannelQualityBenchmark,
} from './channelBenchmarkService.ts';
import {
  flushSignalLearningToPersistence,
  formatSignalLearningMarkdown,
  getSignalLearningSnapshot,
  inferLiveContextBucket,
  recordSignalOutcome,
  rememberVodIdentity,
  setSignalLearningDeployId,
} from './signalLearningEngine.ts';
import {
  extractBingetrixEnglishTracks,
  extractMovidyPageTracks,
  findMovidyUrlByTitle,
} from '../extractors/bingetrixMovidy.ts';
import { extractGnulaHdTracks, findGnulaHdUrlByTitle } from '../extractors/gnulaHdExtractor.ts';
import { extractSpanishSeriesTracks } from '../extractors/spanishSeriesExtractor.ts';

export type DeployAuditTriggerType = 'post-deploy' | 'periodic-drift' | 'pre-match' | 'manual';
export type DeployAuditFailureStage =
  | 'auth'
  | 'manifest'
  | 'segment'
  | 'codec'
  | 'viewer_active'
  | 'none';

export interface DeployAuditProviderSummary {
  providerId: string;
  providerName: string;
  tracksTotal: number;
  tracksUp: number;
  tracksDegraded: number;
  tracksDown: number;
  upPct: number;
  p50ManifestMs: number | null;
  p95ManifestMs: number | null;
  p50SegmentMs: number | null;
  topFailureReasons: Array<{ reason: string; count: number }>;
}

export interface DeployAuditDiffSummary {
  previousAuditId: string | null;
  previousDeployId: string | null;
  deltaPlayableChannels: number;
  deltaDownChannels: number;
  deltaP50ManifestMs: number | null;
  newlyDownChannels: Array<{ channelId: string; channelName: string; group: string }>;
  recoveredChannels: Array<{ channelId: string; channelName: string; group: string }>;
  regressedLatencyChannels: Array<{
    channelId: string;
    channelName: string;
    prevMs: number;
    currMs: number;
    deltaMs: number;
  }>;
}

export interface DeployAuditUserCorrelationEntry {
  channelName: string;
  userHits: number;
  userP50TtffMs: number | null;
  userP95TtffMs: number | null;
  userFailovers: number;
  userRebuffers: number;
  auditBestManifestMs: number | null;
  auditBestSegmentMs: number | null;
  auditPlayableTracks: number;
  auditNeedsRemux: boolean;
  diagnosisBucket:
    | 'upstream_slow_or_down'
    | 'vps_remux_bottleneck'
    | 'slot_or_failover_contention'
    | 'client_network_or_decoder'
    | 'healthy';
}

export interface DeployAuditTrackRow {
  channelId: string;
  channelName: string;
  channelGroup: BenchmarkChannelGroup;
  providerId: string;
  trackLabel: string;
  sourceUrl: string;
  isCurrentPrimary: boolean;
  recommendedRank: number;
  score: number;
  status: TrackBenchmarkMetrics['status'];
  httpStatus: number | null;
  failureStage: DeployAuditFailureStage;
  failureReason: string | null;
  manifestMs: number | null;
  segmentMs: number | null;
  throughputKbps: number | null;
  estimatedBitrateKbps: number | null;
  bufferMarginRatio: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  needsRemux: boolean;
  containerValid: boolean | null;
  historicalCuts: number;
  measuredAtMs: number;
}

export interface DeploySignalAuditSummary {
  id: string;
  deployId: string;
  triggerType: DeployAuditTriggerType;
  scope: string;
  status: 'running' | 'completed' | 'failed';
  startedAtMs: number;
  finishedAtMs: number | null;
  durationMs: number | null;
  channelsTotal: number;
  channelsPlayable: number;
  channelsDegraded: number;
  channelsDown: number;
  tracksTotal: number;
  tracksUp: number;
  tracksDegraded: number;
  tracksDown: number;
  p50ManifestMs: number | null;
  p95ManifestMs: number | null;
  p50SegmentMs: number | null;
  p95SegmentMs: number | null;
  betterAlternatives: number;
  providerSummary: Record<string, DeployAuditProviderSummary>;
  groupSummary: ChannelBenchmarkGroupSummary[];
  diffVsPrev: DeployAuditDiffSummary;
  userCorrelation: DeployAuditUserCorrelationEntry[];
  createdAtMs: number;
}

export interface DeploySignalAuditDetail extends DeploySignalAuditSummary {
  markdownReport: string;
  tracks?: DeployAuditTrackRow[];
}

const DEPLOY_AUDIT_DIR_REL = path.join('diagnostics', 'deploy-audits');
const MAX_LOCAL_AUDIT_FILES = 30;
const RETENTION_MAX_ROWS_PG = 120;

let cachedDeployId: string | null = null;
let inFlightAuditPromise: Promise<DeploySignalAuditDetail | null> | null = null;
let bootAuditTimer: ReturnType<typeof setTimeout> | null = null;
let periodicAuditTimer: ReturnType<typeof setInterval> | null = null;
let latestAuditMemoryCache: DeploySignalAuditDetail | null = null;

export function getCurrentDeployId(): string {
  if (cachedDeployId) return cachedDeployId;
  const envId = String(
    process.env.DEPLOY_ID ||
      process.env.GIT_SHA ||
      process.env.SOURCE_COMMIT ||
      process.env.COOLIFY_GIT_COMMIT_SHA ||
      process.env.RAILWAY_GIT_COMMIT_SHA ||
      ''
  ).trim();
  if (envId) {
    cachedDeployId = envId.slice(0, 40);
    return cachedDeployId;
  }

  const hash = crypto.createHash('sha256');
  const candidateFiles = [
    path.resolve(process.cwd(), 'dist-server', 'server.mjs'),
    path.resolve(process.cwd(), 'package.json'),
  ];
  let hashedFile = false;
  for (const filePath of candidateFiles) {
    try {
      const stat = fs.statSync(filePath);
      if (stat.isFile()) {
        hash.update(fs.readFileSync(filePath));
        hashedFile = true;
        break;
      }
    } catch {
      // ignore missing file in dev/test
    }
  }
  if (!hashedFile) {
    hash.update(`${ENV.appVersionName}:${process.env.NODE_ENV || 'dev'}`);
  }
  cachedDeployId = `build-${ENV.appVersionName}-${hash.digest('hex').slice(0, 10)}`;
  return cachedDeployId;
}

export function computePercentile(values: number[], ratio: number): number | null {
  const clean = values.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const idx = Math.min(clean.length - 1, Math.max(0, Math.floor((clean.length - 1) * ratio)));
  return Math.round(clean[idx]);
}

export function classifyTrackFailureStage(track: {
  status: TrackBenchmarkMetrics['status'];
  httpStatus?: number;
  failureReason?: string;
  containerValid?: boolean;
  audioOnly?: boolean;
}): DeployAuditFailureStage {
  const reason = String(track.failureReason || '').toLowerCase();
  if (reason === 'viewer_active_protected') return 'viewer_active';
  if (track.status === 'up') return 'none';
  if (
    track.httpStatus === 401 ||
    track.httpStatus === 403 ||
    track.httpStatus === 451 ||
    track.httpStatus === 458 ||
    track.httpStatus === 512 ||
    /auth|401|403|blocked|512|max_connections|slot/i.test(reason)
  ) {
    return reason.includes('seg') ? 'segment' : 'auth';
  }
  if (
    track.containerValid === false ||
    /segment|seg_|invalid_segment|ts_/i.test(reason)
  ) {
    return 'segment';
  }
  if (track.audioOnly || /codec|hevc|audio_only/i.test(reason)) {
    return 'codec';
  }
  if (track.status === 'down' || track.status === 'degraded' || reason) {
    return 'manifest';
  }
  return 'none';
}

export function detectTrackNeedsRemux(track: {
  videoCodec?: string;
  audioCodec?: string;
  isHevc?: boolean;
}): boolean {
  const audio = String(track.audioCodec || '').toLowerCase();
  const video = String(track.videoCodec || '').toLowerCase();
  if (track.isHevc || /^(?:hev1|hvc1|hevc|h\.?265)/i.test(video)) return true;
  if (/(?:ac-?3|ec-?3|eac3|mp2|mp3|dts|opus)/i.test(audio)) return true;
  return false;
}

export function summarizeAuditProviders(
  tracks: DeployAuditTrackRow[]
): Record<string, DeployAuditProviderSummary> {
  const buckets = new Map<
    string,
    {
      providerName: string;
      tracksTotal: number;
      tracksUp: number;
      tracksDegraded: number;
      tracksDown: number;
      manifestMs: number[];
      segmentMs: number[];
      reasons: Map<string, number>;
    }
  >();

  for (const t of tracks) {
    const key = t.providerId || 'unknown';
    let cur = buckets.get(key);
    if (!cur) {
      cur = {
        providerName: key,
        tracksTotal: 0,
        tracksUp: 0,
        tracksDegraded: 0,
        tracksDown: 0,
        manifestMs: [],
        segmentMs: [],
        reasons: new Map(),
      };
      buckets.set(key, cur);
    }
    cur.tracksTotal += 1;
    if (t.status === 'up') cur.tracksUp += 1;
    else if (t.status === 'degraded') cur.tracksDegraded += 1;
    else if (t.status === 'down') cur.tracksDown += 1;

    if (typeof t.manifestMs === 'number' && t.manifestMs > 0) cur.manifestMs.push(t.manifestMs);
    if (typeof t.segmentMs === 'number' && t.segmentMs > 0) cur.segmentMs.push(t.segmentMs);
    if (t.status !== 'up' && t.failureReason) {
      cur.reasons.set(t.failureReason, (cur.reasons.get(t.failureReason) || 0) + 1);
    }
  }

  const out: Record<string, DeployAuditProviderSummary> = {};
  for (const [providerId, b] of buckets.entries()) {
    const topFailureReasons = Array.from(b.reasons.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b2) => b2.count - a.count)
      .slice(0, 5);
    out[providerId] = {
      providerId,
      providerName: b.providerName,
      tracksTotal: b.tracksTotal,
      tracksUp: b.tracksUp,
      tracksDegraded: b.tracksDegraded,
      tracksDown: b.tracksDown,
      upPct: b.tracksTotal > 0 ? Math.round(((b.tracksUp + b.tracksDegraded) / b.tracksTotal) * 100) : 0,
      p50ManifestMs: computePercentile(b.manifestMs, 0.5),
      p95ManifestMs: computePercentile(b.manifestMs, 0.95),
      p50SegmentMs: computePercentile(b.segmentMs, 0.5),
      topFailureReasons,
    };
  }
  return out;
}

export interface ChannelChannelStateForDiff {
  channelId: string;
  channelName: string;
  group: string;
  playable: boolean;
  bestLatencyMs: number | null;
}

export function computeDeployAuditDiff(
  currentChannels: ChannelChannelStateForDiff[],
  currentP50ManifestMs: number | null,
  previous: {
    auditId: string;
    deployId: string;
    p50ManifestMs: number | null;
    channels: ChannelChannelStateForDiff[];
  } | null
): DeployAuditDiffSummary {
  if (!previous) {
    return {
      previousAuditId: null,
      previousDeployId: null,
      deltaPlayableChannels: 0,
      deltaDownChannels: 0,
      deltaP50ManifestMs: null,
      newlyDownChannels: [],
      recoveredChannels: [],
      regressedLatencyChannels: [],
    };
  }

  const prevMap = new Map(previous.channels.map((c) => [c.channelId, c]));
  const newlyDownChannels: DeployAuditDiffSummary['newlyDownChannels'] = [];
  const recoveredChannels: DeployAuditDiffSummary['recoveredChannels'] = [];
  const regressedLatencyChannels: DeployAuditDiffSummary['regressedLatencyChannels'] = [];

  for (const curr of currentChannels) {
    const prev = prevMap.get(curr.channelId);
    if (!prev) continue;
    if (prev.playable && !curr.playable) {
      newlyDownChannels.push({
        channelId: curr.channelId,
        channelName: curr.channelName,
        group: curr.group,
      });
    } else if (!prev.playable && curr.playable) {
      recoveredChannels.push({
        channelId: curr.channelId,
        channelName: curr.channelName,
        group: curr.group,
      });
    } else if (
      prev.playable &&
      curr.playable &&
      prev.bestLatencyMs !== null &&
      curr.bestLatencyMs !== null &&
      curr.bestLatencyMs - prev.bestLatencyMs >= 1_500
    ) {
      regressedLatencyChannels.push({
        channelId: curr.channelId,
        channelName: curr.channelName,
        prevMs: prev.bestLatencyMs,
        currMs: curr.bestLatencyMs,
        deltaMs: curr.bestLatencyMs - prev.bestLatencyMs,
      });
    }
  }

  regressedLatencyChannels.sort((a, b) => b.deltaMs - a.deltaMs);

  const currPlayable = currentChannels.filter((c) => c.playable).length;
  const prevPlayable = previous.channels.filter((c) => c.playable).length;
  const currDown = currentChannels.length - currPlayable;
  const prevDown = previous.channels.length - prevPlayable;

  return {
    previousAuditId: previous.auditId,
    previousDeployId: previous.deployId,
    deltaPlayableChannels: currPlayable - prevPlayable,
    deltaDownChannels: currDown - prevDown,
    deltaP50ManifestMs:
      currentP50ManifestMs !== null && previous.p50ManifestMs !== null
        ? currentP50ManifestMs - previous.p50ManifestMs
        : null,
    newlyDownChannels: newlyDownChannels.slice(0, 30),
    recoveredChannels: recoveredChannels.slice(0, 30),
    regressedLatencyChannels: regressedLatencyChannels.slice(0, 20),
  };
}

export function classifyCorrelationBucket(input: {
  userP50TtffMs: number | null;
  userFailovers: number;
  userRebuffers: number;
  auditBestManifestMs: number | null;
  auditPlayableTracks: number;
  auditNeedsRemux: boolean;
}): DeployAuditUserCorrelationEntry['diagnosisBucket'] {
  if (input.auditPlayableTracks === 0 || (input.auditBestManifestMs !== null && input.auditBestManifestMs >= 2_500)) {
    return 'upstream_slow_or_down';
  }
  if (input.auditNeedsRemux && input.userP50TtffMs !== null && input.userP50TtffMs >= 4_500) {
    return 'vps_remux_bottleneck';
  }
  if (input.userFailovers >= 2) {
    return 'slot_or_failover_contention';
  }
  if (
    (input.userP50TtffMs !== null && input.userP50TtffMs >= 5_000) ||
    input.userRebuffers >= 2
  ) {
    return 'client_network_or_decoder';
  }
  return 'healthy';
}

export function formatDeployAuditMarkdown(
  summary: DeploySignalAuditSummary,
  tracks: DeployAuditTrackRow[]
): string {
  const lines: string[] = [];
  const createdIso = new Date(summary.createdAtMs).toISOString();
  const playablePct =
    summary.channelsTotal > 0
      ? Math.round((summary.channelsPlayable / summary.channelsTotal) * 100)
      : 0;
  const upTracksPct =
    summary.tracksTotal > 0 ? Math.round((summary.tracksUp / summary.tracksTotal) * 100) : 0;

  lines.push(`# Auditoría Dinámica de Señales (${summary.triggerType})`);
  lines.push(`- **Audit ID**: \`${summary.id}\``);
  lines.push(`- **Deploy ID**: \`${summary.deployId}\``);
  lines.push(`- **Fecha (UTC)**: ${createdIso}`);
  lines.push(`- **Alcance**: \`${summary.scope}\` | **Duración**: ${summary.durationMs ?? 0} ms`);
  lines.push(
    `- **Canales reproducibles**: **${summary.channelsPlayable}/${summary.channelsTotal} (${playablePct}%)** | Degradados: ${summary.channelsDegraded} | Caídos: **${summary.channelsDown}**`
  );
  lines.push(
    `- **Pistas**: UP=${summary.tracksUp} (${upTracksPct}%) | Degradadas=${summary.tracksDegraded} | Caídas=${summary.tracksDown} | Total=${summary.tracksTotal}`
  );
  lines.push(
    `- **Latencia Manifest p50/p95**: ${summary.p50ManifestMs ?? '—'} ms / ${summary.p95ManifestMs ?? '—'} ms | **1er Segmento p50/p95**: ${summary.p50SegmentMs ?? '—'} ms / ${summary.p95SegmentMs ?? '—'} ms`
  );
  lines.push(`- **Canales con mejor alternativa detectada**: ${summary.betterAlternatives}`);
  lines.push('');

  if (summary.groupSummary.length > 0) {
    lines.push('## Resumen por Grupo (Fútbol + TDT)');
    lines.push('| Grupo | Canales | Con señal OK | Pistas totales | Pistas UP | Cortes | Mejor alternativa |');
    lines.push('|---|---:|---:|---:|---:|---:|---:|');
    for (const g of summary.groupSummary) {
      lines.push(
        `| ${g.label} | ${g.channelsCount} | ${g.upChannelsCount} | ${g.tracksCount} | ${g.upTracksCount} | ${g.totalCuts} | ${g.betterAlternativesCount} |`
      );
    }
    lines.push('');
  }

  const providers = Object.values(summary.providerSummary).sort(
    (a, b) => b.tracksTotal - a.tracksTotal
  );
  if (providers.length > 0) {
    lines.push('## Salud por Proveedor');
    lines.push('| Proveedor | Pistas | UP | Deg | Down | % Disp | Manifest p50/p95 | Seg p50 | Top motivos fallo |');
    lines.push('|---|---:|---:|---:|---:|---:|---|---:|---|');
    for (const p of providers) {
      const reasons =
        p.topFailureReasons.map((r) => `${r.reason}(${r.count})`).join(', ') || '—';
      lines.push(
        `| ${p.providerId} | ${p.tracksTotal} | ${p.tracksUp} | ${p.tracksDegraded} | ${p.tracksDown} | ${p.upPct}% | ${p.p50ManifestMs ?? '—'}/${p.p95ManifestMs ?? '—'} ms | ${p.p50SegmentMs ?? '—'} ms | ${reasons} |`
      );
    }
    lines.push('');
  }

  if (summary.diffVsPrev.previousAuditId) {
    lines.push(
      `## Diff vs auditoría anterior (\`${summary.diffVsPrev.previousAuditId}\` · deploy \`${summary.diffVsPrev.previousDeployId}\`)`
    );
    lines.push(
      `- Delta canales reproducibles: ${summary.diffVsPrev.deltaPlayableChannels >= 0 ? '+' : ''}${summary.diffVsPrev.deltaPlayableChannels} | Delta caídos: ${summary.diffVsPrev.deltaDownChannels >= 0 ? '+' : ''}${summary.diffVsPrev.deltaDownChannels} | Delta Manifest p50: ${summary.diffVsPrev.deltaP50ManifestMs === null ? '—' : `${summary.diffVsPrev.deltaP50ManifestMs >= 0 ? '+' : ''}${summary.diffVsPrev.deltaP50ManifestMs} ms`}`
    );
    if (summary.diffVsPrev.newlyDownChannels.length > 0) {
      lines.push(
        `- **Nuevos caídos**: ${summary.diffVsPrev.newlyDownChannels.map((c) => `${c.channelName} (${c.group})`).join(', ')}`
      );
    }
    if (summary.diffVsPrev.recoveredChannels.length > 0) {
      lines.push(
        `- **Recuperados**: ${summary.diffVsPrev.recoveredChannels.map((c) => `${c.channelName} (${c.group})`).join(', ')}`
      );
    }
    if (summary.diffVsPrev.regressedLatencyChannels.length > 0) {
      lines.push(
        `- **Regresiones de latencia (>= +1.5s)**: ${summary.diffVsPrev.regressedLatencyChannels.map((c) => `${c.channelName} (${c.prevMs}ms -> ${c.currMs}ms)`).join(', ')}`
      );
    }
    lines.push('');
  }

  if (summary.userCorrelation.length > 0) {
    lines.push('## Correlación Sonda VPS vs Tráfico Real de Usuarios (24h)');
    lines.push('| Canal | Hits | TTFF usuario p50/p95 | Failovers | Manifest VPS | Remux | Diagnóstico |');
    lines.push('|---|---:|---|---:|---:|---|---|');
    for (const c of summary.userCorrelation.slice(0, 20)) {
      lines.push(
        `| ${c.channelName} | ${c.userHits} | ${c.userP50TtffMs ?? '—'}/${c.userP95TtffMs ?? '—'} ms | ${c.userFailovers} | ${c.auditBestManifestMs ?? '—'} ms | ${c.auditNeedsRemux ? 'sí' : 'no'} | \`${c.diagnosisBucket}\` |`
      );
    }
    lines.push('');
  }

  const problematicTracks = tracks
    .filter((t) => t.status === 'down' || t.status === 'degraded' || (t.manifestMs ?? 0) >= 2_500)
    .sort((a, b) => {
      const rank = (s: TrackBenchmarkMetrics['status']) => (s === 'down' ? 0 : s === 'degraded' ? 1 : 2);
      const rd = rank(a.status) - rank(b.status);
      if (rd !== 0) return rd;
      return (b.manifestMs ?? 0) - (a.manifestMs ?? 0);
    })
    .slice(0, 60);

  if (problematicTracks.length > 0) {
    lines.push('## Top Pistas Lentas o Caídas (Fútbol + TDT)');
    lines.push('| Canal | Grupo | Proveedor | Estado | Etapa | HTTP | Manifest | 1er Seg | Kbps | Códec | Motivo |');
    lines.push('|---|---|---|---|---|---:|---:|---:|---:|---|---|');
    for (const t of problematicTracks) {
      const codecStr = [t.videoCodec, t.audioCodec].filter(Boolean).join('/') || '—';
      lines.push(
        `| ${t.channelName} | ${t.channelGroup} | ${t.providerId} | ${t.status} | ${t.failureStage} | ${t.httpStatus ?? '—'} | ${t.manifestMs ?? '—'} ms | ${t.segmentMs ?? '—'} ms | ${t.throughputKbps ?? '—'} | ${codecStr} | ${t.failureReason || '—'} |`
      );
    }
    lines.push('');
  }

  const learningSnap = getSignalLearningSnapshot();
  if (learningSnap.trackedEntities > 0) {
    lines.push(formatSignalLearningMarkdown(learningSnap));
  }

  return lines.join('\n');
}

async function loadPreviousAuditForDiff(): Promise<{
  auditId: string;
  deployId: string;
  p50ManifestMs: number | null;
  channels: ChannelChannelStateForDiff[];
} | null> {
  if (!isPostgresReady()) return null;
  try {
    const headerRes = await pgQuery<{
      id: string;
      deploy_id: string;
      p50_manifest_ms: number | null;
    }>(
      `SELECT id, deploy_id, p50_manifest_ms
       FROM deploy_signal_audits
       WHERE status = 'completed'
       ORDER BY created_at_ms DESC
       LIMIT 1`
    );
    const prev = headerRes?.rows?.[0];
    if (!prev) return null;

    const trackRes = await pgQuery<{
      channel_id: string;
      channel_name: string;
      channel_group: string;
      status: string;
      manifest_ms: number | null;
    }>(
      `SELECT channel_id, channel_name, channel_group, status, manifest_ms
       FROM deploy_signal_audit_tracks
       WHERE audit_id = $1`,
      [prev.id]
    );

    const byChannel = new Map<string, ChannelChannelStateForDiff>();
    for (const row of trackRes?.rows || []) {
      const existing = byChannel.get(row.channel_id);
      const isUp = row.status === 'up' || row.status === 'degraded';
      const lat = typeof row.manifest_ms === 'number' && row.manifest_ms > 0 ? row.manifest_ms : null;
      if (!existing) {
        byChannel.set(row.channel_id, {
          channelId: row.channel_id,
          channelName: row.channel_name,
          group: row.channel_group,
          playable: isUp,
          bestLatencyMs: isUp ? lat : null,
        });
      } else {
        if (isUp) existing.playable = true;
        if (isUp && lat !== null && (existing.bestLatencyMs === null || lat < existing.bestLatencyMs)) {
          existing.bestLatencyMs = lat;
        }
      }
    }

    return {
      auditId: prev.id,
      deployId: prev.deploy_id,
      p50ManifestMs: prev.p50_manifest_ms,
      channels: Array.from(byChannel.values()),
    };
  } catch (err) {
    logger.warn({ err }, 'deploy_audit_load_prev_failed');
    return null;
  }
}

async function buildUserCorrelationFromPostgres(
  snapshot: ChannelBenchmarkSnapshot
): Promise<DeployAuditUserCorrelationEntry[]> {
  if (!isPostgresReady()) return [];
  try {
    const sinceMs = Date.now() - 24 * 60 * 60 * 1000;
    const res = await pgQuery<{
      title: string;
      hits: string;
      p50_ttff: number | null;
      p95_ttff: number | null;
      failovers: string;
      rebuffers: string;
    }>(
      `SELECT title,
              COUNT(*)::text AS hits,
              ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ttff_from_click_ms))::int AS p50_ttff,
              ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY ttff_from_click_ms))::int AS p95_ttff,
              COALESCE(SUM(failover_count), 0)::text AS failovers,
              COALESCE(SUM(rebuffer_count), 0)::text AS rebuffers
       FROM playback_diagnostic_traces
       WHERE received_at_ms >= $1 AND content_type = 'live'
       GROUP BY title
       ORDER BY COUNT(*) DESC
       LIMIT 30`,
      [sinceMs]
    );

    const byNormName = new Map(
      snapshot.channels.map((ch) => [ch.name.trim().toLowerCase(), ch])
    );

    const entries: DeployAuditUserCorrelationEntry[] = [];
    for (const row of res?.rows || []) {
      const ch = byNormName.get(String(row.title || '').trim().toLowerCase());
      const playableTracks = ch ? ch.tracks.filter((t) => t.status === 'up' || t.status === 'degraded') : [];
      const bestManifest =
        playableTracks.length > 0
          ? Math.min(
              ...playableTracks
                .map((t) => t.manifestMs)
                .filter((n): n is number => typeof n === 'number' && n > 0)
            )
          : Infinity;
      const bestSegment =
        playableTracks.length > 0
          ? Math.min(
              ...playableTracks
                .map((t) => t.segmentMs)
                .filter((n): n is number => typeof n === 'number' && n > 0)
            )
          : Infinity;
      const primaryTrack = ch?.tracks.find((t) => t.isCurrentPrimary) || ch?.tracks[0];
      const auditNeedsRemux = primaryTrack ? detectTrackNeedsRemux(primaryTrack) : false;
      const auditBestManifestMs = Number.isFinite(bestManifest) ? Math.round(bestManifest) : null;
      const auditBestSegmentMs = Number.isFinite(bestSegment) ? Math.round(bestSegment) : null;
      const userHits = Number.parseInt(row.hits, 10) || 0;
      const userFailovers = Number.parseInt(row.failovers, 10) || 0;
      const userRebuffers = Number.parseInt(row.rebuffers, 10) || 0;

      entries.push({
        channelName: row.title,
        userHits,
        userP50TtffMs: row.p50_ttff,
        userP95TtffMs: row.p95_ttff,
        userFailovers,
        userRebuffers,
        auditBestManifestMs,
        auditBestSegmentMs,
        auditPlayableTracks: playableTracks.length,
        auditNeedsRemux,
        diagnosisBucket: classifyCorrelationBucket({
          userP50TtffMs: row.p50_ttff,
          userFailovers,
          userRebuffers,
          auditBestManifestMs,
          auditPlayableTracks: playableTracks.length,
          auditNeedsRemux,
        }),
      });
    }
    return entries;
  } catch (err) {
    logger.warn({ err }, 'deploy_audit_user_correlation_failed');
    return [];
  }
}

function writeDeployAuditDiskBackup(detail: DeploySignalAuditDetail): void {
  try {
    const dir = path.join(ENV.dataDir, DEPLOY_AUDIT_DIR_REL);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(dir, 'latest-audit.md'), detail.markdownReport, { mode: 0o600 });
    fs.writeFileSync(path.join(dir, 'latest-audit.json'), JSON.stringify(detail), { mode: 0o600 });
    fs.writeFileSync(path.join(dir, `${detail.id}.md`), detail.markdownReport, { mode: 0o600 });

    const files = fs
      .readdirSync(dir)
      .filter((f) => f.startsWith('audit-') && f.endsWith('.md'))
      .sort();
    while (files.length > MAX_LOCAL_AUDIT_FILES) {
      const oldest = files.shift();
      if (oldest) {
        fs.rmSync(path.join(dir, oldest), { force: true });
      }
    }
  } catch (err) {
    logger.warn({ err }, 'deploy_audit_disk_backup_failed');
  }
}

async function persistDeployAuditToPostgres(
  detail: DeploySignalAuditDetail,
  tracks: DeployAuditTrackRow[]
): Promise<void> {
  if (!isPostgresReady()) return;
  try {
    await pgQuery(
      `INSERT INTO deploy_signal_audits (
        id, deploy_id, trigger_type, scope, status,
        started_at_ms, finished_at_ms, duration_ms,
        channels_total, channels_playable, channels_degraded, channels_down,
        tracks_total, tracks_up, tracks_degraded, tracks_down,
        p50_manifest_ms, p95_manifest_ms, p50_segment_ms, p95_segment_ms,
        better_alternatives,
        provider_summary_json, group_summary_json, diff_vs_prev_json, user_correlation_json,
        markdown_report, created_at_ms
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8,
        $9, $10, $11, $12,
        $13, $14, $15, $16,
        $17, $18, $19, $20,
        $21,
        $22::jsonb, $23::jsonb, $24::jsonb, $25::jsonb,
        $26, $27
      )
      ON CONFLICT (id) DO UPDATE SET
        status = EXCLUDED.status,
        finished_at_ms = EXCLUDED.finished_at_ms,
        duration_ms = EXCLUDED.duration_ms,
        markdown_report = EXCLUDED.markdown_report`,
      [
        detail.id,
        detail.deployId,
        detail.triggerType,
        detail.scope,
        detail.status,
        detail.startedAtMs,
        detail.finishedAtMs,
        detail.durationMs,
        detail.channelsTotal,
        detail.channelsPlayable,
        detail.channelsDegraded,
        detail.channelsDown,
        detail.tracksTotal,
        detail.tracksUp,
        detail.tracksDegraded,
        detail.tracksDown,
        detail.p50ManifestMs,
        detail.p95ManifestMs,
        detail.p50SegmentMs,
        detail.p95SegmentMs,
        detail.betterAlternatives,
        JSON.stringify(detail.providerSummary),
        JSON.stringify(detail.groupSummary),
        JSON.stringify(detail.diffVsPrev),
        JSON.stringify(detail.userCorrelation),
        detail.markdownReport,
        detail.createdAtMs,
      ]
    );

    // Batch insert tracks in chunks of 80 for low PG round-trip overhead
    const chunkSize = 80;
    for (let i = 0; i < tracks.length; i += chunkSize) {
      const chunk = tracks.slice(i, i + chunkSize);
      const valuesSql: string[] = [];
      const params: unknown[] = [];
      let idx = 1;
      for (const t of chunk) {
        valuesSql.push(
          `($${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++})`
        );
        params.push(
          detail.id,
          t.channelId,
          t.channelName,
          t.channelGroup,
          t.providerId,
          t.trackLabel,
          t.sourceUrl,
          t.isCurrentPrimary,
          t.recommendedRank,
          t.score,
          t.status,
          t.httpStatus,
          t.failureStage,
          t.failureReason,
          t.manifestMs,
          t.segmentMs,
          t.throughputKbps,
          t.estimatedBitrateKbps,
          t.bufferMarginRatio,
          t.videoCodec,
          t.audioCodec,
          t.needsRemux,
          t.containerValid,
          t.historicalCuts,
          t.measuredAtMs
        );
      }
      await pgQuery(
        `INSERT INTO deploy_signal_audit_tracks (
          audit_id, channel_id, channel_name, channel_group, provider_id,
          track_label, source_url, is_current_primary, recommended_rank, score,
          status, http_status, failure_stage, failure_reason,
          manifest_ms, segment_ms, throughput_kbps, estimated_bitrate_kbps, buffer_margin_ratio,
          video_codec, audio_codec, needs_remux, container_valid, historical_cuts, measured_at_ms
        ) VALUES ${valuesSql.join(', ')}
        ON CONFLICT (audit_id, channel_id, source_url) DO NOTHING`,
        params
      );
    }

    // Prune older audits beyond retention window (cascade deletes tracks automatically)
    await pgQuery(
      `DELETE FROM deploy_signal_audits
       WHERE id IN (
         SELECT id FROM deploy_signal_audits
         ORDER BY created_at_ms DESC
         OFFSET $1
       )`,
      [RETENTION_MAX_ROWS_PG]
    ).catch(() => {});
  } catch (err) {
    logger.warn({ err, auditId: detail.id }, 'deploy_audit_pg_persist_failed');
  }
}

async function hasCompletedAuditForDeploy(deployId: string, maxAgeMs: number): Promise<boolean> {
  if (!isPostgresReady()) return false;
  try {
    const res = await pgQuery<{ created_at_ms: string }>(
      `SELECT created_at_ms::text AS created_at_ms
       FROM deploy_signal_audits
       WHERE deploy_id = $1 AND status = 'completed'
       ORDER BY created_at_ms DESC
       LIMIT 1`,
      [deployId]
    );
    const row = res?.rows?.[0];
    if (!row) return false;
    const createdAtMs = Number.parseInt(row.created_at_ms, 10);
    return Number.isFinite(createdAtMs) && Date.now() - createdAtMs < maxAgeMs;
  } catch {
    return false;
  }
}

export async function runDeploySignalAudit(options?: {
  triggerType?: DeployAuditTriggerType;
  group?: BenchmarkChannelGroup | 'all';
  force?: boolean;
}): Promise<DeploySignalAuditDetail | null> {
  if (inFlightAuditPromise) {
    return inFlightAuditPromise;
  }

  const triggerType: DeployAuditTriggerType = options?.triggerType || 'manual';
  const group: BenchmarkChannelGroup | 'all' = options?.group || 'all';
  const deployId = getCurrentDeployId();

  const task = async (): Promise<DeploySignalAuditDetail | null> => {
    if (!options?.force && triggerType === 'post-deploy') {
      const alreadyDone = await hasCompletedAuditForDeploy(deployId, 3 * 60 * 60 * 1000);
      if (alreadyDone) {
        logger.info({ deployId, triggerType }, 'deploy_signal_audit_skipped_already_completed');
        return getLatestDeploySignalAudit();
      }
    }

    const lock = await redisAcquireLock(`deploy-signal-audit:${group}`, 12 * 60 * 1000);
    if (!lock.acquired && !options?.force) {
      logger.info({ deployId, triggerType }, 'deploy_signal_audit_skipped_lock_busy');
      return getLatestDeploySignalAudit();
    }

    const startedAtMs = Date.now();
    const shortRand = crypto.randomBytes(2).toString('hex');
    const stamp = new Date(startedAtMs).toISOString().replace(/[:.]/g, '-');
    const auditId = `audit-${stamp}-${triggerType}-${shortRand}`;

    try {
      const prevAudit = await loadPreviousAuditForDiff();
      const snapshot = await runChannelQualityBenchmark({ group, mode: 'standard' });
      const finishedAtMs = Date.now();
      const durationMs = Math.max(1, finishedAtMs - startedAtMs);

      const tracks: DeployAuditTrackRow[] = [];
      const diffChannelStates: ChannelChannelStateForDiff[] = [];
      const allManifestMs: number[] = [];
      const allSegmentMs: number[] = [];

      let channelsPlayable = 0;
      let channelsDegraded = 0;
      let channelsDown = 0;

      for (const ch of snapshot.channels) {
        const hasUp = ch.upTracks > 0;
        const hasDeg = ch.degradedTracks > 0;
        if (hasUp) channelsPlayable += 1;
        else if (hasDeg) {
          channelsPlayable += 1;
          channelsDegraded += 1;
        } else {
          channelsDown += 1;
        }

        diffChannelStates.push({
          channelId: ch.channelId,
          channelName: ch.name,
          group: ch.group,
          playable: hasUp || hasDeg,
          bestLatencyMs: typeof ch.bestTrackLatencyMs === 'number' ? ch.bestTrackLatencyMs : null,
        });

        for (const tr of ch.tracks) {
          if (typeof tr.manifestMs === 'number' && tr.manifestMs > 0) allManifestMs.push(tr.manifestMs);
          if (typeof tr.segmentMs === 'number' && tr.segmentMs > 0) allSegmentMs.push(tr.segmentMs);
          tracks.push({
            channelId: ch.channelId,
            channelName: ch.name,
            channelGroup: ch.group,
            providerId: tr.providerId,
            trackLabel: tr.label,
            sourceUrl: tr.sourceUrl,
            isCurrentPrimary: tr.isCurrentPrimary,
            recommendedRank: tr.recommendedRank,
            score: tr.score,
            status: tr.status,
            httpStatus: typeof tr.httpStatus === 'number' ? tr.httpStatus : null,
            failureStage: classifyTrackFailureStage(tr),
            failureReason: tr.failureReason || null,
            manifestMs: typeof tr.manifestMs === 'number' ? tr.manifestMs : null,
            segmentMs: typeof tr.segmentMs === 'number' ? tr.segmentMs : null,
            throughputKbps: typeof tr.throughputKbps === 'number' ? tr.throughputKbps : null,
            estimatedBitrateKbps:
              typeof tr.estimatedBitrateKbps === 'number' ? tr.estimatedBitrateKbps : null,
            bufferMarginRatio:
              typeof tr.bufferMarginRatio === 'number' ? tr.bufferMarginRatio : null,
            videoCodec: tr.videoCodec || null,
            audioCodec: tr.audioCodec || null,
            needsRemux: detectTrackNeedsRemux(tr),
            containerValid: typeof tr.containerValid === 'boolean' ? tr.containerValid : null,
            historicalCuts: tr.historicalCuts || 0,
            measuredAtMs: tr.measuredAt || finishedAtMs,
          });
        }
      }

      const p50ManifestMs = computePercentile(allManifestMs, 0.5);
      const p95ManifestMs = computePercentile(allManifestMs, 0.95);
      const p50SegmentMs = computePercentile(allSegmentMs, 0.5);
      const p95SegmentMs = computePercentile(allSegmentMs, 0.95);
      const providerSummary = summarizeAuditProviders(tracks);
      const diffVsPrev = computeDeployAuditDiff(diffChannelStates, p50ManifestMs, prevAudit);
      const userCorrelation = await buildUserCorrelationFromPostgres(snapshot);

      // Feed Live TV audit tracks into closed-loop signal learning
      setSignalLearningDeployId(deployId);
      const liveBucket = inferLiveContextBucket(finishedAtMs);
      for (const tr of tracks) {
        const isUp = tr.status === 'up' || tr.status === 'degraded';
        const isViewerProtected = tr.failureStage === 'viewer_active';
        recordSignalOutcome({
          domain: 'live',
          entityType: 'live_provider',
          entityKey: tr.providerId,
          ok: isUp,
          latencyMs: tr.manifestMs ?? tr.segmentMs ?? 500,
          httpStatus: tr.httpStatus ?? undefined,
          errorMessage: tr.failureReason ?? undefined,
          errorClass: isUp ? 'none' : isViewerProtected ? 'viewer_active_slot_busy' : undefined,
          contextBucket: liveBucket,
          source: 'audit',
          deployId,
          nowMs: finishedAtMs,
        });
      }

      if (ENV.nodeEnv !== 'test' && !process.env.VITEST) {
        let canaryTimer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
          runVodCanaryProbe().catch(() => null),
          new Promise<null>((resolve) => {
            canaryTimer = setTimeout(() => resolve(null), 12_000);
            canaryTimer.unref?.();
          }),
        ]);
        if (canaryTimer) clearTimeout(canaryTimer);
      }
      await flushSignalLearningToPersistence().catch(() => {});

      const summary: DeploySignalAuditSummary = {
        id: auditId,
        deployId,
        triggerType,
        scope: group === 'all' ? 'tdt+football' : group,
        status: 'completed',
        startedAtMs,
        finishedAtMs,
        durationMs,
        channelsTotal: snapshot.totalChannels,
        channelsPlayable,
        channelsDegraded,
        channelsDown,
        tracksTotal: snapshot.totalTracks,
        tracksUp: snapshot.upTracks,
        tracksDegraded: snapshot.degradedTracks,
        tracksDown: snapshot.downTracks,
        p50ManifestMs,
        p95ManifestMs,
        p50SegmentMs,
        p95SegmentMs,
        betterAlternatives: snapshot.betterAlternativesCount,
        providerSummary,
        groupSummary: snapshot.groupSummaries,
        diffVsPrev,
        userCorrelation,
        createdAtMs: finishedAtMs,
      };

      const markdownReport = formatDeployAuditMarkdown(summary, tracks);
      const detail: DeploySignalAuditDetail = {
        ...summary,
        markdownReport,
        tracks,
      };

      latestAuditMemoryCache = detail;
      writeDeployAuditDiskBackup(detail);
      await persistDeployAuditToPostgres(detail, tracks);

      logger.info(
        {
          auditId,
          deployId,
          triggerType,
          durationMs,
          channelsPlayable,
          channelsTotal: summary.channelsTotal,
          channelsDown,
          p50ManifestMs,
          p95ManifestMs,
        },
        'deploy_signal_audit_completed'
      );

      return detail;
    } catch (err) {
      logger.warn({ err, auditId, deployId, triggerType }, 'deploy_signal_audit_failed');
      return null;
    } finally {
      if (lock.acquired) {
        await redisReleaseLock(lock).catch(() => {});
      }
    }
  };

  inFlightAuditPromise = task().finally(() => {
    inFlightAuditPromise = null;
  });
  return inFlightAuditPromise;
}

interface AuditHeaderRow {
  id: string;
  deploy_id: string;
  trigger_type: DeployAuditTriggerType;
  scope: string;
  status: 'running' | 'completed' | 'failed';
  started_at_ms: string;
  finished_at_ms: string | null;
  duration_ms: number | null;
  channels_total: number;
  channels_playable: number;
  channels_degraded: number;
  channels_down: number;
  tracks_total: number;
  tracks_up: number;
  tracks_degraded: number;
  tracks_down: number;
  p50_manifest_ms: number | null;
  p95_manifest_ms: number | null;
  p50_segment_ms: number | null;
  p95_segment_ms: number | null;
  better_alternatives: number;
  provider_summary_json: Record<string, DeployAuditProviderSummary>;
  group_summary_json: ChannelBenchmarkGroupSummary[];
  diff_vs_prev_json: DeployAuditDiffSummary;
  user_correlation_json: DeployAuditUserCorrelationEntry[];
  markdown_report?: string;
  created_at_ms: string;
}

function mapAuditHeaderRow(row: AuditHeaderRow): DeploySignalAuditSummary {
  return {
    id: row.id,
    deployId: row.deploy_id,
    triggerType: row.trigger_type,
    scope: row.scope,
    status: row.status,
    startedAtMs: Number.parseInt(row.started_at_ms, 10) || 0,
    finishedAtMs: row.finished_at_ms ? Number.parseInt(row.finished_at_ms, 10) : null,
    durationMs: row.duration_ms,
    channelsTotal: row.channels_total,
    channelsPlayable: row.channels_playable,
    channelsDegraded: row.channels_degraded,
    channelsDown: row.channels_down,
    tracksTotal: row.tracks_total,
    tracksUp: row.tracks_up,
    tracksDegraded: row.tracks_degraded,
    tracksDown: row.tracks_down,
    p50ManifestMs: row.p50_manifest_ms,
    p95ManifestMs: row.p95_manifest_ms,
    p50SegmentMs: row.p50_segment_ms,
    p95SegmentMs: row.p95_segment_ms,
    betterAlternatives: row.better_alternatives,
    providerSummary: row.provider_summary_json || {},
    groupSummary: Array.isArray(row.group_summary_json) ? row.group_summary_json : [],
    diffVsPrev: row.diff_vs_prev_json || {
      previousAuditId: null,
      previousDeployId: null,
      deltaPlayableChannels: 0,
      deltaDownChannels: 0,
      deltaP50ManifestMs: null,
      newlyDownChannels: [],
      recoveredChannels: [],
      regressedLatencyChannels: [],
    },
    userCorrelation: Array.isArray(row.user_correlation_json) ? row.user_correlation_json : [],
    createdAtMs: Number.parseInt(row.created_at_ms, 10) || 0,
  };
}

export async function listDeploySignalAudits(limit = 20): Promise<DeploySignalAuditSummary[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.round(limit)));
  if (isPostgresReady()) {
    try {
      const res = await pgQuery<AuditHeaderRow>(
        `SELECT id, deploy_id, trigger_type, scope, status,
                started_at_ms::text, finished_at_ms::text, duration_ms,
                channels_total, channels_playable, channels_degraded, channels_down,
                tracks_total, tracks_up, tracks_degraded, tracks_down,
                p50_manifest_ms, p95_manifest_ms, p50_segment_ms, p95_segment_ms,
                better_alternatives, provider_summary_json, group_summary_json,
                diff_vs_prev_json, user_correlation_json, created_at_ms::text
         FROM deploy_signal_audits
         ORDER BY created_at_ms DESC
         LIMIT $1`,
        [safeLimit]
      );
      if (res?.rows) {
        return res.rows.map(mapAuditHeaderRow);
      }
    } catch (err) {
      logger.warn({ err }, 'deploy_audit_list_pg_failed');
    }
  }
  if (latestAuditMemoryCache) {
    const { markdownReport: _md, tracks: _tr, ...summary } = latestAuditMemoryCache;
    return [summary];
  }
  return [];
}

async function loadAuditTracksFromPostgres(
  auditId: string,
  options?: { group?: string; onlyIssues?: boolean }
): Promise<DeployAuditTrackRow[]> {
  if (!isPostgresReady()) return [];
  const conditions: string[] = ['audit_id = $1'];
  const params: unknown[] = [auditId];
  let idx = 2;

  if (options?.group === 'football') {
    conditions.push(`channel_group IN ('laliga_movistar', 'champions', 'dazn')`);
  } else if (options?.group && options.group !== 'all') {
    conditions.push(`channel_group = $${idx++}`);
    params.push(options.group);
  }
  if (options?.onlyIssues) {
    conditions.push(`(status IN ('down', 'degraded') OR manifest_ms >= 2500)`);
  }

  const res = await pgQuery<{
    channel_id: string;
    channel_name: string;
    channel_group: BenchmarkChannelGroup;
    provider_id: string;
    track_label: string;
    source_url: string;
    is_current_primary: boolean;
    recommended_rank: number;
    score: number;
    status: TrackBenchmarkMetrics['status'];
    http_status: number | null;
    failure_stage: DeployAuditFailureStage;
    failure_reason: string | null;
    manifest_ms: number | null;
    segment_ms: number | null;
    throughput_kbps: number | null;
    estimated_bitrate_kbps: number | null;
    buffer_margin_ratio: number | null;
    video_codec: string | null;
    audio_codec: string | null;
    needs_remux: boolean;
    container_valid: boolean | null;
    historical_cuts: number;
    measured_at_ms: string;
  }>(
    `SELECT channel_id, channel_name, channel_group, provider_id,
            track_label, source_url, is_current_primary, recommended_rank, score,
            status, http_status, failure_stage, failure_reason,
            manifest_ms, segment_ms, throughput_kbps, estimated_bitrate_kbps, buffer_margin_ratio,
            video_codec, audio_codec, needs_remux, container_valid, historical_cuts, measured_at_ms::text
     FROM deploy_signal_audit_tracks
     WHERE ${conditions.join(' AND ')}
     ORDER BY channel_group, channel_name, recommended_rank`,
    params
  );

  return (res?.rows || []).map((r) => ({
    channelId: r.channel_id,
    channelName: r.channel_name,
    channelGroup: r.channel_group,
    providerId: r.provider_id,
    trackLabel: r.track_label,
    sourceUrl: r.source_url,
    isCurrentPrimary: r.is_current_primary,
    recommendedRank: r.recommended_rank,
    score: r.score,
    status: r.status,
    httpStatus: r.http_status,
    failureStage: r.failure_stage,
    failureReason: r.failure_reason,
    manifestMs: r.manifest_ms,
    segmentMs: r.segment_ms,
    throughputKbps: r.throughput_kbps,
    estimatedBitrateKbps: r.estimated_bitrate_kbps,
    bufferMarginRatio: r.buffer_margin_ratio,
    videoCodec: r.video_codec,
    audioCodec: r.audio_codec,
    needsRemux: r.needs_remux,
    containerValid: r.container_valid,
    historicalCuts: r.historical_cuts,
    measuredAtMs: Number.parseInt(r.measured_at_ms, 10) || 0,
  }));
}

export async function getLatestDeploySignalAudit(options?: {
  includeTracks?: boolean;
  group?: string;
  onlyIssues?: boolean;
}): Promise<DeploySignalAuditDetail | null> {
  if (isPostgresReady()) {
    try {
      const res = await pgQuery<AuditHeaderRow>(
        `SELECT id, deploy_id, trigger_type, scope, status,
                started_at_ms::text, finished_at_ms::text, duration_ms,
                channels_total, channels_playable, channels_degraded, channels_down,
                tracks_total, tracks_up, tracks_degraded, tracks_down,
                p50_manifest_ms, p95_manifest_ms, p50_segment_ms, p95_segment_ms,
                better_alternatives, provider_summary_json, group_summary_json,
                diff_vs_prev_json, user_correlation_json, markdown_report, created_at_ms::text
         FROM deploy_signal_audits
         ORDER BY created_at_ms DESC
         LIMIT 1`
      );
      const row = res?.rows?.[0];
      if (row) {
        const tracks = options?.includeTracks
          ? await loadAuditTracksFromPostgres(row.id, options)
          : undefined;
        return {
          ...mapAuditHeaderRow(row),
          markdownReport: row.markdown_report || '',
          ...(tracks ? { tracks } : {}),
        };
      }
    } catch (err) {
      logger.warn({ err }, 'deploy_audit_latest_pg_failed');
    }
  }

  if (latestAuditMemoryCache) {
    return latestAuditMemoryCache;
  }

  try {
    const diskPath = path.join(ENV.dataDir, DEPLOY_AUDIT_DIR_REL, 'latest-audit.json');
    if (fs.existsSync(diskPath)) {
      const raw = JSON.parse(fs.readFileSync(diskPath, 'utf8')) as DeploySignalAuditDetail;
      latestAuditMemoryCache = raw;
      return raw;
    }
  } catch {
    // ignore missing or corrupt disk backup
  }
  return null;
}

export async function getDeploySignalAuditById(
  auditId: string,
  options?: { includeTracks?: boolean; group?: string; onlyIssues?: boolean }
): Promise<DeploySignalAuditDetail | null> {
  const cleanId = String(auditId || '').trim();
  if (!cleanId) return null;
  if (isPostgresReady()) {
    try {
      const res = await pgQuery<AuditHeaderRow>(
        `SELECT id, deploy_id, trigger_type, scope, status,
                started_at_ms::text, finished_at_ms::text, duration_ms,
                channels_total, channels_playable, channels_degraded, channels_down,
                tracks_total, tracks_up, tracks_degraded, tracks_down,
                p50_manifest_ms, p95_manifest_ms, p50_segment_ms, p95_segment_ms,
                better_alternatives, provider_summary_json, group_summary_json,
                diff_vs_prev_json, user_correlation_json, markdown_report, created_at_ms::text
         FROM deploy_signal_audits
         WHERE id = $1
         LIMIT 1`,
        [cleanId]
      );
      const row = res?.rows?.[0];
      if (row) {
        const tracks = options?.includeTracks
          ? await loadAuditTracksFromPostgres(row.id, options)
          : undefined;
        return {
          ...mapAuditHeaderRow(row),
          markdownReport: row.markdown_report || '',
          ...(tracks ? { tracks } : {}),
        };
      }
    } catch (err) {
      logger.warn({ err, auditId: cleanId }, 'deploy_audit_by_id_pg_failed');
    }
  }
  if (latestAuditMemoryCache && latestAuditMemoryCache.id === cleanId) {
    return latestAuditMemoryCache;
  }
  return null;
}

export function isDeploySignalAuditRunning(): boolean {
  return Boolean(inFlightAuditPromise);
}

export function startDeploySignalAuditScheduler(options?: {
  bootDelayMs?: number;
  periodicIntervalMs?: number;
}): void {
  if (ENV.nodeEnv === 'test' || process.env.DISABLE_DEPLOY_SIGNAL_AUDIT === '1') return;
  stopDeploySignalAuditScheduler();

  const bootDelayMs = Math.max(15_000, options?.bootDelayMs ?? 70_000);
  const periodicIntervalMs = Math.max(30 * 60 * 1000, options?.periodicIntervalMs ?? 3 * 60 * 60 * 1000);

  bootAuditTimer = setTimeout(() => {
    bootAuditTimer = null;
    const lastBenchAt = getLastBenchmarkRunTimestamp();
    const isBenchmarkStale = !lastBenchAt || Date.now() - lastBenchAt > 2 * 60 * 60 * 1000;
    void runDeploySignalAudit({
      triggerType: 'post-deploy',
      group: 'all',
      force: isBenchmarkStale,
    }).catch((err) => logger.warn({ err }, 'post_deploy_signal_audit_error'));
  }, bootDelayMs);
  bootAuditTimer.unref?.();

  periodicAuditTimer = setInterval(() => {
    void runDeploySignalAudit({
      triggerType: 'periodic-drift',
      group: 'all',
      force: true,
    }).catch((err) => logger.warn({ err }, 'periodic_deploy_signal_audit_error'));
  }, periodicIntervalMs);
  periodicAuditTimer.unref?.();
}

export function stopDeploySignalAuditScheduler(): void {
  if (bootAuditTimer) {
    clearTimeout(bootAuditTimer);
    bootAuditTimer = null;
  }
  if (periodicAuditTimer) {
    clearInterval(periodicAuditTimer);
    periodicAuditTimer = null;
  }
}

export interface VodCanaryProbeItem {
  extractor: 'movidy' | 'gnula' | 'seriesmetro' | 'bingetrix';
  target: string;
  ok: boolean;
  tracksCount: number;
  latencyMs: number;
  canonicalUrl?: string;
  error?: string;
}

export interface VodCanaryProbeReport {
  ranAtMs: number;
  durationMs: number;
  results: VodCanaryProbeItem[];
}

export async function runVodCanaryProbe(): Promise<VodCanaryProbeReport> {
  const startedAtMs = Date.now();
  const deployId = getCurrentDeployId();
  setSignalLearningDeployId(deployId);

  const probeMovidy = async (): Promise<VodCanaryProbeItem> => {
    const t0 = Date.now();
    try {
      const url = await findMovidyUrlByTitle('In Time', '2011', {
        titleHints: ['In Time'],
        expectedMediaType: 'movie',
      });
      const tracks = url
        ? await extractMovidyPageTracks(url, {
            expectedYear: '2011',
            requireMovieOnly: true,
            expectedTitleHints: ['In Time'],
          })
        : [];
      const latencyMs = Math.max(1, Date.now() - t0);
      const ok = tracks.length > 0;
      if (ok && url) {
        rememberVodIdentity({
          mediaType: 'movie',
          tmdbId: '49530',
          sourceFamily: 'movidy',
          canonicalUrl: url,
          verifiedLangs: tracks.map((t) => String(t.lang || '')).filter(Boolean),
        });
      }
      recordSignalOutcome({
        domain: 'vod',
        entityType: 'vod_extractor',
        entityKey: 'movidy',
        ok,
        latencyMs,
        errorClass: ok ? 'none' : 'manifest_invalid',
        source: 'canary',
        deployId,
      });
      return {
        extractor: 'movidy',
        target: 'In Time (49530)',
        ok,
        tracksCount: tracks.length,
        latencyMs,
        ...(url ? { canonicalUrl: url } : {}),
      };
    } catch (err) {
      const latencyMs = Math.max(1, Date.now() - t0);
      const msg = err instanceof Error ? err.message : String(err || 'error');
      recordSignalOutcome({
        domain: 'vod',
        entityType: 'vod_extractor',
        entityKey: 'movidy',
        ok: false,
        latencyMs,
        errorMessage: msg,
        source: 'canary',
        deployId,
      });
      return {
        extractor: 'movidy',
        target: 'In Time (49530)',
        ok: false,
        tracksCount: 0,
        latencyMs,
        error: msg,
      };
    }
  };

  const probeGnula = async (): Promise<VodCanaryProbeItem> => {
    const t0 = Date.now();
    try {
      const url = await findGnulaHdUrlByTitle(['Oppenheimer'], '2023', {
        titleHints: ['Oppenheimer'],
        expectedMediaType: 'movie',
      });
      const tracks = url
        ? await extractGnulaHdTracks(url, {
            expectedYear: '2023',
            expectedTitleHints: ['Oppenheimer'],
            mediaType: 'movie',
            tmdbId: '872585',
          })
        : [];
      const latencyMs = Math.max(1, Date.now() - t0);
      const ok = tracks.length > 0;
      recordSignalOutcome({
        domain: 'vod',
        entityType: 'vod_extractor',
        entityKey: 'gnula',
        ok,
        latencyMs,
        errorClass: ok ? 'none' : 'manifest_invalid',
        source: 'canary',
        deployId,
      });
      return {
        extractor: 'gnula',
        target: 'Oppenheimer (872585)',
        ok,
        tracksCount: tracks.length,
        latencyMs,
        ...(url ? { canonicalUrl: url } : {}),
      };
    } catch (err) {
      const latencyMs = Math.max(1, Date.now() - t0);
      const msg = err instanceof Error ? err.message : String(err || 'error');
      recordSignalOutcome({
        domain: 'vod',
        entityType: 'vod_extractor',
        entityKey: 'gnula',
        ok: false,
        latencyMs,
        errorMessage: msg,
        source: 'canary',
        deployId,
      });
      return {
        extractor: 'gnula',
        target: 'Oppenheimer (872585)',
        ok: false,
        tracksCount: 0,
        latencyMs,
        error: msg,
      };
    }
  };

  const probeSeriesMetro = async (): Promise<VodCanaryProbeItem> => {
    const t0 = Date.now();
    try {
      const tracks = await extractSpanishSeriesTracks({
        tmdbId: '66732',
        mediaType: 'tv',
        season: 1,
        episode: 1,
        titleHints: ['Stranger Things'],
      });
      const latencyMs = Math.max(1, Date.now() - t0);
      const ok = tracks.length > 0;
      recordSignalOutcome({
        domain: 'vod',
        entityType: 'vod_extractor',
        entityKey: 'seriesmetro',
        ok,
        latencyMs,
        errorClass: ok ? 'none' : 'manifest_invalid',
        source: 'canary',
        deployId,
      });
      return {
        extractor: 'seriesmetro',
        target: 'Stranger Things S01E01 (66732)',
        ok,
        tracksCount: tracks.length,
        latencyMs,
      };
    } catch (err) {
      const latencyMs = Math.max(1, Date.now() - t0);
      const msg = err instanceof Error ? err.message : String(err || 'error');
      recordSignalOutcome({
        domain: 'vod',
        entityType: 'vod_extractor',
        entityKey: 'seriesmetro',
        ok: false,
        latencyMs,
        errorMessage: msg,
        source: 'canary',
        deployId,
      });
      return {
        extractor: 'seriesmetro',
        target: 'Stranger Things S01E01 (66732)',
        ok: false,
        tracksCount: 0,
        latencyMs,
        error: msg,
      };
    }
  };

  const probeBingetrix = async (): Promise<VodCanaryProbeItem> => {
    const t0 = Date.now();
    try {
      const tracks = await extractBingetrixEnglishTracks({
        tmdbId: '872585',
        mediaType: 'movie',
      });
      const latencyMs = Math.max(1, Date.now() - t0);
      const ok = tracks.length > 0;
      recordSignalOutcome({
        domain: 'vod',
        entityType: 'vod_extractor',
        entityKey: 'bingetrix',
        ok,
        latencyMs,
        errorClass: ok ? 'none' : 'manifest_invalid',
        source: 'canary',
        deployId,
      });
      return {
        extractor: 'bingetrix',
        target: 'Oppenheimer (872585)',
        ok,
        tracksCount: tracks.length,
        latencyMs,
      };
    } catch (err) {
      const latencyMs = Math.max(1, Date.now() - t0);
      const msg = err instanceof Error ? err.message : String(err || 'error');
      recordSignalOutcome({
        domain: 'vod',
        entityType: 'vod_extractor',
        entityKey: 'bingetrix',
        ok: false,
        latencyMs,
        errorMessage: msg,
        source: 'canary',
        deployId,
      });
      return {
        extractor: 'bingetrix',
        target: 'Oppenheimer (872585)',
        ok: false,
        tracksCount: 0,
        latencyMs,
        error: msg,
      };
    }
  };

  const primaryBatch = await Promise.all([probeMovidy(), probeGnula()]);
  const secondaryBatch = await Promise.all([probeBingetrix(), probeSeriesMetro()]);
  const results = [...primaryBatch, ...secondaryBatch];

  await flushSignalLearningToPersistence().catch(() => {});

  return {
    ranAtMs: Date.now(),
    durationMs: Math.max(1, Date.now() - startedAtMs),
    results,
  };
}
