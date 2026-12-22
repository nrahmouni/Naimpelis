/**
 * @module shared/studioChatPrompt
 * @description Helpers to normalize downloaded subtitles into standard .SRT format,
 * generate ready-to-paste prompts for external AI chats (Gemini / ChatGPT) covering
 * both movies and TV series episodes, and parse returned JSON recap scripts into
 * validated timeline segments without using any native AI API.
 */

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
}

export type ExternalRecapSegmentType = 'narrator' | 'clip';

export interface ParsedExternalRecapSegment {
  partIndex: number;
  type: ExternalRecapSegmentType;
  startSec: number;
  endSec: number;
  durationSec: number;
  text: string;
  dialogue: string;
  reason: string;
  camera: 'slow_zoom' | 'pan_center' | 'static';
}

export interface ParsedExternalRecapPart {
  partNumber: number;
  hookTitle: string;
  cliffhanger: string;
  segments: ParsedExternalRecapSegment[];
}

export interface ParsedExternalRecapScript {
  movie: string;
  year: string;
  aspectLayout: '9:16_centered_black_bars' | '9:16_smart_pan' | '9:16_letterbox_blur';
  captionStyle: 'single_word_flash' | 'viral_karaoke' | 'cinema_minimal';
  parts: ParsedExternalRecapPart[];
  flatSegments: ParsedExternalRecapSegment[];
  narratorCount: number;
  clipCount: number;
  estimatedDurationSec: number;
  warnings: string[];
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
 * Builds a complete prompt pre-filled with movie or series metadata and strict
 * JSON schema rules to paste into Gemini / ChatGPT alongside the downloaded .SRT.
 * The JSON output is directly accepted by Studio Pro's JSON importer.
 */
export function buildMovieRecapChatPrompt(opts: MovieRecapPromptOptions): string {
  const isSeries = opts.mediaType === 'tv';
  const cleanTitle = opts.title.trim() || (isSeries ? 'la serie' : 'la película');
  const sNum = opts.season && opts.season > 0 ? Math.floor(opts.season) : 0;
  const eNum = opts.episode && opts.episode > 0 ? Math.floor(opts.episode) : 0;
  const seriesLabel =
    isSeries && sNum > 0 && eNum > 0
      ? ` — Temporada ${sNum}, Episodio ${eNum} (S${String(sNum).padStart(2, '0')}E${String(eNum).padStart(2, '0')})`
      : '';
  const cleanYear = opts.year ? ` (${String(opts.year).replace(/\D/g, '').slice(0, 4)})` : '';
  const partSec = targetSecondsPerPart(opts.targetDurationMin);
  const langLabel = languageContextLabel(opts.lang);
  const srtHint = opts.srtFileName
    ? `Archivo adjunto: "${opts.srtFileName}".`
    : 'Adjuntaré el archivo .srt en este mensaje.';
  const spoilerRule = opts.spoilerFree
    ? 'SIN SPOILERS DEL FINAL: corta la última parte en tensión sin revelar el desenlace definitivo ni giros finales.'
    : 'Puedes resumir la historia completa respetando el orden cronológico.';

  const schemaExample = JSON.stringify(
    {
      movie: cleanTitle,
      year: opts.year ? String(opts.year).replace(/\D/g, '').slice(0, 4) : '',
      style: {
        aspectLayout: '9:16_centered_black_bars',
        captionStyle: 'single_word_flash',
      },
      parts: [
        {
          part: 1,
          hookTitle: 'Título corto y llamativo (máx. 8 palabras)',
          segments: [
            {
              type: 'narrator',
              start: '00:01:05',
              end: '00:01:10',
              text: 'Cuando la nave aterrizó en el bosque, nadie imaginó lo que ocultaba.',
              camera: 'slow_zoom',
            },
            {
              type: 'narrator',
              start: '00:01:14',
              end: '00:01:19',
              text: 'Un solo error en el radar lo cambió todo en segundos.',
              camera: 'pan_center',
            },
            {
              type: 'clip',
              start: '00:01:21',
              end: '00:01:27',
              dialogue: 'Frase breve del diálogo real de esa escena según el .srt',
              reason: 'Momento clave con audio original de la obra',
            },
          ],
          cliffhanger: 'Giro o pregunta final en tensión para enganchar a la siguiente parte',
        },
      ],
    },
    null,
    2
  );

  return [
    `Actúa como guionista y editor experto en resúmenes verticales (9:16) de alto ritmo para TikTok/Reels.`,
    `${isSeries ? 'Serie' : 'Película'}: "${cleanTitle}"${cleanYear}${seriesLabel}.`,
    srtHint,
    '',
    'ESTILO VISUAL Y RITMO (OBLIGATORIO):',
    '- Formato recap profesional: vídeo 16:9 centrado con barras negras limpias arriba y abajo ("9:16_centered_black_bars"), subtítulos dinámicos de 1 palabra ("single_word_flash"), y cortes rápidos.',
    '- Intercala bloques cortos de narrador humano ("narrator") contando lo que ocurre con escenas reales con audio/diálogo original ("clip") en los momentos de mayor impacto, emoción o giro.',
    '',
    'REGLAS OBLIGATORIAS PARA QUE LA APP LO IMPORTE A LA PRIMERA:',
    `1. Usa EXCLUSIVAMENTE el archivo .srt adjunto como fuente de verdad para los tiempos ("HH:MM:SS") y los hechos. NO inventes escenas, nombres ni marcas de tiempo fuera del .srt.`,
    `2. Divide la historia en exactamente ${opts.partCount} partes en orden cronológico.`,
    `3. Duración objetivo por parte: aprox. ${partSec} segundos (8 a 14 segmentos por parte entre "narrator" y "clip").`,
    `4. Cada segmento "narrator" debe durar entre 3 y 6 segundos y contener UNA sola frase directa (8 a 15 palabras máximo, ritmo 2,4 palabras/seg) en ${langLabel}. Esto crea cortes visuales cada 3–6 s sin pausas raras.`,
    `5. Cada segmento "clip" debe durar entre 3 y 8 segundos con audio original real (sin narrador encima) e incluir en "dialogue" el diálogo real de ese tramo sacado del .srt.`,
    `6. Alterna 2 o 3 segmentos "narrator" rápidos seguidos de 1 segmento "clip" con diálogo real potente.`,
    `7. Gancho inmediato en el primer segmento de cada parte (empieza en acción o misterio, sin saludos ni intros lentas).`,
    `8. ${spoilerRule}`,
    `9. En "camera" usa únicamente: "slow_zoom", "pan_center" o "static".`,
    '',
    'FORMATO DE SALIDA:',
    'Devuelve ÚNICAMENTE un JSON válido (sin texto antes ni después) con esta estructura exacta:',
    schemaExample,
  ].join('\n');
}

/**
 * Parses timestamps such as "HH:MM:SS", "HH:MM:SS,500", "MM:SS", or numeric seconds.
 */
export function parseTimestampToSeconds(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Number(raw.toFixed(2));
  }
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().replace(',', '.');
  if (!clean) return null;

  if (/^\d+(?:\.\d+)?$/.test(clean)) {
    const n = Number(clean);
    return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(2)) : null;
  }

  const match = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(clean);
  if (!match) return null;
  const h = match[1] ? Number(match[1]) : 0;
  const m = Number(match[2]);
  const s = Number(match[3]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || !Number.isFinite(s)) return null;
  if (m >= 60 || s >= 60) return null;
  return Number((h * 3600 + m * 60 + s).toFixed(2));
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

function normalizeCameraCue(raw: unknown): 'slow_zoom' | 'pan_center' | 'static' {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'pan_center' || s === 'pan') return 'pan_center';
  if (s === 'static') return 'static';
  return 'slow_zoom';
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

/**
 * Parses and validates an external Gemini / ChatGPT recap script JSON.
 * Handles markdown fences, extra surrounding text, HH:MM:SS / MM:SS / numeric timestamps,
 * and optional `cuts` micro-cut arrays inside narrator segments.
 */
export function parseExternalRecapScriptJson(raw: string): ParsedExternalRecapScript {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    throw new Error('Pega o sube el JSON generado por Gemini o ChatGPT.');
  }
  if (trimmed.length > 220_000) {
    throw new Error('El JSON es demasiado grande (máximo 220 KB).');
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
  const styleObj =
    root.style && typeof root.style === 'object' ? (root.style as Record<string, unknown>) : {};
  const rawLayout = String(styleObj.aspectLayout || '').trim().toLowerCase();
  const aspectLayout: ParsedExternalRecapScript['aspectLayout'] =
    rawLayout.includes('smart_pan')
      ? '9:16_smart_pan'
      : rawLayout.includes('blur')
        ? '9:16_letterbox_blur'
        : '9:16_centered_black_bars';

  const rawCaption = String(styleObj.captionStyle || '').trim().toLowerCase();
  const captionStyle: ParsedExternalRecapScript['captionStyle'] =
    rawCaption === 'viral_karaoke'
      ? 'viral_karaoke'
      : rawCaption === 'cinema_minimal'
        ? 'cinema_minimal'
        : 'single_word_flash';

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
    warnings.push('Se han usado las primeras 6 partes (máximo de Estudio Pro).');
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
    const cliffhanger = cleanLine(partRec.cliffhanger, 140);
    const builtPartSegments: ParsedExternalRecapSegment[] = [];

    for (const rawSeg of rawSegs) {
      if (flatSegments.length >= 96) {
        warnings.push('Límite de 96 segmentos alcanzado; el resto se omitió.');
        break;
      }
      if (!rawSeg || typeof rawSeg !== 'object') continue;
      const seg = rawSeg as Record<string, unknown>;

      interface NormalizedCut {
        startSec: number;
        endSec: number | null;
        camera?: 'slow_zoom' | 'pan_center' | 'static';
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
                  camera: rec.camera !== undefined ? normalizeCameraCue(rec.camera) : undefined,
                };
              }
              const cs = parseTimestampToSeconds(entry);
              return cs !== null ? { startSec: cs, endSec: null } : null;
            })
            .filter((v): v is NormalizedCut => v !== null)
            .sort((a, b) => a.startSec - b.startSec)
        : [];

      const topStartSec = parseTimestampToSeconds(seg.start ?? seg.startSec ?? seg.from);
      const startSec = topStartSec ?? validCuts[0]?.startSec ?? null;
      if (startSec === null) {
        warnings.push(`Parte ${pIdx + 1}: un segmento sin marca de tiempo válida fue omitido.`);
        continue;
      }

      const rawEnd = parseTimestampToSeconds(seg.end ?? seg.endSec ?? seg.to);
      const rawDur =
        typeof seg.durationSec === 'number' && Number.isFinite(seg.durationSec)
          ? seg.durationSec
          : rawEnd !== null && rawEnd > startSec
            ? rawEnd - startSec
            : validCuts.length > 0 && validCuts[0].endSec !== null
              ? validCuts.reduce(
                  (acc, c) => acc + Math.max(2.5, (c.endSec ?? c.startSec + 4) - c.startSec),
                  0
                )
              : 4.5;
      const clampedDur = Number(Math.max(2.5, Math.min(22, rawDur)).toFixed(2));
      const endSec = Number((startSec + clampedDur).toFixed(2));

      const text = cleanLine(seg.text ?? seg.narrationText ?? seg.narration, 460);
      const dialogue = cleanLine(seg.dialogue ?? seg.subtitle ?? seg.subtitleText, 320);
      const reason = cleanLine(seg.reason ?? seg.actTitle ?? seg.summary, 120);
      const camera = normalizeCameraCue(seg.camera);
      let segType = normalizeSegmentType(seg.type, Boolean(text));

      if (segType === 'narrator' && !text) {
        segType = 'clip';
      }

      const splitTexts =
        segType === 'narrator' && validCuts.length >= 2
          ? splitSentencesForCuts(text, Math.min(validCuts.length, 4))
          : [text];

      if (segType === 'narrator' && splitTexts.length > 1) {
        const subCount = splitTexts.length;
        const defaultSubDur = Number(Math.max(2.5, clampedDur / subCount).toFixed(2));
        for (let ci = 0; ci < subCount; ci += 1) {
          const cutObj = validCuts[ci];
          const cutStart = cutObj?.startSec ?? Number((startSec + ci * defaultSubDur).toFixed(2));
          const cutDur =
            cutObj?.endSec !== null && cutObj?.endSec !== undefined && cutObj.endSec > cutStart
              ? Number(Math.max(2.5, Math.min(22, cutObj.endSec - cutStart)).toFixed(2))
              : defaultSubDur;
          const item: ParsedExternalRecapSegment = {
            partIndex: pIdx,
            type: 'narrator',
            startSec: cutStart,
            endSec: Number((cutStart + cutDur).toFixed(2)),
            durationSec: cutDur,
            text: splitTexts[ci],
            dialogue: '',
            reason: reason || hookTitle,
            camera: cutObj?.camera ?? camera,
          };
          builtPartSegments.push(item);
          flatSegments.push(item);
          narratorCount += 1;
          estimatedDurationSec += cutDur;
        }
        continue;
      }

      const item: ParsedExternalRecapSegment = {
        partIndex: pIdx,
        type: segType,
        startSec,
        endSec,
        durationSec: clampedDur,
        text: segType === 'narrator' ? text : '',
        dialogue: segType === 'clip' ? dialogue : '',
        reason: reason || (segType === 'clip' ? 'Escena original' : hookTitle),
        camera,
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
        cliffhanger,
        segments: builtPartSegments,
      });
    }
  });

  if (flatSegments.length === 0) {
    throw new Error(
      'No se encontró ningún segmento válido con "start" y "end" en formato HH:MM:SS.'
    );
  }

  return {
    movie: cleanLine(root.movie || root.title, 100),
    year: root.year ? String(root.year).replace(/\D/g, '').slice(0, 4) : '',
    aspectLayout,
    captionStyle,
    parts,
    flatSegments,
    narratorCount,
    clipCount,
    estimatedDurationSec: Math.round(estimatedDurationSec),
    warnings,
  };
}
