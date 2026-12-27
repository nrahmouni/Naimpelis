import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpeg } from './renderProcess.ts';
import { render } from './render.ts';
import { validate } from './qa.ts';
import { captions, groupWords } from './renderCaptions.ts';

test('captions respect timing gaps, emit karaoke active-word highlight and reject injected ASS', () => {
  const groups = groupWords([
    { startMs: 0, endMs: 200, text: 'Hola' },
    { startMs: 205, endMs: 600, text: 'mundo' },
    { startMs: 1500, endMs: 1750, text: '¡Adiós!' },
  ]);
  assert.deepEqual(
    groups.map((c) => c.text),
    ['Hola mundo', '¡Adiós!'],
  );
  assert.equal(groups[0].words?.length, 2);
  const ass = captions('{\\pos(0,0)}', groups, 2000);
  assert.ok(!ass.includes('\\pos'));
  assert.ok(ass.includes('{\\c&H0048C8FF&\\b1}Hola{\\c&H00FFFFFF&\\b1} mundo'));
  assert.ok(ass.includes('Hola {\\c&H0048C8FF&\\b1}mundo{\\c&H00FFFFFF&\\b1}'));
  assert.ok(ass.includes('0:00:01.50,0:00:01.75'));
});

test(
  'V4 renders and fully decodes a mixed vertical reel with BGM sidechain ducking and karaoke captions',
  { skip: process.env.CINESTUDIO_SMOKE !== '1' },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'v4-test-'));
    try {
      const path = join(dir, 'in.mp4');
      const output = join(dir, 'out.mp4');
      await ffmpeg([
        '-f',
        'lavfi',
        '-i',
        'testsrc2=s=640x360:r=24:d=6',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=240:d=6',
        '-threads',
        '2',
        '-c:v',
        'libx264',
        '-c:a',
        'aac',
        path,
      ]);
      const voice = join(dir, 'voice.wav');
      await ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=490:d=2.133', '-ar', '48000', voice]);
      const cues = groupWords([
        { startMs: 45, endMs: 420, text: '¿Se' },
        { startMs: 430, endMs: 820, text: 'ha' },
        { startMs: 830, endMs: 1300, text: 'visto' },
        { startMs: 1310, endMs: 1882, text: 'antes?' },
      ]);
      const musicPath = join(process.cwd(), 'assets', 'music', 'epic_tension.mp3');
      const result = await render({
        source: { path, durationMs: 6000, language: 'es', fingerprint: 'test', provider: 'test' },
        segments: [
          {
            shots: [
              { startMs: 0, durationMs: 1055 },
              { startMs: 3000, durationMs: 1078 },
            ],
            voice: { path: voice, durationMs: 2133, cues },
            cues,
          },
          { shots: [{ startMs: 1900, durationMs: 2000 }], cues },
        ],
        hook: 'Una pregunta',
        musicPath,
        output,
        minMs: 4100,
        signal: new AbortController().signal,
      });
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.equal(result.width, 1080);
      assert.equal(result.height, 1920);
      assert.ok(typeof result.lufs === 'number' && result.lufs > -18 && result.lufs < -10);
      assert.ok(typeof result.avDriftMs === 'number' && result.avDriftMs <= 50);
      assert.ok((await stat(output + '.png')).size > 1000);
      assert.deepEqual((await validate(output, 55000)).errors, ['too_short']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);

import { safeZoom } from './renderFraming.ts';
test('smart framing only zooms stable, centered subjects', () => {
  const centered = [0.47, 0.38, 0.16, 0.18];
  assert.match(safeZoom([centered, centered, centered]), /^crop=/);
  assert.equal(safeZoom([centered, centered, [0.99, 0.4, 0.3, 0.2]]), '');
  assert.equal(safeZoom([]), '');
});

test(
  '55 second pack minimum survives repeated cuts without A/V drift',
  { skip: process.env.CINESTUDIO_LONG_SMOKE !== '1' },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'v4-long-'));
    try {
      const path = join(dir, 'input.mp4');
      const output = join(dir, 'out.mp4');
      await ffmpeg([
        '-f',
        'lavfi',
        '-i',
        'testsrc=s=480x270:r=24:d=56',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=250:d=56',
        '-threads',
        '2',
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        'libx264',
        '-c:a',
        'aac',
        path,
      ]);
      const segments = Array.from({ length: 10 }, (_, i) => ({
        shots: [{ startMs: i * 5500, durationMs: 5500 }],
        cues: [{ startMs: 550, endMs: 4100, text: 'Toma de prueba ' + (i + 1) }],
      }));
      const result = await render({
        source: {
          path,
          durationMs: 56000,
          language: 'es',
          fingerprint: 'test',
          provider: 'test',
          audioIndex: 1,
        },
        segments,
        hook: 'Prueba de montaje',
        output,
        minMs: 55000,
        signal: new AbortController().signal,
      });
      assert.deepEqual(result.errors, []);
      assert.equal(result.durationMs, 55000);
      assert.equal(result.ok, true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);

test('smart framing accepts partial detections and moderate subject movement', () => {
  assert.match(safeZoom([[0.45, 0.4, 0.16, 0.18], [0.5, 0.42, 0.16, 0.18]]), /^crop=/);
  assert.match(
    safeZoom([
      [0.36, 0.36, 0.16, 0.18],
      [0.43, 0.4, 0.16, 0.18],
      [0.5, 0.44, 0.16, 0.18],
      [0.57, 0.48, 0.16, 0.18],
      [0.64, 0.52, 0.16, 0.18],
    ]),
    /^crop=/,
  );
  assert.match(safeZoom([[0.5, 0.5, 0.52, 0.6], [0.5, 0.5, 0.52, 0.6]]), /^crop=/);
});

test('smart framing uses median consensus to ignore occasional outliers', () => {
  const stable = [
    [0.47, 0.4, 0.16, 0.18],
    [0.48, 0.41, 0.16, 0.18],
    [0.49, 0.42, 0.16, 0.18],
  ];
  assert.equal(safeZoom([...stable, [0.98, 0.4, 0.2, 0.2]]), safeZoom(stable));
  assert.equal(safeZoom([...stable, [0.98, 0.4, 0.2, 0.2], [0.02, 0.9, 0.2, 0.2]]), safeZoom(stable));
});

test('smart framing still rejects insufficient, invalid and unsafe detections', () => {
  assert.equal(safeZoom([]), '');
  assert.equal(safeZoom([[0.5, 0.5, 0.16, 0.18]]), '');
  assert.equal(safeZoom([[0.5, 0.5, 0.16, 0.18], [NaN, 0.5, 0.16, 0.18]]), '');
  assert.equal(safeZoom([[0.5, 0.5, 0, 0.18], [0.5, 0.5, 0.16, 0.18]]), '');
  assert.equal(safeZoom([[0.03, 0.4, 0.16, 0.18], [0.03, 0.4, 0.16, 0.18]]), '');
  assert.equal(safeZoom([[0.5, 0.97, 0.16, 0.18], [0.5, 0.97, 0.16, 0.18]]), '');
  assert.equal(safeZoom([[0.5, 0.5, 0.7, 0.7], [0.5, 0.5, 0.7, 0.7]]), '');
  assert.equal(
    safeZoom([
      [0.2, 0.4, 0.16, 0.18],
      [0.5, 0.4, 0.16, 0.18],
      [0.8, 0.4, 0.16, 0.18],
      [0.2, 0.8, 0.16, 0.18],
      [0.8, 0.8, 0.16, 0.18],
    ]),
    '',
  );
});
