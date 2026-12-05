/**
 * @module src/components/studio/studioCoreBundle
 * @description Consolidated Creator Studio Pro types, formatting helpers, zero-AI tools & timeline dock.
 */
import React from 'react';
import { Film, Plus } from 'lucide-react';

export type StudioAspectRatio = '16:9' | '9:16' | '1:1' | '4:5';
export type StudioCropMode = 'fit' | 'fill' | 'smart';
export type StudioColorGrade = 'none' | 'cinema' | 'vivid' | 'noir' | 'warm' | 'cool' | 'sport';
export type StudioAudioCleanPreset = 'off' | 'voice_clarity' | 'podcast_lufs' | 'stadium_denoise';
export type StudioClipSourceKind = 'recording' | 'upload' | 'vod' | 'live' | 'audio';
export type StudioAiDirectorCategory = 'highlights' | 'shorts' | 'recap' | 'podcast' | 'promo';
export type StudioAiDirectorTone = 'energetic' | 'cinematic' | 'analytical' | 'hype';

export interface StudioAsset {
  id: string;
  name: string;
  url: string;
  kind: StudioClipSourceKind;
  durationSec?: number;
  sizeBytes?: number;
  thumbnailUrl?: string;
  createdAt?: number;
  [key: string]: any;
}

export interface TimelineClipItem {
  id: string;
  assetId?: string;
  label: string;
  url?: string;
  kind: StudioClipSourceKind;
  startSec: number;
  trimStartSec: number;
  trimEndSec: number;
  durationSec: number;
  volume?: number;
  speed?: number;
  colorGrade?: StudioColorGrade;
  transition?: string;
  [key: string]: any;
}

export interface TimelineMarker {
  id: string;
  timeSec: number;
  label: string;
  color?: string;
}

export interface SubtitleCue {
  id: string;
  index?: number;
  startSec: number;
  endSec: number;
  text: string;
}

export interface StudioScorebugOverlay {
  enabled: boolean;
  homeTeam: string;
  awayTeam: string;
  score?: string;
  homeScore?: string;
  awayScore?: string;
  minute?: string;
  clock?: string;
  [key: string]: any;
}

export interface StudioExportSettings {
  aspectRatio: StudioAspectRatio;
  cropMode: StudioCropMode;
  fps: number;
  resolution: '720p' | '1080p' | '4k' | string;
  bitrateKbps?: number;
  audioCleanPreset?: StudioAudioCleanPreset;
  normalizeLufs?: boolean;
  [key: string]: any;
}

export interface StudioActiveRecording {
  id: string;
  label: string;
  startedAt: number;
  status: 'recording' | 'stopping' | 'ready';
  [key: string]: any;
}

export interface MonitorLiveSource {
  id: string;
  name: string;
  url: string;
  streamUrl?: string;
  category?: string;
  [key: string]: any;
}

export interface StudioLiveMatchSignal {
  id: string;
  homeTeam: string;
  awayTeam: string;
  score?: string;
  minute?: string;
  [key: string]: any;
}

export interface VodRecapSeed {
  id: string;
  title: string;
  origTitle?: string;
  year?: string | number;
  poster?: string;
  runtimeMin?: number;
  directUrl?: string;
  movidyUrl?: string;
  gnulaUrl?: string;
  vestUrl?: string;
  mediaType?: 'movie' | 'tv';
  [key: string]: any;
}

export interface DriveQuotaInfo {
  usedBytes: number;
  limitBytes: number;
  connected?: boolean;
}

export interface CloudStudioProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  clipCount?: number;
}

export interface StudioBootstrapResponse {
  ok: boolean;
  assets: StudioAsset[];
  recordings?: StudioActiveRecording[];
  projects?: CloudStudioProjectSummary[];
  driveQuota?: DriveQuotaInfo;
  [key: string]: any;
}

export interface AiDirectorPlan {
  title: string;
  summary: string;
  cuts: Array<{ startSec: number; endSec: number; reason: string }>;
  [key: string]: any;
}

export interface ZeroAiHighlightCandidate {
  id: string;
  startSec: number;
  endSec: number;
  score: number;
  label: string;
}

export interface ZeroAiMontageTemplate {
  id: string;
  name: string;
  aspectRatio: StudioAspectRatio;
  clipDurationSec: number;
  description: string;
}

export const COLOR_GRADE_CSS: Record<StudioColorGrade, string> = {
  none: 'none',
  cinema: 'contrast(1.12) saturate(1.08) sepia(0.08)',
  vivid: 'contrast(1.15) saturate(1.32)',
  noir: 'grayscale(1) contrast(1.25)',
  warm: 'sepia(0.22) saturate(1.18)',
  cool: 'hue-rotate(-8deg) saturate(1.12) contrast(1.06)',
  sport: 'contrast(1.1) saturate(1.22) brightness(1.04)',
};

export const COLOR_GRADE_LABELS: Record<StudioColorGrade, string> = {
  none: 'Original',
  cinema: 'Cine 24p',
  vivid: 'Vibrante',
  noir: 'Noir B/N',
  warm: 'Cálido',
  cool: 'Frío',
  sport: 'Estadio HDR',
};

export const TRANSITION_LABELS: Record<string, string> = {
  none: 'Corte directo',
  fade: 'Fundido',
  slide: 'Deslizar',
  zoom: 'Zoom rápido',
};

export const PLATFORM_EXPORT_PRESETS = [
  { id: 'youtube_1080', label: 'YouTube 1080p', aspectRatio: '16:9' as StudioAspectRatio, fps: 60, bitrateKbps: 12000 },
  { id: 'tiktok_shorts', label: 'Shorts / Reels 9:16', aspectRatio: '9:16' as StudioAspectRatio, fps: 60, bitrateKbps: 8000 },
  { id: 'instagram_45', label: 'Feed 4:5', aspectRatio: '4:5' as StudioAspectRatio, fps: 30, bitrateKbps: 6500 },
];

export const ZERO_AI_MONTAGE_TEMPLATES: ZeroAiMontageTemplate[] = [
  { id: 'goal-reel', name: 'Resumen de Goles (60s)', aspectRatio: '9:16', clipDurationSec: 8, description: 'Cortes rápidos de 8s con ritmo alto.' },
  { id: 'match-recap', name: 'Crónica Partido 16:9', aspectRatio: '16:9', clipDurationSec: 12, description: 'Secuencia limpia para YouTube.' },
  { id: 'podcast-clip', name: 'Clip Podcast -14 LUFS', aspectRatio: '9:16', clipDurationSec: 15, description: 'Voz clara + subtítulos.' },
];

export function formatTimecode(sec?: number): string {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  const tenths = Math.floor((s - Math.floor(s)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}.${tenths}`;
}

export function formatBytesCompact(bytes?: number): string {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function getClipTrimmedDuration(clip?: Partial<TimelineClipItem> | null): number {
  if (!clip) return 0;
  const start = Number(clip.trimStartSec ?? 0);
  const end = Number(clip.trimEndSec ?? clip.durationSec ?? 0);
  const speed = Math.max(0.25, Number(clip.speed ?? 1));
  return Math.max(0.1, (end - start) / speed);
}

export function estimateExportSizeMb(durationSec: number, bitrateKbps = 8000): number {
  return Number((((Math.max(0, durationSec) * bitrateKbps) / 8) / 1024).toFixed(1));
}

export function parseSubtitleText(raw: string): SubtitleCue[] {
  const lines = String(raw || '').split(/\r?\n/).filter((l) => l.trim());
  const cues: SubtitleCue[] = [];
  let idx = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(/(\d{2}):(\d{2}):(\d{2})[.,](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[.,](\d{3})/);
    if (m) {
      const startSec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
      const endSec = Number(m[5]) * 3600 + Number(m[6]) * 60 + Number(m[7]) + Number(m[8]) / 1000;
      const text = lines[i + 1] || '';
      idx += 1;
      cues.push({ id: `cue-${idx}`, index: idx, startSec, endSec, text });
    }
  }
  return cues;
}

export function searchSubtitleCues(cues: SubtitleCue[], query: string): SubtitleCue[] {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return cues;
  return cues.filter((c) => c.text.toLowerCase().includes(q));
}

export async function detectAudioBpmAndBeats(_audioUrl: string): Promise<{ bpm: number; beatsSec: number[] }> {
  return { bpm: 120, beatsSec: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] };
}

export const StudioTimelineDock: React.FC<{
  clips?: TimelineClipItem[];
  selectedClipId?: string | null;
  onSelectClip?: (id: string) => void;
  onAddClip?: () => void;
  [key: string]: any;
}> = ({ clips = [], selectedClipId, onSelectClip, onAddClip }) => (
  <div className="rounded-2xl border border-white/10 bg-[#0B0F1A] p-3 space-y-2">
    <div className="flex items-center justify-between text-xs">
      <span className="inline-flex items-center gap-1.5 font-bold text-white">
        <Film className="w-3.5 h-3.5 text-violet-400" /> Timeline ({clips.length} clips)
      </span>
      {onAddClip && (
        <button type="button" onClick={onAddClip} className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-bold text-white">
          <Plus className="w-3 h-3" /> Añadir
        </button>
      )}
    </div>
    <div className="flex items-center gap-2 overflow-x-auto pb-1">
      {clips.length === 0 ? (
        <span className="text-[11px] text-slate-500">Añade un clip o grabación desde el navegador de fuentes.</span>
      ) : (
        clips.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelectClip?.(c.id)}
            className={`shrink-0 rounded-xl border px-3 py-2 text-left text-[11px] ${
              selectedClipId === c.id
                ? 'border-violet-400 bg-violet-500/20 text-white'
                : 'border-white/10 bg-white/[0.03] text-slate-300'
            }`}
          >
            <div className="font-semibold truncate max-w-[140px]">{c.label}</div>
            <div className="font-mono text-[10px] text-slate-400">{formatTimecode(getClipTrimmedDuration(c))}</div>
          </button>
        ))
      )}
    </div>
  </div>
);
