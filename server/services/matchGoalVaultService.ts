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
}

export interface GoalVaultMatchStatus {
  matchKey: string;
  armed: boolean;
  recording: boolean;
  autoPinned?: boolean;
  clubTag?: GoalVaultClubTag;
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
  ffmpegProc: ChildProcess | null;
  recording: boolean;
  stopped: boolean;
  lastHeartbeatAt: number;
  finishedAtMs: number | null;
  consecutiveErrors: number;
  lastError: string | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  scorePollTimer: ReturnType<typeof setInterval> | null;
  scorePollInFlight: boolean;
  prevSnapshot: FootballMatchDetails | null;
  capturedScoreSigs: Set<string>;
  pendingClipTimers: Set<ReturnType<typeof setTimeout>>;
}

const VAULT_ROOT = process.env.GOAL_VAULT_DIR
  ? path.resolve(process.env.GOAL_VAULT_DIR)
  : path.resolve(process.cwd(), 'data', 'goal-vault');
const CLIPS_DIR = path.join(VAULT_ROOT, 'clips');
const RINGS_DIR = path.join(VAULT_ROOT, 'rings');
const INDEX_FILE = path.join(VAULT_ROOT, 'index.json');

const MAX_ACTIVE_WATCHERS = Math.max(
  1,
  Math.min(4, Number(process.env.GOAL_VAULT_MAX_MATCHES) || 2)
);
const SEGMENT_TIME_SEC = 4;
const RING_WRAP_COUNT = 45; // 45 * 4s = 180s (3 min rolling buffer on disk, 0 MB heap)
const SCORE_POLL_INTERVAL_MS = 8_000;
const GOAL_POST_BUFFER_WAIT_MS = 18_000; // wait 18s after goal API detection to include celebration + replay
const GOAL_PRE_WINDOW_MS = 48_000;
const GOAL_POST_WINDOW_MS = 24_000;
const IDLE_DISARM_MS = 20 * 60_000; // 20 min without client heartbeat (user-armed matches only)
const FINISHED_GRACE_MS = 10 * 60_000; // 10 min after FT
const CLIP_TTL_MS = 72 * 60 * 60_000; // 72 hours (3 days >= 2 days minimum retention)
const MAX_STORED_CLIPS = 120;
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
const autoChannelFailureCooldown = new Map<string, number>();

const activeWatchers = new Map<string, ActiveVaultWatcher>();
let clipIndex: GoalVaultClipRecord[] = [];
let indexLoaded = false;
let cleanupTimer: ReturnType<typeof setInterval> | null = null;
let clipConcatInFlight = false;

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

async function ensureStorageReady(): Promise<void> {
  await fsp.mkdir(CLIPS_DIR, { recursive: true });
  await fsp.mkdir(RINGS_DIR, { recursive: true });
  if (!indexLoaded) {
    indexLoaded = true;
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

function getRingSegmentsSorted(ringDir: string): Array<{ filePath: string; mtimeMs: number; size: number }> {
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
  if (watcher.referer) {
    ffmpegArgs.push('-headers', `Referer: ${watcher.referer}\r\n`);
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

    if (watcher.consecutiveErrors > 5) {
      logger.warn(
        { matchKey: watcher.matchKey, errors: watcher.consecutiveErrors },
        'goal_vault_recorder_paused_after_errors'
      );
      return;
    }

    const backoffMs = Math.min(24_000, 3_000 * Math.pow(2, watcher.consecutiveErrors - 1));
    watcher.reconnectTimer = setTimeout(() => {
      watcher.reconnectTimer = null;
      if (!watcher.stopped) {
        spawnRingRecorder(watcher);
      }
    }, backoffMs);
    watcher.reconnectTimer.unref?.();
  });

  proc.on('error', (err) => {
    watcher.recording = false;
    watcher.lastError = err.message;
  });
}

async function runFfmpegSimple(args: string[], timeoutMs = 20_000): Promise<void> {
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
  // Serialize lightweight concat operations so we never spawn multiple remuxes simultaneously
  let waitLoops = 0;
  while (clipConcatInFlight && waitLoops < 30) {
    await new Promise((r) => setTimeout(r, 250));
    waitLoops += 1;
  }
  clipConcatInFlight = true;

  try {
    await ensureStorageReady();
    const allSegs = getRingSegmentsSorted(watcher.ringDir);
    if (allSegs.length < 2) {
      return null;
    }

    // Exclude the very newest segment if it was modified < 800ms ago (still being written)
    const now = Date.now();
    const stableSegs = allSegs.filter((s) => now - s.mtimeMs >= 800);
    const pool = stableSegs.length >= 2 ? stableSegs : allSegs;

    let selected = pool.filter(
      (s) => s.mtimeMs >= opts.windowStartMs && s.mtimeMs <= opts.windowEndMs
    );
    if (selected.length < 3) {
      // Fallback: take the last ~48-56 seconds (12-14 segments)
      selected = pool.slice(-13);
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
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listFile,
        '-c',
        'copy',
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
      const thumbSeekSec = Math.max(2, Math.min(18, Math.round((selected.length * SEGMENT_TIME_SEC) * 0.45)));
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
      clubTag: watcher.clubTag || detectBarcaOrMadridMenFirstTeam({ homeTeam: watcher.homeTeam, awayTeam: watcher.awayTeam }) || undefined,
      durationSec,
      sizeBytes: stat.size,
      fileName,
      posterFileName: hasPoster ? posterFileName : undefined,
      createdAt: Date.now(),
    };

    clipIndex.unshift(record);
    if (clipIndex.length > MAX_STORED_CLIPS) {
      const removed = clipIndex.splice(MAX_STORED_CLIPS);
      for (const old of removed) {
        await fsp.unlink(path.join(CLIPS_DIR, path.basename(old.fileName))).catch(() => {});
        if (old.posterFileName) {
          await fsp.unlink(path.join(CLIPS_DIR, path.basename(old.posterFileName))).catch(() => {});
        }
      }
    }
    await persistIndex();
    logger.info(
      {
        clipId,
        matchKey: watcher.matchKey,
        score: record.scoreLabel,
        minute: record.minuteLabel,
        scorer: record.scorerName,
        source: record.source,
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
  } finally {
    clipConcatInFlight = false;
  }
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

    // Reset error counter once we see fresh segments
    const segs = getRingSegmentsSorted(watcher.ringDir);
    if (segs.length > 0 && Date.now() - segs[segs.length - 1].mtimeMs < 15_000) {
      watcher.consecutiveErrors = 0;
    }

    for (const goal of diff.goalEvents) {
      scheduleAutoGoalExtraction(watcher, goal);
    }

    if (diff.disallowedGoalEvents.length > 0) {
      const latestDisallowed = diff.disallowedGoalEvents[diff.disallowedGoalEvents.length - 1];
      const prevScoreLabel = `${latestDisallowed.previousHomeScore} - ${latestDisallowed.previousAwayScore}`;
      let modified = false;
      for (const rec of clipIndex) {
        if (rec.matchKey === watcher.matchKey && rec.scoreLabel === prevScoreLabel && !rec.isDisallowedVar) {
          rec.isDisallowedVar = true;
          modified = true;
        }
      }
      if (modified) {
        await persistIndex();
      }
    }
  } catch (err) {
    logger.debug({ matchKey: watcher.matchKey, err: (err as Error)?.message }, 'goal_vault_score_poll_error');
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
        { matchKey: key, reason: finishedExpired ? 'match_finished' : 'idle_timeout', autoPinned: watcher.autoPinned },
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

  const unwrapped = unwrapStreamUrlForGoalVault(input.streamUrl, input.referer);
  if (!unwrapped) {
    throw new Error('URL de señal no válida para Goal Vault');
  }

  const ssrfCheck = await validateSafeOutboundUrl(unwrapped.url);
  if (!ssrfCheck.safe) {
    throw new Error(`URL bloqueada por seguridad (${ssrfCheck.reason || 'ssrf'})`);
  }

  const existing = activeWatchers.get(matchKey);
  if (existing && !existing.stopped) {
    existing.lastHeartbeatAt = Date.now();
    if (autoPinned) existing.autoPinned = true;
    if (detectedClub) existing.clubTag = detectedClub;
    // If stream URL changed (user switched track to a working signal), restart recorder cleanly
    if (existing.upstreamUrl !== unwrapped.url) {
      existing.upstreamUrl = unwrapped.url;
      existing.referer = unwrapped.referer;
      existing.consecutiveErrors = 0;
      spawnRingRecorder(existing);
    } else if (!existing.recording && !existing.reconnectTimer) {
      existing.consecutiveErrors = 0;
      spawnRingRecorder(existing);
    }
    return getGoalVaultMatchStatus(matchKey);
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
    upstreamUrl: unwrapped.url,
    referer: unwrapped.referer,
    userAgent: input.userAgent || CHROME_UA,
    autoPinned,
    clubTag: detectedClub,
    ffmpegProc: null,
    recording: false,
    stopped: false,
    lastHeartbeatAt: Date.now(),
    finishedAtMs: null,
    consecutiveErrors: 0,
    lastError: null,
    reconnectTimer: null,
    scorePollTimer: null,
    scorePollInFlight: false,
    prevSnapshot: null,
    capturedScoreSigs: new Set(),
    pendingClipTimers: new Set(),
  };

  activeWatchers.set(matchKey, watcher);
  spawnRingRecorder(watcher);

  // Baseline snapshot + periodic score polling
  void pollMatchScoreCycle(watcher);
  watcher.scorePollTimer = setInterval(() => {
    void pollMatchScoreCycle(watcher);
  }, SCORE_POLL_INTERVAL_MS);
  watcher.scorePollTimer.unref?.();

  logger.info(
    { matchKey, homeTeam, awayTeam, autoPinned, clubTag: detectedClub, activeCount: activeWatchers.size },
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

export function getGoalVaultMatchStatus(matchKey: string): GoalVaultMatchStatus {
  const watcher = activeWatchers.get(matchKey);
  const clipsCount = clipIndex.filter((c) => c.matchKey === matchKey).length;
  if (!watcher || watcher.stopped) {
    return {
      matchKey,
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
    matchKey,
    armed: true,
    recording: watcher.recording,
    autoPinned: watcher.autoPinned,
    clubTag: watcher.clubTag,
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
      const watcher = activeWatchers.get(clip.matchKey);
      groupsMap.set(clip.matchKey, {
        matchKey: clip.matchKey,
        homeTeam: clip.homeTeam,
        awayTeam: clip.awayTeam,
        clubTag: detectedTag,
        latestScoreLabel: clip.scoreLabel,
        latestClipAt: clip.createdAt,
        isRecordingNow: Boolean(watcher && !watcher.stopped && watcher.recording),
        autoPinned: Boolean(watcher?.autoPinned || detectedTag),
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

  // Also include currently live auto-recording Barça/Madrid matches even if 0-0 (so user sees LIVE REC status)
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

function rankChannelForAutoCapture(ch: {
  label?: string;
  lang?: string;
  sourceUrl?: string;
  health?: { status?: string };
}): number {
  let score = 0;
  const health = String(ch.health?.status || '').toLowerCase();
  if (health === 'up' || health === 'ok' || health === 'healthy') score += 50;
  else if (health === 'down' || health === 'dead') score -= 40;
  const lang = String(ch.lang || ch.label || '').toLowerCase();
  if (/\b(?:es|esp|español|castellano|movistar|dazn|laliga)\b/i.test(lang)) score += 30;
  const url = String(ch.sourceUrl || '');
  if (/\.m3u8|\/api\/hls-proxy|\/api\/ts-proxy/i.test(url)) score += 20;
  return score;
}

async function resolveChannelStreamForAutoCapture(
  sourceUrl: string
): Promise<{ url: string; referer?: string } | null> {
  const unwrapped = unwrapStreamUrlForGoalVault(sourceUrl);
  if (unwrapped && /\.(?:m3u8|ts)(?:\?|$)|\/hls\/|\/live\//i.test(unwrapped.url)) {
    return unwrapped;
  }
  try {
    const extracted = await extractLiveSportsHlsDirect(sourceUrl);
    if (extracted?.streamUrl) {
      return {
        url: extracted.streamUrl,
        referer: extracted.referer || sourceUrl,
      };
    }
  } catch {
    // fallback to direct unwrapped if http(s)
  }
  return unwrapped;
}

async function runBarcaMadridAutoScanCycle(): Promise<void> {
  if (autoBoardScanInFlight || !autoBoardFetcher) return;
  autoBoardScanInFlight = true;
  try {
    const board = await autoBoardFetcher();
    const matches = Array.isArray(board?.matches) ? board.matches : [];
    const now = Date.now();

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

      const matchKey = buildCanonicalWatchMatchKey({
        fotmobMatchId: m.fotmobMatchId,
        eventId: m.eventId,
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
      });

      const existing = activeWatchers.get(matchKey);
      if (existing && !existing.stopped && existing.recording) {
        existing.autoPinned = true;
        existing.clubTag = clubTag;
        existing.lastHeartbeatAt = now;
        continue;
      }

      const channels: Array<{
        id?: string;
        label?: string;
        lang?: string;
        sourceUrl?: string;
        health?: { status?: string };
      }> = Array.isArray(m.channels) ? m.channels : [];
      if (channels.length === 0) continue;

      const sortedChannels = [...channels]
        .filter((c) => c && typeof c.sourceUrl === 'string' && c.sourceUrl.trim().length > 0)
        .sort((a, b) => rankChannelForAutoCapture(b) - rankChannelForAutoCapture(a));

      for (const ch of sortedChannels.slice(0, 4)) {
        const srcUrl = String(ch.sourceUrl || '').trim();
        const cooldownUntil = autoChannelFailureCooldown.get(srcUrl) || 0;
        if (cooldownUntil > now) continue;

        const resolved = await resolveChannelStreamForAutoCapture(srcUrl);
        if (!resolved) {
          autoChannelFailureCooldown.set(srcUrl, now + 90_000);
          continue;
        }
        try {
          await armGoalVaultForMatch({
            matchKey,
            eventId: m.eventId ? String(m.eventId) : undefined,
            fotmobMatchId: m.fotmobMatchId ? String(m.fotmobMatchId) : undefined,
            leagueSlug: m.leagueSlug ? String(m.leagueSlug) : undefined,
            homeTeam: String(m.homeTeam),
            awayTeam: String(m.awayTeam),
            streamUrl: resolved.url,
            referer: resolved.referer,
            autoPinned: true,
            clubTag,
          });
          logger.info(
            { matchKey, clubTag, homeTeam: m.homeTeam, awayTeam: m.awayTeam, channel: ch.label },
            'goal_vault_barca_madrid_auto_armed'
          );
          break;
        } catch {
          autoChannelFailureCooldown.set(srcUrl, now + 90_000);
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
    { intervalMs: Math.max(25_000, intervalMs), retentionHours: Math.round(CLIP_TTL_MS / 3_600_000) },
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
