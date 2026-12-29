import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { writeFile, unlink, rename } from 'node:fs/promises';
import { synthesizeEdgeNeuralMp3, emotionToProsody } from '../neuralEdgeTts.ts';
import { ffmpeg, inspect } from './renderProcess.ts';
import type { Voice, Cue } from './types.ts';
import type { CineStudioEmotion } from '../../../shared/cineStudioTypes.ts';

type TtsOptions = {
  purpose?: 'hook' | 'cause' | 'conflict' | 'turn' | 'payoff' | 'cliffhanger' | string;
  emotion?: CineStudioEmotion;
  pauseMs?: number;
};

/**
 * Mapea el propósito narrativo del beat a una emoción de locución.
 * Cuando no hay propósito (o no mapea) se conserva el comportamiento actual (+0%, sin pitch).
 */
function purposeToEmotion(purpose?: string): CineStudioEmotion | undefined {
  switch (purpose) {
    case 'hook': return 'urgency';      // más rápido (+15 %)
    case 'cliffhanger': return 'tension'; // +10 %
    case 'conflict': return 'tension';    // +10 %
    case 'turn': return 'intrigue';       // +2 %
    case 'payoff': return 'emotional';    // -2 %
    default: return undefined;
  }
}

async function appendBreath(path: string, signal: AbortSignal, pauseMs: number): Promise<number> {
  const padded = path + '.breath.wav';
  await ffmpeg(['-i', path, '-af', `apad=pad_dur=${pauseMs / 1000}`, '-c:a', 'pcm_s16le', padded], signal);
  await unlink(path).catch(() => undefined);
  await rename(padded, path);
  const { durationMs } = await inspect(path, signal);
  return durationMs;
}

async function finalize(path: string, durationMs: number, cues: Cue[], signal: AbortSignal, pauseMs: number): Promise<Voice> {
  let finalDuration = durationMs;
  if (pauseMs > 0) {
    finalDuration = await appendBreath(path, signal, pauseMs);
  } else {
    const { durationMs: d } = await inspect(path, signal);
    finalDuration = d;
  }
  return { path, durationMs: finalDuration, cues };
}

function splitIntoBlocks(words: string[]): string[] {
  const blocks: string[] = [];
  let i = 0;
  while (i < words.length) {
    const remaining = words.length - i;
    const take = remaining <= 4 ? remaining : remaining === 5 ? 2 : 4;
    blocks.push(words.slice(i, i + take).join(' '));
    i += take;
  }
  return blocks;
}

export async function synthesize(
  text: string,
  voiceId: string,
  dir: string,
  signal: AbortSignal,
  options: TtsOptions = {},
): Promise<Voice> {
  const spoken = text.trim().replace(/\s+/gu, ' ');
  const { pauseMs = 210 } = options;

  const emotion = options.emotion ?? purposeToEmotion(options.purpose);
  let rateStr = '+0%';
  let pitchStr = '+0Hz';
  if (emotion) {
    const prosody = emotionToProsody(emotion);
    rateStr = prosody.rateStr;
    pitchStr = prosody.pitchStr;
  }

  let audioBuffer: Buffer;
  let wordTimestamps: Array<{ text: string; startSec: number; endSec: number }> = [];
  try {
    const edge = await synthesizeEdgeNeuralMp3({
      text: spoken,
      voiceId,
      signal,
      rateStr,
      pitchStr,
      timeoutMs: 20_000,
      maxRetries: 1,
    });
    audioBuffer = edge.audioBuffer;
    wordTimestamps = edge.wordTimestamps;
  } catch (error) {
    signal.throwIfAborted();
    const { synthesizeFreeFallbackTts } = await import('../cineStudioFreeTts.ts');
    const free = await synthesizeFreeFallbackTts({ text: spoken, voiceId, speed: 1, signal });
    if (!free) throw error;
    audioBuffer = free.audioBuffer;
  }
  const path = join(dir, randomUUID() + '.wav');
  const mp3 = path + '.mp3';
  await writeFile(mp3, audioBuffer);
  try {
    await ffmpeg(['-i', mp3, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', path], signal);
  } finally {
    await unlink(mp3).catch(() => undefined);
  }
  const { durationMs: rawDurationMs } = await inspect(path, signal);
  if (!(rawDurationMs > 0)) throw new Error('Locución vacía');
  const words = spoken.split(' ');
  const cues: Cue[] = wordTimestamps.map((w, index) => ({
    startMs: Math.round(w.startSec * 1000),
    endMs: Math.min(rawDurationMs, Math.round(w.endSec * 1000)),
    text: words.length === wordTimestamps.length ? words[index] : w.text,
  }));

  const buildCues = (cueList: Cue[]): Promise<Voice> => finalize(path, rawDurationMs, cueList, signal, pauseMs);

  if (
    !cues.length ||
    cues.some((w, i) => !(w.startMs >= (cues[i - 1]?.startMs ?? 0) && w.endMs > w.startMs))
  ) {
    // Sin WordBoundary de confianza: nunca un único cue gigante.
    if (spoken.length > 42) {
      // Frase por frase, sin respiración intermedia (se añade una sola al final).
      const chunks: string[] = [];
      for (const word of words) {
        if (word.length > 42) throw new Error('Palabra demasiado larga para subtitular');
        const prev = chunks.at(-1);
        if (prev && prev.length + word.length < 42 && !/[.!?…]$/u.test(prev))
          chunks[chunks.length - 1] += ' ' + word;
        else chunks.push(word);
      }
      const phrases: Voice[] = [];
      try {
        for (const text of chunks) phrases.push(await synthesize(text, voiceId, dir, signal, { ...options, pauseMs: 0 }));
        const args = phrases.flatMap((p) => ['-i', p.path]);
        const streams = phrases.map((_, i) => `[${i}:a]`).join('');
        await ffmpeg(
          [
            ...args,
            '-filter_complex',
            streams + `concat=n=${phrases.length}:v=0:a=1[a]`,
            '-map',
            '[a]',
            '-c:a',
            'pcm_s16le',
            path,
          ],
          signal,
        );
        const measured = await inspect(path, signal);
        let cursor = 0;
        const aligned = phrases.map((p, i) => {
          const startMs = cursor;
          cursor += p.durationMs;
          return { startMs, endMs: i === phrases.length - 1 ? measured.durationMs : cursor, text: chunks[i] };
        });
        return finalize(path, measured.durationMs, aligned, signal, pauseMs);
      } finally {
        await Promise.all(phrases.map((p) => unlink(p.path).catch(() => undefined)));
      }
    }
    // ≤ 42 chars: bloques de 2-4 palabras con tiempo proporcional a longitud (proxy de sílabas).
    const blocks = splitIntoBlocks(words);
    const totalChars = blocks.reduce((sum, b) => sum + b.length, 0) || blocks.length;
    let cursor = 0;
    const blockCues: Cue[] = blocks.map((b, i) => {
      const share = totalChars ? b.length / totalChars : 1 / blocks.length;
      const blockDur = Math.round(rawDurationMs * share);
      const startMs = cursor;
      cursor += blockDur;
      const endMs = i === blocks.length - 1 ? rawDurationMs : cursor;
      return { startMs, endMs, text: b };
    });
    return buildCues(blockCues);
  }
  return buildCues(cues);
}
