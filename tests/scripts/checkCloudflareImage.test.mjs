import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { checkCloudflareImage } from '../../scripts/check-cloudflare-image.mjs';

const env = { CLOUDFLARE_ACCOUNT_ID: 'test', CLOUDFLARE_API_TOKEN: 'dummy' };
const confirmed = { ...env, CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED: '1' };
const catalog = () =>
  Response.json({ result: [{ name: '@cf/black-forest-labs/flux-1-schnell' }] });

describe('check-cloudflare-image script', () => {
  it('defaults to metadata only, refuses generation when free plan is unknown', async () => {
    const request = async (url, opts) => {
      void url;
      expect(opts.method).toBe('GET');
      expect(opts.redirect).toBe('error');
      return catalog();
    };
    expect((await checkCloudflareImage({ env, request })).found).toBe(true);
    await expect(
      checkCloudflareImage({ env, request, generate: true }),
    ).rejects.toThrow(/free_plan_not_confirmed/);
  });

  it('does not retry or disclose upstream messages after quota rejection', async () => {
    let calls = 0;
    const request = async () => (++calls === 1 ? catalog() : new Response('sensitive', { status: 429 }));
    expect(
      await checkCloudflareImage({ env: confirmed, request, generate: true }),
    ).toEqual({ phase: 'generate', status: 429 });
    expect(calls).toBe(2);
  });

  it('validates base64 image dimensions using an offline synthetic fixture', async () => {
    const fixture = execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=144x128',
      '-frames:v',
      '1',
      '-threads',
      '1',
      '-f',
      'image2pipe',
      '-c:v',
      'png',
      'pipe:1',
    ]);
    const request = async (url, opts) => {
      if (opts.method === 'GET') return catalog();
      expect(url).toBe(
        'https://api.cloudflare.com/client/v4/accounts/test/ai/run/@cf/black-forest-labs/flux-1-schnell',
      );
      expect(opts.redirect).toBe('error');
      return Response.json({ result: { image: fixture.toString('base64') } });
    };
    const info = await checkCloudflareImage({ env: confirmed, request, generate: true });
    expect(info.width).toBe(144);
    expect(info.height).toBe(128);
    expect(info.codec_name).toBe('png');
  });
});