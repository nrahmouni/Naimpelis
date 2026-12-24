import type { CineStudioProject, CineStudioSceneClip } from '../../../shared/cineStudioTypes';

export interface TimelineSceneLayoutRow {
  scene: CineStudioSceneClip;
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  leftPx: number;
  widthPx: number;
}

export interface TimelinePartSpan {
  partIndex: number;
  partNumber: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  leftPx: number;
  widthPx: number;
  sceneCount: number;
}

export interface TimelineLayoutResult {
  introDurationSec: number;
  introWidthPx: number;
  rows: TimelineSceneLayoutRow[];
  parts: TimelinePartSpan[];
  totalDurationSec: number;
  totalWidthPx: number;
}

/**
 * Calculates the real effective playback duration of a scene clip, honoring V3 multi-visual
 * shot arrays, trim bounds, playback speed, and guided narration duration without artificial clamps.
 */
export function computeEffectiveSceneDuration(
  sc: CineStudioSceneClip,
  project: Pick<
    CineStudioProject,
    'viralAudioMode' | 'viralFactoryMode' | 'narrationEnabled' | 'interleaveLeadInSec'
  >
): number {
  const hasVisuals = Array.isArray(sc.visuals) && sc.visuals.length > 0;
  const rawVisualDur = hasVisuals && sc.visuals
    ? sc.visuals.reduce((sum, v) => {
        const d = Number(v.endSec) - Number(v.startSec);
        return sum + (Number.isFinite(d) && d > 0.35 ? d : 0.35);
      }, 0)
    : Math.max(0.35, Number(sc.sourceDurationSec || 0) - Number(sc.trimInSec || 0) - Number(sc.trimOutSec || 0));

  const safeSpeed = Math.max(0.5, Math.min(2.0, Number(sc.speed) || 1));
  const scaledVideoDur = rawVisualDur / safeSpeed;

  const effectiveAudioMode =
    project.viralAudioMode ||
    (project.viralFactoryMode && !project.narrationEnabled ? 'original_only' : 'interleaved_hybrid');
  const leadIn =
    typeof sc.narrationDelaySec === 'number' && Number.isFinite(sc.narrationDelaySec)
      ? Math.max(0, sc.narrationDelaySec)
      : effectiveAudioMode === 'interleaved_hybrid'
        ? (project.interleaveLeadInSec ?? 2.4)
        : 0;
  const ttsDur =
    project.narrationEnabled &&
    effectiveAudioMode !== 'original_only' &&
    !sc.keepOriginalDialogue &&
    typeof sc.narrationDurationSec === 'number' &&
    Number.isFinite(sc.narrationDurationSec) &&
    sc.narrationDurationSec > 0
      ? sc.narrationDurationSec + leadIn + 0.4
      : 0;

  return Math.max(0.35, Math.max(scaledVideoDur, ttsDur));
}

/**
 * Computes exact proportional pixel coordinates for every scene and part boundary
 * so the playhead cursor stays 100% aligned with clips at every zoom level.
 */
export function computeTimelineLayout(
  project: Pick<
    CineStudioProject,
    | 'introCardEnabled'
    | 'scenes'
    | 'viralAudioMode'
    | 'viralFactoryMode'
    | 'narrationEnabled'
    | 'interleaveLeadInSec'
  >,
  pxPerSec: number
): TimelineLayoutResult {
  const safePxPerSec = Math.max(4, Math.min(60, Number(pxPerSec) || 11));
  const introDurationSec = project.introCardEnabled ? 2.4 : 0;
  const introWidthPx = introDurationSec * safePxPerSec;

  let cursor = introDurationSec;
  const rows: TimelineSceneLayoutRow[] = [];
  const partMap = new Map<number, TimelinePartSpan>();

  for (let i = 0; i < project.scenes.length; i += 1) {
    const sc = project.scenes[i];
    const durationSec = computeEffectiveSceneDuration(sc, project);
    const startSec = cursor;
    const endSec = cursor + durationSec;
    const leftPx = startSec * safePxPerSec;
    const widthPx = Math.max(2, durationSec * safePxPerSec);

    rows.push({
      scene: sc,
      index: i,
      startSec,
      endSec,
      durationSec,
      leftPx,
      widthPx,
    });

    const existingPart = partMap.get(sc.partIndex);
    if (!existingPart) {
      partMap.set(sc.partIndex, {
        partIndex: sc.partIndex,
        partNumber: sc.partIndex + 1,
        startSec,
        endSec,
        durationSec,
        leftPx,
        widthPx,
        sceneCount: 1,
      });
    } else {
      existingPart.endSec = Math.max(existingPart.endSec, endSec);
      existingPart.durationSec += durationSec;
      existingPart.widthPx = (existingPart.endSec - existingPart.startSec) * safePxPerSec;
      existingPart.sceneCount += 1;
    }

    cursor = endSec;
  }

  const totalDurationSec = Math.max(12, cursor);
  const totalWidthPx = Math.max(680, Math.ceil(totalDurationSec * safePxPerSec));
  const parts = Array.from(partMap.values()).sort((a, b) => a.partIndex - b.partIndex);

  return {
    introDurationSec,
    introWidthPx,
    rows,
    parts,
    totalDurationSec,
    totalWidthPx,
  };
}
