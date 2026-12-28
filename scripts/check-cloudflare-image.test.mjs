import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { checkCloudflareImage } from './check-cloudflare-image.mjs';

const env = { CLOUDFLARE_ACCOUNT_ID: 'test', CLOUDFLARE_API_TOKEN: 'dummy' };
const confirmed = { ...env, CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED: '1' };
const catalog = () => Response.json({ result: [{ name: '@cf/black-forest-labs/flux-1-schnell' }] });

test('defaults to metadata only, refuses generation when free plan is unknown', async () => {
  const request = async (url, opts) => {
    assert.equal(opts.method, 'GET');
    assert.equal(opts.redirect, 'error');
    return catalog();
  };
  assert.equal((await checkCloudflareImage({ env, request })).found, true);
  await assert.rejects(checkCloudflareImage({ env, request, generate: true }), /free_plan_not_confirmed/);
});
test('does not retry or disclose upstream messages after quota rejection', async () => {
  let calls = 0;
  const request = async () => ++calls === 1 ? catalog() : new Response('sensitive', { status: 429 });
  assert.deepEqual(await checkCloudflareImage({ env: confirmed, request, generate:true }), {phase:'generate',status:429});
  assert.equal(calls, 2);
});
test('validates base64 image dimensions using an offline synthetic fixture', async () => {
  const fixture = execFileSync('ffmpeg', ['-loglevel','error','-f','lavfi','-i','testsrc=size=144x128','-frames:v','1','-threads','1','-f','image2pipe','-c:v','png','pipe:1']);
  const request = async (url,opts) => {
    if (opts.method === 'GET') return catalog();
    assert.equal(url, 'https://api.cloudflare.com/client/v4/accounts/test/ai/run/@cf/black-forest-labs/flux-1-schnell');
    assert.equal(opts.redirect, 'error');
    return Response.json({ result: { image:fixture.toString('base64') } });
  };
  const info = await checkCloudflareImage({env:confirmed, request, generate:true});
  assert.equal(info.width,144);
  assert.equal(info.height,128);
  assert.equal(info.codec_name,'png');
});
