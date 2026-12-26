import { afterEach, expect, it, vi } from 'vitest';
import { buildCineStudioV3MinimalExample } from '../shared/cineStudioV3';
import { generateTokenLabStudioScript } from '../server/services/cineStudioTokenLab';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('loads a usable V3 script via the server-side model adapter', async () => {
  const script = JSON.stringify(buildCineStudioV3MinimalExample({ title: 'Prueba', lang: 'ES' }));
  const upstream = vi.fn(async () => Response.json({
    choices: [{ finish_reason: 'stop', message: { content: script } }],
  }));
  vi.stubGlobal('fetch', upstream);
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'test-key');
  vi.stubEnv('CINESTUDIO_TOKENLAB_MODEL', '');
  expect(await generateTokenLabStudioScript('Genera un guion', new AbortController().signal)).toBe(script);
  expect(upstream).toHaveBeenCalledWith(
    'https://api.tokenlab.amd.com/v1/chat/completions',
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer test-key' }) })
  );
});

it('rejects truncated output before it reaches the editor', async () => {
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'test-key');
  vi.stubGlobal('fetch', async () => Response.json({
    choices: [{ finish_reason: 'length', message: { content: '{' } }],
  }));
  await expect(generateTokenLabStudioScript('Genera un guion', new AbortController().signal))
    .rejects.toThrow('guion incompleto');
});
