import { describe, expect, it } from 'vitest';
import {
  buildDrawtextFilter,
  smoothSmartPanPositions,
  stripDrawtextFromArgs,
} from '../server/services/clipFfmpegRenderer';
import { computePartScenePlan } from '../server/services/movieRecapService';

describe('Clip FFmpeg Renderer & Movie Recap Enhancements', () => {
  it('builds escaped drawtext filters with bundled fontfile when available', () => {
    const filter = buildDrawtextFilter({
      text: "Parte 1: Gol 'Mbappé' 100%",
      x: 18,
      y: 'h-40',
      fontsize: 16,
      bold: true,
      box: true,
      enableExpr: 'between(t,0,4)',
    });

    expect(filter.startsWith('drawtext=')).toBe(true);
    expect(filter).toContain("text='Parte 1\\: Gol ’Mbappé’ 100\\%'");
    expect(filter).toContain('x=18:y=h-40:fontsize=16');
    expect(filter).toContain("enable='between(t,0,4)'");
    expect(filter).toContain('fontfile=');
  });

  it('strips drawtext nodes from FFmpeg args while preserving valid filtergraph links', () => {
    const draw = buildDrawtextFilter({
      text: 'RiffanTV Highlights',
      x: 18,
      y: 24,
      fontsize: 18,
    });
    const args = [
      '-y',
      '-i',
      'in.mp4',
      '-filter_complex',
      `[0:v]scale=1024:576,${draw}[vout]`,
      '-vf',
      `scale=576:1024,${draw}`,
      'out.mp4',
    ];

    const stripped = stripDrawtextFromArgs(args);
    expect(stripped[4]).not.toContain('drawtext=');
    expect(stripped[4]).toContain('[0:v]scale=1024:576');
    expect(stripped[4]).toContain('[vout]');
    expect(stripped[6]).not.toContain('drawtext=');
    expect(stripped[6]).toContain('scale=576:1024');
  });

  it('temporally smooths smart pan ratios within clamped bounds without sudden jumps', () => {
    const raw = [0.02, 0.95, 0.92, 0.10, 0.50];
    const smoothed = smoothSmartPanPositions(raw, 0.12);

    expect(smoothed).toHaveLength(raw.length);
    expect(smoothed[0]).toBeGreaterThanOrEqual(0.14);
    for (let i = 1; i < smoothed.length; i += 1) {
      expect(smoothed[i]).toBeGreaterThanOrEqual(0.14);
      expect(smoothed[i]).toBeLessThanOrEqual(0.86);
      expect(Math.abs(smoothed[i] - smoothed[i - 1])).toBeLessThanOrEqual(0.121);
    }
  });

  it('computes movie recap scene plans for 3, 5, and 10 min durations and caps spoilerFree <= 68%', () => {
    const sourceDurationSec = 7200; // 120-minute film

    for (const durMin of [3, 5, 10] as const) {
      const plan = computePartScenePlan(sourceDurationSec, '4_parts', {
        targetDurationMin: durMin,
        spoilerFree: false,
      });
      expect(plan).toHaveLength(4);
      const totalPlannedSec = plan.reduce(
        (sum, part) => sum + part.scenes.reduce((s, sc) => s + sc.durationSec, 0),
        0
      );
      expect(Math.abs(totalPlannedSec - durMin * 60)).toBeLessThanOrEqual(16);
    }

    const spoilerFreePlan = computePartScenePlan(sourceDurationSec, '5_parts', {
      targetDurationMin: 10,
      spoilerFree: true,
    });
    expect(spoilerFreePlan).toHaveLength(5);
    const maxStartRatio =
      Math.max(...spoilerFreePlan.flatMap((p) => p.scenes.map((s) => s.startSec))) /
      sourceDurationSec;
    expect(maxStartRatio).toBeLessThanOrEqual(0.681);
    expect(spoilerFreePlan[4].actTitle).toContain('Sin Spoilers');
  });
});
