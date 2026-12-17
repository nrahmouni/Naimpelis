import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import { ENV } from '../config/env.ts';
import { CHROME_UA, getPreferredUpstreamUa, resolveKnownUpstreamReferer } from '../extractors/httpHelpers.ts';
import { createSlidingWindowRateLimiter, asyncHandler } from '../middleware/errorHandler.ts';
import { logger } from '../utils/logger.ts';
import { validateSafeOutboundUrl } from '../utils/ssrfGuard.ts';
import { streamingFetch } from '../utils/tlsFetch.ts';
import {
  buildClipFfmpegArgs,
  buildDrawtextFilter,
  type ClipCropMode,
  type ClipInputFormat,
  compileHighlightsConcatTurbo,
  detectAudioPeakEnvelope,
  detectHorizontalActionPanRatio,
  extractClipFilmstripAndPeaks,
  extractClipPosterBase64,
  extractClipPosterBuffer,
  getClipRenderQueueStats,
  type HighlightsResolution,
  LOGO_MARK_PATH,
  parseDemuxedAvPacket,
  probeClipDurationSec,
  resolveHighlightsDimensions,
  runFfmpegClipRender,
  runFfmpegClipRenderWithTextFallback,
  runWithClipRenderQueue,
  sanitizeClipText,
} from '../services/clipFfmpegRenderer.ts';
import {
  compileMatchRecapFromClipsOrWorker,
  deleteMatchRecap,
  deleteServerAutoGoalClip,
  getMatchRecapPosterFile,
  getMatchRecapVideoFile,
  getServerAutoGoalClipFile,
  getServerAutoGoalPosterFile,
  getTeamAutoGoalDvrStatus,
  listMatchRecaps,
  listServerAutoGoals,
  type FootballRecapKind,
} from '../services/teamAutoGoalDvrService.ts';
import {
  cancelMovieRecapJob,
  deleteMovieRecapJob,
  getMovieRecapFile,
  getMovieRecapJob,
  listMovieRecapJobs,
  normalizeDurationMin,
  normalizePartLayout,
  retryMovieRecapPart,
  sanitizeUserFacingMovieRecapError,
  startMovieRecapJob,
  subscribeMovieRecapUpdates,
  type MovieRecapAspectRatio,
} from '../services/movieRecapService.ts';
import {
  getSharedGoalPosterFile,
  getSharedGoalRecord,
  getSharedGoalVideoFile,
  normalizeSafeClipId,
  publishSharedGoalClip,
} from '../services/sharedGoalsStore.ts';

export { buildClipFfmpegArgs, getClipRenderQueueStats, parseDemuxedAvPacket, type ClipInputFormat };

const clipRenderRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 120,
  windowMs: 60_000,
  keyPrefix: 'clip-render',
});

const clipPublishRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 120,
  windowMs: 60_000,
  keyPrefix: 'clip-publish',
});

function sanitizeDownloadFilename(raw: string): string {
  const cleaned = String(raw || 'riffantv_clip')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);
  return `${cleaned || 'riffantv_clip'}.mp4`;
}

function streamMp4WithByteRanges(
  filePath: string,
  fileName: string,
  req: express.Request,
  res: express.Response
): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    res.status(404).json({ ok: false, error: 'Video file not accessible' });
    return;
  }

  const totalSize = stat.size;
  const rawSafe = fileName.replace(/["\r\n]/g, '_').trim() || 'riffantv_video.mp4';
  const safeName = /\.mp4$/i.test(rawSafe) ? rawSafe : `${rawSafe}.mp4`;
  const forceAttachment =
    req.query.download === '1' ||
    req.query.dl === '1' ||
    String(req.query.download || '').toLowerCase() === 'true';

  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges, Content-Disposition');
  res.setHeader(
    'Content-Disposition',
    `${forceAttachment ? 'attachment' : 'inline'}; filename="${safeName}"`
  );
  res.setHeader('Cache-Control', forceAttachment ? 'no-store' : 'public, max-age=3600');

  if (req.method === 'HEAD') {
    res.setHeader('Content-Length', String(totalSize));
    res.status(200).end();
    return;
  }

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(String(range).trim());
    if (!match) {
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.status(416).end();
      return;
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(totalSize - 1, Number(match[2])) : totalSize - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= totalSize) {
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.status(416).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
    res.setHeader('Content-Length', String(chunkSize));
    const stream = fs.createReadStream(filePath, { start, end });
    req.on('close', () => {
      try {
        stream.destroy();
      } catch {
        // ignore
      }
    });
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    stream.pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(totalSize));
  const stream = fs.createReadStream(filePath);
  req.on('close', () => {
    try {
      stream.destroy();
    } catch {
      // ignore
    }
  });
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
  });
  stream.pipe(res);
}

function getLocalOrigin(): string {
  return `http://127.0.0.1:${Number(ENV.port) || 3000}`;
}

async function resolveSafeHlsFetch(
  rawUrl: string
): Promise<{ url: string; headers: Record<string, string>; isLocal: boolean } | null> {
  const clean = String(rawUrl || '').trim();
  if (!clean) return null;
  if (clean.startsWith('/api/')) {
    return {
      url: `${getLocalOrigin()}${clean}`,
      headers: { 'User-Agent': CHROME_UA, Accept: '*/*' },
      isLocal: true,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

  const isLocal =
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === 'localhost' ||
    parsed.hostname === '::1';
  const ref = resolveKnownUpstreamReferer(parsed.href) || `${parsed.origin}/`;
  return {
    url: parsed.href,
    headers: {
      'User-Agent': getPreferredUpstreamUa(parsed.href),
      Referer: ref,
      Accept: '*/*',
    },
    isLocal,
  };
}

async function fetchHlsTextSafe(url: string, headers: Record<string, string>, isLocal: boolean) {
  if (!isLocal) {
    const check = await validateSafeOutboundUrl(url).catch(() => ({ safe: false as const }));
    if (check.safe) {
      const r = await streamingFetch(check.url.href, { headers, timeoutMs: 4_500 });
      if (!r.ok) return null;
      return { text: await r.text(), finalUrl: r.url || check.url.href };
    }
  }
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(4_500) });
  if (!r.ok) return null;
  return { text: await r.text(), finalUrl: r.url || url };
}

async function fetchHlsBinarySafe(url: string, headers: Record<string, string>, isLocal: boolean) {
  if (!isLocal) {
    const check = await validateSafeOutboundUrl(url).catch(() => ({ safe: false as const }));
    if (check.safe) {
      const r = await streamingFetch(check.url.href, { headers, timeoutMs: 6_500 });
      if (!r.ok) return null;
      const ab = await r.arrayBuffer();
      if (ab.byteLength === 0 || ab.byteLength > 14 * 1024 * 1024) return null;
      return Buffer.from(ab);
    }
  }
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(6_500) });
  if (!r.ok) return null;
  const ab = await r.arrayBuffer();
  if (ab.byteLength === 0 || ab.byteLength > 14 * 1024 * 1024) return null;
  return Buffer.from(ab);
}

async function downloadHlsTailBuffer(
  streamUrl: string,
  targetDurationSec: number
): Promise<{ buffer: Buffer; inputFormat: ClipInputFormat } | null> {
  const resolved = await resolveSafeHlsFetch(streamUrl);
  if (!resolved) return null;

  let curUrl = resolved.url;
  let playlistRes = await fetchHlsTextSafe(curUrl, resolved.headers, resolved.isLocal);
  if (!playlistRes || !playlistRes.text.includes('#EXTM3U')) return null;

  // Follow master playlist highest-bandwidth non-4K variant (fast mobile encode)
  if (playlistRes.text.includes('#EXT-X-STREAM-INF')) {
    const lines = playlistRes.text.split(/\r?\n/).map((l) => l.trim());
    let bestUrl: string | null = null;
    let bestBw = -1;
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].startsWith('#EXT-X-STREAM-INF:')) {
        const bwMatch = lines[i].match(/BANDWIDTH=(\d+)/i);
        const bw = bwMatch ? Number(bwMatch[1]) : 1_000_000;
        const nextLine = lines[i + 1];
        if (nextLine && !nextLine.startsWith('#')) {
          const cand = new URL(nextLine, playlistRes.finalUrl).href;
          if (bw > bestBw && bw <= 6_500_000) {
            bestBw = bw;
            bestUrl = cand;
          } else if (!bestUrl) {
            bestUrl = cand;
          }
        }
      }
    }
    if (!bestUrl) return null;
    curUrl = bestUrl;
    playlistRes = await fetchHlsTextSafe(
      curUrl,
      resolved.headers,
      curUrl.startsWith(getLocalOrigin())
    );
    if (!playlistRes || !playlistRes.text.includes('#EXTM3U')) return null;
  }

  if (/#EXT-X-KEY:/i.test(playlistRes.text)) {
    return null;
  }

  const lines = playlistRes.text.split(/\r?\n/).map((l) => l.trim());
  let initUrl: string | null = null;
  const segs: Array<{ url: string; dur: number }> = [];
  let pendingDur = 4;

  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith('#EXT-X-MAP:')) {
      const m = line.match(/URI="([^"]+)"/i);
      if (m?.[1]) initUrl = new URL(m[1], playlistRes.finalUrl).href;
    } else if (line.startsWith('#EXTINF:')) {
      const m = line.match(/#EXTINF:([0-9.]+)/i);
      pendingDur = m ? Math.max(0.5, Number(m[1])) : 4;
    } else if (!line.startsWith('#')) {
      segs.push({ url: new URL(line, playlistRes.finalUrl).href, dur: pendingDur });
      pendingDur = 4;
    }
  }

  if (segs.length === 0) return null;

  const chosenSegs: Array<{ url: string; dur: number }> = [];
  let accDur = 0;
  for (let i = segs.length - 1; i >= 0; i -= 1) {
    chosenSegs.unshift(segs[i]);
    accDur += segs[i].dur;
    if (accDur >= targetDurationSec) break;
  }

  const initIsLocal = initUrl ? initUrl.startsWith(getLocalOrigin()) : false;
  const initBuf = initUrl
    ? await fetchHlsBinarySafe(initUrl, resolved.headers, initIsLocal)
    : null;

  const segBuffers = await Promise.all(
    chosenSegs.map((s) =>
      fetchHlsBinarySafe(s.url, resolved.headers, s.url.startsWith(getLocalOrigin()))
    )
  );
  const parts: Buffer[] = [];
  if (initBuf && initBuf.length > 0) parts.push(initBuf);
  let validSegCount = 0;
  for (const b of segBuffers) {
    if (b && b.length > 512) {
      parts.push(b);
      validSegCount += 1;
    }
  }
  if (validSegCount === 0) return null;

  const combined = Buffer.concat(parts);
  const isTs = !initBuf && combined.length > 4 && combined[0] === 0x47;
  return {
    buffer: combined,
    inputFormat: isTs ? 'ts' : 'fmp4',
  };
}

async function resolveExistingClipPath(clipId: string): Promise<string | null> {
  const safeId = normalizeSafeClipId(clipId);
  if (!safeId) return null;
  return (await getSharedGoalVideoFile(safeId)) || (await getServerAutoGoalClipFile(safeId));
}

export function registerClipsRoutes(app: express.Application): void {
  // Retire live goal recording endpoints, including requests from old clients.
  // Existing stored files are not deleted; ordinary movie recap APIs remain.
  app.use(['/api/clips/auto-goals', '/api/clips/capture-live', '/api/clips/compile-highlights', '/api/clips/publish', '/api/clips/match-recap'], (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(410).json({ success: false, error: 'Live goal recording has been retired' });
  });
  app.post(
    '/api/clips/render-mp4',
    clipRenderRateLimit,
    express.raw({
      type: ['video/*', 'application/octet-stream', 'application/x-riffan-av'],
      limit: '95mb',
    }),
    async (req, res) => {
      req.setTimeout(105_000);
      res.setTimeout(105_000);

      const rawBuffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!rawBuffer || rawBuffer.length < 1024) {
        res.status(400).json({ ok: false, error: 'Clip buffer empty or invalid' });
        return;
      }

      const rawAspect = String(req.query.aspect || req.query.format || '16:9').toLowerCase();
      const aspect = rawAspect === '9:16' || rawAspect === 'vertical' ? '9:16' : '16:9';
      const rawCrop = String(req.query.cropMode || 'letterbox').toLowerCase();
      const cropMode: ClipCropMode = rawCrop === 'smart_pan' ? 'smart_pan' : 'letterbox';
      const alreadyWatermarked = String(req.query.alreadyWatermarked || '0') === '1';
      const autoCenterAudio = String(req.query.autoCenterAudio || '0') === '1';

      const trimLastRaw = Number(req.query.trimLastSec || 0);
      const trimLastSec =
        Number.isFinite(trimLastRaw) && trimLastRaw > 0
          ? Math.min(300, Math.max(3, Math.round(trimLastRaw)))
          : 0;

      const startOffsetRaw = Number(req.query.startOffsetSec ?? -1);
      let startOffsetSec =
        Number.isFinite(startOffsetRaw) && startOffsetRaw >= 0 ? startOffsetRaw : null;

      const durationRaw = Number(req.query.durationSec ?? 0);
      const explicitDurationSec =
        Number.isFinite(durationRaw) && durationRaw >= 3
          ? Math.min(300, Math.round(durationRaw))
          : null;

      const clipTitle = sanitizeClipText(String(req.query.title || ''), 46);
      const scoreLabel = sanitizeClipText(String(req.query.scoreLabel || ''), 28);
      const downloadName = sanitizeDownloadFilename(String(req.query.filename || 'riffantv_goal'));
      const hasLogoMark = fs.existsSync(LOGO_MARK_PATH);

      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      const rawInputFormat = String(req.query.inputFormat || '').toLowerCase();
      const inputFormat: ClipInputFormat =
        rawInputFormat === 'ts' || contentType.includes('mp2t')
          ? 'ts'
          : rawInputFormat === 'fmp4'
          ? 'fmp4'
          : rawInputFormat === 'mp4' || contentType.includes('mp4')
          ? 'mp4'
          : 'webm';

      const { videoBuffer, audioBuffer } = parseDemuxedAvPacket(rawBuffer);

      const jobDir = path.join(os.tmpdir(), `riffan-clip-${crypto.randomUUID()}`);
      const ext =
        inputFormat === 'ts' ? 'ts' : inputFormat === 'fmp4' || inputFormat === 'mp4' ? 'mp4' : 'webm';
      const inputPath = path.join(jobDir, `input.${ext}`);
      const audioInputPath = audioBuffer ? path.join(jobDir, `audio.${ext}`) : null;
      const outputPath = path.join(jobDir, 'output.mp4');
      const posterPath = path.join(jobDir, 'poster.jpg');
      let detectedAudioPeakSec: number | null = null;

      try {
        await runWithClipRenderQueue(async () => {
          await fs.promises.mkdir(jobDir, { recursive: true });
          await fs.promises.writeFile(inputPath, videoBuffer);
          if (audioBuffer && audioInputPath) {
            await fs.promises.writeFile(audioInputPath, audioBuffer);
          }

          if (autoCenterAudio && startOffsetSec === null && trimLastSec === 0) {
            const audioEnvelope = await detectAudioPeakEnvelope(
              audioInputPath || inputPath,
              inputFormat
            ).catch(() => null);
            if (audioEnvelope?.peakSec !== null && audioEnvelope?.peakSec !== undefined) {
              detectedAudioPeakSec = audioEnvelope.peakSec;
              const targetWindow = explicitDurationSec || 28;
              const prePad = Math.min(18, Math.round(targetWindow * 0.64));
              const maxStart = Math.max(0, audioEnvelope.durationSec - targetWindow);
              startOffsetSec = Math.min(maxStart, Math.max(0, audioEnvelope.peakSec - prePad));
            }
          }

          let sseofSec: number | null = null;
          if (trimLastSec > 0 && startOffsetSec === null) {
            const probedDuration = await probeClipDurationSec(inputPath);
            if (probedDuration !== null && probedDuration > trimLastSec + 0.5) {
              sseofSec = trimLastSec;
            }
          }

          const panRatio =
            aspect === '9:16' && cropMode === 'smart_pan' && !alreadyWatermarked
              ? await detectHorizontalActionPanRatio(inputPath, inputFormat).catch(() => 0.5)
              : 0.5;

          const primaryArgs = buildClipFfmpegArgs({
            inputPath,
            audioInputPath,
            inputFormat,
            outputPath,
            aspect,
            cropMode,
            panRatio,
            alreadyWatermarked,
            hasLogoMark,
            clipTitle,
            scoreLabel,
            sseofSec,
            startOffsetSec,
            durationSec: explicitDurationSec,
            loudnorm: true,
          });

          try {
            await runFfmpegClipRenderWithTextFallback(primaryArgs);
          } catch (firstErr) {
            if (sseofSec !== null || startOffsetSec !== null) {
              const retryArgs = buildClipFfmpegArgs({
                inputPath,
                audioInputPath,
                inputFormat,
                outputPath,
                aspect,
                cropMode,
                panRatio,
                alreadyWatermarked,
                hasLogoMark,
                clipTitle,
                scoreLabel,
                sseofSec: null,
                startOffsetSec: null,
                durationSec: explicitDurationSec,
                loudnorm: true,
              });
              await runFfmpegClipRenderWithTextFallback(retryArgs);
            } else {
              throw firstErr;
            }
          }
        });

        const [mp4Bytes, finalDuration] = await Promise.all([
          fs.promises.readFile(outputPath),
          probeClipDurationSec(outputPath),
        ]);
        const posterBase64 = await extractClipPosterBase64(outputPath, posterPath, finalDuration, 18);

        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Length', String(mp4Bytes.length));
        res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader(
          'Access-Control-Expose-Headers',
          'X-Clip-Poster-Base64, X-Clip-Duration-Sec, X-Clip-Audio-Peak-Sec'
        );
        if (posterBase64) {
          res.setHeader('X-Clip-Poster-Base64', posterBase64);
        }
        if (finalDuration && finalDuration > 0) {
          res.setHeader('X-Clip-Duration-Sec', String(Math.round(finalDuration)));
        }
        if (detectedAudioPeakSec !== null) {
          res.setHeader('X-Clip-Audio-Peak-Sec', String(detectedAudioPeakSec));
        }
        res.status(200).send(mp4Bytes);
      } catch (err) {
        logger.warn({ err: (err as Error)?.message }, 'clip_render_mp4_failed');
        res.status(500).json({ ok: false, error: 'Unable to render MP4 clip' });
      } finally {
        await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  );

  // Zero-upload Server Live HLS Capture (for Safari / empty client DVR / instant low-data mobile capture)
  app.post('/api/clips/capture-live', clipRenderRateLimit, express.json({ limit: '16kb' }), async (req, res) => {
    req.setTimeout(70_000);
    res.setTimeout(70_000);

    const streamUrl = String(req.body?.streamUrl || '').trim();
    if (!streamUrl) {
      res.status(400).json({ ok: false, error: 'streamUrl required' });
      return;
    }

    const rawAspect = String(req.body?.aspectRatio || '16:9').toLowerCase();
    const aspect = rawAspect === '9:16' || rawAspect === 'vertical' ? '9:16' : '16:9';
    const rawCrop = String(req.body?.cropMode || 'letterbox').toLowerCase();
    const cropMode: ClipCropMode = rawCrop === 'smart_pan' ? 'smart_pan' : 'letterbox';
    const targetDuration = Math.min(60, Math.max(10, Math.round(Number(req.body?.durationSec) || 28)));
    const clipTitle = sanitizeClipText(String(req.body?.title || 'RiffanTV'), 46);
    const matchTitle = sanitizeClipText(String(req.body?.matchTitle || clipTitle), 64);
    const scoreLabel = sanitizeClipText(String(req.body?.scoreLabel || ''), 28);
    const minuteLabel = sanitizeClipText(String(req.body?.minuteLabel || 'EN VIVO'), 24);
    const hasLogoMark = fs.existsSync(LOGO_MARK_PATH);

    const tail = await downloadHlsTailBuffer(streamUrl, targetDuration + 10).catch(() => null);
    if (!tail || tail.buffer.length < 4096) {
      res.status(422).json({ ok: false, error: 'No hay segmentos HLS descargables en el servidor para esta señal' });
      return;
    }

    const jobDir = path.join(os.tmpdir(), `riffan-livecap-${crypto.randomUUID()}`);
    const inputPath = path.join(jobDir, `input.${tail.inputFormat === 'ts' ? 'ts' : 'mp4'}`);
    const outputPath = path.join(jobDir, 'output.mp4');
    const posterPath = path.join(jobDir, 'poster.jpg');

    try {
      await runWithClipRenderQueue(async () => {
        await fs.promises.mkdir(jobDir, { recursive: true });
        await fs.promises.writeFile(inputPath, tail.buffer);

        const audioEnv = await detectAudioPeakEnvelope(inputPath, tail.inputFormat).catch(() => null);
        let startOffsetSec: number | null = null;
        if (audioEnv?.peakSec !== null && audioEnv?.peakSec !== undefined && audioEnv.durationSec > targetDuration + 2) {
          const maxStart = Math.max(0, audioEnv.durationSec - targetDuration);
          startOffsetSec = Math.min(maxStart, Math.max(0, audioEnv.peakSec - Math.round(targetDuration * 0.64)));
        }

        const panRatio =
          aspect === '9:16' && cropMode === 'smart_pan'
            ? await detectHorizontalActionPanRatio(inputPath, tail.inputFormat).catch(() => 0.5)
            : 0.5;

        const ffArgs = buildClipFfmpegArgs({
          inputPath,
          inputFormat: tail.inputFormat,
          outputPath,
          aspect,
          cropMode,
          panRatio,
          alreadyWatermarked: false,
          hasLogoMark,
          clipTitle,
          scoreLabel,
          sseofSec: startOffsetSec === null ? targetDuration : null,
          startOffsetSec,
          durationSec: targetDuration,
          loudnorm: true,
        });
        await runFfmpegClipRenderWithTextFallback(ffArgs);
      });

      const [mp4Bytes, finalDuration] = await Promise.all([
        fs.promises.readFile(outputPath),
        probeClipDurationSec(outputPath),
      ]);
      const posterBuf = await extractClipPosterBuffer(outputPath, posterPath, finalDuration, 18);
      const published = await publishSharedGoalClip({
        mp4Buffer: mp4Bytes,
        posterBuffer: posterBuf,
        title: clipTitle,
        matchTitle,
        minuteLabel,
        scoreLabel,
        aspectRatio: aspect,
        cropMode,
        durationSec: finalDuration || targetDuration,
      }).catch(() => null);

      const posterBase64 =
        posterBuf && posterBuf.toString('base64').length <= 12_000 ? posterBuf.toString('base64') : null;

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(mp4Bytes.length));
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(
        'Access-Control-Expose-Headers',
        'X-Clip-Poster-Base64, X-Clip-Duration-Sec, X-Clip-Shared-Id'
      );
      if (posterBase64) res.setHeader('X-Clip-Poster-Base64', posterBase64);
      if (finalDuration && finalDuration > 0) {
        res.setHeader('X-Clip-Duration-Sec', String(Math.round(finalDuration)));
      }
      if (published?.id) {
        res.setHeader('X-Clip-Shared-Id', published.id);
      }
      res.status(200).send(mp4Bytes);
    } catch (err) {
      logger.warn({ err: (err as Error)?.message }, 'clip_capture_live_failed');
      res.status(500).json({ ok: false, error: 'Error capturando señal en vivo desde servidor' });
    } finally {
      await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  // Publish rendered goal MP4 for persistent /gol/:id URLs + cross-device OpenGraph sharing
  app.post(
    '/api/clips/publish',
    clipPublishRateLimit,
    express.raw({ type: ['video/mp4', 'application/octet-stream'], limit: '35mb' }),
    async (req, res) => {
      const mp4Buffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!mp4Buffer || mp4Buffer.length < 1024) {
        res.status(400).json({ ok: false, error: 'MP4 body required' });
        return;
      }

      const jobDir = path.join(os.tmpdir(), `riffan-pub-${crypto.randomUUID()}`);
      const mp4Temp = path.join(jobDir, 'clip.mp4');
      const posterTemp = path.join(jobDir, 'poster.jpg');
      try {
        await fs.promises.mkdir(jobDir, { recursive: true });
        await fs.promises.writeFile(mp4Temp, mp4Buffer);
        const dur = await probeClipDurationSec(mp4Temp);
        const posterBuf = await extractClipPosterBuffer(mp4Temp, posterTemp, dur);

        const rec = await publishSharedGoalClip({
          requestedId: typeof req.query.clipId === 'string' ? req.query.clipId : undefined,
          mp4Buffer,
          posterBuffer: posterBuf,
          title: sanitizeClipText(String(req.query.title || 'Gol en RiffanTV'), 64),
          matchTitle: sanitizeClipText(String(req.query.matchTitle || 'RiffanTV'), 64),
          minuteLabel: sanitizeClipText(String(req.query.minuteLabel || 'EN VIVO'), 24),
          scoreLabel: sanitizeClipText(String(req.query.scoreLabel || ''), 24),
          aspectRatio: String(req.query.aspect || '16:9') === '9:16' ? '9:16' : '16:9',
          cropMode: String(req.query.cropMode || 'letterbox') === 'smart_pan' ? 'smart_pan' : 'letterbox',
          durationSec: dur || Number(req.query.durationSec) || 28,
          fileName: typeof req.query.filename === 'string' ? req.query.filename : undefined,
        });

        res.json({
          ok: true,
          clipId: rec.id,
          sharePath: `/gol/${encodeURIComponent(rec.id)}`,
          videoUrl: `/api/clips/shared/${encodeURIComponent(rec.id)}/video.mp4`,
          posterUrl: rec.hasPoster
            ? `/api/clips/shared/${encodeURIComponent(rec.id)}/poster.jpg`
            : undefined,
        });
      } catch (err) {
        logger.warn({ err: (err as Error)?.message }, 'clip_publish_failed');
        res.status(500).json({ ok: false, error: 'Failed to publish shared goal clip' });
      } finally {
        await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  );

  // Visual filmstrip thumbnails + audio peak waveform bars for interactive Timeline Trimmer
  app.post(
    '/api/clips/thumbnails',
    clipRenderRateLimit,
    express.raw({ type: ['video/*', 'application/octet-stream'], limit: '35mb' }),
    async (req, res) => {
      const clipId = typeof req.query.clipId === 'string' ? req.query.clipId : '';
      const jobDir = path.join(os.tmpdir(), `riffan-thumbs-${crypto.randomUUID()}`);
      try {
        await fs.promises.mkdir(jobDir, { recursive: true });
        let inputPath = clipId ? await resolveExistingClipPath(clipId) : null;
        if (!inputPath) {
          const rawBuf = Buffer.isBuffer(req.body) ? req.body : null;
          if (!rawBuf || rawBuf.length < 1024) {
            res.status(400).json({ ok: false, error: 'Clip source missing' });
            return;
          }
          inputPath = path.join(jobDir, 'clip.mp4');
          await fs.promises.writeFile(inputPath, rawBuf);
        }

        const analysis = await extractClipFilmstripAndPeaks(inputPath, jobDir, 7);
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, ...analysis });
      } catch (err) {
        logger.warn({ err: (err as Error)?.message }, 'clip_thumbnails_failed');
        res.status(500).json({ ok: false, error: 'Unable to extract timeline thumbnails' });
      } finally {
        await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  );

  // Fine Frame Trim MP4 (without re-uploading if clipId exists on server)
  app.post(
    '/api/clips/trim-mp4',
    clipRenderRateLimit,
    express.raw({ type: ['video/*', 'application/octet-stream'], limit: '35mb' }),
    async (req, res) => {
      const startSec = Math.max(0, Number(req.query.startSec ?? 0));
      const endSec = Math.max(startSec + 3, Number(req.query.endSec ?? 28));
      const durSec = Math.min(180, Math.max(3, Number((endSec - startSec).toFixed(2))));
      const clipId = typeof req.query.clipId === 'string' ? req.query.clipId : '';

      const jobDir = path.join(os.tmpdir(), `riffan-trim-${crypto.randomUUID()}`);
      const outputPath = path.join(jobDir, 'trimmed.mp4');
      const posterPath = path.join(jobDir, 'poster.jpg');

      try {
        await fs.promises.mkdir(jobDir, { recursive: true });
        let inputPath = clipId ? await resolveExistingClipPath(clipId) : null;
        if (!inputPath) {
          const rawBuf = Buffer.isBuffer(req.body) ? req.body : null;
          if (!rawBuf || rawBuf.length < 1024) {
            res.status(400).json({ ok: false, error: 'Clip buffer missing' });
            return;
          }
          inputPath = path.join(jobDir, 'input.mp4');
          await fs.promises.writeFile(inputPath, rawBuf);
        }

        await runWithClipRenderQueue(async () => {
          await runFfmpegClipRender(
            [
              '-y',
              '-threads',
              '1',
              '-ss',
              startSec.toFixed(2),
              '-i',
              inputPath!,
              '-t',
              durSec.toFixed(2),
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-crf',
              '22',
              '-pix_fmt',
              'yuv420p',
              '-c:a',
              'aac',
              '-b:a',
              '128k',
              '-movflags',
              '+faststart',
              outputPath,
            ],
            45_000
          );
        });

        const [mp4Bytes, finalDuration] = await Promise.all([
          fs.promises.readFile(outputPath),
          probeClipDurationSec(outputPath),
        ]);
        const posterBase64 = await extractClipPosterBase64(outputPath, posterPath, finalDuration);

        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Length', String(mp4Bytes.length));
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Access-Control-Expose-Headers', 'X-Clip-Poster-Base64, X-Clip-Duration-Sec');
        if (posterBase64) res.setHeader('X-Clip-Poster-Base64', posterBase64);
        if (finalDuration && finalDuration > 0) {
          res.setHeader('X-Clip-Duration-Sec', String(Math.round(finalDuration)));
        }
        res.status(200).send(mp4Bytes);
      } catch (err) {
        logger.warn({ err: (err as Error)?.message }, 'clip_trim_mp4_failed');
        res.status(500).json({ ok: false, error: 'Unable to trim MP4 clip' });
      } finally {
        await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  );

  // Compile all match goal clips into a single Highlights MP4 summary
  app.post('/api/clips/compile-highlights', clipRenderRateLimit, express.json({ limit: '32kb' }), async (req, res) => {
    req.setTimeout(105_000);
    res.setTimeout(105_000);

    const rawIds = Array.isArray(req.body?.clipIds) ? req.body.clipIds : [];
    const safeIds: string[] = rawIds
      .map((id: unknown) => normalizeSafeClipId(String(id || '')))
      .filter((id: string | null): id is string => Boolean(id))
      .slice(0, 12);

    const resolvedFiles: string[] = [];
    const resolvedChapterLabels: string[] = [];
    const rawChapterLabels = Array.isArray(req.body?.chapterLabels)
      ? req.body.chapterLabels.map((l: unknown) => sanitizeClipText(String(l || ''), 40)).slice(0, 12)
      : [];

    for (let idx = 0; idx < safeIds.length; idx += 1) {
      const f = await resolveExistingClipPath(safeIds[idx]);
      if (f) {
        resolvedFiles.push(f);
        if (rawChapterLabels[idx]) {
          resolvedChapterLabels.push(rawChapterLabels[idx]);
        }
      }
    }
    const missingClipsCount = Math.max(0, safeIds.length - resolvedFiles.length);

    if (resolvedFiles.length === 0 || (resolvedFiles.length < 2 && safeIds.length < 2)) {
      res.status(400).json({ ok: false, error: 'Se necesitan al menos 2 clips sincronizados para compilar el resumen' });
      return;
    }

    const title = sanitizeClipText(String(req.body?.title || 'Resumen de Goles · RiffanTV'), 48);
    const matchTitle = sanitizeClipText(String(req.body?.matchTitle || title), 64);
    const scoreLabel = sanitizeClipText(String(req.body?.scoreLabel || 'RESUMEN'), 24);
    const aspectRatio = String(req.body?.aspectRatio || '16:9') === '9:16' ? '9:16' : '16:9';
    const rawRes = String(req.body?.resolution || '720p');
    const resolution: HighlightsResolution =
      rawRes === '1080p' || rawRes === '576p' ? rawRes : '720p';
    const chapterLabels = resolvedChapterLabels.length > 0 ? resolvedChapterLabels : undefined;
    const transitionSec =
      typeof req.body?.transitionSec === 'number' && Number.isFinite(req.body.transitionSec)
        ? Math.min(0.6, Math.max(0, req.body.transitionSec))
        : 0.5;
    const jobDir = path.join(os.tmpdir(), `riffan-reel-${crypto.randomUUID()}`);
    const outputPath = path.join(jobDir, 'highlights.mp4');
    const posterPath = path.join(jobDir, 'poster.jpg');

    try {
      await runWithClipRenderQueue(async () => {
        await fs.promises.mkdir(jobDir, { recursive: true });
        if (resolvedFiles.length >= 2) {
          await compileHighlightsConcatTurbo(resolvedFiles, outputPath, title, jobDir, {
            aspectRatio,
            resolution,
            chapterLabels,
            insertTitleCards: true,
            titleCardDurationSec: 1.5,
            loudnorm: true,
            transitionSec,
            threads: 1,
          });
        } else {
          const { width: outW, height: outH } = resolveHighlightsDimensions(aspectRatio, resolution);
          const bannerDraw = buildDrawtextFilter({
            text: title,
            x: 18,
            y: aspectRatio === '9:16' ? 'h-92' : 'h-40',
            fontsize: outH >= 1080 ? 22 : outH >= 720 ? 18 : 15,
            fontcolor: 'white@0.92',
            bold: true,
            box: true,
            boxcolor: 'black@0.65',
            boxborderw: 7,
          });
          await runFfmpegClipRenderWithTextFallback(
            [
              '-y',
              '-threads',
              '1',
              '-i',
              resolvedFiles[0],
              '-vf',
              `scale=${outW}:${outH}:flags=fast_bilinear:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=#05060A,${bannerDraw}`,
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-tune',
              'zerolatency',
              '-crf',
              resolution === '1080p' ? '21' : '23',
              '-pix_fmt',
              'yuv420p',
              '-c:a',
              'aac',
              '-b:a',
              '128k',
              '-movflags',
              '+faststart',
              outputPath,
            ],
            75_000
          );
        }
      });

      const [mp4Bytes, finalDuration] = await Promise.all([
        fs.promises.readFile(outputPath),
        probeClipDurationSec(outputPath),
      ]);
      const posterBuf = await extractClipPosterBuffer(outputPath, posterPath, finalDuration, 18);
      const published = await publishSharedGoalClip({
        mp4Buffer: mp4Bytes,
        posterBuffer: posterBuf,
        title,
        matchTitle,
        minuteLabel: `${resolvedFiles.length} GOLES`,
        scoreLabel,
        aspectRatio,
        durationSec: finalDuration || resolvedFiles.length * 25,
      }).catch(() => null);

      const posterBase64 =
        posterBuf && posterBuf.toString('base64').length <= 12_000 ? posterBuf.toString('base64') : null;

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(mp4Bytes.length));
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(
        'Access-Control-Expose-Headers',
        'X-Clip-Poster-Base64, X-Clip-Duration-Sec, X-Clip-Shared-Id, X-Missing-Clips-Count'
      );
      if (posterBase64) res.setHeader('X-Clip-Poster-Base64', posterBase64);
      if (finalDuration && finalDuration > 0) {
        res.setHeader('X-Clip-Duration-Sec', String(Math.round(finalDuration)));
      }
      if (published?.id) {
        res.setHeader('X-Clip-Shared-Id', published.id);
      }
      if (missingClipsCount > 0) {
        res.setHeader('X-Missing-Clips-Count', String(missingClipsCount));
      }
      res.status(200).send(mp4Bytes);
    } catch (err) {
      logger.warn({ err: (err as Error)?.message }, 'clip_compile_highlights_failed');
      res.status(500).json({ ok: false, error: 'Unable to compile highlights MP4' });
    } finally {
      await fs.promises.rm(jobDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  // Public Shared Goal Endpoints (/gol/:clipId backing storage)
  app.get('/api/clips/shared/:clipId', async (req, res) => {
    const clipId = String(req.params.clipId || '').trim();
    const shared = await getSharedGoalRecord(clipId);
    if (shared) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        success: true,
        clip: {
          ...shared,
          videoUrl: `/api/clips/shared/${encodeURIComponent(shared.id)}/video.mp4`,
          posterUrl: shared.hasPoster
            ? `/api/clips/shared/${encodeURIComponent(shared.id)}/poster.jpg`
            : undefined,
        },
      });
      return;
    }

    // Fallback: check 24/7 server auto-goals store
    const autoList = await listServerAutoGoals({});
    const autoFound = autoList.find((r) => r.id === clipId);
    if (autoFound) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        success: true,
        clip: {
          id: autoFound.id,
          title: autoFound.title,
          matchTitle: `${autoFound.homeTeam} vs ${autoFound.awayTeam}`,
          minuteLabel: autoFound.minuteLabel,
          scoreLabel: autoFound.scoreLabel,
          aspectRatio: autoFound.aspectRatio,
          durationSec: autoFound.durationSec,
          createdAt: autoFound.createdAt,
          fileName: autoFound.fileName,
          videoUrl: `/api/clips/auto-goals/${encodeURIComponent(autoFound.id)}/video.mp4`,
          posterUrl: autoFound.hasPoster
            ? `/api/clips/auto-goals/${encodeURIComponent(autoFound.id)}/poster.jpg`
            : undefined,
        },
      });
      return;
    }

    res.status(404).json({ success: false, error: 'Goal clip not found' });
  });

  app.get('/api/clips/shared/:clipId/video.mp4', async (req, res) => {
    const clipId = String(req.params.clipId || '').trim();
    const filePath = await getSharedGoalVideoFile(clipId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: 'Shared clip not found' });
      return;
    }
    streamMp4WithByteRanges(filePath, `${clipId}.mp4`, req, res);
  });

  app.get('/api/clips/shared/:clipId/poster.jpg', async (req, res) => {
    const clipId = String(req.params.clipId || '').trim();
    const filePath = await getSharedGoalPosterFile(clipId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: 'Shared poster not found' });
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(filePath);
  });

  // 24/7 Background Auto-Goal DVR Endpoints (FC Barcelona Spain & Real Madrid)
  app.get('/api/clips/auto-goals/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, ...getTeamAutoGoalDvrStatus() });
  });

  app.get('/api/clips/auto-goals', async (req, res) => {
    const homeTeam = String(req.query.homeTeam || '').trim().slice(0, 80);
    const awayTeam = String(req.query.awayTeam || '').trim().slice(0, 80);
    const team = String(req.query.team || '').trim().slice(0, 80);
    const records = await listServerAutoGoals({ homeTeam, awayTeam, team });
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      monitoredTeams: ['FC Barcelona', 'Real Madrid'],
      clips: records.map((r) => ({
        ...r,
        videoUrl: `/api/clips/auto-goals/${encodeURIComponent(r.id)}/video.mp4`,
        posterUrl: r.hasPoster
          ? `/api/clips/auto-goals/${encodeURIComponent(r.id)}/poster.jpg`
          : undefined,
      })),
    });
  });

  app.get('/api/clips/auto-goals/:clipId/video.mp4', async (req, res) => {
    const clipId = String(req.params.clipId || '').trim();
    const filePath = await getServerAutoGoalClipFile(clipId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: 'Goal clip not found' });
      return;
    }
    streamMp4WithByteRanges(filePath, `${clipId}.mp4`, req, res);
  });

  app.get('/api/clips/auto-goals/:clipId/poster.jpg', async (req, res) => {
    const clipId = String(req.params.clipId || '').trim();
    const filePath = await getServerAutoGoalPosterFile(clipId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: 'Poster not found' });
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(filePath);
  });

  app.delete('/api/clips/auto-goals/:clipId', async (req, res) => {
    const clipId = String(req.params.clipId || '').trim();
    const deleted = await deleteServerAutoGoalClip(clipId);
    res.json({ success: deleted });
  });

  // Match Recap Endpoints (Resumen de Partido)
  app.get('/api/clips/match-recaps', async (req, res) => {
    const homeTeam = String(req.query.homeTeam || '').trim().slice(0, 80);
    const awayTeam = String(req.query.awayTeam || '').trim().slice(0, 80);
    const recaps = await listMatchRecaps({ homeTeam, awayTeam });
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      recaps: recaps.map((r) => ({
        ...r,
        videoUrl: `/api/clips/match-recaps/${encodeURIComponent(r.id)}/video.mp4`,
        posterUrl: r.hasPoster
          ? `/api/clips/match-recaps/${encodeURIComponent(r.id)}/poster.jpg`
          : undefined,
      })),
    });
  });

  app.post('/api/clips/match-recap', clipRenderRateLimit, express.json({ limit: '32kb' }), async (req, res) => {
    req.setTimeout(105_000);
    res.setTimeout(105_000);

    const homeTeam = sanitizeClipText(String(req.body?.homeTeam || ''), 48);
    const awayTeam = sanitizeClipText(String(req.body?.awayTeam || ''), 48);
    if (!homeTeam || !awayTeam) {
      res.status(400).json({ ok: false, error: 'homeTeam and awayTeam required' });
      return;
    }

    const matchKey = req.body?.matchKey ? String(req.body.matchKey).slice(0, 80) : undefined;
    const scoreLabel = req.body?.scoreLabel ? String(req.body.scoreLabel).slice(0, 24) : undefined;
    const streamUrl = req.body?.streamUrl ? String(req.body.streamUrl).slice(0, 512) : undefined;
    const aspectRatio = String(req.body?.aspectRatio || '16:9') === '9:16' ? '9:16' : '16:9';
    const rawRes = String(req.body?.resolution || '720p');
    const resolution: HighlightsResolution =
      rawRes === '1080p' || rawRes === '576p' ? rawRes : '720p';
    const recapKind: FootballRecapKind =
      req.body?.recapKind === 'full_match' ? 'full_match' : 'goals_reel';
    const targetDurationSecRaw = Number(req.body?.targetDurationSec || 0);
    const targetDurationSec =
      Number.isFinite(targetDurationSecRaw) && targetDurationSecRaw > 0
        ? targetDurationSecRaw
        : undefined;
    const clipIds = Array.isArray(req.body?.clipIds)
      ? req.body.clipIds.map((x: unknown) => String(x || '')).filter(Boolean).slice(0, 14)
      : undefined;

    try {
      const recap = await compileMatchRecapFromClipsOrWorker({
        matchKey,
        homeTeam,
        awayTeam,
        scoreLabel,
        clipIds,
        streamUrl,
        aspectRatio,
        resolution,
        autoGenerated: false,
        recapKind,
        targetDurationSec,
      });
      res.json({
        success: true,
        recap: {
          ...recap,
          videoUrl: `/api/clips/match-recaps/${encodeURIComponent(recap.id)}/video.mp4`,
          posterUrl: recap.hasPoster
            ? `/api/clips/match-recaps/${encodeURIComponent(recap.id)}/poster.jpg`
            : undefined,
        },
      });
    } catch (err) {
      res.status(422).json({
        success: false,
        error: sanitizeUserFacingMovieRecapError(err) || 'No se pudo generar el resumen del partido',
      });
    }
  });

  app.get('/api/clips/match-recaps/:recapId/video.mp4', async (req, res) => {
    const recapId = String(req.params.recapId || '').trim();
    const filePath = await getMatchRecapVideoFile(recapId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: 'Match recap not found' });
      return;
    }
    streamMp4WithByteRanges(filePath, `resumen_${recapId}.mp4`, req, res);
  });

  app.get('/api/clips/match-recaps/:recapId/poster.jpg', async (req, res) => {
    const recapId = String(req.params.recapId || '').trim();
    const filePath = await getMatchRecapPosterFile(recapId);
    if (!filePath) {
      res.status(404).json({ ok: false, error: 'Match recap poster not found' });
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(filePath);
  });

  app.delete('/api/clips/match-recaps/:recapId', async (req, res) => {
    const recapId = String(req.params.recapId || '').trim();
    const deleted = await deleteMatchRecap(recapId);
    res.json({ success: deleted });
  });

  // Movie Recap Endpoints (3/5/10-Minute Summary by Parts)
  app.post('/api/clips/movie-recap', clipRenderRateLimit, express.json({ limit: '256kb' }), async (req, res) => {
    const title = String(req.body?.title || '').trim();
    if (!title) {
      res.status(400).json({ success: false, error: 'Movie title required' });
      return;
    }

    const tmdbRaw = Number(req.body?.tmdbId || 0);
    const runtimeRaw = Number(req.body?.runtimeMin || 0);
    const targetDurationMin = normalizeDurationMin(req.body?.targetDurationMin);
    const layout = normalizePartLayout(req.body?.layout, targetDurationMin);
    const speedMode = req.body?.speedMode === 'hd' ? 'hd' : 'turbo';
    const aspectRatio: MovieRecapAspectRatio = req.body?.aspectRatio === '9:16' ? '9:16' : '16:9';
    const spoilerFree = Boolean(req.body?.spoilerFree);
    const narrationEnabled = Boolean(req.body?.narrationEnabled);
    const force = Boolean(req.body?.force);

    try {
      const job = await startMovieRecapJob({
        tmdbId: Number.isFinite(tmdbRaw) && tmdbRaw > 0 ? tmdbRaw : undefined,
        title,
        origTitle: typeof req.body?.origTitle === 'string' ? req.body.origTitle : undefined,
        year: typeof req.body?.year === 'string' ? req.body.year : undefined,
        poster: typeof req.body?.poster === 'string' ? req.body.poster : undefined,
        runtimeMin: Number.isFinite(runtimeRaw) && runtimeRaw > 20 ? runtimeRaw : undefined,
        preferLang: typeof req.body?.preferLang === 'string' ? req.body.preferLang : 'ES',
        layout,
        speedMode,
        targetDurationMin,
        aspectRatio,
        spoilerFree,
        narrationEnabled,
        force,
        movidyUrl: typeof req.body?.movidyUrl === 'string' ? req.body.movidyUrl : undefined,
        gnulaUrl: typeof req.body?.gnulaUrl === 'string' ? req.body.gnulaUrl : undefined,
        vestUrl: typeof req.body?.vestUrl === 'string' ? req.body.vestUrl : undefined,
        directUrl: typeof req.body?.directUrl === 'string' ? req.body.directUrl : undefined,
      });

      res.status(202).json({ success: true, job });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: sanitizeUserFacingMovieRecapError(err) || 'No se pudo iniciar el resumen de película',
      });
    }
  });

  app.get(
    '/api/clips/movie-recap',
    asyncHandler(async (_req, res) => {
      const jobs = await listMovieRecapJobs();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, jobs });
    })
  );

  app.get(
    '/api/clips/movie-recap/:jobId',
    asyncHandler(async (req, res) => {
      const job = await getMovieRecapJob(String(req.params.jobId || '').trim());
      if (!job) {
        res.status(404).json({ success: false, error: 'Movie recap job not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true, job });
    })
  );

  app.get(
    '/api/clips/movie-recap/:jobId/stream',
    asyncHandler(async (req, res) => {
      const jobId = String(req.params.jobId || '').trim();
      const initial = await getMovieRecapJob(jobId);
      if (!initial) {
        res.status(404).json({ success: false, error: 'Movie recap job not found' });
        return;
      }

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const sendEvent = (jobSnapshot: unknown) => {
        if (res.writableEnded) return;
        res.write(`data: ${JSON.stringify(jobSnapshot)}\n\n`);
      };

      sendEvent(initial);

      const unsubscribe = subscribeMovieRecapUpdates(jobId, (updatedJob) => {
        sendEvent(updatedJob);
      });

      const heartbeat = setInterval(() => {
        if (!res.writableEnded) {
          res.write(': keepalive\n\n');
        }
      }, 15_000);

      req.on('close', () => {
        clearInterval(heartbeat);
        unsubscribe();
        if (!res.writableEnded) res.end();
      });
    })
  );

  app.post(
    '/api/clips/movie-recap/:jobId/cancel',
    asyncHandler(async (req, res) => {
      const jobId = String(req.params.jobId || '').trim();
      const job = await cancelMovieRecapJob(jobId);
      if (!job) {
        res.status(404).json({ success: false, error: 'Movie recap job not found' });
        return;
      }
      res.json({ success: true, job });
    })
  );

  app.post(
    '/api/clips/movie-recap/:jobId/parts/:partKey/retry',
    asyncHandler(async (req, res) => {
      const jobId = String(req.params.jobId || '').trim();
      const partKey = String(req.params.partKey || '').trim();
      const job = await retryMovieRecapPart(jobId, partKey);
      if (!job) {
        res.status(404).json({ success: false, error: 'Movie recap job or part not found' });
        return;
      }
      res.json({ success: true, job });
    })
  );

  app.get(
    '/api/clips/movie-recap/:jobId/video/:partKey',
    asyncHandler(async (req, res) => {
      const found = await getMovieRecapFile(
        String(req.params.jobId || '').trim(),
        String(req.params.partKey || '').trim()
      );
      if (!found) {
        res.status(404).json({ ok: false, error: 'Movie recap video part not found' });
        return;
      }
      streamMp4WithByteRanges(found.filePath, found.fileName, req, res);
    })
  );

  app.get(
    '/api/clips/movie-recap/:jobId/poster.jpg',
    asyncHandler(async (req, res) => {
      const found = await getMovieRecapFile(String(req.params.jobId || '').trim(), 'poster.jpg');
      if (!found) {
        res.status(404).json({ ok: false, error: 'Poster not found' });
        return;
      }
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.sendFile(found.filePath);
    })
  );

  app.delete(
    '/api/clips/movie-recap/:jobId',
    asyncHandler(async (req, res) => {
      const deleted = await deleteMovieRecapJob(String(req.params.jobId || '').trim());
      res.json({ success: deleted });
    })
  );
}
