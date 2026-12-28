import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  candidateSeekTimes,
  extractCoverCandidates,
  pickBestLocalCandidate,
  scoreGrayFrame,
  selectCoverFrame,
} from '../server/services/cineStudioV4/coverSelect.ts';
import {
  buildNvidiaVisionPayload,
  parseVisionScores,
  scoreFramesWithNvidiaVision,
  setNvidiaVisionFetchForTests,
} from '../server/services/cineStudioV4/nvidiaVision.ts';

describe('CineStudio cover selection and NVIDIA Vision', () => {
  afterEach(() => {
    setNvidiaVisionFetchForTests(null);
    delete process.env.NVIDIA_NIM_API_KEY;
  });

  it('extracts 6 candidate frames from a real MP4 and prefers a sharp non-black frame over 0.6s', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cine-cover-'));
    const mp4 = join(dir, 'clip.mp4');
    try {
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=c=black:s=180x320:r=10:d=2',
          '-f',
          'lavfi',
          '-i',
          'testsrc2=size=180x320:rate=10:duration=6',
          '-filter_complex',
          '[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          mp4,
        ],
        { timeout: 30_000 },
      );
      expect(candidateSeekTimes(8, 6)).toHaveLength(6);
      const candidates = await extractCoverCandidates(mp4, dir);
      expect(candidates).toHaveLength(6);
      const dark = candidates.find((candidate) => candidate.seekSec < 1.5);
      const best = pickBestLocalCandidate(candidates);
      expect(dark).toBeTruthy();
      expect(best.seekSec).toBeGreaterThan(2);
      expect(best.localScore).toBeGreaterThan(dark!.localScore);
      expect(best.brightness).toBeGreaterThan(dark!.brightness);

      const cover = join(dir, 'cover.png');
      const selected = await selectCoverFrame(mp4, cover);
      expect(selected.method).toBe('heuristic');
      expect(selected.fallbackReason).toBe('nvidia_unconfigured');
      expect(selected.seekSec).toBeGreaterThan(2);
      expect((await stat(cover)).size).toBeGreaterThan(200);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it('scores gray frames with brightness, contrast and sharpness heuristics', () => {
    const black = Buffer.alloc(96 * 170, 4);
    const sharp = Buffer.alloc(96 * 170, 0);
    for (let i = 0; i < sharp.length; i++) sharp[i] = i % 2 === 0 ? 30 : 210;
    const darkScore = scoreGrayFrame(black, 96, 170);
    const sharpScore = scoreGrayFrame(sharp, 96, 170);
    expect(sharpScore.localScore).toBeGreaterThan(darkScore.localScore);
    expect(darkScore.brightness).toBeLessThan(10);
  });

  it('builds NVIDIA Vision payloads with image_url data URIs and parses mocked scores', async () => {
    const payload = buildNvidiaVisionPayload({
      prompt: 'elige portada',
      images: [{ mime: 'image/jpeg', base64: 'abc123' }],
    });
    expect(payload.model).toContain('nemotron');
    expect(JSON.stringify(payload)).toContain('data:image/jpeg;base64,abc123');
    expect(parseVisionScores('{"best":2,"scores":[{"index":2,"score":9,"reason":"nítido"}]}', 6)?.[0].index).toBe(2);

    process.env.NVIDIA_NIM_API_KEY = 'test-key';
    setNvidiaVisionFetchForTests(async () => {
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"scores":[{"index":0,"score":8.5,"reason":"acción"}]}' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    const dir = await mkdtemp(join(tmpdir(), 'cine-vision-'));
    const frame = join(dir, 'f.jpg');
    try {
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=64x64:d=0.2', '-frames:v', '1', frame]);
      const scores = await scoreFramesWithNvidiaVision({ prompt: 'score', files: [frame] });
      expect(scores?.[0]).toMatchObject({ index: 0, score: 8.5 });
    } finally {
      await rm(dir, { recursive: true, force:true });
    }
  });

  it('logs NVIDIA HTTP 503 without leaking keys and falls back to the local heuristic cover', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cine-cover-503-'));
    const mp4 = join(dir, 'clip.mp4');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=c=black:s=180x320:r=10:d=2',
          '-f',
          'lavfi',
          '-i',
          'testsrc2=size=180x320:rate=10:duration=6',
          '-filter_complex',
          '[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          mp4,
        ],
        { timeout: 30_000 },
      );
      process.env.NVIDIA_NIM_API_KEY = 'nvapi-secret-test-key-do-not-log';
      setNvidiaVisionFetchForTests(async () => {
        return new Response(
          JSON.stringify({
            error: 'content safety screening is temporarily unavailable',
            authorization: 'Bearer nvapi-secret-test-key-do-not-log',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      });
      const selected = await selectCoverFrame(mp4, join(dir, 'cover.png'));
      expect(selected.method).toBe('heuristic');
      expect(selected.fallbackReason).toBe('nvidia_http_503');
      expect(selected.reason).toBe('nvidia_http_503');
      expect(selected.seekSec).toBeGreaterThan(2);
      expect(warn).toHaveBeenCalled();
      const logged = warn.mock.calls.map((call) => JSON.stringify(call)).join('\n');
      expect(logged).toContain('503');
      expect(logged).not.toContain('nvapi-secret-test-key-do-not-log');
      expect(logged.toLowerCase()).not.toContain('bearer nvapi-secret');
    } finally {
      warn.mockRestore();
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it('falls back to OVHcloud Qwen3 VL when NVIDIA Vision returns 503', async () => {
    process.env.NVIDIA_NIM_API_KEY = 'test-key';
    setNvidiaVisionFetchForTests(async (input) => {
      const url = String(input);
      if (url.includes('nvidia.com')) {
        return new Response(JSON.stringify({ error: 'content safety screening is temporarily unavailable' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      expect(url).toContain('ovh.net');
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"scores":[{"index":0,"score":8.5,"reason":"ovh"}]}' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    const dir = await mkdtemp(join(tmpdir(), 'cine-vision-ovh-'));
    const frame = join(dir, 'f.jpg');
    try {
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=64x64:d=0.2', '-frames:v', '1', frame]);
      const scores = await scoreFramesWithNvidiaVision({ prompt: 'score', files: [frame] });
      expect(scores?.[0]).toMatchObject({ index: 0, score: 8.5, reason: 'ovh' });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
