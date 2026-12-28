import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Input } from './types.ts';
import { chooseAudio, eligibleCandidates } from './source.ts';
import { analyze, groupScenes, timedCues } from './memory.ts';
import { ffmpeg } from './renderProcess.ts';

const input: Input = {
  title: 'Test',
  mediaType: 'tv',
  season: 4,
  episode: 1,
  preferLang: 'es',
  voiceId: 'es',
  partCount: 1,
  partDurationSec: 55,
  clipCount: 0,
  clipDurationSec: 35,
};
const candidates = [
  'SeriesMetro',
  'GnulaHD',
  'Other',
  'Movidy',
  'BingeTrix',
  'Movidy 4x02',
  'BingeTrix Latino',
  'Belix · Castellano',
].map((label) => ({ label, streamUrl: '', headersArgs: [], resolvedLang: 'ES' }));

test('language and episode constrain provider priority', () => {
  assert.deepEqual(
    eligibleCandidates(candidates, input).map((c) => c.label),
    ['BingeTrix', 'Movidy', 'GnulaHD', 'SeriesMetro', 'Belix · Castellano'],
  );
  assert.deepEqual(
    eligibleCandidates(candidates, { ...input, preferLang: 'lat' }).map((c) => c.label),
    ['BingeTrix Latino'],
  );
  assert.equal(eligibleCandidates(candidates, { ...input, preferLang: 'en' }).length, 0);
  assert.equal(
    eligibleCandidates([{ ...candidates[1], pageUrl: 'https://example.net/tt1234567' }], {
      ...input,
      imdbId: 'tt1234568',
    }).length,
    0,
  );
});

test('audio selection respects embedded dub metadata and avoids ambiguous tracks', () => {
  const audio = ['Latino', 'Castellano', 'English'].map((title, index) => ({
    index,
    codec_type: 'audio',
    tags: { title, language: index === 2 ? 'eng' : 'spa' },
  }));
  assert.equal(chooseAudio(audio, 'es')?.index, 1);
  assert.equal(chooseAudio(audio, 'en')?.index, 2);
  assert.equal(chooseAudio(audio, 'lat')?.index, 0);
  assert.equal(chooseAudio(audio, 'vose')?.index, 2);
  assert.equal(chooseAudio(audio.slice(1, 2), 'vose'), undefined);
  assert.equal(chooseAudio(audio.slice(0, 1), 'es'), undefined);
  assert.equal(
    chooseAudio(
      audio.slice(0, 2).map((s) => ({ ...s, tags: { language: 'spa' } })),
      'es',
    ),
    undefined,
  );
});

test('all SRT entries survive calibration and scene grouping', () => {
  const srt = Array.from(
    { length: 60 },
    (_, i) =>
      i +
      1 +
      '\n00:00:' +
      String(i).padStart(2, '0') +
      ',100 --> 00:00:' +
      String(i).padStart(2, '0') +
      ',500\nfrase' +
      i,
  ).join('\n\n');
  const cues = timedCues(srt, 61000, 100, 1);
  assert.equal(cues.length, 60);
  assert.equal(cues[0].startMs, 200);
  const scenes = groupScenes(61000, cues, [19500, 21000, 39000]);
  assert.equal(scenes[0].endMs, 21000);
  assert.equal(scenes.map((s) => s.text).join(' '), cues.map((c) => c.text).join(' '));
});

test(
  'analysis returns real frames and cache remains reusable',
  { skip: process.env.CINESTUDIO_SMOKE !== '1' },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'v4-memory-'));
    try {
      const path = join(dir, 'in.mp4');
      await ffmpeg([
        '-f',
        'lavfi',
        '-i',
        'testsrc2=s=320x180:r=8:d=6',
        '-threads',
        '2',
        '-c:v',
        'libx264',
        path,
      ]);
      const source = { path, fingerprint: 'test', durationMs: 6000, provider: 'test', language: 'es' };
      const opts = { ...input, timedSubtitlesText: '1\n00:00:00,000 --> 00:00:01,000\nhola' };
      const signal = new AbortController().signal;
      const memory = await analyze(source, opts, dir, signal);
      assert.ok((await stat(memory.scenes[0].framePath!)).size > 500);
      assert.equal(memory.cues[0].text, 'hola');
      await rm(path);
      assert.deepEqual(await analyze(source, opts, dir, signal), memory);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);
