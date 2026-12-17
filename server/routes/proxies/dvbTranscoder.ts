import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { logger } from '../../utils/logger.ts';
import {
  FFMPEG_BIN,
  sanitizeUrlForDiagnosticLog,
} from './proxyUtils.ts';
import {
  buildDvbLiveFfmpegArgs,
  openSingleSocketMpegTsStream,
  probeDvbStreamCodec,
  probedStreamCache,
  pumpMpegTsPipeToFfmpeg,
  type OpenedMpegTsPipe,
  type ProbedStreamCodecInfo,
} from './dvbCodecProbe.ts';
import {
  dvbAacSegmentCache,
  remuxDvbTsToAacWithHealth,
  scheduleDvbTranscode,
} from './dvbSegmentRemuxer.ts';
import {
  buildDvbSessionKey,
  dvbRollingPlaylistMap,
  extractHighestDvbSegmentSeq,
  getDvbHostKey,
  getXtreamSlotKey,
  isDvbUpstreamCoolingDown,
  isXtreamLiveStreamUrl,
  markDvbUpstreamDown,
  normalizeDvbUpstream,
  probeDvbUpstreamReachable,
  type RollingDvbSeg,
} from './dvbUpstreamHelpers.ts';
import { createDvbLiveHandlers, type DvbSessionUpstreamRecord } from './dvbLiveHandler.ts';
import { runtimeMetrics } from '../../services/runtimeMetricsCollector.ts';
import { videoTranscodeGuard } from '../../services/videoTranscodeGuard.ts';
import { recordStreamStageEvent } from '../../services/hostTrafficController.ts';
import {
  markStreamCleanClose,
  markStreamHealthy,
  reportStreamInterruption,
} from '../../services/streamStabilityTracker.ts';

export {
  buildDvbLiveFfmpegArgs,
  buildDvbSessionKey,
  dvbAacSegmentCache,
  dvbRollingPlaylistMap,
  isDvbUpstreamCoolingDown,
  scheduleDvbTranscode,
  type ProbedStreamCodecInfo,
  type RollingDvbSeg,
};

export function remuxDvbTsToAac(
  segmentUrl: string,
  referer: string,
  highPriority = false
): Promise<Buffer> {
  return remuxDvbTsToAacWithHealth({
    segmentUrl,
    referer,
    highPriority,
    isCoolingDown: isDvbUpstreamCoolingDown,
    markDown: markDvbUpstreamDown,
  });
}

interface LiveDvbRelaySession {
  key: string;
  upstreamUrl: string;
  referer: string;
  dir: string;
  proc: ReturnType<typeof spawn>;
  abortController?: AbortController;
  startedAt: number;
  lastAccessAt: number;
  readyPromise: Promise<boolean>;
  dead: boolean;
  startNumber: number;
  restartCount: number;
}

const DVB_LIVE_ROOT = '/tmp/naim-dvb-live';
try {
  // #20: Purge stale /tmp/naim-dvb-live segments from prior restarts on startup
  if (fs.existsSync(DVB_LIVE_ROOT)) {
    fs.rmSync(DVB_LIVE_ROOT, { recursive: true, force: true });
  }
} catch {
  // ignore cleanup permission errors
}
const MAX_LIVE_DVB_SESSIONS = 6;
const DVB_SESSION_IDLE_MS = 90_000;
const liveDvbSessions = new Map<string, LiveDvbRelaySession>();
const inflightDvbSessionStarts = new Map<string, Promise<string | null>>();
const dvbSessionUpstreamMeta = new LruTtlCache<string, DvbSessionUpstreamRecord>(
  200,
  24 * 60 * 60 * 1000
);

function captureSessionLastMaxSeq(key: string, dir: string): void {
  const remembered = dvbSessionUpstreamMeta.get(key);
  if (!remembered) return;
  try {
    const plFile = path.join(dir, 'index.m3u8');
    if (fs.existsSync(plFile)) {
      const raw = fs.readFileSync(plFile, 'utf8');
      const seq = extractHighestDvbSegmentSeq(raw);
      if (seq >= 0) {
        remembered.lastMaxSeq = Math.max(remembered.lastMaxSeq ?? -1, seq);
      }
    }
  } catch {
    // ignore
  }
}

export function hasActiveDvbSessionForAccount(rawUpstreamUrl: string): boolean {
  const cleanUpstream = normalizeDvbUpstream(rawUpstreamUrl);
  if (!isXtreamLiveStreamUrl(cleanUpstream)) return false;
  const targetSlotKey = getXtreamSlotKey(cleanUpstream);
  for (const sess of liveDvbSessions.values()) {
    if (!sess.dead && getXtreamSlotKey(sess.upstreamUrl) === targetSlotKey) {
      return true;
    }
  }
  return false;
}

export function hasActiveDvbSessionForProviderHost(baseUrl: string): boolean {
  const targetHost = getDvbHostKey(baseUrl);
  if (!targetHost) return false;
  const now = Date.now();
  for (const sess of liveDvbSessions.values()) {
    if (
      !sess.dead &&
      now - sess.lastAccessAt < DVB_SESSION_IDLE_MS + 10_000 &&
      getDvbHostKey(sess.upstreamUrl) === targetHost
    ) {
      return true;
    }
  }
  return false;
}

export function getActiveDvbSessionPath(
  rawUpstreamUrl: string,
  profile: 'hd' | 'fast' | 'iptv' = 'hd',
  touchSession = false
): string | null {
  const sessionKey = buildDvbSessionKey(rawUpstreamUrl, profile);
  const existing = liveDvbSessions.get(sessionKey);
  if (!existing || existing.dead) return null;
  const plFile = path.join(existing.dir, 'index.m3u8');
  if (!fs.existsSync(plFile)) return null;
  try {
    const st = fs.statSync(plFile);
    if (Date.now() - st.mtimeMs < 28_000) {
      if (touchSession) {
        existing.lastAccessAt = Date.now();
      }
      return `/api/dvb-live/${sessionKey}/index.m3u8`;
    }
  } catch {
    // ignore
  }
  return null;
}

export function hasLiveDvbSessionReady(sessionKey: string): boolean {
  const cleanKey = String(sessionKey || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const existing = liveDvbSessions.get(cleanKey);
  if (!existing || existing.dead) return false;
  const plFile = path.join(existing.dir, 'index.m3u8');
  if (!fs.existsSync(plFile)) return false;
  try {
    const st = fs.statSync(plFile);
    return Date.now() - st.mtimeMs < 32_000;
  } catch {
    return false;
  }
}

export function destroyLiveDvbSession(key: string): void {
  const sess = liveDvbSessions.get(key);
  videoTranscodeGuard.releaseSlot(`dvb:${key}`);
  markStreamCleanClose(`dvb:${key}`);
  if (!sess) return;
  captureSessionLastMaxSeq(key, sess.dir);
  sess.dead = true;
  liveDvbSessions.delete(key);
  try {
    sess.abortController?.abort();
  } catch {
    // ignore
  }
  try {
    sess.proc.kill('SIGKILL');
  } catch {
    // ignore
  }
  void fs.promises.rm(sess.dir, { recursive: true, force: true }).catch(() => {});
}

export function destroyAllLiveDvbSessions(): number {
  const keys = Array.from(liveDvbSessions.keys());
  for (const key of keys) {
    destroyLiveDvbSession(key);
  }
  return keys.length;
}

export function getActiveDvbSessionCount(): number {
  return liveDvbSessions.size;
}

setInterval(() => {
  const now = Date.now();
  videoTranscodeGuard.sweepStale(now);
  for (const [key, sess] of liveDvbSessions.entries()) {
    if (sess.dead || now - sess.lastAccessAt > DVB_SESSION_IDLE_MS) {
      destroyLiveDvbSession(key);
      continue;
    }
    if (now - sess.startedAt > 15_000) {
      const plFile = path.join(sess.dir, 'index.m3u8');
      void fs.promises
        .stat(plFile)
        .then((st) => {
          if (!sess.dead && Date.now() - st.mtimeMs > 45_000) {
            reportStreamInterruption(`dvb:${key}`, {
              cutReason: 'dvb_playlist_stalled',
              component: 'ffmpeg',
              level: 'error',
              url: sess.upstreamUrl,
              channelName: key,
            });
            if (Date.now() - sess.startedAt < 20_000) {
              markDvbUpstreamDown(sess.upstreamUrl, 'Live HLS playlist stalled', 15_000);
            }
            destroyLiveDvbSession(key);
          }
        })
        .catch(() => {
          // ignore if playlist not yet initialized
        });
    }
  }
}, 5_000).unref();

export async function ensureLiveDvbCleanHlsSession(
  rawUpstreamUrl: string,
  profile: 'hd' | 'fast' | 'iptv' = 'hd',
  referer = '',
  attempt = 0,
  maxStartupMs?: number
): Promise<string | null> {
  const cleanUpstream = normalizeDvbUpstream(rawUpstreamUrl);
  const sessionKey = buildDvbSessionKey(cleanUpstream, profile);
  const prevMeta = dvbSessionUpstreamMeta.get(sessionKey);
  dvbSessionUpstreamMeta.set(sessionKey, {
    upstreamUrl: cleanUpstream,
    profile,
    referer,
    lastMaxSeq: prevMeta?.lastMaxSeq,
    restartCount: prevMeta?.restartCount,
  });

  const inflight = inflightDvbSessionStarts.get(sessionKey);
  if (inflight) {
    return inflight;
  }

  const runPromise = startOrReuseLiveDvbCleanHlsSession(
    rawUpstreamUrl,
    cleanUpstream,
    sessionKey,
    profile,
    referer,
    attempt,
    { maxStartupMs }
  ).finally(() => {
    if (inflightDvbSessionStarts.get(sessionKey) === runPromise) {
      inflightDvbSessionStarts.delete(sessionKey);
    }
  });
  inflightDvbSessionStarts.set(sessionKey, runPromise);
  return runPromise;
}

async function startOrReuseLiveDvbCleanHlsSession(
  rawUpstreamUrl: string,
  cleanUpstream: string,
  sessionKey: string,
  profile: 'hd' | 'fast' | 'iptv',
  referer: string,
  attempt: number,
  optionsOverride: { disableAudio?: boolean; disableAudioCopy?: boolean; maxStartupMs?: number } = {}
): Promise<string | null> {
  const totalBudgetStartedAt = Date.now();
  const totalBudgetMs = Math.max(3_200, Math.min(9_000, optionsOverride.maxStartupMs ?? 6_500));
  const existing = liveDvbSessions.get(sessionKey);
  if (existing && !existing.dead) {
    existing.lastAccessAt = Date.now();
    const ok = await existing.readyPromise;
    const plFile = path.join(existing.dir, 'index.m3u8');
    let fresh = false;
    if (ok) {
      try {
        const st = await fs.promises.stat(plFile);
        fresh = Date.now() - st.mtimeMs < 10_000;
      } catch {
        fresh = false;
      }
    }
    if (fresh) {
      existing.lastAccessAt = Date.now();
      return `/api/dvb-live/${sessionKey}/index.m3u8`;
    }
    destroyLiveDvbSession(sessionKey);
  }

  const isXtreamLive = isXtreamLiveStreamUrl(cleanUpstream);
  if (isDvbUpstreamCoolingDown(cleanUpstream)) {
    return null;
  }

  const isM3u8Input = /\.m3u8(\?|$)/i.test(cleanUpstream);
  let probe: ProbedStreamCodecInfo | null = probedStreamCache.get(cleanUpstream) || null;

  // Xtream portals often enforce strict max_connections per account:
  // 1) Evict previous active Xtream FFmpeg relay only when BOTH host and username match.
  // 2) Skip duplicate pre-probe GET so only 1 upstream socket is opened.
  if (isXtreamLive) {
    const targetSlotKey = getXtreamSlotKey(cleanUpstream);
    let evicted = false;
    for (const [k, s] of liveDvbSessions.entries()) {
      if (k !== sessionKey && getXtreamSlotKey(s.upstreamUrl) === targetSlotKey) {
        destroyLiveDvbSession(k);
        evicted = true;
      }
    }
    if (evicted) {
      // Wait cleanly so Xtream edge releases previous max_connections socket before opening next channel
      await new Promise((r) => setTimeout(r, 90));
    }
  } else if (isM3u8Input && !probe) {
    const reachable = await probeDvbUpstreamReachable(cleanUpstream, referer, 3200);
    if (!reachable) {
      return null;
    }
  }

  while (liveDvbSessions.size >= MAX_LIVE_DVB_SESSIONS) {
    let oldestKey = '';
    let oldestAccess = Infinity;
    for (const [k, s] of liveDvbSessions.entries()) {
      if (s.lastAccessAt < oldestAccess) {
        oldestAccess = s.lastAccessAt;
        oldestKey = k;
      }
    }
    if (!oldestKey) break;
    destroyLiveDvbSession(oldestKey);
  }

  const sessionDir = path.join(DVB_LIVE_ROOT, sessionKey);
  try {
    await fs.promises.rm(sessionDir, { recursive: true, force: true });
    await fs.promises.mkdir(sessionDir, { recursive: true });
  } catch {
    return null;
  }

  const playlistPath = path.join(sessionDir, 'index.m3u8');
  const segmentPattern = path.join(sessionDir, 'seg_%05d.ts');

  const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  let mpegTsPipe: OpenedMpegTsPipe | null = null;

  if (!isTestEnv && !isM3u8Input) {
    const connectBudget = Math.max(2_000, Math.min(4_200, Math.floor(totalBudgetMs * 0.5)));
    mpegTsPipe = await openSingleSocketMpegTsStream({
      cleanUpstream,
      referer,
      isXtreamLive,
      cachedProbe: probe,
      connectTimeoutMs: connectBudget,
      onError: (reason) => markDvbUpstreamDown(cleanUpstream, reason, 15_000),
    });
    if (!mpegTsPipe) {
      return null;
    }
    probe = mpegTsPipe.probe;
  } else if (!probe && !isTestEnv) {
    probe = await probeDvbStreamCodec(cleanUpstream, referer, isXtreamLive, (reason) => {
      markDvbUpstreamDown(cleanUpstream, reason, 25_000);
    });
    if (isDvbUpstreamCoolingDown(cleanUpstream)) {
      return null;
    }
  }

  if (
    !isTestEnv &&
    probe &&
    !probe.hasAudio
  ) {
    try {
      mpegTsPipe?.abortController.abort();
    } catch {
      // ignore
    }
    markDvbUpstreamDown(cleanUpstream, 'DVB upstream missing playable audio track', 25_000);
    return null;
  }

  const continuityMeta = dvbSessionUpstreamMeta.get(sessionKey);
  const nextStartNumber =
    continuityMeta?.lastMaxSeq !== undefined && continuityMeta.lastMaxSeq >= 0
      ? continuityMeta.lastMaxSeq + 4
      : 0;
  const nextRestartCount =
    nextStartNumber > 0 ? (continuityMeta?.restartCount ?? 0) + 1 : 0;
  if (continuityMeta && nextStartNumber > 0) {
    continuityMeta.restartCount = nextRestartCount;
  }

  const ffArgs = buildDvbLiveFfmpegArgs({
    cleanUpstream,
    inputUrl: mpegTsPipe ? 'pipe:0' : cleanUpstream,
    referer,
    profile,
    isXtreamLive,
    playlistPath,
    segmentPattern,
    probe,
    disableAudio: optionsOverride.disableAudio,
    disableAudioCopy: optionsOverride.disableAudioCopy,
    startNumber: nextStartNumber,
  });

  const isFullVideoTranscode = ffArgs.includes('libx264');
  if (isFullVideoTranscode) {
    const slotAttempt = videoTranscodeGuard.acquireSlot(
      `dvb:${sessionKey}`,
      () => destroyLiveDvbSession(sessionKey),
      { label: cleanUpstream }
    );
    if (!slotAttempt.granted) {
      try {
        mpegTsPipe?.abortController.abort();
      } catch {
        // ignore
      }
      logger.warn({ key: sessionKey }, 'dvb_transcode_guard_capacity_reached');
      return null;
    }
  }

  const proc = spawn(FFMPEG_BIN, ffArgs, {
    stdio: [mpegTsPipe ? 'pipe' : 'ignore', 'ignore', 'pipe'],
  });
  try {
    if (proc.pid) os.setPriority(proc.pid, 10);
  } catch {
    // ignore
  }

  const session: LiveDvbRelaySession = {
    key: sessionKey,
    upstreamUrl: cleanUpstream,
    referer,
    dir: sessionDir,
    proc,
    abortController: mpegTsPipe?.abortController,
    startedAt: Date.now(),
    lastAccessAt: Date.now(),
    dead: false,
    readyPromise: Promise.resolve(false),
    startNumber: nextStartNumber,
    restartCount: nextRestartCount,
  };

  if (mpegTsPipe && proc.stdin) {
    pumpMpegTsPipeToFfmpeg({
      pipe: mpegTsPipe,
      stdin: proc.stdin,
      isDead: () => session.dead,
      reconnectFactory: () =>
        openSingleSocketMpegTsStream({
          cleanUpstream,
          referer,
          isXtreamLive,
          cachedProbe: probe,
        }).then((nextPipe) => {
          if (nextPipe) {
            session.abortController = nextPipe.abortController;
          }
          return nextPipe;
        }),
      onInterruption: ({ reason, healthyDurationMs, bytesDelivered }) => {
        reportStreamInterruption(`dvb:${sessionKey}`, {
          cutReason: reason,
          component: 'ffmpeg',
          level: 'warn',
          url: cleanUpstream,
          channelName: sessionKey,
          bytesDelivered,
          extraContext: { pipeHealthyDurationMs: healthyDurationMs },
        });
      },
      onStall: () => {
        if (Date.now() - session.startedAt < 20_000) {
          markDvbUpstreamDown(cleanUpstream, 'Upstream TS stream stalled', 15_000);
        }
        destroyLiveDvbSession(sessionKey);
      },
    });
  }

  let stderrTail = '';
  let hadNetworkFailure = false;
  let hadAudioInitFailure = false;
  proc.stderr?.on('data', (chunk: Buffer) => {
    stderrTail = (stderrTail + chunk.toString('utf8')).slice(-400);
  });
  proc.on('exit', (code, signal) => {
    const elapsedMs = Date.now() - session.startedAt;
    captureSessionLastMaxSeq(sessionKey, sessionDir);
    try {
      session.abortController?.abort();
    } catch {
      // ignore
    }
    if (!session.dead) {
      hadNetworkFailure =
        /connection timed out|connection refused|no route to host|failed to resolve|404 not found|502 bad gateway|503 service/i.test(
          stderrTail
        );
      hadAudioInitFailure =
        /sample rate not set|error initializing output stream 0:1|incorrect codec parameters/i.test(
          stderrTail
        );
      if (hadNetworkFailure) {
        const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
        if (elapsedMs < 20_000) {
          markDvbUpstreamDown(cleanUpstream, stderrTail.slice(0, 120), 15_000);
        }
        reportStreamInterruption(`dvb:${sessionKey}`, {
          cutReason: 'dvb_upstream_unreachable',
          component: 'ffmpeg',
          level: 'warn',
          url: cleanUpstream,
          channelName: sessionKey,
          extraContext: {
            host: target.host,
            path: target.path,
            code,
            signal,
            elapsedMs,
            stderrTail: stderrTail.slice(-200),
          },
        });
      } else if (hadAudioInitFailure && attempt === 0 && !optionsOverride.disableAudio) {
        logger.info({ component: 'ffmpeg', key: sessionKey, code, signal, elapsedMs }, 'dvb_ffmpeg_audio_header_retry');
      } else {
        const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
        reportStreamInterruption(`dvb:${sessionKey}`, {
          cutReason: code === 0 ? 'dvb_ffmpeg_unexpected_eof' : 'dvb_ffmpeg_exited_early',
          component: 'ffmpeg',
          level: 'warn',
          url: cleanUpstream,
          channelName: sessionKey,
          extraContext: {
            host: target.host,
            path: target.path,
            code,
            signal,
            elapsedMs,
            stderrTail: stderrTail.slice(-200),
          },
        });
      }
    }
    session.dead = true;
    videoTranscodeGuard.releaseSlot(`dvb:${sessionKey}`);
    if (liveDvbSessions.get(sessionKey) === session) {
      liveDvbSessions.delete(sessionKey);
    }
    void fs.promises.rm(sessionDir, { recursive: true, force: true }).catch(() => {});
  });
  proc.on('error', (err) => {
    logger.error(
      { component: 'ffmpeg', key: sessionKey, elapsedMs: Date.now() - session.startedAt, err: err?.message },
      'dvb_ffmpeg_spawn_error'
    );
    try {
      session.abortController?.abort();
    } catch {
      // ignore
    }
    session.dead = true;
    videoTranscodeGuard.releaseSlot(`dvb:${sessionKey}`);
    if (liveDvbSessions.get(sessionKey) === session) {
      liveDvbSessions.delete(sessionKey);
    }
    void fs.promises.rm(sessionDir, { recursive: true, force: true }).catch(() => {});
  });

  session.readyPromise = new Promise<boolean>((resolve) => {
    const spentBeforeFfmpegMs = Date.now() - totalBudgetStartedAt;
    const remainingFfmpegMs = Math.max(3_200, totalBudgetMs - spentBeforeFfmpegMs);
    const deadline = Date.now() + remainingFfmpegMs;
    let inTick = false;
    const poll = setInterval(async () => {
      if (session.dead) {
        clearInterval(poll);
        resolve(false);
        return;
      }
      if (Date.now() > deadline) {
        clearInterval(poll);
        const target = sanitizeUrlForDiagnosticLog(cleanUpstream);
        markDvbUpstreamDown(cleanUpstream, 'ffmpeg_startup_timeout', 20_000);
        logger.warn(
          {
            component: 'ffmpeg',
            key: sessionKey,
            host: target.host,
            path: target.path,
            elapsedMs: Date.now() - session.startedAt,
            reason: 'ffmpeg_startup_timeout',
            stderrTail: stderrTail.slice(-240),
          },
          'dvb_session_start_failed'
        );
        destroyLiveDvbSession(sessionKey);
        resolve(false);
        return;
      }
      if (inTick) return;
      inTick = true;
      try {
        const content = await fs.promises.readFile(playlistPath, 'utf8');
        const segMatches = content.match(/seg_\d+\.ts/g);
        if (segMatches && segMatches.length >= 1) {
          const firstSegPath = path.join(sessionDir, segMatches[0]);
          const st = await fs.promises.stat(firstSegPath);
          if (st.size > 512) {
            clearInterval(poll);
            resolve(true);
            return;
          }
        }
      } catch {
        // wait next tick
      } finally {
        inTick = false;
      }
    }, 35);
    poll.unref?.();
  });

  liveDvbSessions.set(sessionKey, session);
  const ready = await session.readyPromise;
  if (ready) {
    session.lastAccessAt = Date.now();
    recordStreamStageEvent({
      stage: 'ffmpeg_startup',
      ok: true,
      targetOrHost: cleanUpstream,
      latencyMs: Date.now() - session.startedAt,
    });
    markStreamHealthy(`dvb:${sessionKey}`, {
      component: 'ffmpeg',
      url: cleanUpstream,
      channelName: sessionKey,
    });
    return `/api/dvb-live/${sessionKey}/index.m3u8`;
  }
  const elapsed = Date.now() - session.startedAt;
  recordStreamStageEvent({
    stage: 'ffmpeg_startup',
    ok: false,
    targetOrHost: cleanUpstream,
    latencyMs: elapsed,
    error: stderrTail ? stderrTail.slice(-140) : 'ffmpeg_startup_timeout',
  });
  destroyLiveDvbSession(sessionKey);
  if (
    hadAudioInitFailure &&
    attempt === 0 &&
    !optionsOverride.disableAudioCopy &&
    !hadNetworkFailure &&
    !isDvbUpstreamCoolingDown(cleanUpstream) &&
    elapsed < 7_000
  ) {
    probedStreamCache.delete(cleanUpstream);
    if (isXtreamLive) {
      await new Promise((r) => setTimeout(r, 90));
    }
    return startOrReuseLiveDvbCleanHlsSession(
      rawUpstreamUrl,
      cleanUpstream,
      sessionKey,
      profile,
      referer,
      1,
      { disableAudioCopy: true }
    );
  }
  if (
    !isXtreamLive &&
    attempt === 0 &&
    !hadNetworkFailure &&
    !isDvbUpstreamCoolingDown(cleanUpstream) &&
    elapsed < 7_000
  ) {
    return startOrReuseLiveDvbCleanHlsSession(
      rawUpstreamUrl,
      cleanUpstream,
      sessionKey,
      profile,
      referer,
      1
    );
  }
  return null;
}

const { readLiveDvbPlaylistForIptv, handleDvbLive } = createDvbLiveHandlers({
  liveDvbSessions,
  dvbSessionUpstreamMeta,
  ensureLiveDvbCleanHlsSession,
});

export { readLiveDvbPlaylistForIptv, handleDvbLive };
