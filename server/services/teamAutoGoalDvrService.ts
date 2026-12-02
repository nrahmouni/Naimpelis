import crypto from 'crypto';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { ENV } from '../config/env.ts';
import { extractLiveSportsHlsDirect } from '../extractors/sportsExtractor.ts';
import { CHROME_UA } from '../extractors/httpHelpers.ts';
import { FFMPEG_BIN } from '../routes/proxies/proxyUtils.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import { validateSafeOutboundUrl } from '../utils/ssrfGuard.ts';
import { logger } from '../utils/logger.ts';
import { loadDistributedKey, saveDistributedKey } from './distributedStore.ts';
import {
  doFootballTeamNamesMatch,
  fetchRealFootballMatchDetails,
} from './footballLiveService.ts';
import {
  buildCanonicalWatchMatchKey,
  diffFootballMatchSnapshots,
} from './liveGoalStreamService.ts';
import {
  buildClipFfmpegArgs,
  extractClipPosterBuffer,
  LOGO_MARK_PATH,
  probeClipDurationSec,
  runFfmpegClipRender,
  runWithClipRenderQueue,
  sanitizeClipText,
} from './clipFfmpegRenderer.ts';
import type { FootballMatchDetails } from '../../src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const STORAGE_ROOT = process.env.AUTO_GOAL_STORAGE_DIR
  ? path.resolve(process.env.AUTO_GOAL_STORAGE_DIR)
  : path.resolve(ROOT_DIR, '.cache', 'auto-goals');
const CLIPS_DIR = path.resolve(STORAGE_ROOT, 'clips');
const INDEX_FILE = path.resolve(STORAGE_ROOT, 'index.json');

const MAX_STORED_CLIPS = 30;
const MAX_CLIP_AGE_MS = 72 * 60 * 60 * 1000;
const BOARD_SCAN_INTERVAL_MS = 25_000;
const SCORE_POLL_INTERVAL_MS = 4_500;
const HLS_POLL_INTERVAL_MS = 4_000;
const ROLLING_SEGMENT_SPAN_SEC = 150;
const STALLED_STREAM_TIMEOUT_MS = 18_000;
const MAX_ADAPTIVE_ROAR_WAIT_MS = 78_000;
const CLIP_DURATION_SEC = 28;
const MAX_SEGMENT_BYTES = 14 * 1024 * 1024;
const CLIP_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

const DISQUALIFIED_TEAM_OR_LEAGUE_RE =
  /\b(?:ecuador|guayaquil|barcelona\s*sc|ligapro|atletic|barca\s*b|barcelona\s*b|castilla|real\s*madrid\s*[bc]|femenin[oa]?|femeni|women|woman|femenil|u-?19|u-?18|juvenil|basket|baloncesto|futsal|handball|balonmano)\b/i;

const BARCELONA_FIRST_TEAM_RE = /\b(?:fc\s*barcelona|barcelona|fc\s*barca|barca)\b/i;
const REAL_MADRID_FIRST_TEAM_RE = /\breal\s+madrid\b/i;

export interface ServerAutoGoalRecord {
  id: string;
  matchKey: string;
  scoreSig: string;
  homeTeam: string;
  awayTeam: string;
  homeShort: string;
  awayShort: string;
  title: string;
  minuteLabel: string;
  scoreLabel: string;
  aspectRatio: '16:9' | '9:16';
  durationSec: number;
  createdAt: number;
  isDisallowedVar?: boolean;
  fileName: string;
  hasPoster: boolean;
}

export interface BoardMatchCandidate {
  id: string;
  eventId?: string;
  fotmobMatchId?: string;
  leagueSlug?: string;
  leagueName?: string;
  groupTitle?: string;
  kickoffMs?: number;
  statusState?: string;
  statusLabel?: string;
  homeTeam: string;
  awayTeam: string;
  homeShort?: string;
  awayShort?: string;
  homeScore?: string;
  awayScore?: string;
  channels?: Array<{
    id?: string;
    label?: string;
    lang?: string;
    sourceUrl?: string;
    health?: { status?: string };
  }>;
}

export interface ParsedHlsPlaylist {
  isMaster: boolean;
  variants: Array<{ url: string; bandwidth: number; width: number }>;
  mediaSequence: number;
  initMapUrl: string | null;
  segments: Array<{ sn: number; durationSec: number; url: string }>;
}

interface ServerBufferedSegment {
  sn: number;
  durationSec: number;
  receivedAtMs: number;
  bytes: Buffer;
  isMpegTs: boolean;
}

interface LiveMatchWorker {
  matchKey: string;
  match: BoardMatchCandidate;
  stopped: boolean;
  lastActiveAt: number;
  channelIndex: number;
  resolvedStream: { m3u8Url: string; referer: string } | null;
  initBytes: Buffer | null;
  segments: ServerBufferedSegment[];
  lastSn: number;
  lastNewSegmentAtMs: number;
  consecutiveStreamErrors: number;
  hlsTimer: ReturnType<typeof setTimeout> | null;
  scoreTimer: ReturnType<typeof setTimeout> | null;
  prevDetails: FootballMatchDetails | null;
  capturedScoreSigs: Set<string>;
  pendingGoals: Map<string, { timer: ReturnType<typeof setTimeout>; scoreSig: string }>;
  lastCapturedScoreSig: string;
  pendingScoreDropPolls: number;
  finishedAtMs: number | null;
}

function normalizeAscii(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function isBarcelonaOrMadridMenMatch(match: {
  homeTeam?: string;
  awayTeam?: string;
  leagueName?: string;
  leagueSlug?: string;
  groupTitle?: string;
}): boolean {
  const home = normalizeAscii(match.homeTeam || '');
  const away = normalizeAscii(match.awayTeam || '');
  const context = normalizeAscii(
    `${match.homeTeam || ''} ${match.awayTeam || ''} ${match.leagueName || ''} ${match.leagueSlug || ''} ${match.groupTitle || ''}`
  );

  if (DISQUALIFIED_TEAM_OR_LEAGUE_RE.test(context)) {
    return false;
  }

  const isTargetTeam = (name: string) =>
    BARCELONA_FIRST_TEAM_RE.test(name) || REAL_MADRID_FIRST_TEAM_RE.test(name);

  return isTargetTeam(home) || isTargetTeam(away);
}

export function isValidAutoGoalClipId(id: string): boolean {
  return CLIP_ID_RE.test(String(id || ''));
}

export function parseHlsPlaylist(m3uText: string, baseUrl: string): ParsedHlsPlaylist {
  const lines = String(m3uText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.some((l) => l.startsWith('#EXT-X-STREAM-INF'))) {
    const variants: Array<{ url: string; bandwidth: number; width: number }> = [];
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
      const bwMatch = line.match(/BANDWIDTH=(\d+)/i);
      const resMatch = line.match(/RESOLUTION=(\d+)x\d+/i);
      const nextUri = lines[i + 1];
      if (nextUri && !nextUri.startsWith('#')) {
        try {
          variants.push({
            url: new URL(nextUri, baseUrl).href,
            bandwidth: bwMatch ? Number(bwMatch[1]) : 0,
            width: resMatch ? Number(resMatch[1]) : 0,
          });
        } catch {
          // ignore invalid URI
        }
      }
    }
    return {
      isMaster: true,
      variants,
      mediaSequence: 0,
      initMapUrl: null,
      segments: [],
    };
  }

  let mediaSequence = 0;
  let initMapUrl: string | null = null;
  let currentDuration = 4;
  let seqOffset = 0;
  const segments: Array<{ sn: number; durationSec: number; url: string }> = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
      const n = Number.parseInt(line.slice('#EXT-X-MEDIA-SEQUENCE:'.length), 10);
      if (Number.isFinite(n) && n >= 0) mediaSequence = n;
      continue;
    }
    if (line.startsWith('#EXT-X-MAP:')) {
      const uriMatch = line.match(/URI=["']([^"']+)["']/i);
      if (uriMatch && uriMatch[1]) {
        try {
          initMapUrl = new URL(uriMatch[1], baseUrl).href;
        } catch {
          // ignore
        }
      }
      continue;
    }
    if (line.startsWith('#EXTINF:')) {
      const durStr = line.slice('#EXTINF:'.length).split(',')[0];
      const dur = Number.parseFloat(durStr);
      currentDuration = Number.isFinite(dur) && dur > 0 ? dur : 4;
      continue;
    }
    if (!line.startsWith('#')) {
      try {
        segments.push({
          sn: mediaSequence + seqOffset,
          durationSec: currentDuration,
          url: new URL(line, baseUrl).href,
        });
        seqOffset += 1;
        currentDuration = 4;
      } catch {
        // ignore invalid segment URL
      }
    }
  }

  return {
    isMaster: false,
    variants: [],
    mediaSequence,
    initMapUrl,
    segments,
  };
}

export interface RoarWindowAnalysis {
  offsetSec: number;
  peakTimeSec: number | null;
  confident: boolean;
  tailAfterPeakSec: number;
}

export function analyzeAudioPeakWindow(
  samples: Array<{ timeSec: number; rmsDb: number }>,
  totalDurationSec: number,
  targetWindowSec = CLIP_DURATION_SEC,
  earliestPlausibleTimeSec = 0
): RoarWindowAnalysis {
  if (!Number.isFinite(totalDurationSec) || totalDurationSec <= targetWindowSec + 1.5) {
    return { offsetSec: 0, peakTimeSec: null, confident: false, tailAfterPeakSec: 0 };
  }
  const fallbackOffset = Math.max(0, Number((totalDurationSec - targetWindowSec).toFixed(2)));
  if (!Array.isArray(samples) || samples.length < 12) {
    return { offsetSec: fallbackOffset, peakTimeSec: null, confident: false, tailAfterPeakSec: 0 };
  }

  const linear = samples
    .filter((s) => Number.isFinite(s.timeSec) && Number.isFinite(s.rmsDb))
    .map((s) => ({
      timeSec: s.timeSec,
      amp: s.rmsDb <= -75 ? 0 : Math.pow(10, Math.min(0, s.rmsDb) / 20),
    }));

  if (linear.length < 12) {
    return { offsetSec: fallbackOffset, peakTimeSec: null, confident: false, tailAfterPeakSec: 0 };
  }

  // Trimmed lower-65% baseline so a long goal celebration doesn't inflate baseline and hide itself
  const sortedAmps = linear.map((x) => x.amp).sort((a, b) => a - b);
  const keepCount = Math.max(6, Math.floor(sortedAmps.length * 0.65));
  let quietSum = 0;
  for (let i = 0; i < keepCount; i += 1) quietSum += sortedAmps[i];
  const quietMean = quietSum / keepCount;
  if (quietMean < 0.0035) {
    return { offsetSec: fallbackOffset, peakTimeSec: null, confident: false, tailAfterPeakSec: 0 };
  }

  const minSearchTime = Math.max(
    Math.min(16, totalDurationSec * 0.25),
    Math.min(Math.max(0, earliestPlausibleTimeSec), Math.max(0, totalDurationSec - 12))
  );
  const maxSearchTime = Math.max(minSearchTime + 1.5, totalDurationSec - 3);

  let bestPeakTime = -1;
  let bestPeakScore = 0;

  for (let i = 1; i < linear.length - 1; i += 1) {
    const cur = linear[i];
    if (cur.timeSec < minSearchTime || cur.timeSec > maxSearchTime) continue;
    const localAvg = (linear[i - 1].amp + cur.amp + linear[i + 1].amp) / 3;
    const localPeak = Math.max(linear[i - 1].amp, cur.amp, linear[i + 1].amp);

    // Local preceding 12s baseline catches sharp commentator/crowd surges even on quieter away goals
    let prevSum = 0;
    let prevCnt = 0;
    for (let j = i - 1; j >= 0; j -= 1) {
      const dt = cur.timeSec - linear[j].timeSec;
      if (dt > 13) break;
      if (dt >= 2) {
        prevSum += linear[j].amp;
        prevCnt += 1;
      }
    }
    const prevMean = prevCnt >= 4 ? prevSum / prevCnt : quietMean;
    const surgeOverLocal = prevMean > 0 ? localAvg / prevMean : 1;
    const meetsGlobal = localAvg >= Math.max(0.018, quietMean * 1.48) && localPeak >= quietMean * 1.68;
    const meetsLocalSurge =
      localAvg >= Math.max(0.016, quietMean * 1.32) &&
      surgeOverLocal >= 1.46 &&
      localPeak >= prevMean * 1.62;

    if (meetsGlobal || meetsLocalSurge) {
      const compositeScore = localAvg * Math.min(2.5, Math.max(1, surgeOverLocal));
      if (compositeScore > bestPeakScore) {
        bestPeakScore = compositeScore;
        bestPeakTime = cur.timeSec;
      }
    }
  }

  if (bestPeakTime < 0) {
    return { offsetSec: fallbackOffset, peakTimeSec: null, confident: false, tailAfterPeakSec: 0 };
  }

  const tailAfterPeakSec = Math.max(0, Number((totalDurationSec - bestPeakTime).toFixed(2)));
  const rawStart = bestPeakTime - 18;
  const clampedStart = Math.max(0, Math.min(totalDurationSec - targetWindowSec, rawStart));
  return {
    offsetSec: Number(clampedStart.toFixed(2)),
    peakTimeSec: Number(bestPeakTime.toFixed(2)),
    confident: true,
    tailAfterPeakSec,
  };
}

export function selectAudioPeakWindowOffsetSec(
  samples: Array<{ timeSec: number; rmsDb: number }>,
  totalDurationSec: number,
  targetWindowSec = CLIP_DURATION_SEC
): number {
  return analyzeAudioPeakWindow(samples, totalDurationSec, targetWindowSec, 0).offsetSec;
}

function detectRoarOffsetFromAudioFile(
  mediaPath: string,
  inputFormat: 'ts' | 'fmp4',
  totalDurationSec: number,
  earliestPlausibleTimeSec = 0
): Promise<RoarWindowAnalysis> {
  return new Promise((resolve) => {
    const fallbackOffset = Math.max(0, Number((totalDurationSec - CLIP_DURATION_SEC).toFixed(2)));
    const fallback: RoarWindowAnalysis = {
      offsetSec: fallbackOffset,
      peakTimeSec: null,
      confident: false,
      tailAfterPeakSec: 0,
    };
    const args: string[] = ['-v', 'error'];
    if (inputFormat === 'ts') args.push('-f', 'mpegts');
    args.push(
      '-i',
      mediaPath,
      '-vn',
      '-af',
      'astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-',
      '-f',
      'null',
      '-'
    );

    const child = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    let stdout = '';
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve(fallback);
    }, 8_000);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > 200_000) stdout = stdout.slice(-200_000);
    });

    child.on('error', () => {
      clearTimeout(timer);
      resolve(fallback);
    });

    child.on('close', () => {
      clearTimeout(timer);
      const samples: Array<{ timeSec: number; rmsDb: number }> = [];
      let currentPts = -1;
      for (const line of stdout.split(/\r?\n/)) {
        const ptsMatch = line.match(/pts_time:([0-9.]+)/);
        if (ptsMatch) {
          currentPts = Number.parseFloat(ptsMatch[1]);
          continue;
        }
        const rmsMatch = line.match(/lavfi\.astats\.Overall\.RMS_level=([-0-9.]+)/);
        if (rmsMatch && currentPts >= 0) {
          const db = Number.parseFloat(rmsMatch[1]);
          if (Number.isFinite(db)) {
            samples.push({ timeSec: currentPts, rmsDb: db });
          }
        }
      }
      resolve(
        analyzeAudioPeakWindow(samples, totalDurationSec, CLIP_DURATION_SEC, earliestPlausibleTimeSec)
      );
    });
  });
}

let storedRecords: ServerAutoGoalRecord[] = [];
let indexInitialized = false;
const activeWorkers = new Map<string, LiveMatchWorker>();
let boardScanTimer: ReturnType<typeof setInterval> | null = null;
let serviceStopped = false;
let boardFetcherFn: (() => Promise<{ dateKey: string; matches: any[] }>) | null = null;

async function ensureStorageReady(): Promise<void> {
  if (indexInitialized) return;
  indexInitialized = true;
  try {
    await fs.promises.mkdir(CLIPS_DIR, { recursive: true });
    const mergedById = new Map<string, ServerAutoGoalRecord>();
    const now = Date.now();
    const ingestCandidates = (items: unknown) => {
      if (!Array.isArray(items)) return;
      for (const rec of items) {
        if (!rec || !isValidAutoGoalClipId((rec as ServerAutoGoalRecord).id)) continue;
        if (now - Number((rec as ServerAutoGoalRecord).createdAt || 0) > MAX_CLIP_AGE_MS) continue;
        const mp4Path = path.resolve(CLIPS_DIR, `${(rec as ServerAutoGoalRecord).id}.mp4`);
        if (mp4Path.startsWith(CLIPS_DIR + path.sep) && fs.existsSync(mp4Path)) {
          mergedById.set((rec as ServerAutoGoalRecord).id, rec as ServerAutoGoalRecord);
        }
      }
    };

    if (fs.existsSync(INDEX_FILE)) {
      const raw = await fs.promises.readFile(INDEX_FILE, 'utf8');
      ingestCandidates(JSON.parse(raw));
    }
    const remoteIndex = await loadDistributedKey<ServerAutoGoalRecord[]>('auto-goals:index:v1').catch(() => null);
    if (remoteIndex) {
      ingestCandidates(remoteIndex);
    }

    storedRecords = Array.from(mergedById.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, MAX_STORED_CLIPS);
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, 'auto_goal_dvr_init_storage_failed');
  }
}

async function persistIndexAndPrune(): Promise<void> {
  await fs.promises.mkdir(CLIPS_DIR, { recursive: true });
  const now = Date.now();
  const sorted = [...storedRecords].sort((a, b) => b.createdAt - a.createdAt);
  const kept: ServerAutoGoalRecord[] = [];
  const evicted: ServerAutoGoalRecord[] = [];

  for (const rec of sorted) {
    if (now - rec.createdAt <= MAX_CLIP_AGE_MS && kept.length < MAX_STORED_CLIPS) {
      kept.push(rec);
    } else {
      evicted.push(rec);
    }
  }

  storedRecords = kept;
  for (const old of evicted) {
    if (!isValidAutoGoalClipId(old.id)) continue;
    const mp4Path = path.resolve(CLIPS_DIR, `${old.id}.mp4`);
    const jpgPath = path.resolve(CLIPS_DIR, `${old.id}.jpg`);
    if (mp4Path.startsWith(CLIPS_DIR + path.sep)) {
      await fs.promises.rm(mp4Path, { force: true }).catch(() => {});
    }
    if (jpgPath.startsWith(CLIPS_DIR + path.sep)) {
      await fs.promises.rm(jpgPath, { force: true }).catch(() => {});
    }
  }

  const tmpIndex = `${INDEX_FILE}.tmp`;
  await fs.promises.writeFile(tmpIndex, JSON.stringify(kept, null, 2), 'utf8');
  await fs.promises.rename(tmpIndex, INDEX_FILE);
  void saveDistributedKey('auto-goals:index:v1', kept, Math.round(MAX_CLIP_AGE_MS / 1000)).catch(() => {});
}

function isMpegTsPayload(buf: Buffer): boolean {
  return buf.length >= 189 && buf[0] === 0x47 && buf[188] === 0x47;
}

function getLocalLoopbackOrigin(): string {
  return `http://127.0.0.1:${ENV.port}`;
}

function isTrustedLocalLoopbackUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return (
      u.protocol === 'http:' &&
      u.hostname === '127.0.0.1' &&
      Number(u.port || 80) === ENV.port &&
      u.pathname.startsWith('/api/')
    );
  } catch {
    return false;
  }
}

function normalizeCandidateStreamUrl(rawUrl: string): string {
  const clean = String(rawUrl || '').trim();
  if (clean.startsWith('/api/')) {
    return `${getLocalLoopbackOrigin()}${clean}`;
  }
  return clean;
}

async function fetchSafeText(
  url: string,
  referer: string,
  timeoutMs = 4500
): Promise<{ text: string; finalUrl: string } | null> {
  if (isTrustedLocalLoopbackUrl(url)) {
    const res = await fetch(url, {
      headers: {
        'User-Agent': CHROME_UA,
        Accept: '*/*',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const text = await res.text();
    return { text, finalUrl: res.url || url };
  }

  const safe = await validateSafeOutboundUrl(url);
  if (!safe.safe) return null;
  const res = await streamingFetch(safe.url.href, {
    headers: {
      Referer: referer,
      'User-Agent': CHROME_UA,
      Accept: '*/*',
    },
    timeoutMs,
  });
  if (!res.ok) return null;
  const text = await res.text();
  return { text, finalUrl: res.url || safe.url.href };
}

async function fetchSafeBinary(url: string, referer: string, timeoutMs = 8000): Promise<Buffer | null> {
  if (isTrustedLocalLoopbackUrl(url)) {
    const res = await fetch(url, {
      headers: {
        'User-Agent': CHROME_UA,
        Accept: '*/*',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const arrBuf = await res.arrayBuffer();
    if (!arrBuf || arrBuf.byteLength === 0 || arrBuf.byteLength > MAX_SEGMENT_BYTES) {
      return null;
    }
    return Buffer.from(arrBuf);
  }

  const safe = await validateSafeOutboundUrl(url);
  if (!safe.safe) return null;
  const res = await streamingFetch(safe.url.href, {
    headers: {
      Referer: referer,
      'User-Agent': CHROME_UA,
      Accept: '*/*',
    },
    timeoutMs,
  });
  if (!res.ok) return null;
  const arrBuf = await res.arrayBuffer();
  if (!arrBuf || arrBuf.byteLength === 0 || arrBuf.byteLength > MAX_SEGMENT_BYTES) {
    return null;
  }
  return Buffer.from(arrBuf);
}

function getPrioritizedChannels(match: BoardMatchCandidate) {
  const raw = Array.isArray(match.channels) ? match.channels : [];
  return raw
    .filter((ch) => ch?.sourceUrl && ch.health?.status !== 'down')
    .sort((a, b) => {
      const aEs = String(a.lang || '').toUpperCase() === 'ES' ? 0 : 1;
      const bEs = String(b.lang || '').toUpperCase() === 'ES' ? 0 : 1;
      return aEs - bEs;
    });
}

async function verifyPlayableHlsCandidate(
  candidateUrl: string,
  referer: string
): Promise<{ m3u8Url: string; referer: string } | null> {
  const direct = await fetchSafeText(candidateUrl, referer, 4500).catch(() => null);
  if (direct && direct.text.includes('#EXTM3U')) {
    return { m3u8Url: direct.finalUrl, referer };
  }
  // Fallback through local HLS proxy when external stream blocks direct server fetches without proxy headers
  if (!isTrustedLocalLoopbackUrl(candidateUrl) && candidateUrl.startsWith('http')) {
    const proxiedUrl = `${getLocalLoopbackOrigin()}/api/hls-proxy?url=${encodeURIComponent(candidateUrl)}${
      referer ? `&referer=${encodeURIComponent(referer)}` : ''
    }`;
    const proxied = await fetchSafeText(proxiedUrl, getLocalLoopbackOrigin(), 5000).catch(() => null);
    if (proxied && proxied.text.includes('#EXTM3U')) {
      return { m3u8Url: proxied.finalUrl, referer: getLocalLoopbackOrigin() };
    }
  }
  return null;
}

async function resolveWorkerHlsStream(worker: LiveMatchWorker): Promise<{ m3u8Url: string; referer: string } | null> {
  const channels = getPrioritizedChannels(worker.match);
  if (channels.length === 0) return null;

  for (let offset = 0; offset < Math.min(channels.length, 8); offset += 1) {
    const idx = (worker.channelIndex + offset) % channels.length;
    const ch = channels[idx];
    const rawSrc = String(ch?.sourceUrl || '').trim();
    if (!rawSrc) continue;

    const normalized = normalizeCandidateStreamUrl(rawSrc);
    if (!normalized.startsWith('http')) continue;

    if (isTrustedLocalLoopbackUrl(normalized) || /\.m3u8(\?|$)/i.test(normalized)) {
      const ref = isTrustedLocalLoopbackUrl(normalized)
        ? getLocalLoopbackOrigin()
        : new URL(normalized).origin + '/';
      const verified = await verifyPlayableHlsCandidate(normalized, ref);
      if (verified) {
        worker.channelIndex = idx;
        return verified;
      }
      continue;
    }

    try {
      const extracted = await extractLiveSportsHlsDirect(normalized);
      if (extracted?.streamUrl && !extracted.isBrokenGreenFeed) {
        const ref = extracted.referer || new URL(normalized).origin + '/';
        const verified = await verifyPlayableHlsCandidate(extracted.streamUrl, ref);
        if (verified) {
          worker.channelIndex = idx;
          return verified;
        }
      }
    } catch {
      // try next channel
    }
  }
  return null;
}

async function pollWorkerHlsOnce(worker: LiveMatchWorker): Promise<void> {
  if (worker.stopped || serviceStopped) return;

  if (!worker.resolvedStream) {
    worker.resolvedStream = await resolveWorkerHlsStream(worker);
    if (!worker.resolvedStream) return;
  }

  const { m3u8Url, referer } = worker.resolvedStream;
  const playlistRes = await fetchSafeText(m3u8Url, referer, 4500).catch(() => null);
  if (!playlistRes || !playlistRes.text.includes('#EXTM3U')) {
    worker.consecutiveStreamErrors += 1;
    if (worker.consecutiveStreamErrors >= 3) {
      worker.resolvedStream = null;
      worker.channelIndex += 1;
      worker.consecutiveStreamErrors = 0;
      worker.lastSn = -1;
    }
    return;
  }

  let parsed = parseHlsPlaylist(playlistRes.text, playlistRes.finalUrl);
  let activeBaseUrl = playlistRes.finalUrl;

  if (parsed.isMaster && parsed.variants.length > 0) {
    const chosen =
      [...parsed.variants]
        .filter((v) => v.width === 0 || v.width <= 1920)
        .sort((a, b) => b.bandwidth - a.bandwidth)[0] || parsed.variants[0];
    const variantRes = await fetchSafeText(chosen.url, referer, 4500).catch(() => null);
    if (!variantRes || !variantRes.text.includes('#EXTM3U')) {
      worker.consecutiveStreamErrors += 1;
      return;
    }
    parsed = parseHlsPlaylist(variantRes.text, variantRes.finalUrl);
    activeBaseUrl = variantRes.finalUrl;
    worker.resolvedStream = { m3u8Url: activeBaseUrl, referer };
  }

  if (parsed.segments.length === 0) {
    worker.consecutiveStreamErrors += 1;
    return;
  }
  worker.consecutiveStreamErrors = 0;

  if (parsed.initMapUrl && !worker.initBytes) {
    const initBuf = await fetchSafeBinary(parsed.initMapUrl, referer, 5000).catch(() => null);
    if (initBuf) worker.initBytes = initBuf;
  }

  const targetSegments =
    worker.lastSn < 0
      ? parsed.segments.slice(-5)
      : parsed.segments.filter((s) => s.sn > worker.lastSn).slice(-6);

  let downloadedAny = false;
  for (const seg of targetSegments) {
    if (worker.stopped || serviceStopped) return;
    const bytes = await fetchSafeBinary(seg.url, referer, 7500).catch(() => null);
    if (!bytes || bytes.length < 1024) continue;
    downloadedAny = true;
    worker.lastNewSegmentAtMs = Date.now();
    worker.segments.push({
      sn: seg.sn,
      durationSec: seg.durationSec,
      receivedAtMs: Date.now(),
      bytes,
      isMpegTs: isMpegTsPayload(bytes),
    });
    worker.lastSn = Math.max(worker.lastSn, seg.sn);
  }

  // Frozen-stream watchdog: rotate to backup channel if HLS sequence stops advancing for > 18s
  if (!downloadedAny) {
    if (
      worker.lastNewSegmentAtMs > 0 &&
      Date.now() - worker.lastNewSegmentAtMs > STALLED_STREAM_TIMEOUT_MS
    ) {
      logger.info({ matchKey: worker.matchKey }, 'server_auto_goal_stalled_stream_rotating');
      worker.resolvedStream = null;
      worker.channelIndex += 1;
      worker.consecutiveStreamErrors = 0;
      worker.lastSn = -1;
      worker.initBytes = null;
      worker.lastNewSegmentAtMs = Date.now();
    }
  }

  // Retain last ~150 seconds of segments in RAM
  let totalSec = worker.segments.reduce((acc, s) => acc + s.durationSec, 0);
  while (worker.segments.length > 4 && totalSec > ROLLING_SEGMENT_SPAN_SEC) {
    const removed = worker.segments.shift()!;
    totalSec -= removed.durationSec;
  }
}

function buildCombinedSegmentSnapshot(
  worker: LiveMatchWorker,
  segmentsSlice: ServerBufferedSegment[]
): { combinedBuf: Buffer; inputFormat: 'ts' | 'fmp4'; totalSpanSec: number; bufferStartMs: number } | null {
  if (segmentsSlice.length < 2) return null;
  const allTs = segmentsSlice.every((s) => s.isMpegTs);
  const inputFormat: 'ts' | 'fmp4' = allTs ? 'ts' : 'fmp4';
  const combinedBuf = Buffer.concat([
    ...(!allTs && worker.initBytes ? [worker.initBytes] : []),
    ...segmentsSlice.map((s) => s.bytes),
  ]);
  if (combinedBuf.length < 16_384) return null;
  const totalSpanSec = segmentsSlice.reduce((sum, s) => sum + s.durationSec, 0);
  const firstSeg = segmentsSlice[0];
  const bufferStartMs = firstSeg.receivedAtMs - firstSeg.durationSec * 1000;
  return { combinedBuf, inputFormat, totalSpanSec, bufferStartMs };
}

async function probeBufferedRoarForGoal(
  worker: LiveMatchWorker,
  detectedAtMs: number
): Promise<{
  ready: boolean;
  startOffsetSec: number;
  waitMoreMs?: number;
}> {
  const snapshotSegments = [...worker.segments];
  const snap = buildCombinedSegmentSnapshot(worker, snapshotSegments);
  if (!snap || snap.totalSpanSec < CLIP_DURATION_SEC + 2) {
    return { ready: false, startOffsetSec: 0 };
  }

  const probeDir = path.join(os.tmpdir(), `riffan-probe-${crypto.randomUUID().slice(0, 8)}`);
  const ext = snap.inputFormat === 'ts' ? 'ts' : 'mp4';
  const probeInput = path.join(probeDir, `probe.${ext}`);
  try {
    await fs.promises.mkdir(probeDir, { recursive: true });
    await fs.promises.writeFile(probeInput, snap.combinedBuf);
    const probedDur = (await probeClipDurationSec(probeInput)) || snap.totalSpanSec;
    // Allow stream to be up to 22s ahead of scoreboard or anywhere after scoreboard
    const earliestPlausibleSec = Math.max(
      0,
      (detectedAtMs - 22_000 - snap.bufferStartMs) / 1000
    );
    const analysis = await detectRoarOffsetFromAudioFile(
      probeInput,
      snap.inputFormat,
      probedDur,
      earliestPlausibleSec
    );
    if (analysis.confident) {
      if (analysis.tailAfterPeakSec >= 9.5) {
        return { ready: true, startOffsetSec: analysis.offsetSec };
      }
      return {
        ready: false,
        startOffsetSec: analysis.offsetSec,
        waitMoreMs: Math.max(3_500, Math.ceil((10.5 - analysis.tailAfterPeakSec) * 1000)),
      };
    }
    return { ready: false, startOffsetSec: analysis.offsetSec };
  } catch {
    return { ready: false, startOffsetSec: Math.max(0, snap.totalSpanSec - CLIP_DURATION_SEC) };
  } finally {
    await fs.promises.rm(probeDir, { recursive: true, force: true }).catch(() => {});
  }
}

function resolveLatestGoalMetadata(
  worker: LiveMatchWorker,
  fallback: {
    minuteLabel: string;
    scorerLabel: string;
    homeScore: number;
    awayScore: number;
  }
): {
  minuteLabel: string;
  scorerLabel: string;
  homeScore: number;
  awayScore: number;
} {
  const latest = worker.prevDetails;
  if (!latest) return fallback;
  const goals = (latest.events || []).filter((e) => e.type === 'goal');
  const lastGoal = goals[goals.length - 1];
  if (!lastGoal) return fallback;
  const teamName =
    lastGoal.side === 'home'
      ? latest.homeShort || latest.homeTeam || ''
      : lastGoal.side === 'away'
      ? latest.awayShort || latest.awayTeam || ''
      : '';
  const enrichedScorer =
    lastGoal.playerName && lastGoal.playerName !== teamName
      ? teamName
        ? `${lastGoal.playerName} (${teamName})`
        : lastGoal.playerName
      : fallback.scorerLabel;
  return {
    minuteLabel: lastGoal.clock || fallback.minuteLabel,
    scorerLabel: enrichedScorer || fallback.scorerLabel,
    homeScore: fallback.homeScore,
    awayScore: fallback.awayScore,
  };
}

async function renderAndPersistGoalFromWorker(
  worker: LiveMatchWorker,
  goalInfo: {
    scoreSig: string;
    detectedAtMs: number;
    minuteLabel: string;
    scorerLabel: string;
    homeScore: number;
    awayScore: number;
  }
): Promise<void> {
  const snapshotSegments = [...worker.segments];
  const snap = buildCombinedSegmentSnapshot(worker, snapshotSegments);
  if (!snap) {
    worker.capturedScoreSigs.delete(goalInfo.scoreSig);
    return;
  }

  const enrichedGoal = resolveLatestGoalMetadata(worker, goalInfo);
  const clipId = `bg_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
  const ext = snap.inputFormat === 'ts' ? 'ts' : 'mp4';
  const jobDir = path.join(os.tmpdir(), `riffan-bg-goal-${clipId}`);
  const inputPath = path.join(jobDir, `input.${ext}`);
  const tempMp4 = path.join(jobDir, 'output.mp4');
  const tempPoster = path.join(jobDir, 'poster.jpg');

  const hAbbr = worker.match.homeShort || worker.match.homeTeam.slice(0, 3).toUpperCase();
  const aAbbr = worker.match.awayShort || worker.match.awayTeam.slice(0, 3).toUpperCase();
  const scoreLabel = `${enrichedGoal.homeScore}-${enrichedGoal.awayScore}`;
  const scorebugLabel = sanitizeClipText(
    `${hAbbr} ${enrichedGoal.homeScore} - ${enrichedGoal.awayScore} ${aAbbr} · ${enrichedGoal.minuteLabel}`,
    28
  );
  const clipTitle = sanitizeClipText(
    enrichedGoal.scorerLabel
      ? `Gol ${enrichedGoal.scorerLabel} (${hAbbr} vs ${aAbbr})`
      : `Gol ${worker.match.homeTeam} vs ${worker.match.awayTeam}`,
    46
  );

  try {
    await ensureStorageReady();
    await fs.promises.mkdir(jobDir, { recursive: true });
    await fs.promises.writeFile(inputPath, snap.combinedBuf);

    const probedDur = (await probeClipDurationSec(inputPath)) || snap.totalSpanSec;
    const earliestPlausibleSec = Math.max(
      0,
      (goalInfo.detectedAtMs - 22_000 - snap.bufferStartMs) / 1000
    );
    const roarAnalysis = await detectRoarOffsetFromAudioFile(
      inputPath,
      snap.inputFormat,
      probedDur,
      earliestPlausibleSec
    );
    const startOffsetSec = roarAnalysis.offsetSec;
    const hasLogoMark = fs.existsSync(LOGO_MARK_PATH);

    await runWithClipRenderQueue(async () => {
      const args = buildClipFfmpegArgs({
        inputPath,
        inputFormat: snap.inputFormat,
        outputPath: tempMp4,
        aspect: '16:9',
        alreadyWatermarked: false,
        hasLogoMark,
        clipTitle,
        scoreLabel: scorebugLabel,
        sseofSec: null,
        startOffsetSec: startOffsetSec > 0.2 ? startOffsetSec : null,
        durationSec: CLIP_DURATION_SEC,
      });

      try {
        await runFfmpegClipRender(args);
      } catch {
        const retryArgs = buildClipFfmpegArgs({
          inputPath,
          inputFormat: snap.inputFormat,
          outputPath: tempMp4,
          aspect: '16:9',
          alreadyWatermarked: false,
          hasLogoMark,
          clipTitle,
          scoreLabel: scorebugLabel,
          sseofSec: null,
          startOffsetSec: null,
          durationSec: CLIP_DURATION_SEC,
        });
        await runFfmpegClipRender(retryArgs);
      }
    });

    const outStat = await fs.promises.stat(tempMp4).catch(() => null);
    const probedOutDuration = await probeClipDurationSec(tempMp4);
    if (!outStat || outStat.size < 32_768 || !probedOutDuration || probedOutDuration < 6) {
      throw new Error('Rendered MP4 failed output integrity check');
    }
    const finalDuration = probedOutDuration;
    const posterBuf = await extractClipPosterBuffer(tempMp4, tempPoster, finalDuration);

    const finalMp4Path = path.resolve(CLIPS_DIR, `${clipId}.mp4`);
    const finalJpgPath = path.resolve(CLIPS_DIR, `${clipId}.jpg`);
    if (!finalMp4Path.startsWith(CLIPS_DIR + path.sep)) return;

    await fs.promises.copyFile(tempMp4, finalMp4Path);
    if (posterBuf && finalJpgPath.startsWith(CLIPS_DIR + path.sep)) {
      await fs.promises.writeFile(finalJpgPath, posterBuf);
    }

    const record: ServerAutoGoalRecord = {
      id: clipId,
      matchKey: worker.matchKey,
      scoreSig: goalInfo.scoreSig,
      homeTeam: worker.match.homeTeam,
      awayTeam: worker.match.awayTeam,
      homeShort: hAbbr,
      awayShort: aAbbr,
      title: enrichedGoal.scorerLabel ? `Gol · ${enrichedGoal.scorerLabel}` : `Gol · ${hAbbr} vs ${aAbbr}`,
      minuteLabel: enrichedGoal.minuteLabel || 'EN VIVO',
      scoreLabel,
      aspectRatio: '16:9',
      durationSec: Math.round(finalDuration),
      createdAt: Date.now(),
      isDisallowedVar: false,
      fileName: `riffantv_${hAbbr}_${aAbbr}_${scoreLabel}.mp4`.replace(/[^a-zA-Z0-9._-]/g, '_'),
      hasPoster: Boolean(posterBuf),
    };

    storedRecords.unshift(record);
    await persistIndexAndPrune();
    logger.info(
      {
        clipId,
        match: `${worker.match.homeTeam} vs ${worker.match.awayTeam}`,
        scoreLabel,
        roarConfident: roarAnalysis.confident,
      },
      'server_auto_goal_saved'
    );
  } catch (err) {
    worker.capturedScoreSigs.delete(goalInfo.scoreSig);
    logger.warn(
      { err: (err as Error)?.message, match: worker.matchKey },
      'server_auto_goal_render_failed'
    );
  } finally {
    await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
  }
}

function scheduleAdaptiveGoalCapture(
  worker: LiveMatchWorker,
  goalInfo: {
    scoreSig: string;
    detectedAtMs: number;
    minuteLabel: string;
    scorerLabel: string;
    homeScore: number;
    awayScore: number;
  }
): void {
  const scheduleCheck = (delayMs: number) => {
    const timer = setTimeout(() => {
      void (async () => {
        if (worker.stopped || serviceStopped) {
          worker.pendingGoals.delete(goalInfo.scoreSig);
          return;
        }
        const elapsedMs = Date.now() - goalInfo.detectedAtMs;
        const probe = await probeBufferedRoarForGoal(worker, goalInfo.detectedAtMs);

        if (probe.ready || elapsedMs >= MAX_ADAPTIVE_ROAR_WAIT_MS) {
          worker.pendingGoals.delete(goalInfo.scoreSig);
          await renderAndPersistGoalFromWorker(worker, goalInfo);
          return;
        }

        const nextDelay = probe.waitMoreMs
          ? Math.min(probe.waitMoreMs, MAX_ADAPTIVE_ROAR_WAIT_MS - elapsedMs + 500)
          : Math.min(7_500, MAX_ADAPTIVE_ROAR_WAIT_MS - elapsedMs + 500);
        scheduleCheck(Math.max(2_500, nextDelay));
      })();
    }, delayMs);

    worker.pendingGoals.set(goalInfo.scoreSig, { timer, scoreSig: goalInfo.scoreSig });
  };

  // First check at 16s (fast/synced stream), then adaptively waits up to 78s for delayed IPTV streams
  scheduleCheck(16_000);
}

async function pollWorkerScoreOnce(worker: LiveMatchWorker): Promise<void> {
  if (worker.stopped || serviceStopped) return;
  try {
    const details = await fetchRealFootballMatchDetails({
      eventId: worker.match.eventId,
      fotmobMatchId: worker.match.fotmobMatchId,
      leagueSlug: worker.match.leagueSlug,
      homeTeam: worker.match.homeTeam,
      awayTeam: worker.match.awayTeam,
      maxCacheAgeMs: 4_000,
    });
    if (!details) return;

    if (details.statusState === 'finished' && !worker.finishedAtMs) {
      worker.finishedAtMs = Date.now();
    }

    if (!worker.prevDetails) {
      worker.prevDetails = details;
      return;
    }

    const diff = diffFootballMatchSnapshots(worker.matchKey, worker.prevDetails, details);
    worker.prevDetails = details;

    if (diff.disallowedGoalEvents.length > 0) {
      const hasExplicitVarEvent = diff.disallowedGoalEvents.some(
        (ev) => ev.reason && !/^VAR · Gol anulado$/i.test(ev.reason.trim())
      );
      worker.pendingScoreDropPolls += 1;
      if (hasExplicitVarEvent || worker.pendingScoreDropPolls >= 2) {
        worker.pendingScoreDropPolls = 0;
        for (const varEv of diff.disallowedGoalEvents) {
          if (worker.lastCapturedScoreSig) {
            const pending = worker.pendingGoals.get(worker.lastCapturedScoreSig);
            if (pending) {
              clearTimeout(pending.timer);
              worker.pendingGoals.delete(worker.lastCapturedScoreSig);
            }
            worker.capturedScoreSigs.delete(worker.lastCapturedScoreSig);

            const recentSaved = storedRecords.find(
              (r) =>
                r.matchKey === worker.matchKey &&
                r.scoreSig === worker.lastCapturedScoreSig &&
                !r.isDisallowedVar &&
                Date.now() - r.createdAt < 180_000
            );
            if (recentSaved) {
              recentSaved.isDisallowedVar = true;
              void persistIndexAndPrune().catch(() => {});
            }
            worker.lastCapturedScoreSig = '';
          }
          logger.info({ match: worker.matchKey, reason: varEv.reason }, 'server_auto_goal_var_cancelled');
        }
      }
    } else {
      worker.pendingScoreDropPolls = 0;
    }

    for (const g of diff.goalEvents) {
      const scoreSig = `${worker.matchKey}_${g.homeScore}_${g.awayScore}`;
      if (worker.capturedScoreSigs.has(scoreSig)) continue;
      if (storedRecords.some((r) => r.scoreSig === scoreSig && !r.isDisallowedVar)) {
        worker.capturedScoreSigs.add(scoreSig);
        continue;
      }

      worker.capturedScoreSigs.add(scoreSig);
      worker.lastCapturedScoreSig = scoreSig;

      const scorerLabel =
        g.playerName && g.playerName !== g.teamName
          ? `${g.playerName} (${g.teamName})`
          : g.teamName || '';

      scheduleAdaptiveGoalCapture(worker, {
        scoreSig,
        detectedAtMs: g.detectedAt || Date.now(),
        minuteLabel: g.clock || details.statusLabel || 'EN VIVO',
        scorerLabel,
        homeScore: g.homeScore,
        awayScore: g.awayScore,
      });
    }
  } catch {
    // ignore transient poll failure
  }
}

function scheduleWorkerLoops(worker: LiveMatchWorker): void {
  const runHls = async () => {
    if (worker.stopped || serviceStopped) return;
    await pollWorkerHlsOnce(worker);
    if (!worker.stopped && !serviceStopped) {
      worker.hlsTimer = setTimeout(() => void runHls(), HLS_POLL_INTERVAL_MS);
    }
  };

  const runScore = async () => {
    if (worker.stopped || serviceStopped) return;
    await pollWorkerScoreOnce(worker);
    if (!worker.stopped && !serviceStopped) {
      worker.scoreTimer = setTimeout(() => void runScore(), SCORE_POLL_INTERVAL_MS);
    }
  };

  void runHls();
  void runScore();
}

function stopMatchWorker(worker: LiveMatchWorker): void {
  worker.stopped = true;
  if (worker.hlsTimer) clearTimeout(worker.hlsTimer);
  if (worker.scoreTimer) clearTimeout(worker.scoreTimer);
  for (const pending of worker.pendingGoals.values()) {
    clearTimeout(pending.timer);
  }
  worker.pendingGoals.clear();
  worker.segments = [];
  worker.initBytes = null;
}

async function scanTargetMatchesCycle(): Promise<void> {
  if (serviceStopped || !boardFetcherFn) return;
  try {
    await ensureStorageReady();
    const board = await boardFetcherFn();
    const matches = Array.isArray(board?.matches) ? (board.matches as BoardMatchCandidate[]) : [];
    const now = Date.now();

    const activeKeys = new Set<string>();
    for (const m of matches) {
      if (!isBarcelonaOrMadridMenMatch(m)) continue;
      const isStartingSoon =
        m.statusState === 'upcoming' &&
        typeof m.kickoffMs === 'number' &&
        m.kickoffMs - now <= 12 * 60_000 &&
        now - m.kickoffMs <= 150 * 60_000;
      const isLiveNow = m.statusState === 'live';
      if (!isLiveNow && !isStartingSoon) continue;
      if (!Array.isArray(m.channels) || m.channels.length === 0) continue;

      const matchKey = buildCanonicalWatchMatchKey({
        fotmobMatchId: m.fotmobMatchId,
        eventId: m.eventId,
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
      });
      activeKeys.add(matchKey);

      const existing = activeWorkers.get(matchKey);
      if (existing) {
        existing.match = m;
        existing.lastActiveAt = now;
      } else {
        const worker: LiveMatchWorker = {
          matchKey,
          match: m,
          stopped: false,
          lastActiveAt: now,
          channelIndex: 0,
          resolvedStream: null,
          initBytes: null,
          segments: [],
          lastSn: -1,
          lastNewSegmentAtMs: now,
          consecutiveStreamErrors: 0,
          hlsTimer: null,
          scoreTimer: null,
          prevDetails: null,
          capturedScoreSigs: new Set(),
          pendingGoals: new Map(),
          lastCapturedScoreSig: '',
          pendingScoreDropPolls: 0,
          finishedAtMs: null,
        };
        activeWorkers.set(matchKey, worker);
        scheduleWorkerLoops(worker);
        logger.info(
          { matchKey, homeTeam: m.homeTeam, awayTeam: m.awayTeam },
          'server_auto_goal_dvr_watcher_started'
        );
      }
    }

    for (const [key, worker] of activeWorkers.entries()) {
      const finishedGraceExpired =
        worker.finishedAtMs !== null && now - worker.finishedAtMs > 300_000;
      const boardDisappearedGraceExpired = !activeKeys.has(key) && now - worker.lastActiveAt > 300_000;
      if (finishedGraceExpired || boardDisappearedGraceExpired) {
        stopMatchWorker(worker);
        activeWorkers.delete(key);
        logger.info({ matchKey: key }, 'server_auto_goal_dvr_watcher_stopped');
      }
    }
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, 'server_auto_goal_board_scan_failed');
  }
}

export function startTeamAutoGoalDvrService(
  fetchBoard: () => Promise<{ dateKey: string; matches: any[] }>
): void {
  void ensureStorageReady();
  if (process.env.DISABLE_BACKGROUND_DVR === '1') {
    logger.info('server_auto_goal_dvr_delegated_to_media_plane');
    return;
  }
  serviceStopped = false;
  boardFetcherFn = fetchBoard;
  setTimeout(() => {
    if (!serviceStopped) void scanTargetMatchesCycle();
  }, 1_500).unref?.();
  if (boardScanTimer) clearInterval(boardScanTimer);
  boardScanTimer = setInterval(() => {
    void scanTargetMatchesCycle();
  }, BOARD_SCAN_INTERVAL_MS);
  boardScanTimer.unref?.();
}

export function stopTeamAutoGoalDvrService(): void {
  serviceStopped = true;
  if (boardScanTimer) {
    clearInterval(boardScanTimer);
    boardScanTimer = null;
  }
  for (const worker of activeWorkers.values()) {
    stopMatchWorker(worker);
  }
  activeWorkers.clear();
}

export async function listServerAutoGoals(filter?: {
  homeTeam?: string;
  awayTeam?: string;
  team?: string;
}): Promise<ServerAutoGoalRecord[]> {
  await ensureStorageReady();
  const hFilter = String(filter?.homeTeam || '').trim();
  const aFilter = String(filter?.awayTeam || '').trim();
  const tFilter = String(filter?.team || '').trim();

  return storedRecords.filter((rec) => {
    if (hFilter && aFilter) {
      const directMatch =
        doFootballTeamNamesMatch(rec.homeTeam, hFilter) &&
        doFootballTeamNamesMatch(rec.awayTeam, aFilter);
      const swappedMatch =
        doFootballTeamNamesMatch(rec.homeTeam, aFilter) &&
        doFootballTeamNamesMatch(rec.awayTeam, hFilter);
      return directMatch || swappedMatch;
    }
    if (tFilter) {
      return (
        doFootballTeamNamesMatch(rec.homeTeam, tFilter) ||
        doFootballTeamNamesMatch(rec.awayTeam, tFilter)
      );
    }
    return true;
  });
}

export async function getServerAutoGoalClipFile(clipId: string): Promise<string | null> {
  if (!isValidAutoGoalClipId(clipId)) return null;
  await ensureStorageReady();
  const filePath = path.resolve(CLIPS_DIR, `${clipId}.mp4`);
  if (!filePath.startsWith(CLIPS_DIR + path.sep)) return null;
  return fs.existsSync(filePath) ? filePath : null;
}

export async function getServerAutoGoalPosterFile(clipId: string): Promise<string | null> {
  if (!isValidAutoGoalClipId(clipId)) return null;
  await ensureStorageReady();
  const filePath = path.resolve(CLIPS_DIR, `${clipId}.jpg`);
  if (!filePath.startsWith(CLIPS_DIR + path.sep)) return null;
  return fs.existsSync(filePath) ? filePath : null;
}

export async function deleteServerAutoGoalClip(clipId: string): Promise<boolean> {
  if (!isValidAutoGoalClipId(clipId)) return false;
  await ensureStorageReady();
  const idx = storedRecords.findIndex((r) => r.id === clipId);
  if (idx < 0) return false;
  storedRecords.splice(idx, 1);
  const mp4Path = path.resolve(CLIPS_DIR, `${clipId}.mp4`);
  const jpgPath = path.resolve(CLIPS_DIR, `${clipId}.jpg`);
  if (mp4Path.startsWith(CLIPS_DIR + path.sep)) {
    await fs.promises.rm(mp4Path, { force: true }).catch(() => {});
  }
  if (jpgPath.startsWith(CLIPS_DIR + path.sep)) {
    await fs.promises.rm(jpgPath, { force: true }).catch(() => {});
  }
  await persistIndexAndPrune();
  return true;
}

export function getTeamAutoGoalDvrStatus() {
  return {
    monitoredTeams: ['FC Barcelona', 'Real Madrid'],
    activeWatchers: Array.from(activeWorkers.values()).map((w) => ({
      matchKey: w.matchKey,
      homeTeam: w.match.homeTeam,
      awayTeam: w.match.awayTeam,
      bufferedSeconds: Math.round(w.segments.reduce((acc, s) => acc + s.durationSec, 0)),
      hasStream: Boolean(w.resolvedStream),
    })),
    savedCount: storedRecords.length,
  };
}

export function getAutoGoalClipsIndex(): ServerAutoGoalRecord[] {
  return storedRecords;
}
