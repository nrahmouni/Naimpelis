import type {
  CineStudioProject,
  CineStudioSceneCandidate,
  CineStudioSceneClip,
} from './cineStudioTypes';

export type NarrativeBeatRole =
  | 'hook'
  | 'setup'
  | 'escalation'
  | 'climax'
  | 'cliffhanger';

export interface NarrativeSubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

export interface NarrativeArcBeat {
  candidate: CineStudioSceneCandidate;
  beatIndex: number;
  role: NarrativeBeatRole;
  roleLabel: string;
  rationale: string;
  matchedSubtitle?: string;
  intensityScore: number;
}

export type ExportCheckStatus = 'pass' | 'warn' | 'fail';

export interface ExportReadinessCheck {
  id:
    | 'scenes'
    | 'uniqueness'
    | 'durations'
    | 'framing'
    | 'audio_subs'
    | 'render_freshness';
  label: string;
  status: ExportCheckStatus;
  detail: string;
}

export interface ExportReadinessReport {
  readyForExport: boolean;
  scorePct: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  checks: ExportReadinessCheck[];
}

const BEAT_ROLE_LABELS: Record<NarrativeBeatRole, string> = {
  hook: 'Gancho inicial',
  setup: 'Contexto',
  escalation: 'Escalada',
  climax: 'Clímax',
  cliffhanger: 'Cierre en tensión',
};

function sanitizeSubtitleText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function getBeatRoleForPosition(index: number, total: number): NarrativeBeatRole {
  if (total <= 1 || index === 0) return 'hook';
  if (index === total - 1) return 'cliffhanger';
  if (total === 3) return 'escalation';
  if (total === 4) return index === 1 ? 'setup' : 'climax';
  if (index === 1) return 'setup';
  if (index === total - 2) return 'climax';
  return 'escalation';
}

function findMatchingSubtitleCue(
  candidate: CineStudioSceneCandidate,
  cues: readonly NarrativeSubtitleCue[]
): string | undefined {
  if (cues.length === 0) return undefined;
  const winStart = Math.max(0, candidate.startSec - 1);
  const winEnd = candidate.startSec + Math.max(3, candidate.durationSec) + 1;
  for (const cue of cues) {
    if (!Number.isFinite(cue.startSec) || !Number.isFinite(cue.endSec)) continue;
    if (cue.endSec >= winStart && cue.startSec <= winEnd) {
      const cleaned = sanitizeSubtitleText(cue.text);
      if (cleaned.length > 0) return cleaned;
    }
  }
  return undefined;
}

function buildBeatRationale(
  role: NarrativeBeatRole,
  candidate: CineStudioSceneCandidate,
  matchedSubtitle?: string
): string {
  const audioPct = Math.round(Math.max(0, Math.min(1, candidate.audioPeakScore)) * 100);
  const motionPct = Math.round(Math.max(0, Math.min(1, candidate.motionScore)) * 100);
  const subNote = matchedSubtitle ? ' · diálogo verificado' : '';
  return `${BEAT_ROLE_LABELS[role]} (audio ${audioPct}%, movimiento ${motionPct}%${subNote})`;
}

/**
 * Filter verified, distinct, chronologically ordered sampled scenes.
 * Never pads or invents scenes from thin air.
 */
export function filterVerifiedCandidates(
  input: readonly CineStudioSceneCandidate[]
): CineStudioSceneCandidate[] {
  const seen = new Set<string>();
  const ordered = input
    .filter(
      (c) =>
        Boolean(c) &&
        typeof c.id === 'string' &&
        Number.isFinite(c.startSec) &&
        c.startSec >= 0 &&
        !c.isDarkOrStatic &&
        Boolean(c.thumbnailDataUrl?.startsWith('data:image/jpeg;base64,'))
    )
    .sort((a, b) => a.startSec - b.startSec);

  const out: CineStudioSceneCandidate[] = [];
  for (const candidate of ordered) {
    if (
      seen.has(candidate.id) ||
      (out.length > 0 && candidate.startSec - out[out.length - 1].startSec < 3)
    ) {
      continue;
    }
    seen.add(candidate.id);
    out.push(candidate);
  }
  return out;
}

/**
 * Builds a deterministic, chronological narrative beat plan strictly grounded
 * in verified visual/audio candidates and optional real subtitle cues.
 */
export function buildNarrativeArcPlan(
  pool: readonly CineStudioSceneCandidate[],
  count: number,
  subtitleCues: readonly NarrativeSubtitleCue[] = []
): NarrativeArcBeat[] {
  const verified = filterVerifiedCandidates(pool);
  if (!Number.isInteger(count) || count < 1 || verified.length < count) {
    throw new Error(
      'No hay suficientes escenas verificadas para construir el arco narrativo.'
    );
  }

  const beats: NarrativeArcBeat[] = [];
  for (let i = 0; i < count; i += 1) {
    const startIdx = Math.floor((i * verified.length) / count);
    const endIdx = Math.floor(((i + 1) * verified.length) / count);
    const slice = verified.slice(startIdx, Math.max(startIdx + 1, endIdx));
    slice.sort(
      (a, b) => b.audioPeakScore + b.motionScore - (a.audioPeakScore + a.motionScore)
    );
    const chosen = slice[0];
    const role = getBeatRoleForPosition(i, count);
    const matchedSubtitle = findMatchingSubtitleCue(chosen, subtitleCues);
    const intensityScore = Number(
      ((chosen.audioPeakScore + chosen.motionScore) / 2).toFixed(3)
    );
    beats.push({
      candidate: chosen,
      beatIndex: i,
      role,
      roleLabel: BEAT_ROLE_LABELS[role],
      rationale: buildBeatRationale(role, chosen, matchedSubtitle),
      matchedSubtitle,
      intensityScore,
    });
  }

  return beats;
}

function getEffectiveClipDuration(scene: CineStudioSceneClip): number {
  const rawLen =
    Number.isFinite(scene.trimOutSec) &&
    Number.isFinite(scene.trimInSec) &&
    scene.trimOutSec > scene.trimInSec
      ? scene.trimOutSec - scene.trimInSec
      : scene.sourceDurationSec;
  const speed = Number.isFinite(scene.speed) && scene.speed > 0 ? scene.speed : 1;
  return rawLen / speed;
}

/**
 * Deterministic pre-export editorial quality gate for CineStudio projects.
 * Audits concrete technical and editorial criteria without making virality claims.
 */
export function evaluateExportReadiness(
  project: Pick<
    CineStudioProject,
    | 'scenes'
    | 'editorialEvidence'
    | 'subtitlePreset'
    | 'viralAudioMode'
    | 'narrationEnabled'
    | 'aspectRatio'
    | 'outputs'
  >,
  options?: { hasUnrenderedChanges?: boolean }
): ExportReadinessReport {
  const scenes = Array.isArray(project.scenes) ? project.scenes : [];
  const checks: ExportReadinessCheck[] = [];

  // 1. Verified scenes check
  if (scenes.length === 0) {
    checks.push({
      id: 'scenes',
      label: 'Escenas en línea de tiempo',
      status: 'fail',
      detail: 'Añade o analiza al menos una toma real antes de exportar.',
    });
  } else if (project.editorialEvidence) {
    checks.push({
      id: 'scenes',
      label: 'Escenas verificadas',
      status: 'pass',
      detail: `${scenes.length} tomas reales verificadas en secuencia.`,
    });
  } else {
    checks.push({
      id: 'scenes',
      label: 'Escenas en línea de tiempo',
      status: 'warn',
      detail: `${scenes.length} tomas cargadas (proyecto del editor clásico).`,
    });
  }

  // 2. Uniqueness & chronological anti-repetition check
  const seenIds = new Set<string>();
  let duplicateIdCount = 0;
  let closeTimestampCount = 0;
  const sortedStarts = scenes
    .map((s) => s.sourceStartSec)
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);

  for (const s of scenes) {
    if (seenIds.has(s.id)) duplicateIdCount += 1;
    seenIds.add(s.id);
  }
  for (let i = 1; i < sortedStarts.length; i += 1) {
    if (sortedStarts[i] - sortedStarts[i - 1] < 2.5) {
      closeTimestampCount += 1;
    }
  }

  if (scenes.length === 0) {
    checks.push({
      id: 'uniqueness',
      label: 'Sin escenas repetidas',
      status: 'fail',
      detail: 'No hay tomas que comprobar.',
    });
  } else if (duplicateIdCount > 0 || closeTimestampCount > 0) {
    checks.push({
      id: 'uniqueness',
      label: 'Sin escenas repetidas',
      status: 'fail',
      detail: `Detectadas ${duplicateIdCount + closeTimestampCount} coincidencias o solapamientos de código de tiempo.`,
    });
  } else {
    checks.push({
      id: 'uniqueness',
      label: 'Sin escenas repetidas',
      status: 'pass',
      detail: 'Todas las tomas tienen códigos de tiempo distintos y separados.',
    });
  }

  // 3. Valid durations check (>= 3s)
  const invalidDurationCount = scenes.filter((s) => {
    const dur = getEffectiveClipDuration(s);
    return !Number.isFinite(dur) || dur < 3;
  }).length;
  const longClipCount = scenes.filter((s) => getEffectiveClipDuration(s) > 95).length;

  if (scenes.length === 0 || invalidDurationCount > 0) {
    checks.push({
      id: 'durations',
      label: 'Duración de tomas',
      status: 'fail',
      detail:
        scenes.length === 0
          ? 'Sin tomas activas.'
          : `${invalidDurationCount} toma(s) duran menos de 3 segundos efectivos.`,
    });
  } else if (longClipCount > 0) {
    checks.push({
      id: 'durations',
      label: 'Duración de tomas',
      status: 'warn',
      detail: `${longClipCount} toma(s) superan 95 s; revisa el ritmo antes de publicar.`,
    });
  } else {
    const totalSec = Math.round(
      scenes.reduce((acc, s) => acc + getEffectiveClipDuration(s), 0)
    );
    checks.push({
      id: 'durations',
      label: 'Duración de tomas',
      status: 'pass',
      detail: `Duración total efectiva: ${totalSec} s (todas las tomas ≥ 3 s).`,
    });
  }

  // 4. Vertical 9:16 subject framing check
  const outOfBoundsFraming = scenes.filter(
    (s) =>
      !Number.isFinite(s.focalPanRatio) ||
      s.focalPanRatio < 0.08 ||
      s.focalPanRatio > 0.92
  ).length;

  if (scenes.length === 0) {
    checks.push({
      id: 'framing',
      label: 'Encuadre de sujeto',
      status: 'warn',
      detail: 'Pendiente de escenas para validar el encuadre.',
    });
  } else if (outOfBoundsFraming > 0) {
    checks.push({
      id: 'framing',
      label: 'Encuadre de sujeto',
      status: 'warn',
      detail: `${outOfBoundsFraming} toma(s) tienen el punto focal en el borde extremo.`,
    });
  } else {
    checks.push({
      id: 'framing',
      label: 'Encuadre de sujeto',
      status: 'pass',
      detail: `Encuadre ${project.aspectRatio} centrado dentro de zona segura.`,
    });
  }

  // 5. Audio & subtitles coherence
  const hasSubsEnabled = project.subtitlePreset !== 'none';
  const scenesWithText = scenes.filter(
    (s) =>
      sanitizeSubtitleText(s.subtitleText || '').length > 0 ||
      sanitizeSubtitleText(s.narrationText || '').length > 0
  ).length;

  if (scenes.length === 0) {
    checks.push({
      id: 'audio_subs',
      label: 'Audio y subtítulos',
      status: 'warn',
      detail: 'Pendiente de tomas.',
    });
  } else if (hasSubsEnabled && scenesWithText === 0) {
    checks.push({
      id: 'audio_subs',
      label: 'Audio y subtítulos',
      status: 'warn',
      detail: 'Subtítulos activados pero las tomas no tienen texto transcrito.',
    });
  } else if (project.viralAudioMode === 'original_only' || !project.narrationEnabled) {
    checks.push({
      id: 'audio_subs',
      label: 'Audio y subtítulos',
      status: 'pass',
      detail: hasSubsEnabled
        ? `Audio original preservado · ${scenesWithText}/${scenes.length} tomas con texto.`
        : 'Audio original preservado sin capa de subtítulos.',
    });
  } else {
    checks.push({
      id: 'audio_subs',
      label: 'Audio y subtítulos',
      status: 'pass',
      detail: `${scenesWithText}/${scenes.length} tomas con guion/subtítulos sincronizados.`,
    });
  }

  // 6. Render freshness
  const renderedPartsCount = project.outputs?.parts?.length ?? 0;
  if (renderedPartsCount > 0 && !options?.hasUnrenderedChanges) {
    checks.push({
      id: 'render_freshness',
      label: 'Estado de exportación',
      status: 'pass',
      detail: `${renderedPartsCount} parte(s) MP4 renderizadas y actualizadas.`,
    });
  } else if (renderedPartsCount > 0 && options?.hasUnrenderedChanges) {
    checks.push({
      id: 'render_freshness',
      label: 'Estado de exportación',
      status: 'warn',
      detail: 'Hay cambios sin renderizar; vuelve a exportar los MP4 antes de descargar.',
    });
  } else {
    checks.push({
      id: 'render_freshness',
      label: 'Estado de exportación',
      status: 'warn',
      detail: 'Aún no renderizado. Pulsa "Renderizar las Partes MP4" cuando acabes.',
    });
  }

  const passCount = checks.filter((c) => c.status === 'pass').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const failCount = checks.filter((c) => c.status === 'fail').length;
  const weighted = passCount + warnCount * 0.5;
  const scorePct = Math.round((weighted / checks.length) * 100);

  return {
    readyForExport: failCount === 0,
    scorePct,
    passCount,
    warnCount,
    failCount,
    checks,
  };
}
