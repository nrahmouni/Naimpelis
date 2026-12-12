/**
 * @module src/utils/dualSubtitles
 * @description Pure WebVTT/SRT subtitle cue parser and dual-subtitle time synchronizer.
 */

export interface SimpleSubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

export interface DualSubtitleFrame {
  primaryText: string | null;
  secondaryText: string | null;
}

function parseTimestampToSec(raw: string): number | null {
  const clean = String(raw || '').trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length < 2 || parts.length > 3) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (nums.length === 3) {
    return nums[0] * 3600 + nums[1] * 60 + nums[2];
  }
  return nums[0] * 60 + nums[1];
}

export function normalizeCueText(raw: string): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/**
 * Parses WebVTT or SRT text into sorted subtitle cues.
 */
export function parseSubtitleCues(rawContent: string): SimpleSubtitleCue[] {
  const text = String(rawContent || '').replace(/^\uFEFF/, '');
  if (!text.trim()) return [];
  const blocks = text.split(/\r?\n\r?\n+/);
  const cues: SimpleSubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE')) continue;

    const timingIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingIdx === -1) continue;

    const timingLine = lines[timingIdx];
    const [rawStart, rawEndPart] = timingLine.split('-->');
    if (!rawStart || !rawEndPart) continue;
    const rawEnd = rawEndPart.trim().split(/\s+/)[0] || '';
    const startSec = parseTimestampToSec(rawStart);
    const endSec = parseTimestampToSec(rawEnd);
    if (startSec === null || endSec === null || endSec <= startSec) continue;

    const body = normalizeCueText(lines.slice(timingIdx + 1).join('\n'));
    if (!body) continue;
    cues.push({ startSec, endSec, text: body });
  }

  cues.sort((a, b) => a.startSec - b.startSec);
  return cues;
}

/**
 * Binary-search lookup for active cue at playback time `timeSec + offsetSec`.
 */
export function findActiveSubtitleCue(
  cues: ReadonlyArray<SimpleSubtitleCue>,
  currentTimeSec: number,
  offsetSec = 0
): string | null {
  if (!Array.isArray(cues) || cues.length === 0 || !Number.isFinite(currentTimeSec)) {
    return null;
  }
  const target = currentTimeSec + (Number.isFinite(offsetSec) ? offsetSec : 0);
  if (target < 0) return null;

  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const cue = cues[mid];
    if (target < cue.startSec) {
      hi = mid - 1;
    } else if (target > cue.endSec) {
      lo = mid + 1;
    } else {
      return cue.text;
    }
  }
  return null;
}

/**
 * Resolves synchronized primary + secondary subtitle lines for the current frame.
 */
export function resolveDualSubtitleFrame(params: {
  primaryCues: ReadonlyArray<SimpleSubtitleCue>;
  secondaryCues?: ReadonlyArray<SimpleSubtitleCue>;
  currentTimeSec: number;
  primaryOffsetSec?: number;
  secondaryOffsetSec?: number;
}): DualSubtitleFrame {
  const primaryText = findActiveSubtitleCue(
    params.primaryCues,
    params.currentTimeSec,
    params.primaryOffsetSec ?? 0
  );
  const secondaryText =
    params.secondaryCues && params.secondaryCues.length > 0
      ? findActiveSubtitleCue(
          params.secondaryCues,
          params.currentTimeSec,
          params.secondaryOffsetSec ?? params.primaryOffsetSec ?? 0
        )
      : null;

  return { primaryText, secondaryText };
}
