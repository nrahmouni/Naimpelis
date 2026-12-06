import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeVisualFramePair,
  markUrlAsSlateWaiting,
} from '../server/services/visualStreamVerifier';
import { rankVerifiedSignals } from '../server/services/signalQualityEngine';
import { buildClipFfmpegArgs } from '../server/services/clipFfmpegRenderer';
import { normalizeSafeClipId } from '../server/services/sharedGoalsStore';
import { GoalAudioSyncController } from '../src/utils/goalAudioSpikeDetector';
import { getPrioritizedChannels } from '../server/services/teamAutoGoalDvrService';
import { diffFootballMatchSnapshots } from '../server/services/liveGoalStreamService';

const W = 160;
const H = 90;
const FRAME_BYTES = W * H * 3;

function createSolidFramePair(
  pixelFn: (x: number, y: number, frameIndex: 0 | 1) => [number, number, number]
): Buffer {
  const buf = Buffer.alloc(FRAME_BYTES * 2);
  for (let frameIndex = 0 as 0 | 1; frameIndex < 2; frameIndex = (frameIndex + 1) as 0 | 1) {
    const offset = frameIndex * FRAME_BYTES;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const [r, g, b] = pixelFn(x, y, frameIndex);
        const idx = offset + (y * W + x) * 3;
        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
      }
    }
  }
  return buf;
}

describe('Zero-Cost Visual Signal Verifier & Goal Clips Suite', () => {
  it('1. Detects static dark/slate waiting screen ("La transmisión comenzará pronto") as slate_waiting', () => {
    const buf = createSolidFramePair((x, y) => {
      // Static dark background with stationary green badge at top & center banner
      if (y >= 4 && y <= 10 && x >= 10 && x <= 50) return [40, 175, 70];
      if (y >= 36 && y <= 50 && x >= 35 && x <= 125) return [95, 195, 95];
      return [12, 12, 14];
    });
    const res = analyzeVisualFramePair(buf, W, H);
    assert.equal(res.status, 'slate_waiting');
    assert.ok(res.metrics.frameDiffRatio < 0.015);
  });

  it('2. Detects SMPTE / EBU vertical color bars as slate_waiting', () => {
    const colors: [number, number, number][] = [
      [235, 235, 235],
      [235, 235, 0],
      [0, 235, 235],
      [0, 235, 0],
      [235, 0, 235],
      [235, 0, 0],
      [0, 0, 235],
    ];
    const buf = createSolidFramePair((x) => {
      const bar = Math.min(colors.length - 1, Math.floor((x / W) * colors.length));
      return colors[bar];
    });
    const res = analyzeVisualFramePair(buf, W, H);
    assert.equal(res.status, 'slate_waiting');
    assert.ok(res.metrics.colorBarScore >= 0.45);
  });

  it('3. Detects active football match (moving pitch green + broadcast scorebug HUD) as live_match', () => {
    const buf = createSolidFramePair((x, y, frameIdx) => {
      // Top-left TV scorebug with alternating high-contrast cells
      if (y >= 5 && y <= 12 && x >= 8 && x <= 48) {
        return x % 6 < 3 ? [245, 245, 245] : [18, 22, 34];
      }
      // Pitch region with moving players/lines between frame 0 and 1
      if (y >= 22 && y < 80) {
        const shift = frameIdx === 1 ? 18 : 0;
        if ((x + shift) % 19 === 0 && y % 9 === 0) {
          return [230, 230, 235]; // white kit movement
        }
        return [48, 128, 52]; // natural turf green
      }
      // Stadium stands moving slightly
      return frameIdx === 1 && (x + y) % 5 === 0 ? [90, 95, 110] : [35, 38, 48];
    });
    const res = analyzeVisualFramePair(buf, W, H);
    assert.equal(res.status, 'live_match');
    assert.ok(res.metrics.pitchGreenRatio >= 0.2);
    assert.ok(res.metrics.frameDiffRatio >= 0.015);
  });

  it('4. Detects moving studio/pre-show without turf as live_broadcast_other', () => {
    const buf = createSolidFramePair((x, y, frameIdx) => {
      const offset = frameIdx * 24;
      const v = (x * 7 + y * 5 + offset) % 180;
      return [40 + (v % 90), 38 + (v % 80), 65 + (v % 100)];
    });
    const res = analyzeVisualFramePair(buf, W, H);
    assert.equal(res.status, 'live_broadcast_other');
  });

  it('5. Signal quality engine prioritizes live_match over unknown, prefers warm servers over scrapers, and puts slate_waiting last', () => {
    const ranked = rankVerifiedSignals([
      { id: 'waiting', qualityScore: 1080, signalLatencyMs: 90, visualStatus: 'slate_waiting' },
      { id: 'unknown', qualityScore: 1080, signalLatencyMs: 120, visualStatus: 'unknown' },
      { id: 'match', qualityScore: 720, signalLatencyMs: 250, visualStatus: 'live_match' },
    ]);
    assert.equal(ranked[0].id, 'match');
    assert.equal(ranked[1].id, 'unknown');
    assert.equal(ranked[2].id, 'waiting');

    const rankedTrusted = rankVerifiedSignals([
      { id: 'scraper', qualityScore: 1080, signalLatencyMs: 80, visualStatus: 'unknown', isScraperFallback: true },
      { id: 'warm', qualityScore: 1080, signalLatencyMs: 220, visualStatus: 'unknown', isWarmServer: true },
    ]);
    assert.equal(rankedTrusted[0].id, 'warm');
  });

  it('5b. Detects dark waiting slate with synthetic neon-lime badge & slight spinner shimmer as slate_waiting', () => {
    const buf = createSolidFramePair((x, y, frameIdx) => {
      // Synthetic neon-lime badge/banner (like "ESPERE POR FAVOR — COMENZARÁ PRONTO")
      if (y >= 4 && y <= 10 && x >= 10 && x <= 55) return [40, 215, 25];
      if (y >= 34 && y <= 48 && x >= 32 && x <= 128) return [55, 235, 35];
      // Small spinner shimmer (~2% difference between frames)
      if (y >= 54 && y <= 60 && x >= 18 + frameIdx * 3 && x <= 26 + frameIdx * 3) return [90, 80, 195];
      return [8, 9, 12];
    });
    const res = analyzeVisualFramePair(buf, W, H);
    assert.equal(res.status, 'slate_waiting');
  });

  it('6. GoalAudioSyncController returns recent roar peak within lookback window', () => {
    const ctrl = new GoalAudioSyncController({ onGoalMoment: () => {} });
    const now = Date.now();
    // Feed quiet baseline samples first
    for (let i = 0; i < 16; i += 1) {
      ctrl.pushAudioSample(0.02, now - 25_000 + i * 300, 10 + i * 0.3);
    }
    // Feed sustained crowd roar spike ~8s ago
    for (let i = 0; i < 5; i += 1) {
      ctrl.pushAudioSample(0.24, now - 8_000 + i * 250, 27 + i * 0.25);
    }
    const peak = ctrl.getLatestSignificantRoarPeak(50_000);
    assert.ok(peak !== null);
    assert.ok(peak.peakRms >= 0.2);
    ctrl.dispose();
  });

  it('7. FFmpeg builder emits smart_pan crop vs blur-letterbox filter and validates clipId safety', () => {
    const panArgs = buildClipFfmpegArgs({
      inputPath: 'in.mp4',
      inputFormat: 'mp4',
      outputPath: 'out.mp4',
      aspect: '9:16',
      cropMode: 'smart_pan',
      panRatio: 0.72,
      alreadyWatermarked: false,
      hasLogoMark: false,
      clipTitle: 'FCB vs RMA',
      scoreLabel: 'FCB 2 - 1 RMA · 88',
      sseofSec: null,
    });
    const panFilter = panArgs[panArgs.indexOf('-filter_complex') + 1] || '';
    assert.ok(panFilter.includes('crop=576:1024'));
    assert.ok(panFilter.includes('0.720'));

    const letterboxArgs = buildClipFfmpegArgs({
      inputPath: 'in.mp4',
      inputFormat: 'mp4',
      outputPath: 'out.mp4',
      aspect: '9:16',
      cropMode: 'letterbox',
      alreadyWatermarked: false,
      hasLogoMark: false,
      clipTitle: 'FCB vs RMA',
      scoreLabel: '',
      sseofSec: null,
    });
    const lbFilter = letterboxArgs[letterboxArgs.indexOf('-filter_complex') + 1] || '';
    assert.ok(lbFilter.includes('boxblur'));

    assert.equal(normalizeSafeClipId('goal_12345_abc'), 'goal_12345_abc');
    assert.equal(normalizeSafeClipId('../secret'), null);
    assert.equal(normalizeSafeClipId('ab'), null);
  });

  it('8. 24/7 Auto Goal DVR strips footunder/streamxhd scrapers & waiting-slate URLs when warm IPTV servers exist', () => {
    const waitingWarmUrl = '/api/providers/live/ultra-vip/999001.m3u8';
    markUrlAsSlateWaiting(waitingWarmUrl);

    const ordered = getPrioritizedChannels({
      id: 'm-1',
      homeTeam: 'R Sociedad',
      awayTeam: 'Real Madrid',
      channels: [
        { id: 'c1', label: 'DAZN LaLiga HD', lang: 'ES', sourceUrl: 'https://pig.footunder.online/stream/84' },
        { id: 'c2', label: 'StreamX', lang: 'ES', sourceUrl: 'https://streamxhd.sbs/live1.php?stream=daznlaliga' },
        { id: 'c3', label: 'Slate Warm', lang: 'ES', sourceUrl: waitingWarmUrl },
        { id: 'c4', label: 'Vod 4K', lang: 'ES', sourceUrl: '/api/providers/live/vod-4k/397519.m3u8' },
      ],
    });
    assert.equal(ordered.length, 1);
    assert.equal(ordered[0].sourceUrl, '/api/providers/live/vod-4k/397519.m3u8');
  });

  it('9. diffFootballMatchSnapshots never emits bogus 0-0 goal event before scoreboard increments', () => {
    const prev: any = {
      id: 'm1',
      homeTeam: 'R Sociedad',
      awayTeam: 'Real Madrid',
      homeScore: '0',
      awayScore: '0',
      statusState: 'live',
      statusLabel: "50'",
      events: [],
      stats: [],
    };
    const laggyNext: any = {
      ...prev,
      statusLabel: "51'",
      events: [{ id: 'g1', clock: "51'", type: 'goal', typeLabel: 'Gol', playerName: 'Eduardo Camavinga', side: 'away' }],
    };
    const diffLag = diffFootballMatchSnapshots('espn:401882698', prev, laggyNext, 1000);
    assert.equal(diffLag.goalEvents.length, 0);

    const realNext: any = { ...laggyNext, awayScore: '1' };
    const diffReal = diffFootballMatchSnapshots('espn:401882698', prev, realNext, 5000);
    assert.equal(diffReal.goalEvents.length, 1);
    assert.equal(diffReal.goalEvents[0].awayScore, 1);
  });
});
