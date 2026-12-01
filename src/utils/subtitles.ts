export interface ParsedSubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

function parseTimestampToSec(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    const h = parseFloat(parts[0]) || 0;
    const m = parseFloat(parts[1]) || 0;
    const s = parseFloat(parts[2]) || 0;
    return h * 3600 + m * 60 + s;
  }
  if (parts.length === 2) {
    const m = parseFloat(parts[0]) || 0;
    const s = parseFloat(parts[1]) || 0;
    return m * 60 + s;
  }
  return 0;
}

const TIMING_ARROW_RE =
  /^((?:\d{1,3}:)?\d{1,2}:\d{1,2}(?:[.,]\d{1,3})?)\s*-->\s*((?:\d{1,3}:)?\d{1,2}:\d{1,2}(?:[.,]\d{1,3})?)(.*)$/;

function decodeSubtitleEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#0*39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 ? String.fromCharCode(n) : '';
    });
}

function cleanCueLine(line: string): string {
  return decodeSubtitleEntities(
    line
      .replace(/<[^>]+>/g, '')
      .replace(/\{\\[^}]+\}/g, '')
  ).trim();
}

/**
 * Parses both SubRip (.srt) and WebVTT (.vtt) subtitle files into sorted searchable cues.
 */
export function parseSubtitleText(rawText: string): ParsedSubtitleCue[] {
  if (!rawText) return [];
  const normalized = rawText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const lines = normalized.split('\n');
  const cues: ParsedSubtitleCue[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Skip WebVTT header / NOTE / STYLE / REGION metadata blocks until blank line
    if (
      trimmed.startsWith('WEBVTT') ||
      trimmed.startsWith('NOTE') ||
      trimmed.startsWith('STYLE') ||
      trimmed.startsWith('REGION')
    ) {
      i += 1;
      while (i < lines.length && lines[i].trim() !== '' && !TIMING_ARROW_RE.test(lines[i].trim())) {
        i += 1;
      }
      continue;
    }

    const timingMatch = trimmed.match(TIMING_ARROW_RE);
    if (!timingMatch) {
      i += 1;
      continue;
    }

    const startSec = parseTimestampToSec(timingMatch[1]);
    const endSec = parseTimestampToSec(timingMatch[2]);
    i += 1;

    const textLines: string[] = [];
    while (i < lines.length) {
      const nextRaw = lines[i];
      const nextTrimmed = nextRaw.trim();
      if (!nextTrimmed) {
        i += 1;
        break;
      }
      // Handle malformed SRTs where cues lack blank separator lines
      if (TIMING_ARROW_RE.test(nextTrimmed)) {
        break;
      }
      if (
        /^\d+$/.test(nextTrimmed) &&
        i + 1 < lines.length &&
        TIMING_ARROW_RE.test(lines[i + 1].trim())
      ) {
        break;
      }
      const cleaned = cleanCueLine(nextTrimmed);
      if (cleaned) textLines.push(cleaned);
      i += 1;
    }

    if (endSec > startSec && textLines.length > 0) {
      cues.push({
        startSec,
        endSec,
        text: textLines.join('\n'),
      });
    }
  }

  cues.sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
  return cues;
}

export function findActiveSubtitleText(
  cues: ParsedSubtitleCue[],
  currentTimeSec: number,
  offsetSec: number
): string | null {
  if (!cues.length || !Number.isFinite(currentTimeSec)) return null;
  const adjustedTime = currentTimeSec - (Number.isFinite(offsetSec) ? offsetSec : 0);

  // Upper bound: first cue with startSec > adjustedTime (sorted ascending by startSec)
  let low = 0;
  let high = cues.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (cues[mid].startSec <= adjustedTime) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }

  if (low === 0) return null;

  const activeTexts: string[] = [];
  for (let idx = 0; idx < low; idx += 1) {
    const cue = cues[idx];
    if (adjustedTime <= cue.endSec && cue.text) {
      if (!activeTexts.includes(cue.text)) {
        activeTexts.push(cue.text);
      }
    }
  }

  return activeTexts.length > 0 ? activeTexts.join('\n') : null;
}
