import { registerColabTransfer } from './colabTransfer.ts';
import { rememberProbe } from '../services/cineStudioV4/sourceSelection.ts';
import { ownerKey } from '../services/cineStudioV4/queue.ts';
import {registerV4} from './cineStudioV4Routes.ts';
import { amdChat, hasAmdTokenLab, type AmdMessage } from '../services/amdTokenLab.ts';
import { buildTokenLabReviewState, reviewTokenLabScript } from '../services/cineStudioTokenLabReview.ts';
import { requireLocalAuth, type AuthenticatedRequest } from './authRoutes.ts';
import { isOwnerFullAccessEmail } from '../../src/shared/adminAccess.ts';
import { CineStudioTokenLabJobs } from '../services/cineStudioTokenLabJobs.ts';
import { TOKEN_LAB_PROMPT_LIMIT } from '../services/cineStudioTokenLab.ts';
import {studioAttempts} from '../services/cineStudioFallbackAi.ts';
import { AMD_TOKENLAB_SCRIPT_MODELS, isAmdTokenLabScriptModel } from '../../shared/amdTokenLabModels.ts';
import { DEFAULT_CINESTUDIO_CONTENT_PLAN } from '../../shared/cineStudioViralStudio.ts';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { ROOT_DIR } from '../config/env.ts';
import { createSlidingWindowRateLimiter, asyncHandler } from '../middleware/errorHandler.ts';
import { logger } from '../utils/logger.ts';
import {
  CINE_STUDIO_VOICES,
  normalizeDubbingVariant,
  type CineStudioAiAssistAction,
  type CineStudioDubbingVariant,
  type CineStudioExportProfile,
  type CineStudioReframeMode,
} from '../../shared/cineStudioTypes.ts';
import { getCineStudioAiCapabilitiesManifest } from '../services/cineStudioDeterministicHelpers.ts';
import {
  CINE_STUDIO_HOOK_SOUNDS,
  getHookSoundAudioUrl,
  isActiveHookSoundId,
} from '../../shared/cineStudioHookSounds.ts';
import {
  ensureAllHookSoundAssets,
  ensureHookSoundWavFile,
} from '../services/cineStudioHookSfxService.ts';
import { synthesizeEdgeNeuralMp3 } from '../services/neuralEdgeTts.ts';
import {
  adaptProjectVoiceToAccent,
  analyzeAndCreateCineStudioProject,
  autoCalibrateProjectSrt,
  buildCineStudioReferencePack,
  buildProjectRepairPrompt,
  cancelProjectReferencePackV3,
  createCineStudioProjectZipStream,
  cancelCineStudioRender,
  CineStudioRenderBlockedError,
  deleteCineStudioProject,
  exportProjectPartCoverPng,
  generateProjectReferencePackV3,
  generateProjectSelectivePreviews,
  generateScenePreviewClip,
  generateTwoPointSyncCheckClips,
  getCineStudioProject,
  getCineStudioProjectDir,
  getProjectReferencePackStatus,
  isAllowedCineStudioFileKey,
  isValidCineStudioProjectId,
  listCineStudioProjectSources,
  listCineStudioProjects,
  normalizeProjectFraming,
  patchCineStudioProject,
  previewProjectSrtOffset,
  probeLightweightMovieMetaFromCatalogInput,
  regenerateSceneSpeech,
  regenerateProjectSubtitles,
  updateProjectSceneWords,
  reimportCorrectedScriptJson,
  renderProjectPartHookB,
  renderProjectViralClips,
  resolveSafeProjectFilePath,
  resolveSafeProjectRefPackFile,
  resolveSafeSelectivePreviewPath,
  runCineStudioAiAssistAction,
  runCineStudioCopilot,
  startCineStudioAnalyzeJob,
  startCineStudioProjectRender,
  startProjectReferencePackV3Job,
  subscribeCineStudioProject,
  switchCineStudioProjectSource,
  updateProjectSceneSelectiveVerification,
} from '../services/cineStudioProjectService.ts';
import { hasCineStudioZipOutputs } from '../services/cineStudioEngine.ts';
import {
  downloadAllowlistedWhisperModel,
  getTranscriberStatus,
  WHISPER_MODELS_ALLOWLIST,
  WhisperDiskSpaceError,
  WhisperDownloadConflictError,
} from '../services/cineStudioWhisperService.ts';
import { getWhisperQueueSnapshot } from '../services/whisperHttpService.ts';
import {
  buildLightweightScriptPackMarkdownAsync,
  buildLightweightScriptPackZip,
} from '../services/cineStudioLightweightService.ts';
import {
  CINESTUDIO_V2_JSON_SCHEMA,
  buildScriptValidationReport,
} from '../../shared/cineStudioV2.ts';
import {
  buildCineStudioV3MinimalExample,
  normalizeRefPackProfile,
  type CineStudioV3RefPackProfile,
} from '../../shared/cineStudioV3.ts';
import {
  analyzeLocalMediaBeats,
  detectOpenSourceRenderCapabilities,
} from '../services/audioBeatAnalyzerService.ts';
import {
  snapScenesToBeatGrid,
  type AudioBeatAnalysisResult,
} from '../../shared/beatSyncEngine.ts';
import { registerScreenplayRoutes } from './screenplayRoutes.ts';
import { registerViralStudioRoutes } from './viralStudioRoutes.ts';
import type {
  CineStudioEndingMode,
  CineStudioSubtitlePreset,
} from '../../shared/cineStudioTypes.ts';
import type {
  ViralEditingProfileId,
  ViralTrendRegion,
} from '../../shared/cineStudioViralStudio.ts';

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
  if (low.endsWith('.png')) return 'image/png';
  if (low.endsWith('.zip')) return 'application/zip';
  if (low.endsWith('.md')) return 'text/markdown; charset=utf-8';
  if (low.endsWith('.srt')) return 'application/x-subrip; charset=utf-8';
  if (low.endsWith('.ass') || low.endsWith('.txt')) return 'text/plain; charset=utf-8';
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

const tokenLabLimiter = createSlidingWindowRateLimiter({
  maxRequests: 4, windowMs: 60_000, keyPrefix: 'cinestudio-tokenlab',
});
const tokenLabJobs = new CineStudioTokenLabJobs();
const tokenLabPath = '/api/cinestudio/ai/tokenlab-script';

function tokenLabOwner(req: AuthenticatedRequest, res: express.Response): string | null {
  res.setHeader('Cache-Control', 'no-store');
  const owner = req.authUser?.email?.trim().toLowerCase();
  if (!owner || !isOwnerFullAccessEmail(owner)) {
    res.status(403).json({ ok: false, error: 'Esta función está reservada a las cuentas propietarias.' });
    return null;
  }
  return owner;
}

export function registerCineStudioRoutes(app: express.Application): void {
  registerV4(app);
  registerColabTransfer(app);
  registerScreenplayRoutes(app);

  app.get(tokenLabPath+'/models',requireLocalAuth,(req:AuthenticatedRequest,res)=>{
    if(!tokenLabOwner(req,res))return;
    const available=studioAttempts();
    const providers=new Map(available.filter(a=>a.provider!=='amd').map(a=>[a.provider,a.model]));
    res.json({models:[
      ...Array.from(providers,([provider,model])=>({id:'provider/'+provider,label:provider+' · '+model})),
      ...(available.some(a=>a.provider==='amd')?AMD_TOKENLAB_SCRIPT_MODELS.map(id=>({id,label:'AMD · '+id})):[])
    ]});
  });

  app.post(tokenLabPath, requireLocalAuth, tokenLabLimiter, (req: AuthenticatedRequest, res) => {
    const owner = tokenLabOwner(req, res);
    if (!owner) return;
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const id = typeof req.body?.id === 'string' ? req.body.id : '';
    const requestedModel = req.body?.model;
    if (!prompt || prompt.length > TOKEN_LAB_PROMPT_LIMIT || !/^[a-f0-9-]{36}$/i.test(id)) {
      res.status(400).json({ ok: false, error: 'La solicitud del guion es inválida o el contexto supera 14.000 caracteres.' });
      return;
    }
    if (requestedModel != null && requestedModel !== '' && requestedModel !== 'auto' && !isAmdTokenLabScriptModel(requestedModel) &&
      !studioAttempts().some(a=>a.provider!=='amd' && requestedModel==='provider/'+a.provider)) {
      res.status(400).json({ ok: false, error: 'El proveedor no está configurado o no se admite en modo gratuito.' });
      return;
    }
    const job = tokenLabJobs.start(owner, id, prompt, {
      model: typeof requestedModel === 'string' ? requestedModel : undefined,
      force: req.body?.force === true,
    });
    if (!job) {
      res.status(429).json({ ok: false, error: 'CineStudio está ocupado. Espera un momento y vuelve a intentarlo.' });
      return;
    }
    res.status(202).json({ ok: true, id, ...job });
  });

  app.post('/api/cinestudio/ai/tokenlab-review', requireLocalAuth, tokenLabLimiter,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      if (!tokenLabOwner(req, res)) return;
      const script = typeof req.body?.script === 'string' ? req.body.script : '';
      let state: ReturnType<typeof buildTokenLabReviewState>;
      try {
        state = buildTokenLabReviewState(script);
      } catch {
        res.status(400).json({ ok: false, error: 'Importa o genera primero un guion válido.' });
        return;
      }
      const disconnect = new AbortController();
      const cancel = () => disconnect.abort();
      res.once('close', cancel);
      const timeout = AbortSignal.timeout(16_000);
      try {
        const review = await reviewTokenLabScript(state, AbortSignal.any([disconnect.signal, timeout]));
        res.json({ ok: true, review });
      } catch (error) {
        if (disconnect.signal.aborted) return;
        res.status(timeout.aborted ? 504 : 502).json({
          ok: false,
          error: timeout.aborted ? 'AMD tardó demasiado en revisar el guion.'
            : error instanceof Error && !(error instanceof TypeError) ? error.message
            : 'No se pudo contactar con AMD para revisar el guion.',
        });
      } finally {
        res.off('close', cancel);
      }
    })
  );

  app.post('/api/cinestudio/ai/tokenlab-frames', requireLocalAuth, tokenLabLimiter,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      if (!tokenLabOwner(req, res)) return;
      const id = typeof req.body?.projectId === 'string' ? req.body.projectId : '';
      const project = isValidCineStudioProjectId(id) ? await getCineStudioProject(id) : null;
      if (!project) return res.status(404).json({ ok: false, error: 'Proyecto no encontrado.' });
      const frames = project.scenes.flatMap((scene, index) => {
        const image = scene.thumbnailDataUrl;
        if (!image || image.length > 300_000 || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) return [];
        return [{ image, number: index + 1, title: scene.actTitle.slice(0, 100), caption: scene.subtitleText?.slice(0, 160) }];
      }).slice(0, 4);
      if (!frames.length) return res.status(422).json({ ok: false, error: 'Este proyecto aún no tiene fotogramas de las tomas seleccionadas.' });
      const content: Exclude<AmdMessage['content'], string> = [
        { type: 'text', text: JSON.stringify({ aspectRatio: project.aspectRatio, parts: project.partMeta?.map(part => part.targetDurationSec) }) },
      ];
      for (const frame of frames) {
        content.push({ type: 'text', text: JSON.stringify({ toma: frame.number, titulo: frame.title, subtitulo: frame.caption }) },
          { type: 'image_url', image_url: { url: frame.image } });
      }
      const messages: AmdMessage[] = [
        { role: 'system', content: 'Revisa estos fotogramas autorizados del montaje. Identifica recortes de sujetos, barras, encuadres confusos y legibilidad para el formato solicitado. Numera las tomas que requieren cambios. No deduzcas movimiento ni hechos ausentes. Responde en español en cinco líneas como máximo.' },
        { role: 'user', content },
      ];
      const disconnect = new AbortController();
      const cancel = () => disconnect.abort();
      res.once('close', cancel);
      try {
        let reviewText = '';
        let modelUsed = '';
        if (hasAmdTokenLab()) {
          try {
            const result = await amdChat({
              task: 'vision', timeoutMs: 20_000, maxTokens: 700, signal: disconnect.signal,
              messages,
            });
            reviewText = result.text;
            modelUsed = result.model;
          } catch {
            // fall through to NVIDIA NIM / OVHcloud Vision
          }
        }
        if (!reviewText && !disconnect.signal.aborted) {
          const nvidiaKey = process.env.NVIDIA_NIM_API_KEY?.trim();
          const nvidiaModel = process.env.NVIDIA_NIM_MODEL?.trim() || 'nvidia/nemotron-3.5-super-vl-120b-a12b';
          const visionTargets: Array<{ url: string; model: string; headers: Record<string, string>; extra?: Record<string, unknown> }> = [];
          if (nvidiaKey) {
            visionTargets.push({
              url: 'https://integrate.api.nvidia.com/v1/chat/completions',
              model: nvidiaModel,
              headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + nvidiaKey },
              extra: /nemotron/i.test(nvidiaModel) ? { chat_template_kwargs: { enable_thinking: false } } : undefined,
            });
          }
          if (!/^(0|false|no|off)$/i.test(process.env.OVHCLOUD_ANON_ENABLED?.trim() || '')) {
            visionTargets.push({
              url: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions',
              model: 'qwen3-vl-30b-a3b',
              headers: { 'Content-Type': 'application/json' },
            });
          }
          for (const target of visionTargets) {
            if (disconnect.signal.aborted) break;
            try {
              const timeout = AbortSignal.timeout(22_000);
              const resp = await fetch(target.url, {
                method: 'POST',
                redirect: 'error',
                headers: target.headers,
                body: JSON.stringify({
                  model: target.model,
                  temperature: 0.2,
                  max_tokens: 700,
                  stream: false,
                  messages,
                  ...(target.extra || {}),
                }),
                signal: AbortSignal.any([disconnect.signal, timeout]),
              });
              if (!resp.ok) {
                await resp.body?.cancel().catch(() => {});
                continue;
              }
              const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
              const text = data.choices?.[0]?.message?.content?.trim() || '';
              if (text) {
                reviewText = text;
                modelUsed = target.model;
                break;
              }
            } catch {
              // try next vision provider
            }
          }
        }
        if (!reviewText) {
          if (!disconnect.signal.aborted) {
            res.status(502).json({ ok: false, error: 'No se pudieron revisar los fotogramas con IA visual en este momento.' });
          }
          return;
        }
        res.json({ ok: true, review: reviewText, model: modelUsed, frames: frames.length });
      } catch {
        if (!disconnect.signal.aborted) res.status(502).json({ ok: false, error: 'No se pudieron revisar los fotogramas con IA visual en este momento.' });
      } finally { res.off('close', cancel); }
    })
  );

  app.get(tokenLabPath + '/:id', requireLocalAuth, (req: AuthenticatedRequest, res) => {
    const owner = tokenLabOwner(req, res);
    if (!owner) return;
    const job = tokenLabJobs.get(owner, String(req.params.id));
    if (!job) {
      res.status(404).json({ ok: false, error: 'La tarea ya no está disponible. Inicia una nueva generación.' });
      return;
    }
    res.json({ ok: true, ...job });
  });

  app.delete(tokenLabPath + '/:id', requireLocalAuth, (req: AuthenticatedRequest, res) => {
    const owner = tokenLabOwner(req, res);
    if (!owner) return;
    tokenLabJobs.cancel(owner, String(req.params.id));
    res.status(204).end();
  });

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
      try {
        const updated = await patchCineStudioProject(id, req.body || {});
        if (!updated) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.json({ ok: true, success: true, project: updated });
      } catch (err) {
        const msg = (err as Error)?.message || 'No se pudo actualizar el proyecto';
        res.status(/renderiz/i.test(msg) ? 409 : 400).json({ ok: false, error: msg });
      }
    })
  );

  app.get(
    '/api/cinestudio/projects/:id/sources',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID de proyecto inválido' });
        return;
      }
      const preferLang =
        typeof req.query.preferLang === 'string' && req.query.preferLang.trim()
          ? req.query.preferLang.trim().toUpperCase()
          : undefined;
      const forceRefresh = req.query.refresh === '1';
      const result = await listCineStudioProjectSources(id, { preferLang, forceRefresh });
      if (!result) {
        res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, success: true, ...result });
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/source',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID de proyecto inválido' });
        return;
      }
      try {
        const result = await switchCineStudioProjectSource(id, {
          preferLang: typeof req.body?.preferLang === 'string' ? req.body.preferLang : undefined,
          directUrl: typeof req.body?.directUrl === 'string' ? req.body.directUrl : undefined,
          sourceLabel: typeof req.body?.sourceLabel === 'string' ? req.body.sourceLabel : undefined,
          sourceProvider:
            typeof req.body?.sourceProvider === 'string' ? req.body.sourceProvider : undefined,
          singleLanguageOnly: Boolean(req.body?.singleLanguageOnly),
        });
        if (!result) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, success: true, ...result });
      } catch (err) {
        const msg = (err as Error)?.message || 'No se pudo cambiar la fuente de vídeo';
        res.status(/renderiz/i.test(msg) ? 409 : 422).json({ ok: false, success: false, error: msg });
      }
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

  const MAX_VOICE_PREVIEW_CACHE_ENTRIES = 64;
  const voicePreviewCache = new Map<string, { buf: Buffer; expiresAt: number }>();

  const putVoicePreviewCache = (key: string, buf: Buffer) => {
    const now = Date.now();
    if (voicePreviewCache.has(key)) {
      voicePreviewCache.delete(key);
    }
    voicePreviewCache.set(key, {
      buf,
      expiresAt: now + 30 * 60 * 1000,
    });
    if (voicePreviewCache.size > MAX_VOICE_PREVIEW_CACHE_ENTRIES) {
      for (const [k, v] of voicePreviewCache.entries()) {
        if (v.expiresAt <= now) voicePreviewCache.delete(k);
      }
      while (voicePreviewCache.size > MAX_VOICE_PREVIEW_CACHE_ENTRIES) {
        const oldestKey = voicePreviewCache.keys().next().value;
        if (!oldestKey) break;
        voicePreviewCache.delete(oldestKey);
      }
    }
  };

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
        voicePreviewCache.delete(cacheKey);
        voicePreviewCache.set(cacheKey, cached);
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(cached.buf);
        return;
      }
      if (cached) {
        voicePreviewCache.delete(cacheKey);
      }

      try {
        const synth = await synthesizeEdgeNeuralMp3({
          text: sampleText,
          voiceId: allowedVoice.id,
          rateStr: '+4%',
          timeoutMs: 9_000,
        });
        putVoicePreviewCache(cacheKey, synth.audioBuffer);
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
      const candidateFileKeys: string[] = ['master.mp4', 'part-1.mp4'];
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
        res.status(400).json({
          ok: false,
          success: false,
          code: 'NO_RENDERED_AUDIO_FOR_BEAT_SYNC',
          error:
            'Beat-sync requiere al menos un MP4 renderizado o pistas de audio reales en el proyecto. Renderiza primero una parte antes de sincronizar cortes al ritmo.',
        });
        return;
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
      const rawPartNum = req.body?.partNumber;
      const partNumber =
        typeof rawPartNum === 'number' && Number.isFinite(rawPartNum) && rawPartNum >= 1 && rawPartNum <= 20
          ? Math.round(rawPartNum)
          : undefined;
      const rawScope = req.body?.renderScope;
      const renderScope: 'parts' | 'viral_clips' | 'all' | undefined =
        rawScope === 'parts' || rawScope === 'viral_clips' || rawScope === 'all'
          ? rawScope
          : undefined;
      const ignoreBlockingErrors = req.body?.ignoreBlockingErrors === true;
      try {
        const project = await startCineStudioProjectRender(id, {
          partNumber,
          renderScope,
          ignoreBlockingErrors,
        });
        if (!project) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.status(202).json({ ok: true, success: true, project });
      } catch (err) {
        if (err instanceof CineStudioRenderBlockedError) {
          res.status(err.statusCode).json({
            ok: false,
            success: false,
            code: err.code,
            error: err.message,
            blockingIssues: err.blockingIssues,
            canOverride: err.canOverride,
          });
          return;
        }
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

      let lastSentStatus = initial.status;
      const computeOutputsSig = (p: typeof initial) =>
        `${p.outputs?.parts?.length || 0}:${p.outputs?.viralClips?.length || 0}:${p.outputs?.masterUrl || ''}:${p.outputs?.verticalMasterUrl || ''}:${p.scenes.length}`;
      let lastOutputsSig = computeOutputsSig(initial);

      const sendFullEvent = (proj: typeof initial) => {
        try {
          lastSentStatus = proj.status;
          lastOutputsSig = computeOutputsSig(proj);
          res.write(`event: project\ndata: ${JSON.stringify(proj)}\n\n`);
        } catch {
          // ignore write after close
        }
      };

      const sendUpdateEvent = (proj: typeof initial) => {
        const nextSig = computeOutputsSig(proj);
        const isIntermediateTick =
          proj.status === 'rendering' &&
          lastSentStatus === 'rendering' &&
          nextSig === lastOutputsSig;
        if (isIntermediateTick) {
          try {
            const deltaPayload = {
              delta: true,
              id: proj.id,
              status: proj.status,
              progressPct: proj.progressPct,
              statusMessage: proj.statusMessage,
              partRenderProgress: proj.partRenderProgress,
              viralClipRenderProgress: proj.viralClipRenderProgress,
              updatedAt: proj.updatedAt,
            };
            res.write(`event: project\ndata: ${JSON.stringify(deltaPayload)}\n\n`);
          } catch {
            // ignore write after close
          }
          return;
        }
        sendFullEvent(proj);
      };

      sendFullEvent(initial);
      const unsub = subscribeCineStudioProject(id, sendUpdateEvent);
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
          if (part?.fileName) {
            downloadName = part.fileName;
          } else {
            const hookBPart = project.outputs.parts.find((p) => `${p.partKey}-hookb.mp4` === fileKey);
            if (hookBPart?.hookBFileName) {
              downloadName = hookBPart.hookBFileName;
            } else {
              const coverPart = project.outputs.parts.find(
                (p) => `cover-part-${p.partIndex + 1}.png` === fileKey
              );
              if (coverPart?.coverPngFileName) {
                downloadName = coverPart.coverPngFileName;
              } else {
                const vcOut = project.outputs.viralClips?.find(
                  (vc) => (vc.fileKey || `viral-clip-${vc.rank}.mp4`) === fileKey
                );
                if (vcOut?.fileName) {
                  downloadName = vcOut.fileName;
                }
              }
            }
          }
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

      // Fast lightweight HEAD check: verify real rendered outputs exist on disk without allocating zip
      if (req.method === 'HEAD') {
        const projectDir = getCineStudioProjectDir(project.id);
        if (!hasCineStudioZipOutputs(project, projectDir)) {
          res.status(404).end();
          return;
        }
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
      const onClientClose = () => {
        if (!res.writableEnded) {
          const s = zipStreamResult.stream as NodeJS.ReadableStream & { destroy?: () => void };
          if (typeof s.destroy === 'function') {
            s.destroy();
          }
        }
      };
      req.on('close', onClientClose);
      res.on('finish', () => {
        req.off('close', onClientClose);
      });
      zipStreamResult.stream.on('error', (err) => {
        req.off('close', onClientClose);
        logger.warn({ err: (err as Error)?.message }, 'cinestudio_zip_stream_error');
        if (!res.headersSent) {
          res.status(500).json({ ok: false, error: 'Error generando el paquete ZIP' });
        } else if (!res.writableEnded) {
          res.end();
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
    '/api/cinestudio/schema-v3.json',
    asyncHandler(async (req, res) => {
      const schemaPath = path.resolve(ROOT_DIR, 'schema', 'cinestudio-v3.schema.json');
      if (!fs.existsSync(schemaPath)) {
        res.status(404).json({ ok: false, error: 'Esquema V3 no encontrado' });
        return;
      }
      const raw = await fs.promises.readFile(schemaPath, 'utf8');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (req.query.download === '1') {
        res.setHeader('Content-Disposition', 'attachment; filename="JSON_V3_SCHEMA.json"');
      }
      res.send(raw);
    })
  );

  app.get('/api/cinestudio/example-v3.json', (req, res) => {
    const title = typeof req.query.title === 'string' ? req.query.title.slice(0, 80) : undefined;
    const year = typeof req.query.year === 'string' ? req.query.year.slice(0, 8) : undefined;
    const lang = req.query.lang === 'EN' ? 'EN' : 'ES';
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', 'attachment; filename="example_v3.json"');
    }
    res.json(buildCineStudioV3MinimalExample({ title, year, lang }));
  });

  app.post(
    '/api/cinestudio/srt-offset-preview',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const srtText = typeof req.body?.srtText === 'string' ? req.body.srtText : '';
      if (!srtText.trim()) {
        res.status(400).json({ ok: false, error: 'Contenido SRT vacío' });
        return;
      }
      if (srtText.length > 2 * 1024 * 1024) {
        res.status(413).json({ ok: false, error: 'El archivo SRT excede el límite de 2 MB' });
        return;
      }
      const offsetMs = Number.isFinite(Number(req.body?.offsetMs))
        ? Math.max(-600_000, Math.min(600_000, Math.round(Number(req.body.offsetMs))))
        : 0;
      const driftRatio = Number.isFinite(Number(req.body?.driftRatio))
        ? Math.max(0.95, Math.min(1.05, Number(req.body.driftRatio)))
        : 1.0;
      const videoDurationMs =
        Number.isFinite(Number(req.body?.videoDurationMs)) && Number(req.body.videoDurationMs) > 0
          ? Number(req.body.videoDurationMs)
          : undefined;
      const preview = previewProjectSrtOffset({
        srtText,
        offsetMs,
        driftRatio,
        videoDurationMs,
      });
      res.json({ ok: true, success: true, preview });
    })
  );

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
          schemaVersion: project.schemaVersion || '3.0',
          sourceDurationSec: project.analysis?.sourceDurationSec || 5400,
          scenes: project.scenes,
        });
      res.setHeader('Cache-Control', 'no-store');
      if (req.query.download === '1') {
        const safeBase = project.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'proyecto';
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="CineStudio_QA_Report_${safeBase}.json"`
        );
      }
      res.json(report);
    })
  );

  app.get(
    '/api/cinestudio/projects/:id/repair-prompt',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const built = await buildProjectRepairPrompt(id);
      if (!built) {
        res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      if (req.query.download === '1') {
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="PROMPT_REPARACION_${id.slice(0, 20)}.md"`
        );
        res.send(built.prompt);
        return;
      }
      res.json({ ok: true, success: true, prompt: built.prompt, report: built.report });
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
      if (rawJson.length > 2 * 1024 * 1024) {
        res.status(413).json({ ok: false, error: 'El JSON excede el límite de 2 MB' });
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

  app.post(
    '/api/cinestudio/projects/:id/reference-pack',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const profile: CineStudioV3RefPackProfile = normalizeRefPackProfile(req.body?.profile);
      const budgetMb =
        Number.isFinite(Number(req.body?.budgetMb)) && Number(req.body.budgetMb) > 0
          ? Math.max(1, Math.min(200, Number(req.body.budgetMb)))
          : undefined;
      const srtText =
        typeof req.body?.srtText === 'string' && req.body.srtText.length <= 2 * 1024 * 1024
          ? req.body.srtText
          : undefined;
      const srtOffsetMs = Number.isFinite(Number(req.body?.srtOffsetMs))
        ? Math.max(-600_000, Math.min(600_000, Math.round(Number(req.body.srtOffsetMs))))
        : undefined;
      const srtDriftRatio = Number.isFinite(Number(req.body?.srtDriftRatio))
        ? Math.max(0.95, Math.min(1.05, Number(req.body.srtDriftRatio)))
        : undefined;
      const rangeStartSec =
        Number.isFinite(Number(req.body?.rangeStartSec)) && Number(req.body.rangeStartSec) >= 0
          ? Number(req.body.rangeStartSec)
          : undefined;
      const rangeEndSec =
        Number.isFinite(Number(req.body?.rangeEndSec)) && Number(req.body.rangeEndSec) > 0
          ? Number(req.body.rangeEndSec)
          : undefined;
      const refineStartSec =
        Number.isFinite(Number(req.body?.refineStartSec)) && Number(req.body.refineStartSec) >= 0
          ? Number(req.body.refineStartSec)
          : undefined;
      const refineEndSec =
        Number.isFinite(Number(req.body?.refineEndSec)) && Number(req.body.refineEndSec) > 0
          ? Number(req.body.refineEndSec)
          : undefined;
      const refineStepSec =
        Number.isFinite(Number(req.body?.refineStepSec)) && Number(req.body.refineStepSec) > 0
          ? Math.max(0.5, Math.min(1.0, Number(req.body.refineStepSec)))
          : undefined;

      const resumeFromCheckpoint = req.body?.resumeFromCheckpoint !== false;
      const alternateSourceUrl =
        typeof req.body?.alternateSourceUrl === 'string' && req.body.alternateSourceUrl.trim()
          ? req.body.alternateSourceUrl.trim().slice(0, 2000)
          : undefined;

      const runAsync = req.body?.async === true;
      if (runAsync) {
        const started = await startProjectReferencePackV3Job(id, {
          profile,
          budgetMb,
          srtText,
          srtOffsetMs,
          srtDriftRatio,
          rangeStartSec,
          rangeEndSec,
          refineStartSec,
          refineEndSec,
          refineStepSec,
          resumeFromCheckpoint,
          alternateSourceUrl,
        });
        if (!started) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.status(202).json({
          ok: true,
          success: true,
          accepted: true,
          status: 'generating',
        });
        return;
      }

      req.setTimeout(300_000);
      res.setTimeout(300_000);
      try {
        const result = await generateProjectReferencePackV3(id, {
          profile,
          budgetMb,
          srtText,
          srtOffsetMs,
          srtDriftRatio,
          rangeStartSec,
          rangeEndSec,
          refineStartSec,
          refineEndSec,
          refineStepSec,
          resumeFromCheckpoint,
          alternateSourceUrl,
        });
        if (!result) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        const encodedId = encodeURIComponent(id);
        const fileUrl = (f: string) =>
          `/api/cinestudio/projects/${encodedId}/reference-pack/file?file=${encodeURIComponent(f)}&download=1`;
        if (!result.qualityGate.passed) {
          res.status(409).json({
            ok: false,
            success: false,
            status: result.qualityGate.status,
            qualityGatePassed: false,
            qualityGateReasons: result.qualityGate.reasons,
            error: `Paquete visual bloqueado por Quality Gate: ${result.qualityGate.reasons[0] || 'cobertura insuficiente'}.`,
            diagnosticZipUrl: result.diagnosticZipPath
              ? fileUrl(path.basename(result.diagnosticZipPath))
              : undefined,
            manifest: result.manifest,
          });
          return;
        }
        res.json({
          ok: true,
          success: true,
          qualityGatePassed: true,
          manifest: result.manifest,
          primaryZipUrl: fileUrl(path.basename(result.primaryZipPath)),
          volumes: result.manifest.splitVolumes.map((v) => ({
            ...v,
            downloadUrl: fileUrl(v.fileName),
          })),
          individualFiles: result.manifest.files.map((f) => ({
            file: f,
            downloadUrl: fileUrl(f),
          })),
        });
      } catch (err) {
        const msg = (err as Error)?.message || 'No se pudo generar el paquete visual V3';
        const statusCode = /cancelad/i.test(msg) ? 499 : /inválid|rango|SSRF/i.test(msg) ? 400 : 502;
        res.status(statusCode).json({ ok: false, error: msg });
      }
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/reference-pack/cancel',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const cancelled = cancelProjectReferencePackV3(id);
      res.json({ ok: true, success: true, cancelled });
    })
  );

  app.get(
    '/api/cinestudio/projects/:id/reference-pack/status',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      const status = getProjectReferencePackStatus(id);
      res.json({ ok: true, success: true, ...status });
    })
  );

  app.get(
    '/api/cinestudio/projects/:id/reference-pack/file',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const relFile = String(req.query.file || '').trim();
      if (!isValidCineStudioProjectId(id) || !relFile || relFile.length > 200) {
        res.status(400).json({ ok: false, error: 'Parámetros de archivo inválidos' });
        return;
      }
      const safePath = resolveSafeProjectRefPackFile(id, relFile);
      if (!safePath) {
        res.status(403).json({ ok: false, error: 'Ruta de archivo denegada o inexistente' });
        return;
      }
      const baseName = path.basename(safePath);
      streamCineStudioFileWithRanges(safePath, baseName, baseName, req, res);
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
      req.setTimeout(120_000);
      res.setTimeout(120_000);

      // Prefer already-generated V3 primary ZIP if requested without legacy intervalSec override
      const wantLegacy = req.query.legacy === '1';
      const allowDiagnostic = req.query.diagnostic === '1';
      if (!wantLegacy) {
        const project = await getCineStudioProject(id);
        if (!project) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        if (project.referencePackInfo?.qualityGatePassed === false) {
          if (allowDiagnostic && project.referencePackInfo.diagnosticZipFileName) {
            const diagZip = resolveSafeProjectRefPackFile(id, project.referencePackInfo.diagnosticZipFileName);
            if (diagZip) {
              streamCineStudioFileWithRanges(diagZip, path.basename(diagZip), path.basename(diagZip), req, res);
              return;
            }
          }
          res.status(409).json({
            ok: false,
            error: `Descarga bloqueada: el paquete no superó el Quality Gate (${project.referencePackInfo.qualityGateReasons?.[0] || 'cobertura insuficiente'}). Reanuda la generación o descarga el diagnóstico explícito.`,
            qualityGateReasons: project.referencePackInfo.qualityGateReasons || [],
          });
          return;
        }
        const primaryVol = project.referencePackInfo?.splitVolumes?.[0]?.fileName;
        const existingZip = primaryVol ? resolveSafeProjectRefPackFile(id, primaryVol) : null;
        if (existingZip) {
          streamCineStudioFileWithRanges(existingZip, path.basename(existingZip), path.basename(existingZip), req, res);
          return;
        }
        try {
          const profile: CineStudioV3RefPackProfile = normalizeRefPackProfile(req.query.profile);
          const generated = await generateProjectReferencePackV3(id, { profile });
          if (!generated || !fs.existsSync(generated.primaryZipPath)) {
            res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
            return;
          }
          if (!generated.qualityGate.passed && !allowDiagnostic) {
            res.status(409).json({
              ok: false,
              error: `Paquete bloqueado por Quality Gate: ${generated.qualityGate.reasons[0] || 'cobertura insuficiente'}.`,
              qualityGateReasons: generated.qualityGate.reasons,
            });
            return;
          }
          const zipName = path.basename(generated.primaryZipPath);
          streamCineStudioFileWithRanges(generated.primaryZipPath, zipName, zipName, req, res);
          return;
        } catch (err) {
          res.status(502).json({
            ok: false,
            error: (err as Error)?.message || 'No se pudo generar el paquete de referencia V3',
          });
          return;
        }
      }

      const intervalSec = Number(req.query.intervalSec || 5);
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

  app.post(
    '/api/cinestudio/lightweight-probe',
    cineStudioWriteLimiter,
    (req, res, next) => req.headers['x-cinestudio-version'] === '4' ? requireLocalAuth(req, res, next) : next(),
    asyncHandler(async (req, res) => {
      const title = String(req.body?.title || '').trim();
      if (!title) {
        res.status(400).json({ ok: false, error: 'El título de la película es obligatorio' });
        return;
      }
      const preferLangRaw = String(req.body?.preferLang || 'ES').toUpperCase();
      const preferLang: 'ES' | 'LAT' | 'VOSE' | 'EN' =
        preferLangRaw === 'EN'
          ? 'EN'
          : preferLangRaw === 'LAT'
            ? 'LAT'
            : preferLangRaw === 'VOSE'
              ? 'VOSE'
              : 'ES';
      const v4 = req.headers['x-cinestudio-version'] === '4';
      const owner = v4 ? tokenLabOwner(req as AuthenticatedRequest, res) : null;
      if (v4 && !owner) return;
      const probeInput: Parameters<typeof probeLightweightMovieMetaFromCatalogInput>[0] = {
        strictLanguage: v4,
        title,
        origTitle: typeof req.body?.origTitle === 'string' ? req.body.origTitle : undefined,
        year: typeof req.body?.year === 'string' || typeof req.body?.year === 'number'
          ? String(req.body.year)
          : undefined,
        tmdbId: typeof req.body?.tmdbId === 'string' || typeof req.body?.tmdbId === 'number'
          ? String(req.body.tmdbId)
          : undefined,
        catalogId: typeof req.body?.catalogId === 'string' ? req.body.catalogId : undefined,
        imdbId: typeof req.body?.imdbId === 'string' ? req.body.imdbId : undefined,
        releaseDate: typeof req.body?.releaseDate === 'string' ? req.body.releaseDate : undefined,
        providerId: typeof req.body?.providerId === 'string' ? req.body.providerId : undefined,
        xtreamProviderId:
          typeof req.body?.xtreamProviderId === 'string' ? req.body.xtreamProviderId : undefined,
        platform: typeof req.body?.platform === 'string' ? req.body.platform : undefined,
        mediaType: req.body?.mediaType === 'tv' ? 'tv' : 'movie',
        season: typeof req.body?.season === 'number' ? req.body.season : undefined,
        episode: typeof req.body?.episode === 'number' ? req.body.episode : undefined,
        preferLang,
        movidyUrl: typeof req.body?.movidyUrl === 'string' ? req.body.movidyUrl : undefined,
        gnulaUrl: typeof req.body?.gnulaUrl === 'string' ? req.body.gnulaUrl : undefined,
        vestUrl: typeof req.body?.vestUrl === 'string' ? req.body.vestUrl : undefined,
        directUrl: typeof req.body?.directUrl === 'string' ? req.body.directUrl : undefined,
        fallbackDurationMs:
          typeof req.body?.fallbackDurationMs === 'number' ? req.body.fallbackDurationMs : undefined,
      };
      const metadata = await probeLightweightMovieMetaFromCatalogInput(probeInput);
      const sourceRef = owner ? await rememberProbe(owner, {
        title, mediaType: probeInput.mediaType ?? 'movie', season: probeInput.season, episode: probeInput.episode,
        catalogId: probeInput.catalogId, tmdbId: Number(probeInput.tmdbId) || undefined,
        year: Number.parseInt(probeInput.year ?? '', 10) || undefined,
        preferLang: preferLang.toLowerCase() as 'es'|'en'|'lat'|'vose',
      }, metadata).catch(() => undefined) : undefined;
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, success: true, metadata: { ...metadata, sourceRef } });
    })
  );

  app.post(
    '/api/cinestudio/lightweight-pack',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const title = String(req.body?.title || '').trim();
      if (!title) {
        res.status(400).json({ ok: false, error: 'El título de la película es obligatorio' });
        return;
      }
      const langRaw = String(req.body?.lang || req.body?.preferLang || 'ES').toUpperCase();
      const lang: 'ES' | 'LAT' | 'VOSE' | 'EN' =
        langRaw === 'EN'
          ? 'EN'
          : langRaw === 'LAT'
            ? 'LAT'
            : langRaw === 'VOSE'
              ? 'VOSE'
              : 'ES';
      const resolution: '720x1280' | '1080x1920' =
        req.body?.resolution === '1080x1920' ? '1080x1920' : '720x1280';

      const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
        .split(',')[0]
        .trim();
      const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim();
      const derivedReqOrigin =
        forwardedHost && !/^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[?::1\]?)(?::\d+)?$/i.test(forwardedHost)
          ? `${forwardedProto === 'http' || forwardedProto === 'https' ? forwardedProto : req.protocol || 'https'}://${forwardedHost}`
          : '';
      const publicBaseUrl =
        (typeof req.body?.publicBaseUrl === 'string' && req.body.publicBaseUrl.trim()) ||
        derivedReqOrigin ||
        undefined;

      const packOptions = {
        title,
        originalTitle:
          typeof req.body?.originalTitle === 'string' && req.body.originalTitle.trim()
            ? req.body.originalTitle.trim().slice(0, 180)
            : undefined,
        year:
          typeof req.body?.year === 'string' || typeof req.body?.year === 'number'
            ? String(req.body.year)
            : undefined,
        tmdbId:
          typeof req.body?.tmdbId === 'string' || typeof req.body?.tmdbId === 'number'
            ? String(req.body.tmdbId).trim().slice(0, 24)
            : undefined,
        imdbId:
          typeof req.body?.imdbId === 'string' && req.body.imdbId.trim()
            ? req.body.imdbId.trim().slice(0, 24)
            : undefined,
        director:
          typeof req.body?.director === 'string' && req.body.director.trim()
            ? req.body.director.trim().slice(0, 120)
            : undefined,
        writer:
          typeof req.body?.writer === 'string' && req.body.writer.trim()
            ? req.body.writer.trim().slice(0, 120)
            : undefined,
        mediaType: req.body?.mediaType === 'tv' ? ('tv' as const) : ('movie' as const),
        season: typeof req.body?.season === 'number' ? req.body.season : undefined,
        episode: typeof req.body?.episode === 'number' ? req.body.episode : undefined,
        lang,
        dubbingVariant: normalizeDubbingVariant(req.body?.dubbingVariant, lang),
        voiceId:
          typeof req.body?.voiceId === 'string' && req.body.voiceId.trim()
            ? req.body.voiceId.trim().slice(0, 80)
            : undefined,
        reframeMode: (
          req.body?.reframeMode === 'smart_pan' ||
          req.body?.reframeMode === 'full_vertical' ||
          req.body?.reframeMode === 'letterbox_blur' ||
          req.body?.reframeMode === 'letterbox_black' ||
          req.body?.reframeMode === 'cinematic_hybrid'
            ? req.body.reframeMode
            : undefined
        ) as CineStudioReframeMode | undefined,
        targetNarrationRatio:
          typeof req.body?.targetNarrationRatio === 'number' ? req.body.targetNarrationRatio : undefined,
        targetClipRatio:
          typeof req.body?.targetClipRatio === 'number' ? req.body.targetClipRatio : undefined,
        partCount: typeof req.body?.partCount === 'number' ? req.body.partCount : 3,
        targetPartDurationSec:
          typeof req.body?.targetPartDurationSec === 'number'
            ? req.body.targetPartDurationSec
            : 75,
        resolution,
        spoilerFree: Boolean(req.body?.spoilerFree),
        durationMs: typeof req.body?.durationMs === 'number' ? req.body.durationMs : undefined,
        fps: typeof req.body?.fps === 'number' ? req.body.fps : undefined,
        width: typeof req.body?.width === 'number' ? req.body.width : undefined,
        height: typeof req.body?.height === 'number' ? req.body.height : undefined,
        srtText: typeof req.body?.srtText === 'string' ? req.body.srtText : undefined,
        srtFileName: typeof req.body?.srtFileName === 'string' ? req.body.srtFileName : null,
        srtOffsetMs: typeof req.body?.srtOffsetMs === 'number' ? req.body.srtOffsetMs : 0,
        srtDriftRatio: typeof req.body?.srtDriftRatio === 'number' ? req.body.srtDriftRatio : 1.0,
        bridgeSrtText:
          typeof req.body?.bridgeSrtText === 'string' && req.body.bridgeSrtText.length <= 2 * 1024 * 1024
            ? req.body.bridgeSrtText
            : undefined,
        includeScreenplay: req.body?.includeScreenplay !== false,
        includeVisualRefs: req.body?.includeVisualRefs === true,
        screenplayDocId:
          typeof req.body?.screenplayDocId === 'string' && req.body.screenplayDocId.trim()
            ? req.body.screenplayDocId.trim().slice(0, 64)
            : null,
        screenplayMovieKey:
          typeof req.body?.screenplayMovieKey === 'string' && req.body.screenplayMovieKey.trim()
            ? req.body.screenplayMovieKey.trim().slice(0, 120)
            : undefined,
        videoId: typeof req.body?.videoId === 'string' ? req.body.videoId : undefined,
        provider: typeof req.body?.provider === 'string' ? req.body.provider : undefined,
        sourceVideoUrl:
          typeof req.body?.sourceVideoUrl === 'string' ? req.body.sourceVideoUrl : undefined,
        pageUrl: typeof req.body?.pageUrl === 'string' ? req.body.pageUrl : undefined,
        sourcePageUrl:
          typeof req.body?.sourcePageUrl === 'string' ? req.body.sourcePageUrl : undefined,
        movidyUrl: typeof req.body?.movidyUrl === 'string' ? req.body.movidyUrl : undefined,
        gnulaUrl: typeof req.body?.gnulaUrl === 'string' ? req.body.gnulaUrl : undefined,
        vestUrl: typeof req.body?.vestUrl === 'string' ? req.body.vestUrl : undefined,
        publicBaseUrl,
        exportProfile: (
          req.body?.exportProfile === 'viral_growth_55s' ||
          req.body?.exportProfile === 'viral_standard_75s' ||
          req.body?.exportProfile === 'classic'
            ? req.body.exportProfile
            : 'viral_growth_55s'
        ) as CineStudioExportProfile,
        includeRecapParts: req.body?.includeRecapParts !== false,
        includeViralClips: req.body?.includeViralClips !== false,
        viralClipCount:
          typeof req.body?.viralClipCount === 'number' && Number.isFinite(req.body.viralClipCount)
            ? Math.max(0, Math.min(5, Math.round(req.body.viralClipCount)))
            : 3,
        viralClipDurationSec: (req.body?.viralClipDurationSec === 45 ||
        req.body?.viralClipDurationSec === 55 ||
        req.body?.viralClipDurationSec === 60 ||
        req.body?.viralClipDurationSec === 75
          ? req.body.viralClipDurationSec
          : 40) as 40 | 45 | 55 | 60 | 75,
        editingProfileId: (
          req.body?.editingProfileId === 'viral_fast' ||
          req.body?.editingProfileId === 'cinematic_storytelling' ||
          req.body?.editingProfileId === 'suspense' ||
          req.body?.editingProfileId === 'emotional' ||
          req.body?.editingProfileId === 'action' ||
          req.body?.editingProfileId === 'mystery' ||
          req.body?.editingProfileId === 'documentary'
            ? req.body.editingProfileId
            : 'viral_fast'
        ) as ViralEditingProfileId,
        endingMode: (
          req.body?.endingMode === 'seamless_loop' ||
          req.body?.endingMode === 'cliffhanger_cut' ||
          req.body?.endingMode === 'fade_black'
            ? req.body.endingMode
            : 'cliffhanger_cut'
        ) as CineStudioEndingMode,
        captionPreset:
          typeof req.body?.captionPreset === 'string' && req.body.captionPreset.trim()
            ? (req.body.captionPreset.trim() as CineStudioSubtitlePreset)
            : 'viral_karaoke',
        includeViralContext: req.body?.includeViralContext !== false,
        viralRegion: (
          req.body?.viralRegion === 'ES' ||
          req.body?.viralRegion === 'MX' ||
          req.body?.viralRegion === 'AR' ||
          req.body?.viralRegion === 'CO' ||
          req.body?.viralRegion === 'US'
            ? req.body.viralRegion
            : 'ES'
        ) as ViralTrendRegion,
        includeHookB: req.body?.includeHookB !== false,
        hideMovieTitleInSeo:
          typeof req.body?.hideMovieTitleInSeo === 'boolean'
            ? req.body.hideMovieTitleInSeo
            : DEFAULT_CINESTUDIO_CONTENT_PLAN.hideMovieTitleInSeo,
      };

      const exposeHeaders =
        'Content-Disposition, Content-Length, X-CineStudio-Context-Mode, X-CineStudio-Token-Estimate, X-CineStudio-Pack-Size';
      const requestedFormat = req.body?.format === 'md' ? 'md' : 'zip';
      if (requestedFormat === 'md') {
        const pack = await buildLightweightScriptPackMarkdownAsync(packOptions);
        const safeAscii = pack.fileName.replace(/[^\x20-\x7E]/g, '_');
        const bodyBuffer = Buffer.from(pack.markdown, 'utf8');
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Access-Control-Expose-Headers', exposeHeaders);
        res.setHeader('X-CineStudio-Context-Mode', pack.manifest.contextMode);
        res.setHeader('X-CineStudio-Token-Estimate', String(pack.manifest.estimatedTokens));
        res.setHeader('X-CineStudio-Pack-Size', String(bodyBuffer.length));
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(pack.fileName)}`
        );
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Length', String(bodyBuffer.length));
        res.send(bodyBuffer);
        return;
      }

      const pack = await buildLightweightScriptPackZip(packOptions);

      const safeAscii = pack.fileName.replace(/[^\x20-\x7E]/g, '_');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Access-Control-Expose-Headers', exposeHeaders);
      res.setHeader('X-CineStudio-Context-Mode', pack.manifest.contextMode);
      res.setHeader('X-CineStudio-Token-Estimate', String(pack.manifest.estimatedTokens));
      res.setHeader('X-CineStudio-Pack-Size', String(pack.zipBuffer.length));
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(pack.fileName)}`
      );
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Length', String(pack.zipBuffer.length));
      res.send(pack.zipBuffer);
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/selective-preview',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const sceneIds = Array.isArray(req.body?.sceneIds)
        ? req.body.sceneIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
        : undefined;
      req.setTimeout(90_000);
      res.setTimeout(90_000);
      try {
        const result = await generateProjectSelectivePreviews(id, sceneIds);
        if (!result) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          ok: true,
          success: true,
          project: result.project,
          results: result.results,
          elapsedMs: result.elapsedMs,
          succeededCount: result.succeededCount,
          failedCount: result.failedCount,
        });
      } catch (err) {
        res.status(502).json({
          ok: false,
          error: (err as Error)?.message || 'No se pudieron previsualizar los segmentos seleccionados',
        });
      }
    })
  );

  app.get(
    '/api/cinestudio/projects/:id/selective-previews/:fileName',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const fileName = String(req.params.fileName || '').trim();
      if (!isValidCineStudioProjectId(id) || !fileName) {
        res.status(400).json({ ok: false, error: 'Parámetros inválidos' });
        return;
      }
      const safePath = resolveSafeSelectivePreviewPath(id, fileName);
      if (!safePath) {
        res.status(404).json({ ok: false, error: 'Previsualización no encontrada' });
        return;
      }
      streamCineStudioFileWithRanges(safePath, fileName, fileName, req, res);
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/scenes/:sceneId/verify',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const sceneId = String(req.params.sceneId || '').trim();
      if (!isValidCineStudioProjectId(id) || !sceneId || sceneId.length > 80) {
        res.status(400).json({ ok: false, error: 'Parámetros inválidos' });
        return;
      }
      const updated = await updateProjectSceneSelectiveVerification(id, sceneId, {
        verified: Boolean(req.body?.verified),
        note: typeof req.body?.note === 'string' ? req.body.note : undefined,
        sourceStartSec:
          typeof req.body?.sourceStartSec === 'number' ? req.body.sourceStartSec : undefined,
        sourceDurationSec:
          typeof req.body?.sourceDurationSec === 'number' ? req.body.sourceDurationSec : undefined,
        focalPanRatio:
          typeof req.body?.focalPanRatio === 'number' ? req.body.focalPanRatio : undefined,
      });
      if (!updated) {
        res.status(404).json({ ok: false, error: 'Proyecto o segmento no encontrado' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, success: true, project: updated.project, scene: updated.scene });
    })
  );

  app.post(
    '/api/cinestudio/srt-auto-calibrate',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const projectId =
        typeof req.body?.projectId === 'string' && req.body.projectId.trim()
          ? req.body.projectId.trim()
          : undefined;
      if (projectId && !isValidCineStudioProjectId(projectId)) {
        res.status(400).json({ ok: false, error: 'ID de proyecto inválido' });
        return;
      }
      const srtText =
        typeof req.body?.srtText === 'string' && req.body.srtText.length <= 4 * 1024 * 1024
          ? req.body.srtText
          : undefined;
      const srtBase64 =
        typeof req.body?.srtBase64 === 'string' && req.body.srtBase64.length <= 6 * 1024 * 1024
          ? req.body.srtBase64
          : undefined;
      if (!srtText && !srtBase64) {
        res.status(400).json({ ok: false, error: 'Falta el contenido del archivo .SRT para calibrar.' });
        return;
      }
      req.setTimeout(120_000);
      res.setTimeout(120_000);
      try {
        const result = await autoCalibrateProjectSrt({
          projectId,
          srtText,
          srtBase64,
          sourceUrl: typeof req.body?.sourceUrl === 'string' ? req.body.sourceUrl.trim() : undefined,
          directUrl: typeof req.body?.directUrl === 'string' ? req.body.directUrl.trim() : undefined,
          preferLang: typeof req.body?.preferLang === 'string' ? req.body.preferLang.trim() : undefined,
          audioStreamIndex:
            typeof req.body?.audioStreamIndex === 'number' && Number.isFinite(req.body.audioStreamIndex)
              ? req.body.audioStreamIndex
              : undefined,
          videoDurationSec:
            typeof req.body?.videoDurationSec === 'number' && Number.isFinite(req.body.videoDurationSec)
              ? req.body.videoDurationSec
              : undefined,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.json(result);
      } catch (err) {
        res.status(422).json({
          ok: false,
          error: (err as Error)?.message || 'No se pudo auto-calibrar la sincronía del SRT',
        });
      }
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/check-sync-2pt',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      req.setTimeout(120_000);
      res.setTimeout(120_000);
      try {
        const srtText =
          typeof req.body?.srtText === 'string' && req.body.srtText.length <= 4 * 1024 * 1024
            ? req.body.srtText
            : undefined;
        const result = await generateTwoPointSyncCheckClips(id, srtText);
        if (!result) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, ...result });
      } catch (err) {
        res.status(502).json({
          ok: false,
          error: (err as Error)?.message || 'No se pudieron generar los clips de comprobación de sincronía',
        });
      }
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/normalize-framing',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const rawFraming = typeof req.body?.framingMode === 'string' ? req.body.framingMode.trim() : '';
      const validFraming: CineStudioReframeMode | undefined =
        rawFraming === 'smart_pan' ||
        rawFraming === 'full_vertical' ||
        rawFraming === 'letterbox_blur' ||
        rawFraming === 'letterbox_black' ||
        rawFraming === 'cinematic_hybrid'
          ? rawFraming
          : undefined;
      try {
        const project = await normalizeProjectFraming(id, validFraming);
        if (!project) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, project });
      } catch (err) {
        res.status(409).json({
          ok: false,
          error: (err as Error)?.message || 'No se pudo unificar el encuadre del proyecto',
        });
      }
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/adapt-voice-accent',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID inválido' });
        return;
      }
      const rawVariant = typeof req.body?.targetVariant === 'string' ? req.body.targetVariant.trim() : '';
      const targetVariant: CineStudioDubbingVariant | undefined =
        rawVariant === 'es-ES' || rawVariant === 'es-LAT' || rawVariant === 'en-US' || rawVariant === 'en-GB'
          ? rawVariant
          : undefined;
      req.setTimeout(120_000);
      res.setTimeout(120_000);
      try {
        const project = await adaptProjectVoiceToAccent(id, targetVariant);
        if (!project) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, project });
      } catch (err) {
        res.status(409).json({
          ok: false,
          error: (err as Error)?.message || 'No se pudo adaptar la voz al acento seleccionado',
        });
      }
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/parts/:partNumber/render-hook-b',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const partNumber = Number(req.params.partNumber);
      if (!isValidCineStudioProjectId(id) || !Number.isFinite(partNumber) || partNumber < 1 || partNumber > 20) {
        res.status(400).json({ ok: false, error: 'Parámetros de parte inválidos' });
        return;
      }
      req.setTimeout(120_000);
      res.setTimeout(120_000);
      try {
        const result = await renderProjectPartHookB(id, Math.round(partNumber), {
          hookTitle: typeof req.body?.hookTitle === 'string' ? req.body.hookTitle : undefined,
          text: typeof req.body?.text === 'string' ? req.body.text : undefined,
          emotion: typeof req.body?.emotion === 'string' ? req.body.emotion : undefined,
        });
        if (!result) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, success: true, ...result });
      } catch (err) {
        res.status(409).json({
          ok: false,
          error: (err as Error)?.message || 'No se pudo renderizar el Hook B',
        });
      }
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/parts/:partNumber/cover-png',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const partNumber = Number(req.params.partNumber);
      if (!isValidCineStudioProjectId(id) || !Number.isFinite(partNumber) || partNumber < 1 || partNumber > 20) {
        res.status(400).json({ ok: false, error: 'Parámetros de parte inválidos' });
        return;
      }
      try {
        const result = await exportProjectPartCoverPng(id, Math.round(partNumber));
        if (!result) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, success: true, ...result });
      } catch (err) {
        res.status(409).json({
          ok: false,
          error: (err as Error)?.message || 'No se pudo generar la portada PNG',
        });
      }
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/viral-clips/:clipId/render',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const clipId = String(req.params.clipId || '').trim();
      if (!isValidCineStudioProjectId(id) || !clipId || clipId.length > 64) {
        res.status(400).json({ ok: false, error: 'Parámetros de clip viral inválidos' });
        return;
      }
      req.setTimeout(180_000);
      res.setTimeout(180_000);
      try {
        const result = await renderProjectViralClips(id, clipId === 'all' ? undefined : clipId);
        if (!result) {
          res.status(404).json({ ok: false, error: 'Proyecto no encontrado' });
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, success: true, ...result });
      } catch (err) {
        res.status(409).json({
          ok: false,
          error: (err as Error)?.message || 'No se pudo renderizar el clip viral',
        });
      }
    })
  );

  app.get(
    '/api/cinestudio/transcriber/status',
    asyncHandler(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const status = await getTranscriberStatus({ forceRefresh });
      res.json({ ok: true, success: true, ...status });
    })
  );

  app.get(
    '/api/cinestudio/transcriber/jobs',
    asyncHandler(async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, success: true, ...getWhisperQueueSnapshot() });
    })
  );

  app.post(
    '/api/cinestudio/projects/:id/subtitles/regenerate',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!isValidCineStudioProjectId(id)) {
        res.status(400).json({ ok: false, error: 'ID de proyecto inválido' });
        return;
      }
      const bodyObj =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as {
              sceneId?: unknown;
              mode?: unknown;
              language?: unknown;
              skipCache?: unknown;
            })
          : {};
      const sceneId =
        typeof bodyObj.sceneId === 'string' && bodyObj.sceneId.trim()
          ? bodyObj.sceneId.trim().slice(0, 80)
          : undefined;
      const mode: 'whisper' | 'srt' | 'hybrid' | undefined =
        bodyObj.mode === 'whisper' || bodyObj.mode === 'srt' || bodyObj.mode === 'hybrid'
          ? bodyObj.mode
          : undefined;
      const language =
        typeof bodyObj.language === 'string' && bodyObj.language.trim()
          ? bodyObj.language.trim().slice(0, 12)
          : undefined;
      const skipCache = bodyObj.skipCache === true;

      req.setTimeout(310_000);
      res.setTimeout(310_000);

      const result = await regenerateProjectSubtitles(id, {
        sceneId,
        mode,
        language,
        skipCache,
      });
      if (!result) {
        res.status(404).json({ ok: false, error: 'Proyecto o escena no encontrados' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, success: true, ...result });
    })
  );

  app.patch(
    '/api/cinestudio/projects/:id/scenes/:sceneId/words',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const sceneId = String(req.params.sceneId || '').trim();
      if (!isValidCineStudioProjectId(id) || !sceneId || sceneId.length > 80) {
        res.status(400).json({ ok: false, error: 'Parámetros inválidos' });
        return;
      }
      const rawWords = (req.body as { words?: unknown } | undefined)?.words;
      if (!Array.isArray(rawWords) || rawWords.length > 600) {
        res.status(400).json({ ok: false, error: 'Lista de palabras inválida (máximo 600).' });
        return;
      }
      const sanitized = rawWords
        .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object' && !Array.isArray(w)))
        .map((w) => ({
          text: String(w.text ?? ''),
          startSec: Number(w.startSec),
          endSec: Number(w.endSec),
          ...(typeof w.probability === 'number' ? { probability: w.probability } : {}),
          ...(w.lowConfidence === true ? { lowConfidence: true } : {}),
        }));

      const result = await updateProjectSceneWords(id, sceneId, sanitized);
      if (!result) {
        res.status(404).json({ ok: false, error: 'Proyecto o escena no encontrados' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, success: true, ...result });
    })
  );

  app.post(
    '/api/cinestudio/transcriber/download-model',
    cineStudioWriteLimiter,
    asyncHandler(async (req, res) => {
      const rawBody: unknown = req.body;
      const bodyObj =
        rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
          ? (rawBody as { modelId?: unknown })
          : null;
      const modelId = typeof bodyObj?.modelId === 'string' ? bodyObj.modelId.trim() : '';
      const allowed = WHISPER_MODELS_ALLOWLIST.some((m) => m.id === modelId);
      if (!allowed) {
        res.status(400).json({
          ok: false,
          error: 'Modelo no permitido. Usa uno de los modelos oficiales listados.',
        });
        return;
      }
      req.setTimeout(210_000);
      res.setTimeout(210_000);
      const ac = new AbortController();
      const onClose = (): void => {
        if (!res.writableEnded) ac.abort();
      };
      req.on('close', onClose);
      try {
        const result = await downloadAllowlistedWhisperModel(modelId, ac.signal);
        req.off('close', onClose);
        const status = await getTranscriberStatus();
        res.json({ ok: true, success: true, downloaded: result, status });
      } catch (err) {
        req.off('close', onClose);
        if (err instanceof WhisperDownloadConflictError) {
          res.status(409).json({ ok: false, error: err.message });
          return;
        }
        if (err instanceof WhisperDiskSpaceError) {
          res.status(507).json({ ok: false, error: err.message });
          return;
        }
        res.status(502).json({
          ok: false,
          error: (err as Error)?.message || 'No se pudo descargar el modelo Whisper',
        });
      }
    })
  );

  app.get(
    '/api/cinestudio/hook-sounds',
    asyncHandler(async (_req, res) => {
      await ensureAllHookSoundAssets().catch((err) => {
        logger.warn(`[CineStudio] Hook SFX warmup warning: ${(err as Error)?.message || err}`);
      });
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({
        ok: true,
        sounds: CINE_STUDIO_HOOK_SOUNDS.map((preset) => ({
          ...preset,
          previewUrl: getHookSoundAudioUrl(preset.id, false),
          downloadUrl: getHookSoundAudioUrl(preset.id, true),
        })),
      });
    })
  );

  const serveHookSoundFile = asyncHandler(async (req, res) => {
    const rawParam = String(req.params.soundId || '').trim();
    const cleanedId = rawParam.replace(/\.wav$/i, '');
    if (!isActiveHookSoundId(cleanedId)) {
      res.status(404).json({ ok: false, error: 'Sonido de hook no encontrado' });
      return;
    }
    const wavPath = await ensureHookSoundWavFile(cleanedId);
    const fileKey = `${cleanedId}.wav`;
    const downloadName = `CineStudio_Hook_${cleanedId}.wav`;
    streamCineStudioFileWithRanges(wavPath, fileKey, downloadName, req, res);
  });

  app.get('/api/cinestudio/hook-sounds/:soundId', serveHookSoundFile);
  app.head('/api/cinestudio/hook-sounds/:soundId', serveHookSoundFile);

  registerViralStudioRoutes(app);
}

