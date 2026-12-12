import fs from 'fs';
import express from 'express';
import { asyncHandler, createSlidingWindowRateLimiter } from '../middleware/errorHandler.ts';
import {
  MARKETING_TRAILER_TEMPLATES,
  type MarketingShotRecipe,
  type MarketingTrailerPlan,
  type TrailerAspectRatio,
  type TrailerTemplateId,
} from '../../shared/marketingShotcraftEngine.ts';
import {
  isValidMarketingJobId,
  listMarketingTrailerJobs,
  renderMarketingTrailerMp4,
  resolveSafeMarketingVideoPath,
} from '../services/marketingTrailerRenderer.ts';

const ALLOWED_TEMPLATES = new Set<TrailerTemplateId>([
  'riffan_apex_launch',
  'matchday_live_promo',
  'arcade_3d_sizzle',
  'cinestudio_creator_reel',
]);

const ALLOWED_ASPECTS = new Set<TrailerAspectRatio>(['16:9', '9:16', '1:1']);
const ALLOWED_AUDIO_STYLES = new Set<MarketingTrailerPlan['audioBedStyle']>([
  'cinematic_pulse',
  'sports_percussion',
  'arcade_synth',
  'silent',
]);

const marketingRenderLimiter = createSlidingWindowRateLimiter({
  maxRequests: 12,
  windowMs: 60_000,
  keyPrefix: 'marketing-render',
});

export function registerMarketingRoutes(app: express.Application): void {
  app.get(
    '/api/marketing/templates',
    asyncHandler(async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        success: true,
        templates: MARKETING_TRAILER_TEMPLATES,
        recentJobs: listMarketingTrailerJobs(),
      });
    })
  );

  app.post(
    '/api/marketing/trailers/render',
    marketingRenderLimiter,
    asyncHandler(async (req, res) => {
      const rawTemplateId = String(req.body?.templateId || 'riffan_apex_launch').trim() as TrailerTemplateId;
      const templateId: TrailerTemplateId = ALLOWED_TEMPLATES.has(rawTemplateId)
        ? rawTemplateId
        : 'riffan_apex_launch';

      const rawAspect = String(req.body?.aspectRatio || '').trim() as TrailerAspectRatio;
      const aspectRatio = ALLOWED_ASPECTS.has(rawAspect) ? rawAspect : undefined;

      const rawAudioStyle = String(req.body?.audioBedStyle || '').trim() as MarketingTrailerPlan['audioBedStyle'];
      const audioBedStyle = ALLOWED_AUDIO_STYLES.has(rawAudioStyle) ? rawAudioStyle : undefined;

      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 80) : undefined;
      const bpm =
        typeof req.body?.bpm === 'number' && Number.isFinite(req.body.bpm)
          ? req.body.bpm
          : undefined;
      const shots = Array.isArray(req.body?.shots)
        ? (req.body.shots as MarketingShotRecipe[]).slice(0, 8)
        : undefined;

      req.setTimeout(70_000);
      res.setTimeout(70_000);

      const job = await renderMarketingTrailerMp4({
        templateId,
        title,
        aspectRatio,
        bpm,
        audioBedStyle,
        shots,
      });

      res.status(201).json({
        ok: true,
        success: true,
        job,
      });
    })
  );

  app.get(
    '/api/marketing/trailers/:jobId/video.mp4',
    asyncHandler(async (req, res) => {
      const jobId = String(req.params.jobId || '').trim();
      if (!isValidMarketingJobId(jobId)) {
        res.status(400).json({ ok: false, error: 'ID de tráiler inválido' });
        return;
      }
      const filePath = resolveSafeMarketingVideoPath(jobId);
      if (!filePath) {
        res.status(404).json({ ok: false, error: 'Tráiler no encontrado o expirado' });
        return;
      }

      const stat = fs.statSync(filePath);
      const totalSize = stat.size;
      const forceDownload = req.query.download === '1' || req.query.dl === '1';

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader(
        'Content-Disposition',
        `${forceDownload ? 'attachment' : 'inline'}; filename="${jobId}.mp4"`
      );
      res.setHeader('Cache-Control', forceDownload ? 'no-store' : 'public, max-age=1800');

      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader).trim());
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
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
        res.setHeader('Content-Length', String(end - start + 1));
        const stream = fs.createReadStream(filePath, { start, end });
        req.on('close', () => {
          stream.destroy();
        });
        stream.pipe(res);
        return;
      }

      res.setHeader('Content-Length', String(totalSize));
      const stream = fs.createReadStream(filePath);
      req.on('close', () => {
        stream.destroy();
      });
      stream.pipe(res);
    })
  );
}
