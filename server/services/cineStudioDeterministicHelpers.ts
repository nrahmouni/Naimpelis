import type {
  CineStudioAiAssistAction,
  CineStudioAiAssistResult,
  CineStudioAiCapabilityManifest,
  CineStudioAiEngineMeta,
  CineStudioAspectRatio,
  CineStudioColorGrade,
  CineStudioProject,
  CineStudioSceneClip,
} from '../../shared/cineStudioTypes.ts';
import { sanitizeClipText } from './clipFfmpegRenderer.ts';

function buildCineStudioEngineMeta(params: {
  engine: 'gemini' | 'deterministic';
  model: string;
  fallbackUsed: boolean;
  fallbackReason?: string;
  lastAction: CineStudioAiEngineMeta['lastAction'];
  durationMs: number;
}): CineStudioAiEngineMeta {
  return {
    engine: params.engine,
    model: params.model,
    fallbackUsed: params.fallbackUsed,
    ...(params.fallbackReason ? { fallbackReason: params.fallbackReason } : {}),
    lastAction: params.lastAction,
    durationMs: Math.max(0, Math.round(params.durationMs)),
    updatedAt: Date.now(),
  };
}

export function getCineStudioAiCapabilitiesManifest(): CineStudioAiCapabilityManifest {
  return {
    configured: true,
    healthy: true,
    model: 'deterministic-nle',
    studioFunctions: [
      {
        action: 'generate_script',
        label: 'Guión y Locución',
        engine: 'deterministic',
        fallbackBehavior: 'Plantillas deterministas + TMDB overview anti-spoiler (0 ms)',
        description:
          'Redacta o mejora líneas de locución y subtítulos manteniendo coherencia narrativa y ritmo viral.',
      },
      {
        action: 'synopsis',
        label: 'Sinopsis Anti-Spoiler',
        engine: 'deterministic',
        fallbackBehavior: 'Extracto limpio desde metadatos del proyecto y escenas iniciales',
        description:
          'Genera una sinopsis concisa sin destripar giros finales cuando el escudo anti-spoiler está activo.',
      },
      {
        action: 'scene_ideas',
        label: 'Ideas de Escenas y Ganchos',
        engine: 'deterministic',
        fallbackBehavior: 'Sugerencias derivadas de picos de audio, movimiento y ritmo',
        description: 'Propone 4 ganchos visuales y momentos narrativos para maximizar retención.',
      },
      {
        action: 'shot_prompts',
        label: 'Prompts de Plano, Cámara y Luz',
        engine: 'deterministic',
        fallbackBehavior: 'Presets cinematográficos según etalonaje, encuadre 9:16 y pan focal',
        description:
          'Genera indicaciones concretas de plano, movimiento de cámara, iluminación y etiquetas por escena.',
      },
      {
        action: 'polish_dialogue',
        label: 'Pulir Diálogo y Subtítulos',
        engine: 'deterministic',
        fallbackBehavior: 'Compactación rítmica determinista optimizada para lectura rápida',
        description: 'Refina frases y subtítulos para mejorar pegada dramática y lectura en pantalla vertical.',
      },
      {
        action: 'titles_tags',
        label: 'Títulos Virales y Hashtags',
        engine: 'deterministic',
        fallbackBehavior: 'Generador determinista de ganchos PARTE X/Y y etiquetas de género',
        description: 'Crea título YouTube/TikTok, hook de retención, descripción y hashtags relevantes.',
      },
      {
        action: 'structure_sequences',
        label: 'Estructurar Actos y Secuencias',
        engine: 'deterministic',
        fallbackBehavior: 'Distribución cronológica balanceada en 2..6 partes con cliffhanger',
        description: 'Nombra y organiza las secuencias de cada acto para construir tensión creciente.',
      },
      {
        action: 'copilot_curate',
        label: 'Copiloto y Curación NLE',
        engine: 'deterministic',
        fallbackBehavior: 'Reglas NLE instantáneas (9:16, 1080p, thriller, sin spoiler, sin narrador)',
        description: 'Aplica órdenes de edición visual y formato manteniendo siempre intactas las reglas NLE.',
      },
    ],
    deterministicFunctions: [
      {
        feature: 'Detección de cortes, fotogramas clave y picos de audio',
        engine: 'FFprobe / FFmpeg scene-detect + audio envelope',
        description: 'Pipeline local de análisis rápido; no bloquea el Event Loop.',
      },
      {
        feature: 'Renderizado MP4, crop 9:16 Smart Pan, subtítulos ASS/SRT y ZIP',
        engine: 'cineStudioEngine.ts + FFmpeg libx264',
        description: 'Pipeline determinista de vídeo optimizado para el VPS.',
      },
      {
        feature: 'Comandos rápidos NLE (9:16, 1080p, thriller, sin spoiler, sin narrador)',
        engine: 'Reglas deterministas locales (0 ms)',
        description: 'Respuesta instantánea sin dependencias externas pesadas.',
      },
    ],
    fallbackPolicy:
      'Todas las herramientas creativas de Cine Studio se ejecutan mediante motor determinista instantáneo (y Gemini Vision cuando está configurado), sin modelos locales pesados.',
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

export function enrichDeterministicCineStudioPlan(opts: {
  title: string;
  spoilerFree: boolean;
  aspectRatio?: CineStudioAspectRatio;
  colorGrade?: CineStudioColorGrade;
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
}): {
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
  aiEngineMeta: CineStudioAiEngineMeta;
} {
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
    acts: actsWithShots,
    socialCopy: opts.deterministicSocialCopy,
    aiEngineMeta: buildCineStudioEngineMeta({
      engine: 'deterministic',
      model: 'deterministic-nle',
      fallbackUsed: false,
      lastAction: 'analyze_plan',
      durationMs: 0,
    }),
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

  const finalize = (params: {
    summary: string;
    generatedText?: string;
    items?: string[];
    fallbackReason?: string;
  }): CineStudioAiAssistResult => {
    const durationMs = Date.now() - t0;
    const engineMeta = buildCineStudioEngineMeta({
      engine: 'deterministic',
      model: 'deterministic-nle',
      fallbackUsed: false,
      fallbackReason: params.fallbackReason,
      lastAction: opts.action,
      durationMs,
    });
    next.aiEngineMeta = engineMeta;
    if (next.analysis) {
      next.analysis.aiEngineMeta = engineMeta;
    }
    next.updatedAt = Date.now();
    return {
      action: opts.action,
      fallbackUsed: false,
      ...(params.fallbackReason ? { fallbackReason: params.fallbackReason } : {}),
      model: 'deterministic-nle',
      durationMs,
      summary: params.summary,
      ...(params.generatedText ? { generatedText: params.generatedText } : {}),
      ...(params.items ? { items: params.items } : {}),
      project: next,
    };
  };

  if (opts.action === 'synopsis') {
    const detSynopsis = buildDeterministicSynopsis(next);
    next.synopsis = detSynopsis;
    if (next.outputs.socialCopy) next.outputs.socialCopy.description = detSynopsis;
    return finalize({
      summary: 'Sinopsis generada mediante motor determinista.',
      generatedText: detSynopsis,
    });
  }

  if (opts.action === 'scene_ideas') {
    const detIdeas = buildDeterministicSceneIdeas(next);
    next.sceneIdeas = detIdeas;
    if (targetScene) {
      targetScene.sceneIdeas = detIdeas;
    }
    return finalize({
      summary: 'Ideas de escenas generadas con heurística determinista.',
      items: detIdeas,
    });
  }

  if (opts.action === 'shot_prompts') {
    if (!targetScene) {
      return finalize({
        fallbackReason: 'no_scenes',
        summary: 'No hay escenas en el proyecto para generar prompts de plano.',
      });
    }
    const detShot = buildDeterministicShotPrompt(targetScene, next);
    targetScene.shotPrompt = detShot.shotPrompt;
    targetScene.cameraCue = detShot.cameraCue;
    targetScene.lightingNote = detShot.lightingNote;
    targetScene.tags = detShot.tags;
    for (const sc of next.scenes) {
      if (!sc.shotPrompt) {
        const perSceneDet = buildDeterministicShotPrompt(sc, next);
        sc.shotPrompt = perSceneDet.shotPrompt;
        sc.cameraCue = perSceneDet.cameraCue;
        sc.lightingNote = perSceneDet.lightingNote;
        sc.tags = perSceneDet.tags;
      }
    }
    return finalize({
      summary: `Prompt de plano, cámara e iluminación generado para ${targetScene.actTitle}.`,
      generatedText: detShot.shotPrompt,
      items: detShot.tags,
    });
  }

  if (opts.action === 'titles_tags') {
    const movieSlug = `#${next.title.replace(/[^a-zA-Z0-9]/g, '').slice(0, 22) || 'Pelicula'}`;
    const detHook = `${next.title} · Lo que nadie esperaba en esta secuencia`;
    const detTags = Array.from(
      new Set([movieSlug, '#TikTokCine', '#ClipsDePeliculas', '#ResumenCine', '#ParaTi'])
    );
    const detDesc = buildDeterministicSynopsis(next);
    next.outputs.socialCopy = {
      youtubeTitle: detHook,
      tiktokHook: detHook,
      description: detDesc,
      hashtags: detTags,
      chaptersText: next.outputs.socialCopy?.chaptersText || '',
    };
    if (Array.isArray(next.outputs.partSocialCopy) && next.outputs.partSocialCopy[0]) {
      next.outputs.partSocialCopy[0].tiktokHook = `${detHook} (PARTE 1/${next.partCount})`;
      next.outputs.partSocialCopy[0].tiktokHashtags = detTags;
    }
    return finalize({
      summary: 'Título viral, descripción y etiquetas generadas.',
      generatedText: detHook,
      items: detTags,
    });
  }

  if (opts.action === 'structure_sequences') {
    const fallbackActs = Array.from({ length: next.partCount }, (_, idx) =>
      `Parte ${idx + 1} · ${idx === 0 ? 'Gancho Inicial' : idx === next.partCount - 1 ? (next.spoilerFree ? 'Cliffhanger' : 'Clímax') : `Tensión ${idx}`}`
    );
    next.scenes.forEach((sc, idx) => {
      const part = Math.min(next.partCount - 1, Math.floor((idx / Math.max(1, next.scenes.length)) * next.partCount));
      sc.partIndex = part;
      if (fallbackActs[part]) sc.actTitle = fallbackActs[part];
    });
    return finalize({
      summary: 'Secuencias estructuradas cronológicamente.',
      items: fallbackActs,
    });
  }

  if (!targetScene) {
    return finalize({
      fallbackReason: 'no_scenes',
      summary: 'No hay escenas disponibles para editar.',
    });
  }

  const baseText = sanitizeClipText(targetScene.subtitleText || targetScene.narrationText, 120);
  const detPolished =
    opts.action === 'polish_dialogue'
      ? sanitizeClipText(baseText.replace(/\s+/g, ' '), 84) || `${next.title}: momento decisivo en escena.`
      : `${targetScene.actTitle}: ${baseText || `tensión al límite en ${next.title}.`}`;

  targetScene.narrationText = detPolished;
  targetScene.subtitleText = sanitizeClipText(detPolished, 84);
  targetScene.dialogueLine = sanitizeClipText(detPolished, 84);
  targetScene.wordTimestamps = [];
  targetScene.narrationAudioFile = undefined;
  targetScene.narrationAudioUrl = undefined;

  return finalize({
    summary:
      opts.action === 'polish_dialogue'
        ? 'Diálogo y subtítulo pulidos con motor determinista.'
        : 'Guión actualizado con motor determinista.',
    generatedText: detPolished,
  });
}
