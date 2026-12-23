/**
 * @module server/services/screenplay/screenplayAligner
 * @description Deterministic Screenplay <-> SRT alignment & Scene Context Engine (ZERO AI).
 * Uses Unicode normalization, tokenization, Levenshtein & Jaccard similarity,
 * anchor matching, sequential dynamic programming, and optional bridge SRT alignment.
 */

import { formatMsToTimestamp } from '../../../shared/cineStudioV3.ts';
import {
  getContextModeLabel,
  resolveScreenplayContextMode,
  type AlignedDialogueAnchor,
  type CharacterIndexEntry,
  type NarrativeTimelineEntry,
  type SceneContextEntry,
  type ScreenplayAlignmentReport,
  type ScreenplayDiffEntry,
  type ScreenplayDocumentRecord,
  type ScreenplayParsedScene,
  type ScreenplaySceneAlignment,
  type ScreenplaySourceQualityReport,
} from '../../../shared/screenplayTypes.ts';
import { parseSrtToCuesMs, type SrtCueMs } from '../cineStudioReferencePackService.ts';
import { detectLanguageDeterministic } from './screenplayParser.ts';

function normalizeForCompare(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{[^}]+\}/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeWords(raw: string): string[] {
  const norm = normalizeForCompare(raw);
  if (!norm) return [];
  return norm.split(' ').filter((w) => w.length >= 2);
}

export function jaccardSimilarity(a: string, b: string): number {
  const tokA = new Set(tokenizeWords(a));
  const tokB = new Set(tokenizeWords(b));
  if (tokA.size === 0 || tokB.size === 0) return 0;
  let inter = 0;
  for (const w of tokA) {
    if (tokB.has(w)) inter += 1;
  }
  const union = tokA.size + tokB.size - inter;
  return union > 0 ? inter / union : 0;
}

export function levenshteinSimilarity(a: string, b: string): number {
  const na = normalizeForCompare(a).slice(0, 140);
  const nb = normalizeForCompare(b).slice(0, 140);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) return 1;
  if (Math.abs(na.length - nb.length) / maxLen > 0.65) return 0;

  let prev = new Array<number>(nb.length + 1);
  let curr = new Array<number>(nb.length + 1);
  for (let j = 0; j <= nb.length; j += 1) prev[j] = j;
  for (let i = 1; i <= na.length; i += 1) {
    curr[0] = i;
    const chA = na.charCodeAt(i - 1);
    for (let j = 1; j <= nb.length; j += 1) {
      const cost = chA === nb.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return Math.max(0, 1 - prev[nb.length] / maxLen);
}

function combinedDialogueSimilarity(
  scriptText: string,
  srtText: string
): { score: number; method: AlignedDialogueAnchor['method'] } {
  const na = normalizeForCompare(scriptText);
  const nb = normalizeForCompare(srtText);
  if (!na || !nb) return { score: 0, method: 'jaccard' };
  if (na === nb && na.length >= 6) return { score: 1, method: 'exact' };
  if (
    Math.min(na.length, nb.length) >= 12 &&
    (na.includes(nb) || nb.includes(na))
  ) {
    const ratio = Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    return { score: Math.max(0.84, ratio), method: 'anchor' };
  }
  const jac = jaccardSimilarity(na, nb);
  if (jac < 0.18) {
    return { score: jac, method: 'jaccard' };
  }
  const lev = levenshteinSimilarity(na, nb);
  const score = 0.55 * jac + 0.45 * lev;
  return {
    score,
    method: lev >= jac ? 'fuzzy_levenshtein' : 'jaccard',
  };
}

interface FlatScriptDialogue {
  sceneIdx: number;
  sceneId: string;
  lineId: string;
  character: string;
  text: string;
  normTokens: Set<string>;
}

/**
 * Aligns flattened screenplay dialogues against SRT cues using:
 * 1) Inverted token index to discover strong rare-word anchors quickly.
 * 2) Sequential dynamic programming (LIS-weighted monotonic path) over candidate anchor pairs.
 * 3) Local window fuzzy Levenshtein/Jaccard refinement between anchors.
 */
function alignDialoguesSequential(
  dialogues: FlatScriptDialogue[],
  cues: SrtCueMs[],
  isBridge: boolean
): {
  matchesByLineId: Map<string, AlignedDialogueAnchor>;
  matchedCueIndices: Set<number>;
  anchorsOrder: Array<{ sceneIdx: number; cueIdx: number; score: number }>;
} {
  const matchesByLineId = new Map<string, AlignedDialogueAnchor>();
  const matchedCueIndices = new Set<number>();
  if (dialogues.length === 0 || cues.length === 0) {
    return { matchesByLineId, matchedCueIndices, anchorsOrder: [] };
  }

  // Build inverted index on SRT cue tokens (skip very common tokens)
  const inverted = new Map<string, number[]>();
  const cueNorms = cues.map((c) => normalizeForCompare(c.text));
  for (let ci = 0; ci < cues.length; ci += 1) {
    const uniq = new Set(cueNorms[ci].split(' ').filter((w) => w.length >= 4));
    for (const w of uniq) {
      let arr = inverted.get(w);
      if (!arr) {
        arr = [];
        inverted.set(w, arr);
      }
      if (arr.length < 40) arr.push(ci);
    }
  }

  // Generate candidate matches per dialogue line (capped for deterministic O(N) runtime)
  interface AnchorPair {
    di: number;
    ci: number;
    sceneIdx: number;
    score: number;
    method: AlignedDialogueAnchor['method'];
  }
  const strongPairs: AnchorPair[] = [];
  const allCandidatesByDi = new Map<number, AnchorPair[]>();

  for (let di = 0; di < dialogues.length; di += 1) {
    const d = dialogues[di];
    if (d.normTokens.size === 0) continue;
    const hitCounts = new Map<number, number>();
    for (const tok of d.normTokens) {
      if (tok.length < 4) continue;
      const list = inverted.get(tok);
      if (!list || list.length > 28) continue;
      for (const ci of list) {
        hitCounts.set(ci, (hitCounts.get(ci) || 0) + 1);
      }
    }
    const topCueIndices = [...hitCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([ci]) => ci);

    const pairs: AnchorPair[] = [];
    for (const ci of topCueIndices) {
      // Compare against single cue and merged 2-cue window (dialogues often wrap across 2 SRT cues)
      const sim1 = combinedDialogueSimilarity(d.text, cues[ci].text);
      let best = sim1;
      if (ci + 1 < cues.length && cues[ci + 1].startMs - cues[ci].endMs < 2500) {
        const merged = `${cues[ci].text} ${cues[ci + 1].text}`;
        const sim2 = combinedDialogueSimilarity(d.text, merged);
        if (sim2.score > best.score + 0.04) best = sim2;
      }
      if (best.score >= 0.44) {
        pairs.push({
          di,
          ci,
          sceneIdx: d.sceneIdx,
          score: best.score,
          method: isBridge ? 'bridge_srt' : best.method,
        });
      }
    }
    pairs.sort((a, b) => b.score - a.score);
    if (pairs.length > 0) {
      allCandidatesByDi.set(di, pairs);
      const top = pairs[0];
      if (top.score >= 0.72) {
        strongPairs.push(top);
      }
    }
  }

  // Sequential DP (weighted longest non-decreasing chain on cue index) over strong anchors
  const nStrong = strongPairs.length;
  const acceptedAnchors: AnchorPair[] = [];
  if (nStrong > 0) {
    const dp = new Array<number>(nStrong).fill(0);
    const prev = new Array<number>(nStrong).fill(-1);
    let bestIdx = 0;
    for (let i = 0; i < nStrong; i += 1) {
      dp[i] = strongPairs[i].score;
      const startLookback = Math.max(0, i - 60);
      for (let j = startLookback; j < i; j += 1) {
        if (
          strongPairs[j].ci <= strongPairs[i].ci &&
          strongPairs[i].ci - strongPairs[j].ci <= 220
        ) {
          const candScore = dp[j] + strongPairs[i].score;
          if (candScore > dp[i]) {
            dp[i] = candScore;
            prev[i] = j;
          }
        }
      }
      if (dp[i] > dp[bestIdx]) bestIdx = i;
    }
    let cur = bestIdx;
    while (cur >= 0) {
      acceptedAnchors.push(strongPairs[cur]);
      cur = prev[cur];
    }
    acceptedAnchors.reverse();
  }

  // Commit accepted monotonic anchors first
  const anchorBounds = acceptedAnchors.map((a) => ({ di: a.di, ci: a.ci }));
  for (const a of acceptedAnchors) {
    const d = dialogues[a.di];
    const cue = cues[a.ci];
    matchesByLineId.set(d.lineId, {
      lineId: d.lineId,
      character: d.character,
      scriptText: d.text.slice(0, 180),
      srtCueIndex: a.ci,
      srtStartMs: cue.startMs,
      srtEndMs: cue.endMs,
      srtText: cue.text.slice(0, 180),
      similarity: Number(a.score.toFixed(3)),
      method: a.method,
    });
    matchedCueIndices.add(a.ci);
  }

  // Fill non-anchor dialogues respecting monotonic bounds (allows local fuzzy matching)
  let boundCursor = 0;
  for (let di = 0; di < dialogues.length; di += 1) {
    const d = dialogues[di];
    if (matchesByLineId.has(d.lineId)) {
      while (boundCursor < anchorBounds.length && anchorBounds[boundCursor].di <= di) {
        boundCursor += 1;
      }
      continue;
    }
    const minCue = boundCursor > 0 ? Math.max(0, anchorBounds[boundCursor - 1].ci - 4) : 0;
    const maxCue =
      boundCursor < anchorBounds.length
        ? Math.min(cues.length - 1, anchorBounds[boundCursor].ci + 4)
        : cues.length - 1;

    const cands = allCandidatesByDi.get(di) || [];
    let bestInRange: AnchorPair | null = null;
    for (const cand of cands) {
      if (cand.ci >= minCue && cand.ci <= maxCue && cand.score >= 0.48) {
        if (!bestInRange || cand.score > bestInRange.score) {
          bestInRange = cand;
        }
      }
    }

    // Small local fallback scan if bounded window is tight and no inverted candidate hit
    if (!bestInRange && maxCue >= minCue && maxCue - minCue <= 16) {
      for (let ci = minCue; ci <= maxCue; ci += 1) {
        const sim = combinedDialogueSimilarity(d.text, cues[ci].text);
        if (sim.score >= 0.56 && (!bestInRange || sim.score > bestInRange.score)) {
          bestInRange = {
            di,
            ci,
            sceneIdx: d.sceneIdx,
            score: sim.score,
            method: isBridge ? 'bridge_srt' : sim.method,
          };
        }
      }
    }

    if (bestInRange) {
      const cue = cues[bestInRange.ci];
      matchesByLineId.set(d.lineId, {
        lineId: d.lineId,
        character: d.character,
        scriptText: d.text.slice(0, 180),
        srtCueIndex: bestInRange.ci,
        srtStartMs: cue.startMs,
        srtEndMs: cue.endMs,
        srtText: cue.text.slice(0, 180),
        similarity: Number(bestInRange.score.toFixed(3)),
        method: bestInRange.method,
      });
      matchedCueIndices.add(bestInRange.ci);
    }
  }

  return {
    matchesByLineId,
    matchedCueIndices,
    anchorsOrder: acceptedAnchors.map((a) => ({
      sceneIdx: a.sceneIdx,
      cueIdx: a.ci,
      score: a.score,
    })),
  };
}

export function alignScreenplayWithSrt(opts: {
  doc: ScreenplayDocumentRecord;
  srtText: string;
  bridgeSrtText?: string;
  srtLanguage?: string;
  durationMs?: number;
}): ScreenplayAlignmentReport {
  const mainCues = parseSrtToCuesMs(String(opts.srtText || ''));
  const bridgeCues = opts.bridgeSrtText ? parseSrtToCuesMs(opts.bridgeSrtText) : [];
  const scriptLang = opts.doc.language || detectLanguageDeterministic(opts.doc.rawText);
  const srtLang =
    opts.srtLanguage ||
    (mainCues.length > 0
      ? detectLanguageDeterministic(mainCues.slice(0, 120).map((c) => c.text).join(' '))
      : scriptLang);

  const crossLanguage = scriptLang !== srtLang;
  const usedBridgeSrt = crossLanguage && bridgeCues.length >= 10;
  const warnings: string[] = [];

  if (mainCues.length === 0) {
    warnings.push('No hay subtítulos SRT disponibles; no se pueden estimar timestamps del guion.');
  }
  if (crossLanguage && !usedBridgeSrt) {
    warnings.push(
      `Idioma distinto entre guion (${scriptLang}) y SRT (${srtLang}) sin subtítulos puente en ${scriptLang}. No se inventan traducciones ni correspondencias forzadas.`
    );
  }

  const alignTargetCues = usedBridgeSrt ? bridgeCues : mainCues;
  const canAlignTextually = alignTargetCues.length > 0 && (!crossLanguage || usedBridgeSrt);

  const flatDialogues: FlatScriptDialogue[] = [];
  opts.doc.scenes.forEach((sc, sceneIdx) => {
    for (const dl of sc.dialogues) {
      flatDialogues.push({
        sceneIdx,
        sceneId: sc.sceneId,
        lineId: dl.lineId,
        character: dl.character,
        text: dl.text,
        normTokens: new Set(tokenizeWords(dl.text)),
      });
    }
  });

  const { matchesByLineId, matchedCueIndices } = canAlignTextually
    ? alignDialoguesSequential(flatDialogues, alignTargetCues, usedBridgeSrt)
    : {
        matchesByLineId: new Map<string, AlignedDialogueAnchor>(),
        matchedCueIndices: new Set<number>(),
      };

  // Build per-scene alignment records
  const sceneAlignments: ScreenplaySceneAlignment[] = [];
  const diffs: ScreenplayDiffEntry[] = [];
  let diffCounter = 0;
  const nextDiffId = () => `diff_${String(++diffCounter).padStart(3, '0')}`;

  for (const sc of opts.doc.scenes) {
    const matchedAnchors: AlignedDialogueAnchor[] = [];
    const cueSet = new Set<number>();
    for (const dl of sc.dialogues) {
      const m = matchesByLineId.get(dl.lineId);
      if (m) {
        matchedAnchors.push(m);
        cueSet.add(m.srtCueIndex);
        if (m.similarity < 0.72 && m.similarity >= 0.48) {
          diffs.push({
            diffId: nextDiffId(),
            type: 'modified_dialogue',
            severity: 'info',
            sceneId: sc.sceneId,
            heading: sc.heading,
            srtRangeStartMs: m.srtStartMs,
            srtRangeEndMs: m.srtEndMs,
            scriptExcerpt: m.scriptText,
            srtExcerpt: m.srtText,
            explanation: `Diálogo modificado respecto al guion (similitud ${Math.round(m.similarity * 100)}%).`,
          });
        }
      }
    }

    const sortedCues = [...cueSet].sort((a, b) => a - b);
    let estStartMs: number | null = null;
    let estEndMs: number | null = null;
    let confidence = 0;
    let alignmentMethod: ScreenplaySceneAlignment['alignmentMethod'] = 'unaligned';

    if (matchedAnchors.length > 0) {
      estStartMs = Math.min(...matchedAnchors.map((a) => a.srtStartMs));
      estEndMs = Math.max(...matchedAnchors.map((a) => a.srtEndMs));
      const avgSim =
        matchedAnchors.reduce((acc, a) => acc + a.similarity, 0) / matchedAnchors.length;
      const coverage =
        sc.dialogues.length > 0 ? matchedAnchors.length / sc.dialogues.length : 1;
      confidence = Math.max(0.15, Math.min(0.95, 0.65 * avgSim + 0.35 * coverage));
      if (usedBridgeSrt) {
        alignmentMethod = 'bridge_srt';
      } else if (matchedAnchors.some((a) => a.method === 'exact' || a.method === 'anchor')) {
        alignmentMethod = matchedAnchors.length >= 2 ? 'dp_sequential' : 'anchor_exact';
      } else {
        alignmentMethod = 'fuzzy_dialogue';
      }
    }

    sceneAlignments.push({
      sceneId: sc.sceneId,
      sceneNumber: sc.sceneNumber,
      heading: sc.heading,
      characters: sc.characters,
      location: sc.location,
      actionSummary: sc.actionSummary,
      dialogueRefs: sc.dialogues.map((d) => d.lineId),
      estimatedStartMs: estStartMs,
      estimatedEndMs: estEndMs,
      ...(estStartMs !== null ? { estimatedStartFormatted: formatMsToTimestamp(estStartMs) } : {}),
      ...(estEndMs !== null ? { estimatedEndFormatted: formatMsToTimestamp(estEndMs) } : {}),
      confidence: Number(confidence.toFixed(3)),
      alignmentMethod,
      timestampOrigin: estStartMs !== null ? 'estimated_from_screenplay_srt' : 'unaligned',
      visuallyVerified: false,
      srtCueIndices: sortedCues,
      matchedAnchors,
    });
  }

  // Interpolate timestamps ONLY for unaligned scenes sandwiched cleanly between two aligned scenes
  const alignedIndices = sceneAlignments
    .map((s, idx) => (s.estimatedStartMs !== null ? idx : -1))
    .filter((i) => i >= 0);

  if (alignedIndices.length >= 2) {
    for (let k = 0; k < alignedIndices.length - 1; k += 1) {
      const leftIdx = alignedIndices[k];
      const rightIdx = alignedIndices[k + 1];
      if (rightIdx - leftIdx <= 1) continue;
      const leftEnd = sceneAlignments[leftIdx].estimatedEndMs ?? sceneAlignments[leftIdx].estimatedStartMs ?? 0;
      const rightStart = sceneAlignments[rightIdx].estimatedStartMs ?? leftEnd;
      if (rightStart <= leftEnd) continue;
      const gapCount = rightIdx - leftIdx - 1;
      const sliceMs = (rightStart - leftEnd) / gapCount;
      for (let idx = leftIdx + 1; idx < rightIdx; idx += 1) {
        const s = sceneAlignments[idx];
        const iStart = Math.round(leftEnd + (idx - leftIdx - 1) * sliceMs);
        const iEnd = Math.round(leftEnd + (idx - leftIdx) * sliceMs);
        s.estimatedStartMs = iStart;
        s.estimatedEndMs = Math.max(iStart + 500, iEnd);
        s.estimatedStartFormatted = formatMsToTimestamp(s.estimatedStartMs);
        s.estimatedEndFormatted = formatMsToTimestamp(s.estimatedEndMs);
        s.confidence = Number(Math.max(0.1, Math.min(0.32, 0.25 - gapCount * 0.02)).toFixed(3));
        s.alignmentMethod = 'interpolated';
        s.timestampOrigin = 'estimated_from_screenplay_srt';
      }
    }
  }

  // Detect reordered scenes & deleted scenes
  let lastStrongStartMs = -1;
  for (const s of sceneAlignments) {
    if (s.alignmentMethod !== 'interpolated' && s.estimatedStartMs !== null) {
      if (lastStrongStartMs >= 0 && s.estimatedStartMs < lastStrongStartMs - 15_000) {
        diffs.push({
          diffId: nextDiffId(),
          type: 'reordered_scene',
          severity: 'warning',
          sceneId: s.sceneId,
          heading: s.heading,
          srtRangeStartMs: s.estimatedStartMs,
          srtRangeEndMs: s.estimatedEndMs ?? undefined,
          explanation: `Posible cambio de orden respecto al guion (estimado en ${formatMsToTimestamp(s.estimatedStartMs)} antes que la escena previa ${formatMsToTimestamp(lastStrongStartMs)}).`,
        });
      }
      if (s.estimatedStartMs > lastStrongStartMs) lastStrongStartMs = s.estimatedStartMs;
    }

    if (
      canAlignTextually &&
      s.matchedAnchors.length === 0 &&
      s.dialogueRefs.length >= 2 &&
      alignedIndices.length >= 3
    ) {
      diffs.push({
        diffId: nextDiffId(),
        type: 'deleted_scene',
        severity: 'warning',
        sceneId: s.sceneId,
        heading: s.heading,
        scriptExcerpt: s.actionSummary.slice(0, 160),
        explanation: `Escena con ${s.dialogueRefs.length} diálogos sin coincidencia en el SRT (posible escena eliminada o reescrita en el montaje final).`,
      });
    }
  }

  // Detect added sequences (large contiguous blocks of unmatched SRT cues)
  if (canAlignTextually && alignTargetCues.length >= 10 && matchedCueIndices.size >= 5) {
    let runStart = -1;
    for (let ci = 0; ci <= alignTargetCues.length; ci += 1) {
      const matched = ci < alignTargetCues.length && matchedCueIndices.has(ci);
      if (!matched && ci < alignTargetCues.length) {
        if (runStart < 0) runStart = ci;
      } else if (runStart >= 0) {
        const runLen = ci - runStart;
        if (runLen >= 6) {
          const firstCue = alignTargetCues[runStart];
          const lastCue = alignTargetCues[ci - 1];
          diffs.push({
            diffId: nextDiffId(),
            type: 'added_sequence',
            severity: 'info',
            srtRangeStartMs: firstCue.startMs,
            srtRangeEndMs: lastCue.endMs,
            srtExcerpt: alignTargetCues
              .slice(runStart, Math.min(runStart + 2, ci))
              .map((c) => c.text)
              .join(' / ')
              .slice(0, 160),
            explanation: `Secuencia de ${runLen} bloques SRT sin correspondencia clara en el guion (posible escena añadida o improvisada).`,
          });
        }
        runStart = -1;
      }
    }
  }

  const totalScenes = sceneAlignments.length;
  const alignedScenes = sceneAlignments.filter((s) => s.estimatedStartMs !== null).length;
  const directlyAligned = sceneAlignments.filter(
    (s) => s.alignmentMethod !== 'unaligned' && s.alignmentMethod !== 'interpolated'
  );
  const alignmentPercent =
    totalScenes > 0 ? Math.round((alignedScenes / totalScenes) * 100) : 0;
  const avgConfidence =
    directlyAligned.length > 0
      ? Number(
          (
            directlyAligned.reduce((acc, s) => acc + s.confidence, 0) /
            directlyAligned.length
          ).toFixed(3)
        )
      : 0;

  return {
    docId: opts.doc.docId,
    alignedAt: new Date().toISOString(),
    scriptLanguage: scriptLang,
    srtLanguage: srtLang,
    usedBridgeSrt,
    totalScenes,
    alignedScenes,
    alignmentPercent,
    averageConfidence: avgConfidence,
    totalScriptDialogues: flatDialogues.length,
    matchedDialogues: matchesByLineId.size,
    totalSrtCues: mainCues.length,
    matchedSrtCues: matchedCueIndices.size,
    deletedScenesCount: diffs.filter((d) => d.type === 'deleted_scene').length,
    modifiedDialoguesCount: diffs.filter((d) => d.type === 'modified_dialogue').length,
    reorderedScenesCount: diffs.filter((d) => d.type === 'reordered_scene').length,
    addedSequencesCount: diffs.filter((d) => d.type === 'added_sequence').length,
    warnings,
    sceneAlignments,
    diffs: diffs.slice(0, 120),
  };
}

/**
 * Builds the structured Scene Context Index combining movie metadata, screenplay, SRT, and optional visual frame refs.
 * Strictly distinguishes action origins and NEVER invents fake visual descriptions.
 */
export function buildSceneContextArtifacts(opts: {
  doc?: ScreenplayDocumentRecord | null;
  alignment?: ScreenplayAlignmentReport | null;
  srtText?: string;
  hasVisualRefs?: boolean;
  visualFrameIdsByScene?: Map<string, string[]>;
  hasResearchMetadata?: boolean;
}): {
  sceneContext: SceneContextEntry[];
  characterIndex: CharacterIndexEntry[];
  narrativeTimeline: NarrativeTimelineEntry[];
  qualityReport: ScreenplaySourceQualityReport;
} {
  const cues = opts.srtText ? parseSrtToCuesMs(opts.srtText) : [];
  const hasScreenplay = Boolean(opts.doc && opts.doc.scenes.length > 0);
  const hasSrt = cues.length > 0;
  const hasVisualRefs = Boolean(opts.hasVisualRefs);
  const hasResearchMetadata = opts.hasResearchMetadata !== false;

  const sceneContext: SceneContextEntry[] = [];
  const charStats = new Map<string, CharacterIndexEntry>();

  if (hasScreenplay && opts.doc) {
    const alignMap = new Map<string, ScreenplaySceneAlignment>();
    for (const sa of opts.alignment?.sceneAlignments || []) {
      alignMap.set(sa.sceneId, sa);
    }

    for (const sc of opts.doc.scenes) {
      const al = alignMap.get(sc.sceneId);
      const startMs = al?.estimatedStartMs ?? null;
      const endMs = al?.estimatedEndMs ?? null;
      const rangeLabel =
        startMs !== null && endMs !== null
          ? `${formatMsToTimestamp(startMs)} - ${formatMsToTimestamp(endMs)} (estimado)`
          : 'Sin timestamp confirmado';

      const sceneCues: SceneContextEntry['srtDialogues'] = [];
      if (al && al.srtCueIndices.length > 0 && !opts.alignment?.usedBridgeSrt) {
        for (const ci of al.srtCueIndices.slice(0, 14)) {
          const cue = cues[ci];
          if (cue) {
            sceneCues.push({
              cueIndex: ci,
              startMs: cue.startMs,
              endMs: cue.endMs,
              text: cue.text.slice(0, 180),
            });
          }
        }
      } else if (startMs !== null && endMs !== null && cues.length > 0) {
        for (let ci = 0; ci < cues.length; ci += 1) {
          const cue = cues[ci];
          if (cue.endMs >= startMs && cue.startMs <= endMs) {
            sceneCues.push({
              cueIndex: ci,
              startMs: cue.startMs,
              endMs: cue.endMs,
              text: cue.text.slice(0, 180),
            });
            if (sceneCues.length >= 12) break;
          }
        }
      }

      const frameIds = opts.visualFrameIdsByScene?.get(sc.sceneId) || [];
      const evidenceSources: SceneContextEntry['evidenceSources'] = [];
      if (sc.actionLines.length > 0) evidenceSources.push('script_described');
      if (sceneCues.length > 0) evidenceSources.push('srt_dialogue');
      if (frameIds.length > 0) evidenceSources.push('frame_verified');
      if (evidenceSources.length === 0) evidenceSources.push('unverified');

      const actionOrigin: SceneContextEntry['actionOrigin'] =
        frameIds.length > 0
          ? 'frame_verified'
          : sc.actionLines.length > 0
            ? 'script_described'
            : sceneCues.length > 0
              ? 'srt_dialogue'
              : 'unverified';

      sceneContext.push({
        sceneId: sc.sceneId,
        sceneNumber: sc.sceneNumber,
        heading: sc.heading,
        location: sc.location,
        characters: sc.characters,
        estimatedStartMs: startMs,
        estimatedEndMs: endMs,
        timestampRangeLabel: rangeLabel,
        actionOrigin,
        timestampOrigin: startMs !== null ? 'estimated_from_screenplay_srt' : 'unaligned',
        visuallyVerified: frameIds.length > 0,
        describedAction: sc.actionSummary,
        ...(al?.alignmentMethod === 'interpolated'
          ? {
              inferredAction:
                'Posición temporal interpolada entre escenas vecinas alineadas; verificar contra subtítulos/fotogramas.',
            }
          : {}),
        emotionalNotes: sc.emotionalNotes.slice(0, 4),
        nonDialogueBeats: sc.nonDialogueBeats.slice(0, 3),
        srtDialogues: sceneCues,
        confidence: al?.confidence ?? 0,
        evidenceSources,
        visualFrameIds: frameIds,
      });

      // Aggregate character index
      for (const name of sc.characters) {
        const dlCount = sc.dialogues.filter((d) => d.character === name).length;
        const firstLine = sc.dialogues.find((d) => d.character === name)?.text;
        const existing = charStats.get(name);
        if (!existing) {
          charStats.set(name, {
            name,
            sceneCount: 1,
            dialogueCount: dlCount,
            firstSceneNumber: sc.sceneNumber,
            lastSceneNumber: sc.sceneNumber,
            firstEstimatedMs: startMs,
            ...(firstLine ? { sampleLine: firstLine.slice(0, 120) } : {}),
          });
        } else {
          existing.sceneCount += 1;
          existing.dialogueCount += dlCount;
          existing.lastSceneNumber = Math.max(existing.lastSceneNumber, sc.sceneNumber);
          if (existing.firstEstimatedMs === null && startMs !== null) {
            existing.firstEstimatedMs = startMs;
          }
        }
      }
    }
  } else if (hasSrt) {
    // Fallback SRT-only windows so Scene Context Engine still works in Modes C and D
    const bucketCount = Math.min(24, Math.max(4, Math.ceil(cues.length / 40)));
    const bucketSize = Math.ceil(cues.length / bucketCount);
    for (let b = 0; b < bucketCount; b += 1) {
      const slice = cues.slice(b * bucketSize, (b + 1) * bucketSize);
      if (slice.length === 0) continue;
      const startMs = slice[0].startMs;
      const endMs = slice[slice.length - 1].endMs;
      sceneContext.push({
        sceneId: `srt_win_${String(b + 1).padStart(3, '0')}`,
        sceneNumber: b + 1,
        heading: `Bloque SRT ${b + 1}`,
        location: 'No determinada sin guion',
        characters: [],
        estimatedStartMs: startMs,
        estimatedEndMs: endMs,
        timestampRangeLabel: `${formatMsToTimestamp(startMs)} - ${formatMsToTimestamp(endMs)}`,
        actionOrigin: 'srt_dialogue',
        timestampOrigin: 'srt_only',
        visuallyVerified: false,
        describedAction: '',
        inferredAction: 'Sin guion disponible: contexto obtenido únicamente de subtítulos SRT.',
        emotionalNotes: [],
        nonDialogueBeats: [],
        srtDialogues: slice.slice(0, 4).map((c, idx) => ({
          cueIndex: b * bucketSize + idx,
          startMs: c.startMs,
          endMs: c.endMs,
          text: c.text.slice(0, 160),
        })),
        confidence: 0.45,
        evidenceSources: ['srt_dialogue'],
        visualFrameIds: [],
      });
    }
  }

  const characterIndex = [...charStats.values()]
    .sort((a, b) => b.dialogueCount - a.dialogueCount || b.sceneCount - a.sceneCount)
    .slice(0, 60);

  const narrativeTimeline: NarrativeTimelineEntry[] = sceneContext.slice(0, 160).map((s, idx) => ({
    order: idx + 1,
    sceneId: s.sceneId,
    heading: s.heading,
    timestampLabel: s.timestampRangeLabel,
    characters: s.characters.slice(0, 6),
    beatSummary:
      s.describedAction.slice(0, 160) ||
      s.srtDialogues[0]?.text.slice(0, 160) ||
      'Sin acción/diálogo textual extraído',
    hasDialogue: s.srtDialogues.length > 0,
    origin: s.actionOrigin,
  }));

  const contextMode = resolveScreenplayContextMode({
    hasScreenplay,
    hasSrt,
    hasResearch: hasResearchMetadata,
    hasVisualRefs,
  });

  const warnings: string[] = [];
  const recommendations: string[] = [];
  if (!hasScreenplay) {
    warnings.push('No se ha incorporado un guion cinematográfico; el contexto narrativo depende del SRT y la investigación.');
    recommendations.push('Busca un guion o importa un archivo .pdf/.txt/.fdx/.fountain para mejorar la precisión narrativa.');
  } else if (opts.doc?.quality.isIncomplete) {
    warnings.push('El guion cargado parece incompleto.');
    recommendations.push('Verifica si existe una versión completa o apóyate en los subtítulos SRT para cubrir escenas faltantes.');
  }
  if (!hasSrt) {
    warnings.push('No se han adjuntado subtítulos SRT; los timestamps del guion no pueden sincronizarse.');
    recommendations.push('Adjunta un archivo .SRT para anclar los tiempos reales de la película.');
  }
  if (opts.alignment?.warnings?.length) {
    warnings.push(...opts.alignment.warnings);
  }
  if (!hasVisualRefs) {
    recommendations.push('Los timestamps del guion son estimados; usa previsualización selectiva o referencias visuales reales antes de exportar si necesitas verificación fotograma a fotograma.');
  }

  const narrativeContextQuality: ScreenplaySourceQualityReport['narrativeContextQuality'] =
    contextMode === 'A'
      ? 'high'
      : contextMode === 'B'
        ? (opts.alignment?.alignmentPercent || 0) >= 40
          ? 'high'
          : 'medium'
        : contextMode === 'C'
          ? 'basic'
          : 'limited';

  const qualityReport: ScreenplaySourceQualityReport = {
    generatedAt: new Date().toISOString(),
    contextMode,
    contextModeLabel: getContextModeLabel(contextMode),
    narrativeContextQuality,
    hasScreenplay,
    hasSrt,
    hasVisualReferences: hasVisualRefs,
    hasResearchMetadata,
    ...(opts.doc
      ? {
          documentType: opts.doc.documentType,
          relevanceScore: opts.doc.relevanceScore,
        }
      : {}),
    ...(opts.alignment ? { alignmentPercent: opts.alignment.alignmentPercent } : {}),
    warnings,
    recommendations,
  };

  return { sceneContext, characterIndex, narrativeTimeline, qualityReport };
}

export function buildCompactScreenplayMarkdownForSingleFile(
  scenes: ScreenplayParsedScene[],
  maxChars = 48_000
): string {
  const out: string[] = [];
  let total = 0;
  for (const sc of scenes) {
    const header = `### [${sc.sceneId}] ${sc.heading}`;
    const action = sc.actionSummary ? sc.actionSummary.slice(0, 260) : '';
    const chars = sc.characters.length > 0 ? `Personajes: ${sc.characters.slice(0, 6).join(', ')}` : '';
    const sampleDlgs = sc.dialogues
      .slice(0, 4)
      .map((d) => `${d.character}: ${d.text.slice(0, 140)}`)
      .join('\n');
    const block = [header, chars, action, sampleDlgs].filter(Boolean).join('\n') + '\n';
    if (total + block.length > maxChars) {
      out.push(`... (${scenes.length - out.length} escenas adicionales resumidas en scene_context.json)`);
      break;
    }
    out.push(block);
    total += block.length;
  }
  return out.join('\n').trim();
}
