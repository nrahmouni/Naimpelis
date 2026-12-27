import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { writeFile, unlink } from 'node:fs/promises';
import { synthesizeEdgeNeuralMp3 } from '../neuralEdgeTts.ts';
import { ffmpeg, inspect } from './renderProcess.ts';
import type { Voice, Cue } from './types.ts';

export async function synthesize(
  text: string,
  voiceId: string,
  dir: string,
  signal: AbortSignal,
): Promise<Voice> {
  const spoken = text.trim().replace(/\s+/gu, ' ');
  let audioBuffer: Buffer;
  let wordTimestamps: Array<{ text: string; startSec: number; endSec: number }> = [];
  try {
    const edge = await synthesizeEdgeNeuralMp3({
      text: spoken,
      voiceId,
      signal,
      rateStr: '+0%',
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
    // Count decoded samples, excluding MP3 container padding. Keep the provider's timing origin.
    await ffmpeg(['-i', mp3, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', path], signal);
  } finally {
    await unlink(mp3).catch(() => undefined);
  }
  const { durationMs } = await inspect(path, signal);
  if (!(durationMs > 0)) throw new Error('Locución vacía');
  const words = spoken.split(' ');
  const cues: Cue[] = wordTimestamps.map((w, index) => ({
    startMs: Math.round(w.startSec * 1000),
    endMs: Math.min(durationMs, Math.round(w.endSec * 1000)),
    text: words.length === wordTimestamps.length ? words[index] : w.text,
  }));
  if (
    !cues.length ||
    cues.some((w, i) => !(w.startMs >= (cues[i - 1]?.startMs ?? 0) && w.endMs > w.startMs))
  ) {
    // A phrase is trustworthy across the measured clip. Never invent individual word times.
    if (spoken.length > 42) {
      // Synthesize phrase by phrase when the provider omits WordBoundary events.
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
        for (const text of chunks) phrases.push(await synthesize(text, voiceId, dir, signal));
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
        return { path, durationMs: measured.durationMs, cues: aligned };
      } finally {
        await Promise.all(phrases.map((p) => unlink(p.path).catch(() => undefined)));
      }
    }
    return { path, durationMs, cues: [{ startMs: 0, endMs: durationMs, text: spoken }] };
  }
  return { path, durationMs, cues };
}
