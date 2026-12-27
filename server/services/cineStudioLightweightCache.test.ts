import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lightweight-cache-'));
const log = path.join(dir, 'ffprobe.log');
const fakeProbe = path.join(dir, 'ffprobe');
const movie = path.join(dir, 'movie.mp4');
const otherMovie = path.join(dir, 'other.mp4');

function makeMovie(file: string, size: string, duration: number) {
  execFileSync('/usr/bin/ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=24:duration=${duration}`,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file,
  ], { timeout: 20_000 });
}
makeMovie(movie, '320x180', 3);
makeMovie(otherMovie, '160x90', 4);

fs.writeFileSync(fakeProbe, `#!/usr/bin/env node
const fs = require('fs');
const { spawnSync } = require('child_process');
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
const result = spawnSync('/usr/bin/ffprobe', args, { encoding: 'utf8' });
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
process.exit(result.status ?? 1);
`);
fs.chmodSync(fakeProbe, 0o755);

let extractionCalls = 0;
let mediaCalls = 0;
let failMedia = false;
let origin = '';
const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  if (url.pathname === '/api/extract/stream') {
    extractionCalls++;
    const title = url.searchParams.get('title') || '';
    const second = title.includes('Second');
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({
      success: true,
      streamUrl: `${origin}/api/media/${second ? 'second' : 'first'}.mp4`,
      resolvedLang: 'ES',
    }));
    return;
  }
  if (url.pathname.startsWith('/api/media/')) {
    mediaCalls++;
    if (failMedia) {
      res.statusCode = 503;
      res.end();
      return;
    }
    const data = fs.readFileSync(url.pathname.includes('second') ? otherMovie : movie);
    res.setHeader('content-type', 'video/mp4');
    res.setHeader('accept-ranges', 'bytes');
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    if (range) {
      const start = Number(range[1]);
      const end = range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
      if (start >= data.length) {
        res.statusCode = 416;
        res.end();
        return;
      }
      res.statusCode = 206;
      res.setHeader('content-range', `bytes ${start}-${end}/${data.length}`);
      res.setHeader('content-length', end - start + 1);
      res.end(req.method === 'HEAD' ? undefined : data.subarray(start, end + 1));
      return;
    }
    res.setHeader('content-length', data.length);
    res.end(req.method === 'HEAD' ? undefined : data);
    return;
  }
  res.statusCode = 404;
  res.end();
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
assert.ok(address && typeof address !== 'string');
origin = `http://127.0.0.1:${address.port}`;

const env: Record<string, string> = {
  FFPROBE_PATH: fakeProbe,
  FFMPEG_PATH: '/usr/bin/ffmpeg',
  CINE_LOCAL_MEDIA_ALLOWED_DIRS: dir,
  CINESTUDIO_INTERNAL_WEB_ORIGIN: origin,
  DATA_DIR: path.join(dir, 'data'),
  NODE_ENV: 'test',
};
const previousEnv = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
Object.assign(process.env, env);

const originalFetch = globalThis.fetch;
globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith(origin)) throw new Error('External network disabled in test');
  return originalFetch(input, init);
}) as typeof fetch;

const { probeLightweightMovieMetadata } = await import('./cineStudioLightweightService.ts');
const { probeLightweightMovieMetaFromCatalogInput } = await import('./cineStudioProjectService.ts');

function probes(source: string): number {
  if (!fs.existsSync(log)) return 0;
  return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean)
    .map((line) => JSON.parse(line) as string[])
    .filter((args) => args[args.length - 1] === source && args.includes('format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate'))
    .length;
}

test.after(async () => {
  mock.restoreAll();
  globalThis.fetch = originalFetch;
  for (const [k, v] of Object.entries(previousEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('lightweight metadata reuses local probes and invalidates changed files', async () => {
  const first = await probeLightweightMovieMetadata({ title: 'First title', sourcePathOrUrl: movie });
  assert.equal(first.width, 320);
  assert.equal(probes(movie), 1);

  const second = await probeLightweightMovieMetadata({ title: 'Another title', year: '2025', sourcePathOrUrl: movie });
  assert.equal(probes(movie), 1);
  assert.equal(second.title, 'Another title');
  assert.equal(second.year, '2025');
  assert.equal(second.width, 320);

  fs.copyFileSync(otherMovie, movie);
  const changed = await probeLightweightMovieMetadata({ title: 'Changed', sourcePathOrUrl: movie });
  assert.equal(probes(movie), 2);
  assert.equal(changed.width, 160);
  makeMovie(movie, '320x180', 3);
});

test('concurrent remote probes share one ffprobe and separate request headers', async () => {
  const src = `${origin}/api/media/concurrent.mp4`;
  const results = await Promise.all([
    probeLightweightMovieMetadata({ title: 'A', sourcePathOrUrl: src }),
    probeLightweightMovieMetadata({ title: 'B', sourcePathOrUrl: src }),
    probeLightweightMovieMetadata({ title: 'C', sourcePathOrUrl: src }),
  ]);
  assert.deepEqual(results.map((r) => r.title), ['A', 'B', 'C']);
  assert.ok(results.every((r) => r.width === 320));
  assert.equal(probes(src), 1);

  await probeLightweightMovieMetadata({
    title: 'D', sourcePathOrUrl: src, headersArgs: ['-headers', 'X-Test: different\r\n'],
  });
  assert.equal(probes(src), 2);

  const blocked = await probeLightweightMovieMetadata({ title: 'Blocked', sourcePathOrUrl: 'http://10.0.0.1/movie.mp4' });
  assert.equal(blocked.sourceKind, 'metadata_only');
});

test('failed probes are retried and successful probes expire', async () => {
  const src = `${origin}/api/media/retry.mp4`;
  failMedia = true;
  const failed = await probeLightweightMovieMetadata({ title: 'Retry', sourcePathOrUrl: src });
  assert.equal(failed.probedFromVideo, false);
  failMedia = false;

  const ok = await probeLightweightMovieMetadata({ title: 'Retry', sourcePathOrUrl: src });
  assert.equal(ok.width, 320);
  assert.equal(probes(src), 2);

  await probeLightweightMovieMetadata({ title: 'Retry', sourcePathOrUrl: src });
  assert.equal(probes(src), 2);

  const now = Date.now();
  const clock = mock.method(Date, 'now', () => now + 5 * 60_000 + 1);
  try {
    const expired = await probeLightweightMovieMetadata({ title: 'Retry', sourcePathOrUrl: src });
    assert.equal(expired.width, 320);
    assert.equal(probes(src), 3);
  } finally {
    clock.mock.restore();
  }
});

test('repeated catalog probes reuse resolved sources and separate different movies', async () => {
  const input = { title: 'Catalog Cache Movie', year: '2024', preferLang: 'ES' as const };
  const first = await probeLightweightMovieMetaFromCatalogInput(input);
  assert.equal(first.width, 320, JSON.stringify(first));
  assert.ok(extractionCalls > 0);
  const firstExtractions = extractionCalls;
  const firstMedia = mediaCalls;

  const second = await probeLightweightMovieMetaFromCatalogInput(input);
  assert.equal(second.activeSource?.streamUrl, first.activeSource?.streamUrl);
  assert.equal(second.width, 320);
  assert.equal(extractionCalls, firstExtractions);
  assert.equal(mediaCalls, firstMedia);

  const different = await probeLightweightMovieMetaFromCatalogInput({ ...input, title: 'Second Catalog Movie' });
  assert.equal(different.width, 160, JSON.stringify(different));
  assert.ok(extractionCalls > firstExtractions);
});
