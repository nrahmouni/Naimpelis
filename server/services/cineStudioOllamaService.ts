import type {
  CineStudioAiAssistAction,
  CineStudioAiAssistResult,
  CineStudioAiCapabilityManifest,
  CineStudioAiEngineMeta,
  CineStudioAspectRatio,
  CineStudioColorGrade,
  CineStudioMusicMood,
  CineStudioNarrativeStyle,
  CineStudioProject,
  CineStudioSceneClip,
  CineStudioViralAudioMode,
} from '../../shared/cineStudioTypes.ts';
import { ENV } from '../config/env.ts';
import { emitStructuredLog } from '../utils/logger.ts';
import { sanitizeClipText } from './clipFfmpegRenderer.ts';
import { OLLAMA_NUM_CTX, ollamaService } from './ollamaService.ts';

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve);
  });
}

function buildCineStudioAiMeta(params: {
  engine: 'qwen2.5:1.5b' | 'gemini' | 'deterministic_fallback';
  usedOllama: boolean;
  fallbackUsed: boolean;
  fallbackReason?: string;
  lastAction: CineStudioAiEngineMeta['lastAction'];
  durationMs: number;
}): CineStudioAiEngineMeta {
  return {
    engine: params.engine,
    model: params.engine === 'gemini' ? 'gemini-vision' : ENV.ollamaModel,
    usedOllama: params.usedOllama,
    fallbackUsed: params.fallbackUsed,
    ...(params.fallbackReason ? { fallbackReason: params.fallbackReason } : {}),
    lastAction: params.lastAction,
    durationMs: Math.max(0, Math.round(params.durationMs)),
    keepAlive: ollamaService.getKeepAliveValue(),
    numCtx: OLLAMA_NUM_CTX,
    updatedAt: Date.now(),
  };
}

function emitCineStudioAiTelemetry(params: {
  action: CineStudioAiAssistAction | 'analyze_plan' | 'copilot';
  projectId?: string;
  sceneId?: string;
  requestId?: string;
  durationMs: number;
  usedOllama: boolean;
  fallbackUsed: boolean;
  fallbackReason?: string;
}): void {
  emitStructuredLog({
    level: params.usedOllama ? 'info' : 'warn',
    component: 'ollama',
    requestId: params.requestId,
    durationMs: Math.max(0, Math.round(params.durationMs)),
    message: params.usedOllama ? 'cinestudio_ollama_ok' : 'cinestudio_ollama_fallback',
    context: {
      source: 'cine_studio',
      module: 'cinepro',
      action: params.action,
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.sceneId ? { sceneId: params.sceneId } : {}),
      model: ENV.ollamaModel,
      keepAlive: ollamaService.getKeepAliveValue(),
      numCtx: OLLAMA_NUM_CTX,
      usedOllama: params.usedOllama,
      fallbackUsed: params.fallbackUsed,
      ...(params.fallbackReason ? { fallbackReason: params.fallbackReason } : {}),
    },
  });
}

export function getCineStudioAiCapabilitiesManifest(): CineStudioAiCapabilityManifest {
  const snap = ollamaService.getStatusSnapshot();
  return {
    configured: snap.configured,
    healthy: snap.healthy,
    model: snap.model,
    keepAlive: snap.keepAlive,
    numCtx: snap.numCtx,
    timeoutMs: snap.timeoutMs,
    ollamaFunctions: [
      {
        action: 'generate_script',
        label: 'Guión y Locución IA',
        engine: 'qwen2.5:1.5b',
        fallbackBehavior: 'Plantillas deterministas + TMDB overview anti-spoiler (0 ms)',
        description:
          'Redacta o mejora líneas de locución y subtítulos manteniendo coherencia narrativa y ritmo viral.',
      },
      {
        action: 'synopsis',
        label: 'Sinopsis Anti-Spoiler',
        engine: 'qwen2.5:1.5b',
        fallbackBehavior: 'Extracto limpio desde metadatos del proyecto y escenas iniciales',
        description: 'Genera una sinopsis concisa sin destripar giros finales cuando el escudo anti-spoiler está activo.',
      },
      {
        action: 'scene_ideas',
        label: 'Ideas de Escenas y Ganchos',
        engine: 'qwen2.5:1.5b',
        fallbackBehavior: 'Sugerencias derivadas de picos de audio, movimiento y ritmo',
        description: 'Propone 4 ganchos visuales y momentos narrativos para maximizar retención.',
      },
      {
        action: 'shot_prompts',
        label: 'Prompts de Plano, Cámara y Luz',
        engine: 'qwen2.5:1.5b',
        fallbackBehavior: 'Presets cinematográficos según etalonaje, encuadre 9:16 y pan focal',
        description:
          'Genera indicaciones concretas de plano, movimiento de cámara, iluminación y etiquetas por escena.',
      },
      {
        action: 'polish_dialogue',
        label: 'Pulir Diálogo y Subtítulos',
        engine: 'qwen2.5:1.5b',
        fallbackBehavior: 'Compactación rítmica determinista optimizada para lectura rápida',
        description: 'Refina frases y subtítulos para mejorar pegada dramática y lectura en pantalla vertical.',
      },
      {
        action: 'titles_tags',
        label: 'Títulos Virales y Hashtags',
        engine: 'qwen2.5:1.5b',
        fallbackBehavior: 'Generador determinista de ganchos PARTE X/Y y etiquetas de género',
        description: 'Crea título YouTube/TikTok, hook de retención, descripción y hashtags relevantes.',
      },
      {
        action: 'structure_sequences',
        label: 'Estructurar Actos y Secuencias',
        engine: 'qwen2.5:1.5b',
        fallbackBehavior: 'Distribución cronológica balanceada en 2..6 partes con cliffhanger',
        description: 'Nombra y organiza las secuencias de cada acto para construir tensión creciente.',
      },
      {
        action: 'copilot_curate',
        label: 'Copiloto IA y Curación NLE',
        engine: 'qwen2.5:1.5b',
        fallbackBehavior: 'Reglas NLE instantáneas (9:16, 1080p, thriller, sin spoiler, sin narrador)',
        description:
          'Interpreta órdenes mixtas de edición visual y reescritura creativa manteniendo siempre intactas las reglas NLE.',
      },
    ],
    deterministicFunctions: [
      {
        feature: 'Detección de cortes, fotogramas clave y picos de audio',
        engine: 'FFprobe / FFmpeg scene-detect + audio envelope',
        description: 'Aislado completamente de Ollama; no bloquea el Event Loop.',
      },
      {
        feature: 'Renderizado MP4, crop 9:16 Smart Pan, subtítulos ASS/SRT y ZIP',
        engine: 'cineStudioEngine.ts + FFmpeg libx264',
        description: 'Pipeline determinista de vídeo aislado del motor de texto IA.',
      },
      {
        feature: 'Comandos rápidos NLE (9:16, 1080p, thriller, sin spoiler, sin narrador)',
        engine: 'Reglas deterministas locales (0 ms)',
        description: 'Garantiza respuesta inmediata aunque Ollama esté apagado o alcance timeout.',
      },
    ],
    fallbackPolicy:
      'Todas las funciones de Cine Studio reutilizan keep_alive=-1, num_ctx=2048, cola acotada y timeout controlado; ante timeout, cola llena o error de red conmutan automáticamente al fallback determinista sin bloquear.',
  };
}

export function buildDeterministicShotPrompt(
  scene: Pick<CineStudioSceneClip, 'actTitle' | 'focalPanRatio' | 'audioPeakScore' | 'keepOriginalDialogue' | 'partIndex'>,
  project: Pick<CineStudioProject, 'title' | 'colorGrade' | 'aspectRatio' | 'spoilerFree'>
): {
  shotPrompt: string;
  cameraCue: string;
  lightingNote: string;
  tags: string[];
} {
  const aspectNote =
    project.aspectRatio === '9:16'
      ? 'encuadre vertical 9:16 centrado en rostro/acción'
      : project.aspectRatio === '1:1'
        ? 'encuadre cuadrado 1:1 simétrico'
        : 'plano panorámico 16:9 cinematográfico';
  const cameraCue =
    scene.audioPeakScore >= 0.72
      ? 'Plano medio cerrado con push-in sutil y corte dinámico al pico de audio'
      : scene.focalPanRatio < 0.42
        ? 'Paneo horizontal suave hacia tercio izquierdo con seguimiento de sujeto'
        : scene.focalPanRatio > 0.58
          ? 'Paneo horizontal suave hacia tercio derecho manteniendo aire frontal'
          : 'Plano medio estable con micro-zoom progresivo (1.05x) para retención';

  const lightingByGrade: Record<CineStudioColorGrade, string> = {
    dark_thriller: 'Iluminación low-key de alto contraste, sombras densas y tonos fríos de suspense',
    teal_orange: 'Separación cromática Teal & Orange con piel cálida y fondos azul acero',
    vibrant_hdr: 'Luz contrastada HDR con altas luces limpias y saturación cinematográfica viva',
    topaz_4k_crisp: 'Iluminación nítida de detalle 4K con contraste definido y micro-nitidez',
    retro_vhs: 'Textura cálida retro con leve grano analógico y contraste suavizado',
    none: 'Iluminación natural fiel al máster original sin gradación invasiva',
  };
  const lightingNote = lightingByGrade[project.colorGrade] || lightingByGrade.topaz_4k_crisp;
  const shotPrompt = sanitizeClipText(
    `${scene.actTitle} (${project.title}): ${aspectNote}. ${cameraCue}. ${lightingNote}.`,
    220
  );
  const tags = Array.from(
    new Set([
      `parte-${scene.partIndex + 1}`,
      scene.keepOriginalDialogue ? 'dialogo-original' : 'voz-intercalada',
      scene.audioPeakScore >= 0.72 ? 'pico-tension' : 'ritmo-narrativo',
      project.colorGrade,
    ])
  );
  return { shotPrompt, cameraCue, lightingNote, tags };
}

export function buildDeterministicSynopsis(project: CineStudioProject): string {
  const baseLead = project.scenes
    .slice(0, 3)
    .map((s) => sanitizeClipText(s.sceneSummary || s.subtitleText || s.narrationText, 90))
    .filter(Boolean)
    .join(' ');
  const existing = project.outputs?.socialCopy?.description || '';
  const summary = sanitizeClipText(
    existing || baseLead || `${project.title} condensada en ${project.partCount} partes rítmicas listas para redes.`,
    260
  );
  return project.spoilerFree ? `${summary} (Corte seguro anti-spoilers activado).` : summary;
}

export function buildDeterministicSceneIdeas(project: CineStudioProject): string[] {
  const title = project.title;
  return [
    `Cold open de impacto en los primeros 3 segundos con el pico de audio más alto de ${title}.`,
    `Alternar 2.4s de diálogo real antes de la entrada de voz guiada para reforzar credibilidad.`,
    `Usar plano detalle con micro-zoom en el punto medio de la Parte ${Math.min(project.partCount, 2)} antes del giro.`,
    project.spoilerFree
      ? `Cerrar cada parte en cliffhanger justo antes de la revelación clave para impulsar comentarios.`
      : `Conectar el inicio con la secuencia climática final mediante transición fade_black.`,
  ];
}

function cleanHashtagList(raw: unknown, title: string, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return fallback;
  const normalized = raw
    .map((item) => String(item || '').trim().replace(/\s+/g, ''))
    .filter((tag) => tag.length >= 2)
    .map((tag) => (tag.startsWith('#') ? tag : `#${tag}`))
    .map((tag) => tag.replace(/[^#a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_]/g, ''))
    .filter((tag) => tag.length >= 3);
  if (normalized.length === 0) return fallback;
  const movieSlug = `#${title.replace(/[^a-zA-Z0-9]/g, '').slice(0, 22) || 'Pelicula'}`;
  return Array.from(new Set([movieSlug, ...normalized, ...fallback])).slice(0, 7);
}

export async function enhanceCineStudioPlanWithOllama(opts: {
  title: string;
  origTitle?: string;
  year?: string;
  tmdbOverview?: string;
  tmdbTagline?: string;
  genres?: string[];
  partCount: number;
  narrativeStyle: CineStudioNarrativeStyle;
  spoilerFree: boolean;
  preferLang: string;
  viralAudioMode?: CineStudioViralAudioMode;
  aspectRatio?: CineStudioAspectRatio;
  colorGrade?: CineStudioColorGrade;
  actCount: number;
  deterministicActs: Array<{
    partIndex: number;
    actTitle: string;
    selectedCandidateId: string;
    narrationText: string;
    subtitleText: string;
    sceneSummary: string;
    keepOriginalDialogue: boolean;
  }>;
  deterministicSocialCopy: { hookTitle: string; description: string; hashtags: string[] };
  requestId?: string;
}): Promise<{
  usedOllama: boolean;
  fallbackReason?: string;
  durationMs: number;
  acts: Array<{
    partIndex: number;
    actTitle: string;
    selectedCandidateId: string;
    narrationText: string;
    subtitleText: string;
    sceneSummary: string;
    keepOriginalDialogue: boolean;
    shotPrompt?: string;
    cameraCue?: string;
    lightingNote?: string;
    tags?: string[];
  }>;
  socialCopy: { hookTitle: string; description: string; hashtags: string[] };
  synopsis?: string;
  sceneIdeas?: string[];
  aiEngineMeta: CineStudioAiEngineMeta;
}> {
  const t0 = Date.now();
  const isOriginalOnly =
    opts.viralAudioMode === 'original_only' || opts.narrativeStyle === 'no_narrator';
  const langLabel =
    opts.preferLang === 'EN'
      ? 'English'
      : opts.preferLang === 'LAT'
        ? 'Español Latino neutro'
        : 'Español natural';

  const fallbackResult = (reason: string, durationMs: number) => {
    const actsWithShots = opts.deterministicActs.map((act, idx) => {
      const detShot = buildDeterministicShotPrompt(
        {
          actTitle: act.actTitle,
          focalPanRatio: 0.5,
          audioPeakScore: idx % 3 === 1 ? 0.78 : 0.55,
          keepOriginalDialogue: act.keepOriginalDialogue,
          partIndex: act.partIndex,
        },
        {
          title: opts.title,
          colorGrade: opts.colorGrade || 'topaz_4k_crisp',
          aspectRatio: opts.aspectRatio || '9:16',
          spoilerFree: opts.spoilerFree,
        }
      );
      return {
        ...act,
        shotPrompt: detShot.shotPrompt,
        cameraCue: detShot.cameraCue,
        lightingNote: detShot.lightingNote,
        tags: detShot.tags,
      };
    });
    return {
      usedOllama: false,
      fallbackReason: reason,
      durationMs,
      acts: actsWithShots,
      socialCopy: opts.deterministicSocialCopy,
      aiEngineMeta: buildCineStudioAiMeta({
        engine: 'deterministic_fallback',
        usedOllama: false,
        fallbackUsed: true,
        fallbackReason: reason,
        lastAction: 'analyze_plan',
        durationMs,
      }),
    };
  };

  if (!ollamaService.isConfigured()) {
    const res = fallbackResult('disabled', 0);
    emitCineStudioAiTelemetry({
      action: 'analyze_plan',
      requestId: opts.requestId,
      durationMs: 0,
      usedOllama: false,
      fallbackUsed: true,
      fallbackReason: 'disabled',
    });
    return res;
  }

  const prompt = [
    `Película: "${opts.title}"${opts.year ? ` (${opts.year})` : ''}. Idioma: ${langLabel}.`,
    opts.tmdbOverview ? `Contexto: ${sanitizeClipText(opts.tmdbOverview, 190)}` : '',
    opts.genres && opts.genres.length > 0 ? `Géneros: ${opts.genres.slice(0, 3).join(', ')}` : '',
    opts.spoilerFree ? 'REGLA: SIN SPOILERS del final.' : '',
    `Estilo: ${opts.narrativeStyle}. Partes: ${opts.partCount}.`,
    `Devuelve JSON compacto con claves exactas: {"hook":"titulo gancho breve","desc":"sinopsis breve sin spoilers max 160 chars","tags":["#Tag1","#Tag2","#Tag3"],"beats":[${Math.min(opts.partCount, 5)} frases cortas de guion max 12 palabras cada una],"shot":"indicacion breve de plano y luz"}.`,
  ]
    .filter(Boolean)
    .join('\n');

  const ollamaRes = await ollamaService.generateJson<{
    hook?: string;
    desc?: string;
    tags?: string[];
    beats?: string[];
    shot?: string;
  }>({
    purpose: 'cinestudio_analyze_script_plan',
    source: 'cine_studio',
    action: 'analyze_plan',
    requestId: opts.requestId,
    maxTokens: 175,
    temperature: 0.25,
    system:
      'Eres guionista y director de montaje de Cine Studio. Responde SOLO JSON válido y conciso en español (salvo si Idioma es English).',
    prompt,
  });

  if (!ollamaRes.ok) {
    const durationMs = Date.now() - t0;
    emitCineStudioAiTelemetry({
      action: 'analyze_plan',
      requestId: opts.requestId,
      durationMs,
      usedOllama: false,
      fallbackUsed: true,
      fallbackReason: ollamaRes.reason,
    });
    return fallbackResult(ollamaRes.reason, durationMs);
  }

  const beats = Array.isArray(ollamaRes.data.beats)
    ? ollamaRes.data.beats.map((b) => sanitizeClipText(String(b || ''), 120)).filter(Boolean)
    : [];
  const aiShotTip = sanitizeClipText(String(ollamaRes.data.shot || ''), 120);
  const hookTitle =
    sanitizeClipText(String(ollamaRes.data.hook || ''), 96) || opts.deterministicSocialCopy.hookTitle;
  const description =
    sanitizeClipText(String(ollamaRes.data.desc || ''), 240) || opts.deterministicSocialCopy.description;
  const hashtags = cleanHashtagList(
    ollamaRes.data.tags,
    opts.title,
    opts.deterministicSocialCopy.hashtags
  );

  const enrichedActs: Array<{
    partIndex: number;
    actTitle: string;
    selectedCandidateId: string;
    narrationText: string;
    subtitleText: string;
    sceneSummary: string;
    keepOriginalDialogue: boolean;
    shotPrompt?: string;
    cameraCue?: string;
    lightingNote?: string;
    tags?: string[];
  }> = [];

  for (let idx = 0; idx < opts.deterministicActs.length; idx += 1) {
    const base = opts.deterministicActs[idx];
    const beat = beats.length > 0 ? beats[base.partIndex % beats.length] : '';
    const detShot = buildDeterministicShotPrompt(
      {
        actTitle: base.actTitle,
        focalPanRatio: 0.5,
        audioPeakScore: idx % 3 === 1 ? 0.78 : 0.55,
        keepOriginalDialogue: base.keepOriginalDialogue,
        partIndex: base.partIndex,
      },
      {
        title: opts.title,
        colorGrade: opts.colorGrade || 'topaz_4k_crisp',
        aspectRatio: opts.aspectRatio || '9:16',
        spoilerFree: opts.spoilerFree,
      }
    );

    const narrationText =
      !isOriginalOnly && beat
        ? idx === 0 && opts.tmdbTagline
          ? `${opts.title}: ${sanitizeClipText(opts.tmdbTagline, 64)}. ${beat}`
          : beat
        : base.narrationText;

    const subtitleText =
      beat && !base.keepOriginalDialogue
        ? sanitizeClipText(beat, 82)
        : base.subtitleText;

    enrichedActs.push({
      ...base,
      narrationText,
      subtitleText,
      sceneSummary: beat ? sanitizeClipText(beat, 72) : base.sceneSummary,
      shotPrompt: aiShotTip ? sanitizeClipText(`${aiShotTip} · ${detShot.cameraCue}`, 220) : detShot.shotPrompt,
      cameraCue: detShot.cameraCue,
      lightingNote: aiShotTip || detShot.lightingNote,
      tags: Array.from(new Set([...detShot.tags, ...hashtags.slice(0, 2)])),
    });

    if (idx % 4 === 3) {
      await yieldToEventLoop();
    }
  }

  const durationMs = Date.now() - t0;
  emitCineStudioAiTelemetry({
    action: 'analyze_plan',
    requestId: opts.requestId,
    durationMs,
    usedOllama: true,
    fallbackUsed: false,
  });

  return {
    usedOllama: true,
    durationMs,
    acts: enrichedActs,
    socialCopy: {
      hookTitle,
      description,
      hashtags,
    },
    synopsis: description,
    sceneIdeas: beats.slice(0, 4),
    aiEngineMeta: buildCineStudioAiMeta({
      engine: 'qwen2.5:1.5b',
      usedOllama: true,
      fallbackUsed: false,
      lastAction: 'analyze_plan',
      durationMs,
    }),
  };
}

export async function interpretCineStudioCopilotWithOllama(opts: {
  project: CineStudioProject;
  instruction: string;
  deterministicChanges: string[];
  requestId?: string;
}): Promise<{
  usedOllama: boolean;
  fallbackReason?: string;
  durationMs: number;
  summaryNote?: string;
  sceneTextEdits: Map<string, { narrationText?: string; subtitleText?: string; shotPrompt?: string }>;
  socialHook?: string;
  socialTags?: string[];
  aspectRatio?: CineStudioAspectRatio;
  colorGrade?: CineStudioColorGrade;
  musicMood?: CineStudioMusicMood;
}> {
  const t0 = Date.now();
  const emptyEdits = new Map<string, { narrationText?: string; subtitleText?: string; shotPrompt?: string }>();

  if (!ollamaService.isConfigured() || opts.project.scenes.length === 0) {
    const reason = !ollamaService.isConfigured() ? 'disabled' : 'no_scenes';
    emitCineStudioAiTelemetry({
      action: 'copilot_curate',
      projectId: opts.project.id,
      requestId: opts.requestId,
      durationMs: 0,
      usedOllama: false,
      fallbackUsed: true,
      fallbackReason: reason,
    });
    return {
      usedOllama: false,
      fallbackReason: reason,
      durationMs: 0,
      sceneTextEdits: emptyEdits,
    };
  }

  const sampleScenes = opts.project.scenes.slice(0, 3);
  const sceneContext = sampleScenes
    .map((s) => `${s.id} (${s.actTitle}): "${sanitizeClipText(s.narrationText, 64)}"`)
    .join('\n');

  const prompt = [
    `Proyecto: "${opts.project.title}" (${opts.project.aspectRatio}, color=${opts.project.colorGrade}, spoilerFree=${String(opts.project.spoilerFree)}).`,
    `Orden editor: "${sanitizeClipText(opts.instruction, 180)}"`,
    `Escenas muestra:\n${sceneContext}`,
    'Devuelve JSON breve: {"summary":"resumen max 14 palabras","hook":"hook breve opcional","tags":["#Tag1","#Tag2"],"shot":"indicacion plano/luz breve","leadNarration":"frase breve reescrita para escena 1","leadSub":"subtitulo corto"}.',
  ].join('\n');

  const ollamaRes = await ollamaService.generateJson<{
    summary?: string;
    hook?: string;
    tags?: string[];
    shot?: string;
    leadNarration?: string;
    leadSub?: string;
  }>({
    purpose: 'cinestudio_copilot_curate',
    source: 'cine_studio',
    action: 'copilot_curate',
    projectId: opts.project.id,
    requestId: opts.requestId,
    maxTokens: 175,
    temperature: 0.22,
    system:
      'Eres Copiloto NLE de Cine Studio. Responde SOLO JSON válido en español. Respeta anti-spoiler si está activo.',
    prompt,
  });

  const durationMs = Date.now() - t0;
  if (!ollamaRes.ok) {
    emitCineStudioAiTelemetry({
      action: 'copilot_curate',
      projectId: opts.project.id,
      requestId: opts.requestId,
      durationMs,
      usedOllama: false,
      fallbackUsed: true,
      fallbackReason: ollamaRes.reason,
    });
    return {
      usedOllama: false,
      fallbackReason: ollamaRes.reason,
      durationMs,
      sceneTextEdits: emptyEdits,
    };
  }

  const edits = new Map<string, { narrationText?: string; subtitleText?: string; shotPrompt?: string }>();
  const lead = sampleScenes[0];
  if (lead) {
    const nar = sanitizeClipText(String(ollamaRes.data.leadNarration || ''), 140);
    const sub = sanitizeClipText(String(ollamaRes.data.leadSub || ''), 90);
    const shot = sanitizeClipText(String(ollamaRes.data.shot || ''), 160);
    if (nar || sub || shot) {
      edits.set(lead.id, {
        ...(nar && opts.project.narrationEnabled ? { narrationText: nar } : {}),
        ...(sub ? { subtitleText: sub } : {}),
        ...(shot ? { shotPrompt: shot } : {}),
      });
    }
  }

  emitCineStudioAiTelemetry({
    action: 'copilot_curate',
    projectId: opts.project.id,
    requestId: opts.requestId,
    durationMs,
    usedOllama: true,
    fallbackUsed: false,
  });

  return {
    usedOllama: true,
    durationMs,
    summaryNote: sanitizeClipText(String(ollamaRes.data.summary || ''), 110) || undefined,
    sceneTextEdits: edits,
    socialHook: sanitizeClipText(String(ollamaRes.data.hook || ''), 96) || undefined,
    socialTags: Array.isArray(ollamaRes.data.tags)
      ? cleanHashtagList(ollamaRes.data.tags, opts.project.title, opts.project.outputs.socialCopy?.hashtags || ['#Cine', '#TikTokCine'])
      : undefined,
  };
}

export async function runCineStudioAiToolAction(opts: {
  project: CineStudioProject;
  action: CineStudioAiAssistAction;
  sceneId?: string;
  instruction?: string;
  requestId?: string;
}): Promise<CineStudioAiAssistResult> {
  const t0 = Date.now();
  const next: CineStudioProject = structuredClone(opts.project);
  const targetSceneIdx = opts.sceneId
    ? Math.max(0, next.scenes.findIndex((s) => s.id === opts.sceneId))
    : 0;
  const targetScene = next.scenes[targetSceneIdx] || next.scenes[0] || null;
  const configured = ollamaService.isConfigured();

  const finalize = (params: {
    usedOllama: boolean;
    fallbackReason?: string;
    summary: string;
    generatedText?: string;
    items?: string[];
  }): CineStudioAiAssistResult => {
    const durationMs = Date.now() - t0;
    const engineMeta = buildCineStudioAiMeta({
      engine: params.usedOllama ? 'qwen2.5:1.5b' : 'deterministic_fallback',
      usedOllama: params.usedOllama,
      fallbackUsed: !params.usedOllama,
      fallbackReason: params.fallbackReason,
      lastAction: opts.action,
      durationMs,
    });
    next.aiEngineMeta = engineMeta;
    if (next.analysis) {
      next.analysis.aiEngineMeta = engineMeta;
    }
    next.updatedAt = Date.now();
    emitCineStudioAiTelemetry({
      action: opts.action,
      projectId: next.id,
      sceneId: targetScene?.id,
      requestId: opts.requestId,
      durationMs,
      usedOllama: params.usedOllama,
      fallbackUsed: !params.usedOllama,
      fallbackReason: params.fallbackReason,
    });
    return {
      action: opts.action,
      usedOllama: params.usedOllama,
      fallbackUsed: !params.usedOllama,
      ...(params.fallbackReason ? { fallbackReason: params.fallbackReason } : {}),
      model: ENV.ollamaModel,
      durationMs,
      summary: params.summary,
      ...(params.generatedText ? { generatedText: params.generatedText } : {}),
      ...(params.items ? { items: params.items } : {}),
      project: next,
    };
  };

  if (opts.action === 'synopsis') {
    const detSynopsis = buildDeterministicSynopsis(next);
    if (!configured) {
      next.synopsis = detSynopsis;
      if (next.outputs.socialCopy) next.outputs.socialCopy.description = detSynopsis;
      return finalize({
        usedOllama: false,
        fallbackReason: 'disabled',
        summary: 'Sinopsis generada mediante plantilla determinista.',
        generatedText: detSynopsis,
      });
    }
    const chatRes = await ollamaService.chatText({
      purpose: 'cinestudio_synopsis',
      source: 'cine_studio',
      action: 'synopsis',
      projectId: next.id,
      requestId: opts.requestId,
      maxTokens: 150,
      temperature: 0.25,
      messages: [
        {
          role: 'system',
          content:
            'Eres editor de Cine Studio. Redacta una sinopsis cinematográfica breve en español (máximo 2 frases, sin spoilers del final).',
        },
        {
          role: 'user',
          content: `Película: "${next.title}"${next.year ? ` (${next.year})` : ''}. Base: ${detSynopsis}${opts.instruction ? ` Nota: ${sanitizeClipText(opts.instruction, 100)}` : ''}`,
        },
      ],
    });
    const text = chatRes.ok ? sanitizeClipText(chatRes.data, 260) || detSynopsis : detSynopsis;
    next.synopsis = text;
    if (next.outputs.socialCopy) next.outputs.socialCopy.description = text;
    return finalize({
      usedOllama: chatRes.ok,
      fallbackReason: chatRes.ok ? undefined : chatRes.reason,
      summary: chatRes.ok
        ? 'Sinopsis generada con qwen2.5:1.5b.'
        : `Sinopsis generada por fallback (${chatRes.reason}).`,
      generatedText: text,
    });
  }

  if (opts.action === 'scene_ideas') {
    const detIdeas = buildDeterministicSceneIdeas(next);
    if (!configured) {
      next.sceneIdeas = detIdeas;
      return finalize({
        usedOllama: false,
        fallbackReason: 'disabled',
        summary: 'Ideas de escenas generadas con heurística determinista.',
        items: detIdeas,
      });
    }
    const jsonRes = await ollamaService.generateJson<{ ideas?: string[] }>({
      purpose: 'cinestudio_scene_ideas',
      source: 'cine_studio',
      action: 'scene_ideas',
      projectId: next.id,
      requestId: opts.requestId,
      maxTokens: 170,
      temperature: 0.3,
      system: 'Responde SOLO JSON válido: {"ideas":["idea 1","idea 2","idea 3","idea 4"]}.',
      prompt: `Película: "${next.title}". Aspect: ${next.aspectRatio}. ${next.spoilerFree ? 'Sin spoilers.' : ''} ${opts.instruction ? `Enfoque: ${sanitizeClipText(opts.instruction, 90)}` : ''} Dame 4 ideas cortas de escenas/ganchos visuales para TikTok.`,
    });
    const ideas =
      jsonRes.ok && Array.isArray(jsonRes.data.ideas) && jsonRes.data.ideas.length > 0
        ? jsonRes.data.ideas.map((item) => sanitizeClipText(String(item || ''), 120)).filter(Boolean).slice(0, 4)
        : detIdeas;
    next.sceneIdeas = ideas;
    if (targetScene) {
      targetScene.sceneIdeas = ideas;
    }
    return finalize({
      usedOllama: jsonRes.ok,
      fallbackReason: jsonRes.ok ? undefined : jsonRes.reason,
      summary: jsonRes.ok
        ? '4 ideas de escena generadas con qwen2.5:1.5b.'
        : `Ideas de escena generadas con fallback (${jsonRes.reason}).`,
      items: ideas,
    });
  }

  if (opts.action === 'shot_prompts') {
    if (!targetScene) {
      return finalize({
        usedOllama: false,
        fallbackReason: 'no_scenes',
        summary: 'No hay escenas en el proyecto para generar prompts de plano.',
      });
    }
    const detShot = buildDeterministicShotPrompt(targetScene, next);
    const applyToScene = (shotData: typeof detShot) => {
      targetScene.shotPrompt = shotData.shotPrompt;
      targetScene.cameraCue = shotData.cameraCue;
      targetScene.lightingNote = shotData.lightingNote;
      targetScene.tags = shotData.tags;
      for (const sc of next.scenes) {
        if (!sc.shotPrompt) {
          const perSceneDet = buildDeterministicShotPrompt(sc, next);
          sc.shotPrompt = perSceneDet.shotPrompt;
          sc.cameraCue = perSceneDet.cameraCue;
          sc.lightingNote = perSceneDet.lightingNote;
          sc.tags = perSceneDet.tags;
        }
      }
    };

    if (!configured) {
      applyToScene(detShot);
      return finalize({
        usedOllama: false,
        fallbackReason: 'disabled',
        summary: 'Prompt de plano, cámara e iluminación generado por fallback determinista.',
        generatedText: detShot.shotPrompt,
      });
    }

    const jsonRes = await ollamaService.generateJson<{
      shotPrompt?: string;
      cameraCue?: string;
      lightingNote?: string;
      tags?: string[];
    }>({
      purpose: 'cinestudio_shot_prompts',
      source: 'cine_studio',
      action: 'shot_prompts',
      projectId: next.id,
      requestId: opts.requestId,
      maxTokens: 165,
      temperature: 0.25,
      system:
        'Director de fotografía IA. Responde SOLO JSON: {"shotPrompt":"...","cameraCue":"...","lightingNote":"...","tags":["#tag1","#tag2"]}.',
      prompt: `Película "${next.title}", escena "${targetScene.actTitle}", formato ${next.aspectRatio}, color ${next.colorGrade}, texto "${sanitizeClipText(targetScene.subtitleText || targetScene.narrationText, 80)}".`,
    });

    const shotResult = jsonRes.ok
      ? {
          shotPrompt: sanitizeClipText(String(jsonRes.data.shotPrompt || ''), 200) || detShot.shotPrompt,
          cameraCue: sanitizeClipText(String(jsonRes.data.cameraCue || ''), 120) || detShot.cameraCue,
          lightingNote: sanitizeClipText(String(jsonRes.data.lightingNote || ''), 120) || detShot.lightingNote,
          tags: Array.isArray(jsonRes.data.tags)
            ? cleanHashtagList(jsonRes.data.tags, next.title, detShot.tags).slice(0, 5)
            : detShot.tags,
        }
      : detShot;

    applyToScene(shotResult);
    return finalize({
      usedOllama: jsonRes.ok,
      fallbackReason: jsonRes.ok ? undefined : jsonRes.reason,
      summary: jsonRes.ok
        ? `Prompt de plano/cámara/luz generado con qwen2.5:1.5b para ${targetScene.actTitle}.`
        : `Prompt de plano generado por fallback (${jsonRes.reason}).`,
      generatedText: shotResult.shotPrompt,
      items: shotResult.tags,
    });
  }

  if (opts.action === 'titles_tags') {
    const movieSlug = `#${next.title.replace(/[^a-zA-Z0-9]/g, '').slice(0, 22) || 'Pelicula'}`;
    const detHook = `${next.title} · Lo que nadie esperaba en esta secuencia`;
    const detTags = Array.from(
      new Set([movieSlug, '#TikTokCine', '#ClipsDePeliculas', '#ResumenCine', '#ParaTi'])
    );
    const detDesc = buildDeterministicSynopsis(next);

    if (!configured) {
      next.outputs.socialCopy = {
        youtubeTitle: detHook,
        tiktokHook: detHook,
        description: detDesc,
        hashtags: detTags,
        chaptersText: next.outputs.socialCopy?.chaptersText || '',
      };
      return finalize({
        usedOllama: false,
        fallbackReason: 'disabled',
        summary: 'Título viral, descripción y etiquetas generadas con plantilla determinista.',
        generatedText: detHook,
        items: detTags,
      });
    }

    const jsonRes = await ollamaService.generateJson<{
      hook?: string;
      description?: string;
      hashtags?: string[];
    }>({
      purpose: 'cinestudio_titles_tags',
      source: 'cine_studio',
      action: 'titles_tags',
      projectId: next.id,
      requestId: opts.requestId,
      maxTokens: 165,
      temperature: 0.3,
      system:
        'Copywriter viral Cine Studio. Responde SOLO JSON: {"hook":"gancho max 75 chars","description":"descripcion max 150 chars","hashtags":["#Tag1","#Tag2","#Tag3","#Tag4"]}.',
      prompt: `Película "${next.title}" (${next.partCount} partes, ${next.aspectRatio}). ${next.spoilerFree ? 'Sin spoilers.' : ''} ${opts.instruction ? sanitizeClipText(opts.instruction, 80) : ''}`,
    });

    const hook = jsonRes.ok
      ? sanitizeClipText(String(jsonRes.data.hook || ''), 96) || detHook
      : detHook;
    const desc = jsonRes.ok
      ? sanitizeClipText(String(jsonRes.data.description || ''), 240) || detDesc
      : detDesc;
    const tags = jsonRes.ok
      ? cleanHashtagList(jsonRes.data.hashtags, next.title, detTags)
      : detTags;

    next.outputs.socialCopy = {
      youtubeTitle: hook,
      tiktokHook: hook,
      description: desc,
      hashtags: tags,
      chaptersText: next.outputs.socialCopy?.chaptersText || '',
    };
    if (Array.isArray(next.outputs.partSocialCopy) && next.outputs.partSocialCopy[0]) {
      next.outputs.partSocialCopy[0].tiktokHook = `${hook} (PARTE 1/${next.partCount})`;
      next.outputs.partSocialCopy[0].tiktokHashtags = tags;
    }
    return finalize({
      usedOllama: jsonRes.ok,
      fallbackReason: jsonRes.ok ? undefined : jsonRes.reason,
      summary: jsonRes.ok
        ? 'Título, hook viral y etiquetas optimizados con qwen2.5:1.5b.'
        : `Título y etiquetas generadas por fallback (${jsonRes.reason}).`,
      generatedText: hook,
      items: tags,
    });
  }

  if (opts.action === 'structure_sequences') {
    const fallbackActs = Array.from({ length: next.partCount }, (_, idx) =>
      `Parte ${idx + 1} · ${idx === 0 ? 'Gancho Inicial' : idx === next.partCount - 1 ? (next.spoilerFree ? 'Cliffhanger' : 'Clímax') : `Tensión ${idx}`}`
    );
    const applyActs = (actTitles: string[]) => {
      next.scenes.forEach((sc, idx) => {
        const part = Math.min(next.partCount - 1, Math.floor((idx / Math.max(1, next.scenes.length)) * next.partCount));
        sc.partIndex = part;
        if (actTitles[part]) sc.actTitle = actTitles[part];
      });
    };

    if (!configured) {
      applyActs(fallbackActs);
      return finalize({
        usedOllama: false,
        fallbackReason: 'disabled',
        summary: 'Secuencias estructuradas cronológicamente por fallback determinista.',
        items: fallbackActs,
      });
    }

    const jsonRes = await ollamaService.generateJson<{
      acts?: string[];
      pacingNote?: string;
    }>({
      purpose: 'cinestudio_structure_sequences',
      source: 'cine_studio',
      action: 'structure_sequences',
      projectId: next.id,
      requestId: opts.requestId,
      maxTokens: 165,
      temperature: 0.25,
      system: `Responde SOLO JSON: {"acts":[${next.partCount} nombres cortos de acto max 32 chars],"pacingNote":"nota breve ritmo"}.`,
      prompt: `Película "${next.title}" dividida en ${next.partCount} partes. ${next.spoilerFree ? 'Última parte en cliffhanger sin spoiler.' : ''}`,
    });

    const actNames =
      jsonRes.ok && Array.isArray(jsonRes.data.acts) && jsonRes.data.acts.length > 0
        ? Array.from({ length: next.partCount }, (_, idx) =>
            sanitizeClipText(String(jsonRes.data.acts?.[idx] || ''), 40) || fallbackActs[idx]
          )
        : fallbackActs;
    applyActs(actNames);
    const note = jsonRes.ok ? sanitizeClipText(String(jsonRes.data.pacingNote || ''), 140) : '';
    return finalize({
      usedOllama: jsonRes.ok,
      fallbackReason: jsonRes.ok ? undefined : jsonRes.reason,
      summary: jsonRes.ok
        ? `Secuencias estructuradas con qwen2.5:1.5b${note ? `: ${note}` : '.'}`
        : `Secuencias estructuradas por fallback (${jsonRes.reason}).`,
      items: actNames,
    });
  }

  // 'generate_script' | 'polish_dialogue' | 'copilot_curate'
  if (!targetScene) {
    return finalize({
      usedOllama: false,
      fallbackReason: 'no_scenes',
      summary: 'No hay escenas disponibles para editar.',
    });
  }

  const baseText = sanitizeClipText(targetScene.subtitleText || targetScene.narrationText, 120);
  const detPolished =
    opts.action === 'polish_dialogue'
      ? sanitizeClipText(baseText.replace(/\s+/g, ' '), 84) || `${next.title}: momento decisivo en escena.`
      : `${targetScene.actTitle}: ${baseText || `tensión al límite en ${next.title}.`}`;

  if (!configured) {
    targetScene.narrationText = detPolished;
    targetScene.subtitleText = sanitizeClipText(detPolished, 84);
    targetScene.dialogueLine = sanitizeClipText(detPolished, 84);
    targetScene.wordTimestamps = [];
    targetScene.narrationAudioFile = undefined;
    targetScene.narrationAudioUrl = undefined;
    return finalize({
      usedOllama: false,
      fallbackReason: 'disabled',
      summary: 'Guión/diálogo actualizado por fallback determinista.',
      generatedText: detPolished,
    });
  }

  const jsonRes = await ollamaService.generateJson<{
    narrationText?: string;
    subtitleText?: string;
    dialogueLine?: string;
    shotPrompt?: string;
  }>({
    purpose: `cinestudio_${opts.action}`,
    source: 'cine_studio',
    action: opts.action,
    projectId: next.id,
    requestId: opts.requestId,
    maxTokens: 170,
    temperature: 0.28,
    system:
      'Guionista experto en cine corto viral. Responde SOLO JSON: {"narrationText":"locucion max 18 palabras","subtitleText":"subtitulo corto max 12 palabras","dialogueLine":"frase gancho","shotPrompt":"plano breve opcional"}.',
    prompt: `Película "${next.title}", escena "${targetScene.actTitle}". Texto actual: "${baseText}". Acción: ${opts.action}. ${opts.instruction ? `Orden: ${sanitizeClipText(opts.instruction, 100)}` : ''} ${next.spoilerFree ? 'Sin spoilers.' : ''}`,
  });

  if (jsonRes.ok) {
    const nar = sanitizeClipText(String(jsonRes.data.narrationText || ''), 160) || detPolished;
    const sub = sanitizeClipText(String(jsonRes.data.subtitleText || nar), 90) || sanitizeClipText(nar, 90);
    const dial = sanitizeClipText(String(jsonRes.data.dialogueLine || sub), 90);
    targetScene.narrationText = nar;
    targetScene.subtitleText = sub;
    targetScene.dialogueLine = dial;
    if (jsonRes.data.shotPrompt) {
      targetScene.shotPrompt = sanitizeClipText(String(jsonRes.data.shotPrompt), 200);
    }
    targetScene.wordTimestamps = [];
    targetScene.narrationAudioFile = undefined;
    targetScene.narrationAudioUrl = undefined;
  } else {
    targetScene.narrationText = detPolished;
    targetScene.subtitleText = sanitizeClipText(detPolished, 84);
    targetScene.wordTimestamps = [];
    targetScene.narrationAudioFile = undefined;
    targetScene.narrationAudioUrl = undefined;
  }

  return finalize({
    usedOllama: jsonRes.ok,
    fallbackReason: jsonRes.ok ? undefined : jsonRes.reason,
    summary: jsonRes.ok
      ? `${opts.action === 'polish_dialogue' ? 'Diálogo y subtítulo pulidos' : 'Guión generado'} con qwen2.5:1.5b.`
      : `Texto actualizado con fallback determinista (${jsonRes.reason}).`,
    generatedText: targetScene.narrationText,
  });
}
