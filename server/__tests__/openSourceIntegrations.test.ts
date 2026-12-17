import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { describe, expect, it } from 'vitest';
import {
  analyzePcm16MonoBeatGrid,
} from '../../shared/beatSyncEngine';
import {
  buildMomentumCurveSvgPath,
  compileFfmpegXfadeChain,
  easeOutExpo,
  manimSmooth,
  manimThereAndBack,
} from '../../shared/motionGraphicsEngine';
import { auditAssetAgainstDeviceBudget } from '../../shared/assetOptimizationManifest';
import {
  analyzeLocalMediaBeats,
  detectOpenSourceRenderCapabilities,
} from '../services/audioBeatAnalyzerService';
import { FFMPEG_BIN } from '../routes/proxies/proxyUtils';

function createSyntheticBeatPcm(bpm: number, durationSec: number, sampleRate = 22050): Int16Array {
  const totalSamples = Math.floor(durationSec * sampleRate);
  const pcm = new Int16Array(totalSamples);
  const beatIntervalSec = 60 / bpm;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / sampleRate;
    const phaseInBeat = t % beatIntervalSec;
    // Percussive kick burst every beat (sharp attack + 65ms exponential decay)
    const env = Math.exp(-phaseInBeat * 34);
    const freq = 68 + 110 * Math.exp(-phaseInBeat * 45);
    const sample = Math.sin(2 * Math.PI * freq * t) * env * 0.85;
    pcm[i] = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
  }
  return pcm;
}

describe('Beat-Sync Audio DSP', () => {
  it('detects real 120 BPM tempo and phase-locked beats from PCM16 mono audio', () => {
    const pcm = createSyntheticBeatPcm(120, 8.0, 22050);
    const result = analyzePcm16MonoBeatGrid(pcm, 22050);

    expect(result.engine).toBe('ffmpeg_pcm_dsp');
    expect(result.bpm).toBeGreaterThanOrEqual(116);
    expect(result.bpm).toBeLessThanOrEqual(124);
    expect(result.beatsSec.length).toBeGreaterThanOrEqual(14);
    expect(result.downbeatsSec.length).toBeGreaterThanOrEqual(3);
    expect(result.onsetPeaksSec.length).toBeGreaterThanOrEqual(8);
    expect(result.energyCurve.length).toBeGreaterThan(10);
  });

  it('decodes real WAV audio via FFmpeg and rejects path traversal outside allowed roots', async () => {
    const rejected = await analyzeLocalMediaBeats('/etc/passwd');
    expect(rejected).toBeNull();

    const caps = await detectOpenSourceRenderCapabilities();
    expect(caps.ffmpegAvailable).toBe(true);

    // Generate a genuine 120 BPM WAV audio file in os.tmpdir() and run real FFmpeg PCM analysis
    const tmpWav = path.join(os.tmpdir(), `riffan-beat-test-${Date.now()}.wav`);
    try {
      await new Promise<void>((resolve, reject) => {
        execFile(
          FFMPEG_BIN,
          [
            '-y',
            '-v',
            'error',
            '-f',
            'lavfi',
            '-i',
            "aevalsrc='0.8*sin(2*PI*80*t)*exp(-22*mod(t,0.5))':s=22050:d=6",
            tmpWav,
          ],
          { timeout: 15_000 },
          (err) => (err ? reject(err) : resolve())
        );
      });
      const analysis = await analyzeLocalMediaBeats(tmpWav);
      expect(analysis).not.toBeNull();
      expect(analysis?.bpm ?? 0).toBeGreaterThanOrEqual(114);
      expect(analysis?.bpm ?? 0).toBeLessThanOrEqual(126);
      expect(analysis?.beatsSec.length ?? 0).toBeGreaterThanOrEqual(10);
    } finally {
      try {
        fs.unlinkSync(tmpWav);
      } catch {
        // ignore
      }
    }
  });
});

describe('Motion Graphics and xfade Compiler', () => {
  it('evaluates Manim-inspired parametric curves and compiles monotonic FFmpeg xfade chains', () => {
    expect(manimSmooth(0)).toBeCloseTo(0, 4);
    expect(manimSmooth(0.5)).toBeCloseTo(0.5, 4);
    expect(manimSmooth(1)).toBeCloseTo(1, 4);
    expect(manimThereAndBack(0.5)).toBeCloseTo(1, 3);
    expect(manimThereAndBack(1)).toBeCloseTo(0, 3);
    expect(easeOutExpo(1)).toBe(1);

    const graph = compileFfmpegXfadeChain([
      { id: 'c1', durationSec: 3.5, transitionOut: 'smoothleft', transitionDurationSec: 0.45 },
      { id: 'c2', durationSec: 3.5, transitionOut: 'wipeleft', transitionDurationSec: 0.45 },
      { id: 'c3', durationSec: 4.0, transitionOut: 'fadeblack', transitionDurationSec: 0.45 },
    ]);

    expect(graph.filters).toHaveLength(2);
    expect(graph.finalLabel).toBe('vout');
    expect(graph.segments[1].offsetSec).toBeGreaterThan(graph.segments[0].offsetSec);
    expect(graph.totalDurationSec).toBeCloseTo(10.1, 2);
  });

  it('builds smooth SVG momentum curve geometry for sports telemetry', () => {
    const svg = buildMomentumCurveSvgPath([
      { minute: 0, delta: 0 },
      { minute: 22, delta: 65, eventKind: 'goal_home' },
      { minute: 58, delta: -48, eventKind: 'goal_away' },
      { minute: 90, delta: 24 },
    ]);

    expect(svg.curvePath.startsWith('M ')).toBe(true);
    expect(svg.homeAreaPath.endsWith('Z')).toBe(true);
    expect(svg.awayAreaPath.endsWith('Z')).toBe(true);
    expect(svg.eventMarkers).toHaveLength(2);
  });


});

describe('Multi-Device Asset Budgets', () => {
  it('enforces multi-device 3D asset budgets and keeps Blender dev script free of exec()', () => {
    const heavyAsset = {
      assetName: 'stadium_hero.glb',
      triangles: 14_000,
      maxTexturePx: 2048,
      fileSizeKb: 2_100,
    };
    const tizenAudit = auditAssetAgainstDeviceBudget(heavyAsset, 'tizen');
    const desktopAudit = auditAssetAgainstDeviceBudget(heavyAsset, 'desktop');

    expect(tizenAudit.pass).toBe(false);
    expect(tizenAudit.violations.length).toBe(3);
    expect(desktopAudit.pass).toBe(true);

    const blenderScript = fs.readFileSync(
      path.resolve(process.cwd(), 'tools', 'blender-pipeline', 'generate_riffan_assets.py'),
      'utf8'
    );
    expect(blenderScript).not.toMatch(/\bexec\s*\(/);
  });
});
