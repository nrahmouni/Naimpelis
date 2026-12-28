import {
  defaultVoiceForLang,
  isVoiceVariantCompatible,
  type CineStudioAspectRatio,
  type CineStudioCameraMode,
  type CineStudioColorGrade,
  type CineStudioDubbingVariant,
  type CineStudioEndingMode,
  type CineStudioExportProfile,
  type CineStudioReframeMode,
  type CineStudioSceneFocus,
  type CineStudioSceneFocusKeyframe,
  type CineStudioSubtitlePreset,
  type CineStudioTransitionMode,
} from './cineStudioTypes.ts';
import { CAPTION_STUDIO_PRESETS, DEFAULT_CINESTUDIO_CONTENT_PLAN } from './cineStudioViralStudio.ts';
import type {
  CineStudioV2ClipSegment,
  CineStudioV2Framing,
  CineStudioV2NarratorSegment,
  CineStudioV2Script,
  CineStudioV2Segment,
  CineStudioV2VisualShot,
} from './cineStudioV2.ts';
import {
  computeCineStudioPartDurationBudget,
  estimateCalibratedWordsPerSecond,
  getRecommendedVoiceSpeedForProfile,
  type CineStudioPartDurationBudget,
} from './cineStudioDurationReconciler.ts';

export {
  computeCineStudioPartDurationBudget,
  estimateCalibratedWordsPerSecond,
  getRecommendedVoiceSpeedForProfile,
  type CineStudioPartDurationBudget,
};

export type CineStudioSchemaVersion = '1.0' | '2.0' | '3.0';

export type CineStudioV3ExportQualityProfile = 'light' | 'balanced' | 'high';
export type CineStudioV3RefPackProfile = 'compact' | 'balanced' | 'detailed' | 'light';
export type CineStudioV3CanonicalRefPackProfile = 'compact' | 'balanced' | 'detailed';

export function normalizeRefPackProfile(raw?: unknown): CineStudioV3CanonicalRefPackProfile {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (value === 'detailed') return 'detailed';
  if (value === 'compact' || value === 'light') return 'compact';
  return 'balanced';
}

export const CINESTUDIO_V3_REFPACK_PROFILES: Record<
  CineStudioV3CanonicalRefPackProfile,
  {
    label: string;
    defaultBudgetMb: number;
    rangeLabel: string;
    baseIntervalSec: number;
    cutThreshold: number;
    jpegQuality: number;
    gridCols: number;
    gridRows: number;
    thumbWidthPx: number;
    thumbHeightPx: number;
  }
> = {
  compact: {
    label: 'Compacto (10–20 MB)',
    defaultBudgetMb: 18,
    rangeLabel: '10–20 MB',
    baseIntervalSec: 4.5,
    cutThreshold: 0.3,
    jpegQuality: 7,
    gridCols: 5,
    gridRows: 5,
    thumbWidthPx: 320,
    thumbHeightPx: 180,
  },
  balanced: {
    label: 'Equilibrado (recomendado · 20–40 MB)',
    defaultBudgetMb: 30,
    rangeLabel: '20–40 MB',
    baseIntervalSec: 3.0,
    cutThreshold: 0.27,
    jpegQuality: 6,
    gridCols: 4,
    gridRows: 4,
    thumbWidthPx: 320,
    thumbHeightPx: 180,
  },
  detailed: {
    label: 'Detallado (40–80 MB)',
    defaultBudgetMb: 60,
    rangeLabel: '40–80 MB',
    baseIntervalSec: 2.5,
    cutThreshold: 0.24,
    jpegQuality: 5,
    gridCols: 4,
    gridRows: 4,
    thumbWidthPx: 320,
    thumbHeightPx: 180,
  },
};
export type CineStudioV3SafeZone = 'tiktok' | 'reels' | 'shorts' | 'universal';
export type CineStudioV3CaptionPosition =
  | 'lower_middle'
  | 'center'
  | 'bottom_safe'
  | 'upper_middle';
export type CineStudioV3CaptionAnimation = 'word_pop' | 'karaoke_sweep' | 'fade' | 'none';
export type CineStudioV3VerificationStatus =
  | 'frame_verified'
  | 'selective_verified'
  | 'research_inferred'
  | 'srt_inferred'
  | 'unverified';

export function isVerifiedShotStatus(status?: string): boolean {
  return status === 'frame_verified' || status === 'selective_verified';
}

export type CineStudioV3StoryBeatType =
  | 'premise'
  | 'inciting_incident'
  | 'conflict'
  | 'midpoint'
  | 'twist'
  | 'climax'
  | 'resolution';

export interface CineStudioV3SourceReference {
  videoId?: string;
  videoHash?: string;
  durationMs?: number;
  fps?: number;
  srtOffsetMs?: number;
  srtDriftRatio?: number;
  referencePackVersion?: string;
  mode?: 'lightweight_research' | 'visual_pack' | 'srt_only_limited';
}

export interface CineStudioV3StyleConfig {
  aspectRatio?: CineStudioAspectRatio;
  resolution?: '720x1280' | '1080x1920' | '1280x720' | '1920x1080' | '1080x1080';
  framing?: CineStudioV2Framing;
  colorGrade?: CineStudioColorGrade;
  safeZone?: CineStudioV3SafeZone;
}

export interface CineStudioV3CaptionsConfig {
  style?:
    | 'dynamic_karaoke'
    | 'viral_karaoke'
    | 'mrbeast_style'
    | 'cinematic_bold'
    | 'minimal_premium'
    | 'word_pop'
    | 'progressive_highlight'
    | 'bounce'
    | 'impact'
    | 'cinematic_storytelling'
    | 'clean_white'
    | 'single_word_flash'
    | 'kinetic_glow_center'
    | 'neon_pop'
    | 'bold_yellow'
    | 'cinema_minimal'
    | 'none';
  fontFamily?: string;
  fontWeight?: number;
  fontSize?: number;
  maxWordsPerBlock?: number;
  maxLines?: number;
  primaryColor?: string;
  activeColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  position?: CineStudioV3CaptionPosition;
  animation?: CineStudioV3CaptionAnimation;
  avoidFaces?: boolean;
  respectSafeZone?: boolean;
}

export interface CineStudioV3VoiceConfig {
  voiceId?: string;
  style?: string;
  speed?: number;
  fitMode?: 'adaptive' | 'strict';
  minAdaptRatio?: number;
  maxAdaptRatio?: number;
}

export interface CineStudioV3AudioConfig {
  normalizeLUFS?: number;
  truePeakDb?: number;
  lufsTolerance?: number;
  originalDuringNarration?: number;
  originalDuringClips?: number;
  narratorVolume?: number;
  duckingAttackMs?: number;
  duckingReleaseMs?: number;
  clipPlaybackRate?: number;
  sfxEnabled?: boolean;
  sfxVolume?: number;
}

export interface CineStudioV3ExportConfig {
  resolution?: '720x1280' | '1080x1920';
  exportProfile?: CineStudioExportProfile;
  endingMode?: CineStudioEndingMode;
  qualityProfile?: CineStudioV3ExportQualityProfile;
  crf?: number;
  audioBitrateKbps?: 96 | 128 | 160 | 192;
  maxPartSizeMb?: number;
  fps?: 24 | 25 | 30;
  separateParts?: boolean;
  includeCombinedVideo?: boolean;
  generateZip?: boolean;
  includeQaReportInZip?: boolean;
  showPartNumber?: boolean;
  showMovieTitle?: boolean;
  showProgressBar?: boolean;
  hideMovieTitleInSeo?: boolean;
  partBadgePosition?: 'top_minimal' | 'top_center' | 'none';
  cliffhangerMode?: 'metadata' | 'on_screen';
}

export interface CineStudioV3KeySceneRef {
  label: string;
  timestamp: string;
  whyItMatters?: string;
}

export interface CineStudioV3NarrativeThread {
  centralQuestion?: string;
  tone?: string;
  hookStyle?: 'cold_open_montage' | 'in_medias_res' | 'iconic_quote' | 'mystery_question';
  keyScenesMap?: CineStudioV3KeySceneRef[];
}

export interface CineStudioV3RetentionConfig {
  hookMaxSec?: number;
  targetNarrationRatio?: number;
  targetClipRatio?: number;
  allowFlashforward?: boolean;
  maxFlashforwardSec?: number;
}

export interface CineStudioV3QualityGateConfig {
  strictChronology?: boolean;
  requireVerifiedFrames?: boolean;
  allowUnverifiedFallback?: boolean;
  maxBlackFrameSec?: number;
  maxFreezeSec?: number;
  maxSilenceSec?: number;
}

export interface CineStudioV3Verification {
  status: CineStudioV3VerificationStatus;
  referenceIds?: string[];
  note?: string;
}

export interface CineStudioV3VisualShot {
  start: string;
  end: string;
  sceneId?: string;
  camera?: CineStudioCameraMode;
  framing?: CineStudioV2Framing;
  transition?: CineStudioTransitionMode;
  visualIntent?: string;
  focus?: CineStudioSceneFocus;
  playbackRate?: number;
  isFlashforward?: boolean;
  allowReuse?: boolean;
  verification?: CineStudioV3Verification;
}

export interface CineStudioV3NarratorSegment {
  id: string;
  type: 'narrator';
  text: string;
  emotion?:
    | 'neutral'
    | 'intrigue'
    | 'tension'
    | 'action'
    | 'dramatic'
    | 'emotional'
    | 'twist'
    | 'climax';
  emphasisWords?: string[];
  beatLabel?: string;
  calloutText?: string;
  isFlashforward?: boolean;
  allowReuse?: boolean;
  visuals: CineStudioV3VisualShot[];
}

export interface CineStudioV3ClipSegment {
  id: string;
  type: 'clip';
  start: string;
  end: string;
  sceneId?: string;
  dialogue?: string;
  reason?: string;
  beatLabel?: string;
  calloutText?: string;
  emotion?:
    | 'neutral'
    | 'intrigue'
    | 'tension'
    | 'action'
    | 'dramatic'
    | 'emotional'
    | 'twist'
    | 'climax';
  camera?: CineStudioCameraMode;
  framing?: CineStudioV2Framing;
  transition?: CineStudioTransitionMode;
  audioMode?: 'original';
  focus?: CineStudioSceneFocus;
  isFlashforward?: boolean;
  allowReuse?: boolean;
  durationExceptionReason?: string;
  verification?: CineStudioV3Verification;
}

export type CineStudioV3Segment = CineStudioV3NarratorSegment | CineStudioV3ClipSegment;

export interface CineStudioV3StoryBeat {
  beatType: CineStudioV3StoryBeatType;
  summary: string;
  segmentIds?: string[];
}

export interface CineStudioV3TikTokMeta {
  description: string;
  hashtags: string[];
  pinnedComment: string;
  revealComment?: string;
}

export interface CineStudioV3AlternateHook {
  hookTitle: string;
  text: string;
  emotion?:
    | 'neutral'
    | 'intrigue'
    | 'tension'
    | 'action'
    | 'dramatic'
    | 'emotional'
    | 'twist'
    | 'climax';
  emphasisWords?: string[];
  visuals: CineStudioV3VisualShot[];
}

export interface CineStudioV3ViralClipCut {
  start: string;
  end: string;
  sceneId?: string;
  camera?: CineStudioCameraMode;
  framing?: CineStudioV2Framing;
  transition?: CineStudioTransitionMode;
  focus?: CineStudioSceneFocus;
  playbackRate?: number;
  dialogue?: string;
  verification?: CineStudioV3Verification;
}

export interface CineStudioV3ViralClip {
  id: string;
  rank: 1 | 2 | 3 | 4 | 5;
  title: string;
  viralAngle?: string;
  hookTitle: string;
  introNarrator?: {
    text: string;
    emotion?:
      | 'neutral'
      | 'intrigue'
      | 'tension'
      | 'action'
      | 'dramatic'
      | 'emotional'
      | 'twist'
      | 'climax';
    emphasisWords?: string[];
  };
  cuts: CineStudioV3ViralClipCut[];
  dialogueSummary?: string;
  endingMode?: 'peak_cut' | 'cliffhanger_cut' | 'fade_black';
  tiktok?: CineStudioV3TikTokMeta;
}

export interface CineStudioV3Part {
  part: number;
  hookTitle: string;
  alternateHook?: CineStudioV3AlternateHook;
  threadBridge?: string;
  targetDuration?: number;
  storyBeats?: CineStudioV3StoryBeat[];
  segments: CineStudioV3Segment[];
  cliffhanger?: string;
  tiktok?: CineStudioV3TikTokMeta;
}

export interface CineStudioV3Script {
  schemaVersion: '3.0';
  movie: string;
  year?: string | number;
  language?: 'es-ES' | 'es-LAT' | 'en-US' | 'en-GB' | 'es' | 'en';
  narrativeThread?: CineStudioV3NarrativeThread;
  sourceReference?: CineStudioV3SourceReference;
  style?: CineStudioV3StyleConfig;
  captions?: CineStudioV3CaptionsConfig;
  voice?: CineStudioV3VoiceConfig;
  audio?: CineStudioV3AudioConfig;
  export?: CineStudioV3ExportConfig;
  retention?: CineStudioV3RetentionConfig;
  qualityGate?: CineStudioV3QualityGateConfig;
  parts: CineStudioV3Part[];
  viralClips?: CineStudioV3ViralClip[];
}

export type CineStudioQaSeverity = 'error' | 'warning' | 'info';

export interface CineStudioV3QaIssue {
  severity: CineStudioQaSeverity;
  part: number;
  segmentId: string;
  timestamp?: string;
  code: string;
  message: string;
  suggestedAction: string;
}

export interface CineStudioV3ReframingMetrics {
  totalShots: number;
  explicitFocusCount: number;
  geometricMotionFallbackCount: number;
  hybridFallbackCount: number;
  blurredFallbackCount: number;
  lowConfidenceCount: number;
  averageImageOccupancyRatio: number;
  cropDetectAppliedCount: number;
}

export interface CineStudioV3StoryCoverageAudit {
  semanticVerification: 'external_ai_declared_only';
  declaredBeatsCount: number;
  declaredBeatTypes: CineStudioV3StoryBeatType[];
  hasPremise: boolean;
  hasConflict: boolean;
  hasClimax: boolean;
  hasResolutionInLastPart: boolean;
  note: string;
}

export interface CineStudioV3ValidationResult {
  valid: boolean;
  schemaVersion: CineStudioSchemaVersion;
  migratedFrom?: '1.0' | '2.0';
  srtOnlyLimitedMode: boolean;
  script: CineStudioV3Script | null;
  issues: CineStudioV3QaIssue[];
  stats: {
    partsCount: number;
    totalSegments: number;
    narratorSegments: number;
    clipSegments: number;
    estimatedTotalDurationSec: number;
    estimatedNarratorDurationSec: number;
    estimatedClipDurationSec: number;
    narrationDurationRatio: number;
    clipDurationRatio: number;
    verifiedShotsCount: number;
    unverifiedShotsCount: number;
    flashforwardCount: number;
  };
  storyCoverage: CineStudioV3StoryCoverageAudit;
}

export interface CineStudioV3SceneIndexDialogue {
  index: number;
  startMs: number;
  endMs: number;
  text: string;
}

export interface CineStudioV3SceneIndexFrame {
  frameId: string;
  timestampMs: number;
  timestampLabel: string;
  sheetFile: string;
  cellIndex: number;
  role: 'cut_start' | 'shot_mid' | 'shot_end' | 'periodic' | 'refined';
}

export interface CineStudioV3SceneIndexEntry {
  sceneId: string;
  shotIndex: number;
  startMs: number;
  endMs: number;
  durationMs: number;
  cutDetected: boolean;
  cutScore?: number;
  referenceFrames: CineStudioV3SceneIndexFrame[];
  dialogues: CineStudioV3SceneIndexDialogue[];
  hasDialogue: boolean;
  insufficientReferences: boolean;
  syncDiscrepancyNote?: string;
}

export interface CineStudioV3FrameIndexEntry {
  frameId: string;
  sheetFile: string;
  cellIndex: number;
  row: number;
  col: number;
  x: number;
  y: number;
  width: number;
  height: number;
  timestampMs: number;
  timestampLabel: string;
  sceneId: string;
  role: CineStudioV3SceneIndexFrame['role'];
  isBlack: boolean;
  isDuplicate: boolean;
  isCreditCandidate: boolean;
  lumaMean: number;
  byteSize: number;
}

export interface CineStudioV3CoverageGap {
  startMs: number;
  endMs: number;
  gapSec: number;
  reason: string;
}

export interface CineStudioV3CoverageReport {
  packVersion: '3.0';
  videoId: string;
  videoDurationMs: number;
  rangeStartMs: number;
  rangeEndMs: number;
  sampledFramesCount: number;
  targetIntervalSec: number;
  effectiveAvgGapSec: number;
  maxGapSec: number;
  coveragePct: number;
  gapsOver5s: CineStudioV3CoverageGap[];
  blackFramesCount: number;
  duplicateFramesCount: number;
  creditCandidateCount: number;
  creditCandidateRanges: Array<{ startMs: number; endMs: number; frames: number }>;
  srtOriginalSha256: string;
  srtCuesCount: number;
  srtLastEndMs: number;
  durationMismatchSevere: boolean;
  warnings: string[];
}

export interface CineStudioV3RefPackVolume {
  volumeNumber: number;
  totalVolumes: number;
  fileName: string;
  startMs: number;
  endMs: number;
  sheetFiles: string[];
  sheets?: string[];
  sizeBytes: number;
}

export interface CineStudioV3RefPackManifest {
  packVersion: '3.0';
  generatedAt: string;
  videoId: string;
  videoHash: string;
  movieTitle: string;
  movieYear?: string;
  language: string;
  durationMs: number;
  width: number;
  height: number;
  fps: number;
  timebase: string;
  srtOffsetMs: number;
  srtDriftRatio: number;
  srtOriginalSha256?: string;
  profile: CineStudioV3RefPackProfile;
  sampling: {
    baseIntervalSec: number;
    cutThreshold: number;
    thumbWidthPx: number;
    thumbHeightPx?: number;
    jpegQuality: number;
    gridCols: number;
    gridRows: number;
    rangeStartMs: number;
    rangeEndMs: number;
    refinedRangeStartMs?: number;
    refinedRangeEndMs?: number;
    refineStepSec?: number;
    extractionMode?:
      | 'sequential_batch'
      | 'seek_fallback'
      | 'local_range_recovery'
      | 'sequential_single_pass'
      | 'sequential_chunked'
      | 'cache_hit';
    detailedExtractionMode?: string;
  };
  budgetMb: number;
  /** Exact compressed ZIP sum (written in external sidecar manifest.json, omitted inside ZIP to avoid self-reference). */
  totalSizeBytes: number;
  uncompressedContentBytes?: number;
  sheetBytesTotal?: number;
  zipSizeNote?: string;
  splitVolumes: CineStudioV3RefPackVolume[];
  canonicalSceneIndexFile: 'scene_index.json';
  sceneIndexAliasFile?: 'scenes.json';
  frameIndexFile?: 'frame_index.json';
  coverageReportFile?: 'coverage_report.json';
  files: string[];
  counts: {
    scenes: number;
    frames: number;
    sheets: number;
    dialogueLines: number;
    silentScenes: number;
    insufficientReferenceScenes: number;
    subtitleCues?: number;
    blackFrames?: number;
    duplicateFrames?: number;
    creditCandidates?: number;
  };
  coveragePct?: number;
  maxGapSec?: number;
  notices: string[];
}

export const DEFAULT_CINESTUDIO_V3_CAPTIONS: Required<CineStudioV3CaptionsConfig> = {
  style: 'dynamic_karaoke',
  fontFamily: 'Montserrat',
  fontWeight: 900,
  fontSize: 48,
  maxWordsPerBlock: 2,
  maxLines: 2,
  primaryColor: '#FFFFFF',
  activeColor: '#FFD600',
  strokeColor: '#000000',
  strokeWidth: 4,
  position: 'lower_middle',
  animation: 'word_pop',
  avoidFaces: true,
  respectSafeZone: true,
};

export function getDefaultCineStudioV3Captions(
  style?: CineStudioV3CaptionsConfig['style']
): Required<CineStudioV3CaptionsConfig> {
  if (style !== 'viral_karaoke') return { ...DEFAULT_CINESTUDIO_V3_CAPTIONS };
  const karaoke = CAPTION_STUDIO_PRESETS.find((preset) => preset.id === 'viral_karaoke')!;
  return {
    ...DEFAULT_CINESTUDIO_V3_CAPTIONS,
    fontSize: karaoke.fontSizePx,
    strokeWidth: karaoke.strokeWidth,
  };
}

export const CINESTUDIO_V3_EXPORT_PROFILES: Record<
  CineStudioV3ExportQualityProfile,
  {
    label: string;
    crf720: number;
    crf1080: number;
    maxRateKbps720: number;
    maxRateKbps1080: number;
    audioBitrateKbps: 128 | 160 | 192;
    estimatedMbPerMin720: number;
    estimatedMbPerMin1080: number;
  }
> = {
  light: {
    label: 'Ligero (720×1280 · 15–22 MB/min)',
    crf720: 23,
    crf1080: 21,
    maxRateKbps720: 2400,
    maxRateKbps1080: 4500,
    audioBitrateKbps: 128,
    estimatedMbPerMin720: 18,
    estimatedMbPerMin1080: 33,
  },
  balanced: {
    label: 'Equilibrado Pro (720×1280 · 22–30 MB/min · Recomendado)',
    crf720: 21,
    crf1080: 19,
    maxRateKbps720: 3200,
    maxRateKbps1080: 6000,
    audioBitrateKbps: 160,
    estimatedMbPerMin720: 24,
    estimatedMbPerMin1080: 45,
  },
  high: {
    label: 'Cine Máxima Calidad (mayor peso)',
    crf720: 18,
    crf1080: 17,
    maxRateKbps720: 4800,
    maxRateKbps1080: 8500,
    audioBitrateKbps: 192,
    estimatedMbPerMin720: 36,
    estimatedMbPerMin1080: 64,
  },
};

const VALID_CAMERAS = new Set<string>([
  'static',
  'slow_zoom',
  'slow_zoom_in',
  'slow_zoom_out',
  'pan_center',
  'pan_left',
  'pan_right',
  'smart_follow',
  'detail_focus',
  'auto',
]);

const VALID_FRAMINGS = new Set<string>([
  'smart_crop',
  'full_vertical',
  'cinematic_hybrid',
  'blurred_background',
  'original_cinema',
]);

const VALID_TRANSITIONS = new Set<string>(['cut', 'fast_dissolve', 'zoom_cut', 'fade_black']);
const VALID_EMOTIONS = new Set<string>([
  'neutral',
  'intrigue',
  'tension',
  'action',
  'dramatic',
  'emotional',
  'twist',
  'climax',
]);
const VALID_STORY_BEATS = new Set<string>([
  'premise',
  'inciting_incident',
  'conflict',
  'midpoint',
  'twist',
  'climax',
  'resolution',
]);
const VALID_VERIFICATION_STATUS = new Set<string>([
  'frame_verified',
  'selective_verified',
  'research_inferred',
  'srt_inferred',
  'unverified',
]);
const VALID_FOCUS_TYPES = new Set<string>([
  'face',
  'person',
  'two_subjects',
  'object',
  'action',
  'wide',
  'auto',
]);
const VALID_FOCUS_POSITIONS = new Set<string>([
  'auto',
  'left',
  'center',
  'right',
  'upper_center',
  'lower_center',
  'custom',
]);
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const TIMESTAMP_RE = /^\d{2}:\d{2}:\d{2}(?:[.,]\d{1,3})?$/;
const HASHTAG_RE = /^#[^\s#]{2,40}$/;

const ROOT_ALLOWED_KEYS = new Set<string>([
  'schemaVersion',
  'movie',
  'year',
  'language',
  'narrativeThread',
  'sourceReference',
  'style',
  'captions',
  'voice',
  'audio',
  'export',
  'retention',
  'qualityGate',
  'parts',
  'viralClips',
]);

const PART_ALLOWED_KEYS = new Set<string>([
  'part',
  'hookTitle',
  'alternateHook',
  'threadBridge',
  'targetDuration',
  'storyBeats',
  'segments',
  'cliffhanger',
  'tiktok',
]);

const UNVERIFIED_PART_POSTED_RE =
  /\b(parte\s*\d+\s*(ya\s*(está|esta)\s*(publicada|subida|disponible)|en\s*mi\s*perfil)|part\s*\d+\s*(is\s*)?(already\s*)?(out|posted|live|on\s*my\s*profile))\b/i;

export function parseV3TimestampToSec(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return raw;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(',', '.');
  const m = trimmed.match(/^(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/);
  if (!m) return null;
  const hh = Number.parseInt(m[1], 10);
  const mm = Number.parseInt(m[2], 10);
  const ss = Number.parseInt(m[3], 10);
  const ms = m[4] ? Number.parseInt(m[4].padEnd(3, '0'), 10) : 0;
  if (mm >= 60 || ss >= 60) return null;
  return hh * 3600 + mm * 60 + ss + ms / 1000;
}

export function formatMsToTimestamp(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safe / 1000);
  const remMs = safe % 1000;
  const hh = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(remMs).padStart(3, '0')}`;
}

export function formatSecToTimestamp(sec: number): string {
  return formatMsToTimestamp(Math.max(0, sec) * 1000);
}

export function mapV3CaptionStyleToPreset(
  style: CineStudioV3CaptionsConfig['style'] | string | undefined
): CineStudioSubtitlePreset {
  switch (style) {
    case 'dynamic_karaoke':
    case 'viral_karaoke':
      return 'viral_karaoke';
    case 'mrbeast_style':
      return 'mrbeast_style';
    case 'minimal_premium':
      return 'minimal_premium';
    case 'word_pop':
      return 'word_pop';
    case 'progressive_highlight':
      return 'progressive_highlight';
    case 'bounce':
      return 'bounce';
    case 'impact':
      return 'impact';
    case 'cinematic_storytelling':
      return 'cinematic_storytelling';
    case 'clean_white':
      return 'clean_white';
    case 'single_word_flash':
      return 'single_word_flash';
    case 'cinematic_bold':
      return 'cinematic_bold';
    case 'kinetic_glow_center':
      return 'kinetic_glow_center';
    case 'neon_pop':
      return 'neon_pop';
    case 'bold_yellow':
      return 'bold_yellow';
    case 'cinema_minimal':
      return 'cinema_minimal';
    case 'none':
      return 'none';
    default:
      return 'viral_karaoke';
  }
}

export function mapV3FramingToReframeMode(
  framing: CineStudioV2Framing | undefined
): CineStudioReframeMode {
  switch (framing) {
    case 'smart_crop':
      return 'letterbox_blur';
    case 'full_vertical':
      return 'full_vertical';
    case 'cinematic_hybrid':
      return 'cinematic_hybrid';
    case 'blurred_background':
      return 'letterbox_blur';
    case 'original_cinema':
      return 'letterbox_black';
    default:
      return 'letterbox_blur';
  }
}

export function resolveFocusCenterX(focus: CineStudioSceneFocus | undefined): {
  x: number;
  y: number;
  explicit: boolean;
} {
  if (!focus) return { x: 0.5, y: 0.5, explicit: false };
  if (typeof focus.x === 'number' && Number.isFinite(focus.x)) {
    const x = Math.max(0, Math.min(1, focus.x));
    const y =
      typeof focus.y === 'number' && Number.isFinite(focus.y)
        ? Math.max(0, Math.min(1, focus.y))
        : 0.5;
    return { x, y, explicit: true };
  }
  if (Array.isArray(focus.keyframes) && focus.keyframes.length > 0) {
    const first = focus.keyframes[0];
    if (first && typeof first.x === 'number' && Number.isFinite(first.x)) {
      return {
        x: Math.max(0, Math.min(1, first.x)),
        y: typeof first.y === 'number' && Number.isFinite(first.y) ? Math.max(0, Math.min(1, first.y)) : 0.5,
        explicit: true,
      };
    }
  }
  switch (focus.position) {
    case 'left':
      return { x: 0.25, y: 0.45, explicit: true };
    case 'right':
      return { x: 0.75, y: 0.45, explicit: true };
    case 'center':
      return { x: 0.5, y: 0.5, explicit: true };
    case 'upper_center':
      return { x: 0.5, y: 0.32, explicit: true };
    case 'lower_center':
      return { x: 0.5, y: 0.68, explicit: true };
    default:
      return { x: 0.5, y: 0.5, explicit: false };
  }
}

export function detectCineStudioJsonSchemaVersion(raw: unknown): CineStudioSchemaVersion {
  if (!raw || typeof raw !== 'object') return '1.0';
  const obj = raw as Record<string, unknown>;
  const ver = typeof obj.schemaVersion === 'string' ? obj.schemaVersion.trim() : '';
  if (ver === '3.0' || ver === '3') return '3.0';
  if (ver === '2.0' || ver === '2') return '2.0';
  if (
    obj.captions !== undefined ||
    obj.sourceReference !== undefined ||
    obj.qualityGate !== undefined ||
    obj.retention !== undefined
  ) {
    return '3.0';
  }
  const parts = Array.isArray(obj.parts) ? obj.parts : [];
  for (const part of parts) {
    if (!part || typeof part !== 'object') continue;
    const pObj = part as Record<string, unknown>;
    if (Array.isArray(pObj.storyBeats)) return '3.0';
    const segs = Array.isArray(pObj.segments) ? pObj.segments : [];
    for (const seg of segs) {
      if (!seg || typeof seg !== 'object') continue;
      const sObj = seg as Record<string, unknown>;
      if (sObj.verification !== undefined || sObj.focus !== undefined) return '3.0';
      if (Array.isArray(sObj.visuals)) {
        for (const v of sObj.visuals) {
          if (v && typeof v === 'object') {
            const vObj = v as Record<string, unknown>;
            if (vObj.verification !== undefined || vObj.focus !== undefined || vObj.sceneId !== undefined) {
              return '3.0';
            }
          }
        }
        return '2.0';
      }
    }
  }
  return '1.0';
}

function normalizeCameraV3(cam: unknown): CineStudioCameraMode {
  if (typeof cam !== 'string') return 'static';
  if (cam === 'slow_zoom') return 'slow_zoom_in';
  if (VALID_CAMERAS.has(cam)) return cam as CineStudioCameraMode;
  return 'static';
}

function normalizeFramingV3(framing: unknown, fallback: CineStudioV2Framing = 'blurred_background'): CineStudioV2Framing {
  if (typeof framing === 'string' && VALID_FRAMINGS.has(framing)) {
    return framing as CineStudioV2Framing;
  }
  return fallback;
}

function normalizeTransitionV3(tr: unknown): CineStudioTransitionMode {
  if (typeof tr === 'string' && VALID_TRANSITIONS.has(tr)) {
    return tr as CineStudioTransitionMode;
  }
  return 'cut';
}

function normalizeEmotionV3(em: unknown): CineStudioV3NarratorSegment['emotion'] {
  const s = String(em || '').trim().toLowerCase();
  if (s === 'sadness') return 'emotional';
  if (s === 'surprise') return 'twist';
  if (s === 'urgency') return 'tension';
  if (
    s === 'neutral' ||
    s === 'intrigue' ||
    s === 'tension' ||
    s === 'action' ||
    s === 'dramatic' ||
    s === 'emotional' ||
    s === 'twist' ||
    s === 'climax'
  ) {
    return s;
  }
  return 'neutral';
}

function normalizeV2VisualToV3(
  v: CineStudioV2VisualShot,
  defaultFraming: CineStudioV2Framing
): CineStudioV3VisualShot {
  const startSec = parseV3TimestampToSec(v.start) ?? 0;
  const endSec = parseV3TimestampToSec(v.end) ?? startSec + 3;
  return {
    start: formatSecToTimestamp(startSec),
    end: formatSecToTimestamp(Math.max(startSec + 0.5, endSec)),
    camera: normalizeCameraV3(v.camera),
    framing: normalizeFramingV3(v.framing, defaultFraming),
    transition: normalizeTransitionV3(v.transition),
    ...(v.visualIntent ? { visualIntent: String(v.visualIntent).slice(0, 200) } : {}),
    playbackRate: 1.0,
    verification: {
      status: 'unverified',
      referenceIds: [],
      note: 'Migrated deterministically from CineStudio JSON V2 (no visual frame IDs in V2)',
    },
  };
}

/**
 * Explicit deterministic adapter: converts a CineStudio V2 script into a valid V3 script
 * without silently mutating legacy semantics or pretending unverified shots are verified.
 */
export function migrateV2ToV3(v2: CineStudioV2Script): CineStudioV3Script {
  const defaultFraming = normalizeFramingV3(v2.style?.framing, 'blurred_background');
  const v2CaptionStyle = v2.style?.captions;
  const mappedCaptionStyle: CineStudioV3CaptionsConfig['style'] =
    v2CaptionStyle === 'single_word_flash' ||
    v2CaptionStyle === 'cinematic_bold' ||
    v2CaptionStyle === 'kinetic_glow_center' ||
    v2CaptionStyle === 'viral_karaoke' ||
    v2CaptionStyle === 'dynamic_karaoke' ||
    v2CaptionStyle === 'neon_pop' ||
    v2CaptionStyle === 'bold_yellow' ||
    v2CaptionStyle === 'cinema_minimal' ||
    v2CaptionStyle === 'none'
      ? v2CaptionStyle
      : 'dynamic_karaoke';

  const langRaw = String(v2.language || 'es-ES');
  const language: CineStudioV3Script['language'] =
    langRaw === 'es-ES' ||
    langRaw === 'es-LAT' ||
    langRaw === 'en-US' ||
    langRaw === 'en-GB' ||
    langRaw === 'es' ||
    langRaw === 'en'
      ? langRaw
      : 'es-ES';

  // Preserve V2 resolution hint in JSON, while noting effective UI resolution takes precedence at render.
  const v2Res = v2.style?.resolution;
  const resolvedRes: CineStudioV3StyleConfig['resolution'] =
    v2Res === '720x1280' || v2Res === '1080x1920' ? v2Res : '720x1280';

  const parts: CineStudioV3Part[] = (Array.isArray(v2.parts) ? v2.parts : []).map((part, pIdx) => {
    const partNum = typeof part.part === 'number' && part.part >= 1 ? Math.round(part.part) : pIdx + 1;
    const segments: CineStudioV3Segment[] = (Array.isArray(part.segments) ? part.segments : []).map(
      (seg: CineStudioV2Segment, sIdx: number): CineStudioV3Segment => {
        const segId =
          typeof seg.id === 'string' && seg.id.trim()
            ? seg.id.trim().slice(0, 64)
            : `p${partNum}_s${sIdx + 1}`;
        if (seg.type === 'clip') {
          const clipSeg = seg as CineStudioV2ClipSegment;
          const sSec = parseV3TimestampToSec(clipSeg.start) ?? 0;
          const eSec = parseV3TimestampToSec(clipSeg.end) ?? sSec + 4;
          return {
            id: segId,
            type: 'clip',
            start: formatSecToTimestamp(sSec),
            end: formatSecToTimestamp(Math.max(sSec + 0.5, eSec)),
            dialogue: String(clipSeg.dialogue || '').trim().slice(0, 360),
            ...(clipSeg.reason ? { reason: String(clipSeg.reason).trim().slice(0, 200) } : {}),
            camera: normalizeCameraV3(clipSeg.camera),
            framing: normalizeFramingV3(clipSeg.framing, defaultFraming),
            transition: normalizeTransitionV3(clipSeg.transition),
            audioMode: 'original',
            verification: {
              status: 'unverified',
              referenceIds: [],
              note: 'Migrated deterministically from V2',
            },
          };
        }
        const narSeg = seg as CineStudioV2NarratorSegment;
        const visuals: CineStudioV3VisualShot[] =
          Array.isArray(narSeg.visuals) && narSeg.visuals.length > 0
            ? narSeg.visuals.slice(0, 5).map((v) => normalizeV2VisualToV3(v, defaultFraming))
            : [
                {
                  start: formatSecToTimestamp(parseV3TimestampToSec(narSeg.start) ?? 0),
                  end: formatSecToTimestamp(
                    Math.max(
                      (parseV3TimestampToSec(narSeg.start) ?? 0) + 0.5,
                      parseV3TimestampToSec(narSeg.end) ?? (parseV3TimestampToSec(narSeg.start) ?? 0) + 4
                    )
                  ),
                  camera: normalizeCameraV3(narSeg.camera),
                  framing: normalizeFramingV3(narSeg.framing, defaultFraming),
                  transition: normalizeTransitionV3(narSeg.transition),
                  playbackRate: 1.0,
                  verification: {
                    status: 'unverified',
                    referenceIds: [],
                    note: 'Migrated deterministically from V2',
                  },
                },
              ];
        return {
          id: segId,
          type: 'narrator',
          text: String(narSeg.text || '').trim().slice(0, 420),
          emotion: normalizeEmotionV3(narSeg.emotion),
          ...(Array.isArray(narSeg.emphasisWords) && narSeg.emphasisWords.length > 0
            ? {
                emphasisWords: narSeg.emphasisWords
                  .map((w) => String(w || '').trim())
                  .filter(Boolean)
                  .slice(0, 8),
              }
            : {}),
          visuals,
        };
      }
    );

    const tiktokObj = part.tiktok;
    const tiktok: CineStudioV3TikTokMeta | undefined = tiktokObj
      ? {
          description: String(tiktokObj.description || part.hookTitle || '').trim().slice(0, 280),
          hashtags: (Array.isArray(tiktokObj.hashtags) ? tiktokObj.hashtags : [])
            .map((h) => {
              const cleaned = String(h || '').trim().replace(/\s+/g, '');
              return cleaned.startsWith('#') ? cleaned : cleaned ? `#${cleaned}` : '';
            })
            .filter((h) => HASHTAG_RE.test(h))
            .slice(0, 8),
          pinnedComment: String(tiktokObj.pinnedComment || '').trim().slice(0, 220),
        }
      : undefined;

    return {
      part: partNum,
      hookTitle: String(part.hookTitle || `Parte ${partNum}`).trim().slice(0, 140),
      targetDuration:
        typeof part.targetDuration === 'number' && Number.isFinite(part.targetDuration)
          ? Math.max(15, Math.min(180, part.targetDuration))
          : 75,
      segments,
      ...(typeof part.cliffhanger === 'string' ? { cliffhanger: part.cliffhanger.trim().slice(0, 240) } : {}),
      ...(tiktok && tiktok.description && tiktok.hashtags.length >= 1 && tiktok.pinnedComment
        ? { tiktok }
        : {}),
    };
  });

  return {
    schemaVersion: '3.0',
    movie: String(v2.movie || 'Película').trim().slice(0, 180),
    ...(v2.year !== undefined ? { year: v2.year } : {}),
    language,
    sourceReference: {
      mode: 'srt_only_limited',
      srtOffsetMs: 0,
    },
    style: {
      aspectRatio:
        v2.style?.aspectRatio === '16:9' || v2.style?.aspectRatio === '1:1' ? v2.style.aspectRatio : '9:16',
      resolution: resolvedRes,
      framing: defaultFraming,
      colorGrade: v2.style?.colorGrade || 'topaz_4k_crisp',
      safeZone:
        v2.style?.safeZone === 'reels' || v2.style?.safeZone === 'shorts'
          ? v2.style.safeZone
          : 'tiktok',
    },
    captions: {
      ...DEFAULT_CINESTUDIO_V3_CAPTIONS,
      style: mappedCaptionStyle,
    },
    voice: {
      voiceId: v2.voice?.voiceId || 'es-ES-AlvaroNeural',
      style: v2.voice?.style || 'storytelling',
      speed:
        typeof v2.voice?.speed === 'number' && Number.isFinite(v2.voice.speed)
          ? Math.max(0.75, Math.min(1.35, v2.voice.speed))
          : 1.06,
      fitMode: v2.voice?.fitMode === 'strict' ? 'strict' : 'adaptive',
      minAdaptRatio: 0.95,
      maxAdaptRatio: 1.12,
    },
    audio: {
      normalizeLUFS:
        typeof v2.audio?.normalizeLUFS === 'number' ? v2.audio.normalizeLUFS : -14,
      truePeakDb: -1.0,
      lufsTolerance: 1.0,
      originalDuringNarration:
        typeof v2.audio?.originalDuringNarration === 'number'
          ? v2.audio.originalDuringNarration
          : 0.06,
      originalDuringClips:
        typeof v2.audio?.originalDuringClips === 'number' ? v2.audio.originalDuringClips : 1.0,
      narratorVolume:
        typeof v2.audio?.narratorVolume === 'number' ? v2.audio.narratorVolume : 1.0,
      duckingAttackMs: 25,
      duckingReleaseMs: 280,
    },
    export: {
      resolution: resolvedRes === '1080x1920' ? '1080x1920' : '720x1280',
      qualityProfile: 'balanced',
      crf: 21,
      audioBitrateKbps: 160,
      fps: 30,
      separateParts: v2.export?.separateParts !== false,
      includeCombinedVideo: Boolean(v2.export?.includeCombinedVideo),
      generateZip: v2.export?.generateZip !== false,
      includeQaReportInZip: true,
      showPartNumber: v2.export?.showPartNumber !== false,
      showMovieTitle: Boolean(v2.export?.showMovieTitle),
      partBadgePosition: v2.export?.showPartNumber === false ? 'none' : 'top_minimal',
      cliffhangerMode: v2.export?.cliffhangerMode === 'on_screen' ? 'on_screen' : 'metadata',
    },
    retention: {
      hookMaxSec: 3.0,
      targetNarrationRatio: 0.70,
      targetClipRatio: 0.30,
      allowFlashforward: true,
      maxFlashforwardSec: 3.0,
    },
    qualityGate: {
      strictChronology: true,
      requireVerifiedFrames: false,
      allowUnverifiedFallback: true,
      maxBlackFrameSec: 0.8,
      maxFreezeSec: 1.5,
      maxSilenceSec: 1.8,
    },
    parts,
  };
}

export function migrateV1ToV3(rawV1: Record<string, unknown>): CineStudioV3Script {
  const rawParts = Array.isArray(rawV1.parts) ? rawV1.parts : [];
  const styleObj = (rawV1.style && typeof rawV1.style === 'object' ? rawV1.style : {}) as Record<
    string,
    unknown
  >;
  const aspectLayout = typeof styleObj.aspectLayout === 'string' ? styleObj.aspectLayout : '';
  const framing: CineStudioV2Framing =
    aspectLayout === '9:16_centered_black_bars'
      ? 'original_cinema'
      : aspectLayout === '9:16_full_vertical'
        ? 'full_vertical'
        : 'smart_crop';
  const capStyle =
    typeof styleObj.captionStyle === 'string' ? styleObj.captionStyle : 'single_word_flash';

  const v2Shim: CineStudioV2Script = {
    schemaVersion: '2.0',
    movie: typeof rawV1.movie === 'string' ? rawV1.movie : 'Película',
    year:
      typeof rawV1.year === 'string' || typeof rawV1.year === 'number' ? rawV1.year : undefined,
    language: typeof rawV1.language === 'string' ? rawV1.language : 'es-ES',
    style: {
      aspectRatio: '9:16',
      resolution: '720x1280',
      framing,
      captions: capStyle as CineStudioV2Script['style'] extends infer S
        ? S extends { captions?: infer C }
          ? C
          : never
        : never,
    },
    parts: rawParts.map((p, idx) => {
      const pObj = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
      const rawSegs = Array.isArray(pObj.segments) ? pObj.segments : [];
      const segments: CineStudioV2Segment[] = rawSegs.map((s, sIdx) => {
        const sObj = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
        const id =
          typeof sObj.id === 'string' && sObj.id.trim()
            ? sObj.id.trim()
            : `p${idx + 1}_s${sIdx + 1}`;
        if (sObj.type === 'clip') {
          return {
            id,
            type: 'clip',
            start: String(sObj.start || '00:00:00'),
            end: String(sObj.end || '00:00:04'),
            dialogue: String(sObj.dialogue || sObj.text || ''),
            reason: typeof sObj.reason === 'string' ? sObj.reason : undefined,
            camera: normalizeCameraV3(sObj.camera),
            framing,
          };
        }
        return {
          id,
          type: 'narrator',
          text: String(sObj.text || ''),
          visuals: [
            {
              start: String(sObj.start || '00:00:00'),
              end: String(sObj.end || '00:00:04'),
              camera: normalizeCameraV3(sObj.camera),
              framing,
              transition: 'cut',
            },
          ],
        };
      });
      return {
        part: typeof pObj.part === 'number' ? pObj.part : idx + 1,
        hookTitle: typeof pObj.hookTitle === 'string' ? pObj.hookTitle : `Parte ${idx + 1}`,
        segments,
        cliffhanger: typeof pObj.cliffhanger === 'string' ? pObj.cliffhanger : undefined,
      };
    }),
  };

  return migrateV2ToV3(v2Shim);
}

export interface ValidateCineStudioV3Context {
  sourceDurationSec?: number;
  validFrameIds?: ReadonlySet<string>;
  validSceneIds?: ReadonlySet<string>;
  hasVisualReferencePack?: boolean;
  expectedVideoHash?: string;
  strictUnknownProperties?: boolean;
  expectedDubbingVariant?: CineStudioDubbingVariant;
  expectedFraming?: CineStudioV2Framing;
}

function validateFocusBlock(
  focus: unknown,
  partNum: number,
  segId: string,
  timestamp: string,
  issues: CineStudioV3QaIssue[]
): CineStudioSceneFocus | undefined {
  if (focus === undefined || focus === null) return undefined;
  if (typeof focus !== 'object' || Array.isArray(focus)) {
    issues.push({
      severity: 'error',
      part: partNum,
      segmentId: segId,
      timestamp,
      code: 'INVALID_FOCUS_OBJECT',
      message: 'El campo "focus" debe ser un objeto válido.',
      suggestedAction: 'Define focus con type, position y coordenadas opcionales x/y (0..1).',
    });
    return undefined;
  }
  const f = focus as Record<string, unknown>;
  const out: CineStudioSceneFocus = {};
  if (f.type !== undefined) {
    if (typeof f.type === 'string' && VALID_FOCUS_TYPES.has(f.type)) {
      out.type = f.type as CineStudioSceneFocus['type'];
    } else {
      issues.push({
        severity: 'error',
        part: partNum,
        segmentId: segId,
        timestamp,
        code: 'INVALID_FOCUS_TYPE',
        message: `Valor de focus.type no soportado: "${String(f.type)}".`,
        suggestedAction: 'Usa face, person, two_subjects, object, action, wide o auto.',
      });
    }
  }
  if (typeof f.target === 'string' && f.target.trim()) {
    out.target = f.target.trim().slice(0, 120);
  }
  if (f.position !== undefined) {
    if (typeof f.position === 'string' && VALID_FOCUS_POSITIONS.has(f.position)) {
      out.position = f.position as CineStudioSceneFocus['position'];
    } else {
      issues.push({
        severity: 'error',
        part: partNum,
        segmentId: segId,
        timestamp,
        code: 'INVALID_FOCUS_POSITION',
        message: `Valor de focus.position inválido: "${String(f.position)}".`,
        suggestedAction: 'Usa auto, left, center, right, upper_center, lower_center o custom.',
      });
    }
  }
  const checkNorm = (key: 'x' | 'y' | 'width' | 'height', min: number): void => {
    const val = f[key];
    if (val === undefined) return;
    if (typeof val !== 'number' || !Number.isFinite(val) || val < min || val > 1) {
      issues.push({
        severity: 'error',
        part: partNum,
        segmentId: segId,
        timestamp,
        code: 'INVALID_FOCUS_COORDINATE',
        message: `focus.${key} fuera de rango [${min}, 1]: ${String(val)}.`,
        suggestedAction: `Ajusta focus.${key} a un número normalizado entre ${min} y 1.`,
      });
    } else {
      out[key] = val;
    }
  };
  checkNorm('x', 0);
  checkNorm('y', 0);
  checkNorm('width', 0.05);
  checkNorm('height', 0.05);

  if (Array.isArray(f.keyframes)) {
    const validKfs: CineStudioSceneFocusKeyframe[] = [];
    for (const kf of f.keyframes.slice(0, 12)) {
      if (!kf || typeof kf !== 'object') continue;
      const kObj = kf as Record<string, unknown>;
      const tOff = typeof kObj.timeOffsetSec === 'number' && Number.isFinite(kObj.timeOffsetSec) ? kObj.timeOffsetSec : -1;
      const kx = typeof kObj.x === 'number' && Number.isFinite(kObj.x) ? kObj.x : -1;
      const ky = typeof kObj.y === 'number' && Number.isFinite(kObj.y) ? kObj.y : 0.5;
      const kz = typeof kObj.zoom === 'number' && Number.isFinite(kObj.zoom) ? kObj.zoom : 1.0;
      if (tOff < 0 || kx < 0 || kx > 1 || ky < 0 || ky > 1 || kz < 1 || kz > 1.6) {
        issues.push({
          severity: 'error',
          part: partNum,
          segmentId: segId,
          timestamp,
          code: 'INVALID_FOCUS_KEYFRAME',
          message: 'Keyframe de focus fuera de rango (timeOffsetSec>=0, x/y en 0..1, zoom en 1.0..1.6).',
          suggestedAction: 'Corrige los valores normalizados del keyframe.',
        });
      } else {
        validKfs.push({ timeOffsetSec: tOff, x: kx, y: ky, zoom: kz });
      }
    }
    validKfs.sort((a, b) => a.timeOffsetSec - b.timeOffsetSec);
    if (validKfs.length > 0) out.keyframes = validKfs;
  }

  // Honest warning: a textual target without normalized coordinates cannot be semantically located locally
  const hasExplicitCoord =
    typeof out.x === 'number' ||
    (Array.isArray(out.keyframes) && out.keyframes.length > 0) ||
    (out.position !== undefined && out.position !== 'auto');
  if (out.target && !hasExplicitCoord) {
    issues.push({
      severity: 'warning',
      part: partNum,
      segmentId: segId,
      timestamp,
      code: 'FOCUS_TARGET_WITHOUT_COORDINATES',
      message: `Objetivo textual "${out.target}" sin coordenadas normalizadas (x/y) ni posición explícita.`,
      suggestedAction:
        'CineStudio no usa IA semántica local; se aplicará seguimiento geométrico/híbrido de respaldo. Añade focus.x/y si deseas encuadre exacto.',
    });
  }

  return out;
}

function validateVerificationBlock(
  verRaw: unknown,
  sceneId: string | undefined,
  partNum: number,
  segId: string,
  timestamp: string,
  ctx: ValidateCineStudioV3Context,
  requireVerifiedFrames: boolean,
  sourceMode: CineStudioV3SourceReference['mode'] | undefined,
  issues: CineStudioV3QaIssue[]
): CineStudioV3Verification {
  const hasValidFrameSet = Boolean(ctx.validFrameIds && ctx.validFrameIds.size > 0);
  const hasValidSceneSet = Boolean(ctx.validSceneIds && ctx.validSceneIds.size > 0);
  const noVisualPackDeclared =
    sourceMode === 'lightweight_research' ||
    sourceMode === 'srt_only_limited' ||
    ctx.hasVisualReferencePack === false;

  if (sceneId && hasValidSceneSet && !ctx.validSceneIds!.has(sceneId)) {
    issues.push({
      severity: 'error',
      part: partNum,
      segmentId: segId,
      timestamp,
      code: 'UNKNOWN_SCENE_ID',
      message: `sceneId "${sceneId}" no existe en scene_index.json del paquete de referencia.`,
      suggestedAction: 'Usa un sceneId exacto de scene_index.json o elimina el ID inventado.',
    });
  }

  if (!verRaw || typeof verRaw !== 'object' || Array.isArray(verRaw)) {
    if (requireVerifiedFrames) {
      issues.push({
        severity: 'error',
        part: partNum,
        segmentId: segId,
        timestamp,
        code: 'MISSING_VERIFICATION_BLOCK',
        message: 'Falta verification.status y qualityGate.requireVerifiedFrames está activo.',
        suggestedAction: 'Añade verification: { status: "frame_verified", referenceIds: [...] } o usa previsualización selectiva.',
      });
    }
    return { status: 'unverified', referenceIds: [] };
  }

  const v = verRaw as Record<string, unknown>;
  const rawStatus = typeof v.status === 'string' ? v.status : 'unverified';
  if (!VALID_VERIFICATION_STATUS.has(rawStatus)) {
    issues.push({
      severity: 'error',
      part: partNum,
      segmentId: segId,
      timestamp,
      code: 'INVALID_VERIFICATION_STATUS',
      message: `verification.status inválido: "${rawStatus}".`,
      suggestedAction:
        'Usa "frame_verified", "selective_verified", "research_inferred", "srt_inferred" o "unverified".',
    });
  }
  const status = (
    VALID_VERIFICATION_STATUS.has(rawStatus) ? rawStatus : 'unverified'
  ) as CineStudioV3VerificationStatus;
  const referenceIds = Array.isArray(v.referenceIds)
    ? v.referenceIds.map((id) => String(id || '').trim()).filter(Boolean)
    : [];

  if (status === 'frame_verified') {
    if (noVisualPackDeclared && !hasValidFrameSet) {
      issues.push({
        severity: 'error',
        part: partNum,
        segmentId: segId,
        timestamp,
        code: 'FABRICATED_VERIFICATION_CLAIM',
        message:
          'No se puede declarar verification.status="frame_verified" sin un paquete de referencias visuales real.',
        suggestedAction:
          'Cambia verification.status a "research_inferred", "srt_inferred" o "unverified" con referenceIds: []. Nunca inventes verificaciones.',
      });
    } else if (referenceIds.length === 0) {
      issues.push({
        severity: 'error',
        part: partNum,
        segmentId: segId,
        timestamp,
        code: 'FRAME_VERIFIED_MISSING_IDS',
        message: 'verification.status="frame_verified" exige al menos un referenceId real del paquete visual.',
        suggestedAction: 'Incluye los frameIds vistos en los contact sheets o cambia status a "unverified".',
      });
    } else if (hasValidFrameSet) {
      const missingIds = referenceIds.filter((id) => !ctx.validFrameIds!.has(id));
      if (missingIds.length > 0) {
        issues.push({
          severity: 'error',
          part: partNum,
          segmentId: segId,
          timestamp,
          code: 'FAKE_REFERENCE_ID',
          message: `Los referenceIds [${missingIds.join(', ')}] no existen en el paquete de referencia del vídeo.`,
          suggestedAction:
            'Reemplaza los IDs falsos por frameIds reales de manifest.json/scene_index.json o marca "research_inferred"/"unverified".',
        });
      }
    }
  } else if (status === 'selective_verified') {
    // Verified via on-demand selective preview in CineStudio
  } else {
    if (referenceIds.length > 0) {
      issues.push({
        severity: 'warning',
        part: partNum,
        segmentId: segId,
        timestamp,
        code: 'UNVERIFIED_WITH_REFERENCE_IDS',
        message: `Plano "${status}" incluye referenceIds no verificados [${referenceIds.join(', ')}].`,
        suggestedAction: 'Deja referenceIds: [] en planos no verificados visualmente.',
      });
    }
    if (requireVerifiedFrames) {
      issues.push({
        severity: 'error',
        part: partNum,
        segmentId: segId,
        timestamp,
        code: 'UNVERIFIED_SHOT_BLOCKED',
        message: `Plano marcado como "${status}" con requireVerifiedFrames=true.`,
        suggestedAction:
          'Desactiva requireVerifiedFrames para el flujo ligero o verifica el plano mediante previsualización selectiva.',
      });
    }
  }

  return {
    status,
    referenceIds,
    ...(typeof v.note === 'string' && v.note.trim() ? { note: v.note.trim().slice(0, 240) } : {}),
  };
}

function estimateWordsPerSecond(speed: number, language?: string): number {
  return estimateCalibratedWordsPerSecond(speed, language);
}

export const CINESTUDIO_V3_VIRAL_LIMITS = {
  hookMaxSec: 1.7,
  shotMaxSec: 2.2,
  minOriginalDialogueClips: 2,
} as const;

/** Non-blocking editorial checks for native V3 scripts generated by external AI. */
export function collectCineStudioV3ViralIssues(rawParts: unknown): CineStudioV3QaIssue[] {
  const result: CineStudioV3QaIssue[] = [];
  if (!Array.isArray(rawParts)) return result;
  const isObj = (v: unknown): v is Record<string, unknown> =>
    Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const durationOf = (shot: Record<string, unknown>, applyPlaybackRate = true): number | null => {
    const start = parseV3TimestampToSec(shot.start);
    const end = parseV3TimestampToSec(shot.end);
    if (start === null || end === null || end <= start) return null;
    const rate =
      applyPlaybackRate &&
      typeof shot.playbackRate === 'number' &&
      Number.isFinite(shot.playbackRate) &&
      shot.playbackRate >= 0.75 &&
      shot.playbackRate <= 1.35
        ? shot.playbackRate
        : 1;
    // Check both the declared interval and the rendered duration.
    return Math.max(end - start, (end - start) / rate);
  };
  const exceeds = (duration: number, limit: number) => duration > limit + 0.000001;

  rawParts.slice(0, 6).forEach((rawPart, pIdx) => {
    if (!isObj(rawPart)) return;
    const part =
      typeof rawPart.part === 'number' &&
      Number.isInteger(rawPart.part) &&
      rawPart.part >= 1 &&
      rawPart.part <= 6
        ? rawPart.part
        : pIdx + 1;
    const segments = Array.isArray(rawPart.segments)
      ? rawPart.segments
      : Array.isArray(rawPart.scenes)
        ? rawPart.scenes
        : [];
    let openingChecked = false;
    let dialogueClips = 0;

    segments.forEach((seg, sIdx) => {
      if (!isObj(seg)) return;
      const segmentId =
        typeof seg.id === 'string' && seg.id.trim() ? seg.id.trim() : 'p' + part + '_s' + (sIdx + 1);

      if (seg.type === 'clip') {
        if (typeof seg.dialogue === 'string' && seg.dialogue.trim()) dialogueClips += 1;
        if (!openingChecked) {
          openingChecked = true;
          const duration = durationOf(seg, false);
          if (duration !== null && exceeds(duration, CINESTUDIO_V3_VIRAL_LIMITS.hookMaxSec)) {
            result.push({
              severity: 'warning',
              part,
              segmentId,
              timestamp: String(seg.start),
              code: 'VIRAL_HOOK_TOO_LONG',
              message: 'Parte ' + part + ': el primer plano dura ' + Number(duration.toFixed(3)) + ' s (máximo 1.7 s para el hook).',
              suggestedAction: 'Empieza la parte con un "narrator" cuyo primer visual dure como máximo 1.7 s.',
            });
          }
        }
        return;
      }

      if (seg.type !== 'narrator' || !Array.isArray(seg.visuals)) return;
      seg.visuals.forEach((visual, vIdx) => {
        if (!isObj(visual)) return;
        const duration = durationOf(visual);
        const isOpening = !openingChecked;
        openingChecked = true;
        if (duration === null) return;
        const timestamp = String(visual.start);
        if (isOpening && exceeds(duration, CINESTUDIO_V3_VIRAL_LIMITS.hookMaxSec)) {
          result.push({
            severity: 'warning',
            part,
            segmentId,
            timestamp,
            code: 'VIRAL_HOOK_TOO_LONG',
            message: 'Parte ' + part + ': el primer plano dura ' + Number(duration.toFixed(3)) + ' s (máximo 1.7 s para el hook).',
            suggestedAction: 'Recorta el primer visual de la parte a 1.7 s o menos.',
          });
        }
        if (exceeds(duration, CINESTUDIO_V3_VIRAL_LIMITS.shotMaxSec)) {
          result.push({
            severity: 'warning',
            part,
            segmentId,
            timestamp,
            code: 'VIRAL_SHOT_TOO_LONG',
            message: 'Parte ' + part + ', segmento "' + segmentId + '": visuals[' + vIdx + '] dura ' + Number(duration.toFixed(3)) + ' s (máximo 2.2 s por plano).',
            suggestedAction: 'Divide este plano en visuales de 1.2–2.2 s.',
          });
        }
      });
    });

    if (dialogueClips < CINESTUDIO_V3_VIRAL_LIMITS.minOriginalDialogueClips) {
      result.push({
        severity: 'warning',
        part,
        segmentId: 'part_' + part,
        code: 'VIRAL_INSUFFICIENT_DIALOGUE_CLIPS',
        message: 'Parte ' + part + ': tiene ' + dialogueClips + ' clip(s) de diálogo original; se requieren al menos 2.',
        suggestedAction: 'Intercala al menos 2 segmentos "clip" con diálogo literal del SRT.',
      });
    }

    if (typeof rawPart.cliffhanger !== 'string' || !rawPart.cliffhanger.trim()) {
      result.push({
        severity: 'warning',
        part,
        segmentId: 'part_' + part,
        code: 'VIRAL_MISSING_CLIFFHANGER',
        message: 'Parte ' + part + ': falta el campo "cliffhanger" o está vacío.',
        suggestedAction: 'Añade un "cliffhanger" que cierre la parte en tensión o cree un loop.',
      });
    }
  });
  return result;
}

export function isCineStudioV3ViralIssue(issue: Pick<CineStudioV3QaIssue, 'code'>): boolean {
  return (
    issue.code === 'VIRAL_HOOK_TOO_LONG' ||
    issue.code === 'VIRAL_SHOT_TOO_LONG' ||
    issue.code === 'VIRAL_INSUFFICIENT_DIALOGUE_CLIPS' ||
    issue.code === 'VIRAL_MISSING_CLIFFHANGER'
  );
}

export function validateCineStudioV3Script(
  rawInput: unknown,
  ctx: ValidateCineStudioV3Context = {}
): CineStudioV3ValidationResult {
  const emptyCoverage: CineStudioV3StoryCoverageAudit = {
    semanticVerification: 'external_ai_declared_only',
    declaredBeatsCount: 0,
    declaredBeatTypes: [],
    hasPremise: false,
    hasConflict: false,
    hasClimax: false,
    hasResolutionInLastPart: false,
    note: 'Cobertura narrativa no verificada (JSON inválido).',
  };
  const emptyStats = {
    partsCount: 0,
    totalSegments: 0,
    narratorSegments: 0,
    clipSegments: 0,
    estimatedTotalDurationSec: 0,
    estimatedNarratorDurationSec: 0,
    estimatedClipDurationSec: 0,
    narrationDurationRatio: 0,
    clipDurationRatio: 0,
    verifiedShotsCount: 0,
    unverifiedShotsCount: 0,
    flashforwardCount: 0,
  };

  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return {
      valid: false,
      schemaVersion: '3.0',
      srtOnlyLimitedMode: false,
      script: null,
      issues: [
        {
          severity: 'error',
          part: 0,
          segmentId: 'root',
          code: 'INVALID_JSON_ROOT',
          message: 'El guion debe ser un objeto JSON válido.',
          suggestedAction: 'Devuelve un objeto JSON conforme a schema/cinestudio-v3.schema.json.',
        },
      ],
      stats: emptyStats,
      storyCoverage: emptyCoverage,
    };
  }

  const detectedVersion = detectCineStudioJsonSchemaVersion(rawInput);
  const issues: CineStudioV3QaIssue[] = [];
  let migratedFrom: '1.0' | '2.0' | undefined;
  let workingObj: Record<string, unknown>;

  if (detectedVersion === '2.0') {
    migratedFrom = '2.0';
    workingObj = migrateV2ToV3(rawInput as CineStudioV2Script) as unknown as Record<string, unknown>;
    issues.push({
      severity: 'info',
      part: 0,
      segmentId: 'root',
      code: 'MIGRATED_FROM_V2',
      message: 'Guion JSON V2 adaptado determinísticamente al motor CineStudio Pro 3.0.',
      suggestedAction: 'Para verificación visual y focus por coordenadas, usa el Prompt Maestro V3.',
    });
  } else if (detectedVersion === '1.0') {
    migratedFrom = '1.0';
    workingObj = migrateV1ToV3(rawInput as Record<string, unknown>) as unknown as Record<string, unknown>;
    issues.push({
      severity: 'info',
      part: 0,
      segmentId: 'root',
      code: 'MIGRATED_FROM_V1',
      message: 'Guion JSON V1 adaptado determinísticamente al motor CineStudio Pro 3.0.',
      suggestedAction: 'Migra a JSON V3 para aprovechar multi-plano, focus y subtítulos V3.',
    });
  } else {
    workingObj = rawInput as Record<string, unknown>;
  }

  // Unknown top-level properties policy (for native V3 scripts)
  if (!migratedFrom) {
    for (const key of Object.keys(workingObj)) {
      if (!ROOT_ALLOWED_KEYS.has(key)) {
        issues.push({
          severity: ctx.strictUnknownProperties !== false ? 'error' : 'warning',
          part: 0,
          segmentId: 'root',
          code: 'UNKNOWN_ROOT_PROPERTY',
          message: `Propiedad raíz desconocida en esquema V3: "${key}".`,
          suggestedAction: 'Elimina las propiedades fuera de schema/cinestudio-v3.schema.json.',
        });
      }
    }
  }

  if (!migratedFrom && workingObj.schemaVersion !== '3.0') {
    issues.push({
      severity: 'error',
      part: 0,
      segmentId: 'root',
      code: 'INVALID_SCHEMA_VERSION',
      message: `schemaVersion debe ser "3.0" (recibido: ${JSON.stringify(workingObj.schemaVersion)}).`,
      suggestedAction: 'Establece "schemaVersion": "3.0".',
    });
  }

  const movie = typeof workingObj.movie === 'string' ? workingObj.movie.trim() : '';
  if (!movie) {
    issues.push({
      severity: 'error',
      part: 0,
      segmentId: 'root',
      code: 'MISSING_MOVIE_TITLE',
      message: 'El campo obligatorio "movie" está vacío o ausente.',
      suggestedAction: 'Incluye el título real de la película en "movie".',
    });
  }

  const sourceRef =
    workingObj.sourceReference && typeof workingObj.sourceReference === 'object'
      ? (workingObj.sourceReference as CineStudioV3SourceReference)
      : undefined;

  if (
    ctx.expectedVideoHash &&
    sourceRef?.videoHash &&
    sourceRef.videoHash !== ctx.expectedVideoHash
  ) {
    issues.push({
      severity: 'warning',
      part: 0,
      segmentId: 'root',
      code: 'VIDEO_HASH_MISMATCH',
      message: `sourceReference.videoHash (${sourceRef.videoHash}) no coincide con el vídeo actual (${ctx.expectedVideoHash}).`,
      suggestedAction: 'Verifica que el JSON corresponde exactamente a esta película/versión.',
    });
  }

  const captionsObj =
    workingObj.captions && typeof workingObj.captions === 'object'
      ? (workingObj.captions as Record<string, unknown>)
      : undefined;
  if (captionsObj) {
    for (const cKey of ['primaryColor', 'activeColor', 'strokeColor'] as const) {
      const val = captionsObj[cKey];
      if (val !== undefined && (typeof val !== 'string' || !HEX_COLOR_RE.test(val))) {
        issues.push({
          severity: 'error',
          part: 0,
          segmentId: 'captions',
          code: 'INVALID_CAPTION_COLOR',
          message: `captions.${cKey} debe ser un color hexadecimal #RRGGBB.`,
          suggestedAction: 'Usa formato #FFFFFF, #FFD600 o #000000.',
        });
      }
    }
    if (
      captionsObj.fontSize !== undefined &&
      (typeof captionsObj.fontSize !== 'number' || captionsObj.fontSize < 20 || captionsObj.fontSize > 96)
    ) {
      issues.push({
        severity: 'error',
        part: 0,
        segmentId: 'captions',
        code: 'INVALID_CAPTION_FONTSIZE',
        message: `captions.fontSize fuera de rango (20..96): ${String(captionsObj.fontSize)}.`,
        suggestedAction: 'Usa 48 por defecto para 720×1280.',
      });
    }
  }

  const voiceObj =
    workingObj.voice && typeof workingObj.voice === 'object'
      ? (workingObj.voice as CineStudioV3VoiceConfig)
      : {};
  const voiceSpeed =
    typeof voiceObj.speed === 'number' && Number.isFinite(voiceObj.speed) ? voiceObj.speed : 1.06;

  const retentionObj =
    workingObj.retention && typeof workingObj.retention === 'object'
      ? (workingObj.retention as CineStudioV3RetentionConfig)
      : {};
  const allowFlashforward = retentionObj.allowFlashforward !== false;
  const maxFlashforwardSec =
    typeof retentionObj.maxFlashforwardSec === 'number'
      ? Math.max(0.5, Math.min(3.0, retentionObj.maxFlashforwardSec))
      : 3.0;
  const targetNarrationRatio =
    typeof retentionObj.targetNarrationRatio === 'number' ? retentionObj.targetNarrationRatio : 0.7;

  const qgObj =
    workingObj.qualityGate && typeof workingObj.qualityGate === 'object'
      ? (workingObj.qualityGate as CineStudioV3QualityGateConfig)
      : {};
  const strictChronology = qgObj.strictChronology !== false;
  const requireVerifiedFrames = Boolean(qgObj.requireVerifiedFrames);

  const rawParts = Array.isArray(workingObj.parts) ? workingObj.parts : [];
  const hasRawViralClips =
    Array.isArray(workingObj.viralClips) && workingObj.viralClips.length > 0;
  if ((rawParts.length === 0 && !hasRawViralClips) || rawParts.length > 6) {
    issues.push({
      severity: 'error',
      part: 0,
      segmentId: 'parts',
      code: 'INVALID_PARTS_COUNT',
      message: `El guion debe tener entre 1 y 6 partes, o al menos 1 clip en viralClips[] (recibido: ${rawParts.length} partes).`,
      suggestedAction: 'Incluye entre 1 y 6 partes cronológicas o clips virales independientes en viralClips[].',
    });
  }

  const seenSegmentIds = new Set<string>();
  const usedIntervals: Array<{
    startSec: number;
    endSec: number;
    partNum: number;
    segId: string;
    allowReuse: boolean;
    isFlashforward: boolean;
  }> = [];

  let narratorSegments = 0;
  let clipSegments = 0;
  let estimatedNarratorDurationSec = 0;
  let estimatedClipDurationSec = 0;
  let verifiedShotsCount = 0;
  let unverifiedShotsCount = 0;
  let flashforwardCount = 0;
  let lastChronoStartSec = -1;
  let lastChronoSegId = '';

  const declaredBeatsAll: CineStudioV3StoryBeat[] = [];
  let hasResolutionInLastPart = false;
  const sanitizedParts: CineStudioV3Part[] = [];

  const seenPartNumbers = new Set<number>();

  for (let pIdx = 0; pIdx < rawParts.length; pIdx += 1) {
    const rawPart = rawParts[pIdx];
    if (!rawPart || typeof rawPart !== 'object' || Array.isArray(rawPart)) {
      issues.push({
        severity: 'error',
        part: pIdx + 1,
        segmentId: `part_${pIdx + 1}`,
        code: 'INVALID_PART_OBJECT',
        message: `La parte #${pIdx + 1} no es un objeto válido.`,
        suggestedAction: 'Define cada parte con part, hookTitle, segments, cliffhanger y tiktok.',
      });
      continue;
    }

    const pObj = rawPart as Record<string, unknown>;
    const rawPartNum = pObj.part;
    const hasValidPartNum =
      typeof rawPartNum === 'number' &&
      Number.isInteger(rawPartNum) &&
      rawPartNum >= 1 &&
      rawPartNum <= 6;
    const partNum = hasValidPartNum ? (rawPartNum as number) : pIdx + 1;
    if (!migratedFrom && rawPartNum !== undefined && !hasValidPartNum) {
      issues.push({
        severity: 'error',
        part: partNum,
        segmentId: `part_${partNum}`,
        code: 'INVALID_PART_NUMBER',
        message: `Número de parte inválido (${String(rawPartNum)}). Debe ser entero entre 1 y 6.`,
        suggestedAction: 'Numera las partes secuencialmente (1, 2, 3...).',
      });
    } else if (!migratedFrom && seenPartNumbers.has(partNum)) {
      issues.push({
        severity: 'error',
        part: partNum,
        segmentId: `part_${partNum}`,
        code: 'DUPLICATE_PART_NUMBER',
        message: `Número de parte duplicado: part=${partNum}.`,
        suggestedAction: 'Asigna números de parte únicos y consecutivos (1, 2, 3...).',
      });
    }
    seenPartNumbers.add(partNum);

    if (!migratedFrom) {
      for (const k of Object.keys(pObj)) {
        if (!PART_ALLOWED_KEYS.has(k)) {
          issues.push({
            severity: ctx.strictUnknownProperties !== false ? 'error' : 'warning',
            part: partNum,
            segmentId: `part_${partNum}`,
            code: 'UNKNOWN_PART_PROPERTY',
            message: `Propiedad desconocida en parte ${partNum}: "${k}".`,
            suggestedAction: 'Elimina propiedades no contempladas por el esquema V3.',
          });
        }
      }
    }

    const hookTitle = typeof pObj.hookTitle === 'string' ? pObj.hookTitle.trim() : '';
    if (!hookTitle) {
      issues.push({
        severity: 'error',
        part: partNum,
        segmentId: `part_${partNum}`,
        code: 'MISSING_HOOK_TITLE',
        message: `La parte ${partNum} no tiene "hookTitle".`,
        suggestedAction: 'Añade un hookTitle breve y atractivo (3..140 caracteres).',
      });
    }

    // Story beats audit (strictly marked as external-AI declaration)
    const partBeats: CineStudioV3StoryBeat[] = [];
    if (Array.isArray(pObj.storyBeats)) {
      for (const beat of pObj.storyBeats) {
        if (!beat || typeof beat !== 'object') continue;
        const bObj = beat as Record<string, unknown>;
        const bType = typeof bObj.beatType === 'string' ? bObj.beatType : '';
        const bSummary = typeof bObj.summary === 'string' ? bObj.summary.trim() : '';
        if (!VALID_STORY_BEATS.has(bType) || bSummary.length < 3) {
          issues.push({
            severity: 'warning',
            part: partNum,
            segmentId: `part_${partNum}_beats`,
            code: 'INVALID_STORY_BEAT',
            message: `storyBeat inválido en parte ${partNum}: beatType="${bType}".`,
            suggestedAction:
              'Usa premise, inciting_incident, conflict, midpoint, twist, climax o resolution con summary.',
          });
          continue;
        }
        const entry: CineStudioV3StoryBeat = {
          beatType: bType as CineStudioV3StoryBeatType,
          summary: bSummary.slice(0, 240),
          ...(Array.isArray(bObj.segmentIds)
            ? { segmentIds: bObj.segmentIds.map((id) => String(id).trim()).filter(Boolean) }
            : {}),
        };
        partBeats.push(entry);
        declaredBeatsAll.push(entry);
        if (pIdx === rawParts.length - 1 && bType === 'resolution') {
          hasResolutionInLastPart = true;
        }
      }
    } else if (!migratedFrom) {
      issues.push({
        severity: 'warning',
        part: partNum,
        segmentId: `part_${partNum}`,
        code: 'MISSING_STORY_BEATS',
        message: `La parte ${partNum} no declara storyBeats.`,
        suggestedAction: 'Incluye storyBeats para documentar qué arco narrativo cubre esta parte.',
      });
    }

    // TikTok metadata validation
    let validTiktok: CineStudioV3TikTokMeta | undefined;
    if (pObj.tiktok !== undefined) {
      if (!pObj.tiktok || typeof pObj.tiktok !== 'object' || Array.isArray(pObj.tiktok)) {
        issues.push({
          severity: 'error',
          part: partNum,
          segmentId: `part_${partNum}_tiktok`,
          code: 'INVALID_TIKTOK_META',
          message: `tiktok en parte ${partNum} debe ser un objeto.`,
          suggestedAction: 'Incluye description (<=280 chars), hashtags (5..8) y pinnedComment.',
        });
      } else {
        const tk = pObj.tiktok as Record<string, unknown>;
        const desc = typeof tk.description === 'string' ? tk.description.trim() : '';
        const pinned = typeof tk.pinnedComment === 'string' ? tk.pinnedComment.trim() : '';
        const reveal = typeof tk.revealComment === 'string' ? tk.revealComment.trim() : '';
        const tags = Array.isArray(tk.hashtags)
          ? tk.hashtags.map((t) => String(t || '').trim()).filter(Boolean)
          : [];
        if (desc.length > 280) {
          issues.push({
            severity: 'error',
            part: partNum,
            segmentId: `part_${partNum}_tiktok`,
            code: 'TIKTOK_DESCRIPTION_TOO_LONG',
            message: `tiktok.description en parte ${partNum} supera 280 caracteres (${desc.length}).`,
            suggestedAction: 'Acorta la descripción a <= 280 caracteres.',
          });
        }
        if (UNVERIFIED_PART_POSTED_RE.test(desc) || UNVERIFIED_PART_POSTED_RE.test(pinned)) {
          issues.push({
            severity: 'warning',
            part: partNum,
            segmentId: `part_${partNum}_tiktok`,
            code: 'UNVERIFIED_NEXT_PART_CLAIM',
            message: `El texto de TikTok en parte ${partNum} afirma que otra parte ya está publicada.`,
            suggestedAction: 'Evita afirmar que la siguiente parte ya está subida si no está confirmado.',
          });
        }
        if (tags.length < 5 || tags.length > 8) {
          issues.push({
            severity: 'warning',
            part: partNum,
            segmentId: `part_${partNum}_tiktok`,
            code: 'TIKTOK_HASHTAGS_COUNT',
            message: `Parte ${partNum} tiene ${tags.length} hashtags (recomendado: 5–8).`,
            suggestedAction: 'Incluye entre 5 y 8 hashtags válidos que empiecen por #.',
          });
        }
        const badTags = tags.filter((t) => !HASHTAG_RE.test(t));
        if (badTags.length > 0) {
          issues.push({
            severity: 'error',
            part: partNum,
            segmentId: `part_${partNum}_tiktok`,
            code: 'INVALID_HASHTAG_FORMAT',
            message: `Hashtags inválidos en parte ${partNum}: ${badTags.join(', ')}.`,
            suggestedAction: 'Cada hashtag debe empezar por # y no contener espacios.',
          });
        }
        validTiktok = {
          description: desc.slice(0, 280),
          hashtags: tags.slice(0, 8),
          pinnedComment: pinned.slice(0, 220),
          ...(reveal ? { revealComment: reveal.slice(0, 220) } : {}),
        };
      }
    }

    const rawSegs = Array.isArray(pObj.segments) ? pObj.segments : [];
    if (rawSegs.length === 0) {
      issues.push({
        severity: 'error',
        part: partNum,
        segmentId: `part_${partNum}`,
        code: 'EMPTY_PART_SEGMENTS',
        message: `La parte ${partNum} no contiene segmentos.`,
        suggestedAction: 'Añade segmentos "narrator" y "clip" válidos.',
      });
    }

    const sanitizedSegments: CineStudioV3Segment[] = [];
    let partEstNarratorSec = 0;
    let partEstClipSec = 0;
    let partNarratorWords = 0;
    let partVisualsTotalSec = 0;
    const audioHintObj =
      workingObj.audio && typeof workingObj.audio === 'object'
        ? (workingObj.audio as Record<string, unknown>)
        : undefined;
    const partClipPlaybackRate =
      typeof audioHintObj?.clipPlaybackRate === 'number' &&
      Number.isFinite(audioHintObj.clipPlaybackRate) &&
      audioHintObj.clipPlaybackRate >= 0.85 &&
      audioHintObj.clipPlaybackRate <= 1.25
        ? audioHintObj.clipPlaybackRate
        : 1.0;
    const scriptLang = typeof workingObj.language === 'string' ? workingObj.language : 'es-ES';

    for (let sIdx = 0; sIdx < rawSegs.length; sIdx += 1) {
      const rawSeg = rawSegs[sIdx];
      if (!rawSeg || typeof rawSeg !== 'object' || Array.isArray(rawSeg)) {
        issues.push({
          severity: 'error',
          part: partNum,
          segmentId: `p${partNum}_s${sIdx + 1}`,
          code: 'INVALID_SEGMENT_OBJECT',
          message: `Segmento #${sIdx + 1} en parte ${partNum} no es un objeto.`,
          suggestedAction: 'Define un objeto válido de tipo "narrator" o "clip".',
        });
        continue;
      }

      const sObj = rawSeg as Record<string, unknown>;
      const segId =
        typeof sObj.id === 'string' && sObj.id.trim()
          ? sObj.id.trim()
          : `p${partNum}_s${sIdx + 1}`;

      if (!sObj.id || typeof sObj.id !== 'string' || !sObj.id.trim()) {
        issues.push({
          severity: 'error',
          part: partNum,
          segmentId: segId,
          code: 'MISSING_SEGMENT_ID',
          message: `Falta "id" único en el segmento #${sIdx + 1} de la parte ${partNum}.`,
          suggestedAction: `Asigna un id único como "${segId}".`,
        });
      } else if (seenSegmentIds.has(segId)) {
        issues.push({
          severity: 'error',
          part: partNum,
          segmentId: segId,
          code: 'DUPLICATE_SEGMENT_ID',
          message: `ID de segmento duplicado: "${segId}".`,
          suggestedAction: 'Cada segmento debe tener un id único en todo el guion.',
        });
      } else {
        seenSegmentIds.add(segId);
      }

      const segType = sObj.type;
      const isFlashforwardSeg = Boolean(sObj.isFlashforward);
      const allowReuseSeg = Boolean(sObj.allowReuse);
      // Allow a 2-beat cold-open hook at the start of Part 1 (e.g. teaser montage + iconic quote)
      const isOpeningSlot = pIdx === 0 && (sIdx === 0 || (sIdx === 1 && isFlashforwardSeg));

      const checkIntervalAndChronology = (
        startRaw: unknown,
        endRaw: unknown,
        isFfShot: boolean,
        allowReuseShot: boolean,
        shotLabel: string
      ): { startSec: number; endSec: number; valid: boolean } => {
        if (typeof startRaw === 'string' && !TIMESTAMP_RE.test(startRaw.trim())) {
          issues.push({
            severity: 'error',
            part: partNum,
            segmentId: segId,
            timestamp: String(startRaw),
            code: 'INVALID_TIMESTAMP_FORMAT',
            message: `Formato de tiempo inválido en ${shotLabel}.start: "${startRaw}".`,
            suggestedAction: 'Usa formato HH:MM:SS o HH:MM:SS.mmm.',
          });
        }
        if (typeof endRaw === 'string' && !TIMESTAMP_RE.test(endRaw.trim())) {
          issues.push({
            severity: 'error',
            part: partNum,
            segmentId: segId,
            timestamp: String(endRaw),
            code: 'INVALID_TIMESTAMP_FORMAT',
            message: `Formato de tiempo inválido en ${shotLabel}.end: "${endRaw}".`,
            suggestedAction: 'Usa formato HH:MM:SS o HH:MM:SS.mmm.',
          });
        }

        const startSec = parseV3TimestampToSec(startRaw);
        const endSec = parseV3TimestampToSec(endRaw);
        if (startSec === null || endSec === null) {
          issues.push({
            severity: 'error',
            part: partNum,
            segmentId: segId,
            code: 'UNPARSEABLE_INTERVAL',
            message: `No se pudo interpretar start/end en ${shotLabel}.`,
            suggestedAction: 'Usa timestamps válidos HH:MM:SS.mmm.',
          });
          return { startSec: 0, endSec: 0, valid: false };
        }

        if (endSec <= startSec) {
          issues.push({
            severity: 'error',
            part: partNum,
            segmentId: segId,
            timestamp: formatSecToTimestamp(startSec),
            code: 'INVALID_TIME_RANGE',
            message: `Intervalo inválido (end <= start) en ${shotLabel}: ${formatSecToTimestamp(startSec)} -> ${formatSecToTimestamp(endSec)}.`,
            suggestedAction: 'Asegura que end > start con duración positiva.',
          });
          return { startSec, endSec, valid: false };
        }

        const dur = endSec - startSec;
        if (
          typeof ctx.sourceDurationSec === 'number' &&
          ctx.sourceDurationSec > 0 &&
          (startSec >= ctx.sourceDurationSec || endSec > ctx.sourceDurationSec + 0.25)
        ) {
          issues.push({
            severity: 'error',
            part: partNum,
            segmentId: segId,
            timestamp: formatSecToTimestamp(startSec),
            code: 'TIMESTAMP_OUT_OF_MOVIE_RANGE',
            message: `Intervalo ${formatSecToTimestamp(startSec)}–${formatSecToTimestamp(endSec)} supera la duración real del vídeo (${formatSecToTimestamp(ctx.sourceDurationSec)}).`,
            suggestedAction: 'Ajusta el intervalo para quedar dentro de la duración real de manifest.json.',
          });
          return { startSec, endSec, valid: false };
        }

        // Flashforward validation
        if (isFfShot) {
          flashforwardCount += 1;
          if (!allowFlashforward) {
            issues.push({
              severity: 'error',
              part: partNum,
              segmentId: segId,
              timestamp: formatSecToTimestamp(startSec),
              code: 'FLASHFORWARD_DISABLED',
              message: 'Se declaró isFlashforward=true pero retention.allowFlashforward es false.',
              suggestedAction: 'Elimina el flashforward o habilita retention.allowFlashforward.',
            });
          } else if (!isOpeningSlot) {
            issues.push({
              severity: 'error',
              part: partNum,
              segmentId: segId,
              timestamp: formatSecToTimestamp(startSec),
              code: 'FLASHFORWARD_NOT_AT_START',
              message: 'El flashforward solo está permitido en el primer segmento inicial de la Parte 1.',
              suggestedAction: 'Mueve el flashforward al inicio de Parte 1 o respeta el orden cronológico.',
            });
          } else if (dur > maxFlashforwardSec + 0.05) {
            issues.push({
              severity: 'error',
              part: partNum,
              segmentId: segId,
              timestamp: formatSecToTimestamp(startSec),
              code: 'FLASHFORWARD_TOO_LONG',
              message: `El flashforward dura ${dur.toFixed(2)}s (máximo permitido: ${maxFlashforwardSec.toFixed(1)}s).`,
              suggestedAction: `Recorta el flashforward inicial a <= ${maxFlashforwardSec.toFixed(1)} segundos.`,
            });
          }
        } else {
          // Strict chronological check (only non-flashforward shots update chronological watermark)
          if (strictChronology && lastChronoStartSec >= 0 && startSec + 0.5 < lastChronoStartSec) {
            const prevLabel = lastChronoSegId ? ` vs ${lastChronoSegId}` : '';
            issues.push({
              severity: 'error',
              part: partNum,
              segmentId: segId,
              timestamp: formatSecToTimestamp(startSec),
              code: 'CHRONOLOGY_VIOLATION',
              message: `Salto temporal hacia atrás en ${segId} (${formatSecToTimestamp(startSec)} < ${formatSecToTimestamp(lastChronoStartSec)}${prevLabel}).`,
              suggestedAction:
                `Reordena o sustituye el plano de ${segId} para que su "start" sea >= ${formatSecToTimestamp(lastChronoStartSec)}, o usa isFlashforward=true solo en p1_s1/p1_s2 (<=3s).`,
            });
          }
          if (startSec > lastChronoStartSec) {
            lastChronoStartSec = startSec;
            lastChronoSegId = segId;
          }
        }

        // Footage reuse check
        if (!allowReuseShot && !isFfShot) {
          const overlap = usedIntervals.find(
            (u) =>
              !u.isFlashforward &&
              !u.allowReuse &&
              Math.min(endSec, u.endSec) - Math.max(startSec, u.startSec) > 0.75
          );
          if (overlap) {
            issues.push({
              severity: 'warning',
              part: partNum,
              segmentId: segId,
              timestamp: formatSecToTimestamp(startSec),
              code: 'FOOTAGE_REUSE_DETECTED',
              message: `Metraje reutilizado con ${overlap.segId} (Parte ${overlap.partNum}).`,
              suggestedAction: 'Usa otro plano distinto o declara allowReuse: true si es intencional.',
            });
          }
        }

        usedIntervals.push({
          startSec,
          endSec,
          partNum,
          segId,
          allowReuse: allowReuseShot,
          isFlashforward: isFfShot,
        });

        return { startSec, endSec, valid: true };
      };

      if (segType === 'narrator') {
        narratorSegments += 1;
        const text = typeof sObj.text === 'string' ? sObj.text.trim() : '';
        if (text.length < 2) {
          issues.push({
            severity: 'error',
            part: partNum,
            segmentId: segId,
            code: 'EMPTY_NARRATION_TEXT',
            message: `Segmento narrador "${segId}" sin texto.`,
            suggestedAction: 'Escribe una frase natural en "text".',
          });
        }

        const rawVisuals = Array.isArray(sObj.visuals) ? sObj.visuals : [];
        if (rawVisuals.length === 0 || rawVisuals.length > 5) {
          issues.push({
            severity: 'error',
            part: partNum,
            segmentId: segId,
            code: 'INVALID_VISUALS_COUNT',
            message: `Segmento narrador "${segId}" debe tener entre 1 y 5 visuales (recibido: ${rawVisuals.length}).`,
            suggestedAction: 'Incluye entre 1 y 5 planos en "visuals".',
          });
        }

        const cleanVisuals: CineStudioV3VisualShot[] = [];
        let segVisualDuration = 0;

        for (let vIdx = 0; vIdx < rawVisuals.length; vIdx += 1) {
          const rawV = rawVisuals[vIdx];
          if (!rawV || typeof rawV !== 'object' || Array.isArray(rawV)) continue;
          const vObj = rawV as Record<string, unknown>;
          const isFfShot = isFlashforwardSeg || Boolean(vObj.isFlashforward);
          const allowReuseShot = allowReuseSeg || Boolean(vObj.allowReuse);
          const checked = checkIntervalAndChronology(
            vObj.start,
            vObj.end,
            isFfShot,
            allowReuseShot,
            `visuals[${vIdx}]`
          );
          const shotDur = checked.valid ? checked.endSec - checked.startSec : 0;
          const pbRate =
            typeof vObj.playbackRate === 'number' &&
            Number.isFinite(vObj.playbackRate) &&
            vObj.playbackRate >= 0.75 &&
            vObj.playbackRate <= 1.35
              ? vObj.playbackRate
              : 1.0;
          segVisualDuration += shotDur / pbRate;

          const tsLabel = formatSecToTimestamp(checked.startSec);
          const sceneId =
            typeof vObj.sceneId === 'string' && vObj.sceneId.trim() ? vObj.sceneId.trim() : undefined;
          const focus = validateFocusBlock(vObj.focus, partNum, segId, tsLabel, issues);
          const verification = validateVerificationBlock(
            vObj.verification,
            sceneId,
            partNum,
            segId,
            tsLabel,
            ctx,
            requireVerifiedFrames,
            sourceRef?.mode,
            issues
          );
          if (isVerifiedShotStatus(verification.status)) {
            verifiedShotsCount += 1;
          } else {
            unverifiedShotsCount += 1;
          }

          cleanVisuals.push({
            start: formatSecToTimestamp(checked.startSec),
            end: formatSecToTimestamp(Math.max(checked.startSec + 0.1, checked.endSec)),
            ...(sceneId ? { sceneId } : {}),
            camera: normalizeCameraV3(vObj.camera),
            framing: normalizeFramingV3(vObj.framing),
            transition: normalizeTransitionV3(vObj.transition),
            ...(typeof vObj.visualIntent === 'string' && vObj.visualIntent.trim()
              ? { visualIntent: vObj.visualIntent.trim().slice(0, 200) }
              : {}),
            ...(focus ? { focus } : {}),
            playbackRate: pbRate,
            ...(isFfShot ? { isFlashforward: true } : {}),
            ...(allowReuseShot ? { allowReuse: true } : {}),
            verification,
          });
        }

        // Estimate voice duration vs visual duration using calibrated Neural TTS speaking rate
        const wordCount = text.split(/\s+/).filter(Boolean).length;
        const estVoiceSec = wordCount / estimateWordsPerSecond(voiceSpeed, scriptLang);
        const effDur = Math.max(2.2, estVoiceSec + 0.15);
        estimatedNarratorDurationSec += effDur;
        partEstNarratorSec += effDur;
        partNarratorWords += wordCount;
        partVisualsTotalSec += segVisualDuration;
        if (segVisualDuration > 0 && estVoiceSec > segVisualDuration * 1.35 + 1.2) {
          issues.push({
            severity: 'warning',
            part: partNum,
            segmentId: segId,
            timestamp: cleanVisuals[0]?.start,
            code: 'ESTIMATED_VOICE_OVERFLOW',
            message: `La locución estimada (~${estVoiceSec.toFixed(1)}s, ${wordCount} palabras) excede los planos (${segVisualDuration.toFixed(1)}s).`,
            suggestedAction:
              'Acorta la frase o añade otro plano verificado para evitar desajuste en síntesis real.',
          });
        }

        sanitizedSegments.push({
          id: segId,
          type: 'narrator',
          text: text.slice(0, 420),
          emotion:
            typeof sObj.emotion === 'string' && VALID_EMOTIONS.has(sObj.emotion)
              ? (sObj.emotion as CineStudioV3NarratorSegment['emotion'])
              : 'neutral',
          ...(Array.isArray(sObj.emphasisWords) && sObj.emphasisWords.length > 0
            ? {
                emphasisWords: sObj.emphasisWords
                  .map((w) => String(w || '').trim())
                  .filter(Boolean)
                  .slice(0, 8),
              }
            : {}),
          ...(typeof sObj.beatLabel === 'string' && sObj.beatLabel.trim()
            ? { beatLabel: sObj.beatLabel.trim().slice(0, 34) }
            : {}),
          ...(typeof sObj.calloutText === 'string' && sObj.calloutText.trim()
            ? { calloutText: sObj.calloutText.trim().slice(0, 26) }
            : {}),
          ...(isFlashforwardSeg ? { isFlashforward: true } : {}),
          ...(allowReuseSeg ? { allowReuse: true } : {}),
          visuals: cleanVisuals,
        });
      } else if (segType === 'clip') {
        clipSegments += 1;
        const checked = checkIntervalAndChronology(
          sObj.start,
          sObj.end,
          isFlashforwardSeg,
          allowReuseSeg,
          'clip'
        );
        const clipDur = checked.valid ? checked.endSec - checked.startSec : 0;
        const effectiveClipDur = clipDur > 0 ? Math.max(2.2, clipDur / partClipPlaybackRate) : 0;
        estimatedClipDurationSec += effectiveClipDur;
        partEstClipSec += effectiveClipDur;

        if (clipDur > 10 && !sObj.durationExceptionReason) {
          issues.push({
            severity: 'warning',
            part: partNum,
            segmentId: segId,
            timestamp: formatSecToTimestamp(checked.startSec),
            code: 'CLIP_DURATION_LONG',
            message: `Clip original dura ${clipDur.toFixed(1)}s (habitual: 3–8s) sin durationExceptionReason.`,
            suggestedAction: 'Recorta a 3–8s o justifica la excepción en durationExceptionReason.',
          });
        }

        const tsLabel = formatSecToTimestamp(checked.startSec);
        const sceneId =
          typeof sObj.sceneId === 'string' && sObj.sceneId.trim() ? sObj.sceneId.trim() : undefined;
        const focus = validateFocusBlock(sObj.focus, partNum, segId, tsLabel, issues);
        const verification = validateVerificationBlock(
          sObj.verification,
          sceneId,
          partNum,
          segId,
          tsLabel,
          ctx,
          requireVerifiedFrames,
          sourceRef?.mode,
          issues
        );
        if (isVerifiedShotStatus(verification.status)) {
          verifiedShotsCount += 1;
        } else {
          unverifiedShotsCount += 1;
        }

        sanitizedSegments.push({
          id: segId,
          type: 'clip',
          start: formatSecToTimestamp(checked.startSec),
          end: formatSecToTimestamp(Math.max(checked.startSec + 0.1, checked.endSec)),
          ...(sceneId ? { sceneId } : {}),
          ...(typeof sObj.dialogue === 'string' ? { dialogue: sObj.dialogue.trim().slice(0, 360) } : {}),
          ...(typeof sObj.reason === 'string' ? { reason: sObj.reason.trim().slice(0, 200) } : {}),
          ...(typeof sObj.beatLabel === 'string' && sObj.beatLabel.trim()
            ? { beatLabel: sObj.beatLabel.trim().slice(0, 34) }
            : {}),
          ...(typeof sObj.calloutText === 'string' && sObj.calloutText.trim()
            ? { calloutText: sObj.calloutText.trim().slice(0, 26) }
            : {}),
          emotion:
            typeof sObj.emotion === 'string' && VALID_EMOTIONS.has(sObj.emotion)
              ? (sObj.emotion as CineStudioV3ClipSegment['emotion'])
              : 'dramatic',
          camera: normalizeCameraV3(sObj.camera),
          framing: normalizeFramingV3(sObj.framing),
          transition: normalizeTransitionV3(sObj.transition),
          audioMode: 'original',
          ...(focus ? { focus } : {}),
          ...(isFlashforwardSeg ? { isFlashforward: true } : {}),
          ...(allowReuseSeg ? { allowReuse: true } : {}),
          ...(typeof sObj.durationExceptionReason === 'string' && sObj.durationExceptionReason.trim()
            ? { durationExceptionReason: sObj.durationExceptionReason.trim().slice(0, 180) }
            : {}),
          verification,
        });
      } else {
        issues.push({
          severity: 'error',
          part: partNum,
          segmentId: segId,
          code: 'INVALID_SEGMENT_TYPE',
          message: `Tipo de segmento desconocido: "${String(segType)}".`,
          suggestedAction: 'Usa únicamente "narrator" o "clip".',
        });
      }
    }

    // Optional alternateHook (Hook B for A/B testing)
    let validAlternateHook: CineStudioV3AlternateHook | undefined;
    if (pObj.alternateHook && typeof pObj.alternateHook === 'object' && !Array.isArray(pObj.alternateHook)) {
      const ah = pObj.alternateHook as Record<string, unknown>;
      const ahTitle = typeof ah.hookTitle === 'string' ? ah.hookTitle.trim().slice(0, 140) : '';
      const ahText = typeof ah.text === 'string' ? ah.text.trim().slice(0, 420) : '';
      const ahRawVisuals = Array.isArray(ah.visuals) ? ah.visuals : [];
      const ahVisuals: CineStudioV3VisualShot[] = [];
      for (const rawV of ahRawVisuals.slice(0, 3)) {
        if (!rawV || typeof rawV !== 'object' || Array.isArray(rawV)) continue;
        const vObj = rawV as Record<string, unknown>;
        const vs = parseV3TimestampToSec(vObj.start);
        const ve = parseV3TimestampToSec(vObj.end);
        if (vs === null || ve === null || ve <= vs) continue;
        if (typeof ctx.sourceDurationSec === 'number' && ctx.sourceDurationSec > 0 && ve > ctx.sourceDurationSec + 0.5) {
          issues.push({
            severity: 'warning',
            part: partNum,
            segmentId: `part_${partNum}_hookB`,
            timestamp: formatSecToTimestamp(vs),
            code: 'HOOK_B_OUT_OF_RANGE',
            message: `Gancho B de la parte ${partNum} supera la duración real del vídeo.`,
            suggestedAction: 'Ajusta el timestamp de alternateHook.visuals dentro del vídeo.',
          });
        }
        const focus = validateFocusBlock(vObj.focus, partNum, `part_${partNum}_hookB`, formatSecToTimestamp(vs), issues);
        ahVisuals.push({
          start: formatSecToTimestamp(vs),
          end: formatSecToTimestamp(Math.max(vs + 0.4, ve)),
          ...(typeof vObj.sceneId === 'string' && vObj.sceneId.trim() ? { sceneId: vObj.sceneId.trim() } : {}),
          camera: normalizeCameraV3(vObj.camera),
          framing: normalizeFramingV3(vObj.framing),
          transition: normalizeTransitionV3(vObj.transition),
          ...(typeof vObj.visualIntent === 'string' && vObj.visualIntent.trim()
            ? { visualIntent: vObj.visualIntent.trim().slice(0, 200) }
            : {}),
          ...(focus ? { focus } : {}),
          playbackRate:
            typeof vObj.playbackRate === 'number' && Number.isFinite(vObj.playbackRate)
              ? Math.max(0.75, Math.min(1.35, vObj.playbackRate))
              : 1.0,
          verification: validateVerificationBlock(
            vObj.verification,
            typeof vObj.sceneId === 'string' ? vObj.sceneId.trim() : undefined,
            partNum,
            `part_${partNum}_hookB`,
            formatSecToTimestamp(vs),
            ctx,
            false,
            sourceRef?.mode,
            issues
          ),
        });
      }
      if (ahTitle && ahText && ahVisuals.length > 0) {
        validAlternateHook = {
          hookTitle: ahTitle,
          text: ahText,
          emotion: normalizeEmotionV3(ah.emotion),
          ...(Array.isArray(ah.emphasisWords) && ah.emphasisWords.length > 0
            ? { emphasisWords: ah.emphasisWords.map((w) => String(w || '').trim()).filter(Boolean).slice(0, 6) }
            : {}),
          visuals: ahVisuals,
        };
      }
    }

    const partTargetDur =
      typeof pObj.targetDuration === 'number' && Number.isFinite(pObj.targetDuration)
        ? pObj.targetDuration
        : 55;
    const partEstTotalSec = partEstNarratorSec + partEstClipSec;
    if (sanitizedSegments.length > 0 && partTargetDur >= 55 && partEstTotalSec < Math.max(55, partTargetDur) - 0.4) {
      const partBudget = computeCineStudioPartDurationBudget({
        targetDurationSec: partTargetDur,
        targetNarrationRatio:
          typeof retentionObj?.targetNarrationRatio === 'number'
            ? retentionObj.targetNarrationRatio
            : 0.78,
        voiceSpeed,
        language: scriptLang,
      });
      issues.push({
        severity: 'warning',
        part: partNum,
        segmentId: `part_${partNum}`,
        code: 'PART_DURATION_UNDER_TARGET',
        message: `La parte ${partNum} estima ~${partEstTotalSec.toFixed(1)}s (${partNarratorWords} palabras + ${partEstClipSec.toFixed(1)}s clips, ${partVisualsTotalSec.toFixed(1)}s de planos), por debajo del mínimo pedido de ${partTargetDur}s.`,
        suggestedAction: `Amplía la narración a ${partBudget.minWords}–${partBudget.maxWords} palabras y asegura que visuals[] + clips sumen al menos ${partTargetDur}s (CineStudio también intentará compensarlo automáticamente al montar).`,
      });
    }

    sanitizedParts.push({
      part: partNum,
      hookTitle: hookTitle || `Parte ${partNum}`,
      ...(validAlternateHook ? { alternateHook: validAlternateHook } : {}),
      ...(typeof pObj.threadBridge === 'string' && pObj.threadBridge.trim()
        ? { threadBridge: pObj.threadBridge.trim().slice(0, 240) }
        : {}),
      targetDuration: partTargetDur,
      ...(partBeats.length > 0 ? { storyBeats: partBeats } : {}),
      segments: sanitizedSegments,
      ...(typeof pObj.cliffhanger === 'string' ? { cliffhanger: pObj.cliffhanger.trim().slice(0, 240) } : {}),
      ...(validTiktok ? { tiktok: validTiktok } : {}),
    });
  }

  if (!migratedFrom) {
    issues.push(...collectCineStudioV3ViralIssues(workingObj.parts));
  }

  // Duration-based narrator/clip ratio check + anti-boring pacing checks
  const totalEstDur = estimatedNarratorDurationSec + estimatedClipDurationSec;
  const narrationRatio = totalEstDur > 0 ? estimatedNarratorDurationSec / totalEstDur : 0;
  const clipRatio = totalEstDur > 0 ? estimatedClipDurationSec / totalEstDur : 0;

  if (narratorSegments > 0 && clipSegments === 0) {
    issues.push({
      severity: 'warning',
      part: 0,
      segmentId: 'balance',
      code: 'MISSING_ORIGINAL_DIALOGUE_CLIPS',
      message:
        'El guion tiene 0 bloques "clip" con diálogo original de la película (100% narrador).',
      suggestedAction:
        'Intercala al menos 2–4 bloques "clip" por parte (3–7 s cada uno, audioMode: "original", sin narrador encima) para alternar narrador y voces reales de la película (~70% / ~30%).',
    });
  } else {
    for (const sp of sanitizedParts) {
      const partNarr = sp.segments.filter((s) => s.type === 'narrator').length;
      const partClips = sp.segments.filter((s) => s.type === 'clip').length;
      if (partNarr >= 4 && partClips === 0) {
        issues.push({
          severity: 'warning',
          part: sp.part,
          segmentId: `part_${sp.part}`,
          code: 'PART_MISSING_ORIGINAL_CLIPS',
          message: `La parte ${sp.part} tiene ${partNarr} bloques narrados y 0 clips de diálogo original.`,
          suggestedAction:
            'Añade 2–3 bloques "clip" con diálogo real del SRT intercalados en esta parte.',
        });
      }
      // Flag long unbroken walls of narration that feel monotonous
      let run = 0;
      let maxRun = 0;
      for (const seg of sp.segments) {
        if (seg.type === 'narrator') {
          run += 1;
          if (run > maxRun) maxRun = run;
        } else {
          run = 0;
        }
      }
      if (maxRun >= 5) {
        issues.push({
          severity: 'warning',
          part: sp.part,
          segmentId: `part_${sp.part}`,
          code: 'MONOTONOUS_NARRATOR_RUN',
          message: `La parte ${sp.part} encadena ${maxRun} bloques seguidos de narrador sin ningún clip de diálogo real.`,
          suggestedAction:
            'Intercala un bloque "clip" original cada 2–3 narraciones para mantener ritmo y emoción.',
        });
      }
    }
    if (totalEstDur >= 20 && Math.abs(narrationRatio - targetNarrationRatio) > 0.2) {
      issues.push({
        severity: 'warning',
        part: 0,
        segmentId: 'balance',
        code: 'NARRATION_CLIP_DURATION_RATIO',
        message: `Proporción por duración: ${Math.round(narrationRatio * 100)}% narración / ${Math.round(clipRatio * 100)}% diálogo original (objetivo ~${Math.round(targetNarrationRatio * 100)}/${Math.round((1 - targetNarrationRatio) * 100)}).`,
        suggestedAction: 'Equilibra la duración real de bloques narrados y clips originales (~70% / ~30%).',
      });
    }
  }

  const rawThread =
    workingObj.narrativeThread && typeof workingObj.narrativeThread === 'object'
      ? (workingObj.narrativeThread as CineStudioV3NarrativeThread)
      : undefined;
  if (!migratedFrom && sanitizedParts.length >= 2 && !rawThread?.centralQuestion) {
    issues.push({
      severity: 'info',
      part: 0,
      segmentId: 'narrativeThread',
      code: 'MISSING_NARRATIVE_THREAD',
      message:
        'Falta "narrativeThread.centralQuestion" para fijar el hilo conductor entre todas las partes.',
      suggestedAction:
        'Define la pregunta central, tono y mapa de escenas clave ("keyScenesMap") para conectar el teaser inicial y las 3 partes.',
    });
  }

  const isLightweightResearchMode = sourceRef?.mode === 'lightweight_research';
  const srtOnlyLimitedMode =
    !isLightweightResearchMode &&
    (sourceRef?.mode === 'srt_only_limited' ||
      (verifiedShotsCount === 0 && unverifiedShotsCount > 0));

  if (isLightweightResearchMode) {
    issues.push({
      severity: 'info',
      part: 0,
      segmentId: 'verification',
      code: 'LIGHTWEIGHT_RESEARCH_MODE',
      message: `Flujo ligero sin paquete visual completo: ${verifiedShotsCount} plano(s) verificado(s) y ${unverifiedShotsCount} plano(s) por investigación externa / SRT.`,
      suggestedAction:
        'Opcionalmente usa la previsualización selectiva de segmentos antes de renderizar para verificar los planos clave.',
    });
  } else if (srtOnlyLimitedMode && unverifiedShotsCount > 0) {
    issues.push({
      severity: 'warning',
      part: 0,
      segmentId: 'verification',
      code: 'SRT_ONLY_UNVERIFIED_MODE',
      message: `${unverifiedShotsCount} plano(s) sin verificación visual (${verifiedShotsCount} verificado(s)).`,
      suggestedAction:
        'Puedes continuar directamente con el render selectivo o usar la previsualización selectiva opcional en los planos clave.',
    });
  }

  const beatTypeSet = new Set(declaredBeatsAll.map((b) => b.beatType));
  const storyCoverage: CineStudioV3StoryCoverageAudit = {
    semanticVerification: 'external_ai_declared_only',
    declaredBeatsCount: declaredBeatsAll.length,
    declaredBeatTypes: Array.from(beatTypeSet),
    hasPremise: beatTypeSet.has('premise') || beatTypeSet.has('inciting_incident'),
    hasConflict: beatTypeSet.has('conflict') || beatTypeSet.has('midpoint') || beatTypeSet.has('twist'),
    hasClimax: beatTypeSet.has('climax'),
    hasResolutionInLastPart,
    note:
      declaredBeatsAll.length > 0
        ? 'Cobertura basada exclusivamente en los storyBeats declarados por la IA externa (requiere revisión humana; el motor no valida semánticamente la trama).'
        : 'Sin storyBeats declarados por la IA externa; no es posible auditar la cobertura narrativa.',
  };

  if (sanitizedParts.length > 0 && declaredBeatsAll.length > 0 && !hasResolutionInLastPart) {
    issues.push({
      severity: 'warning',
      part: sanitizedParts[sanitizedParts.length - 1].part,
      segmentId: 'storyBeats',
      code: 'MISSING_DECLARED_RESOLUTION',
      message: 'La última parte no declara un beat de tipo "resolution" en storyBeats.',
      suggestedAction:
        'Asegura que la última parte cierre la historia real y decláralo en storyBeats.',
    });
  }

  // Block 2 & Block 4 QA warnings: detect mixed framing modes & voice accent mismatch
  const detectedFramingModes = new Set<string>();
  const globalFramingRaw =
    workingObj.style && typeof workingObj.style === 'object'
      ? (workingObj.style as CineStudioV3StyleConfig).framing
      : undefined;
  for (const sp of sanitizedParts) {
    for (const seg of sp.segments) {
      if (seg.type === 'clip') {
        if (seg.framing) detectedFramingModes.add(seg.framing);
      } else if (seg.type === 'narrator') {
        for (const v of seg.visuals) {
          if (v.framing) detectedFramingModes.add(v.framing);
        }
      }
    }
  }
  if (detectedFramingModes.size > 1) {
    issues.push({
      severity: 'warning',
      part: 0,
      segmentId: 'style.framing',
      code: 'MIXED_FRAMING_MODES',
      message: `El guion mezcla múltiples modos de encuadre (${Array.from(detectedFramingModes).join(', ')}). Esto provoca cambios visuales bruscos entre 9:16 y barras difuminadas.`,
      suggestedAction:
        `Usa "Normalizar encuadre global (${globalFramingRaw || ctx.expectedFraming || 'smart_crop'})" en un clic antes de renderizar.`,
    });
  }

  const effectiveScriptVoiceId =
    typeof voiceObj.voiceId === 'string' && voiceObj.voiceId.trim()
      ? voiceObj.voiceId.trim()
      : 'es-ES-AlvaroNeural';
  const expectedVariant =
    ctx.expectedDubbingVariant ||
    (typeof workingObj.language === 'string' &&
    (workingObj.language === 'es-ES' ||
      workingObj.language === 'es-LAT' ||
      workingObj.language === 'en-US' ||
      workingObj.language === 'en-GB')
      ? (workingObj.language as CineStudioDubbingVariant)
      : undefined);
  if (expectedVariant) {
    const compat = isVoiceVariantCompatible(effectiveScriptVoiceId, expectedVariant);
    if (!compat.compatible) {
      issues.push({
        severity: 'warning',
        part: 0,
        segmentId: 'voice.voiceId',
        code: 'VOICE_ACCENT_MISMATCH',
        message: `La voz del narrador (${effectiveScriptVoiceId}, ${compat.actualVariant}) no coincide con el idioma/acento configurado (${compat.expectedVariant}).`,
        suggestedAction:
          `Pulsa "Adaptar voz del narrador al acento de la película" para usar ${defaultVoiceForLang('ES', compat.expectedVariant)}.`,
      });
    }
  }

  // Validate optional root viralClips[] (up to 5 standalone viral scenes)
  const sanitizedViralClips: CineStudioV3ViralClip[] = [];
  if (Array.isArray(workingObj.viralClips)) {
    const rawClips = workingObj.viralClips.slice(0, 5);
    for (let vcIdx = 0; vcIdx < rawClips.length; vcIdx += 1) {
      const rawVc = rawClips[vcIdx];
      if (!rawVc || typeof rawVc !== 'object' || Array.isArray(rawVc)) continue;
      const vcObj = rawVc as Record<string, unknown>;
      const vcId =
        typeof vcObj.id === 'string' && vcObj.id.trim()
          ? vcObj.id.trim().slice(0, 64)
          : `viral_${vcIdx + 1}`;
      const rawRank = typeof vcObj.rank === 'number' ? Math.round(vcObj.rank) : vcIdx + 1;
      const clampedRank = Math.max(1, Math.min(5, rawRank)) as 1 | 2 | 3 | 4 | 5;
      const rank: 1 | 2 | 3 | 4 | 5 = clampedRank;
      const vcTitle = typeof vcObj.title === 'string' ? vcObj.title.trim().slice(0, 120) : `Escena Viral ${rank}`;
      const vcHook = typeof vcObj.hookTitle === 'string' ? vcObj.hookTitle.trim().slice(0, 120) : vcTitle;
      const rawCuts = Array.isArray(vcObj.cuts) ? vcObj.cuts : [];
      const cleanCuts: CineStudioV3ViralClipCut[] = [];
      let totalCutDurSec = 0;
      let prevCutStart = -1;

      for (const rawCut of rawCuts.slice(0, 12)) {
        if (!rawCut || typeof rawCut !== 'object' || Array.isArray(rawCut)) continue;
        const cObj = rawCut as Record<string, unknown>;
        const cs = parseV3TimestampToSec(cObj.start);
        const ce = parseV3TimestampToSec(cObj.end);
        if (cs === null || ce === null || ce <= cs) {
          issues.push({
            severity: 'error',
            part: 0,
            segmentId: vcId,
            code: 'INVALID_VIRAL_CLIP_CUT',
            message: `Corte inválido en "${vcId}" (start/end).`,
            suggestedAction: 'Define start y end válidos con end > start en cada corte de viralClips.',
          });
          continue;
        }
        if (
          typeof ctx.sourceDurationSec === 'number' &&
          ctx.sourceDurationSec > 0 &&
          (cs >= ctx.sourceDurationSec || ce > ctx.sourceDurationSec + 0.5)
        ) {
          issues.push({
            severity: 'error',
            part: 0,
            segmentId: vcId,
            timestamp: formatSecToTimestamp(cs),
            code: 'VIRAL_CLIP_OUT_OF_RANGE',
            message: `El corte de "${vcId}" supera la duración real del vídeo.`,
            suggestedAction: 'Ajusta el timestamp del clip viral dentro de la película.',
          });
        }
        if (prevCutStart >= 0 && cs + 0.5 < prevCutStart) {
          issues.push({
            severity: 'warning',
            part: 0,
            segmentId: vcId,
            timestamp: formatSecToTimestamp(cs),
            code: 'VIRAL_CLIP_NON_CHRONOLOGICAL_CUT',
            message: `Los cortes dentro de "${vcId}" retroceden en el tiempo.`,
            suggestedAction: 'Ordena los cortes cronológicamente dentro de cada escena viral.',
          });
        }
        prevCutStart = cs;
        const rate =
          typeof cObj.playbackRate === 'number' && Number.isFinite(cObj.playbackRate)
            ? Math.max(0.85, Math.min(1.25, cObj.playbackRate))
            : 1.04;
        totalCutDurSec += (ce - cs) / rate;
        const cutSceneId = typeof cObj.sceneId === 'string' && cObj.sceneId.trim() ? cObj.sceneId.trim() : undefined;
        cleanCuts.push({
          start: formatSecToTimestamp(cs),
          end: formatSecToTimestamp(ce),
          ...(cutSceneId ? { sceneId: cutSceneId } : {}),
          camera: normalizeCameraV3(cObj.camera),
          framing: normalizeFramingV3(cObj.framing),
          transition: normalizeTransitionV3(cObj.transition),
          ...(cObj.focus ? { focus: validateFocusBlock(cObj.focus, 0, vcId, formatSecToTimestamp(cs), issues) } : {}),
          playbackRate: rate,
          ...(typeof cObj.dialogue === 'string' && cObj.dialogue.trim()
            ? { dialogue: cObj.dialogue.trim().slice(0, 320) }
            : {}),
          verification: validateVerificationBlock(
            cObj.verification,
            cutSceneId,
            0,
            vcId,
            formatSecToTimestamp(cs),
            ctx,
            false,
            sourceRef?.mode,
            issues
          ),
        });
      }

      if (cleanCuts.length === 0) {
        issues.push({
          severity: 'error',
          part: 0,
          segmentId: vcId,
          code: 'VIRAL_CLIP_EMPTY_CUTS',
          message: `El clip viral "${vcId}" no tiene cortes válidos.`,
          suggestedAction: 'Añade al menos 1 corte válido en cuts[].',
        });
      } else if (totalCutDurSec < 40 || totalCutDurSec > 90) {
        issues.push({
          severity: 'error',
          part: 0,
          segmentId: vcId,
          code: 'VIRAL_CLIP_DURATION_OUTLIER',
          message: `El clip viral "${vcId}" dura ~${totalCutDurSec.toFixed(1)}s. Cada clip debe durar al menos 40 s y como máximo 90 s.`,
          suggestedAction: 'Amplía cuts[] con diálogo y acción reales hasta cubrir 40–90 s.',
        });
      }

      const rawIntro =
        vcObj.introNarrator && typeof vcObj.introNarrator === 'object' && !Array.isArray(vcObj.introNarrator)
          ? (vcObj.introNarrator as Record<string, unknown>)
          : undefined;
      const introText = typeof rawIntro?.text === 'string' ? rawIntro.text.trim().slice(0, 180) : '';
      const rawVcTk =
        vcObj.tiktok && typeof vcObj.tiktok === 'object' && !Array.isArray(vcObj.tiktok)
          ? (vcObj.tiktok as Record<string, unknown>)
          : undefined;
      const vcTkDesc = typeof rawVcTk?.description === 'string' ? rawVcTk.description.trim().slice(0, 280) : '';
      const vcTkTags = Array.isArray(rawVcTk?.hashtags)
        ? rawVcTk.hashtags.map((h) => String(h || '').trim()).filter((h) => HASHTAG_RE.test(h)).slice(0, 8)
        : [];
      const vcTkPinned = typeof rawVcTk?.pinnedComment === 'string' ? rawVcTk.pinnedComment.trim().slice(0, 220) : '';
      const vcTkReveal = typeof rawVcTk?.revealComment === 'string' ? rawVcTk.revealComment.trim().slice(0, 220) : '';

      sanitizedViralClips.push({
        id: vcId,
        rank,
        title: vcTitle,
        ...(typeof vcObj.viralAngle === 'string' && vcObj.viralAngle.trim()
          ? { viralAngle: vcObj.viralAngle.trim().slice(0, 180) }
          : {}),
        hookTitle: vcHook,
        ...(introText
          ? {
              introNarrator: {
                text: introText,
                emotion: normalizeEmotionV3(rawIntro?.emotion),
                ...(Array.isArray(rawIntro?.emphasisWords)
                  ? {
                      emphasisWords: rawIntro.emphasisWords
                        .map((w) => String(w || '').trim())
                        .filter(Boolean)
                        .slice(0, 5),
                    }
                  : {}),
              },
            }
          : {}),
        cuts: cleanCuts,
        ...(typeof vcObj.dialogueSummary === 'string' && vcObj.dialogueSummary.trim()
          ? { dialogueSummary: vcObj.dialogueSummary.trim().slice(0, 320) }
          : {}),
        endingMode:
          vcObj.endingMode === 'cliffhanger_cut' || vcObj.endingMode === 'fade_black'
            ? vcObj.endingMode
            : 'peak_cut',
        ...(rawVcTk && (vcTkDesc || vcTkTags.length > 0 || vcTkPinned)
          ? {
              tiktok: {
                description: vcTkDesc || vcTitle,
                hashtags: vcTkTags,
                pinnedComment: vcTkPinned || '¿Qué harías tú en esta escena?',
                ...(vcTkReveal ? { revealComment: vcTkReveal } : {}),
              },
            }
          : {}),
      });
    }
  }

  const rawExportObj =
    workingObj.export && typeof workingObj.export === 'object'
      ? (workingObj.export as CineStudioV3ExportConfig)
      : {};
  const rawAudioObj =
    workingObj.audio && typeof workingObj.audio === 'object'
      ? (workingObj.audio as CineStudioV3AudioConfig)
      : {};
  const resolvedExportProfile: CineStudioExportProfile =
    rawExportObj.exportProfile === 'classic' ||
    rawExportObj.exportProfile === 'viral_standard_75s' ||
    rawExportObj.exportProfile === 'viral_growth_55s'
      ? rawExportObj.exportProfile
      : 'viral_growth_55s';
  const resolvedEndingMode: CineStudioEndingMode =
    rawExportObj.endingMode === 'fade_black' ||
    rawExportObj.endingMode === 'seamless_loop' ||
    rawExportObj.endingMode === 'cliffhanger_cut'
      ? rawExportObj.endingMode
      : 'cliffhanger_cut';

  const hasErrors = issues.some((i) => i.severity === 'error');
  const assembledScript: CineStudioV3Script = {
    schemaVersion: '3.0',
    movie: movie || 'Película',
    ...(workingObj.year !== undefined ? { year: workingObj.year as string | number } : {}),
    language: (typeof workingObj.language === 'string'
      ? workingObj.language
      : 'es-ES') as CineStudioV3Script['language'],
    ...(rawThread ? { narrativeThread: rawThread } : {}),
    ...(sourceRef ? { sourceReference: sourceRef } : {}),
    ...(workingObj.style && typeof workingObj.style === 'object'
      ? { style: workingObj.style as CineStudioV3StyleConfig }
      : { style: { aspectRatio: '9:16', resolution: '720x1280', framing: 'blurred_background', safeZone: 'tiktok' } }),
    captions: {
      ...getDefaultCineStudioV3Captions(
        (captionsObj?.style as CineStudioV3CaptionsConfig['style']) ??
          (workingObj.style && typeof workingObj.style === 'object'
            ? ((workingObj.style as Record<string, unknown>).subtitlePreset ??
                (workingObj.style as Record<string, unknown>).captions) as CineStudioV3CaptionsConfig['style']
            : undefined)
      ),
      ...(captionsObj ? (captionsObj as CineStudioV3CaptionsConfig) : {}),
    },
    voice: {
      voiceId: 'es-ES-AlvaroNeural',
      style: 'storytelling',
      speed: 1.06,
      fitMode: 'adaptive',
      minAdaptRatio: 0.95,
      maxAdaptRatio: 1.12,
      ...voiceObj,
    },
    audio: {
      normalizeLUFS: -14,
      truePeakDb: -1.0,
      lufsTolerance: 1.0,
      originalDuringNarration: 0.06,
      originalDuringClips: 1.0,
      narratorVolume: 1.0,
      duckingAttackMs: 25,
      duckingReleaseMs: 280,
      clipPlaybackRate: 1.0,
      sfxEnabled: false,
      sfxVolume: 0.72,
      ...rawAudioObj,
    },
    export: {
      resolution: '720x1280',
      exportProfile: resolvedExportProfile,
      endingMode: resolvedEndingMode,
      qualityProfile: 'balanced',
      crf: 21,
      audioBitrateKbps: 160,
      fps: 30,
      separateParts: true,
      includeCombinedVideo: false,
      generateZip: true,
      includeQaReportInZip: true,
      showPartNumber: true,
      showMovieTitle: false,
      showProgressBar: true,
      hideMovieTitleInSeo: DEFAULT_CINESTUDIO_CONTENT_PLAN.hideMovieTitleInSeo,
      partBadgePosition: 'top_minimal',
      cliffhangerMode: 'metadata',
      ...rawExportObj,
    },
    retention: {
      hookMaxSec: 3.0,
      targetNarrationRatio: 0.7,
      targetClipRatio: 0.3,
      allowFlashforward: true,
      maxFlashforwardSec: 3.0,
      ...retentionObj,
    },
    qualityGate: {
      strictChronology: true,
      requireVerifiedFrames: false,
      allowUnverifiedFallback: true,
      maxBlackFrameSec: 0.8,
      maxFreezeSec: 1.5,
      maxSilenceSec: 1.8,
      ...qgObj,
    },
    parts: sanitizedParts,
    ...(sanitizedViralClips.length > 0 ? { viralClips: sanitizedViralClips } : {}),
  };

  return {
    valid: !hasErrors,
    schemaVersion: detectedVersion,
    ...(migratedFrom ? { migratedFrom } : {}),
    srtOnlyLimitedMode,
    script: hasErrors ? null : assembledScript,
    issues,
    stats: {
      partsCount: sanitizedParts.length,
      totalSegments: narratorSegments + clipSegments,
      narratorSegments,
      clipSegments,
      estimatedTotalDurationSec: Number(totalEstDur.toFixed(2)),
      estimatedNarratorDurationSec: Number(estimatedNarratorDurationSec.toFixed(2)),
      estimatedClipDurationSec: Number(estimatedClipDurationSec.toFixed(2)),
      narrationDurationRatio: Number(narrationRatio.toFixed(3)),
      clipDurationRatio: Number(clipRatio.toFixed(3)),
      verifiedShotsCount,
      unverifiedShotsCount,
      flashforwardCount,
    },
    storyCoverage,
  };
}

export function buildCineStudioV3MinimalExample(opts?: {
  title?: string;
  year?: string | number;
  lang?: 'ES' | 'LAT' | 'VOSE' | 'EN';
  dubbingVariant?: CineStudioDubbingVariant;
  voiceId?: string;
  framing?: CineStudioV2Framing;
  resolution?: '720x1280' | '1080x1920';
  exportProfile?: CineStudioExportProfile;
  endingMode?: CineStudioEndingMode;
  includeRecapParts?: boolean;
  includeViralClips?: boolean;
  captionPreset?: CineStudioSubtitlePreset;
  includeHookB?: boolean;
  hideMovieTitleInSeo?: boolean;
  targetPartDurationSec?: number;
  targetNarrationRatio?: number;
  targetClipRatio?: number;
  durationMs?: number;
  fps?: number;
  srtOffsetMs?: number;
  srtDriftRatio?: number;
  videoId?: string;
  videoHash?: string;
  sampleStartMs?: number;
  sampleSceneId?: string;
  sampleFrameId?: string;
  mode?: 'lightweight_research' | 'visual_pack' | 'srt_only_limited';
}): CineStudioV3Script {
  const effectiveVariant: CineStudioDubbingVariant = opts?.dubbingVariant
    || (opts?.lang === 'EN' ? 'en-US' : opts?.lang === 'LAT' ? 'es-LAT' : 'es-ES');
  const isEn = effectiveVariant.startsWith('en');
  const resolvedVoiceId =
    opts?.voiceId?.trim() || defaultVoiceForLang(opts?.lang || 'ES', effectiveVariant);
  const resolvedFraming: CineStudioV2Framing = opts?.framing || 'blurred_background';
  const resolvedRes = opts?.resolution || '720x1280';
  const exportProfile: CineStudioExportProfile =
    opts?.exportProfile ||
    (typeof opts?.targetPartDurationSec === 'number' && opts.targetPartDurationSec >= 65
      ? 'classic'
      : 'viral_growth_55s');
  const endingMode: CineStudioEndingMode =
    opts?.endingMode || (exportProfile === 'classic' ? 'fade_black' : 'cliffhanger_cut');
  const includeRecapParts = opts?.includeRecapParts !== false;
  const includeViralClips = opts?.includeViralClips !== false || !includeRecapParts;
  const includeHookB = opts?.includeHookB !== false && includeRecapParts;
  const hideMovieTitleInSeo = opts?.hideMovieTitleInSeo ?? DEFAULT_CINESTUDIO_CONTENT_PLAN.hideMovieTitleInSeo;
  const defaultPartDur =
    exportProfile === 'viral_growth_55s' ? 55 : exportProfile === 'viral_standard_75s' ? 75 : 75;
  const targetPartDur =
    typeof opts?.targetPartDurationSec === 'number' && Number.isFinite(opts.targetPartDurationSec)
      ? Math.max(40, Math.min(120, Math.round(opts.targetPartDurationSec)))
      : defaultPartDur;
  const narRatio =
    typeof opts?.targetNarrationRatio === 'number' && Number.isFinite(opts.targetNarrationRatio)
      ? Number(opts.targetNarrationRatio.toFixed(2))
      : exportProfile === 'viral_growth_55s'
        ? 0.8
        : 0.7;
  const clipRatio =
    typeof opts?.targetClipRatio === 'number' && Number.isFinite(opts.targetClipRatio)
      ? Number(opts.targetClipRatio.toFixed(2))
      : Number((1 - narRatio).toFixed(2));
  const durationMs =
    typeof opts?.durationMs === 'number' && Number.isFinite(opts.durationMs) && opts.durationMs >= 1000
      ? Math.round(opts.durationMs)
      : 5400000;
  const durationSec = durationMs / 1000;
  const realFps =
    typeof opts?.fps === 'number' && Number.isFinite(opts.fps) && opts.fps >= 12 && opts.fps <= 120
      ? Number(opts.fps.toFixed(3))
      : 24;
  const safeStartSec =
    typeof opts?.sampleStartMs === 'number' && Number.isFinite(opts.sampleStartMs)
      ? Math.max(0, Math.min(Math.max(0, durationSec - 10), opts.sampleStartMs / 1000))
      : Math.min(Math.max(0, durationSec * 0.05), Math.max(0, durationSec - 10));
  const shot1Start = safeStartSec;
  const shot1End = Math.min(durationSec - 0.5, shot1Start + Math.min(3.0, Math.max(1.4, durationSec * 0.2)));
  const shot2Start = Math.min(durationSec - 1.5, shot1End + 0.5);
  const shot2End = Math.min(durationSec - 0.2, shot2Start + Math.min(4.0, Math.max(1.2, durationSec * 0.2)));
  const viralStart = Math.min(Math.max(20, durationSec * 0.42), Math.max(22, durationSec - 26));
  const viralMid = Math.min(durationSec - 14, viralStart + 10);
  const viralEnd = Math.min(durationSec - 1, viralMid + 14);
  const sampleFrameId = opts?.sampleFrameId?.trim() || '';
  const effectiveMode: 'lightweight_research' | 'visual_pack' | 'srt_only_limited' =
    opts?.mode || (sampleFrameId ? 'visual_pack' : 'lightweight_research');
  const scene1 =
    effectiveMode === 'visual_pack' && opts?.sampleSceneId?.trim()
      ? opts.sampleSceneId.trim()
      : undefined;

  return {
    schemaVersion: '3.0',
    movie: opts?.title || (isEn ? 'Untitled Movie' : 'Película'),
    year: opts?.year || 2024,
    language: effectiveVariant,
    sourceReference: {
      ...(opts?.videoId ? { videoId: opts.videoId } : {}),
      ...(opts?.videoHash ? { videoHash: opts.videoHash } : {}),
      durationMs,
      fps: realFps,
      srtOffsetMs: typeof opts?.srtOffsetMs === 'number' ? Math.round(opts.srtOffsetMs) : 0,
      ...(typeof opts?.srtDriftRatio === 'number' ? { srtDriftRatio: Number(opts.srtDriftRatio.toFixed(6)) } : {}),
      mode: effectiveMode,
    },
    style: {
      aspectRatio: '9:16',
      resolution: resolvedRes,
      framing: resolvedFraming,
      colorGrade: 'topaz_4k_crisp',
      safeZone: 'tiktok',
    },
    captions: {
      ...getDefaultCineStudioV3Captions(opts?.captionPreset as CineStudioV3CaptionsConfig['style']),
      ...(opts?.captionPreset ? { style: opts.captionPreset } : {}),
    },
    voice: {
      voiceId: resolvedVoiceId,
      style: 'storytelling',
      speed: getRecommendedVoiceSpeedForProfile(exportProfile),
      fitMode: 'adaptive',
      minAdaptRatio: 0.95,
      maxAdaptRatio: 1.12,
    },
    retention: {
      hookMaxSec: 2.5,
      targetNarrationRatio: narRatio,
      targetClipRatio: clipRatio,
      allowFlashforward: true,
      maxFlashforwardSec: 3.0,
    },
    audio: {
      normalizeLUFS: -14,
      truePeakDb: -1.0,
      lufsTolerance: 1.0,
      originalDuringNarration: 0.06,
      originalDuringClips: 1.0,
      narratorVolume: 1.0,
      duckingAttackMs: 25,
      duckingReleaseMs: 280,
      clipPlaybackRate: 1.0,
      sfxEnabled: false,
      sfxVolume: 0.72,
    },
    export: {
      resolution: resolvedRes,
      exportProfile,
      endingMode,
      qualityProfile: 'balanced',
      crf: 21,
      audioBitrateKbps: 160,
      fps: 30,
      separateParts: true,
      includeCombinedVideo: false,
      generateZip: true,
      includeQaReportInZip: true,
      showPartNumber: true,
      showMovieTitle: false,
      showProgressBar: true,
      hideMovieTitleInSeo,
      cliffhangerMode: 'metadata',
    },
    parts: !includeRecapParts
      ? []
      : [
      {
        part: 1,
        hookTitle: isEn ? '30 SECONDS BEFORE THE TRAP SHUTS' : '30 SEGUNDOS ANTES DE CAER EN LA TRAMPA',
        ...(includeHookB
          ? {
              alternateHook: {
                hookTitle: isEn ? 'HE NEVER CHECKED THE LOCK' : 'JAMÁS MIRÓ QUIÉN CERRÓ LA PUERTA',
                text: isEn
                  ? 'He thought it was an easy paycheck until the vault door sealed from outside.'
                  : 'Creyó que sería un trabajo fácil, hasta que la bóveda se selló desde fuera.',
                emotion: 'tension',
                emphasisWords: isEn ? ['sealed'] : ['selló'],
                visuals: [
                  {
                    start: formatSecToTimestamp(shot1Start),
                    end: formatSecToTimestamp(Math.max(shot1Start + 1.4, shot1End)),
                    camera: 'slow_zoom_in',
                    framing: resolvedFraming,
                    transition: 'cut',
                    focus: { type: 'face', position: 'center', x: 0.5, y: 0.42 },
                    playbackRate: 1.0,
                    verification: {
                      status: 'research_inferred',
                      referenceIds: [],
                    },
                  },
                ],
              },
            }
          : {}),
        targetDuration: targetPartDur,
        storyBeats: [
          {
            beatType: 'premise',
            summary: isEn
              ? 'Opening hook and central stakes.'
              : 'Gancho inicial y presentación del conflicto.',
            segmentIds: ['p1_s1', 'p1_s2'],
          },
        ],
        segments: [
          {
            id: 'p1_s1',
            type: 'narrator',
            text: isEn
              ? 'When the countdown hits zero, one mistake costs every life inside.'
              : 'Cuando la cuenta atrás llega a cero, un solo error le cuesta la vida a todos.',
            emotion: 'intrigue',
            emphasisWords: isEn ? ['zero', 'mistake'] : ['cero', 'error'],
            beatLabel: isEn ? 'The Trap' : 'La trampa',
            calloutText: isEn ? '60 SECONDS' : '60 SEGUNDOS',
            visuals: [
              {
                start: formatSecToTimestamp(shot1Start),
                end: formatSecToTimestamp(Math.max(shot1Start + 0.5, shot1End)),
                ...(scene1 ? { sceneId: scene1 } : {}),
                camera: 'smart_follow',
                framing: resolvedFraming,
                transition: 'cut',
                visualIntent: isEn ? 'Opening action inferred from research + SRT' : 'Acción inicial deducida de investigación y SRT',
                focus: { type: 'person', position: 'center', x: 0.5, y: 0.45 },
                playbackRate: 1.0,
                verification: sampleFrameId
                  ? { status: 'frame_verified', referenceIds: [sampleFrameId] }
                  : {
                      status: 'research_inferred',
                      referenceIds: [],
                      note: isEn
                        ? 'Inferred from online research and SRT timestamps; not frame-inspected.'
                        : 'Deducido de investigación online y SRT; pendiente de previsualización selectiva opcional.',
                    },
              },
            ],
          },
          {
            id: 'p1_s2',
            type: 'clip',
            start: formatSecToTimestamp(shot2Start),
            end: formatSecToTimestamp(Math.max(shot2Start + 0.5, shot2End)),
            ...(scene1 ? { sceneId: scene1 } : {}),
            dialogue: isEn ? 'We are out of time.' : 'Se nos acaba el tiempo.',
            reason: isEn ? 'Key original dialogue line from SRT' : 'Frase clave con audio original del SRT',
            camera: 'static',
            framing: resolvedFraming,
            audioMode: 'original',
            focus: { type: 'two_subjects', position: 'center', x: 0.5, y: 0.45 },
            verification: {
              status: 'srt_inferred',
              referenceIds: [],
              note: isEn ? 'Exact SRT dialogue window without frame inspection.' : 'Ventana exacta del SRT sin fotograma inspeccionado.',
            },
          },
        ],
        cliffhanger: isEn
          ? 'And then the hidden alarm started ringing.'
          : 'Y justo entonces saltó la alarma oculta.',
        tiktok: {
          description: isEn
            ? 'One countdown decides who walks out alive. What would you do?'
            : 'Una cuenta atrás imposible que lo cambia todo. ¿Qué harías tú en su lugar?',
          hashtags: isEn
            ? ['#Movies', '#MovieRecap', '#Thriller', '#Cinema', '#FilmTok']
            : ['#Cine', '#Peliculas', '#Thriller', '#EscenasDeCine', '#ParaTi'],
          pinnedComment: isEn
            ? 'Comment if you want the movie title!'
            : '¿Adivinas qué película es? Escribe "NOMBRE" y te la dejo fijada abajo.',
          ...(hideMovieTitleInSeo
            ? {
                revealComment: isEn
                  ? `Movie: ${opts?.title || 'Untitled Movie'}`
                  : `Película: ${opts?.title || 'Película'}`,
              }
            : {}),
        },
      },
    ],
    ...(includeViralClips
      ? {
          viralClips: [
            {
              id: 'viral_1',
              rank: 1,
              title: isEn ? 'The Ultimatum Scene' : 'El ultimátum frente a frente',
              viralAngle: isEn
                ? 'Explosive confrontation with an instant reveal.'
                : 'Confrontación directa sin contexto previo necesario.',
              hookTitle: isEn ? 'HE ONLY HAD ONE CHANCE' : 'SOLO TENÍA UNA OPORTUNIDAD',
              introNarrator: {
                text: isEn
                  ? 'Three seconds before losing everything, he played his last card.'
                  : 'Tres segundos antes de perderlo todo, jugó su última carta.',
                emotion: 'tension',
                emphasisWords: isEn ? ['last'] : ['última'],
              },
              cuts: [
                {
                  start: formatSecToTimestamp(viralStart),
                  end: formatSecToTimestamp(Math.max(viralStart + 6, viralMid)),
                  camera: 'smart_follow',
                  framing: resolvedFraming,
                  transition: 'cut',
                  playbackRate: 1.04,
                  focus: { type: 'face', position: 'center', x: 0.5, y: 0.42 },
                  verification: { status: 'srt_inferred', referenceIds: [] },
                },
                {
                  start: formatSecToTimestamp(viralMid),
                  end: formatSecToTimestamp(Math.max(viralMid + 8, viralEnd)),
                  camera: 'slow_zoom_in',
                  framing: resolvedFraming,
                  transition: 'zoom_cut',
                  playbackRate: 1.04,
                  focus: { type: 'two_subjects', position: 'center', x: 0.5, y: 0.45 },
                  verification: { status: 'srt_inferred', referenceIds: [] },
                },
              ],
              endingMode: 'peak_cut',
              tiktok: {
                description: isEn
                  ? 'This dialogue gave everyone chills. Wait until the last line.'
                  : 'Esta escena heló a todo el cine. Espera a la última frase.',
                hashtags: isEn
                  ? ['#FilmClips', '#Thriller', '#MovieScene', '#Cinema', '#ForYou']
                  : ['#EscenasDePeliculas', '#Cine', '#Thriller', '#Peliculas', '#Viral'],
                pinnedComment: isEn
                  ? 'Would you have reacted the same way?'
                  : '¿Tú habrías reaccionado igual?',
                ...(hideMovieTitleInSeo
                  ? {
                      revealComment: isEn
                        ? `Movie: ${opts?.title || 'Untitled Movie'}`
                        : `Película: ${opts?.title || 'Película'}`,
                    }
                  : {}),
              },
            },
          ],
        }
      : {}),
  };
}

export interface BuildV3MasterPromptOptions {
  title: string;
  year?: string;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  partCount: number;
  includeRecapParts?: boolean;
  exportProfile?: CineStudioExportProfile;
  editingProfileId?: string;
  endingMode?: CineStudioEndingMode;
  captionPreset?: CineStudioSubtitlePreset;
  includeViralClips?: boolean;
  viralClipCount?: number;
  viralClipDurationSec?: number;
  includeHookB?: boolean;
  hideMovieTitleInSeo?: boolean;
  viralContextFiles?: string[];
  viralTrendsSummary?: string;
  performanceInsightsSummary?: string;
  customProfileSummary?: string;
  dialoguePeaks?: Array<{
    start: string;
    end: string;
    cueCount: number;
    sampleLines: string[];
  }>;
  targetPartDurationSec?: number;
  targetDurationMin?: number;
  lang: 'ES' | 'LAT' | 'VOSE' | 'EN';
  dubbingVariant?: CineStudioDubbingVariant;
  voiceId?: string;
  framing?: CineStudioV2Framing;
  targetNarrationRatio?: number;
  targetClipRatio?: number;
  spoilerFree?: boolean;
  resolution?: '720x1280' | '1080x1920';
  durationMs?: number;
  fps?: number;
  srtOffsetMs?: number;
  srtDriftRatio?: number;
  syncConfidence?: number;
  videoId?: string;
  videoHash?: string;
  sourceVideoUrl?: string | null;
  srtFileName?: string | null;
  hasVisualRefPack?: boolean;
  hasVisualReferencePack?: boolean;
  transcriberReady?: boolean;
  transcriberEngine?: 'whisper_http' | 'whisper_cpp' | 'ffmpeg_whisper' | 'audio_aligner_only';
  transcriberModel?: string | null;
  srtDialectWarning?: string;
  manifestSummary?: {
    scenesCount: number;
    framesCount: number;
    sheetsCount: number;
    files: string[];
  };
  screenplayContext?: {
    mode: 'A' | 'B' | 'C' | 'D';
    hasScreenplay: boolean;
    documentTypeLabel?: string;
    language?: string;
    sceneCount?: number;
    alignmentPercent?: number;
    deletedScenesCount?: number;
    modifiedDialoguesCount?: number;
    reorderedScenesCount?: number;
    addedSequencesCount?: number;
    relevanceScore?: number;
    sourceUrl?: string;
    referenceOnly?: boolean;
  };
}

function isLoopbackHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '0.0.0.0' ||
    clean === '::1' ||
    clean.endsWith('.local')
  );
}

/**
 * Ensures a video link included in external AI prompts/packs uses a public reachable origin.
 * Rewrites relative `/api/...` or loopback (`127.0.0.1`/`localhost`) URLs to `publicOrigin` when provided,
 * and returns `null` rather than emitting an unreachable local-only URL.
 */
export function resolvePublicSourceVideoUrl(
  rawUrl?: string | null,
  publicOrigin?: string | null
): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  let cleanOrigin = '';
  if (publicOrigin) {
    try {
      const originParsed = new URL(publicOrigin.trim());
      if (
        (originParsed.protocol === 'https:' || originParsed.protocol === 'http:') &&
        !isLoopbackHost(originParsed.hostname)
      ) {
        cleanOrigin = originParsed.origin;
      }
    } catch {
      cleanOrigin = '';
    }
  }

  if (trimmed.startsWith('/')) {
    return cleanOrigin ? `${cleanOrigin}${trimmed}` : null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (isLoopbackHost(parsed.hostname)) {
      return cleanOrigin ? `${cleanOrigin}${parsed.pathname}${parsed.search}` : null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface ExternalSourceVideoUrlOptions {
  pageUrl?: string | null;
  sourceUrl?: string | null;
  movidyUrl?: string | null;
  gnulaUrl?: string | null;
  vestUrl?: string | null;
  publicOrigin?: string | null;
}

const CREDENTIALED_STREAM_RE =
  /(?:\/(?:live|movie|series)\/[^/?#]+\/[^/?#]+\/|[?&](?:username|password)=)/i;
const PROXY_PATH_RE =
  /^\/api\/(?:hls-proxy|mp4-proxy|stream-proxy|providers|belix|xtream|iptv|dvb-live)\b/i;
const UNWRAPPABLE_PROXY_PATH_RE =
  /^\/api\/(?:hls-proxy|mp4-proxy|stream-proxy)\b/i;

function sanitizeDirectExternalUrl(raw?: string | null): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (isLoopbackHost(parsed.hostname)) return null;
    if (PROXY_PATH_RE.test(parsed.pathname)) return null;
    if (CREDENTIALED_STREAM_RE.test(`${parsed.pathname}${parsed.search}`)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function unwrapProxyStreamUrl(raw?: string | null): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = trimmed.startsWith('/')
      ? new URL(trimmed, 'http://placeholder.invalid')
      : new URL(trimmed);
    if (!UNWRAPPABLE_PROXY_PATH_RE.test(parsed.pathname)) return null;
    const inner = parsed.searchParams.get('url') || parsed.searchParams.get('target');
    return sanitizeDirectExternalUrl(inner);
  } catch {
    return null;
  }
}

/**
 * Resolves the best external video link to share with an external AI:
 * 1) Selected source's clean catalog page (`pageUrl`: Movidy, Gnula, SeriesMetro, Vest, etc.)
 * 2) Movie catalog external URLs (`movidyUrl`, `gnulaUrl`, `vestUrl`)
 * 3) Selected source's embed/hoster `sourceUrl`
 * 4) Unwrapped direct stream URL from `/api/hls-proxy|mp4-proxy|stream-proxy?url=...`
 * 5) Non-loopback, non-credentialed public URL fallback.
 * Never returns `127.0.0.1`/`localhost` or Xtream username/password URLs.
 */
export function resolveExternalSourceVideoUrl(
  rawUrl?: string | null,
  opts?: ExternalSourceVideoUrlOptions
): string | null {
  const preferredCandidates = [
    opts?.pageUrl,
    opts?.movidyUrl,
    opts?.gnulaUrl,
    opts?.vestUrl,
    opts?.sourceUrl,
  ];
  for (const cand of preferredCandidates) {
    const safe = sanitizeDirectExternalUrl(cand);
    if (safe) return safe;
  }

  const unwrapped = unwrapProxyStreamUrl(rawUrl);
  if (unwrapped) return unwrapped;

  const publicUrl = resolvePublicSourceVideoUrl(rawUrl, opts?.publicOrigin);
  if (!publicUrl) return null;
  if (CREDENTIALED_STREAM_RE.test(publicUrl)) return null;
  return publicUrl;
}

/**
 * Deterministic template interpolation for the external AI Master Prompt V3.1.
 * Generates both: (1) high-retention viral recap parts (with Hook A & Hook B), and
 * (2) Top 3 standalone viral scene clips anchored to real SRT dialogue peaks.
 * Zero internal generative AI calls.
 */
export function buildCineStudioV3MasterPrompt(opts: BuildV3MasterPromptOptions): string {
  const targetLangCode: CineStudioDubbingVariant = opts.dubbingVariant
    || (opts.lang === 'EN' ? 'en-US' : opts.lang === 'LAT' ? 'es-LAT' : 'es-ES');
  const isEn = targetLangCode.startsWith('en');
  const targetVoiceId =
    opts.voiceId?.trim() || defaultVoiceForLang(opts.lang, targetLangCode);
  const resolvedFraming: CineStudioV2Framing = opts.framing || 'blurred_background';
  const resolution = opts.resolution || '720x1280';
  const exportProfile: CineStudioExportProfile =
    opts.exportProfile ||
    (typeof opts.targetPartDurationSec === 'number' && opts.targetPartDurationSec >= 65
      ? 'classic'
      : 'viral_growth_55s');
  const includeRecapParts = opts.includeRecapParts !== false;
  const includeViralClips = opts.includeViralClips !== false;
  const viralClipCount = includeViralClips
    ? Math.max(1, Math.min(5, Math.round(opts.viralClipCount ?? 3)))
    : 0;
  const viralClipTargetSec = Math.max(
    18,
    Math.min(90, Math.max(40, Math.round(opts.viralClipDurationSec ?? DEFAULT_CINESTUDIO_CONTENT_PLAN.viralClipDurationSec)))
  );
  const includeHookB = opts.includeHookB !== false && includeRecapParts;
  const hideMovieTitleInSeo = opts.hideMovieTitleInSeo ?? DEFAULT_CINESTUDIO_CONTENT_PLAN.hideMovieTitleInSeo;
  const partCount = includeRecapParts
    ? Math.max(
        1,
        Math.min(6, opts.partCount || DEFAULT_CINESTUDIO_CONTENT_PLAN.partCount)
      )
    : 0;

  const profileDefaults =
    exportProfile === 'viral_growth_55s'
      ? {
          minPartSec: 55,
          maxPartSec: 63,
          defaultPartSec: 55,
          defaultNarRatio: 0.8,
          voiceSpeed: getRecommendedVoiceSpeedForProfile('viral_growth_55s'),
          endingMode: (opts.endingMode || 'cliffhanger_cut') as CineStudioEndingMode,
        }
      : exportProfile === 'viral_standard_75s'
        ? {
            minPartSec: 65,
            maxPartSec: 85,
            defaultPartSec: 75,
            defaultNarRatio: 0.72,
            voiceSpeed: getRecommendedVoiceSpeedForProfile('viral_standard_75s'),
            endingMode: (opts.endingMode || 'cliffhanger_cut') as CineStudioEndingMode,
          }
        : {
            minPartSec: 60,
            maxPartSec: 95,
            defaultPartSec: 75,
            defaultNarRatio: 0.7,
            voiceSpeed: getRecommendedVoiceSpeedForProfile('classic'),
            endingMode: (opts.endingMode || 'fade_black') as CineStudioEndingMode,
          };

  const rawPartSec =
    typeof opts.targetPartDurationSec === 'number' && Number.isFinite(opts.targetPartDurationSec)
      ? opts.targetPartDurationSec
      : profileDefaults.defaultPartSec;
  const partDurSec = Math.max(
    40,
    Math.min(120, Math.round(rawPartSec))
  );
  const targetNarRatioVal = opts.targetNarrationRatio ?? profileDefaults.defaultNarRatio;
  const targetNarPct = Math.round(targetNarRatioVal * 100);
  const targetClipPct = 100 - targetNarPct;
  const partBudget = computeCineStudioPartDurationBudget({
    targetDurationSec: partDurSec,
    targetNarrationRatio: targetNarRatioVal,
    voiceSpeed: profileDefaults.voiceSpeed,
    language: targetLangCode,
    exportProfile,
  });
  const hasRefPack = Boolean(opts.hasVisualRefPack ?? opts.hasVisualReferencePack);
  const workLabel =
    opts.mediaType === 'tv' && opts.season && opts.episode
      ? `"${opts.title}" (T${opts.season}E${opts.episode}${opts.year ? `, ${opts.year}` : ''})`
      : `"${opts.title}"${opts.year ? ` (${opts.year})` : ''}`;
  const durationLabel = opts.durationMs ? formatMsToTimestamp(opts.durationMs) : 'ver movie_metadata.json';
  const spCtx = opts.screenplayContext;
  const hasScreenplay = Boolean(spCtx?.hasScreenplay);
  const effectiveMode = spCtx?.mode || (hasRefPack ? (hasScreenplay ? 'A' : 'C') : hasScreenplay ? 'B' : 'C');
  const viralFilesExtra = Array.isArray(opts.viralContextFiles) && opts.viralContextFiles.length > 0
    ? opts.viralContextFiles.map((f) => `  - ${f}`)
    : [];
  const filesList = opts.manifestSummary?.files?.length
    ? opts.manifestSummary.files.map((f) => `  - ${f}`).join('\n')
    : hasRefPack
      ? '  - README.md\n  - manifest.json\n  - movie_metadata.json\n  - scene_index.json\n  - frame_index.json\n  - coverage_report.json\n  - subtitles.srt\n  - contact_sheets/sheet_001.jpg (+)\n  - JSON_V3_SCHEMA.json\n  - example_v3.json'
      : [
          '  - README.md',
          '  - manifest.json',
          '  - movie_metadata.json (title, year, duration, FPS, SRT offset, dialoguePeaks[])',
          `  - ${opts.srtFileName || 'subtitles.srt'} (complete timestamped subtitles)`,
          ...(hasScreenplay
            ? [
                '  - screenplay/screenplay_clean.md & screenplay_metadata.json',
                '  - screenplay/screenplay_alignment.json & scene_context.json',
                '  - research/character_index.json & narrative_timeline.json',
                '  - qa/alignment_report.json & source_quality_report.json',
              ]
            : ['  - qa/source_quality_report.json']),
          ...viralFilesExtra,
          '  - JSON_V3_SCHEMA.json',
          '  - example_v3.json',
        ].join('\n');

  const peaksList =
    Array.isArray(opts.dialoguePeaks) && opts.dialoguePeaks.length > 0
      ? opts.dialoguePeaks
          .slice(0, 12)
          .map(
            (pk, idx) =>
              `  ${idx + 1}. [${pk.start} -> ${pk.end}] (${pk.cueCount} cues): ${pk.sampleLines.slice(0, 2).join(' / ')}`
          )
          .join('\n')
      : '';

  const minimalJson = JSON.stringify(
    buildCineStudioV3MinimalExample({
      title: opts.title,
      year: opts.year,
      lang: opts.lang,
      dubbingVariant: targetLangCode,
      voiceId: targetVoiceId,
      framing: resolvedFraming,
      resolution,
      exportProfile,
      endingMode: profileDefaults.endingMode,
      includeRecapParts,
      includeViralClips,
      captionPreset: opts.captionPreset,
      includeHookB,
      hideMovieTitleInSeo,
      targetPartDurationSec: partDurSec,
      targetNarrationRatio: targetNarPct / 100,
      targetClipRatio: targetClipPct / 100,
      durationMs: opts.durationMs,
      fps: opts.fps,
      srtOffsetMs: opts.srtOffsetMs,
      srtDriftRatio: opts.srtDriftRatio,
      videoId: opts.videoId,
      videoHash: opts.videoHash,
      mode: hasRefPack ? 'visual_pack' : 'lightweight_research',
    }),
    null,
    2
  );

  const screenplayBlockEn = hasScreenplay
    ? [
        `## SCREENPLAY & SCENE CONTEXT AVAILABLE (${spCtx?.documentTypeLabel || 'Screenplay'} · Mode ${effectiveMode})`,
        `- Source language: ${spCtx?.language || 'unknown'} | Relevance score: ${spCtx?.relevanceScore ?? 'N/A'}/100 | Scenes: ${spCtx?.sceneCount ?? 0} | SRT alignment: ${spCtx?.alignmentPercent ?? 0}%.`,
        spCtx?.referenceOnly
          ? `- Reference-only screenplay link: ${spCtx.sourceUrl || 'see screenplay/screenplay_sources.json'} (full text omitted due to provider restrictions).`
          : `- Files attached under \`screenplay/\` (\`screenplay_clean.md\`, \`screenplay_alignment.json\`, \`scene_context.json\`) and \`research/\` (\`character_index.json\`, \`narrative_timeline.json\`).`,
        `- Script-vs-final-cut diffs detected: ${spCtx?.deletedScenesCount ?? 0} deleted scene(s), ${spCtx?.modifiedDialoguesCount ?? 0} modified dialogue(s), ${spCtx?.reorderedScenesCount ?? 0} reordered scene(s), ${spCtx?.addedSequencesCount ?? 0} added sequence(s).`,
        `- **Authority hierarchy (MANDATORY):** Screenplay = narrative/action context (NOT proof a scene stayed identical in the final film). Subtitles (\`.srt\`) = primary timing anchor. Real video frames = highest visual authority.`,
        ``,
      ].join('\n')
    : '';

  const screenplayBlockEs = hasScreenplay
    ? [
        `## GUION Y CONTEXTO CINEMATOGRÁFICO DISPONIBLE (${spCtx?.documentTypeLabel || 'Guion'} · Modo ${effectiveMode})`,
        `- Idioma del guion: ${spCtx?.language || 'desconocido'} | Relevancia: ${spCtx?.relevanceScore ?? 'N/D'}/100 | Escenas: ${spCtx?.sceneCount ?? 0} | Alineación con SRT: ${spCtx?.alignmentPercent ?? 0}%.`,
        spCtx?.referenceOnly
          ? `- Referencia sin texto completo por restricciones del proveedor: ${spCtx.sourceUrl || 'ver screenplay/screenplay_sources.json'}.`
          : `- Archivos en \`screenplay/\` (\`screenplay_clean.md\`, \`screenplay_alignment.json\`, \`scene_context.json\`) y \`research/\` (\`character_index.json\`, \`narrative_timeline.json\`).`,
        `- Diferencias detectadas guion ↔ montaje final: ${spCtx?.deletedScenesCount ?? 0} escena(s) eliminada(s), ${spCtx?.modifiedDialoguesCount ?? 0} diálogo(s) modificado(s), ${spCtx?.reorderedScenesCount ?? 0} cambio(s) de orden, ${spCtx?.addedSequencesCount ?? 0} secuencia(s) añadida(s).`,
        `- **Jerarquía de fuentes (OBLIGATORIA):** El guion es contexto narrativo (NO prueba de que la escena sea idéntica en la película final). Los subtítulos (\`.srt\`) son la referencia temporal principal. Los fotogramas reales son la referencia visual de mayor confianza.`,
        ``,
      ].join('\n')
    : '';

  const viralStudioBlockEn =
    opts.viralTrendsSummary || opts.performanceInsightsSummary || opts.customProfileSummary || opts.editingProfileId
      ? [
          `## VIRAL STUDIO REAL DATA CONTEXT (USE FOR HOOKS, PACING & SEO)`,
          opts.editingProfileId ? `- Active Editing Profile: ${opts.editingProfileId} | Caption Preset: ${opts.captionPreset || 'viral_karaoke'} | Ending Mode: ${profileDefaults.endingMode}.` : '',
          opts.customProfileSummary ? `- Analyzed Reference Profile: ${opts.customProfileSummary}` : '',
          opts.viralTrendsSummary ? `- Live Real Trends: ${opts.viralTrendsSummary}` : '',
          opts.performanceInsightsSummary ? `- Real Account Performance Winners: ${opts.performanceInsightsSummary}` : '',
          viralFilesExtra.length > 0 ? `- Read attached Viral Studio JSON files (\`viral_trends.json\`, \`editing_profiles.json\`, \`retention_guidelines.json\`, \`caption_presets.json\`, \`performance_insights.json\`) and apply them directly to hooks, pacing, captions.style, and TikTok SEO.` : '',
          ``,
        ]
          .filter(Boolean)
          .join('\n')
      : '';

  const viralStudioBlockEs =
    opts.viralTrendsSummary || opts.performanceInsightsSummary || opts.customProfileSummary || opts.editingProfileId
      ? [
          `## DATOS REALES DE VIRAL STUDIO (APLICAR EN GANCHOS, RITMO Y SEO)`,
          opts.editingProfileId ? `- Perfil de edición activo: ${opts.editingProfileId} | Subtítulos: ${opts.captionPreset || 'viral_karaoke'} | Cierre: ${profileDefaults.endingMode}.` : '',
          opts.customProfileSummary ? `- Perfil de referencia analizado: ${opts.customProfileSummary}` : '',
          opts.viralTrendsSummary ? `- Tendencias reales detectadas: ${opts.viralTrendsSummary}` : '',
          opts.performanceInsightsSummary ? `- Formatos ganadores reales de tu cuenta: ${opts.performanceInsightsSummary}` : '',
          viralFilesExtra.length > 0 ? `- Consulta los archivos adjuntos de Viral Studio (\`viral_trends.json\`, \`editing_profiles.json\`, \`retention_guidelines.json\`, \`caption_presets.json\`, \`performance_insights.json\`) e incorpora sus patrones técnicos, tendencias y estilo de subtítulos en el JSON V3.` : '',
          ``,
        ]
          .filter(Boolean)
          .join('\n')
      : '';

  const deliverableSummaryEn = includeRecapParts && includeViralClips
    ? `${partCount} recap parts (MINIMUM ${partBudget.minDurationSec}s each · target ${partBudget.idealMinSec}–${partBudget.idealMaxSec}s) + ${viralClipCount} standalone viral clips (~${viralClipTargetSec}s each)`
    : includeRecapParts
      ? `${partCount} recap parts (MINIMUM ${partBudget.minDurationSec}s each · target ${partBudget.idealMinSec}–${partBudget.idealMaxSec}s) ONLY (omit viralClips)`
      : `${viralClipCount} standalone viral clips (~${viralClipTargetSec}s each) ONLY (set "parts": [])`;

  const deliverableSummaryEs = includeRecapParts && includeViralClips
    ? `${partCount} partes de resumen (MÍNIMO ${partBudget.minDurationSec}s c/u · objetivo ${partBudget.idealMinSec}–${partBudget.idealMaxSec}s) + ${viralClipCount} clips virales independientes (~${viralClipTargetSec}s c/u)`
    : includeRecapParts
      ? `SOLO ${partCount} partes de resumen (MÍNIMO ${partBudget.minDurationSec}s c/u · objetivo ${partBudget.idealMinSec}–${partBudget.idealMaxSec}s) (omite viralClips)`
      : `SOLO ${viralClipCount} clips virales independientes (~${viralClipTargetSec}s c/u) (devuelve "parts": [] y completa "viralClips": [...])`;

  const numberRules = (rules: string[]): string[] => {
    let idx = 0;
    return rules.filter(Boolean).map((rule) => {
      idx += 1;
      return `${idx}. ${rule}`;
    });
  };

  if (isEn) {
    const enRules = numberRules([
      `**PHASE 1 — MANDATORY INTERNET RESEARCH (IDENTIFY & INNOVATE VIRAL MOMENTS)**:\n   - Before writing a single JSON line, use web search (when available in your environment) to investigate ${workLabel}:\n     - **Real plot, twists & ending**: search \`"${opts.title}" plot summary ending explained\` to confirm exact character names, key prices/timers/bets/stakes, causal chain, and real ending. Introduce every character on first mention.\n     - **Identify & Innovate proven viral scenes**: search \`"${opts.title}" best scene TikTok\`, \`"${opts.title}" viral scene\`, and \`"${opts.title}" IMDb quotes\` (filter mentally for the **most viewed / most liked** clips and quotes) to pinpoint the exact 3–5 moments audiences actually replay and share — then **INNOVATE** with a sharper, contrarian Purple-Cow angle instead of copying generic recap openings.\n     - **Audience debate hook**: identify the #1 moral dilemma, fan theory, or shocking choice viewers argue about in comments, and turn it into your \`tiktok.pinnedComment\` debate CTA.`,
      `**PHASE 2 — MILLIMETER .SRT CROSS-ANCHORING (ZERO CUT WORDS, ZERO MISMATCHED B-ROLL)**:\n   - Take every viral scene and key beat found in Phase 1 and locate its **EXACT spoken cue** inside the attached \`.srt\` (or \`subtitles_aligned.srt\` when present).\n   - Copy timestamps verbatim (\`HH:MM:SS.mmm\`) and add **+0.25s pre-roll BEFORE the first word** and **+0.35s post-roll AFTER the last word** on every \`"clip"\` and \`viralClips[].cuts[]\` so actors are NEVER cut mid-word or mid-sentence.\n   - Anchor EVERY narrator segment's \`visuals[]\` to the exact timestamp window in the \`.srt\` where that event happens (zero random B-roll, zero black fades, zero studio logos, zero credits). Populate \`narrativeThread.keyScenesMap[]\` with these verified anchor timestamps.\n   - **Strict Honest Verification**: ${hasRefPack ? 'Cite only inspected frameIds for "frame_verified".' : `Set "sourceReference.mode": "lightweight_research" and mark shots honestly as "research_inferred", "srt_inferred", or "unverified" with "referenceIds": []. NEVER invent frameIds or sceneIds.`}`,
      includeRecapParts
        ? `**1.7-SECOND SCROLL RULE ("SHOW, DON'T TELL") + PURPLE COW OPEN LOOP**:\n   - Viewers scroll every **1.7 seconds** on TikTok/Reels: Part 1..${partCount} MUST drop straight into irreversible action, conflict, or a bizarre Purple-Cow dilemma at \`0.0s\` (\`pX_s1\` <= 2.2s spoken, 6–9 words, \`visuals[0]\` <= 1.7s; **SHOW, DON'T TELL** — BANNED clichés: "In this movie...", "Today we recap...", "Everything starts when...", announcing what you will do, studio logos, or black frames). Include **2 distinct visuals in \`pX_s1.visuals\`** + a crisp uppercase \`hookTitle\` (<= 48 chars).\n   - **WATCH-TIME OPEN LOOP (DELAYED PAYOFF)**: Open an unresolved curiosity question in \`0–1.7s\` and deliberately withhold the full answer until the final 20% of the part (or the Part 2 cliffhanger) so viewers stay watching to the end.\n   - **LIVE CHAPTER DOTS & MICRO-CALLOUT CHIPS**: Add a concise 2–4 word \`beatLabel\` (e.g. \`"The Impossible Bet"\`, \`"The Hidden Camera"\`, \`"The Twist"\`) on key segments for CineStudio's live progress dots HUD, and optional 1–3 word \`calloutText\` (e.g. \`"48 HOURS"\`, \`"$10 MILLION"\`, \`"100%"\`) ONLY on true numeric stakes or shock reversals.`
        : `**CLIPS-ONLY MODE**: Set \`"parts": []\` and focus 100% of your output on \`viralClips[]\` (${viralClipCount} high-impact standalone scenes).`,
      includeHookB
        ? `**MANDATORY A/B TEST HOOK (\`alternateHook\`)**: Every part MUST include \`alternateHook\` (\`hookTitle\`, \`text\` <= 2.8s, \`emotion\`, \`emphasisWords\`, \`visuals\`) offering a DIFFERENT psychological angle (e.g., curiosity mystery vs ironic threat/dilemma).`
        : '',
      includeRecapParts
        ? `**STRICT MINIMUM DURATION (>= ${partBudget.minDurationSec}s/part · target ${partBudget.idealMinSec}–${partBudget.idealMaxSec}s) & 2–3s VISUAL RESET PACING (${targetNarPct}% narration / ${targetClipPct}% explosive original clips · WORD BUDGET ${partBudget.minWords}–${partBudget.maxWords} words/part at ~${partBudget.wordsPerSec} words/s)**:\n   - HARD FLOOR: Every part MUST render to AT LEAST **${partBudget.minDurationSec}s** (aim for **${partBudget.idealMinSec}–${partBudget.idealMaxSec}s**, NEVER under ${partBudget.minDurationSec}s). Write **${partBudget.minWords}–${partBudget.maxWords} spoken narrator words per part** (~${partBudget.narrationTargetSec}s narration) + **~${partBudget.clipTargetSec}s of original clips**.\n   - VISUAL COVERAGE RULE: For EVERY \`narrator\` segment, the sum of its \`visuals[]\` durations MUST be >= \`words / ${partBudget.wordsPerSec} + 0.4s\`, and total \`sum(visuals[]) + sum(clips)\` per part MUST be >= **${partBudget.minDurationSec}s** (otherwise the engine compresses audio or shortens the edit!). Keep each visual shot 1.8–3.2s for continuous pattern interrupts and escalate tension with a micro-payoff every 10–15s.\n   - Narrator sentences ("The Wizard, Not the Wand"): human storytelling voice in active cause-and-effect ("but", "right when", "until"), zero Wikipedia filler ("then", "afterwards") and ZERO AI clichés ("little did he know", "an unexpected twist", "nothing would ever be the same").\n   - Original \`"clip"\` blocks: 2–4 per part, explosive **3.0–5.0s** lines (at natural 1.0x \`clipPlaybackRate\`) anchored STRICTLY to real timestamps copied from the attached \`.srt\` (complete SRT sentences with ~0.25s lead-in and ~0.35s tail, NO dead silence). Narrator sets up the tension/irony and the actor delivers the punchline — NEVER let a clip repeat what the narrator just said.`
        : '',
      includeRecapParts
        ? `**STRICT MONOTONIC CHRONOLOGY**: Never jump backward > 0.5s outside the opening teaser (\`p1_s1\`/\`p1_s2\` with \`isFlashforward: true\`, <= 3.0s).`
        : '',
      includeRecapParts
        ? profileDefaults.endingMode === 'seamless_loop'
          ? `**SEAMLESS REWATCH LOOP & CLIFFHANGERS**: Craft the closing narrator sentence of each part so it flows grammatically right back into the opening hook (driving rewatch loops), cutting on peak tension${opts.spoilerFree ? ' without spoiling the final twist' : ''}.`
          : `**RAZOR-SHARP CLIFFHANGERS & ENDING**: End Parts 1..${Math.max(1, partCount - 1)} on an intense open cliffhanger; ${opts.spoilerFree ? `close Part ${partCount} on peak tension without spoiling the final ending.` : `close Part ${partCount} with the real ending.`}`
        : '',
      includeViralClips
        ? `**MANDATORY TOP ${viralClipCount} STANDALONE VIRAL CLIPS (\`viralClips[]\`)**: Prioritize the ${viralClipCount} most **internet-famous, iconic, shocking, high-tension, or emotional** scenes you uncovered in Phase 1 research, cross-anchored to exact \`.srt\` cues with a complete mini-arc (instant conflict -> escalation -> punchline/twist -> cut on peak impact). Use \`dialoguePeaks\` above as helpful anchors and copy exact timestamps from the \`.srt\` (adding ~0.25s lead-in and ~0.35s tail so zero words are cut) — **do NOT pick boring office meetings, pure music montages, or flat exposition**. Each clip is **at least 40 seconds** (target ~${viralClipTargetSec}s), starts *in media res* (zero slow silence), includes a punchy uppercase \`hookTitle\` + a crisp **<=2.2s \`introNarrator\`** ONLY when instant context multiplies the payoff (otherwise keep it ultra-short) + tight \`cuts[]\` (natural 1.0x playback) + full TikTok SEO.`
        : '',
      hideMovieTitleInSeo
        ? `**ANTI-SPOILER COMMENT-BAIT SEO**: Do NOT put the movie title inside \`tiktok.description\` or \`hookTitle\`. Put a curiosity/debate CTA in \`tiktok.pinnedComment\` (e.g. "Ask for the name below") and reveal the exact movie title inside \`tiktok.revealComment\`.`
        : `**TIKTOK SEARCH SEO**: Naturally include the movie title + genre hook in \`tiktok.description\` (<=280 chars), 5–8 valid \`#hashtags\`, and a debate-triggering \`pinnedComment\` on every part and viral clip.`,
      `**SAFE-ZONE CAPTIONS & CINEMATIC FRAMING**: Set \`captions.style\` to \`"${opts.captionPreset || 'viral_karaoke'}"\` inside TikTok safe zone, and use \`"${resolvedFraming}"\` in style and visuals.`,
      opts.transcriberReady === true
        ? opts.transcriberEngine === 'whisper_http'
          ? `**WHISPER HTTP ACTIVE (${opts.transcriberModel || 'small'}) — AUDIO SYNC HANDLED BY CINESTUDIO**: CineStudio Pro confirmed its Whisper.cpp HTTP microservice is online. Your role is to research the movie online, craft the script, and select exact spoken scene cuts anchored to the \`.srt\` (avoid dead silence, pure music montages, or black frames). CineStudio Pro executes the edit and Whisper synchronizes voices and word-level karaoke subtitles automatically. Brief \`dialogue\`/\`subtitleText\` hints are optional backup.`
          : `**DIRECT AUDIO SUBTITLING ENGINE (WHISPER ACTIVE)**: CineStudio Pro has Whisper active on the server and will automatically transcribe original clip audio word-by-word. For \`"clip"\` blocks and \`viralClips[].cuts[]\`, prioritize **exact high-impact moment timestamps** from the \`.srt\` (avoid black frames or dead silence); brief hints in \`dialogue\`/\`subtitleText\` are enough as fallback.`
        : opts.transcriberReady === false
          ? `**AUDIO-ALIGNED SUBTITLING (WHISPER OFFLINE — PROVIDE DIALOGUE HINTS)**: Whisper is NOT currently reachable on this server, so original clip subtitles fall back to calibrated SRT cues or concise \`dialogue\`/\`subtitleText\` lines aligned to detected speech windows. Include **accurate short \`dialogue\`/\`subtitleText\` lines** on every \`"clip"\` and \`viralClips[].cuts[]\` alongside exact timestamps (never use \`"..."\` placeholders).`
          : `**DIRECT AUDIO SUBTITLING ENGINE (AUTO-SYNC)**: CineStudio Pro automatically transcribes original clip audio (when Whisper HTTP is confirmed online) or aligns word-by-word captions to calibrated SRT cues and real speech windows. Prioritize **exact high-impact moment timestamps** from the \`.srt\` and concise \`dialogue\`/\`subtitleText\` hints as backup (never \`"..."\`).`,
      `**FINAL PRE-FLIGHT CHECK & DOWNLOADABLE FILE OUTPUT (REQUIRED)**: Before answering, verify internally: (a) strict valid JSON V3 with \`"schemaVersion": "3.0"\`, (b) every \`startSec < endSec\` within real video duration and cross-anchored to real \`.srt\` dialogue (+0.25s pre-roll / +0.35s post-roll on clips), (c) zero invented \`frameId\`s, (d) strong 0–1.5s hook + micro-twists + open cliffhanger on every part, (e) **DURATION MATH CHECK**: every part has **${partBudget.minWords}–${partBudget.maxWords} narrator words** AND \`sum(visuals[]) + sum(clips) >= ${partBudget.minDurationSec}s\` so rendered duration is NEVER below ${partBudget.minDurationSec}s, (f) every requested viral clip is standalone and at least 40s and chosen from real iconic scenes. **ALWAYS deliver the result as a downloadable \`.json\` file** (e.g. \`CineStudio_${opts.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32)}_V3.json\`) using your file/artifact/code-interpreter download tool — **DO NOT paste the entire raw JSON into the chat message** unless your platform cannot generate downloadable files (in which case provide a single clean \`\`\`json code block).`,
    ]);
    return [
      `# CINESTUDIO PRO 3.3 — EXTERNAL AI VIRAL ENGINE PROMPT (${hasRefPack ? 'VISUAL PACK' : 'LIGHTWEIGHT RESEARCH + SRT'} · PROFILE ${(opts.editingProfileId || exportProfile).toUpperCase()} · MODE ${effectiveMode})`,
      ``,
      `Act as an elite TikTok/Reels/Shorts viral retention writer, movie researcher, and technical video editor.`,
      `Work: ${workLabel}`,
      `Deliverables requested: ${deliverableSummaryEn} | Ending mode: ${profileDefaults.endingMode}${opts.spoilerFree ? ' | Spoiler-free cutoff: ON' : ''}.`,
      `Target language: ${targetLangCode} | Voice: ${targetVoiceId} (speed ${profileDefaults.voiceSpeed}, storytelling) | Captions style: "${opts.captionPreset || 'viral_karaoke'}" | Framing: "${resolvedFraming}" ONLY.`,
      `Video metadata: duration=${durationLabel}, fps=${opts.fps ?? 24}, srtOffsetMs=${opts.srtOffsetMs ?? 0}${opts.srtDriftRatio ? `, srtDriftRatio=${opts.srtDriftRatio}` : ''}${typeof opts.syncConfidence === 'number' ? `, syncConfidence=${opts.syncConfidence}` : ''}${opts.videoId ? `, videoId=${opts.videoId}` : ''}${opts.videoHash ? `, videoHash=${opts.videoHash}` : ''}.`,
      opts.srtDialectWarning ? `> **SUBTITLE / SYNC WARNING**: ${opts.srtDialectWarning}` : '',
      resolvePublicSourceVideoUrl(opts.sourceVideoUrl)
        ? `Video source link (review if accessible): ${resolvePublicSourceVideoUrl(opts.sourceVideoUrl)} — Inspect key scenes if accessible; otherwise use online research + screenplay + attached .SRT without inventing frame_verified IDs.`
        : '',
      ``,
      screenplayBlockEn,
      viralStudioBlockEn,
      `## ATTACHED PACKAGE FILES`,
      filesList,
      peaksList ? `\n## AUTO-DETECTED DRAMATIC DIALOGUE PEAKS (ANCHORS ONLY — CROSS-CHECK WITH INTERNET VIRAL SCENES)\n${peaksList}` : '',
      ``,
      `## VIRAL PRODUCTION RULES (INTERNET RESEARCH + MILLIMETER SRT ANCHORING)`,
      ...enRules,
      ``,
      `## REFERENCE JSON V3 STRUCTURE`,
      minimalJson,
    ]
      .filter(Boolean)
      .join('\n');
  }

  const esRules = numberRules([
    `**FASE 1 — INVESTIGACIÓN OBLIGATORIA EN INTERNET (IDENTIFICAR E INNOVAR ESCENAS VIRALES)**:\n   - Antes de escribir una sola línea del JSON, usa búsqueda web (si tu entorno tiene internet) para investigar a fondo ${workLabel}:\n     - **Trama real, giros y final exacto**: busca \`"${opts.title}" resumen trama final explicado\` y \`"${opts.title}" plot ending explained\` para confirmar nombres exactos de personajes, cifras/precios/cuentas atrás/apuestas clave, cadena causal y desenlace real. Presenta a cada personaje la primera vez que lo nombres.\n     - **Identifica e innova sobre lo más viral**: busca \`"${opts.title}" escena viral TikTok\`, \`"${opts.title}" mejores escenas\`, \`"${opts.title}" best scene viral\` e \`"${opts.title}" IMDb quotes\` fijándote en los **clips más vistos y con más likes** para localizar los 3–5 momentos exactos que la audiencia realmente repite y comparte — y luego **INNOVA** con un ángulo contraintuitivo ("Vaca Púrpura") en lugar de copiar resúmenes genéricos.\n     - **Detonante de comentarios**: identifica el dilema moral, teoría o decisión polémica que divide al público en comentarios y úsalo en \`tiktok.pinnedComment\` para multiplicar comentarios y repeticiones.`,
    `**FASE 2 — CUADRE MILIMÉTRICO CON EL .SRT (CERO PALABRAS CORTADAS, CERO PLANOS DESCUADRADOS)**:\n   - Toma cada momento viral y giro clave investigado en la Fase 1 y busca su **frase hablada EXACTA** dentro del \`.srt\` adjunto (o \`subtitles_aligned.srt\` si existe).\n   - Copia los timestamps literales (\`HH:MM:SS.mmm\`) añadiendo **+0.25 s de margen ANTES de la primera palabra** y **+0.35 s DESPUÉS de la última palabra** en cada \`"clip"\` y \`viralClips[].cuts[]\` para que NUNCA se corte a un actor a mitad de sílaba ni de frase.\n   - Alinea los \`visuals[]\` de CADA bloque \`narrator\` exactamente al tramo del \`.srt\` donde ocurre ese hecho (prohibido meter planos aleatorios que no corresponden a lo narrado, pantallas negras, logos de estudio o créditos). Registra esos hitos reales en \`narrativeThread.keyScenesMap[]\`.\n   - **Verificación honesta**: ${hasRefPack ? 'Usa "frame_verified" SOLO citando frameIds reales de los contact sheets.' : `Declara "sourceReference.mode": "lightweight_research" y marca cada plano honestamente como "research_inferred", "srt_inferred" o "unverified" con "referenceIds": []. JAMÁS inventes frameIds ni sceneIds.`}`,
    includeRecapParts
      ? `**REGLA DE LOS 1.7 SEGUNDOS ("MUESTRA, NO EXPLIQUES") + BUCLE ABIERTO DE RETENCIÓN (VACA PÚRPURA)**:\n   - La gente hace scroll cada **1.7 segundos**: TODAS las partes (1..${partCount}) deben arrancar en \`0.0s\` dentro de la acción, conflicto o dilema más chocante (\`pX_s1\` <= 2.2 s, ~6–9 palabras, \`visuals[0]\` <= 1.7 s; **MUESTRA, NO EXPLIQUES** — PROHIBIDOS clichés como "En esta película...", "Hoy te resumo...", "Todo comienza cuando...", anunciar lo que vas a contar, logos o pantallas negras) con **2 planos rápidos en \`visuals[]\`** + \`hookTitle\` breve en MAYÚSCULAS (<= 48 caracteres).\n   - **WATCH TIME / BUCLE ABIERTO (OPEN LOOP)**: Abre una pregunta o tensión irresistible en \`0–1.7 s\` y retrasa deliberadamente la respuesta completa hasta el último 20% de la parte (o el cliffhanger de la Parte 2) para maximizar la retención.\n   - **PUNTOS DE PROGRESO Y CHIPS DE IMPACTO (\`beatLabel\` y \`calloutText\`)**: Incluye en los segmentos clave un \`beatLabel\` corto de 2–4 palabras (ej. \`"La apuesta imposible"\`, \`"La cámara oculta"\`, \`"El giro"\`) para los puntos de capítulo en vivo del HUD, y un \`calloutText\` opcional de 1–3 palabras (ej. \`"48 HORAS"\`, \`"$10 MILLONES"\`, \`"100%"\`) SOLO cuando haya una cifra, cuenta atrás o giro real.`
      : `**MODO SOLO CLIPS VIRALES**: Devuelve \`"parts": []\` y concéntrate al 100% en generar los ${viralClipCount} clips independientes en \`viralClips[]\`.`,
    includeHookB
      ? `**GANCHO B OBLIGATORIO PARA TEST A/B (\`alternateHook\`)**: Cada parte debe incluir \`alternateHook\` (\`hookTitle\`, \`text\` <= 2.8s, \`emotion\`, \`emphasisWords\`, \`visuals\`) con un **ángulo psicológico distinto** al Gancho A (ej. si A abre con cifra o dilema, B abre con amenaza, traición o frase irónica).`
      : '',
    includeRecapParts
      ? `**DURACIÓN MÍNIMA OBLIGATORIA (>= ${partBudget.minDurationSec}s/parte · objetivo ${partBudget.idealMinSec}–${partBudget.idealMaxSec}s) Y RITMO ADICTIVO CON RESET VISUAL CADA 2–3s (${targetNarPct}% narración / ${targetClipPct}% clips explosivos · PRESUPUESTO ${partBudget.minWords}–${partBudget.maxWords} palabras/parte a ~${partBudget.wordsPerSec} palabras/s)**:\n   - MÍNIMO ESTRICTO: TODA parte DEBE durar como MÍNIMO **${partBudget.minDurationSec} s** reales al renderizar (apunta a **${partBudget.idealMinSec}–${partBudget.idealMaxSec} s**, JAMÁS menos de ${partBudget.minDurationSec} s). Escribe **${partBudget.minWords}–${partBudget.maxWords} palabras narradas por parte** (~${partBudget.narrationTargetSec} s de voz) + **~${partBudget.clipTargetSec} s de clips originales**.\n   - COBERTURA VISUAL OBLIGATORIA: En CADA bloque \`narrator\`, la suma de sus \`visuals[]\` DEBE cubrir al menos \`palabras / ${partBudget.wordsPerSec} + 0.4 s\`, y la suma total \`visuals[] + clips\` de cada parte DEBE ser **>= ${partBudget.minDurationSec} s** (si los planos suman menos, el motor comprime la voz y recorta la duración). Mantén cada plano entre 1.8–3.2 s para mantener atención continua y mete un micro-giro o revelación cada 10–15 s.\n   - Narración con voz de narrador humano ("El Mago, no la Varita") en causa y efecto ("pero", "justo cuando", "hasta que") — CERO estilo Wikipedia ("luego", "después", "más tarde") y PROHIBIDOS los clichés de IA ("pero lo que no sabía...", "un giro inesperado", "nada volvería a ser igual").\n   - Bloques \`"clip"\` originales: 2–4 por parte, explosivos de **3.0–5.0 s** (a velocidad natural 1.0x \`clipPlaybackRate\`), con timestamps COPIADOS ESTRICTAMENTE del \`.srt\` adjunto (frases completas del SRT con ~0.25 s de margen al inicio y ~0.35 s al final, sin silencios muertos). El narrador prepara la tensión o ironía y el actor remata con la frase viral — NUNCA repitas literalmente lo que acaba de decir el narrador.`
      : '',
    includeRecapParts
      ? `**CRONOLOGÍA MONÓTONA ESTRICTA**: PROHIBIDO saltar hacia atrás > 0.5 s fuera del flashforward inicial permitido (\`p1_s1\`/\`p1_s2\` con \`isFlashforward: true\`, <= 3.0 s).`
      : '',
    includeRecapParts
      ? profileDefaults.endingMode === 'seamless_loop'
        ? `**LOOP INFINITO DE RE-VISUALIZACIÓN Y TENSIÓN**: Diseña la última frase del narrador de cada parte para que enlace gramaticalmente con el inicio de la misma parte (efecto bucle continuo para subir retención >100%)${opts.spoilerFree ? ', sin arruinar el giro final' : ''}.`
        : `**CLIFFHANGERS EN SECO Y DESENLACE**: Cierra las Partes 1..${Math.max(1, partCount - 1)} en el punto más tenso de la secuencia; ${opts.spoilerFree ? `cierra la Parte ${partCount} en el punto álgido sin revelar el final.` : `cierra la Parte ${partCount} con el desenlace real.`}`
      : '',
    includeViralClips
      ? `**TOP ${viralClipCount} ESCENAS VIRALES INDEPENDIENTES (\`viralClips[]\`) OBLIGATORIO**: Prioriza los ${viralClipCount} momentos más **famosos en internet, icónicos, tensos, impactantes o emocionales** descubiertos en tu investigación de Fase 1, cuadrándolos al milímetro con el \`.srt\` y con mini-arco completo (conflicto inmediato -> escalada -> golpe/revelación -> corte en seco en el pico). Usa los \`dialoguePeaks\` de arriba solo como **anclas orientativas** y copia timestamps EXACTOS del \`.srt\` (con ~0.25 s antes y ~0.35 s después para no cortar palabras) — **PROHIBIDO elegir reuniones aburridas, montajes solo con música o exposición plana**. Cada clip dura **al menos 40 segundos** (objetivo ~${viralClipTargetSec} s), arranca *in media res* (sin silencios lentos), lleva \`hookTitle\` breve en MAYÚSCULAS, un **\`introNarrator\` ultra-breve (<= 2.2 s)** solo si aporta contexto clave al instante, \`cuts[]\` dinámicos (velocidad natural 1.0x) y su SEO completo en \`tiktok\`.`
      : '',
    hideMovieTitleInSeo
      ? `**SEO ESTRATÉGICO ANTI-SPOILER (OCULTAR TÍTULO EN DESCRIPCIÓN)**: NO reveles el título de la película en \`hookTitle\` ni en \`tiktok.description\`. Pon un comentario fijado en \`tiktok.pinnedComment\` que invite a comentar/guardar para saber el título, y coloca el nombre real de la obra en \`tiktok.revealComment\`.`
      : `**SEO DE BÚSQUEDA EN TIKTOK**: Incluye el título y género de forma natural en \`tiktok.description\` (<=280 chars), 5–8 \`#hashtags\` válidos (aprovechando tendencias reales si se adjuntan) y \`pinnedComment\` de debate que incite a comentar.`,
    `**SUBTÍTULOS EN ZONA SEGURA Y ENCUADRE CINEMATOGRÁFICO**: Configura \`captions.style\` como \`"${opts.captionPreset || 'viral_karaoke'}"\` respetando zona segura de TikTok, y usa \`"${resolvedFraming}"\` en style y visuals.`,
    opts.transcriberReady === true
      ? opts.transcriberEngine === 'whisper_http'
        ? `**WHISPER HTTP ACTIVO (${opts.transcriberModel || 'small'}) — SINCRONIZACIÓN AUTOMÁTICA**: CineStudio Pro ha confirmado que el microservicio Whisper.cpp HTTP está disponible en el servidor. Tu responsabilidad es investigar la película online, construir el guion y elegir los cortes exactos con voz clara anclados al \`.srt\` (sin silencios, montajes solo musicales ni pantallas negras). CineStudio Pro ejecuta el montaje y Whisper sincroniza las voces y los subtítulos karaoke palabra a palabra. Las pistas breves en \`dialogue\`/\`subtitleText\` sirven solo como respaldo (JAMÁS pongas \`"..."\`).`
        : `**SUBTITULADO DIRECTO DESDE EL AUDIO (WHISPER ACTIVO)**: CineStudio Pro tiene Whisper activo en el servidor y transcribirá automáticamente el audio real del clip palabra a palabra. En los bloques \`"clip"\` y \`viralClips[].cuts[]\`, prioriza **timestamps exactos del momento de máximo impacto** copiados del \`.srt\` (sin silencios ni pantallas negras); una pista breve en \`dialogue\`/\`subtitleText\` basta como respaldo.`
      : opts.transcriberReady === false
        ? `**SUBTITULADO ALINEADO AL AUDIO (WHISPER NO DISPONIBLE — INCLUYE DIÁLOGO)**: Whisper NO está accesible ahora mismo en el servidor, así que los subtítulos de clips originales se apoyan en el SRT calibrado o en el texto de \`dialogue\`/\`subtitleText\` sincronizado con la voz detectada. Incluye **frases cortas y fieles en \`dialogue\`/\`subtitleText\`** (NUNCA pongas \`"..."\`) junto con timestamps exactos.`
        : `**SUBTITULADO DIRECTO DESDE EL AUDIO (AUTO-SYNC)**: CineStudio Pro transcribe automáticamente el audio real del clip (cuando Whisper HTTP está disponible) o alinea subtítulos dinámicos palabra a palabra con el SRT calibrado y las ventanas reales de voz. Prioriza **timestamps exactos del momento de máximo impacto** copiados del \`.srt\` y pistas fieles en \`dialogue\`/\`subtitleText\` como respaldo (NUNCA pongas \`"..."\`).`,
    `**CHECKLIST PRO Y ENTREGA EN ARCHIVO .JSON DESCARGABLE (OBLIGATORIO)**: Verifica internamente: (a) JSON V3 válido con \`"schemaVersion": "3.0"\`, (b) todos los \`startSec < endSec\` dentro de la duración real y cuadradísimos con el \`.srt\` (+0.25 s antes y +0.35 s después en clips), (c) cero \`frameId\` inventados, (d) gancho de 0–1.5s potente + micro-giros + cierre tenso en cada parte, (e) **VERIFICACIÓN DE DURACIÓN**: cada parte tiene **${partBudget.minWords}–${partBudget.maxWords} palabras narradas** Y \`sum(visuals[]) + sum(clips) >= ${partBudget.minDurationSec} s\` para no bajar NUNCA de ${partBudget.minDurationSec} s reales, (f) cada clip viral viene de un momento realmente icónico, tiene arco completo y se entiende solo y dura al menos 40 s. **IMPORTANTE: Genera y entrega SIEMPRE el resultado como un archivo \`.json\` descargable** (ej. \`CineStudio_${opts.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32)}_V3.json\`) usando tu herramienta de archivos / Code Interpreter / Artifact — **NO pegues el JSON largo en el chat** salvo que tu plataforma no permita crear archivos descargables (en ese único caso, entrégalo dentro de un bloque \`\`\`json limpio).`,
  ]);

  return [
    `# CINESTUDIO PRO 3.3 — PROMPT MAESTRO VIRAL (${hasRefPack ? 'MODO PACK VISUAL' : 'FLUJO LIGERO + SRT'} · PERFIL ${(opts.editingProfileId || exportProfile).toUpperCase()} · MODO ${effectiveMode})`,
    ``,
    `Actúa como guionista viral de élite para TikTok/Reels/Shorts, investigador cinematográfico y editor técnico senior.`,
    `Obra: ${workLabel}`,
    `Entregables solicitados: ${deliverableSummaryEs} | Cierre: ${profileDefaults.endingMode}${opts.spoilerFree ? ' | Sin spoilers: ACTIVADO' : ''}.`,
    `Idioma: ${targetLangCode} | Voz neuronal: ${targetVoiceId} (velocidad ${profileDefaults.voiceSpeed}, estilo storytelling) | Subtítulos: "${opts.captionPreset || 'viral_karaoke'}" | Encuadre único: "${resolvedFraming}".`,
    `Metadatos reales del vídeo: duración=${durationLabel}, fps=${opts.fps ?? 24}, srtOffsetMs=${opts.srtOffsetMs ?? 0}${opts.srtDriftRatio ? `, srtDriftRatio=${opts.srtDriftRatio}` : ''}${typeof opts.syncConfidence === 'number' ? `, syncConfidence=${opts.syncConfidence}` : ''}${opts.videoId ? `, videoId=${opts.videoId}` : ''}${opts.videoHash ? `, videoHash=${opts.videoHash}` : ''}.`,
    opts.srtDialectWarning ? `> **ALERTA DE SUBTÍTULOS / SINCRONIZACIÓN**: ${opts.srtDialectWarning}` : '',
    resolveExternalSourceVideoUrl(opts.sourceVideoUrl)
      ? `Link de la fuente de vídeo (revísalo si puedes acceder): ${resolveExternalSourceVideoUrl(opts.sourceVideoUrl)} — Si tu entorno puede abrir este enlace, úsalo para verificar rostros, gestos y diálogos reales. Si no, apóyate en investigación online + guion + .SRT adjunto sin inventar verificaciones "frame_verified".`
      : '',
    ``,
    screenplayBlockEs,
    viralStudioBlockEs,
    `## ARCHIVOS DEL PAQUETE ADJUNTO`,
    filesList,
    peaksList ? `\n## PICOS DRAMÁTICOS DETECTADOS EN EL SRT (ORIENTATIVOS — CRÚZALOS CON ESCENAS VIRALES DE INTERNET)\n${peaksList}` : '',
    ``,
    `## REGLAS VIRALES DE PRODUCCIÓN (INVESTIGACIÓN EN INTERNET + CUADRE MILIMÉTRICO SRT)`,
    ...esRules,
    ``,
    `## ESTRUCTURA DE REFERENCIA JSON V3`,
    minimalJson,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildCineStudioV3RepairPrompt(opts: {
  movieTitle: string;
  previousJson: string;
  qaReportJson: string;
  lang?: 'ES' | 'LAT' | 'VOSE' | 'EN';
}): string {
  const isEn = opts.lang === 'EN';
  if (isEn) {
    return [
      `# CINESTUDIO PRO 3.3 — TARGETED REPAIR PROMPT`,
      ``,
      `Movie: "${opts.movieTitle}"`,
      `Your previous CineStudio V3 JSON failed one or more Quality Gate checks.`,
      ``,
      `## REPAIR RULES`,
      `1. Fix ONLY the segments/fields reported in the QA report below (out-of-range timestamps, PART_DURATION_UNDER_TARGET, SRT clip cuts chopping words, fake referenceIds, narration overflow, chronology violations, TikTok description length, or framing fallbacks).`,
      `2. If any part is under its minimum targetDuration (PART_DURATION_UNDER_TARGET), expand its narration naturally with real movie stakes AND extend/add matching SRT-anchored visuals[] or explosive 3–5s original clips so sum(visuals[]) + sum(clips) >= targetDuration.`,
      `3. For every repaired "clip" or viral clip cut, anchor start/end strictly to complete .srt cues (+0.25s pre-roll / +0.35s post-roll) so zero words are cut.`,
      `4. PRESERVE all valid segment IDs ("p1_s1", etc.) and untouched valid segments so existing synthesized voices and approved shots are reused.`,
      `5. Never invent referenceIds. If a shot cannot be verified from the contact sheets, set verification.status="unverified" with referenceIds=[].`,
      `6. Return ONLY the complete repaired CineStudio JSON V3 (schemaVersion: "3.0") as a downloadable .json file (or clean JSON block if file output is unavailable).`,
      ``,
      `## QA REPORT`,
      opts.qaReportJson,
      ``,
      `## PREVIOUS JSON`,
      opts.previousJson,
    ].join('\n');
  }

  return [
    `# CINESTUDIO PRO 3.3 — PROMPT DE REPARACIÓN DIRIGIDA`,
    ``,
    `Película: "${opts.movieTitle}"`,
    `El JSON V3 anterior presentó incidencias en el Quality Gate de CineStudio Pro.`,
    ``,
    `## REGLAS DE REPARACIÓN`,
    `1. Corrige ÚNICAMENTE los segmentos y campos afectados según el informe QA adjunto (tiempos fuera de rango, PART_DURATION_UNDER_TARGET, cortes de clip que cortan palabras del SRT, referenceIds inexistentes, exceso de duración de voz, saltos cronológicos, SEO > 280 caracteres, etc.).`,
    `2. Si alguna parte queda por debajo de su targetDuration mínimo (PART_DURATION_UNDER_TARGET), amplía la narración con hechos reales de la película Y añade/extiende sus visuals[] anclados al .srt o clips explosivos de 3–5 s hasta que sum(visuals[]) + sum(clips) >= targetDuration.`,
    `3. En cada bloque "clip" o corte viral reparado, cuadra start y end a frases completas del .srt (+0.25 s antes y +0.35 s después) para no cortar ninguna palabra.`,
    `4. PRESERVA exactamente los IDs ("p1_s1", etc.) y el contenido de todos los segmentos que ya son correctos para reutilizar sus locuciones y montaje.`,
    `5. No inventes referenceIds ni timestamps. Si un plano no se ha visto en contact sheets, usa verification.status="unverified" y referenceIds=[].`,
    `6. Devuelve ÚNICAMENTE el JSON V3 completo y corregido (schemaVersion: "3.0") como archivo .json descargable (o un único bloque JSON limpio si tu plataforma no permite archivos).`,
    ``,
    `## INFORME QA DE INCIDENCIAS`,
    opts.qaReportJson,
    ``,
    `## JSON ANTERIOR`,
    opts.previousJson,
  ].join('\n');
}
