import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { describe, expect, it } from 'vitest';
import {
  buildMomentumCurveSvgPath,
  compileFfmpegXfadeChain,
  easeOutExpo,
  manimSmooth,
  manimThereAndBack,
} from '../../shared/motionGraphicsEngine';
import {
  buildMarketingTrailerPlan,
  resolveTrailerDimensions,
} from '../../shared/marketingShotcraftEngine';
import { auditAssetAgainstDeviceBudget } from '../../shared/assetOptimizationManifest';
import {
  createVehicleRigidBody,
  resolveBarrierImpact,
  resolveVehicleImpulseCollision,
  stepFixedAccumulator,
} from '../../src/components/games/racing/rigidBodyPhysics';
import {
  createProceduralVfxPool,
  emitCollisionSparkExplosion,
  emitDriftSmoke,
  emitNitroPlasmaBurst,
  stepProceduralVfxPool,
} from '../../src/components/games/arcade/proceduralVfxEngine';
import {
  renderMarketingTrailerMp4,
  resolveSafeMarketingVideoPath,
} from '../services/marketingTrailerRenderer';
import { FFMPEG_BIN } from '../routes/proxies/proxyUtils';




describe('Motion Graphics, xfade Compiler & Marketing Studio FFmpeg Render', () => {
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

  it('renders a real H.264/AAC Marketing Studio trailer MP4 with xfade and enforces jobId confinement', async () => {
    expect(resolveSafeMarketingVideoPath('../server.ts')).toBeNull();
    expect(resolveTrailerDimensions('9:16')).toEqual({ width: 720, height: 1280 });

    const plan = buildMarketingTrailerPlan('arcade_3d_sizzle', { aspectRatio: '16:9', bpm: 120 });
    expect(plan.shots).toHaveLength(2);

    const rendered = await renderMarketingTrailerMp4({
      templateId: 'arcade_3d_sizzle',
      aspectRatio: '16:9',
      bpm: 120,
      shots: plan.shots.map((s) => ({ ...s, durationSec: 2.0 })),
    });

    const videoPath = resolveSafeMarketingVideoPath(rendered.jobId);
    expect(videoPath).not.toBeNull();
    expect(rendered.sizeBytes).toBeGreaterThan(8_000);
    expect(rendered.width).toBe(1280);
    expect(rendered.height).toBe(720);

    // Cleanup rendered test artifact so data/ stays tidy
    if (videoPath) {
      fs.unlinkSync(videoPath);
    }
  });
});

describe('3D Rigid-Body Physics, Procedural VFX & Multi-Device Asset Budgets', () => {
  it('resolves rigid-body vehicle collisions with impulse separation, contact point, and barrier deflection', () => {
    const a = createVehicleRigidBody(0, 0, 0, 42, 1200, 1.5, 0.45);
    const b = createVehicleRigidBody(0.2, 2.2, Math.PI, 30, 1200, 1.5, 0.45);
    const hit = resolveVehicleImpulseCollision(a, b);

    expect(hit.collided).toBe(true);
    expect(hit.impulseMagnitude).toBeGreaterThan(0);
    expect(hit.severity).toBeGreaterThan(0.3);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2.5);

    const wall = resolveBarrierImpact({
      x: 11.5,
      z: 0,
      heading: Math.PI / 3,
      speedMps: 48,
      closestTrackX: 0,
      closestTrackZ: 0,
      trackNormalX: 1,
      trackNormalZ: 0,
      trackTangentX: 0,
      trackTangentZ: 1,
      distFromCenter: 11.5,
      barrierHalfWidth: 10,
    });
    expect(wall.collided).toBe(true);
    expect(wall.correctedX).toBeCloseTo(10, 3);
    expect(wall.severity).toBeGreaterThan(0.2);

    let steps = 0;
    const rem = stepFixedAccumulator(0, 0.05, 1 / 60, () => {
      steps += 1;
    });
    expect(steps).toBe(3);
    expect(rem).toBeGreaterThanOrEqual(0);
  });

  it('scales procedural VFX pools per hardware tier and expires particles without leaks', () => {
    const litePool = createProceduralVfxPool('lite');
    const ultraPool = createProceduralVfxPool('ultra');
    expect(litePool.capacity).toBe(48);
    expect(ultraPool.capacity).toBe(160);

    emitDriftSmoke(litePool, 0, 0.2, 0);
    emitNitroPlasmaBurst(litePool, 0, 0.4, -2, 0, -1);
    emitCollisionSparkExplosion(litePool, 1, 0.5, 1, 0.9);
    expect(litePool.activeCount).toBeGreaterThan(5);

    for (let i = 0; i < 40; i += 1) {
      stepProceduralVfxPool(litePool, 0.04);
    }
    expect(litePool.activeCount).toBe(0);
  });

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
