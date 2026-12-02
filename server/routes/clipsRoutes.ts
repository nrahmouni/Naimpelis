import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import { createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import { logger } from '../utils/logger.ts';
import {
  buildClipFfmpegArgs,
  type ClipInputFormat,
  extractClipPosterBase64,
  getClipRenderQueueStats,
  LOGO_MARK_PATH,
  parseDemuxedAvPacket,
  probeClipDurationSec,
  runFfmpegClipRender,
  runWithClipRenderQueue,
  sanitizeClipText,
} from '../services/clipFfmpegRenderer.ts';
import {
  deleteServerAutoGoalClip,
  getServerAutoGoalClipFile,
  getServerAutoGoalPosterFile,
  getTeamAutoGoalDvrStatus,
  listServerAutoGoals,
} from '../services/teamAutoGoalDvrService.ts';

export { buildClipFfmpegArgs, getClipRenderQueueStats, parseDemuxedAvPacket, type ClipInputFormat };

const clipRenderRateLimit = createSlidingWindowRateLimiter({
  maxRequests: 25,
  windowMs: 60_000,
  keyPrefix: 'clip-render',
});

function sanitizeDownloadFilename(raw: string): string {
  const cleaned = String(raw || 'riffantv_clip')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);
  return `${cleaned || 'riffantv_clip'}.mp4`;
}

export function registerClipsRoutes(app: express.Application): void {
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
      const alreadyWatermarked = String(req.query.alreadyWatermarked || '0') === '1';

      const trimLastRaw = Number(req.query.trimLastSec || 0);
      const trimLastSec =
        Number.isFinite(trimLastRaw) && trimLastRaw > 0
          ? Math.min(300, Math.max(3, Math.round(trimLastRaw)))
          : 0;

      const startOffsetRaw = Number(req.query.startOffsetSec ?? -1);
      const startOffsetSec =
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
      const ext = inputFormat === 'ts' ? 'ts' : inputFormat === 'fmp4' || inputFormat === 'mp4' ? 'mp4' : 'webm';
      const inputPath = path.join(jobDir, `input.${ext}`);
      const audioInputPath = audioBuffer ? path.join(jobDir, `audio.${ext}`) : null;
      const outputPath = path.join(jobDir, 'output.mp4');
      const posterPath = path.join(jobDir, 'poster.jpg');

      try {
        await runWithClipRenderQueue(async () => {
          await fs.promises.mkdir(jobDir, { recursive: true });
          await fs.promises.writeFile(inputPath, videoBuffer);
          if (audioBuffer && audioInputPath) {
            await fs.promises.writeFile(audioInputPath, audioBuffer);
          }

          let sseofSec: number | null = null;
          if (trimLastSec > 0 && startOffsetSec === null) {
            const probedDuration = await probeClipDurationSec(inputPath);
            if (probedDuration !== null && probedDuration > trimLastSec + 0.5) {
              sseofSec = trimLastSec;
            }
          }

          const primaryArgs = buildClipFfmpegArgs({
            inputPath,
            audioInputPath,
            inputFormat,
            outputPath,
            aspect,
            alreadyWatermarked,
            hasLogoMark,
            clipTitle,
            scoreLabel,
            sseofSec,
            startOffsetSec,
            durationSec: explicitDurationSec,
          });

          try {
            await runFfmpegClipRender(primaryArgs);
          } catch (firstErr) {
            if (sseofSec !== null || startOffsetSec !== null) {
              // Retry without seek offsets if TS/WebM cue timestamps failed to seek
              const retryArgs = buildClipFfmpegArgs({
                inputPath,
                audioInputPath,
                inputFormat,
                outputPath,
                aspect,
                alreadyWatermarked,
                hasLogoMark,
                clipTitle,
                scoreLabel,
                sseofSec: null,
                startOffsetSec: null,
                durationSec: explicitDurationSec,
              });
              await runFfmpegClipRender(retryArgs);
            } else {
              throw firstErr;
            }
          }
        });

        const [mp4Bytes, finalDuration] = await Promise.all([
          fs.promises.readFile(outputPath),
          probeClipDurationSec(outputPath),
        ]);
        const posterBase64 = await extractClipPosterBase64(outputPath, posterPath, finalDuration);

        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Length', String(mp4Bytes.length));
        res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Access-Control-Expose-Headers', 'X-Clip-Poster-Base64, X-Clip-Duration-Sec');
        if (posterBase64) {
          res.setHeader('X-Clip-Poster-Base64', posterBase64);
        }
        if (finalDuration && finalDuration > 0) {
          res.setHeader('X-Clip-Duration-Sec', String(Math.round(finalDuration)));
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
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(filePath);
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
}
