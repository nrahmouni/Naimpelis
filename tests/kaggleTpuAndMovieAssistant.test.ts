import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { cineStudioFreeCascadeChat, listFreeCascadeAttempts, assertFreeFallbackModel } from '../server/services/cineStudioFallbackAi';
import {
  answerMovieAssistant,
  buildMovieAssistantLocalFallback,
  sanitizeMovieAssistantContext,
} from '../server/services/movieAiAssistant';
import {
  enrichDiscoveryIntentWithAi,
  listDiscoveryAiAttempts,
  resetDiscoveryRateLimitForTests,
  setDiscoveryFetchForTests,
} from '../server/services/riffanDiscoveryAi';
import { parseDiscoveryQuery } from '../shared/riffanDiscovery';
import { registerAiMediaRoutes } from '../server/routes/aiStudio/aiMediaRoutes';
import { buildCineStudioV3MinimalExample } from '../shared/cineStudioV3';

const KEYS = [
  'KAGGLE_TPU_BASE_URL',
  'KAGGLE_TPU_API_KEY',
  'KAGGLE_TPU_MODEL',
  'NVIDIA_NIM_API_KEY',
  'GROQ_API_KEY',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'AMD_TOKENLAB_API_KEY',
  'CINESTUDIO_TOKENLAB_API_KEY',
  'SAMBANOVA_API_KEY',
  'SAMBANOVA_FREE_ENABLED',
];

function clearEnv() {
  for (const key of KEYS) vi.stubEnv(key, '');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('uses the CineStudio priority Kaggle TPU → NVIDIA → Groq → Cloudflare → AMD', () => {
  clearEnv();
  vi.stubEnv('KAGGLE_TPU_BASE_URL', 'http://kaggle-tpu-bridge:8080/v1');
  vi.stubEnv('NVIDIA_NIM_API_KEY', 'nv');
  vi.stubEnv('GROQ_API_KEY', 'gq');
  vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'acct');
  vi.stubEnv('CLOUDFLARE_API_TOKEN', 'cf');
  vi.stubEnv('AMD_TOKENLAB_API_KEY', 'amd');
  expect(listFreeCascadeAttempts().map((attempt) => attempt.provider)).toEqual([
    'kaggle-tpu',
    'nvidia',
    'groq',
    'cloudflare',
    'amd',
    'amd',
  ]);
});

it('fast-fails Kaggle TPU on health 503 and continues with NVIDIA then Groq', async () => {
  clearEnv();
  vi.stubEnv('KAGGLE_TPU_BASE_URL', 'http://kaggle-tpu-bridge:8080/v1');
  vi.stubEnv('NVIDIA_NIM_API_KEY', 'nv');
  vi.stubEnv('GROQ_API_KEY', 'gq');
  const script = JSON.stringify(buildCineStudioV3MinimalExample({ title: 'Prueba', lang: 'ES' }));
  const upstream = vi.fn(async (url: string) => {
    const href = String(url);
    if (href.includes('/health')) {
      return Response.json({ ok: true, state: 'idle', upstreamReady: false });
    }
    if (href.includes('nvidia.com')) return new Response('', { status: 503 });
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: script } }] });
  });
  vi.stubGlobal('fetch', upstream);
  const result = await cineStudioFreeCascadeChat({
    messages: [{ role: 'user', content: 'hola' }],
    maxTokens: 200,
    timeoutMs: 5_000,
  });
  expect(result.provider).toBe('groq');
  expect(upstream.mock.calls.map(([url]) => String(url))).toEqual([
    'http://kaggle-tpu-bridge:8080/health',
    'https://integrate.api.nvidia.com/v1/chat/completions',
    'https://api.groq.com/openai/v1/chat/completions',
  ]);
});

it('keeps Riffan Discovery on Groq first even when Kaggle TPU is configured', () => {
  clearEnv();
  vi.stubEnv('GROQ_API_KEY', 'gq');
  vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'acct');
  vi.stubEnv('CLOUDFLARE_API_TOKEN', 'cf');
  vi.stubEnv('KAGGLE_TPU_BASE_URL', 'http://kaggle-tpu-bridge:8080/v1');
  vi.stubEnv('NVIDIA_NIM_API_KEY', 'nv');
  expect(listDiscoveryAiAttempts().map((attempt) => attempt.provider)).toEqual([
    'groq',
    'cloudflare',
    'kaggle-tpu',
    'nvidia',
  ]);
});

it('answers the movie assistant from the free cascade with grounded metadata', async () => {
  clearEnv();
  vi.stubEnv('GROQ_API_KEY', 'gq');
  const upstream = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body || '{}')) as { messages?: Array<{ content?: string }> };
    const prompt = JSON.stringify(body.messages || []);
    expect(prompt).toContain('En nombre de otro');
    expect(prompt).toContain('Eduard Fernández');
    expect(prompt).toContain('MODO SIN SPOILERS');
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content: 'Es un thriller de 2026 con Eduard Fernández. Sin spoilers: la premisa juega con las apariencias.' } }],
    });
  });
  vi.stubGlobal('fetch', upstream);
  const answer = await answerMovieAssistant({
    context: {
      title: 'En nombre de otro',
      year: '2026',
      overview: 'Un frenético thriller donde nada es lo que parece.',
      cast: ['Eduard Fernández', 'Mario Casas'],
      genres: ['Thriller'],
    },
    question: '¿Tiene escena post-créditos?',
    mode: 'postcredits',
    spoilerSafe: true,
    lang: 'es',
  });
  expect(answer.provider).toBe('groq');
  expect(answer.providerLabel).toBe('Groq');
  expect(answer.reply).toMatch(/thriller/i);
});

it('rejects paid Kaggle TPU models and unknown movie contexts', () => {
  expect(() => assertFreeFallbackModel('http://kaggle-tpu-bridge:8080/v1', 'gpt-4o')).toThrow(/Kaggle TPU/);
  expect(() => assertFreeFallbackModel('http://kaggle-tpu-bridge:8080/v1', 'glm-5.3-flash')).not.toThrow();
  expect(sanitizeMovieAssistantContext({ title: '' })).toBeNull();
  expect(sanitizeMovieAssistantContext({ title: 'En nombre de otro', mediaType: 'tv' })?.mediaType).toBe('tv');
});

it('returns a grounded local fallback when every free provider is unavailable', async () => {
  clearEnv();
  const answer = await answerMovieAssistant({
    context: {
      title: 'En nombre de otro',
      year: '2026',
      overview: 'Un frenético thriller donde nada es lo que parece.',
      cast: ['Eduard Fernández'],
    },
    question: 'Sinopsis sin spoilers',
    mode: 'synopsis',
    spoilerSafe: true,
    lang: 'es',
  });
  expect(answer.provider).toBe('local-fallback');
  expect(answer.reply).toContain('En nombre de otro');
  expect(answer.reply).toContain('Un frenético thriller donde nada es lo que parece.');
  expect(buildMovieAssistantLocalFallback({ title: 'Demo' }, 'similar', true, 'es')).toContain('Demo');
  expect(buildMovieAssistantLocalFallback({
    title: 'En nombre de otro',
    cast: ['Eduard Fernández'],
    director: 'Paco Cabezas',
  }, 'cast', true, 'es')).toContain('Eduard Fernández');
  expect(buildMovieAssistantLocalFallback({ title: 'En nombre de otro' }, 'postcredits', true, 'es'))
    .toMatch(/post-créditos/i);
});

it('keeps ending explanations spoiler-safe unless the toggle is explicitly off', async () => {
  clearEnv();
  vi.stubEnv('GROQ_API_KEY', 'gq');
  const upstream = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body || '{}')) as { messages?: Array<{ content?: string }> };
    const prompt = JSON.stringify(body.messages || []);
    expect(prompt).toContain('MODO SIN SPOILERS');
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content: 'Puedo explicar el final si desactivas el modo sin spoilers.' } }],
    });
  });
  vi.stubGlobal('fetch', upstream);
  const answer = await answerMovieAssistant({
    context: { title: 'En nombre de otro', year: '2026' },
    question: 'Explicación del final',
    mode: 'ending',
    spoilerSafe: true,
    lang: 'es',
  });
  expect(answer.spoilerSafe).toBe(true);
  expect(answer.reply).toMatch(/sin spoilers/i);
});

it('fast-fails Kaggle TPU on ECONNREFUSED and continues with Groq', async () => {
  clearEnv();
  vi.stubEnv('KAGGLE_TPU_BASE_URL', 'http://kaggle-tpu-bridge:8080/v1');
  vi.stubEnv('GROQ_API_KEY', 'gq');
  const upstream = vi.fn(async (url: string) => {
    if (String(url).includes('/health') || String(url).includes('kaggle-tpu-bridge')) {
      throw new TypeError('fetch failed');
    }
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'ok-from-groq' } }] });
  });
  vi.stubGlobal('fetch', upstream);
  const result = await cineStudioFreeCascadeChat({
    messages: [{ role: 'user', content: 'hola' }],
    maxTokens: 40,
    timeoutMs: 4_000,
  });
  expect(result.provider).toBe('groq');
  expect(result.text).toBe('ok-from-groq');
});

it('lets Discovery skip a stopped Kaggle TPU without spending the Groq-first budget', async () => {
  clearEnv();
  resetDiscoveryRateLimitForTests();
  process.env.RIFFAN_DISCOVERY_AI_ENABLED = 'true';
  vi.stubEnv('GROQ_API_KEY', 'gq');
  vi.stubEnv('KAGGLE_TPU_BASE_URL', 'http://kaggle-tpu-bridge:8080/v1');
  vi.stubEnv('NVIDIA_NIM_API_KEY', 'nv');
  const fetchMock = vi.fn(async (url: string) => {
    const href = String(url);
    if (href.includes('/health')) return Response.json({ state: 'idle', upstreamReady: false });
    if (href.includes('groq.com')) return new Response('rate', { status: 429 });
    return Response.json({
      choices: [{ message: { content: JSON.stringify({ genres: ['Thriller'], audio: 'castellano' }) } }],
    });
  });
  setDiscoveryFetchForTests(fetchMock as unknown as typeof fetch);
  const enriched = await enrichDiscoveryIntentWithAi('thriller en castellano', parseDiscoveryQuery('thriller en castellano'));
  expect(fetchMock.mock.calls.map((call) => String(call[0]))[0]).toContain('groq.com');
  expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('/health'))).toBe(true);
  expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('kaggle-tpu-bridge:8080/v1/chat'))).toBe(false);
  expect(enriched.provider).toBe('nvidia');
  setDiscoveryFetchForTests(null);
  process.env.RIFFAN_DISCOVERY_AI_ENABLED = 'false';
});

it('serves /api/ai/chat movie questions through the free cascade with provider labels', async () => {
  clearEnv();
  vi.stubEnv('GROQ_API_KEY', 'gq');
  const originalFetch = globalThis.fetch;
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    if (href.includes('127.0.0.1') || href.includes('localhost')) {
      return originalFetch(url, init);
    }
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content: 'Es un thriller de 2026. Sin spoilers: nada es lo que parece.' } }],
    });
  }));
  const app = express();
  app.use(express.json());
  registerAiMediaRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => {
    if (server.listening) resolve();
    else server.once('listening', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('missing port');
  try {
    const response = await originalFetch(`http://127.0.0.1:${address.port}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lang: 'es',
        movieMode: 'synopsis',
        spoilerSafe: true,
        movieContext: {
          title: 'En nombre de otro',
          year: '2026',
          overview: 'Un frenético thriller donde nada es lo que parece.',
          cast: ['Eduard Fernández'],
        },
        messages: [{ role: 'user', text: 'Sinopsis sin spoilers' }],
      }),
    });
    const data = await response.json() as { ok: boolean; reply: string; provider: string; providerLabel: string };
    expect(response.ok).toBe(true);
    expect(data.ok).toBe(true);
    expect(data.provider).toBe('groq');
    expect(data.providerLabel).toBe('Groq');
    expect(data.reply).toMatch(/thriller/i);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

it('wires the movie dock and /api/ai/chat to the free cascade and expanded modes', () => {
  const dock = readFileSync(resolve(process.cwd(), 'src/components/MoviePlaybackDock.tsx'), 'utf8');
  const routes = readFileSync(resolve(process.cwd(), 'server/routes/aiStudio/aiMediaRoutes.ts'), 'utf8');
  const riffi = readFileSync(resolve(process.cwd(), 'src/components/riffi/RiffiChat.tsx'), 'utf8');
  expect(dock).toContain('Sinopsis sin spoilers');
  expect(dock).toContain('Explicación del final');
  expect(dock).toContain('Reparto y trayectoria');
  expect(dock).toContain('movieContext');
  expect(dock).toContain('spoilerSafe');
  expect(routes).toContain('answerMovieAssistant');
  expect(routes).toContain('cineStudioFreeCascadeChat');
  expect(riffi).toContain("data.engineMode!=='local-fallback'");
});
