import type {
  StudioAspectRatio,
  StudioAudioCleanPreset,
  StudioColorGrade,
  StudioCropMode,
  StudioExportSettings,
  StudioResolution,
  StudioTransition,
  SubtitleCue,
} from './studioTypes';

/**
 * Parses standard .SRT or .VTT subtitle files locally in the browser (0% AI).
 */
export function parseSubtitleText(raw: string): SubtitleCue[] {
  const normalized = String(raw || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  const timeRe =
    /(\d{1,2}:)?(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{1,2}:)?(\d{2}):(\d{2})[,.](\d{3})/;

  const toSec = (hPart: string | undefined, m: string, s: string, ms: string) => {
    const h = hPart ? parseInt(hPart.replace(':', ''), 10) || 0 : 0;
    return Number((h * 3600 + parseInt(m, 10) * 60 + parseInt(s, 10) + parseInt(ms, 10) / 1000).toFixed(2));
  };

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0].toUpperCase().startsWith('WEBVTT')) continue;

    const timeIdx = lines.findIndex((l) => timeRe.test(l));
    if (timeIdx < 0) continue;
    const m = timeRe.exec(lines[timeIdx]);
    if (!m) continue;

    const startSec = toSec(m[1], m[2], m[3], m[4]);
    const endSec = Math.max(startSec + 0.4, toSec(m[5], m[6], m[7], m[8]));
    const text = lines
      .slice(timeIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\{[^}]+\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;

    cues.push({
      index: cues.length + 1,
      startSec,
      endSec,
      text,
    });
  }
  return cues;
}

export function searchSubtitleCues(cues: SubtitleCue[], query: string): SubtitleCue[] {
  const q = String(query || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!q) return cues.slice(0, 40);
  return cues
    .filter((c) =>
      c.text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .includes(q)
    )
    .slice(0, 60);
}

/**
 * 100% Free Browser Web Audio API BPM & Beat-Peak Detector (energy onset algorithm).
 */
export async function detectAudioBpmAndBeats(audioUrl: string): Promise<{
  bpm: number;
  beats: number[];
  durationSec: number;
}> {
  const res = await fetch(audioUrl);
  if (!res.ok) throw new Error('No se pudo leer la pista de audio para detectar BPM.');
  const arrBuf = await res.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const audioBuf = await ctx.decodeAudioData(arrBuf.slice(0));
    const channel = audioBuf.getChannelData(0);
    const sr = audioBuf.sampleRate;
    const windowSize = Math.floor(sr * 0.05); // 50ms windows
    const energies: number[] = [];

    for (let i = 0; i < channel.length; i += windowSize) {
      let sum = 0;
      const end = Math.min(channel.length, i + windowSize);
      for (let j = i; j < end; j += 2) {
        const s = channel[j];
        sum += s * s;
      }
      energies.push(Math.sqrt(sum / Math.max(1, (end - i) / 2)));
    }

    // Detect energy spikes above local moving average
    const beats: number[] = [];
    const localWin = 24;
    let lastBeatIdx = -8;
    for (let i = 2; i < energies.length - 1; i += 1) {
      const start = Math.max(0, i - localWin);
      const end = Math.min(energies.length, i + localWin);
      let avg = 0;
      for (let k = start; k < end; k += 1) avg += energies[k];
      avg /= Math.max(1, end - start);

      if (
        energies[i] > avg * 1.42 &&
        energies[i] > 0.06 &&
        energies[i] >= energies[i - 1] &&
        energies[i] >= energies[i + 1] &&
        i - lastBeatIdx >= 6
      ) {
        lastBeatIdx = i;
        beats.push(Number((i * 0.05).toFixed(2)));
      }
    }

    // Estimate BPM from median inter-beat interval
    let bpm = 120;
    if (beats.length >= 4) {
      const diffs: number[] = [];
      for (let i = 1; i < beats.length; i += 1) {
        const d = beats[i] - beats[i - 1];
        if (d >= 0.3 && d <= 1.2) diffs.push(d);
      }
      if (diffs.length > 0) {
        diffs.sort((a, b) => a - b);
        const median = diffs[Math.floor(diffs.length / 2)];
        bpm = Math.round(Math.min(180, Math.max(68, 60 / median)));
      }
    }

    return {
      bpm,
      beats: beats.slice(0, 64),
      durationSec: Number(audioBuf.duration.toFixed(1)),
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}

export interface ZeroAiMontageTemplate {
  id: string;
  name: string;
  category: 'futbol' | 'cine' | 'viral';
  badge: string;
  description: string;
  aspectRatio: StudioAspectRatio;
  cropMode: StudioCropMode;
  transition: StudioTransition;
  colorGrade: StudioColorGrade;
  audioPreset: StudioAudioCleanPreset;
  introTitleCard: string;
  kenBurns: boolean;
  defaultClipSpeed: 0.75 | 1 | 1.25;
  overlayPrefix: string;
}

export const ZERO_AI_MONTAGE_TEMPLATES: ZeroAiMontageTemplate[] = [
  {
    id: 'football_goal_viral_9_16',
    name: 'Gol Viral 9:16 + Blur-Fill',
    category: 'futbol',
    badge: 'TikTok / Reels',
    description: 'Vertical sin recortar campo, color Fútbol HD, audio Estadio Épico y barrido rápido.',
    aspectRatio: '9:16',
    cropMode: 'blur_fill',
    transition: 'wipeleft',
    colorGrade: 'vivid_sport',
    audioPreset: 'stadium_epic',
    introTitleCard: '⚽ GOLAZO · MOMENTO CLAVE',
    kenBurns: false,
    defaultClipSpeed: 1,
    overlayPrefix: '⚽ JUGADA',
  },
  {
    id: 'match_recap_4_blocks',
    name: 'Resumen Partido 16:9 Broadcast',
    category: 'futbol',
    badge: 'YouTube HD',
    description: 'Formato TV panorámico, fundidos limpios, audio estadio y marcador listo para editar.',
    aspectRatio: '16:9',
    cropMode: 'letterbox',
    transition: 'fade',
    colorGrade: 'vivid_sport',
    audioPreset: 'stadium_epic',
    introTitleCard: '🏟️ RESUMEN DEL PARTIDO',
    kenBurns: false,
    defaultClipSpeed: 1,
    overlayPrefix: 'RESUMEN',
  },
  {
    id: 'movie_trailer_epic',
    name: 'Tráiler Cine Teal & Orange',
    category: 'cine',
    badge: 'Cine 0% IA',
    description: 'Look película blockbuster, fundidos a negro dramáticos, Ken Burns suave y diálogos claros.',
    aspectRatio: '16:9',
    cropMode: 'fill',
    transition: 'fadeblack',
    colorGrade: 'teal_orange',
    audioPreset: 'voice_clarity',
    introTitleCard: '🎬 TRÁILER · ESCENAS CLAVE',
    kenBurns: true,
    defaultClipSpeed: 1,
    overlayPrefix: 'ACTO',
  },
  {
    id: 'movie_4act_nospoiler',
    name: 'Resumen Película 4 Actos (Sin Spoilers)',
    category: 'cine',
    badge: 'Cine / Series',
    description: 'Ritmo ágil 1.25x con look Cinema, limpieza de voz y transiciones Iris/Suave.',
    aspectRatio: '16:9',
    cropMode: 'letterbox',
    transition: 'smoothleft',
    colorGrade: 'cinema',
    audioPreset: 'voice_clarity',
    introTitleCard: '🎞️ RESUMEN SIN SPOILERS',
    kenBurns: false,
    defaultClipSpeed: 1.25,
    overlayPrefix: 'CAPÍTULO',
  },
  {
    id: 'viral_fast_reel',
    name: 'Reel Express Ritmo Alto',
    category: 'viral',
    badge: 'Shorts 60s',
    description: 'Cortes dinámicos 1.25x, flash blanco entre clips y formato vertical Blur-Fill.',
    aspectRatio: '9:16',
    cropMode: 'blur_fill',
    transition: 'fadewhite',
    colorGrade: 'warm_sunset',
    audioPreset: 'voice_clarity',
    introTitleCard: '🔥 LO MEJOR EN 60s',
    kenBurns: false,
    defaultClipSpeed: 1.25,
    overlayPrefix: 'TOP',
  },
];

export interface PlatformExportPreset {
  id: string;
  label: string;
  badge: string;
  patch: Partial<StudioExportSettings>;
}

export const PLATFORM_EXPORT_PRESETS: PlatformExportPreset[] = [
  {
    id: 'tiktok_reels',
    label: 'TikTok / Reels',
    badge: '9:16 Blur',
    patch: {
      aspectRatio: '9:16',
      resolution: '720p',
      cropMode: 'blur_fill',
      loudnorm: true,
      smartCopy: false,
      splitPartSec: 60,
    },
  },
  {
    id: 'youtube_hd',
    label: 'YouTube 1080p',
    badge: '16:9 FullHD',
    patch: {
      aspectRatio: '16:9',
      resolution: '1080p',
      cropMode: 'letterbox',
      loudnorm: true,
      smartCopy: false,
      splitPartSec: 0,
    },
  },
  {
    id: 'whatsapp_fast',
    label: 'WhatsApp Ligero',
    badge: '< 15 MB',
    patch: {
      aspectRatio: '16:9',
      resolution: '576p',
      cropMode: 'letterbox',
      loudnorm: true,
      smartCopy: false,
      splitPartSec: 0,
    },
  },
  {
    id: 'smart_copy',
    label: 'Smart Copy 10x',
    badge: 'Sin pérdida',
    patch: {
      aspectRatio: '16:9',
      resolution: '720p',
      cropMode: 'letterbox',
      transition: 'cut',
      watermark: false,
      introTitleCard: '',
      smartCopy: true,
      splitPartSec: 0,
    },
  },
];

export function estimateExportSizeMb(
  durationSec: number,
  resolution: StudioResolution,
  smartCopy?: boolean
): number {
  const sec = Math.max(1, Number(durationSec) || 1);
  // Realistic MB/sec estimate for H.264 ultrafast CRF 20-22 + 128k AAC
  const mbPerSec = smartCopy
    ? 0.42
    : resolution === '1080p'
      ? 0.68
      : resolution === '720p'
        ? 0.36
        : 0.2;
  return Number(Math.max(0.4, sec * mbPerSec).toFixed(1));
}
