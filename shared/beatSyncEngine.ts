/**
 * Shared Beat-Synchronized Audio DSP & Editing Engine
 *
 * Pure TypeScript core shared between:
 *  - Server-side FFmpeg PCM s16le real audio analyzer (fallback when Python librosa is absent)
 *  - Server-side librosa JSON normalizer (when Python librosa is installed)
 *  - CineStudio Pro beat-aligned scene duration & transition snapping
 */

export type BeatAnalyzerEngineKind =
  | 'librosa_python'
  | 'ffmpeg_pcm_dsp'
  | 'scene_peak_fallback';

export interface BeatEnergySample {
  timeSec: number;
  rms: number;
  onset: number;
}

export interface AudioBeatAnalysisResult {
  engine: BeatAnalyzerEngineKind;
  durationSec: number;
  sampleRate: number;
  bpm: number;
  beatIntervalSec: number;
  confidence: number;
  beatsSec: number[];
  downbeatsSec: number[];
  onsetPeaksSec: number[];
  energyCurve: BeatEnergySample[];
}

export interface BeatSnappableScene {
  id: string;
  sourceStartSec: number;
  sourceDurationSec: number;
  trimInSec: number;
  trimOutSec: number;
  speed: number;
  transition: 'cut' | 'crossfade' | 'fade_black';
  audioPeakScore?: number;
}

export interface BeatSyncedSceneAdjustment {
  sceneId: string;
  originalDurationSec: number;
  snappedDurationSec: number;
  deltaSec: number;
  snappedBoundarySec: number;
  alignedBeatSec: number;
  recommendedTransition: 'cut' | 'crossfade' | 'fade_black';
  trimOutSec: number;
}

export interface BeatSyncPlanResult {
  bpm: number;
  beatsPerSceneBar: number;
  totalDurationBeforeSec: number;
  totalDurationAfterSec: number;
  alignedCutsCount: number;
  averageShiftMs: number;
  adjustments: BeatSyncedSceneAdjustment[];
}

export interface PcmAnalyzeOptions {
  hopSize?: number;
  minBpm?: number;
  maxBpm?: number;
  maxEnergyCurvePoints?: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

/**
 * Analyze real 16-bit signed little-endian mono PCM audio samples to extract:
 *  - Short-time RMS energy envelope
 *  - Half-wave rectified energy-flux onset strength
 *  - Lag-autocorrelation BPM estimate
 *  - Phase-locked beat grid & downbeats
 *  - Strong transient onset peaks
 */
export function analyzePcm16MonoBeatGrid(
  samples: Int16Array,
  sampleRate: number,
  options: PcmAnalyzeOptions = {}
): AudioBeatAnalysisResult {
  const safeRate = Number.isFinite(sampleRate) && sampleRate >= 8000 ? Math.round(sampleRate) : 22050;
  const hopSize = Math.max(128, Math.min(2048, options.hopSize ?? 512));
  const minBpm = clamp(options.minBpm ?? 68, 45, 140);
  const maxBpm = clamp(options.maxBpm ?? 182, minBpm + 20, 220);
  const maxCurvePts = Math.max(24, Math.min(360, options.maxEnergyCurvePoints ?? 120));

  const totalSamples = samples.length;
  const durationSec = totalSamples / safeRate;
  if (totalSamples < hopSize * 4 || durationSec < 0.4) {
    return {
      engine: 'ffmpeg_pcm_dsp',
      durationSec: round3(Math.max(0, durationSec)),
      sampleRate: safeRate,
      bpm: 120,
      beatIntervalSec: 0.5,
      confidence: 0,
      beatsSec: [],
      downbeatsSec: [],
      onsetPeaksSec: [],
      energyCurve: [],
    };
  }

  const frameCount = Math.floor(totalSamples / hopSize);
  const frameDurationSec = hopSize / safeRate;
  const rmsArr = new Float32Array(frameCount);
  const onsetArr = new Float32Array(frameCount);

  let maxRms = 1e-6;
  let prevLogEnergy = 0;
  let maxOnset = 1e-6;

  for (let f = 0; f < frameCount; f += 1) {
    const start = f * hopSize;
    let sumSq = 0;
    let highDiffSq = 0;
    let prevSample = samples[start] / 32768;
    for (let i = 0; i < hopSize; i += 1) {
      const s = samples[start + i] / 32768;
      sumSq += s * s;
      const diff = s - prevSample;
      highDiffSq += diff * diff;
      prevSample = s;
    }
    const rms = Math.sqrt(sumSq / hopSize);
    const highFlux = Math.sqrt(highDiffSq / hopSize);
    rmsArr[f] = rms;
    if (rms > maxRms) maxRms = rms;

    // Combine log-energy rise + high-frequency transient energy for percussive accuracy
    const logEnergy = Math.log1p((rms + highFlux * 0.65) * 28);
    const delta = f === 0 ? 0 : Math.max(0, logEnergy - prevLogEnergy);
    onsetArr[f] = delta;
    if (delta > maxOnset) maxOnset = delta;
    prevLogEnergy = logEnergy;
  }

  // Normalize RMS and Onset envelopes to [0..1]
  for (let f = 0; f < frameCount; f += 1) {
    rmsArr[f] = rmsArr[f] / maxRms;
    onsetArr[f] = onsetArr[f] / maxOnset;
  }

  // Autocorrelation over onset envelope across candidate BPM lags
  const minLag = Math.max(2, Math.floor((60 / maxBpm) / frameDurationSec));
  const maxLag = Math.min(frameCount - 2, Math.ceil((60 / minBpm) / frameDurationSec));

  let bestLag = Math.max(minLag, Math.round(0.5 / frameDurationSec));
  let bestWeightedScore = -1;
  let bestRawCorr = 0;
  let meanCorr = 0;
  let lagSamplesCount = 0;

  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let sum = 0;
    const n = frameCount - lag;
    for (let f = 0; f < n; f += 1) {
      sum += onsetArr[f] * onsetArr[f + lag];
    }
    const avg = n > 0 ? sum / n : 0;
    meanCorr += avg;
    lagSamplesCount += 1;

    // Gentle perceptual tempo prior centered near 118 BPM (reduces half/double-time errors)
    const candidateBpm = 60 / (lag * frameDurationSec);
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(candidateBpm / 118) / 0.55, 2));
    const weighted = avg * (0.68 + 0.32 * prior);
    if (weighted > bestWeightedScore) {
      bestWeightedScore = weighted;
      bestRawCorr = avg;
      bestLag = lag;
    }
  }

  const avgBaseline = lagSamplesCount > 0 ? meanCorr / lagSamplesCount : 0;
  const beatIntervalSec = bestLag * frameDurationSec;
  const bpm = clamp(Math.round((60 / Math.max(0.25, beatIntervalSec)) * 10) / 10, minBpm, maxBpm);
  const confidence =
    bestRawCorr <= 1e-6
      ? 0
      : clamp(round3((bestRawCorr - avgBaseline) / Math.max(bestRawCorr, 1e-6)), 0, 1);

  // Phase alignment: pick offset in [0..bestLag) maximizing accumulated onset strength
  let bestPhaseFrame = 0;
  let bestPhaseEnergy = -1;
  for (let phase = 0; phase < bestLag; phase += 1) {
    let energy = 0;
    for (let f = phase; f < frameCount; f += bestLag) {
      energy += onsetArr[f];
    }
    if (energy > bestPhaseEnergy) {
      bestPhaseEnergy = energy;
      bestPhaseFrame = phase;
    }
  }

  const beatsSec: number[] = [];
  const downbeatsSec: number[] = [];
  let beatIdx = 0;
  for (let t = bestPhaseFrame * frameDurationSec; t < durationSec; t += beatIntervalSec) {
    const rounded = round3(t);
    beatsSec.push(rounded);
    if (beatIdx % 4 === 0) {
      downbeatsSec.push(rounded);
    }
    beatIdx += 1;
  }

  // Adaptive local-peak transient detection
  const onsetPeaksSec: number[] = [];
  const windowHalf = 6;
  const minPeakGapFrames = Math.max(3, Math.round(0.14 / frameDurationSec));
  let lastPeakFrame = -minPeakGapFrames;

  for (let f = 1; f < frameCount - 1; f += 1) {
    const cur = onsetArr[f];
    if (cur < 0.28 || cur < onsetArr[f - 1] || cur < onsetArr[f + 1]) continue;
    if (f - lastPeakFrame < minPeakGapFrames) continue;

    let localSum = 0;
    let localCount = 0;
    const lo = Math.max(0, f - windowHalf);
    const hi = Math.min(frameCount - 1, f + windowHalf);
    for (let k = lo; k <= hi; k += 1) {
      localSum += onsetArr[k];
      localCount += 1;
    }
    const localMean = localCount > 0 ? localSum / localCount : 0;
    if (cur >= localMean * 1.45 + 0.08) {
      onsetPeaksSec.push(round3(f * frameDurationSec));
      lastPeakFrame = f;
    }
  }

  // Downsample energy curve for UI waveform / beat ruler rendering
  const stride = Math.max(1, Math.floor(frameCount / maxCurvePts));
  const energyCurve: BeatEnergySample[] = [];
  for (let f = 0; f < frameCount; f += stride) {
    let peakRms = 0;
    let peakOnset = 0;
    const end = Math.min(frameCount, f + stride);
    for (let k = f; k < end; k += 1) {
      if (rmsArr[k] > peakRms) peakRms = rmsArr[k];
      if (onsetArr[k] > peakOnset) peakOnset = onsetArr[k];
    }
    energyCurve.push({
      timeSec: round3(f * frameDurationSec),
      rms: round3(peakRms),
      onset: round3(peakOnset),
    });
  }

  return {
    engine: 'ffmpeg_pcm_dsp',
    durationSec: round3(durationSec),
    sampleRate: safeRate,
    bpm,
    beatIntervalSec: round3(beatIntervalSec),
    confidence,
    beatsSec,
    downbeatsSec,
    onsetPeaksSec,
    energyCurve,
  };
}

/**
 * Snap an ordered list of CineStudio Pro scenes to detected beats/downbeats
 * while strictly preserving clip bounds and computing optimal transitions.
 */
export function snapScenesToBeatGrid(
  scenes: BeatSnappableScene[],
  analysis: AudioBeatAnalysisResult,
  options: {
    introOffsetSec?: number;
    maxShiftSec?: number;
    preferDownbeats?: boolean;
  } = {}
): BeatSyncPlanResult {
  const introOffsetSec = Math.max(0, options.introOffsetSec ?? 0);
  const maxShiftSec = clamp(options.maxShiftSec ?? 1.25, 0.2, 3.0);
  const preferDownbeats = options.preferDownbeats !== false;
  const beatInterval = analysis.beatIntervalSec > 0.2 ? analysis.beatIntervalSec : 60 / Math.max(60, analysis.bpm || 120);

  const candidates =
    preferDownbeats && analysis.downbeatsSec.length >= 2
      ? analysis.downbeatsSec
      : analysis.beatsSec;

  const findNearestBeat = (targetSec: number): number => {
    if (candidates.length === 0) {
      return Math.max(beatInterval, Math.round(targetSec / beatInterval) * beatInterval);
    }
    let best = candidates[0];
    let bestDist = Math.abs(targetSec - best);
    for (let i = 1; i < candidates.length; i += 1) {
      const dist = Math.abs(targetSec - candidates[i]);
      if (dist < bestDist) {
        bestDist = dist;
        best = candidates[i];
      }
    }
    // If target extends beyond analyzed clip length, extrapolate cleanly using BPM grid
    if (bestDist > beatInterval * 2.5 && candidates.length > 0) {
      const last = candidates[candidates.length - 1];
      const step = preferDownbeats ? beatInterval * 4 : beatInterval;
      const steps = Math.max(1, Math.round((targetSec - last) / step));
      return round3(last + steps * step);
    }
    return best;
  };

  let rawCursor = introOffsetSec;
  let snappedCursor = introOffsetSec;
  let alignedCutsCount = 0;
  let totalAbsShiftSec = 0;

  const adjustments: BeatSyncedSceneAdjustment[] = scenes.map((scene, idx) => {
    const speed = Math.max(0.5, scene.speed || 1);
    const rawVisible = Math.max(3, scene.sourceDurationSec - scene.trimInSec - scene.trimOutSec);
    const origDur = clamp(rawVisible / speed, 3, 90);
    rawCursor += origDur;

    const desiredBoundary = snappedCursor + origDur;
    const nearestBeat = findNearestBeat(desiredBoundary);
    const rawShift = nearestBeat - desiredBoundary;

    let appliedShift = 0;
    if (Math.abs(rawShift) <= maxShiftSec) {
      appliedShift = rawShift;
      alignedCutsCount += 1;
    } else {
      // Fall back to nearest single beat within maxShiftSec
      const singleBeat = findNearestBeatFallback(desiredBoundary, analysis.beatsSec, beatInterval);
      const singleShift = singleBeat - desiredBoundary;
      if (Math.abs(singleShift) <= maxShiftSec) {
        appliedShift = singleShift;
        alignedCutsCount += 1;
      }
    }

    const maxPossibleDur = Math.max(3, (scene.sourceDurationSec - scene.trimInSec) / speed);
    const snappedDur = clamp(round3(origDur + appliedShift), 3, Math.min(90, maxPossibleDur));
    const actualDelta = round3(snappedDur - origDur);
    totalAbsShiftSec += Math.abs(actualDelta);
    snappedCursor = round3(snappedCursor + snappedDur);

    const newVisibleSource = snappedDur * speed;
    const newTrimOut = clamp(
      round3(scene.sourceDurationSec - scene.trimInSec - newVisibleSource),
      0,
      Math.max(0, scene.sourceDurationSec - scene.trimInSec - 2.5)
    );

    const hasStrongTransientNearCut = analysis.onsetPeaksSec.some(
      (p) => Math.abs(p - snappedCursor) <= 0.14
    );
    const recommendedTransition: 'cut' | 'crossfade' | 'fade_black' =
      idx === scenes.length - 1
        ? 'fade_black'
        : hasStrongTransientNearCut
          ? 'cut'
          : (scene.audioPeakScore ?? 0) >= 0.65
            ? 'cut'
            : 'crossfade';

    return {
      sceneId: scene.id,
      originalDurationSec: round3(origDur),
      snappedDurationSec: snappedDur,
      deltaSec: actualDelta,
      snappedBoundarySec: snappedCursor,
      alignedBeatSec: round3(nearestBeat),
      recommendedTransition,
      trimOutSec: newTrimOut,
    };
  });

  return {
    bpm: analysis.bpm,
    beatsPerSceneBar: preferDownbeats ? 4 : 1,
    totalDurationBeforeSec: round3(rawCursor),
    totalDurationAfterSec: round3(snappedCursor),
    alignedCutsCount,
    averageShiftMs:
      adjustments.length > 0 ? Math.round((totalAbsShiftSec / adjustments.length) * 1000) : 0,
    adjustments,
  };
}

function findNearestBeatFallback(
  targetSec: number,
  beatsSec: number[],
  beatInterval: number
): number {
  if (beatsSec.length === 0) {
    return round3(Math.round(targetSec / beatInterval) * beatInterval);
  }
  let best = beatsSec[0];
  let bestDist = Math.abs(targetSec - best);
  for (let i = 1; i < beatsSec.length; i += 1) {
    const d = Math.abs(targetSec - beatsSec[i]);
    if (d < bestDist) {
      bestDist = d;
      best = beatsSec[i];
    }
  }
  return best;
}
