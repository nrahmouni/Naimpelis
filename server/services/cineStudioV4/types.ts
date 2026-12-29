export type MusicMood = 'auto' | 'dark_thriller' | 'emotional_drama' | 'epic_tension' | 'none';
export type ResolvedMusicMood = Exclude<MusicMood, 'auto'>;
export type LlmProvider = 'amd' | 'gemini' | 'free';

export interface PlotContext {
  overview?: string;
  tagline?: string;
  genres: string[];
  cast: Array<{ actor: string; character: string }>;
}

export interface Input {
  sourceRef?: string;
  sourceIndex?: number;
  framing?: 'cinema' | 'smart';
  musicMood?: MusicMood;
  title: string;
  origTitle?: string;
  year?: number;
  tmdbId?: number;
  catalogId?: string;
  mediaType: 'movie' | 'tv';
  season?: number;
  episode?: number;
  preferLang: 'es' | 'lat' | 'en' | 'vose';
  voiceId: string;
  colabCutsMs?: number[];
  timedSubtitlesText?: string;
  partCount: number;
  partDurationSec: number;
  clipCount: number;
  clipDurationSec: number;
  spoilerFree?: boolean;
  srtOffsetMs?: number;
  srtDriftRatio?: number;
  imdbId?: string;
}

export interface SourceManifest {
  path: string;
  fingerprint: string;
  durationMs: number;
  provider: string;
  language: string;
  audioIndex?: number;
  selective?: boolean;
  originalDurationMs?: number;
  timeMap?: Array<{ origStartMs: number; origEndMs: number; localStartMs: number }>;
}

export interface Cue {
  startMs: number;
  endMs: number;
  text: string;
  words?: Cue[];
}

export interface Scene {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  framePath?: string;
}

export interface MovieMemory {
  scenes: Scene[];
  cues: Cue[];
}

export interface Voice {
  path: string;
  durationMs: number;
  cues: Cue[];
}

export interface Shot {
  startMs: number;
  durationMs: number;
}

export interface Segment {
  shots: Shot[];
  voice?: Voice;
  cues: Cue[];
}

export interface RenderInput {
  framing?: 'cinema' | 'smart';
  musicPath?: string;
  source: SourceManifest;
  segments: Segment[];
  hook: string;
  minMs: number;
  output: string;
  signal: AbortSignal;
}

export interface QualityReport {
  lufs?: number;
  truePeakDb?: number;
  avDriftMs?: number;
  width?: number;
  height?: number;
  ok: boolean;
  durationMs: number;
  errors: string[];
}
