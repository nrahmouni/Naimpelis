/**
 * REST API for Cinetic Studio (/api/cinetic/*).
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import {
  deleteCineticJob,
  generateCineticProject,
  getCineticJob,
  getCineticProject,
  getCineticStatus,
  listCineticJobs,
  listCineticProjects,
  resolveCineticExportPath,
  startCineticRenderJob,
  updateCineticProjectHtml,
} from '../services/cineticStudio.ts';

export function registerCineticRoutes(app: express.Application): void {
  const router = express.Router();

  router.get('/status', (_req, res) => {
    res.json({ ok: true, status: getCineticStatus() });
  });

  router.get('/projects', (_req, res) => {
    res.json({
      ok: true,
      projects: listCineticProjects().map((project) => ({
        id: project.id,
        title: project.spec.title,
        brief: project.brief,
        provider: project.provider,
        updatedAt: project.updatedAt,
      })),
    });
  });

  router.post('/generate', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const project = await generateCineticProject({
        brief: typeof body.brief === 'string' ? body.brief : '',
        language: typeof body.language === 'string' ? body.language : 'es',
        durationSec: typeof body.durationSec === 'number' ? body.durationSec : Number(body.durationSec) || undefined,
        aspect: typeof body.aspect === 'string' ? body.aspect : undefined,
      });
      res.json({ ok: true, project });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error)?.message || 'No se pudo generar la película.' });
    }
  });

  router.get('/projects/:projectId', async (req, res) => {
    const project = await getCineticProject(String(req.params.projectId || ''));
    if (!project) {
      res.status(404).json({ ok: false, error: 'Proyecto no encontrado.' });
      return;
    }
    res.json({ ok: true, project });
  });

  router.put('/projects/:projectId/html', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const project = await updateCineticProjectHtml(
        String(req.params.projectId || ''),
        typeof body.html === 'string' ? body.html : ''
      );
      res.json({ ok: true, project });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error)?.message || 'No se pudo guardar el código.' });
    }
  });

  router.get('/projects/:projectId/preview', async (req, res) => {
    const project = await getCineticProject(String(req.params.projectId || ''));
    if (!project) {
      res.status(404).type('text/plain').send('Proyecto no encontrado');
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'"
    );
    res.send(project.html);
  });

  router.post('/projects/:projectId/render', async (req, res) => {
    try {
      const job = await startCineticRenderJob(String(req.params.projectId || ''));
      res.status(202).json({ ok: true, job });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error)?.message || 'No se pudo iniciar el render.' });
    }
  });

  router.get('/jobs', (_req, res) => {
    res.json({ ok: true, jobs: listCineticJobs() });
  });

  router.get('/jobs/:jobId', (req, res) => {
    const job = getCineticJob(String(req.params.jobId || ''));
    if (!job) {
      res.status(404).json({ ok: false, error: 'Trabajo no encontrado.' });
      return;
    }
    res.json({ ok: true, job });
  });

  router.get('/jobs/:jobId/video', async (req, res) => {
    try {
      const job = getCineticJob(String(req.params.jobId || ''));
      if (!job?.outputFileName) {
        res.status(404).json({ ok: false, error: 'Vídeo no disponible.' });
        return;
      }
      const filePath = resolveCineticExportPath(job.outputFileName);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ ok: false, error: 'Archivo no encontrado.' });
        return;
      }
      const stat = await fsp.stat(filePath);
      const total = stat.size;
      if (req.query.download === '1') {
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
    const ok = await deleteCineticJob(String(req.params.jobId || ''));
    if (!ok) {
      res.status(404).json({ ok: false, error: 'Trabajo no encontrado.' });
      return;
    }
    res.json({ ok: true });
  });

  app.use('/api/cinetic', router);
}
