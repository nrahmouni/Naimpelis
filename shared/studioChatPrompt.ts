/**
 * @module shared/studioChatPrompt
 * @description Helpers to normalize downloaded subtitles into standard .SRT format,
 * generate ready-to-paste prompts for external AI chats (Gemini / ChatGPT) covering
 * both movies and TV series episodes, and parse returned JSON recap scripts into
 * validated timeline segments without using any native AI API.
 */

import type {
  CineStudioCameraMode,
  CineStudioCliffhangerMode,
  CineStudioColorGrade,
  CineStudioEmotion,
  CineStudioReframeMode,
  CineStudioSceneVisualShot,
  CineStudioSubtitlePreset,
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
  framing?: CineStudioReframeMode;
  visuals?: CineStudioSceneVisualShot[];
}

export interface ParsedExternalRecapPartTiktok {
  hook?: string;
  description: string;
  hashtags: string[];
  pinnedComment?: string;
}

export interface ParsedExternalRecapPart {
  partNumber: number;
  hookTitle: string;
  targetDurationSec?: number;
  cliffhanger: string;
  cliffhangerMode: CineStudioCliffhangerMode;
  tiktok?: ParsedExternalRecapPartTiktok;
  segments: ParsedExternalRecapSegment[];
}

export interface ParsedExternalRecapScript {
  schemaVersion: '1.0' | '2.0';
  movie: string;
  year: string;
  language?: string;
  aspectLayout: '9:16_centered_black_bars' | '9:16_smart_pan' | '9:16_letterbox_blur' | 'cinematic_hybrid' | 'full_vertical';
  reframeMode: CineStudioReframeMode;
  captionStyle: CineStudioSubtitlePreset;
  colorPreset: CineStudioColorGrade;
  showMovieTitle: boolean;
  showPartNumber: boolean;
  showProgressBar: boolean;
  voiceConfig?: {
    language?: string;
    voiceId?: string;
    style?: string;
    speed?: number;
    fitMode?: 'adaptive' | 'strict';
  };
  audioConfig?: {
    narratorVolume?: number;
    originalDuringNarration?: number;
    originalDuringClips?: number;
    dynamicDucking?: boolean;
    targetLufs?: number;
    truePeakDb?: number;
  };
  exportConfig?: {
    separateParts: boolean;
    combinedVideo: boolean;
    createZip: boolean;
  };
  parts: ParsedExternalRecapPart[];
  flatSegments: ParsedExternalRecapSegment[];
  narratorCount: number;
  clipCount: number;
  estimatedDurationSec: number;
  warnings: string[];
  unknownFields: string[];
  optimizedScriptV2: Record<string, unknown>;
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
      '- TikTok SEO per part ("tiktok" object inside EVERY part — MANDATORY for fast copy-paste publishing):',
      '  * "description": 1-2 punchy SEO lines tailored to THAT specific part (naturally weaving in the movie/series title, genre, actors or premise + a comment-driving question or Part N+1 CTA, max 280 chars).',
      '  * "hashtags": 5 to 8 high-intent SEO #hashtags specific to the movie/series, genre, lead actors, and recap niche (e.g. #movietitle, #movierecap, #scifimovies, #moviesexplained, #part1). Avoid spammy filler.',
      '  * "pinnedComment": short first comment / TikTok search phrase ("lupa SEO") to pin right after uploading (e.g. movie title + year + question or pointer to next part).',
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
    '- SEO de TikTok listo para copiar y pegar ("tiktok" dentro de CADA parte — OBLIGATORIO):',
    '  * "description": descripción SEO potente y natural de 1-2 frases pensada para ESA parte concreta (incluye título real de la obra, género/premisa o actor protagonista + pregunta que genere comentarios o llamada a la siguiente parte, máx. 280 caracteres).',
    '  * "hashtags": entre 5 y 8 hashtags SEO específicos y buscados en TikTok mezclando título/saga, género, actor principal y nicho de recaps (ej. #intime, #resumendepeliculas, #peliculasdecienciaficcion, #peliculasrecomendadas, #parte1). Evita relleno genérico inútil.',
    '  * "pinnedComment": primer comentario fijado / "lupa SEO" con palabras clave de búsqueda (título + año + pregunta o aviso de la siguiente parte) para posicionar el vídeo en el buscador de TikTok.',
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
    `- Verifica internamente antes de responder que: (a) hay exactamente ${opts.partCount} partes completas; (b) cada intervalo tiene end > start dentro del .srt; (c) cada parte incluye su objeto "tiktok" con description, hashtags y pinnedComment; (d) el JSON parsea sin errores.`,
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
  'aspectLayout',
  'captionStyle',
  'style',
  'voice',
  'audio',
  'export',
  'parts',
  'segments',
  'scenes',
]);

/**
 * Parses and validates an external ChatGPT / Gemini / Claude recap script JSON (V1 and V2).
 * Never uses eval. Preserves V1 compatibility (including In_Time_2011_CineStudio_Pro.json)
 * while normalizing to V2 with millisecond timestamps, multi-visuals[], emotions, and emphasisWords.
 */
export function parseExternalRecapScriptJson(raw: string): ParsedExternalRecapScript {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    throw new Error('Pega o sube el JSON generado por Gemini, ChatGPT o Claude.');
  }
  if (trimmed.length > 260_000) {
    throw new Error('El JSON es demasiado grande (máximo 260 KB).');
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

  const isV2 = String(root.schemaVersion || '').trim() === '2.0';
  const schemaVersion: '1.0' | '2.0' = isV2 ? '2.0' : '1.0';
  const styleObj =
    root.style && typeof root.style === 'object' && !Array.isArray(root.style)
      ? (root.style as Record<string, unknown>)
      : {};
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

  const rawLayout = String(styleObj.aspectLayout || root.aspectLayout || '').trim().toLowerCase();
  const reframeMode: CineStudioReframeMode = rawLayout
    ? mapAspectLayoutToReframeMode(rawLayout)
    : 'cinematic_hybrid';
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

  const rawCaption = String(styleObj.captionStyle || root.captionStyle || '').trim();
  const captionStyle: CineStudioSubtitlePreset = rawCaption
    ? mapCaptionStyleToPreset(rawCaption)
    : 'viral_karaoke';
  const colorPreset: CineStudioColorGrade = mapColorPresetToGrade(styleObj.colorPreset);

  const showMovieTitle =
    typeof styleObj.showMovieTitle === 'boolean' ? styleObj.showMovieTitle : false;
  const showPartNumber =
    typeof styleObj.showPartNumber === 'boolean' ? styleObj.showPartNumber : true;
  const showProgressBar =
    typeof styleObj.showProgressBar === 'boolean' ? styleObj.showProgressBar : false;

  const voiceConfig = voiceObj
    ? {
        language: cleanLine(voiceObj.language, 16) || undefined,
        voiceId: cleanLine(voiceObj.voiceId, 64) || undefined,
        style: cleanLine(voiceObj.style, 24) || undefined,
        speed:
          typeof voiceObj.speed === 'number' && Number.isFinite(voiceObj.speed)
            ? Math.max(0.85, Math.min(1.25, voiceObj.speed))
            : undefined,
        fitMode: (voiceObj.fitMode === 'strict' ? 'strict' : 'adaptive') as 'adaptive' | 'strict',
      }
    : undefined;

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
          typeof audioObj.targetLufs === 'number' && Number.isFinite(audioObj.targetLufs)
            ? Math.max(-20, Math.min(-10, audioObj.targetLufs))
            : -14,
        truePeakDb:
          typeof audioObj.truePeakDb === 'number' && Number.isFinite(audioObj.truePeakDb)
            ? Math.max(-3, Math.min(0, audioObj.truePeakDb))
            : -1,
      }
    : undefined;

  const exportConfig = {
    separateParts: exportObj && typeof exportObj.separateParts === 'boolean' ? exportObj.separateParts : true,
    combinedVideo: exportObj && typeof exportObj.combinedVideo === 'boolean' ? exportObj.combinedVideo : false,
    createZip: exportObj && typeof exportObj.createZip === 'boolean' ? exportObj.createZip : true,
  };

  let rawParts: unknown[] = [];
  if (Array.isArray(root.parts) && root.parts.length > 0) {
    rawParts = root.parts;
  } else if (Array.isArray(root.segments) && root.segments.length > 0) {
    rawParts = [{ part: 1, hookTitle: cleanLine(root.movie, 80), segments: root.segments }];
  } else if (Array.isArray(root.scenes) && root.scenes.length > 0) {
    rawParts = [{ part: 1, hookTitle: cleanLine(root.movie, 80), segments: root.scenes }];
  } else {
    throw new Error('Falta el array "parts" (o "segments") con los tramos del resumen.');
  }

  const warnings: string[] = [];
  const parts: ParsedExternalRecapPart[] = [];
  const flatSegments: ParsedExternalRecapSegment[] = [];
  let narratorCount = 0;
  let clipCount = 0;
  let estimatedDurationSec = 0;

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
    let cliffhangerMode: CineStudioCliffhangerMode = 'metadata';
    if (typeof partRec.cliffhanger === 'string') {
      cliffhanger = cleanLine(partRec.cliffhanger, 160);
      cliffhangerMode = 'metadata';
    } else if (partRec.cliffhanger && typeof partRec.cliffhanger === 'object' && !Array.isArray(partRec.cliffhanger)) {
      const chObj = partRec.cliffhanger as Record<string, unknown>;
      cliffhanger = cleanLine(chObj.text, 160);
      cliffhangerMode = normalizeCliffhangerMode(chObj.mode);
    }

    let parsedTiktok: ParsedExternalRecapPartTiktok | undefined;
    const rawTiktok =
      (partRec.tiktok && typeof partRec.tiktok === 'object' && !Array.isArray(partRec.tiktok)
        ? (partRec.tiktok as Record<string, unknown>)
        : null) ||
      (partRec.social && typeof partRec.social === 'object' && !Array.isArray(partRec.social)
        ? (partRec.social as Record<string, unknown>)
        : null) ||
      (partRec.seo && typeof partRec.seo === 'object' && !Array.isArray(partRec.seo)
        ? (partRec.seo as Record<string, unknown>)
        : null);
    if (rawTiktok) {
      const tkHook = cleanLine(rawTiktok.hook ?? rawTiktok.title, 120) || undefined;
      const tkDesc = cleanLine(
        rawTiktok.description ?? rawTiktok.caption ?? rawTiktok.copy ?? rawTiktok.text,
        360
      );
      const tkPinned =
        cleanLine(
          rawTiktok.pinnedComment ??
            rawTiktok.pinnedSearchComment ??
            rawTiktok.lupaSeo ??
            rawTiktok.firstComment ??
            rawTiktok.comment,
          180
        ) || undefined;
      const rawTagsSource = rawTiktok.hashtags ?? rawTiktok.tags;
      const rawTagItems: string[] = Array.isArray(rawTagsSource)
        ? rawTagsSource.map((t) => String(t ?? ''))
        : typeof rawTagsSource === 'string'
          ? rawTagsSource.split(/[\s,]+/)
          : [];
      const seenTags = new Set<string>();
      const tkHashtags: string[] = [];
      for (const rawTag of rawTagItems) {
        const cleaned = rawTag
          .trim()
          .replace(/^#+/, '')
          .replace(/[^\p{L}\p{N}_]+/gu, '');
        if (!cleaned) continue;
        const formatted = `#${cleaned.slice(0, 40)}`;
        const key = formatted.toLowerCase();
        if (seenTags.has(key)) continue;
        seenTags.add(key);
        tkHashtags.push(formatted);
        if (tkHashtags.length >= 10) break;
      }
      if (tkDesc || tkHashtags.length > 0 || tkPinned || tkHook) {
        parsedTiktok = {
          ...(tkHook ? { hook: tkHook } : {}),
          description: tkDesc,
          hashtags: tkHashtags,
          ...(tkPinned ? { pinnedComment: tkPinned } : {}),
        };
      }
    }

    const builtPartSegments: ParsedExternalRecapSegment[] = [];
    let segCounter = 0;

    for (const rawSeg of rawSegs) {
      if (flatSegments.length >= 96) {
        warnings.push('Límite de 96 segmentos alcanzado; el resto se omitió.');
        break;
      }
      if (!rawSeg || typeof rawSeg !== 'object') continue;
      const seg = rawSeg as Record<string, unknown>;
      segCounter += 1;

      const segId = cleanLine(seg.id, 48) || `p${pIdx + 1}_s${segCounter}`;
      const emotion = normalizeEmotion(seg.emotion);
      const emphasisWords = Array.isArray(seg.emphasisWords)
        ? seg.emphasisWords
            .map((w) => cleanLine(w, 32))
            .filter(Boolean)
            .slice(0, 8)
        : [];
      const segFraming = seg.framing ? mapAspectLayoutToReframeMode(seg.framing) : undefined;

      // V2 multi-visual shots attached to a single narration segment
      const parsedVisuals: CineStudioSceneVisualShot[] = Array.isArray(seg.visuals)
        ? seg.visuals
            .map((entry): CineStudioSceneVisualShot | null => {
              if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
              const rec = entry as Record<string, unknown>;
              const vs = parseTimestampToSeconds(rec.start ?? rec.startSec ?? rec.from);
              const ve = parseTimestampToSeconds(rec.end ?? rec.endSec ?? rec.to);
              if (vs === null || ve === null || ve <= vs) return null;
              return {
                startSec: vs,
                endSec: ve,
                camera: normalizeCameraModeV2(rec.camera ?? seg.camera),
                ...(rec.framing ? { framing: mapAspectLayoutToReframeMode(rec.framing) } : {}),
                transition: normalizeTransitionV2(rec.transition),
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
            ...(segFraming ? { framing: segFraming } : {}),
          };
          builtPartSegments.push(item);
          flatSegments.push(item);
          narratorCount += 1;
          estimatedDurationSec += cutDur;
        }
        continue;
      }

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
        ...(segFraming ? { framing: segFraming } : {}),
        ...(parsedVisuals.length > 0 ? { visuals: parsedVisuals } : {}),
      };
      builtPartSegments.push(item);
      flatSegments.push(item);
      if (segType === 'narrator') narratorCount += 1;
      else clipCount += 1;
      estimatedDurationSec += clampedDur;
    }

    if (builtPartSegments.length > 0) {
      parts.push({
        partNumber: pIdx + 1,
        hookTitle,
        targetDurationSec,
        cliffhanger,
        cliffhangerMode,
        ...(parsedTiktok ? { tiktok: parsedTiktok } : {}),
        segments: builtPartSegments,
      });
    }
  });

  if (flatSegments.length === 0) {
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
      resolution: { width: 1080, height: 1920 },
      safeZone: 'tiktok',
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
      ...(p.tiktok ? { tiktok: p.tiktok } : {}),
    })),
  };

  return {
    schemaVersion,
    movie,
    year,
    language,
    aspectLayout,
    reframeMode,
    captionStyle,
    colorPreset,
    showMovieTitle,
    showPartNumber,
    showProgressBar,
    voiceConfig,
    audioConfig,
    exportConfig,
    parts,
    flatSegments,
    narratorCount,
    clipCount,
    estimatedDurationSec: Math.round(estimatedDurationSec),
    warnings,
    unknownFields,
    optimizedScriptV2,
  };
}

