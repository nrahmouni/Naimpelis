import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import {
  calibrateSrtAgainstVideoAudio,
  parseSrtCuesRobust,
  srtTimeToVideoSec,
} from '../srtAutoCalibrationService.ts';
import { mapOriginalToLocal } from './selectiveFetch.ts';
import { ffmpeg } from './renderProcess.ts';
import type { Cue, Input, MovieMemory, Scene, Shot, SourceManifest } from './types.ts';

export function timedCues(srt: string, durationMs: number, srtOffsetMs = 0, srtDriftRatio = 1): Cue[] {
  const ms = (seconds: number) =>
    Math.round(srtTimeToVideoSec(seconds, { srtOffsetMs, srtDriftRatio }) * 1000);
  return parseSrtCuesRobust(srt)
    .map((c) => ({
      startMs: ms(c.startSec),
      endMs: Math.min(durationMs, ms(c.endSec)),
      text: c.text,
    }))
    .filter((c) => c.endMs > c.startMs)
    .sort((a, b) => a.startMs - b.startMs);
}

async function subtitles(source: SourceManifest, input: Input, dir: string, signal: AbortSignal) {
  const srt = input.timedSubtitlesText ?? '';
  const parsed = parseSrtCuesRobust(srt);
  if (parsed.length) {
    const manual = Boolean(input.srtOffsetMs || (input.srtDriftRatio && input.srtDriftRatio !== 1));
    const auto =
      !manual && !source.selective && parsed.length >= 10 && source.durationMs >= 180000
        ? await calibrateSrtAgainstVideoAudio({
            videoUrl: source.path,
            cues: parsed,
            videoDurationSec: source.durationMs / 1000,
            signal,
          })
        : null;
    signal.throwIfAborted();
    const timing = auto && auto.syncConfidence >= 0.28 && !auto.warning ? auto : input;
    const cues = timedCues(srt, source.durationMs, timing.srtOffsetMs, timing.srtDriftRatio);
    if (!cues.length || cues.length < parsed.length * 0.95)
      throw new Error('Los tiempos del SRT no coinciden con esta edición.');
    return cues;
  }

  if (input.preferLang === 'vose')
    throw new Error('Para preservar los subtítulos VOSE se necesita el SRT traducido.');
  const { buildDialogueCuesFromWords, transcribeNarrationAudioWithWhisper } = await import(
    '../cineStudioWhisperService.ts'
  );
  const { WHISPER_SPEECH_FILTER } = await import('../whisperHttpService.ts');
  const cues: Cue[] = [];
  for (let offset = 0; offset < source.durationMs; offset += 180000) {
    const audioPath = join(dir, 'speech.wav');
    try {
      await ffmpeg(
        [
          '-v',
          'error',
          '-ss',
          String(offset / 1000),
          '-i',
          source.path,
          '-t',
          '180',
          '-vn',
          // Normalize before filtering to preserve the audio produced by the former two-pass extraction.
          '-af',
          'aresample=16000,aformat=sample_fmts=s16:channel_layouts=mono,' + WHISPER_SPEECH_FILTER,
          '-ar',
          '16000',
          '-ac',
          '1',
          '-c:a',
          'pcm_s16le',
          '-f',
          'wav',
          audioPath,
        ],
        signal,
      );
      const result = await transcribeNarrationAudioWithWhisper({
        audioPath,
        audioAlreadyPreparedForWhisper: true,
        language: input.preferLang === 'en' ? 'en' : 'es',
        workDir: dir,
        fileStem: 'speech' + offset,
        signal,
      });
      signal.throwIfAborted();
      if (!result.ok && !result.fallbackUsed) throw new Error('Añade un SRT o activa el servicio Whisper.');
      for (const cue of buildDialogueCuesFromWords(result.words, {
        maxWordsPerChunk: 5,
        maxCharsPerChunk: 38,
      })) {
        const startMs = offset + Math.round(cue.startSec * 1000);
        const endMs = Math.min(source.durationMs, offset + Math.round(cue.endSec * 1000));
        if (endMs > startMs) cues.push({ startMs, endMs, text: cue.text });
      }
    } finally {
      await rm(audioPath, { force: true });
    }
  }
  if (!cues.length) throw new Error('No se detectó diálogo fiable. Adjunta subtítulos para esta edición.');
  return cues;
}

// Minimum separation kept between scene cuts; shorter detections are treated as duplicates/noise.
const MIN_CUT_GAP_MS = 250;

// Sorted interior cuts without duplicates or boundary values (0 and durationMs are not edits).
export function cleanCuts(cuts: number[], durationMs: number): number[] {
  const clean: number[] = [];
  const ordered = cuts
    .filter((value) => Number.isFinite(value))
    .map((value) => Math.round(value))
    .sort((a, b) => a - b);
  for (const value of ordered) {
    if (value <= 0 || value >= durationMs) continue;
    if (clean.length && value - clean[clean.length - 1] < MIN_CUT_GAP_MS) continue;
    clean.push(value);
  }
  return clean;
}

// Scenes stay compatible with Scene/MovieMemory; shots expose the real edits inside each scene.
export type SceneWithShots = Scene & { shots: Shot[] };

// Group successive shots in chronological windows, preferring actual edits outside dialogue.
// Partition by cue midpoint to avoid double-counting a line that crosses a cut.
export function groupScenes(durationMs: number, cues: Cue[], cuts: number[]): SceneWithShots[] {
  const ordered = cleanCuts(cuts, durationMs);
  const result: SceneWithShots[] = [];
  let from = 0,
    cursor = 0,
    cut = 0,
    shotCursor = 0;
  while (from < durationMs) {
    let end = durationMs;
    if (durationMs - from > 28000) {
      end = from + 20000;
      let best = Infinity;
      while (cut < ordered.length && ordered[cut] < from + 12000) cut++;
      for (let i = cut; i < ordered.length && ordered[i] <= from + 25000; i++) {
        const t = ordered[i];
        const split = cues.slice(cursor, cursor + 50).some((c) => c.startMs < t && c.endMs > t);
        const cost = Math.abs(t - from - 20000) + (split ? 15000 : 0);
        if (cost < best) {
          best = cost;
          end = t;
        }
      }
    }
    const lines: string[] = [];
    while (cursor < cues.length && (cues[cursor].startMs + cues[cursor].endMs) / 2 < end)
      lines.push(cues[cursor++].text);
    while (shotCursor < ordered.length && ordered[shotCursor] <= from) shotCursor++;
    const shots: Shot[] = [];
    let shotStart = from;
    for (let i = shotCursor; i < ordered.length && ordered[i] < end; i++) {
      const t = ordered[i];
      if (t > shotStart) {
        shots.push({ startMs: shotStart, durationMs: t - shotStart });
        shotStart = t;
      }
    }
    if (end > shotStart) shots.push({ startMs: shotStart, durationMs: end - shotStart });
    result.push({
      id: 's' + (result.length + 1),
      startMs: from,
      endMs: end,
      text: lines.join(' '),
      shots,
    });
    from = end;
  }
  return result;
}

export async function sceneFrame(source: SourceManifest, scene: Scene, dir: string, signal: AbortSignal) {
  const path = join(dir, 'frame-' + scene.startMs + '.jpg');
  const seek = (scene.startMs + scene.endMs) / 2000;
  await ffmpeg(
    [
      '-v',
      'error',
      '-ss',
      String(seek),
      '-t',
      String((scene.endMs - scene.startMs) / 2000),
      '-i',
      source.path,
      '-an',
      '-vf',
      'scale=384:-2,blackframe=amount=0:threshold=28,metadata=mode=select:key=lavfi.blackframe.pblack:value=90:function=less',
      '-frames:v',
      '1',
      '-q:v',
      '4',
      path,
    ],
    signal,
  );
  return (await stat(path).catch(() => null))?.size ? path : undefined;
}

async function resolveAnalyzerScript(): Promise<string | undefined> {
  const candidates = [
    process.env.CINESTUDIO_V4_ANALYZER?.trim(),
    join(process.cwd(), 'sourceAnalyzer.py'),
    join(process.cwd(), 'server/services/cineStudioV4/sourceAnalyzer.py'),
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    if (await stat(candidate).catch(() => null)) return candidate;
  }
  return undefined;
}

async function pythonAnalysis(source: SourceManifest, input: Input, signal: AbortSignal) {
  const interpreter = process.env.CINESTUDIO_V4_PYTHON?.trim();
  if (!interpreter) return;
  const script = await resolveAnalyzerScript();
  if (!script) return;
  const model =
    input.timedSubtitlesText?.trim() || input.preferLang === 'vose'
      ? ''
      : process.env.CINESTUDIO_V4_WHISPER_MODEL || '';
  const time = z.number().int().min(0).max(source.durationMs);
  try {
    const { stdout } = await promisify(execFile)(
      interpreter,
      [script, source.path, input.preferLang === 'en' ? 'en' : 'es', model],
      {
        signal,
        timeout: 3600000,
        killSignal: 'SIGKILL',
        maxBuffer: 8 * 1024 ** 2,
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          OMP_NUM_THREADS: '2',
          HF_HUB_OFFLINE: '1',
        },
      },
    );
    return z
      .object({
        cuts: z.array(time),
        cues: z.array(
          z
            .object({ startMs: time, endMs: time, text: z.string().min(1) })
            .refine((c) => c.startMs < c.endMs),
        ),
      })
      .parse(JSON.parse(stdout));
  } catch {
    signal.throwIfAborted();
    if (process.env.NODE_ENV !== 'production') console.warn('[CineStudio V4] Optional analyzer unavailable, using FFmpeg.');
    return;
  }
}

async function shotBoundaries(source: SourceManifest, signal: AbortSignal): Promise<number[] | undefined> {
  try {
    const { stdout } = await ffmpeg(
      [
        '-v',
        'error',
        '-i',
        source.path,
        '-an',
        '-vf',
        "fps=8,scale=160:-2,select='gt(scene,0.30)',metadata=mode=print:key=lavfi.scene_score:file=-",
        '-f',
        'null',
        '-',
      ],
      signal,
    );
    const cuts = Array.from(stdout.matchAll(/pts_time:\s*([\d.]+)/g), (m) =>
      Math.round(Number(m[1]) * 1000),
    );
    return cleanCuts(cuts, source.durationMs);
  } catch {
    signal.throwIfAborted();
    if (process.env.NODE_ENV !== 'production')
      console.warn('[CineStudio V4] FFmpeg shot detection unavailable, continuing without cuts.');
    return undefined;
  }
}

// Visual analysis is independent of subtitles. Keep it under analysis/ so the
// existing queue cleanup also expires these entries.
// visual-v2: fps=8 shot detection, cleaned/sorted cuts and per-scene shots.
const VISUAL_CACHE_VERSION = 'visual-v2';

async function storeVisualCache(path: string, content: string | { copyFrom: string }) {
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    if (typeof content === 'string') await writeFile(temp, content, { mode: 0o600 });
    else await copyFile(content.copyFrom, temp);
    await rename(temp, path);
  } catch {
    // A reusable visual cache is optional; the current analysis can still finish.
    await rm(temp, { force: true }).catch(() => {});
  }
}

async function visualCacheFolder(source: SourceManifest, dir: string) {
  const interpreter = process.env.CINESTUDIO_V4_PYTHON?.trim();
  const script = interpreter ? await resolveAnalyzerScript() : undefined;
  const scriptHash = script
    ? await readFile(script)
        .then((content) => createHash('sha256').update(content).digest('hex'))
        .catch(() => undefined)
    : undefined;
  const key = createHash('sha256')
    .update(
      JSON.stringify([
        VISUAL_CACHE_VERSION,
        source.fingerprint,
        source.durationMs,
        interpreter || null,
        script || null,
        scriptHash || null,
      ]),
    )
    .digest('hex');
  return join(dir, 'analysis', key);
}

export async function analyze(
  source: SourceManifest,
  input: Input,
  dir: string,
  signal: AbortSignal,
): Promise<MovieMemory> {
  signal.throwIfAborted();
  const key = createHash('sha256')
    .update(
      JSON.stringify([
        // v4.2: per-scene shots, cleaned cuts and wider frame sampling.
        'v4.2',
        process.env.CINESTUDIO_V4_PYTHON,
        process.env.CINESTUDIO_V4_WHISPER_MODEL,
        source.fingerprint,
        source.durationMs,
        source.language,
        input.timedSubtitlesText,
        input.colabCutsMs,
        input.colabCutsMs?.length ? source.timeMap : undefined,
        input.srtOffsetMs,
        input.srtDriftRatio,
      ]),
    )
    .digest('hex');
  const folder = join(dir, 'analysis', key);
  await mkdir(folder, { recursive: true });
  const cache = join(folder, 'memory.json');
  try {
    const data = JSON.parse(await readFile(cache, 'utf8')) as MovieMemory;
    if (
      data.scenes.length &&
      data.cues.length &&
      (await Promise.all(data.scenes.filter((s) => s.framePath).map((s) => stat(s.framePath!)))).every(
        (s) => s.size,
      )
    ) {
      await utimes(folder, new Date(), new Date());
      return data;
    }
  } catch {
    /* Older, partial or expired analysis. */
  }
  const visualFolder = await visualCacheFolder(source, dir);
  const cutsCache = join(visualFolder, 'cuts.json');
  const fallbackCache = join(visualFolder, 'cuts-ffmpeg.json');
  const readCuts = async (file: string): Promise<number[] | undefined> => {
    try {
      return z
        .array(z.number().int().min(0).max(source.durationMs))
        .parse(JSON.parse(await readFile(file, 'utf8')));
    } catch {
      return undefined;
    }
  };
  const cachedCuts = await readCuts(cutsCache);
  const cachedFallback = cachedCuts ? undefined : await readCuts(fallbackCache);
  if (cachedCuts || cachedFallback) {
    await utimes(visualFolder, new Date(), new Date()).catch(() => {});
  }

  // The Python analyzer also transcribes locally when no subtitles are supplied.
  const needsLocalTranscription =
    !input.timedSubtitlesText?.trim() &&
    input.preferLang !== 'vose' &&
    Boolean(process.env.CINESTUDIO_V4_WHISPER_MODEL);
  const python =
    !cachedCuts || needsLocalTranscription ? await pythonAnalysis(source, input, signal) : undefined;
  const cues = python?.cues.length ? python.cues : await subtitles(source, input, folder, signal);
  // Only run FFmpeg detection when neither Python nor a reusable cache supplied cuts.
  // A failed FFmpeg run returns undefined so it is not cached and scenes stay usable.
  const detected =
    python || cachedCuts || cachedFallback ? undefined : await shotBoundaries(source, signal);
  const cuts = python?.cuts ?? cachedCuts ?? cachedFallback ?? detected ?? [];
  signal.throwIfAborted();

  const visualReady = await mkdir(visualFolder, { recursive: true })
    .then(() => true)
    .catch(() => false);
  if (visualReady) {
    if (python && !cachedCuts) await storeVisualCache(cutsCache, JSON.stringify(cuts));
    else if (!python && !cachedCuts && !cachedFallback && detected) {
      const pythonConfigured = Boolean(
        process.env.CINESTUDIO_V4_PYTHON?.trim() && (await resolveAnalyzerScript()),
      );
      await storeVisualCache(pythonConfigured ? fallbackCache : cutsCache, JSON.stringify(cuts));
    }
  }

  // Keep clip-specific edits out of the shared visual cache.
  const extra = (input.colabCutsMs ?? []).map(ms =>
    source.selective && source.timeMap ? mapOriginalToLocal(ms, source.timeMap) : ms
  ).filter((ms): ms is number => ms !== null);
  const scenes = groupScenes(source.durationMs, cues, cleanCuts([...cuts, ...extra], source.durationMs));
  // One representative frame per scene, evenly thinned when a film has many scenes.
  const sampleCount = Math.min(48, scenes.length);
  const sampled = new Set<number>();
  for (let i = 0; i < sampleCount; i++) {
    signal.throwIfAborted();
    const index = Math.min(
      scenes.length - 1,
      Math.floor(((i + 0.5) * scenes.length) / sampleCount),
    );
    if (sampled.has(index)) continue;
    sampled.add(index);
    const scene = scenes[index];
    const cachedFrame = join(visualFolder, `frame-${scene.startMs}-${scene.endMs}.jpg`);
    const destination = join(folder, `frame-${scene.startMs}.jpg`);
    try {
      if ((await stat(cachedFrame)).size) {
        await copyFile(cachedFrame, destination);
        scene.framePath = destination;
        continue;
      }
    } catch {
      /* Extract the frame if the shared copy is unavailable. */
    }
    scene.framePath = await sceneFrame(source, scene, folder, signal);
    if (visualReady && scene.framePath) {
      await storeVisualCache(cachedFrame, { copyFrom: scene.framePath });
    }
  }
  const data = { cues, scenes };
  await writeFile(cache + '.tmp', JSON.stringify(data), { mode: 0o600 });
  await rename(cache + '.tmp', cache);
  return data;
}
