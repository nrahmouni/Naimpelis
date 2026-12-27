import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { RenderInput, Cue, QualityReport } from './types.ts';
import { smartZoom } from './renderFraming.ts';
import { ffmpeg, inspect } from './renderProcess.ts';
import { groupWords, captions } from './renderCaptions.ts';
import { validate, measurements, loudness } from './qa.ts';

const frame = (ms: number) => Math.round(ms * 0.03);
const encode = ['-c:v', 'libx264', '-threads', '2', '-pix_fmt', 'yuv420p'];
const sec = (ms: number) => String(ms / 1000);

async function assemble(input: RenderInput, dir: string) {
  const { segments, source, signal } = input;
  const cues: Cue[] = [];
  const files: string[] = [];
  const zooms =
    input.framing === 'smart'
      ? await smartZoom(
          source.path,
          segments.flatMap((s) => s.shots),
          signal,
        )
      : [];
  let scale = 'scale=1080:810:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos';
  if (zooms.some(Boolean)) {
    const { video } = await inspect(source.path, signal);
    if (video?.height && video.width) {
      const ratio = Math.min(1080 / video.width, 810 / video.height);
      scale =
        'scale=' +
        2 * Math.round((ratio * video.width) / 2) +
        ':' +
        2 * Math.round((ratio * video.height) / 2) +
        ':flags=lanczos';
    } else zooms.length = 0;
  }
  let shotIndex = 0;
  let cursor = 0;
  let frames = 0;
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
      const endFrame =
        k === segments.length - 1 && i === shots.length - 1 ? Math.ceil(cursor * 0.03) : frame(cursor);
      const n = endFrame - frames;
      frames = endFrame;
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
      filters.push(
        `[${i}:v:0]fps=30,trim=end_frame=${n},setpts=PTS-STARTPTS,${zooms[shotIndex++] ?? ''}${scale},setsar=1[v${i}]`,
      );
      visuals.push(`[v${i}]`);
      if (!voice) {
        filters.push(
          `[${i}:${source.audioIndex ?? 'a:0'}]aresample=48000,atrim=duration=${sec(shot.durationMs)},asetpts=PTS-STARTPTS[a${i}]`,
        );
        dialogue.push(`[a${i}]`);
      }
    }
    const length = cursor - start;
    if (voice) {
      if (Math.abs(length - voice.durationMs) > 30) throw new Error('Montaje desajustado respecto a la voz');
      shotInputs.push('-i', voice.path);
      filters.push(`[${shots.length}:a:0]aresample=48000[a]`);
    } else {
      filters.push(`${dialogue.join('')}concat=n=${dialogue.length}:v=0:a=1[a]`);
    }
    filters.push(`[a]afade=t=in:d=0.008,afade=t=out:st=${sec(length - 8)}:d=0.008[smoothed]`);
    filters.push(`${visuals.join('')}concat=n=${shots.length}:v=1:a=0[v]`);
    const words = voice?.cues ?? segment.cues;
    for (const c of voice ? groupWords(words) : words) {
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
        '14',
        '-bf',
        '0',
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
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

function bgmAudioGraph(plannedMs: number, postFilter: string): string {
  return [
    '[0:a]aresample=48000,aformat=channel_layouts=stereo,asplit=2[afg][afgsc]',
    '[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=0.14[bgm]',
    '[bgm][afgsc]sidechaincompress=threshold=0.015:ratio=6:attack=25:release=320[ducked]',
    `[afg][ducked]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,atrim=0:${sec(plannedMs)},asetpts=PTS-STARTPTS,${postFilter}[aout]`,
  ].join(';');
}

export async function render(input: RenderInput): Promise<QualityReport> {
  const output = resolve(input.output);
  const dir = await mkdtemp(join(dirname(output), 'work-'));
  const signal = input.signal;
  const resolvedMusicPath =
    input.musicPath && input.segments.some((s) => Boolean(s.voice)) && existsSync(input.musicPath)
      ? resolve(input.musicPath)
      : undefined;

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
            bgmAudioGraph(planned, loudness),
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
    const mix = `${loudness}:measured_I=${m.input_i}:measured_LRA=${m.input_lra}:measured_TP=${m.input_tp}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`;

    const videoGraph = [
      '[0:v]settb=1/30,setpts=N,split[fg][bg]',
      '[bg]scale=180:320:force_original_aspect_ratio=increase,crop=180:320,gblur=sigma=14,eq=brightness=-0.16:saturation=0.7,scale=1080:1920,setsar=1[blur]',
      '[blur][fg]overlay=(W-w)/2:864-h/2,ass=titles.ass[out]',
    ].join(';');

    const renderArgs = resolvedMusicPath
      ? [
          ...concat,
          ...bgmInputs,
          '-filter_complex',
          `${videoGraph};${bgmAudioGraph(planned, mix)}`,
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
    if (result.ok)
      await ffmpeg(['-ss', '0.6', '-i', output, '-frames:v', '1', '-threads', '1', output + '.png'], signal);
    return result;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
