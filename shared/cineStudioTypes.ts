import type { StudioMotionLayer } from './studioMotionLayers';
import type {
  CineStudioSourceFailureCode,
  CineStudioSourceOption,
} from './cineStudioSourceResolver';
import type { CineStudioHookSoundId } from './cineStudioHookSounds';
export type { CineStudioHookSoundId };
export type CineStudioAspectRatio = '16:9' | '9:16' | '1:1';
export type CineStudioResolution = '576p' | '720p' | '1080p';
export type CineStudioNarrativeStyle =
  | 'epic'
  | 'viral_fast'
  | 'critic_ending'
  | 'trailer'
  | 'no_narrator';
export type CineStudioColorGrade =
  | 'none'
  | 'teal_orange'
  | 'dark_thriller'
  | 'vibrant_hdr'
  | 'retro_vhs'
  | 'topaz_4k_crisp';
export type CineStudioSubtitlePreset =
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
  | 'cinema_minimal'
  | 'neon_pop'
  | 'bold_yellow'
  | 'kinetic_glow_center'
  | 'single_word_flash'
  | 'none';
export type CineStudioReframeMode =
  | 'cinematic_hybrid'
  | 'smart_pan'
  | 'full_vertical'
  | 'letterbox_blur'
  | 'letterbox_black';
export type CineStudioEmotion =
  | 'neutral'
  | 'intrigue'
  | 'tension'
  | 'sadness'
  | 'surprise'
  | 'urgency'
  | 'emotional'
  | 'dramatic';
export type CineStudioCameraMode =
  | 'static'
  | 'slow_zoom'
  | 'slow_zoom_in'
  | 'slow_zoom_out'
  | 'pan_center'
  | 'pan_left'
  | 'pan_right'
  | 'smart_follow'
  | 'detail_focus'
  | 'auto';
export type CineStudioCliffhangerMode = 'metadata' | 'overlay' | 'on_screen' | 'narrator' | 'none';
export type CineStudioMusicMood =
  | 'none'
  | 'epic_tension'
  | 'dark_thriller'
  | 'emotional_drama'
  | 'epic_orchestral'
  | 'dark_tension'
  | 'action_synth'
  | 'emotional_piano';
export type CineStudioDubbingVariant = 'es-ES' | 'es-LAT' | 'en-US' | 'en-GB';
export type CineStudioTransition = 'cut' | 'crossfade' | 'fade_black';
export type CineStudioVoiceProvider = 'auto' | 'edge' | 'gemini';
export type CineStudioProjectStatus =
  | 'analyzing'
  | 'ready'
  | 'rendering'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type CineStudioPartBannerStyle =
  | 'top_bar_part_badge'
  | 'white_pov_header'
  | 'center_bio_cta'
  | 'floating_pill'
  | 'purple_cow_dots'
  | 'none';

export type CineStudioViralTemplate =
  | 'part_series_original'
  | 'pov_rhythm_edit'
  | 'flash_1word_cliffhanger'
  | 'sigma_bio_funnel'
  | 'dreamfilm_cold_open';

export type CineStudioViralAudioMode =
  | 'interleaved_hybrid'
  | 'original_only'
  | 'guided_narration';

export interface CineStudioAntiCopyrightConfig {
  dynamicZoom: boolean;
  subtleSpeedBoost: boolean;
  horizontalFlip: boolean;
}

export type CineStudioExportProfile = 'viral_growth_55s' | 'viral_standard_75s' | 'classic';
export type CineStudioEndingMode = 'cliffhanger_cut' | 'seamless_loop' | 'fade_black';

export interface CineStudioPartSocialCopy {
  partIndex: number;
  tiktokHook: string;
  hookBText?: string;
  tiktokCaption: string;
  mysteryCaption?: string;
  pinnedSearchComment?: string;
  revealComment?: string;
  tiktokHashtags: string[];
  globalGeoHashtags?: string[];
}

export type CineStudioWhisperMode = 'whisper' | 'srt' | 'hybrid';

export interface CineStudioWordTimestamp {
  text: string;
  startSec: number;
  endSec: number;
  startMs?: number;
  endMs?: number;
  probability?: number;
  lowConfidence?: boolean;
}

export type CineStudioTransitionMode = 'cut' | 'fast_dissolve' | 'zoom_cut' | 'fade_black';

export interface CineStudioSceneFocusKeyframe {
  timeOffsetSec: number;
  x: number;
  y?: number;
  zoom?: number;
}

export interface CineStudioSceneFocus {
  type?: 'face' | 'person' | 'two_subjects' | 'object' | 'action' | 'wide' | 'auto';
  target?: string;
  position?: 'auto' | 'left' | 'center' | 'right' | 'upper_center' | 'lower_center' | 'custom';
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  confidence?: number;
  keyframes?: CineStudioSceneFocusKeyframe[];
}

export interface CineStudioShotVerification {
  status:
    | 'frame_verified'
    | 'selective_verified'
    | 'research_inferred'
    | 'srt_inferred'
    | 'unverified';
  referenceIds?: string[];
  note?: string;
}

export interface CineStudioSceneVisualShot {
  startSec: number;
  endSec: number;
  sceneId?: string;
  camera: CineStudioCameraMode;
  framing?: CineStudioReframeMode;
  transition?: CineStudioTransition;
  visualIntent?: string;
  focus?: CineStudioSceneFocus;
  playbackRate?: number;
  isFlashforward?: boolean;
  verification?: CineStudioShotVerification;
}

export interface CineStudioAlternateHook {
  hookTitle: string;
  text: string;
  emotion?: CineStudioEmotion | 'action' | 'twist' | 'climax';
  emphasisWords?: string[];
  visuals: CineStudioSceneVisualShot[];
}

export interface CineStudioViralClipCut {
  startSec: number;
  endSec: number;
  sceneId?: string;
  camera?: CineStudioCameraMode;
  framing?: CineStudioReframeMode;
  transition?: CineStudioTransition;
  focus?: CineStudioSceneFocus;
  playbackRate?: number;
  dialogue?: string;
  verification?: CineStudioShotVerification;
}

export interface CineStudioViralClip {
  id: string;
  rank: 1 | 2 | 3 | 4 | 5;
  title: string;
  viralAngle?: string;
  hookTitle: string;
  introNarrator?: {
    text: string;
    emotion?: CineStudioEmotion | 'action' | 'twist' | 'climax';
    emphasisWords?: string[];
  };
  cuts: CineStudioViralClipCut[];
  dialogueSummary?: string;
  endingMode?: 'peak_cut' | 'cliffhanger_cut' | 'fade_black';
  tiktok?: {
    description: string;
    hashtags: string[];
    pinnedComment?: string;
    revealComment?: string;
  };
}

export interface CineStudioDialoguePeak {
  peakIndex: number;
  start: string;
  end: string;
  startSec: number;
  endSec: number;
  score: number;
  cueCount: number;
  sampleLines: string[];
}

export interface CineStudioPartMeta {
  partNumber: number;
  hookTitle: string;
  alternateHook?: CineStudioAlternateHook;
  targetDurationSec?: number;
  cliffhangerText?: string;
  cliffhangerMode?: CineStudioCliffhangerMode;
  storyBeats?: Array<{
    beatType: string;
    summary: string;
    segmentIds?: string[];
  }>;
  tiktokDescription?: string;
  tiktokHashtags?: string[];
  tiktokPinnedComment?: string;
  tiktokRevealComment?: string;
}

export interface CineStudioErrorReportIssue {
  part: number;
  segmentId: string;
  severity: 'error' | 'warning' | 'info';
  timestamp?: string;
  code: string;
  message: string;
  availableDuration?: number;
  generatedVoiceDuration?: number;
  suggestedAction: string;
}

export interface CineStudioPostRenderPartQc {
  partNumber: number;
  fileName: string;
  durationSec: number;
  sizeBytes?: number;
  fileSizeBytes?: number;
  width: number;
  height: number;
  videoCodec?: string;
  audioCodec?: string;
  fps?: number;
  sar?: string;
  hasAudio: boolean;
  blackFrameDetected: boolean;
  freezeDetected?: boolean;
  silenceDetected: boolean;
  targetLufs: number;
  measuredLufs?: number;
  measuredTruePeakDb?: number;
  lufsWithinTolerance?: boolean;
  truePeakWithinLimit?: boolean;
  passed: boolean;
  qcStatus?: 'passed' | 'passed_with_warnings' | 'failed';
  fallbackDegraded?: boolean;
  notes: string[];
}

export interface CineStudioErrorReport {
  reportVersion: '1.0' | '3.0';
  movie: string;
  schemaVersion: '1.0' | '2.0' | '3.0';
  status: 'ok' | 'warnings' | 'needs_correction';
  generatedAt: string;
  srtOnlyLimitedMode?: boolean;
  semanticDisclaimer?: string;
  reframingMetrics?: {
    totalShots: number;
    explicitFocusCount: number;
    geometricMotionFallbackCount: number;
    hybridFallbackCount: number;
    blurredFallbackCount: number;
    lowConfidenceCount: number;
    averageImageOccupancyRatio: number;
    cropDetectAppliedCount: number;
  };
  storyCoverage?: {
    semanticVerification: 'external_ai_declared_only';
    declaredBeatsCount: number;
    declaredBeatTypes: string[];
    hasPremise: boolean;
    hasConflict: boolean;
    hasClimax: boolean;
    hasResolutionInLastPart: boolean;
    note: string;
  };
  summary: {
    totalParts: number;
    totalSegments: number;
    errorsCount: number;
    warningsCount: number;
    infoCount?: number;
  };
  issues: CineStudioErrorReportIssue[];
  postRenderQc?: CineStudioPostRenderPartQc[];
}

export interface CineStudioSceneCandidate {
  id: string;
  startSec: number;
  durationSec: number;
  partHint: number;
  audioPeakScore: number;
  motionScore: number;
  focalPanRatio: number;
  sceneTag: string;
  isDarkOrStatic: boolean;
  thumbnailDataUrl?: string;
}

export interface CineStudioSceneClip {
  motionLayers?: StudioMotionLayer[];
  id: string;
  partIndex: number;
  actTitle: string;
  sourceStartSec: number;
  sourceDurationSec: number;
  trimInSec: number;
  trimOutSec: number;
  speed: number;
  transition: CineStudioTransition;
  narrationText: string;
  subtitleText: string;
  wordTimestamps: CineStudioWordTimestamp[];
  narrationAudioFile?: string;
  narrationAudioUrl?: string;
  narrationDurationSec?: number;
  narrationDelaySec?: number;
  minRenderedDurationSec?: number;
  voiceAtempoOverride?: number;
  keepOriginalDialogue: boolean;
  originalVolume: number;
  focalPanRatio: number;
  thumbnailDataUrl?: string;
  audioPeakScore: number;
  sceneSummary?: string;
  shotPrompt?: string;
  cameraCue?: string;
  emotion?: CineStudioEmotion;
  emphasisWords?: string[];
  beatLabel?: string;
  calloutText?: string;
  visuals?: CineStudioSceneVisualShot[];
  framingOverride?: CineStudioReframeMode;
  focus?: CineStudioSceneFocus;
  sceneRefId?: string;
  isFlashforward?: boolean;
  allowReuse?: boolean;
  verification?: CineStudioShotVerification;
  selectivePreviewFile?: string;
  selectivePreviewUrl?: string;
  selectiveVerifiedAt?: number;
  captionTimingSource?: 'tts_exact' | 'estimated' | 'whisper_http' | 'whisper_cpp' | 'ffmpeg_whisper' | 'srt_aligned';
  captionSource?: string;
  captionFallbackUsed?: boolean;
  captionFallbackReason?: string;
  captionWarnings?: string[];
  detectedLanguage?: string;
  detectedLanguageProbability?: number;
  lightingNote?: string;
  dialogueLine?: string;
  sceneIdeas?: string[];
  tags?: string[];
}

export interface CineStudioAnalysisReport {
  streamResolved: boolean;
  sourceKind: 'hls' | 'mp4' | 'synthetic' | 'unknown';
  sourceDurationSec: number;
  sourceWidth?: number;
  sourceHeight?: number;
  detectedAudioStreams: Array<{ index: number; lang: string; codec: string }>;
  detectedSubtitleTracks: Array<{ index: number; lang: string; codec: string }>;
  extractedSubtitleCuesCount: number;
  detectedSceneCutsSec: number[];
  peakMomentsSec: number[];
  visualSamplesAnalyzed: number;
  antiSpoilerMaxSec: number | null;
  streamStartTimeSec?: number;
  isHdr?: boolean;
  strategyUsed:
    | 'multimodal_vision_subtitles'
    | 'vision_scene_detect'
    | 'heuristic_scene_detect';
  aiEngineMeta?: CineStudioAiEngineMeta;
  analyzedAt: number;
}

export type CineStudioAiAssistAction =
  | 'generate_script'
  | 'synopsis'
  | 'scene_ideas'
  | 'shot_prompts'
  | 'polish_dialogue'
  | 'titles_tags'
  | 'structure_sequences'
  | 'copilot_curate';

export interface CineStudioAiEngineMeta {
  engine: 'gemini' | 'deterministic';
  model: string;
  fallbackUsed: boolean;
  fallbackReason?: string;
  lastAction?: CineStudioAiAssistAction | 'analyze_plan' | 'copilot';
  durationMs?: number;
  updatedAt?: number;
}

export interface CineStudioAiCapabilityFunction {
  action: CineStudioAiAssistAction;
  label: string;
  engine: 'deterministic' | 'gemini';
  fallbackBehavior: string;
  description: string;
}

export interface CineStudioAiCapabilityManifest {
  configured: boolean;
  healthy: boolean;
  model: string;
  studioFunctions: CineStudioAiCapabilityFunction[];
  deterministicFunctions: Array<{
    feature: string;
    engine: string;
    description: string;
  }>;
  fallbackPolicy: string;
}

export interface CineStudioAiAssistRequest {
  action: CineStudioAiAssistAction;
  sceneId?: string;
  instruction?: string;
}

export interface CineStudioAiAssistResult {
  action: CineStudioAiAssistAction;
  fallbackUsed: boolean;
  fallbackReason?: string;
  model: string;
  durationMs: number;
  summary: string;
  generatedText?: string;
  items?: string[];
  project: CineStudioProject;
}

export interface CineStudioRenderedPartOutput {
  partIndex: number;
  partKey: string;
  actTitle: string;
  durationSec: number;
  sizeBytes: number;
  fileName: string;
  videoUrl: string;
  hookBVideoUrl?: string;
  hookBFileName?: string;
  hookBDurationSec?: number;
  hookBSizeBytes?: number;
  coverPngUrl?: string;
  coverPngFileName?: string;
  tiktokHook?: string;
  tiktokCaption?: string;
  tiktokHashtags?: string[];
  pinnedSearchComment?: string;
  revealComment?: string;
}

export interface CineStudioRenderedViralClipOutput {
  id: string;
  rank: 1 | 2 | 3 | 4 | 5;
  title: string;
  viralAngle?: string;
  hookTitle: string;
  durationSec: number;
  sizeBytes: number;
  fileKey?: string;
  fileName: string;
  videoUrl: string;
  tiktokDescription?: string;
  tiktokHashtags?: string[];
  pinnedComment?: string;
  revealComment?: string;
  captionSources?: string[];
  skippedCutsCount?: number;
}

export interface CineStudioSocialCopy {
  youtubeTitle: string;
  tiktokHook: string;
  description: string;
  hashtags: string[];
  chaptersText: string;
}

export interface CineStudioOutputs {
  masterFileName?: string;
  masterUrl?: string;
  masterDurationSec?: number;
  masterSizeBytes?: number;
  masterSha256?: string;
  verticalMasterUrl?: string;
  verticalFileName?: string;
  verticalSizeBytes?: number;
  thumbnailUrl?: string;
  srtUrl?: string;
  assUrl?: string;
  zipUrl?: string;
  reportUrl?: string;
  originalJsonUrl?: string;
  optimizedJsonUrl?: string;
  referencePackUrl?: string;
  parts: CineStudioRenderedPartOutput[];
  viralClips?: CineStudioRenderedViralClipOutput[];
  socialCopy?: CineStudioSocialCopy;
  partSocialCopy?: CineStudioPartSocialCopy[];
}

export type CineStudioPartRenderStatus =
  | 'pending'
  | 'queued'
  | 'rendering_scenes'
  | 'assembling'
  | 'completed'
  | 'failed';

export interface CineStudioPartRenderProgress {
  partIndex: number;
  partNumber: number;
  kind?: 'part' | 'viral_clip';
  clipId?: string;
  status: CineStudioPartRenderStatus;
  progressPct: number;
  scenesCompleted: number;
  scenesTotal: number;
  message: string;
  error?: string;
}

export interface CineStudioProject {
  id: string;
  title: string;
  origTitle?: string;
  year?: string;
  tmdbId?: number;
  catalogId?: string;
  imdbId?: string;
  releaseDate?: string;
  providerId?: string;
  xtreamProviderId?: string;
  platform?: string;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  poster?: string;
  preferLang: string;
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  directUrl?: string;
  activeSourceLabel?: string;
  activeSourceProvider?: string;
  activeSourceLang?: string;
  availableSources?: CineStudioSourceOption[];
  sourceFailureCode?: CineStudioSourceFailureCode;
  sourceDiagnostic?: string;
  partCount: 1 | 2 | 3 | 4 | 5 | 6;
  targetDurationMin: 1 | 2 | 3 | 4 | 5 | 6 | 10;
  aspectRatio: CineStudioAspectRatio;
  resolution: CineStudioResolution;
  narrativeStyle: CineStudioNarrativeStyle;
  spoilerFree: boolean;
  colorGrade: CineStudioColorGrade;
  subtitlePreset: CineStudioSubtitlePreset;
  reframeMode: CineStudioReframeMode;
  introCardEnabled: boolean;
  watermarkEnabled: boolean;
  watermarkText: string;
  musicMood: CineStudioMusicMood;
  musicVolume: number;
  duckingEnabled: boolean;
  narrationEnabled: boolean;
  voiceProvider: CineStudioVoiceProvider;
  voiceId: string;
  voiceRate: number;
  exportDualVertical: boolean;
  viralFactoryMode?: boolean;
  /** Opt-in evidence-first workflow; existing projects keep their legacy format. */
  editorialEvidence?: boolean;
  viralTemplate?: CineStudioViralTemplate;
  viralAudioMode?: CineStudioViralAudioMode;
  interleaveLeadInSec?: number;
  povHeaderText?: string;
  partBannerStyle?: CineStudioPartBannerStyle;
  cliffhangerOutroBadge?: boolean;
  antiCopyrightConfig?: CineStudioAntiCopyrightConfig;
  tiktokCensorSubtitles?: boolean;
  mysteryNoTitleMode?: boolean;
  globalGeoHashtagsMode?: boolean;
  coldOpenNoSubsSec?: number;
  doubleHookMotionEnabled?: boolean;
  viralClipRenderProgress?: CineStudioPartRenderProgress[];
  schemaVersion?: '1.0' | '2.0' | '3.0';
  exportQualityProfile?: 'light' | 'balanced' | 'high';
  maxPartSizeMb?: number;
  targetFps?: 24 | 25 | 30;
  srtOffsetMs?: number;
  srtDriftRatio?: number;
  syncConfidence?: number;
  dubbingVariant?: CineStudioDubbingVariant;
  avoidHardsubs?: boolean;
  selectedAudioStreamIndex?: number;
  whisperMode?: CineStudioWhisperMode;
  whisperLanguage?: string;
  customPronunciationDict?: Record<string, string>;
  srtOnlyLimitedMode?: boolean;
  captionsConfig?: {
    style?: string;
    fontFamily?: string;
    fontWeight?: number;
    fontSize?: number;
    maxWordsPerBlock?: number;
    maxLines?: number;
    primaryColor?: string;
    activeColor?: string;
    strokeColor?: string;
    strokeWidth?: number;
    position?: 'lower_middle' | 'center' | 'bottom_safe' | 'upper_middle';
    animation?: 'word_pop' | 'karaoke_sweep' | 'fade' | 'none';
    avoidFaces?: boolean;
    respectSafeZone?: boolean;
    safeZone?: 'tiktok' | 'reels' | 'shorts' | 'universal';
  };
  audioMixConfig?: {
    narratorVolume?: number;
    originalDuringNarration?: number;
    originalDuringClips?: number;
    duckingAttackMs?: number;
    duckingReleaseMs?: number;
    lufsTolerance?: number;
  };
  voiceFitConfig?: {
    fitMode?: 'adaptive' | 'strict';
    minAdaptRatio?: number;
    maxAdaptRatio?: number;
  };
  referencePackInfo?: {
    packVersion: '3.0';
    profile: 'compact' | 'balanced' | 'detailed' | 'light';
    videoHash: string;
    generatedAt: string;
    totalSizeBytes: number;
    scenesCount: number;
    framesCount: number;
    sheetsCount: number;
    coveragePct?: number;
    maxGapSec?: number;
    srtOriginalSha256?: string;
    warningsCount?: number;
    qualityGatePassed?: boolean;
    qualityGateStatus?: 'ready' | 'incomplete' | 'failed';
    qualityGateReasons?: string[];
    diagnosticZipFileName?: string;
    sceneDetectionMode?: 'shot_cut_detected' | 'uniform_segmentation';
    extractionMode?: string;
    files: string[];
    splitVolumes: Array<{
      volumeNumber: number;
      totalVolumes: number;
      fileName: string;
      startMs: number;
      endMs: number;
      sizeBytes: number;
    }>;
  };
  showMovieTitle?: boolean;
  showPartNumber?: boolean;
  showProgressBar?: boolean;
  optimizeRepeatedCamera?: boolean;
  separateParts?: boolean;
  combinedVideo?: boolean;
  targetLufs?: number;
  truePeakDb?: number;
  exportProfile?: CineStudioExportProfile;
  endingMode?: CineStudioEndingMode;
  hideMovieTitleInSeo?: boolean;
  clipPlaybackRate?: number;
  sfxEnabled?: boolean;
  sfxVolume?: number;
  hookSoundId?: CineStudioHookSoundId;
  viralClips?: CineStudioViralClip[];
  originalScriptJson?: string;
  optimizedScriptV2?: Record<string, unknown>;
  optimizedScriptV3?: Record<string, unknown>;
  errorReport?: CineStudioErrorReport;
  partMeta?: CineStudioPartMeta[];
  status: CineStudioProjectStatus;
  progressPct: number;
  statusMessage: string;
  error?: string;
  partRenderProgress?: CineStudioPartRenderProgress[];
  analysis?: CineStudioAnalysisReport;
  synopsis?: string;
  sceneIdeas?: string[];
  aiEngineMeta?: CineStudioAiEngineMeta;
  candidatePool: CineStudioSceneCandidate[];
  scenes: CineStudioSceneClip[];
  outputs: CineStudioOutputs;
  createdAt: number;
  updatedAt: number;
}

export interface AnalyzeCineStudioInput {
  title: string;
  /** Optional user-authorized text; timestamps must match the selected edition. */
  screenplayText?: string;
  timedSubtitlesText?: string;
  /** Optional JSON script generated by external Gemini/ChatGPT chat. */
  externalScriptJson?: string;
  origTitle?: string;
  year?: string;
  tmdbId?: number;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  poster?: string;
  preferLang?: string;
  partCount?: 1 | 2 | 3 | 4 | 5 | 6;
  targetDurationMin?: 1 | 2 | 3 | 4 | 5 | 6 | 10;
  aspectRatio?: CineStudioAspectRatio;
  resolution?: CineStudioResolution;
  narrativeStyle?: CineStudioNarrativeStyle;
  spoilerFree?: boolean;
  colorGrade?: CineStudioColorGrade;
  subtitlePreset?: CineStudioSubtitlePreset;
  reframeMode?: CineStudioReframeMode;
  musicMood?: CineStudioMusicMood;
  narrationEnabled?: boolean;
  voiceProvider?: CineStudioVoiceProvider;
  voiceId?: string;
  viralFactoryMode?: boolean;
  /** Opt-in evidence-first workflow; existing projects keep their legacy format. */
  editorialEvidence?: boolean;
  viralTemplate?: CineStudioViralTemplate;
  viralAudioMode?: CineStudioViralAudioMode;
  interleaveLeadInSec?: number;
  povHeaderText?: string;
  partBannerStyle?: CineStudioPartBannerStyle;
  cliffhangerOutroBadge?: boolean;
  antiCopyrightConfig?: CineStudioAntiCopyrightConfig;
  tiktokCensorSubtitles?: boolean;
  mysteryNoTitleMode?: boolean;
  globalGeoHashtagsMode?: boolean;
  coldOpenNoSubsSec?: number;
  showMovieTitle?: boolean;
  showPartNumber?: boolean;
  showProgressBar?: boolean;
  optimizeRepeatedCamera?: boolean;
  separateParts?: boolean;
  combinedVideo?: boolean;
  exportProfile?: CineStudioExportProfile;
  endingMode?: CineStudioEndingMode;
  hideMovieTitleInSeo?: boolean;
  clipPlaybackRate?: number;
  sfxEnabled?: boolean;
  sfxVolume?: number;
  hookSoundId?: CineStudioHookSoundId;
  exportQualityProfile?: 'light' | 'balanced' | 'high';
  maxPartSizeMb?: number;
  targetFps?: 24 | 25 | 30;
  srtOffsetMs?: number;
  srtDriftRatio?: number;
  syncConfidence?: number;
  dubbingVariant?: CineStudioDubbingVariant;
  avoidHardsubs?: boolean;
  selectedAudioStreamIndex?: number;
  customPronunciationDict?: Record<string, string>;
  customSrtText?: string;
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  directUrl?: string;
  catalogId?: string;
  imdbId?: string;
  releaseDate?: string;
  providerId?: string;
  xtreamProviderId?: string;
  platform?: string;
  activeSourceLabel?: string;
  activeSourceProvider?: string;
  runtimeMin?: number;
}

export const CINE_STUDIO_VOICES = [
  { id: 'es-ES-AlvaroNeural', label: 'Álvaro (España · Narrador Cine · Recomendado)', lang: 'ES', variant: 'es-ES', provider: 'edge' },
  { id: 'es-ES-XimenaNeural', label: 'Ximena (España · Clara y Dinámica)', lang: 'ES', variant: 'es-ES', provider: 'edge' },
  { id: 'es-MX-JorgeNeural', label: 'Jorge (Latino MX · Épico Recap)', lang: 'LAT', variant: 'es-LAT', provider: 'edge' },
  { id: 'es-MX-DaliaNeural', label: 'Dalia (Latino MX · Dinámica Viral)', lang: 'LAT', variant: 'es-LAT', provider: 'edge' },
  { id: 'es-US-AlonsoNeural', label: 'Alonso (Latino Neutro US · Narrador)', lang: 'LAT', variant: 'es-LAT', provider: 'edge' },
  { id: 'es-CO-GonzaloNeural', label: 'Gonzalo (Latino CO · Documental)', lang: 'LAT', variant: 'es-LAT', provider: 'edge' },
  { id: 'es-AR-TomasNeural', label: 'Tomás (Rioplatense · Narrador)', lang: 'LAT', variant: 'es-LAT', provider: 'edge' },
  { id: 'en-US-ChristopherNeural', label: 'Christopher (English US · Movie Narrator)', lang: 'EN', variant: 'en-US', provider: 'edge' },
  { id: 'en-US-AriaNeural', label: 'Aria (English US · Dynamic Storyteller)', lang: 'EN', variant: 'en-US', provider: 'edge' },
  { id: 'en-GB-RyanNeural', label: 'Ryan (English UK · Cinema Narrator)', lang: 'EN', variant: 'en-GB', provider: 'edge' },
  { id: 'en-GB-SoniaNeural', label: 'Sonia (English UK · Clear Narrative)', lang: 'EN', variant: 'en-GB', provider: 'edge' },
  { id: 'en-US-AndrewMultilingualNeural', label: 'Andrew (Multilingüe ES + EN · Cine/Recap)', lang: 'MULTI', variant: 'MULTI', provider: 'edge' },
  { id: 'en-US-BrianMultilingualNeural', label: 'Brian (Multilingüe ES + EN · Documental)', lang: 'MULTI', variant: 'MULTI', provider: 'edge' },
  { id: 'en-US-EmmaMultilingualNeural', label: 'Emma (Multilingüe ES + EN · Narrativa)', lang: 'MULTI', variant: 'MULTI', provider: 'edge' },
] as const;

export type CineStudioVoiceEntry = (typeof CINE_STUDIO_VOICES)[number];

const CINE_STUDIO_VOICE_LABELS_EN: Record<string, string> = {
  'es-ES-AlvaroNeural': 'Álvaro (Spain · Movie Narrator · Recommended)',
  'es-ES-XimenaNeural': 'Ximena (Spain · Clear & Dynamic)',
  'es-MX-JorgeNeural': 'Jorge (Latin AM MX · Epic Recap)',
  'es-MX-DaliaNeural': 'Dalia (Latin AM MX · Dynamic Viral)',
  'es-US-AlonsoNeural': 'Alonso (Neutral Latin US · Narrator)',
  'es-CO-GonzaloNeural': 'Gonzalo (Latin AM CO · Documentary)',
  'es-AR-TomasNeural': 'Tomás (Rioplatense · Narrator)',
  'en-US-ChristopherNeural': 'Christopher (English US · Movie Narrator)',
  'en-US-AriaNeural': 'Aria (English US · Dynamic Storyteller)',
  'en-GB-RyanNeural': 'Ryan (English UK · Cinema Narrator)',
  'en-GB-SoniaNeural': 'Sonia (English UK · Clear Narrative)',
  'en-US-AndrewMultilingualNeural': 'Andrew (Multilingual ES + EN · Cinema/Recap)',
  'en-US-BrianMultilingualNeural': 'Brian (Multilingual ES + EN · Documentary)',
  'en-US-EmmaMultilingualNeural': 'Emma (Multilingual ES + EN · Narrative)',
};

export function getCineStudioVoiceLabel(voice: CineStudioVoiceEntry, isEn: boolean): string {
  return isEn ? CINE_STUDIO_VOICE_LABELS_EN[voice.id] || voice.label : voice.label;
}

export function normalizeDubbingVariant(
  dubbingVariant?: string,
  preferLang?: string
): CineStudioDubbingVariant {
  const raw = String(dubbingVariant || '').trim();
  if (raw === 'es-ES' || raw === 'es-LAT' || raw === 'en-US' || raw === 'en-GB') {
    return raw;
  }
  const up = String(preferLang || 'ES').trim().toUpperCase();
  if (up === 'LAT') return 'es-LAT';
  if (up === 'EN' || up === 'EN-US') return 'en-US';
  if (up === 'EN-GB' || up === 'UK') return 'en-GB';
  return 'es-ES';
}

export function defaultVoiceForLang(preferLang: string, dubbingVariant?: string): string {
  const variant = normalizeDubbingVariant(dubbingVariant, preferLang);
  if (variant === 'en-US') return 'en-US-ChristopherNeural';
  if (variant === 'en-GB') return 'en-GB-RyanNeural';
  if (variant === 'es-LAT') return 'es-US-AlonsoNeural';
  return 'es-ES-AlvaroNeural';
}

export function resolveVoiceVariant(voiceId: string): string {
  const entry = CINE_STUDIO_VOICES.find((v) => v.id === voiceId);
  if (entry) return entry.variant;
  const lower = String(voiceId || '').toLowerCase();
  if (lower.startsWith('es-es')) return 'es-ES';
  if (lower.startsWith('es-')) return 'es-LAT';
  if (lower.startsWith('en-gb')) return 'en-GB';
  if (lower.startsWith('en-')) return 'en-US';
  return 'MULTI';
}

export function isVoiceVariantCompatible(
  voiceId: string,
  dubbingVariant?: string,
  preferLang?: string
): { compatible: boolean; expectedVariant: CineStudioDubbingVariant; actualVariant: string } {
  const expectedVariant = normalizeDubbingVariant(dubbingVariant, preferLang);
  const actualVariant = resolveVoiceVariant(voiceId);
  if (actualVariant === 'MULTI') {
    return { compatible: true, expectedVariant, actualVariant };
  }
  return {
    compatible: actualVariant === expectedVariant,
    expectedVariant,
    actualVariant,
  };
}

export function isVoiceCompatibleWithLang(voiceId: string, preferLang: string): boolean {
  const entry = CINE_STUDIO_VOICES.find((v) => v.id === voiceId);
  if (!entry) return false;
  if (entry.lang === 'MULTI') return true;
  const up = String(preferLang || 'ES').trim().toUpperCase();
  if (up === 'EN') return entry.lang === 'EN';
  return entry.lang === 'ES' || entry.lang === 'LAT';
}


