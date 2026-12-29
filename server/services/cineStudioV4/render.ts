import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { RenderInput, Cue, QualityReport, Segment } from './types.ts';
import { framingDetection, safeZoom, verticalCrop } from './renderFraming.ts';
import { ffmpeg, inspect } from './renderProcess.ts';
import { groupWords, captions } from './renderCaptions.ts';
import { validate, measurements, loudness } from './qa.ts';
import { selectCoverFrame } from './coverSelect.ts';

const encode = ['-c:v', 'libx264', '-threads', '2', '-pix_fmt', 'yuv420p'];
const sec = (ms: number) => String(ms / 1000);

async function assemble(input: RenderInput, dir: string) {
  const { segments, source, signal } = input;
  const cues: Cue[] = [];
  const files: string[] = [];
  const detection =
    input.framing === 'smart'
      ? await framingDetection(
          source.path,
          segments.flatMap((s) => s.shots),
          signal,
        )
      : [];
  const zooms = detection.map(safeZoom);
  let fitScale = 'scale=1080:1920:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos';
  let verticals: string[] = [];
  const verticalScale =
    'scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,setsar=1';
  if (zooms.some(Boolean)) {
    const { video } = await inspect(source.path, signal);
    if (video?.height && video.width) {
      const ratio = video.width / video.height;
      // Si el origen es más ancho que 16:10, recorte vertical 9:16 real centrado en el
      // sujeto; si no hay sujeto fiable se mantiene la franja híbrida con fondo difuminado.
      verticals = detection.map((points) => verticalCrop(points, ratio));
      const fitRatio = Math.min(1080 / video.width, 1920 / video.height);
      fitScale =
        'scale=' +
        2 * Math.round((fitRatio * video.width) / 2) +
        ':' +
        2 * Math.round((fitRatio * video.height) / 2) +
        ':flags=lanczos';
    } else zooms.length = 0;
  }
  // Si la detección viene incompleta, no se aplica a medias: se usa el encuadre híbrido uniforme.
  const detected = segments.reduce((sum, s) => sum + s.shots.length, 0);
  if (detection.length !== detected) {
    verticals = [];
  }
  let shotIndex = 0;
  let cursor = 0;
  for (const [k, segment] of segments.entries()) {
    const { shots, voice } = segment;
    const start = cursor;
    const shotInputs: string[] = [];
    const filters: string[] = [];
    const visuals: string[] = [];
    const dialogue: string[] = [];
    if (!shots.length || shots.length > 12) throw new Error('Número de tomas inválido');
    for (const [i, shot] of shots.entries()) {
      if (
        !(shot.durationMs >= 800 && shot.startMs >= 0 && shot.startMs + shot.durationMs <= source.durationMs)
      )
        throw new Error('Toma fuera de rango o demasiado breve');
      cursor += shot.durationMs;
      shotInputs.push(
        '-threads',
        '1',
        '-ss',
        sec(shot.startMs),
        '-t',
        sec(shot.durationMs + 80),
        '-i',
        source.path,
      );
      // Encuadre por toma: vertical real si hay sujeto fiable; si no, híbrido con fondo difuminado.
      const vertical = verticals[shotIndex];
      const pre = vertical ? vertical + verticalScale : (zooms[shotIndex] ?? '') + fitScale;
      filters.push(
        `[${i}:v:0]trim=duration=${sec(shot.durationMs)},setpts=PTS-STARTPTS,${pre},setsar=1[v${i}]`,
      );
      visuals.push(`[v${i}]`);
      shotIndex++;
      if (!voice) {
        const microFade =
          shots.length > 1
            ? `,afade=t=in:d=0.006,afade=t=out:st=${sec(Math.max(0, shot.durationMs - 6))}:d=0.006`
            : '';
        filters.push(
          `[${i}:${source.audioIndex ?? 'a:0'}]aresample=48000,atrim=duration=${sec(shot.durationMs)},asetpts=PTS-STARTPTS${microFade}[a${i}]`,
        );
        dialogue.push(`[a${i}]`);
      }
    }
    const length = cursor - start;
    if (voice) {
      if (Math.abs(length - voice.durationMs) > 30) throw new Error('Montaje desajustado respecto a la voz');
      shotInputs.push('-i', voice.path);
      filters.push(`[${shots.length}:a:0]aresample=48000,highpass=f=80,apad,atrim=0:${sec(length)},asetpts=PTS-STARTPTS[a]`);
    } else {
      filters.push(`${dialogue.join('')}concat=n=${dialogue.length}:v=0:a=1[a]`);
    }
    filters.push(`[a]afade=t=in:d=0.008,afade=t=out:st=${sec(length - 8)}:d=0.008[smoothed]`);
    filters.push(`${visuals.join('')}concat=n=${shots.length}:v=1:a=0[v]`);
    const words = voice?.cues ?? segment.cues;
    for (const c of groupWords(words)) {
      const mappedWords = c.words
        ?.map((w) => ({
          startMs: start + w.startMs,
          endMs: start + Math.min(length, w.endMs),
          text: w.text,
        }))
        .filter((w) => w.endMs > w.startMs);
      cues.push({
        ...c,
        startMs: start + c.startMs,
        endMs: start + Math.min(length, c.endMs),
        ...(mappedWords?.length ? { words: mappedWords } : {}),
      });
    }
    const name = k + '.mkv';
    await ffmpeg(
      [
        ...shotInputs,
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[v]',
        '-map',
        '[smoothed]',
        ...encode,
        '-preset',
        'veryfast',
        '-crf',
        '12',
        '-bf',
        '0',
        '-ac',
        '2',
        '-c:a',
        'aac',
        join(dir, name),
      ],
      signal,
    );
    files.push(`file '${name}'\nduration ${sec(length)}`);
  }
  await writeFile(join(dir, 'list.txt'), files.join('\n') + '\n');
  await writeFile(join(dir, 'titles.ass'), captions(input.hook, cues, cursor));
  return cursor;
}

export function bgmAudioGraph(plannedMs: number, postFilter: string, segments: Segment[] = []): string {
  const dialogue: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  for (const segment of segments) {
    const end = cursor + segment.shots.reduce((sum, shot) => sum + shot.durationMs, 0);
    if (!segment.voice) {
      const previous = dialogue.at(-1);
      if (previous && previous.end === cursor) previous.end = end;
      else dialogue.push({ start: cursor, end });
    }
    cursor = end;
  }
  // Lower background music smoothly while the movie's original dialogue plays.
  const envelope = dialogue
    .map(
      ({ start, end }) =>
        `(1-0.75*clip(min((t-(${sec(start - 150)}))/0.15,((${sec(end + 150)})-t)/0.15),0,1))`,
    )
    .join('*');
  const dialogueDuck = envelope ? ",volume='" + envelope + "':eval=frame" : '';
  return [
    '[0:a]aresample=48000,aformat=channel_layouts=stereo,asplit=2[afg][afgsc]',
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-20:TP=-2:LRA=11,aresample=48000,aformat=channel_layouts=stereo,asetnsamples=n=480:p=0,asetpts=N/SR/TB,volume=0.3${dialogueDuck}[bgm]`,
    '[bgm][afgsc]sidechaincompress=threshold=0.015:ratio=6:attack=25:release=320[ducked]',
    `[afg][ducked]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,atrim=0:${sec(plannedMs)},asetpts=PTS-STARTPTS,afade=t=out:st=${sec(Math.max(0, plannedMs - 1200))}:d=1.2,${postFilter}[aout]`,
  ].join(';');
}

export async function render(input: RenderInput): Promise<QualityReport> {
  const output = resolve(input.output);
  const dir = await mkdtemp(join(dirname(output), 'work-'));
  const signal = input.signal;
  const musicCandidate =
    input.musicPath && input.segments.some((s) => Boolean(s.voice)) && existsSync(input.musicPath)
      ? resolve(input.musicPath)
      : undefined;
  // Preferir la pista larga (<mood>-long.mp3, ~128 s) para no oír el bucle de 28 s.
  const musicLong = musicCandidate ? musicCandidate.replace(/\.mp3$/, '-long.mp3') : undefined;
  const resolvedMusicPath =
    musicLong && existsSync(musicLong) ? musicLong : musicCandidate;

  try {
    const planned = await assemble(input, dir);
    const concat = ['-f', 'concat', '-safe', '1', '-i', 'list.txt'];
    const bgmInputs = resolvedMusicPath ? ['-stream_loop', '-1', '-i', resolvedMusicPath] : [];

    const first = resolvedMusicPath
      ? await ffmpeg(
          [
            ...concat,
            ...bgmInputs,
            '-vn',
            '-filter_complex',
            bgmAudioGraph(planned, loudness, input.segments),
            '-map',
            '[aout]',
            '-f',
            'null',
            '-',
          ],
          signal,
          dir,
        )
      : await ffmpeg([...concat, '-vn', '-af', loudness, '-f', 'null', '-'], signal, dir);

    const m = measurements(first.stderr);
    if (!Number.isFinite(Number(m.input_i))) throw new Error('Sin audio audible');
    const mix = `${loudness}:measured_I=${m.input_i}:measured_LRA=${m.input_lra}:measured_TP=${m.input_tp}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000,alimiter=limit=-1.5dB:attack=5:release=50:level=disabled:latency=1`;

    const videoGraph = [
      '[0:v]settb=1/30,setpts=N,split[fg][bg]',
      '[bg]scale=180:320:force_original_aspect_ratio=increase,crop=180:320,gblur=sigma=14,eq=brightness=-0.16:saturation=0.7,scale=1080:1920,setsar=1[blur]',
      '[blur][fg]overlay=(W-w)/2:(H-h)/2,ass=titles.ass,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[out]',
    ].join(';');

    const renderArgs = resolvedMusicPath
      ? [
          ...concat,
          ...bgmInputs,
          '-filter_complex',
          `${videoGraph};${bgmAudioGraph(planned, mix, input.segments)}`,
          '-map',
          '[out]',
          '-map',
          '[aout]',
        ]
      : [...concat, '-filter_complex', videoGraph, '-map', '[out]', '-map', '0:a:0', '-af', mix];

    await ffmpeg(
      [
        ...renderArgs,
        ...encode,
        '-preset',
        'veryfast',
        '-crf',
        '18',
        '-profile:v',
        'high',
        '-level:v',
        '4.1',
        '-g',
        '60',
        '-maxrate',
        '9M',
        '-bufsize',
        '18M',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-color_range',
        'tv',
        '-r',
        '30',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        output,
      ],
      signal,
      dir,
    );
    const result = await validate(output, input.minMs, signal);
    if (Math.abs(result.durationMs - planned) > 50) {
      result.ok = false;
      result.errors.push('timeline_drift');
    }
    if (result.ok) await selectCoverFrame(output, output + '.png', signal);
    return result;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
