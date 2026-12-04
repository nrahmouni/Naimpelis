import type { MovieRecapJobClient, ServerMatchRecapClient } from '../../store/useDriveStore';

export type StudioAspectRatio = '16:9' | '9:16' | '1:1';
export type StudioColorGrade =
  | 'natural'
  | 'cinema'
  | 'vivid_sport'
  | 'noir'
  | 'teal_orange'
  | 'vhs_retro'
  | 'warm_sunset'
  | 'cold_thriller';
export type StudioResolution = '576p' | '720p' | '1080p';
export type StudioCropMode = 'letterbox' | 'smart_pan' | 'fill' | 'blur_fill';
export type StudioTransition =
  | 'cut'
  | 'fade'
  | 'fadeblack'
  | 'fadewhite'
  | 'wipeleft'
  | 'wiperight'
  | 'slideup'
  | 'smoothleft'
  | 'circleopen';
export type StudioAudioCleanPreset = 'none' | 'voice_clarity' | 'stadium_epic' | 'denoise';
export type StudioClipSourceKind =
  | 'studio'
  | 'shared_goal'
  | 'auto_goal'
  | 'match_recap'
  | 'movie_recap';

export interface StudioScorebugOverlay {
  enabled: boolean;
  homeTeam: string;
  awayTeam: string;
  score: string;
  minute: string;
}

export interface TimelineMarker {
  id: string;
  timeSec: number;
  label: string;
  color: 'emerald' | 'amber' | 'rose' | 'cyan' | 'violet';
}

export interface SubtitleCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

export interface ZeroAiHighlightCandidate {
  id: string;
  label: string;
  inSec: number;
  outSec: number;
  durationSec: number;
  score: number;
  reason: 'audio_peak' | 'scene_burst' | 'combined_action';
  suggestedGrade: StudioColorGrade;
}

export interface DriveQuotaInfo {
  available: boolean;
  usedBytes: number;
  limitBytes: number;
  usedPct: number;
  nearLimit: boolean;
  userEmail: string | null;
  telegramMirrorEnabled: boolean;
}

export interface CloudStudioProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  clipsCount: number;
  source: 'drive' | 'local';
  driveFileId?: string;
}

export interface StudioAsset {
  id: string;
  kind: 'recording' | 'goal_capture' | 'export' | 'upload' | 'audio';
  title: string;
  category: string;
  aspectRatio: StudioAspectRatio;
  resolutionLabel: string;
  durationSec: number;
  sizeBytes: number;
  fileName: string;
  mimeType: string;
  hasPoster: boolean;
  createdAt: number;
  sourceMeta?: {
    channelName?: string;
    matchTitle?: string;
    clipsCount?: number;
  };
}

export interface StudioActiveRecording {
  id: string;
  title: string;
  category: string;
  channelName: string;
  status: 'recording' | 'finalizing' | 'ready' | 'error';
  startedAt: number;
  maxDurationSec: number;
  elapsedSec: number;
  bytesWritten: number;
  error?: string;
  resultAssetId?: string;
}

export interface StudioServerAutoGoal {
  id: string;
  matchKey: string;
  homeTeam: string;
  awayTeam: string;
  scorer?: string;
  minute?: number;
  scoreLabel: string;
  title: string;
  durationSec: number;
  createdAt: number;
  hasPoster: boolean;
  videoUrl: string;
  posterUrl?: string;
}

export interface StudioLiveChannelSignal {
  id?: string;
  label: string;
  lang?: string;
  sourceUrl: string;
  resolverType?: string;
}

export interface StudioLiveChannel {
  id: string;
  name: string;
  category: string;
  logoUrl?: string;
  channels: StudioLiveChannelSignal[];
}

export interface StudioLiveMatchSignal {
  id?: string;
  label?: string;
  lang?: string;
  sourceUrl: string;
  resolverType?: string;
}

export interface StudioLiveMatch {
  id: string;
  title: string;
  homeTeam?: string;
  awayTeam?: string;
  homeScore?: number | string;
  awayScore?: number | string;
  isLive: boolean;
  statusLabel?: string;
  competition?: string;
  channels: StudioLiveMatchSignal[];
}

export interface StudioBootstrapResponse {
  assets: StudioAsset[];
  recordings: StudioActiveRecording[];
  movieRecaps: MovieRecapJobClient[];
  matchRecaps: ServerMatchRecapClient[];
  autoGoals: StudioServerAutoGoal[];
  liveChannels: StudioLiveChannel[];
  liveMatches: StudioLiveMatch[];
}

export interface StudioClipAnalysis {
  durationSec: number;
  thumbnails: Array<{ timeSec: number; dataUrl: string }>;
  audioPeaks: number[];
}

export interface TimelineClipItem {
  uid: string;
  sourceKind: StudioClipSourceKind;
  sourceId: string;
  partKey?: string;
  label: string;
  durationSec: number;
  inSec: number;
  outSec: number;
  speed: 0.5 | 0.75 | 1 | 1.25 | 1.5 | 2;
  colorGrade: StudioColorGrade;
  overlayTitle: string;
  subtitleText: string;
  volume: number;
  kenBurns?: boolean;
  fadeInSec?: number;
  fadeOutSec?: number;
  previewVideoUrl: string;
  posterUrl?: string;
  analysis?: StudioClipAnalysis;
  analyzing?: boolean;
}

export interface MonitorLiveSource {
  title: string;
  subtitle: string;
  streamUrl: string;
  resolverType?: string;
  tracks?: StudioLiveMatchSignal[];
  backupStreamUrl?: string | null;
  streamMode?: 'hls' | 'direct';
  channelName?: string;
  category: 'futbol' | 'tv' | 'cine' | 'serie' | 'custom';
  homeTeam?: string;
  awayTeam?: string;
  scoreLabel?: string;
}

export type StudioAiDirectorCategory =
  | 'movie_recap'
  | 'series_recap'
  | 'football_highlights'
  | 'viral_reel'
  | 'custom_video';

export type StudioAiDirectorTone =
  | 'epic'
  | 'analytical'
  | 'entertaining'
  | 'documentary'
  | 'fast_reel';

export interface AiDirectorScenePlan {
  order: number;
  label: string;
  durationSec: number;
  overlayTitle: string;
  subtitleLine: string;
  voiceoverScript: string;
  editingTip: string;
  suggestedSpeed: 0.75 | 1 | 1.25 | 1.5;
  colorGrade: StudioColorGrade;
}

export interface AiDirectorPlan {
  projectTitle: string;
  hookLine: string;
  introTitleCard: string;
  aspectRatio: StudioAspectRatio;
  recommendedTransition: StudioTransition;
  scenes: AiDirectorScenePlan[];
  hashtags: string[];
}

export interface StudioExportSettings {
  title: string;
  aspectRatio: StudioAspectRatio;
  resolution: StudioResolution;
  cropMode: StudioCropMode;
  transition: StudioTransition;
  watermark: boolean;
  loudnorm: boolean;
  introTitleCard: string;
  audioTrackAssetId: string;
  audioMixVolume: number;
  smartCopy?: boolean;
  audioDucking?: boolean;
  audioPreset?: StudioAudioCleanPreset;
  splitPartSec?: 0 | 30 | 60;
  scorebug?: StudioScorebugOverlay;
}

export function formatTimecode(totalSecRaw: number, includeFrames = true): string {
  const totalSec = Math.max(0, Number.isFinite(totalSecRaw) ? totalSecRaw : 0);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = Math.floor(totalSec % 60);
  const frames = Math.floor((totalSec - Math.floor(totalSec)) * 30);
  const hh = String(hours).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (!includeFrames) {
    return hours > 0 ? `${hh}:${mm}:${ss}` : `${mm}:${ss}`;
  }
  const ff = String(frames).padStart(2, '0');
  return hours > 0 ? `${hh}:${mm}:${ss}.${ff}` : `${mm}:${ss}.${ff}`;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function getClipTrimmedDuration(clip: TimelineClipItem): number {
  const rawSpan = Math.max(0.5, (clip.outSec || clip.durationSec) - (clip.inSec || 0));
  const spd = clip.speed || 1;
  return Number((rawSpan / spd).toFixed(2));
}

export interface VodRecapSeed {
  tmdbId?: number;
  title: string;
  origTitle?: string;
  year?: string;
  poster?: string;
  runtimeMin?: number;
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  directUrl?: string;
}

export const COLOR_GRADE_CSS: Record<StudioColorGrade, string> = {
  natural: 'none',
  cinema: 'contrast(1.12) saturate(1.16) brightness(0.98)',
  vivid_sport: 'contrast(1.08) saturate(1.28) brightness(1.03)',
  noir: 'grayscale(1) contrast(1.24) brightness(0.96)',
  teal_orange: 'contrast(1.12) saturate(1.22) sepia(0.14) hue-rotate(-8deg)',
  vhs_retro: 'contrast(1.06) saturate(0.82) sepia(0.22) brightness(1.03)',
  warm_sunset: 'contrast(1.08) saturate(1.2) sepia(0.18) brightness(1.02)',
  cold_thriller: 'contrast(1.16) saturate(0.9) hue-rotate(14deg) brightness(0.96)',
};

export const COLOR_GRADE_LABELS: Record<StudioColorGrade, string> = {
  natural: 'Natural',
  cinema: 'Cine',
  vivid_sport: 'Fútbol HD',
  noir: 'Noir B/N',
  teal_orange: 'Teal & Orange',
  vhs_retro: 'VHS Retro',
  warm_sunset: 'Atardecer',
  cold_thriller: 'Thriller Frío',
};

export const TRANSITION_LABELS: Record<StudioTransition, string> = {
  cut: 'Corte directo',
  fade: 'Fundido suave',
  fadeblack: 'Fundido a negro',
  fadewhite: 'Flash blanco',
  wipeleft: 'Barrido Izq.',
  wiperight: 'Barrido Der.',
  slideup: 'Deslizar Arriba',
  smoothleft: 'Paneo Suave',
  circleopen: 'Iris Cine',
};

