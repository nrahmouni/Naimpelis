import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  assertFreeFallbackModel,
  cineStudioFreeCascadeChat,
  listFreeCascadeAttempts,
} from '../server/services/cineStudioFallbackAi';
import { listDiscoveryAiAttempts } from '../server/services/riffanDiscoveryAi';
import { listPublicModels, resolveRuntimeTarget } from '../server/services/aichat/aichatCatalog';
import { publicErrorMessage } from '../server/services/aichat/aichatSecrets';

const freeBase = 'https://www.freeai.com/api/v1';
const factoryBase = 'https://developer.amd.com.cn/radeon/api/v1';
beforeEach(() => {
  vi.stubEnv('FREEAI_API_KEY', 'freeai-for-test');
  vi.stubEnv('FREEAI_BASE_URL', 'https://example.org/blocked');
  vi.stubEnv('AMD_TOKEN_FACTORY_API_KEY', 'factory-for-test');
  vi.stubEnv('AMD_TOKEN_FACTORY_FREE_ONLY', '');
  vi.stubEnv('AMD_TOKEN_FACTORY_BASE_URL', 'https://example.org/blocked');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('allows only documented free routes, independent of custom endpoint overrides', () => {
  vi.stubEnv('FREEAI_CHAT_MODEL', 'other/paid');
  vi.stubEnv('FREEAI_MODELS', 'other/paid,unverified:free');
  const models = listPublicModels().filter((m) => m.providerId === 'freeai');
  expect(models.map((m) => m.modelId)).toEqual(['auto/chat:free', 'auto/coding:free', 'auto/reasoning:free']);
  expect(JSON.stringify(models)).not.toContain('freeai-for-test');
  expect(resolveRuntimeTarget('freeai', 'other/paid')).toBeNull();
  expect(resolveRuntimeTarget('freeai')?.baseUrl).toBe(freeBase);
  expect(listDiscoveryAiAttempts().find((a) => a.provider === 'freeai')?.baseUrl).toBe(freeBase);
  expect(() => assertFreeFallbackModel(freeBase, 'unverified:free')).toThrow();
  expect(() => assertFreeFallbackModel(factoryBase, 'paid')).toThrow();
  expect(publicErrorMessage(new Error('freeai-for-test factory-for-test'))).not.toContain('for-test');
});

it('keeps Factory off until its own key and free-only confirmation are present', () => {
  expect(resolveRuntimeTarget('amd-factory')).toBeNull();
  expect(listFreeCascadeAttempts().some((a) => a.provider === 'amd-factory')).toBe(false);
  vi.stubEnv('AMD_TOKEN_FACTORY_FREE_ONLY', '1');
  vi.stubEnv('AMD_TOKEN_FACTORY_MODEL', 'Qwen4-35B-A3B');
  expect(resolveRuntimeTarget('amd-factory')?.baseUrl).toBe(factoryBase);
  expect(listDiscoveryAiAttempts().find((a) => a.provider === 'amd-factory')?.model).toBe('Qwen4-35B-A3B');
  expect(listFreeCascadeAttempts().filter((a) => a.provider === 'amd-factory')).toHaveLength(1);
  vi.stubEnv('AMD_TOKEN_FACTORY_API_KEY', '');
  expect(resolveRuntimeTarget('amd-factory')).toBeNull();
});

it.each([
  ['freeai', freeBase, 'freeai-for-test'],
  ['amd-factory', factoryBase, 'factory-for-test'],
])(
  'sends only the scoped key, never follows redirects and respects token budgets for %s',
  async (preferred, base, key) => {
    vi.stubEnv('AMD_TOKEN_FACTORY_FREE_ONLY', '1');
    const request = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }),
    );
    vi.stubGlobal('fetch', request);
    const result = await cineStudioFreeCascadeChat({
      messages: [{ role: 'user', content: 'ping' }],
      timeoutMs: 2000,
      maxTokens: 64,
      routing: { preferred, blocked: new Map() },
    });
    const [url, init] = request.mock.calls[0];
    expect(result.provider).toBe(preferred);
    expect(url).toBe(base + '/chat/completions');
    expect(init.redirect).toBe('error');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer ' + key });
    expect(JSON.parse(String(init.body)).max_tokens).toBe(64);
  },
);
