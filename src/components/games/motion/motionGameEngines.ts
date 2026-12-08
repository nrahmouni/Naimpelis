import { motionAudio } from './motionAudio';
import {
  MOTION_GAMES_CATALOG,
  PICTIONARY_PROMPTS,
  type BladeThemeId,
  type MotionGameId,
  type MotionHudSnapshot,
  type MotionTrackingFrame,
  type TrackedFace,
  type TrackedHand,
} from './motionTypes';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

interface TrailPoint {
  x: number;
  y: number;
  age: number;
}

interface FruitItem {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  vRot: number;
  kind: 'watermelon' | 'orange' | 'kiwi' | 'strawberry' | 'pineapple' | 'golden' | 'bomb';
  rindColor: string;
  fleshColor: string;
  label: string;
  sliced: boolean;
}

interface FruitHalf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  vRot: number;
  rindColor: string;
  fleshColor: string;
  side: -1 | 1;
  alpha: number;
}

interface DrawStroke {
  color: string;
  size: number;
  points: Array<{ x: number; y: number }>;
}

interface EatItem {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  emoji: string;
  kind: 'good' | 'golden' | 'bomb';
  points: number;
  wobblePhase: number;
  rot: number;
}

interface BeatOrb {
  id: number;
  x: number;
  y: number;
  radius: number;
  age: number;
  duration: number;
  side: 'left' | 'right' | 'any';
  color: string;
  hit: boolean;
}

interface SoapBubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hue: number;
  wobble: number;
}

const FRUIT_PRESETS: Array<
  Pick<FruitItem, 'kind' | 'rindColor' | 'fleshColor' | 'label' | 'radius'>
> = [
  { kind: 'watermelon', rindColor: '#16A34A', fleshColor: '#F43F5E', label: '🍉', radius: 44 },
  { kind: 'orange', rindColor: '#EA580C', fleshColor: '#FB923C', label: '🍊', radius: 36 },
  { kind: 'kiwi', rindColor: '#854D0E', fleshColor: '#84CC16', label: '🥝', radius: 34 },
  { kind: 'strawberry', rindColor: '#BE123C', fleshColor: '#FB7185', label: '🍓', radius: 33 },
  { kind: 'pineapple', rindColor: '#CA8A04', fleshColor: '#FACC15', label: '🍍', radius: 40 },
];

const EAT_GOOD_PRESETS = [
  { emoji: '🍕', points: 25 },
  { emoji: '🍔', points: 30 },
  { emoji: '🍣', points: 35 },
  { emoji: '🌮', points: 25 },
  { emoji: '🍩', points: 20 },
  { emoji: '🍓', points: 20 },
];

export const DRAW_PALETTE_COLORS = [
  '#22D3EE',
  '#F43F5E',
  '#FACC15',
  '#4ADE80',
  '#A855F7',
  '#FFFFFF',
];

function segCircleHit(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  r: number
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.0001) return Math.hypot(cx - ax, cy - ay) <= r;
  let t = ((cx - ax) * dx + (cy - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const px = ax + t * dx;
  const py = ay + t * dy;
  return Math.hypot(cx - px, cy - py) <= r;
}

export class MotionArenaGameEngine {
  private gameId: MotionGameId = 'fruit';
  private phase: MotionHudSnapshot['phase'] = 'lobby';
  private bladeTheme: BladeThemeId = 'cyan';

  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private comboTimer = 0;
  private lives = 3;
  private maxLives = 3;
  private timeLeftSec = 60;
  private hits = 0;
  private misses = 0;
  private caloriesEst = 0;

  private bannerText: string | null = null;
  private bannerTimer = 0;
  private hitStopTimer = 0;
  private slowMoTimer = 0;
  private shakeIntensity = 0;
  private redFlashAlpha = 0;
  private peakPhotoDataUrl: string | null = null;
  private peakPhotoScore = 0;

  private nextId = 1;
  private spawnTimer = 0;

  // Entities
  private fruits: FruitItem[] = [];
  private halves: FruitHalf[] = [];
  private eatItems: EatItem[] = [];
  private beatOrbs: BeatOrb[] = [];
  private bubbles: SoapBubble[] = [];
  private particles: Particle[] = [];
  private texts: FloatingText[] = [];
  private trails = new Map<string, TrailPoint[]>();

  // Air Draw state
  private strokes: DrawStroke[] = [];
  private activeStrokes = new Map<string, DrawStroke>();
  private activeColor = DRAW_PALETTE_COLORS[0];
  private brushSize = 10;
  private pictionaryIndex = 0;
  private paletteHoverId: string | null = null;
  private paletteHoverProgress = 0;

  // Hands-free hover state for game-over replay button
  private replayHoverProgress = 0;

  constructor(private onCapturePeak?: () => string | null) {}

  setGame(gameId: MotionGameId, autoStart = false) {
    this.gameId = gameId;
    this.resetRoundState(autoStart ? 'playing' : 'lobby');
  }

  setBladeTheme(theme: BladeThemeId) {
    this.bladeTheme = theme;
  }

  setDrawColor(color: string) {
    this.activeColor = color;
  }

  setBrushSize(size: number) {
    this.brushSize = Math.max(4, Math.min(28, size));
  }

  clearDrawing() {
    this.strokes = [];
    this.activeStrokes.clear();
    motionAudio.playUiConfirm();
  }

  nextPictionaryPrompt() {
    this.pictionaryIndex = (this.pictionaryIndex + 1) % PICTIONARY_PROMPTS.length;
    this.strokes = [];
    this.activeStrokes.clear();
    motionAudio.playUiConfirm();
  }

  startGame() {
    this.resetRoundState('playing');
    motionAudio.playUiConfirm();
  }

  togglePause() {
    if (this.phase === 'playing') this.phase = 'paused';
    else if (this.phase === 'paused') this.phase = 'playing';
  }

  getHudSnapshot(): MotionHudSnapshot {
    return {
      score: Math.round(this.score),
      combo: this.combo,
      maxCombo: this.maxCombo,
      lives: this.lives,
      maxLives: this.maxLives,
      timeLeftSec: Math.max(0, Math.ceil(this.timeLeftSec)),
      phase: this.phase,
      gameId: this.gameId,
      activeColor: this.activeColor,
      brushSize: this.brushSize,
      pictionaryPrompt: PICTIONARY_PROMPTS[this.pictionaryIndex],
      bannerText: this.bannerText,
      peakPhotoDataUrl: this.peakPhotoDataUrl,
      stats: {
        hits: this.hits,
        misses: this.misses,
        caloriesEst: Number(this.caloriesEst.toFixed(1)),
      },
    };
  }

  private resetRoundState(targetPhase: MotionHudSnapshot['phase']) {
    const meta =
      MOTION_GAMES_CATALOG.find((g) => g.id === this.gameId) || MOTION_GAMES_CATALOG[0];
    this.phase = targetPhase;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.maxLives = this.gameId === 'beat' ? 5 : 3;
    this.lives = this.maxLives;
    this.timeLeftSec = meta.durationSec;
    this.hits = 0;
    this.misses = 0;
    this.caloriesEst = 0;
    this.spawnTimer = 0.4;
    this.bannerText = null;
    this.bannerTimer = 0;
    this.hitStopTimer = 0;
    this.slowMoTimer = 0;
    this.shakeIntensity = 0;
    this.redFlashAlpha = 0;
    this.peakPhotoDataUrl = null;
    this.peakPhotoScore = 0;
    this.replayHoverProgress = 0;

    this.fruits = [];
    this.halves = [];
    this.eatItems = [];
    this.beatOrbs = [];
    this.bubbles = [];
    this.particles = [];
    this.texts = [];
    this.trails.clear();
    this.activeStrokes.clear();
    if (this.gameId !== 'draw') {
      this.strokes = [];
    }
  }

  private showBanner(text: string, sec = 1.4) {
    this.bannerText = text;
    this.bannerTimer = sec;
  }

  private spawnBurst(x: number, y: number, color: string, count = 18, speedScale = 1) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (80 + Math.random() * 290) * speedScale;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        radius: 3 + Math.random() * 6,
        color,
        alpha: 1,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.4,
        gravity: 520,
      });
    }
  }

  private addText(x: number, y: number, text: string, color: string, scale = 1) {
    this.texts.push({ x, y, text, color, scale, life: 0, maxLife: 0.95 });
  }

  private maybeCapturePeakMoment(weight: number) {
    if (!this.onCapturePeak) return;
    if (weight > this.peakPhotoScore && weight >= 3) {
      this.peakPhotoScore = weight;
      const snap = this.onCapturePeak();
      if (snap) this.peakPhotoDataUrl = snap;
    }
  }

  private triggerGameOver() {
    this.phase = 'gameover';
    motionAudio.playGameOver();
    if (!this.peakPhotoDataUrl && this.onCapturePeak) {
      this.peakPhotoDataUrl = this.onCapturePeak();
    }
  }

  stepAndRender(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    rawDt: number,
    tracking: MotionTrackingFrame
  ) {
    const dtClamped = Math.min(0.05, Math.max(0.001, rawDt));

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dtClamped);
    }
    const timeScale =
      this.hitStopTimer > 0 ? 0.15 : this.slowMoTimer > 0 ? 0.48 : 1.0;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - dtClamped);
    }
    const dt = dtClamped * timeScale;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dtClamped;
      if (this.bannerTimer <= 0) this.bannerText = null;
    }
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dtClamped * 34);
    }
    if (this.redFlashAlpha > 0) {
      this.redFlashAlpha = Math.max(0, this.redFlashAlpha - dtClamped * 2.2);
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dtClamped;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    // Calorie & activity estimation from real hand motion
    for (const h of tracking.hands) {
      if (h.speed > 0.45 && this.phase === 'playing') {
        this.caloriesEst += h.speed * dtClamped * 0.08;
      }
    }

    // Update hand ribbon trails
    this.updateHandTrails(tracking.hands, width, height, dtClamped);

    ctx.save();
    ctx.clearRect(0, 0, width, height);

    if (this.shakeIntensity > 0.3) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity;
      const sy = (Math.random() - 0.5) * this.shakeIntensity;
      ctx.translate(sx, sy);
    }

    // Timed countdown
    const meta = MOTION_GAMES_CATALOG.find((g) => g.id === this.gameId);
    if (this.phase === 'playing' && meta?.isTimed) {
      this.timeLeftSec -= dtClamped;
      if (this.timeLeftSec <= 0) {
        this.timeLeftSec = 0;
        this.triggerGameOver();
      }
    }

    // Dispatch active game mode
    if (this.gameId === 'fruit') {
      this.stepFruitGame(ctx, width, height, dt, dtClamped, tracking);
    } else if (this.gameId === 'draw') {
      this.stepAirDrawGame(ctx, width, height, dtClamped, tracking);
    } else if (this.gameId === 'eat') {
      this.stepEatRainGame(ctx, width, height, dt, dtClamped, tracking);
    } else if (this.gameId === 'beat') {
      this.stepBeatPunchGame(ctx, width, height, dt, dtClamped, tracking);
    } else if (this.gameId === 'sandbox') {
      this.stepMagicSandbox(ctx, width, height, dtClamped, tracking);
    }

    // Draw particles & floating callouts
    this.stepAndRenderParticles(ctx, dt);
    this.stepAndRenderTexts(ctx, dtClamped);

    // Draw tracked hands + AR crowns on top
    this.renderHandCursorsAndTrails(ctx, width, height, tracking.hands);
    if (this.gameId === 'eat' || this.gameId === 'sandbox' || this.combo >= 3) {
      this.renderFaceArOverlays(ctx, width, height, tracking.faces, this.gameId === 'sandbox');
    }

    // Hands-free air-hover replay ring on gameover
    if (this.phase === 'gameover') {
      this.renderHandsFreeReplayZone(ctx, width, height, dtClamped, tracking.hands);
    }

    // Danger red flash
    if (this.redFlashAlpha > 0.01) {
      ctx.fillStyle = `rgba(244, 63, 94, ${this.redFlashAlpha.toFixed(3)})`;
      ctx.fillRect(-20, -20, width + 40, height + 40);
    }

    ctx.restore();
  }

  private updateHandTrails(
    hands: TrackedHand[],
    width: number,
    height: number,
    dt: number
  ) {
    const activeIds = new Set<string>();
    for (const h of hands) {
      activeIds.add(h.id);
      const x = h.indexTip.x * width;
      const y = h.indexTip.y * height;
      let pts = this.trails.get(h.id);
      if (!pts) {
        pts = [];
        this.trails.set(h.id, pts);
      }
      pts.push({ x, y, age: 0 });
      if (pts.length > 18) pts.shift();

      if (this.gameId === 'fruit' && this.phase === 'playing' && h.speed > 1.35) {
        motionAudio.playWhoosh(h.speed);
      }
    }

    for (const [id, pts] of this.trails.entries()) {
      for (const p of pts) p.age += dt;
      while (pts.length > 0 && pts[0].age > 0.24) pts.shift();
      if (pts.length === 0 && !activeIds.has(id)) {
        this.trails.delete(id);
      }
    }
  }

  private getBladeColor(handedness: 'Left' | 'Right', idx: number): string {
    if (this.bladeTheme === 'solar') return '#F59E0B';
    if (this.bladeTheme === 'emerald') return '#10B981';
    if (this.bladeTheme === 'rainbow') {
      const hue = (performance.now() * 0.28 + idx * 14) % 360;
      return `hsl(${hue}, 95%, 60%)`;
    }
    return handedness === 'Left' ? '#22D3EE' : '#F43F5E';
  }

  private renderHandCursorsAndTrails(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    hands: TrackedHand[]
  ) {
    // 1. Katana / energy trails
    for (const h of hands) {
      const pts = this.trails.get(h.id);
      if (pts && pts.length >= 2 && (this.gameId === 'fruit' || this.gameId === 'sandbox' || this.gameId === 'beat')) {
        for (let i = 1; i < pts.length; i++) {
          const prev = pts[i - 1];
          const curr = pts[i];
          const t = i / pts.length;
          const color = this.getBladeColor(h.handedness, i);
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = color;
          ctx.lineCap = 'round';
          ctx.lineWidth = Math.max(2, t * 18);
          ctx.shadowColor = color;
          ctx.shadowBlur = 16;
          ctx.globalAlpha = t * 0.88;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(1, t * 6);
          ctx.globalAlpha = t * 0.95;
          ctx.stroke();
          ctx.restore();
        }
      }

      // 2. Crisp hand pointer reticle
      const hx = h.indexTip.x * width;
      const hy = h.indexTip.y * height;
      const color =
        this.gameId === 'draw'
          ? this.activeColor
          : h.handedness === 'Left'
            ? '#22D3EE'
            : '#F43F5E';

      ctx.save();
      ctx.beginPath();
      const ringR = h.gesture === 'pinch' ? 14 : h.gesture === 'fist' ? 24 : 20;
      ctx.arc(hx, hy, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = h.gesture === 'pinch' ? 4 : 3;
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(hx, hy, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      // Show subtle gesture aura on fire
      if (this.combo >= 4 && this.phase === 'playing') {
        ctx.beginPath();
        ctx.arc(hx, hy, ringR + 8 + Math.sin(performance.now() * 0.02) * 3, 0, Math.PI * 2);
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.7;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private renderFaceArOverlays(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    faces: TrackedFace[],
    showVisor: boolean
  ) {
    for (const face of faces) {
      const fx = face.foreheadTop.x * width;
      const fy = face.foreheadTop.y * height;
      const crownW = Math.max(54, face.faceWidth * width * 0.85);
      const crownH = crownW * 0.52;

      // Golden Crown floating above head
      if (this.combo >= 3 || showVisor) {
        ctx.save();
        ctx.translate(fx, fy - crownH * 0.45);
        ctx.rotate(face.headRollRad);
        ctx.beginPath();
        ctx.moveTo(-crownW * 0.5, crownH * 0.5);
        ctx.lineTo(-crownW * 0.45, -crownH * 0.25);
        ctx.lineTo(-crownW * 0.18, crownH * 0.1);
        ctx.lineTo(0, -crownH * 0.5);
        ctx.lineTo(crownW * 0.18, crownH * 0.1);
        ctx.lineTo(crownW * 0.45, -crownH * 0.25);
        ctx.lineTo(crownW * 0.5, crownH * 0.5);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, -crownH * 0.5, 0, crownH * 0.5);
        grad.addColorStop(0, '#FEF08A');
        grad.addColorStop(0.55, '#F59E0B');
        grad.addColorStop(1, '#B45309');
        ctx.fillStyle = grad;
        ctx.shadowColor = '#F59E0B';
        ctx.shadowBlur = 18;
        ctx.fill();
        ctx.strokeStyle = '#FFFBEB';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // Sleek Neon Visor in Sandbox mode
      if (showVisor) {
        const lx = face.leftEye.x * width;
        const ly = face.leftEye.y * height;
        const rx = face.rightEye.x * width;
        const ry = face.rightEye.y * height;
        const midX = (lx + rx) / 2;
        const midY = (ly + ry) / 2;
        const eyeDist = Math.max(40, Math.hypot(rx - lx, ry - ly));

        ctx.save();
        ctx.translate(midX, midY);
        ctx.rotate(face.headRollRad);
        const vw = eyeDist * 2.15;
        const vh = eyeDist * 0.58;
        ctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 3;
        ctx.shadowColor = '#22D3EE';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.roundRect(-vw / 2, -vh / 2, vw, vh, 12);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // =========================================================================
  // GAME 1: KATANA FRUTA NEÓN
  // =========================================================================
  private stepFruitGame(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dt: number,
    dtReal: number,
    tracking: MotionTrackingFrame
  ) {
    const gravity = height * 0.92;

    if (this.phase === 'playing') {
      this.spawnTimer -= dtReal;
      if (this.spawnTimer <= 0) {
        const waveCount = Math.random() < 0.3 ? 3 : Math.random() < 0.65 ? 2 : 1;
        for (let w = 0; w < waveCount; w++) {
          const isBomb = Math.random() < 0.16 && this.hits > 3;
          const isGolden = !isBomb && Math.random() < 0.1;
          const preset = FRUIT_PRESETS[Math.floor(Math.random() * FRUIT_PRESETS.length)];
          const startX = width * (0.15 + Math.random() * 0.7);
          const targetCenterOffset = (width * 0.5 - startX) * (0.28 + Math.random() * 0.35);
          const launchVy = -(height * (0.86 + Math.random() * 0.26));

          this.fruits.push({
            id: this.nextId++,
            x: startX,
            y: height + 45 + w * 28,
            vx: targetCenterOffset + (Math.random() - 0.5) * 140,
            vy: launchVy,
            radius: isGolden ? 38 : isBomb ? 37 : preset.radius * (width / 1180 + 0.35) * 0.75,
            rotation: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 5.2,
            kind: isBomb ? 'bomb' : isGolden ? 'golden' : preset.kind,
            rindColor: isBomb ? '#18181B' : isGolden ? '#F59E0B' : preset.rindColor,
            fleshColor: isBomb ? '#EF4444' : isGolden ? '#FEF08A' : preset.fleshColor,
            label: isBomb ? '💣' : isGolden ? '⭐' : preset.label,
            sliced: false,
          });
        }
        const tempoBoost = Math.min(0.45, this.hits * 0.008);
        this.spawnTimer = Math.max(0.55, 1.32 - tempoBoost + Math.random() * 0.35);
      }
    }

    // Check blade collisions using trailing hand segments
    for (const f of this.fruits) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy += gravity * dt;
      f.rotation += f.vRot * dt;

      if (this.phase === 'playing' && !f.sliced) {
        let hit = false;
        for (const h of tracking.hands) {
          const pts = this.trails.get(h.id);
          const currX = h.indexTip.x * width;
          const currY = h.indexTip.y * height;
          const prev = pts && pts.length >= 2 ? pts[pts.length - 2] : { x: currX, y: currY };
          if (segCircleHit(prev.x, prev.y, currX, currY, f.x, f.y, f.radius * 1.25)) {
            hit = true;
            break;
          }
        }
        if (hit) {
          f.sliced = true;
          if (f.kind === 'bomb') {
            this.lives = Math.max(0, this.lives - 1);
            this.combo = 0;
            this.misses += 1;
            this.shakeIntensity = 26;
            this.redFlashAlpha = 0.52;
            this.hitStopTimer = 0.09;
            motionAudio.playBomb();
            this.spawnBurst(f.x, f.y, '#EF4444', 32, 1.45);
            this.spawnBurst(f.x, f.y, '#F59E0B', 20, 1.2);
            this.addText(f.x, f.y - 20, '¡BOMBA! -1 ❤️', '#F43F5E', 1.35);
            if (this.lives <= 0) this.triggerGameOver();
          } else {
            this.hits += 1;
            this.combo += 1;
            this.maxCombo = Math.max(this.maxCombo, this.combo);
            this.comboTimer = 1.75;
            const mult = Math.min(5, 1 + Math.floor(this.combo / 3));
            const basePts = f.kind === 'golden' ? 60 : 15;
            const gained = basePts * mult;
            this.score += gained;

            if (f.kind === 'golden') {
              this.slowMoTimer = 2.4;
              this.showBanner('¡CÁMARA LENTA x3!', 1.6);
            } else if (this.combo >= 4 && this.combo % 3 === 0) {
              this.showBanner(`¡RACHA x${this.combo}!`, 1.2);
            }

            this.hitStopTimer = f.kind === 'golden' ? 0.055 : 0.02;
            this.shakeIntensity = Math.min(14, 4 + this.combo * 1.2);
            motionAudio.playSlice(this.combo, f.kind === 'golden');
            this.spawnBurst(f.x, f.y, f.fleshColor, f.kind === 'golden' ? 28 : 18, 1.15);
            this.addText(
              f.x,
              f.y - 16,
              this.combo >= 3 ? `+${gained}  x${this.combo}` : `+${gained}`,
              f.kind === 'golden' ? '#FDE047' : '#FFFFFF',
              this.combo >= 3 ? 1.25 : 1.0
            );
            this.maybeCapturePeakMoment(this.combo + (f.kind === 'golden' ? 4 : 0));

            // Spawn two physical halves flying apart
            for (const side of [-1, 1] as const) {
              this.halves.push({
                x: f.x + side * 8,
                y: f.y,
                vx: f.vx + side * (120 + Math.random() * 80),
                vy: f.vy - 60,
                radius: f.radius,
                rotation: f.rotation,
                vRot: side * (4 + Math.random() * 4),
                rindColor: f.rindColor,
                fleshColor: f.fleshColor,
                side,
                alpha: 1,
              });
            }
          }
        }
      }
    }

    this.fruits = this.fruits.filter((f) => !f.sliced && f.y < height + 120);

    // Render whole fruits
    for (const f of this.fruits) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rotation);

      // Outer shadow + glossy fruit orb
      ctx.beginPath();
      ctx.arc(0, 0, f.radius, 0, Math.PI * 2);
      ctx.fillStyle = f.rindColor;
      ctx.shadowColor = f.kind === 'bomb' ? '#EF4444' : f.fleshColor;
      ctx.shadowBlur = f.kind === 'golden' ? 28 : 16;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, f.radius * 0.84, 0, Math.PI * 2);
      ctx.fillStyle = f.kind === 'bomb' ? '#27272A' : f.fleshColor;
      ctx.fill();

      // Gloss highlight
      ctx.beginPath();
      ctx.arc(-f.radius * 0.28, -f.radius * 0.28, f.radius * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.fill();

      // Crisp fruit/bomb icon
      ctx.font = `${Math.round(f.radius * 1.12)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowBlur = 0;
      ctx.fillText(f.label, 0, 2);

      // Bomb glowing spark
      if (f.kind === 'bomb') {
        ctx.beginPath();
        ctx.arc(f.radius * 0.6, -f.radius * 0.72, 6 + Math.sin(performance.now() * 0.04) * 3, 0, Math.PI * 2);
        ctx.fillStyle = '#FACC15';
        ctx.fill();
      }
      ctx.restore();
    }

    // Update & render sliced halves
    for (const h of this.halves) {
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.vy += gravity * 1.05 * dt;
      h.rotation += h.vRot * dt;
      h.alpha = Math.max(0, h.alpha - dt * 1.15);

      ctx.save();
      ctx.globalAlpha = h.alpha;
      ctx.translate(h.x, h.y);
      ctx.rotate(h.rotation);
      ctx.beginPath();
      ctx.arc(0, 0, h.radius, h.side === -1 ? Math.PI * 0.5 : -Math.PI * 0.5, h.side === -1 ? Math.PI * 1.5 : Math.PI * 0.5);
      ctx.closePath();
      ctx.fillStyle = h.rindColor;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, h.radius * 0.82, h.side === -1 ? Math.PI * 0.5 : -Math.PI * 0.5, h.side === -1 ? Math.PI * 1.5 : Math.PI * 0.5);
      ctx.closePath();
      ctx.fillStyle = h.fleshColor;
      ctx.fill();
      ctx.restore();
    }
    this.halves = this.halves.filter((h) => h.alpha > 0.02 && h.y < height + 100);
  }

  // =========================================================================
  // GAME 2: LIENZO EN EL AIRE (AIR CANVAS + PICTIONARY)
  // =========================================================================
  private stepAirDrawGame(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dt: number,
    tracking: MotionTrackingFrame
  ) {
    // Render existing neon brushstrokes
    for (const s of this.strokes) {
      if (s.points.length < 2) continue;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(s.points[0].x * width, s.points[0].y * height);
      for (let i = 1; i < s.points.length; i++) {
        const prev = s.points[i - 1];
        const curr = s.points[i];
        const mx = ((prev.x + curr.x) / 2) * width;
        const my = ((prev.y + curr.y) / 2) * height;
        ctx.quadraticCurveTo(prev.x * width, prev.y * height, mx, my);
      }
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 16;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = Math.max(2, s.size * 0.28);
      ctx.shadowBlur = 0;
      ctx.stroke();
      ctx.restore();
    }

    // Floating Left-Side Air Color Palette (touch in air to switch color!)
    const padX = 44;
    const startY = Math.max(120, height * 0.24);
    const gapY = Math.min(62, (height * 0.54) / DRAW_PALETTE_COLORS.length);
    let hoveredKey: string | null = null;

    DRAW_PALETTE_COLORS.forEach((col, i) => {
      const cy = startY + i * gapY;
      const r = this.activeColor === col ? 22 : 17;

      for (const h of tracking.hands) {
        if (Math.hypot(h.indexTip.x * width - padX, h.indexTip.y * height - cy) < 34) {
          hoveredKey = col;
        }
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(padX, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = this.activeColor === col ? 18 : 6;
      ctx.fill();
      ctx.strokeStyle = this.activeColor === col ? '#FFFFFF' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = this.activeColor === col ? 3.5 : 1.5;
      ctx.stroke();

      if (hoveredKey === col && this.paletteHoverId === col) {
        ctx.beginPath();
        ctx.arc(
          padX,
          cy,
          r + 7,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * Math.min(1, this.paletteHoverProgress)
        );
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    });

    if (hoveredKey) {
      if (this.paletteHoverId === hoveredKey) {
        this.paletteHoverProgress += dt * 2.2;
        if (this.paletteHoverProgress >= 1) {
          this.activeColor = hoveredKey;
          this.paletteHoverProgress = 0;
          motionAudio.playUiConfirm();
          this.spawnBurst(padX, startY + DRAW_PALETTE_COLORS.indexOf(hoveredKey) * gapY, hoveredKey, 12, 0.6);
        }
      } else {
        this.paletteHoverId = hoveredKey;
        this.paletteHoverProgress = 0;
      }
    } else {
      this.paletteHoverId = null;
      this.paletteHoverProgress = 0;
    }

    // Pinch or point-in-center draws neon lines smoothly
    const seenHands = new Set<string>();
    for (const h of tracking.hands) {
      seenHands.add(h.id);
      const inPaletteZone = h.indexTip.x * width < 92;
      const shouldDraw =
        !inPaletteZone &&
        (h.gesture === 'pinch' || h.pinchStrength > 0.58 || h.gesture === 'point');

      if (shouldDraw) {
        let stroke = this.activeStrokes.get(h.id);
        if (!stroke) {
          stroke = {
            color: this.activeColor,
            size: this.brushSize,
            points: [{ x: h.indexTip.x, y: h.indexTip.y }],
          };
          this.strokes.push(stroke);
          if (this.strokes.length > 90) this.strokes.shift();
          this.activeStrokes.set(h.id, stroke);
        } else {
          const last = stroke.points[stroke.points.length - 1];
          if (Math.hypot(last.x - h.indexTip.x, last.y - h.indexTip.y) > 0.004) {
            stroke.points.push({ x: h.indexTip.x, y: h.indexTip.y });
            if (Math.random() < 0.25) {
              this.spawnBurst(h.indexTip.x * width, h.indexTip.y * height, this.activeColor, 1, 0.25);
            }
          }
        }
      } else {
        this.activeStrokes.delete(h.id);
      }
    }
    for (const id of Array.from(this.activeStrokes.keys())) {
      if (!seenHands.has(id)) this.activeStrokes.delete(id);
    }
  }

  // =========================================================================
  // GAME 3: LLUVIA GLOTONA AR (FACE & MOUTH DETECTION)
  // =========================================================================
  private stepEatRainGame(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dt: number,
    dtReal: number,
    tracking: MotionTrackingFrame
  ) {
    if (this.phase === 'playing') {
      this.spawnTimer -= dtReal;
      if (this.spawnTimer <= 0) {
        const roll = Math.random();
        const isBomb = roll < 0.2 && this.hits > 2;
        const isGolden = !isBomb && roll > 0.88;
        const food = EAT_GOOD_PRESETS[Math.floor(Math.random() * EAT_GOOD_PRESETS.length)];

        this.eatItems.push({
          id: this.nextId++,
          x: width * (0.14 + Math.random() * 0.72),
          y: -40,
          vx: (Math.random() - 0.5) * 45,
          vy: height * (0.24 + Math.random() * 0.16),
          radius: isGolden ? 34 : 32,
          emoji: isBomb ? '💣' : isGolden ? '🌟' : food.emoji,
          kind: isBomb ? 'bomb' : isGolden ? 'golden' : 'good',
          points: isGolden ? 80 : food.points,
          wobblePhase: Math.random() * Math.PI * 2,
          rot: 0,
        });
        this.spawnTimer = Math.max(0.45, 0.95 - this.hits * 0.01);
      }
    }

    // Draw mouth AR collector ring on every tracked face
    for (const face of tracking.faces) {
      const mx = face.mouthCenter.x * width;
      const my = face.mouthCenter.y * height;
      const mouthR = Math.max(36, face.mouthWidth * width * 0.95);
      ctx.save();
      ctx.beginPath();
      ctx.arc(mx, my, mouthR, 0, Math.PI * 2);
      ctx.strokeStyle = face.isMouthOpen ? '#10B981' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = face.isMouthOpen ? 5 : 2.5;
      ctx.setLineDash(face.isMouthOpen ? [] : [6, 6]);
      ctx.shadowColor = face.isMouthOpen ? '#10B981' : 'transparent';
      ctx.shadowBlur = face.isMouthOpen ? 18 : 0;
      ctx.stroke();

      ctx.font = '700 13px sans-serif';
      ctx.fillStyle = face.isMouthOpen ? '#6EE7B7' : 'rgba(255,255,255,0.75)';
      ctx.textAlign = 'center';
      ctx.fillText(face.isMouthOpen ? '¡ÑAM ABIERTO!' : 'Abre la boca', mx, my + mouthR + 18);
      ctx.restore();
    }

    const remaining: EatItem[] = [];
    for (const item of this.eatItems) {
      item.wobblePhase += dt * 3.5;
      item.x += (item.vx + Math.sin(item.wobblePhase) * 35) * dt;
      item.y += item.vy * dt;
      item.rot = Math.sin(item.wobblePhase) * 0.18;

      let eaten = false;
      if (this.phase === 'playing') {
        // Check tracked faces (open mouth eats!)
        for (const face of tracking.faces) {
          if (!face.isMouthOpen) continue;
          const mx = face.mouthCenter.x * width;
          const my = face.mouthCenter.y * height;
          const eatRadius = Math.max(46, face.mouthWidth * width * 1.15) + item.radius * 0.65;
          if (Math.hypot(item.x - mx, item.y - my) <= eatRadius) {
            eaten = true;
            break;
          }
        }
        // Fallback: if no face detected (e.g., testing with hand/pointer), allow hand catch
        if (!eaten && tracking.faces.length === 0) {
          for (const h of tracking.hands) {
            if (Math.hypot(item.x - h.indexTip.x * width, item.y - h.indexTip.y * height) <= item.radius * 1.35) {
              eaten = true;
              break;
            }
          }
        }
      }

      if (eaten) {
        if (item.kind === 'bomb') {
          this.lives = Math.max(0, this.lives - 1);
          this.combo = 0;
          this.shakeIntensity = 22;
          this.redFlashAlpha = 0.48;
          motionAudio.playChomp(false);
          this.spawnBurst(item.x, item.y, '#EF4444', 24, 1.3);
          this.addText(item.x, item.y - 14, '¡PUAJ! -1 ❤️', '#F43F5E', 1.3);
          if (this.lives <= 0) this.triggerGameOver();
        } else {
          this.hits += 1;
          this.combo += 1;
          this.maxCombo = Math.max(this.maxCombo, this.combo);
          this.comboTimer = 2.4;
          const mult = Math.min(4, 1 + Math.floor(this.combo / 4));
          const pts = item.points * mult;
          this.score += pts;
          motionAudio.playChomp(true);
          this.spawnBurst(
            item.x,
            item.y,
            item.kind === 'golden' ? '#FDE047' : '#34D399',
            18,
            1.0
          );
          this.addText(item.x, item.y - 16, `+${pts}`, item.kind === 'golden' ? '#FDE047' : '#6EE7B7', 1.15);
          this.maybeCapturePeakMoment(this.combo + 1);
        }
        continue;
      }

      if (item.y < height + 60) {
        remaining.push(item);
        ctx.save();
        ctx.translate(item.x, item.y);
        ctx.rotate(item.rot);
        ctx.beginPath();
        ctx.arc(0, 0, item.radius, 0, Math.PI * 2);
        ctx.fillStyle =
          item.kind === 'bomb'
            ? 'rgba(24,24,27,0.85)'
            : item.kind === 'golden'
              ? 'rgba(245,158,11,0.35)'
              : 'rgba(15,23,42,0.55)';
        ctx.strokeStyle =
          item.kind === 'bomb' ? '#EF4444' : item.kind === 'golden' ? '#FACC15' : 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 2.5;
        ctx.fill();
        ctx.stroke();
        ctx.font = `${Math.round(item.radius * 1.15)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.emoji, 0, 2);
        ctx.restore();
      }
    }
    this.eatItems = remaining;
  }

  // =========================================================================
  // GAME 4: PULSO GALÁCTICO 2P (BEAT PUNCH & SHIELD)
  // =========================================================================
  private stepBeatPunchGame(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dt: number,
    dtReal: number,
    tracking: MotionTrackingFrame
  ) {
    if (this.phase === 'playing') {
      this.spawnTimer -= dtReal;
      if (this.spawnTimer <= 0) {
        const sideRoll = Math.random();
        const side: BeatOrb['side'] =
          sideRoll < 0.42 ? 'left' : sideRoll < 0.84 ? 'right' : 'any';
        const x =
          side === 'left'
            ? width * (0.14 + Math.random() * 0.3)
            : side === 'right'
              ? width * (0.56 + Math.random() * 0.3)
              : width * (0.3 + Math.random() * 0.4);
        const y = height * (0.2 + Math.random() * 0.56);

        this.beatOrbs.push({
          id: this.nextId++,
          x,
          y,
          radius: Math.max(40, Math.min(58, width * 0.044)),
          age: 0,
          duration: Math.max(1.15, 1.85 - this.hits * 0.012),
          side,
          color: side === 'left' ? '#22D3EE' : side === 'right' ? '#F43F5E' : '#FACC15',
          hit: false,
        });
        this.spawnTimer = Math.max(0.42, 0.92 - this.hits * 0.008);
      }
    }

    const nextOrbs: BeatOrb[] = [];
    for (const orb of this.beatOrbs) {
      orb.age += dt;
      const progress = Math.min(1, orb.age / orb.duration);
      const shrinkRing = orb.radius * (2.25 - progress * 1.3);

      let smashed = false;
      if (this.phase === 'playing' && !orb.hit) {
        for (const h of tracking.hands) {
          const hx = h.indexTip.x * width;
          const hy = h.indexTip.y * height;
          const px = h.palmCenter.x * width;
          const py = h.palmCenter.y * height;
          const hitDist = orb.radius * 1.28;
          if (
            Math.hypot(hx - orb.x, hy - orb.y) <= hitDist ||
            Math.hypot(px - orb.x, py - orb.y) <= hitDist
          ) {
            smashed = true;
            break;
          }
        }
      }

      if (smashed) {
        orb.hit = true;
        const timingDelta = Math.abs(progress - 0.78);
        const perfect = timingDelta < 0.24;
        this.hits += 1;
        this.combo += 1;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        this.comboTimer = 2.0;
        const pts = (perfect ? 100 : 50) * Math.min(4, 1 + Math.floor(this.combo / 5));
        this.score += pts;
        this.shakeIntensity = perfect ? 10 : 5;
        motionAudio.playBeatHit(perfect, this.combo);
        this.spawnBurst(orb.x, orb.y, orb.color, perfect ? 24 : 14, 1.2);
        this.addText(
          orb.x,
          orb.y - 12,
          perfect ? `PERFECTO +${pts}` : `BIEN +${pts}`,
          perfect ? '#FDE047' : orb.color,
          perfect ? 1.25 : 1.0
        );
        this.maybeCapturePeakMoment(this.combo);
        continue;
      }

      if (orb.age >= orb.duration) {
        if (this.phase === 'playing') {
          this.combo = 0;
          this.misses += 1;
          this.lives = Math.max(0, this.lives - 1);
          this.redFlashAlpha = 0.28;
          this.addText(orb.x, orb.y, 'FALLO', '#94A3B8', 0.95);
          if (this.lives <= 0) this.triggerGameOver();
        }
        continue;
      }

      nextOrbs.push(orb);

      // Render beat target + timing approach ring
      ctx.save();
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.radius, 0, Math.PI * 2);
      ctx.fillStyle = `${orb.color}28`;
      ctx.strokeStyle = orb.color;
      ctx.lineWidth = 4;
      ctx.shadowColor = orb.color;
      ctx.shadowBlur = 20;
      ctx.fill();
      ctx.stroke();

      // Shrinking timing ring
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, Math.max(orb.radius * 0.85, shrinkRing), 0, Math.PI * 2);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.35 + progress * 0.65;
      ctx.stroke();

      // Center symbol
      ctx.globalAlpha = 1;
      ctx.font = '800 22px sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(orb.side === 'left' ? '◀' : orb.side === 'right' ? '▶' : '★', orb.x, orb.y + 1);
      ctx.restore();
    }
    this.beatOrbs = nextOrbs;
  }

  // =========================================================================
  // GAME 5: ESPEJO MÁGICO AR (BUBBLES + SPARKS + CROWN + VISOR)
  // =========================================================================
  private stepMagicSandbox(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dt: number,
    tracking: MotionTrackingFrame
  ) {
    // Keep floating soap bubbles alive
    if (this.bubbles.length < 14 && Math.random() < dt * 2.8) {
      this.bubbles.push({
        x: width * (0.08 + Math.random() * 0.84),
        y: height + 36,
        vx: (Math.random() - 0.5) * 40,
        vy: -(48 + Math.random() * 72),
        radius: 26 + Math.random() * 28,
        hue: Math.random() * 360,
        wobble: Math.random() * Math.PI * 2,
      });
    }

    // Fingertip magic embers
    for (const h of tracking.hands) {
      for (let i = 0; i < h.fingertips.length; i++) {
        if (Math.random() < 0.45) {
          const tip = h.fingertips[i];
          const hue = (performance.now() * 0.22 + i * 55) % 360;
          this.particles.push({
            x: tip.x * width,
            y: tip.y * height,
            vx: (Math.random() - 0.5) * 45,
            vy: -(40 + Math.random() * 80),
            radius: 2.5 + Math.random() * 4,
            color: `hsl(${hue}, 95%, 64%)`,
            alpha: 0.9,
            life: 0,
            maxLife: 0.5,
            gravity: -40,
          });
        }
      }
    }

    const alive: SoapBubble[] = [];
    for (const b of this.bubbles) {
      b.wobble += dt * 2.6;
      b.x += (b.vx + Math.sin(b.wobble) * 28) * dt;
      b.y += b.vy * dt;

      let popped = false;
      for (const h of tracking.hands) {
        if (Math.hypot(b.x - h.indexTip.x * width, b.y - h.indexTip.y * height) < b.radius + 22) {
          popped = true;
          break;
        }
      }
      if (popped) {
        this.score += 10;
        this.hits += 1;
        motionAudio.playBubblePop();
        this.spawnBurst(b.x, b.y, `hsl(${b.hue}, 90%, 70%)`, 16, 0.85);
        continue;
      }

      if (b.y > -60) {
        alive.push(b);
        ctx.save();
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        const grad = ctx.createRadialGradient(
          b.x - b.radius * 0.3,
          b.y - b.radius * 0.3,
          b.radius * 0.1,
          b.x,
          b.y,
          b.radius
        );
        grad.addColorStop(0, 'rgba(255,255,255,0.45)');
        grad.addColorStop(0.65, `hsla(${b.hue}, 90%, 70%, 0.16)`);
        grad.addColorStop(1, `hsla(${(b.hue + 80) % 360}, 95%, 72%, 0.65)`);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = `hsla(${b.hue}, 95%, 82%, 0.75)`;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(b.x - b.radius * 0.32, b.y - b.radius * 0.32, b.radius * 0.18, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fill();
        ctx.restore();
      }
    }
    this.bubbles = alive;
  }

  private renderHandsFreeReplayZone(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dt: number,
    hands: TrackedHand[]
  ) {
    const cx = width * 0.5;
    const cy = height * 0.82;
    const r = 46;

    let hovering = false;
    for (const h of hands) {
      if (Math.hypot(h.indexTip.x * width - cx, h.indexTip.y * height - cy) < r + 24) {
        hovering = true;
        break;
      }
    }
    if (hovering) {
      this.replayHoverProgress += dt * 0.95;
      if (this.replayHoverProgress >= 1) {
        this.startGame();
        return;
      }
    } else {
      this.replayHoverProgress = Math.max(0, this.replayHoverProgress - dt * 1.5);
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(9, 13, 24, 0.72)';
    ctx.strokeStyle = '#22D3EE';
    ctx.lineWidth = 3;
    ctx.fill();
    ctx.stroke();

    if (this.replayHoverProgress > 0.02) {
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        r + 8,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * Math.min(1, this.replayHoverProgress)
      );
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MANTÉN MANO', cx, cy - 8);
    ctx.fillStyle = '#22D3EE';
    ctx.fillText('REPETIR', cx, cy + 10);
    ctx.restore();
  }

  private stepAndRenderParticles(ctx: CanvasRenderingContext2D, dt: number) {
    const alive: Particle[] = [];
    for (const p of this.particles) {
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.alpha = 1 - p.life / p.maxLife;
      alive.push(p);

      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * (0.4 + p.alpha * 0.6), 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.restore();
    }
    this.particles = alive;
  }

  private stepAndRenderTexts(ctx: CanvasRenderingContext2D, dt: number) {
    const alive: FloatingText[] = [];
    for (const t of this.texts) {
      t.life += dt;
      if (t.life >= t.maxLife) continue;
      t.y -= 64 * dt;
      const alpha = Math.min(1, (1 - t.life / t.maxLife) * 1.4);
      alive.push(t);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.round(28 * t.scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
    this.texts = alive;
  }
}
