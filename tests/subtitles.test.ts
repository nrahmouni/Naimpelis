import { test, describe, expect, it } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { findActiveSubtitleText, parseSubtitleText, scaleSubtitleTiming } from '../src/utils/subtitles.ts';

// Previously subtitles.test.ts
describe('subtitles', () => {
test('parseSubtitleText handles SRT with whitespace blank lines, HTML entities, and ASS tags', () => {
  const srt =
    '\uFEFF1\r\n00:00:01,000 --> 00:00:04,500\r\n<i>Hola &amp; &quot;mundo&quot;</i>\r\n   \r\n2\r\n00:00:05,000 --> 00:00:08,000\r\n{\\an8}It&#39;s RiffanTV&nbsp;v5\r\n\t\r\n3\r\n00:00:09,000 --> 00:00:11,000\r\nTercera línea';

  const cues = parseSubtitleText(srt);
  assert.equal(cues.length, 3);
  assert.equal(cues[0].text, 'Hola & "mundo"');
  assert.equal(cues[1].text, "It's RiffanTV v5");
  assert.equal(cues[2].text, 'Tercera línea');
});

test('parseSubtitleText handles cues with missing blank lines between them', () => {
  const tightSrt = `1
00:00:01,000 --> 00:00:02,000
Primera frase
2
00:00:02,500 --> 00:00:04,000
Segunda frase`;

  const cues = parseSubtitleText(tightSrt);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'Primera frase');
  assert.equal(cues[1].text, 'Segunda frase');
});

test('parseSubtitleText parses WebVTT headers, STYLE/NOTE blocks, and MM:SS.mmm cues', () => {
  const vtt = `WEBVTT
Kind: captions
Language: es

NOTE comentario ignorado
que ocupa dos lineas

STYLE
::cue { color: white; }

00:10.500 --> 00:14.000 align:start position:10%
<b>Subtítulo VTT</b>`;

  const cues = parseSubtitleText(vtt);
  assert.equal(cues.length, 1);
  assert.equal(cues[0].startSec, 10.5);
  assert.equal(cues[0].endSec, 14);
  assert.equal(cues[0].text, 'Subtítulo VTT');
});

test('findActiveSubtitleText preserves overlapping cues and applies offsetSec', () => {
  const cues = parseSubtitleText(`1
00:00:10,000 --> 00:00:25,000
Cartel largo

2
00:00:12,000 --> 00:00:14,000
Diálogo corto`);

  assert.equal(findActiveSubtitleText(cues, 9.9, 0), null);
  assert.equal(findActiveSubtitleText(cues, 10.5, 0), 'Cartel largo');
  assert.equal(findActiveSubtitleText(cues, 13.0, 0), 'Cartel largo\nDiálogo corto');
  // At 18s cue #2 already ended, cue #1 is STILL active (previously broken by binary search)
  assert.equal(findActiveSubtitleText(cues, 18.0, 0), 'Cartel largo');
  // Offset +1.0s delays subtitle display by 1s (adjustedTime = 10.5 - 1 = 9.5)
  assert.equal(findActiveSubtitleText(cues, 10.5, 1.0), null);
  assert.equal(findActiveSubtitleText(cues, 11.2, 1.0), 'Cartel largo');
});

test('Player subtitle overlay & CC bar are not restricted to fullscreen mode', () => {
  const overlaysSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/player/PlayerStageOverlays.tsx'),
    'utf8'
  );
  const transportSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/player/PlayerTransportBar.tsx'),
    'utf8'
  );

  const subOverlayIdx = overlaysSrc.indexOf('data-testid="player-subtitle-overlay"');
  assert.ok(subOverlayIdx > 0, 'player-subtitle-overlay must exist');
  const overlayGuardSlice = overlaysSrc.slice(Math.max(0, subOverlayIdx - 500), subOverlayIdx);
  assert.equal(overlayGuardSlice.includes('isStageFullscreen &&'), false);
  assert.equal(overlayGuardSlice.includes('!hudMenuOpen &&'), false);

  assert.equal(
    transportSrc.includes('{isStageFullscreen && !isLive && onSelectSubtitleTrack && ('),
    false
  );
  assert.equal(transportSrc.includes('{!isLive && onSelectSubtitleTrack && ('), true);
});
});

// Previously subtitleTimingCorrection.test.ts
describe('subtitleTimingCorrection', () => {
// Previously subtitleTimingCorrection.test.ts
describe('subtitleTimingCorrection', () => {
  describe('progressive subtitle timing correction',()=>{
    const cues=[{startSec:100,endSec:103,text:'Hello'},{startSec:600,endSec:603,text:'Later'}];
    it('corrects cumulative drift without altering original timestamps',()=>{
      const adjusted=scaleSubtitleTiming(cues,1.04);
      expect(adjusted[1].startSec).toBeCloseTo(624);
      expect(cues[1].startSec).toBe(600);
      expect(findActiveSubtitleText(adjusted,625,0)).toBe('Later');
      expect(findActiveSubtitleText(adjusted,601,0)).toBeNull();
      expect(scaleSubtitleTiming(cues,1)).toBe(cues);
    });
    it('bounds invalid rates and composes with existing offset',()=>{
      expect(scaleSubtitleTiming(cues,NaN)).toBe(cues);
      expect(scaleSubtitleTiming(cues,10)[0].startSec).toBeCloseTo(110);
      expect(findActiveSubtitleText(scaleSubtitleTiming(cues,1.04),626,2)).toBe('Later');
    });
  });
});
});
