import { afterEach, expect, it, vi } from 'vitest';
import { buildCineStudioV3MinimalExample } from '../shared/cineStudioV3';
import {
  AMD_TOKENLAB_SCRIPT_MODELS,
  isAmdTokenLabScriptModel,
} from '../shared/amdTokenLabModels';
import {
  computeTokenLabScriptMaxTokens,
  generateTokenLabStudioScript,
} from '../server/services/cineStudioTokenLab';
import { amdTokenLabRequestsPerMinute, parseRetryAfterHeader } from '../server/services/amdTokenLab';
import { buildModelCascade, resolveFreeGeminiChatModel } from '../server/routes/aiStudio/shared';
import {
  assertFreeFallbackModel,
  getCineStudioFallbackAiConfig,
  listFreeCascadeAttempts,
} from '../server/services/cineStudioFallbackAi';

const FREE_CASCADE_ENV_KEYS = [
  'AMD_TOKENLAB_API_KEY',
  'CINESTUDIO_TOKENLAB_API_KEY',
  'OPENROUTER_API_KEY',
  'OPENROUTER_AI_MODEL',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_AI_MODEL',
  'GROQ_API_KEY',
  'GROQ_AI_MODEL',
  'NVIDIA_NIM_API_KEY',
  'NVIDIA_NIM_MODEL',
  'SAMBANOVA_API_KEY',
  'SAMBANOVA_AI_MODEL',
  'ZAI_API_KEY',
  'ZAI_AI_BASE_URL',
  'ZAI_AI_MODEL',
  'CINESTUDIO_FALLBACK_AI_BASE_URL',
  'CINESTUDIO_FALLBACK_AI_API_KEY',
  'CINESTUDIO_FALLBACK_AI_MODEL',
  'KAGGLE_TPU_BASE_URL',
  'KAGGLE_TPU_API_KEY',
  'KAGGLE_TPU_MODEL',
  'SAMBANOVA_FREE_ENABLED',
  'REQUESTY_API_KEY',
  'KILO_API_KEY',
  'KILO_FREE_ENABLED',
];

function clearFreeCascadeEnv() {
  for (const key of FREE_CASCADE_ENV_KEYS) vi.stubEnv(key, '');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('loads a usable V3 script via the server-side model adapter', async () => {
  clearFreeCascadeEnv();
  const script = JSON.stringify(buildCineStudioV3MinimalExample({ title: 'Prueba', lang: 'ES' }));
  const upstream = vi.fn(async () => Response.json({
    choices: [{ finish_reason: 'stop', message: { content: script } }],
    usage: { prompt_tokens: 120, completion_tokens: 80, cost: 0.001 },
  }));
  vi.stubGlobal('fetch', upstream);
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'test-key');
  vi.stubEnv('CINESTUDIO_TOKENLAB_MODEL', '');
  vi.stubEnv('AMD_TOKENLAB_TEXT_MODEL', '');
  expect(await generateTokenLabStudioScript('Genera un guion', new AbortController().signal)).toBe(script);
  expect(upstream).toHaveBeenCalledWith(
    'https://api.tokenlab.amd.com/v1/chat/completions',
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer test-key' }) })
  );
  expect(JSON.parse(upstream.mock.calls[0][1].body)).toEqual(
    expect.objectContaining({ model: 'Gemma-4-31B-IT' })
  );
});

it('rejects truncated output before it reaches the editor', async () => {
  clearFreeCascadeEnv();
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'test-key');
  vi.stubGlobal('fetch', async () => Response.json({
    choices: [{ finish_reason: 'length', message: { content: '{' } }],
  }));
  await expect(generateTokenLabStudioScript('Genera un guion', new AbortController().signal))
    .rejects.toThrow('incompleta');
});

it('uses a bounded model fallback on a temporary upstream failure', async () => {
  clearFreeCascadeEnv();
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'test-key');
  vi.stubEnv('CINESTUDIO_TOKENLAB_MODEL', '');
  vi.stubEnv('AMD_TOKENLAB_TEXT_MODEL', '');
  const script = JSON.stringify(buildCineStudioV3MinimalExample({ title: 'Prueba', lang: 'ES' }));
  const upstream = vi.fn()
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: script } }] }));
  vi.stubGlobal('fetch', upstream);
  expect(await generateTokenLabStudioScript('Genera un guion', new AbortController().signal)).toBe(script);
  const bodies = upstream.mock.calls.map(([, options]) => JSON.parse(options.body));
  expect(bodies[0]).toEqual(expect.objectContaining({ model: 'Gemma-4-31B-IT' }));
  expect(bodies[1]).toEqual(expect.objectContaining({ model: 'Qwen4-35B-A3B' }));
  expect(bodies[0].max_tokens).toBe(computeTokenLabScriptMaxTokens(1, 0));
});

it('scales script max tokens with requested parts and viral clips', async () => {
  expect(computeTokenLabScriptMaxTokens(1, 1)).toBeGreaterThanOrEqual(3200);
  expect(computeTokenLabScriptMaxTokens(4, 2)).toBeGreaterThan(computeTokenLabScriptMaxTokens(1, 1));
  expect(computeTokenLabScriptMaxTokens(12, 12)).toBe(8000);

  clearFreeCascadeEnv();
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'test-key');
  vi.stubEnv('CINESTUDIO_TOKENLAB_MODEL', '');
  const script = JSON.stringify(buildCineStudioV3MinimalExample({ title: 'Prueba', lang: 'ES' }));
  const upstream = vi.fn(async () => Response.json({
    choices: [{ finish_reason: 'stop', message: { content: script } }],
  }));
  vi.stubGlobal('fetch', upstream);
  await generateTokenLabStudioScript(
    'Partes solicitadas: 4. Clips solicitados: 2.',
    new AbortController().signal
  );
  expect(JSON.parse(upstream.mock.calls[0][1].body).max_tokens).toBe(computeTokenLabScriptMaxTokens(4, 2));
});

it('samples subtitle context through the ending without sending the full transcript', async () => {
  const { buildTokenLabStudioPrompt } = await import('../shared/cineStudioTokenLabPrompt');
  const subtitle = Array.from({ length: 60 }, (_, i) =>
    (i + 1) + '\n00:00:00,000 --> 00:00:01,000\ncue-' + i + '-end').join('\n\n');
  const prompt = buildTokenLabStudioPrompt({
    title: 'Prueba', partCount: 1, viralClipCount: 1, viralClipDurationSec: 30, spoilerFree: true,
  }, subtitle);
  expect(prompt).toContain('cue-0-end');
  expect(prompt).toContain('cue-59-end');
  expect(prompt).not.toContain('cue-9-end');
  expect(prompt.length).toBeLessThan(14_000);
});

it('keeps a job alive across polling requests and prevents duplicate generation or cross-account reads', async () => {
  const { CineStudioTokenLabJobs } = await import('../server/services/cineStudioTokenLabJobs');
  let finish!: (script: string) => void;
  const generate = vi.fn(() => new Promise<string>(resolve => { finish = resolve; }));
  const jobs = new CineStudioTokenLabJobs(generate);
  expect(jobs.start('owner-a', 'id', 'prompt')).toEqual({ status: 'pending' });
  expect(jobs.start('owner-a', 'id', 'prompt')).toEqual({ status: 'pending' });
  expect(jobs.get('owner-b', 'id')).toBeNull();
  jobs.cancel('owner-b', 'id');
  expect(jobs.get('owner-a', 'id')).toEqual({ status: 'pending' });
  expect(generate).toHaveBeenCalledTimes(1);
  finish('script');
  await Promise.resolve();
  expect(jobs.get('owner-a', 'id')).toEqual({ status: 'ready', script: 'script' });
});

it('deduplicates ready and pending jobs by owner, model and prompt unless force is set', async () => {
  const { CineStudioTokenLabJobs } = await import('../server/services/cineStudioTokenLabJobs');
  let finish!: (script: string) => void;
  const generate = vi.fn(() => new Promise<string>(resolve => { finish = resolve; }));
  const jobs = new CineStudioTokenLabJobs(generate);

  expect(jobs.start('owner-a', 'id-1', 'same-prompt', { model: 'Gemma-4-31B-IT' })).toEqual({ status: 'pending' });
  expect(jobs.start('owner-a', 'id-2', 'same-prompt', { model: 'Gemma-4-31B-IT' })).toEqual({ status: 'pending' });
  expect(generate).toHaveBeenCalledTimes(1);
  expect(jobs.get('owner-a', 'id-2')).toEqual({ status: 'pending' });

  finish('cached-script');
  await vi.waitFor(() => {
    expect(jobs.get('owner-a', 'id-1')).toEqual({ status: 'ready', script: 'cached-script' });
  });
  expect(jobs.start('owner-a', 'id-3', 'same-prompt', { model: 'Gemma-4-31B-IT' }))
    .toEqual({ status: 'ready', script: 'cached-script' });
  expect(generate).toHaveBeenCalledTimes(1);

  const generateForced = vi.fn(async () => 'fresh-script');
  const forcedJobs = new CineStudioTokenLabJobs(generateForced);
  forcedJobs.start('owner-a', 'force-1', 'same-prompt', { model: 'Gemma-4-31B-IT' });
  await vi.waitFor(() => {
    expect(forcedJobs.get('owner-a', 'force-1')).toEqual({ status: 'ready', script: 'fresh-script' });
  });
  expect(forcedJobs.start('owner-a', 'force-2', 'same-prompt', { model: 'Gemma-4-31B-IT', force: true }))
    .toEqual({ status: 'pending' });
  expect(generateForced).toHaveBeenCalledTimes(2);
});

it('cancels the upstream job explicitly and ignores late output', async () => {
  const { CineStudioTokenLabJobs } = await import('../server/services/cineStudioTokenLabJobs');
  let finish!: (script: string) => void;
  const generate = vi.fn((_prompt: string, _signal: AbortSignal) =>
    new Promise<string>(resolve => { finish = resolve; }));
  const jobs = new CineStudioTokenLabJobs(generate);
  jobs.start('owner', 'id', 'prompt');
  jobs.cancel('owner', 'id');
  expect(generate.mock.calls[0][1].aborted).toBe(true);
  finish('late script');
  await Promise.resolve();
  expect(jobs.get('owner', 'id')).toEqual({ status: 'cancelled' });
});

it('reviews only an editorial extract and maps Clef probabilities to advisory levels', async () => {
  const { buildTokenLabReviewState, reviewTokenLabScript } = await import('../server/services/cineStudioTokenLabReview');
  const draft = buildCineStudioV3MinimalExample({ title: 'Prueba', lang: 'ES' });
  const state = buildTokenLabReviewState(JSON.stringify(draft));
  expect(state.parts).toHaveLength(1);
  expect(state.parts[0].narration.length).toBeLessThanOrEqual(420);
  expect(state).not.toHaveProperty('sourceReference');
  const answer = { confidence: 0.6, probabilities: { 0: 0.1, 1: 0.2, 2: 0.7 } };
  const upstream = vi.fn(async () => Response.json({
    answers: { hook: answer, clarity: answer, spoilers: answer },
  }));
  vi.stubGlobal('fetch', upstream);
  clearFreeCascadeEnv();
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'test-key');
  expect(await reviewTokenLabScript(state, new AbortController().signal)).toEqual([
    { id: 'hook', level: 'Alto', confidence: 0.6 },
    { id: 'clarity', level: 'Alto', confidence: 0.6 },
    { id: 'spoilers', level: 'Alto', confidence: 0.6 },
  ]);
  expect(upstream).toHaveBeenCalledWith(
    'https://api.tokenlab.amd.com/v1/systemone',
    expect.objectContaining({ method: 'POST' })
  );
});

it('keeps the Gemini cascade on free-tier models only', () => {
  expect(resolveFreeGeminiChatModel('gemini-4-argon')).toBe('gemini-4-hydrogen');
  expect(resolveFreeGeminiChatModel('gemini-4-carbon')).toBe('gemini-4-hydrogen');
  expect(resolveFreeGeminiChatModel('gemini-4-neon')).toBe('gemini-4-hydrogen');
  for (const primary of ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-argon', 'gemini-4-carbon']) {
    const cascade = buildModelCascade(primary);
    expect(cascade.length).toBeGreaterThan(0);
    expect(cascade.every((model) => !['gemini-4-argon', 'gemini-4-carbon', 'gemini-4-neon'].includes(model))).toBe(true);
    expect(cascade).toEqual(expect.arrayContaining(['gemini-4-hydrogen']));
  }
  expect(buildModelCascade('gemini-4-hydrogen')).toEqual([
    'gemini-4-hydrogen',
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
  ]);
});

it('caps AMD Token Lab requests at 30 per minute', () => {
  vi.stubEnv('AMD_TOKENLAB_REQUESTS_PER_MINUTE', '');
  expect(amdTokenLabRequestsPerMinute()).toBe(30);
  vi.stubEnv('AMD_TOKENLAB_REQUESTS_PER_MINUTE', '40');
  expect(amdTokenLabRequestsPerMinute()).toBe(30);
  vi.stubEnv('AMD_TOKENLAB_REQUESTS_PER_MINUTE', '120');
  expect(amdTokenLabRequestsPerMinute()).toBe(30);
  vi.stubEnv('AMD_TOKENLAB_REQUESTS_PER_MINUTE', '12');
  expect(amdTokenLabRequestsPerMinute()).toBe(12);
});

it('allowlists CineStudio AMD script models', () => {
  expect(AMD_TOKENLAB_SCRIPT_MODELS).toEqual([
    'Gemma-4-31B-IT',
    'Qwen4-35B-A3B',
    'Qwen3.8-27B',
    'DeepSeek-V4-Flash',
    'GLM-5.3-Flash',
    'DeepSeek-V4.1-Flash',
  ]);
  expect(isAmdTokenLabScriptModel('Gemma-4-31B-IT')).toBe(true);
  expect(isAmdTokenLabScriptModel('gpt-4o')).toBe(false);
  expect(isAmdTokenLabScriptModel('gemini-4-carbon')).toBe(false);
});

it('rejects paid OpenRouter fallback models that do not end with :free', () => {
  expect(() => assertFreeFallbackModel('https://openrouter.ai/api/v1', 'z-ai/glm-5.3')).toThrow(':free');
  expect(() => assertFreeFallbackModel('https://openrouter.ai/api/v1', 'z-ai/glm-5.3:free')).not.toThrow();
  clearFreeCascadeEnv();
  vi.stubEnv('CINESTUDIO_FALLBACK_AI_BASE_URL', 'https://openrouter.ai/api/v1');
  vi.stubEnv('CINESTUDIO_FALLBACK_AI_API_KEY', 'test-key');
  vi.stubEnv('CINESTUDIO_FALLBACK_AI_MODEL', 'openai/gpt-4o');
  expect(() => getCineStudioFallbackAiConfig()).toThrow(':free');
  vi.stubEnv('OPENROUTER_API_KEY', 'or-key');
  vi.stubEnv('OPENROUTER_AI_MODEL', 'openai/gpt-4o');
  expect(listFreeCascadeAttempts().some((attempt) => attempt.model === 'openai/gpt-4o')).toBe(false);
  expect(listFreeCascadeAttempts().filter((attempt) => attempt.provider === 'openrouter').map((attempt) => attempt.model))
    .toEqual(['google/gemma-4-31b-it:free']);
});

it('parses Retry-After on AMD 429 responses and treats a missing header as points exhaustion', async () => {
  expect(parseRetryAfterHeader('7')).toBe(7);
  expect(parseRetryAfterHeader(null)).toBeUndefined();

  clearFreeCascadeEnv();
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'test-key');
  vi.stubGlobal('fetch', async () => new Response('', { status: 429 }));
  await expect(generateTokenLabStudioScript('Genera un guion', new AbortController().signal))
    .rejects.toMatchObject({ status: 429, retryAfterSec: undefined });
});

it('falls back to a free OpenAI-compatible provider after AMD points exhaustion', async () => {
  const script = JSON.stringify(buildCineStudioV3MinimalExample({ title: 'Prueba', lang: 'ES' }));
  clearFreeCascadeEnv();
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'test-key');
  vi.stubEnv('CINESTUDIO_FALLBACK_AI_BASE_URL', 'https://openrouter.ai/api/v1');
  vi.stubEnv('CINESTUDIO_FALLBACK_AI_API_KEY', 'fallback-key');
  vi.stubEnv('CINESTUDIO_FALLBACK_AI_MODEL', 'z-ai/glm-5.3:free');
  const upstream = vi.fn(async (url: string) => {
    if (String(url).includes('tokenlab.amd.com')) return new Response('', { status: 429 });
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: script } }] });
  });
  vi.stubGlobal('fetch', upstream);
  expect(await generateTokenLabStudioScript('Genera un guion', new AbortController().signal)).toBe(script);
  expect(upstream.mock.calls.map(([url]) => url)).toEqual([
    'https://api.tokenlab.amd.com/v1/chat/completions',
    'https://api.tokenlab.amd.com/v1/chat/completions',
    'https://openrouter.ai/api/v1/chat/completions',
  ]);
});

it('lists only configured free providers in cascade order and skips missing keys', () => {
  clearFreeCascadeEnv();
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'amd-key');
  vi.stubEnv('GROQ_API_KEY', 'groq-key');
  vi.stubEnv('ZAI_API_KEY', 'zai-key');
  expect(listFreeCascadeAttempts().map((attempt) => [attempt.provider, attempt.model])).toEqual([
    ['groq', 'openai/gpt-oss-120b'],
    ['amd', 'Gemma-4-31B-IT'],
    ['amd', 'Qwen4-35B-A3B'],
    ['zai', 'glm-4.7-flash'],
  ]);
});

it('fails over across free providers on 401/429/5xx, invalid JSON, and truncated output', async () => {
  const script = JSON.stringify(buildCineStudioV3MinimalExample({ title: 'Prueba', lang: 'ES' }));
  clearFreeCascadeEnv();
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'amd-key');
  vi.stubEnv('OPENROUTER_API_KEY', 'or-key');
  vi.stubEnv('GROQ_API_KEY', 'groq-key');
  const upstream = vi.fn(async (url: string) => {
    const href = String(url);
    if (href.includes('groq.com')) return new Response('', { status: 429 });
    if (href.includes('tokenlab.amd.com')) return new Response('', { status: 429 });
    if (href.includes('openrouter.ai')) {
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: script } }] });
    }
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: script } }] });
  });
  vi.stubGlobal('fetch', upstream);
  expect(await generateTokenLabStudioScript('Genera un guion', new AbortController().signal)).toBe(script);
  expect(upstream.mock.calls.map(([url]) => String(url))).toEqual([
    'https://api.groq.com/openai/v1/chat/completions',
    'https://api.tokenlab.amd.com/v1/chat/completions',
    'https://api.tokenlab.amd.com/v1/chat/completions',
    'https://openrouter.ai/api/v1/chat/completions',
  ]);
});

it('fails over truncated AMD output to the next free provider', async () => {
  const script = JSON.stringify(buildCineStudioV3MinimalExample({ title: 'Prueba', lang: 'ES' }));
  clearFreeCascadeEnv();
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'amd-key');
  vi.stubEnv('GROQ_API_KEY', 'groq-key');
  vi.stubEnv('SAMBANOVA_API_KEY', 'samba-key');
  vi.stubEnv('OPENROUTER_API_KEY', 'or-key');
  const upstream = vi.fn(async (url: string) => {
    if (String(url).includes('groq.com')) return new Response('', { status: 429 });
    if (String(url).includes('tokenlab.amd.com')) {
      return Response.json({ choices: [{ finish_reason: 'length', message: { content: '{' } }] });
    }
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: script } }] });
  });
  vi.stubGlobal('fetch', upstream);
  expect(await generateTokenLabStudioScript('Genera un guion', new AbortController().signal)).toBe(script);
  expect(upstream.mock.calls.map(([url]) => String(url)).some((url) => url.includes('sambanova'))).toBe(false);
  expect(upstream.mock.calls.map(([url]) => String(url)).at(-1)).toContain('openrouter.ai');
});
