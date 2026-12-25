import crypto from 'crypto';
import { spawn, type ChildProcess } from 'child_process';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { CHROME_UA } from '../extractors/httpHelpers.ts';
import { extractLiveSportsHlsDirect } from '../extractors/sportsExtractor.ts';
import { FFMPEG_BIN } from '../routes/proxies/proxyUtils.ts';
import { logger } from '../utils/logger.ts';
import { validateSafeOutboundUrl } from '../utils/ssrfGuard.ts';
import {
  doFootballTeamNamesMatch,
  fetchRealFootballMatchDetails,
} from './footballLiveService.ts';
import {
  buildCanonicalWatchMatchKey,
  diffFootballMatchSnapshots,
  type LiveGoalSseEvent,
} from './liveGoalStreamService.ts';
import {
  fetchRbtvLiveCatalog,
  fetchRbtvMatchStreams,
} from './rbtv/rbtvLiveFeedService.ts';
import type { FootballMatchDetails } from '../../src/types.ts';

export type GoalVaultClubTag = 'barca' | 'madrid';

export interface GoalVaultClipRecord {
  id: string;
  matchKey: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  scoreLabel: string;
  minuteLabel: string;
  scorerName: string;
  teamName: string;
  teamSide: 'home' | 'away' | 'neutral';
  source: 'auto' | 'manual';
  clubTag?: GoalVaultClubTag;
  isDisallowedVar?: boolean;
  durationSec: number;
  sizeBytes: number;
  fileName: string;
  posterFileName?: string;
  createdAt: number;
}

export interface ArmGoalVaultMatchInput {
  matchKey?: string;
  eventId?: string;
  fotmobMatchId?: string;
  leagueSlug?: string;
  dateKey?: string;
  homeTeam: string;
  awayTeam: string;
  streamUrl: string;
  referer?: string;
  userAgent?: string;
  autoPinned?: boolean;
  clubTag?: GoalVaultClubTag;
  rbtvMatchId?: number;
  rbtvSportType?: number;
  signalLabel?: string;
}

export interface GoalVaultMatchStatus {
  matchKey: string;
  armed: boolean;
  recording: boolean;
  autoPinned?: boolean;
  clubTag?: GoalVaultClubTag;
  signalLabel?: string;
  bufferedSeconds: number;
  segmentCount: number;
  lastError: string | null;
  clipsCount: number;
  homeTeam?: string;
  awayTeam?: string;
}

interface ActiveVaultWatcher {
  matchKey: string;
  safeDirName: string;
  ringDir: string;
  homeTeam: string;
  awayTeam: string;
  eventId?: string;
  fotmobMatchId?: string;
  leagueSlug?: string;
  dateKey?: string;
  upstreamUrl: string;
  referer?: string;
  userAgent: string;
  autoPinned: boolean;
  clubTag?: GoalVaultClubTag;
  rbtvMatchId?: number;
  rbtvSportType?: number;
  signalLabel?: string;
  ffmpegProc: ChildProcess | null;
  recording: boolean;
  stopped: boolean;
  startedAtMs: number;
  lastSegmentMtimeMs: number;
  lastHeartbeatAt: number;
  finishedAtMs: number | null;
  consecutiveErrors: number;
  failoverAttempts: number;
  lastFailoverAtMs: number;
  failoverInFlight: boolean;
  lastError: string | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  scorePollTimer: ReturnType<typeof setInterval> | null;
  watchdogTimer: ReturnType<typeof setInterval> | null;
  scorePollInFlight: boolean;
  prevSnapshot: FootballMatchDetails | null;
  capturedScoreSigs: Set<string>;
  pendingClipTimers: Set<ReturnType<typeof setTimeout>>;
}

const VAULT_ROOT = process.env.GOAL_VAULT_DIR
  ? path.resolve(process.env.GOAL_VAULT_DIR)
  : path.resolve(process.cwd(), 'data', 'goal-vault');
const CLIPS_DIR = path.join(VAULT_ROOT, 'clips');
const RINGS_DIR =
  !process.env.GOAL_VAULT_DIR && fs.existsSync('/tmp/cinestudio-work')
    ? '/tmp/cinestudio-work/goal-vault-rings'
    : path.join(VAULT_ROOT, 'rings');
const INDEX_FILE = path.join(VAULT_ROOT, 'index.json');

const RBTV_DEFAULT_REFERER = 'https://zac21.superabbit77hd.xyz/';
const MAX_ACTIVE_WATCHERS = Math.max(
  1,
  Math.min(4, Number(process.env.GOAL_VAULT_MAX_MATCHES) || 2)
);
const SEGMENT_TIME_SEC = 4;
const RING_WRAP_COUNT = 60; // 60 * 4s = 240s (4-minute ring buffer, 0 MB Node heap)
const SCORE_POLL_INTERVAL_MS = 8_000;
const WATCHDOG_INTERVAL_MS = 15_000;
const STALL_TIMEOUT_MS = 35_000; // kill & failover if no new segment written for 35s
const GOAL_POST_BUFFER_WAIT_MS = 38_000; // covers 15-40s RBTV broadcast delay + celebration + replay
const GOAL_PRE_WINDOW_MS = 45_000;
const GOAL_POST_WINDOW_MS = 40_000;
const IDLE_DISARM_MS = 20 * 60_000; // 20 min without client heartbeat (user-armed matches only)
const FINISHED_GRACE_MS = 10 * 60_000; // 10 min after FT
const CLIP_TTL_MS = 72 * 60 * 60_000; // 72 hours (3 days >= 2 days minimum retention)
const MAX_STORED_CLIPS = 200;
const MAX_TOTAL_CLIPS_BYTES = 8 * 1024 * 1024 * 1024; // 8 GB persistent budget on Contabo volume
const AUTO_BOARD_SCAN_INTERVAL_MS = 45_000;
const SAFE_CLIP_ID_RE = /^[a-zA-Z0-9_-]{6,80}$/;

const DISQUALIFIED_MEN_FIRST_TEAM_RE =
  /\b(?:ecuador|guayaquil|barcelona\s*sc|ligapro|atletic|atl[eè]tic|barca\s*b|barcelona\s*b|castilla|real\s*madrid\s*[bc]|femenin[oa]?|femen[ií]|women|woman|femenil|u-?2[013]|u-?1[789]|juvenil|sub-?2[013]|sub-?1[789]|basket|baloncesto|futsal|handball|balonmano|hockey|leyendas|legends)\b/i;
const BARCELONA_SPAIN_RE = /\b(?:fc\s*barcelona|barcelona|fc\s*bar[cç]a|bar[cç]a)\b/i;
const REAL_MADRID_SPAIN_RE = /\breal\s+madrid\b/i;

export function detectBarcaOrMadridMenFirstTeam(match: {
  homeTeam?: string;
  awayTeam?: string;
  leagueName?: string;
  groupTitle?: string;
}): GoalVaultClubTag | null {
  const combined = `${match.homeTeam || ''} ${match.awayTeam || ''} ${match.leagueName || ''} ${match.groupTitle || ''}`;
  if (DISQUALIFIED_MEN_FIRST_TEAM_RE.test(combined)) return null;
  const teamsOnly = `${match.homeTeam || ''} ${match.awayTeam || ''}`;
  if (BARCELONA_SPAIN_RE.test(teamsOnly)) return 'barca';
  if (REAL_MADRID_SPAIN_RE.test(teamsOnly)) return 'madrid';
  return null;
}

let autoBoardScanTimer: ReturnType<typeof setInterval> | null = null;
let autoBoardScanInFlight = false;
let autoBoardFetcher: (() => Promise<{ matches?: any[] }>) | null = null;
const streamFailureCooldown = new Map<string, number>();

const activeWatchers = new Map<string, ActiveVaultWatcher>();
let clipIndex: GoalVaultClipRecord[] = [];
let indexLoaded = false;
let cleanupTimer: ReturnType<typeof setInterval> | null = null;
let extractionQueue: Promise<unknown> = Promise.resolve();

function sanitizeDirSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'match'
  );
}

export function isValidGoalVaultClipId(id: string): boolean {
  return SAFE_CLIP_ID_RE.test(String(id || ''));
}

export function unwrapStreamUrlForGoalVault(
  rawUrl: string,
  fallbackReferer?: string
): { url: string; referer?: string } | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  // Unwrap local /api/hls-proxy or /api/ts-proxy URLs so the DVR connects
  // directly upstream without occupying live proxy sockets or buffers.
  if (
    trimmed.startsWith('/api/hls-proxy') ||
    trimmed.startsWith('/api/ts-proxy') ||
    trimmed.includes('/api/hls-proxy/') ||
    trimmed.includes('/api/ts-proxy')
  ) {
    try {
      const parsed = new URL(trimmed, 'http://localhost');
      const innerUrl = parsed.searchParams.get('url');
      const innerReferer = parsed.searchParams.get('referer') || fallbackReferer;
      if (innerUrl && /^https?:\/\//i.test(innerUrl)) {
        return {
          url: innerUrl,
          referer: innerReferer || undefined,
        };
      }
    } catch {
      return null;
    }
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return {
      url: trimmed,
      referer: fallbackReferer || undefined,
    };
  }

  return null;
}

export function buildFfmpegHeadersArg(referer?: string): string | null {
  const ref = String(referer || '').trim();
  if (!ref) return null;
  try {
    const parsed = new URL(ref);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return `Referer: ${ref}\r\nOrigin: ${parsed.origin}\r\n`;
  } catch {
    return null;
  }
}

export interface StreamProbeCandidate {
  url: string;
  referer?: string;
  label: string;
  priorityScore: number;
}

/**
 * Fast pre-flight HTTP probe (~4s max) to verify a candidate RBTV HLS/TS URL
 * responds 200 OK with valid playlist/media bytes and measure its latency.
 */
export async function probeHlsCandidateFast(
  candidate: StreamProbeCandidate,
  timeoutMs = 4_200
): Promise<{ ok: boolean; latencyMs: number; status?: number }> {
  const started = Date.now();
  try {
    const ssrf = await validateSafeOutboundUrl(candidate.url);
    if (!ssrf.safe) return { ok: false, latencyMs: 9999 };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();

    const headers: Record<string, string> = {
      'User-Agent': CHROME_UA,
      Accept: '*/*',
    };
    if (candidate.referer) {
      headers.Referer = candidate.referer;
      try {
        headers.Origin = new URL(candidate.referer).origin;
      } catch {
        // ignore invalid referer origin
      }
    }

    try {
      const res = await fetch(candidate.url, {
        method: 'GET',
        headers,
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        try {
          await res.body?.cancel();
        } catch {
          // ignore
        }
        return { ok: false, latencyMs: Date.now() - started, status: res.status };
      }

      const ct = String(res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('video/') || ct.includes('mp2t') || ct.includes('octet-stream')) {
        try {
          await res.body?.cancel();
        } catch {
          // ignore
        }
        return { ok: true, latencyMs: Date.now() - started, status: res.status };
      }

      // Read first ~2 KB to confirm valid HLS playlist (#EXTM3U)
      const reader = res.body?.getReader();
      let headText = '';
      if (reader) {
        const chunk = await reader.read();
        if (chunk.value) {
          headText = Buffer.from(chunk.value).toString('utf8', 0, Math.min(2048, chunk.value.length));
        }
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
      }
      const isValidM3u = headText.includes('#EXTM3U') || headText.includes('#EXT-X-');
      return {
        ok: isValidM3u,
        latencyMs: Date.now() - started,
        status: res.status,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { ok: false, latencyMs: Date.now() - started };
  }
}

export function scoreRbtvChannelLabel(label?: string): number {
  const s = String(label || '').toLowerCase();
  let score = 100; // RBTV base priority
  if (/movistar\s*(?:laliga\s*)?2|m\.?\s*laliga\s*2/i.test(s)) score += 60;
  else if (/movistar|m\.?\s*laliga|dazn\s*laliga|dazn\s*es/i.test(s)) score += 50;
  else if (/\b(?:es|esp|español|castellano|laliga|spain)\b/i.test(s)) score += 35;
  if (/\b(?:fhd|1080|hd)\b/i.test(s)) score += 10;
  if (/\b(?:sd|low|backup)\b/i.test(s)) score -= 5;
  return score;
}

/**
 * Resolves fresh signed RBTV channels for a match and picks the fastest healthy
 * RBTV signal (Movistar/DAZN/Spanish primary + backups tested in parallel).
 */
async function resolveBestRbtvStreamForMatch(params: {
  rbtvMatchId?: number;
  rbtvSportType?: number;
  homeTeam: string;
  awayTeam: string;
  excludeUrl?: string;
}): Promise<{
  url: string;
  referer: string;
  label: string;
  rbtvMatchId: number;
  rbtvSportType: number;
} | null> {
  const now = Date.now();
  let rbtvMatchId = params.rbtvMatchId;
  let rbtvSportType = params.rbtvSportType ?? 1;

  if (!rbtvMatchId) {
    try {
      const catalog = await fetchRbtvLiveCatalog(1, 'es');
      const matched = catalog.matches.find((m) => {
        if (m.phase === 'finished') return false;
        const mHome = m.homeTeam?.name || '';
        const mAway = m.awayTeam?.name || '';
        if (!mHome || !mAway) return false;
        const direct =
          doFootballTeamNamesMatch(mHome, params.homeTeam) &&
          doFootballTeamNamesMatch(mAway, params.awayTeam);
        const swapped =
          doFootballTeamNamesMatch(mHome, params.awayTeam) &&
          doFootballTeamNamesMatch(mAway, params.homeTeam);
        return direct || swapped;
      });
      if (matched) {
        rbtvMatchId = matched.matchId;
        rbtvSportType = matched.sportType || 1;
      }
    } catch (err) {
      logger.debug({ err: (err as Error)?.message }, 'goal_vault_rbtv_catalog_lookup_failed');
    }
  }

  if (!rbtvMatchId) return null;

  try {
    const streams = await fetchRbtvMatchStreams({
      matchId: rbtvMatchId,
      sportType: rbtvSportType,
      lang: 'es',
    });
    if (!streams.channels || streams.channels.length === 0) return null;

    const candidates: StreamProbeCandidate[] = [];
    const seenUrls = new Set<string>();
    for (const ch of streams.channels) {
      const baseScore = scoreRbtvChannelLabel(ch.label);
      const ref = ch.referer || RBTV_DEFAULT_REFERER;
      if (ch.signedPrimaryUrl && !seenUrls.has(ch.signedPrimaryUrl)) {
        seenUrls.add(ch.signedPrimaryUrl);
        candidates.push({
          url: ch.signedPrimaryUrl,
          referer: ref,
          label: `RBTV · ${ch.label || `Canal ${ch.streamId}`}`,
          priorityScore: baseScore + 15,
        });
      }
      for (let i = 0; i < (ch.signedBackupUrls || []).length; i++) {
        const bUrl = ch.signedBackupUrls[i];
        if (!bUrl || seenUrls.has(bUrl)) continue;
        seenUrls.add(bUrl);
        candidates.push({
          url: bUrl,
          referer: ref,
          label: `RBTV · ${ch.label || `Canal ${ch.streamId}`} (B${i + 1})`,
          priorityScore: baseScore - i * 3,
        });
      }
    }

    const eligible = candidates
      .filter((c) => {
        if (params.excludeUrl && c.url === params.excludeUrl) return false;
        const cool = streamFailureCooldown.get(c.url) || 0;
        return cool <= now;
      })
      .sort((a, b) => b.priorityScore - a.priorityScore)
      .slice(0, 6);

    if (eligible.length === 0) return null;

    // Probe top candidates in parallel — pick highest score among healthy fast responders
    const results = await Promise.all(
      eligible.map(async (cand) => ({
        cand,
        probe: await probeHlsCandidateFast(cand),
      }))
    );

    const healthy = results
      .filter((r) => r.probe.ok)
      .sort((a, b) => {
        // Combine channel priority (Spanish/Movistar) with latency penalty
        const scoreA = a.cand.priorityScore - Math.min(40, a.probe.latencyMs / 80);
        const scoreB = b.cand.priorityScore - Math.min(40, b.probe.latencyMs / 80);
        return scoreB - scoreA;
      });

    for (const bad of results.filter((r) => !r.probe.ok)) {
      streamFailureCooldown.set(bad.cand.url, now + 90_000);
    }

    if (healthy.length > 0) {
      const winner = healthy[0].cand;
      return {
        url: winner.url,
        referer: winner.referer || RBTV_DEFAULT_REFERER,
        label: winner.label,
        rbtvMatchId,
        rbtvSportType,
      };
    }
  } catch (err) {
    logger.debug({ rbtvMatchId, err: (err as Error)?.message }, 'goal_vault_rbtv_stream_resolve_failed');
  }

  return null;
}

async function cleanupOrphanRingDirsOnBoot(): Promise<void> {
  try {
    const entries = await fsp.readdir(RINGS_DIR, { withFileTypes: true });
    const activeDirs = new Set(Array.from(activeWatchers.values()).map((w) => w.safeDirName));
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      if (!activeDirs.has(ent.name)) {
        await fsp.rm(path.join(RINGS_DIR, ent.name), { recursive: true, force: true }).catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

async function ensureStorageReady(): Promise<void> {
  await fsp.mkdir(CLIPS_DIR, { recursive: true });
  await fsp.mkdir(RINGS_DIR, { recursive: true });
  if (!indexLoaded) {
    indexLoaded = true;
    await cleanupOrphanRingDirsOnBoot();
    try {
      const raw = await fsp.readFile(INDEX_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        clipIndex = parsed.filter(
          (item) =>
            item &&
            typeof item.id === 'string' &&
            typeof item.fileName === 'string' &&
            fs.existsSync(path.join(CLIPS_DIR, path.basename(item.fileName)))
        );
      }
    } catch {
      clipIndex = [];
    }
  }
  if (!cleanupTimer) {
    cleanupTimer = setInterval(() => {
      void purgeExpiredGoalVaultClips().catch(() => {});
      evictIdleWatchers();
    }, 60_000);
    cleanupTimer.unref?.();
  }
}

async function persistIndex(): Promise<void> {
  try {
    const tmp = `${INDEX_FILE}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(clipIndex, null, 2), 'utf8');
    await fsp.rename(tmp, INDEX_FILE);
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, 'goal_vault_index_persist_failed');
  }
}

function getRingSegmentsSorted(
  ringDir: string
): Array<{ filePath: string; mtimeMs: number; size: number }> {
  try {
    const names = fs.readdirSync(ringDir);
    const out: Array<{ filePath: string; mtimeMs: number; size: number }> = [];
    for (const name of names) {
      if (!name.endsWith('.ts')) continue;
      const full = path.join(ringDir, name);
      try {
        const st = fs.statSync(full);
        if (st.size > 4096) {
          out.push({ filePath: full, mtimeMs: st.mtimeMs, size: st.size });
        }
      } catch {
        // ignore segment being rotated
      }
    }
    out.sort((a, b) => a.mtimeMs - b.mtimeMs);
    return out;
  } catch {
    return [];
  }
}

function findWatcherByKeyOrTeams(
  matchKey?: string,
  homeTeam?: string,
  awayTeam?: string
): ActiveVaultWatcher | null {
  if (matchKey) {
    const direct = activeWatchers.get(matchKey);
    if (direct && !direct.stopped) return direct;
  }
  if (homeTeam && awayTeam) {
    for (const w of activeWatchers.values()) {
      if (w.stopped) continue;
      const direct =
        doFootballTeamNamesMatch(w.homeTeam, homeTeam) &&
        doFootballTeamNamesMatch(w.awayTeam, awayTeam);
      const swapped =
        doFootballTeamNamesMatch(w.homeTeam, awayTeam) &&
        doFootballTeamNamesMatch(w.awayTeam, homeTeam);
      if (direct || swapped) return w;
    }
  }
  return null;
}

async function attemptRbtvFailover(watcher: ActiveVaultWatcher, reason: string): Promise<void> {
  if (watcher.stopped || watcher.failoverInFlight) return;

  // Hard circuit breaker: NEVER spin in a failover loop or hammer RBTV CDN!
  if (watcher.failoverAttempts >= 4 || watcher.consecutiveErrors >= 5) {
    logger.warn(
      {
        matchKey: watcher.matchKey,
        reason,
        failoverAttempts: watcher.failoverAttempts,
        consecutiveErrors: watcher.consecutiveErrors,
        lastError: watcher.lastError,
      },
      'goal_vault_circuit_breaker_tripped'
    );
    return;
  }

  watcher.failoverInFlight = true;
  watcher.failoverAttempts += 1;
  const now = Date.now();
  const minDelayMs = Math.max(
    12_000,
    Math.min(45_000, 12_000 * watcher.failoverAttempts)
  );
  const elapsedSinceLast = now - watcher.lastFailoverAtMs;
  const waitBeforeTryMs =
    watcher.lastFailoverAtMs > 0 && elapsedSinceLast < minDelayMs
      ? minDelayMs - elapsedSinceLast
      : watcher.failoverAttempts > 1
        ? 10_000
        : 4_000;

  try {
    streamFailureCooldown.set(watcher.upstreamUrl, now + 120_000);
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, waitBeforeTryMs);
      t.unref?.();
    });
    if (watcher.stopped) return;

    watcher.lastFailoverAtMs = Date.now();
    const fresh = await resolveBestRbtvStreamForMatch({
      rbtvMatchId: watcher.rbtvMatchId,
      rbtvSportType: watcher.rbtvSportType,
      homeTeam: watcher.homeTeam,
      awayTeam: watcher.awayTeam,
      excludeUrl: watcher.upstreamUrl,
    });

    if (watcher.stopped) return;
    if (fresh) {
      watcher.upstreamUrl = fresh.url;
      watcher.referer = fresh.referer;
      watcher.signalLabel = fresh.label;
      watcher.rbtvMatchId = fresh.rbtvMatchId;
      watcher.rbtvSportType = fresh.rbtvSportType;
      // Do NOT reset consecutiveErrors or failoverAttempts here — only reset when real .ts segments arrive!
      logger.info(
        {
          matchKey: watcher.matchKey,
          reason,
          attempt: watcher.failoverAttempts,
          newSignal: fresh.label,
        },
        'goal_vault_rbtv_failover_switched'
      );
      spawnRingRecorder(watcher);
      return;
    }

    // No alternate RBTV channel found — single delayed retry if under limit
    if (watcher.consecutiveErrors <= 3) {
      const backoffMs = 20_000 * watcher.consecutiveErrors;
      watcher.reconnectTimer = setTimeout(() => {
        watcher.reconnectTimer = null;
        if (!watcher.stopped) spawnRingRecorder(watcher);
      }, backoffMs);
      watcher.reconnectTimer.unref?.();
    }
  } finally {
    watcher.failoverInFlight = false;
  }
}

function spawnRingRecorder(watcher: ActiveVaultWatcher): void {
  if (watcher.stopped) return;
  if (watcher.ffmpegProc) {
    try {
      watcher.ffmpegProc.kill('SIGTERM');
    } catch {
      // ignore
    }
    watcher.ffmpegProc = null;
  }

  fs.mkdirSync(watcher.ringDir, { recursive: true });
  const segmentPattern = path.join(watcher.ringDir, 'seg_%03d.ts');

  const ffmpegArgs: string[] = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-allowed_extensions',
    'ALL',
    '-allowed_segment_extensions',
    'ALL',
    '-reconnect',
    '1',
    '-reconnect_streamed',
    '1',
    '-reconnect_delay_max',
    '5',
    '-rw_timeout',
    '15000000',
    '-user_agent',
    watcher.userAgent,
  ];
  const headersArg = buildFfmpegHeadersArg(watcher.referer);
  if (headersArg) {
    ffmpegArgs.push('-headers', headersArg);
  }
  ffmpegArgs.push(
    '-i',
    watcher.upstreamUrl,
    '-map',
    '0:v:0?',
    '-map',
    '0:a:0?',
    '-c',
    'copy',
    '-f',
    'segment',
    '-segment_time',
    String(SEGMENT_TIME_SEC),
    '-segment_wrap',
    String(RING_WRAP_COUNT),
    '-segment_format',
    'mpegts',
    '-reset_timestamps',
    '1',
    segmentPattern
  );

  // Run at lowest CPU priority (nice 15) on Linux so live user streams are never starved.
  const useNice = process.platform === 'linux';
  const cmd = useNice ? 'nice' : FFMPEG_BIN;
  const args = useNice ? ['-n', '15', FFMPEG_BIN, ...ffmpegArgs] : ffmpegArgs;

  let stderrBuf = '';
  const proc = spawn(cmd, args, {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  watcher.ffmpegProc = proc;
  watcher.recording = true;
  watcher.startedAtMs = Date.now();
  watcher.lastError = null;

  proc.stderr?.on('data', (chunk: Buffer) => {
    stderrBuf = (stderrBuf + chunk.toString('utf8')).slice(-400);
  });

  proc.on('exit', (code, signal) => {
    if (watcher.ffmpegProc === proc) {
      watcher.ffmpegProc = null;
    }
    watcher.recording = false;
    if (watcher.stopped) return;

    watcher.consecutiveErrors += 1;
    watcher.lastError =
      stderrBuf.trim() || `Stream detenido (code=${code ?? 'null'} signal=${signal ?? 'null'})`;

    // Trigger rate-limited RBTV failover with circuit breaker
    void attemptRbtvFailover(watcher, `ffmpeg_exit_${code ?? signal ?? 'unknown'}`);
  });

  proc.on('error', (err) => {
    watcher.recording = false;
    watcher.lastError = err.message;
  });
}

function checkWatcherStallWatchdog(watcher: ActiveVaultWatcher): void {
  if (watcher.stopped || watcher.failoverInFlight) return;
  const now = Date.now();
  const segs = getRingSegmentsSorted(watcher.ringDir);
  if (segs.length > 0) {
    const newestMtime = segs[segs.length - 1].mtimeMs;
    if (newestMtime > watcher.lastSegmentMtimeMs) {
      watcher.lastSegmentMtimeMs = newestMtime;
      // Only reset error/failover counters once REAL video segments are actively landing!
      watcher.consecutiveErrors = 0;
      watcher.failoverAttempts = 0;
    }
  }

  const refTs = Math.max(watcher.startedAtMs, watcher.lastSegmentMtimeMs);
  if (watcher.recording && now - refTs > STALL_TIMEOUT_MS) {
    logger.warn(
      { matchKey: watcher.matchKey, stalledForMs: now - refTs, signal: watcher.signalLabel },
      'goal_vault_segment_stall_detected_failing_over'
    );
    watcher.consecutiveErrors += 1;
    if (watcher.ffmpegProc) {
      try {
        watcher.ffmpegProc.kill('SIGKILL');
      } catch {
        // ignore
      }
      watcher.ffmpegProc = null;
    }
    watcher.recording = false;
    void attemptRbtvFailover(watcher, 'segment_stall');
  }
}

async function runFfmpegSimple(args: string[], timeoutMs = 22_000): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const useNice = process.platform === 'linux';
    const cmd = useNice ? 'nice' : FFMPEG_BIN;
    const finalArgs = useNice ? ['-n', '15', FFMPEG_BIN, ...args] : args;
    const child = spawn(cmd, finalArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
    let errText = '';
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error('ffmpeg_timeout'));
    }, timeoutMs);
    timer.unref?.();
    child.stderr?.on('data', (c: Buffer) => {
      errText = (errText + c.toString('utf8')).slice(-400);
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(errText.trim() || `ffmpeg_exit_${code}`));
    });
  });
}

function enqueueClipExtraction<T>(fn: () => Promise<T>): Promise<T> {
  const next = extractionQueue.then(fn, fn);
  extractionQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function enforceDiskBudget(): Promise<void> {
  let totalBytes = clipIndex.reduce((acc, c) => acc + (c.sizeBytes || 0), 0);
  let changed = false;
  while (
    (clipIndex.length > MAX_STORED_CLIPS || totalBytes > MAX_TOTAL_CLIPS_BYTES) &&
    clipIndex.length > 1
  ) {
    const oldest = clipIndex.pop();
    if (!oldest) break;
    totalBytes -= oldest.sizeBytes || 0;
    changed = true;
    await fsp.unlink(path.join(CLIPS_DIR, path.basename(oldest.fileName))).catch(() => {});
    if (oldest.posterFileName) {
      await fsp.unlink(path.join(CLIPS_DIR, path.basename(oldest.posterFileName))).catch(() => {});
    }
  }
  if (changed) {
    await persistIndex();
  }
}

async function extractClipFromRing(
  watcher: ActiveVaultWatcher,
  opts: {
    windowStartMs: number;
    windowEndMs: number;
    homeScore: number;
    awayScore: number;
    minuteLabel: string;
    scorerName: string;
    teamName: string;
    teamSide: 'home' | 'away' | 'neutral';
    source: 'auto' | 'manual';
  }
): Promise<GoalVaultClipRecord | null> {
  return enqueueClipExtraction(async () => {
    try {
      await ensureStorageReady();
      const allSegs = getRingSegmentsSorted(watcher.ringDir);
      if (allSegs.length < 2) {
        return null;
      }

      // Exclude the very newest segment if modified < 1500ms ago (still being written)
      const now = Date.now();
      const stableSegs = allSegs.filter((s) => now - s.mtimeMs >= 1_500);
      const pool = stableSegs.length >= 2 ? stableSegs : allSegs;

      let selected = pool.filter(
        (s) => s.mtimeMs >= opts.windowStartMs && s.mtimeMs <= opts.windowEndMs
      );
      if (selected.length < 4) {
        // Fallback: take the last ~60 seconds (15 segments)
        selected = pool.slice(-15);
      }
      if (selected.length < 2) return null;

      const clipId = `gv_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
      const fileName = `${clipId}.mp4`;
      const posterFileName = `${clipId}.jpg`;
      const outMp4 = path.join(CLIPS_DIR, fileName);
      const outPoster = path.join(CLIPS_DIR, posterFileName);
      const listFile = path.join(watcher.ringDir, `concat_${clipId}.txt`);

      const listBody = selected
        .map((s) => `file '${s.filePath.replace(/'/g, "'\\''")}'`)
        .join('\n');
      await fsp.writeFile(listFile, listBody, 'utf8');

      try {
        await runFfmpegSimple([
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-fflags',
          '+genpts+igndts',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          listFile,
          '-c',
          'copy',
          '-bsf:a',
          'aac_adtstoasc',
          '-avoid_negative_ts',
          'make_zero',
          '-movflags',
          '+faststart',
          outMp4,
        ]);
      } catch {
        // Retry without aac_adtstoasc in case audio is mp3/ac3 or absent
        await runFfmpegSimple([
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-fflags',
          '+genpts+igndts',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          listFile,
          '-c',
          'copy',
          '-avoid_negative_ts',
          'make_zero',
          '-movflags',
          '+faststart',
          outMp4,
        ]);
      } finally {
        await fsp.unlink(listFile).catch(() => {});
      }

      const stat = await fsp.stat(outMp4).catch(() => null);
      if (!stat || stat.size < 32_000) {
        await fsp.unlink(outMp4).catch(() => {});
        return null;
      }

      // Generate lightweight JPEG thumbnail (best-effort)
      let hasPoster = false;
      try {
        const thumbSeekSec = Math.max(
          2,
          Math.min(24, Math.round(selected.length * SEGMENT_TIME_SEC * 0.45))
        );
        await runFfmpegSimple(
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-y',
            '-ss',
            String(thumbSeekSec),
            '-i',
            outMp4,
            '-vframes',
            '1',
            '-vf',
            'scale=480:-2',
            '-q:v',
            '5',
            outPoster,
          ],
          10_000
        );
        hasPoster = fs.existsSync(outPoster);
      } catch {
        hasPoster = false;
      }

      const durationSec = Math.max(8, selected.length * SEGMENT_TIME_SEC);
      const record: GoalVaultClipRecord = {
        id: clipId,
        matchKey: watcher.matchKey,
        homeTeam: watcher.homeTeam,
        awayTeam: watcher.awayTeam,
        homeScore: opts.homeScore,
        awayScore: opts.awayScore,
        scoreLabel: `${opts.homeScore} - ${opts.awayScore}`,
        minuteLabel: opts.minuteLabel || 'LIVE',
        scorerName: opts.scorerName || (opts.source === 'manual' ? 'Captura manual' : 'Gol'),
        teamName: opts.teamName || '',
        teamSide: opts.teamSide,
        source: opts.source,
        clubTag:
          watcher.clubTag ||
          detectBarcaOrMadridMenFirstTeam({
            homeTeam: watcher.homeTeam,
            awayTeam: watcher.awayTeam,
          }) ||
          undefined,
        durationSec,
        sizeBytes: stat.size,
        fileName,
        posterFileName: hasPoster ? posterFileName : undefined,
        createdAt: Date.now(),
      };

      clipIndex.unshift(record);
      await enforceDiskBudget();
      await persistIndex();
      logger.info(
        {
          clipId,
          matchKey: watcher.matchKey,
          score: record.scoreLabel,
          minute: record.minuteLabel,
          scorer: record.scorerName,
          source: record.source,
          signal: watcher.signalLabel,
          durationSec,
          sizeKb: Math.round(stat.size / 1024),
        },
        'goal_vault_clip_saved'
      );
      return record;
    } catch (err) {
      logger.warn(
        { matchKey: watcher.matchKey, err: (err as Error)?.message },
        'goal_vault_extract_clip_failed'
      );
      return null;
    }
  });
}

function scheduleAutoGoalExtraction(watcher: ActiveVaultWatcher, goal: LiveGoalSseEvent): void {
  const scoreSig = `${goal.homeScore}-${goal.awayScore}`;
  if (watcher.capturedScoreSigs.has(scoreSig)) return;
  watcher.capturedScoreSigs.add(scoreSig);

  const detectedAt = goal.detectedAt || Date.now();
  const timer = setTimeout(() => {
    watcher.pendingClipTimers.delete(timer);
    if (watcher.stopped) return;
    void extractClipFromRing(watcher, {
      windowStartMs: detectedAt - GOAL_PRE_WINDOW_MS,
      windowEndMs: detectedAt + GOAL_POST_WINDOW_MS,
      homeScore: goal.homeScore,
      awayScore: goal.awayScore,
      minuteLabel: goal.clock || 'LIVE',
      scorerName: goal.playerName || 'Gol',
      teamName: goal.teamName || '',
      teamSide: goal.teamSide,
      source: 'auto',
    });
  }, GOAL_POST_BUFFER_WAIT_MS);
  timer.unref?.();
  watcher.pendingClipTimers.add(timer);
}

async function pollMatchScoreCycle(watcher: ActiveVaultWatcher): Promise<void> {
  if (watcher.stopped || watcher.scorePollInFlight) return;
  watcher.scorePollInFlight = true;
  try {
    const details = await fetchRealFootballMatchDetails({
      eventId: watcher.eventId,
      fotmobMatchId: watcher.fotmobMatchId,
      leagueSlug: watcher.leagueSlug,
      homeTeam: watcher.homeTeam,
      awayTeam: watcher.awayTeam,
      dateKey: watcher.dateKey,
      maxCacheAgeMs: 6_000,
    });

    if (details.source === 'none') return;

    if (details.statusState === 'finished') {
      if (watcher.finishedAtMs === null) {
        watcher.finishedAtMs = Date.now();
      }
    } else {
      watcher.finishedAtMs = null;
    }

    const diff = diffFootballMatchSnapshots(watcher.matchKey, watcher.prevSnapshot, details);
    watcher.prevSnapshot = details;

    for (const goal of diff.goalEvents) {
      scheduleAutoGoalExtraction(watcher, goal);
    }

    if (diff.disallowedGoalEvents.length > 0) {
      const latestDisallowed = diff.disallowedGoalEvents[diff.disallowedGoalEvents.length - 1];
      const prevScoreLabel = `${latestDisallowed.previousHomeScore} - ${latestDisallowed.previousAwayScore}`;
      let modified = false;
      for (const rec of clipIndex) {
        if (
          rec.matchKey === watcher.matchKey &&
          rec.scoreLabel === prevScoreLabel &&
          !rec.isDisallowedVar
        ) {
          rec.isDisallowedVar = true;
          modified = true;
        }
      }
      if (modified) {
        await persistIndex();
      }
    }
  } catch (err) {
    logger.debug(
      { matchKey: watcher.matchKey, err: (err as Error)?.message },
      'goal_vault_score_poll_error'
    );
  } finally {
    watcher.scorePollInFlight = false;
  }
}

function stopWatcherInternal(watcher: ActiveVaultWatcher): void {
  watcher.stopped = true;
  watcher.recording = false;
  if (watcher.reconnectTimer) {
    clearTimeout(watcher.reconnectTimer);
    watcher.reconnectTimer = null;
  }
  if (watcher.scorePollTimer) {
    clearInterval(watcher.scorePollTimer);
    watcher.scorePollTimer = null;
  }
  if (watcher.watchdogTimer) {
    clearInterval(watcher.watchdogTimer);
    watcher.watchdogTimer = null;
  }
  for (const t of watcher.pendingClipTimers) {
    clearTimeout(t);
  }
  watcher.pendingClipTimers.clear();
  if (watcher.ffmpegProc) {
    try {
      watcher.ffmpegProc.kill('SIGTERM');
    } catch {
      // ignore
    }
    watcher.ffmpegProc = null;
  }
  // Remove circular ring buffer files (keep saved goal MP4s in CLIPS_DIR!)
  void fsp.rm(watcher.ringDir, { recursive: true, force: true }).catch(() => {});
}

function evictIdleWatchers(): void {
  const now = Date.now();
  for (const [key, watcher] of activeWatchers.entries()) {
    const idleExpired = !watcher.autoPinned && now - watcher.lastHeartbeatAt > IDLE_DISARM_MS;
    const finishedExpired =
      watcher.finishedAtMs !== null && now - watcher.finishedAtMs > FINISHED_GRACE_MS;
    if (idleExpired || finishedExpired) {
      stopWatcherInternal(watcher);
      activeWatchers.delete(key);
      logger.info(
        {
          matchKey: key,
          reason: finishedExpired ? 'match_finished' : 'idle_timeout',
          autoPinned: watcher.autoPinned,
        },
        'goal_vault_watcher_disarmed'
      );
    }
  }
}

export async function armGoalVaultForMatch(
  input: ArmGoalVaultMatchInput
): Promise<GoalVaultMatchStatus> {
  await ensureStorageReady();

  const homeTeam = String(input.homeTeam || '').trim();
  const awayTeam = String(input.awayTeam || '').trim();
  if (!homeTeam || !awayTeam) {
    throw new Error('homeTeam y awayTeam son obligatorios');
  }

  const detectedClub =
    input.clubTag || detectBarcaOrMadridMenFirstTeam({ homeTeam, awayTeam }) || undefined;
  const autoPinned = Boolean(input.autoPinned);

  const matchKey =
    String(input.matchKey || '').trim() ||
    buildCanonicalWatchMatchKey({
      fotmobMatchId: input.fotmobMatchId,
      eventId: input.eventId,
      homeTeam,
      awayTeam,
    });

  // Deduplicate by matchKey OR team names so we NEVER spawn two recorders for the same match
  const existing = findWatcherByKeyOrTeams(matchKey, homeTeam, awayTeam);
  if (existing && !existing.stopped) {
    existing.lastHeartbeatAt = Date.now();
    if (autoPinned) existing.autoPinned = true;
    if (detectedClub) existing.clubTag = detectedClub;
    if (input.rbtvMatchId) existing.rbtvMatchId = input.rbtvMatchId;
    if (input.rbtvSportType) existing.rbtvSportType = input.rbtvSportType;

    // Never disrupt an already healthy autoPinned RBTV recorder when a user opens the match
    const segs = getRingSegmentsSorted(existing.ringDir);
    const healthyRecording =
      existing.recording &&
      segs.length > 0 &&
      Date.now() - segs[segs.length - 1].mtimeMs < STALL_TIMEOUT_MS;
    if (existing.autoPinned && healthyRecording && !autoPinned) {
      return getGoalVaultMatchStatus(existing.matchKey);
    }

    const unwrapped = unwrapStreamUrlForGoalVault(input.streamUrl, input.referer);
    if (unwrapped && existing.upstreamUrl !== unwrapped.url && !existing.recording) {
      const ssrf = await validateSafeOutboundUrl(unwrapped.url);
      if (ssrf.safe) {
        existing.upstreamUrl = unwrapped.url;
        existing.referer = unwrapped.referer || existing.referer;
        existing.signalLabel = input.signalLabel || existing.signalLabel;
        existing.consecutiveErrors = 0;
        existing.failoverAttempts = 0;
        spawnRingRecorder(existing);
      }
    } else if (
      !existing.recording &&
      !existing.reconnectTimer &&
      !existing.failoverInFlight &&
      existing.failoverAttempts < 4
    ) {
      spawnRingRecorder(existing);
    }
    return getGoalVaultMatchStatus(existing.matchKey);
  }

  // Prefer fresh healthy RBTV signal whenever available for this match
  let chosenUrl = '';
  let chosenReferer: string | undefined;
  let chosenLabel = input.signalLabel || 'Directo';
  let chosenRbtvMatchId = input.rbtvMatchId;
  let chosenRbtvSportType = input.rbtvSportType;

  const unwrappedInput = unwrapStreamUrlForGoalVault(input.streamUrl, input.referer);
  const inputLooksLikeRbtv = Boolean(
    unwrappedInput?.referer?.includes('superabbit') ||
      input.signalLabel?.toLowerCase().includes('rbtv') ||
      input.rbtvMatchId
  );

  // Prefer a SEPARATE fresh RBTV signed token/mirror URL (excluding the user's exact active token)
  // so Goal Vault NEVER contends with the user's live playback session on RBTV CDNs.
  const bestRbtv = await resolveBestRbtvStreamForMatch({
    rbtvMatchId: input.rbtvMatchId,
    rbtvSportType: input.rbtvSportType,
    homeTeam,
    awayTeam,
    excludeUrl: unwrappedInput?.url,
  });
  if (bestRbtv) {
    chosenUrl = bestRbtv.url;
    chosenReferer = bestRbtv.referer;
    chosenLabel = bestRbtv.label;
    chosenRbtvMatchId = bestRbtv.rbtvMatchId;
    chosenRbtvSportType = bestRbtv.rbtvSportType;
  } else if (unwrappedInput) {
    chosenUrl = unwrappedInput.url;
    chosenReferer =
      unwrappedInput.referer || (inputLooksLikeRbtv ? RBTV_DEFAULT_REFERER : undefined);
    chosenLabel = input.signalLabel || (inputLooksLikeRbtv ? 'RBTV' : 'Directo');
  }

  if (!chosenUrl) {
    throw new Error('URL de señal no válida para Goal Vault');
  }

  const ssrfCheck = await validateSafeOutboundUrl(chosenUrl);
  if (!ssrfCheck.safe) {
    throw new Error(`URL bloqueada por seguridad (${ssrfCheck.reason || 'ssrf'})`);
  }

  // Enforce hard concurrent limit for non-pinned user watchers (never evict autoPinned Barça/Madrid!)
  if (!autoPinned) {
    const userWatchers = Array.from(activeWatchers.entries()).filter(([, w]) => !w.autoPinned);
    if (userWatchers.length >= MAX_ACTIVE_WATCHERS) {
      let oldestKey: string | null = null;
      let oldestTs = Infinity;
      for (const [k, w] of userWatchers) {
        if (w.lastHeartbeatAt < oldestTs) {
          oldestTs = w.lastHeartbeatAt;
          oldestKey = k;
        }
      }
      if (oldestKey) {
        const victim = activeWatchers.get(oldestKey);
        if (victim) stopWatcherInternal(victim);
        activeWatchers.delete(oldestKey);
      }
    }
  }

  const safeDirName = `${sanitizeDirSlug(matchKey)}_${crypto.randomBytes(3).toString('hex')}`;
  const ringDir = path.join(RINGS_DIR, safeDirName);
  await fsp.mkdir(ringDir, { recursive: true });

  const watcher: ActiveVaultWatcher = {
    matchKey,
    safeDirName,
    ringDir,
    homeTeam,
    awayTeam,
    eventId: input.eventId,
    fotmobMatchId: input.fotmobMatchId,
    leagueSlug: input.leagueSlug,
    dateKey: input.dateKey,
    upstreamUrl: chosenUrl,
    referer: chosenReferer,
    userAgent: input.userAgent || CHROME_UA,
    autoPinned,
    clubTag: detectedClub,
    rbtvMatchId: chosenRbtvMatchId,
    rbtvSportType: chosenRbtvSportType,
    signalLabel: chosenLabel,
    ffmpegProc: null,
    recording: false,
    stopped: false,
    startedAtMs: Date.now(),
    lastSegmentMtimeMs: 0,
    lastHeartbeatAt: Date.now(),
    finishedAtMs: null,
    consecutiveErrors: 0,
    failoverAttempts: 0,
    lastFailoverAtMs: 0,
    failoverInFlight: false,
    lastError: null,
    reconnectTimer: null,
    scorePollTimer: null,
    watchdogTimer: null,
    scorePollInFlight: false,
    prevSnapshot: null,
    capturedScoreSigs: new Set(),
    pendingClipTimers: new Set(),
  };

  activeWatchers.set(matchKey, watcher);
  spawnRingRecorder(watcher);

  // Baseline snapshot + periodic score polling + stall watchdog
  void pollMatchScoreCycle(watcher);
  watcher.scorePollTimer = setInterval(() => {
    void pollMatchScoreCycle(watcher);
  }, SCORE_POLL_INTERVAL_MS);
  watcher.scorePollTimer.unref?.();

  watcher.watchdogTimer = setInterval(() => {
    checkWatcherStallWatchdog(watcher);
  }, WATCHDOG_INTERVAL_MS);
  watcher.watchdogTimer.unref?.();

  logger.info(
    {
      matchKey,
      homeTeam,
      awayTeam,
      autoPinned,
      clubTag: detectedClub,
      signal: chosenLabel,
      activeCount: activeWatchers.size,
    },
    'goal_vault_watcher_armed'
  );
  return getGoalVaultMatchStatus(matchKey);
}

export function disarmGoalVaultForMatch(matchKey: string): boolean {
  const watcher = activeWatchers.get(matchKey);
  if (!watcher) return false;
  stopWatcherInternal(watcher);
  activeWatchers.delete(matchKey);
  return true;
}

export async function captureManualGoalNow(
  matchKey: string,
  opts?: { label?: string; homeScore?: number; awayScore?: number; minuteLabel?: string }
): Promise<GoalVaultClipRecord | null> {
  await ensureStorageReady();
  const watcher = activeWatchers.get(matchKey);
  if (!watcher || watcher.stopped) {
    throw new Error('Este partido no tiene la grabación en segundo plano activa.');
  }
  watcher.lastHeartbeatAt = Date.now();
  const now = Date.now();
  const snap = watcher.prevSnapshot;
  const homeScore =
    typeof opts?.homeScore === 'number'
      ? opts.homeScore
      : Number.parseInt(String(snap?.homeScore ?? '0'), 10) || 0;
  const awayScore =
    typeof opts?.awayScore === 'number'
      ? opts.awayScore
      : Number.parseInt(String(snap?.awayScore ?? '0'), 10) || 0;
  const minuteLabel = opts?.minuteLabel || snap?.statusLabel || 'LIVE';

  return extractClipFromRing(watcher, {
    windowStartMs: now - 50_000,
    windowEndMs: now,
    homeScore,
    awayScore,
    minuteLabel,
    scorerName: opts?.label?.trim() || 'Jugada guardada',
    teamName: `${watcher.homeTeam} vs ${watcher.awayTeam}`,
    teamSide: 'neutral',
    source: 'manual',
  });
}

export async function listGoalVaultClips(filter?: {
  matchKey?: string;
  homeTeam?: string;
  awayTeam?: string;
}): Promise<GoalVaultClipRecord[]> {
  await ensureStorageReady();
  const key = String(filter?.matchKey || '').trim();
  const h = String(filter?.homeTeam || '').trim();
  const a = String(filter?.awayTeam || '').trim();

  return clipIndex.filter((rec) => {
    if (key && rec.matchKey === key) return true;
    if (h && a) {
      const direct =
        doFootballTeamNamesMatch(rec.homeTeam, h) && doFootballTeamNamesMatch(rec.awayTeam, a);
      const swapped =
        doFootballTeamNamesMatch(rec.homeTeam, a) && doFootballTeamNamesMatch(rec.awayTeam, h);
      return direct || swapped;
    }
    return !key && !h && !a;
  });
}

export function getGoalVaultMatchStatus(
  matchKey: string,
  teamsFallback?: { homeTeam?: string; awayTeam?: string }
): GoalVaultMatchStatus {
  const watcher = findWatcherByKeyOrTeams(
    matchKey,
    teamsFallback?.homeTeam,
    teamsFallback?.awayTeam
  );
  const resolvedKey = watcher?.matchKey || matchKey;
  const clipsCount = clipIndex.filter((c) => {
    if (c.matchKey === resolvedKey || c.matchKey === matchKey) return true;
    if (teamsFallback?.homeTeam && teamsFallback?.awayTeam) {
      return (
        (doFootballTeamNamesMatch(c.homeTeam, teamsFallback.homeTeam) &&
          doFootballTeamNamesMatch(c.awayTeam, teamsFallback.awayTeam)) ||
        (doFootballTeamNamesMatch(c.homeTeam, teamsFallback.awayTeam) &&
          doFootballTeamNamesMatch(c.awayTeam, teamsFallback.homeTeam))
      );
    }
    return false;
  }).length;

  if (!watcher || watcher.stopped) {
    return {
      matchKey: resolvedKey,
      armed: false,
      recording: false,
      bufferedSeconds: 0,
      segmentCount: 0,
      lastError: null,
      clipsCount,
    };
  }
  watcher.lastHeartbeatAt = Date.now();
  const segs = getRingSegmentsSorted(watcher.ringDir);
  return {
    matchKey: watcher.matchKey,
    armed: true,
    recording: watcher.recording,
    autoPinned: watcher.autoPinned,
    clubTag: watcher.clubTag,
    signalLabel: watcher.signalLabel,
    bufferedSeconds: segs.length * SEGMENT_TIME_SEC,
    segmentCount: segs.length,
    lastError: watcher.lastError,
    clipsCount,
    homeTeam: watcher.homeTeam,
    awayTeam: watcher.awayTeam,
  };
}

export interface GoalVaultLibraryMatchGroup {
  matchKey: string;
  homeTeam: string;
  awayTeam: string;
  clubTag?: GoalVaultClubTag;
  latestScoreLabel: string;
  latestClipAt: number;
  isRecordingNow: boolean;
  autoPinned: boolean;
  signalLabel?: string;
  clips: GoalVaultClipRecord[];
}

export async function getGoalVaultLibrary(filter?: {
  club?: 'all' | 'barca' | 'madrid';
}): Promise<{
  retentionHours: number;
  autoTeams: string[];
  activeWatchers: GoalVaultMatchStatus[];
  totalClips: number;
  matches: GoalVaultLibraryMatchGroup[];
}> {
  await ensureStorageReady();
  const club = filter?.club || 'all';

  const filteredClips = clipIndex.filter((rec) => {
    if (club === 'all') return true;
    const tag =
      rec.clubTag ||
      detectBarcaOrMadridMenFirstTeam({ homeTeam: rec.homeTeam, awayTeam: rec.awayTeam });
    return tag === club;
  });

  const groupsMap = new Map<string, GoalVaultLibraryMatchGroup>();
  for (const clip of filteredClips) {
    const existing = groupsMap.get(clip.matchKey);
    const detectedTag =
      clip.clubTag ||
      detectBarcaOrMadridMenFirstTeam({ homeTeam: clip.homeTeam, awayTeam: clip.awayTeam }) ||
      undefined;
    if (!existing) {
      const watcher = findWatcherByKeyOrTeams(clip.matchKey, clip.homeTeam, clip.awayTeam);
      groupsMap.set(clip.matchKey, {
        matchKey: clip.matchKey,
        homeTeam: clip.homeTeam,
        awayTeam: clip.awayTeam,
        clubTag: detectedTag,
        latestScoreLabel: clip.scoreLabel,
        latestClipAt: clip.createdAt,
        isRecordingNow: Boolean(watcher && !watcher.stopped && watcher.recording),
        autoPinned: Boolean(watcher?.autoPinned || detectedTag),
        signalLabel: watcher?.signalLabel,
        clips: [clip],
      });
    } else {
      existing.clips.push(clip);
      if (clip.createdAt > existing.latestClipAt) {
        existing.latestClipAt = clip.createdAt;
        existing.latestScoreLabel = clip.scoreLabel;
      }
    }
  }

  const watcherStatuses: GoalVaultMatchStatus[] = [];
  for (const [key, watcher] of activeWatchers.entries()) {
    if (watcher.stopped) continue;
    const segs = getRingSegmentsSorted(watcher.ringDir);
    const st: GoalVaultMatchStatus = {
      matchKey: key,
      armed: true,
      recording: watcher.recording,
      autoPinned: watcher.autoPinned,
      clubTag: watcher.clubTag,
      signalLabel: watcher.signalLabel,
      bufferedSeconds: segs.length * SEGMENT_TIME_SEC,
      segmentCount: segs.length,
      lastError: watcher.lastError,
      clipsCount: clipIndex.filter((c) => c.matchKey === key).length,
      homeTeam: watcher.homeTeam,
      awayTeam: watcher.awayTeam,
    };
    watcherStatuses.push(st);
    if ((club === 'all' || watcher.clubTag === club) && !groupsMap.has(key)) {
      groupsMap.set(key, {
        matchKey: key,
        homeTeam: watcher.homeTeam,
        awayTeam: watcher.awayTeam,
        clubTag: watcher.clubTag,
        latestScoreLabel: watcher.prevSnapshot
          ? `${watcher.prevSnapshot.homeScore ?? '0'} - ${watcher.prevSnapshot.awayScore ?? '0'}`
          : 'EN VIVO',
        latestClipAt: Date.now(),
        isRecordingNow: watcher.recording,
        autoPinned: watcher.autoPinned,
        signalLabel: watcher.signalLabel,
        clips: [],
      });
    }
  }

  const matches = Array.from(groupsMap.values()).sort((a, b) => {
    if (a.isRecordingNow !== b.isRecordingNow) return a.isRecordingNow ? -1 : 1;
    return b.latestClipAt - a.latestClipAt;
  });

  return {
    retentionHours: Math.round(CLIP_TTL_MS / (60 * 60_000)),
    autoTeams: ['FC Barcelona (Masculino)', 'Real Madrid (Masculino)'],
    activeWatchers: watcherStatuses,
    totalClips: filteredClips.length,
    matches,
  };
}

async function runBarcaMadridAutoScanCycle(): Promise<void> {
  if (autoBoardScanInFlight) return;
  autoBoardScanInFlight = true;
  try {
    const now = Date.now();

    // 1. PRIMARY SOURCE: RBTV Live Football Catalog (sportType = 1, Spanish)
    try {
      const rbtvCatalog = await fetchRbtvLiveCatalog(1, 'es');
      for (const rm of rbtvCatalog.matches || []) {
        const rmHome = rm?.homeTeam?.name || '';
        const rmAway = rm?.awayTeam?.name || '';
        if (!rmHome || !rmAway) continue;
        const clubTag = detectBarcaOrMadridMenFirstTeam({
          homeTeam: rmHome,
          awayTeam: rmAway,
          leagueName: rm.competitionName,
        });
        if (!clubTag) continue;

        const isLive = rm.phase === 'live';
        const isStartingSoon =
          rm.phase === 'upcoming' &&
          typeof rm.kickoffMs === 'number' &&
          rm.kickoffMs - now <= 8 * 60_000 &&
          now - rm.kickoffMs <= 150 * 60_000;
        if (!isLive && !isStartingSoon) continue;

        const existing = findWatcherByKeyOrTeams(undefined, rmHome, rmAway);
        if (existing && !existing.stopped && existing.recording) {
          existing.autoPinned = true;
          existing.clubTag = clubTag;
          existing.rbtvMatchId = rm.matchId;
          existing.rbtvSportType = rm.sportType || 1;
          existing.lastHeartbeatAt = now;
          continue;
        }

        const bestRbtv = await resolveBestRbtvStreamForMatch({
          rbtvMatchId: rm.matchId,
          rbtvSportType: rm.sportType || 1,
          homeTeam: rmHome,
          awayTeam: rmAway,
        });
        if (!bestRbtv) continue;

        await armGoalVaultForMatch({
          homeTeam: rmHome,
          awayTeam: rmAway,
          streamUrl: bestRbtv.url,
          referer: bestRbtv.referer,
          signalLabel: bestRbtv.label,
          rbtvMatchId: bestRbtv.rbtvMatchId,
          rbtvSportType: bestRbtv.rbtvSportType,
          autoPinned: true,
          clubTag,
        });
        logger.info(
          { clubTag, homeTeam: rmHome, awayTeam: rmAway, signal: bestRbtv.label },
          'goal_vault_barca_madrid_auto_armed_rbtv'
        );
      }
    } catch (err) {
      logger.debug({ err: (err as Error)?.message }, 'goal_vault_rbtv_scan_failed');
    }

    // 2. SECONDARY FALLBACK: Football Board (only if RBTV catalog didn't already arm it)
    if (!autoBoardFetcher) return;
    const board = await autoBoardFetcher();
    const matches = Array.isArray(board?.matches) ? board.matches : [];
    for (const m of matches) {
      if (!m || !m.homeTeam || !m.awayTeam) continue;
      const clubTag = detectBarcaOrMadridMenFirstTeam({
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
        leagueName: m.leagueName,
        groupTitle: m.groupTitle,
      });
      if (!clubTag) continue;

      const statusState = String(m.statusState || '').toLowerCase();
      const kickoffMs = typeof m.kickoffMs === 'number' ? m.kickoffMs : undefined;
      const isStartingSoon =
        statusState === 'upcoming' &&
        kickoffMs !== undefined &&
        kickoffMs - now <= 8 * 60_000 &&
        now - kickoffMs <= 150 * 60_000;
      const isLiveNow = statusState === 'live';
      if (!isLiveNow && !isStartingSoon) continue;

      const existing = findWatcherByKeyOrTeams(undefined, m.homeTeam, m.awayTeam);
      if (existing && !existing.stopped && existing.recording) {
        existing.autoPinned = true;
        existing.clubTag = clubTag;
        if (m.eventId && !existing.eventId) existing.eventId = String(m.eventId);
        if (m.fotmobMatchId && !existing.fotmobMatchId) existing.fotmobMatchId = String(m.fotmobMatchId);
        if (m.leagueSlug && !existing.leagueSlug) existing.leagueSlug = String(m.leagueSlug);
        continue;
      }

      // First try RBTV match streams lookup by team name
      const bestRbtv = await resolveBestRbtvStreamForMatch({
        homeTeam: String(m.homeTeam),
        awayTeam: String(m.awayTeam),
      });
      if (bestRbtv) {
        await armGoalVaultForMatch({
          eventId: m.eventId ? String(m.eventId) : undefined,
          fotmobMatchId: m.fotmobMatchId ? String(m.fotmobMatchId) : undefined,
          leagueSlug: m.leagueSlug ? String(m.leagueSlug) : undefined,
          homeTeam: String(m.homeTeam),
          awayTeam: String(m.awayTeam),
          streamUrl: bestRbtv.url,
          referer: bestRbtv.referer,
          signalLabel: bestRbtv.label,
          rbtvMatchId: bestRbtv.rbtvMatchId,
          rbtvSportType: bestRbtv.rbtvSportType,
          autoPinned: true,
          clubTag,
        });
        continue;
      }

      // Last resort fallback: board channels (still prioritizing RBTV channels first)
      const channels: Array<{
        id?: string;
        label?: string;
        lang?: string;
        sourceUrl?: string;
        health?: { status?: string };
      }> = Array.isArray(m.channels) ? m.channels : [];
      const sorted = [...channels]
        .filter((c) => c && typeof c.sourceUrl === 'string' && c.sourceUrl.trim().length > 0)
        .sort((a, b) => {
          const rbtvA = /rbtv/i.test(`${a.id || ''} ${a.label || ''}`) ? 100 : 0;
          const rbtvB = /rbtv/i.test(`${b.id || ''} ${b.label || ''}`) ? 100 : 0;
          return rbtvB + scoreRbtvChannelLabel(b.label) - (rbtvA + scoreRbtvChannelLabel(a.label));
        });

      for (const ch of sorted.slice(0, 3)) {
        const srcUrl = String(ch.sourceUrl || '').trim();
        if ((streamFailureCooldown.get(srcUrl) || 0) > now) continue;
        let unwrapped = unwrapStreamUrlForGoalVault(srcUrl);
        if (!unwrapped || !/\.(?:m3u8|ts)(?:\?|$)|\/hls\/|\/live\//i.test(unwrapped.url)) {
          try {
            const ext = await extractLiveSportsHlsDirect(srcUrl);
            if (ext?.streamUrl) {
              unwrapped = { url: ext.streamUrl, referer: ext.referer || srcUrl };
            }
          } catch {
            // ignore
          }
        }
        if (!unwrapped) {
          streamFailureCooldown.set(srcUrl, now + 90_000);
          continue;
        }
        const probe = await probeHlsCandidateFast({
          url: unwrapped.url,
          referer: unwrapped.referer,
          label: ch.label || 'Board',
          priorityScore: 50,
        });
        if (!probe.ok) {
          streamFailureCooldown.set(srcUrl, now + 90_000);
          continue;
        }
        try {
          await armGoalVaultForMatch({
            eventId: m.eventId ? String(m.eventId) : undefined,
            fotmobMatchId: m.fotmobMatchId ? String(m.fotmobMatchId) : undefined,
            leagueSlug: m.leagueSlug ? String(m.leagueSlug) : undefined,
            homeTeam: String(m.homeTeam),
            awayTeam: String(m.awayTeam),
            streamUrl: unwrapped.url,
            referer: unwrapped.referer,
            signalLabel: ch.label || 'Señal directo',
            autoPinned: true,
            clubTag,
          });
          break;
        } catch {
          streamFailureCooldown.set(srcUrl, now + 90_000);
        }
      }
    }
  } catch (err) {
    logger.debug({ err: (err as Error)?.message }, 'goal_vault_barca_madrid_scan_failed');
  } finally {
    autoBoardScanInFlight = false;
  }
}

export function startBarcaMadridAutoGoalVaultScheduler(
  fetchBoard: () => Promise<{ matches?: any[] }>,
  intervalMs = AUTO_BOARD_SCAN_INTERVAL_MS
): void {
  void ensureStorageReady();
  autoBoardFetcher = fetchBoard;
  if (autoBoardScanTimer) {
    clearInterval(autoBoardScanTimer);
    autoBoardScanTimer = null;
  }
  setTimeout(() => {
    void runBarcaMadridAutoScanCycle();
  }, 15_000).unref?.();
  autoBoardScanTimer = setInterval(() => {
    void runBarcaMadridAutoScanCycle();
  }, Math.max(25_000, intervalMs));
  autoBoardScanTimer.unref?.();
  logger.info(
    {
      intervalMs: Math.max(25_000, intervalMs),
      retentionHours: Math.round(CLIP_TTL_MS / 3_600_000),
      sourcePriority: 'rbtv_first_with_failover',
    },
    'goal_vault_barca_madrid_auto_scheduler_started'
  );
}

export function stopBarcaMadridAutoGoalVaultScheduler(): void {
  if (autoBoardScanTimer) {
    clearInterval(autoBoardScanTimer);
    autoBoardScanTimer = null;
  }
  autoBoardFetcher = null;
}

export async function getGoalVaultClipFilePath(clipId: string): Promise<string | null> {
  if (!isValidGoalVaultClipId(clipId)) return null;
  await ensureStorageReady();
  const found = clipIndex.find((c) => c.id === clipId);
  if (!found) return null;
  const full = path.join(CLIPS_DIR, path.basename(found.fileName));
  return fs.existsSync(full) ? full : null;
}

export async function getGoalVaultPosterFilePath(clipId: string): Promise<string | null> {
  if (!isValidGoalVaultClipId(clipId)) return null;
  await ensureStorageReady();
  const found = clipIndex.find((c) => c.id === clipId);
  if (!found?.posterFileName) return null;
  const full = path.join(CLIPS_DIR, path.basename(found.posterFileName));
  return fs.existsSync(full) ? full : null;
}

export async function deleteGoalVaultClip(clipId: string): Promise<boolean> {
  if (!isValidGoalVaultClipId(clipId)) return false;
  await ensureStorageReady();
  const idx = clipIndex.findIndex((c) => c.id === clipId);
  if (idx < 0) return false;
  const [removed] = clipIndex.splice(idx, 1);
  await fsp.unlink(path.join(CLIPS_DIR, path.basename(removed.fileName))).catch(() => {});
  if (removed.posterFileName) {
    await fsp.unlink(path.join(CLIPS_DIR, path.basename(removed.posterFileName))).catch(() => {});
  }
  await persistIndex();
  return true;
}

export async function purgeExpiredGoalVaultClips(maxAgeMs = CLIP_TTL_MS): Promise<number> {
  await ensureStorageReady();
  const cutoff = Date.now() - maxAgeMs;
  let removedCount = 0;
  const keep: GoalVaultClipRecord[] = [];
  for (const rec of clipIndex) {
    if (rec.createdAt < cutoff) {
      await fsp.unlink(path.join(CLIPS_DIR, path.basename(rec.fileName))).catch(() => {});
      if (rec.posterFileName) {
        await fsp.unlink(path.join(CLIPS_DIR, path.basename(rec.posterFileName))).catch(() => {});
      }
      removedCount += 1;
    } else {
      keep.push(rec);
    }
  }
  if (removedCount > 0) {
    clipIndex = keep;
    await persistIndex();
  }
  return removedCount;
}

export function shutdownAllGoalVaultWatchers(): void {
  stopBarcaMadridAutoGoalVaultScheduler();
  if (cleanupTimer) {
    clearInterval(cleanupTimer);
    cleanupTimer = null;
  }
  for (const watcher of activeWatchers.values()) {
    stopWatcherInternal(watcher);
  }
  activeWatchers.clear();
}
