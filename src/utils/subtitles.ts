export interface ParsedSubtitleCue {
  start: number;
  end: number;
  text: string;
}

function parseTimestampSec(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':').map((p) => Number.parseFloat(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
}

export function parseSubtitleText(rawText: string): ParsedSubtitleCue[] {
  const normalized = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const cues: ParsedSubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (/^WEBVTT/i.test(lines[0]) || /^NOTE\b/i.test(lines[0])) continue;

    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;
    const [startRaw, endRawWithSettings] = lines[timeLineIdx].split('-->');
    if (!startRaw || !endRawWithSettings) continue;
    const endRaw = endRawWithSettings.trim().split(/\s+/)[0] || '';
    const start = parseTimestampSec(startRaw);
    const end = parseTimestampSec(endRaw);
    const text = lines
      .slice(timeLineIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!text || end <= start) continue;
    cues.push({ start, end, text });
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function findActiveSubtitleText(
  cues: ParsedSubtitleCue[],
  currentTimeSec: number
): string {
  if (!Array.isArray(cues) || cues.length === 0 || !Number.isFinite(currentTimeSec)) {
    return '';
  }
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid];
    if (currentTimeSec < cue.start) {
      hi = mid - 1;
    } else if (currentTimeSec > cue.end) {
      lo = mid + 1;
    } else {
      return cue.text;
    }
  }
  return '';
}

export async function translateSubtitleCues(
  cues: ParsedSubtitleCue[],
  targetLang: string,
  signal?: AbortSignal
): Promise<ParsedSubtitleCue[]> {
  if (!Array.isArray(cues) || cues.length === 0) return [];
  try {
    const res = await fetch('/api/subtitles/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetLang, cues: cues.slice(0, 600) }),
      signal,
    });
    if (!res.ok) return cues;
    const data = (await res.json()) as { cues?: ParsedSubtitleCue[] };
    return Array.isArray(data.cues) && data.cues.length > 0 ? data.cues : cues;
  } catch {
    return cues;
  }
}
