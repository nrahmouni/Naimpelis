import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CineStudioProject } from '../shared/cineStudioTypes';
import { ENV } from '../server/config/env';
import { registerCineStudioRoutes } from '../server/routes/cineStudioRoutes';
import {
  buildDeterministicSceneIdeas,
  buildDeterministicShotPrompt,
  buildDeterministicSynopsis,
  enhanceCineStudioPlanWithOllama,
  getCineStudioAiCapabilitiesManifest,
  interpretCineStudioCopilotWithOllama,
  runCineStudioAiToolAction,
} from '../server/services/cineStudioOllamaService';
import {
  deleteCineStudioProject,
  getCineStudioProjectDir,
  runCineStudioAiAssistAction,
} from '../server/services/cineStudioProjectService';
import { observability } from '../server/services/observabilityService';

function createSampleProject(id: string): CineStudioProject {
  const now = Date.now();
  return {
    id,
    createdAt: now,
    updatedAt: now,
    title: 'La Red Oculta',
    origTitle: 'The Hidden Network',
    year: '2025',
    tmdbId: '99901',
    tmdbType: 'movie',
    posterUrl: '',
    sourceStreamUrl: '/tmp/fixture.mp4',
    sourceLang: 'ES',
    partCount: 2,
    aspectRatio: '9:16',
    resolution: '720p',
    subtitlePreset: 'viral_karaoke',
    colorGrade: 'dark_thriller',
    narrativeStyle: 'viral_dynamic',
    viralAudioMode: 'interleaved',
    musicMood: 'dark_tension',
    voiceGender: 'male',
    spoilerFree: true,
    transitionStyle: 'fade_black',
    renderEngine: 'ffmpeg_x264',
    maxSinglePartSec: 48,
    watermarkText: 'RIFFAN CINEPRO',
    status: 'ready_to_edit',
    progress: 100,
    progressMessage: 'Listo',
    scenes: [
      {
        id: 'sc-1',
        partIndex: 0,
        actTitle: 'Acto 1 · Detonante',
        startSec: 12,
        endSec: 28,
        durationSec: 16,
        selectedCandidateId: 'cand-1',
        candidates: [
          {
            id: 'cand-1',
            startSec: 12,
            endSec: 28,
            durationSec: 16,
            sceneCutScore: 0.72,
            audioPeakScore: 0.84,
            motionScore: 0.65,
            combinedScore: 0.78,
            focalPanRatio: 0.44,
            label: 'Secuencia 1',
            frameFile: 'f1.jpg',
            frameUrl: '/api/cinestudio/projects/' + id + '/files/f1.jpg',
          },
        ],
        narrationText: 'Todo empieza con una señal cifrada que nadie debía interceptar.',
        subtitleText: 'Una señal cifrada cambia todo.',
        sceneSummary: 'Interceptación nocturna en la sala de control.',
        focalPanRatio: 0.44,
        audioPeakScore: 0.84,
        wordTimestamps: [],
        keepOriginalDialogue: false,
        sourceStartSec: 12,
        sourceDurationSec: 16,
        trimInSec: 0,
        trimOutSec: 0,
      },
      {
        id: 'sc-2',
        partIndex: 1,
        actTitle: 'Acto 2 · Punto de Giro',
        startSec: 45,
        endSec: 63,
        durationSec: 18,
        selectedCandidateId: 'cand-2',
        candidates: [
          {
            id: 'cand-2',
            startSec: 45,
            endSec: 63,
            durationSec: 18,
            sceneCutScore: 0.61,
            audioPeakScore: 0.58,
            motionScore: 0.7,
            combinedScore: 0.64,
            focalPanRatio: 0.52,
            label: 'Secuencia 2',
            frameFile: 'f2.jpg',
            frameUrl: '/api/cinestudio/projects/' + id + '/files/f2.jpg',
          },
        ],
        narrationText: 'Cuando descubren quién filtró los códigos, ya es tarde para volver atrás.',
        subtitleText: 'El código estaba dentro de casa.',
        sceneSummary: 'Persecución silenciosa por el pasillo.',
        focalPanRatio: 0.52,
        audioPeakScore: 0.58,
        wordTimestamps: [],
        keepOriginalDialogue: true,
        sourceStartSec: 45,
        sourceDurationSec: 18,
        trimInSec: 0,
        trimOutSec: 0,
      },
    ],
    outputs: {
      parts: [],
      socialCopy: {
        youtubeTitle: 'La Red Oculta · Resumen',
        tiktokHook: 'Nadie esperaba este giro',
        description: 'Resumen viral sin spoilers de La Red Oculta.',
        hashtags: ['#LaRedOculta', '#CinePro', '#Thriller'],
        chaptersText: '00:00 Acto 1',
      },
      partSocialCopy: [
        {
          partIndex: 0,
          tiktokHook: 'Nadie esperaba este giro (PARTE 1/2)',
          tiktokHashtags: ['#LaRedOculta', '#Parte1'],
        },
      ],
    },
  };
}

describe('Cine Studio / cinepro + Ollama (qwen2.5:1.5b) integration', () => {
  const originalOllamaUrl = ENV.ollamaBaseUrl;
  const originalOllamaModel = ENV.ollamaModel;
  const createdIds: string[] = [];
  let server: http.Server | null = null;
  let baseUrl = '';

  beforeAll(async () => {
    const app = express();
    app.use(express.json({ limit: '1mb' }));
    registerCineStudioRoutes(app);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server?.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    (ENV as { ollamaBaseUrl: string }).ollamaBaseUrl = originalOllamaUrl;
    (ENV as { ollamaModel: string }).ollamaModel = originalOllamaModel;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
    }
    for (const id of createdIds) {
      await deleteCineStudioProject(id).catch(() => {});
    }
  });

  it('exposes real Cine Studio capabilities distinguishing qwen2.5:1.5b vs deterministic/FFmpeg paths', () => {
    const manifest = getCineStudioAiCapabilitiesManifest();
    expect(manifest.keepAlive).toBe(-1);
    expect(manifest.numCtx).toBe(2048);
    expect(manifest.ollamaFunctions.map((f) => f.action)).toEqual([
      'generate_script',
      'synopsis',
      'scene_ideas',
      'shot_prompts',
      'polish_dialogue',
      'titles_tags',
      'structure_sequences',
      'copilot_curate',
    ]);
    expect(manifest.deterministicFunctions.length).toBeGreaterThanOrEqual(3);
    expect(manifest.fallbackPolicy).toContain('keep_alive=-1');
  });

  it('falls back cleanly when Ollama is disabled and emits unified observability telemetry', async () => {
    (ENV as { ollamaBaseUrl: string }).ollamaBaseUrl = '';
    const project = createSampleProject('proj_det_disabled');

    const plan = await enhanceCineStudioPlanWithOllama({
      title: project.title,
      year: project.year,
      tmdbTagline: 'Nada es seguro',
      partCount: 2,
      narrativeStyle: project.narrativeStyle,
      spoilerFree: true,
      preferLang: 'ES',
      aspectRatio: project.aspectRatio,
      colorGrade: project.colorGrade,
      actCount: 2,
      deterministicActs: [
        {
          partIndex: 0,
          actTitle: 'Acto 1',
          selectedCandidateId: 'cand-1',
          narrationText: 'Inicio tenso.',
          subtitleText: 'Inicio tenso.',
          sceneSummary: 'Inicio.',
          keepOriginalDialogue: false,
        },
      ],
      deterministicSocialCopy: {
        hookTitle: 'Hook base',
        description: 'Desc base',
        hashtags: ['#Base'],
      },
    });

    expect(plan.usedOllama).toBe(false);
    expect(plan.fallbackReason).toBe('disabled');
    expect(plan.aiEngineMeta.engine).toBe('deterministic_fallback');
    expect(plan.aiEngineMeta.keepAlive).toBe(-1);
    expect(plan.aiEngineMeta.numCtx).toBe(2048);
    expect(plan.acts[0].shotPrompt).toContain('9:16');
    expect(plan.acts[0].lightingNote).toBeTruthy();

    const detShot = buildDeterministicShotPrompt(project.scenes[0], project);
    expect(detShot.tags).toContain('pico-tension');
    expect(buildDeterministicSynopsis(project)).toContain('anti-spoilers');
    expect(buildDeterministicSceneIdeas(project)).toHaveLength(4);

    const events = observability.getRecentEvents(40).filter((e) => e.component === 'ollama');
    const match = events.find((e) => e.message === 'cinestudio_ollama_fallback');
    expect(match).toBeDefined();
    expect(match?.context?.source).toBe('cine_studio');
    expect(match?.context?.module).toBe('cinepro');
    expect(match?.context?.fallbackReason).toBe('disabled');
  });

  it('invokes Ollama with keep_alive=-1 & num_ctx=2048 for Cine Studio analysis and all ai-assist actions', async () => {
    (ENV as { ollamaBaseUrl: string }).ollamaBaseUrl = 'http://127.0.0.1:11434';
    (ENV as { ollamaModel: string }).ollamaModel = 'qwen2.5:1.5b';

    const capturedPayloads: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (!url.includes('/api/generate') && !url.includes('/api/chat')) {
        throw new Error(`Unexpected fetch URL in mocked Ollama test: ${url}`);
      }
      const parsedBody = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      capturedPayloads.push(parsedBody);

      let responseContent = '{}';
      const promptStr = [
        typeof parsedBody.system === 'string' ? parsedBody.system : '',
        typeof parsedBody.prompt === 'string' ? parsedBody.prompt : '',
        parsedBody.messages ? JSON.stringify(parsedBody.messages) : '',
      ].join('\n');
      if (promptStr.includes('beats')) {
        responseContent = JSON.stringify({
          hook: 'La señal que nadie debía oír',
          desc: 'Un analista descubre una transmisión oculta antes del apagón total.',
          tags: ['#LaRedOculta', '#Suspenso', '#CinePro'],
          beats: ['Una frecuencia fantasma activa la alerta roja.', 'Cada segundo acerca al traidor.'],
          shot: 'Plano medio cerrado con luz fría de neón azul',
        });
      } else if (promptStr.includes('lightingNote')) {
        responseContent = JSON.stringify({
          shotPrompt: 'Primer plano con bokeh frío y respiración contenida',
          cameraCue: 'Push-in lento de 1.08x sobre mirada',
          lightingNote: 'Luz lateral azul cobalto con sombras densas',
          tags: ['#PlanoDetalle', '#Thriller'],
        });
      } else if (promptStr.toLowerCase().includes('sinopsis')) {
        responseContent =
          'Sinopsis IA sin spoilers: una señal oculta desata una carrera contrarreloj.';
      } else if (promptStr.includes('ideas')) {
        responseContent = JSON.stringify({
          ideas: [
            'Arrancar con sonido metálico seco en el frame 1.',
            'Subir contraste en las sombras al entrar el código.',
            'Cortar justo en la puerta entreabierta.',
          ],
        });
      } else if (promptStr.includes('hashtags')) {
        responseContent = JSON.stringify({
          hook: '¿Quién filtró la frecuencia?',
          description: 'Thriller tecnológico en dos partes sin destripar el final.',
          hashtags: ['#LaRedOculta', '#ThrillerTech', '#CineStudio'],
        });
      } else if (promptStr.includes('acts')) {
        responseContent = JSON.stringify({
          acts: ['Acto 1 · Frecuencia Fantasma', 'Acto 2 · Traición Silenciosa'],
          pacingNote: 'Aceleración progresiva en los últimos 5s.',
        });
      } else if (promptStr.includes('narrationText')) {
        responseContent = JSON.stringify({
          narrationText: 'La pantalla parpadea justo cuando el código cae en sus manos.',
          subtitleText: 'El código cae en sus manos.',
          dialogueLine: 'Nadie debía saber que seguimos escuchando.',
          shotPrompt: 'Plano secuencia tenso con iluminación nocturna',
        });
      } else {
        responseContent = JSON.stringify({
          summary: 'Edición IA: formato vertical 9:16 y ritmo ágil aplicados.',
          aspectRatio: '9:16',
          colorGrade: 'dark_thriller',
          hookTitle: 'Nadie debía escuchar esa señal',
        });
      }

      return new Response(
        JSON.stringify(
          url.includes('/api/chat')
            ? { message: { role: 'assistant', content: responseContent } }
            : { response: responseContent }
        ),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }
      );
    });

    const project = createSampleProject('proj_ollama_live');
    const plan = await enhanceCineStudioPlanWithOllama({
      title: project.title,
      year: project.year,
      tmdbOverview: 'Un operador intercepta una transmisión cifrada.',
      partCount: 2,
      narrativeStyle: 'viral_dynamic',
      spoilerFree: true,
      preferLang: 'ES',
      aspectRatio: '9:16',
      colorGrade: 'dark_thriller',
      actCount: 2,
      deterministicActs: [
        {
          partIndex: 0,
          actTitle: 'Acto 1',
          selectedCandidateId: 'cand-1',
          narrationText: 'Base 1',
          subtitleText: 'Base 1',
          sceneSummary: 'Resumen 1',
          keepOriginalDialogue: false,
        },
        {
          partIndex: 1,
          actTitle: 'Acto 2',
          selectedCandidateId: 'cand-2',
          narrationText: 'Base 2',
          subtitleText: 'Base 2',
          sceneSummary: 'Resumen 2',
          keepOriginalDialogue: false,
        },
      ],
      deterministicSocialCopy: {
        hookTitle: 'Hook base',
        description: 'Desc base',
        hashtags: ['#Base'],
      },
    });

    expect(plan.usedOllama).toBe(true);
    expect(plan.aiEngineMeta.engine).toBe('qwen2.5:1.5b');
    expect(plan.acts[0].narrationText).toContain('frecuencia fantasma');
    expect(plan.acts[0].lightingNote).toContain('neón azul');

    const actions = [
      'shot_prompts',
      'synopsis',
      'scene_ideas',
      'titles_tags',
      'structure_sequences',
      'generate_script',
      'polish_dialogue',
    ] as const;

    let current = project;
    for (const action of actions) {
      const res = await runCineStudioAiToolAction({
        project: current,
        action,
        sceneId: current.scenes[0].id,
        instruction: 'Mantén tono tenso',
      });
      expect(res.usedOllama).toBe(true);
      expect(res.project.aiEngineMeta?.engine).toBe('qwen2.5:1.5b');
      current = res.project;
    }

    expect(current.synopsis).toContain('Sinopsis IA sin spoilers');
    expect(current.sceneIdeas?.length).toBeGreaterThanOrEqual(3);
    expect(current.scenes[0].shotPrompt).toBeTruthy();
    expect(current.scenes[0].actTitle).toContain('Acto 1');

    const copilotRes = await interpretCineStudioCopilotWithOllama({
      project: current,
      prompt: 'Haz el ritmo más tenso y oscuro',
    });
    expect(copilotRes.usedOllama).toBe(true);
    expect(copilotRes.summaryNote).toBeTruthy();

    expect(capturedPayloads.length).toBeGreaterThanOrEqual(8);
    for (const payload of capturedPayloads) {
      expect(payload.keep_alive).toBe(-1);
      expect((payload.options as { num_ctx?: number })?.num_ctx).toBe(2048);
    }

    const okEvents = observability.getRecentEvents(60).filter((e) => e.component === 'ollama');
    const cineOk = okEvents.find((e) => e.message === 'cinestudio_ollama_ok');
    expect(cineOk).toBeDefined();
    expect(cineOk?.context?.source).toBe('cine_studio');
    expect(cineOk?.context?.module).toBe('cinepro');
    expect(cineOk?.context?.usedOllama).toBe(true);
  });

  it('handles HTTP 500 or malformed JSON from Ollama via clean fallback without throwing', async () => {
    (ENV as { ollamaBaseUrl: string }).ollamaBaseUrl = 'http://127.0.0.1:11434';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Internal Error', { status: 500 }));

    const project = createSampleProject('proj_ollama_err');
    const res = await runCineStudioAiToolAction({
      project,
      action: 'shot_prompts',
      sceneId: 'sc-1',
    });
    expect(res.usedOllama).toBe(false);
    expect(res.fallbackUsed).toBe(true);
    expect(res.fallbackReason).toBe('http_error');
    expect(res.project.scenes[0].shotPrompt).toContain('9:16');
  });

  it('serves GET /api/cinestudio/ai/capabilities and POST /api/cinestudio/projects/:id/ai-assist', async () => {
    const capRes = await fetch(`${baseUrl}/api/cinestudio/ai/capabilities`);
    expect(capRes.status).toBe(200);
    const capJson = (await capRes.json()) as {
      ok: boolean;
      capabilities: { keepAlive: number; numCtx: number; ollamaFunctions: Array<{ action: string }> };
    };
    expect(capJson.ok).toBe(true);
    expect(capJson.capabilities.keepAlive).toBe(-1);
    expect(capJson.capabilities.numCtx).toBe(2048);
    expect(capJson.capabilities.ollamaFunctions.length).toBe(8);

    const projectId = `cine_ai_test_${Date.now()}`;
    createdIds.push(projectId);
    const proj = createSampleProject(projectId);
    const dir = getCineStudioProjectDir(projectId);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(path.join(dir, 'project.json'), JSON.stringify(proj, null, 2), 'utf8');

    (ENV as { ollamaBaseUrl: string }).ollamaBaseUrl = '';
    const badRes = await fetch(`${baseUrl}/api/cinestudio/projects/${projectId}/ai-assist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'invalid_action' }),
    });
    expect(badRes.status).toBe(400);

    const assistRes = await fetch(`${baseUrl}/api/cinestudio/projects/${projectId}/ai-assist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'synopsis', sceneId: 'sc-1' }),
    });
    expect(assistRes.status).toBe(200);
    const assistJson = (await assistRes.json()) as {
      ok: boolean;
      usedOllama: boolean;
      fallbackUsed: boolean;
      project: CineStudioProject;
    };
    expect(assistJson.ok).toBe(true);
    expect(assistJson.usedOllama).toBe(false);
    expect(assistJson.fallbackUsed).toBe(true);
    expect(assistJson.project.synopsis).toContain('anti-spoilers');

    const svcDirect = await runCineStudioAiAssistAction(projectId, { action: 'scene_ideas' });
    expect(svcDirect?.project.sceneIdeas?.length).toBeGreaterThanOrEqual(4);
  });
});
