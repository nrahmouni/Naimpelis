import type { CineStudioSceneCandidate } from '../../shared/cineStudioTypes.ts';

/** Only use distinct, actually sampled frames. Never pad a plan with invented scenes. */
export function editorialCandidates(input: CineStudioSceneCandidate[]): CineStudioSceneCandidate[] {
  const seen = new Set<string>();
  const ordered = input.filter((c) => c && typeof c.id === 'string' &&
    Number.isFinite(c.startSec) && c.startSec >= 0 && !c.isDarkOrStatic &&
    c.thumbnailDataUrl?.startsWith('data:image/jpeg;base64,'))
    .sort((a,b) => a.startSec - b.startSec);
  const out: CineStudioSceneCandidate[] = [];
  for (const c of ordered) {
    if (seen.has(c.id) || (out.length && c.startSec - out[out.length - 1].startSec < 3)) continue;
    seen.add(c.id); out.push(c);
  }
  return out;
}

export function selectEditorialCandidates(pool: CineStudioSceneCandidate[], count: number): CineStudioSceneCandidate[] {
  if (count < 1 || pool.length < count) throw new Error('No hay suficientes escenas verificadas para este montaje.');
  const result: CineStudioSceneCandidate[] = [];
  for (let i=0; i<count; i++) {
    const start = Math.floor(i * pool.length / count);
    const end = Math.floor((i+1) * pool.length / count);
    const window = pool.slice(start,end);
    window.sort((a,b) => (b.audioPeakScore + b.motionScore) - (a.audioPeakScore + a.motionScore));
    result.push(window[0]);
  }
  return result;
}

export function isEditorialSequence(ids: unknown[], pool: CineStudioSceneCandidate[], count: number): boolean {
  if (ids.length !== count || new Set(ids).size !== count) return false;
  const times = new Map(pool.map(c => [c.id,c.startSec]));
  let previous = -Infinity;
  for (const id of ids) {
    if (typeof id !== 'string') return false;
    const time = times.get(id);
    if (time === undefined || time <= previous) return false;
    previous = time;
  }
  return true;
}

export function editorialClipDuration(start: number, requested: number, sourceLimit: number, nextStart?: number): number {
  const limit = Math.min(sourceLimit, nextStart ?? sourceLimit);
  const duration = Math.min(requested, limit - start);
  if (!Number.isFinite(duration) || duration < 3) throw new Error('La toma no tiene suficiente vídeo real dentro de los límites seleccionados.');
  return Math.floor(duration * 1000) / 1000;
}

export {
  buildNarrativeArcPlan,
  evaluateExportReadiness,
  filterVerifiedCandidates,
  type ExportCheckStatus,
  type ExportReadinessCheck,
  type ExportReadinessReport,
  type NarrativeArcBeat,
  type NarrativeBeatRole,
  type NarrativeSubtitleCue,
} from '../../shared/cineStudioEditorialAudit.ts';

