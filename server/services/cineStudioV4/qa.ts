import { open } from 'node:fs/promises';
import { ffmpeg, inspect } from './renderProcess.ts';
import type { QualityReport } from './types.ts';

export const loudness = 'loudnorm=I=-14:TP=-1.8:LRA=11:print_format=json';
export function measurements(stderr: string) {
  const match = stderr.match(/\{\s*"input_i"[^}]+\}/);
  if (!match) throw new Error('No se pudo medir el audio');
  return JSON.parse(match[0]) as Record<string, string>;
}

export interface BlackEvent {
  start: number;
}

/** Eventos `black_start:` emitidos por blackdetect en el pase de validación. */
export function blackEvents(stderr: string): BlackEvent[] {
  const events: BlackEvent[] = [];
  for (const m of stderr.matchAll(/black_start:\s*([0-9]+(?:\.[0-9]+)?)/g)) {
    events.push({ start: Number(m[1]) });
  }
  return events;
}

export interface AssProblem {
  style: string;
  check: 'fontsize' | 'safeZone';
  message: string;
}

/**
 * Inspecta legibilidad de subtítulos .ass (estilos Speech y Hook).
 *
 * Convención ASS/Aegisub documentada:
 *   - PlayResY define el alto de referencia en px.
 *   - Alignment es el campo 18 del estilo (numpad):
 *     1 bottom-left, 2 bottom-center, 3 bottom-right,
 *     4 mid-left, 5 mid-center, 6 mid-right,
 *     7 top-left, 8 top-center, 9 top-right.
 *   - MarginV es el campo 21 y se mide desde el borde de anclaje:
 *     alignments 7/8/9 → desde el borde superior;
 *     alignments 1/2/3 → desde el borde inferior;
 *     alignments 4/5/6 → centro vertical.
 *   - Alto de la caja de texto ≈ Fontsize (una línea).
 * Zona segura vertical: [55 %, 82 %] de PlayResY; la caja debe quedar contenida.
 */
export function inspectAss(assText: string): AssProblem[] {
  const problems: AssProblem[] = [];
  const playResYMatch = assText.match(/^\s*PlayResY:\s*([0-9]+)/im);
  const playResY = playResYMatch ? Number(playResYMatch[1]) : 1920;
  const zoneTop = 0.55 * playResY;
  const zoneBottom = 0.82 * playResY;

  // Estilos "activos" = referenciados por al menos un Dialogue.
  // Si no hay Dialogues, se evalúan todos los estilos declarados.
  const usedStyles = new Set<string>();
  for (const line of assText.split(/\r?\n/)) {
    if (line.startsWith('Dialogue: ')) {
      const parts = line.split(',');
      if (parts.length > 3) usedStyles.add(parts[3].trim());
    }
  }
  const isActive = (name: string) =>
    usedStyles.size === 0 || usedStyles.has(name);

  for (const line of assText.split(/\r?\n/)) {
    if (!line.startsWith('Style: ')) continue;
    const parts = line.slice(7).split(',');
    const name = parts[0]?.trim();
    if (name !== 'Speech' && name !== 'Hook') continue;
    if (!isActive(name)) continue;

    const fontsize = Number(parts[2]);
    const alignment = Number(parts[18]);
    const marginV = Number(parts[21]);

    if (Number.isFinite(fontsize) && fontsize < 44) {
      problems.push({
        style: name,
        check: 'fontsize',
        message: `Estilo ${name}: Fontsize ${fontsize} < 44 px`,
      });
    }

    if (Number.isFinite(fontsize) && Number.isFinite(alignment) && Number.isFinite(marginV)) {
      let top: number;
      if (alignment >= 7 && alignment <= 9) {
        top = marginV; // anclado arriba
      } else if (alignment >= 1 && alignment <= 3) {
        top = playResY - marginV - fontsize; // anclado abajo
      } else {
        top = playResY / 2 - fontsize / 2; // centrado verticalmente
      }
      const bottom = top + fontsize;
      if (top < zoneTop - 1e-6 || bottom > zoneBottom + 1e-6) {
        problems.push({
          style: name,
          check: 'safeZone',
          message: `Estilo ${name}: caja vertical [${top.toFixed(0)}, ${bottom.toFixed(0)}] fuera de zona segura [${zoneTop.toFixed(0)}, ${zoneBottom.toFixed(0)}]`,
        });
      }
    }
  }
  return problems;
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
    !(Math.abs(Number(v.nb_frames) - ms * 0.03) < 1)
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
  // Pase único sobre el frame completo reescalado: negro, congelado y silencio.
  // -af loudness sigue midiendo loudnorm en el mismo pase (measurements lee su JSON).
  const { stderr } = await ffmpeg(
    [
      '-xerror',
      '-i',
      file,
      '-vf',
      'scale=270:480,blackdetect=d=0.6:pix_th=0.03,freezedetect=n=-55dB:d=3.5',
      '-af',
      `${loudness},silencedetect=n=-55dB:d=2.5`,
      '-f',
      'null',
      '-',
    ],
    signal,
  );
  if (stderr.includes('black_start:')) errors.push('black');
  // Negro explícito en el primer segundo (t < 1.0 s).
  if (blackEvents(stderr).some((e) => e.start < 1.0)) errors.push('black_start');
  if (stderr.includes('lavfi.freezedetect.freeze_start')) errors.push('freeze');
  if (/silence_start:/.test(stderr)) errors.push('silence');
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
