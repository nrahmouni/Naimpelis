import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import { createServer, type Server } from 'node:http';
import { parseAppRoute, buildCanonicalRoute } from '../src/shared/dedicatedRoutes.ts';
import {
  autoCascadeTargets,
  isProviderConfigured,
  listPublicModels,
} from '../server/services/aichat/aichatCatalog.ts';
import {
  executeAiChat,
  executeAiChatCompare,
  listAiChatModelsPayload,
  resetAiChatHealthCacheForTests,
  setAiChatFetchForTests,
} from '../server/services/aichat/aichatRuntime.ts';
import { setAiChatCatalogSearchForTests } from '../server/services/aichat/aichatCatalogContext.ts';
import { collectConfiguredSecrets } from '../server/services/aichat/aichatSecrets.ts';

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
  'GROQ_API_KEY',
  'GROQ_AI_MODEL',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_AI_MODEL',
  'AMD_TOKENLAB_API_KEY',
  'CINESTUDIO_TOKENLAB_API_KEY',
  'REQUESTY_API_KEY',
  'OPENROUTER_API_KEY',
  'ZAI_API_KEY',
  'KILO_API_KEY',
  'KILO_FREE_ENABLED',
  'VAAYA_API_KEY',
  'OVHCLOUD_ANON_ENABLED',
  'SAMBANOVA_API_KEY',
];

const savedEnv: Record<string, string | undefined> = {};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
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

  it('discovers every configured free provider and never lists SambaNova or secrets', async () => {
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-secret-nvidia-key';
    process.env.GROQ_API_KEY = 'gsk_secret_groq_key';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'cf-account';
    process.env.CLOUDFLARE_API_TOKEN = 'cf-secret-token';
    process.env.AMD_TOKENLAB_API_KEY = 'amd-secret-token';
    process.env.KAGGLE_TPU_BASE_URL = 'http://kaggle-tpu-bridge:8080/v1';
    process.env.SAMBANOVA_API_KEY = 'samba-secret-should-never-appear';

    expect(isProviderConfigured('nvidia')).toBe(true);
    expect(isProviderConfigured('groq')).toBe(true);
    const models = listPublicModels();
    const ids = models.map((model) => model.providerId);
    expect(ids).toContain('nvidia');
    expect(ids).toContain('groq');
    expect(ids).toContain('cloudflare');
    expect(ids).toContain('amd');
    expect(ids).toContain('kaggle');
    expect(models.some((model) => model.providerId === 'kilo' && model.configured === false)).toBe(true);
    expect(models.some((model) => model.modelId.includes('nemotron-3.5-super-vl'))).toBe(true);
    expect(models.some((model) => model.modelId.includes('550b'))).toBe(true);
    expect(JSON.stringify(models)).not.toMatch(/nvapi-secret|gsk_secret|cf-secret|amd-secret|samba-secret/);
    expect(models.every((model) => !('apiKey' in model) && !('baseUrl' in model))).toBe(true);

    setAiChatFetchForTests(async () => jsonResponse({ data: [] }));
    const payload = await listAiChatModelsPayload();
    const serialized = JSON.stringify(payload);
    for (const secret of collectConfiguredSecrets()) {
      expect(serialized.includes(secret)).toBe(false);
    }
    expect(serialized.toLowerCase()).not.toContain('sambanova');
    expect(payload.auto.cascade).toEqual(['kaggle', 'nvidia', 'groq', 'cloudflare', 'amd']);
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
        choices: [{ message: { content: 'Hola desde Groq' } }],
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

  it('falls through the Auto cascade when the first free provider fails', async () => {
    process.env.KAGGLE_TPU_BASE_URL = 'http://kaggle-tpu-bridge:8080/v1';
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-auto-nvidia';
    process.env.GROQ_API_KEY = 'gsk_auto_groq';
    const order: string[] = [];
    setAiChatFetchForTests(async (input) => {
      const url = String(input);
      if (url.includes('/health') || url.endsWith('/models')) {
        return jsonResponse({ status: 'stopped' }, url.includes('kaggle') ? 503 : 200);
      }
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
          choices: [{ message: { content: 'Auto usó Groq' } }],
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
    expect(result.fallbackChain.map((step) => step.providerId)).toEqual(['kaggle', 'nvidia', 'groq']);
    expect(result.fallbackChain[0].ok).toBe(false);
    expect(result.fallbackChain[2].ok).toBe(true);
    expect(order).toEqual(['kaggle', 'nvidia', 'groq']);
  });

  it('compares 2-3 free models in parallel without leaking keys', async () => {
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-compare-secret';
    process.env.GROQ_API_KEY = 'gsk_compare_secret';
    setAiChatFetchForTests(async (input, init) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body || '{}')) as { model?: string };
      const reply = url.includes('groq.com') ? `Groq:${body.model}` : `NVIDIA:${body.model}`;
      return jsonResponse({ choices: [{ message: { content: reply } }] });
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

  it('serves HTTP models/chat/compare and keeps secrets off the wire', async () => {
    process.env.GROQ_API_KEY = 'gsk_http_secret_value';
    process.env.NVIDIA_NIM_API_KEY = 'nvapi-http-secret-value';
    setAiChatFetchForTests(async (input) => {
      const url = String(input);
      if (url.endsWith('/models') || url.includes('/health')) return jsonResponse({ data: [] });
      return jsonResponse({ choices: [{ message: { content: 'HTTP ok' } }] });
    });

    const app = express();
    app.use(express.json({ limit: '2mb' }));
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
});
