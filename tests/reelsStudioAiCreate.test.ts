import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildFallbackReelScript,
  buildProportionalCaptionCues,
  buildTikTokAssSubtitles,
  extractJsonObject,
  stockFootageSearchQuery,
  parseAutoTopicPayload,
  parseReelScriptJson,
  wrapTikTokCaption,
} from '../shared/reelsStudioAi';
import {
  decodeCloudflareImagePayload,
  isSafeStockHit,
  renderOfflineAiReelSmoke,
  startAiReelCreateJob,
} from '../server/services/reelsStudioAiCreate';
import { getReelRenderJob } from '../server/services/reelsStudioService';

const execFileAsync = promisify(execFile);

const VALID_SCRIPT_JSON = {
  topic: 'Hábitos de enfoque',
  title: 'Empieza más pequeño',
  hook: 'Para el scroll',
  language: 'es',
  style: 'viral',
  durationSec: 28,
  narration:
    'Para. Si esto te suena, quédate conmigo. La mayoría falla porque empieza demasiado grande. El arreglo es una acción mínima repetida cada día. Hazlo hoy y guarda este reel.',
  scenes: [
    {
      durationSec: 4,
      narration: 'Para. Si esto te suena, quédate conmigo.',
      visualPrompt: 'cinematic portrait, no text',
      onScreenText: 'PARA',
    },
    {
      durationSec: 5,
      narration: 'La mayoría falla porque empieza demasiado grande.',
      visualPrompt: 'messy desk, cinematic, no text',
      onScreenText: 'ERROR',
    },
    {
      durationSec: 5,
      narration: 'El arreglo es una acción mínima repetida cada día.',
      visualPrompt: 'hands and notebook, no text',
      onScreenText: 'ACCION',
    },
    {
      durationSec: 5,
      narration: 'Hazlo hoy y guarda este reel.',
      visualPrompt: 'sunrise city, no text',
      onScreenText: 'HOY',
    },
  ],
  hashtags: ['reels', 'habitos'],
};

describe('ReelsStudio AI script parsing and fallbacks', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('extracts JSON from fenced LLM output and validates a complete script', () => {
    const raw = '```json\n' + JSON.stringify(VALID_SCRIPT_JSON) + '\n```';
    expect(extractJsonObject(raw)).toMatchObject({ topic: 'Hábitos de enfoque' });
    const script = parseReelScriptJson(raw, {
      language: 'es',
      style: 'viral',
      durationSec: 28,
    });
    expect(script.scenes.length).toBeGreaterThanOrEqual(4);
    expect(script.narration.split(/\s+/).length).toBeGreaterThanOrEqual(18);
    expect(script.durationSec).toBe(28);
    const total = script.scenes.reduce((acc, scene) => acc + scene.durationSec, 0);
    expect(total).toBeGreaterThan(26);
    expect(total).toBeLessThan(30);
  });

  it('rejects incomplete scripts so the free cascade can fail over', () => {
    expect(() =>
      parseReelScriptJson(JSON.stringify({ topic: 'x', scenes: [] }), {
        language: 'es',
        style: 'viral',
        durationSec: 28,
      })
    ).toThrow(/escenas/i);
    expect(() => parseAutoTopicPayload({ topic: 'no' }, 'es')).toThrow(/corto/i);
    expect(parseAutoTopicPayload({ topic: 'La regla de 2 minutos para enfocarte', angle: 'hook' }, 'es').topic).toContain(
      'regla'
    );
  });

  it('builds stock-footage search queries from scene prompts', () => {
    expect(stockFootageSearchQuery('cinematic vertical photo of coffee notebook, no text', 'hábitos')).toContain(
      'coffee'
    );
    expect(stockFootageSearchQuery('', '')).toBe('city lifestyle');
    expect(isSafeStockHit('File:Close up ejaculation.webm', 'https://example.test/ejaculation.webm')).toBe(false);
    expect(isSafeStockHit('File:Coffee cup.webm', 'https://example.test/coffee.webm')).toBe(true);
  });

  it('builds a deterministic fallback script when no free LLM is configured', () => {
    const script = buildFallbackReelScript({
      topic: 'Cómo dejar de procrastinar',
      language: 'es',
      style: 'viral',
      durationSec: 28,
    });
    expect(script.topic).toContain('procrastinar');
    expect(script.scenes.length).toBeGreaterThanOrEqual(4);
    expect(script.narration.length).toBeGreaterThan(80);
    expect(script.language).toBe('es');
  });

  it('wraps TikTok captions so long lines stay inside the safe width', () => {
    const wrapped = wrapTikTokCaption('Esta frase es demasiado larga para una sola línea de TikTok');
    const lines = wrapped.split('\\N');
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.length).toBeLessThanOrEqual(2);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(22);
    }
    const cues = buildProportionalCaptionCues('Para el scroll ahora mismo y guarda este reel', 8);
    expect(cues.length).toBeGreaterThan(2);
    for (let i = 0; i < cues.length - 1; i++) {
      expect(cues[i].endSec).toBeLessThanOrEqual(cues[i + 1].startSec);
    }
    const ass = buildTikTokAssSubtitles(cues);
    expect(ass).toContain('PlayResX: 1080');
    expect(ass).toContain('PlayResY: 1920');
    expect(ass).toContain('MarginV');
    expect(ass).toContain('DejaVu Sans');
  });

  it('decodes Cloudflare Workers AI image payloads from JSON base64 or binary', () => {
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(300).fill(7)]);
    const json = Buffer.from(JSON.stringify({ result: { image: pngHeader.toString('base64') } }));
    const decoded = decodeCloudflareImagePayload('application/json', json);
    expect(decoded?.subarray(0, 4).equals(pngHeader.subarray(0, 4))).toBe(true);
    expect(decodeCloudflareImagePayload('image/png', pngHeader)?.length).toBe(pngHeader.length);
  });

  it('starts an AI job and falls back to a local script when the free LLM cascade is empty', async () => {
    const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'reels-ai-job-'));
    const prevDir = process.env.REELS_STUDIO_DIR;
    process.env.REELS_STUDIO_DIR = tmpRoot;
    vi.stubEnv('NVIDIA_NIM_API_KEY', '');
    vi.stubEnv('GROQ_API_KEY', '');
    vi.stubEnv('SAMBANOVA_API_KEY', '');
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', '');
    vi.stubEnv('CLOUDFLARE_API_TOKEN', '');
    vi.stubEnv('KILO_FREE_ENABLED', '');
    vi.stubEnv('OVHCLOUD_ANON_ENABLED', '');
    try {
      const job = await startAiReelCreateJob({
        mode: 'auto',
        language: 'es',
        durationSec: 20,
      });
      expect(job.kind).toBe('ai');
      const started = Date.now();
      let current = getReelRenderJob(job.id);
      while (
        current &&
        !current.scriptText &&
        current.status !== 'completed' &&
        current.status !== 'failed' &&
        Date.now() - started < 20_000
      ) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        current = getReelRenderJob(job.id);
      }
      expect(current).toBeTruthy();
      expect(current?.logs.some((line) => /respaldo|fallback|Auto-tema/i.test(line))).toBe(true);
      expect(current?.scriptText || current?.error).toBeTruthy();
      const finishStarted = Date.now();
      while (current && current.status !== 'completed' && current.status !== 'failed' && Date.now() - finishStarted < 180_000) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        current = getReelRenderJob(job.id);
      }
      expect(current?.error || current?.status).toBe('completed');
      expect(current?.outputFileName).toMatch(/^reel_\d+\.mp4$/);
    } finally {
      if (prevDir === undefined) delete process.env.REELS_STUDIO_DIR;
      else process.env.REELS_STUDIO_DIR = prevDir;
      await fsp.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    }
  }, 210_000);
});

describe('ReelsStudio AI FFmpeg 9:16 smoke render', () => {
  it('renders a playable 1080x1920 H.264/AAC MP4 with burned captions', async () => {
    const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'reels-ai-smoke-'));
    const outputPath = path.join(workDir, 'smoke_reel.mp4');
    const framePath = path.join(workDir, 'smoke_frame.png');
    try {
      const { probe } = await renderOfflineAiReelSmoke({ workDir, outputPath, durationSec: 6 });
      expect(fs.existsSync(outputPath)).toBe(true);
      expect(probe.hasVideo).toBe(true);
      expect(probe.hasAudio).toBe(true);
      expect(probe.width).toBe(1080);
      expect(probe.height).toBe(1920);
      expect(probe.videoCodec).toBe('h264');
      expect(probe.audioCodec).toBe('aac');
      expect(probe.durationSec).toBeGreaterThan(4);
      expect(probe.durationSec).toBeLessThan(9);

      await execFileAsync('ffmpeg', ['-y', '-ss', '2.2', '-i', outputPath, '-frames:v', '1', framePath], {
        timeout: 15_000,
      });
      expect(fs.existsSync(framePath)).toBe(true);
      const frameStat = await fsp.stat(framePath);
      expect(frameStat.size).toBeGreaterThan(8_000);

      const { stdout } = await execFileAsync(
        'ffprobe',
        ['-v', 'quiet', '-print_format', 'json', '-show_streams', '-show_format', outputPath],
        { timeout: 8_000 }
      );
      const parsed = JSON.parse(stdout);
      const video = parsed.streams.find((s: { codec_type: string }) => s.codec_type === 'video');
      const audio = parsed.streams.find((s: { codec_type: string }) => s.codec_type === 'audio');
      expect(video.width).toBe(1080);
      expect(video.height).toBe(1920);
      expect(audio.codec_name).toBe('aac');
    } finally {
      await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }, 120_000);
});
