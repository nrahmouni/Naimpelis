import fs from 'node:fs';
import path from 'node:path';
import { getPostgresPool, isPostgresReady } from '../db/postgresClient.ts';
import { logger } from '../utils/logger.ts';
import {
  buildPlaybackDiagnosticsReportFromTraces,
  formatPlaybackDiagnosticsMarkdown,
  getPlaybackDiagnosticsDir,
  queryPlaybackDiagnostics,
  type ClientPlaybackTraceRecord,
  type PlaybackDiagnosticsQuery,
  type PlaybackDiagnosticsReport,
} from './playbackDiagnosticLog.ts';

export type DiagnosticReportTrigger = 'auto-hourly' | 'auto-daily' | 'manual' | 'shutdown';

export interface SavedPlaybackDiagnosticReportSummary {
  id: string;
  triggerType: DiagnosticReportTrigger;
  windowHours: number;
  createdAt: string;
  createdAtMs: number;
  totalTraces: number;
  playingTraces: number;
  failedTraces: number;
  p50TtffMs: number | null;
  p90TtffMs: number | null;
  p95TtffMs: number | null;
  p50FirstFrameMs: number | null;
  tracesWithFailover: number;
  tracesWithRebuffer: number;
  storage: 'postgres' | 'disk' | 'postgres+disk';
}

export interface SavedPlaybackDiagnosticReport extends SavedPlaybackDiagnosticReportSummary {
  report: PlaybackDiagnosticsReport;
  markdown: string;
}

const MAX_DISK_REPORTS = 48;
const POSTGRES_RETENTION_DAYS = 30;
const REPORT_ID_RE = /^rep-[a-zA-Z0-9_-]{8,80}$/;

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let initialSnapshotTimer: ReturnType<typeof setTimeout> | null = null;
let lastAutoReportAtMs = 0;
let lastSavedTraceTimestampMs = 0;

function getReportsDir(): string {
  return path.join(getPlaybackDiagnosticsDir(), 'reports');
}

function isDiskPersistenceAllowed(): boolean {
  // Allow disk persistence in prod/dev, and in tests when custom test dir is set (non-default path)
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) return true;
  const defaultDir = path.join(path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data')), 'diagnostics');
  return getPlaybackDiagnosticsDir() !== defaultDir;
}

function makeReportId(triggerType: DiagnosticReportTrigger, nowMs: number): string {
  const stamp = new Date(nowMs)
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('Z', 'Z');
  const rand = Math.random().toString(36).slice(2, 6);
  return `rep-${stamp}-${triggerType}-${rand}`;
}

export async function persistPlaybackTraceToPostgres(
  record: ClientPlaybackTraceRecord
): Promise<boolean> {
  if (!isPostgresReady()) return false;
  const pool = getPostgresPool();
  if (!pool) return false;
  try {
    await pool.query(
      `INSERT INTO playback_diagnostic_traces (
        trace_id, started_at_iso, received_at_ms, session_stage, outcome,
        content_type, trigger, channel_id, title, platform, route_mode,
        turbo_edge, turbo_cache, source_host, ttff_from_click_ms,
        first_presented_frame_ms, manifest_load_ms, first_frag_load_ms,
        rebuffer_count, total_rebuffer_ms, failover_count, error_count,
        failure_reason, resolution, payload_json
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10, $11,
        $12, $13, $14, $15,
        $16, $17, $18,
        $19, $20, $21, $22,
        $23, $24, $25::jsonb
      )
      ON CONFLICT (trace_id) DO UPDATE SET
        received_at_ms = EXCLUDED.received_at_ms,
        session_stage = EXCLUDED.session_stage,
        outcome = EXCLUDED.outcome,
        route_mode = COALESCE(EXCLUDED.route_mode, playback_diagnostic_traces.route_mode),
        turbo_edge = EXCLUDED.turbo_edge OR playback_diagnostic_traces.turbo_edge,
        turbo_cache = COALESCE(EXCLUDED.turbo_cache, playback_diagnostic_traces.turbo_cache),
        source_host = COALESCE(EXCLUDED.source_host, playback_diagnostic_traces.source_host),
        ttff_from_click_ms = COALESCE(EXCLUDED.ttff_from_click_ms, playback_diagnostic_traces.ttff_from_click_ms),
        first_presented_frame_ms = COALESCE(EXCLUDED.first_presented_frame_ms, playback_diagnostic_traces.first_presented_frame_ms),
        manifest_load_ms = COALESCE(EXCLUDED.manifest_load_ms, playback_diagnostic_traces.manifest_load_ms),
        first_frag_load_ms = COALESCE(EXCLUDED.first_frag_load_ms, playback_diagnostic_traces.first_frag_load_ms),
        rebuffer_count = GREATEST(EXCLUDED.rebuffer_count, playback_diagnostic_traces.rebuffer_count),
        total_rebuffer_ms = GREATEST(EXCLUDED.total_rebuffer_ms, playback_diagnostic_traces.total_rebuffer_ms),
        failover_count = GREATEST(EXCLUDED.failover_count, playback_diagnostic_traces.failover_count),
        error_count = GREATEST(EXCLUDED.error_count, playback_diagnostic_traces.error_count),
        failure_reason = COALESCE(EXCLUDED.failure_reason, playback_diagnostic_traces.failure_reason),
        resolution = COALESCE(EXCLUDED.resolution, playback_diagnostic_traces.resolution),
        payload_json = EXCLUDED.payload_json`,
      [
        record.traceId,
        record.startedAtIso,
        record.receivedAtMs,
        record.sessionStage,
        record.outcome,
        record.contentType,
        record.trigger,
        record.channelId ?? null,
        record.title,
        record.platform,
        record.routeMode ?? null,
        Boolean(record.turboEdge),
        record.turboCache ?? null,
        record.sourceHost ?? null,
        record.ttffFromClickMs,
        record.firstPresentedFrameMs,
        record.manifestLoadMs,
        record.firstFragLoadMs,
        record.rebufferCount,
        record.totalRebufferMs,
        record.failoverCount,
        record.errorCount,
        record.failureReason ?? null,
        record.resolution ?? null,
        JSON.stringify(record),
      ]
    );
    return true;
  } catch (err) {
    logger.debug(
      { err: err instanceof Error ? err.message : String(err) },
      'playback_diagnostic_trace_pg_upsert_failed'
    );
    return false;
  }
}

export async function queryPlaybackDiagnosticsWithDatabase(
  query: PlaybackDiagnosticsQuery = {}
): Promise<PlaybackDiagnosticsReport> {
  const localReport = queryPlaybackDiagnostics(query);
  if (!isPostgresReady()) return localReport;
  const pool = getPostgresPool();
  if (!pool) return localReport;

  const windowHours = Math.max(1, Math.min(168, Number(query.hours) || 24));
  const cutoffMs = Date.now() - windowHours * 3_600_000;
  try {
    const res = await pool.query<{ payload_json: ClientPlaybackTraceRecord }>(
      `SELECT payload_json
       FROM playback_diagnostic_traces
       WHERE received_at_ms >= $1
       ORDER BY received_at_ms DESC
       LIMIT 1500`,
      [cutoffMs]
    );
    if (!res.rows || res.rows.length === 0) {
      return localReport;
    }
    const dbTraces = res.rows
      .map((r) => r.payload_json)
      .filter((t): t is ClientPlaybackTraceRecord => Boolean(t && typeof t.traceId === 'string'));
    return buildPlaybackDiagnosticsReportFromTraces([...dbTraces, ...localReport.traces], query);
  } catch (err) {
    logger.debug(
      { err: err instanceof Error ? err.message : String(err) },
      'playback_diagnostic_traces_pg_query_fallback'
    );
    return localReport;
  }
}

async function writeReportToDisk(saved: SavedPlaybackDiagnosticReport): Promise<boolean> {
  if (!isDiskPersistenceAllowed()) return false;
  try {
    const dir = getReportsDir();
    await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
    const jsonPath = path.join(dir, `${saved.id}.json`);
    const mdPath = path.join(dir, `${saved.id}.md`);
    const latestMdPath = path.join(dir, 'latest-report.md');

    const tmpJson = `${jsonPath}.tmp`;
    await fs.promises.writeFile(tmpJson, JSON.stringify(saved), { encoding: 'utf8', mode: 0o600 });
    await fs.promises.rename(tmpJson, jsonPath);

    const tmpMd = `${mdPath}.tmp`;
    await fs.promises.writeFile(tmpMd, saved.markdown, { encoding: 'utf8', mode: 0o600 });
    await fs.promises.rename(tmpMd, mdPath);

    const tmpLatest = `${latestMdPath}.tmp`;
    await fs.promises.writeFile(tmpLatest, saved.markdown, { encoding: 'utf8', mode: 0o600 });
    await fs.promises.rename(tmpLatest, latestMdPath);

    // Prune older disk reports beyond MAX_DISK_REPORTS
    const entries = await fs.promises.readdir(dir);
    const jsonFiles = entries
      .filter((name) => name.startsWith('rep-') && name.endsWith('.json'))
      .sort()
      .reverse();
    for (const stale of jsonFiles.slice(MAX_DISK_REPORTS)) {
      const base = stale.slice(0, -'.json'.length);
      await fs.promises.unlink(path.join(dir, stale)).catch(() => {});
      await fs.promises.unlink(path.join(dir, `${base}.md`)).catch(() => {});
    }
    return true;
  } catch (err) {
    logger.debug(
      { err: err instanceof Error ? err.message : String(err) },
      'playback_diagnostic_report_disk_save_failed'
    );
    return false;
  }
}

async function pruneOldPostgresDiagnostics(): Promise<void> {
  if (!isPostgresReady()) return;
  const pool = getPostgresPool();
  if (!pool) return;
  const cutoffMs = Date.now() - POSTGRES_RETENTION_DAYS * 86_400_000;
  try {
    await pool.query('DELETE FROM playback_diagnostic_traces WHERE received_at_ms < $1', [cutoffMs]);
    await pool.query('DELETE FROM playback_diagnostic_reports WHERE created_at_ms < $1', [cutoffMs]);
  } catch (err) {
    logger.debug(
      { err: err instanceof Error ? err.message : String(err) },
      'playback_diagnostic_pg_prune_failed'
    );
  }
}

export async function generateAndSavePlaybackDiagnosticReport(opts: {
  triggerType: DiagnosticReportTrigger;
  windowHours?: number;
  limit?: number;
  onlyIfTracesPresent?: boolean;
}): Promise<SavedPlaybackDiagnosticReport | null> {
  const windowHours = Math.max(1, Math.min(168, Number(opts.windowHours) || 24));
  const limit = Math.max(10, Math.min(100, Number(opts.limit) || 40));
  const report = await queryPlaybackDiagnosticsWithDatabase({ hours: windowHours, limit });

  if (opts.onlyIfTracesPresent && report.summary.totalTraces === 0) {
    return null;
  }

  const nowMs = Date.now();
  const id = makeReportId(opts.triggerType, nowMs);
  const markdown = formatPlaybackDiagnosticsMarkdown(report);
  const s = report.summary;

  let savedToPg = false;
  if (isPostgresReady()) {
    const pool = getPostgresPool();
    if (pool) {
      try {
        await pool.query(
          `INSERT INTO playback_diagnostic_reports (
            id, trigger_type, window_hours, total_traces, playing_traces, failed_traces,
            p50_ttff_ms, p90_ttff_ms, p95_ttff_ms, p50_first_frame_ms,
            traces_with_failover, traces_with_rebuffer, summary_json, markdown_report, created_at_ms
          ) VALUES (
            $1, $2, $3, $4, $5, $6,
            $7, $8, $9, $10,
            $11, $12, $13::jsonb, $14, $15
          )`,
          [
            id,
            opts.triggerType,
            windowHours,
            s.totalTraces,
            s.playingTraces,
            s.failedTraces,
            s.ttffFromClickMs.p50,
            s.ttffFromClickMs.p90,
            s.ttffFromClickMs.p95,
            s.firstPresentedFrameMs.p50,
            s.tracesWithFailover,
            s.tracesWithRebuffer,
            JSON.stringify(report),
            markdown,
            nowMs,
          ]
        );
        savedToPg = true;
      } catch (err) {
        logger.warn(
          { err: err instanceof Error ? err.message : String(err) },
          'playback_diagnostic_report_pg_insert_failed'
        );
      }
    }
  }

  const baseRecord: SavedPlaybackDiagnosticReport = {
    id,
    triggerType: opts.triggerType,
    windowHours,
    createdAt: new Date(nowMs).toISOString(),
    createdAtMs: nowMs,
    totalTraces: s.totalTraces,
    playingTraces: s.playingTraces,
    failedTraces: s.failedTraces,
    p50TtffMs: s.ttffFromClickMs.p50,
    p90TtffMs: s.ttffFromClickMs.p90,
    p95TtffMs: s.ttffFromClickMs.p95,
    p50FirstFrameMs: s.firstPresentedFrameMs.p50,
    tracesWithFailover: s.tracesWithFailover,
    tracesWithRebuffer: s.tracesWithRebuffer,
    storage: savedToPg ? 'postgres+disk' : 'disk',
    report,
    markdown,
  };

  const savedToDisk = await writeReportToDisk(baseRecord);
  baseRecord.storage = savedToPg && savedToDisk ? 'postgres+disk' : savedToPg ? 'postgres' : 'disk';

  if (report.traces.length > 0) {
    lastSavedTraceTimestampMs = Math.max(lastSavedTraceTimestampMs, report.traces[0].receivedAtMs);
  }
  lastAutoReportAtMs = nowMs;

  if (opts.triggerType !== 'manual') {
    void pruneOldPostgresDiagnostics();
  }

  logger.info(
    {
      reportId: id,
      triggerType: opts.triggerType,
      totalTraces: s.totalTraces,
      p50TtffMs: s.ttffFromClickMs.p50,
      storage: baseRecord.storage,
    },
    'playback_diagnostic_report_saved'
  );
  return baseRecord;
}

export async function listSavedPlaybackReports(
  limit = 30
): Promise<SavedPlaybackDiagnosticReportSummary[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.round(Number(limit) || 30)));

  if (isPostgresReady()) {
    const pool = getPostgresPool();
    if (pool) {
      try {
        const res = await pool.query<{
          id: string;
          trigger_type: DiagnosticReportTrigger;
          window_hours: number;
          total_traces: number;
          playing_traces: number;
          failed_traces: number;
          p50_ttff_ms: number | null;
          p90_ttff_ms: number | null;
          p95_ttff_ms: number | null;
          p50_first_frame_ms: number | null;
          traces_with_failover: number;
          traces_with_rebuffer: number;
          created_at_ms: string | number;
        }>(
          `SELECT id, trigger_type, window_hours, total_traces, playing_traces, failed_traces,
                  p50_ttff_ms, p90_ttff_ms, p95_ttff_ms, p50_first_frame_ms,
                  traces_with_failover, traces_with_rebuffer, created_at_ms
           FROM playback_diagnostic_reports
           ORDER BY created_at_ms DESC
           LIMIT $1`,
          [safeLimit]
        );
        if (res.rows.length > 0) {
          return res.rows.map((r) => {
            const ms = Number(r.created_at_ms) || Date.now();
            return {
              id: r.id,
              triggerType: r.trigger_type,
              windowHours: r.window_hours,
              createdAt: new Date(ms).toISOString(),
              createdAtMs: ms,
              totalTraces: r.total_traces,
              playingTraces: r.playing_traces,
              failedTraces: r.failed_traces,
              p50TtffMs: r.p50_ttff_ms,
              p90TtffMs: r.p90_ttff_ms,
              p95TtffMs: r.p95_ttff_ms,
              p50FirstFrameMs: r.p50_first_frame_ms,
              tracesWithFailover: r.traces_with_failover,
              tracesWithRebuffer: r.traces_with_rebuffer,
              storage: 'postgres',
            };
          });
        }
      } catch (err) {
        logger.debug(
          { err: err instanceof Error ? err.message : String(err) },
          'playback_diagnostic_reports_pg_list_fallback'
        );
      }
    }
  }

  // Disk fallback
  const dir = getReportsDir();
  try {
    const entries = await fs.promises.readdir(dir);
    const jsonFiles = entries
      .filter((name) => name.startsWith('rep-') && name.endsWith('.json'))
      .sort()
      .reverse()
      .slice(0, safeLimit);
    const results: SavedPlaybackDiagnosticReportSummary[] = [];
    for (const file of jsonFiles) {
      try {
        const raw = await fs.promises.readFile(path.join(dir, file), 'utf8');
        const parsed = JSON.parse(raw) as SavedPlaybackDiagnosticReport;
        results.push({
          id: parsed.id,
          triggerType: parsed.triggerType,
          windowHours: parsed.windowHours,
          createdAt: parsed.createdAt,
          createdAtMs: parsed.createdAtMs,
          totalTraces: parsed.totalTraces,
          playingTraces: parsed.playingTraces,
          failedTraces: parsed.failedTraces,
          p50TtffMs: parsed.p50TtffMs,
          p90TtffMs: parsed.p90TtffMs,
          p95TtffMs: parsed.p95TtffMs,
          p50FirstFrameMs: parsed.p50FirstFrameMs,
          tracesWithFailover: parsed.tracesWithFailover,
          tracesWithRebuffer: parsed.tracesWithRebuffer,
          storage: 'disk',
        });
      } catch {
        // ignore unreadable file
      }
    }
    return results.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

export async function getSavedPlaybackReportById(
  id: string
): Promise<SavedPlaybackDiagnosticReport | null> {
  if (!REPORT_ID_RE.test(id)) return null;

  if (isPostgresReady()) {
    const pool = getPostgresPool();
    if (pool) {
      try {
        const res = await pool.query<{
          id: string;
          trigger_type: DiagnosticReportTrigger;
          window_hours: number;
          total_traces: number;
          playing_traces: number;
          failed_traces: number;
          p50_ttff_ms: number | null;
          p90_ttff_ms: number | null;
          p95_ttff_ms: number | null;
          p50_first_frame_ms: number | null;
          traces_with_failover: number;
          traces_with_rebuffer: number;
          summary_json: PlaybackDiagnosticsReport;
          markdown_report: string;
          created_at_ms: string | number;
        }>(
          `SELECT id, trigger_type, window_hours, total_traces, playing_traces, failed_traces,
                  p50_ttff_ms, p90_ttff_ms, p95_ttff_ms, p50_first_frame_ms,
                  traces_with_failover, traces_with_rebuffer, summary_json, markdown_report, created_at_ms
           FROM playback_diagnostic_reports
           WHERE id = $1
           LIMIT 1`,
          [id]
        );
        const r = res.rows[0];
        if (r) {
          const ms = Number(r.created_at_ms) || Date.now();
          return {
            id: r.id,
            triggerType: r.trigger_type,
            windowHours: r.window_hours,
            createdAt: new Date(ms).toISOString(),
            createdAtMs: ms,
            totalTraces: r.total_traces,
            playingTraces: r.playing_traces,
            failedTraces: r.failed_traces,
            p50TtffMs: r.p50_ttff_ms,
            p90TtffMs: r.p90_ttff_ms,
            p95TtffMs: r.p95_ttff_ms,
            p50FirstFrameMs: r.p50_first_frame_ms,
            tracesWithFailover: r.traces_with_failover,
            tracesWithRebuffer: r.traces_with_rebuffer,
            storage: 'postgres',
            report: r.summary_json,
            markdown: r.markdown_report,
          };
        }
      } catch (err) {
        logger.debug(
          { err: err instanceof Error ? err.message : String(err) },
          'playback_diagnostic_report_pg_get_fallback'
        );
      }
    }
  }

  // Disk fallback
  const filePath = path.join(getReportsDir(), `${id}.json`);
  try {
    const raw = await fs.promises.readFile(filePath, 'utf8');
    return JSON.parse(raw) as SavedPlaybackDiagnosticReport;
  } catch {
    return null;
  }
}

export async function getLatestSavedPlaybackReport(): Promise<SavedPlaybackDiagnosticReport | null> {
  const list = await listSavedPlaybackReports(1);
  if (list.length === 0) return null;
  return getSavedPlaybackReportById(list[0].id);
}

export function startPlaybackDiagnosticReportScheduler(
  intervalMs = 60 * 60 * 1000,
  initialDelayMs = 15 * 60 * 1000
): void {
  stopPlaybackDiagnosticReportScheduler();
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;

  const runCycle = async () => {
    try {
      const report = await queryPlaybackDiagnosticsWithDatabase({ hours: 24, limit: 1 });
      const newestTraceMs = report.traces[0]?.receivedAtMs ?? 0;
      const hasNewTraces = newestTraceMs > lastSavedTraceTimestampMs;
      const needsDailyHeartbeat =
        lastAutoReportAtMs === 0 || Date.now() - lastAutoReportAtMs >= 24 * 3_600_000;

      if (hasNewTraces) {
        await generateAndSavePlaybackDiagnosticReport({
          triggerType: 'auto-hourly',
          windowHours: 24,
          limit: 40,
          onlyIfTracesPresent: true,
        });
      } else if (needsDailyHeartbeat) {
        await generateAndSavePlaybackDiagnosticReport({
          triggerType: 'auto-daily',
          windowHours: 24,
          limit: 40,
          onlyIfTracesPresent: false,
        });
      }
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'playback_diagnostic_auto_report_cycle_failed'
      );
    }
  };

  initialSnapshotTimer = setTimeout(() => {
    initialSnapshotTimer = null;
    void runCycle();
  }, initialDelayMs);
  initialSnapshotTimer.unref?.();

  schedulerTimer = setInterval(() => {
    void runCycle();
  }, Math.max(5 * 60 * 1000, intervalMs));
  schedulerTimer.unref?.();
}

export function stopPlaybackDiagnosticReportScheduler(): void {
  if (initialSnapshotTimer) {
    clearTimeout(initialSnapshotTimer);
    initialSnapshotTimer = null;
  }
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
