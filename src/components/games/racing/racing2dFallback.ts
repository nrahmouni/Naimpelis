import { RacingSoundEngine } from './racingAudio';
import { fitGameCanvas } from '../gameGraphicsProfile';
import {
  RIVAL_LIVERIES,
  TOTAL_RACE_LAPS,
  getRacingCarSpec,
  getRacingTrackSpec,
  type RacingCameraMode,
  type RacingCarId,
  type RacingEngineCallbacks,
  type RacingEngineHandle,
  type RacingEngineOptions,
  type RacingGyroControlState,
  type RacingTrackId,
} from './racingTypes';

interface FallbackRival {
  s: number;
  lateral: number;
  targetLateral: number;
  speedMps: number;
  basePace: number;
  lap: number;
  lastS: number;
  passedHalf: boolean;
  primary: string;
  accent: string;
}

const TRACK_CURVATURES: Array<{ from: number; to: number; curve: number }> = [
  { from: 0.08, to: 0.22, curve: 0.72 },
  { from: 0.26, to: 0.4, curve: -0.95 },
  { from: 0.46, to: 0.58, curve: 1.05 },
  { from: 0.64, to: 0.78, curve: -0.68 },
  { from: 0.84, to: 0.94, curve: 0.55 },
];

function hexCss(num: number): string {
  return '#' + num.toString(16).padStart(6, '0');
}

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function wrapS(v: number): number {
  const r = v % 1;
  return r < 0 ? r + 1 : r;
}

function sampleTrackCurveAt(s: number): number {
  const norm = wrapS(s);
  for (const seg of TRACK_CURVATURES) {
    if (norm >= seg.from && norm <= seg.to) {
      const mid = (seg.from + seg.to) * 0.5;
      const half = (seg.to - seg.from) * 0.5;
      const bell = Math.cos(((norm - mid) / half) * (Math.PI * 0.5));
      return seg.curve * Math.max(0, bell);
    }
  }
  return 0;
}

/**
 * Pseudo-3D OutRun-style HTML5 Canvas 2D racing fallback engine.
 * Activates automatically on Smart TVs where WebGL context creation fails or is disabled,
 * preserving the full RacingEngineHandle contract, mobile gyro steering, sound & telemetry.
 */
export function createRacing2dFallbackEngine(
  container: HTMLElement,
  callbacks: RacingEngineCallbacks = {},
  options: RacingEngineOptions = {}
): RacingEngineHandle {
  let activeCarSpec = getRacingCarSpec(options.initialCarId);
  let activeTrackSpec = getRacingTrackSpec(options.initialTrackId);
  let autoGasEnabled = Boolean(options.initialAutoGas);
  const canvas = document.createElement('canvas');
  const initialSize = fitGameCanvas(container.clientWidth || 1280, container.clientHeight || 720);
  canvas.width = initialSize.width;
  canvas.height = initialSize.height;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible');
  container.appendChild(canvas);
  const audio = new RacingSoundEngine();
  const TRACK_LENGTH_M = 1650;

  let destroyed = false;
  let rafId = 0;
  let cameraMode: RacingCameraMode = 'chase';
  let lastFrameMs = performance.now();
  let lastTelemetryEmitMs = 0;

  let playerS = 0.99;
  let playerLastS = 0.99;
  let playerPassedHalf = false;
  let playerLap = 1;
  let lateral = 0.35; // [-1.25 .. 1.25] normalized road half-width
  let headingOffset = 0;
  let speedMps = 0;
  let nitroPct = 100;
  let collisionFlash = 0;
  let raceState: 'countdown' | 'racing' | 'finished' = 'countdown';
  let countdownTimer = 3.2;
  let lastBeepStep = 4;
  let raceElapsedMs = 0;
  let currentLapStartMs = 0;
  let bestLapMs = 0;
  let lastCycleCameraToggle = false;
  let lastHornToggle = false;

  const keysState = {
    left: false,
    right: false,
    up: false,
    down: false,
    nitro: false,
    handbrake: false,
  };

  const gyroState: RacingGyroControlState & { expiresAt: number } = {
    steer: 0,
    throttle: 0,
    brake: 0,
    nitro: false,
    handbrake: false,
    expiresAt: 0,
  };
  const p2GyroState: RacingGyroControlState & { expiresAt: number } = {
    steer: 0,
    throttle: 0,
    brake: 0,
    nitro: false,
    handbrake: false,
    expiresAt: 0,
  };

  const rivals: FallbackRival[] = [1, 2, 3].map((idx) => ({
    s: 0.991 + idx * 0.002,
    lateral: idx % 2 === 0 ? -0.45 : 0.45,
    targetLateral: idx % 2 === 0 ? -0.4 : 0.4,
    speedMps: 0,
    basePace: idx === 1 ? 66 : idx === 2 ? 62 : 58,
    lap: 1,
    lastS: 0.991,
    passedHalf: false,
    primary: hexCss(RIVAL_LIVERIES[idx].primary),
    accent: hexCss(RIVAL_LIVERIES[idx].accent),
  }));

  function resetGrid(): void {
    playerS = 0.99;
    playerLastS = 0.99;
    playerPassedHalf = false;
    playerLap = 1;
    lateral = 0.35;
    headingOffset = 0;
    speedMps = 0;
    nitroPct = 100;
    collisionFlash = 0;
    raceState = 'countdown';
    countdownTimer = 3.2;
    lastBeepStep = 4;
    raceElapsedMs = 0;
    currentLapStartMs = 0;
    bestLapMs = 0;
    rivals.forEach((r, idx) => {
      r.s = 0.992 + idx * 0.002;
      r.lastS = r.s;
      r.passedHalf = false;
      r.lap = 1;
      r.speedMps = 0;
      r.lateral = idx % 2 === 0 ? -0.42 : 0.42;
      r.targetLateral = r.lateral;
    });
  }

  function computePosition(): number {
    const score = playerLap + playerS;
    let rank = 1;
    for (const r of rivals) {
      if (r.lap + r.s > score) rank += 1;
    }
    return rank;
  }

  function drawCarSprite(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    scale: number,
    primary: string,
    accent: string,
    steerSkew: number,
    boosting: boolean,
    braking: boolean
  ): void {
    const w = 136 * scale;
    const h = 68 * scale;
    c.save();
    c.translate(cx, cy);
    c.transform(1, 0, steerSkew * 0.14, 1, 0, 0);

    // Ground shadow
    c.fillStyle = 'rgba(0,0,0,0.52)';
    c.beginPath();
    c.ellipse(0, h * 0.38, w * 0.58, h * 0.24, 0, 0, Math.PI * 2);
    c.fill();

    // Rear slick tires
    c.fillStyle = '#090d16';
    c.fillRect(-w * 0.5, -h * 0.04, w * 0.17, h * 0.44);
    c.fillRect(w * 0.33, -h * 0.04, w * 0.17, h * 0.44);

    // Sculpted GT chassis gradient
    const bodyGrad = c.createLinearGradient(0, -h * 0.28, 0, h * 0.3);
    bodyGrad.addColorStop(0, accent);
    bodyGrad.addColorStop(0.28, primary);
    bodyGrad.addColorStop(1, '#0b1020');
    c.fillStyle = bodyGrad;
    c.beginPath();
    c.moveTo(-w * 0.4, h * 0.28);
    c.lineTo(-w * 0.34, -h * 0.14);
    c.lineTo(-w * 0.22, -h * 0.28);
    c.lineTo(w * 0.22, -h * 0.28);
    c.lineTo(w * 0.34, -h * 0.14);
    c.lineTo(w * 0.4, h * 0.28);
    c.closePath();
    c.fill();

    // Specular cockpit canopy
    const glassGrad = c.createLinearGradient(0, -h * 0.36, 0, -h * 0.1);
    glassGrad.addColorStop(0, 'rgba(186,230,253,0.55)');
    glassGrad.addColorStop(0.5, '#0f172a');
    glassGrad.addColorStop(1, '#020617');
    c.fillStyle = glassGrad;
    c.beginPath();
    c.moveTo(-w * 0.2, -h * 0.11);
    c.lineTo(-w * 0.14, -h * 0.35);
    c.lineTo(w * 0.14, -h * 0.35);
    c.lineTo(w * 0.2, -h * 0.11);
    c.closePath();
    c.fill();

    // Carbon GT rear wing + struts
    c.fillStyle = '#0f172a';
    c.fillRect(-w * 0.4, -h * 0.37, w * 0.8, h * 0.1);
    c.fillStyle = accent;
    c.fillRect(-w * 0.4, -h * 0.37, w * 0.8, h * 0.03);
    c.fillStyle = '#1e293b';
    c.fillRect(-w * 0.2, -h * 0.27, w * 0.05, h * 0.12);
    c.fillRect(w * 0.15, -h * 0.27, w * 0.05, h * 0.12);

    // Full-width LED taillight strip + carbon rear diffuser
    c.fillStyle = braking ? '#ff1e56' : '#dc2626';
    c.fillRect(-w * 0.32, h * 0.04, w * 0.64, h * 0.08);
    c.fillStyle = braking ? '#ffe4e6' : '#fca5a5';
    c.fillRect(-w * 0.26, h * 0.06, w * 0.52, h * 0.03);
    c.fillStyle = '#090d16';
    c.fillRect(-w * 0.25, h * 0.18, w * 0.5, h * 0.11);

    // Twin cyan nitro afterburners
    if (boosting) {
      c.fillStyle = '#22d3ee';
      c.beginPath();
      c.ellipse(-w * 0.13, h * 0.37, w * 0.065, h * (0.22 + Math.random() * 0.15), 0, 0, Math.PI * 2);
      c.ellipse(w * 0.13, h * 0.37, w * 0.065, h * (0.22 + Math.random() * 0.15), 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.ellipse(-w * 0.13, h * 0.32, w * 0.03, h * 0.1, 0, 0, Math.PI * 2);
      c.ellipse(w * 0.13, h * 0.32, w * 0.03, h * 0.1, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  function renderFrame(
    c: CanvasRenderingContext2D,
    curve: number,
    steerInput: number,
    boosting: boolean,
    brakeInput: number
  ): void {
    const w = canvas.width;
    const h = canvas.height;
    const horizon = Math.round(h * (cameraMode === 'far' ? 0.39 : 0.43));

    // Sky + stadium horizon gradient per active circuit
    const sky = c.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, activeTrackSpec.skyTop);
    sky.addColorStop(0.65, activeTrackSpec.skyMid);
    sky.addColorStop(1, activeTrackSpec.skyHorizon);
    c.fillStyle = sky;
    c.fillRect(0, 0, w, horizon);

    // Distant silhouette per active circuit
    const parallax = (-playerS * 900) % w;
    c.fillStyle =
      activeTrackSpec.id === 'desert'
        ? '#78350f'
        : activeTrackSpec.id === 'alpine'
        ? '#1e293b'
        : '#090d1f';
    for (let x = parallax - w; x < w * 2; x += 92) {
      const bh = 28 + ((Math.abs(Math.round(x * 13)) % 5) * 14);
      c.fillRect(x, horizon - bh, 64, bh);
    }

    // Terrain ground per active circuit
    const grassTop =
      activeTrackSpec.id === 'desert'
        ? '#b45309'
        : activeTrackSpec.id === 'coast'
        ? '#c29b61'
        : activeTrackSpec.id === 'neotokyo'
        ? '#0f172a'
        : '#064e3b';
    const grassBot =
      activeTrackSpec.id === 'desert'
        ? '#78350f'
        : activeTrackSpec.id === 'coast'
        ? '#0e7490'
        : activeTrackSpec.id === 'neotokyo'
        ? '#020617'
        : '#022c22';
    const grass = c.createLinearGradient(0, horizon, 0, h);
    grass.addColorStop(0, grassTop);
    grass.addColorStop(1, grassBot);
    c.fillStyle = grass;
    c.fillRect(0, horizon, w, h - horizon);

    // Pseudo-3D scanline stripes for smooth 60 FPS perspective depth
    const stripes = 36;
    const roadBottomHalf = w * 0.44;
    const roadTopHalf = w * 0.042;
    const phase = (playerS * 140) % 2;

    for (let i = 0; i < stripes; i += 1) {
      const t0 = i / stripes;
      const t1 = (i + 1) / stripes;
      const p0 = Math.pow(t0, 1.85);
      const p1 = Math.pow(t1, 1.85);
      const y0 = horizon + (h - horizon) * p0;
      const y1 = horizon + (h - horizon) * p1;

      const xShift0 = Math.pow(1 - p0, 2) * curve * (w * 0.16) - lateral * (w * 0.28) * p0;
      const xShift1 = Math.pow(1 - p1, 2) * curve * (w * 0.16) - lateral * (w * 0.28) * p1;
      const cx0 = w * 0.5 + xShift0;
      const cx1 = w * 0.5 + xShift1;
      const hw0 = roadTopHalf + (roadBottomHalf - roadTopHalf) * p0;
      const hw1 = roadTopHalf + (roadBottomHalf - roadTopHalf) * p1;

      const alt = Math.floor(i + phase) % 2 === 0;

      // Curbs
      c.fillStyle = alt ? hexCss(activeTrackSpec.curbPrimaryHex) : hexCss(activeTrackSpec.curbSecondaryHex);
      c.beginPath();
      c.moveTo(cx0 - hw0 * 1.12, y0);
      c.lineTo(cx0 + hw0 * 1.12, y0);
      c.lineTo(cx1 + hw1 * 1.12, y1);
      c.lineTo(cx1 - hw1 * 1.12, y1);
      c.closePath();
      c.fill();

      // Asphalt surface
      c.fillStyle = alt ? '#1b202d' : '#151a26';
      c.beginPath();
      c.moveTo(cx0 - hw0, y0);
      c.lineTo(cx0 + hw0, y0);
      c.lineTo(cx1 + hw1, y1);
      c.lineTo(cx1 - hw1, y1);
      c.closePath();
      c.fill();

      // Center lane dash
      if (alt) {
        c.fillStyle = 'rgba(248, 250, 252, 0.72)';
        c.beginPath();
        c.moveTo(cx0 - hw0 * 0.03, y0);
        c.lineTo(cx0 + hw0 * 0.03, y0);
        c.lineTo(cx1 + hw1 * 0.03, y1);
        c.lineTo(cx1 - hw1 * 0.03, y1);
        c.closePath();
        c.fill();
      }
    }

    // Draw visible ahead rivals sorted far-to-near
    const visibleRivals = rivals
      .map((r) => {
        let rel = r.s - playerS;
        if (rel < -0.5) rel += 1;
        if (rel > 0.5) rel -= 1;
        return { r, rel };
      })
      .filter((it) => it.rel > 0.001 && it.rel < 0.075)
      .sort((a, b) => b.rel - a.rel);

    for (const it of visibleRivals) {
      const depth = clampNum(1 - it.rel / 0.075, 0.05, 1);
      const persp = Math.pow(depth, 1.85);
      const ry = horizon + (h - horizon) * persp;
      const roadCenter = w * 0.5 + Math.pow(1 - persp, 2) * curve * (w * 0.16) - lateral * (w * 0.28) * persp;
      const rw = roadTopHalf + (roadBottomHalf - roadTopHalf) * persp;
      const rx = roadCenter + it.r.lateral * rw * 0.75;
      drawCarSprite(c, rx, ry - 12 * depth, 0.26 + depth * 0.85, it.r.primary, it.r.accent, 0, false, false);
    }

    // Draw player GT car
    if (cameraMode !== 'hood') {
      const carScale = cameraMode === 'far' ? 0.92 : 1.12;
      drawCarSprite(
        c,
        w * 0.5 + headingOffset * 28,
        h * 0.82,
        carScale,
        activeCarSpec.cssColor,
        activeCarSpec.cssAccent,
        -steerInput,
        boosting,
        brakeInput > 0.1
      );
    }

    // Subtle TV 2.5D-engine badge & countdown banner (honest rendering mode)
    c.font = '700 13px sans-serif';
    c.textAlign = 'left';
    c.fillStyle = 'rgba(203, 213, 225, 0.86)';
    c.fillText(`MOTOR 2.5D · ${activeTrackSpec.shortName.toUpperCase()} · ${activeCarSpec.name}`, 20, 28);

    if (raceState === 'countdown') {
      const countNum = Math.max(1, Math.ceil(countdownTimer));
      c.font = '900 72px sans-serif';
      c.textAlign = 'center';
      c.fillStyle = countNum === 1 ? '#4ade80' : '#facc15';
      c.fillText(String(countNum), w * 0.5, h * 0.36);
    }
  }

  function stepAndDraw(nowMs: number): void {
    if (destroyed) return;
    rafId = window.requestAnimationFrame(stepAndDraw);

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    if (raceState === 'countdown') {
      countdownTimer -= dt;
      const step = Math.ceil(countdownTimer);
      if (step < lastBeepStep && step >= 1 && step <= 3) {
        lastBeepStep = step;
        audio.playCountdownBeep(false);
      }
      if (countdownTimer <= 0) {
        raceState = 'racing';
        audio.playCountdownBeep(true);
      }
    } else if (raceState === 'racing') {
      raceElapsedMs += dt * 1000;
    }

    const gyroActive = nowMs < gyroState.expiresAt;
    let steerInput = (keysState.right ? 1 : 0) - (keysState.left ? 1 : 0);
    let throttleInput = keysState.up ? 1 : 0;
    let brakeInput = keysState.down ? 1 : 0;
    let nitroWanted = keysState.nitro;
    let handbrakeWanted = keysState.handbrake;

    if (gyroActive) {
      if (Math.abs(gyroState.steer) > 0.01 || steerInput === 0) {
        steerInput = clampNum(gyroState.steer + steerInput * 0.5, -1, 1);
      }
      throttleInput = Math.max(throttleInput, gyroState.throttle);
      brakeInput = Math.max(brakeInput, gyroState.brake);
      nitroWanted = nitroWanted || gyroState.nitro;
      handbrakeWanted = handbrakeWanted || gyroState.handbrake;
    }

    if (raceState === 'countdown') {
      throttleInput = 0;
      brakeInput = 0;
      nitroWanted = false;
    } else if (raceState === 'finished') {
      throttleInput = 0.25;
      brakeInput = 0;
      nitroWanted = false;
    }

    const offroad = Math.abs(lateral) > 0.96;
    if (autoGasEnabled && brakeInput < 0.1 && raceState === 'racing') {
      throttleInput = Math.max(throttleInput, 0.92);
    }
    const nitroUsing = raceState === 'racing' && nitroWanted && nitroPct > 2;
    if (nitroUsing) nitroPct = Math.max(0, nitroPct - activeCarSpec.nitroBurn * dt);
    else nitroPct = Math.min(100, nitroPct + (offroad ? 4 : 9.5) * dt);

    const topSpeed = offroad
      ? activeCarSpec.offroadSpeed
      : nitroUsing
      ? activeCarSpec.boostTopSpeed
      : activeCarSpec.topSpeed;
    const accel = nitroUsing ? activeCarSpec.accel * 1.55 : activeCarSpec.accel;
    if (throttleInput > 0) speedMps += throttleInput * accel * dt;
    if (brakeInput > 0) speedMps -= brakeInput * (speedMps > 2 ? 48 : 18) * dt;
    speedMps -= speedMps * (offroad ? 2.1 : 0.48) * dt;
    if (throttleInput === 0 && brakeInput === 0 && Math.abs(speedMps) < 0.6) speedMps = 0;
    speedMps = clampNum(speedMps, -16, topSpeed);

    const curve = sampleTrackCurveAt(playerS);
    const steerGain = (handbrakeWanted ? 1.55 : 1.15) * clampNum(Math.abs(speedMps) / 28, 0.2, 1);
    lateral += steerInput * steerGain * dt - curve * (speedMps / 78) * 0.58 * dt;
    if (Math.abs(lateral) > 1.24) {
      lateral = clampNum(lateral, -1.24, 1.24);
      speedMps *= 0.85;
      collisionFlash = Math.min(1, Math.abs(speedMps) / 70);
    } else {
      collisionFlash = Math.max(0, collisionFlash - dt * 3);
    }
    headingOffset += (steerInput * 0.9 - headingOffset) * Math.min(1, dt * 8);

    playerLastS = playerS;
    playerS = wrapS(playerS + (speedMps * dt) / TRACK_LENGTH_M);
    if (playerS > 0.4 && playerS < 0.65) playerPassedHalf = true;
    if (playerLastS > 0.85 && playerS < 0.15 && playerPassedHalf && raceState === 'racing') {
      playerPassedHalf = false;
      const lapDuration = raceElapsedMs - currentLapStartMs;
      if (lapDuration > 5000 && (bestLapMs === 0 || lapDuration < bestLapMs)) bestLapMs = lapDuration;
      currentLapStartMs = raceElapsedMs;
      if (playerLap < TOTAL_RACE_LAPS) {
        playerLap += 1;
        audio.playLapChime(false);
      } else {
        raceState = 'finished';
        audio.playLapChime(true);
        callbacks.onFinish?.({
          position: computePosition(),
          totalTimeMs: Math.round(raceElapsedMs),
          bestLapMs: Math.round(bestLapMs || lapDuration),
        });
      }
    }

    for (let ri = 0; ri < rivals.length; ri += 1) {
      const r = rivals[ri];
      if (raceState !== 'countdown') {
        if (ri === 0 && nowMs < p2GyroState.expiresAt) {
          const p2Boost = p2GyroState.nitro ? 92 : 78;
          const targetSpd = p2GyroState.throttle > 0.05 ? p2Boost : p2GyroState.brake > 0.05 ? 18 : 34;
          r.speedMps += (targetSpd - r.speedMps) * Math.min(1, dt * 3.5);
          r.lateral = clampNum(r.lateral + p2GyroState.steer * dt * 1.4, -1.2, 1.2);
          r.targetLateral = r.lateral;
        } else {
          const gap = playerLap + playerS - (r.lap + r.s);
          const targetSpd = Math.max(44, r.basePace + clampNum(gap * 11, -8, 12));
          r.speedMps += (targetSpd - r.speedMps) * Math.min(1, dt * 2.2);
          if (Math.random() < 0.015) r.targetLateral = (Math.random() - 0.5) * 1.1;
          r.lateral += (r.targetLateral - r.lateral) * Math.min(1, dt * 1.6);
        }
        r.lastS = r.s;
        r.s = wrapS(r.s + (r.speedMps * dt) / TRACK_LENGTH_M);
        if (r.s > 0.4 && r.s < 0.65) r.passedHalf = true;
        if (r.lastS > 0.85 && r.s < 0.15 && r.passedHalf) {
          r.passedHalf = false;
          r.lap += 1;
        }
      }
    }

    if (ctx) {
      renderFrame(ctx, curve, steerInput, nitroUsing, brakeInput);
    }

    const speedKmh = Math.max(0, Math.round(Math.abs(speedMps) * 3.6));
    const gear = Math.min(7, Math.max(1, Math.floor(speedKmh / 48) + 1));
    const rpmPct = speedKmh < 4 ? 14 : Math.min(99, 28 + ((speedKmh % 48) / 48) * 66 + (nitroUsing ? 6 : 0));
    audio.updateFrame(rpmPct, throttleInput, Math.abs(steerInput) * 0.4, nitroUsing);

    if (nowMs - lastTelemetryEmitMs >= 50) {
      lastTelemetryEmitMs = nowMs;
      callbacks.onTelemetry?.({
        speedKmh,
        rpmPct: Math.round(rpmPct),
        gear: speedMps < -1 ? 0 : gear,
        lap: playerLap,
        totalLaps: TOTAL_RACE_LAPS,
        position: computePosition(),
        totalCars: rivals.length + 1,
        nitroPct: Math.round(nitroPct),
        collisionImpact: Number(collisionFlash.toFixed(2)),
        offroad,
        raceState,
        countdownValue: Math.max(0, Math.ceil(countdownTimer)),
        lapTimeMs: Math.round(Math.max(0, raceElapsedMs - currentLapStartMs)),
        bestLapMs: Math.round(bestLapMs),
        totalTimeMs: Math.round(raceElapsedMs),
        cameraMode,
        wrongWay: speedMps < -3,
        carId: activeCarSpec.id,
        trackId: activeTrackSpec.id,
        autoGas: autoGasEnabled,
      });
    }
  }

  const handleResize = () => {
    if (destroyed) return;
    const size = fitGameCanvas(container.clientWidth || window.innerWidth || 1280, container.clientHeight || window.innerHeight || 720);
    if (canvas.width !== size.width) canvas.width = size.width;
    if (canvas.height !== size.height) canvas.height = size.height;
  };
  window.addEventListener('resize', handleResize);
  const ro =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(handleResize)
      : null;
  if (ro) ro.observe(container);

  const unlockAudioHandler = () => audio.unlock();
  window.addEventListener('pointerdown', unlockAudioHandler, { passive: true });
  window.addEventListener('keydown', unlockAudioHandler, { passive: true });

  resetGrid();
  rafId = window.requestAnimationFrame(stepAndDraw);

  return {
    renderMode: 'canvas',
    setGyroInput: (input, expiresInMs = 950, playerSlot) => {
      audio.unlock();
      const targetSlot = playerSlot ?? input.playerSlot ?? 1;
      const targetGyro = targetSlot === 2 ? p2GyroState : gyroState;
      if (typeof input.steer === 'number') targetGyro.steer = clampNum(input.steer, -1, 1);
      if (typeof input.throttle === 'number') targetGyro.throttle = clampNum(input.throttle, 0, 1);
      if (typeof input.brake === 'number') targetGyro.brake = clampNum(input.brake, 0, 1);
      if (typeof input.nitro === 'boolean') targetGyro.nitro = input.nitro;
      if (typeof input.handbrake === 'boolean') targetGyro.handbrake = input.handbrake;
      if (targetSlot === 1 && input.cameraCycle && !lastCycleCameraToggle) {
        const order: RacingCameraMode[] = ['chase', 'hood', 'far'];
        cameraMode = order[(order.indexOf(cameraMode) + 1) % order.length];
      }
      if (targetSlot === 1 && input.carSelect && input.carSelect !== 'next' && input.carSelect !== 'prev') {
        activeCarSpec = getRacingCarSpec(input.carSelect);
      }
      if (targetSlot === 1 && input.trackSelect && input.trackSelect !== 'next' && input.trackSelect !== 'prev') {
        activeTrackSpec = getRacingTrackSpec(input.trackSelect);
        resetGrid();
      }
      if (targetSlot === 1) lastCycleCameraToggle = Boolean(input.cameraCycle);
      if (input.horn && !lastHornToggle) audio.playHorn();
      lastHornToggle = Boolean(input.horn);
      targetGyro.expiresAt = performance.now() + expiresInMs;
    },
    setKeyboardState: (keys) => {
      audio.unlock();
      if (typeof keys.left === 'boolean') keysState.left = keys.left;
      if (typeof keys.right === 'boolean') keysState.right = keys.right;
      if (typeof keys.up === 'boolean') keysState.up = keys.up;
      if (typeof keys.down === 'boolean') keysState.down = keys.down;
      if (typeof keys.nitro === 'boolean') keysState.nitro = keys.nitro;
      if (typeof keys.handbrake === 'boolean') keysState.handbrake = keys.handbrake;
    },
    setPlayerCar: (carId: RacingCarId) => {
      activeCarSpec = getRacingCarSpec(carId);
    },
    getPlayerCar: () => activeCarSpec.id,
    setTrack: (trackId: RacingTrackId) => {
      activeTrackSpec = getRacingTrackSpec(trackId);
      resetGrid();
      return activeTrackSpec.id;
    },
    getTrack: () => activeTrackSpec.id,
    setAutoGas: (enabled: boolean) => {
      autoGasEnabled = Boolean(enabled);
      return autoGasEnabled;
    },
    getAutoGas: () => autoGasEnabled,
    cycleCamera: () => {
      audio.unlock();
      const order: RacingCameraMode[] = ['chase', 'hood', 'far'];
      cameraMode = order[(order.indexOf(cameraMode) + 1) % order.length];
      return cameraMode;
    },
    resetRace: () => {
      audio.unlock();
      resetGrid();
    },
    setMuted: (muted: boolean) => audio.setMuted(muted),
    isMuted: () => audio.isMuted(),
    triggerHorn: () => audio.playHorn(),
    destroy: () => {
      destroyed = true;
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointerdown', unlockAudioHandler);
      window.removeEventListener('keydown', unlockAudioHandler);
      audio.destroy();
      if (canvas.parentNode === container) container.removeChild(canvas);
    },
  };
}
