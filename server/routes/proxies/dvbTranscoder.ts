import type express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { ENV } from '../../config/env.ts';
import { LruTtlCache } from '../../utils/lruCache.ts';
import { logger } from '../../utils/logger.ts';
import { resolveSafePublicOrigin } from '../../utils/ssrfGuard.ts';
import {
  applyProxyCorsHeaders,
  FFMPEG_BIN,
  getOrCreateRequestId,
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
  getDvbHostKey,
  getXtreamSlotKey,
  isDvbUpstreamCoolingDown,
  isXtreamLiveStreamUrl,
  markDvbUpstreamDown,
  normalizeDvbUpstream,
  probeDvbUpstreamReachable,
  rewriteLiveDvbPlaylistFromDisk,
  type RollingDvbSeg,
} from './dvbUpstreamHelpers.ts';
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
const MAX_LIVE_DVB_SESSIONS = 3;
const DVB_SESSION_IDLE_MS = 20_000;
const liveDvbSessions = new Map<string, LiveDvbRelaySession>();
const inflightDvbSessionStarts = new Map<string, Promise<string | null>>();
const dvbSessionUpstreamMeta = new LruTtlCache<
  string,
  { upstreamUrl: string; profile: 'hd' | 'fast' | 'iptv'; referer: string }
>(200, 24 * 60 * 60 * 1000);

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
          if (!sess.dead && Date.now() - st.mtimeMs > 35_000) {
            reportStreamInterruption(`dvb:${key}`, {
              cutReason: 'dvb_playlist_stalled',
              component: 'ffmpeg',
              level: 'error',
              url: sess.upstreamUrl,
              channelName: key,
            });
            markDvbUpstreamDown(sess.upstreamUrl, 'Live HLS playlist stalled', 20_000);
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
  dvbSessionUpstreamMeta.set(sessionKey, { upstreamUrl: cleanUpstream, profile, referer });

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
  const totalBudgetMs = Math.max(3_500, Math.min(11_500, optionsOverride.maxStartupMs ?? 9_500));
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
        markDvbUpstreamDown(cleanUpstream, 'Upstream TS stream stalled', 25_000);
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
        markDvbUpstreamDown(cleanUpstream, stderrTail.slice(0, 120), 25_000);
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

export function readLiveDvbPlaylistForIptv(
  sessionPath: string,
  publicOrigin = '',
  options?: { touchSession?: boolean }
): string | null {
  const m = String(sessionPath || '').match(/\/api\/dvb-live\/([^/]+)\/index\.m3u8/i);
  if (!m) return null;
  const sessionKey = m[1].replace(/[^a-zA-Z0-9_-]/g, '');
  const sess = liveDvbSessions.get(sessionKey);
  if (!sess || sess.dead) return null;
  if (options?.touchSession !== false) {
    sess.lastAccessAt = Date.now();
  }
  return rewriteLiveDvbPlaylistFromDisk(sessionKey, sess.dir, publicOrigin);
}

export const handleDvbLive = async (
  req: express.Request,
  res: express.Response
): Promise<void> => {
  runtimeMetrics.recordMediaRequest('dvb');
  const reqId = getOrCreateRequestId(req);
  const sessionKey = String(req.params.sessionKey || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = String(req.params.filename || '').replace(/[^a-zA-Z0-9_.-]/g, '');
  const isProbeReq =
    req.method === 'HEAD' ||
    req.query.probe === '1' ||
    req.headers['x-riffan-probe'] === '1';
  if (!filename || filename.includes('..')) {
    res.status(404).send('Invalid filename');
    return;
  }

  let sess = liveDvbSessions.get(sessionKey);
  if ((!sess || sess.dead) && filename === 'index.m3u8' && !isProbeReq) {
    const remembered = dvbSessionUpstreamMeta.get(sessionKey);
    if (remembered) {
      await ensureLiveDvbCleanHlsSession(
        remembered.upstreamUrl,
        remembered.profile,
        remembered.referer
      ).catch(() => null);
      sess = liveDvbSessions.get(sessionKey);
    }
  }

  if (!sess || sess.dead) {
    res.status(404).send('Live session expired');
    return;
  }

  if (!isProbeReq) {
    sess.lastAccessAt = Date.now();
    videoTranscodeGuard.touchSlot(`dvb:${sessionKey}`, sess.lastAccessAt);
  }
  const filePath = path.join(sess.dir, filename);
  let fileStat: fs.Stats | null = await fs.promises.stat(filePath).catch(() => null);
  if (!fileStat && filename === 'index.m3u8') {
    await sess.readyPromise.catch(() => false);
    fileStat = await fs.promises.stat(filePath).catch(() => null);
  }
  if (!fileStat) {
    res.status(404).send('Segment not ready');
    return;
  }

  applyProxyCorsHeaders(res, reqId);
  if (filename.endsWith('.m3u8')) {
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    if (req.query.abs === '1') {
      const origin = resolveSafePublicOrigin(
        {
          queryOrigin: String(req.query.origin || ''),
          forwardedProto: String(req.headers['x-forwarded-proto'] || ''),
          forwardedHost: String(req.headers['x-forwarded-host'] || ''),
          hostHeader: String(req.get('host') || ''),
          protocol: req.protocol,
        },
        ENV.publicDomain || undefined
      );
      const absPlaylist = rewriteLiveDvbPlaylistFromDisk(sessionKey, sess.dir, origin);
      if (absPlaylist) {
        if (req.method === 'HEAD') {
          res.setHeader('Content-Length', String(Buffer.byteLength(absPlaylist, 'utf8')));
          res.status(200).end();
          return;
        }
        res.setHeader('Content-Length', String(Buffer.byteLength(absPlaylist, 'utf8')));
        res.send(absPlaylist);
        return;
      }
    }
  } else {
    res.setHeader('Content-Type', 'video/mp2t');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=15');
  }
  if (req.method === 'HEAD') {
    res.setHeader('Content-Length', String(fileStat.size));
    res.status(200).end();
    return;
  }
  if (!filename.endsWith('.m3u8')) {
    runtimeMetrics.recordUpstreamTransport(false, fileStat.size);
  }
  res.sendFile(filePath, (err) => {
    if (err && !res.headersSent) {
      const code = (err as NodeJS.ErrnoException).code;
      res.status(code === 'ENOENT' ? 404 : 500).send(
        code === 'ENOENT' ? 'Segment rotated' : 'Segment send error'
      );
    }
  });
};
