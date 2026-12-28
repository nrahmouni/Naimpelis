import type {
  CineStudioExportProfile,
  CineStudioPartMeta,
  CineStudioSceneClip,
  CineStudioSceneVisualShot,
} from './cineStudioTypes';

export interface CineStudioPartDurationBudget {
  minDurationSec: number;
  idealMinSec: number;
  idealMaxSec: number;
  narrationRatio: number;
  clipRatio: number;
  narrationTargetSec: number;
  clipTargetSec: number;
  wordsPerSec: number;
  minWords: number;
  maxWords: number;
  minVisualCoverageSec: number;
  recommendedVoiceSpeed: number;
}

export interface CineStudioPartDurationAdjustment {
  partNumber: number;
  targetDurationSec: number;
  beforeSec: number;
  afterSec: number;
  voiceAtempoApplied: number;
  relaxedClipSpeedCount: number;
  expandedVisualShotsCount: number;
  stillShortSec: number;
}

export interface CineStudioReconcileDurationsResult {
  scenes: CineStudioSceneClip[];
  adjustments: CineStudioPartDurationAdjustment[];
  warnings: string[];
}

/**
 * Calibrated speaking rate for Edge Neural TTS (storytelling prosody).
 * Spanish Neural voices (e.g. AlvaroNeural / DaliaNeural) average ~3.05 words/sec at 1.0x;
 * English Neural voices average ~2.80 words/sec at 1.0x.
 */
export function estimateCalibratedWordsPerSecond(
  voiceSpeed = 1.04,
  language?: string
): number {
  const safeSpeed =
    typeof voiceSpeed === 'number' && Number.isFinite(voiceSpeed)
      ? Math.max(0.75, Math.min(1.4, voiceSpeed))
      : 1.04;
  const isEn = typeof language === 'string' && /^en\b/i.test(language.trim());
  const baseWps = isEn ? 2.8 : 3.05;
  return Number(Math.max(2.0, Math.min(4.2, baseWps * safeSpeed)).toFixed(2));
}

export function getRecommendedVoiceSpeedForProfile(
  exportProfile?: CineStudioExportProfile
): number {
  if (exportProfile === 'viral_growth_55s') return 1.1;
  if (exportProfile === 'viral_standard_75s') return 1.07;
  return 1.06;
}

export function computeCineStudioPartDurationBudget(opts: {
  targetDurationSec: number;
  targetNarrationRatio?: number;
  voiceSpeed?: number;
  language?: string;
  exportProfile?: CineStudioExportProfile;
}): CineStudioPartDurationBudget {
  const minDurationSec = Math.max(
    25,
    Math.min(180, Math.round(Number.isFinite(opts.targetDurationSec) ? opts.targetDurationSec : 55))
  );
  const narrationRatio =
    typeof opts.targetNarrationRatio === 'number' && Number.isFinite(opts.targetNarrationRatio)
      ? Math.max(0.2, Math.min(0.95, Number(opts.targetNarrationRatio.toFixed(2))))
      : 0.78;
  const clipRatio = Number((1 - narrationRatio).toFixed(2));
  const recommendedVoiceSpeed =
    typeof opts.voiceSpeed === 'number' && Number.isFinite(opts.voiceSpeed)
      ? Math.max(0.85, Math.min(1.3, Number(opts.voiceSpeed.toFixed(2))))
      : getRecommendedVoiceSpeedForProfile(opts.exportProfile);

  // Target window sits safely above the minimum floor so real TTS variance never dips under targetDurationSec
  const idealMinSec = minDurationSec + 2;
  const idealMaxSec = minDurationSec + Math.min(10, Math.max(6, Math.round(minDurationSec * 0.11)));

  const narrationTargetSec = Number((idealMinSec * narrationRatio).toFixed(1));
  const clipTargetSec = Number((idealMinSec * clipRatio).toFixed(1));
  const wordsPerSec = estimateCalibratedWordsPerSecond(recommendedVoiceSpeed, opts.language);

  const minWords = Math.max(30, Math.ceil(narrationTargetSec * wordsPerSec));
  const maxWords = Math.max(
    minWords + 14,
    Math.ceil(idealMaxSec * narrationRatio * wordsPerSec)
  );

  return {
    minDurationSec,
    idealMinSec,
    idealMaxSec,
    narrationRatio,
    clipRatio,
    narrationTargetSec,
    clipTargetSec,
    wordsPerSec,
    minWords,
    maxWords,
    minVisualCoverageSec: minDurationSec,
    recommendedVoiceSpeed,
  };
}

export function countSpokenWords(text: string | undefined): number {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function computeVisualsTotalDurationSec(
  visuals: CineStudioSceneVisualShot[] | undefined
): number {
  if (!Array.isArray(visuals) || visuals.length === 0) return 0;
  return visuals.reduce((acc, v) => {
    const rate =
      typeof v.playbackRate === 'number' && Number.isFinite(v.playbackRate)
        ? Math.max(0.75, Math.min(1.35, v.playbackRate))
        : 1;
    const raw = Math.max(0.4, (v.endSec || 0) - (v.startSec || 0));
    return acc + raw / rate;
  }, 0);
}

/**
 * Mirrors renderSceneClipMp4 duration math in cineStudioEngine.ts so pre-render checks
 * and reconciliation match the actual FFmpeg output within ~0.3s.
 */
export function estimateSceneRenderedDurationSec(
  scene: CineStudioSceneClip,
  opts: {
    voiceRate?: number;
    clipPlaybackRate?: number;
    language?: string;
    narrationEnabled?: boolean;
    maxVoiceAdaptRatio?: number;
  } = {}
): number {
  const rawClipDur = Math.max(
    2.2,
    (scene.sourceDurationSec || 2.2) - (scene.trimInSec || 0) - (scene.trimOutSec || 0)
  );
  const baseSpeed = Math.max(0.5, Math.min(2.0, scene.speed || 1));
  const cfgClipRate =
    typeof opts.clipPlaybackRate === 'number' && Number.isFinite(opts.clipPlaybackRate)
      ? Math.max(0.9, Math.min(1.25, opts.clipPlaybackRate))
      : 1.0;

  if (scene.keepOriginalDialogue || opts.narrationEnabled === false) {
    const effSpeed =
      Math.abs(baseSpeed - 1) >= 0.02
        ? baseSpeed
        : scene.keepOriginalDialogue && cfgClipRate > 1.005
          ? cfgClipRate
          : baseSpeed;
    return Math.max(2.2, Math.min(90, rawClipDur / effSpeed));
  }

  const narDelay =
    typeof scene.narrationDelaySec === 'number' && Number.isFinite(scene.narrationDelaySec)
      ? Math.max(0, Math.min(8, scene.narrationDelaySec))
      : 0;
  const ttsPad = narDelay > 0.2 ? 0.18 : 0.15;

  const rawNarDur =
    typeof scene.narrationDurationSec === 'number' && scene.narrationDurationSec > 0.15
      ? scene.narrationDurationSec
      : countSpokenWords(scene.narrationText) > 0
        ? countSpokenWords(scene.narrationText) /
          estimateCalibratedWordsPerSecond(opts.voiceRate ?? 1.05, opts.language)
        : 0;

  if (rawNarDur <= 0.15) {
    return Math.max(2.2, Math.min(90, rawClipDur / baseSpeed));
  }

  const visualsDur = computeVisualsTotalDurationSec(scene.visuals);
  const scaledVideoDur = Math.max(rawClipDur / baseSpeed, visualsDur);
  let atempo =
    typeof scene.voiceAtempoOverride === 'number' && Number.isFinite(scene.voiceAtempoOverride)
      ? Math.max(0.88, Math.min(1.15, scene.voiceAtempoOverride))
      : 1.0;

  // Model adaptive voice speed-up only when no explicit slowdown override / floor is set
  const maxAdapt = opts.maxVoiceAdaptRatio ?? 1.12;
  if (
    scene.voiceAtempoOverride === undefined &&
    scene.minRenderedDurationSec === undefined &&
    maxAdapt > 1.005
  ) {
    const availWindow = Math.max(1.2, scaledVideoDur - narDelay - ttsPad);
    if (rawNarDur > availWindow + 0.08) {
      atempo = Math.min(maxAdapt, Math.max(1.0, rawNarDur / availWindow));
    }
  }

  const adaptedNarDur = rawNarDur / atempo;
  const ttsDur = adaptedNarDur + narDelay + ttsPad;
  const hasMultiVisuals = Array.isArray(scene.visuals) && scene.visuals.length >= 2;
  const maxSafeSingleShot = Math.max(scaledVideoDur, Math.min(90, scaledVideoDur * 1.15 + 0.8));
  const boundedTtsDur = hasMultiVisuals ? ttsDur : Math.min(ttsDur, maxSafeSingleShot);
  const floorDur =
    typeof scene.minRenderedDurationSec === 'number' && Number.isFinite(scene.minRenderedDurationSec)
      ? scene.minRenderedDurationSec
      : 0;

  return Math.max(2.2, Math.min(90, Math.max(boundedTtsDur, floorDur)));
}

function expandVisualShotsToCover(
  visuals: CineStudioSceneVisualShot[],
  desiredTotalSec: number,
  maxMovieSec: number
): { visuals: CineStudioSceneVisualShot[]; expandedCount: number } {
  if (!Array.isArray(visuals) || visuals.length === 0) {
    return { visuals, expandedCount: 0 };
  }
  const currentTotal = computeVisualsTotalDurationSec(visuals);
  if (currentTotal >= desiredTotalSec - 0.05) {
    return { visuals, expandedCount: 0 };
  }

  const needed = desiredTotalSec - currentTotal;
  const cloned = visuals.map((v) => ({ ...v }));
  let remaining = needed;
  let expandedCount = 0;

  // Two passes so shots with extra headroom absorb any cap hit by earlier shots
  for (let pass = 0; pass < 2 && remaining > 0.05; pass += 1) {
    const share = remaining / cloned.length;
    for (let i = 0; i < cloned.length && remaining > 0.05; i += 1) {
      const shot = cloned[i];
      const nextStart =
        i + 1 < cloned.length && cloned[i + 1].startSec > shot.endSec
          ? cloned[i + 1].startSec - 0.05
          : maxMovieSec;
      const maxEnd = Math.min(maxMovieSec, Math.max(shot.endSec, nextStart));
      const rate =
        typeof shot.playbackRate === 'number' && Number.isFinite(shot.playbackRate)
          ? Math.max(0.75, Math.min(1.35, shot.playbackRate))
          : 1;
      const maxAddMedia = Math.min(3.0, Math.max(0, maxEnd - shot.endSec));
      if (maxAddMedia <= 0.05) continue;
      const wantMedia = Math.min(maxAddMedia, share * rate);
      shot.endSec = Number((shot.endSec + wantMedia).toFixed(3));
      remaining -= wantMedia / rate;
      expandedCount += 1;
    }
  }

  return { visuals: cloned, expandedCount };
}

/**
 * Globally reconciles every part whose estimated/synthesized duration falls below its
 * minimum targetDurationSec by:
 * 1. Stopping artificial speed shrinkage (relaxing clip speed to 1.0x & expanding short visuals so TTS isn't squeezed).
 * 2. Applying gentle, natural narration pacing (atempo down to 0.91x — e.g. bringing 1.10x TTS back to natural 1.0x).
 * 3. Adding subtle cinematic reaction breathing on clips & non-hook narrator beats within real movie bounds.
 *
 * Strictly capped so grossly empty scripts are warned instead of stretched into frozen frames.
 */
export function reconcilePartDurationsToMinimum(opts: {
  scenes: CineStudioSceneClip[];
  partMeta?: CineStudioPartMeta[];
  defaultPartTargetSec?: number;
  sourceDurationSec?: number;
  voiceRate?: number;
  clipPlaybackRate?: number;
  language?: string;
  narrationEnabled?: boolean;
}): CineStudioReconcileDurationsResult {
  const maxMovieSec =
    typeof opts.sourceDurationSec === 'number' && Number.isFinite(opts.sourceDurationSec) && opts.sourceDurationSec > 10
      ? Math.max(10, opts.sourceDurationSec - 0.8)
      : Number.POSITIVE_INFINITY;

  const scenes: CineStudioSceneClip[] = opts.scenes.map((sc) => ({
    ...sc,
    ...(Array.isArray(sc.visuals) ? { visuals: sc.visuals.map((v) => ({ ...v })) } : {}),
  }));
  const adjustments: CineStudioPartDurationAdjustment[] = [];
  const warnings: string[] = [];

  const partIndices = Array.from(new Set(scenes.map((s) => s.partIndex))).sort((a, b) => a - b);

  for (const partIdx of partIndices) {
    const partNumber = partIdx + 1;
    const meta = opts.partMeta?.find((m) => m.partNumber === partNumber);
    const targetSec =
      typeof meta?.targetDurationSec === 'number' && Number.isFinite(meta.targetDurationSec) && meta.targetDurationSec >= 20
        ? meta.targetDurationSec
        : typeof opts.defaultPartTargetSec === 'number' && opts.defaultPartTargetSec >= 20
          ? opts.defaultPartTargetSec
          : 0;
    if (targetSec <= 0) continue;

    const partScenes = scenes.filter((s) => s.partIndex === partIdx);
    if (partScenes.length === 0) continue;

    const calcPartEst = () =>
      partScenes.reduce(
        (acc, sc) =>
          acc +
          estimateSceneRenderedDurationSec(sc, {
            voiceRate: opts.voiceRate,
            clipPlaybackRate: opts.clipPlaybackRate,
            language: opts.language,
            narrationEnabled: opts.narrationEnabled,
          }),
        0
      );

    const beforeSec = calcPartEst();
    if (beforeSec >= targetSec - 0.2) continue;

    // Aim slightly above exact floor (+0.6s) so muxing/crossfade rounding still lands >= targetSec
    const desiredGoalSec = targetSec + 0.6;
    const maxNaturalGoalSec = Math.min(desiredGoalSec, Math.max(beforeSec * 1.58, targetSec + 0.6));
    const effectiveGoalSec = Math.max(beforeSec, maxNaturalGoalSec);

    let relaxedClipSpeedCount = 0;
    let expandedVisualShotsCount = 0;
    let voiceAtempoApplied = 1.0;

    // Step 1: Stop artificial shrinkage on clips (set speed = 1.0) & expand short narrator visuals
    for (const sc of partScenes) {
      if (sc.keepOriginalDialogue) {
        if ((sc.speed || 1) > 1.005 || (opts.clipPlaybackRate ?? 1.0) > 1.005) {
          sc.speed = 1.0;
          relaxedClipSpeedCount += 1;
        }
        continue;
      }

      const rawNarDur =
        typeof sc.narrationDurationSec === 'number' && sc.narrationDurationSec > 0.15
          ? sc.narrationDurationSec
          : countSpokenWords(sc.narrationText) /
            estimateCalibratedWordsPerSecond(opts.voiceRate ?? 1.05, opts.language);
      const neededVisSec = Math.max(sc.sourceDurationSec, rawNarDur + 0.45);

      if (Array.isArray(sc.visuals) && sc.visuals.length > 0) {
        const res = expandVisualShotsToCover(sc.visuals, neededVisSec, maxMovieSec);
        sc.visuals = res.visuals;
        expandedVisualShotsCount += res.expandedCount;
        const nextVisTotal = computeVisualsTotalDurationSec(sc.visuals);
        if (nextVisTotal > sc.sourceDurationSec) {
          sc.sourceDurationSec = Number(nextVisTotal.toFixed(3));
        }
      } else if (rawNarDur + 0.45 > sc.sourceDurationSec) {
        const maxSingleDur = Math.max(sc.sourceDurationSec, maxMovieSec - sc.sourceStartSec);
        const expanded = Math.min(maxSingleDur, sc.sourceDurationSec + 3.0, rawNarDur + 0.45);
        if (expanded > sc.sourceDurationSec + 0.05) {
          sc.sourceDurationSec = Number(expanded.toFixed(3));
          expandedVisualShotsCount += 1;
        }
      }
      // Prevent adaptive speed-up from re-compressing this short part
      if (sc.voiceAtempoOverride === undefined) {
        sc.voiceAtempoOverride = 1.0;
      }
    }

    // Step 2: Keep TikTok narrator voice punchy (never slow down voice with atempo < 1.0);
    // recover shortfall cleanly via moving dialogue clips & visual reaction beats within movie bounds.
    let currentSec = calcPartEst();
    if (currentSec < effectiveGoalSec - 0.15) {
      const clipScenes = partScenes.filter((s) => s.keepOriginalDialogue);
      if (clipScenes.length > 0) {
        const deficit = effectiveGoalSec - currentSec;
        const perClipAdd = Math.min(8, deficit / clipScenes.length);
        for (const sc of clipScenes) {
          const currentEnd = sc.sourceStartSec + sc.sourceDurationSec;
          const headroom = Math.max(0, maxMovieSec - currentEnd);
          const addSec = Math.min(perClipAdd, headroom);
          if (addSec > 0.05) {
            sc.sourceDurationSec = Number((sc.sourceDurationSec + addSec).toFixed(3));
            expandedVisualShotsCount += 1;
          }
        }
      }
    }

    // Step 3: Distribute only a brief cinematic breath (<=0.55s) on non-hook narrator beats
    // so short scripts never produce dead trailing silence after spoken narration.
    currentSec = calcPartEst();
    if (currentSec < effectiveGoalSec - 0.15) {
      // Keep the opening cold hook (index 0) razor-fast; breathe subtly on scenes 1..N-1
      const eligible = partScenes.filter((s, idx) => !s.keepOriginalDialogue && idx > 0);
      const targets = eligible.length > 0 ? eligible : partScenes.filter((s) => !s.keepOriginalDialogue);
      if (targets.length > 0) {
        const deficit = effectiveGoalSec - currentSec;
        const perSceneAdd = Math.min(0.55, deficit / targets.length);
        for (const sc of targets) {
          const baseEst = estimateSceneRenderedDurationSec(sc, {
            voiceRate: opts.voiceRate,
            clipPlaybackRate: opts.clipPlaybackRate,
            language: opts.language,
            narrationEnabled: opts.narrationEnabled,
          });
          // Cap lead-in delay tightly (<= 0.10s boost, <= 0.15s total) to eliminate dead silence before speech
          const isHook = partScenes[0]?.id === sc.id;
          const leadInBoost = !isHook ? Math.min(0.1, perSceneAdd * 0.15) : 0;
          if (leadInBoost > 0.03) {
            sc.narrationDelaySec = Number(
              Math.min(0.15, (sc.narrationDelaySec ?? 0) + leadInBoost).toFixed(3)
            );
          }
          const targetSceneDur = Number((baseEst + perSceneAdd).toFixed(3));
          sc.minRenderedDurationSec = targetSceneDur;
          if (Array.isArray(sc.visuals) && sc.visuals.length > 0) {
            const res = expandVisualShotsToCover(sc.visuals, targetSceneDur + 0.2, maxMovieSec);
            sc.visuals = res.visuals;
            expandedVisualShotsCount += res.expandedCount;
            const vSum = computeVisualsTotalDurationSec(sc.visuals);
            if (vSum > sc.sourceDurationSec) {
              sc.sourceDurationSec = Number(vSum.toFixed(3));
            }
          } else {
            const maxDur = Math.max(sc.sourceDurationSec, maxMovieSec - sc.sourceStartSec);
            sc.sourceDurationSec = Number(
              Math.min(maxDur, Math.max(sc.sourceDurationSec, targetSceneDur + 0.2)).toFixed(3)
            );
          }
        }
      }
    }

    const afterSec = calcPartEst();
    const stillShortSec = Math.max(0, Number((targetSec - afterSec).toFixed(1)));
    adjustments.push({
      partNumber,
      targetDurationSec: targetSec,
      beforeSec: Number(beforeSec.toFixed(1)),
      afterSec: Number(afterSec.toFixed(1)),
      voiceAtempoApplied,
      relaxedClipSpeedCount,
      expandedVisualShotsCount,
      stillShortSec,
    });

    if (stillShortSec > 1.0) {
      warnings.push(
        `La parte ${partNumber} queda en ~${afterSec.toFixed(1)}s frente al mínimo de ${targetSec}s porque el texto del guion es demasiado breve (${Math.round(beforeSec)}s base).`
      );
    }
  }

  return { scenes, adjustments, warnings };
}
