import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import type { Input } from './types.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v4-source-audio-'));
const movie = path.join(dir, 'movie.mp4');
const log = path.join(dir, 'calls.jsonl');
execFileSync('/usr/bin/ffmpeg', [
  '-y', '-v', 'error',
  '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=5:duration=32',
  '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=32',
  '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-ac', '2', '-shortest', '-movflags', '+faststart', movie,
], { timeout: 30000 });

for (const tool of ['ffmpeg', 'ffprobe']) {
  const wrapper = path.join(dir, tool);
  fs.writeFileSync(wrapper, [
    '#!/usr/bin/env node',
    "const fs = require('fs');",
    "const { spawnSync } = require('child_process');",
    'const args = process.argv.slice(2);',
    'fs.appendFileSync(' + JSON.stringify(log) + ', JSON.stringify({tool:' + JSON.stringify(tool) + ',args}) + "\\n");',
    'const r = spawnSync(' + JSON.stringify('/usr/bin/' + tool) + ', args, {stdio:"inherit"});',
    'process.exit(r.status ?? 1);',
  ].join('\n'));
  fs.chmodSync(wrapper, 0o755);
}

type Call = { tool: string; args: string[] };
function calls(): Call[] {
  if (!fs.existsSync(log)) return [];
  return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as Call);
}

let origin = '';
let scenario: 'good' | 'bad' | 'empty' | 'wrong-language' | 'priority' | 'mirrors' | 'abort' | 'slow-mirrors' = 'good';
let requests: URLSearchParams[] = [];
let mediaRequests: string[] = [];
let uploads: Buffer[] = [];
let controller = new AbortController();
const SLOW_MIRROR_DELAY_MS = 900;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  if (url.pathname === '/api/extract/stream') {
    requests.push(url.searchParams);
    if (scenario === 'abort') {
      controller.abort();
      res.end('{}');
      return;
    }
    const forced = url.searchParams.get('force') === '1';
    res.setHeader('content-type', 'application/json');
    if (!forced && scenario === 'empty') {
      res.end(JSON.stringify({ success: false }));
      return;
    }
    if (scenario === 'mirrors') {
      const selected=url.searchParams.get('url');
      if(selected){
        const id=selected.split('/').pop();
        res.end(JSON.stringify({success:true,streamUrl:origin+'/api/media/'+id+'.mp4',resolvedLang:'ES'}));
      }else{
        const ids=['gnula-1','gnula-2','gnula-3','gnula-4','seriesmetro-1','movidy-1','bingetrix-1','bingetrix-mx'];
        res.end(JSON.stringify({success:true,tracks:[{id:'bingetrix-lat',sourceUrl:origin+'/track/bingetrix-1',lang:'LAT'}, ...ids.map(id=>({id,sourceUrl:origin+'/track/'+id,lang:id.endsWith('mx')?'LAT':'ES'}))]}));
      }
      return;
    }
    if (scenario === 'slow-mirrors') {
      if (!forced) {
        res.end(JSON.stringify({ success: true, tracks: [
          { id: 'gnula-1', lang: 'ES', streamUrl: origin + '/api/media/slow-bad-1.mp4' },
        ]}));
        return;
      }
      res.end(JSON.stringify({ success: true, tracks: [
        { id: 'bingetrix-1', lang: 'ES', streamUrl: origin + '/api/media/slow-bad-1.mp4', resolvedStreamUrl: origin + '/api/media/slow-bad-1.mp4' },
        { id: 'bingetrix-2', lang: 'ES', streamUrl: origin + '/api/media/slow-bad-2.mp4', resolvedStreamUrl: origin + '/api/media/slow-bad-2.mp4' },
        { id: 'movidy-1', lang: 'ES', streamUrl: origin + '/api/media/good.mp4', resolvedStreamUrl: origin + '/api/media/good.mp4' },
      ]}));
      return;
    }
    if (scenario === 'priority') {
      res.end(JSON.stringify({success:true, tracks: [
        { id:'gnula-1',lang:'ES',streamUrl:origin+'/api/media/gnula.mp4' },
        ...(forced ? [
          { id:'bingetrix-1',lang:'EN',streamUrl:origin+'/api/media/english.mp4' },
          { id:'movidy-1',lang:'ES',streamUrl:origin+'/api/media/movidy.mp4' },
          { id:'seriesmetro-1',lang:'ES',streamUrl:origin+'/api/media/seriesmetro.mp4' },
        ] : []),
      ]}));
      return;
    }
    const bad = !forced && scenario === 'bad';
    res.end(JSON.stringify({
      success: true,
      providerName: 'BingeTrix',
      streamUrl: origin + (bad ? '/api/media/bad.mp4' : '/api/media/good.mp4'),
      resolvedLang: !forced && scenario === 'wrong-language' ? 'EN' : 'ES',
    }));
    return;
  }
  if (url.pathname.startsWith('/api/media/')) {
    mediaRequests.push(url.pathname);
    if (url.pathname.includes('slow-bad')) {
      await new Promise((resolve) => setTimeout(resolve, SLOW_MIRROR_DELAY_MS));
      res.statusCode = 404;
      res.end();
      return;
    }
    if (url.pathname.includes('bad')) {
      res.statusCode = 404;
      res.end();
      return;
    }
    const data = fs.readFileSync(movie);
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
      res.setHeader('content-range', 'bytes ' + start + '-' + end + '/' + data.length);
      res.setHeader('content-length', end - start + 1);
      res.end(data.subarray(start, end + 1));
      return;
    }
    res.setHeader('content-length', data.length);
    res.end(data);
    return;
  }
  if (url.pathname === '/inference') {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks);
    const request = new Request(origin + '/inference', {
      method: 'POST',
      headers: { 'content-type': String(req.headers['content-type']) },
      body: new Uint8Array(body),
    });
    const form = await request.formData();
    const file = form.get('file') as Blob;
    uploads.push(Buffer.from(await file.arrayBuffer()));
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({
      text: 'Hola amigos, comenzamos la película.',
      language: 'es',
      segments: [{
        start: 0.2, end: 2, text: 'Hola amigos, comenzamos la película.',
        words: [
          { word: 'Hola', start: 0.2, end: 0.6 },
          { word: 'amigos', start: 0.6, end: 1 },
          { word: 'comenzamos', start: 1, end: 1.4 },
          { word: 'la', start: 1.4, end: 1.6 },
          { word: 'película', start: 1.6, end: 2 },
        ],
      }],
    }));
    return;
  }
  res.statusCode = 404;
  res.end();
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
assert.ok(address && typeof address !== 'string');
origin = 'http://127.0.0.1:' + address.port;

const env: Record<string, string> = {
  FFMPEG_PATH: path.join(dir, 'ffmpeg'),
  FFPROBE_PATH: path.join(dir, 'ffprobe'),
  CINESTUDIO_INTERNAL_WEB_ORIGIN: origin,
  DATA_DIR: path.join(dir, 'data'),
  NODE_ENV: 'test',
  WHISPER_ENABLED: 'true',
  WHISPER_PROVIDER: 'http',
  WHISPER_BASE_URL: origin,
  WHISPER_ENDPOINT: '/inference',
  WHISPER_RESPONSE_FORMAT: 'verbose_json',
};
const previousEnv = Object.fromEntries(
  [...Object.keys(env), 'CINESTUDIO_V4_PYTHON'].map((k) => [k, process.env[k]]),
);
Object.assign(process.env, env);
delete process.env.CINESTUDIO_V4_PYTHON;
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith(origin)) throw new Error('External network disabled in test');
  return originalFetch(input, init);
}) as typeof fetch;

const { prepareSource, clearSourceProbeCache, SOURCE_PROBE_RW_TIMEOUT_US } = await import('./source.ts');
const { analyze } = await import('./memory.ts');
const { transcribeNarrationAudioWithWhisper } = await import('../cineStudioWhisperService.ts');

const input: Input = {
  title: 'Test Movie',
  mediaType: 'movie',
  preferLang: 'es',
  voiceId: 'es',
  partCount: 1,
  partDurationSec: 55,
  clipCount: 0,
  clipDurationSec: 35,
};

function reset(next: typeof scenario = 'good') {
  scenario = next;
  requests = [];
  mediaRequests = [];
  controller = new AbortController();
  clearSourceProbeCache();
  fs.writeFileSync(log, '');
  return fs.mkdtempSync(path.join(dir, 'work-'));
}

test.after(async () => {
  globalThis.fetch = originalFetch;
  for (const [k, v] of Object.entries(previousEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('V4 uses cache-friendly source resolution and bounds only the remote probe', async () => {
  const work = reset('good');
  const source = await prepareSource({ ...input, title: 'Good Movie' }, work, controller.signal);
  assert.ok(fs.statSync(source.path).size > 0);
  assert.ok(requests.length > 0);
  assert.ok(requests.every((q) => q.get('force') !== '1'));
  const remoteProbes = calls().filter((c) => c.tool === 'ffprobe' && c.args.some((a) => a.startsWith(origin)));
  assert.equal(remoteProbes.length, 1);
  const args = remoteProbes[0].args;
  assert.equal(args[args.indexOf('-analyzeduration') + 1], '5000000');
  assert.equal(args[args.indexOf('-probesize') + 1], '3000000');
  assert.equal(args[args.indexOf('-rw_timeout') + 1], SOURCE_PROBE_RW_TIMEOUT_US);
  assert.ok(args.indexOf('-probesize') < args.indexOf('-i'));
  const downloads = calls().filter((c) => c.tool === 'ffmpeg' && c.args.some((a) => a.startsWith(origin)));
  assert.equal(downloads.length, 1);
  assert.ok(!downloads[0].args.includes('-probesize'));
});

for (const mode of ['bad', 'empty', 'wrong-language'] as const) {
  test('V4 falls back to forced mirrors when initial source is ' + mode, async () => {
    const work = reset(mode);
    const source = await prepareSource({ ...input, title: 'Fallback ' + mode }, work, controller.signal);
    assert.ok(fs.statSync(source.path).size > 0);
    assert.equal(requests.filter((q) => q.get('force') === '1').length, 1);
    assert.notEqual(requests[0].get('force'), '1');
    if (mode === 'bad') {
      const badProbes = calls().filter((c) => c.tool === 'ffprobe' && c.args.includes(origin + '/api/media/bad.mp4'));
      assert.equal(badProbes.length, 1);
    }
  });
}

test('V4 resolves mirrors across providers even when the first three tracks belong to one provider',async()=>{
 const work=reset('mirrors');
 const source=await prepareSource(input,work,controller.signal);
 assert.equal(source.provider,'BingeTrix');
 const resolved=requests.map(q=>q.get('url')).filter(Boolean);
 for(const id of ['gnula-1','seriesmetro-1','movidy-1','bingetrix-1'])
   assert.ok(resolved.includes(origin+'/track/'+id));
 assert.ok(!resolved.includes(origin+'/track/bingetrix-mx'));
 assert.ok(mediaRequests.every(path=>path.endsWith('bingetrix-1.mp4')));
});

test('V4 compares the quick result with all providers before downloading in the chosen language',async()=>{
 const work=reset('priority');
 const stages:string[]=[];
 const source=await prepareSource(input,work,controller.signal,msg=>stages.push(msg));
 assert.equal(source.provider,'Movidy');
 assert.ok(requests.some(q=>q.get('force')==='1'));
 assert.ok(mediaRequests.length>0&&mediaRequests.every(p=>p.endsWith('/movidy.mp4')));
 assert.ok(stages.some(m=>/Preparando vídeo [0-9]+ %/.test(m)));
});

test('V4 reuses scoped probe selection, rejecting a different user, language or episode',async()=>{
 const work=reset('priority');
 const {rememberProbe,recallProbe}=await import('./sourceSelection.ts');
 const selection={...input,mediaType:'tv' as const,season:1,episode:2};
 const sourceRef=await rememberProbe('owner',selection,{title:input.title,sourceKind:'remote_http',probedFromVideo:true,
 availableSources:[{id:'seriesmetro-1',lang:'ES',label:'SeriesMetro',streamUrl:origin+'/api/media/seriesmetro.mp4'}]});
 assert.ok(sourceRef);
 const chosen={...selection,sourceRef,sourceIndex:0};
 for(const v of [{...chosen,episode:3},{...chosen,preferLang:'en' as const}])
 assert.equal((await recallProbe('owner',v)).tracks.length,0);
 assert.equal((await recallProbe('another',chosen)).tracks.length,0);
 const source=await prepareSource(chosen,work,controller.signal,undefined,'owner');
 assert.equal(source.provider,'SeriesMetro');
 assert.equal(requests.length,0);
});

test('V4 probes slow mirrors concurrently and keeps provider priority', async () => {
  const work = reset('slow-mirrors');
  const started = Date.now();
  const source = await prepareSource({ ...input, title: 'Slow Mirrors' }, work, controller.signal);
  const elapsed = Date.now() - started;
  assert.ok(fs.statSync(source.path).size > 0);
  assert.equal(source.provider, 'Movidy');
  assert.ok(mediaRequests.includes('/api/media/slow-bad-1.mp4'));
  assert.ok(mediaRequests.includes('/api/media/slow-bad-2.mp4'));
  assert.ok(mediaRequests.includes('/api/media/good.mp4'));
  assert.ok(elapsed < SLOW_MIRROR_DELAY_MS * 2 + 900, 'elapsed ' + elapsed);
});

test('V4 reuses a recent successful audio/video probe', async () => {
  const firstWork = reset('good');
  await prepareSource({ ...input, title: 'Cached Probe' }, firstWork, controller.signal);
  const firstRemoteProbes = calls().filter((c) => c.tool === 'ffprobe' && c.args.some((a) => a.startsWith(origin)));
  assert.equal(firstRemoteProbes.length, 1);
  const secondWork = fs.mkdtempSync(path.join(dir, 'work-'));
  fs.writeFileSync(log, '');
  requests = [];
  mediaRequests = [];
  await prepareSource({ ...input, title: 'Cached Probe Again' }, secondWork, controller.signal);
  const secondRemoteProbes = calls().filter((c) => c.tool === 'ffprobe' && c.args.some((a) => a.startsWith(origin)));
  assert.equal(secondRemoteProbes.length, 0);
});

test('V4 does not force another resolution after cancellation', async () => {
  const work = reset('abort');
  await assert.rejects(prepareSource({ ...input, title: 'Cancelled Movie' }, work, controller.signal));
  assert.ok(requests.every((q) => q.get('force') !== '1'));
});

test('V4 extracts Whisper audio once and preserves the previous filtered audio', async () => {
  const work = reset();
  uploads = [];
  const memory = await analyze(
    { path: movie, fingerprint: 'audio-test', durationMs: 3000, provider: 'test', language: 'es' },
    input, work, controller.signal,
  );
  assert.ok(memory.cues.length > 0);
  assert.equal(uploads.length, 1);
  const audioCalls = calls().filter((c) => c.tool === 'ffmpeg' && c.args.includes('-vn'));
  assert.equal(audioCalls.length, 1);

  const first = path.join(work, 'first.wav');
  const second = path.join(work, 'second.wav');
  execFileSync('/usr/bin/ffmpeg', [
    '-y', '-v', 'error', '-ss', '0', '-i', movie, '-t', '180',
    '-vn', '-ar', '16000', '-ac', '1', first,
  ]);
  execFileSync('/usr/bin/ffmpeg', [
    '-y', '-v', 'error', '-i', first, '-vn',
    '-af', 'highpass=f=100,lowpass=f=3800,dynaudnorm=f=150:g=15',
    '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-f', 'wav', second,
  ]);
  assert.deepEqual(uploads[0], fs.readFileSync(second));
  const leftovers = fs.readdirSync(work, { recursive: true }).map(String).filter((f) => f.endsWith('.wav'));
  assert.deepEqual(leftovers.sort(), ['first.wav', 'second.wav']);

  // Existing callers still convert their audio by default.
  fs.writeFileSync(log, '');
  const normal = await transcribeNarrationAudioWithWhisper({
    audioPath: first, language: 'es', workDir: work, fileStem: 'normal',
  });
  assert.equal(normal.ok, true);
  assert.equal(calls().filter((c) => c.tool === 'ffmpeg').length, 1);
  assert.ok(fs.existsSync(first));
  assert.ok(!fs.existsSync(path.join(work, 'normal_nar_16k.wav')));

  // Prepared audio remains owned by the caller.
  fs.writeFileSync(log, '');
  const prepared = await transcribeNarrationAudioWithWhisper({
    audioPath: second, audioAlreadyPreparedForWhisper: true,
    language: 'es', workDir: work, fileStem: 'prepared',
  });
  assert.equal(prepared.ok, true);
  assert.equal(calls().filter((c) => c.tool === 'ffmpeg').length, 0);
  assert.ok(fs.existsSync(second));

  const tiny = path.join(work, 'tiny.wav');
  fs.writeFileSync(tiny, Buffer.alloc(100));
  const invalid = await transcribeNarrationAudioWithWhisper({
    audioPath: tiny, audioAlreadyPreparedForWhisper: true,
    language: 'es', workDir: work, fileStem: 'tiny',
  });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.fallbackReason, 'wav_extract_failed');
});
