/**
 * @module server/routes/reelsStudioRoutes
 * @description Rutas API para ReelsStudio:
 * - GET  /api/reelsstudio/workspace    → snapshot del workspace
 * - POST /api/reelsstudio/create        → crear reel desde scratch (modo clásico o IA)
 * - POST /api/reelsstudio/ai/create     → crear reel con IA (tema → guion → voz → video)
 * - GET  /api/reelsstudio/job/:id       → detalle del job de render
 * - GET  /api/reelsstudio/jobs          → lista de jobs
 * - GET  /api/reelsstudio/files/:folder/:filename → descargar archivo
 * - GET  /api/reelsstudio/workspace/style-guide → obtener guía de estilo
 * - PUT  /api/reelsstudio/workspace/style-guide → actualizar guía de estilo
 */
import express from 'express';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { logger } from '../utils/logger.ts';
import {
  startReelRenderJob,
  getReelRenderJob,
  listReelRenderJobs,
  getReelsWorkspaceSnapshot,
  saveReelsStyleGuide,
  ensureReelsWorkspace,
  getReelsFolderPath,
  resolveSafeFileInFolder,
  type ReelsRenderJob,
} from '../services/reelsStudioService.ts';
import {
  startAiReelCreateJob,
  getAiReelCapabilities,
  type StartAiReelInput,
  type AiReelCapabilities,
} from '../services/reelsStudioAiCreate.ts';
import { type ReelAiScript } from '../../shared/reelsStudioAi.ts';

export function registerReelsStudioRoutes(app: express.Application): void {
  // GET /api/reelsstudio/workspace - snapshot del workspace
  app.get('/api/reelsstudio/workspace', async (_req, res) => {
    try {
      const snapshot = await getReelsWorkspaceSnapshot();
      res.json({ ok: true, workspace: snapshot });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // GET /api/reelsstudio/capabilities - capabilities del sistema
  app.get('/api/reelsstudio/capabilities', async (_req, res) => {
    try {
      const caps: AiReelCapabilities = getAiReelCapabilities();
      res.json({ ok: true, capabilities: caps });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // GET /api/reelsstudio/jobs - lista de jobs
  app.get('/api/reelsstudio/jobs', async (_req, res) => {
    try {
      const jobs = listReelRenderJobs();
      res.json({ ok: true, jobs });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // GET /api/reelsstudio/job/:id - detalle de job
  app.get('/api/reelsstudio/job/:jobId', async (req, res) => {
    try {
      const job = getReelRenderJob(req.params.jobId);
      if (!job) {
        res.status(404).json({ ok: false, error: 'Trabajo no encontrado' });
        return;
      }
      res.json({ ok: true, job });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // POST /api/reelsstudio/create - crear reel clásico
  app.post('/api/reelsstudio/create', express.json({ limit: '12mb' }), async (req, res) => {
    try {
      const input = req.body as {
        title?: string;
        scriptText?: string;
        audioFileName?: string;
        voice?: string;
        language?: string;
        videoFileNames?: string[];
        useStyleGuide?: boolean;
        enableWhoosh?: boolean;
      };

      if (!input.scriptText && !input.audioFileName) {
        res.status(400).json({ ok: false, error: 'Necesario: scriptText o audioFileName' });
        return;
      }

      const job = startReelRenderJob({
        title: input.title,
        scriptText: input.scriptText,
        audioFileName: input.audioFileName,
        voice: input.voice,
        language: input.language,
        videoFileNames: input.videoFileNames,
        useStyleGuide: input.useStyleGuide,
        enableWhoosh: input.enableWhoosh,
      });

      res.status(202).json({ ok: true, job });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // POST /api/reelsstudio/ai/create - crear reel con IA
  app.post('/api/reelsstudio/ai/create', express.json({ limit: '12mb' }), async (req, res) => {
    try {
      const input = req.body as StartAiReelInput & { script?: string };

      // Si se proporciona script directamente, usarlo como prompt
      const finalInput: StartAiReelInput = {
        mode: input.mode || 'prompt',
        prompt: input.prompt || input.script,
        language: input.language,
        style: input.style,
        durationSec: input.durationSec,
        voice: input.voice,
      };

      if (finalInput.mode === 'prompt' && (!finalInput.prompt || finalInput.prompt.trim().length < 3)) {
        res.status(400).json({
          ok: false,
          error: 'Necesario: prompt o script (mínimo 3 caracteres), o activa modo: "auto"',
        });
        return;
      }

      const job = await startAiReelCreateJob(finalInput);
      res.status(202).json({ ok: true, job });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // GET /api/reelsstudio/workspace/style-guide - obtener guía de estilo
  app.get('/api/reelsstudio/workspace/style-guide', async (_req, res) => {
    try {
      await ensureReelsWorkspace();
      const snapshot = await getReelsWorkspaceSnapshot();
      res.json({ ok: true, styleGuide: snapshot.styleGuideContent });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // PUT /api/reelsstudio/workspace/style-guide - actualizar guía de estilo
  app.put('/api/reelsstudio/workspace/style-guide', express.json(), async (req, res) => {
    try {
      const content = String(req.body?.content || '');
      if (content.trim().length === 0) {
        res.status(400).json({ ok: false, error: 'Contenido de la guía de estilo requerido' });
        return;
      }
      const updated = await saveReelsStyleGuide(content);
      res.json({ ok: true, styleGuide: updated });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // GET /api/reelsstudio/files/:folder/:filename - descargar archivo
  app.get('/api/reelsstudio/files/:folder/:filename', async (req, res) => {
    try {
      const { folder, filename } = req.params;
      const safeFolder = folder as 'Videos' | 'Referencias' | 'Exportar';
      const filePath = resolveSafeFileInFolder(safeFolder, filename);

      if (!fs.existsSync(filePath)) {
        res.status(404).json({ ok: false, error: 'Archivo no encontrado' });
        return;
      }

      const stat = await fsp.stat(filePath);
      res.setHeader('Content-Length', stat.size);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.sendFile(filePath);
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  // GET /api/reelsstudio/dependencies - reporte de dependencias
  app.get('/api/reelsstudio/dependencies', async (_req, res) => {
    try {
      const { getReelsEngineDependencies } = await import('../services/reelsStudioService.ts');
      const report = await getReelsEngineDependencies();
      res.json({ ok: true, dependencies: report });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });
}