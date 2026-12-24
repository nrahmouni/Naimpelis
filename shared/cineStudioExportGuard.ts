import type {
  CineStudioErrorReportIssue,
  CineStudioPartRenderProgress,
  CineStudioProject,
  CineStudioRenderedPartOutput,
} from './cineStudioTypes.ts';

export type CineStudioExportBlockCode =
  | 'NO_SCENES'
  | 'PART_OUT_OF_RANGE'
  | 'PART_EMPTY'
  | 'TIMELINE_INVALID'
  | 'QUALITY_GATE_BLOCKED';

export interface CineStudioExportValidationResult {
  ok: boolean;
  code?: CineStudioExportBlockCode;
  error?: string;
  blockingIssues: CineStudioErrorReportIssue[];
  canOverride: boolean;
}

/**
 * Fatal V3 error codes that indicate structurally corrupt or dishonest scripts
 * and must always block automatic rendering unless explicitly repaired.
 */
const HARD_STRUCTURAL_ERROR_CODES = new Set<string>([
  'INVALID_JSON_SYNTAX',
  'INVALID_ROOT_TYPE',
  'INVALID_PARTS_COUNT',
  'INVALID_PART_OBJECT',
  'EMPTY_PART_SEGMENTS',
  'INVALID_SEGMENT_OBJECT',
  'INVALID_SEGMENT_TYPE',
  'UNPARSEABLE_INTERVAL',
  'INVALID_TIME_RANGE',
  'TIMESTAMP_OUT_OF_MOVIE_RANGE',
  'EMPTY_NARRATION_TEXT',
  'INVALID_VISUALS_COUNT',
  'FABRICATED_VERIFICATION_CLAIM',
  'FAKE_REFERENCE_ID',
]);

/**
 * Codes that may appear in older/strict QA reports for unverified references
 * when no full visual reference pack was generated. In the lightweight workflow
 * (no visual reference pack), unverified shots are allowed and must not block export.
 */
const LIGHTWEIGHT_NON_BLOCKING_CODES = new Set<string>([
  'UNVERIFIED_SHOT_BLOCKED',
  'MISSING_VERIFICATION_BLOCK',
  'SRT_ONLY_UNVERIFIED_MODE',
  'LIGHTWEIGHT_RESEARCH_MODE',
  'FOOTAGE_REUSE_DETECTED',
  'ESTIMATED_VOICE_OVERFLOW',
  'NARRATION_CLIP_DURATION_RATIO',
  'CLIP_DURATION_LONG',
  'POST_RENDER_QC_ALERT',
]);

export function isExternalCineStudioScript(project: Pick<CineStudioProject, 'originalScriptJson' | 'schemaVersion'>): boolean {
  return Boolean(
    project.originalScriptJson || project.schemaVersion === '2.0' || project.schemaVersion === '3.0'
  );
}

/**
 * Validates whether a project (or a single requested part) can start MP4 rendering.
 * Keeps real structural and source-bound validations active while preventing
 * false-positive blocks from overlapping source shots or unverified lightweight references.
 */
export function validateProjectForRender(
  project: CineStudioProject,
  opts?: { partNumber?: number; ignoreBlockingErrors?: boolean; renderScope?: 'parts' | 'viral_clips' | 'all' }
): CineStudioExportValidationResult {
  const scope = opts?.renderScope || 'all';
  if (scope === 'viral_clips') {
    if (!project.viralClips || project.viralClips.length === 0) {
      return {
        ok: false,
        code: 'NO_SCENES',
        error: 'El proyecto no tiene clips virales configurados.',
        blockingIssues: [],
        canOverride: false,
      };
    }
    return { ok: true, blockingIssues: [], canOverride: false };
  }
  if (!project.scenes || project.scenes.length === 0) {
    if (project.viralClips && project.viralClips.length > 0 && scope === 'all') {
      return { ok: true, blockingIssues: [], canOverride: false };
    }
    return {
      ok: false,
      code: 'NO_SCENES',
      error: 'El proyecto no tiene escenas en la línea de tiempo.',
      blockingIssues: [],
      canOverride: false,
    };
  }

  let onlyPartNumber: number | undefined;
  if (typeof opts?.partNumber === 'number' && Number.isFinite(opts.partNumber)) {
    const rounded = Math.round(opts.partNumber);
    if (rounded < 1 || rounded > project.partCount) {
      return {
        ok: false,
        code: 'PART_OUT_OF_RANGE',
        error: `Parte solicitada fuera de rango (1..${project.partCount}).`,
        blockingIssues: [],
        canOverride: false,
      };
    }
    if (!project.scenes.some((sc) => sc.partIndex === rounded - 1)) {
      return {
        ok: false,
        code: 'PART_EMPTY',
        error: `La Parte ${rounded} no tiene escenas asignadas.`,
        blockingIssues: [],
        canOverride: false,
      };
    }
    onlyPartNumber = rounded;
  }

  const targetScenes =
    onlyPartNumber !== undefined
      ? project.scenes.filter((sc) => sc.partIndex === onlyPartNumber - 1)
      : project.scenes;

  if (targetScenes.length === 0) {
    return {
      ok: false,
      code: 'PART_EMPTY',
      error: onlyPartNumber
        ? `La Parte ${onlyPartNumber} no tiene escenas asignadas.`
        : 'El proyecto no tiene escenas para exportar.',
      blockingIssues: [],
      canOverride: false,
    };
  }

  const hasVisualRefPack = Boolean(project.referencePackInfo?.qualityGatePassed);

  // 1. Pre-render Quality Gate on V3 QA report
  if (!opts?.ignoreBlockingErrors && project.errorReport?.reportVersion === '3.0') {
    const blockingErrors = project.errorReport.issues.filter((issue) => {
      if (issue.severity !== 'error') return false;
      if (onlyPartNumber && issue.part !== onlyPartNumber && issue.part !== 0) return false;
      if (!hasVisualRefPack && LIGHTWEIGHT_NON_BLOCKING_CODES.has(issue.code)) {
        return false;
      }
      return true;
    });

    if (blockingErrors.length > 0) {
      const sample = blockingErrors[0];
      const hasHardStructural = blockingErrors.some((i) => HARD_STRUCTURAL_ERROR_CODES.has(i.code));
      return {
        ok: false,
        code: 'QUALITY_GATE_BLOCKED',
        error: `Quality Gate bloqueó el render (${blockingErrors.length} error${blockingErrors.length > 1 ? 'es' : ''}): [${sample.code}] ${sample.message}.`,
        blockingIssues: blockingErrors.slice(0, 10),
        canOverride: !hasHardStructural,
      };
    }
  }

  // 2. Timeline & source bounds validation
  const isExternalScript = isExternalCineStudioScript(project);
  const sourceLimit = isExternalScript
    ? project.analysis?.sourceDurationSec ?? 0
    : project.analysis?.antiSpoilerMaxSec ?? project.analysis?.sourceDurationSec ?? 0;

  if (isExternalScript) {
    // External JSON V2/V3: validate real bounds on each scene and multi-visual shot,
    // WITHOUT falsely blocking overlapping source shots (overlap is a non-blocking QA warning).
    const minShotDur = 0.35;
    for (const sc of targetScenes) {
      const partLabel = `Parte ${sc.partIndex + 1}`;
      if (Array.isArray(sc.visuals) && sc.visuals.length > 0) {
        for (let vIdx = 0; vIdx < sc.visuals.length; vIdx += 1) {
          const v = sc.visuals[vIdx];
          if (
            !Number.isFinite(v.startSec) ||
            !Number.isFinite(v.endSec) ||
            v.startSec < 0 ||
            v.endSec - v.startSec < minShotDur
          ) {
            return {
              ok: false,
              code: 'TIMELINE_INVALID',
              error: `Intervalo visual inválido en ${partLabel} (${sc.id} · plano #${vIdx + 1}).`,
              blockingIssues: [],
              canOverride: false,
            };
          }
          if (sourceLimit > 0 && (v.startSec >= sourceLimit || v.endSec > sourceLimit + 0.5)) {
            return {
              ok: false,
              code: 'TIMELINE_INVALID',
              error: `El plano #${vIdx + 1} de ${sc.id} (${partLabel}) supera la duración real de la película (${Math.round(sourceLimit)}s).`,
              blockingIssues: [],
              canOverride: false,
            };
          }
        }
      } else {
        if (
          !Number.isFinite(sc.sourceStartSec) ||
          sc.sourceStartSec < 0 ||
          !Number.isFinite(sc.sourceDurationSec) ||
          sc.sourceDurationSec < minShotDur
        ) {
          return {
            ok: false,
            code: 'TIMELINE_INVALID',
            error: `Duración o timestamp inválido en ${partLabel} (${sc.id}).`,
            blockingIssues: [],
            canOverride: false,
          };
        }
        if (
          sourceLimit > 0 &&
          (sc.sourceStartSec >= sourceLimit || sc.sourceStartSec + sc.sourceDurationSec > sourceLimit + 0.5)
        ) {
          return {
            ok: false,
            code: 'TIMELINE_INVALID',
            error: `La toma ${sc.id} (${partLabel}) supera la duración real de la película (${Math.round(sourceLimit)}s).`,
            blockingIssues: [],
            canOverride: false,
          };
        }
      }
    }

    if (onlyPartNumber === undefined) {
      for (let p = 0; p < project.partCount; p += 1) {
        if (!project.scenes.some((sc) => sc.partIndex === p)) {
          return {
            ok: false,
            code: 'PART_EMPTY',
            error: `La Parte ${p + 1} no contiene ninguna toma.`,
            blockingIssues: [],
            canOverride: false,
          };
        }
      }
    }
  } else if (project.editorialEvidence) {
    // Legacy auto-curated editorialEvidence workflow keeps strict non-overlapping check
    const minSceneDur = 3;
    const ordered = [...targetScenes].sort((a, b) => a.sourceStartSec - b.sourceStartSec);
    for (let i = 0; i < ordered.length; i += 1) {
      const sc = ordered[i];
      const nextStart = ordered[i + 1]?.sourceStartSec;
      const maxEnd =
        sourceLimit > 0
          ? Math.min(sourceLimit, nextStart ?? sourceLimit) + 0.05
          : nextStart !== undefined
            ? nextStart + 0.05
            : Number.POSITIVE_INFINITY;
      if (
        sc.sourceDurationSec < minSceneDur ||
        !Number.isFinite(sc.sourceStartSec) ||
        sc.sourceStartSec < 0 ||
        !Number.isFinite(sc.sourceDurationSec) ||
        sc.sourceStartSec + sc.sourceDurationSec > maxEnd
      ) {
        return {
          ok: false,
          code: 'TIMELINE_INVALID',
          error: 'Revisa la línea de tiempo: hay tomas solapadas o fuera de la fuente verificada.',
          blockingIssues: [],
          canOverride: false,
        };
      }
    }
    if (onlyPartNumber === undefined) {
      for (let p = 0; p < project.partCount; p += 1) {
        if (!project.scenes.some((sc) => sc.partIndex === p)) {
          return {
            ok: false,
            code: 'PART_EMPTY',
            error: 'Todas las partes deben contener al menos una toma.',
            blockingIssues: [],
            canOverride: false,
          };
        }
      }
    }
  }

  return { ok: true, blockingIssues: [], canOverride: false };
}

/**
 * Evaluates whether synthesized narration duration is acceptable, a warning, or a hard error.
 * Normal TTS pacing drift is handled cleanly by FFmpeg's bounded atempo + clip duration fit
 * and should warn rather than blocking export; only extreme/corrupt overflow (>2.5x and >+12s) errors.
 */
export function classifyNarrationOverflow(opts: {
  availableDurationSec: number;
  generatedVoiceDurationSec: number;
  fitMode: 'adaptive' | 'strict';
  maxAdaptRatio: number;
}): 'ok' | 'tempo_adapted' | 'warning' | 'error' {
  const avail = Math.max(0.5, opts.availableDurationSec);
  const nar = opts.generatedVoiceDurationSec;
  if (!Number.isFinite(nar) || nar <= 0.2) return 'ok';
  const allowedMax = opts.fitMode === 'strict' ? avail * 1.02 : avail * opts.maxAdaptRatio;
  const hardErrorMax = Math.max(avail * 2.5, avail + 12);
  if (nar > hardErrorMax) return 'error';
  if (nar > allowedMax + 0.15) return 'warning';
  if (nar > avail + 0.1) return 'tempo_adapted';
  return 'ok';
}

export function buildInitialPartRenderProgress(
  project: Pick<CineStudioProject, 'partCount' | 'scenes' | 'outputs'>,
  onlyPartNumber?: number
): CineStudioPartRenderProgress[] {
  const existingMap = new Map<number, CineStudioRenderedPartOutput>(
    (project.outputs?.parts || []).map((p) => [p.partIndex, p])
  );
  return Array.from({ length: project.partCount }, (_, partIndex) => {
    const partNumber = partIndex + 1;
    const partScenesCount = project.scenes.filter((s) => s.partIndex === partIndex).length;
    const isTarget = onlyPartNumber === undefined || onlyPartNumber === partNumber;
    if (!isTarget) {
      const alreadyDone = existingMap.has(partIndex);
      return {
        partIndex,
        partNumber,
        status: alreadyDone ? 'completed' : 'pending',
        progressPct: alreadyDone ? 100 : 0,
        scenesCompleted: alreadyDone ? partScenesCount : 0,
        scenesTotal: partScenesCount,
        message: alreadyDone ? 'MP4 listo para descargar' : 'Exportación pendiente',
      };
    }
    return {
      partIndex,
      partNumber,
      status: 'queued',
      progressPct: 2,
      scenesCompleted: 0,
      scenesTotal: partScenesCount,
      message: 'En cola de renderizado…',
    };
  });
}

export function updatePartProgressEntry(
  entries: CineStudioPartRenderProgress[] | undefined,
  partIndex: number,
  patch: Partial<CineStudioPartRenderProgress>
): CineStudioPartRenderProgress[] {
  if (!entries || entries.length === 0) return [];
  return entries.map((entry) =>
    entry.partIndex === partIndex ? { ...entry, ...patch } : entry
  );
}
