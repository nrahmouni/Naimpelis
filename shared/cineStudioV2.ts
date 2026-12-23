/**
 * @module shared/cineStudioV2
 * @description CineStudio Pro 2.0 JSON Schema definition, V1-to-V2 compatibility adapter,
 * camera anti-monotony optimizer, and bidirectional JSON Error & QC Report builder.
 * Pure TypeScript, zero eval, zero internal narrative AI.
 */
import type {
  CineStudioCameraMode,
  CineStudioCliffhangerMode,
  CineStudioColorGrade,
  CineStudioEmotion,
  CineStudioErrorReport,
  CineStudioErrorReportIssue,
  CineStudioPostRenderPartQc,
  CineStudioReframeMode,
  CineStudioSceneClip,
  CineStudioSubtitlePreset,
  CineStudioTransition,
} from './cineStudioTypes';

export const CINESTUDIO_V2_SCHEMA_VERSION = '2.0' as const;

export type CineStudioV2Framing =
  | 'cinematic_hybrid'
  | 'smart_crop'
  | 'full_vertical'
  | 'blurred_background'
  | 'original_cinema';

export interface CineStudioV2VisualShot {
  start: string;
  end: string;
  camera?: string;
  framing?: CineStudioV2Framing | string;
  transition?: string;
  visualIntent?: string;
}

export interface CineStudioV2ClipSegment {
  id?: string;
  type: 'clip';
  start: string;
  end: string;
  dialogue?: string;
  reason?: string;
  emotion?: string;
  camera?: string;
  framing?: CineStudioV2Framing | string;
  transition?: string;
  audioMode?: string;
}

export interface CineStudioV2NarratorSegment {
  id?: string;
  type: 'narrator';
  start?: string;
  end?: string;
  text?: string;
  emotion?: CineStudioEmotion;
  emphasisWords?: string[];
  camera?: string;
  framing?: CineStudioV2Framing | string;
  transition?: string;
  visuals?: CineStudioV2VisualShot[];
}

export type CineStudioV2Segment = CineStudioV2ClipSegment | CineStudioV2NarratorSegment;

export interface CineStudioV2Script {
  schemaVersion?: '1.0' | '2.0';
  movie?: string;
  year?: string | number;
  language?: string;
  style?: {
    aspectRatio?: '16:9' | '9:16' | '1:1';
    resolution?: string | { width?: number; height?: number };
    framing?: CineStudioV2Framing | string;
    captions?: string;
    colorGrade?: CineStudioColorGrade;
    safeZone?: string;
  };
  voice?: {
    language?: string;
    voiceId?: string;
    style?: string;
    speed?: number;
    fitMode?: 'adaptive' | 'strict';
  };
  audio?: {
    narratorVolume?: number;
    originalDuringNarration?: number;
    originalDuringClips?: number;
    normalizeLUFS?: number;
  };
  export?: {
    separateParts?: boolean;
    includeCombinedVideo?: boolean;
    generateZip?: boolean;
    showPartNumber?: boolean;
    showMovieTitle?: boolean;
    cliffhangerMode?: string;
  };
  parts?: Array<{
    part?: number;
    hookTitle?: string;
    targetDuration?: number;
    segments?: CineStudioV2Segment[];
    cliffhanger?: string | { text?: string; mode?: string };
    tiktok?: {
      description?: string;
      hashtags?: string[];
      pinnedComment?: string;
    };
  }>;
}

export const ALLOWED_EMOTIONS: readonly CineStudioEmotion[] = [
  'neutral',
  'intrigue',
  'tension',
  'sadness',
  'surprise',
  'urgency',
  'emotional',
  'dramatic',
] as const;

export const ALLOWED_CAMERA_MODES: readonly CineStudioCameraMode[] = [
  'static',
  'slow_zoom',
  'slow_zoom_in',
  'slow_zoom_out',
  'pan_center',
  'pan_left',
  'pan_right',
  'smart_follow',
  'detail_focus',
  'auto',
] as const;

export const CINESTUDIO_V2_JSON_SCHEMA: Record<string, unknown> = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://cinestudio.pro/schemas/recap-v2.schema.json',
  title: 'CineStudio Pro 2.0 External AI Recap Script',
  type: 'object',
  required: ['parts'],
  properties: {
    schemaVersion: { type: 'string', enum: ['1.0', '2.0'], default: '2.0' },
    movie: { type: 'string', minLength: 1, maxLength: 140 },
    year: { type: ['string', 'integer'] },
    language: { type: 'string', examples: ['es-ES', 'es-419', 'en-US'] },
    style: {
      type: 'object',
      properties: {
        aspectLayout: {
          type: 'string',
          enum: [
            'cinematic_hybrid',
            'smart_crop',
            'full_vertical',
            'blurred_background',
            'original_cinema',
            '9:16_centered_black_bars',
            '9:16_smart_pan',
            '9:16_letterbox_blur',
          ],
          default: 'cinematic_hybrid',
        },
        captionStyle: {
          type: 'string',
          enum: [
            'dynamic_karaoke',
            'cinematic_bold',
            'single_word_flash',
            'minimal_clean',
            'viral_karaoke',
            'cinema_minimal',
            'none',
          ],
          default: 'dynamic_karaoke',
        },
        resolution: {
          type: 'object',
          properties: {
            width: { type: 'integer', enum: [720, 1080] },
            height: { type: 'integer', enum: [1280, 1920] },
          },
        },
        safeZone: { type: 'string', enum: ['tiktok', 'reels', 'shorts', 'clean'] },
        colorPreset: {
          type: 'string',
          enum: ['original', 'none', 'teal_orange', 'dark_thriller', 'vibrant_hdr', 'retro_vhs', 'topaz_4k_crisp'],
        },
        showMovieTitle: { type: 'boolean', default: false },
        showPartNumber: { type: 'boolean', default: true },
        showProgressBar: { type: 'boolean', default: false },
      },
    },
    voice: {
      type: 'object',
      properties: {
        language: { type: 'string', default: 'es-ES' },
        voiceId: { type: 'string' },
        style: { type: 'string', enum: ['storytelling', 'dramatic', 'fast', 'calm'] },
        speed: { type: 'number', minimum: 0.85, maximum: 1.25, default: 1.06 },
        fitMode: { type: 'string', enum: ['adaptive', 'strict'] },
      },
    },
    audio: {
      type: 'object',
      properties: {
        narratorVolume: { type: 'number', minimum: 0.5, maximum: 1.5, default: 1.0 },
        originalDuringNarration: { type: 'number', minimum: 0.0, maximum: 0.6, default: 0.16 },
        originalDuringClips: { type: 'number', minimum: 0.5, maximum: 1.3, default: 1.0 },
        dynamicDucking: { type: 'boolean', default: true },
        targetLufs: { type: 'number', minimum: -20, maximum: -10, default: -14 },
        truePeakDb: { type: 'number', minimum: -3, maximum: 0, default: -1 },
      },
    },
    export: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['mp4'], default: 'mp4' },
        codec: { type: 'string', enum: ['h264'], default: 'h264' },
        separateParts: { type: 'boolean', default: true },
        combinedVideo: { type: 'boolean', default: false },
        createZip: { type: 'boolean', default: true },
      },
    },
    parts: {
      type: 'array',
      minItems: 1,
      maxItems: 6,
      items: {
        type: 'object',
        required: ['part', 'segments'],
        properties: {
          part: { type: 'integer', minimum: 1, maximum: 6 },
          hookTitle: { type: 'string', maxLength: 100 },
          targetDuration: { type: 'number', minimum: 25, maximum: 180 },
          cliffhanger: {
            oneOf: [
              { type: 'string', maxLength: 180 },
              {
                type: 'object',
                properties: {
                  text: { type: 'string', maxLength: 180 },
                  mode: { type: 'string', enum: ['metadata', 'overlay', 'narrator', 'none'] },
                },
              },
            ],
          },
          tiktok: {
            type: 'object',
            description: 'Ready-to-paste TikTok SEO copy for this part (description, targeted hashtags, and optional pinned search comment).',
            properties: {
              hook: { type: 'string', maxLength: 120 },
              description: { type: 'string', maxLength: 360 },
              hashtags: {
                type: 'array',
                minItems: 4,
                maxItems: 10,
                items: { type: 'string', maxLength: 42 },
              },
              pinnedComment: { type: 'string', maxLength: 180 },
            },
          },
          segments: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['type'],
              properties: {
                id: { type: 'string', maxLength: 48 },
                type: { type: 'string', enum: ['narrator', 'clip'] },
                start: { type: 'string', description: 'HH:MM:SS or HH:MM:SS.mmm' },
                end: { type: 'string', description: 'HH:MM:SS or HH:MM:SS.mmm' },
                text: { type: 'string', maxLength: 460 },
                dialogue: { type: 'string', maxLength: 320 },
                reason: { type: 'string', maxLength: 140 },
                emotion: { type: 'string', enum: [...ALLOWED_EMOTIONS] },
                emphasisWords: { type: 'array', items: { type: 'string' }, maxItems: 8 },
                camera: { type: 'string', enum: [...ALLOWED_CAMERA_MODES] },
                framing: {
                  type: 'string',
                  enum: ['cinematic_hybrid', 'smart_crop', 'full_vertical', 'blurred_background', 'original_cinema'],
                },
                audioMode: { type: 'string', enum: ['original', 'ducked'] },
                visuals: {
                  type: 'array',
                  items: {
                    type: 'object',
                    required: ['start', 'end'],
                    properties: {
                      start: { type: 'string' },
                      end: { type: 'string' },
                      camera: { type: 'string', enum: [...ALLOWED_CAMERA_MODES] },
                      framing: { type: 'string' },
                      transition: { type: 'string', enum: ['cut', 'crossfade', 'fade_black'] },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
};

export function mapAspectLayoutToReframeMode(raw: unknown): CineStudioReframeMode {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'cinematic_hybrid' || s.includes('hybrid')) return 'cinematic_hybrid';
  if (s === 'smart_crop' || s.includes('smart_pan') || s.includes('smart_crop')) return 'smart_pan';
  if (s === 'full_vertical' || s.includes('full_vertical')) return 'full_vertical';
  if (s === 'blurred_background' || s.includes('blur')) return 'letterbox_blur';
  if (s === 'original_cinema' || s.includes('black_bars') || s === 'letterbox_black') return 'letterbox_black';
  return 'cinematic_hybrid';
}

export function mapReframeModeToV2Layout(mode: CineStudioReframeMode): string {
  switch (mode) {
    case 'smart_pan':
      return 'smart_crop';
    case 'full_vertical':
      return 'full_vertical';
    case 'letterbox_blur':
      return 'blurred_background';
    case 'letterbox_black':
      return 'original_cinema';
    case 'cinematic_hybrid':
    default:
      return 'cinematic_hybrid';
  }
}

export function mapCaptionStyleToPreset(raw: unknown): CineStudioSubtitlePreset {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'dynamic_karaoke' || s === 'viral_karaoke') return 'viral_karaoke';
  if (s === 'cinematic_bold' || s === 'bold_yellow') return 'cinematic_bold';
  if (s === 'minimal_clean' || s === 'cinema_minimal') return 'cinema_minimal';
  if (s === 'single_word_flash') return 'single_word_flash';
  if (s === 'neon_pop') return 'neon_pop';
  if (s === 'kinetic_glow_center') return 'kinetic_glow_center';
  if (s === 'none') return 'none';
  return 'viral_karaoke';
}

export function mapColorPresetToGrade(raw: unknown): CineStudioColorGrade {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'teal_orange') return 'teal_orange';
  if (s === 'dark_thriller') return 'dark_thriller';
  if (s === 'vibrant_hdr') return 'vibrant_hdr';
  if (s === 'retro_vhs') return 'retro_vhs';
  if (s === 'topaz_4k_crisp') return 'topaz_4k_crisp';
  return 'none';
}

export function normalizeEmotion(raw: unknown): CineStudioEmotion {
  const s = String(raw || '').trim().toLowerCase();
  if ((ALLOWED_EMOTIONS as readonly string[]).includes(s)) {
    return s as CineStudioEmotion;
  }
  return 'neutral';
}

export function normalizeCameraModeV2(raw: unknown): CineStudioCameraMode {
  const s = String(raw || '').trim().toLowerCase();
  if ((ALLOWED_CAMERA_MODES as readonly string[]).includes(s)) {
    return s as CineStudioCameraMode;
  }
  if (s === 'zoom_in') return 'slow_zoom_in';
  if (s === 'zoom_out') return 'slow_zoom_out';
  if (s === 'pan') return 'pan_center';
  if (s === 'center') return 'static';
  return 'auto';
}

export function normalizeTransitionV2(raw: unknown): CineStudioTransition {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'crossfade' || s === 'dissolve') return 'crossfade';
  if (s === 'fade_black' || s === 'fade') return 'fade_black';
  return 'cut';
}

export function normalizeCliffhangerMode(raw: unknown): CineStudioCliffhangerMode {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'overlay' || s === 'on_screen' || s === 'narrator' || s === 'none' || s === 'metadata') {
    return s;
  }
  return 'metadata';
}

export function formatSecondsToMsTimestamp(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.min(999, Math.round((safe - Math.floor(safe)) * 1000));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/**
 * Technical anti-monotony camera pass: if a legacy JSON sets the exact same camera
 * (e.g. "slow_zoom") on >=80% of segments, applies a clean, restrained cinematic cadence
 * without modifying timestamps, text, or story structure.
 */
export function optimizeRepeatedCameraModes<T extends { camera: CineStudioCameraMode; type: 'narrator' | 'clip' }>(
  segments: readonly T[]
): T[] {
  if (segments.length < 4) return [...segments];
  const counts = new Map<string, number>();
  for (const seg of segments) {
    counts.set(seg.camera, (counts.get(seg.camera) || 0) + 1);
  }
  const topCount = Math.max(...counts.values());
  if (topCount / segments.length < 0.8) {
    return [...segments];
  }
  const narratorCycle: CineStudioCameraMode[] = [
    'slow_zoom_in',
    'static',
    'pan_center',
    'slow_zoom_out',
    'static',
    'pan_right',
  ];
  let nIdx = 0;
  return segments.map((seg) => {
    if (seg.type === 'clip') {
      return { ...seg, camera: 'static' as CineStudioCameraMode };
    }
    const nextCam = narratorCycle[nIdx % narratorCycle.length];
    nIdx += 1;
    return { ...seg, camera: nextCam };
  });
}

export function buildCineStudioV2ExampleJson(opts: {
  title?: string;
  year?: string;
  lang?: 'ES' | 'LAT' | 'VOSE' | 'EN';
}): Record<string, unknown> {
  const isEn = opts.lang === 'EN';
  const movie = (opts.title || 'In Time').trim();
  const year = (opts.year || '2011').replace(/\D/g, '').slice(0, 4) || '2011';
  return {
    schemaVersion: '2.0',
    movie,
    year,
    language: isEn ? 'en-US' : opts.lang === 'LAT' ? 'es-419' : 'es-ES',
    style: {
      aspectLayout: 'cinematic_hybrid',
      captionStyle: 'dynamic_karaoke',
      resolution: { width: 1080, height: 1920 },
      safeZone: 'tiktok',
      colorPreset: 'original',
      showMovieTitle: false,
      showPartNumber: true,
      showProgressBar: false,
    },
    voice: {
      language: isEn ? 'en-US' : opts.lang === 'LAT' ? 'es-419' : 'es-ES',
      style: 'storytelling',
      speed: 1.06,
      fitMode: 'adaptive',
    },
    audio: {
      narratorVolume: 1.0,
      originalDuringNarration: 0.16,
      originalDuringClips: 1.0,
      dynamicDucking: true,
      targetLufs: -14,
      truePeakDb: -1,
    },
    export: {
      format: 'mp4',
      codec: 'h264',
      separateParts: true,
      combinedVideo: false,
      createZip: true,
    },
    parts: [
      {
        part: 1,
        hookTitle: isEn ? 'Your life has a price' : 'Tu vida tiene un precio',
        targetDuration: 60,
        segments: [
          {
            id: 'p1_s1',
            type: 'narrator',
            text: isEn
              ? 'In this world, even buying a cup of coffee costs minutes off your life.'
              : 'En este mundo, hasta comprar un café te cuesta minutos de vida.',
            emotion: 'intrigue',
            emphasisWords: isEn ? ['coffee', 'life'] : ['café', 'vida'],
            visuals: [
              {
                start: '00:04:29.000',
                end: '00:04:31.500',
                camera: 'static',
                framing: 'smart_crop',
                transition: 'cut',
              },
              {
                start: '00:04:31.500',
                end: '00:04:34.000',
                camera: 'pan_center',
                framing: 'cinematic_hybrid',
                transition: 'cut',
              },
            ],
          },
          {
            id: 'p1_s2',
            type: 'clip',
            start: '00:05:36.000',
            end: '00:05:41.000',
            dialogue: isEn
              ? "You didn't make quota. My units went up."
              : 'No alcanzaste la cuota. Mis unidades subieron.',
            reason: isEn ? 'Shows daily survival pressure' : 'Muestra la presión laboral diaria',
            camera: 'static',
            framing: 'cinematic_hybrid',
            audioMode: 'original',
          },
        ],
        cliffhanger: {
          text: isEn
            ? 'How much longer can he survive on borrowed time?'
            : '¿Cuánto tiempo más podrá seguir sobreviviendo?',
          mode: 'metadata',
        },
        tiktok: {
          description: isEn
            ? `In "${movie}" (${year}), time is literally money and running out means instant death. Would you survive in this world? Part 2 already on the profile 👇`
            : `En "${movie}" (${year}), el tiempo es dinero y quedarte sin minutos significa morir al instante. ¿Cuánto sobrevivirías tú? Parte 2 en el perfil 👇`,
          hashtags: isEn
            ? ['#intime', '#movierecap', '#scifimovies', '#moviesexplained', '#justintimberlake', '#filmclips', '#part1']
            : ['#intime', '#resumendepeliculas', '#peliculasdecienciaficcion', '#peliculasrecomendadas', '#cine', '#clipsdepeliculas', '#parte1'],
          pinnedComment: isEn
            ? `Movie name: ${movie} (${year}) — full recap Part 2 on profile 🎬`
            : `Película: ${movie} (${year}) — ¿qué te pareció este inicio? Parte 2 ya disponible 🎬`,
        },
      },
    ],
  };
}

/**
 * Builds a structured bidirectional JSON Error & QC Report (Section 18 & 19)
 * that can be exported directly back to ChatGPT / Gemini / Claude to fix issues
 * without inventing narrative content.
 */
export function buildScriptValidationReport(opts: {
  movie: string;
  schemaVersion: '1.0' | '2.0' | '3.0';
  sourceDurationSec: number;
  scenes: readonly CineStudioSceneClip[];
  unknownFields?: readonly string[];
  postRenderQc?: CineStudioPostRenderPartQc[];
  targetPartDurationSec?: number;
}): CineStudioErrorReport {
  const issues: CineStudioErrorReportIssue[] = [];
  const sourceDur = Math.max(0, opts.sourceDurationSec || 0);
  const partMap = new Map<number, CineStudioSceneClip[]>();

  for (const field of opts.unknownFields || []) {
    issues.push({
      part: 0,
      segmentId: 'root',
      severity: 'warning',
      code: 'UNKNOWN_FIELD',
      message: `Campo no reconocido ignorado: "${field}".`,
      suggestedAction: 'remove_or_rename_unknown_field',
    });
  }

  let prevEndSec = -1;
  let prevPartIndex = -1;

  for (const sc of opts.scenes) {
    const partNum = (sc.partIndex || 0) + 1;
    const list = partMap.get(partNum) || [];
    list.push(sc);
    partMap.set(partNum, list);

    const start = sc.sourceStartSec;
    const dur = Math.max(0, sc.sourceDurationSec - sc.trimInSec - sc.trimOutSec);
    const end = start + dur;

    if (dur < 0.8 || !Number.isFinite(start) || start < 0) {
      issues.push({
        part: partNum,
        segmentId: sc.id,
        severity: 'error',
        code: 'INVALID_INTERVAL',
        message: `Intervalo inválido (${start.toFixed(2)}s -> ${end.toFixed(2)}s).`,
        availableDuration: Number(dur.toFixed(2)),
        suggestedAction: 'correct_source_interval',
      });
    }

    if (sourceDur > 10 && (start >= sourceDur - 0.5 || end > sourceDur + 1.5)) {
      issues.push({
        part: partNum,
        segmentId: sc.id,
        severity: 'error',
        code: 'TIMESTAMP_OUT_OF_RANGE',
        message: `Marca de tiempo ${formatSecondsToMsTimestamp(start)} supera la duración real de la fuente (${formatSecondsToMsTimestamp(sourceDur)}).`,
        availableDuration: Number(dur.toFixed(2)),
        suggestedAction: 'correct_source_interval',
      });
    }

    if (prevPartIndex === sc.partIndex && prevEndSec > 0 && start < prevEndSec - 0.15) {
      issues.push({
        part: partNum,
        segmentId: sc.id,
        severity: 'warning',
        code: 'SEGMENT_OVERLAP',
        message: `El segmento empieza en ${formatSecondsToMsTimestamp(start)} antes de terminar el anterior (${formatSecondsToMsTimestamp(prevEndSec)}).`,
        suggestedAction: 'fix_chronological_overlap',
      });
    }
    prevEndSec = Math.max(prevEndSec, end);
    prevPartIndex = sc.partIndex;

    if (sc.keepOriginalDialogue && dur < 2.5) {
      issues.push({
        part: partNum,
        segmentId: sc.id,
        severity: 'warning',
        code: 'CLIP_TOO_SHORT',
        message: `Clip original muy corto (${dur.toFixed(1)}s). Se recomienda entre 3 y 8 segundos.`,
        availableDuration: Number(dur.toFixed(2)),
        suggestedAction: 'extend_clip_interval',
      });
    }

    if (!sc.keepOriginalDialogue && sc.narrationText.trim()) {
      const voiceDur = sc.narrationDurationSec || 0;
      const visualDur =
        sc.visuals && sc.visuals.length > 0
          ? sc.visuals.reduce((acc, v) => acc + Math.max(0.5, v.endSec - v.startSec), 0)
          : dur;
      if (voiceDur > visualDur + 0.85) {
        issues.push({
          part: partNum,
          segmentId: sc.id,
          severity: 'warning',
          code: 'NARRATION_TOO_LONG',
          message: `La locución medida (${voiceDur.toFixed(1)}s) supera el tramo visual (${visualDur.toFixed(1)}s).`,
          availableDuration: Number(visualDur.toFixed(2)),
          generatedVoiceDuration: Number(voiceDur.toFixed(2)),
          suggestedAction: 'shorten_narration_or_extend_visuals',
        });
      }
    }

    if (sc.visuals && sc.visuals.length > 0) {
      for (const shot of sc.visuals) {
        if (shot.endSec <= shot.startSec) {
          issues.push({
            part: partNum,
            segmentId: sc.id,
            severity: 'error',
            code: 'INVALID_VISUAL_INTERVAL',
            message: `Plano visual con end <= start (${shot.startSec}s -> ${shot.endSec}s).`,
            suggestedAction: 'correct_visual_shot_interval',
          });
        } else if (sourceDur > 10 && shot.endSec > sourceDur + 1.5) {
          issues.push({
            part: partNum,
            segmentId: sc.id,
            severity: 'error',
            code: 'TIMESTAMP_OUT_OF_RANGE',
            message: `Plano visual supera la duración real (${formatSecondsToMsTimestamp(shot.endSec)}).`,
            suggestedAction: 'correct_source_interval',
          });
        }
      }
    }
  }

  const targetSec = opts.targetPartDurationSec || 60;
  for (const [partNum, list] of partMap.entries()) {
    const partDur = list.reduce((acc, sc) => {
      const baseDur = Math.max(0.5, sc.sourceDurationSec - sc.trimInSec - sc.trimOutSec);
      const narDur = !sc.keepOriginalDialogue && sc.narrationDurationSec ? sc.narrationDurationSec + 0.25 : 0;
      return acc + Math.max(baseDur, narDur);
    }, 0);
    if (partDur < Math.max(20, targetSec * 0.45) || partDur > Math.max(120, targetSec * 2.2)) {
      issues.push({
        part: partNum,
        segmentId: `part_${partNum}`,
        severity: 'warning',
        code: 'PART_DURATION_OFF_TARGET',
        message: `La Parte ${partNum} dura ~${Math.round(partDur)}s (objetivo ~${targetSec}s).`,
        availableDuration: Number(partDur.toFixed(1)),
        suggestedAction: 'adjust_part_segment_count',
      });
    }
  }

  if (opts.postRenderQc) {
    for (const qc of opts.postRenderQc) {
      if (!qc.hasAudio) {
        issues.push({
          part: qc.partNumber,
          segmentId: `part_${qc.partNumber}`,
          severity: 'error',
          code: 'AUDIO_MISSING',
          message: `La Parte ${qc.partNumber} no contiene pista de audio válida.`,
          suggestedAction: 'rerender_part_with_audio',
        });
      }
      if (qc.blackFrameDetected) {
        issues.push({
          part: qc.partNumber,
          segmentId: `part_${qc.partNumber}`,
          severity: 'warning',
          code: 'BLACK_FRAMES_DETECTED',
          message: `Se detectaron fotogramas negros prolongados en ${qc.fileName}.`,
          suggestedAction: 'inspect_or_adjust_dark_intervals',
        });
      }
      if (qc.silenceDetected) {
        issues.push({
          part: qc.partNumber,
          segmentId: `part_${qc.partNumber}`,
          severity: 'warning',
          code: 'ACCIDENTAL_SILENCE_DETECTED',
          message: `Se detectó un silencio largo (>2.5s) en ${qc.fileName}.`,
          suggestedAction: 'check_audio_or_narration_gap',
        });
      }
    }
  }

  const errorsCount = issues.filter((i) => i.severity === 'error').length;
  const warningsCount = issues.filter((i) => i.severity === 'warning').length;
  const status: CineStudioErrorReport['status'] =
    errorsCount > 0 ? 'needs_correction' : warningsCount > 0 ? 'warnings' : 'ok';

  return {
    reportVersion: '1.0',
    movie: opts.movie,
    schemaVersion: opts.schemaVersion,
    status,
    generatedAt: new Date().toISOString(),
    summary: {
      totalParts: partMap.size,
      totalSegments: opts.scenes.length,
      errorsCount,
      warningsCount,
    },
    issues,
    ...(opts.postRenderQc ? { postRenderQc: opts.postRenderQc } : {}),
  };
}
