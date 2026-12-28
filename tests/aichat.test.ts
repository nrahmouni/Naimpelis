import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import { createServer, type Server } from 'node:http';
import { parseAppRoute, buildCanonicalRoute } from '../src/shared/dedicatedRoutes.ts';
import {
  autoCascadeTargets,
  CLOUDFLARE_DEFAULT_MODEL,
  CLOUDFLARE_IMAGE_MODEL,
  defaultModelForProvider,
  isProviderConfigured,
  listCatalogDraftsForAudit,
  listPublicModels,
  resolveRuntimeTarget,
} from '../server/services/aichat/aichatCatalog.ts';
import {
  decodeCloudflareImageToDataUrl,
  detectImageGenerationIntent,
  extractImagePrompt,
} from '../server/services/aichat/aichatImageGen.ts';
import {
  buildUpstreamChatBody,
  executeAiChat,
  executeAiChatCompare,
  listAiChatModelsPayload,
  probeProviderHealth,
  resetAiChatHealthCacheForTests,
  setAiChatFetchForTests,
} from '../server/services/aichat/aichatRuntime.ts';
import JSZip from 'jszip';
import { setAiChatCatalogSearchForTests } from '../server/services/aichat/aichatCatalogContext.ts';
import { formatAttachmentsForContext, sanitizeAiChatAttachments } from '../server/services/aichat/aichatAttachments.ts';
import { runAiChatWebSearch, setAiChatWebSearchFetchForTests } from '../server/services/aichat/aichatWebSearch.ts';
import { collectConfiguredSecrets } from '../server/services/aichat/aichatSecrets.ts';
import { mapKaggleHealthToLive } from '../server/services/kaggleTpuProvider.ts';
import { createSseParser, extractDeltaContent } from '../shared/aichatSse.ts';
import { compactSubtitleText, extractAttachmentsFromZipBuffer, sanitizeZipEntryPath } from '../src/components/aichat/aichatFiles.ts';
import { extractDownloadableArtifacts } from '../src/components/aichat/aichatArtifacts.ts';

vi.mock('../server/routes/authRoutes.ts', async () => {
  const actual = await vi.importActual<typeof import('../server/routes/authRoutes.ts')>('../server/routes/authRoutes.ts');
  return {
    ...actual,
    requireLocalAuth: (req: { authUser?: unknown }, _res: unknown, next: () => void) => {
      req.authUser = {
        uid: 'owner',
        email: 'naimrahmouni@gmail.com',
        name: 'Owner',
        role: 'admin',
        emailVerified: true,
        iat: 1,
        exp: 9_999_999_999,
      };
      next();
    },
  };
});

const { registerAiChatRoutes } = await import('../server/routes/aichatRoutes.ts');

const ENV_KEYS = [
  'KAGGLE_TPU_BASE_URL',
  'KAGGLE_TPU_API_KEY',
  'KAGGLE_TPU_MODEL',
  'KAGGLE_TPU_MODELS',
  'BRIDGE_ADMIN_TOKEN',
  'NVIDIA_NIM_API_KEY',
  'NVIDIA_NIM_MODEL',
  'NVIDIA_NIM_MODELS',
  'GROQ_API_KEY',
  'GROQ_AI_MODEL',
  'GROQ_AI_MODELS',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_AI_MODEL',
  'CLOUDFLARE_IMAGE_MODEL',
  'AMD_TOKENLAB_API_KEY',
  'AMD_TOKEN_LAB_API_KEY',
  'CINESTUDIO_TOKENLAB_API_KEY',
  'REQUESTY_API_KEY',
  'OPENROUTER_API_KEY',
  'ZAI_API_KEY',
  'KILO_API_KEY',
  'KILO_FREE_ENABLED',
  'VAAYA_API_KEY',
  'OVHCLOUD_ANON_ENABLED',
  'OVHCLOUD_AI_MODEL',
  'SAMBANOVA_API_KEY',
  'FREEAI_API_KEY',
  'FREEAI_BASE_URL',
  'AMD_TOKEN_FACTORY_API_KEY',
  'AMD_TOKEN_FACTORY_FREE_ONLY',
];

const savedEnv: Record<string, string | undefined> = {};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function sseResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

function sseDelta(text: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: null }] })}\n\n`;
}

describe('AICHAT free playground', () => {
  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    resetAiChatHealthCacheForTests();
    setAiChatCatalogSearchForTests(async () => []);
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] == null) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    setAiChatFetchForTests(null);
    setAiChatWebSearchFetchForTests(null);
    setAiChatCatalogSearchForTests(null);
    resetAiChatHealthCacheForTests();
  });

  it('parses and builds the dedicated /aichat route', () => {
    expect(parseAppRoute('/aichat')).toEqual({
      kind: 'world',
      world: 'aichat',
      roomId: undefined,
    });
    expect(buildCanonicalRoute({ kind: 'world', world: 'aichat' })).toBe('/aichat');
  });

  it('audits the default free catalog and never lists SambaNova, Ultra 550B or secrets', async () => {
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-secret-nvidia-key';
    process.env.GROQ_API_KEY = 'gsk_secret_groq_key';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-account';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-secret-token';
    process.env.AMD_TOKEN_LAB_API_KEY = 'amd-secret-token';
    process.env.KAGGLE_TPU_BASE_URL = 'http://kaggle-tpu-bridge:8080/v1';
    process.env.SAMBANOVA_API_KEY = 'samba-secret-should-never-appear';

    expect(isProviderConfigured('nvidia')).toBe(true);
    expect(isProviderConfigured('groq')).toBe(true);
    expect(isProviderConfigured('amd')).toBe(true);
    expect(isProviderConfigured('kilo')).toBe(true);
    expect(isProviderConfigured('ovhcloud')).toBe(true);
    const models = listPublicModels();
    const ids = models.map((model) => model.providerId);
    expect(ids).toContain('nvidia');
    expect(ids).toContain('groq');
    expect(ids).toContain('cloudflare');
    expect(ids).toContain('amd');
    expect(ids).toContain('kaggle');
    expect(ids).toContain('kilo');
    expect(ids).toContain('ovhcloud');
    expect(models.some((model) => model.providerId === 'kilo' && model.configured === true)).toBe(true);
    expect(models.some((model) => model.modelId === 'nvidia/nemotron-3.5-super-vl-120b-a12b' && model.vision)).toBe(true);
    expect(models.some((model) => model.modelId === 'nvidia/nemotron-3.5-lightning-30b-a3b')).toBe(true);
    expect(models.some((model) => model.modelId.includes('550b') || model.modelId.includes('ultra'))).toBe(false);
    expect(models.some((model) => model.modelId === 'openai/gpt-oss-20b')).toBe(true);
    expect(models.some((model) => model.modelId === 'qwen/qwen3.8-27b')).toBe(true);
    expect(models.some((model) => model.modelId === 'qwen3-vl-30b-a3b' && model.vision)).toBe(true);
    expect(models.some((model) => model.modelId === 'glm-5.3-flash')).toBe(true);
    expect(models.some((model) => model.modelId === '@cf/meta/llama-3.3-70b-instruct-fp8-fast')).toBe(true);
    expect(JSON.stringify(models)).not.toMatch(/nvapi-secret|gsk_secret|cf-secret|amd-secret|samba-secret/);
    expect(models.every((model) => !('apiKey' in model) && !('baseUrl' in model))).toBe(true);

    const audit = listCatalogDraftsForAudit();
    expect(audit.every((row) => !/550b|sambanova|gpt-4|claude-3/i.test(row.modelId))).toBe(true);
    expect(audit.filter((row) => row.vision).map((row) => row.modelId)).toEqual(
      expect.arrayContaining(['nvidia/nemotron-3.5-super-vl-120b-a12b', 'Qwen3.8-27B', 'qwen3-vl-30b-a3b']),
    );

    setAiChatFetchForTests(async (input) => {
      const url = String(input);
      if (url.includes('/health')) return jsonResponse({ ok: true, state: 'idle', upstreamReady: false, model: 'glm-5.3-flash' });
      if (url.includes('/ai/models/search')) return jsonResponse({ success: true, result: [] });
      return jsonResponse({ data: [] });
    });
    const payload = await listAiChatModelsPayload();
    const serialized = JSON.stringify(payload);
    for (const secret of collectConfiguredSecrets()) {
      expect(serialized.includes(secret)).toBe(false);
    }
    expect(serialized.toLowerCase()).not.toContain('sambanova');
    expect(payload.auto.cascade).toEqual(['kaggle', 'nvidia', 'freeai', 'groq', 'cloudflare', 'amd', 'amd-factory', 'kilo', 'ovhcloud']);
  });

  it('returns 400 for unknown or disabled model IDs instead of silently falling back', () => {
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-forced-nvidia';
    expect(resolveRuntimeTarget('nvidia', 'nvidia/nemotron-3-ultra-550b-a55b')).toBeNull();
    expect(resolveRuntimeTarget('nvidia', 'does-not-exist')).toBeNull();
    expect(resolveRuntimeTarget('nvidia', 'nvidia/nemotron-3.5-lightning-30b-a3b')?.modelId).toBe('nvidia/nemotron-3.5-lightning-30b-a3b');
  });

  it('sends NVIDIA enable_thinking false by default and true with deepReasoning', async () => {
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-think';
    const bodies: Array<Record<string, unknown>> = [];
    setAiChatFetchForTests(async (_input, init) => {
      bodies.push(JSON.parse(String(init?.body || '{}')));
      return jsonResponse({ choices: [{ message: { content: 'rápido' }, finish_reason: 'stop' }] });
    });
    await executeAiChat({
      provider: 'nvidia',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      messages: [{ role: 'user', content: 'Hola' }],
    });
    expect(bodies[0].chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(bodies[0].max_tokens).toBe(1200);

    const target = resolveRuntimeTarget('nvidia', 'nvidia/nemotron-3.5-lightning-30b-a3b')!;
    const deep = buildUpstreamChatBody(target, {
      messages: [{ role: 'user', content: 'Hola' }],
      temperature: 0.6,
      maxTokens: 1200,
      deepReasoning: true,
    });
    expect(deep.chat_template_kwargs).toEqual({ enable_thinking: true });
    expect(deep.max_tokens).toBe(4096);
    expect(deep.stream).toBe(true);
  });

  it('never sends chat_template_kwargs to OVHcloud and sets Groq reasoning_effort', async () => {
    process.env.GROQ_API_KEY = 'gsk_reason';
    const bodies: Array<{ url: string; body: Record<string, unknown> }> = [];
    setAiChatFetchForTests(async (input, init) => {
      bodies.push({ url: String(input), body: JSON.parse(String(init?.body || '{}')) });
      return jsonResponse({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] });
    });
    await executeAiChat({
      provider: 'ovhcloud',
      model: 'Qwen3.8-27B',
      messages: [{ role: 'user', content: 'Hola OVH' }],
    });
    await executeAiChat({
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
      messages: [{ role: 'user', content: 'Hola Groq' }],
    });
    const ovh = bodies.find((item) => item.url.includes('ovh.net'));
    const groq = bodies.find((item) => item.url.includes('groq.com'));
    expect(ovh?.body.chat_template_kwargs).toBeUndefined();
    expect(groq?.body.reasoning_effort).toBe('low');
  });

  it('treats empty length-finished reasoning as a recoverable failure', async () => {
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-empty';
    setAiChatFetchForTests(async () => jsonResponse({
      choices: [{ message: { content: '' }, finish_reason: 'length' }],
    }));
    await expect(executeAiChat({
      provider: 'nvidia',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      messages: [{ role: 'user', content: 'Razona' }],
    })).rejects.toMatchObject({ status: 502 });
  });

  it('uses the Cloudflare model search health endpoint', async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acct-123';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-token';
    const urls: string[] = [];
    setAiChatFetchForTests(async (input) => {
      urls.push(String(input));
      return jsonResponse({ success: true, result: [{ name: 'llama-3.3-70b-instruct-fp8-fast' }] });
    });
    const health = await probeProviderHealth('cloudflare');
    expect(health.live).toBe('online');
    expect(urls.some((url) => url.includes('/ai/models/search?name=llama-3.3-70b-instruct-fp8-fast'))).toBe(true);
    expect(urls.some((url) => url.endsWith('/ai/v1/models'))).toBe(false);
  });

  it('maps Kaggle idle, queued and starting health states', () => {
    expect(mapKaggleHealthToLive({ reachable: true, httpStatus: 200, state: 'idle', upstreamReady: false })).toBe('idle');
    expect(mapKaggleHealthToLive({ reachable: true, httpStatus: 200, state: 'queued', upstreamReady: false })).toBe('queued');
    expect(mapKaggleHealthToLive({ reachable: true, httpStatus: 200, state: 'starting', upstreamReady: false })).toBe('starting');
    expect(mapKaggleHealthToLive({ reachable: true, httpStatus: 200, state: 'ready', upstreamReady: true })).toBe('online');
    expect(mapKaggleHealthToLive({ reachable: false, httpStatus: 0 })).toBe('offline');
  });

  it('skips Kaggle TPU in Auto when it is not online', async () => {
    process.env.KAGGLE_TPU_BASE_URL = 'http://kaggle-tpu-bridge:8080/v1';
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-auto-nvidia';
    process.env.KILO_FREE_ENABLED = 'false';
    process.env.OVHCLOUD_ANON_ENABLED = 'false';
    const order: string[] = [];
    setAiChatFetchForTests(async (input) => {
      const url = String(input);
      if (url.includes('/health')) {
        return jsonResponse({ ok: true, state: 'idle', upstreamReady: false, model: 'glm-5.3-flash' });
      }
      if (url.includes('kaggle-tpu-bridge') && url.includes('/chat/completions')) {
        order.push('kaggle');
        return jsonResponse({ error: 'stopped' }, 503);
      }
      if (url.includes('nvidia.com')) {
        order.push('nvidia');
        return jsonResponse({ choices: [{ message: { content: 'Auto saltó Kaggle' }, finish_reason: 'stop' }] });
      }
      return jsonResponse({ error: 'unexpected' }, 500);
    });

    const result = await executeAiChat({
      provider: 'auto',
      messages: [{ role: 'user', content: 'Prueba Auto' }],
    });
    expect(result.reply).toBe('Auto saltó Kaggle');
    expect(result.providerUsed).toBe('nvidia');
    expect(order).toEqual(['nvidia']);
    expect(result.fallbackChain.some((step) => step.providerId === 'kaggle' && step.ok === false)).toBe(true);
  });

  it('tracks a 404 model as degraded/offline instead of inheriting provider green', async () => {
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-degraded';
    setAiChatFetchForTests(async (input) => {
      const url = String(input);
      if (url.endsWith('/models')) return jsonResponse({ data: [] });
      return jsonResponse({ error: 'Not found for account' }, 404);
    });
    await expect(executeAiChat({
      provider: 'nvidia',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      messages: [{ role: 'user', content: 'Hola' }],
    })).rejects.toBeTruthy();
    const payload = await listAiChatModelsPayload();
    const lightning = payload.models.find((model) => model.modelId === 'nvidia/nemotron-3.5-lightning-30b-a3b');
    expect(lightning?.live === 'offline' || lightning?.live === 'degraded').toBe(true);
  });

  it('routes a forced provider to the selected free model', async () => {
    process.env.GROQ_API_KEY = 'gsk_forced_groq';
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-forced-nvidia';
    const calls: string[] = [];
    setAiChatFetchForTests(async (input, init) => {
      const url = String(input);
      calls.push(url);
      const body = JSON.parse(String(init?.body || '{}')) as { model?: string };
      expect(body.model).toBe('openai/gpt-oss-120b');
      return jsonResponse({
        choices: [{ message: { content: 'Hola desde Groq' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 },
      });
    });

    const result = await executeAiChat({
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      messages: [{ role: 'user', content: 'Hola' }],
    });
    expect(result.reply).toBe('Hola desde Groq');
    expect(result.providerUsed).toBe('groq');
    expect(result.modelUsed).toBe('openai/gpt-oss-120b');
    expect(result.tokenUsage?.totalTokens).toBe(18);
    expect(calls.some((url) => url.includes('api.groq.com'))).toBe(true);
    expect(calls.some((url) => url.includes('nvidia.com'))).toBe(false);
  });

  it.each([
    ['freeai', 'auto/chat:free', 'https://www.freeai.com/api/v1/chat/completions'],
    ['amd-factory', 'Qwen4-35B-A3B', 'https://developer.amd.com.cn/radeon/api/v1/chat/completions'],
  ] as const)('handles manual selection of %s without following redirects', async (provider, model, url) => {
    process.env.FREEAI_API_KEY = 'fake-freeai-key';
    process.env.AMD_TOKEN_FACTORY_API_KEY = 'fake-factory-key';
    process.env.AMD_TOKEN_FACTORY_FREE_ONLY = '1';
    setAiChatFetchForTests(async (input, init) => {
      expect(String(input)).toBe(url);
      expect(init?.redirect).toBe('error');
      expect(JSON.parse(String(init?.body)).model).toBe(model);
      return jsonResponse({ choices: [{ message: { content: 'Listo' }, finish_reason: 'stop' }] });
    });
    const result = await executeAiChat({ provider, model, messages: [{ role: 'user', content: 'Hola' }] });
    expect(result.providerUsed).toBe(provider);
    expect(result.reply).toBe('Listo');
  });

  it('lists FreeAI in Auto when FREEAI_API_KEY is configured', () => {
    process.env.FREEAI_API_KEY = 'freeai-test-key';
    process.env.NVIDIA_NIM_API_KEY = 'nv';
    const cascade = autoCascadeTargets().map((item) => item.providerId);
    expect(cascade).toContain('freeai');
    expect(cascade.indexOf('freeai')).toBeGreaterThan(cascade.indexOf('nvidia'));
    const target = resolveRuntimeTarget('freeai', 'auto/chat:free');
    expect(target?.baseUrl).toBe('https://www.freeai.com/api/v1');
    expect(target?.modelId).toBe('auto/chat:free');
  });

  it('falls through the Auto cascade when the first free provider fails', async () => {
    process.env.KAGGLE_TPU_BASE_URL = 'http://kaggle-tpu-bridge:8080/v1';
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-auto-nvidia';
    process.env.GROQ_API_KEY = 'gsk_auto_groq';
    process.env.KILO_FREE_ENABLED = 'false';
    process.env.OVHCLOUD_ANON_ENABLED = 'false';
    const order: string[] = [];
    setAiChatFetchForTests(async (input) => {
      const url = String(input);
      if (url.includes('/health')) {
        return jsonResponse({ ok: true, state: 'ready', upstreamReady: true, model: 'glm-5.3-flash' });
      }
      if (url.endsWith('/models')) return jsonResponse({ data: [] });
      if (url.includes('kaggle-tpu-bridge')) {
        order.push('kaggle');
        return jsonResponse({ error: 'stopped' }, 503);
      }
      if (url.includes('nvidia.com')) {
        order.push('nvidia');
        return jsonResponse({ error: 'busy' }, 429);
      }
      if (url.includes('groq.com')) {
        order.push('groq');
        return jsonResponse({
          choices: [{ message: { content: 'Auto usó Groq' }, finish_reason: 'stop' }],
        });
      }
      return jsonResponse({ error: 'unexpected' }, 500);
    });

    const cascade = autoCascadeTargets().map((item) => item.providerId);
    expect(cascade.slice(0, 3)).toEqual(['kaggle', 'nvidia', 'groq']);

    const result = await executeAiChat({
      provider: 'auto',
      messages: [{ role: 'user', content: 'Prueba Auto' }],
    });
    expect(result.reply).toBe('Auto usó Groq');
    expect(result.providerUsed).toBe('groq');
    expect(result.fallbackChain.filter((step) => ['kaggle', 'nvidia', 'groq'].includes(step.providerId)).map((step) => step.providerId)).toEqual(['kaggle', 'nvidia', 'groq']);
    expect(result.fallbackChain.find((step) => step.providerId === 'kaggle')?.ok).toBe(false);
    expect(result.fallbackChain.find((step) => step.providerId === 'groq')?.ok).toBe(true);
    expect(order).toEqual(['kaggle', 'nvidia', 'groq']);
  });

  it('falls back from NVIDIA Vision 503 to OVHcloud Qwen3 VL', async () => {
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-vision';
    process.env.KILO_FREE_ENABLED = 'false';
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    setAiChatFetchForTests(async (input) => {
      const url = String(input);
      if (url.includes('nvidia.com')) {
        return jsonResponse({ error: 'content safety screening is temporarily unavailable' }, 503);
      }
      if (url.includes('ovh.net')) {
        return jsonResponse({ choices: [{ message: { content: 'OVH vio la imagen' }, finish_reason: 'stop' }] });
      }
      return jsonResponse({ error: 'unexpected' }, 500);
    });
    const result = await executeAiChat({
      provider: 'auto',
      messages: [{ role: 'user', content: 'Describe' }],
      imageDataUrl: tinyPng,
    });
    expect(result.reply).toBe('OVH vio la imagen');
    expect(result.providerUsed).toBe('ovhcloud');
    expect(result.modelUsed).toBe('qwen3-vl-30b-a3b');
  });

  it('compares 2-3 free models in parallel without leaking keys', async () => {
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-compare-secret';
    process.env.GROQ_API_KEY = 'gsk_compare_secret';
    setAiChatFetchForTests(async (input, init) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body || '{}')) as { model?: string };
      const reply = url.includes('groq.com') ? `Groq:${body.model}` : `NVIDIA:${body.model}`;
      return jsonResponse({ choices: [{ message: { content: reply }, finish_reason: 'stop' }] });
    });

    const compared = await executeAiChatCompare({
      messages: [{ role: 'user', content: 'Compara' }],
      targets: [
        { provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' },
        { provider: 'groq', model: 'openai/gpt-oss-120b' },
      ],
    });
    expect(compared.results).toHaveLength(2);
    expect(compared.results.every((item) => item.ok)).toBe(true);
    expect(compared.results.map((item) => item.providerUsed).sort()).toEqual(['groq', 'nvidia']);
    expect(JSON.stringify(compared)).not.toMatch(/nvapi-compare-secret|gsk_compare_secret/);
  });

  it('parses buffered SSE chunks and keeps only delta.content', () => {
    const parser = createSseParser();
    const first = parser.push('data: {"choices":[{"delta":{"content":"Ho"}}]}\n');
    expect(first).toEqual([]);
    const second = parser.push('\ndata: {"choices":[{"delta":{"content":"la"}}]}\n\n');
    expect(second.map((event) => extractDeltaContent(event.data)).join('')).toBe('Hola');
  });

  it('serves HTTP models/chat/compare, SSE errors and keeps secrets off the wire', async () => {
    process.env.GROQ_API_KEY = 'gsk_http_secret_value';
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-http-secret-value';
    process.env.KILO_FREE_ENABLED = 'false';
    process.env.OVHCLOUD_ANON_ENABLED = 'false';
    setAiChatFetchForTests(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/models') || url.includes('/health') || url.includes('/ai/models/search')) return jsonResponse({ data: [] });
      const body = JSON.parse(String(init?.body || '{}')) as { stream?: boolean; messages?: Array<{ content?: string }> };
      if (body.stream) {
        const last = body.messages?.at(-1)?.content || '';
        if (String(last).includes('rompe')) {
          return sseResponse([sseDelta('parcial'), 'event: error\ndata: {"error":"upstream cortó"}\n\n']);
        }
        return sseResponse([sseDelta('HTTP '), sseDelta('stream'), 'data: [DONE]\n\n']);
      }
      return jsonResponse({ choices: [{ message: { content: 'HTTP ok' }, finish_reason: 'stop' }] });
    });

    const app = express();
    app.use(express.json({ limit: '12mb' }));
    registerAiChatRoutes(app);
    const server: Server = await new Promise((resolve) => {
      const httpServer = createServer(app);
      httpServer.listen(0, '127.0.0.1', () => resolve(httpServer));
    });
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;

    try {
      const modelsRes = await fetch(`${base}/api/aichat/models`);
      const modelsJson = await modelsRes.json();
      expect(modelsRes.status).toBe(200);
      expect(modelsJson.ok).toBe(true);
      expect(JSON.stringify(modelsJson)).not.toMatch(/gsk_http_secret_value|nvapi-http-secret-value/);

      const chatRes = await fetch(`${base}/api/aichat/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'groq',
          model: 'openai/gpt-oss-120b',
          messages: [{ role: 'user', content: 'Hola HTTP' }],
        }),
      });
      const chatJson = await chatRes.json();
      expect(chatRes.status).toBe(200);
      expect(chatJson.reply).toBe('HTTP ok');
      expect(chatJson.providerUsed).toBe('groq');

      const streamRes = await fetch(`${base}/api/aichat/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({
          provider: 'groq',
          model: 'openai/gpt-oss-120b',
          stream: true,
          messages: [{ role: 'user', content: 'Hola stream' }],
        }),
      });
      const streamText = await streamRes.text();
      expect(streamRes.status).toBe(200);
      expect(streamRes.headers.get('content-type') || '').toContain('text/event-stream');
      expect(streamRes.headers.get('x-accel-buffering')).toBe('no');
      expect(streamText).toContain('HTTP ');
      expect(streamText).toContain('event: done');

      const broken = await fetch(`${base}/api/aichat/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({
          provider: 'groq',
          model: 'openai/gpt-oss-120b',
          stream: true,
          messages: [{ role: 'user', content: 'rompe el stream' }],
        }),
      });
      const brokenText = await broken.text();
      expect(brokenText).toContain('event: error');

      const compareRes = await fetch(`${base}/api/aichat/compare`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content: 'Arena' }],
          targets: [
            { provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' },
            { provider: 'groq', model: 'openai/gpt-oss-120b' },
          ],
        }),
      });
      const compareJson = await compareRes.json();
      expect(compareRes.status).toBe(200);
      expect(compareJson.results).toHaveLength(2);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('detects image generation intent across ES/CA/EN without false positives and normalizes prompts', () => {
    expect(detectImageGenerationIntent('CREA UNA IMAGEN DE UN PERRO')).toBe(true);
    expect(detectImageGenerationIntent('genera una foto realista de un coche deportivo')).toBe(true);
    expect(detectImageGenerationIntent('dibújame un gato astronauta')).toBe(true);
    expect(detectImageGenerationIntent("crea una imatge d'un gos a la platja")).toBe(true);
    expect(detectImageGenerationIntent('generate an image of a cyberpunk city')).toBe(true);
    expect(detectImageGenerationIntent('draw a golden retriever')).toBe(true);
    expect(detectImageGenerationIntent('/imagen un dragón rojo')).toBe(true);

    expect(detectImageGenerationIntent('explica cómo funciona la generación de imágenes')).toBe(false);
    expect(detectImageGenerationIntent('qué es una imagen PNG')).toBe(false);
    expect(detectImageGenerationIntent('describe esta imagen')).toBe(false);
    expect(detectImageGenerationIntent('escribe un prompt para Midjourney de un perro')).toBe(false);
    expect(detectImageGenerationIntent('crea una función en TypeScript')).toBe(false);

    expect(extractImagePrompt('CREA UNA IMAGEN DE UN PERRO')).toBe('UN PERRO');
    expect(extractImagePrompt('/imagen un gato espacial')).toBe('un gato espacial');
    expect(extractImagePrompt('dibújame un castillo')).toBe('un castillo');
  });

  it('decodes raw and JSON-wrapped Cloudflare image responses into valid data URLs', () => {
    const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(128, 0x42)]);
    const rawUrl = decodeCloudflareImageToDataUrl('image/jpeg', fakeJpeg);
    expect(rawUrl).toBe(`data:image/jpeg;base64,${fakeJpeg.toString('base64')}`);

    const fakePng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(128, 0x11)]);
    const jsonPayload = Buffer.from(JSON.stringify({ success: true, result: { image: fakePng.toString('base64') } }));
    const jsonUrl = decodeCloudflareImageToDataUrl('application/json', jsonPayload);
    expect(jsonUrl).toBe(`data:image/png;base64,${fakePng.toString('base64')}`);

    expect(decodeCloudflareImageToDataUrl('application/json', Buffer.from('{"result":{}}'))).toBeNull();
  });

  it('registers Cloudflare FLUX.1 Schnell for image generation without altering text Auto defaults', () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acct-test';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-token-test';

    const models = listPublicModels();
    const flux = models.find((item) => item.modelId === CLOUDFLARE_IMAGE_MODEL);
    expect(flux?.providerId).toBe('cloudflare');
    expect(flux?.imageGen).toBe(true);
    expect(flux?.capabilities).toContain('image-gen');
    expect(defaultModelForProvider('cloudflare')).toBe(CLOUDFLARE_DEFAULT_MODEL);

    const textCascade = autoCascadeTargets();
    expect(textCascade.some((target) => target.modelId === CLOUDFLARE_IMAGE_MODEL)).toBe(false);
    expect(textCascade.find((target) => target.providerId === 'cloudflare')?.modelId).toBe(CLOUDFLARE_DEFAULT_MODEL);

    const visionCascade = autoCascadeTargets({ vision: true });
    expect(visionCascade.some((target) => target.modelId === CLOUDFLARE_IMAGE_MODEL)).toBe(false);
  });

  it('routes Auto image prompts to Cloudflare FLUX.1 Schnell instead of NVIDIA text models and emits SSE image events', async () => {
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-secret-should-not-run';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-account-secret-999';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-token-secret-999';
    process.env.KILO_FREE_ENABLED = 'false';
    process.env.OVHCLOUD_ANON_ENABLED = 'false';

    const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(140, 0x33)]);
    const calledUrls: string[] = [];
    const calledBodies: Array<Record<string, unknown>> = [];

    setAiChatFetchForTests(async (input, init) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('/ai/run/@cf/black-forest-labs/flux-1-schnell')) {
        expect(init?.redirect).toBe('error');
        calledBodies.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
        return new Response(JSON.stringify({ success: true, result: { image: fakeJpeg.toString('base64') } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('nvidia.com')) {
        return jsonResponse({ choices: [{ message: { content: 'NVIDIA analizó la imagen' }, finish_reason: 'stop' }] });
      }
      return jsonResponse({ error: 'unexpected' }, 500);
    });

    const autoResult = await executeAiChat({
      provider: 'auto',
      messages: [{ role: 'user', content: 'CREA UNA IMAGEN DE UN PERRO' }],
    });
    expect(autoResult.providerUsed).toBe('cloudflare');
    expect(autoResult.modelUsed).toBe(CLOUDFLARE_IMAGE_MODEL);
    expect(autoResult.generatedImageDataUrl).toBe(`data:image/jpeg;base64,${fakeJpeg.toString('base64')}`);
    expect(calledBodies[0]).toEqual({ prompt: 'UN PERRO', steps: 4 });
    expect(calledUrls.some((url) => url.includes('nvidia.com'))).toBe(false);

    // Attached image should still go to Vision analysis, not text-to-image generation.
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const visionResult = await executeAiChat({
      provider: 'auto',
      messages: [{ role: 'user', content: 'crea una imagen similar o descríbela' }],
      imageDataUrl: tinyPng,
    });
    expect(visionResult.providerUsed).toBe('nvidia');
    expect(visionResult.generatedImageDataUrl).toBeUndefined();

    // Verify HTTP SSE endpoint streams event: image without leaking Cloudflare credentials.
    const app = express();
    app.use(express.json({ limit: '12mb' }));
    registerAiChatRoutes(app);
    const server: Server = await new Promise((resolve) => {
      const httpServer = createServer(app);
      httpServer.listen(0, '127.0.0.1', () => resolve(httpServer));
    });
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    try {
      const sseRes = await fetch(`${base}/api/aichat/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({
          provider: 'cloudflare',
          model: CLOUDFLARE_IMAGE_MODEL,
          stream: true,
          messages: [{ role: 'user', content: 'un perro en la montaña' }],
        }),
      });
      const sseText = await sseRes.text();
      expect(sseRes.status).toBe(200);
      expect(sseText).toContain('event: meta');
      expect(sseText).toContain(CLOUDFLARE_IMAGE_MODEL);
      expect(sseText).toContain('event: image');
      expect(sseText).toContain('data:image/jpeg;base64,');
      expect(sseText).toContain('event: done');
      expect(sseText).not.toContain('cf-account-secret-999');
      expect(sseText).not.toContain('cf-token-secret-999');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('sanitizes MD/JSON/SRT/ZIP attachments, blocks zip-slip paths, compacts SRT, and extracts downloadable artifacts', async () => {
    expect(sanitizeZipEntryPath('../../etc/passwd')).toBeNull();
    expect(sanitizeZipEntryPath('/abs/secret.txt')).toBeNull();
    expect(sanitizeZipEntryPath('pack/README.md')).toBe('pack/README.md');

    const srtRaw = `1\n00:00:01,000 --> 00:00:03,000\nHola mundo\n\n2\n00:00:04,000 --> 00:00:06,500\nSegunda línea larga de prueba`;
    const compacted = compactSubtitleText(srtRaw, 50);
    expect(compacted.text).toContain('[00:00:01]');
    expect(compacted.text).toContain('Hola mundo');
    expect(compacted.text).not.toContain('-->');

    const zip = new JSZip();
    zip.file('README.md', '# Proyecto RiffanTV\nGuía completa');
    zip.file('manifest.json', JSON.stringify({ version: 4, scenes: 12 }));
    zip.file('subtitles.srt', srtRaw);
    zip.file('binary.mp4', new Uint8Array([0, 1, 2, 3, 4]));
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });

    const extracted = await extractAttachmentsFromZipBuffer(zipBytes, 'project.zip');
    expect(extracted.attachments.map((item) => item.name)).toEqual(['README.md', 'manifest.json', 'subtitles.srt']);
    expect(extracted.skippedCount).toBeGreaterThanOrEqual(1);

    const sanitized = sanitizeAiChatAttachments([
      ...extracted.attachments,
      { name: '../../evil/path.txt', content: 'contenido limpio' },
    ]);
    expect(sanitized.some((item) => item.name.includes('..'))).toBe(false);
    const context = formatAttachmentsForContext(sanitized);
    expect(context).toContain('README.md');
    expect(context).toContain('manifest.json');
    expect(context).toContain('subtitles.srt');

    const markdown = [
      'Aquí tienes los entregables:',
      '```json:script_v4.json',
      '{"title":"Demo","scenes":3}',
      '```',
      '```markdown:README.md',
      '# Resumen',
      '```',
    ].join('\n');
    const artifacts = extractDownloadableArtifacts(markdown);
    expect(artifacts.map((a) => a.filename)).toEqual(['script_v4.json', 'README.md']);
  });

  it('runs live web search via Groq browser_search and emits SSE sources without leaking secrets', async () => {
    process.env.GROQ_API_KEY = 'gsk-super-secret-web-key';
    process.env.KILO_FREE_ENABLED = 'false';
    process.env.OVHCLOUD_ANON_ENABLED = 'false';

    setAiChatWebSearchFetchForTests(async (input, init) => {
      const url = String(input);
      expect(url).toContain('api.groq.com');
      expect(init?.redirect).toBe('error');
      const body = JSON.parse(String(init?.body || '{}')) as { tools?: Array<{ type: string }> };
      expect(body.tools).toEqual([{ type: 'browser_search' }]);
      return jsonResponse({
        choices: [
          {
            message: {
              content: 'Resumen actualizado con fuente https://example.com/news',
              executed_tools: [
                {
                  search_results: {
                    results: [
                      { title: 'Noticia verificada', url: 'https://example.com/news', content: 'Dato real 2026' },
                    ],
                  },
                },
              ],
            },
          },
        ],
      });
    });

    const search = await runAiChatWebSearch('noticias cine 2026');
    expect(search.provider).toBe('groq-browser');
    expect(search.sources).toHaveLength(1);
    expect(search.sources[0]?.url).toBe('https://example.com/news');

    setAiChatFetchForTests(async (_input, init) => {
      const body = JSON.parse(String(init?.body || '{}')) as { messages?: Array<{ role: string; content: string }> };
      expect(body.messages?.[0]?.content).toContain('INVESTIGACIÓN WEB EN TIEMPO REAL');
      expect(body.messages?.[0]?.content).toContain('https://example.com/news');
      return sseResponse([sseDelta('Según las fuentes recientes...'), 'data: [DONE]\n\n']);
    });

    const app = express();
    app.use(express.json({ limit: '12mb' }));
    registerAiChatRoutes(app);
    const server: Server = await new Promise((resolve) => {
      const httpServer = createServer(app);
      httpServer.listen(0, '127.0.0.1', () => resolve(httpServer));
    });
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      const sseRes = await fetch(`http://127.0.0.1:${port}/api/aichat/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({
          provider: 'groq',
          stream: true,
          webSearch: true,
          messages: [{ role: 'user', content: 'noticias cine 2026' }],
        }),
      });
      const sseText = await sseRes.text();
      expect(sseRes.status).toBe(200);
      expect(sseText).toContain('event: sources');
      expect(sseText).toContain('https://example.com/news');
      expect(sseText).not.toContain('gsk-super-secret-web-key');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('normalizes Kaggle tpu_inactive 503 errors in Compare Mode and exposes live Cloudflare image models', async () => {
    process.env.KAGGLE_TPU_BASE_URL = 'http://kaggle-tpu-bridge:8080/v1';
    process.env.GROQ_API_KEY = 'gsk-compare-key';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-acc';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-tok';

    const publicModels = listPublicModels();
    expect(publicModels.some((m) => m.modelId === '@cf/black-forest-labs/flux-2-klein-4b' && m.imageGen)).toBe(true);
    expect(publicModels.some((m) => m.modelId === '@cf/leonardo/lucid-origin' && m.imageGen)).toBe(true);
    expect(publicModels.some((m) => m.providerId === 'groq' && m.capabilities.includes('web-search'))).toBe(true);

    setAiChatFetchForTests(async (input) => {
      const url = String(input);
      if (url.includes('kaggle-tpu-bridge')) {
        return jsonResponse({ error: { message: 'Kaggle TPU session is not active', type: 'tpu_inactive' } }, 503);
      }
      return jsonResponse({ choices: [{ message: { content: 'Respuesta rápida de Groq' }, finish_reason: 'stop' }] });
    });

    const compare = await executeAiChatCompare({
      messages: [{ role: 'user', content: 'Hola arena' }],
      targets: [
        { provider: 'groq', model: 'openai/gpt-oss-120b' },
        { provider: 'kaggle', model: 'qwen3.8-27b' },
      ],
    });
    expect(compare.results).toHaveLength(2);
    expect(compare.results[0]?.ok).toBe(true);
    expect(compare.results[1]?.ok).toBe(false);
    expect(compare.results[1]?.error).toContain('La TPU de Kaggle está apagada');
    expect(compare.results[1]?.error).not.toContain('tpu_inactive');
  });
});
