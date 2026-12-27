import { open } from 'node:fs/promises';
import { ffmpeg, inspect } from './renderProcess.ts';
import type { QualityReport } from './types.ts';

export const loudness = 'loudnorm=I=-14:TP=-1.8:LRA=11:print_format=json';
export function measurements(stderr: string) {
  const match = stderr.match(/\{\s*"input_i"[^}]+\}/);
  if (!match) throw new Error('No se pudo medir el audio');
  return JSON.parse(match[0]) as Record<string, string>;
}

export async function validate(file: string, minMs: number, signal?: AbortSignal): Promise<QualityReport> {
  const { video: v, audio: a } = await inspect(file, signal);
  const errors: string[] = [];
  if (!a || !v) return { ok: false, errors: ['missing_stream'], durationMs: 0 };
  const ms = Math.round(Number(v.duration) * 1000);
  if (!(ms >= minMs)) errors.push('too_short');
  if (
    !(
      Math.abs(ms - Number(a.duration) * 1000) <= 120 &&
      Math.abs(Number(v.start_time) - Number(a.start_time)) <= 0.05
    )
  )
    errors.push('av_drift');
  if (
    v.width !== 1080 ||
    v.height !== 1920 ||
    v.codec_name !== 'h264' ||
    v.pix_fmt !== 'yuv420p' ||
    a.codec_name !== 'aac' ||
    a.sample_rate !== '48000'
  )
    errors.push('format');
  if (
    v.avg_frame_rate !== '30/1' ||
    v.r_frame_rate !== '30/1' ||
    !(Math.abs(Number(v.nb_frames) - ms * 0.03) < 0.1)
  )
    errors.push('fps');
  const fd = await open(file, 'r');
  try {
    const { buffer } = await fd.read(Buffer.alloc(131072), 0, 131072, 0);
    const moov = buffer.indexOf('moov');
    if (moov < 0 || (buffer.indexOf('mdat') >= 0 && buffer.indexOf('mdat') < moov)) errors.push('faststart');
  } finally {
    await fd.close();
  }
  // Inspect the film area independently of the caption and title.
  const { stderr } = await ffmpeg(
    [
      '-xerror',
      '-i',
      file,
      '-vf',
      'crop=900:300:90:714,scale=180:60,blackdetect=d=0.25:pix_th=0.05,freezedetect=n=-55dB:d=3.5',
      '-af',
      loudness,
      '-f',
      'null',
      '-',
    ],
    signal,
  );
  if (stderr.includes('black_start:')) errors.push('black');
  if (stderr.includes('lavfi.freezedetect.freeze_start')) errors.push('freeze');
  const m = measurements(stderr);
  if (!(Math.abs(Number(m.input_i) + 14) <= 1.5)) errors.push('loudness');
  if (!(Number(m.input_tp) <= -1)) errors.push('peak');
  const report = {
    ok: !errors.length,
    errors,
    durationMs: ms || 0,
    width: v.width,
    height: v.height,
    lufs: Number.isFinite(Number(m.input_i)) ? Number(m.input_i) : undefined,
    truePeakDb: Number.isFinite(Number(m.input_tp)) ? Number(m.input_tp) : undefined,
    avDriftMs: Math.round(Math.abs(ms - Number(a.duration) * 1000)),
  };
  return report;
}
