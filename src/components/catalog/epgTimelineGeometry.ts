/** Timeline geometry uses verified timestamps only, never interpolated schedules. */
export interface TimelineProgram {
  title: string;
  startMs: number;
  stopMs: number;
}
export interface TimelineBlock<T extends TimelineProgram> {
  program: T;
  leftPct: number;
  widthPct: number;
  live: boolean;
}
export const HALF_HOUR_MS = 30 * 60_000;
export const GUIDE_WINDOW_MS = 6 * HALF_HOUR_MS;

export function getTimelineBlocks<T extends TimelineProgram>(
  programs: readonly (T | null | undefined)[],
  windowStart: number,
  windowEnd: number,
  now: number,
): TimelineBlock<T>[] {
  if (!Number.isFinite(windowStart) || !Number.isFinite(windowEnd) || windowEnd <= windowStart) return [];
  const valid = programs.filter((p): p is T => Boolean(p && typeof p.title === 'string' && p.title.trim() && Number.isFinite(p.startMs) && Number.isFinite(p.stopMs) && p.stopMs > p.startMs));
  const seen = new Set<string>();
  const result: TimelineBlock<T>[] = [];
  let previousEnd = windowStart;
  for (const program of [...valid].sort((a,b) => a.startMs - b.startMs || a.stopMs - b.stopMs)) {
    const key = program.startMs + ':' + program.stopMs + ':' + program.title;
    if (seen.has(key)) continue;
    seen.add(key);
    const start = Math.max(windowStart, program.startMs, previousEnd);
    const end = Math.min(windowEnd, program.stopMs);
    if (end <= start) continue;
    result.push({ program, leftPct: (start-windowStart)/(windowEnd-windowStart)*100, widthPct: (end-start)/(windowEnd-windowStart)*100, live: now >= program.startMs && now < program.stopMs });
    previousEnd = end;
  }
  return result;
}
