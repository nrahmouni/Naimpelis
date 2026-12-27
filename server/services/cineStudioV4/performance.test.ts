import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { readdir } from 'node:fs/promises';
import type { Input } from './types.ts';

const dir = mkdtempSync(join(tmpdir(), 'v4-performance-'));
const log = join(dir, 'calls.log');
const movie = join(dir, 'movie.mkv');
const fakePython = join(dir, 'python');
const analyzer = join(dir, 'analyzer.py');

writeFileSync(
  fakePython,
  `#!/usr/bin/env python3
import json, os, sys
with open(${JSON.stringify(log)}, "a") as f:
    f.write(json.dumps({"tool": "python", "args": sys.argv[1:]}) + "\\n")
script = open(sys.argv[1]).read()
if "fail" in script and not os.path.exists(${JSON.stringify(join(dir, 'python-recovered'))}):
    sys.exit(1)
cues = [{"startMs": 100, "endMs": 1000, "text": "transcripción local"}] if sys.argv[3] else []
print(json.dumps({"cuts": [19000, 39000], "cues": cues}))
`,
);
chmodSync(fakePython, 0o755);
writeFileSync(analyzer, 'version 1');

const envNames = [
  'FFMPEG_PATH',
  'CINESTUDIO_V4_PYTHON',
  'CINESTUDIO_V4_ANALYZER',
  'CINESTUDIO_V4_WHISPER_MODEL',
] as const;
const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
const { analyze } = await import('./memory.ts');

test.after(() => {
  for (const name of envNames) {
    const value = previousEnv[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  rmSync(dir, { recursive: true, force: true });
});

execFileSync('ffmpeg', [
  '-v', 'error', '-y',
  '-f', 'lavfi', '-i', 'color=c=white:s=64x64:r=4:d=19',
  '-f', 'lavfi', '-i', 'color=c=red:s=64x64:r=4:d=41',
  '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0',
  '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '1', movie,
]);

const input: Input = {
  title: 'Test',
  mediaType: 'movie',
  preferLang: 'es',
  voiceId: 'es',
  partCount: 1,
  partDurationSec: 55,
  clipCount: 0,
  clipDurationSec: 35,
};
const signal = () => new AbortController().signal;
const srt = (text: string) =>
  `1\n00:00:01,000 --> 00:00:02,000\n${text}\n\n2\n00:00:19,000 --> 00:00:20,000\nsegunda frase\n`;

function calls(): Array<{ tool: string; args: string[] }> {
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}
function reset() {
  writeFileSync(log, '');
}
function pythonCalls() {
  return calls().filter((c) => c.tool === 'python').length;
}
async function visualFolder(cache: string) {
  const root = join(cache, 'analysis');
  for (const entry of await readdir(root)) {
    const folder = join(root, entry);
    if (existsSync(join(folder, 'cuts.json')) || existsSync(join(folder, 'cuts-ffmpeg.json'))) return folder;
  }
  throw new Error('Visual cache not found');
}
async function withoutMovie<T>(run: () => Promise<T>): Promise<T> {
  rmSync(movie);
  try {
    return await run();
  } finally {
    copyFileSync(movie + '.backup', movie);
  }
}
copyFileSync(movie, movie + '.backup');

function setup(name: string, python = false) {
  reset();
  delete process.env.CINESTUDIO_V4_WHISPER_MODEL;
  if (python) {
    process.env.CINESTUDIO_V4_PYTHON = fakePython;
    process.env.CINESTUDIO_V4_ANALYZER = analyzer;
  } else {
    delete process.env.CINESTUDIO_V4_PYTHON;
    delete process.env.CINESTUDIO_V4_ANALYZER;
  }
  return {
    cache: join(dir, 'cache-' + name),
    source: { path: join(dir, 'movie.mkv'), fingerprint: name, durationMs: 60000, provider: 'test', language: 'es' },
  };
}

test('changing subtitles reuses shot cuts and frames for unchanged scenes', async () => {
  const { cache, source } = setup('ffmpeg');
  const first = await analyze(source, { ...input, timedSubtitlesText: srt('primera') }, cache, signal());
  assert.equal(first.scenes.filter((s) => s.framePath).length, 3);
  assert.equal(first.scenes[0].endMs, 19000);

  const changed = { ...input, timedSubtitlesText: srt('corregida'), srtOffsetMs: 100 };
  const second = await withoutMovie(() => analyze(source, changed, cache, signal()));
  assert.equal(second.cues[0].text, 'corregida');
  assert.equal(second.cues[0].startMs, 1100);
  assert.deepEqual(
    second.scenes.map(({ startMs, endMs }) => [startMs, endMs]),
    first.scenes.map(({ startMs, endMs }) => [startMs, endMs]),
  );
  for (const [i, scene] of second.scenes.entries()) {
    assert.notEqual(scene.framePath, first.scenes[i].framePath);
    assert.deepEqual(readFileSync(scene.framePath!), readFileSync(first.scenes[i].framePath!));
  }

  await withoutMovie(async () => {
    assert.deepEqual(await analyze(source, changed, cache, signal()), second);
    await assert.rejects(
      analyze(
        { ...source, fingerprint: 'different-source' },
        { ...input, timedSubtitlesText: srt('otra') },
        cache,
        signal(),
      ),
      /ffmpeg/,
    );
  });
});

test('corrupt visual cache and missing frames are recomputed', async () => {
  const { cache, source } = setup('corrupt');
  const first = await analyze(source, { ...input, timedSubtitlesText: srt('uno') }, cache, signal());
  const folder = await visualFolder(cache);
  const original = readFileSync(join(folder, 'cuts.json'), 'utf8');
  writeFileSync(join(folder, 'cuts.json'), '{broken');
  for (const name of await readdir(folder)) {
    if (name.endsWith('.jpg')) rmSync(join(folder, name));
  }
  const result = await analyze(source, { ...input, timedSubtitlesText: srt('dos') }, cache, signal());
  assert.equal(readFileSync(join(folder, 'cuts.json'), 'utf8'), original);
  assert.equal(result.scenes.filter((s) => s.framePath).length, 3);
  assert.deepEqual(
    result.scenes.map((s) => s.endMs),
    first.scenes.map((s) => s.endMs),
  );
  assert.equal((await readdir(folder)).filter((name) => name.endsWith('.jpg')).length, 3);
});

test('Python cuts are reused while local transcription and detector changes still run', async () => {
  writeFileSync(analyzer, 'version 1');
  const { cache, source } = setup('python', true);
  await analyze(source, { ...input, timedSubtitlesText: srt('uno') }, cache, signal());
  assert.equal(pythonCalls(), 1);

  reset();
  await withoutMovie(() => analyze(source, { ...input, timedSubtitlesText: srt('dos') }, cache, signal()));
  assert.equal(pythonCalls(), 0);

  process.env.CINESTUDIO_V4_WHISPER_MODEL = '/models/test';
  reset();
  const transcribed = await analyze(source, input, cache, signal());
  assert.equal(pythonCalls(), 1);
  assert.equal(transcribed.cues[0].text, 'transcripción local');

  delete process.env.CINESTUDIO_V4_WHISPER_MODEL;
  writeFileSync(analyzer, 'version 2');
  reset();
  await analyze(source, { ...input, timedSubtitlesText: srt('tres') }, cache, signal());
  assert.equal(pythonCalls(), 1);
});

test('FFmpeg fallback cuts are reused and upgraded when Python recovers', async () => {
  writeFileSync(analyzer, 'fail');
  const { cache, source } = setup('fallback', true);
  await analyze(source, { ...input, timedSubtitlesText: srt('uno') }, cache, signal());
  const folder = await visualFolder(cache);
  assert.ok(existsSync(join(folder, 'cuts-ffmpeg.json')));

  reset();
  await withoutMovie(() => analyze(source, { ...input, timedSubtitlesText: srt('dos') }, cache, signal()));
  assert.equal(pythonCalls(), 1);

  writeFileSync(join(dir, 'python-recovered'), '');
  reset();
  await analyze(source, { ...input, timedSubtitlesText: srt('tres') }, cache, signal());
  assert.equal(pythonCalls(), 1);
  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'cuts.json'), 'utf8')), [19000, 39000]);
  writeFileSync(analyzer, 'version 1');
});

