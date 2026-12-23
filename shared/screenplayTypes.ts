/**
 * @module shared/screenplayTypes
 * @description Shared contracts for CineStudio Pro's Screenplay Intelligence Engine.
 * Zero internal AI — strictly deterministic parsing, classification, alignment, and packaging.
 */

export type ScreenplayProviderId =
  | 'imsdb'
  | 'scriptslug'
  | 'scriptsonscreen'
  | 'simplyscripts'
  | 'dailyscript'
  | 'scriptscom'
  | 'manual';

export type ScreenplayDocumentType =
  | 'original_screenplay'
  | 'shooting_script'
  | 'draft_screenplay'
  | 'scene_action_script'
  | 'dialogue_transcript'
  | 'subtitles'
  | 'narrative_synopsis'
  | 'unknown';

export type ScreenplayFileFormat =
  | 'pdf'
  | 'html'
  | 'txt'
  | 'fdx'
  | 'fountain'
  | 'docx'
  | 'srt'
  | 'unknown';

export type ScreenplayContextMode = 'A' | 'B' | 'C' | 'D';

export type SceneActionOrigin =
  | 'script_described'
  | 'script_inferred'
  | 'srt_dialogue'
  | 'frame_verified'
  | 'unverified';

export type ScreenplayDiffType =
  | 'deleted_scene'
  | 'modified_dialogue'
  | 'reordered_scene'
  | 'added_sequence';

export interface ScreenplayMovieQuery {
  title: string;
  originalTitle?: string;
  translatedTitle?: string;
  year?: string | number;
  tmdbId?: string | number;
  imdbId?: string;
  director?: string;
  writer?: string;
  alternativeTitles?: string[];
  preferredLang?: string;
}

export interface ScreenplayProviderStatus {
  providerId: ScreenplayProviderId;
  name: string;
  baseUrl: string;
  status: 'ok' | 'empty' | 'blocked' | 'timeout' | 'error' | 'skipped' | 'cancelled';
  resultsCount: number;
  latencyMs: number;
  message?: string;
}

export interface ScreenplayCandidate {
  candidateId: string;
  providerId: ScreenplayProviderId;
  providerName: string;
  title: string;
  matchedTitle?: string;
  year?: string;
  author?: string;
  language: string;
  documentType: ScreenplayDocumentType;
  documentTypeLabel: string;
  format: ScreenplayFileFormat;
  sourceUrl: string;
  downloadUrl?: string;
  downloadAllowed: boolean;
  redistributionAllowed: boolean;
  licenseNote: string;
  relevanceScore: number; // 0..100
  scoreBreakdown: {
    titleMatch: number;
    yearMatch: number;
    authorMatch: number;
    documentTypeScore: number;
    completenessScore: number;
    qualityScore: number;
  };
  estimatedScenes?: number;
  hasSluglines?: boolean;
  hasActionDescriptions?: boolean;
  hasCharacterCues?: boolean;
  snippet?: string;
  error?: string;
}

export interface ScreenplayDialogueLine {
  lineId: string;
  character: string;
  parenthetical?: string;
  text: string;
  orderIndex: number;
}

export interface ScreenplayParsedScene {
  sceneId: string;
  sceneNumber: number;
  heading: string;
  intExt: 'INT' | 'EXT' | 'INT/EXT' | 'EXT/INT' | 'OTHER';
  location: string;
  timeOfDay?: string;
  characters: string[];
  actionLines: string[];
  actionSummary: string;
  emotionalNotes: string[];
  nonDialogueBeats: string[];
  dialogues: ScreenplayDialogueLine[];
  wordCount: number;
}

export interface ScreenplayQualityFlags {
  isIncomplete: boolean;
  hasSluglines: boolean;
  hasActions: boolean;
  hasCharacters: boolean;
  hasDialogues: boolean;
  hasEmotionalCues: boolean;
  hasNonDialogueBeats: boolean;
  pageEstimate: number;
  characterCount: number;
  wordCount: number;
  sceneCount: number;
  dialogueCount: number;
  warnings: string[];
  ocrRecommended?: boolean;
}

export interface ScreenplayDocumentRecord {
  docId: string;
  contentHash: string;
  movieKey: string;
  title: string;
  originalTitle?: string;
  year?: string;
  tmdbId?: string;
  imdbId?: string;
  author?: string;
  language: string;
  providerId: ScreenplayProviderId;
  providerName: string;
  sourceUrl: string;
  format: ScreenplayFileFormat;
  documentType: ScreenplayDocumentType;
  documentTypeLabel: string;
  relevanceScore: number;
  downloadAllowed: boolean;
  redistributionAllowed: boolean;
  licenseNote: string;
  importedAt: string;
  rawText: string; // UTF-8 extracted text (kept only when downloadAllowed/manual)
  cleanMarkdown: string;
  scenes: ScreenplayParsedScene[];
  characters: string[];
  quality: ScreenplayQualityFlags;
  referenceOnly?: boolean;
  ocrUsed?: boolean;
}

export interface ScreenplayClassificationResult {
  documentType: ScreenplayDocumentType;
  documentTypeLabel: string;
  relevanceScore: number;
  scoreBreakdown: ScreenplayCandidate['scoreBreakdown'];
  quality: ScreenplayQualityFlags;
}

export interface AlignedDialogueAnchor {
  lineId: string;
  character: string;
  scriptText: string;
  srtCueIndex: number;
  srtStartMs: number;
  srtEndMs: number;
  srtText: string;
  similarity: number;
  method: 'exact' | 'anchor' | 'fuzzy_levenshtein' | 'jaccard' | 'bridge_srt';
}

export interface ScreenplaySceneAlignment {
  sceneId: string;
  sceneNumber: number;
  heading: string;
  characters: string[];
  location: string;
  actionSummary: string;
  dialogueRefs: string[];
  estimatedStartMs: number | null;
  estimatedEndMs: number | null;
  estimatedStartFormatted?: string;
  estimatedEndFormatted?: string;
  confidence: number; // 0..1
  alignmentMethod:
    | 'dp_sequential'
    | 'anchor_exact'
    | 'fuzzy_dialogue'
    | 'bridge_srt'
    | 'interpolated'
    | 'unaligned';
  timestampOrigin: 'estimated_from_screenplay_srt' | 'unaligned';
  visuallyVerified: false;
  srtCueIndices: number[];
  matchedAnchors: AlignedDialogueAnchor[];
}

export interface ScreenplayDiffEntry {
  diffId: string;
  type: ScreenplayDiffType;
  severity: 'info' | 'warning';
  sceneId?: string;
  heading?: string;
  srtRangeStartMs?: number;
  srtRangeEndMs?: number;
  scriptExcerpt?: string;
  srtExcerpt?: string;
  explanation: string;
}

export interface ScreenplayAlignmentReport {
  docId: string;
  alignedAt: string;
  scriptLanguage: string;
  srtLanguage: string;
  usedBridgeSrt: boolean;
  totalScenes: number;
  alignedScenes: number;
  alignmentPercent: number; // 0..100
  averageConfidence: number; // 0..1
  totalScriptDialogues: number;
  matchedDialogues: number;
  totalSrtCues: number;
  matchedSrtCues: number;
  deletedScenesCount: number;
  modifiedDialoguesCount: number;
  reorderedScenesCount: number;
  addedSequencesCount: number;
  warnings: string[];
  sceneAlignments: ScreenplaySceneAlignment[];
  diffs: ScreenplayDiffEntry[];
}

export interface SceneContextEntry {
  sceneId: string;
  sceneNumber: number;
  heading: string;
  location: string;
  characters: string[];
  estimatedStartMs: number | null;
  estimatedEndMs: number | null;
  timestampRangeLabel: string;
  actionOrigin: SceneActionOrigin;
  timestampOrigin: 'estimated_from_screenplay_srt' | 'srt_only' | 'unaligned';
  visuallyVerified: boolean;
  describedAction: string;
  inferredAction?: string;
  emotionalNotes: string[];
  nonDialogueBeats: string[];
  srtDialogues: Array<{
    cueIndex: number;
    startMs: number;
    endMs: number;
    text: string;
  }>;
  confidence: number;
  evidenceSources: SceneActionOrigin[];
  visualFrameIds: string[];
}

export interface CharacterIndexEntry {
  name: string;
  sceneCount: number;
  dialogueCount: number;
  firstSceneNumber: number;
  lastSceneNumber: number;
  firstEstimatedMs: number | null;
  sampleLine?: string;
}

export interface NarrativeTimelineEntry {
  order: number;
  sceneId: string;
  heading: string;
  timestampLabel: string;
  characters: string[];
  beatSummary: string;
  hasDialogue: boolean;
  origin: SceneActionOrigin;
}

export interface ScreenplaySourceQualityReport {
  generatedAt: string;
  contextMode: ScreenplayContextMode;
  contextModeLabel: string;
  narrativeContextQuality: 'high' | 'medium' | 'basic' | 'limited';
  hasScreenplay: boolean;
  hasSrt: boolean;
  hasVisualReferences: boolean;
  hasResearchMetadata: boolean;
  documentType?: ScreenplayDocumentType;
  relevanceScore?: number;
  alignmentPercent?: number;
  warnings: string[];
  recommendations: string[];
}

export interface ScreenplaySearchResult {
  searchId: string;
  movieKey: string;
  query: ScreenplayMovieQuery;
  providers: ScreenplayProviderStatus[];
  candidates: ScreenplayCandidate[];
  completedAt: string;
  fromCache: boolean;
  cancelled: boolean;
  warnings: string[];
}

export interface ScreenplayLightPackBundle {
  doc?: ScreenplayDocumentRecord | null;
  alignment?: ScreenplayAlignmentReport | null;
  sceneContext: SceneContextEntry[];
  characterIndex: CharacterIndexEntry[];
  narrativeTimeline: NarrativeTimelineEntry[];
  sourceReferences: Array<{
    providerId: ScreenplayProviderId;
    providerName: string;
    url: string;
    documentType: ScreenplayDocumentType;
    licenseNote: string;
    downloadAllowed: boolean;
    redistributionAllowed: boolean;
    relevanceScore: number;
  }>;
  qualityReport: ScreenplaySourceQualityReport;
  providersConsulted?: ScreenplayProviderStatus[];
}

export interface ScreenplaySummaryView {
  docId: string;
  title: string;
  year?: string;
  author?: string;
  language: string;
  providerId: ScreenplayProviderId;
  providerName: string;
  sourceUrl: string;
  format: ScreenplayFileFormat;
  documentType: ScreenplayDocumentType;
  documentTypeLabel: string;
  relevanceScore: number;
  downloadAllowed: boolean;
  redistributionAllowed: boolean;
  licenseNote: string;
  referenceOnly?: boolean;
  ocrUsed?: boolean;
  sceneCount: number;
  dialogueCount: number;
  characterCount: number;
  wordCount: number;
  isIncomplete: boolean;
  warnings: string[];
  importedAt: string;
}

export function getDocumentTypeLabel(type: ScreenplayDocumentType): string {
  switch (type) {
    case 'original_screenplay':
      return 'Guion cinematográfico original';
    case 'shooting_script':
      return 'Guion definitivo de rodaje';
    case 'draft_screenplay':
      return 'Guion preliminar';
    case 'scene_action_script':
      return 'Guion con escenas y acciones';
    case 'dialogue_transcript':
      return 'Transcripción de diálogos';
    case 'subtitles':
      return 'Subtítulos';
    case 'narrative_synopsis':
      return 'Sinopsis narrativa';
    default:
      return 'Documento sin clasificar';
  }
}

export function getContextModeLabel(mode: ScreenplayContextMode): string {
  switch (mode) {
    case 'A':
      return 'Modo A — Contexto completo (guion + SRT + investigación + referencias visuales)';
    case 'B':
      return 'Modo B — Contexto enriquecido (guion + SRT + investigación)';
    case 'C':
      return 'Modo C — Contexto ligero (SRT + investigación)';
    case 'D':
      return 'Modo D — Contexto limitado (únicamente SRT)';
  }
}

export function resolveScreenplayContextMode(opts: {
  hasScreenplay: boolean;
  hasSrt: boolean;
  hasResearch: boolean;
  hasVisualRefs: boolean;
}): ScreenplayContextMode {
  if (opts.hasScreenplay && opts.hasSrt && opts.hasVisualRefs) return 'A';
  if (opts.hasScreenplay && opts.hasSrt) return 'B';
  if (opts.hasSrt && opts.hasResearch) return 'C';
  return 'D';
}

export function estimateTextTokens(text: string): number {
  const clean = String(text || '');
  if (!clean) return 0;
  // Conservative average for Spanish/English + JSON/SRT (~3.7 chars per token)
  return Math.max(1, Math.ceil(clean.length / 3.7));
}
