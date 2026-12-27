/**
 * @module shared/studioChatPrompt
 * @description Helpers to normalize downloaded subtitles into standard .SRT format,
 * generate ready-to-paste prompts for external AI chats (Gemini / ChatGPT) covering
 * both movies and TV series episodes, and parse returned JSON recap scripts into
 * validated timeline segments without using any native AI API.
 */

import type {
  CineStudioAlternateHook,
  CineStudioCameraMode,
  CineStudioCliffhangerMode,
  CineStudioColorGrade,
  CineStudioEmotion,
  CineStudioEndingMode,
  CineStudioExportProfile,
  CineStudioReframeMode,
  CineStudioSceneFocus,
  CineStudioSceneVisualShot,
  CineStudioShotVerification,
  CineStudioSubtitlePreset,
  CineStudioViralClip,
} from './cineStudioTypes';
import {
  buildCineStudioV2ExampleJson,
  formatSecondsToMsTimestamp,
  mapAspectLayoutToReframeMode,
  mapCaptionStyleToPreset,
  mapColorPresetToGrade,
  mapReframeModeToV2Layout,
  normalizeCameraModeV2,
  normalizeCliffhangerMode,
  normalizeEmotion,
  normalizeTransitionV2,
} from './cineStudioV2';
import { DEFAULT_CINESTUDIO_CONTENT_PLAN } from './cineStudioViralStudio.ts';
import {
  collectCineStudioV3ViralIssues,
  getDefaultCineStudioV3Captions,
  isCineStudioV3ViralIssue,
  detectCineStudioJsonSchemaVersion,
  mapV3CaptionStyleToPreset,
  mapV3FramingToReframeMode,
  validateCineStudioV3Script,
  type CineStudioV3CaptionsConfig,
  type CineStudioV3QaIssue,
  type CineStudioV3Script,
  type CineStudioV3StoryCoverageAudit,
} from './cineStudioV3';

export interface RemoteSubtitleTrack {
  id: string;
  label: string;
  lang: string;
  url: string;
  source?: string;
}

export interface MovieRecapPromptOptions {
  title: string;
  year?: string | number | null;
  mediaType?: 'movie' | 'tv';
  season?: number | null;
  episode?: number | null;
  partCount: number;
  targetDurationMin: number;
  lang: 'ES' | 'LAT' | 'VOSE' | 'EN';
  spoilerFree: boolean;
  srtFileName?: string | null;
  hasReferencePack?: boolean;
}

export type ExternalRecapSegmentType = 'narrator' | 'clip';

export interface ParsedExternalRecapSegment {
  id: string;
  partIndex: number;
  type: ExternalRecapSegmentType;
  startSec: number;
  endSec: number;
  durationSec: number;
  text: string;
  dialogue: string;
  reason: string;
  camera: CineStudioCameraMode;
  emotion: CineStudioEmotion;
  emphasisWords: string[];
  beatLabel?: string;
  calloutText?: string;
  framing?: CineStudioReframeMode;
  focus?: CineStudioSceneFocus;
  sceneRefId?: string;
  isFlashforward?: boolean;
  allowReuse?: boolean;
  verification?: CineStudioShotVerification;
  visuals?: CineStudioSceneVisualShot[];
}

export interface ParsedExternalRecapPart {
  partNumber: number;
  hookTitle: string;
  alternateHook?: CineStudioAlternateHook;
  targetDurationSec?: number;
  cliffhanger: string;
  cliffhangerMode: CineStudioCliffhangerMode;
  storyBeats?: Array<{ beatType: string; summary: string; segmentIds?: string[] }>;
  tiktok?: { description: string; hashtags: string[]; pinnedComment: string; revealComment?: string };
  segments: ParsedExternalRecapSegment[];
}

export interface ParsedExternalRecapScript {
  schemaVersion: '1.0' | '2.0' | '3.0';
  migratedFrom?: '1.0' | '2.0';
  srtOnlyLimitedMode?: boolean;
  sourceReferenceMode?: 'lightweight_research' | 'visual_pack' | 'srt_only_limited';
  verifiedShotsCount?: number;
  unverifiedShotsCount?: number;
  movie: string;
  year: string;
  language?: string;
  aspectLayout: '9:16_centered_black_bars' | '9:16_smart_pan' | '9:16_letterbox_blur' | 'cinematic_hybrid' | 'full_vertical';
  reframeMode: CineStudioReframeMode;
  captionStyle: CineStudioSubtitlePreset;
  captionsConfig?: CineStudioV3CaptionsConfig & { safeZone?: 'tiktok' | 'reels' | 'shorts' | 'universal' };
  colorPreset: CineStudioColorGrade;
  showMovieTitle: boolean;
  showPartNumber: boolean;
  showProgressBar: boolean;
  exportProfile?: CineStudioExportProfile;
  endingMode?: CineStudioEndingMode;
  hideMovieTitleInSeo?: boolean;
  voiceConfig?: {
    language?: string;
    voiceId?: string;
    style?: string;
    speed?: number;
    fitMode?: 'adaptive' | 'strict';
    minAdaptRatio?: number;
    maxAdaptRatio?: number;
  };
  audioConfig?: {
    narratorVolume?: number;
    originalDuringNarration?: number;
    originalDuringClips?: number;
    dynamicDucking?: boolean;
    targetLufs?: number;
    truePeakDb?: number;
    lufsTolerance?: number;
    duckingAttackMs?: number;
    duckingReleaseMs?: number;
    clipPlaybackRate?: number;
    sfxEnabled?: boolean;
    sfxVolume?: number;
  };
  exportConfig?: {
    resolution?: '720x1280' | '1080x1920';
    exportProfile?: CineStudioExportProfile;
    endingMode?: CineStudioEndingMode;
    hideMovieTitleInSeo?: boolean;
    qualityProfile?: 'light' | 'balanced' | 'high';
    crf?: number;
    audioBitrateKbps?: 96 | 128 | 160 | 192;
    maxPartSizeMb?: number;
    fps?: 24 | 25 | 30;
    separateParts: boolean;
    combinedVideo: boolean;
    createZip: boolean;
  };
  parts: ParsedExternalRecapPart[];
  viralClips?: CineStudioViralClip[];
  flatSegments: ParsedExternalRecapSegment[];
  narratorCount: number;
  clipCount: number;
  estimatedDurationSec: number;
  warnings: string[];
  v3Issues?: CineStudioV3QaIssue[];
  storyCoverage?: CineStudioV3StoryCoverageAudit;
  unknownFields: string[];
  optimizedScriptV2: Record<string, unknown>;
  optimizedScriptV3?: CineStudioV3Script;
}

const TIMESTAMP_LINE_RE =
  /^((?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{3})\s*-->\s*((?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{3})(?:\s.*)?$/;

function normalizeSrtTimestamp(raw: string): string {
  const clean = raw.trim().replace('.', ',');
  const parts = clean.split(':');
  if (parts.length === 2) {
    return `00:${parts[0].padStart(2, '0')}:${parts[1]}`;
  }
  if (parts.length === 3) {
    return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}:${parts[2]}`;
  }
  return clean;
}

function isSequenceNumberLine(line: string): boolean {
  return /^\d+$/.test(line.trim());
}

/**
 * Converts WebVTT or slightly malformed SRT text into clean, standard SubRip (.srt).
 * Strips WebVTT headers, metadata blocks (NOTE/STYLE/REGION), and trailing cue settings.
 */
export function convertSubtitleToSrt(rawText: string): string {
  const normalized = rawText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (!normalized) return '';

  const lines = normalized.split('\n');
  const cues: Array<{ start: string; end: string; textLines: string[] }> = [];

  let i = 0;

  if (/^WEBVTT(?:\s|$)/i.test(lines[0].trim())) {
    while (i < lines.length && lines[i].trim() !== '') {
      i += 1;
    }
    while (i < lines.length && lines[i].trim() === '') {
      i += 1;
    }
  }

  while (i < lines.length) {
    const line = lines[i].trim();

    if (!line) {
      i += 1;
      continue;
    }

    if (/^(?:NOTE(?:\s|$)|STYLE$|REGION$)/i.test(line)) {
      while (i < lines.length && lines[i].trim() !== '') {
        i += 1;
      }
      continue;
    }

    let timeMatch = TIMESTAMP_LINE_RE.exec(line);
    if (!timeMatch && i + 1 < lines.length) {
      const nextMatch = TIMESTAMP_LINE_RE.exec(lines[i + 1].trim());
      if (nextMatch) {
        if (isSequenceNumberLine(line) || line.length > 0) {
          i += 1;
          timeMatch = nextMatch;
        }
      }
    }

    if (!timeMatch) {
      i += 1;
      continue;
    }

    const start = normalizeSrtTimestamp(timeMatch[1]);
    const end = normalizeSrtTimestamp(timeMatch[2]);
    i += 1;

    const textLines: string[] = [];
    while (i < lines.length && lines[i].trim() !== '') {
      textLines.push(lines[i].replace(/\s+$/g, ''));
      i += 1;
    }

    if (textLines.length > 0) {
      cues.push({ start, end, textLines });
    }
  }

  if (cues.length === 0) {
    return normalized.includes('-->') ? normalized : '';
  }

  return (
    cues
      .map((cue, idx) => `${idx + 1}\n${cue.start} --> ${cue.end}\n${cue.textLines.join('\n')}`)
      .join('\n\n') + '\n'
  );
}

/**
 * Generates a clean, filesystem-safe filename for downloaded subtitle files (movies or series episodes).
 */
export function suggestSrtFileName(
  title: string,
  year?: string | number | null,
  lang?: string | null,
  seriesTag?: { season?: number | null; episode?: number | null }
): string {
  const safeTitle = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);

  const sNum = seriesTag?.season && seriesTag.season > 0 ? Math.floor(seriesTag.season) : 0;
  const eNum = seriesTag?.episode && seriesTag.episode > 0 ? Math.floor(seriesTag.episode) : 0;
  const epCode =
    sNum > 0 && eNum > 0
      ? `S${String(sNum).padStart(2, '0')}E${String(eNum).padStart(2, '0')}`
      : '';

  const safeYear = !epCode && year ? String(year).replace(/\D/g, '').slice(0, 4) : '';
  const safeLang = (lang || 'SUB')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toUpperCase()
    .slice(0, 6);

  const parts = [safeTitle || 'video', epCode, safeYear, safeLang].filter(Boolean);
  return `${parts.join('_')}.srt`;
}

/**
 * Maps internal aggregator source IDs into concise user-facing labels.
 */
export function formatSubtitleSourceLabel(source?: string): string {
  const s = (source || '').trim().toLowerCase();
  if (!s) return 'Subtítulo';
  if (s.includes('clipbox')) return 'ClipBox';
  if (s.includes('authorized') || s.includes('vod')) return 'VOD';
  if (s.includes('subdl')) return 'SubDL';
  if (s.includes('opensubtitles-rest') || s.includes('osrest')) return 'OpenSubtitles REST';
  if (s.includes('opensubtitles') || s.includes('osv3')) return 'OpenSubtitles';
  return source || 'Subtítulo';
}

function targetSecondsPerPart(targetDurationMin: number): number {
  switch (targetDurationMin) {
    case 4:
      return 50;
    case 5:
      return 60;
    case 6:
      return 75;
    case 10:
      return 95;
    default:
      return Math.max(40, Math.min(120, Math.round(targetDurationMin * 12)));
  }
}

function languageContextLabel(lang: MovieRecapPromptOptions['lang']): string {
  switch (lang) {
    case 'LAT':
      return 'español latino natural y conversacional';
    case 'EN':
      return 'inglés natural y conversacional';
    case 'VOSE':
      return 'español neutro natural (referenciando audio original)';
    case 'ES':
    default:
      return 'español de España natural y conversacional';
  }
}

/**
 * Builds CineStudio Pro 2.0 external AI prompt (no internal AI calls).
 * Guides ChatGPT / Gemini / Claude to research the plot online, cross-reference the .SRT
 * (and optional visual Reference Package), and return a valid V2 JSON edit script.
 */
export function buildMovieRecapChatPrompt(opts: MovieRecapPromptOptions): string {
  const isSeries = opts.mediaType === 'tv';
  const isEnglish = opts.lang === 'EN';
  const cleanTitle =
    opts.title.trim() ||
    (isEnglish ? (isSeries ? 'the series' : 'the movie') : isSeries ? 'la serie' : 'la película');
  const sNum = opts.season && opts.season > 0 ? Math.floor(opts.season) : 0;
  const eNum = opts.episode && opts.episode > 0 ? Math.floor(opts.episode) : 0;
  const epCode =
    isSeries && sNum > 0 && eNum > 0
      ? `S${String(sNum).padStart(2, '0')}E${String(eNum).padStart(2, '0')}`
      : '';
  const cleanYear = opts.year ? ` (${String(opts.year).replace(/\D/g, '').slice(0, 4)})` : '';
  const yearNum = opts.year ? String(opts.year).replace(/\D/g, '').slice(0, 4) : '';
  const partSec = targetSecondsPerPart(opts.targetDurationMin);
  const minSegs = Math.max(8, Math.round(partSec / 5.5));
  const maxSegs = Math.max(minSegs + 4, Math.round(partSec / 3.8));
  const exampleV2 = JSON.stringify(
    buildCineStudioV2ExampleJson({ title: cleanTitle, year: yearNum, lang: opts.lang }),
    null,
    2
  );

  if (isEnglish) {
    const seriesLabelEn =
      isSeries && sNum > 0 && eNum > 0 ? ` — Season ${sNum}, Episode ${eNum} (${epCode})` : '';
    const workNounEn = isSeries ? 'the TV episode' : 'the movie';
    const srtHintEn = opts.srtFileName
      ? `Attached subtitle file: "${opts.srtFileName}".`
      : 'I will attach the .srt subtitle file (and optionally the visual Reference Package) in this message.';
    const spoilerRuleEn = opts.spoilerFree
      ? `SPOILER-FREE ENDING: cover the story up to ~65-70% of the runtime and end Part ${opts.partCount} on peak tension without revealing the final twist or ending.`
      : `FULL STORY: cover the ENTIRE movie arc in strict chronological order across the whole .srt (Part 1: 0%-30%, middle parts: 30%-65%, Part ${opts.partCount}: 65%-95% reaching the real climax and ending).`;

    return [
      'ROLE & GOAL — CINESTUDIO PRO 2.0:',
      'Act as an expert viral movie-recap writer and vertical video editor for CineStudio Pro 2.0 (9:16 1080x1920 for TikTok/Reels/Shorts).',
      `Title to recap: ${isSeries ? 'TV Series' : 'Movie'}: "${cleanTitle}"${cleanYear}${seriesLabelEn}.`,
      srtHintEn,
      'CineStudio Pro 2.0 does NOT write scripts internally: you provide the complete, verified editorial script as V2 JSON, and CineStudio Pro cuts the footage, synthesizes neural speech, reframes, captions, mixes to -14 LUFS, and exports independent MP4 parts.',
      '',
      'PHASE 1 — RESEARCH THE PLOT ONLINE BEFORE WRITING (MANDATORY):',
      `- Look up accurate online details (full plot summary, Wikipedia, IMDb, TMDB, character names and arcs) for ${workNounEn} "${cleanTitle}"${cleanYear}${seriesLabelEn}.`,
      '- IMPORTANT WARNING: An .srt file ONLY contains spoken dialogue — it does NOT guarantee what is visually on screen. Cross-reference online plot details (and any attached Reference Package thumbnails/contact sheet) so narration matches real visual moments.',
      '- Never guess character names, relationships, or scene order from memory.',
      '',
      'PHASE 2 — SYNC CHRONOLOGY WITH MILLISECOND PRECISION:',
      '- Use the attached .srt as timestamp ground truth ("HH:MM:SS.mmm"). NEVER output timestamps outside the .srt range, and avoid studio logos or end credits.',
      '- Every timestamp within each part and across parts MUST move strictly forward in chronological order (zero overlaps, zero backwards jumps).',
      '',
      'PHASE 3 — REAL CINESTUDIO PRO 2.0 ENGINE CAPABILITIES (ENGLISH):',
      '- Vertical framing ("aspectLayout" / per-shot "framing"): "cinematic_hybrid" (recommended, enlarged cinema frame with reduced bars), "smart_crop", "full_vertical", "blurred_background", or "original_cinema".',
      '- Captions ("captionStyle"): "dynamic_karaoke" (recommended, 2-3 bold words with active yellow highlight + emphasisWords), "cinematic_bold", "single_word_flash", "minimal_clean", or "none".',
      '- Dynamic multi-shot narration ("narrator" blocks):',
      '  * You may attach a "visuals" array of 1 to 3 short visual shots (1.5-3.0s each) under ONE continuous narration sentence so cuts stay fast and dynamic while the narrator speaks smoothly.',
      '  * Mandatory total visual duration per "narrator" block: 3 to 7 seconds. Keep "text" to ONE vivid, punchy conversational sentence (8-16 words in natural English, ~2.5 words/sec) without filler ("in this scene we see...", "next...").',
      '  * Set "emotion" ("intrigue", "tension", "sadness", "surprise", "urgency", "emotional", "dramatic", or "neutral") and "emphasisWords" (1-3 key words to highlight).',
      '- Original audio clips ("clip" blocks):',
      '  * Plays 100% original movie audio with NO narrator. Duration: 3 to 8 seconds with ~0.4s breathing room before/after speech. Put the exact .srt line in "dialogue" (no "text" field).',
      '- Camera modes ("camera"): vary naturally across "static", "slow_zoom_in", "slow_zoom_out", "pan_center", "pan_left", "pan_right", "smart_follow", "detail_focus", "auto" (do NOT repeat "slow_zoom" on every shot).',
      '- Hooks & Cliffhangers: Start immediately on scene 1 (no intros/greetings). Put "cliffhanger": {"text": "...", "mode": "metadata"} (or "overlay" / "none") — no generic closing slogans.',
      '',
      'STRUCTURE & PACING:',
      `1. Split into exactly ${opts.partCount} independent parts (~${partSec}s each, ${minSegs}-${maxSegs} segments per part).`,
      '2. Target ~70% "narrator" and ~30% "clip" (alternate 2-3 fast narrator beats + 1 impactful original dialogue clip).',
      `3. ${spoilerRuleEn}`,
      '',
      'PHASE 4 — MANDATORY OUTPUT FORMAT (.JSON FILE OR PURE JSON):',
      '- CRITICAL: CineStudio Pro parses your output directly with JSON.parse().',
      '- If your chat supports creating a downloadable .json file, provide it as a file; otherwise return ONLY a single valid JSON object starting with "{" and ending with "}".',
      '- FORBIDDEN: text before/after JSON, explanations, comments (//), trailing commas, or "..." truncation.',
      '',
      'EXACT V2 JSON STRUCTURE TO FOLLOW:',
      exampleV2,
    ].join('\n');
  }

  const seriesLabel =
    isSeries && sNum > 0 && eNum > 0
      ? ` — Temporada ${sNum}, Episodio ${eNum} (${epCode})`
      : '';
  const workNoun = isSeries ? 'el episodio de la serie' : 'la película';
  const langLabel = languageContextLabel(opts.lang);
  const srtHint = opts.srtFileName
    ? `Archivo de subtítulos adjunto: "${opts.srtFileName}".`
    : 'Adjuntaré el archivo .srt (y opcionalmente el Paquete de Referencia visual) en este mismo mensaje.';
  const spoilerRule = opts.spoilerFree
    ? `SIN SPOILERS DEL FINAL: reparte el relato hasta el clímax (~65-70% del metraje) y corta la Parte ${opts.partCount} en máxima tensión sin revelar el desenlace definitivo.`
    : `HISTORIA COMPLETA: cubre el arco COMPLETO de principio a fin repartiendo el .srt entero (Parte 1: 0%-30%, partes intermedias: 30%-65%, Parte ${opts.partCount}: 65%-95% llegando al clímax y desenlace real).`;

  return [
    'ROL Y OBJETIVO — CINESTUDIO PRO 2.0:',
    'Actúa como guionista de recaps virales y montador profesional para CineStudio Pro 2.0 (formato vertical 9:16 1080x1920 para TikTok/Reels/Shorts).',
    `Obra a resumir: ${isSeries ? 'Serie' : 'Película'}: "${cleanTitle}"${cleanYear}${seriesLabel}.`,
    srtHint,
    'CineStudio Pro 2.0 NO inventa guiones internamente: tú entregas el guion técnico verificado en JSON V2 y CineStudio Pro corta el vídeo real, locuta con voz neuronal humana, reencuadra, subtitula, mezcla a -14 LUFS y exporta cada parte en MP4 independiente.',
    '',
    'FASE 1 — INFÓRMATE ONLINE DE LA OBRA ANTES DE ESCRIBIR (OBLIGATORIO):',
    `- Busca información online precisa (sinopsis completa, Wikipedia, IMDb, TMDB, nombres de personajes y giros) sobre ${workNoun} "${cleanTitle}"${cleanYear}${seriesLabel}.`,
    '- ADVERTENCIA IMPORTANTE: el archivo .srt SOLO contiene diálogos hablados y NO garantiza correspondencia visual exacta. Usa tu investigación online (y, si adjunto el Paquete de Referencia visual con fotogramas/contact sheets, verifícalo ahí) para que cada frase coincida con lo que ocurre en pantalla.',
    '- No adivines nombres, relaciones ni orden real de escenas de memoria.',
    '',
    'FASE 2 — CRUZA LA TRAMA CON EL .SRT CON PRECISIÓN DE MILISEGUNDOS:',
    '- Usa el archivo .srt adjunto como mapa real de tiempos ("HH:MM:SS.mmm"). NUNCA pongas marcas de tiempo fuera del rango del .srt ni uses logos de estudio o créditos finales.',
    '- Todas las marcas de tiempo dentro de cada parte y entre partes deben avanzar en orden cronológico estricto (sin solapamientos ni saltos hacia atrás).',
    '',
    'FASE 3 — CAPACIDADES REALES DEL MOTOR CINESTUDIO PRO 2.0:',
    '- Encuadre vertical ("aspectLayout" o "framing" por plano): "cinematic_hybrid" (recomendado, imagen cinematográfica ampliada con barras reducidas), "smart_crop", "full_vertical", "blurred_background" u "original_cinema".',
    '- Subtítulos ("captionStyle"): "dynamic_karaoke" (recomendado, 2-3 palabras bold grandes con palabra activa en amarillo + emphasisWords), "cinematic_bold", "single_word_flash", "minimal_clean" o "none".',
    '- Bloques "narrator" con montaje multi-plano dinámico:',
    '  * Puedes incluir "visuals": [ ... ] con 1 a 3 planos cortos (1,5-3,0 s cada uno) bajo UNA sola frase de narración continua para conseguir cortes ágiles y cinematográficos.',
    `  * Duración total recomendada por bloque "narrator": 3 a 7 segundos. Escribe UNA sola frase directa, con emoción y ritmo (8-16 palabras en ${langLabel}, ~2,5 palabras/seg). PROHIBIDO usar muletillas ("en esta escena vemos", "a continuación", "el protagonista dice").`,
    '  * Indica "emotion" ("intrigue", "tension", "sadness", "surprise", "urgency", "emotional", "dramatic" o "neutral") y "emphasisWords" (1-3 palabras clave para destacar en amarillo).',
    '- Bloques "clip" (audio/diálogo original al 100%, sin narrador):',
    '  * Duración obligatoria: 3 a 8 segundos dejando ~0,4 s de margen antes y después de la frase. Pon el diálogo real del .srt en "dialogue" (sin campo "text").',
    '- Cámara ("camera"): varía de forma natural entre "static", "slow_zoom_in", "slow_zoom_out", "pan_center", "pan_left", "pan_right", "smart_follow", "detail_focus" o "auto" (NO repitas "slow_zoom" en todos los segmentos).',
    '- Ganchos y cliffhangers: empieza directamente en la primera escena (cero saludos ni intros). Usa "cliffhanger": {"text": "...", "mode": "metadata"} (u "overlay" / "none") sin textos genéricos de cierre.',
    '',
    'ESTRUCTURA Y RITMO DEL MONTAJE:',
    `1. Divide el resumen en exactamente ${opts.partCount} partes independientes (~${partSec} segundos por parte, ${minSegs}-${maxSegs} segmentos por parte).`,
    '2. Mantén proporción ~70% "narrator" / ~30% "clip" (alterna 2-3 bloques narrados rápidos + 1 clip con diálogo original potente).',
    `3. ${spoilerRule}`,
    '',
    'FASE 4 — FORMATO DE ENTREGA OBLIGATORIO (ARCHIVO .JSON O JSON PURO):',
    '- MUY IMPORTANTE: CineStudio Pro importa tu salida directamente con JSON.parse().',
    '- Si tu chat permite generar un archivo descargable, entrégalo como archivo .json; si respondes en texto, devuelve ÚNICAMENTE un objeto JSON válido que empiece por "{" y termine por "}".',
    '- PROHIBIDO: texto antes o después del JSON, saludos, explicaciones, comentarios (//), comas colgantes o truncar partes con "...".',
    `- Verifica internamente antes de responder que: (a) hay exactamente ${opts.partCount} partes completas; (b) cada intervalo tiene end > start dentro del .srt; (c) el JSON parsea sin errores.`,
    '',
    'ESTRUCTURA JSON V2 EXACTA QUE DEBES SEGUIR:',
    exampleV2,
  ].join('\n');
}

/**
 * Parses timestamps such as "HH:MM:SS", "HH:MM:SS.mmm", "HH:MM:SS,500", "MM:SS", or numeric seconds.
 */
export function parseTimestampToSeconds(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Number(raw.toFixed(3));
  }
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().replace(',', '.');
  if (!clean) return null;

  if (/^\d+(?:\.\d+)?$/.test(clean)) {
    const n = Number(clean);
    return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(3)) : null;
  }

  const match = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(clean);
  if (!match) return null;
  const h = match[1] ? Number(match[1]) : 0;
  const m = Number(match[2]);
  const s = Number(match[3]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || !Number.isFinite(s)) return null;
  if (m >= 60 || s >= 60) return null;
  return Number((h * 3600 + m * 60 + s).toFixed(3));
}

function extractFirstJsonObject(raw: string): string {
  const trimmed = raw
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    return trimmed;
  }

  const startIdx = trimmed.indexOf('{');
  if (startIdx < 0) return trimmed;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startIdx; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return trimmed.slice(startIdx, i + 1);
      }
    }
  }
  return trimmed.slice(startIdx);
}

function normalizeSegmentType(raw: unknown, hasText: boolean): ExternalRecapSegmentType {
  const s = String(raw || '').trim().toLowerCase();
  if (
    s === 'clip' ||
    s === 'dialogue' ||
    s === 'dialog' ||
    s === 'scene' ||
    s === 'escena' ||
    s === 'original' ||
    s === 'movie'
  ) {
    return 'clip';
  }
  if (
    s === 'narrator' ||
    s === 'narration' ||
    s === 'voiceover' ||
    s === 'voice' ||
    s === 'narrador' ||
    s === 'voz'
  ) {
    return 'narrator';
  }
  return hasText ? 'narrator' : 'clip';
}

function cleanLine(raw: unknown, maxLen: number): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, maxLen) : '';
}

function splitSentencesForCuts(text: string, cutCount: number): string[] {
  if (cutCount <= 1) return [text];
  const sentences = text
    .split(/(?<=[.!?¡¿])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length >= cutCount) {
    const out: string[] = [];
    for (let i = 0; i < cutCount; i += 1) {
      const start = Math.floor((i * sentences.length) / cutCount);
      const end = Math.floor(((i + 1) * sentences.length) / cutCount);
      out.push(sentences.slice(start, Math.max(start + 1, end)).join(' '));
    }
    return out;
  }
  return [text];
}

const KNOWN_ROOT_KEYS = new Set([
  'schemaVersion',
  'movie',
  'title',
  'year',
  'language',
  'narrativeThread',
  'sourceReference',
  'aspectLayout',
  'captionStyle',
  'style',
  'captions',
  'voice',
  'audio',
  'export',
  'retention',
  'qualityGate',
  'parts',
  'viralClips',
  'segments',
  'scenes',
]);

/**
 * Parses and validates an external ChatGPT / Gemini / Claude recap script JSON (V1, V2, and V3).
 * Never uses eval. Preserves V1 & V2 compatibility while supporting V3 focus/verification/captions/storyBeats.
 */
export function parseExternalRecapScriptJson(raw: string): ParsedExternalRecapScript {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    throw new Error('Pega o sube el JSON generado por tu IA externa.');
  }
  if (trimmed.length > 520_000) {
    throw new Error('El JSON es demasiado grande (máximo 520 KB).');
  }

  const jsonSlice = extractFirstJsonObject(trimmed);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonSlice);
  } catch {
    throw new Error('JSON no válido. Copia el bloque completo desde "{" hasta "}".');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('El JSON debe ser un objeto con la clave "parts".');
  }

  const root = parsed as Record<string, unknown>;
  const unknownFields: string[] = [];
  for (const key of Object.keys(root)) {
    if (!KNOWN_ROOT_KEYS.has(key)) {
      unknownFields.push(key);
    }
  }

  const detectedVer = detectCineStudioJsonSchemaVersion(root);
  const schemaVersion: '1.0' | '2.0' | '3.0' =
    String(root.schemaVersion || '').trim() === '3.0' || detectedVer === '3.0'
      ? '3.0'
      : String(root.schemaVersion || '').trim() === '2.0'
        ? '2.0'
        : '1.0';
  const v3Check = validateCineStudioV3Script(root, { strictUnknownProperties: false });

  const styleObj =
    root.style && typeof root.style === 'object' && !Array.isArray(root.style)
      ? (root.style as Record<string, unknown>)
      : {};
  const captionsObj =
    root.captions && typeof root.captions === 'object' && !Array.isArray(root.captions)
      ? (root.captions as CineStudioV3CaptionsConfig)
      : undefined;
  const voiceObj =
    root.voice && typeof root.voice === 'object' && !Array.isArray(root.voice)
      ? (root.voice as Record<string, unknown>)
      : undefined;
  const audioObj =
    root.audio && typeof root.audio === 'object' && !Array.isArray(root.audio)
      ? (root.audio as Record<string, unknown>)
      : undefined;
  const exportObj =
    root.export && typeof root.export === 'object' && !Array.isArray(root.export)
      ? (root.export as Record<string, unknown>)
      : undefined;

  const rawLayout = String(styleObj.framing || styleObj.aspectLayout || root.aspectLayout || '')
    .trim()
    .toLowerCase();
  const reframeMode: CineStudioReframeMode = rawLayout
    ? rawLayout === 'smart_crop' ||
      rawLayout === 'full_vertical' ||
      rawLayout === 'cinematic_hybrid' ||
      rawLayout === 'blurred_background' ||
      rawLayout === 'original_cinema'
      ? mapV3FramingToReframeMode(rawLayout as 'smart_crop' | 'full_vertical' | 'cinematic_hybrid' | 'blurred_background' | 'original_cinema')
      : mapAspectLayoutToReframeMode(rawLayout)
    : schemaVersion === '3.0'
      ? 'letterbox_blur'
      : 'letterbox_blur';
  const aspectLayout: ParsedExternalRecapScript['aspectLayout'] =
    reframeMode === 'smart_pan'
      ? '9:16_smart_pan'
      : reframeMode === 'letterbox_blur'
        ? '9:16_letterbox_blur'
        : reframeMode === 'full_vertical'
          ? 'full_vertical'
          : reframeMode === 'letterbox_black'
            ? '9:16_centered_black_bars'
            : 'cinematic_hybrid';

  const rawCaption = String(
    captionsObj?.style || styleObj.captions || styleObj.captionStyle || root.captionStyle || ''
  ).trim();
  const captionStyle: CineStudioSubtitlePreset = captionsObj?.style
    ? mapV3CaptionStyleToPreset(captionsObj.style)
    : rawCaption
      ? mapV3CaptionStyleToPreset(rawCaption)
      : 'viral_karaoke';
  const colorPreset: CineStudioColorGrade = mapColorPresetToGrade(
    styleObj.colorGrade ?? styleObj.colorPreset
  );

  const showMovieTitle =
    typeof exportObj?.showMovieTitle === 'boolean'
      ? exportObj.showMovieTitle
      : typeof styleObj.showMovieTitle === 'boolean'
        ? styleObj.showMovieTitle
        : false;
  const showPartNumber =
    typeof exportObj?.showPartNumber === 'boolean'
      ? exportObj.showPartNumber
      : typeof styleObj.showPartNumber === 'boolean'
        ? styleObj.showPartNumber
        : true;
  const showProgressBar =
    typeof exportObj?.showProgressBar === 'boolean'
      ? exportObj.showProgressBar
      : typeof styleObj.showProgressBar === 'boolean'
        ? styleObj.showProgressBar
        : true;
  const exportProfile: CineStudioExportProfile =
    exportObj?.exportProfile === 'classic' ||
    exportObj?.exportProfile === 'viral_standard_75s' ||
    exportObj?.exportProfile === 'viral_growth_55s'
      ? (exportObj.exportProfile as CineStudioExportProfile)
      : 'viral_growth_55s';
  const endingMode: CineStudioEndingMode =
    exportObj?.endingMode === 'fade_black' ||
    exportObj?.endingMode === 'seamless_loop' ||
    exportObj?.endingMode === 'cliffhanger_cut'
      ? (exportObj.endingMode as CineStudioEndingMode)
      : exportProfile === 'classic'
        ? 'fade_black'
        : 'cliffhanger_cut';
  const hideMovieTitleInSeo =
    typeof exportObj?.hideMovieTitleInSeo === 'boolean'
      ? exportObj.hideMovieTitleInSeo
      : DEFAULT_CINESTUDIO_CONTENT_PLAN.hideMovieTitleInSeo;

  const voiceConfig = voiceObj
    ? {
        language: cleanLine(voiceObj.language, 16) || undefined,
        voiceId: cleanLine(voiceObj.voiceId, 64) || undefined,
        style: cleanLine(voiceObj.style, 24) || undefined,
        speed:
          typeof voiceObj.speed === 'number' && Number.isFinite(voiceObj.speed)
            ? Math.max(0.75, Math.min(1.35, voiceObj.speed))
            : undefined,
        fitMode: (voiceObj.fitMode === 'strict' ? 'strict' : 'adaptive') as 'adaptive' | 'strict',
        minAdaptRatio:
          typeof voiceObj.minAdaptRatio === 'number' && Number.isFinite(voiceObj.minAdaptRatio)
            ? Math.max(0.85, Math.min(1.0, voiceObj.minAdaptRatio))
            : 0.95,
        maxAdaptRatio:
          typeof voiceObj.maxAdaptRatio === 'number' && Number.isFinite(voiceObj.maxAdaptRatio)
            ? Math.max(1.0, Math.min(1.25, voiceObj.maxAdaptRatio))
            : 1.12,
      }
    : undefined;

  const rawTargetLufs = audioObj?.normalizeLUFS ?? audioObj?.targetLufs;
  const audioConfig = audioObj
    ? {
        narratorVolume:
          typeof audioObj.narratorVolume === 'number' && Number.isFinite(audioObj.narratorVolume)
            ? Math.max(0.5, Math.min(1.5, audioObj.narratorVolume))
            : undefined,
        originalDuringNarration:
          typeof audioObj.originalDuringNarration === 'number' &&
          Number.isFinite(audioObj.originalDuringNarration)
            ? Math.max(0, Math.min(0.6, audioObj.originalDuringNarration))
            : undefined,
        originalDuringClips:
          typeof audioObj.originalDuringClips === 'number' &&
          Number.isFinite(audioObj.originalDuringClips)
            ? Math.max(0.5, Math.min(1.3, audioObj.originalDuringClips))
            : undefined,
        dynamicDucking:
          typeof audioObj.dynamicDucking === 'boolean' ? audioObj.dynamicDucking : undefined,
        targetLufs:
          typeof rawTargetLufs === 'number' && Number.isFinite(rawTargetLufs)
            ? Math.max(-24, Math.min(-8, rawTargetLufs))
            : -14,
        truePeakDb:
          typeof audioObj.truePeakDb === 'number' && Number.isFinite(audioObj.truePeakDb)
            ? Math.max(-3, Math.min(0, audioObj.truePeakDb))
            : -1,
        lufsTolerance:
          typeof audioObj.lufsTolerance === 'number' && Number.isFinite(audioObj.lufsTolerance)
            ? Math.max(0.3, Math.min(3.0, audioObj.lufsTolerance))
            : 1.0,
        duckingAttackMs:
          typeof audioObj.duckingAttackMs === 'number' && Number.isFinite(audioObj.duckingAttackMs)
            ? Math.max(5, Math.min(200, Math.round(audioObj.duckingAttackMs)))
            : 25,
        duckingReleaseMs:
          typeof audioObj.duckingReleaseMs === 'number' && Number.isFinite(audioObj.duckingReleaseMs)
            ? Math.max(50, Math.min(1000, Math.round(audioObj.duckingReleaseMs)))
            : 280,
        clipPlaybackRate:
          typeof audioObj.clipPlaybackRate === 'number' && Number.isFinite(audioObj.clipPlaybackRate)
            ? Math.max(0.95, Math.min(1.15, audioObj.clipPlaybackRate))
            : 1.04,
        sfxEnabled: typeof audioObj.sfxEnabled === 'boolean' ? audioObj.sfxEnabled : false,
        sfxVolume:
          typeof audioObj.sfxVolume === 'number' && Number.isFinite(audioObj.sfxVolume)
            ? Math.max(0, Math.min(1.2, audioObj.sfxVolume))
            : 0.72,
      }
    : undefined;

  const exportConfig = {
    resolution:
      exportObj?.resolution === '1080x1920' || styleObj.resolution === '1080x1920'
        ? ('1080x1920' as const)
        : ('720x1280' as const),
    exportProfile,
    endingMode,
    hideMovieTitleInSeo,
    qualityProfile:
      exportObj?.qualityProfile === 'balanced' || exportObj?.qualityProfile === 'high'
        ? (exportObj.qualityProfile as 'balanced' | 'high')
        : ('light' as const),
    crf:
      typeof exportObj?.crf === 'number' && Number.isFinite(exportObj.crf)
        ? Math.max(18, Math.min(28, Math.round(exportObj.crf)))
        : 24,
    audioBitrateKbps:
      exportObj?.audioBitrateKbps === 96 ||
      exportObj?.audioBitrateKbps === 128 ||
      exportObj?.audioBitrateKbps === 160 ||
      exportObj?.audioBitrateKbps === 192
        ? (exportObj.audioBitrateKbps as 96 | 128 | 160 | 192)
        : (128 as const),
    maxPartSizeMb:
      typeof exportObj?.maxPartSizeMb === 'number' && Number.isFinite(exportObj.maxPartSizeMb)
        ? Math.max(4, Math.min(250, exportObj.maxPartSizeMb))
        : undefined,
    fps:
      exportObj?.fps === 25 || exportObj?.fps === 30 ? (exportObj.fps as 25 | 30) : (24 as const),
    separateParts: exportObj && typeof exportObj.separateParts === 'boolean' ? exportObj.separateParts : true,
    combinedVideo:
      exportObj && typeof exportObj.includeCombinedVideo === 'boolean'
        ? exportObj.includeCombinedVideo
        : exportObj && typeof exportObj.combinedVideo === 'boolean'
          ? exportObj.combinedVideo
          : false,
    createZip:
      exportObj && typeof exportObj.generateZip === 'boolean'
        ? exportObj.generateZip
        : exportObj && typeof exportObj.createZip === 'boolean'
          ? exportObj.createZip
          : true,
  };

  const hasRawViralClips = Array.isArray(root.viralClips) && root.viralClips.length > 0;
  let rawParts: unknown[] = [];
  if (Array.isArray(root.parts) && root.parts.length > 0) {
    rawParts = root.parts;
  } else if (Array.isArray(root.segments) && root.segments.length > 0) {
    rawParts = [{ part: 1, hookTitle: cleanLine(root.movie, 80), segments: root.segments }];
  } else if (Array.isArray(root.scenes) && root.scenes.length > 0) {
    rawParts = [{ part: 1, hookTitle: cleanLine(root.movie, 80), segments: root.scenes }];
  } else if (!hasRawViralClips) {
    throw new Error('Falta el array "parts" (o "segments" / "viralClips") con los tramos del resumen.');
  }

  const warnings: string[] = [];
  const parts: ParsedExternalRecapPart[] = [];
  const flatSegments: ParsedExternalRecapSegment[] = [];
  const usedSegmentIds = new Set<string>();
  let narratorCount = 0;
  let clipCount = 0;
  let estimatedDurationSec = 0;

  const allocUniqueSegId = (baseId: string): string => {
    const clean = baseId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'seg';
    if (!usedSegmentIds.has(clean)) {
      usedSegmentIds.add(clean);
      return clean;
    }
    let suffix = 2;
    while (usedSegmentIds.has(`${clean.slice(0, 40)}_${suffix}`)) {
      suffix += 1;
    }
    const deduped = `${clean.slice(0, 40)}_${suffix}`;
    usedSegmentIds.add(deduped);
    return deduped;
  };

  const cappedParts = rawParts.slice(0, 6);
  if (rawParts.length > 6) {
    warnings.push('Se han usado las primeras 6 partes (máximo de CineStudio Pro).');
  }

  cappedParts.forEach((rawPart, pIdx) => {
    if (!rawPart || typeof rawPart !== 'object') return;
    const partRec = rawPart as Record<string, unknown>;
    const rawSegs = Array.isArray(partRec.segments)
      ? partRec.segments
      : Array.isArray(partRec.scenes)
        ? partRec.scenes
        : [];

    const hookTitle = cleanLine(partRec.hookTitle || partRec.title, 96) || `Parte ${pIdx + 1}`;
    const targetDurationSec =
      typeof partRec.targetDuration === 'number' && Number.isFinite(partRec.targetDuration)
        ? Math.max(25, Math.min(180, partRec.targetDuration))
        : undefined;

    let cliffhanger = '';
    let cliffhangerMode: CineStudioCliffhangerMode = normalizeCliffhangerMode(exportObj?.cliffhangerMode);
    if (typeof partRec.cliffhanger === 'string') {
      cliffhanger = cleanLine(partRec.cliffhanger, 160);
    } else if (partRec.cliffhanger && typeof partRec.cliffhanger === 'object' && !Array.isArray(partRec.cliffhanger)) {
      const chObj = partRec.cliffhanger as Record<string, unknown>;
      cliffhanger = cleanLine(chObj.text, 160);
      if (chObj.mode !== undefined) {
        cliffhangerMode = normalizeCliffhangerMode(chObj.mode);
      }
    }

    const builtPartSegments: ParsedExternalRecapSegment[] = [];
    let segCounter = 0;

    for (const rawSeg of rawSegs) {
      if (flatSegments.length + builtPartSegments.length >= 96) {
        warnings.push('Límite de 96 segmentos alcanzado; el resto se omitió.');
        break;
      }
      if (!rawSeg || typeof rawSeg !== 'object') continue;
      const seg = rawSeg as Record<string, unknown>;
      segCounter += 1;

      const segId = allocUniqueSegId(cleanLine(seg.id, 48) || `p${pIdx + 1}_s${segCounter}`);
      const emotion = normalizeEmotion(seg.emotion);
      const emphasisWords = Array.isArray(seg.emphasisWords)
        ? seg.emphasisWords
            .map((w) => cleanLine(w, 32))
            .filter(Boolean)
            .slice(0, 8)
        : [];
      const beatLabel = cleanLine(seg.beatLabel ?? seg.chapterTitle ?? seg.beatTitle, 34) || undefined;
      const calloutText = cleanLine(seg.calloutText ?? seg.calloutBadge ?? seg.statCallout, 26) || undefined;
      const segFraming = seg.framing ? mapAspectLayoutToReframeMode(seg.framing) : undefined;

      // V2/V3 multi-visual shots attached to a single narration segment
      const parsedVisuals: CineStudioSceneVisualShot[] = Array.isArray(seg.visuals)
        ? seg.visuals
            .map((entry): CineStudioSceneVisualShot | null => {
              if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
              const rec = entry as Record<string, unknown>;
              const vs = parseTimestampToSeconds(rec.start ?? rec.startSec ?? rec.from);
              const ve = parseTimestampToSeconds(rec.end ?? rec.endSec ?? rec.to);
              if (vs === null || ve === null || ve <= vs) return null;
              const rawFraming = typeof rec.framing === 'string' ? rec.framing.trim() : '';
              const mappedFraming = rawFraming
                ? rawFraming === 'smart_crop' ||
                  rawFraming === 'full_vertical' ||
                  rawFraming === 'cinematic_hybrid' ||
                  rawFraming === 'blurred_background' ||
                  rawFraming === 'original_cinema'
                  ? mapV3FramingToReframeMode(rawFraming)
                  : mapAspectLayoutToReframeMode(rawFraming)
                : undefined;
              const focusObj =
                rec.focus && typeof rec.focus === 'object' && !Array.isArray(rec.focus)
                  ? (rec.focus as CineStudioSceneFocus)
                  : undefined;
              const verObj =
                rec.verification &&
                typeof rec.verification === 'object' &&
                !Array.isArray(rec.verification)
                  ? (rec.verification as CineStudioShotVerification)
                  : undefined;
              return {
                startSec: vs,
                endSec: ve,
                ...(typeof rec.sceneId === 'string' && rec.sceneId.trim()
                  ? { sceneId: rec.sceneId.trim().slice(0, 64) }
                  : {}),
                camera: normalizeCameraModeV2(rec.camera ?? seg.camera),
                ...(mappedFraming ? { framing: mappedFraming } : {}),
                transition: normalizeTransitionV2(rec.transition),
                ...(typeof rec.visualIntent === 'string' && rec.visualIntent.trim()
                  ? { visualIntent: cleanLine(rec.visualIntent, 200) }
                  : {}),
                ...(focusObj ? { focus: focusObj } : {}),
                ...(typeof rec.playbackRate === 'number' && Number.isFinite(rec.playbackRate)
                  ? { playbackRate: Math.max(0.75, Math.min(1.35, rec.playbackRate)) }
                  : {}),
                ...(rec.isFlashforward === true ? { isFlashforward: true } : {}),
                ...(verObj ? { verification: verObj } : {}),
              };
            })
            .filter((v): v is CineStudioSceneVisualShot => v !== null)
            .slice(0, 6)
        : [];

      interface NormalizedCut {
        startSec: number;
        endSec: number | null;
        camera?: CineStudioCameraMode;
      }

      const validCuts: NormalizedCut[] = Array.isArray(seg.cuts)
        ? seg.cuts
            .map((entry): NormalizedCut | null => {
              if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
                const rec = entry as Record<string, unknown>;
                const cs = parseTimestampToSeconds(rec.start ?? rec.startSec ?? rec.from);
                if (cs === null) return null;
                const ce = parseTimestampToSeconds(rec.end ?? rec.endSec ?? rec.to);
                return {
                  startSec: cs,
                  endSec: ce !== null && ce > cs ? ce : null,
                  camera: rec.camera !== undefined ? normalizeCameraModeV2(rec.camera) : undefined,
                };
              }
              const cs = parseTimestampToSeconds(entry);
              return cs !== null ? { startSec: cs, endSec: null } : null;
            })
            .filter((v): v is NormalizedCut => v !== null)
            .sort((a, b) => a.startSec - b.startSec)
        : [];

      const topStartSec = parseTimestampToSeconds(seg.start ?? seg.startSec ?? seg.from);
      const startSec = topStartSec ?? parsedVisuals[0]?.startSec ?? validCuts[0]?.startSec ?? null;
      if (startSec === null) {
        warnings.push(`Parte ${pIdx + 1}: el segmento "${segId}" sin marca de tiempo válida fue omitido.`);
        continue;
      }

      const rawEnd = parseTimestampToSeconds(seg.end ?? seg.endSec ?? seg.to);
      const visualsTotalDur =
        parsedVisuals.length > 0
          ? parsedVisuals.reduce((acc, v) => acc + Math.max(0.6, v.endSec - v.startSec), 0)
          : 0;
      const rawDur =
        visualsTotalDur > 0
          ? visualsTotalDur
          : typeof seg.durationSec === 'number' && Number.isFinite(seg.durationSec)
            ? seg.durationSec
            : rawEnd !== null && rawEnd > startSec
              ? rawEnd - startSec
              : validCuts.length > 0 && validCuts[0].endSec !== null
                ? validCuts.reduce(
                    (acc, c) => acc + Math.max(1.5, (c.endSec ?? c.startSec + 4) - c.startSec),
                    0
                  )
                : 4.5;
      const clampedDur = Number(Math.max(1.2, Math.min(25, rawDur)).toFixed(3));
      const endSec = Number(
        (
          parsedVisuals.length > 0
            ? parsedVisuals[parsedVisuals.length - 1].endSec
            : startSec + clampedDur
        ).toFixed(3)
      );

      const text = cleanLine(seg.text ?? seg.narrationText ?? seg.narration, 460);
      const dialogue = cleanLine(seg.dialogue ?? seg.subtitle ?? seg.subtitleText, 320);
      const reason = cleanLine(seg.reason ?? seg.actTitle ?? seg.summary, 120);
      const camera =
        parsedVisuals[0]?.camera ??
        (seg.camera !== undefined ? normalizeCameraModeV2(seg.camera) : 'slow_zoom');
      let segType = normalizeSegmentType(seg.type, Boolean(text));

      if (segType === 'narrator' && !text) {
        segType = 'clip';
      }

      // Legacy multi-cut narrator format (`cuts[]`): split sentences across cuts
      const splitTexts =
        segType === 'narrator' && parsedVisuals.length === 0 && validCuts.length >= 2
          ? splitSentencesForCuts(text, Math.min(validCuts.length, 4))
          : [text];

      if (segType === 'narrator' && splitTexts.length > 1) {
        const subCount = splitTexts.length;
        const defaultSubDur = Number(Math.max(2.0, clampedDur / subCount).toFixed(3));
        for (let ci = 0; ci < subCount; ci += 1) {
          const cutObj = validCuts[ci];
          const cutStart = cutObj?.startSec ?? Number((startSec + ci * defaultSubDur).toFixed(3));
          const cutDur =
            cutObj?.endSec !== null && cutObj?.endSec !== undefined && cutObj.endSec > cutStart
              ? Number(Math.max(1.5, Math.min(22, cutObj.endSec - cutStart)).toFixed(3))
              : defaultSubDur;
          const item: ParsedExternalRecapSegment = {
            id: `${segId}_${ci + 1}`,
            partIndex: pIdx,
            type: 'narrator',
            startSec: cutStart,
            endSec: Number((cutStart + cutDur).toFixed(3)),
            durationSec: cutDur,
            text: splitTexts[ci],
            dialogue: '',
            reason: reason || hookTitle,
            camera: cutObj?.camera ?? camera,
            emotion,
            emphasisWords,
            ...(beatLabel ? { beatLabel } : {}),
            ...(calloutText && ci === 0 ? { calloutText } : {}),
            ...(segFraming ? { framing: segFraming } : {}),
          };
          builtPartSegments.push(item);
          narratorCount += 1;
          estimatedDurationSec += cutDur;
        }
        continue;
      }

      const segFocus =
        seg.focus && typeof seg.focus === 'object' && !Array.isArray(seg.focus)
          ? (seg.focus as CineStudioSceneFocus)
          : parsedVisuals[0]?.focus;
      const segVerification =
        seg.verification && typeof seg.verification === 'object' && !Array.isArray(seg.verification)
          ? (seg.verification as CineStudioShotVerification)
          : parsedVisuals[0]?.verification;
      const segSceneRefId =
        typeof seg.sceneId === 'string' && seg.sceneId.trim()
          ? seg.sceneId.trim().slice(0, 64)
          : parsedVisuals[0]?.sceneId;
      const segIsFlashforward =
        seg.isFlashforward === true || parsedVisuals.some((v) => v.isFlashforward === true);
      const segAllowReuse =
        seg.allowReuse === true ||
        (Array.isArray(seg.visuals) &&
          seg.visuals.some(
            (entry) =>
              Boolean(entry && typeof entry === 'object' && (entry as Record<string, unknown>).allowReuse === true)
          ));

      const item: ParsedExternalRecapSegment = {
        id: segId,
        partIndex: pIdx,
        type: segType,
        startSec,
        endSec,
        durationSec: clampedDur,
        text: segType === 'narrator' ? text : '',
        dialogue: segType === 'clip' ? dialogue : '',
        reason: reason || (segType === 'clip' ? 'Escena original' : hookTitle),
        camera,
        emotion,
        emphasisWords,
        ...(beatLabel ? { beatLabel } : {}),
        ...(calloutText ? { calloutText } : {}),
        ...(segFraming ? { framing: segFraming } : {}),
        ...(segFocus ? { focus: segFocus } : {}),
        ...(segSceneRefId ? { sceneRefId: segSceneRefId } : {}),
        ...(segIsFlashforward ? { isFlashforward: true } : {}),
        ...(segAllowReuse ? { allowReuse: true } : {}),
        ...(segVerification ? { verification: segVerification } : {}),
        ...(parsedVisuals.length > 0 ? { visuals: parsedVisuals } : {}),
      };
      builtPartSegments.push(item);
      if (segType === 'narrator') narratorCount += 1;
      else clipCount += 1;
      estimatedDurationSec += clampedDur;
    }

    const partStoryBeats = Array.isArray(partRec.storyBeats)
      ? partRec.storyBeats
          .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
          .map((b) => ({
            beatType: cleanLine(b.beatType, 32),
            summary: cleanLine(b.summary, 240),
            ...(Array.isArray(b.segmentIds)
              ? { segmentIds: b.segmentIds.map((id) => cleanLine(id, 48)).filter(Boolean) }
              : {}),
          }))
          .filter((b) => b.beatType && b.summary)
      : undefined;

    const rawTk =
      partRec.tiktok && typeof partRec.tiktok === 'object' && !Array.isArray(partRec.tiktok)
        ? (partRec.tiktok as Record<string, unknown>)
        : undefined;
    const seenHashtags = new Set<string>();
    const normalizedHashtags: string[] = [];
    if (Array.isArray(rawTk?.hashtags)) {
      for (const h of rawTk.hashtags) {
        const cleaned = cleanLine(h, 42).replace(/\s+/g, '');
        if (!cleaned) continue;
        const withHash = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
        if (withHash.length < 2) continue;
        const dedupKey = withHash.toLowerCase();
        if (seenHashtags.has(dedupKey)) continue;
        seenHashtags.add(dedupKey);
        normalizedHashtags.push(withHash);
        if (normalizedHashtags.length >= 8) break;
      }
    }
    const partTiktok = rawTk
      ? {
          description: cleanLine(rawTk.description, 280),
          hashtags: normalizedHashtags,
          pinnedComment: cleanLine(rawTk.pinnedComment, 220),
          ...(typeof rawTk.revealComment === 'string' && rawTk.revealComment.trim()
            ? { revealComment: cleanLine(rawTk.revealComment, 220) }
            : {}),
        }
      : undefined;

    const rawAltHook =
      partRec.alternateHook && typeof partRec.alternateHook === 'object' && !Array.isArray(partRec.alternateHook)
        ? (partRec.alternateHook as Record<string, unknown>)
        : undefined;
    let parsedAlternateHook: CineStudioAlternateHook | undefined;
    if (rawAltHook) {
      const ahTitle = cleanLine(rawAltHook.hookTitle, 140);
      const ahText = cleanLine(rawAltHook.text, 420);
      const ahVisuals: CineStudioSceneVisualShot[] = Array.isArray(rawAltHook.visuals)
        ? rawAltHook.visuals
            .map((entry): CineStudioSceneVisualShot | null => {
              if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
              const rec = entry as Record<string, unknown>;
              const vs = parseTimestampToSeconds(rec.start ?? rec.startSec ?? rec.from);
              const ve = parseTimestampToSeconds(rec.end ?? rec.endSec ?? rec.to);
              if (vs === null || ve === null || ve <= vs) return null;
              return {
                startSec: vs,
                endSec: ve,
                ...(typeof rec.sceneId === 'string' && rec.sceneId.trim()
                  ? { sceneId: rec.sceneId.trim().slice(0, 64) }
                  : {}),
                camera: normalizeCameraModeV2(rec.camera),
                ...(typeof rec.framing === 'string' && rec.framing.trim()
                  ? { framing: mapAspectLayoutToReframeMode(rec.framing) }
                  : {}),
                transition: normalizeTransitionV2(rec.transition),
                ...(typeof rec.visualIntent === 'string' && rec.visualIntent.trim()
                  ? { visualIntent: cleanLine(rec.visualIntent, 200) }
                  : {}),
                ...(rec.focus && typeof rec.focus === 'object' && !Array.isArray(rec.focus)
                  ? { focus: rec.focus as CineStudioSceneFocus }
                  : {}),
                ...(typeof rec.playbackRate === 'number' && Number.isFinite(rec.playbackRate)
                  ? { playbackRate: Math.max(0.75, Math.min(1.35, rec.playbackRate)) }
                  : {}),
              };
            })
            .filter((v): v is CineStudioSceneVisualShot => v !== null)
            .slice(0, 3)
        : [];
      if (ahTitle && ahText && ahVisuals.length > 0) {
        parsedAlternateHook = {
          hookTitle: ahTitle,
          text: ahText,
          emotion: normalizeEmotion(rawAltHook.emotion),
          ...(Array.isArray(rawAltHook.emphasisWords)
            ? { emphasisWords: rawAltHook.emphasisWords.map((w) => cleanLine(w, 32)).filter(Boolean).slice(0, 6) }
            : {}),
          visuals: ahVisuals,
        };
      }
    }

    if (builtPartSegments.length > 0) {
      const assignedPartIndex = parts.length;
      for (const segItem of builtPartSegments) {
        segItem.partIndex = assignedPartIndex;
        flatSegments.push(segItem);
      }
      parts.push({
        partNumber: assignedPartIndex + 1,
        hookTitle,
        ...(parsedAlternateHook ? { alternateHook: parsedAlternateHook } : {}),
        targetDurationSec,
        cliffhanger,
        cliffhangerMode,
        ...(partStoryBeats && partStoryBeats.length > 0 ? { storyBeats: partStoryBeats } : {}),
        ...(partTiktok ? { tiktok: partTiktok } : {}),
        segments: builtPartSegments,
      });
    }
  });

  if (flatSegments.length === 0 && !hasRawViralClips) {
    throw new Error(
      'No se encontró ningún segmento válido con "start" y "end" en formato HH:MM:SS.'
    );
  }

  const movie = cleanLine(root.movie || root.title, 100);
  const year = root.year ? String(root.year).replace(/\D/g, '').slice(0, 4) : '';
  const language = cleanLine(root.language, 16) || undefined;

  const optimizedScriptV2: Record<string, unknown> = {
    schemaVersion: '2.0',
    movie,
    year,
    ...(language ? { language } : {}),
    style: {
      aspectLayout: mapReframeModeToV2Layout(reframeMode),
      captionStyle:
        captionStyle === 'viral_karaoke'
          ? 'dynamic_karaoke'
          : captionStyle === 'cinema_minimal'
            ? 'minimal_clean'
            : captionStyle,
      resolution: { width: 720, height: 1280 },
      safeZone:
        styleObj.safeZone === 'reels' ||
        styleObj.safeZone === 'shorts' ||
        styleObj.safeZone === 'universal'
          ? styleObj.safeZone
          : 'tiktok',
      colorPreset: colorPreset === 'none' ? 'original' : colorPreset,
      showMovieTitle,
      showPartNumber,
      showProgressBar,
    },
    ...(voiceConfig ? { voice: voiceConfig } : {}),
    audio: {
      narratorVolume: audioConfig?.narratorVolume ?? 1.0,
      originalDuringNarration: audioConfig?.originalDuringNarration ?? 0.16,
      originalDuringClips: audioConfig?.originalDuringClips ?? 1.0,
      dynamicDucking: audioConfig?.dynamicDucking ?? true,
      targetLufs: audioConfig?.targetLufs ?? -14,
      truePeakDb: audioConfig?.truePeakDb ?? -1,
    },
    export: {
      format: 'mp4',
      codec: 'h264',
      ...exportConfig,
    },
    parts: parts.map((p) => ({
      part: p.partNumber,
      hookTitle: p.hookTitle,
      ...(p.targetDurationSec ? { targetDuration: p.targetDurationSec } : {}),
      segments: p.segments.map((s) =>
        s.type === 'narrator'
          ? {
              id: s.id,
              type: 'narrator',
              text: s.text,
              emotion: s.emotion,
              ...(s.emphasisWords.length > 0 ? { emphasisWords: s.emphasisWords } : {}),
              visuals:
                s.visuals && s.visuals.length > 0
                  ? s.visuals.map((v) => ({
                      start: formatSecondsToMsTimestamp(v.startSec),
                      end: formatSecondsToMsTimestamp(v.endSec),
                      camera: v.camera,
                      ...(v.framing ? { framing: mapReframeModeToV2Layout(v.framing) } : {}),
                      transition: v.transition || 'cut',
                    }))
                  : [
                      {
                        start: formatSecondsToMsTimestamp(s.startSec),
                        end: formatSecondsToMsTimestamp(s.endSec),
                        camera: s.camera,
                        ...(s.framing ? { framing: mapReframeModeToV2Layout(s.framing) } : {}),
                        transition: 'cut',
                      },
                    ],
            }
          : {
              id: s.id,
              type: 'clip',
              start: formatSecondsToMsTimestamp(s.startSec),
              end: formatSecondsToMsTimestamp(s.endSec),
              dialogue: s.dialogue,
              reason: s.reason,
              camera: s.camera,
              ...(s.framing ? { framing: mapReframeModeToV2Layout(s.framing) } : {}),
              audioMode: 'original',
            }
      ),
      cliffhanger: {
        text: p.cliffhanger,
        mode: p.cliffhangerMode,
      },
    })),
  };

  const sourceRefMode = v3Check.script?.sourceReference?.mode;
  if (v3Check.srtOnlyLimitedMode) {
    warnings.push(
      'Sin verificación visual previa: todos o varios planos están marcados como unverified. Puedes usar la previsualización selectiva opcional.'
    );
  }
  const mergedCaptionsConfig = captionsObj
    ? {
        ...getDefaultCineStudioV3Captions(
          (captionsObj.style ?? styleObj.subtitlePreset ?? styleObj.captions ?? root.captionStyle) as CineStudioV3CaptionsConfig['style']
        ),
        ...captionsObj,
        safeZone: (styleObj.safeZone === 'reels' ||
        styleObj.safeZone === 'shorts' ||
        styleObj.safeZone === 'universal'
          ? styleObj.safeZone
          : 'tiktok') as 'tiktok' | 'reels' | 'shorts' | 'universal',
      }
    : undefined;

  // Parse standalone Top 1-5 viralClips[]
  const parsedViralClips: CineStudioViralClip[] = Array.isArray(root.viralClips)
    ? root.viralClips
        .slice(0, 5)
        .map((rawVc, idx): CineStudioViralClip | null => {
          if (!rawVc || typeof rawVc !== 'object' || Array.isArray(rawVc)) return null;
          const vc = rawVc as Record<string, unknown>;
          const rawCuts = Array.isArray(vc.cuts) ? vc.cuts : [];
          const cuts = rawCuts
            .slice(0, 12)
            .map((rawCut) => {
              if (!rawCut || typeof rawCut !== 'object' || Array.isArray(rawCut)) return null;
              const c = rawCut as Record<string, unknown>;
              const cs = parseTimestampToSeconds(c.start ?? c.startSec ?? c.from);
              const ce = parseTimestampToSeconds(c.end ?? c.endSec ?? c.to);
              if (cs === null || ce === null || ce <= cs) return null;
              return {
                startSec: cs,
                endSec: ce,
                ...(typeof c.sceneId === 'string' && c.sceneId.trim()
                  ? { sceneId: c.sceneId.trim().slice(0, 64) }
                  : {}),
                camera: normalizeCameraModeV2(c.camera),
                ...(typeof c.framing === 'string' && c.framing.trim()
                  ? { framing: mapAspectLayoutToReframeMode(c.framing) }
                  : {}),
                transition: normalizeTransitionV2(c.transition),
                ...(c.focus && typeof c.focus === 'object' && !Array.isArray(c.focus)
                  ? { focus: c.focus as CineStudioSceneFocus }
                  : {}),
                playbackRate:
                  typeof c.playbackRate === 'number' && Number.isFinite(c.playbackRate)
                    ? Math.max(0.85, Math.min(1.25, c.playbackRate))
                    : 1.04,
                ...(typeof c.dialogue === 'string' && c.dialogue.trim()
                  ? { dialogue: cleanLine(c.dialogue, 320) }
                  : {}),
              };
            })
            .filter((x): x is NonNullable<typeof x> => x !== null);
          if (cuts.length === 0) return null;
          const rawRank = typeof vc.rank === 'number' ? Math.round(vc.rank) : idx + 1;
          const clampedRank = Math.max(1, Math.min(5, rawRank));
          const rank: 1 | 2 | 3 | 4 | 5 =
            clampedRank === 1 ||
            clampedRank === 2 ||
            clampedRank === 3 ||
            clampedRank === 4 ||
            clampedRank === 5
              ? clampedRank
              : 1;
          const rawIntro =
            vc.introNarrator && typeof vc.introNarrator === 'object' && !Array.isArray(vc.introNarrator)
              ? (vc.introNarrator as Record<string, unknown>)
              : undefined;
          const introText = cleanLine(rawIntro?.text, 180);
          const rawTk =
            vc.tiktok && typeof vc.tiktok === 'object' && !Array.isArray(vc.tiktok)
              ? (vc.tiktok as Record<string, unknown>)
              : undefined;
          const vcTags = Array.isArray(rawTk?.hashtags)
            ? rawTk.hashtags
                .map((h) => cleanLine(h, 42).replace(/\s+/g, ''))
                .map((h) => (h.startsWith('#') ? h : h ? `#${h}` : ''))
                .filter((h) => h.length > 1)
                .slice(0, 8)
            : [];
          return {
            id: cleanLine(vc.id, 64) || `viral_${rank}`,
            rank,
            title: cleanLine(vc.title, 120) || `Escena Viral ${rank}`,
            ...(typeof vc.viralAngle === 'string' && vc.viralAngle.trim()
              ? { viralAngle: cleanLine(vc.viralAngle, 180) }
              : {}),
            hookTitle: cleanLine(vc.hookTitle, 120) || cleanLine(vc.title, 120) || `Escena Viral ${rank}`,
            ...(introText
              ? {
                  introNarrator: {
                    text: introText,
                    emotion: normalizeEmotion(rawIntro?.emotion),
                    ...(Array.isArray(rawIntro?.emphasisWords)
                      ? { emphasisWords: rawIntro.emphasisWords.map((w) => cleanLine(w, 32)).filter(Boolean).slice(0, 5) }
                      : {}),
                  },
                }
              : {}),
            cuts,
            ...(typeof vc.dialogueSummary === 'string' && vc.dialogueSummary.trim()
              ? { dialogueSummary: cleanLine(vc.dialogueSummary, 320) }
              : {}),
            endingMode:
              vc.endingMode === 'cliffhanger_cut' || vc.endingMode === 'fade_black'
                ? vc.endingMode
                : 'peak_cut',
            ...(rawTk
              ? {
                  tiktok: {
                    description: cleanLine(rawTk.description, 280),
                    hashtags: vcTags,
                    pinnedComment: cleanLine(rawTk.pinnedComment, 220),
                    ...(typeof rawTk.revealComment === 'string' && rawTk.revealComment.trim()
                      ? { revealComment: cleanLine(rawTk.revealComment, 220) }
                      : {}),
                  },
                }
              : {}),
          };
        })
        .filter((x): x is CineStudioViralClip => x !== null)
    : [];

  const viralIssues =
    schemaVersion === '3.0'
      ? collectCineStudioV3ViralIssues(
          Array.isArray(root.parts)
            ? root.parts
            : Array.isArray(root.segments) && root.segments.length > 0
              ? [{ part: 1, segments: root.segments }]
              : Array.isArray(root.scenes) && root.scenes.length > 0
                ? [{ part: 1, segments: root.scenes }]
                : []
        )
      : [];
  for (const issue of viralIssues) warnings.push(issue.message);

  if (flatSegments.length === 0 && parsedViralClips.length === 0) {
    throw new Error(
      'No se encontró ningún segmento válido ni clip viral con intervalos "start" y "end" en formato HH:MM:SS.'
    );
  }

  return {
    schemaVersion,
    ...(v3Check.migratedFrom ? { migratedFrom: v3Check.migratedFrom } : {}),
    srtOnlyLimitedMode: v3Check.srtOnlyLimitedMode,
    ...(sourceRefMode ? { sourceReferenceMode: sourceRefMode } : {}),
    verifiedShotsCount: v3Check.stats.verifiedShotsCount,
    unverifiedShotsCount: v3Check.stats.unverifiedShotsCount,
    movie,
    year,
    language,
    aspectLayout,
    reframeMode,
    captionStyle,
    ...(mergedCaptionsConfig ? { captionsConfig: mergedCaptionsConfig } : {}),
    colorPreset,
    showMovieTitle,
    showPartNumber,
    showProgressBar,
    exportProfile,
    endingMode,
    hideMovieTitleInSeo,
    voiceConfig,
    audioConfig,
    exportConfig,
    parts,
    ...(parsedViralClips.length > 0 ? { viralClips: parsedViralClips } : {}),
    flatSegments,
    narratorCount,
    clipCount,
    estimatedDurationSec: Math.round(estimatedDurationSec),
    warnings,
    v3Issues:
      schemaVersion === '3.0'
        ? [...v3Check.issues.filter((issue) => !isCineStudioV3ViralIssue(issue)), ...viralIssues]
        : v3Check.issues,
    storyCoverage: v3Check.storyCoverage,
    unknownFields,
    optimizedScriptV2,
    ...(v3Check.script ? { optimizedScriptV3: v3Check.script } : {}),
  };
}

