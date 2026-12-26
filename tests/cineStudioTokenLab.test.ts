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

it('uses a bounded model fallback on a temporary upstream failure', async () => {
  vi.stubEnv('CINESTUDIO_TOKENLAB_API_KEY', 'test-key');
  vi.stubEnv('CINESTUDIO_TOKENLAB_MODEL', '');
  const script = JSON.stringify(buildCineStudioV3MinimalExample({ title: 'Prueba', lang: 'ES' }));
  const upstream = vi.fn()
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: script } }] }));
  vi.stubGlobal('fetch', upstream);
  expect(await generateTokenLabStudioScript('Genera un guion', new AbortController().signal)).toBe(script);
  expect(upstream.mock.calls.map(([, options]) => JSON.parse(options.body))).toEqual([
    expect.objectContaining({ model: 'Qwen3.8-27B', max_tokens: 3200 }),
    expect.objectContaining({ model: 'Gemma-4-31B-IT', max_tokens: 3200 }),
  ]);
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
