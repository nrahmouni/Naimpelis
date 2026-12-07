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
  | 'retro_vhs';
export type CineStudioSubtitlePreset =
  | 'viral_karaoke'
  | 'cinema_minimal'
  | 'neon_pop'
  | 'bold_yellow'
  | 'none';
export type CineStudioReframeMode = 'smart_pan' | 'letterbox_blur';
export type CineStudioMusicMood =
  | 'none'
  | 'epic_orchestral'
  | 'dark_tension'
  | 'action_synth'
  | 'emotional_piano';
export type CineStudioVoiceProvider = 'auto' | 'edge' | 'gemini';
export type CineStudioTransition = 'crossfade' | 'cut' | 'fade_black' | 'flash';

export interface CineStudioWordTimestamp {
  text: string;
  startSec: number;
  endSec: number;
}

export interface CineStudioSceneCandidate {
  id: string;
  startSec: number;
  durationSec: number;
  partHint: number;
  thumbnailDataUrl?: string;
  audioPeakScore: number;
  motionScore: number;
  focalPanRatio: number;
  sceneTag: string;
  dialogueSnippet?: string;
  isDarkOrStatic?: boolean;
}

export interface CineStudioSceneClip {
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
  narrationAudioFile?: string;
  narrationAudioUrl?: string;
  narrationDurationSec?: number;
  wordTimestamps: CineStudioWordTimestamp[];
  subtitleText: string;
  keepOriginalDialogue: boolean;
  originalVolume: number;
  focalPanRatio: number;
  thumbnailDataUrl?: string;
  audioPeakScore: number;
  sceneSummary: string;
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
  strategyUsed: 'multimodal_vision_subtitles' | 'vision_scene_detect' | 'heuristic_scene_detect';
  analyzedAt: number;
}

export interface CineStudioRenderedPartOutput {
  partIndex: number;
  partKey: string;
  actTitle: string;
  durationSec: number;
  sizeBytes: number;
  fileName: string;
  videoUrl: string;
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
  socialCopy?: {
    hookTitle: string;
    description: string;
    hashtags: string[];
  };
  parts: CineStudioRenderedPartOutput[];
}

export interface CineStudioProject {
  id: string;
  title: string;
  origTitle?: string;
  year?: string;
  tmdbId?: number;
  poster?: string;
  preferLang: string;
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  directUrl?: string;
  partCount: 2 | 3 | 4 | 5;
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
  status: 'draft' | 'analyzing' | 'ready' | 'rendering' | 'completed' | 'failed' | 'cancelled';
  progressPct: number;
  statusMessage: string;
  error?: string;
  analysis?: CineStudioAnalysisReport;
  candidatePool: CineStudioSceneCandidate[];
  scenes: CineStudioSceneClip[];
  outputs: CineStudioOutputs;
  createdAt: number;
  updatedAt: number;
}

export interface AnalyzeCineStudioInput {
  title: string;
  origTitle?: string;
  year?: string;
  tmdbId?: number;
  poster?: string;
  runtimeMin?: number;
  preferLang?: string;
  partCount?: 2 | 3 | 4 | 5;
  targetDurationMin?: 1 | 2 | 3 | 4 | 5 | 6 | 10;
  aspectRatio?: CineStudioAspectRatio;
  resolution?: CineStudioResolution;
  narrativeStyle?: CineStudioNarrativeStyle;
  spoilerFree?: boolean;
  narrationEnabled?: boolean;
  voiceProvider?: CineStudioVoiceProvider;
  voiceId?: string;
  subtitlePreset?: CineStudioSubtitlePreset;
  colorGrade?: CineStudioColorGrade;
  reframeMode?: CineStudioReframeMode;
  musicMood?: CineStudioMusicMood;
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  directUrl?: string;
}

export const CINE_STUDIO_VOICES = [
  { id: 'es-ES-AlvaroNeural', label: 'Álvaro · Castellano (Épico)', lang: 'ES', provider: 'edge' as const },
  { id: 'es-ES-ElviraNeural', label: 'Elvira · Castellano (Cinematográfica)', lang: 'ES', provider: 'edge' as const },
  { id: 'es-MX-JorgeNeural', label: 'Jorge · Latino (Viral YouTube)', lang: 'LAT', provider: 'edge' as const },
  { id: 'es-MX-DaliaNeural', label: 'Dalia · Latino (Narrativa)', lang: 'LAT', provider: 'edge' as const },
  { id: 'en-US-AndrewNeural', label: 'Andrew · English (Trailer)', lang: 'EN', provider: 'edge' as const },
  { id: 'en-US-AvaNeural', label: 'Ava · English (Storyteller)', lang: 'EN', provider: 'edge' as const },
  { id: 'gemini:Charon', label: 'Charon · Gemini Neural Deep', lang: 'ALL', provider: 'gemini' as const },
  { id: 'gemini:Kore', label: 'Kore · Gemini Neural Clear', lang: 'ALL', provider: 'gemini' as const },
  { id: 'gemini:Fenrir', label: 'Fenrir · Gemini Neural Dramatic', lang: 'ALL', provider: 'gemini' as const },
];
