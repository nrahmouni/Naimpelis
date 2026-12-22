import type { StudioMotionLayer } from './studioMotionLayers';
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
  | 'cinematic_bold'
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
export type CineStudioCliffhangerMode = 'metadata' | 'overlay' | 'narrator' | 'none';
export type CineStudioMusicMood =
  | 'none'
  | 'epic_orchestral'
  | 'dark_tension'
  | 'action_synth'
  | 'emotional_piano';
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

export interface CineStudioPartSocialCopy {
  partIndex: number;
  tiktokHook: string;
  tiktokCaption: string;
  mysteryCaption?: string;
  pinnedSearchComment?: string;
  tiktokHashtags: string[];
  globalGeoHashtags?: string[];
}

export interface CineStudioWordTimestamp {
  text: string;
  startSec: number;
  endSec: number;
}

export interface CineStudioSceneVisualShot {
  startSec: number;
  endSec: number;
  camera: CineStudioCameraMode;
  framing?: CineStudioReframeMode;
  transition?: CineStudioTransition;
}

export interface CineStudioPartMeta {
  partNumber: number;
  hookTitle: string;
  targetDurationSec?: number;
  cliffhangerText?: string;
  cliffhangerMode?: CineStudioCliffhangerMode;
}

export interface CineStudioErrorReportIssue {
  part: number;
  segmentId: string;
  severity: 'error' | 'warning';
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
  width: number;
  height: number;
  hasAudio: boolean;
  blackFrameDetected: boolean;
  silenceDetected: boolean;
  targetLufs: number;
  passed: boolean;
  notes: string[];
}

export interface CineStudioErrorReport {
  reportVersion: '1.0';
  movie: string;
  schemaVersion: '1.0' | '2.0';
  status: 'ok' | 'warnings' | 'needs_correction';
  generatedAt: string;
  summary: {
    totalParts: number;
    totalSegments: number;
    errorsCount: number;
    warningsCount: number;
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
  visuals?: CineStudioSceneVisualShot[];
  framingOverride?: CineStudioReframeMode;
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
  tiktokHook?: string;
  tiktokCaption?: string;
  tiktokHashtags?: string[];
  pinnedSearchComment?: string;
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
  socialCopy?: CineStudioSocialCopy;
  partSocialCopy?: CineStudioPartSocialCopy[];
}

export interface CineStudioProject {
  id: string;
  title: string;
  origTitle?: string;
  year?: string;
  tmdbId?: number;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  poster?: string;
  preferLang: string;
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  directUrl?: string;
  partCount: 2 | 3 | 4 | 5 | 6;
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
  schemaVersion?: '1.0' | '2.0';
  showMovieTitle?: boolean;
  showPartNumber?: boolean;
  showProgressBar?: boolean;
  optimizeRepeatedCamera?: boolean;
  separateParts?: boolean;
  combinedVideo?: boolean;
  targetLufs?: number;
  truePeakDb?: number;
  originalScriptJson?: string;
  optimizedScriptV2?: Record<string, unknown>;
  errorReport?: CineStudioErrorReport;
  partMeta?: CineStudioPartMeta[];
  status: CineStudioProjectStatus;
  progressPct: number;
  statusMessage: string;
  error?: string;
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
  partCount?: 2 | 3 | 4 | 5 | 6;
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
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  directUrl?: string;
  runtimeMin?: number;
}

export const CINE_STUDIO_VOICES = [
  { id: 'es-ES-AlvaroNeural', label: 'Álvaro (España · Narrador Cine · Recomendado)', lang: 'ES', provider: 'edge' },
  { id: 'es-ES-XimenaNeural', label: 'Ximena (España · Clara y Dinámica)', lang: 'ES', provider: 'edge' },
  { id: 'es-MX-JorgeNeural', label: 'Jorge (Latino · Épico Recap)', lang: 'LAT', provider: 'edge' },
  { id: 'es-MX-DaliaNeural', label: 'Dalia (Latino · Dinámica Viral)', lang: 'LAT', provider: 'edge' },
  { id: 'es-AR-TomasNeural', label: 'Tomás (Rioplatense · Narrador)', lang: 'LAT', provider: 'edge' },
  { id: 'en-US-ChristopherNeural', label: 'Christopher (English US · Movie Narrator)', lang: 'EN', provider: 'edge' },
  { id: 'en-US-AriaNeural', label: 'Aria (English US · Dynamic Storyteller)', lang: 'EN', provider: 'edge' },
  { id: 'en-GB-RyanNeural', label: 'Ryan (English UK · Cinema Narrator)', lang: 'EN', provider: 'edge' },
  { id: 'en-GB-SoniaNeural', label: 'Sonia (English UK · Clear Narrative)', lang: 'EN', provider: 'edge' },
  { id: 'en-US-AndrewMultilingualNeural', label: 'Andrew (Multilingüe ES + EN · Cine/Recap)', lang: 'MULTI', provider: 'edge' },
  { id: 'en-US-BrianMultilingualNeural', label: 'Brian (Multilingüe ES + EN · Documental)', lang: 'MULTI', provider: 'edge' },
  { id: 'en-US-EmmaMultilingualNeural', label: 'Emma (Multilingüe ES + EN · Narrativa)', lang: 'MULTI', provider: 'edge' },
] as const;

export type CineStudioVoiceEntry = (typeof CINE_STUDIO_VOICES)[number];

export function defaultVoiceForLang(preferLang: string): string {
  const up = String(preferLang || 'ES').trim().toUpperCase();
  if (up === 'EN') return 'en-US-ChristopherNeural';
  if (up === 'LAT') return 'es-MX-JorgeNeural';
  return 'es-ES-AlvaroNeural';
}

export function isVoiceCompatibleWithLang(voiceId: string, preferLang: string): boolean {
  const entry = CINE_STUDIO_VOICES.find((v) => v.id === voiceId);
  if (!entry) return false;
  if (entry.lang === 'MULTI') return true;
  const up = String(preferLang || 'ES').trim().toUpperCase();
  if (up === 'EN') return entry.lang === 'EN';
  return entry.lang === 'ES' || entry.lang === 'LAT';
}


