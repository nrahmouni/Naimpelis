import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { inspectAss, blackEvents } from './qa.ts';

const style = (name: string, fontsize: number, alignment: number, marginV: number) =>
  `Style: ${name},DejaVu Sans,${fontsize},&H00FFFFFF,&H0048C8FF,&H00100806,&H60000000,-1,0,0,0,100,100,0,0,1,6,3,${alignment},120,170,${marginV},1`;

const assHeader = (playResY = 1920) =>
  `[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: ${playResY}\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n`;

test('inspectAss acepta un .ass correcto (tamaño y zona segura)', () => {
  const ass =
    assHeader() +
    style('Speech', 58, 8, 1210) + // caja [1210, 1268] dentro de [1056, 1574]
    style('Hook', 60, 8, 1200) + // caja [1200, 1260] dentro de [1056, 1574]
    '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n';
  assert.deepEqual(inspectAss(ass), []);
});

test('inspectAss rechaza Fontsize < 44 (p. ej. 20 px)', () => {
  const ass =
    assHeader() +
    style('Speech', 20, 8, 1210) + // tamaño ilegal, caja dentro de zona
    '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n';
  const problems = inspectAss(ass);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].style, 'Speech');
  assert.equal(problems[0].check, 'fontsize');
  assert.ok(problems[0].message.includes('20'));
});

test('inspectAss rechaza caja fuera de la zona segura vertical (55 %–82 %)', () => {
  const ass =
    assHeader() +
    style('Speech', 58, 8, 200) + // caja [200, 258] por encima del 55 %
    '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n';
  const problems = inspectAss(ass);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].check, 'safeZone');
  assert.ok(problems[0].message.includes('Speech'));
});

test('inspectAss ignora estilos no Speech/Hook y estilos no activos', () => {
  const ass =
    assHeader() +
    style('Other', 10, 2, 0) + // no Speech/Hook: se ignora aunque sea ilegal
    style('Speech', 58, 8, 1210) + // activo (referenciado abajo): válido
    '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n' +
    'Dialogue: 0,0:00:00.00,0:00:02.00,Speech,,0,0,0,,Texto\n';
  assert.deepEqual(inspectAss(ass), []);
});

test('inspectAss usa PlayResY para escalar la zona segura', () => {
  const ass =
    assHeader(1080) +
    style('Speech', 58, 8, 600) + // zona [594, 886]; caja [600, 658] dentro
    '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n';
  assert.deepEqual(inspectAss(ass), []);
});

test('blackEvents parsea eventos de ffmpeg y detecta negro en el primer segundo', () => {
  const stderr = '[blackdetector @ 0x1] black_start: 0 black_end: 0.25 black_duration: 0.25';
  assert.deepEqual(blackEvents(stderr), [{ start: 0 }]);
  assert.ok(blackEvents(stderr).some((e) => e.start < 1.0));

  const stderrLate = '[blackdetector @ 0x1] black_start: 5.0 black_end: 5.5 black_duration: 0.5';
  assert.ok(!blackEvents(stderrLate).some((e) => e.start < 1.0));
});

test('códigos de error existentes y nuevos presentes en qa.ts', async () => {
  const source = await readFile(new URL('./qa.ts', import.meta.url), 'utf8');
  for (const code of [
    'missing_stream',
    'too_short',
    'av_drift',
    'format',
    'fps',
    'faststart',
    'black',
    'freeze',
    'loudness',
    'peak',
    'black_start',
    'silence',
  ]) {
    assert.ok(source.includes(`'${code}'`), `falta código ${code}`);
  }
  assert.ok(source.includes('freezedetect=n=-55dB:d=3.5'), 'falta literal freezedetect');
  assert.ok(!source.includes('crop=900:300:90:714'), 'crop de blackdetect no eliminado');
  assert.ok(source.includes('silencedetect=n=-55dB:d=2.5'), 'falta silencedetect');
  assert.ok(source.includes('scale=270:480,blackdetect=d=0.6:pix_th=0.03'), 'falta vf de frame completo');
});
