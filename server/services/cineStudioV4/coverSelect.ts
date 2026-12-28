import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpeg, inspect } from './renderProcess.ts';
import { attemptNvidiaVisionScores, nvidiaVisionConfigured } from './nvidiaVision.ts';

export interface FrameCandidate {
  index: number;
  seekSec: number;
  path: string;
  brightness: number;
  contrast: number;
  sharpness: number;
  letterboxPenalty: number;
  localScore: number;
}

export function candidateSeekTimes(durationSec: number, count = 6): number[] {
  const duration = Math.max(0.8, durationSec);
  const start = Math.min(duration * 0.08, Math.max(0.35, duration * 0.05));
  const end = Math.max(start + 0.2, duration * 0.92);
  if (count <= 1) return [Number(((start + end) / 2).toFixed(3))];
  return Array.from({ length: count }, (_, index) => {
    const t = start + ((end - start) * index) / (count - 1);
    return Number(Math.min(duration - 0.05, Math.max(0.05, t)).toFixed(3));
  });
}

export function scoreGrayFrame(pixels: Buffer, width: number, height: number): {
  brightness: number;
  contrast: number;
  sharpness: number;
  letterboxPenalty: number;
  localScore: number;
} {
  const n = width * height;
  if (!n || pixels.length < n * 3) {
    return { brightness: 0, contrast: 0, sharpness: 0, letterboxPenalty: 1, localScore: 0 };
  }
  // Convertir RGB24 a luminancia por píxel (array de gris lógico, 1 valor por píxel)
  const lum = new Float64Array(n);
  let sum = 0;
  let sumSq = 0;
  for (let i = 0, p = 0; i < n; i++, p += 3) {
    const r = pixels[p];
    const g = pixels[p + 1];
    const b = pixels[p + 2];
    const value = 0.299 * r + 0.587 * g + 0.114 * b;
    lum[i] = value;
    sum += value;
    sumSq += value * value;
  }
  const brightness = sum / n;
  const contrast = Math.sqrt(Math.max(0, sumSq / n - brightness * brightness));

  // Detección de bordes sobre la luminancia (índice correcto: 1 valor por píxel)
  let edge = 0;
  let edgeCount = 0;
  for (let y = 1; y < height - 1; y++) {
    const row0 = (y - 1) * width;
    const row1 = y * width;
    const row2 = (y + 1) * width;
    for (let x = 1; x < width - 1; x++) {
      const i = row1 + x;
      const lap =
        Math.abs(
          4 * lum[i] -
            lum[i - 1] -
            lum[i + 1] -
            lum[row0 + x] -
            lum[row2 + x]
        );
      edge += lap;
      edgeCount += 1;
    }
  }
  const sharpness = edgeCount ? edge / edgeCount : 0;

  // Penalidad de letterbox sobre bordes superior e inferior (luminancia correcta)
  const band = Math.max(1, Math.round(height * 0.08));
  let top = 0;
  let bottom = 0;
  for (let y = 0; y < band; y++) {
    for (let x = 0; x < width; x++) {
      top += lum[y * width + x];
      bottom += lum[(height - 1 - y) * width + x];
    }
  }
  const topMean = top / (band * width);
  const bottomMean = bottom / (band * width);
  const letterboxPenalty = topMean < 18 && bottomMean < 18 ? 0.35 : 0;

  const blackPenalty = brightness < 22 ? 0.7 : brightness < 36 ? 0.25 : 0;
  const fadePenalty = contrast < 12 ? 0.45 : 0;
  const localScore =
    sharpness * 1.8 + contrast * 0.9 + Math.min(brightness, 180) * 0.12 - blackPenalty * 80 - fadePenalty * 40 - letterboxPenalty * 30;

  return { brightness, contrast, sharpness, letterboxPenalty, localScore };
}

async function decodeGray(path: string, signal?: AbortSignal): Promise<{ pixels: Buffer; width: number; height: number }> {
  const width = 240;
  const height = 426;
  const rawPath = path + '.rgb';
  await ffmpeg(
    ['-v', 'error', '-i', path, '-vf', `scale=${width}:${height},format=rgb24`, '-frames:v', '1', '-f', 'rawvideo', rawPath],
    signal,
  );
  const pixels = await readFile(rawPath);
  return { pixels, width, height };
}

export async function extractCoverCandidates(
  mp4Path: string,
  workDir: string,
  signal?: AbortSignal,
): Promise<FrameCandidate[]> {
  const { durationMs } = await inspect(mp4Path, signal);
  const seeks = candidateSeekTimes(durationMs / 1000, 6);
  const candidates: FrameCandidate[] = [];
  for (const [index, seekSec] of seeks.entries()) {
    const path = join(workDir, `cover-${index}.jpg`);
    await ffmpeg(
      ['-v', 'error', '-ss', String(seekSec), '-i', mp4Path, '-frames:v', '1', '-q:v', '3', path],
      signal,
    );
    const gray = await decodeGray(path, signal);
    const metrics = scoreGrayFrame(gray.pixels, gray.width, gray.height);
    candidates.push({ index, seekSec, path, ...metrics });
  }
  return candidates;
}

export function pickBestLocalCandidate(candidates: FrameCandidate[]): FrameCandidate {
  return candidates.slice().sort((a, b) => b.localScore - a.localScore || a.seekSec - b.seekSec)[0];
}

export async function selectCoverFrame(
  mp4Path: string,
  outputPng: string,
  signal?: AbortSignal,
): Promise<{
  seekSec: number;
  method: 'nvidia' | 'heuristic';
  score: number;
  fallbackReason?: string;
  reason?: string;
}> {
  const dir = await mkdtemp(join(tmpdir(), 'cine-cover-'));
  try {
    const candidates = await extractCoverCandidates(mp4Path, dir, signal);
    if (!candidates.length) {
      await ffmpeg(['-ss', '0.6', '-i', mp4Path, '-frames:v', '1', '-threads', '1', outputPng], signal);
      return { seekSec: 0.6, method: 'heuristic', score: 0, fallbackReason: 'local_heuristic', reason: 'local_heuristic' };
    }
    let chosen = pickBestLocalCandidate(candidates);
    let method: 'nvidia' | 'heuristic' = 'heuristic';
    let fallbackReason = nvidiaVisionConfigured() ? 'local_heuristic' : 'nvidia_unconfigured';
    const nvidia = await attemptNvidiaVisionScores({
      files: candidates.map((candidate) => candidate.path),
      signal,
      prompt:
        'Elige la mejor portada entre estas 6 imágenes numeradas 0-5. Premia nitidez, caras o acción bien encuadradas, evita fotogramas negros, borrosos o con bandas. Responde JSON {"best":0,"scores":[{"index":0,"score":8,"reason":""}]}.',
    });
    if (nvidia.reason) fallbackReason = nvidia.reason;
    if (nvidia.scores?.length) {
      const ranked = nvidia.scores.slice().sort((a, b) => b.score - a.score);
      const match = candidates.find((candidate) => candidate.index === ranked[0].index);
      if (match && match.localScore > 8) {
        chosen = match;
        method = 'nvidia';
        fallbackReason = '';
      }
    }
    await ffmpeg(['-v', 'error', '-i', chosen.path, '-frames:v', '1', outputPng], signal);
    return {
      seekSec: chosen.seekSec,
      method,
      score: chosen.localScore,
      ...(method === 'heuristic' ? { fallbackReason, reason: fallbackReason } : {}),
    };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function extractVisualQaFrames(
  mp4Path: string,
  durationMs: number,
  signal?: AbortSignal,
): Promise<string[]> {
  const seeks = candidateSeekTimes(durationMs / 1000, 6);
  const frames: string[] = [];
  for (const [index, seekSec] of seeks.entries()) {
    const path = mp4Path + '.qa' + index + '.jpg';
    await ffmpeg(
      ['-ss', String(seekSec), '-i', mp4Path, '-vf', 'scale=540:960', '-frames:v', '1', path],
      signal,
    );
    frames.push(path);
  }
  return frames;
}

export async function localVisualQa(files: string[], signal?: AbortSignal): Promise<{ ok: boolean; reason: string }> {
  let weak = 0;
  for (const file of files) {
    const gray = await decodeGray(file, signal);
    const metrics = scoreGrayFrame(gray.pixels, gray.width, gray.height);
    if (metrics.brightness < 18 || metrics.sharpness < 2.2 || metrics.contrast < 8) weak += 1;
  }
  if (weak >= Math.ceil(files.length * 0.67)) {
    return { ok: false, reason: 'Las muestras visuales están oscuras, borrosas o vacías.' };
  }
  return { ok: true, reason: '' };
}

export async function writeCoverFromCandidate(candidatePath: string, outputPng: string): Promise<void> {
  const bytes = await readFile(candidatePath);
  await writeFile(outputPng, bytes);
}
