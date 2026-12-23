/**
 * @module server/services/cineStudioQualityGate
 * @description Pure, deterministic visual coverage evaluation, fail-closed Quality Gate,
 * FFmpeg showinfo real-PTS parser, and in-memory raw grayscale luminance/signature analyzer
 * for CineStudio Pro 3.0 reference packs.
 */

export interface QualityGateFrameSample {
  frameId: string;
  timestampMs: number;
  sheetFile: string;
  x: number;
  y: number;
  width: number;
  height: number;
  sheetWidth?: number;
  sheetHeight?: number;
  isBlackCandidate?: boolean;
  isFadeCandidate?: boolean;
  isDuplicateCandidate?: boolean;
  isCreditCandidate?: boolean;
  discardReason?: string;
  replacementFrameId?: string;
  verifiedOnDisk?: boolean;
}

export interface TimelineBucketCoverage {
  bucketIndex: number;
  label: string;
  startMs: number;
  endMs: number;
  validFramesCount: number;
  coveragePct: number;
}

export interface NarrativeQuarterCoverage {
  quarter: 'start' | 'development' | 'climax' | 'ending';
  startMs: number;
  endMs: number;
  validFramesCount: number;
  coveragePct: number;
}

export interface CoverageGapRecord {
  startMs: number;
  endMs: number;
  gapSec: number;
  reason: string;
  documentedException?: boolean;
}

export interface QualityGatePolicy {
  profile: 'compact' | 'balanced' | 'detailed';
  targetIntervalSec: number;
  toleranceSec: number;
  minCoveragePct: number;
  maxAllowedGapSec: number;
  requireAllFourQuarters: boolean;
}

export interface ReferencePackQualityGateInput {
  profile: 'compact' | 'balanced' | 'detailed';
  targetIntervalSec: number;
  movieDurationMs: number;
  rangeStartMs: number;
  rangeEndMs: number;
  frames: QualityGateFrameSample[];
  verifiedSheets: Record<string, { width: number; height: number; validJpeg: boolean }>;
  verifiedZipVolumesCount: number;
  zipIntegrityPassed: boolean;
  schemaValid: boolean;
  exampleValid: boolean;
  failedChunksCount: number;
  documentedBlackFadeWindows?: Array<{ startMs: number; endMs: number; reason: string }>;
  isPartialUserRange?: boolean;
}

export interface ReferencePackQualityGateResult {
  passed: boolean;
  status: 'ready' | 'incomplete' | 'failed';
  policy: QualityGatePolicy;
  reasons: string[];
  warnings: string[];
  metrics: {
    validFramesCount: number;
    uniqueTimestampsCount: number;
    processedUpToMs: number;
    narrativeDurationSec: number;
    coveragePct: number;
    coverageFormula: string;
    startGapSec: number;
    endGapSec: number;
    maxGapSec: number;
    maxUnexcusedGapSec: number;
    gapsOverThreshold: CoverageGapRecord[];
    documentedExceptions: CoverageGapRecord[];
    quarters: NarrativeQuarterCoverage[];
    buckets: TimelineBucketCoverage[];
    missingFrameMappingsCount: number;
    outOfBoundsCoordsCount: number;
    outOfRangeTimestampsCount: number;
    corruptSheetsCount: number;
    discardReasonsCount: Record<string, number>;
  };
}

export function getQualityGatePolicy(
  profile: 'compact' | 'balanced' | 'detailed',
  targetIntervalSec: number
): QualityGatePolicy {
  if (profile === 'compact') {
    return {
      profile,
      targetIntervalSec,
      toleranceSec: 0.75,
      minCoveragePct: 90,
      maxAllowedGapSec: Math.max(8, targetIntervalSec * 1.8),
      requireAllFourQuarters: true,
    };
  }
  if (profile === 'detailed') {
    return {
      profile,
      targetIntervalSec,
      toleranceSec: 0.5,
      minCoveragePct: 95,
      maxAllowedGapSec: 5.0,
      requireAllFourQuarters: true,
    };
  }
  return {
    profile: 'balanced',
    targetIntervalSec,
    toleranceSec: 0.5,
    minCoveragePct: 95,
    maxAllowedGapSec: 5.0,
    requireAllFourQuarters: true,
  };
}

function mergeCoveredIntervals(
  intervals: Array<[number, number]>,
  clampStart: number,
  clampEnd: number
): Array<[number, number]> {
  if (intervals.length === 0 || clampEnd <= clampStart) return [];
  const clamped: Array<[number, number]> = [];
  for (const [s, e] of intervals) {
    const cs = Math.max(clampStart, s);
    const ce = Math.min(clampEnd, e);
    if (ce > cs) clamped.push([cs, ce]);
  }
  if (clamped.length === 0) return [];
  clamped.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [clamped[0]];
  for (let i = 1; i < clamped.length; i += 1) {
    const cur = clamped[i];
    const last = merged[merged.length - 1];
    if (cur[0] <= last[1]) {
      if (cur[1] > last[1]) last[1] = cur[1];
    } else {
      merged.push(cur);
    }
  }
  return merged;
}

function sumIntervalDurationMs(intervals: Array<[number, number]>): number {
  let total = 0;
  for (const [s, e] of intervals) {
    total += Math.max(0, e - s);
  }
  return total;
}

/**
 * Mandatory fail-closed Quality Gate for CineStudio Pro 3.0 Reference Packs.
 * Computes coverage strictly from verified on-disk frame timestamps, checks all 4 narrative
 * quarters, verifies frameId->sheet mappings and coordinates, and blocks READY on any failure.
 */
export function evaluateReferencePackQualityGate(
  input: ReferencePackQualityGateInput
): ReferencePackQualityGateResult {
  const policy = getQualityGatePolicy(input.profile, input.targetIntervalSec);
  const reasons: string[] = [];
  const warnings: string[] = [];

  const rangeStartMs = Math.max(0, Math.round(input.rangeStartMs));
  const rangeEndMs = Math.max(rangeStartMs + 1, Math.round(input.rangeEndMs));
  const totalRangeMs = rangeEndMs - rangeStartMs;
  const narrativeDurationSec = Number((totalRangeMs / 1000).toFixed(2));

  // Verify frame mappings, sheet validity, coordinates, and timestamp bounds
  let missingFrameMappingsCount = 0;
  let outOfBoundsCoordsCount = 0;
  let outOfRangeTimestampsCount = 0;
  const discardReasonsCount: Record<string, number> = {};

  const validFrames: QualityGateFrameSample[] = [];

  for (const f of input.frames) {
    if (f.discardReason) {
      discardReasonsCount[f.discardReason] = (discardReasonsCount[f.discardReason] || 0) + 1;
    }
    const sheetMeta = input.verifiedSheets[f.sheetFile];
    if (!sheetMeta || !sheetMeta.validJpeg || f.verifiedOnDisk === false) {
      missingFrameMappingsCount += 1;
      continue;
    }
    const sw = f.sheetWidth ?? sheetMeta.width;
    const sh = f.sheetHeight ?? sheetMeta.height;
    if (
      f.width <= 0 ||
      f.height <= 0 ||
      f.x < 0 ||
      f.y < 0 ||
      f.x + f.width > sw + 2 ||
      f.y + f.height > sh + 2
    ) {
      outOfBoundsCoordsCount += 1;
      continue;
    }
    if (f.timestampMs < -500 || f.timestampMs > input.movieDurationMs + 1500) {
      outOfRangeTimestampsCount += 1;
      continue;
    }
    validFrames.push(f);
  }

  const corruptSheetsCount = Object.values(input.verifiedSheets).filter((s) => !s.validJpeg).length;

  // Deduplicate sorted timestamps of valid frames within [rangeStartMs, rangeEndMs]
  const sortedTs = Array.from(
    new Set(
      validFrames
        .map((f) => Math.max(rangeStartMs, Math.min(rangeEndMs, Math.round(f.timestampMs))))
    )
  ).sort((a, b) => a - b);

  const processedUpToMs = sortedTs.length > 0 ? sortedTs[sortedTs.length - 1] : rangeStartMs;

  // Exact coverage radius: targetIntervalSec / 2 + toleranceSec
  const radiusMs = Math.round((policy.targetIntervalSec / 2 + policy.toleranceSec) * 1000);
  const rawIntervals: Array<[number, number]> = sortedTs.map((t) => [t - radiusMs, t + radiusMs]);
  const merged = mergeCoveredIntervals(rawIntervals, rangeStartMs, rangeEndMs);
  const coveredMs = sumIntervalDurationMs(merged);
  const coveragePct =
    totalRangeMs > 0
      ? Number(Math.max(0, Math.min(100, (coveredMs / totalRangeMs) * 100)).toFixed(2))
      : 0;

  // Compute start gap, end gap, internal gaps, and check documented black/fade exceptions
  const startGapSec =
    sortedTs.length > 0
      ? Number((Math.max(0, sortedTs[0] - rangeStartMs) / 1000).toFixed(2))
      : narrativeDurationSec;
  const endGapSec =
    sortedTs.length > 0
      ? Number((Math.max(0, rangeEndMs - sortedTs[sortedTs.length - 1]) / 1000).toFixed(2))
      : narrativeDurationSec;

  const gapsOverThreshold: CoverageGapRecord[] = [];
  const documentedExceptions: CoverageGapRecord[] = [];
  let maxGapSec = Math.max(startGapSec, endGapSec);
  let maxUnexcusedGapSec = 0;

  const isWindowDocumentedBlackFade = (aMs: number, bMs: number): string | null => {
    const windows = input.documentedBlackFadeWindows || [];
    for (const w of windows) {
      if (w.startMs <= aMs + 1000 && w.endMs >= bMs - 1000) {
        return w.reason;
      }
    }
    return null;
  };

  const considerGap = (aMs: number, bMs: number, defaultReason: string) => {
    const gapSec = Number((Math.max(0, bMs - aMs) / 1000).toFixed(2));
    if (gapSec > maxGapSec) maxGapSec = gapSec;
    if (gapSec <= policy.maxAllowedGapSec) return;
    const excReason = isWindowDocumentedBlackFade(aMs, bMs);
    if (excReason) {
      documentedExceptions.push({
        startMs: aMs,
        endMs: bMs,
        gapSec,
        reason: excReason,
        documentedException: true,
      });
    } else {
      if (gapSec > maxUnexcusedGapSec) maxUnexcusedGapSec = gapSec;
      gapsOverThreshold.push({
        startMs: aMs,
        endMs: bMs,
        gapSec,
        reason: defaultReason,
      });
    }
  };

  if (sortedTs.length === 0) {
    considerGap(rangeStartMs, rangeEndMs, 'Sin ningún fotograma válido extraído en todo el rango.');
  } else {
    if (sortedTs[0] - rangeStartMs > policy.maxAllowedGapSec * 1000) {
      considerGap(rangeStartMs, sortedTs[0], 'Brecha inicial sin referencias visuales.');
    }
    for (let i = 1; i < sortedTs.length; i += 1) {
      const a = sortedTs[i - 1];
      const b = sortedTs[i];
      if (b - a > policy.maxAllowedGapSec * 1000) {
        considerGap(a, b, `Brecha interna > ${policy.maxAllowedGapSec.toFixed(1)}s sin referencias válidas.`);
      }
    }
    if (rangeEndMs - sortedTs[sortedTs.length - 1] > policy.maxAllowedGapSec * 1000) {
      considerGap(
        sortedTs[sortedTs.length - 1],
        rangeEndMs,
        'Brecha final sin referencias visuales (extracción truncada o incompleta).'
      );
    }
  }

  // 4 narrative quarters (start, development, climax, ending)
  const quarterNames: Array<'start' | 'development' | 'climax' | 'ending'> = [
    'start',
    'development',
    'climax',
    'ending',
  ];
  const quarters: NarrativeQuarterCoverage[] = quarterNames.map((q, idx) => {
    const qStart = Math.round(rangeStartMs + (totalRangeMs * idx) / 4);
    const qEnd = Math.round(rangeStartMs + (totalRangeMs * (idx + 1)) / 4);
    const qDur = Math.max(1, qEnd - qStart);
    const qFrames = sortedTs.filter((t) => t >= qStart && t <= qEnd);
    const qMerged = mergeCoveredIntervals(rawIntervals, qStart, qEnd);
    const qCov = Number(Math.max(0, Math.min(100, (sumIntervalDurationMs(qMerged) / qDur) * 100)).toFixed(2));
    return {
      quarter: q,
      startMs: qStart,
      endMs: qEnd,
      validFramesCount: qFrames.length,
      coveragePct: qCov,
    };
  });

  // 10 timeline buckets for fine distribution observability
  const bucketCount = totalRangeMs >= 60_000 ? 10 : Math.max(1, Math.min(5, Math.ceil(totalRangeMs / 10_000)));
  const buckets: TimelineBucketCoverage[] = [];
  for (let b = 0; b < bucketCount; b += 1) {
    const bStart = Math.round(rangeStartMs + (totalRangeMs * b) / bucketCount);
    const bEnd = Math.round(rangeStartMs + (totalRangeMs * (b + 1)) / bucketCount);
    const bDur = Math.max(1, bEnd - bStart);
    const bFrames = sortedTs.filter((t) => t >= bStart && t <= bEnd);
    const bMerged = mergeCoveredIntervals(rawIntervals, bStart, bEnd);
    const bCov = Number(Math.max(0, Math.min(100, (sumIntervalDurationMs(bMerged) / bDur) * 100)).toFixed(2));
    buckets.push({
      bucketIndex: b + 1,
      label: `${Math.round((b * 100) / bucketCount)}–${Math.round(((b + 1) * 100) / bucketCount)}%`,
      startMs: bStart,
      endMs: bEnd,
      validFramesCount: bFrames.length,
      coveragePct: bCov,
    });
  }

  // Evaluate mandatory fail-closed rules
  if (validFrames.length === 0) {
    reasons.push('No se generó ningún fotograma válido y verificable en disco.');
  }
  if (coveragePct < policy.minCoveragePct) {
    reasons.push(
      `Cobertura temporal insuficiente: ${coveragePct.toFixed(1)}% (mínimo obligatorio para perfil "${policy.profile}": ${policy.minCoveragePct}%).`
    );
  }
  if (maxUnexcusedGapSec > policy.maxAllowedGapSec) {
    reasons.push(
      `Brecha temporal máxima no justificada de ${maxUnexcusedGapSec.toFixed(1)}s (límite: ${policy.maxAllowedGapSec.toFixed(1)}s; ${gapsOverThreshold.length} brecha(s) detectada(s)).`
    );
  }

  // Require coverage across all 4 narrative quarters on non-trivial ranges (>= 20s)
  if (policy.requireAllFourQuarters && !input.isPartialUserRange && totalRangeMs >= 20_000) {
    const emptyQuarters = quarters.filter((q) => q.validFramesCount === 0);
    if (emptyQuarters.length > 0) {
      reasons.push(
        `Faltan referencias visuales en tramos clave de la narrativa: ${emptyQuarters.map((q) => q.quarter).join(', ')}.`
      );
    }
    const lowQuarters = quarters.filter((q) => q.validFramesCount > 0 && q.coveragePct < 70);
    if (lowQuarters.length > 0) {
      reasons.push(
        `Cobertura gravemente degradada (<70%) en: ${lowQuarters.map((q) => `${q.quarter} (${q.coveragePct}%)`).join(', ')}.`
      );
    }
  }

  if (missingFrameMappingsCount > 0) {
    reasons.push(`${missingFrameMappingsCount} fotograma(s) sin imagen o mosaico verificable en disco.`);
  }
  if (outOfBoundsCoordsCount > 0) {
    reasons.push(`${outOfBoundsCoordsCount} fotograma(s) con coordenadas fuera de los límites del mosaico.`);
  }
  if (outOfRangeTimestampsCount > 0) {
    reasons.push(`${outOfRangeTimestampsCount} fotograma(s) con timestamp fuera de la duración real del vídeo.`);
  }
  if (corruptSheetsCount > 0) {
    reasons.push(`${corruptSheetsCount} mosaico(s) JPEG corrupto(s) o ilegible(s).`);
  }
  if (!input.zipIntegrityPassed || input.verifiedZipVolumesCount === 0) {
    reasons.push('Fallo en la verificación de integridad de los archivos ZIP generados.');
  }
  if (!input.schemaValid) {
    reasons.push('El esquema canónico JSON_V3_SCHEMA.json falta o está incompleto.');
  }
  if (!input.exampleValid) {
    reasons.push('El archivo example_v3.json no pasó la validación contra el esquema V3.');
  }
  if (input.failedChunksCount > 0) {
    warnings.push(
      `${input.failedChunksCount} bloque(s) de extracción fallaron inicialmente y requirieron recuperación o quedaron incompletos.`
    );
  }
  if (documentedExceptions.length > 0) {
    warnings.push(
      `${documentedExceptions.length} brecha(s) correspondieron a fundidos/negros continuos documentados.`
    );
  }

  const passed = reasons.length === 0;
  const status: 'ready' | 'incomplete' | 'failed' = passed
    ? 'ready'
    : validFrames.length > 0
      ? 'incomplete'
      : 'failed';

  return {
    passed,
    status,
    policy,
    reasons,
    warnings,
    metrics: {
      validFramesCount: validFrames.length,
      uniqueTimestampsCount: sortedTs.length,
      processedUpToMs,
      narrativeDurationSec,
      coveragePct,
      coverageFormula: `union([t - ${(radiusMs / 1000).toFixed(2)}s, t + ${(radiusMs / 1000).toFixed(2)}s]) / narrativeRange (targetInterval=${policy.targetIntervalSec}s, tolerance=${policy.toleranceSec}s)`,
      startGapSec,
      endGapSec,
      maxGapSec,
      maxUnexcusedGapSec,
      gapsOverThreshold: gapsOverThreshold.slice(0, 120),
      documentedExceptions: documentedExceptions.slice(0, 60),
      quarters,
      buckets,
      missingFrameMappingsCount,
      outOfBoundsCoordsCount,
      outOfRangeTimestampsCount,
      corruptSheetsCount,
      discardReasonsCount,
    },
  };
}

/**
 * Parse real frame presentation timestamps from FFmpeg `showinfo` stderr output.
 * Preserves fractional FPS, VFR, and non-zero start_time cleanly without relying on `i * step`.
 */
export function parseShowinfoPtsLines(
  stderrText: string,
  baseOffsetSec = 0
): Array<{ frameIdx: number; ptsTimeSec: number; absMs: number }> {
  const out: Array<{ frameIdx: number; ptsTimeSec: number; absMs: number }> = [];
  const lines = String(stderrText || '').split(/[\r\n]+/);
  const re = /Parsed_showinfo[^\]]*\]\s+n:\s*(\d+)\s+pts:\s*[-]?\d+\s+pts_time:\s*([-]?\d+(?:\.\d+)?)/;
  for (const line of lines) {
    const m = line.match(re);
    if (!m) continue;
    const frameIdx = Number(m[1]);
    const ptsTimeSec = Number(m[2]);
    if (!Number.isFinite(ptsTimeSec)) continue;
    const absSec = Math.max(0, baseOffsetSec + ptsTimeSec);
    out.push({
      frameIdx,
      ptsTimeSec: Number(absSec.toFixed(4)),
      absMs: Math.round(absSec * 1000),
    });
  }
  return out;
}

export interface InMemoryGrayFrameStats {
  lumaMean: number;
  lumaStd: number;
  signature: number[];
}

/**
 * Compute per-frame luma mean, luma std, and 16-bin visual signature directly from raw grayscale
 * frames emitted in-stream by FFmpeg (`scale=16:9,format=gray` -> pipe:1). Zero extra FFmpeg spawns!
 */
export function computeGrayStatsFromRawBuffer(
  rawBuf: Buffer,
  frameWidth = 16,
  frameHeight = 9
): InMemoryGrayFrameStats[] {
  const pixelsPerFrame = frameWidth * frameHeight;
  if (pixelsPerFrame <= 0 || rawBuf.length < pixelsPerFrame) return [];
  const frameCount = Math.floor(rawBuf.length / pixelsPerFrame);
  const results: InMemoryGrayFrameStats[] = [];

  for (let f = 0; f < frameCount; f += 1) {
    const base = f * pixelsPerFrame;
    let sum = 0;
    for (let i = 0; i < pixelsPerFrame; i += 1) {
      sum += rawBuf[base + i];
    }
    const mean = sum / pixelsPerFrame;
    let varSum = 0;
    for (let i = 0; i < pixelsPerFrame; i += 1) {
      const diff = rawBuf[base + i] - mean;
      varSum += diff * diff;
    }
    const std = Math.sqrt(varSum / pixelsPerFrame);
    const sig: number[] = [];
    const step = Math.max(1, Math.floor(pixelsPerFrame / 16));
    for (let s = 0; s < 16; s += 1) {
      const idx = Math.min(pixelsPerFrame - 1, s * step);
      sig.push(rawBuf[base + idx]);
    }
    results.push({
      lumaMean: Number(mean.toFixed(2)),
      lumaStd: Number(std.toFixed(2)),
      signature: sig,
    });
  }

  return results;
}
