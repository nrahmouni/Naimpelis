import {durationValidScript} from './cineStudioScriptFixture';
import { afterEach, expect, it, vi } from 'vitest';
import {
  assertFreeFallbackModel,
  cineStudioFreeCascadeChat,
  listFreeCascadeAttempts,
  resetOvhAnonymousRateLimitForTests,
} from '../server/services/cineStudioFallbackAi';

import {
  freeTtsCacheKey,
  listConfiguredFreeTtsProviders,
  synthesizeFreeFallbackTts,
} from '../server/services/cineStudioFreeTts';
import {
  listConfiguredFreeSttProviders,
  transcribeWithFreeCloudStt,
  wordsToSrt,
} from '../server/services/cineStudioFreeStt';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CASCADE_KEYS = [
  'AMD_TOKENLAB_API_KEY',
  'CINESTUDIO_TOKENLAB_API_KEY',
  'REQUESTY_API_KEY',
  'REQUESTY_AI_MODEL',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_AI_MODEL',
  'OPENROUTER_API_KEY',
  'OPENROUTER_AI_MODEL',
  'GROQ_API_KEY',
  'GROQ_AI_MODEL',
  'NVIDIA_NIM_API_KEY',
  'NVIDIA_NIM_MODEL',
  'SAMBANOVA_API_KEY',
  'SAMBANOVA_AI_MODEL',
  'ZAI_API_KEY',
  'ZAI_AI_MODEL',
  'KILO_API_KEY',
  'KILO_FREE_ENABLED',
  'KILO_AI_MODEL',
  'VAAYA_API_KEY',
  'VAAYA_BASE_URL',
  'VAAYA_MODEL',
  'OVHCLOUD_ANON_ENABLED',
  'OVHCLOUD_AI_MODEL',
  'CINESTUDIO_FALLBACK_AI_BASE_URL',
  'CINESTUDIO_FALLBACK_AI_API_KEY',
  'CINESTUDIO_FALLBACK_AI_MODEL',
  'SPEECHIFY_API_KEY',
  'DEEPGRAM_API_KEY',
  'KAGGLE_TPU_BASE_URL',
  'KAGGLE_TPU_API_KEY',
  'KAGGLE_TPU_MODEL',
  'SAMBANOVA_FREE_ENABLED',
];

function clearEnv() {
  for (const key of CASCADE_KEYS) vi.stubEnv(key, '');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetOvhAnonymousRateLimitForTests();
});

it('lists the expanded free cascade in the required order and skips missing keys', () => {
  clearEnv();
  vi.stubEnv('AMD_TOKENLAB_API_KEY', 'amd');
  vi.stubEnv('REQUESTY_API_KEY', 'rq');
  vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'acct');
  vi.stubEnv('CLOUDFLARE_API_TOKEN', 'cf');
  vi.stubEnv('OPENROUTER_API_KEY', 'or');
  vi.stubEnv('GROQ_API_KEY', 'gq');
  vi.stubEnv('KILO_FREE_ENABLED', 'true');
  vi.stubEnv('VAAYA_API_KEY', 'vy');
  vi.stubEnv('OVHCLOUD_ANON_ENABLED', 'true');
  expect(listFreeCascadeAttempts().map((attempt) => attempt.provider)).toEqual([
    'groq',
    'cloudflare',
    'amd',
    'amd',
    'requesty',
    'openrouter',
    'openrouter',
    'kilo',
    'vaaya',
    'ovhcloud',
  ]);
});

it('puts Kaggle TPU first, then NVIDIA, Groq, Cloudflare and AMD, and skips SambaNova by default', () => {
  clearEnv();
  vi.stubEnv('KAGGLE_TPU_BASE_URL', 'http://kaggle-tpu-bridge:8080/v1');
  vi.stubEnv('NVIDIA_NIM_API_KEY', 'nv');
  vi.stubEnv('GROQ_API_KEY', 'gq');
  vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'acct');
  vi.stubEnv('CLOUDFLARE_API_TOKEN', 'cf');
  vi.stubEnv('AMD_TOKENLAB_API_KEY', 'amd');
  vi.stubEnv('SAMBANOVA_API_KEY', 'samba');
  expect(listFreeCascadeAttempts().map((attempt) => attempt.provider)).toEqual([
    'kaggle-tpu',
    'nvidia',
    'groq',
    'cloudflare',
    'amd',
    'amd',
  ]);
  expect(listFreeCascadeAttempts()[0]?.model).toBe('glm-5.3-flash');
  expect(listFreeCascadeAttempts().find((attempt) => attempt.provider === 'cloudflare')?.model)
    .toBe('@cf/meta/llama-3.3-70b-instruct-fp8-fast');
});

it('enforces Requesty, Kilo and Vaaya free-only model guards', () => {
  expect(() => assertFreeFallbackModel('https://router.requesty.ai/v1', 'openai/gpt-4o')).toThrow(/Requesty/);
  expect(() => assertFreeFallbackModel('https://router.requesty.ai/v1', 'google/gemma-4-31b-it')).not.toThrow();
  expect(() => assertFreeFallbackModel('https://ai-gateway.kilo.ai/api/v1', 'kilo-auto/frontier')).toThrow(/Kilo/);
  expect(() => assertFreeFallbackModel('https://ai-gateway.kilo.ai/api/v1', 'kilo-auto/free')).not.toThrow();
  expect(() => assertFreeFallbackModel('https://ai-gateway.kilo.ai/api/v1', 'nvidia/nemotron-3.5-super-vl:free')).not.toThrow();
  expect(() => assertFreeFallbackModel('https://vaaya.ai/api/llm/v1', 'paid-model')).toThrow(/Vaaya/);
  expect(() => assertFreeFallbackModel('https://vaaya.ai/api/llm/v1', 'vaaya/free')).not.toThrow();
});

it('never sends an Authorization header to OVHcloud anonymous fallback', async () => {
  const script = durationValidScript();
  clearEnv();
  vi.stubEnv('RIFFAN_AI_GATEWAY_ENABLED', 'false');
  vi.stubEnv('OVHCLOUD_ANON_ENABLED', 'true');
  const upstream = vi.fn(async (_url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    expect(headers.has('Authorization')).toBe(false);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: script } }] });
  });
  vi.stubGlobal('fetch', upstream);
  const res = await cineStudioFreeCascadeChat({
    messages: [{ role: 'user', content: 'Genera un guion' }],
    maxTokens: 600,
    timeoutMs: 5000,
    signal: new AbortController().signal,
    skipAmd: true,
  });
  expect(res.text).toBe(script);
  expect(String(upstream.mock.calls[0][0])).toContain('oai.endpoints.kepler.ai.cloud.ovh.net');
});

it('fails over TTS providers on 402/429 and reuses the hash cache', async () => {
  clearEnv();
  vi.stubEnv('SPEECHIFY_API_KEY', 'sp');
  vi.stubEnv('DEEPGRAM_API_KEY', 'dg');
  expect(listConfiguredFreeTtsProviders()).toEqual(['speechify', 'deepgram']);
  const audio = Buffer.alloc(512, 7);
  const upstream = vi.fn(async (url: string) => {
    if (String(url).includes('speechify.ai')) return new Response('', { status: 402 });
    return new Response(audio, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
  });
  vi.stubGlobal('fetch', upstream);
  const phrase = 'Hola mundo ' + Date.now();
  const first = await synthesizeFreeFallbackTts({ text: phrase, voiceId: 'es-ES-AlvaroNeural', speed: 1 });
  expect(first?.provider).toBe('deepgram');
  expect(upstream).toHaveBeenCalledTimes(2);
  const second = await synthesizeFreeFallbackTts({ text: phrase, voiceId: 'es-ES-AlvaroNeural', speed: 1 });
  expect(second?.provider).toBe('deepgram');
  expect(upstream).toHaveBeenCalledTimes(2);
  expect(freeTtsCacheKey('Hola mundo', 'es-ES-AlvaroNeural', 1, 'deepgram')).toHaveLength(64);
});

it('fails over cloud STT providers before local whisper and writes SRT from words', async () => {
  clearEnv();
  vi.stubEnv('DEEPGRAM_API_KEY', 'dg');
  vi.stubEnv('GROQ_API_KEY', 'gq');
  expect(listConfiguredFreeSttProviders()).toEqual(['deepgram', 'groq']);
  const wavPath = path.join(os.tmpdir(), 'cinestudio-free-stt.wav');
  fs.writeFileSync(wavPath, Buffer.alloc(4096, 1));
  const upstream = vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).includes('deepgram.com')) return new Response('', { status: 429 });
    const form = init?.body as FormData;
    expect(form.getAll('timestamp_granularities[]')).toEqual(['word', 'segment']);
    return Response.json({
      text: 'hola mundo',
      words: [
        { word: 'hola', start: 0, end: 0.4 },
        { word: 'mundo', start: 0.4, end: 0.9 },
      ],
    });
  });
  vi.stubGlobal('fetch', upstream);
  const result = await transcribeWithFreeCloudStt({ wavPath, language: 'es' });
  expect(result?.provider).toBe('groq');
  expect(result?.words).toHaveLength(2);
  expect(wordsToSrt(result!.words)).toContain('hola mundo');
  fs.rmSync(wavPath, { force: true });
});

it('uses Cloudflare Deepgram Aura-2 TTS and Whisper Large v3 Turbo STT when configured', async () => {
  clearEnv();
  vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'cf-acct');
  vi.stubEnv('CLOUDFLARE_API_TOKEN', 'cf-tok');
  expect(listConfiguredFreeTtsProviders()).toEqual(['cloudflare']);
  expect(listConfiguredFreeSttProviders()).toEqual(['cloudflare']);

  const mp3 = Buffer.alloc(512, 9);
  const upstream = vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.redirect).toBe('error');
    if (String(url).includes('@cf/deepgram/aura-2-es')) {
      return new Response(mp3, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
    }
    if (String(url).includes('@cf/openai/whisper-large-v3-turbo')) {
      const payload = JSON.parse(String(init?.body || '{}')) as { audio?: string; language?: string };
      expect(typeof payload.audio).toBe('string');
      expect(payload.language).toBe('es');
      return Response.json({
        result: {
          text: 'prueba cloudflare turbo',
          words: [
            { word: 'prueba', start: 0, end: 0.3 },
            { word: 'cloudflare', start: 0.3, end: 0.7 },
          ],
        },
      });
    }
    return new Response('', { status: 500 });
  });
  vi.stubGlobal('fetch', upstream);

  const tts = await synthesizeFreeFallbackTts({
    text: 'Hola Cloudflare ' + Date.now(),
    voiceId: 'es-ES-AlvaroNeural',
    speed: 1,
  });
  expect(tts?.provider).toBe('cloudflare');
  expect(tts?.audioBuffer.length).toBe(512);

  const wavPath = path.join(os.tmpdir(), 'cinestudio-cf-turbo.wav');
  fs.writeFileSync(wavPath, Buffer.alloc(1024, 2));
  const stt = await transcribeWithFreeCloudStt({ wavPath, language: 'es' });
  expect(stt?.provider).toBe('cloudflare');
  expect(stt?.text).toBe('prueba cloudflare turbo');
  expect(stt?.words).toHaveLength(2);
  fs.rmSync(wavPath, { force: true });
});
