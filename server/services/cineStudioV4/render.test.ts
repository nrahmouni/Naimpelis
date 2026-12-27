import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpeg } from './renderProcess.ts';
import { bgmAudioGraph, render } from './render.ts';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { FFPROBE_BIN } from '../../routes/proxies/proxyUtils.ts';
import type { Segment } from './types.ts';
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
      await ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=490:d=2.108', '-ar', '48000', voice]);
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
            voice: { path: voice, durationMs: 2108, cues },
            cues,
          },
          { shots: [{ startMs: 1900, durationMs: 1000 }, { startMs: 4000, durationMs: 1000 }], cues },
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
      assert.equal(result.durationMs, 4133);
      assert.ok(typeof result.truePeakDb === 'number' && result.truePeakDb <= -1);
      const probe = JSON.parse(
        execFileSync(FFPROBE_BIN, ['-v', 'error', '-select_streams', 'v:0', '-show_streams', '-of', 'json', output], {
          encoding: 'utf8',
        }),
      ) as { streams: Array<Record<string, unknown>> };
      const video = probe.streams[0];
      assert.equal(video.profile, 'High');
      assert.equal(video.level, 41);
      assert.equal(video.color_space, 'bt709');
      assert.equal(video.color_primaries, 'bt709');
      assert.equal(video.color_transfer, 'bt709');
      assert.equal(video.color_range, 'tv');

      const longVoice = join(dir, 'long-voice.wav');
      await ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=490:d=1.025', '-ar', '48000', longVoice]);
      const noMusic = join(dir, 'no-music.mp4');
      const second = await render({
        source: { path, durationMs: 6000, language: 'es', fingerprint: 'test', provider: 'test' },
        segments: [
          { shots: [{ startMs: 0, durationMs: 1000 }], voice: { path: longVoice, durationMs: 1025, cues: [] }, cues: [] },
          { shots: [{ startMs: 1000, durationMs: 1000 }, { startMs: 3000, durationMs: 1000 }], cues: [] },
        ],
        hook: '',
        output: noMusic,
        minMs: 2900,
        signal: new AbortController().signal,
      });
      assert.equal(second.ok, true, JSON.stringify(second));
      assert.equal(second.durationMs, 3000);
      assert.ok(typeof second.truePeakDb === 'number' && second.truePeakDb <= -1);
      assert.ok(typeof second.avDriftMs === 'number' && second.avDriftMs <= 50);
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

function speechEvents(ass: string) {
  const parse = (value: string) => {
    const [h, m, s] = value.split(':').map(Number);
    return Math.round((h * 3600 + m * 60 + s) * 1000);
  };
  return ass
    .split('\n')
    .filter((line) => line.startsWith('Dialogue:'))
    .map((line) => line.slice('Dialogue: '.length).split(','))
    .filter((fields) => fields[3] === 'Speech')
    .map((fields) => ({
      start: parse(fields[1]),
      end: parse(fields[2]),
      text: fields.slice(9).join(',').replace(/\{[^}]*\}/gu, ''),
    }));
}

const assBreak = String.fromCharCode(92) + 'N';

test('speech captions use vertical safe zones and hooks fade smoothly', () => {
  const ass = captions('Una pregunta', [{ startMs: 0, endMs: 1000, text: 'Hola mundo' }], 3000);
  const format = ass.split('\n').find((line) => line.startsWith('Format: Name,'))!;
  const names = format.slice('Format: '.length).split(',').map((s) => s.trim());
  const values = ass
    .split('\n')
    .find((line) => line.startsWith('Style: Speech,'))!
    .slice('Style: '.length)
    .split(',');
  const style = Object.fromEntries(names.map((name, i) => [name, values[i]]));
  assert.equal(style.Alignment, '8');
  assert.equal(style.MarginV, '1210');
  assert.equal(style.Outline, '6');
  assert.equal(style.Shadow, '3');
  assert.equal(style.MarginL, '120');
  assert.equal(style.MarginR, '170');
  assert.ok(Number(style.MarginV) + 2 * Number(style.Fontsize) + 2 * Number(style.Outline) < 1440);
  const hook = ass.split('\n').find((line) => line.startsWith('Dialogue:') && line.includes(',Hook,'))!;
  assert.ok(hook.includes(String.fromCharCode(92) + 'fad(100,150)'));
});

test('long plain, highlighted and single-token subtitles split into sequential two-line cues', () => {
  const sentence =
    'El protagonista descubre una carta escondida en la biblioteca y decide seguir las pistas ' +
    'que lo llevarán hasta el antiguo puerto donde comenzó toda esta historia durante la noche.';
  const token = Array.from({ length: 200 }, (_, i) => String.fromCharCode(0x4e00 + i)).join('');
  const emoji = '🎬'.repeat(60);
  const cases = [sentence, token, emoji, 'Antes ' + token + ' después'];

  for (const text of cases) {
    const plain = speechEvents(captions('', [{ startMs: 1000, endMs: 9000, text }], 10000));
    assert.ok(plain.length > 1, text);
    assert.equal(plain[0].start, 1000);
    assert.equal(plain.at(-1)!.end, 9000);
    const reconstructed = plain.map((e) => e.text.split(assBreak).join(' ')).join(' ');
    assert.equal(reconstructed.replace(/\s+/gu, ''), text.replace(/\s+/gu, ''));
    if (text === sentence) assert.equal(reconstructed, sentence);

    const weights = plain.map((e) => {
      const parts = e.text.split(assBreak);
      return parts.join(text === sentence ? ' ' : '').length;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let consumed = 0;
    plain.forEach((e, i) => {
      assert.ok(e.end > e.start);
      if (i > 0) assert.equal(e.start, plain[i - 1].end);
      const parts = e.text.split(assBreak);
      assert.ok(parts.length <= 2);
      for (const part of parts) {
        assert.ok(part.length <= 42, part);
        assert.ok(!/[\uD800-\uDBFF]$/u.test(part));
      }
      consumed += weights[i];
      if (text === sentence || text === token) {
        assert.ok(Math.abs(e.end - (1000 + (8000 * consumed) / total)) <= 10);
      }
    });

    const words = text.split(' ').length > 1 ? text.split(' ') : [text.slice(0, 10), text.slice(10)];
    const step = 8000 / words.length;
    const burstAss = captions(
      '',
      [
        {
          startMs: 1000,
          endMs: 9000,
          text,
          words: words.map((w, i) => ({ startMs: 1000 + i * step, endMs: 1000 + (i + 1) * step, text: w })),
        },
      ],
      10000,
    );
    const burst = speechEvents(burstAss);
    assert.ok(burst.length > 1);
    assert.ok(burstAss.includes('&H0048C8FF&'));
    assert.equal(burst[0].start, 1000);
    assert.equal(burst.at(-1)!.end, 9000);
    const unique: string[] = [];
    burst.forEach((e, i) => {
      assert.ok(e.end > e.start);
      if (i > 0) assert.equal(e.start, burst[i - 1].end);
      const parts = e.text.split(assBreak);
      assert.ok(parts.length <= 2);
      for (const part of parts) assert.ok(part.length <= 42, part);
      if (unique.at(-1) !== e.text) unique.push(e.text);
    });
    assert.equal(unique.join('').replace(/\s+/gu, '').split(assBreak).join(''), text.replace(/\s+/gu, ''));
  }

  assert.doesNotThrow(() => captions('x'.repeat(50), [], 3000));
  const clipped = speechEvents(
    captions(
      '',
      [
        { startMs: 0, endMs: 9000, text: sentence },
        { startMs: 4000, endMs: 5000, text: 'Fin' },
      ],
      10000,
    ),
  );
  assert.equal(clipped.at(-2)!.end, 4000);
  assert.equal(clipped.at(-1)!.text, 'Fin');
});

test('subtitles that fit keep their original single cue', () => {
  const events = speechEvents(
    captions('', [{ startMs: 0, endMs: 2000, text: 'Esta frase cabe perfectamente en dos líneas' }], 2000),
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].text.split(assBreak).length, 2);
});

test('background music is normalized and lowered smoothly during original dialogue', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'v4-bgm-'));
  try {
    const segments: Segment[] = [
      { shots: [{ startMs: 0, durationMs: 1500 }], cues: [] },
      {
        shots: [{ startMs: 1500, durationMs: 2000 }],
        cues: [],
        voice: { path: 'voice.wav', durationMs: 2000, cues: [] },
      },
      { shots: [{ startMs: 3500, durationMs: 750 }], cues: [] },
      { shots: [{ startMs: 4250, durationMs: 750 }], cues: [] },
    ];
    const graph = bgmAudioGraph(5000, 'anull', segments);
    assert.ok(graph.includes('loudnorm=I=-20'));
    assert.ok(graph.includes('sidechaincompress='));
    assert.equal((graph.match(/eval=frame/g) ?? []).length, 1);
    assert.ok(!bgmAudioGraph(5000, 'anull', [segments[1]]).includes('eval=frame'));

    const levels: number[] = [];
    for (const [i, amplitude] of [0.08, 0.8].entries()) {
      const out = join(dir, 'mix-' + i + '.raw');
      await ffmpeg([
        '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=5',
        '-f', 'lavfi', '-i', 'aevalsrc=' + amplitude + '*sin(2*PI*440*t):s=48000:d=5',
        '-filter_complex', graph,
        '-map', '[aout]',
        '-ac', '1',
        '-ar', '48000',
        '-f', 'f32le',
        out,
      ]);
      const data = await readFile(out);
      const rms = (from: number, to: number) => {
        let sum = 0;
        const first = Math.round(from * 48000);
        const last = Math.round(to * 48000);
        for (let n = first; n < last; n++) sum += data.readFloatLE(n * 4) ** 2;
        return Math.sqrt(sum / (last - first));
      };
      const narrated = rms(2, 3);
      assert.ok(narrated > 0.005, String(narrated));
      const initial = rms(0.3, 1.2) / narrated;
      const final = rms(3.8, 4.7) / narrated;
      assert.ok(initial > 0.15 && initial < 0.4, 'initial dialogue ratio ' + initial);
      assert.ok(final > 0.15 && final < 0.4, 'final dialogue ratio ' + final);
      levels.push(narrated);
    }
    assert.ok(Math.abs(20 * Math.log10(levels[0] / levels[1])) < 2, JSON.stringify(levels));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('render configuration aligns voice audio, softens dialogue cuts and relaxes freeze detection', async () => {
  const renderSource = await readFile(new URL('./render.ts', import.meta.url), 'utf8');
  const qaSource = await readFile(new URL('./qa.ts', import.meta.url), 'utf8');
  const pipelineSource = await readFile(new URL('./pipeline.ts', import.meta.url), 'utf8');
  assert.ok(renderSource.includes('aresample=48000,highpass=f=80,apad,atrim=0:'));
  assert.ok(renderSource.includes('afade=t=in:d=0.006,afade=t=out:st='));
  assert.ok(renderSource.includes('alimiter=limit=-1.5dB:attack=5:release=50:level=disabled'));
  assert.match(renderSource, /'-crf',\s*'12'/);
  assert.ok(qaSource.includes('freezedetect=n=-55dB:d=3.5'));
  assert.ok(pipelineSource.includes('scale=540:960'));

  const dir = await mkdtemp(join(tmpdir(), 'v4-limiter-'));
  try {
    const out = join(dir, 'limited.raw');
    await ffmpeg([
      '-f', 'lavfi', '-i', 'aevalsrc=0.99*sin(2*PI*440*t):s=48000:d=1',
      '-af', 'alimiter=limit=-1.5dB:attack=5:release=50:level=disabled:latency=1',
      '-f', 'f32le', out,
    ]);
    const data = await readFile(out);
    let peak = 0;
    for (let n = 0; n + 4 <= data.length; n += 4) peak = Math.max(peak, Math.abs(data.readFloatLE(n)));
    assert.equal(data.length / 4, 48000);
    assert.ok(peak > 0.5 && peak <= 10 ** (-1.5 / 20) + 0.001, String(peak));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
