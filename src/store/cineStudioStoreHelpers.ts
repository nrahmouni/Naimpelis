import type {
  CineStudioPartRenderProgress,
  CineStudioProject,
  CineStudioSceneCandidate,
  CineStudioSceneClip,
  CineStudioSceneVisualShot,
} from '../../shared/cineStudioTypes';

export interface CineStudioSseDeltaPayload {
  delta: true;
  id: string;
  status: CineStudioProject['status'];
  progressPct?: number;
  statusMessage?: string;
  partRenderProgress?: CineStudioPartRenderProgress[];
  viralClipRenderProgress?: CineStudioPartRenderProgress[];
  updatedAt?: number;
}

/**
 * Generates a collision-resistant scene ID using Web Crypto when available.
 */
export function generateUniqueSceneId(prefix = 'sc'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Extracts ONLY user-owned editorial fields so undo/redo never overwrites
 * server-owned render outputs, job status, progress, or QA reports.
 */
export function extractEditorialUndoPatch(
  snapshot: CineStudioProject
): Partial<CineStudioProject> {
  return {
    title: snapshot.title,
    scenes: snapshot.scenes,
    viralClips: snapshot.viralClips,
    partMeta: snapshot.partMeta,
    partCount: snapshot.partCount,
    reframeMode: snapshot.reframeMode,
    colorGrade: snapshot.colorGrade,
    subtitlePreset: snapshot.subtitlePreset,
    captionsConfig: snapshot.captionsConfig,
    musicMood: snapshot.musicMood,
    musicVolume: snapshot.musicVolume,
    duckingEnabled: snapshot.duckingEnabled,
    narrationEnabled: snapshot.narrationEnabled,
    viralAudioMode: snapshot.viralAudioMode,
    interleaveLeadInSec: snapshot.interleaveLeadInSec,
    voiceId: snapshot.voiceId,
    voiceProvider: snapshot.voiceProvider,
    voiceRate: snapshot.voiceRate,
    watermarkEnabled: snapshot.watermarkEnabled,
    watermarkText: snapshot.watermarkText,
    povHeaderText: snapshot.povHeaderText,
    partBannerStyle: snapshot.partBannerStyle,
    endingMode: snapshot.endingMode,
    introCardEnabled: snapshot.introCardEnabled,
    doubleHookMotionEnabled: snapshot.doubleHookMotionEnabled,
    srtOffsetMs: snapshot.srtOffsetMs,
    srtDriftRatio: snapshot.srtDriftRatio,
    targetFps: snapshot.targetFps,
    resolution: snapshot.resolution,
    aspectRatio: snapshot.aspectRatio,
    exportQualityProfile: snapshot.exportQualityProfile,
    maxPartSizeMb: snapshot.maxPartSizeMb,
    exportDualVertical: snapshot.exportDualVertical,
    combinedVideo: snapshot.combinedVideo,
    tiktokCensorSubtitles: snapshot.tiktokCensorSubtitles,
    antiCopyrightConfig: snapshot.antiCopyrightConfig,
    audioMixConfig: snapshot.audioMixConfig,
  };
}

/**
 * Applies an editorial snapshot onto the current live project while preserving
 * all server-owned fields (outputs, status, progressPct, referencePackInfo, errorReport).
 */
export function mergeProjectWithEditorialSnapshot(
  liveProject: CineStudioProject,
  editorialSnapshot: CineStudioProject
): CineStudioProject {
  return {
    ...liveProject,
    ...extractEditorialUndoPatch(editorialSnapshot),
    updatedAt: Date.now(),
  };
}

/**
 * Merges either a full CineStudioProject payload or a compact SSE delta update
 * into the current in-memory project state.
 */
export function mergeSsePayloadIntoProject(
  current: CineStudioProject | null,
  rawPayload: unknown
): CineStudioProject | null {
  if (!rawPayload || typeof rawPayload !== 'object') return null;
  const rec = rawPayload as Record<string, unknown>;
  if (rec.delta === true) {
    const delta = rawPayload as CineStudioSseDeltaPayload;
    if (!current || current.id !== delta.id) return null;
    return {
      ...current,
      status: delta.status,
      ...(typeof delta.progressPct === 'number' ? { progressPct: delta.progressPct } : {}),
      ...(typeof delta.statusMessage === 'string' ? { statusMessage: delta.statusMessage } : {}),
      ...(Array.isArray(delta.partRenderProgress)
        ? { partRenderProgress: delta.partRenderProgress }
        : {}),
      ...(Array.isArray(delta.viralClipRenderProgress)
        ? { viralClipRenderProgress: delta.viralClipRenderProgress }
        : {}),
      updatedAt: typeof delta.updatedAt === 'number' ? delta.updatedAt : Date.now(),
    };
  }
  if (typeof rec.id === 'string' && Array.isArray(rec.scenes)) {
    return rawPayload as CineStudioProject;
  }
  return null;
}

/**
 * Swaps a scene's source clip with a candidate from the pool, clearing any stale
 * V3 multi-visual shot array so the renderer uses the newly selected take.
 */
export function applySwapSceneCandidate(
  scenes: CineStudioSceneClip[],
  sceneId: string,
  cand: CineStudioSceneCandidate
): CineStudioSceneClip[] {
  return scenes.map((sc) =>
    sc.id === sceneId
      ? {
          ...sc,
          sourceStartSec: cand.startSec,
          sourceDurationSec: Math.max(0.5, cand.durationSec),
          focalPanRatio: cand.focalPanRatio,
          focus: sc.focus
            ? {
                ...sc.focus,
                x: cand.focalPanRatio,
                position:
                  cand.focalPanRatio < 0.35
                    ? 'left'
                    : cand.focalPanRatio > 0.65
                      ? 'right'
                      : 'center',
              }
            : undefined,
          thumbnailDataUrl: cand.thumbnailDataUrl || sc.thumbnailDataUrl,
          audioPeakScore: cand.audioPeakScore,
          trimInSec: 0,
          trimOutSec: 0,
          visuals: undefined,
        }
      : sc
  );
}

function splitTextInHalf(text: string): [string, string] {
  const clean = text.trim();
  if (!clean) return ['', ''];
  const words = clean.split(/\s+/);
  if (words.length <= 1) return [clean, ''];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
}

function sumVisualsDuration(visuals: CineStudioSceneVisualShot[]): number {
  return visuals.reduce((acc, v) => acc + Math.max(0.35, v.endSec - v.startSec), 0);
}

/**
 * Splits a scene proportionally within its real available bounds, partitioning
 * multi-visual shots and splitting narration/subtitle text cleanly across both halves.
 */
export function applySplitScene(
  scenes: CineStudioSceneClip[],
  sceneId: string,
  newSceneId: string
): CineStudioSceneClip[] | null {
  const idx = scenes.findIndex((s) => s.id === sceneId);
  if (idx < 0) return null;
  const orig = scenes[idx];
  const hasVisuals = Array.isArray(orig.visuals) && orig.visuals.length > 0;
  const [narA, narB] = splitTextInHalf(orig.narrationText || '');
  const [subA, subB] = splitTextInHalf(orig.subtitleText || '');

  if (hasVisuals && orig.visuals) {
    const visuals = orig.visuals;
    let firstVisuals: CineStudioSceneVisualShot[];
    let secondVisuals: CineStudioSceneVisualShot[];

    if (visuals.length >= 2) {
      const splitIdx = Math.ceil(visuals.length / 2);
      firstVisuals = visuals.slice(0, splitIdx);
      secondVisuals = visuals.slice(splitIdx);
    } else {
      const only = visuals[0];
      const shotDur = only.endSec - only.startSec;
      if (!Number.isFinite(shotDur) || shotDur < 0.8) return null;
      const midSec = Number((only.startSec + shotDur / 2).toFixed(2));
      firstVisuals = [{ ...only, endSec: midSec }];
      secondVisuals = [{ ...only, startSec: midSec }];
    }

    const firstDur = Number(sumVisualsDuration(firstVisuals).toFixed(2));
    const secondDur = Number(sumVisualsDuration(secondVisuals).toFixed(2));
    const first: CineStudioSceneClip = {
      ...orig,
      sourceStartSec: firstVisuals[0].startSec,
      sourceDurationSec: firstDur,
      trimInSec: 0,
      trimOutSec: 0,
      visuals: firstVisuals,
      narrationText: narA,
      subtitleText: subA,
      narrationAudioFile: undefined,
      narrationAudioUrl: undefined,
      narrationDurationSec: undefined,
      wordTimestamps: [],
    };
    const second: CineStudioSceneClip = {
      ...orig,
      id: newSceneId,
      sourceStartSec: secondVisuals[0].startSec,
      sourceDurationSec: secondDur,
      trimInSec: 0,
      trimOutSec: 0,
      visuals: secondVisuals,
      narrationText: narB,
      subtitleText: subB,
      narrationAudioFile: undefined,
      narrationAudioUrl: undefined,
      narrationDurationSec: undefined,
      wordTimestamps: [],
    };
    const next = [...scenes];
    next.splice(idx, 1, first, second);
    return next;
  }

  const netDur = orig.sourceDurationSec - orig.trimInSec - orig.trimOutSec;
  if (!Number.isFinite(netDur) || netDur < 0.8) return null;
  const firstStart = Number((orig.sourceStartSec + orig.trimInSec).toFixed(2));
  const firstDur = Number((netDur / 2).toFixed(2));
  const secondDur = Number((netDur - firstDur).toFixed(2));
  if (firstDur < 0.35 || secondDur < 0.35) return null;

  const first: CineStudioSceneClip = {
    ...orig,
    sourceStartSec: firstStart,
    sourceDurationSec: firstDur,
    trimInSec: 0,
    trimOutSec: 0,
    narrationText: narA,
    subtitleText: subA,
    narrationAudioFile: undefined,
    narrationAudioUrl: undefined,
    narrationDurationSec: undefined,
    wordTimestamps: [],
  };
  const second: CineStudioSceneClip = {
    ...orig,
    id: newSceneId,
    sourceStartSec: Number((firstStart + firstDur).toFixed(2)),
    sourceDurationSec: secondDur,
    trimInSec: 0,
    trimOutSec: 0,
    narrationText: narB,
    subtitleText: subB,
    narrationAudioFile: undefined,
    narrationAudioUrl: undefined,
    narrationDurationSec: undefined,
    wordTimestamps: [],
  };
  const next = [...scenes];
  next.splice(idx, 1, first, second);
  return next;
}

/**
 * Duplicates a scene immediately after itself in the same part without re-sorting
 * across parts or colliding IDs.
 */
export function applyDuplicateScene(
  scenes: CineStudioSceneClip[],
  sceneId: string,
  newSceneId: string,
  candidatePool: CineStudioSceneCandidate[],
  hasEditorialEvidence: boolean
): { scenes: CineStudioSceneClip[]; clonedId: string } | null {
  const idx = scenes.findIndex((s) => s.id === sceneId);
  if (idx < 0) return null;
  const orig = scenes[idx];

  if (hasEditorialEvidence) {
    const nextUnused = candidatePool.find(
      (cand) => !scenes.some((sc) => Math.abs(sc.sourceStartSec - cand.startSec) < 3)
    );
    if (!nextUnused) return null;
    const clone: CineStudioSceneClip = {
      ...orig,
      id: newSceneId,
      actTitle: `${orig.actTitle} (Copia)`,
      sourceStartSec: nextUnused.startSec,
      sourceDurationSec: Math.max(0.5, Math.min(orig.sourceDurationSec, nextUnused.durationSec)),
      trimInSec: 0,
      trimOutSec: 0,
      visuals: undefined,
      thumbnailDataUrl: nextUnused.thumbnailDataUrl || orig.thumbnailDataUrl,
      focalPanRatio: nextUnused.focalPanRatio,
      audioPeakScore: nextUnused.audioPeakScore,
    };
    const next = [...scenes];
    next.splice(idx + 1, 0, clone);
    return { scenes: next, clonedId: clone.id };
  }

  const clone: CineStudioSceneClip = {
    ...orig,
    id: newSceneId,
    actTitle: `${orig.actTitle} (Copia)`,
    visuals: orig.visuals ? orig.visuals.map((v) => ({ ...v })) : undefined,
  };
  const next = [...scenes];
  next.splice(idx + 1, 0, clone);
  return { scenes: next, clonedId: clone.id };
}
