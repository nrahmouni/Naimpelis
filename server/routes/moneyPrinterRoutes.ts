/**
 * REST API for MoneyPrinter Turbo (/api/moneyprinter/*).
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import {
  deleteMoneyPrinterJob,
  generateMoneyPrinterScript,
  getMoneyPrinterJob,
  listMoneyPrinterJobs,
  listMoneyPrinterVoices,
  resolveMoneyPrinterExportPath,
  startMoneyPrinterRenderJob,
} from '../services/moneyPrinterTurbo.ts';

export function registerMoneyPrinterRoutes(app: express.Application): void {
  const router = express.Router();

  router.get('/voices', (_req, res) => {
    res.json({ ok: true, voices: listMoneyPrinterVoices() });
  });

  router.post('/script', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const topic = typeof body.topic === 'string' ? body.topic : '';
      const amdModel = typeof body.model === 'string' ? body.model : typeof body.amdModel === 'string' ? body.amdModel : undefined;
      const result = await generateMoneyPrinterScript({
        topic,
        language: typeof body.language === 'string' ? body.language : undefined,
        targetDurationSec: typeof body.durationSec === 'number' ? body.durationSec : Number(body.durationSec) || undefined,
        amdModel: amdModel === 'auto' ? undefined : amdModel,
      });
      res.json({
        ok: true,
        script: result.script,
        provider: result.provider,
      });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error)?.message || 'No se pudo generar el guion.' });
    }
  });

  router.post('/jobs', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const searchTerms = Array.isArray(body.searchTerms)
        ? body.searchTerms.filter((v: unknown): v is string => typeof v === 'string')
        : [];
      const hashtags = Array.isArray(body.hashtags)
        ? body.hashtags.filter((v: unknown): v is string => typeof v === 'string')
        : undefined;
      const job = await startMoneyPrinterRenderJob({
        topic: typeof body.topic === 'string' ? body.topic : undefined,
        title: typeof body.title === 'string' ? body.title : undefined,
        script: typeof body.script === 'string' ? body.script : '',
        searchTerms,
        hashtags,
        language: typeof body.language === 'string' ? body.language : undefined,
        aspect: body.aspect,
        durationSec: body.durationSec,
        voice: typeof body.voice === 'string' ? body.voice : undefined,
        clipPaceSec: body.clipPaceSec,
        subtitlePosition: body.subtitlePosition,
        subtitleFontSize: body.subtitleFontSize,
        subtitleColor: body.subtitleColor,
        subtitleOutlineColor: body.subtitleOutlineColor,
        subtitleBox: typeof body.subtitleBox === 'boolean' ? body.subtitleBox : undefined,
        bgmEnabled: typeof body.bgmEnabled === 'boolean' ? body.bgmEnabled : undefined,
        bgmVolume: typeof body.bgmVolume === 'number' ? body.bgmVolume : Number(body.bgmVolume) || undefined,
        amdModel:
          typeof body.model === 'string' && body.model !== 'auto'
            ? body.model
            : typeof body.amdModel === 'string'
              ? body.amdModel
              : undefined,
      });
      res.status(202).json({ ok: true, job });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error)?.message || 'No se pudo iniciar el trabajo.' });
    }
  });

  router.get('/jobs', (_req, res) => {
    res.json({ ok: true, jobs: listMoneyPrinterJobs() });
  });

  router.get('/jobs/:jobId', (req, res) => {
    const job = getMoneyPrinterJob(String(req.params.jobId || ''));
    if (!job) {
      res.status(404).json({ ok: false, error: 'Trabajo no encontrado.' });
      return;
    }
    res.json({ ok: true, job });
  });

  router.get('/jobs/:jobId/video', async (req, res) => {
    try {
      const job = getMoneyPrinterJob(String(req.params.jobId || ''));
      if (!job?.outputFileName) {
        res.status(404).json({ ok: false, error: 'Vídeo no disponible.' });
        return;
      }
      const filePath = resolveMoneyPrinterExportPath(job.outputFileName);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ ok: false, error: 'Archivo no encontrado.' });
        return;
      }
      const stat = await fsp.stat(filePath);
      const total = stat.size;
      const isDownload = req.query.download === '1';
      if (isDownload) {
        res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
      }
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Accept-Ranges', 'bytes');

      const range = String(req.headers.range || '');
      const match = /^bytes=(\d+)-(\d*)$/i.exec(range);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
        if (start >= total || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
      res.setHeader('Content-Length', String(total));
      fs.createReadStream(filePath).pipe(res);
    } catch {
      if (!res.headersSent) res.status(400).end();
    }
  });

  router.delete('/jobs/:jobId', async (req, res) => {
    const ok = await deleteMoneyPrinterJob(String(req.params.jobId || ''));
    if (!ok) {
      res.status(404).json({ ok: false, error: 'Trabajo no encontrado.' });
      return;
    }
    res.json({ ok: true });
  });

  app.use('/api/moneyprinter', router);
}