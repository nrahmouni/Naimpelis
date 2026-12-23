import type {
  CineStudioAspectRatio,
  CineStudioCameraMode,
  CineStudioColorGrade,
  CineStudioReframeMode,
  CineStudioSceneFocus,
  CineStudioSceneFocusKeyframe,
  CineStudioSubtitlePreset,
  CineStudioTransitionMode,
} from './cineStudioTypes.ts';
import type {
  CineStudioV2ClipSegment,
  CineStudioV2Framing,
  CineStudioV2NarratorSegment,
  CineStudioV2Script,
  CineStudioV2Segment,
  CineStudioV2VisualShot,
} from './cineStudioV2.ts';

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
    | 'single_word_flash'
    | 'cinematic_bold'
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
}

export interface CineStudioV3ExportConfig {
  resolution?: '720x1280' | '1080x1920';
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
}

export interface CineStudioV3Part {
  part: number;
  hookTitle: string;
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
  fontWeight: 800,
  fontSize: 48,
  maxWordsPerBlock: 3,
  maxLines: 2,
  primaryColor: '#FFFFFF',
  activeColor: '#FFD600',
  strokeColor: '#000000',
  strokeWidth: 3,
  position: 'lower_middle',
  animation: 'word_pop',
  avoidFaces: true,
  respectSafeZone: true,
};

export const CINESTUDIO_V3_EXPORT_PROFILES: Record<
  CineStudioV3ExportQualityProfile,
  {
    label: string;
    crf720: number;
    crf1080: number;
    maxRateKbps720: number;
    maxRateKbps1080: number;
    audioBitrateKbps: 128 | 160;
    estimatedMbPerMin720: number;
    estimatedMbPerMin1080: number;
  }
> = {
  light: {
    label: 'Ligero (720×1280 · 12–18 MB/min)',
    crf720: 25,
    crf1080: 23,
    maxRateKbps720: 1850,
    maxRateKbps1080: 3600,
    audioBitrateKbps: 128,
    estimatedMbPerMin720: 14.5,
    estimatedMbPerMin1080: 27,
  },
  balanced: {
    label: 'Equilibrado (720×1280 · 16–22 MB/min)',
    crf720: 23,
    crf1080: 21,
    maxRateKbps720: 2400,
    maxRateKbps1080: 4600,
    audioBitrateKbps: 128,
    estimatedMbPerMin720: 18.5,
    estimatedMbPerMin1080: 35,
  },
  high: {
    label: 'Alta calidad (mayor peso)',
    crf720: 20,
    crf1080: 19,
    maxRateKbps720: 3400,
    maxRateKbps1080: 6000,
    audioBitrateKbps: 160,
    estimatedMbPerMin720: 26,
    estimatedMbPerMin1080: 46,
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
]);

const PART_ALLOWED_KEYS = new Set<string>([
  'part',
  'hookTitle',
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
  style: CineStudioV3CaptionsConfig['style'] | undefined
): CineStudioSubtitlePreset {
  switch (style) {
    case 'dynamic_karaoke':
    case 'viral_karaoke':
      return 'viral_karaoke';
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
      return 'smart_pan';
    case 'full_vertical':
      return 'full_vertical';
    case 'cinematic_hybrid':
      return 'cinematic_hybrid';
    case 'blurred_background':
      return 'letterbox_blur';
    case 'original_cinema':
      return 'letterbox_black';
    default:
      return 'smart_pan';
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

function normalizeFramingV3(framing: unknown, fallback: CineStudioV2Framing = 'smart_crop'): CineStudioV2Framing {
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
  const defaultFraming = normalizeFramingV3(v2.style?.framing, 'smart_crop');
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
          : 0.16,
      originalDuringClips:
        typeof v2.audio?.originalDuringClips === 'number' ? v2.audio.originalDuringClips : 1.0,
      narratorVolume:
        typeof v2.audio?.narratorVolume === 'number' ? v2.audio.narratorVolume : 1.0,
      duckingAttackMs: 25,
      duckingReleaseMs: 280,
    },
    export: {
      resolution: resolvedRes === '1080x1920' ? '1080x1920' : '720x1280',
      qualityProfile: 'light',
      crf: 24,
      audioBitrateKbps: 128,
      fps: 24,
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
      targetNarrationRatio: 0.85,
      targetClipRatio: 0.15,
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

function estimateWordsPerSecond(speed: number): number {
  return Math.max(1.8, Math.min(3.4, 2.55 * speed));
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
  if (rawParts.length === 0 || rawParts.length > 6) {
    issues.push({
      severity: 'error',
      part: 0,
      segmentId: 'parts',
      code: 'INVALID_PARTS_COUNT',
      message: `El guion debe tener entre 1 y 6 partes (recibido: ${rawParts.length}).`,
      suggestedAction: 'Incluye entre 1 y 6 partes cronológicas (3 por defecto).',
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

        // Estimate voice duration vs visual duration
        const wordCount = text.split(/\s+/).filter(Boolean).length;
        const estVoiceSec = wordCount / estimateWordsPerSecond(voiceSpeed);
        const effDur = Math.max(segVisualDuration, estVoiceSec);
        estimatedNarratorDurationSec += effDur;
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
        estimatedClipDurationSec += clipDur;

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

    sanitizedParts.push({
      part: partNum,
      hookTitle: hookTitle || `Parte ${partNum}`,
      ...(typeof pObj.threadBridge === 'string' && pObj.threadBridge.trim()
        ? { threadBridge: pObj.threadBridge.trim().slice(0, 240) }
        : {}),
      targetDuration:
        typeof pObj.targetDuration === 'number' && Number.isFinite(pObj.targetDuration)
          ? pObj.targetDuration
          : 75,
      ...(partBeats.length > 0 ? { storyBeats: partBeats } : {}),
      segments: sanitizedSegments,
      ...(typeof pObj.cliffhanger === 'string' ? { cliffhanger: pObj.cliffhanger.trim().slice(0, 240) } : {}),
      ...(validTiktok ? { tiktok: validTiktok } : {}),
    });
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
      : { style: { aspectRatio: '9:16', resolution: '720x1280', framing: 'smart_crop', safeZone: 'tiktok' } }),
    captions: {
      ...DEFAULT_CINESTUDIO_V3_CAPTIONS,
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
      originalDuringNarration: 0.16,
      originalDuringClips: 1.0,
      narratorVolume: 1.0,
      duckingAttackMs: 25,
      duckingReleaseMs: 280,
      ...(workingObj.audio && typeof workingObj.audio === 'object'
        ? (workingObj.audio as CineStudioV3AudioConfig)
        : {}),
    },
    export: {
      resolution: '720x1280',
      qualityProfile: 'light',
      crf: 24,
      audioBitrateKbps: 128,
      fps: 24,
      separateParts: true,
      includeCombinedVideo: false,
      generateZip: true,
      includeQaReportInZip: true,
      showPartNumber: true,
      showMovieTitle: false,
      partBadgePosition: 'top_minimal',
      cliffhangerMode: 'metadata',
      ...(workingObj.export && typeof workingObj.export === 'object'
        ? (workingObj.export as CineStudioV3ExportConfig)
        : {}),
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
  durationMs?: number;
  fps?: number;
  videoId?: string;
  videoHash?: string;
  srtOffsetMs?: number;
  sampleStartMs?: number;
  sampleSceneId?: string;
  sampleFrameId?: string;
  mode?: 'lightweight_research' | 'visual_pack' | 'srt_only_limited';
}): CineStudioV3Script {
  const isEn = opts?.lang === 'EN';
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
  const shot1End = Math.min(durationSec - 0.5, shot1Start + Math.min(4, Math.max(1.5, durationSec * 0.25)));
  const shot2Start = Math.min(durationSec - 1.5, shot1End + 0.5);
  const shot2End = Math.min(durationSec - 0.2, shot2Start + Math.min(4.5, Math.max(1.2, durationSec * 0.25)));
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
    language: isEn ? 'en-US' : opts?.lang === 'LAT' ? 'es-LAT' : 'es-ES',
    sourceReference: {
      ...(opts?.videoId ? { videoId: opts.videoId } : {}),
      ...(opts?.videoHash ? { videoHash: opts.videoHash } : {}),
      durationMs,
      fps: realFps,
      srtOffsetMs: typeof opts?.srtOffsetMs === 'number' ? Math.round(opts.srtOffsetMs) : 0,
      mode: effectiveMode,
    },
    style: {
      aspectRatio: '9:16',
      resolution: '720x1280',
      framing: 'smart_crop',
      colorGrade: 'none',
      safeZone: 'tiktok',
    },
    captions: { ...DEFAULT_CINESTUDIO_V3_CAPTIONS },
    voice: {
      voiceId: isEn ? 'en-US-AndrewMultilingualNeural' : 'es-ES-AlvaroNeural',
      style: 'storytelling',
      speed: 1.06,
      fitMode: 'adaptive',
      minAdaptRatio: 0.95,
      maxAdaptRatio: 1.12,
    },
    retention: {
      hookMaxSec: 3.0,
      targetNarrationRatio: 0.7,
      targetClipRatio: 0.3,
      allowFlashforward: true,
      maxFlashforwardSec: 3.0,
    },
    audio: {
      normalizeLUFS: -14,
      truePeakDb: -1.0,
      lufsTolerance: 1.0,
      originalDuringNarration: 0.18,
      originalDuringClips: 1.0,
      narratorVolume: 1.0,
    },
    export: {
      resolution: '720x1280',
      qualityProfile: 'light',
      crf: 24,
      audioBitrateKbps: 128,
      fps: 24,
      separateParts: true,
      includeCombinedVideo: false,
      generateZip: true,
      includeQaReportInZip: true,
      showPartNumber: true,
      showMovieTitle: false,
      cliffhangerMode: 'metadata',
    },
    parts: [
      {
        part: 1,
        hookTitle: isEn ? 'Every second decides everything' : 'Cada segundo decide su destino',
        targetDuration: 75,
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
              ? 'When the countdown starts, one mistake costs everything.'
              : 'Cuando la cuenta atrás empieza, un solo error cuesta la vida.',
            emotion: 'intrigue',
            emphasisWords: isEn ? ['countdown', 'mistake'] : ['cuenta', 'vida'],
            visuals: [
              {
                start: formatSecToTimestamp(shot1Start),
                end: formatSecToTimestamp(Math.max(shot1Start + 0.5, shot1End)),
                ...(scene1 ? { sceneId: scene1 } : {}),
                camera: 'smart_follow',
                framing: 'smart_crop',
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
            framing: 'cinematic_hybrid',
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
          ? 'But the door behind them just locked.'
          : 'Pero la puerta detrás de ellos acaba de cerrarse.',
        tiktok: {
          description: isEn
            ? 'Part 1: one countdown changes everything. What would you do?'
            : 'Parte 1: una cuenta atrás imposible que lo cambia todo. ¿Qué harías tú?',
          hashtags: isEn
            ? ['#Movies', '#MovieRecap', '#Thriller', '#Cinema', '#FilmClips']
            : ['#Cine', '#ResumenDePeliculas', '#Thriller', '#Peliculas', '#CineEnEspanol'],
          pinnedComment: isEn
            ? 'Have you watched this movie? Drop your rating below.'
            : '¿Ya viste esta película? Déjame tu nota del 1 al 10 abajo.',
        },
      },
    ],
  };
}

export interface BuildV3MasterPromptOptions {
  title: string;
  year?: string;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  partCount: number;
  targetPartDurationSec?: number;
  targetDurationMin?: number;
  lang: 'ES' | 'LAT' | 'VOSE' | 'EN';
  spoilerFree?: boolean;
  resolution?: '720x1280' | '1080x1920';
  durationMs?: number;
  fps?: number;
  srtOffsetMs?: number;
  videoId?: string;
  videoHash?: string;
  sourceVideoUrl?: string | null;
  srtFileName?: string | null;
  hasVisualRefPack?: boolean;
  hasVisualReferencePack?: boolean;
  manifestSummary?: {
    scenesCount: number;
    framesCount: number;
    sheetsCount: number;
    files: string[];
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
 * Deterministic template interpolation for the external AI Master Prompt V3.
 * Default workflow: Lightweight Package (metadata + SRT + exhaustive online visual/plot research, ZERO full movie download).
 * Optional advanced mode: Visual Reference Pack (contact sheets + scene_index.json).
 * Zero internal generative AI calls.
 */
export function buildCineStudioV3MasterPrompt(opts: BuildV3MasterPromptOptions): string {
  const isEn = opts.lang === 'EN';
  const targetLangCode = isEn ? 'en-US' : opts.lang === 'LAT' ? 'es-LAT' : 'es-ES';
  const targetVoiceId = isEn
    ? 'en-US-AndrewMultilingualNeural'
    : opts.lang === 'LAT'
      ? 'es-MX-JorgeNeural'
      : 'es-ES-AlvaroNeural';
  const resolution = opts.resolution || '720x1280';
  const partCount = Math.max(1, Math.min(6, opts.partCount || 3));
  // Target ~75s per part cleanly inside 60–90s (never emit contradictory 100s vs 60–90s!)
  const rawPartSec =
    typeof opts.targetPartDurationSec === 'number' && Number.isFinite(opts.targetPartDurationSec)
      ? opts.targetPartDurationSec
      : 75;
  const partDurSec = Math.max(60, Math.min(90, Math.round(rawPartSec)));
  const hasRefPack = Boolean(opts.hasVisualRefPack ?? opts.hasVisualReferencePack);
  const workLabel =
    opts.mediaType === 'tv' && opts.season && opts.episode
      ? `"${opts.title}" (T${opts.season}E${opts.episode}${opts.year ? `, ${opts.year}` : ''})`
      : `"${opts.title}"${opts.year ? ` (${opts.year})` : ''}`;
  const durationLabel = opts.durationMs ? formatMsToTimestamp(opts.durationMs) : 'ver movie_metadata.json';
  const filesList = opts.manifestSummary?.files?.length
    ? opts.manifestSummary.files.map((f) => `  - ${f}`).join('\n')
    : hasRefPack
      ? '  - README.md\n  - manifest.json\n  - movie_metadata.json\n  - scene_index.json\n  - frame_index.json\n  - coverage_report.json\n  - subtitles.srt\n  - contact_sheets/sheet_001.jpg (+)\n  - JSON_V3_SCHEMA.json\n  - example_v3.json'
      : [
          '  - README.md',
          '  - movie_metadata.json (title, year, duration, FPS, SRT offset)',
          `  - ${opts.srtFileName || 'subtitles.srt'} (complete timestamped subtitles)`,
          '  - JSON_V3_SCHEMA.json',
          '  - example_v3.json',
        ].join('\n');

  const minimalJson = JSON.stringify(
    buildCineStudioV3MinimalExample({
      title: opts.title,
      year: opts.year,
      lang: opts.lang,
      durationMs: opts.durationMs,
      fps: opts.fps,
      videoId: opts.videoId,
      videoHash: opts.videoHash,
      srtOffsetMs: opts.srtOffsetMs,
      mode: hasRefPack ? 'visual_pack' : 'lightweight_research',
    }),
    null,
    2
  );

  if (isEn) {
    return [
      `# CINESTUDIO PRO 3.0 — EXTERNAL AI MASTER PROMPT (${hasRefPack ? 'ADVANCED VISUAL PACK' : 'LIGHTWEIGHT RESEARCH + SRT'})`,
      ``,
      `Act as an expert vertical video recap screenwriter and technical editor.`,
      `Work: ${workLabel}`,
      `Target language: ${targetLangCode} | Voice: ${targetVoiceId} (base speed 1.06, storytelling)`,
      `Default output format: 9:16 vertical, ${resolution}, lightweight H.264/AAC, -14 LUFS / -1 dBTP.`,
      `Video metadata: duration=${durationLabel}, fps=${opts.fps ?? 24}, srtOffsetMs=${opts.srtOffsetMs ?? 0}${opts.videoId ? `, videoId=${opts.videoId}` : ''}${opts.videoHash ? `, videoHash=${opts.videoHash}` : ''}.`,
      resolvePublicSourceVideoUrl(opts.sourceVideoUrl)
        ? `Video source link (review if accessible): ${resolvePublicSourceVideoUrl(opts.sourceVideoUrl)} — Inspect key scenes, framing, pacing, and actual spoken dialogue directly to produce a tighter, more accurate JSON V3 recap. If your tool cannot open or play this URL, rely on online research + the attached .SRT without inventing frame_verified IDs.`
        : '',
      ``,
      `## ATTACHED PACKAGE FILES`,
      filesList,
      opts.manifestSummary
        ? `Available visual index: ${opts.manifestSummary.scenesCount} detected shots, ${opts.manifestSummary.framesCount} timestamped frames across ${opts.manifestSummary.sheetsCount} contact sheet(s).`
        : '',
      ``,
      `## MANDATORY STEPS BEFORE WRITING JSON`,
      `1. **Exhaustive online research first**: Search reliable sources online for ${workLabel} — complete plot, exact character names, iconic visual scenes, cinematography/framing cues, key twists, and real ending. Cross-check every timing against the attached .SRT AND \`subtitleTimelineSummary\` inside \`movie_metadata.json\`.`,
      hasRefPack
        ? `2. **Cross-check SRT + Visual References**: Never invent timestamps, never cut outside the real duration (${durationLabel}), and ONLY mark "frame_verified" when citing real frameIds inspected in the attached contact sheets / scene_index.json.`
        : `2. **Honest verification without visual pack (NEVER invent verifications)**: Set "sourceReference": { "mode": "lightweight_research", "durationMs": ${opts.durationMs ?? 5400000}, "fps": ${opts.fps ?? 24}, "srtOffsetMs": ${opts.srtOffsetMs ?? 0} }. Mark every shot honestly as "research_inferred" (deduced from online visual research + SRT), "srt_inferred" (dialogue window from SRT), or "unverified", ALWAYS with "referenceIds": []. NEVER declare "frame_verified" and NEVER invent frameIds or sceneIds.`,
      `3. **Timestamp integrity & STRICT MONOTONIC CHRONOLOGY (CRITICAL — blocks export)**:`,
      `   - Use HH:MM:SS.mmm aligned with the attached .SRT and never exceed the real duration (${durationLabel}). Avoid studio logos, intro credits, and end credits.`,
      `   - **NEVER jump backward in time** outside the opening hook (\`p1_s1\`, and optional \`p1_s2\` with \`"isFlashforward": true\`, each shot <= 3.0s). For EVERY other \`visuals[i].start\` and EVERY \`clip.start\` — both inside a narrator block and across Parts 1 -> ${partCount} — \`start\` MUST be monotonically non-decreasing (max 0.5s tolerance).`,
      `   - WRONG: \`00:24:15.000\` followed by \`00:22:03.600\`, or Part 2 ending at \`01:55:53.333\` then jumping back to \`01:28:00.733\`. That triggers \`[CHRONOLOGY_VIOLATION]\` and blocks export.`,
      `4. **BUILD AN ADDICTIVE NARRATIVE SPINE (\`narrativeThread\`) — NO BORING WIKIPEDIA RECAP**:`,
      `   - Fill root \`narrativeThread\`: \`centralQuestion\` (one irresistible tension question pulling the viewer through all ${partCount} parts), \`tone\`, \`hookStyle: "cold_open_montage"\`, and \`keyScenesMap\` (6–12 pivotal scenes with exact timestamps + why each matters).`,
      `   - Divide into ${partCount} chronological parts by real story beats (premise, inciting_incident, conflict, midpoint, twist, climax, resolution) — NEVER by rigid SRT percentages. Add \`threadBridge\` on Parts 2–${partCount} connecting straight from the previous cliffhanger. Part ${partCount} MUST deliver the real ending.`,
      `   - Write with cause-and-effect momentum ("but", "because of that", "right when") — NEVER flat "then... after that..." lists.`,
      `   - **Tone & visual coherence**: Never write happy/peaceful narration over a crying/wounded/combat scene or vice versa. Match the narration emotion strictly to what actually happens in the chosen timestamp window.`,
      `5. **Cold-Open Teaser Intro + Addictive Interleaving**:`,
      `   - **Cold-Open Teaser Montage (Part 1, 0–6s)**: Open \`p1_s1\` with \`"isFlashforward": true\` and **2–4 rapid iconic shots** (1.0–2.5s each, each shot <= 3.0s) pulled from the film's biggest turning points + one punchy hook line. Optionally follow with \`p1_s2\` as a 2–3s iconic movie quote (\`"type": "clip", "isFlashforward": true\`) before jumping to the chronological start.`,
      `   - **MANDATORY Interleaving (~70% narration / ~30% original movie dialogue BY DURATION)**: Alternate every 2–3 narrator blocks with 1 real original movie dialogue \`"clip"\` block (3–7s each, \`"audioMode": "original"\`, ZERO narrator overlap). Every part MUST include at least **2–4 \`"clip"\` blocks** and NEVER chain 5+ narrator blocks in a row.`,
      `   - **Complete SRT sentences & zero repetition on \`"clip"\` blocks**: Align \`start\`/\`end\` with full spoken sentences from the .SRT (with ~0.25s breathing room before/after) so actors are NEVER cut mid-word. NEVER make a \`"clip"\` repeat literally what the narrator just said — use it to punch, reveal, or advance the scene. Avoid silent/dead pauses.`,
      `   - Narration blocks: 1 sharp conversational sentence spanning 1–4 shots (approx. 3.5–7s), zero filler greetings, zero studio logos/credits. Match word count (~2.5 words/s) so voice fits comfortably inside its visual window without rushing or getting cut. For the final segment of Part ${partCount}, pick a resolved closing line (do not cut mid-scream or mid-sob).`,
      `   - Vary \`emotion\` (\`intrigue → tension → action → emotional → twist → climax\`), \`camera\`, and \`transition\` (\`cut\`, \`zoom_cut\`, \`fast_dissolve\`) across consecutive blocks so the edit feels alive.`,
      `   - Framing & focus: prefer \`"smart_crop"\` on dark/night scenes and close-ups so faces fill the 9:16 frame instead of shrinking between dark bands. Use \`"cinematic_hybrid"\` only for bright wide shots or two subjects. Use safe default center focus when unverified; the user can optionally inspect & refine individual segments via Selective Preview.`,
      `6. **TikTok SEO per part**: description <= 280 chars, 5–8 valid #hashtags, pinnedComment. NEVER claim "Part X is already posted/live" unless confirmed.`,
      `7. **Mandatory Pre-Output Self-Check (DO NOT SKIP)**:`,
      `   - Verify \`start_1 <= start_2 <= ... <= start_N\` across ALL non-flashforward visuals and clips (no backward jumps > 0.5s).`,
      `   - Verify every \`"clip"\` spans a full spoken sentence with zero mid-word cutoff and does not duplicate the preceding narrator text.`,
      `   - Verify the final clip/line of Part ${partCount} provides real narrative closure.`,
      `8. **Strict Output Format**: Return ONLY valid, complete CineStudio JSON V3 (no markdown fences, no commentary, or deliver as a downloadable .json file). Validate every field against JSON_V3_SCHEMA.json.`,
      ``,
      `## REFERENCE JSON V3 STRUCTURE`,
      minimalJson,
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `# CINESTUDIO PRO 3.0 — PROMPT MAESTRO PARA IA EXTERNA (${hasRefPack ? 'MODO AVANZADO CON REFERENCIAS VISUALES' : 'FLUJO LIGERO: INVESTIGACIÓN ONLINE + SRT'})`,
    ``,
    `Actúa como guionista viral y editor técnico senior de resúmenes cinematográficos verticales (9:16) ADICTIVOS para TikTok/Reels/Shorts.`,
    `Obra: ${workLabel}`,
    `Idioma objetivo: ${targetLangCode} | Voz neuronal: ${targetVoiceId} (estilo storytelling, velocidad base 1.06).`,
    `Salida por defecto: 9:16 vertical, ${resolution}, perfil ligero H.264/AAC, -14 LUFS integrados / -1 dBTP.`,
    `Metadatos reales del vídeo: duración=${durationLabel}, fps=${opts.fps ?? 24}, srtOffsetMs=${opts.srtOffsetMs ?? 0}${opts.videoId ? `, videoId=${opts.videoId}` : ''}${opts.videoHash ? `, videoHash=${opts.videoHash}` : ''}.`,
    resolveExternalSourceVideoUrl(opts.sourceVideoUrl)
      ? `Link de la fuente de vídeo (revísalo si puedes acceder): ${resolveExternalSourceVideoUrl(opts.sourceVideoUrl)} — Si tu entorno puede abrir o analizar este enlace, míralo para identificar las escenas clave, planos, gestos y diálogos reales y devolver un resumen en JSON V3 mucho más preciso. Si no puedes acceder al vídeo, apóyate en investigación online + el .SRT adjunto sin inventar verificaciones "frame_verified".`
      : '',
    ``,
    `## ARCHIVOS DEL PAQUETE ADJUNTO`,
    filesList,
    opts.manifestSummary
      ? `Índice visual opcional: ${opts.manifestSummary.scenesCount} planos detectados, ${opts.manifestSummary.framesCount} fotogramas en ${opts.manifestSummary.sheetsCount} contact sheet(s).`
      : '',
    ``,
    `## REGLAS OBLIGATORIAS (LÉELAS ANTES DE ESCRIBIR EL JSON)`,
    `1. **Investigación online exhaustiva obligatoria**: Investiga a fondo ${workLabel} en fuentes fiables online (trama completa, nombres exactos de personajes, escenas visualmente icónicas, puesta en escena/fotografía, giros clave y desenlace real). Usa además el \`subtitleTimelineSummary\` dentro de \`movie_metadata.json\` (mapa cronológico de picos de diálogo) y crúzalo con los tiempos exactos del .SRT adjunto.`,
    hasRefPack
      ? `2. **Verificación visual honesta (con paquete visual opcional)**: Cita en verification.referenceIds únicamente frameIds reales visibles en los contact sheets / scene_index.json. NO marques "frame_verified" lo que no hayas inspeccionado.`
      : `2. **Verificación honesta sin paquete visual (NUNCA inventes verificaciones)**:\n   - Declara "sourceReference": { "mode": "lightweight_research", "durationMs": ${opts.durationMs ?? 5400000}, "fps": ${opts.fps ?? 24}, "srtOffsetMs": ${opts.srtOffsetMs ?? 0} }.\n   - Diferencia honestamente los planos no verificados: usa "verification": { "status": "research_inferred", "referenceIds": [], "note": "..." } (cuando combinas investigación visual online + SRT), "srt_inferred" (ventana exacta de diálogo del SRT) o "unverified".\n   - PROHIBIDO marcar "frame_verified" o inventar frameIds/sceneIds inexistentes; CineStudio rechazará cualquier verificación fabricada. Después de importar, el usuario podrá verificar selectivamente los segmentos elegidos si lo desea.`,
    `3. **Tiempos exactos y CRONOLOGÍA MONÓTONA ESTRICTA (CRÍTICO — bloquea la exportación)**:`,
    `   - Usa HH:MM:SS.mmm alineados al .SRT y nunca superes la duración real (${durationLabel}). Evita logos de productora, intros largas y créditos finales.`,
    `   - **PROHIBIDO saltar hacia atrás en el tiempo** fuera de la intro fría (\`p1_s1\`, y opcionalmente \`p1_s2\` con \`"isFlashforward": true\`, cada plano <= 3.0 s). En TODOS los demás \`visuals[i].start\` y \`clip.start\` — tanto dentro de un mismo bloque narrado como entre Partes 1 → ${partCount} — el campo \`start\` DEBE ir siempre hacia adelante (tolerancia máxima: 0.5 s).`,
    `   - INCORRECTO: pasar de \`00:24:15.000\` a \`00:22:03.600\`, o terminar un bloque en \`01:55:53.333\` y saltar atrás a \`01:28:00.733\`. Eso lanza \`[CHRONOLOGY_VIOLATION]\` y bloquea el render.`,
    `   - Aunque la película tenga flashbacks, elige las escenas en orden estrictamente ascendente de reloj del archivo de vídeo.`,
    `4. **HILO CONDUCTOR Y RESUMEN ADICTIVO (PROHIBIDO SONAR SOSO O TIPO WIKIPEDIA)**:`,
    `   - Rellena en la raíz \`narrativeThread\`:`,
    `     * \`centralQuestion\`: la pregunta/misterio adictivo que engancha en el segundo 0 y une las ${partCount} partes (ej. "¿Podrá volver a casa antes de que destruyan su reino?").`,
    `     * \`tone\`: tono narrativo concreto (ej. "tenso, épico y vertiginoso").`,
    `     * \`hookStyle\`: \`"cold_open_montage"\`.`,
    `     * \`keyScenesMap\`: lista de 6–12 escenas clave reales con \`label\`, \`timestamp\` y \`whyItMatters\` para estructurar el montaje por escenas.`,
    `   - Divide la película en ${partCount} partes cronológicas por acontecimientos reales (\`storyBeats\`), NUNCA por porcentajes rígidos del .SRT. Añade \`threadBridge\` en las Partes 2–${partCount} enlazando directamente con el cliffhanger anterior. La Parte ${partCount} DEBE cerrar la historia con el desenlace real.`,
    `   - Escribe con **causa y efecto** ("pero", "por eso", "justo cuando", "lo que no sabía era...") — PROHIBIDO encadenar frases planas tipo "Luego...", "Después...", "Entonces...".`,
    `   - **Coherencia emocional entre voz e imagen**: PROHIBIDO narrar algo tranquilo o feliz ("buscar la paz") sobre una escena de llanto, agonía o pelea (o al revés). Comprueba qué ocurre realmente en ese intervalo del .SRT.`,
    `5. **INTRO FRÍA (TEASER DE ESCENAS CLAVE) + INTERCALADO OBLIGATORIO**:`,
    `   - **Intro fría adictiva (Parte 1, primeros 0–6 s)**: Empieza \`p1_s1\` con \`"isFlashforward": true\` y **2 a 4 planos rápidos icónicos** (1.0–2.5 s cada uno, cada plano <= 3.0 s) sacados de los momentos más potentes de toda la película + una frase gancho brutal que plantee la \`centralQuestion\`. Opcionalmente añade \`p1_s2\` como micro-clip de diálogo real icónico (\`"type": "clip", "isFlashforward": true\`, <= 3.0 s) y DESPUÉS arranca la historia cronológica.`,
    `   - **Intercalado OBLIGATORIO narrador + voz real de la película (~70% / ~30% MEDIDO POR DURACIÓN)**: Objetivo ~${partDurSec}s por parte (60–90 s), ~12–18 bloques. Alterna cada 2–3 bloques \`"narrator"\` con **1 bloque \`"clip"\` de diálogo original real** (3–7 s, \`"audioMode": "original"\`, SIN narrador encima) para que se escuche la voz real de los actores.`,
    `   - **CADA PARTE** debe incluir al menos **2 a 4 bloques \`"clip"\`** y NUNCA encadenar 5 o más narraciones seguidas sin un clip real.`,
    `   - **Frases COMPLETAS y cero repetición en bloques \`"clip"\`**: Ajusta \`start\`/\`end\` al principio y final REAL de la frase en el .SRT (+0.25 s de margen antes y después) para que NUNCA se corte una palabra o un grito a la mitad. PROHIBIDO usar un clip que repita literalmente lo que acaba de decir el narrador: el clip debe rematar, sorprender o hacer avanzar la escena. Evita tramos mudos o de ruido muerto.`,
    `   - Bloques \`"narrator"\`: una frase ágil y con gancho en ${opts.lang === 'LAT' ? 'español latino natural' : 'español de España natural'}, sin muletillas, sobre 1–4 planos (3.5–7 s). Calcula ~2.5 palabras/s para que la locución quepa con holgura y nunca se corte. Añade \`emphasisWords\` potentes. En el último segmento de la Parte ${partCount}, elige un cierre real (no cortes en mitad de un llanto o pelea).`,
    `   - Varía \`emotion\` (\`intrigue → tension → action → emotional → twist → climax\`), \`camera\` y \`transition\` (\`cut\`, \`zoom_cut\`, \`fast_dissolve\`) para mantener tensión visual constante.`,
    `6. **Reencuadre vertical explícito (sin IA visual interna en CineStudio)**:`,
    `   - **En escenas oscuras/nocturnas y primeros planos prioriza \`"smart_crop"\`** para que los rostros llenen la pantalla 9:16 y no queden diminutos entre franjas oscuras. Reserva \`"cinematic_hybrid"\` para planos generales luminosos o dos personajes.`,
    `   - Usa "framing": "smart_crop" | "full_vertical" | "cinematic_hybrid" | "blurred_background" | "original_cinema".`,
    `   - Usa "camera": "static" | "slow_zoom_in" | "slow_zoom_out" | "pan_center" | "pan_left" | "pan_right" | "smart_follow" | "detail_focus" | "auto".`,
    `   - Si no has visto el plano real, usa un encuadre seguro centrado ("position": "center", "x": 0.5, "y": 0.45); el editor permite afinar el foco en la previsualización selectiva opcional.`,
    `7. **SEO de TikTok por parte**:`,
    `   - "tiktok.description": máx. 280 caracteres.`,
    `   - "tiktok.hashtags": 5 a 8 hashtags válidos (#SinEspacios), sin afirmar popularidad no comprobada.`,
    `   - "tiktok.pinnedComment": pregunta o comentario fijado específico de esa parte.`,
    `   - NUNCA afirmes que la siguiente parte ya está publicada/subida si no lo sabes.`,
    `8. **Autochequeo obligatorio antes de devolver el JSON (NO TE LO SALTES)**:`,
    `   - Comprueba que TODOS los \`start\` (fuera de \`p1_s1\`/\`p1_s2\` con \`isFlashforward: true\`) cumplen \`start_1 <= start_2 <= ... <= start_N\` de principio a fin.`,
    `   - Comprueba que ningún \`"clip"\` corta una frase del .SRT a mitad de palabra ni repite lo dicho por el narrador justo antes.`,
    `   - Comprueba que el tono de la narración coincide con la escena y que el cierre de la Parte ${partCount} resuelve la historia.`,
    `9. **Formato de entrega estricto**:`,
    `   - Devuelve ÚNICAMENTE el JSON V3 válido y completo (sin bloques markdown \`\`\`, sin explicaciones antes ni después, o como archivo .json descargable).`,
    `   - Valida contra JSON_V3_SCHEMA.json (sin propiedades desconocidas, IDs únicos p1_s1..., end > start, schemaVersion: "3.0").`,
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
      `# CINESTUDIO PRO 3.0 — TARGETED REPAIR PROMPT`,
      ``,
      `Movie: "${opts.movieTitle}"`,
      `Your previous CineStudio V3 JSON failed one or more Quality Gate checks.`,
      ``,
      `## REPAIR RULES`,
      `1. Fix ONLY the segments/fields reported in the QA report below (e.g. out-of-range timestamps, fake referenceIds, narration overflow, chronology violations, TikTok description length, or framing fallbacks).`,
      `2. PRESERVE all valid segment IDs ("p1_s1", etc.) and untouched valid segments so existing synthesized voices and approved shots are reused.`,
      `3. Never invent referenceIds. If a shot cannot be verified from the contact sheets, set verification.status="unverified" with referenceIds=[].`,
      `4. Return ONLY the complete repaired CineStudio JSON V3 (schemaVersion: "3.0") with no markdown or extra text.`,
      ``,
      `## QA REPORT`,
      opts.qaReportJson,
      ``,
      `## PREVIOUS JSON`,
      opts.previousJson,
    ].join('\n');
  }

  return [
    `# CINESTUDIO PRO 3.0 — PROMPT DE REPARACIÓN DIRIGIDA`,
    ``,
    `Película: "${opts.movieTitle}"`,
    `El JSON V3 anterior presentó incidencias en el Quality Gate de CineStudio Pro 3.0.`,
    ``,
    `## REGLAS DE REPARACIÓN`,
    `1. Corrige ÚNICAMENTE los segmentos y campos afectados según el informe QA adjunto (tiempos fuera de rango, referenceIds inexistentes, exceso de duración de voz, saltos cronológicos, SEO > 280 caracteres, etc.).`,
    `2. PRESERVA exactamente los IDs ("p1_s1", etc.) y el contenido de todos los segmentos que ya son correctos para reutilizar sus locuciones y montaje.`,
    `3. No inventes referenceIds ni timestamps. Si un plano no se ha visto en contact sheets, usa verification.status="unverified" y referenceIds=[].`,
    `4. Devuelve ÚNICAMENTE el JSON V3 completo y corregido (schemaVersion: "3.0"), sin Markdown ni texto adicional.`,
    ``,
    `## INFORME QA DE INCIDENCIAS`,
    opts.qaReportJson,
    ``,
    `## JSON ANTERIOR`,
    opts.previousJson,
  ].join('\n');
}
