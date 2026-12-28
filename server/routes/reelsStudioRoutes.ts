/**
 * @module server/routes/reelsStudioRoutes
 * @description REST API routes for ReelsStudio (/api/reelsstudio/*).
 * Kept strictly isolated from CineStudio routes and state.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import {
  analyzeReferencesAndBuildStyleGuide,
  EDGE_TTS_VOICES,
  ensureReelsWorkspace,
  getReelRenderJob,
  getReelsEngineDependencies,
  getReelsWorkspaceSnapshot,
  listReelRenderJobs,
  resolveSafeFileInFolder,
  sanitizeReelsFilename,
  saveReelsStyleGuide,
  startReelRenderJob,
  type ReelsWorkspaceFolder,
} from '../services/reelsStudioService.ts';
import { getAiReelCapabilities, startAiReelCreateJob } from '../services/reelsStudioAiCreate.ts';

const VALID_FOLDERS = new Set<ReelsWorkspaceFolder>(['Videos', 'Referencias', 'Exportar']);

function isValidFolder(raw: string): raw is ReelsWorkspaceFolder {
  return VALID_FOLDERS.has(raw as ReelsWorkspaceFolder);
}

function guessContentType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.mp4' || ext === '.m4v') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.m4a' || ext === '.aac') return 'audio/mp4';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.md') return 'text/markdown; charset=utf-8';
  return 'application/octet-stream';
}

export function registerReelsStudioRoutes(app: express.Application): void {
  const router = express.Router();

  router.get('/workspace', async (_req, res) => {
    try {
      const snapshot = await getReelsWorkspaceSnapshot();
      res.json({ ok: true, workspace: snapshot, voices: EDGE_TTS_VOICES });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error)?.message || 'Error leyendo workspace.' });
    }
  });

  router.post('/workspace/init', async (_req, res) => {
    try {
      const snapshot = await ensureReelsWorkspace();
      res.json({ ok: true, workspace: snapshot });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error)?.message || 'Error creando carpetas.' });
    }
  });

  router.get('/dependencies', async (_req, res) => {
    try {
      const report = await getReelsEngineDependencies();
      res.json({ ok: true, dependencies: report });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error)?.message || 'Error comprobando dependencias.' });
    }
  });

  router.post('/style/analyze', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const result = await analyzeReferencesAndBuildStyleGuide({
        transitions: typeof body.transitions === 'string' ? body.transitions : undefined,
        animations: typeof body.animations === 'string' ? body.animations : undefined,
        sound: typeof body.sound === 'string' ? body.sound : undefined,
        captionStyle: typeof body.captionStyle === 'string' ? body.captionStyle : undefined,
        pace: body.pace === 'fast' || body.pace === 'medium' || body.pace === 'cinematic' ? body.pace : undefined,
        extraNotes: typeof body.extraNotes === 'string' ? body.extraNotes : undefined,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error)?.message || 'Error analizando referencias.' });
    }
  });

  router.put('/style', async (req, res) => {
    try {
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      const saved = await saveReelsStyleGuide(content);
      res.json({ ok: true, styleGuideContent: saved });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error)?.message || 'Error guardando estilo.md.' });
    }
  });

  // Binary upload into Videos/ or Referencias/ (up to 150 MB)
  router.post(
    '/upload/:folder',
    express.raw({ type: '*/*', limit: '150mb' }),
    async (req, res) => {
      try {
        const folder = String(req.params.folder || '');
        if (!isValidFolder(folder) || folder === 'Exportar') {
          res.status(400).json({ ok: false, error: 'Carpeta de subida no permitida (usa Videos o Referencias).' });
          return;
        }
        await ensureReelsWorkspace();
        const rawName = String(req.query.filename || req.headers['x-file-name'] || `asset_${Date.now()}.mp4`);
        const safeName = sanitizeReelsFilename(rawName);
        const dest = resolveSafeFileInFolder(folder, safeName);
        const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (bodyBuf.length === 0) {
          res.status(400).json({ ok: false, error: 'Archivo vacío.' });
          return;
        }
        await fsp.writeFile(dest, bodyBuf);
        const workspace = await getReelsWorkspaceSnapshot();
        res.json({
          ok: true,
          file: {
            name: safeName,
            folder,
            sizeBytes: bodyBuf.length,
            url: `/api/reelsstudio/files/${folder}/${encodeURIComponent(safeName)}`,
          },
          workspace,
        });
      } catch (err) {
        res.status(500).json({ ok: false, error: (err as Error)?.message || 'Error subiendo archivo.' });
      }
    }
  );

  router.delete('/files/:folder/:filename', async (req, res) => {
    try {
      const folder = String(req.params.folder || '');
      if (!isValidFolder(folder)) {
        res.status(400).json({ ok: false, error: 'Carpeta no válida.' });
        return;
      }
      const target = resolveSafeFileInFolder(folder, String(req.params.filename || ''));
      await fsp.rm(target, { force: true });
      const workspace = await getReelsWorkspaceSnapshot();
      res.json({ ok: true, workspace });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error)?.message || 'Error eliminando archivo.' });
    }
  });

  // Stream video/audio files with Range support for instant HTML5 preview & download
  router.get('/files/:folder/:filename', async (req, res) => {
    try {
      const folder = String(req.params.folder || '');
      if (!isValidFolder(folder)) {
        res.status(400).end();
        return;
      }
      const filePath = resolveSafeFileInFolder(folder, String(req.params.filename || ''));
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ ok: false, error: 'Archivo no encontrado.' });
        return;
      }
      const stat = await fsp.stat(filePath);
      const total = stat.size;
      const contentType = guessContentType(filePath);
      const isDownload = req.query.download === '1';
      if (isDownload) {
        res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
      }
      res.setHeader('Content-Type', contentType);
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

  router.get('/ai/capabilities', (_req, res) => {
    res.json({ ok: true, capabilities: getAiReelCapabilities() });
  });

  router.post('/ai/create', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const job = await startAiReelCreateJob({
        mode: body.mode === 'auto' ? 'auto' : 'prompt',
        prompt: typeof body.prompt === 'string' ? body.prompt : undefined,
        language: typeof body.language === 'string' ? body.language : undefined,
        style: typeof body.style === 'string' ? body.style : undefined,
        durationSec: typeof body.durationSec === 'number' ? body.durationSec : Number(body.durationSec) || undefined,
        voice: typeof body.voice === 'string' ? body.voice : undefined,
      });
      res.status(202).json({ ok: true, job });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error)?.message || 'No se pudo iniciar la creación con IA.' });
    }
  });

  router.post('/render', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const job = await startReelRenderJob({
        title: typeof body.title === 'string' ? body.title : undefined,
        scriptText: typeof body.scriptText === 'string' ? body.scriptText : undefined,
        audioFileName: typeof body.audioFileName === 'string' ? body.audioFileName : undefined,
        voice: typeof body.voice === 'string' ? body.voice : undefined,
        language: typeof body.language === 'string' ? body.language : undefined,
        videoFileNames: Array.isArray(body.videoFileNames)
          ? body.videoFileNames.filter((v: unknown): v is string => typeof v === 'string')
          : undefined,
        useStyleGuide: typeof body.useStyleGuide === 'boolean' ? body.useStyleGuide : true,
        enableWhoosh: typeof body.enableWhoosh === 'boolean' ? body.enableWhoosh : undefined,
      });
      res.status(202).json({ ok: true, job });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error)?.message || 'No se pudo iniciar el render.' });
    }
  });

  router.get('/jobs', (_req, res) => {
    res.json({ ok: true, jobs: listReelRenderJobs() });
  });

  router.get('/jobs/:jobId', (req, res) => {
    const job = getReelRenderJob(String(req.params.jobId || ''));
    if (!job) {
      res.status(404).json({ ok: false, error: 'Trabajo no encontrado.' });
      return;
    }
    res.json({ ok: true, job });
  });

  app.use('/api/reelsstudio', router);
}
