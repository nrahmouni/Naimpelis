/**
 * @module shared/cineStudioViralStudio
 * @description Pure, deterministic Viral Engine & TikTok Studio logic for CineStudio Pro.
 * ZERO generative AI calls, ZERO invented virality probabilities, ZERO fake trends.
 * Covers:
 * - Unified Content Plan (Recap Parts + Standalone Viral Clips counts & durations)
 * - 10 Caption Studio presets (inspired by MIT Captioneer, PyCaps, and Remotion TikTok patterns)
 * - 7 Configurable Editing & Retention Profiles
 * - Hook Checker (technical 0–3s audit)
 * - Retention Engine (technical pacing & visual rhythm audit)
 * - Safe Zone & Pre-Publish Quality Control report
 * - SEO Studio copyable package builder
 * - Performance Tracker real-data insights aggregator
 * - Audited reference repository registry
 */

import type {
  CineStudioEndingMode,
  CineStudioExportProfile,
  CineStudioMusicMood,
  CineStudioPostRenderPartQc,
  CineStudioProject,
  CineStudioReframeMode,
  CineStudioResolution,
  CineStudioSceneClip,
  CineStudioSubtitlePreset,
} from './cineStudioTypes.ts';

export type ViralContentMode = 'both' | 'recap_only' | 'clips_only';

export type ViralEditingProfileId =
  | 'viral_fast'
  | 'cinematic_storytelling'
  | 'suspense'
  | 'emotional'
  | 'action'
  | 'mystery'
  | 'documentary';

export type ViralPlatformSafeZone = 'tiktok' | 'reels' | 'shorts' | 'universal';

export type ViralTrendRegion = 'ES' | 'MX' | 'AR' | 'CO' | 'US';

export interface CineStudioContentPlan {
  contentMode: ViralContentMode;
  includeRecapParts: boolean;
  partCount: 1 | 2 | 3 | 4 | 5 | 6;
  targetPartDurationSec: 45 | 55 | 75 | 90;
  includeViralClips: boolean;
  viralClipCount: 0 | 1 | 2 | 3 | 4 | 5;
  viralClipDurationSec: 40 | 45 | 55 | 60 | 75;
  editingProfileId: ViralEditingProfileId;
  endingMode: CineStudioEndingMode;
  includeHookB: boolean;
  hideMovieTitleInSeo: boolean;
  spoilerFree: boolean;
  includeViralContextInPack: boolean;
}

export const DEFAULT_CINESTUDIO_CONTENT_PLAN: CineStudioContentPlan = {
  contentMode: 'both',
  includeRecapParts: true,
  partCount: 3,
  targetPartDurationSec: 55,
  includeViralClips: true,
  viralClipCount: 3,
  viralClipDurationSec: 40,
  editingProfileId: 'viral_fast',
  endingMode: 'cliffhanger_cut',
  includeHookB: true,
  hideMovieTitleInSeo: false,
  spoilerFree: true,
  includeViralContextInPack: true,
};

export function normalizeContentPlan(
  raw: Partial<CineStudioContentPlan>
): CineStudioContentPlan {
  const base = { ...DEFAULT_CINESTUDIO_CONTENT_PLAN, ...raw };
  let includeRecapParts = Boolean(base.includeRecapParts);
  let includeViralClips = Boolean(base.includeViralClips);

  if (raw.contentMode === 'recap_only') {
    includeRecapParts = true;
    includeViralClips = false;
  } else if (raw.contentMode === 'clips_only') {
    includeRecapParts = false;
    includeViralClips = true;
  } else if (raw.contentMode === 'both') {
    includeRecapParts = true;
    includeViralClips = true;
  }

  // Always guarantee at least one deliverable is enabled.
  if (!includeRecapParts && !includeViralClips) {
    includeRecapParts = true;
  }

  const contentMode: ViralContentMode =
    includeRecapParts && includeViralClips
      ? 'both'
      : includeRecapParts
        ? 'recap_only'
        : 'clips_only';

  const clampedPartCount = Math.max(1, Math.min(6, Math.round(base.partCount || DEFAULT_CINESTUDIO_CONTENT_PLAN.partCount))) as
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6;

  const rawViralCount = includeViralClips
    ? Math.max(1, Math.min(5, Math.round(base.viralClipCount || 3)))
    : 0;
  const clampedViralCount = rawViralCount as 0 | 1 | 2 | 3 | 4 | 5;

  const validPartDur =
    base.targetPartDurationSec === 45 ||
    base.targetPartDurationSec === 55 ||
    base.targetPartDurationSec === 75 ||
    base.targetPartDurationSec === 90
      ? base.targetPartDurationSec
      : 55;

  const validClipDur =
    base.viralClipDurationSec === 40 ||
    base.viralClipDurationSec === 45 ||
    base.viralClipDurationSec === 55 ||
    base.viralClipDurationSec === 60 ||
    base.viralClipDurationSec === 75
      ? base.viralClipDurationSec
      : 40;

  return {
    contentMode,
    includeRecapParts,
    partCount: clampedPartCount,
    targetPartDurationSec: validPartDur,
    includeViralClips,
    viralClipCount: clampedViralCount,
    viralClipDurationSec: validClipDur,
    editingProfileId: base.editingProfileId,
    endingMode: base.endingMode,
    includeHookB: Boolean(base.includeHookB),
    hideMovieTitleInSeo: Boolean(base.hideMovieTitleInSeo),
    spoilerFree: Boolean(base.spoilerFree),
    includeViralContextInPack: base.includeViralContextInPack !== false,
  };
}

export function mapPlanToLegacyExportProfile(plan: CineStudioContentPlan): CineStudioExportProfile {
  if (plan.targetPartDurationSec <= 60 && plan.editingProfileId !== 'documentary') {
    return 'viral_growth_55s';
  }
  if (plan.editingProfileId === 'documentary' || plan.endingMode === 'fade_black') {
    return 'classic';
  }
  return 'viral_standard_75s';
}

export function summarizeContentPlan(plan: CineStudioContentPlan): {
  totalVideos: number;
  headline: string;
  detail: string;
} {
  const partsCount = plan.includeRecapParts ? plan.partCount : 0;
  const clipsCount = plan.includeViralClips ? plan.viralClipCount : 0;
  const totalVideos = partsCount + clipsCount;
  const segments: string[] = [];
  if (partsCount > 0) {
    segments.push(
      `${partsCount} ${partsCount === 1 ? 'parte' : 'partes'} de resumen (~${plan.targetPartDurationSec}s)`
    );
  }
  if (clipsCount > 0) {
    segments.push(
      `${clipsCount} ${clipsCount === 1 ? 'clip viral' : 'clips virales'} (~${plan.viralClipDurationSec}s)`
    );
  }
  const headline = `${segments.join(' + ')} = ${totalVideos} ${totalVideos === 1 ? 'vídeo' : 'vídeos'} 9:16`;
  const flags: string[] = [];
  flags.push(
    plan.endingMode === 'seamless_loop'
      ? 'Loop continuo'
      : plan.endingMode === 'cliffhanger_cut'
        ? 'Corte en tensión'
        : 'Cierre limpio'
  );
  if (plan.hideMovieTitleInSeo) flags.push('Título oculto (comentarios)');
  if (plan.includeHookB && partsCount > 0) flags.push('Gancho A/B');
  if (plan.spoilerFree) flags.push('Sin spoilers');
  return {
    totalVideos,
    headline,
    detail: flags.join(' · '),
  };
}

/* -------------------------------------------------------------------------- */
/* 3. CAPTION STUDIO — 10 PROFESSIONAL VISUAL PRESETS                         */
/* -------------------------------------------------------------------------- */

export interface CaptionStudioPresetSpec {
  id: CineStudioSubtitlePreset;
  name: string;
  shortTag: string;
  description: string;
  inspiration: string;
  fontFamily: string;
  fontWeight: number;
  fontSizePx: number;
  maxWordsPerBlock: number;
  maxLines: 1 | 2;
  uppercase: boolean;
  primaryColor: string;
  activeColor: string;
  dimmedColor?: string;
  strokeColor: string;
  strokeWidth: number;
  shadowBlurPx: number;
  backgroundPillColor?: string;
  animation: 'word_pop' | 'progressive' | 'bounce' | 'impact_slam' | 'fade' | 'karaoke_sweep' | 'none';
  activeScale: number;
  safeZonePosition: 'lower_middle' | 'center' | 'upper_middle' | 'bottom_safe';
}

export const CAPTION_STUDIO_PRESETS: CaptionStudioPresetSpec[] = [
  {
    id: 'viral_karaoke',
    name: 'Karaoke Dinámico',
    shortTag: 'Recomendado',
    description: 'Bloques de 2–3 palabras con énfasis dorado instantáneo por palabra activa.',
    inspiration: 'Remotion TikTok Template + Captioneer',
    fontFamily: 'Montserrat',
    fontWeight: 900,
    fontSizePx: 58,
    maxWordsPerBlock: 3,
    maxLines: 2,
    uppercase: false,
    primaryColor: '#FFFFFF',
    activeColor: '#FFD600',
    strokeColor: '#000000',
    strokeWidth: 5.5,
    shadowBlurPx: 6,
    animation: 'word_pop',
    activeScale: 1.08,
    safeZonePosition: 'lower_middle',
  },
  {
    id: 'mrbeast_style',
    name: 'MrBeast Style',
    shortTag: 'Alto impacto',
    description: '1–2 palabras gigantes en mayúsculas, contorno grueso y resalte verde/amarillo elástico.',
    inspiration: 'PyCaps + Captioneer',
    fontFamily: 'Montserrat',
    fontWeight: 900,
    fontSizePx: 58,
    maxWordsPerBlock: 2,
    maxLines: 1,
    uppercase: true,
    primaryColor: '#FFFFFF',
    activeColor: '#22C55E',
    strokeColor: '#000000',
    strokeWidth: 6.0,
    shadowBlurPx: 8,
    animation: 'bounce',
    activeScale: 1.15,
    safeZonePosition: 'center',
  },
  {
    id: 'cinematic_bold',
    name: 'Cinematic Bold',
    shortTag: 'Editorial',
    description: 'Titular fuerte con palabras clave destacadas en ámbar y sombra profunda.',
    inspiration: 'CineStudio Editorial',
    fontFamily: 'Montserrat',
    fontWeight: 800,
    fontSizePx: 52,
    maxWordsPerBlock: 3,
    maxLines: 2,
    uppercase: false,
    primaryColor: '#F8FAFC',
    activeColor: '#F59E0B',
    strokeColor: '#000000',
    strokeWidth: 4.6,
    shadowBlurPx: 8,
    animation: 'fade',
    activeScale: 1.06,
    safeZonePosition: 'lower_middle',
  },
  {
    id: 'minimal_premium',
    name: 'Minimal Premium',
    shortTag: 'A24 / Limpio',
    description: 'Caja translúcida elegante de alto contraste sin ruido visual para drama o misterio.',
    inspiration: 'PyCaps Minimal',
    fontFamily: 'Plus Jakarta Sans',
    fontWeight: 700,
    fontSizePx: 42,
    maxWordsPerBlock: 4,
    maxLines: 2,
    uppercase: false,
    primaryColor: '#F8FAFC',
    activeColor: '#38BDF8',
    strokeColor: '#05060A',
    strokeWidth: 2.0,
    shadowBlurPx: 2,
    backgroundPillColor: 'rgba(8, 10, 16, 0.78)',
    animation: 'fade',
    activeScale: 1.02,
    safeZonePosition: 'lower_middle',
  },
  {
    id: 'word_pop',
    name: 'Word Pop',
    shortTag: '1 palabra',
    description: 'Una palabra cada vez con entrada rápida y destello azul eléctrico en palabras clave.',
    inspiration: 'Remotion TikTok Template',
    fontFamily: 'Montserrat',
    fontWeight: 900,
    fontSizePx: 56,
    maxWordsPerBlock: 1,
    maxLines: 1,
    uppercase: true,
    primaryColor: '#FFFFFF',
    activeColor: '#38BDF8',
    strokeColor: '#000000',
    strokeWidth: 5.0,
    shadowBlurPx: 6,
    animation: 'word_pop',
    activeScale: 1.12,
    safeZonePosition: 'center',
  },
  {
    id: 'progressive_highlight',
    name: 'Highlight Progresivo',
    shortTag: 'Lectura guiada',
    description: 'Las palabras aún no pronunciadas aparecen atenuadas y se iluminan progresivamente al hablar.',
    inspiration: 'Captioneer Progressive',
    fontFamily: 'Montserrat',
    fontWeight: 800,
    fontSizePx: 48,
    maxWordsPerBlock: 4,
    maxLines: 2,
    uppercase: false,
    primaryColor: '#FFFFFF',
    activeColor: '#FDE047',
    dimmedColor: '#94A3B8',
    strokeColor: '#000000',
    strokeWidth: 4.0,
    shadowBlurPx: 5,
    animation: 'progressive',
    activeScale: 1.05,
    safeZonePosition: 'lower_middle',
  },
  {
    id: 'bounce',
    name: 'Bounce',
    shortTag: 'Dinámico',
    description: 'Rebote vertical suave en cada palabra hablada con resaltado coral/dorado.',
    inspiration: 'PyCaps Bounce',
    fontFamily: 'Montserrat',
    fontWeight: 900,
    fontSizePx: 50,
    maxWordsPerBlock: 3,
    maxLines: 2,
    uppercase: false,
    primaryColor: '#FFFFFF',
    activeColor: '#FB7185',
    strokeColor: '#000000',
    strokeWidth: 4.6,
    shadowBlurPx: 7,
    animation: 'bounce',
    activeScale: 1.14,
    safeZonePosition: 'lower_middle',
  },
  {
    id: 'impact',
    name: 'Impact',
    shortTag: 'Thriller / Acción',
    description: 'Bloque sólido en mayúsculas con contraste blanco/rojo intenso para momentos límite.',
    inspiration: 'Captioneer Impact',
    fontFamily: 'Montserrat',
    fontWeight: 900,
    fontSizePx: 54,
    maxWordsPerBlock: 2,
    maxLines: 2,
    uppercase: true,
    primaryColor: '#FFFFFF',
    activeColor: '#EF4444',
    strokeColor: '#000000',
    strokeWidth: 5.5,
    shadowBlurPx: 9,
    animation: 'impact_slam',
    activeScale: 1.1,
    safeZonePosition: 'center',
  },
  {
    id: 'cinematic_storytelling',
    name: 'Cinematic Storytelling',
    shortTag: 'Narrativo',
    description: 'Subtítulo narrativo cálido y equilibrado que deja respirar la fotografía de la película.',
    inspiration: 'CineStudio Storytelling',
    fontFamily: 'Plus Jakarta Sans',
    fontWeight: 700,
    fontSizePx: 44,
    maxWordsPerBlock: 4,
    maxLines: 2,
    uppercase: false,
    primaryColor: '#F8F5EE',
    activeColor: '#FBBF24',
    strokeColor: '#09090B',
    strokeWidth: 3.4,
    shadowBlurPx: 6,
    animation: 'fade',
    activeScale: 1.03,
    safeZonePosition: 'lower_middle',
  },
  {
    id: 'clean_white',
    name: 'Clean White',
    shortTag: 'Clásico limpio',
    description: 'Blanco puro con contorno negro sutil y cero distracciones, máxima legibilidad móvil.',
    inspiration: 'Universal Subtitles',
    fontFamily: 'Plus Jakarta Sans',
    fontWeight: 800,
    fontSizePx: 46,
    maxWordsPerBlock: 4,
    maxLines: 2,
    uppercase: false,
    primaryColor: '#FFFFFF',
    activeColor: '#FFFFFF',
    strokeColor: '#000000',
    strokeWidth: 3.6,
    shadowBlurPx: 5,
    animation: 'none',
    activeScale: 1.0,
    safeZonePosition: 'lower_middle',
  },
];

export function getCaptionStudioPresetSpec(
  preset: CineStudioSubtitlePreset
): CaptionStudioPresetSpec {
  const exact = CAPTION_STUDIO_PRESETS.find((p) => p.id === preset);
  if (exact) return exact;
  if (preset === 'single_word_flash') {
    return CAPTION_STUDIO_PRESETS.find((p) => p.id === 'word_pop') ?? CAPTION_STUDIO_PRESETS[0];
  }
  if (preset === 'cinema_minimal') {
    return CAPTION_STUDIO_PRESETS.find((p) => p.id === 'minimal_premium') ?? CAPTION_STUDIO_PRESETS[0];
  }
  return CAPTION_STUDIO_PRESETS[0];
}

/* -------------------------------------------------------------------------- */
/* 5. RETENTION ENGINE — 7 CONFIGURABLE EDITING PROFILES                      */
/* -------------------------------------------------------------------------- */

export interface ViralEditingProfile {
  id: ViralEditingProfileId;
  name: string;
  summary: string;
  targetPartDurationSec: 45 | 55 | 75 | 90;
  recommendedPartCount: 1 | 2 | 3 | 4 | 5 | 6;
  hookWindowSec: number;
  avgShotDurationSec: number;
  maxShotDurationSec: number;
  minShotDurationSec: number;
  cutsPerMinuteTarget: number;
  targetNarrationRatio: number;
  targetClipRatio: number;
  maxConsecutiveNarratorSegments: number;
  maxSilenceGapSec: number;
  recommendedCaptionPreset: CineStudioSubtitlePreset;
  recommendedEndingMode: CineStudioEndingMode;
  recommendedVoiceSpeed: number;
  recommendedMusicMood: CineStudioMusicMood;
  beatSyncRecommended: boolean;
  rules: string[];
}

export const VIRAL_EDITING_PROFILES: ViralEditingProfile[] = [
  {
    id: 'viral_fast',
    name: 'Viral Fast',
    summary: 'Ritmo ágil 50–60s con cambio de plano cada 2s de media (máximo 2.2s) y gancho inmediato in media res.',
    targetPartDurationSec: 55,
    recommendedPartCount: 3,
    hookWindowSec: 1.7,
    avgShotDurationSec: 2.0,
    maxShotDurationSec: 2.2,
    minShotDurationSec: 1.0,
    cutsPerMinuteTarget: 30,
    targetNarrationRatio: 0.78,
    targetClipRatio: 0.22,
    maxConsecutiveNarratorSegments: 2,
    maxSilenceGapSec: 0.30,
    recommendedCaptionPreset: 'viral_karaoke',
    recommendedEndingMode: 'cliffhanger_cut',
    recommendedVoiceSpeed: 1.1,
    recommendedMusicMood: 'epic_tension',
    beatSyncRecommended: true,
    rules: [
      'Abrir los primeros 1.5s con un plano de clímax o tensión visual (nunca logos ni créditos).',
      'Reset visual cada 1.0–2.2 segundos (máximo 2.2s por plano de visuals[]); primer plano de cada parte <= 1.7s.',
      'Incluir al menos 2 clips de diálogo original por parte y no encadenar más de 2 segmentos de narrador.',
      'Narración en causa-efecto ("pero", "justo cuando", "hasta que") sin relleno cronológico.',
      'Cerrar cada parte con un cliffhanger obligatorio en el pico de tensión.',
    ],
  },
  {
    id: 'cinematic_storytelling',
    name: 'Cinematic Storytelling',
    summary: 'Narración inmersiva de 75s con equilibrio entre voz e instantes icónicos de diálogo.',
    targetPartDurationSec: 75,
    recommendedPartCount: 3,
    hookWindowSec: 1.7,
    avgShotDurationSec: 3.0,
    maxShotDurationSec: 4.5,
    minShotDurationSec: 1.4,
    cutsPerMinuteTarget: 20,
    targetNarrationRatio: 0.72,
    targetClipRatio: 0.28,
    maxConsecutiveNarratorSegments: 4,
    maxSilenceGapSec: 0.75,
    recommendedCaptionPreset: 'cinematic_storytelling',
    recommendedEndingMode: 'cliffhanger_cut',
    recommendedVoiceSpeed: 1.05,
    recommendedMusicMood: 'epic_orchestral',
    beatSyncRecommended: false,
    rules: [
      'Mantener planos respirables de 2.0–4.5s para que luzca la fotografía de la película.',
      'Intercalar diálogos originales icónicos de 3–5s en momentos clave de emoción o giro.',
      'Cuidar el puente narrativo (threadBridge) entre partes para enganchar a la siguiente.',
    ],
  },
  {
    id: 'suspense',
    name: 'Suspense',
    summary: 'Tensión creciente con pausas medidas, planos cerrados y corte brusco antes de la revelación.',
    targetPartDurationSec: 55,
    recommendedPartCount: 4,
    hookWindowSec: 1.7,
    avgShotDurationSec: 2.4,
    maxShotDurationSec: 3.5,
    minShotDurationSec: 1.1,
    cutsPerMinuteTarget: 25,
    targetNarrationRatio: 0.76,
    targetClipRatio: 0.24,
    maxConsecutiveNarratorSegments: 3,
    maxSilenceGapSec: 0.65,
    recommendedCaptionPreset: 'impact',
    recommendedEndingMode: 'cliffhanger_cut',
    recommendedVoiceSpeed: 1.04,
    recommendedMusicMood: 'dark_thriller',
    beatSyncRecommended: true,
    rules: [
      'Plantear una pregunta central inquietante en los primeros 1.7 segundos.',
      'Acelerar la frecuencia de cortes conforme se acerca el clímax de cada parte.',
      'Cortar exactamente en el instante previo a la respuesta para disparar comentarios.',
    ],
  },
  {
    id: 'emotional',
    name: 'Emotional',
    summary: 'Foco en primeros planos, silencios expresivos controlados y diálogos originales con peso.',
    targetPartDurationSec: 75,
    recommendedPartCount: 3,
    hookWindowSec: 1.7,
    avgShotDurationSec: 3.2,
    maxShotDurationSec: 4.8,
    minShotDurationSec: 1.6,
    cutsPerMinuteTarget: 19,
    targetNarrationRatio: 0.65,
    targetClipRatio: 0.35,
    maxConsecutiveNarratorSegments: 3,
    maxSilenceGapSec: 0.9,
    recommendedCaptionPreset: 'minimal_premium',
    recommendedEndingMode: 'seamless_loop',
    recommendedVoiceSpeed: 1.0,
    recommendedMusicMood: 'emotional_piano',
    beatSyncRecommended: false,
    rules: [
      'Priorizar planos de rostro y reacciones emocionales sobre planos generales vacíos.',
      'Dejar hasta 35% de diálogo original en frases memorables sin pisar la actuación.',
      'Evitar velocidades de lectura apresuradas; mantener claridad y calidez.',
    ],
  },
  {
    id: 'action',
    name: 'Action',
    summary: 'Cortes ultra-rápidos (1.0–2.2s), energía alta y sincronía con golpes musicales.',
    targetPartDurationSec: 45,
    recommendedPartCount: 4,
    hookWindowSec: 1.5,
    avgShotDurationSec: 1.7,
    maxShotDurationSec: 2.2,
    minShotDurationSec: 0.8,
    cutsPerMinuteTarget: 35,
    targetNarrationRatio: 0.75,
    targetClipRatio: 0.25,
    maxConsecutiveNarratorSegments: 3,
    maxSilenceGapSec: 0.35,
    recommendedCaptionPreset: 'mrbeast_style',
    recommendedEndingMode: 'cliffhanger_cut',
    recommendedVoiceSpeed: 1.12,
    recommendedMusicMood: 'action_synth',
    beatSyncRecommended: true,
    rules: [
      'Eliminar cualquier segundo de transición lenta, pasillos o miradas sin acción.',
      'Alternar planos cortos de impacto con ráfagas de sonido original explosivo.',
      'Sincronizar los cortes con el beat o picos de audio para sensación de velocidad.',
    ],
  },
  {
    id: 'mystery',
    name: 'Mystery',
    summary: 'Estructura de pistas y detalles ocultos que incentiva re-visualizaciones y debate.',
    targetPartDurationSec: 55,
    recommendedPartCount: 4,
    hookWindowSec: 1.7,
    avgShotDurationSec: 2.4,
    maxShotDurationSec: 3.5,
    minShotDurationSec: 1.2,
    cutsPerMinuteTarget: 25,
    targetNarrationRatio: 0.78,
    targetClipRatio: 0.22,
    maxConsecutiveNarratorSegments: 3,
    maxSilenceGapSec: 0.6,
    recommendedCaptionPreset: 'viral_karaoke',
    recommendedEndingMode: 'seamless_loop',
    recommendedVoiceSpeed: 1.05,
    recommendedMusicMood: 'dark_tension',
    beatSyncRecommended: false,
    rules: [
      'Señalar un detalle visual o contradicción en los primeros 1.7 segundos ("Nadie notó esto...").',
      'Usar subtítulos karaoke dinámicos para guiar la atención sobre cada pista del guion.',
      'Cerrar con un loop o pregunta abierta que invite a debatir teorías en comentarios.',
    ],
  },
  {
    id: 'documentary',
    name: 'Documentary',
    summary: 'Ritmo explicativo claro de 75–90s con contexto estructurado y cierre limpio.',
    targetPartDurationSec: 90,
    recommendedPartCount: 3,
    hookWindowSec: 2.0,
    avgShotDurationSec: 3.5,
    maxShotDurationSec: 5.5,
    minShotDurationSec: 1.8,
    cutsPerMinuteTarget: 17,
    targetNarrationRatio: 0.78,
    targetClipRatio: 0.22,
    maxConsecutiveNarratorSegments: 4,
    maxSilenceGapSec: 0.85,
    recommendedCaptionPreset: 'clean_white',
    recommendedEndingMode: 'fade_black',
    recommendedVoiceSpeed: 1.02,
    recommendedMusicMood: 'none',
    beatSyncRecommended: false,
    rules: [
      'Presentar hechos y contexto verificable desde el inicio con tono claro y ordenado.',
      'Evitar cortes frenéticos que dificulten leer datos o seguir argumentos largos.',
      'Incluir el título real en SEO si se busca tráfico orgánico por búsqueda en TikTok.',
    ],
  },
];

export function getViralEditingProfile(id: ViralEditingProfileId): ViralEditingProfile {
  return VIRAL_EDITING_PROFILES.find((p) => p.id === id) || VIRAL_EDITING_PROFILES[0];
}

/* -------------------------------------------------------------------------- */
/* 1. VIRAL ANALYZER — REUSABLE REFERENCE PROFILE JSON                        */
/* -------------------------------------------------------------------------- */

export interface AnalyzedReferenceVideoMetrics {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  aspectRatio: string;
  cutCount: number;
  cutsPerMinute: number;
  avgShotDurationSec: number;
  minShotDurationSec: number;
  maxShotDurationSec: number;
  shotDurationStdDevSec: number;
  first3SecCutCount: number;
  firstShotDurationSec: number;
  silenceCount: number;
  totalSilenceSec: number;
  silenceRatioPct: number;
  initialSilenceSec: number;
  blackFrameCount: number;
  startsWithBlackFrame: boolean;
  integratedLufs: number | null;
  truePeakDb: number | null;
  loudnessRangeLu: number | null;
  estimatedMotionLevel: 'low' | 'medium' | 'high';
  cutTimestampsSec: number[];
  /** Librosa-inspired onset/energy tempo estimate (null when audio is silent or too short). */
  estimatedBpm?: number | null;
  beatTimestampsSec?: number[];
  /** Auto-Editor-inspired margin-padded silence-trim plan. */
  silenceTrimPlan?: AutoEditorJumpCutPlan;
}

export interface AutoEditorKeptRange {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface AutoEditorJumpCutPlan {
  marginSec: number;
  keptRanges: AutoEditorKeptRange[];
  removedSilenceSec: number;
  savedPct: number;
  cutCount: number;
}

export interface AudioBeatAnalysisResult {
  estimatedBpm: number | null;
  beatTimestampsSec: number[];
  onsetCount: number;
  meanRmsEnergy: number;
}

export interface CineStudioReferenceProfile {
  id: string;
  name: string;
  createdAt: string;
  sourceKind: 'uploaded_reference' | 'project_output' | 'custom_preset';
  sourceFileName?: string;
  metrics: AnalyzedReferenceVideoMetrics;
  recommendedProfileId: ViralEditingProfileId;
  recommendedSettings: {
    targetPartDurationSec: 45 | 55 | 75 | 90;
    avgShotDurationSec: number;
    maxShotDurationSec: number;
    cutsPerMinuteTarget: number;
    hookWindowSec: number;
    targetNarrationRatio: number;
    targetClipRatio: number;
    recommendedCaptionPreset: CineStudioSubtitlePreset;
    recommendedEndingMode: CineStudioEndingMode;
    normalizeLufs: number;
    truePeakDb: number;
  };
  notes: string[];
}

export function deriveEditingProfileFromMetrics(
  metrics: AnalyzedReferenceVideoMetrics
): {
  recommendedProfileId: ViralEditingProfileId;
  recommendedSettings: CineStudioReferenceProfile['recommendedSettings'];
  notes: string[];
} {
  const cpm = metrics.cutsPerMinute;
  const avgShot = Math.max(0.8, metrics.avgShotDurationSec || 3.0);
  let recommendedProfileId: ViralEditingProfileId = 'viral_fast';
  if (cpm >= 28 || avgShot <= 2.1) {
    recommendedProfileId = 'action';
  } else if (cpm >= 20 || avgShot <= 3.0) {
    recommendedProfileId = 'viral_fast';
  } else if (metrics.silenceRatioPct >= 14 && avgShot >= 3.5) {
    recommendedProfileId = 'emotional';
  } else if (avgShot >= 4.2) {
    recommendedProfileId = 'documentary';
  } else {
    recommendedProfileId = 'cinematic_storytelling';
  }

  const baseProfile = getViralEditingProfile(recommendedProfileId);
  const targetPartDurationSec: 45 | 55 | 75 | 90 =
    metrics.durationSec <= 48
      ? 45
      : metrics.durationSec <= 65
        ? 55
        : metrics.durationSec <= 82
          ? 75
          : 90;

  const notes: string[] = [];
  if (metrics.first3SecCutCount >= 2) {
    notes.push(`Gancho visual muy activo: ${metrics.first3SecCutCount} cambios de plano en los primeros 3 s.`);
  } else {
    notes.push(`Apertura estable (${metrics.firstShotDurationSec.toFixed(1)} s en el primer plano).`);
  }
  if (metrics.initialSilenceSec > 0.35) {
    notes.push(`Silencio inicial de ${metrics.initialSilenceSec.toFixed(2)} s: conviene recortar a <0.2 s en CineStudio.`);
  }
  if (metrics.startsWithBlackFrame) {
    notes.push('Se detectaron fotogramas negros al inicio del vídeo analizado.');
  }
  if (metrics.integratedLufs !== null) {
    notes.push(
      `Volumen medido: ${metrics.integratedLufs.toFixed(1)} LUFS` +
        (metrics.truePeakDb !== null ? ` · True Peak ${metrics.truePeakDb.toFixed(1)} dBTP.` : '.')
    );
  }

  return {
    recommendedProfileId,
    recommendedSettings: {
      targetPartDurationSec,
      avgShotDurationSec: Number(Math.max(1.2, Math.min(6.0, avgShot)).toFixed(2)),
      maxShotDurationSec: Number(
        Math.max(2.5, Math.min(7.5, Math.max(metrics.maxShotDurationSec, avgShot * 1.6))).toFixed(2)
      ),
      cutsPerMinuteTarget: Math.max(10, Math.min(38, Math.round(cpm || baseProfile.cutsPerMinuteTarget))),
      hookWindowSec: Number(Math.max(1.5, Math.min(3.0, metrics.firstShotDurationSec || 2.2)).toFixed(2)),
      targetNarrationRatio: baseProfile.targetNarrationRatio,
      targetClipRatio: baseProfile.targetClipRatio,
      recommendedCaptionPreset: baseProfile.recommendedCaptionPreset,
      recommendedEndingMode: baseProfile.recommendedEndingMode,
      normalizeLufs: -14,
      truePeakDb: -1.0,
    },
    notes,
  };
}

/* -------------------------------------------------------------------------- */
/* 4. HOOK CHECKER (0–3s TECHNICAL AUDIT)                                     */
/* -------------------------------------------------------------------------- */

export type TechnicalCheckStatus = 'pass' | 'warn' | 'fail';

export interface TechnicalCheckItem {
  id: string;
  label: string;
  status: TechnicalCheckStatus;
  measuredValue: string;
  recommendation: string;
}

export interface HookCheckReport {
  partIndex: number;
  partLabel: string;
  passedCount: number;
  warnCount: number;
  failCount: number;
  checks: TechnicalCheckItem[];
  semanticNote: string;
}

function effectiveSceneDurSec(scene: CineStudioSceneClip): number {
  const base = Math.max(0.2, (scene.sourceDurationSec || 3) - (scene.trimInSec || 0) - (scene.trimOutSec || 0));
  const speed = Math.max(0.5, Math.min(2, scene.speed || 1));
  return base / speed;
}

export function evaluateHookWindow(opts: {
  scenes: CineStudioSceneClip[];
  partIndex?: number;
  subtitlePreset: CineStudioSubtitlePreset;
  coldOpenNoSubsSec?: number;
  postRenderQc?: CineStudioPostRenderPartQc;
  analyzedMetrics?: AnalyzedReferenceVideoMetrics;
}): HookCheckReport {
  const partIdx = opts.partIndex ?? 0;
  const partScenes = opts.scenes.filter((s) => s.partIndex === partIdx);
  const checks: TechnicalCheckItem[] = [];

  if (partScenes.length === 0) {
    return {
      partIndex: partIdx,
      partLabel: `Parte ${partIdx + 1}`,
      passedCount: 0,
      warnCount: 1,
      failCount: 0,
      checks: [
        {
          id: 'no_scenes',
          label: 'Escenas en la parte',
          status: 'warn',
          measuredValue: '0 escenas',
          recommendation: 'Importa un guion JSON V3 para auditar técnicamente los primeros 3 segundos.',
        },
      ],
      semanticNote:
        'La calidad creativa y psicológica del gancho se diseña en la IA externa usando el Prompt Maestro.',
    };
  }

  const first = partScenes[0];
  const firstDur = effectiveSceneDurSec(first);
  const narrationDelaySec = first.keepOriginalDialogue
    ? 0
    : Math.max(0, first.narrationDelaySec ?? 0);

  // 1. Time until narration/speech starts
  const speechStartSec =
    opts.analyzedMetrics !== undefined
      ? opts.analyzedMetrics.initialSilenceSec
      : narrationDelaySec;
  checks.push({
    id: 'narration_start',
    label: 'Inicio de voz / narración',
    status: speechStartSec <= 0.2 ? 'pass' : speechStartSec <= 1.0 ? 'warn' : 'fail',
    measuredValue: `${speechStartSec.toFixed(2)} s`,
    recommendation:
      speechStartSec <= 0.2
        ? 'Arranque inmediato sin tiempo muerto.'
        : 'Reduce el retraso inicial a 0.2 s o menos para no perder audiencia en el primer segundo.',
  });

  // 2. Black frames / dark intro
  const hasBlackIntro = Boolean(
    opts.analyzedMetrics?.startsWithBlackFrame ||
      opts.postRenderQc?.blackFrameDetected ||
      (first.sourceStartSec <= 1.0 && !first.isFlashforward)
  );
  checks.push({
    id: 'black_or_logo_intro',
    label: 'Pantallas negras / logos de estudio',
    status: hasBlackIntro ? 'fail' : 'pass',
    measuredValue: hasBlackIntro ? 'Riesgo detectado' : 'Limpio',
    recommendation: hasBlackIntro
      ? 'Evita abrir en el segundo 00:00:00 (logos de estudio o fundido a negro); usa un flashforward de clímax.'
      : 'La apertura evita los créditos/logos del inicio de la película.',
  });

  // 3. Initial silence
  const initialSilence =
    opts.analyzedMetrics?.initialSilenceSec ?? (opts.postRenderQc?.silenceDetected ? 1.5 : narrationDelaySec);
  checks.push({
    id: 'initial_silence',
    label: 'Silencios iniciales',
    status: initialSilence <= 0.4 ? 'pass' : initialSilence <= 0.9 ? 'warn' : 'fail',
    measuredValue: `${initialSilence.toFixed(2)} s`,
    recommendation:
      initialSilence <= 0.4
        ? 'Sin silencios muertos en la entrada.'
        : 'Recorta el silencio inicial o inicia con audio/voz directa.',
  });

  // 4. Subtitle presence in 0–3s
  const subsHiddenSec = opts.coldOpenNoSubsSec ?? 0;
  const hasHookSubs = opts.subtitlePreset !== 'none' && subsHiddenSec < 1.5 && Boolean((first.subtitleText || first.narrationText || '').trim());
  checks.push({
    id: 'hook_subtitles',
    label: 'Subtítulos en 0–3 s',
    status: hasHookSubs ? 'pass' : opts.subtitlePreset === 'none' ? 'fail' : 'warn',
    measuredValue: hasHookSubs ? `Activos (${opts.subtitlePreset})` : 'Ausentes o retrasados',
    recommendation: hasHookSubs
      ? 'Los subtítulos refuerzan la retención con móvil silenciado.'
      : 'Activa un preset de Caption Studio desde el segundo 0 (muchos usuarios ven TikTok sin sonido).',
  });

  // 5. Visual changes inside 0–3s
  let elapsed = 0;
  let visualChangesIn3s = 0;
  for (const sc of partScenes) {
    if (elapsed >= 3.0) break;
    const shots = Array.isArray(sc.visuals) && sc.visuals.length > 0 ? sc.visuals : null;
    if (shots) {
      for (const sh of shots) {
        if (elapsed >= 3.0) break;
        visualChangesIn3s += 1;
        elapsed += Math.max(0.4, (sh.endSec - sh.startSec) / Math.max(0.75, sh.playbackRate || 1));
      }
    } else {
      visualChangesIn3s += 1;
      elapsed += effectiveSceneDurSec(sc);
    }
  }
  const effectiveVisualChanges =
    opts.analyzedMetrics !== undefined
      ? Math.max(1, opts.analyzedMetrics.first3SecCutCount + 1)
      : visualChangesIn3s;
  checks.push({
    id: 'visual_changes_3s',
    label: 'Cambios visuales (0–3 s)',
    status: effectiveVisualChanges >= 2 ? 'pass' : 'warn',
    measuredValue: `${effectiveVisualChanges} ${effectiveVisualChanges === 1 ? 'plano' : 'planos'}`,
    recommendation:
      effectiveVisualChanges >= 2
        ? 'Buen dinamismo visual en la ventana crítica de 3 s.'
        : 'Añade un segundo plano visual dentro de los primeros 3 s (regla de doble impacto inicial).',
  });

  // 6. First shot duration
  const firstVisualDur =
    Array.isArray(first.visuals) && first.visuals.length > 0
      ? Math.max(0.4, first.visuals[0].endSec - first.visuals[0].startSec)
      : firstDur;
  checks.push({
    id: 'first_shot_duration',
    label: 'Duración del primer plano',
    status: firstVisualDur <= 1.7 ? 'pass' : firstVisualDur <= 3.5 ? 'warn' : 'fail',
    measuredValue: `${firstVisualDur.toFixed(2)} s`,
    recommendation:
      firstVisualDur <= 1.7
        ? 'Primer plano conciso y directo.'
        : 'Acorta el primer plano a <= 1.7 s para generar sensación inmediata de movimiento.',
  });

  // 7. Reading speed (words/sec) in opening segment
  const firstWords = (first.narrationText || first.subtitleText || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const wps = firstDur > 0 ? firstWords / firstDur : 0;
  const wpsStatus: TechnicalCheckStatus =
    firstWords === 0 ? 'warn' : wps >= 1.8 && wps <= 4.0 ? 'pass' : wps <= 4.6 ? 'warn' : 'fail';
  checks.push({
    id: 'reading_speed',
    label: 'Velocidad de lectura inicial',
    status: wpsStatus,
    measuredValue: `${wps.toFixed(1)} pal/s (${firstWords} pal.)`,
    recommendation:
      wpsStatus === 'pass'
        ? 'Ritmo de lectura cómodo en pantalla móvil.'
        : wps > 4.0
          ? 'Texto demasiado denso para leer en 0–3 s; acorta la frase gancho a 7–10 palabras.'
          : 'Añade una frase gancho directa de 7–10 palabras al inicio.',
  });

  return {
    partIndex: partIdx,
    partLabel: `Parte ${partIdx + 1}`,
    passedCount: checks.filter((c) => c.status === 'pass').length,
    warnCount: checks.filter((c) => c.status === 'warn').length,
    failCount: checks.filter((c) => c.status === 'fail').length,
    checks,
    semanticNote:
      'Auditoría estrictamente técnica (tiempos, cortes, subtítulos y audio). La evaluación creativa y narrativa del gancho corresponde a la IA externa.',
  };
}

/* -------------------------------------------------------------------------- */
/* 5. RETENTION ENGINE — TECHNICAL RHYTHM & PACING AUDITOR                    */
/* -------------------------------------------------------------------------- */

export interface RetentionIssue {
  code: string;
  severity: 'error' | 'warning' | 'info';
  partIndex: number;
  sceneId?: string;
  message: string;
  suggestedAction: string;
}

export interface RetentionAuditReport {
  profileId: ViralEditingProfileId;
  profileName: string;
  totalDurationSec: number;
  totalShots: number;
  cutsPerMinute: number;
  avgShotDurationSec: number;
  maxShotDurationSec: number;
  narrationRatioPct: number;
  clipRatioPct: number;
  staticShotsCount: number;
  repeatedFragmentsCount: number;
  fastSubtitleScenesCount: number;
  issues: RetentionIssue[];
  disclaimer: string;
}

export function evaluateRetentionMetrics(opts: {
  scenes: CineStudioSceneClip[];
  profileId: ViralEditingProfileId;
  syncConfidence?: number;
  srtOffsetMs?: number;
}): RetentionAuditReport {
  const profile = getViralEditingProfile(opts.profileId);
  const issues: RetentionIssue[] = [];
  const shotDurations: number[] = [];
  let totalDur = 0;
  let narratorDur = 0;
  let clipDur = 0;
  let staticShotsCount = 0;
  let repeatedFragmentsCount = 0;
  let fastSubtitleScenesCount = 0;

  const seenSourceBuckets = new Map<string, string>();
  let consecutiveNarrators = 0;
  let prevPartIdx = -1;

  for (const scene of opts.scenes) {
    if (scene.partIndex !== prevPartIdx) {
      consecutiveNarrators = 0;
      prevPartIdx = scene.partIndex;
    }

    const scDur = effectiveSceneDurSec(scene);
    totalDur += scDur;

    if (scene.keepOriginalDialogue) {
      clipDur += scDur;
      consecutiveNarrators = 0;
    } else {
      narratorDur += scDur;
      consecutiveNarrators += 1;
      if (consecutiveNarrators > profile.maxConsecutiveNarratorSegments) {
        issues.push({
          code: 'MONOTONOUS_NARRATION_STREAK',
          severity: 'warning',
          partIndex: scene.partIndex,
          sceneId: scene.id,
          message: `${consecutiveNarrators} segmentos seguidos de solo narrador sin diálogo original (límite del perfil ${profile.name}: ${profile.maxConsecutiveNarratorSegments}).`,
          suggestedAction: 'Intercala un clip breve (2.5–4s) con audio original para romper la monotonía.',
        });
      }
    }

    // Visual shots analysis
    const shots =
      Array.isArray(scene.visuals) && scene.visuals.length > 0
        ? scene.visuals.map((v) => ({
            startSec: v.startSec,
            endSec: v.endSec,
            dur: Math.max(0.3, (v.endSec - v.startSec) / Math.max(0.75, v.playbackRate || 1)),
            camera: v.camera || 'static',
            transition: v.transition || scene.transition,
            isFlashforward: Boolean(v.isFlashforward || scene.isFlashforward),
          }))
        : [
            {
              startSec: scene.sourceStartSec,
              endSec: scene.sourceStartSec + scDur,
              dur: scDur,
              camera: scene.cameraCue || 'static',
              transition: scene.transition,
              isFlashforward: Boolean(scene.isFlashforward),
            },
          ];

    for (const sh of shots) {
      shotDurations.push(sh.dur);
      if (sh.dur > profile.maxShotDurationSec) {
        issues.push({
          code: 'SHOT_TOO_LONG',
          severity: 'warning',
          partIndex: scene.partIndex,
          sceneId: scene.id,
          message: `Plano de ${sh.dur.toFixed(1)} s supera el máximo recomendado (${profile.maxShotDurationSec} s) para ${profile.name}.`,
          suggestedAction: 'Divide la toma en 2 planos distintos o acelera el cambio visual cada 2–3 s.',
        });
      }
      if (sh.camera === 'static' && sh.dur >= 2.6) {
        staticShotsCount += 1;
      }
      if (!sh.isFlashforward && !scene.allowReuse) {
        const bucket = `${Math.round(sh.startSec / 2)}_${Math.round(sh.endSec / 2)}`;
        if (seenSourceBuckets.has(bucket)) {
          repeatedFragmentsCount += 1;
          issues.push({
            code: 'REPEATED_SOURCE_FRAGMENT',
            severity: 'warning',
            partIndex: scene.partIndex,
            sceneId: scene.id,
            message: `Fragmento de película repetido (ya usado en ${seenSourceBuckets.get(bucket)}).`,
            suggestedAction: 'Sustituye por otro plano distinto para mantener variedad visual.',
          });
        } else {
          seenSourceBuckets.set(bucket, scene.id);
        }
      }
    }

    // Subtitle reading speed check
    const subText = (scene.subtitleText || scene.narrationText || '').trim();
    if (subText && scDur > 0) {
      const words = subText.split(/\s+/).filter(Boolean).length;
      const wps = words / scDur;
      const cps = subText.length / scDur;
      if (wps > 4.4 || cps > 24) {
        fastSubtitleScenesCount += 1;
        issues.push({
          code: 'SUBTITLES_TOO_FAST',
          severity: 'warning',
          partIndex: scene.partIndex,
          sceneId: scene.id,
          message: `Subtítulos demasiado rápidos (${wps.toFixed(1)} pal/s, ${Math.round(cps)} car/s).`,
          suggestedAction: 'Reduce el texto del narrador o amplía la duración del segmento.',
        });
      }
    }
  }

  const totalShots = shotDurations.length;
  const avgShot = totalShots > 0 ? shotDurations.reduce((a, b) => a + b, 0) / totalShots : 0;
  const maxShot = totalShots > 0 ? Math.max(...shotDurations) : 0;
  const cutsPerMinute = totalDur > 0 ? (totalShots / totalDur) * 60 : 0;
  const narPct = totalDur > 0 ? Math.round((narratorDur / totalDur) * 100) : 0;
  const clipPct = totalDur > 0 ? 100 - narPct : 0;

  if (totalShots >= 4) {
    const variance =
      shotDurations.reduce((acc, d) => acc + (d - avgShot) ** 2, 0) / totalShots;
    const stdDev = Math.sqrt(variance);
    if (stdDev < 0.28) {
      issues.push({
        code: 'MONOTONOUS_CUT_CADENCE',
        severity: 'info',
        partIndex: 0,
        message: `Cadencia de cortes muy uniforme (desviación ${stdDev.toFixed(2)} s).`,
        suggestedAction: 'Alterna planos breves de impacto (1.5s) con respiros cortos (3s) para ritmo orgánico.',
      });
    }
  }

  const expectedNarPct = Math.round(profile.targetNarrationRatio * 100);
  if (totalDur >= 15 && Math.abs(narPct - expectedNarPct) > 22) {
    issues.push({
      code: 'NARRATION_CLIP_IMBALANCE',
      severity: 'warning',
      partIndex: 0,
      message: `Balance narración/diálogo actual ${narPct}%/${clipPct}% alejado del objetivo ${expectedNarPct}%/${100 - expectedNarPct}% del perfil ${profile.name}.`,
      suggestedAction: 'Equilibra segmentos de narración con bloques de diálogo original.',
    });
  }

  if (staticShotsCount >= Math.max(3, Math.ceil(totalShots * 0.45))) {
    issues.push({
      code: 'HIGH_STATIC_SHOTS_RATIO',
      severity: 'warning',
      partIndex: 0,
      message: `${staticShotsCount} de ${totalShots} planos largos son completamente estáticos.`,
      suggestedAction: 'Aplica slow_zoom_in o smart_follow para mantener movimiento visual continuo.',
    });
  }

  if (typeof opts.syncConfidence === 'number' && opts.syncConfidence < 0.55) {
    issues.push({
      code: 'LOW_AV_SYNC_CONFIDENCE',
      severity: 'error',
      partIndex: 0,
      message: `Confianza de sincronización SRT↔Audio baja (${Math.round(opts.syncConfidence * 100)}%).`,
      suggestedAction: 'Ejecuta la calibración automática de 2 puntos antes de exportar.',
    });
  }

  return {
    profileId: profile.id,
    profileName: profile.name,
    totalDurationSec: Number(totalDur.toFixed(1)),
    totalShots,
    cutsPerMinute: Number(cutsPerMinute.toFixed(1)),
    avgShotDurationSec: Number(avgShot.toFixed(2)),
    maxShotDurationSec: Number(maxShot.toFixed(2)),
    narrationRatioPct: narPct,
    clipRatioPct: clipPct,
    staticShotsCount,
    repeatedFragmentsCount,
    fastSubtitleScenesCount,
    issues,
    disclaimer:
      'Métricas técnicas deterministas sobre ritmo, cortes y sincronización. No representan una predicción ni probabilidad de viralización real.',
  };
}

/* -------------------------------------------------------------------------- */
/* 8. SAFE ZONE & PRE-PUBLISH QUALITY CONTROL                                 */
/* -------------------------------------------------------------------------- */

export interface PrePublishQaReport {
  platform: ViralPlatformSafeZone;
  readyToPublish: boolean;
  passedCount: number;
  warnCount: number;
  failCount: number;
  checks: TechnicalCheckItem[];
}

export function evaluateSafeZoneAndQualityReport(opts: {
  platform: ViralPlatformSafeZone;
  resolution: CineStudioResolution;
  reframeMode: CineStudioReframeMode;
  subtitlePreset: CineStudioSubtitlePreset;
  captionPosition?: 'lower_middle' | 'center' | 'bottom_safe' | 'upper_middle';
  respectSafeZone?: boolean;
  targetPartDurationSec?: number;
  actualPartDurationSec?: number;
  syncConfidence?: number;
  postRenderQc?: CineStudioPostRenderPartQc;
}): PrePublishQaReport {
  const checks: TechnicalCheckItem[] = [];
  const respectSafeZone = opts.respectSafeZone !== false;
  const pos = opts.captionPosition || 'lower_middle';

  // 1. Subtitles covered by platform buttons
  const overlapRisk =
    opts.subtitlePreset !== 'none' &&
    (!respectSafeZone || (opts.platform === 'tiktok' && pos === 'bottom_safe'));
  checks.push({
    id: 'safe_zone_buttons',
    label: 'Subtítulos libres de botones UI',
    status: overlapRisk ? 'fail' : 'pass',
    measuredValue: overlapRisk ? `Riesgo en ${opts.platform.toUpperCase()}` : 'Dentro de zona segura',
    recommendation: overlapRisk
      ? 'Activa Zona Segura y coloca subtítulos en centro o tercio medio-bajo (encima del 30% inferior en TikTok).'
      : 'Los subtítulos quedan fuera de los iconos laterales y la descripción inferior.',
  });

  // 2. Resolution check
  const resOk = opts.resolution === '720p' || opts.resolution === '1080p';
  checks.push({
    id: 'resolution_vertical',
    label: 'Resolución vertical 9:16',
    status: resOk ? 'pass' : 'warn',
    measuredValue: opts.resolution === '1080p' ? '1080×1920' : opts.resolution === '720p' ? '720×1280' : opts.resolution,
    recommendation: resOk
      ? 'Resolución vertical HD compatible con TikTok, Reels y Shorts.'
      : 'Usa 720×1280 o 1080×1920 para evitar re-compresión agresiva.',
  });

  // 3. Unnecessary black bars
  const hasBlackBars = opts.reframeMode === 'letterbox_black';
  checks.push({
    id: 'black_bars',
    label: 'Barras negras innecesarias',
    status: hasBlackBars ? 'warn' : 'pass',
    measuredValue: opts.reframeMode,
    recommendation: hasBlackBars
      ? 'Cambia de letterbox_black a letterbox_blur o cinematic_hybrid para aprovechar toda la pantalla 9:16.'
      : 'Encuadre aprovecha el lienzo vertical sin franjas negras planas.',
  });

  // 4. Black frames & freeze frames from post-render QC
  if (opts.postRenderQc) {
    checks.push({
      id: 'black_frames',
      label: 'Fotogramas negros',
      status: opts.postRenderQc.blackFrameDetected ? 'fail' : 'pass',
      measuredValue: opts.postRenderQc.blackFrameDetected ? 'Detectados' : '0 detectados',
      recommendation: opts.postRenderQc.blackFrameDetected
        ? 'Ajusta el punto de entrada/salida de la escena para eliminar fotogramas negros.'
        : 'Sin fotogramas negros en el render.',
    });
    checks.push({
      id: 'freeze_frames',
      label: 'Congelaciones de imagen',
      status: opts.postRenderQc.freezeDetected ? 'fail' : 'pass',
      measuredValue: opts.postRenderQc.freezeDetected ? 'Detectadas' : 'Fluido',
      recommendation: opts.postRenderQc.freezeDetected
        ? 'Revisa la fuente de vídeo o reduce la velocidad de corte en escenas congeladas.'
        : 'Sin congelaciones detectadas.',
    });
    const peakOk =
      typeof opts.postRenderQc.measuredTruePeakDb === 'number'
        ? opts.postRenderQc.measuredTruePeakDb <= -0.9
        : true;
    const lufsOk =
      typeof opts.postRenderQc.measuredLufs === 'number'
        ? opts.postRenderQc.measuredLufs >= -15.8 && opts.postRenderQc.measuredLufs <= -12.2
        : true;
    checks.push({
      id: 'audio_loudness',
      label: 'Audio (-14 LUFS / <= -1 dBTP)',
      status: !peakOk ? 'fail' : lufsOk ? 'pass' : 'warn',
      measuredValue:
        typeof opts.postRenderQc.measuredLufs === 'number'
          ? `${opts.postRenderQc.measuredLufs.toFixed(1)} LUFS · ${opts.postRenderQc.measuredTruePeakDb?.toFixed(1) ?? '-1.0'} dBTP`
          : 'Objetivo -14 LUFS',
      recommendation:
        peakOk && lufsOk
          ? 'Sonoridad normalizada lista para plataformas móviles sin clipping.'
          : 'Activa normalización -14 LUFS con limitador True Peak a -1 dBTP.',
    });
  } else {
    checks.push({
      id: 'audio_target',
      label: 'Normalización de audio',
      status: 'pass',
      measuredValue: '-14 LUFS · -1 dBTP (pipeline)',
      recommendation: 'El motor aplicará normalización -14 LUFS y True Peak -1 dBTP al exportar.',
    });
  }

  // 5. Duration compliance
  if (typeof opts.actualPartDurationSec === 'number' && opts.actualPartDurationSec > 0) {
    const target = opts.targetPartDurationSec || 55;
    const diff = Math.abs(opts.actualPartDurationSec - target);
    checks.push({
      id: 'duration_compliance',
      label: 'Duración objetivo',
      status: opts.actualPartDurationSec < 12 ? 'fail' : diff <= 8 ? 'pass' : 'warn',
      measuredValue: `${opts.actualPartDurationSec.toFixed(1)} s (obj. ~${target} s)`,
      recommendation:
        diff <= 8
          ? 'Duración alineada con el formato seleccionado.'
          : 'Ajusta el número de segmentos para acercarte al rango objetivo.',
    });
  }

  // 6. Sync confidence
  if (typeof opts.syncConfidence === 'number') {
    checks.push({
      id: 'av_sync',
      label: 'Sincronización SRT ↔ Vídeo',
      status: opts.syncConfidence >= 0.7 ? 'pass' : opts.syncConfidence >= 0.45 ? 'warn' : 'fail',
      measuredValue: `${Math.round(opts.syncConfidence * 100)}%`,
      recommendation:
        opts.syncConfidence >= 0.7
          ? 'Alineación temporal verificada.'
          : 'Recalibra el offset SRT antes de renderizar la versión definitiva.',
    });
  }

  const failCount = checks.filter((c) => c.status === 'fail').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const passedCount = checks.filter((c) => c.status === 'pass').length;

  return {
    platform: opts.platform,
    readyToPublish: failCount === 0,
    passedCount,
    warnCount,
    failCount,
    checks,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. TREND RADAR TYPES (REAL SOURCES ONLY)                                   */
/* -------------------------------------------------------------------------- */

export interface TrendSourceStatus {
  id: 'tmdb' | 'google_trends' | 'apple_music' | 'tiktok_creative_center';
  name: string;
  available: boolean;
  mode: 'live' | 'cached' | 'protected_portal' | 'unavailable';
  fetchedAt: string;
  itemCount: number;
  note: string;
  officialUrl?: string;
}

export interface TrendingMovieOrSeriesItem {
  id: string;
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  originalTitle?: string;
  year?: string;
  poster?: string;
  popularity: number;
  voteAverage: number;
  genres: string[];
  overview: string;
}

export interface TrendingKeywordItem {
  keyword: string;
  trafficLabel?: string;
  source: 'google_trends' | 'tmdb' | 'manual_tiktok_cc';
  category: 'cinema' | 'general_entertainment' | 'hashtag';
  publishedAt?: string;
}

export interface TrendingAudioRefItem {
  id: string;
  title: string;
  artist: string;
  rank: number;
  genre?: string;
  source: 'apple_music_charts' | 'manual_tiktok_cc';
  url?: string;
  licenseNotice: string;
}

export interface ViralTrendSnapshot {
  region: ViralTrendRegion;
  language: string;
  fetchedAt: string;
  fromCache: boolean;
  sources: TrendSourceStatus[];
  moviesAndSeries: TrendingMovieOrSeriesItem[];
  keywords: TrendingKeywordItem[];
  hashtags: Array<{ tag: string; source: string; trafficLabel?: string }>;
  audios: TrendingAudioRefItem[];
  cinemaThemes: Array<{ theme: string; count: number }>;
}

/* -------------------------------------------------------------------------- */
/* 6. SEO STUDIO — COPYABLE PACKAGE BUILDER                                   */
/* -------------------------------------------------------------------------- */

export interface SeoStudioCopyPackage {
  itemLabel: string;
  title: string;
  description: string;
  hashtags: string[];
  keywords: string[];
  pinnedComment: string;
  revealComment?: string;
  partNumberLabel: string;
  coverText: string;
  publishSuggestions: string[];
}

export function buildSeoStudioPackage(opts: {
  movieTitle: string;
  year?: string;
  partNumber?: number;
  totalParts?: number;
  isViralClip?: boolean;
  hookTitle?: string;
  description?: string;
  hashtags?: string[];
  pinnedComment?: string;
  revealComment?: string;
  hideMovieTitleInSeo?: boolean;
  trends?: ViralTrendSnapshot | null;
}): SeoStudioCopyPackage {
  const partLabel = opts.isViralClip
    ? 'Clip viral independiente'
    : `Parte ${opts.partNumber || 1}${opts.totalParts ? ` / ${opts.totalParts}` : ''}`;

  const rawHook = (opts.hookTitle || '').trim();
  const title = rawHook || (opts.hideMovieTitleInSeo ? 'Esta escena lo cambió todo' : `${opts.movieTitle}${opts.year ? ` (${opts.year})` : ''}`);

  const baseHashtags = (opts.hashtags || [])
    .map((h) => (h.startsWith('#') ? h : `#${h.replace(/\s+/g, '')}`))
    .filter((h) => h.length > 2);

  const trendTags = (opts.trends?.hashtags || [])
    .slice(0, 4)
    .map((t) => (t.tag.startsWith('#') ? t.tag : `#${t.tag}`));

  const mergedHashtags = Array.from(
    new Set([
      ...baseHashtags,
      ...trendTags,
      '#cine',
      '#peliculas',
      '#resumenesdepeliculas',
      '#tiktokcine',
    ])
  ).slice(0, 8);

  const trendKeywords = (opts.trends?.keywords || []).slice(0, 6).map((k) => k.keyword);
  const keywords = Array.from(
    new Set([
      ...(opts.hideMovieTitleInSeo ? [] : [opts.movieTitle, `${opts.movieTitle} resumen`]),
      'resumen de películas',
      'escenas de cine',
      ...trendKeywords,
    ])
  ).slice(0, 8);

  const description =
    (opts.description || '').trim() ||
    (opts.hideMovieTitleInSeo
      ? `${title}. ¿Sabes qué película es? Dímelo en comentarios.`
      : `${opts.movieTitle}: ${title}.`);

  const pinnedComment =
    (opts.pinnedComment || '').trim() ||
    (opts.hideMovieTitleInSeo
      ? '¿Quieres el nombre de la película? Comenta "NOMBRE" y revisa las respuestas.'
      : `¿Qué harías tú en esta situación? ${opts.isViralClip ? '' : 'Sigue para la siguiente parte.'}`.trim());

  const coverText = (rawHook || title).toUpperCase().slice(0, 42);

  const publishSuggestions: string[] = [];
  if (opts.hideMovieTitleInSeo) {
    publishSuggestions.push(
      'Estrategia título oculto activa: publica el comentario de revelación 2–4 horas después si crece el hilo de preguntas.'
    );
  } else {
    publishSuggestions.push(
      'Estrategia SEO directa activa: mantén el título visible en portada y descripción para búsquedas orgánicas.'
    );
  }
  if (!opts.isViralClip && (opts.totalParts || 0) > 1) {
    publishSuggestions.push(
      `Serie de ${opts.totalParts} partes: agrupa en una Lista de reproducción de TikTok y espera 4–12 h entre partes.`
    );
  }
  if (opts.trends && opts.trends.hashtags.length > 0) {
    publishSuggestions.push(
      `Hashtags sincronizados con datos reales de ${opts.trends.region} (${opts.trends.fetchedAt.slice(0, 10)}).`
    );
  }

  return {
    itemLabel: partLabel,
    title,
    description,
    hashtags: mergedHashtags,
    keywords,
    pinnedComment,
    ...(opts.revealComment ? { revealComment: opts.revealComment } : {}),
    partNumberLabel: partLabel,
    coverText,
    publishSuggestions,
  };
}

/* -------------------------------------------------------------------------- */
/* 9. PERFORMANCE TRACKER — REAL ACCOUNT METRICS & INSIGHTS                   */
/* -------------------------------------------------------------------------- */

export interface PublishedVideoMetricEntry {
  id: string;
  publishedAt: string;
  platform: 'tiktok' | 'reels' | 'shorts';
  movieTitle: string;
  formatType: 'recap_part' | 'viral_clip';
  partNumber?: number;
  durationSec: number;
  editingProfileId: ViralEditingProfileId;
  captionPreset: CineStudioSubtitlePreset;
  hookText: string;
  hashtags: string[];
  views: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  avgWatchTimeSec: number;
  completionRatePct: number;
  followersGained: number;
  notes?: string;
}

export interface PerformanceGroupSummary {
  key: string;
  label: string;
  videosCount: number;
  avgViews: number;
  avgCompletionRatePct: number;
  avgWatchTimeSec: number;
  engagementRatePct: number;
  avgFollowersGained: number;
}

export interface PerformanceInsightsReport {
  generatedAt: string;
  totalVideos: number;
  status: 'insufficient_data' | 'ready';
  totals: {
    views: number;
    likes: number;
    comments: number;
    shares: number;
    saves: number;
    followersGained: number;
    avgCompletionRatePct: number;
    avgWatchTimeSec: number;
  };
  byProfile: PerformanceGroupSummary[];
  byCaptionPreset: PerformanceGroupSummary[];
  byFormat: PerformanceGroupSummary[];
  byDurationBucket: PerformanceGroupSummary[];
  topWinningPatterns: string[];
}

function summarizeGroup(
  key: string,
  label: string,
  items: PublishedVideoMetricEntry[]
): PerformanceGroupSummary {
  const n = Math.max(1, items.length);
  const views = items.reduce((a, x) => a + x.views, 0);
  const eng = items.reduce((a, x) => a + x.likes + x.comments + x.shares + x.saves, 0);
  const comp = items.reduce((a, x) => a + x.completionRatePct, 0);
  const watch = items.reduce((a, x) => a + x.avgWatchTimeSec, 0);
  const follows = items.reduce((a, x) => a + x.followersGained, 0);
  return {
    key,
    label,
    videosCount: items.length,
    avgViews: Math.round(views / n),
    avgCompletionRatePct: Number((comp / n).toFixed(1)),
    avgWatchTimeSec: Number((watch / n).toFixed(1)),
    engagementRatePct: views > 0 ? Number(((eng / views) * 100).toFixed(2)) : 0,
    avgFollowersGained: Number((follows / n).toFixed(1)),
  };
}

function durationBucketForSec(sec: number): { key: string; label: string } {
  if (sec < 35) return { key: 'under_35s', label: '< 35 s (Clip corto)' };
  if (sec <= 62) return { key: '35_62s', label: '35–62 s (Sweet spot)' };
  if (sec <= 85) return { key: '63_85s', label: '63–85 s (Serie media)' };
  return { key: 'over_85s', label: '> 85 s (Largo)' };
}

export function computePerformanceInsights(
  entries: PublishedVideoMetricEntry[]
): PerformanceInsightsReport {
  const generatedAt = new Date().toISOString();
  if (entries.length === 0) {
    return {
      generatedAt,
      totalVideos: 0,
      status: 'insufficient_data',
      totals: {
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        followersGained: 0,
        avgCompletionRatePct: 0,
        avgWatchTimeSec: 0,
      },
      byProfile: [],
      byCaptionPreset: [],
      byFormat: [],
      byDurationBucket: [],
      topWinningPatterns: [
        'Aún no hay vídeos publicados registrados. Añade estadísticas reales para detectar qué formato funciona mejor en tu cuenta.',
      ],
    };
  }

  const totalViews = entries.reduce((a, x) => a + x.views, 0);
  const totalLikes = entries.reduce((a, x) => a + x.likes, 0);
  const totalComments = entries.reduce((a, x) => a + x.comments, 0);
  const totalShares = entries.reduce((a, x) => a + x.shares, 0);
  const totalSaves = entries.reduce((a, x) => a + x.saves, 0);
  const totalFollowers = entries.reduce((a, x) => a + x.followersGained, 0);
  const avgComp = entries.reduce((a, x) => a + x.completionRatePct, 0) / entries.length;
  const avgWatch = entries.reduce((a, x) => a + x.avgWatchTimeSec, 0) / entries.length;

  const groupBy = (
    fn: (entry: PublishedVideoMetricEntry) => { key: string; label: string }
  ): PerformanceGroupSummary[] => {
    const map = new Map<string, { label: string; items: PublishedVideoMetricEntry[] }>();
    for (const item of entries) {
      const g = fn(item);
      const bucket = map.get(g.key) || { label: g.label, items: [] };
      bucket.items.push(item);
      map.set(g.key, bucket);
    }
    return [...map.entries()]
      .map(([k, v]) => summarizeGroup(k, v.label, v.items))
      .sort((a, b) => b.avgViews - a.avgViews);
  };

  const byProfile = groupBy((e) => ({
    key: e.editingProfileId,
    label: getViralEditingProfile(e.editingProfileId).name,
  }));
  const byCaptionPreset = groupBy((e) => ({
    key: e.captionPreset,
    label: getCaptionStudioPresetSpec(e.captionPreset).name,
  }));
  const byFormat = groupBy((e) => ({
    key: e.formatType,
    label: e.formatType === 'viral_clip' ? 'Clips virales cortos' : 'Resumen por partes',
  }));
  const byDurationBucket = groupBy((e) => durationBucketForSec(e.durationSec));

  const topWinningPatterns: string[] = [];
  if (byProfile[0]) {
    topWinningPatterns.push(
      `Mejor perfil en tu cuenta: ${byProfile[0].label} (${byProfile[0].avgViews.toLocaleString('es-ES')} vistas medias · ${byProfile[0].avgCompletionRatePct}% finalización en ${byProfile[0].videosCount} vídeos).`
    );
  }
  if (byCaptionPreset[0]) {
    topWinningPatterns.push(
      `Mejor estilo de subtítulos: ${byCaptionPreset[0].label} (${byCaptionPreset[0].avgViews.toLocaleString('es-ES')} vistas medias).`
    );
  }
  if (byDurationBucket[0]) {
    topWinningPatterns.push(
      `Mejor duración real: ${byDurationBucket[0].label} (${byDurationBucket[0].avgCompletionRatePct}% finalización media).`
    );
  }

  return {
    generatedAt,
    totalVideos: entries.length,
    status: 'ready',
    totals: {
      views: totalViews,
      likes: totalLikes,
      comments: totalComments,
      shares: totalShares,
      saves: totalSaves,
      followersGained: totalFollowers,
      avgCompletionRatePct: Number(avgComp.toFixed(1)),
      avgWatchTimeSec: Number(avgWatch.toFixed(1)),
    },
    byProfile,
    byCaptionPreset,
    byFormat,
    byDurationBucket,
    topWinningPatterns,
  };
}

/* -------------------------------------------------------------------------- */
/* AUDITED GITHUB REFERENCE REPOSITORIES REGISTRY                             */
/* -------------------------------------------------------------------------- */

export interface AuditedRepoRecord {
  repo: string;
  url: string;
  license: string;
  language: string;
  status: 'adopted_pattern' | 'not_used_license_or_tos';
  summary: string;
}

export const AUDITED_REFERENCE_REPOS: AuditedRepoRecord[] = [
  {
    repo: 'Pranav-Conova/video-reverse-engineer',
    url: 'https://github.com/Pranav-Conova/video-reverse-engineer',
    license: 'MIT',
    language: 'Python',
    status: 'adopted_pattern',
    summary:
      'Patrón portado a TypeScript + FFmpeg nativo en Viral Analyzer (detección de cortes, silencios, LUFS y primeros 3s sin dependencias Python).',
  },
  {
    repo: 'neutral-Stage/remotion-captioneer',
    url: 'https://github.com/neutral-Stage/remotion-captioneer',
    license: 'MIT',
    language: 'TypeScript',
    status: 'adopted_pattern',
    summary:
      'Patrones de resaltado por palabra, colores de énfasis, Highlight Progresivo e Impact integrados en Caption Studio y motor ASS.',
  },
  {
    repo: 'francozanardi/pycaps',
    url: 'https://github.com/francozanardi/pycaps',
    license: 'MIT',
    language: 'Python',
    status: 'adopted_pattern',
    summary:
      'Sistema de presets visuales (MrBeast Style, Bounce, Minimal Premium) portado a TypeScript/ASS sin requerir Python ni navegador headless.',
  },
  {
    repo: 'remotion-dev/template-tiktok',
    url: 'https://github.com/remotion-dev/template-tiktok',
    license: 'Remotion License (no MIT)',
    language: 'TypeScript',
    status: 'adopted_pattern',
    summary:
      'Inspiración de agrupación por páginas y pop por palabra implementada con motor propio ASS + Motion (sin instalar Remotion comercial).',
  },
  {
    repo: 'davidteather/TikTok-Api',
    url: 'https://github.com/davidteather/TikTok-Api',
    license: 'MIT',
    language: 'Python',
    status: 'not_used_license_or_tos',
    summary:
      'Requiere Playwright + cookies ms_token no oficiales y se bloquea con facilidad. Sustituido por fuentes públicas estables (TMDB ES + Google Trends ES + Apple Music Charts ES + importación manual desde TikTok Creative Center).',
  },
  {
    repo: 'helenamerk/tiktok-trending-api',
    url: 'https://github.com/helenamerk/tiktok-trending-api',
    license: 'Sin licencia (NONE)',
    language: 'Shell',
    status: 'not_used_license_or_tos',
    summary: 'Sin licencia abierta declarada ni mantenimiento (0 estrellas); descartado por cumplimiento.',
  },
  {
    repo: 'o9ll/trending-audio-tracker',
    url: 'https://github.com/o9ll/trending-audio-tracker',
    license: 'Sin licencia (NONE)',
    language: 'N/A',
    status: 'not_used_license_or_tos',
    summary: 'Repositorio vacío sin licencia (0 estrellas); sustituido por Apple Music Official Charts RSS (España/LATAM) + referencia manual de Creative Center.',
  },
  {
    repo: 'WyattBlue/auto-editor',
    url: 'https://github.com/WyattBlue/auto-editor',
    license: 'Unlicense (dominio público)',
    language: 'Nim',
    status: 'adopted_pattern',
    summary:
      'Patrón de recorte de silencios con margen de seguridad (`--margin 0.15s`) portado a TypeScript puro (`computeAutoEditorJumpCutRanges`) sobre `silencedetect` de FFmpeg en Viral Analyzer.',
  },
  {
    repo: 'librosa/librosa',
    url: 'https://github.com/librosa/librosa',
    license: 'ISC',
    language: 'Python',
    status: 'adopted_pattern',
    summary:
      'Algoritmo de flujo de energía RMS, detección de onsets y estimación de BPM portado a TypeScript puro (`estimateBpmAndBeatMarkersFromPcm`) sobre PCM mono extraído por FFmpeg (sin instalar Python/NumPy).',
  },
  {
    repo: 'mifi/editly',
    url: 'https://github.com/mifi/editly',
    license: 'MIT',
    language: 'TypeScript',
    status: 'adopted_pattern',
    summary:
      'Referencia de especificación declarativa JSON de clips y transiciones. CineStudio Pro ya implementa su propio contrato declarativo JSON V3 directamente sobre FFmpeg nativo sin requerir WebGL/headless.',
  },
  {
    repo: 'motion-canvas/motion-canvas',
    url: 'https://github.com/motion-canvas/motion-canvas',
    license: 'MIT',
    language: 'TypeScript',
    status: 'not_used_license_or_tos',
    summary:
      'Excelente para animaciones vectoriales explicativas programáticas, pero no encaja en el flujo ligero de resúmenes cinematográficos (requeriría renderizador headless adicional).',
  },
  {
    repo: 'remotion-dev/remotion',
    url: 'https://github.com/remotion-dev/remotion',
    license: 'Remotion License (NOASSERTION, comercial >3 personas)',
    language: 'TypeScript',
    status: 'not_used_license_or_tos',
    summary:
      'Evitado como dependencia de servidor por licencia restrictiva y consumo de Chromium headless; se mantiene el motor nativo FFmpeg + ASS + previsualización React ligera.',
  },
];

/* -------------------------------------------------------------------------- */
/* HELPER: PROJECT QUICK AUDIT                                                */
/* -------------------------------------------------------------------------- */

export function buildRetentionGuidelinesPayload(profileId: ViralEditingProfileId) {
  const active = getViralEditingProfile(profileId);
  return {
    schemaVersion: '1.0',
    activeProfileId: active.id,
    activeProfile: active,
    allProfiles: VIRAL_EDITING_PROFILES.map((p) => ({
      id: p.id,
      name: p.name,
      targetPartDurationSec: p.targetPartDurationSec,
      avgShotDurationSec: p.avgShotDurationSec,
      maxShotDurationSec: p.maxShotDurationSec,
      cutsPerMinuteTarget: p.cutsPerMinuteTarget,
      targetNarrationRatio: p.targetNarrationRatio,
      targetClipRatio: p.targetClipRatio,
      recommendedCaptionPreset: p.recommendedCaptionPreset,
      recommendedEndingMode: p.recommendedEndingMode,
      rules: p.rules,
    })),
    universalRules: [
      '0–1.5s Climax-First / In Media Res: nunca abrir con logos, créditos ni frases lentas tipo "En esta película...".',
      'Regla de reset visual según el perfil activo (viral_fast: máximo 2.2s por plano): cambia plano, ángulo o movimiento de cámara.',
      'Subtítulos siempre dentro de zona segura móvil (sin tapar por botones ni descripción de TikTok/Reels/Shorts).',
      'Sin silencios muertos ni planos estáticos prolongados.',
      'Contenido transformativo: voz en off + edición dinámica + cortes breves con contexto narrativo.',
    ],
  };
}

export function buildCaptionPresetsPayload() {
  return {
    schemaVersion: '1.0',
    presetsCount: CAPTION_STUDIO_PRESETS.length,
    presets: CAPTION_STUDIO_PRESETS.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      maxWordsPerBlock: p.maxWordsPerBlock,
      maxLines: p.maxLines,
      uppercase: p.uppercase,
      primaryColor: p.primaryColor,
      activeColor: p.activeColor,
      animation: p.animation,
      safeZonePosition: p.safeZonePosition,
    })),
  };
}

export function extractProjectHookAndRetentionSnapshot(
  project: CineStudioProject,
  profileId: ViralEditingProfileId
): {
  hook: HookCheckReport;
  retention: RetentionAuditReport;
  qa: PrePublishQaReport;
} {
  const firstQc = project.errorReport?.postRenderQc?.[0];
  const hook = evaluateHookWindow({
    scenes: project.scenes || [],
    partIndex: 0,
    subtitlePreset: project.subtitlePreset,
    coldOpenNoSubsSec: project.coldOpenNoSubsSec,
    postRenderQc: firstQc,
  });
  const retention = evaluateRetentionMetrics({
    scenes: project.scenes || [],
    profileId,
    syncConfidence: project.syncConfidence,
    srtOffsetMs: project.srtOffsetMs,
  });
  const qa = evaluateSafeZoneAndQualityReport({
    platform: project.captionsConfig?.safeZone || 'tiktok',
    resolution: project.resolution,
    reframeMode: project.reframeMode,
    subtitlePreset: project.subtitlePreset,
    captionPosition: project.captionsConfig?.position,
    respectSafeZone: project.captionsConfig?.respectSafeZone,
    targetPartDurationSec: getViralEditingProfile(profileId).targetPartDurationSec,
    actualPartDurationSec: project.outputs?.parts?.[0]?.durationSec,
    syncConfidence: project.syncConfidence,
    postRenderQc: firstQc,
  });
  return { hook, retention, qa };
}

/* -------------------------------------------------------------------------- */
/* AUTO-EDITOR (UNLICENSE) & LIBROSA (ISC) PURE-TS ALGORITHMIC PORTS          */
/* -------------------------------------------------------------------------- */

/**
 * Ported concept from WyattBlue/auto-editor (Unlicense):
 * Converts FFmpeg silencedetect intervals into margin-padded kept ranges so jump-cuts
 * preserve natural breath attack/decay before and after speech.
 */
export function computeAutoEditorJumpCutRanges(opts: {
  durationSec: number;
  silenceIntervals: Array<{ startSec: number; endSec: number }>;
  marginSec?: number;
  minRemovedSilenceSec?: number;
}): AutoEditorJumpCutPlan {
  const durationSec = Math.max(0.5, Number.isFinite(opts.durationSec) ? opts.durationSec : 0.5);
  const marginSec = Math.max(0, Math.min(0.6, opts.marginSec ?? 0.15));
  const minRemovedSilenceSec = Math.max(0.1, opts.minRemovedSilenceSec ?? 0.35);

  const removable = opts.silenceIntervals
    .map((interval) => ({
      start: Math.max(0, Math.min(durationSec, interval.startSec + marginSec)),
      end: Math.max(0, Math.min(durationSec, interval.endSec - marginSec)),
    }))
    .filter((iv) => iv.end - iv.start >= minRemovedSilenceSec)
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const iv of removable) {
    const prev = merged[merged.length - 1];
    if (prev && iv.start <= prev.end + 0.05) {
      prev.end = Math.max(prev.end, iv.end);
    } else {
      merged.push({ ...iv });
    }
  }

  const keptRanges: AutoEditorKeptRange[] = [];
  let cursor = 0;
  let removedSilenceSec = 0;

  for (const cut of merged) {
    if (cut.start > cursor + 0.05) {
      keptRanges.push({
        startSec: Number(cursor.toFixed(2)),
        endSec: Number(cut.start.toFixed(2)),
        durationSec: Number((cut.start - cursor).toFixed(2)),
      });
    }
    removedSilenceSec += Math.max(0, cut.end - cut.start);
    cursor = cut.end;
  }

  if (durationSec > cursor + 0.05) {
    keptRanges.push({
      startSec: Number(cursor.toFixed(2)),
      endSec: Number(durationSec.toFixed(2)),
      durationSec: Number((durationSec - cursor).toFixed(2)),
    });
  }

  if (keptRanges.length === 0) {
    keptRanges.push({
      startSec: 0,
      endSec: Number(durationSec.toFixed(2)),
      durationSec: Number(durationSec.toFixed(2)),
    });
  }

  return {
    marginSec: Number(marginSec.toFixed(2)),
    keptRanges: keptRanges.slice(0, 120),
    removedSilenceSec: Number(removedSilenceSec.toFixed(2)),
    savedPct: Number(Math.min(100, (removedSilenceSec / durationSec) * 100).toFixed(1)),
    cutCount: merged.length,
  };
}

/**
 * Ported concept from librosa/librosa (ISC) onset strength & tempo estimation:
 * Computes short-time RMS energy flux from mono PCM samples (Float32Array in [-1, 1]),
 * extracts transient onset peaks, and estimates dominant BPM in [65, 175].
 */
export function estimateBpmAndBeatMarkersFromPcm(opts: {
  samples: Float32Array;
  sampleRate: number;
  maxBeats?: number;
}): AudioBeatAnalysisResult {
  const sampleRate = Math.max(1000, opts.sampleRate || 11025);
  const maxBeats = Math.max(8, Math.min(160, opts.maxBeats ?? 80));
  const hopSize = Math.max(128, Math.round(sampleRate * 0.02)); // 20 ms hop
  const frameCount = Math.floor(opts.samples.length / hopSize);

  if (frameCount < 25) {
    return {
      estimatedBpm: null,
      beatTimestampsSec: [],
      onsetCount: 0,
      meanRmsEnergy: 0,
    };
  }

  const rms = new Float32Array(frameCount);
  let rmsSum = 0;
  for (let f = 0; f < frameCount; f += 1) {
    let sq = 0;
    const offset = f * hopSize;
    for (let i = 0; i < hopSize; i += 1) {
      const s = opts.samples[offset + i] ?? 0;
      sq += s * s;
    }
    const val = Math.sqrt(sq / hopSize);
    rms[f] = val;
    rmsSum += val;
  }

  const meanRmsEnergy = rmsSum / frameCount;
  if (meanRmsEnergy < 0.004) {
    return {
      estimatedBpm: null,
      beatTimestampsSec: [],
      onsetCount: 0,
      meanRmsEnergy: Number(meanRmsEnergy.toFixed(5)),
    };
  }

  // Half-wave rectified RMS onset novelty envelope
  const novelty = new Float32Array(frameCount);
  for (let f = 1; f < frameCount; f += 1) {
    const diff = (rms[f] ?? 0) - (rms[f - 1] ?? 0);
    novelty[f] = diff > 0 ? diff : 0;
  }

  // Adaptive local mean threshold + peak picking (~220 ms min gap)
  const minGapFrames = Math.max(3, Math.round(0.22 / (hopSize / sampleRate)));
  const winHalf = 10;
  const onsetFrames: number[] = [];
  for (let f = 1; f < frameCount - 1; f += 1) {
    const v = novelty[f] ?? 0;
    if (v < (novelty[f - 1] ?? 0) || v <= (novelty[f + 1] ?? 0)) continue;
    const start = Math.max(0, f - winHalf);
    const end = Math.min(frameCount - 1, f + winHalf);
    let localSum = 0;
    for (let k = start; k <= end; k += 1) localSum += novelty[k] ?? 0;
    const localMean = localSum / (end - start + 1);
    const threshold = Math.max(meanRmsEnergy * 0.14, localMean * 1.45);
    if (v >= threshold) {
      const prev = onsetFrames[onsetFrames.length - 1];
      if (prev === undefined || f - prev >= minGapFrames) {
        onsetFrames.push(f);
      }
    }
  }

  const beatTimestampsSec = onsetFrames
    .slice(0, maxBeats)
    .map((f) => Number(((f * hopSize) / sampleRate).toFixed(2)));

  if (onsetFrames.length < 4) {
    return {
      estimatedBpm: null,
      beatTimestampsSec,
      onsetCount: onsetFrames.length,
      meanRmsEnergy: Number(meanRmsEnergy.toFixed(5)),
    };
  }

  // Inter-onset interval histogram folded into [65, 175] BPM (2-BPM bins)
  const bins = new Map<number, number>();
  for (let i = 1; i < onsetFrames.length; i += 1) {
    const dtSec = ((onsetFrames[i] - onsetFrames[i - 1]) * hopSize) / sampleRate;
    if (dtSec <= 0.15 || dtSec > 2.5) continue;
    let bpm = 60 / dtSec;
    while (bpm < 65) bpm *= 2;
    while (bpm > 175) bpm /= 2;
    const bucket = Math.round(bpm / 2) * 2;
    bins.set(bucket, (bins.get(bucket) ?? 0) + 1);
  }

  let bestBpm: number | null = null;
  let bestCount = 0;
  for (const [bucket, count] of bins.entries()) {
    if (count > bestCount) {
      bestCount = count;
      bestBpm = bucket;
    }
  }

  return {
    estimatedBpm: bestBpm !== null && bestCount >= 2 ? bestBpm : null,
    beatTimestampsSec,
    onsetCount: onsetFrames.length,
    meanRmsEnergy: Number(meanRmsEnergy.toFixed(5)),
  };
}
