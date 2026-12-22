import fs from 'fs';
import express from 'express';
import { createSlidingWindowRateLimiter, asyncHandler } from '../middleware/errorHandler.ts';
import { logger } from '../utils/logger.ts';
import {
  CINE_STUDIO_VOICES,
  type CineStudioAiAssistAction,
} from '../../shared/cineStudioTypes.ts';
import { getCineStudioAiCapabilitiesManifest } from '../services/cineStudioDeterministicHelpers.ts';
import { synthesizeEdgeNeuralMp3 } from '../services/neuralEdgeTts.ts';
import {
  analyzeAndCreateCineStudioProject,
  buildCineStudioReferencePack,
  createCineStudioProjectZipStream,
  cancelCineStudioRender,
  deleteCineStudioProject,
  generateScenePreviewClip,
  getCineStudioProject,
  isAllowedCineStudioFileKey,
  isValidCineStudioProjectId,
  listCineStudioProjects,
  patchCineStudioProject,
  regenerateSceneSpeech,
  reimportCorrectedScriptJson,
  resolveSafeProjectFilePath,
  runCineStudioAiAssistAction,
  runCineStudioCopilot,
  startCineStudioAnalyzeJob,
  startCineStudioProjectRender,
  subscribeCineStudioProject,
} from '../services/cineStudioProjectService.ts';
import {
  CINESTUDIO_V2_JSON_SCHEMA,
  buildScriptValidationReport,
} from '../../shared/cineStudioV2.ts';
import {
  analyzeLocalMediaBeats,
  detectOpenSourceRenderCapabilities,
} from '../services/audioBeatAnalyzerService.ts';
import {
  snapScenesToBeatGrid,
  type AudioBeatAnalysisResult,
} from '../../shared/beatSyncEngine.ts';

const ALLOWED_AI_ASSIST_ACTIONS = new Set<CineStudioAiAssistAction>([
  'generate_script',
  'synopsis',
  'scene_ideas',
  'shot_prompts',
  'polish_dialogue',
  'titles_tags',
  'structure_sequences',
  'copilot_curate',
]);

const cineStudioWriteLimiter = createSlidingWindowRateLimiter({
  maxRequests: 80,
  windowMs: 60_000,
  keyPrefix: 'cinestudio-write',
});

function resolveContentTypeForFileKey(fileKey: string): string {
  const low = fileKey.toLowerCase();
  if (low.endsWith('.mp4')) return 'video/mp4';
  if (low.endsWith('.mp3')) return 'audio/mpeg';
  if (low.endsWith('.wav')) return 'audio/wav';
  if (low.endsWith('.jpg') || low.endsWith('.jpeg')) return 'image/jpeg';
  if (low.endsWith('.srt')) return 'application/x-subrip; charset=utf-8';
  if (low.endsWith('.ass')) return 'text/plain; charset=utf-8';
  if (low.endsWith('.json')) return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function streamCineStudioFileWithRanges(
  filePath: string,
  fileKey: string,
  downloadName: string,
  req: express.Request,
  res: express.Response
): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    res.status(404).json({ ok: false, error: 'Archivo no disponible' });
    return;
  }

  const totalSize = stat.size;
  const contentType = resolveContentTypeForFileKey(fileKey);
  const safeName = downloadName.replace(/["\r\n]/g, '_').trim() || fileKey;
  const asciiFallback = safeName.replace(/[^\x20-\x7E]/g, '_') || fileKey;
  const forceDownload =
    req.query.download === '1' ||
    req.query.dl === '1' ||
    String(req.query.download || '').toLowerCase() === 'true';

  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Range, Content-Length, Accept-Ranges, Content-Disposition'
  );
  res.setHeader(
    'Content-Disposition',
    `${forceDownload ? 'attachment' : 'inline'}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
  );
  res.setHeader('Cache-Control', forceDownload ? 'no-store' : 'public, max-age=1800');

  if (req.method === 'HEAD') {
    res.setHeader('Content-Length', String(totalSize));
    res.status(200).end();
    return;
  }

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

export function registerCineStudioRoutes(app: express.Application): void {
  app.get(
    '/api/cinestudio/projects',
    asyncHandler(async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const projects = await listCineStudioProjects();
      res.json({ ok: true, success: true, projects });
    })
  );

  app.get(
    '/api/cinestudio/projects/:id',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID de proyecto inválido' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      const project = await getCineStudioProject(id);
      if (!project) {
        res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
        return;
      }
      res.json({ ok: true, success: true, project });
    })
  );

  app.post(
    '/api/cinestudio/projects/analyze',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const title = String(req.body?.title || '').trim();
      if (!title) {
        res.status(400).json({ ok: false, error: 'El título de la película es obligatorio' });
        return;
      }
      try {
        if (req.query.sync === '1') {
          req.setTimeout(95_000);
          res.setTimeout(95_000);
          const project = await analyzeAndCreateCineStudioProject(req.body);
          res.status(201).json({ ok: true, success: true, project });
          return;
        }
        const project = await startCineStudioAnalyzeJob(req.body);
        res.status(202).json({ ok: true, success: true, project });
      } catch (err) {
        logger.warn({ err: (err as Error)?.message }, 'cinestudio_analyze_route_failed');
        res.status(422).json({
          ok: false,
          success: false,
          error: (err as Error)?.message || 'No se pudo analizar la película',
        });
      }
    })
  );

  app.patch(
    '/api/cinestudio/projects/:id',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const updated = await patchCineStudioProject(id, req.body || {});
      if (!updated) {
        res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
        return;
      }
      res.json({ ok: true, success: true, project: updated });
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/scenes/:sceneId/tts',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const sceneId = String(req.params.sceneId || '').trim();
      if (!isValidCineStudioProjectId(id) || !/^[a-zA-Z0-9_-]{2,48}$/.test(sceneId)) {
        res.status(400).json({ ok: false, error: 'Parámetros inválidos' });
        return;
      }
      const result = await regenerateSceneSpeech(id, sceneId, {
        narrationText: req.body?.narrationText,
        subtitleText: req.body?.subtitleText,
        voiceId: req.body?.voiceId,
        voiceRate: req.body?.voiceRate,
      });
      if (!result) {
        res.status(404).json({ ok: false, error: 'Proyecto o escena no encontrada' });
        return;
      }
      res.json({ ok: true, success: true, project: result.project, scene: result.scene });
    })
  );

  const voicePreviewCache = new Map<string, { buf: Buffer; expiresAt: number }>();

  app.post(
    '/api/cinestudio/voice-preview',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const requestedId = String(req.body?.voiceId || '').trim();
      const requestedLang = String(req.body?.lang || '').trim().toUpperCase();
      const allowedVoice = CINE_STUDIO_VOICES.find((v) => v.id === requestedId) || CINE_STUDIO_VOICES[0];
      const sampleLang: 'EN' | 'LAT' | 'ES' =
        allowedVoice.lang === 'EN' || (allowedVoice.lang === 'MULTI' && requestedLang === 'EN')
          ? 'EN'
          : allowedVoice.lang === 'LAT' || (allowedVoice.lang === 'MULTI' && requestedLang === 'LAT')
            ? 'LAT'
            : 'ES';
      const sampleText =
        sampleLang === 'EN'
          ? 'When the ship landed in the forest, nobody imagined what would happen next.'
          : sampleLang === 'LAT'
            ? 'Cuando abrieron la puerta, nadie esperaba lo que había del otro lado.'
            : 'Cuando la nave aterrizó en el bosque, nadie imaginó lo que iba a ocurrir.';

      const cacheKey = `${allowedVoice.id}:${sampleLang}`;
      const cached = voicePreviewCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(cached.buf);
        return;
      }

      try {
        const synth = await synthesizeEdgeNeuralMp3({
          text: sampleText,
          voiceId: allowedVoice.id,
          rateStr: '+4%',
          timeoutMs: 9_000,
        });
        voicePreviewCache.set(cacheKey, {
          buf: synth.audioBuffer,
          expiresAt: Date.now() + 30 * 60 * 1000,
        });
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(synth.audioBuffer);
      } catch (err) {
        logger.warn({ err: (err as Error)?.message, voiceId: allowedVoice.id, sampleLang }, 'cinestudio_voice_preview_failed');
        res.status(502).json({ ok: false, error: 'No se pudo generar la prueba de voz neuronal.' });
      }
    })
  );

  app.get(
    '/api/cinestudio/ai/capabilities',
    asyncHandler(async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        success: true,
        capabilities: getCineStudioAiCapabilitiesManifest(),
      });
    })
  );

  app.get(
    '/api/cinestudio/engines/status',
    asyncHandler(async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const engines = await detectOpenSourceRenderCapabilities();
      res.json({
        ok: true,
        success: true,
        engines,
      });
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/beat-sync',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID de proyecto inválido' });
        return;
      }
      const project = await getCineStudioProject(id);
      if (!project) {
        res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
        return;
      }

      const preferDownbeats = req.body?.preferDownbeats !== false;
      const shouldApply = req.body?.apply === true;
      const maxShiftSec =
        typeof req.body?.maxShiftSec === 'number' && Number.isFinite(req.body.maxShiftSec)
          ? req.body.maxShiftSec
          : 1.25;

      // Try real media files belonging to this project (strictly confined)
      const candidateFileKeys: string[] = ['master.mp4', 'part_1.mp4'];
      for (const sc of project.scenes) {
        if (sc.narrationAudioFile && isAllowedCineStudioFileKey(sc.narrationAudioFile)) {
          candidateFileKeys.push(sc.narrationAudioFile);
        }
      }

      let analysis: AudioBeatAnalysisResult | null = null;
      let analyzedSource = 'project_peaks';
      for (const key of candidateFileKeys) {
        const safePath = resolveSafeProjectFilePath(id, key);
        if (safePath) {
          const detected = await analyzeLocalMediaBeats(safePath);
          if (detected && detected.beatsSec.length >= 2) {
            analysis = detected;
            analyzedSource = key;
            break;
          }
        }
      }

      if (!analysis) {
        // Build honest scene-peak fallback from measured project analysis peaks (never claim librosa)
        const peaks = Array.isArray(project.analysis?.peakMomentsSec)
          ? project.analysis.peakMomentsSec.filter((n) => Number.isFinite(n) && n >= 0)
          : [];
        const totalEst = Math.max(
          16,
          project.scenes.reduce((acc, s) => acc + Math.max(3, s.sourceDurationSec - s.trimInSec - s.trimOutSec), 0)
        );
        const bpm = 120;
        const beatIntervalSec = 0.5;
        const beatsSec: number[] = [];
        const downbeatsSec: number[] = [];
        let idx = 0;
        for (let t = 0; t <= totalEst; t += beatIntervalSec) {
          const rounded = Math.round(t * 1000) / 1000;
          beatsSec.push(rounded);
          if (idx % 4 === 0) downbeatsSec.push(rounded);
          idx += 1;
        }
        analysis = {
          engine: 'scene_peak_fallback',
          durationSec: Math.round(totalEst * 1000) / 1000,
          sampleRate: 22050,
          bpm,
          beatIntervalSec,
          confidence: peaks.length >= 3 ? 0.62 : 0.4,
          beatsSec,
          downbeatsSec,
          onsetPeaksSec: peaks.slice(0, 80),
          energyCurve: [],
        };
      }

      const plan = snapScenesToBeatGrid(project.scenes, analysis, {
        introOffsetSec: project.introCardEnabled ? 2.4 : 0,
        maxShiftSec,
        preferDownbeats,
      });

      let updatedProject = project;
      if (shouldApply && plan.adjustments.length > 0) {
        const adjMap = new Map(plan.adjustments.map((a) => [a.sceneId, a]));
        const nextScenes = project.scenes.map((sc) => {
          const adj = adjMap.get(sc.id);
          if (!adj) return sc;
          return {
            ...sc,
            trimOutSec: adj.trimOutSec,
            transition: adj.recommendedTransition,
          };
        });
        const patched = await patchCineStudioProject(id, { scenes: nextScenes });
        if (patched) updatedProject = patched;
      }

      res.json({
        ok: true,
        success: true,
        applied: shouldApply,
        analyzedSource,
        analysis,
        plan,
        project: updatedProject,
      });
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/ai-assist',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const rawAction = String(req.body?.action || '').trim() as CineStudioAiAssistAction;
      if (!isValidCineStudioProjectId(id) || !ALLOWED_AI_ASSIST_ACTIONS.has(rawAction)) {
        res.status(400).json({ ok: false, error: 'Acción o ID de proyecto inválido' });
        return;
      }
      const sceneId =
        typeof req.body?.sceneId === 'string' && /^[a-zA-Z0-9_-]{2,48}$/.test(req.body.sceneId.trim())
          ? req.body.sceneId.trim()
          : undefined;
      const instruction =
        typeof req.body?.instruction === 'string'
          ? req.body.instruction.trim().slice(0, 240)
          : undefined;
      const reqId =
        (typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id']) || undefined;
      const result = await runCineStudioAiAssistAction(id, {
        action: rawAction,
        sceneId,
        instruction,
        requestId: reqId,
      });
      if (!result) {
        res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
        return;
      }
      res.json({ ok: true, success: true, ...result });
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/copilot',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const instruction = String(req.body?.instruction || '').trim();
      if (!isValidCineStudioProjectId(id) || !instruction) {
        res.status(400).json({ ok: false, error: 'Instrucción requerida' });
        return;
      }
      const result = await runCineStudioCopilot(id, instruction);
      if (!result) {
        res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
        return;
      }
      res.json({ ok: true, success: true, project: result.project, summary: result.summary });
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/render',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      try {
        const project = await startCineStudioProjectRender(id);
        if (!project) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.status(202).json({ ok: true, success: true, project });
      } catch (err) {
        res.status(400).json({
          ok: false,
          success: false,
          error: (err as Error)?.message || 'No se pudo iniciar el render',
        });
      }
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/cancel',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const project = await cancelCineStudioRender(id);
      if (!project) {
        res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
        return;
      }
      res.json({ ok: true, success: true, project });
    })
  );

  app.delete(
    '/api/cinestudio/projects/:id',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const deleted = await deleteCineStudioProject(id);
      res.json({ ok: true, success: deleted });
    })
  );

  app.get(
    '/api/cinestudio/projects/:id/stream',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const initial = await getCineStudioProject(id);
      if (!initial) {
        res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
        return;
      }

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const sendEvent = (proj: typeof initial) => {
        try {
          res.write(`event: project\ndata: ${JSON.stringify(proj)}\n\n`);
        } catch {
          // ignore write after close
        }
      };

      sendEvent(initial);
      const unsub = subscribeCineStudioProject(id, sendEvent);
      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          // ignore
        }
      }, 15_000);

      req.on('close', () => {
        clearInterval(keepAlive);
        unsub();
      });
    })
  );

  app.get(
    '/api/cinestudio/projects/:id/files/:fileKey',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const fileKey = String(req.params.fileKey || '').trim();
      if (!isValidCineStudioProjectId(id) || !isAllowedCineStudioFileKey(fileKey)) {
        res.status(400).json({ ok: false, error: 'Archivo solicitado inválido' });
        return;
      }
      const filePath = resolveSafeProjectFilePath(id, fileKey);
      if (!filePath) {
        res.status(404).json({
          ok: false,
          error: 'Archivo no disponible en el servidor. Pulsa "Re-Renderizar" para regenerarlo.',
        });
        return;
      }

      const project = await getCineStudioProject(id);
      let downloadName = fileKey;
      if (project) {
        if (fileKey === 'master.mp4' && project.outputs.masterFileName) {
          downloadName = project.outputs.masterFileName;
        } else if (fileKey === 'vertical_9_16.mp4' && project.outputs.verticalFileName) {
          downloadName = project.outputs.verticalFileName;
        } else {
          const part = project.outputs.parts.find((p) => `${p.partKey}.mp4` === fileKey);
          if (part?.fileName) downloadName = part.fileName;
        }
      }

      streamCineStudioFileWithRanges(filePath, fileKey, downloadName, req, res);
    })
  );

  app.get(
    '/api/cinestudio/projects/:id/scenes/:sceneId/preview.mp4',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const sceneId = String(req.params.sceneId || '').trim();
      if (!isValidCineStudioProjectId(id) || !/^[a-zA-Z0-9_-]{2,48}$/.test(sceneId)) {
        res.status(400).json({ ok: false, error: 'Parámetros de escena inválidos' });
        return;
      }
      const preview = await generateScenePreviewClip(id, sceneId);
      if (!preview) {
        res.status(404).json({ ok: false, error: 'Previsualización de escena no disponible' });
        return;
      }
      streamCineStudioFileWithRanges(preview.filePath, preview.fileName, preview.fileName, req, res);
    })
  );

  app.all(
    '/api/cinestudio/projects/:id/pack.zip',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const project = await getCineStudioProject(id);
      if (!project) {
        res.status(404).json({
          ok: false,
          error: 'El proyecto no existe o ha expirado en el servidor. Pulsa "Re-Renderizar" para crearlo.',
        });
        return;
      }

      const safeBase =
        project.title.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 32) || 'pelicula';
      const fileName = `RiffanCineStudio_${safeBase}.zip`;

      // Fast lightweight HEAD check: verify ready without allocating zip in memory
      if (req.method === 'HEAD') {
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).end();
        return;
      }

      if (req.method !== 'GET') {
        res.status(405).end();
        return;
      }

      const zipStreamResult = await createCineStudioProjectZipStream(project.id);
      if (!zipStreamResult) {
        res.status(404).json({
          ok: false,
          error: 'Los archivos del resumen ya no están en el servidor. Pulsa "Re-Renderizar Master HD".',
        });
        return;
      }

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${zipStreamResult.fileName}"`);
      res.setHeader('Cache-Control', 'no-store');
      zipStreamResult.stream.on('error', (err) => {
        logger.warn({ err: (err as Error)?.message }, 'cinestudio_zip_stream_error');
        if (!res.headersSent) {
          res.status(500).json({ ok: false, error: 'Error generando el paquete ZIP' });
        }
      });
      zipStreamResult.stream.pipe(res);
    })
  );

  app.get('/api/cinestudio/schema-v2.json', (_req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="cinestudio_pro_v2_schema.json"');
    res.json(CINESTUDIO_V2_JSON_SCHEMA);
  });

  app.get(
    '/api/cinestudio/projects/:id/report',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const project = await getCineStudioProject(id);
      if (!project) {
        res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
        return;
      }
      const report =
        project.errorReport ||
        buildScriptValidationReport({
          movie: project.title,
          schemaVersion: project.schemaVersion || '2.0',
          sourceDurationSec: project.analysis?.sourceDurationSec || 5400,
          scenes: project.scenes,
        });
      res.setHeader('Cache-Control', 'no-store');
      if (req.query.download === '1') {
        const safeBase = project.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'proyecto';
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="CineStudio_ErrorReport_${safeBase}.json"`
        );
      }
      res.json(report);
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/reimport-json',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const rawJson = String(req.body?.externalScriptJson || req.body?.json || '').trim();
      if (!rawJson) {
        res.status(400).json({ ok: false, error: 'El JSON corregido está vacío' });
        return;
      }
      try {
        const updated = await reimportCorrectedScriptJson(id, rawJson);
        if (!updated) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.json({ ok: true, success: true, project: updated });
      } catch (err) {
        res.status(422).json({
          ok: false,
          success: false,
          error: (err as Error)?.message || 'No se pudo validar el JSON corregido',
        });
      }
    })
  );

  app.get(
    '/api/cinestudio/projects/:id/reference-pack',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const intervalSec = Number(req.query.intervalSec || 5);
      req.setTimeout(90_000);
      res.setTimeout(90_000);
      try {
        const pack = await buildCineStudioReferencePack(id, intervalSec);
        if (!pack) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${pack.fileName}"`);
        res.setHeader('Cache-Control', 'no-store');
        res.send(pack.buffer);
      } catch (err) {
        res.status(502).json({
          ok: false,
          error: (err as Error)?.message || 'No se pudo generar el paquete de referencia',
        });
      }
    })
  );
}
