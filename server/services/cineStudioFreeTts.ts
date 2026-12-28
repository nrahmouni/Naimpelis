import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from '../config/env.ts';
import { logger } from '../utils/logger.ts';

export type FreeTtsProviderId = 'speechify' | 'deepgram' | 'cloudflare' | 'vaaya';

export interface FreeTtsResult {
  audioBuffer: Buffer;
  provider: FreeTtsProviderId;
  voice: string;
}

const memoryCache = new Map<string, Buffer>();
const exhaustedUntil = new Map<FreeTtsProviderId, number>();

function env(name: string): string {
  return process.env[name]?.trim() || '';
}

export function freeTtsCacheKey(text: string, voice: string, speed: number, provider: string): string {
  return createHash('sha256').update([text, voice, String(speed), provider].join('\0')).digest('hex');
}

function cacheDir(): string {
  return path.join(ROOT_DIR, 'data', 'cinestudio', 'tts-cache');
}

function readCachedAudio(key: string): Buffer | null {
  const cached = memoryCache.get(key);
  if (cached?.length) return cached;
  try {
    const file = path.join(cacheDir(), key + '.mp3');
    if (!fs.existsSync(file)) return null;
    const buf = fs.readFileSync(file);
    if (buf.length > 256) {
      memoryCache.set(key, buf);
      return buf;
    }
  } catch {
    return null;
  }
  return null;
}

function writeCachedAudio(key: string, audio: Buffer): void {
  memoryCache.set(key, audio);
  try {
    fs.mkdirSync(cacheDir(), { recursive: true });
    fs.writeFileSync(path.join(cacheDir(), key + '.mp3'), audio);
  } catch {
    // Cache is best-effort; synthesis already succeeded.
  }
}

function isQuotaOrServerError(status: number): boolean {
  return status === 402 || status === 429 || status >= 500;
}

async function speechifyTts(text: string, voice: string, signal?: AbortSignal): Promise<Buffer> {
  const key = env('SPEECHIFY_API_KEY');
  if (!key) throw Object.assign(new Error('Speechify no configurado'), { status: 503 });
  const response = await fetch('https://api.speechify.ai/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      input: text,
      voice_id: env('SPEECHIFY_VOICE_ID') || (voice.startsWith('en-') ? 'henry' : 'sabrina'),
      model: 'simba-3.0',
      audio_format: 'mp3',
    }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw Object.assign(new Error('Speechify TTS falló'), { status: response.status });
  }
  const data = await response.json() as { audio_data?: string };
  const audio = Buffer.from(String(data.audio_data || ''), 'base64');
  if (audio.length < 256) throw Object.assign(new Error('Speechify devolvió audio vacío'), { status: 502 });
  return audio;
}

async function deepgramTts(text: string, voice: string, speed: number, signal?: AbortSignal): Promise<Buffer> {
  const key = env('DEEPGRAM_API_KEY');
  if (!key) throw Object.assign(new Error('Deepgram no configurado'), { status: 503 });
  const model = env('DEEPGRAM_TTS_MODEL') || (voice.startsWith('en-') ? 'aura-2-thalia-en' : 'aura-2-celeste-es');
  const qs = new URLSearchParams({
    model,
    mip_opt_out: 'true',
    encoding: 'mp3',
  });
  if (speed && speed !== 1) qs.set('speed', String(Math.max(0.7, Math.min(1.5, speed))));
  const response = await fetch('https://api.deepgram.com/v1/speak?' + qs.toString(), {
    method: 'POST',
    headers: { Authorization: 'Token ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw Object.assign(new Error('Deepgram TTS falló'), { status: response.status });
  }
  const audio = Buffer.from(await response.arrayBuffer());
  if (audio.length < 256) throw Object.assign(new Error('Deepgram devolvió audio vacío'), { status: 502 });
  return audio;
}

async function vaayaTts(text: string, voice: string, speed: number, signal?: AbortSignal): Promise<Buffer> {
  const key = env('VAAYA_API_KEY');
  if (!key) throw Object.assign(new Error('Vaaya no configurado'), { status: 503 });
  const kokoroVoice = env('VAAYA_TTS_VOICE') || (voice.startsWith('en-') ? 'af_heart' : 'ef_dora');
  const response = await fetch('https://vaaya.ai/api/llm/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'vaaya/free',
      voice: kokoroVoice,
      input: text.slice(0, 4096),
      speed: speed || 1,
      response_format: 'mp3',
    }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw Object.assign(new Error('Vaaya TTS falló'), { status: response.status });
  }
  const audio = Buffer.from(await response.arrayBuffer());
  if (audio.length < 256) throw Object.assign(new Error('Vaaya devolvió audio vacío'), { status: 502 });
  return audio;
}

async function cloudflareAuraTts(text: string, voice: string, signal?: AbortSignal): Promise<Buffer> {
  const account = env('CLOUDFLARE_ACCOUNT_ID');
  const token = env('CLOUDFLARE_API_TOKEN');
  if (!account || !token) throw Object.assign(new Error('Cloudflare TTS no configurado'), { status: 503 });
  const isEnglish = voice.startsWith('en-');
  const model = isEnglish ? '@cf/deepgram/aura-2-en' : '@cf/deepgram/aura-2-es';
  const speaker = env('CLOUDFLARE_TTS_SPEAKER') || (isEnglish ? 'luna' : 'celeste');
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/${model}`,
    {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: text.slice(0, 2000),
        speaker,
        encoding: 'mp3',
      }),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(25_000)]) : AbortSignal.timeout(25_000),
    }
  );
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw Object.assign(new Error('Cloudflare Aura TTS falló'), { status: response.status });
  }
  const audio = Buffer.from(await response.arrayBuffer());
  if (audio.length < 256) throw Object.assign(new Error('Cloudflare Aura devolvió audio vacío'), { status: 502 });
  return audio;
}

export function listConfiguredFreeTtsProviders(): FreeTtsProviderId[] {
  const providers: FreeTtsProviderId[] = [];
  if (env('SPEECHIFY_API_KEY')) providers.push('speechify');
  if (env('DEEPGRAM_API_KEY')) providers.push('deepgram');
  if (env('CLOUDFLARE_ACCOUNT_ID') && env('CLOUDFLARE_API_TOKEN')) providers.push('cloudflare');
  if (env('VAAYA_API_KEY')) providers.push('vaaya');
  return providers;
}

export async function synthesizeFreeFallbackTts(opts: {
  text: string;
  voiceId: string;
  speed?: number;
  signal?: AbortSignal;
}): Promise<FreeTtsResult | null> {
  const text = opts.text.trim();
  if (!text) return null;
  const speed = Number.isFinite(opts.speed) ? Number(opts.speed) : 1;
  for (const provider of listConfiguredFreeTtsProviders()) {
    opts.signal?.throwIfAborted();
    if ((exhaustedUntil.get(provider) || 0) > Date.now()) continue;
    const cacheKey = freeTtsCacheKey(text, opts.voiceId, speed, provider);
    const cached = readCachedAudio(cacheKey);
    if (cached) return { audioBuffer: cached, provider, voice: opts.voiceId };
    try {
      const audioBuffer = provider === 'speechify'
        ? await speechifyTts(text, opts.voiceId, opts.signal)
        : provider === 'deepgram'
          ? await deepgramTts(text, opts.voiceId, speed, opts.signal)
          : provider === 'cloudflare'
            ? await cloudflareAuraTts(text, opts.voiceId, opts.signal)
            : await vaayaTts(text, opts.voiceId, speed, opts.signal);
      writeCachedAudio(cacheKey, audioBuffer);
      return { audioBuffer, provider, voice: opts.voiceId };
    } catch (error) {
      const status = typeof (error as { status?: unknown })?.status === 'number'
        ? (error as { status: number }).status
        : 0;
      logger.info({
        provider,
        status,
        reason: error instanceof Error ? error.message.slice(0, 120) : 'tts_failed',
      }, 'cinestudio_free_tts_failover');
      if (status === 402 || status === 429) exhaustedUntil.set(provider, Date.now() + 60_000);
      if (status && !isQuotaOrServerError(status) && status !== 401 && status !== 403 && status !== 404) {
        continue;
      }
    }
  }
  return null;
}
