import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Gamepad2,
  Loader2,
  Play,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';

interface GameAnythingSpec {
  title: string;
  genre: 'shooter' | 'dodge' | 'collector';
  palette: {
    bg: string;
    player: string;
    hazard: string;
    collectible: string;
    accent: string;
  };
  playerSpeed: number;
  hazardSpeed: number;
  gravity: number;
  controlsHint: string;
}

interface GameAnythingStageProps {
  lang: AppLanguage;
  onClose?: () => void;
}

interface Entity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  kind: 'hazard' | 'coin' | 'powerup';
  powerKind?: 'shield' | 'triple' | 'double';
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface BossState {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  hp: number;
  maxHp: number;
  wave: number;
}

const PRESETS: Array<{ label: string; prompt: string; spec: GameAnythingSpec }> = [
  {
    label: 'Nave Espacial 60 FPS',
    prompt: 'Arcade espacial 60fps disparando meteoritos y jefes con escudos',
    spec: {
      title: 'Starforge Blitz 60',
      genre: 'shooter',
      palette: {
        bg: '#070B16',
        player: '#22D3EE',
        hazard: '#F43F5E',
        collectible: '#FACC15',
        accent: '#A855F7',
      },
      playerSpeed: 370,
      hazardSpeed: 215,
      gravity: 0,
      controlsHint: 'A/D o ←/→ mover · Espacio / clic disparar',
    },
  },
  {
    label: 'Fútbol Blitz',
    prompt: 'Partido arcade rápido recogiendo balones de oro y esquivando defensas',
    spec: {
      title: 'Estadio Blitz 90',
      genre: 'collector',
      palette: {
        bg: '#071B13',
        player: '#34D399',
        hazard: '#FB7185',
        collectible: '#FDE047',
        accent: '#38BDF8',
      },
      playerSpeed: 390,
      hazardSpeed: 230,
      gravity: 0,
      controlsHint: 'WASD / Flechas o arrastra el dedo sobre el campo',
    },
  },
  {
    label: 'Neon Runner',
    prompt: 'Esquiva rayos láser neón con gravedad reactiva y multiplicadores x2',
    spec: {
      title: 'Neon Velocity Run',
      genre: 'dodge',
      palette: {
        bg: '#10081F',
        player: '#38BDF8',
        hazard: '#EC4899',
        collectible: '#4ADE80',
        accent: '#F59E0B',
      },
      playerSpeed: 410,
      hazardSpeed: 265,
      gravity: 160,
      controlsHint: '←/→ o arrastra para esquivar oleadas y recoger cristales',
    },
  },
];

const HIGH_SCORE_KEY = 'riffan_gameanything_highscore_v1';

function readStoredHighScore(): number {
  try {
    const raw = window.localStorage.getItem(HIGH_SCORE_KEY);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function buildLocalFallbackSpec(prompt: string): GameAnythingSpec {
  const lower = prompt.toLowerCase();
  if (/futbol|fútbol|balon|gol|estadio|coin|moneda|recog/i.test(lower)) {
    return { ...PRESETS[1].spec, title: prompt.trim().slice(0, 28) || PRESETS[1].spec.title };
  }
  if (/esquiv|runner|neon|laser|salto|dodge/i.test(lower)) {
    return { ...PRESETS[2].spec, title: prompt.trim().slice(0, 28) || PRESETS[2].spec.title };
  }
  return { ...PRESETS[0].spec, title: prompt.trim().slice(0, 28) || PRESETS[0].spec.title };
}

export const GameAnythingStage: React.FC<GameAnythingStageProps> = ({ lang, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [prompt, setPrompt] = useState(PRESETS[0].prompt);
  const [spec, setSpec] = useState<GameAnythingSpec>(PRESETS[0].spec);
  const [generating, setGenerating] = useState(false);
  const [showSliders, setShowSliders] = useState(false);

  const [playerSpeed, setPlayerSpeed] = useState(PRESETS[0].spec.playerSpeed);
  const [hazardSpeed, setHazardSpeed] = useState(PRESETS[0].spec.hazardSpeed);
  const [gravity, setGravity] = useState(PRESETS[0].spec.gravity);

  const [running, setRunning] = useState(true);
  const [gameOver, setGameOver] = useState(false);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState<number>(() => readStoredHighScore());
  const [lives, setLives] = useState(3);
  const [activeBuffs, setActiveBuffs] = useState<{ shield: number; triple: number; double: number }>({
    shield: 0,
    triple: 0,
    double: 0,
  });
  const [bossHud, setBossHud] = useState<{ active: boolean; hp: number; maxHp: number; wave: number }>({
    active: false,
    hp: 0,
    maxHp: 1,
    wave: 0,
  });

  const physicsRef = useRef({ playerSpeed, hazardSpeed, gravity });
  physicsRef.current = { playerSpeed, hazardSpeed, gravity };

  const specRef = useRef(spec);
  specRef.current = spec;

  const highScoreRef = useRef(highScore);
  highScoreRef.current = highScore;

  const runSessionRef = useRef(0);
  const [restartTick, setRestartTick] = useState(0);

  const applySpec = useCallback((next: GameAnythingSpec) => {
    setSpec(next);
    setPlayerSpeed(next.playerSpeed);
    setHazardSpeed(next.hazardSpeed);
    setGravity(next.gravity);
    setScore(0);
    setLives(3);
    setGameOver(false);
    setRunning(true);
    setBossHud({ active: false, hp: 0, maxHp: 1, wave: 0 });
    setRestartTick((t) => t + 1);
  }, []);

  const handleGenerateFromPrompt = async (customPrompt?: string) => {
    const q = (customPrompt ?? prompt).trim();
    if (!q) return;
    setGenerating(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch('/api/studio/game-anything/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: q }),
        signal: controller.signal,
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          ok?: boolean;
          spec?: Partial<GameAnythingSpec>;
        };
        const s = data?.spec;
        if (s && s.palette) {
          applySpec({
            title: String(s.title || q.slice(0, 28)),
            genre: s.genre === 'dodge' || s.genre === 'collector' ? s.genre : 'shooter',
            palette: {
              bg: s.palette.bg || '#070B16',
              player: s.palette.player || '#22D3EE',
              hazard: s.palette.hazard || '#F43F5E',
              collectible: s.palette.collectible || '#FACC15',
              accent: s.palette.accent || '#A855F7',
            },
            playerSpeed: Number(s.playerSpeed) || 370,
            hazardSpeed: Number(s.hazardSpeed) || 220,
            gravity: Number(s.gravity) || 0,
            controlsHint: s.controlsHint || 'WASD / Flechas · Espacio / toque para disparar',
          });
          return;
        }
      }
      applySpec(buildLocalFallbackSpec(q));
    } catch {
      applySpec(buildLocalFallbackSpec(q));
    } finally {
      window.clearTimeout(timeoutId);
      setGenerating(false);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sessionId = ++runSessionRef.current;
    const W = 760;
    const H = 430;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const player = { x: W / 2, y: H - 52, vx: 0, vy: 0, r: 16 };
    const entities: Entity[] = [];
    const bullets: Bullet[] = [];
    const keys = new Set<string>();
    let pointerX: number | null = null;
    let pointerDown = false;

    let currentScore = 0;
    let currentLives = 3;
    let nextBossThreshold = 12;
    let bossWave = 0;
    let shieldUntil = 0;
    let tripleUntil = 0;
    let doubleUntil = 0;
    let lastShotAt = 0;
    let spawnTimer = 0;
    let survivalAccum = 0;
    let hitFlashUntil = 0;
    let ended = false;

    const boss: BossState = {
      active: false,
      x: W / 2,
      y: 68,
      vx: 135,
      hp: 0,
      maxHp: 12,
      wave: 0,
    };

    const addPoints = (base: number, now: number) => {
      const mult = now < doubleUntil ? 2 : 1;
      currentScore += base * mult;
      setScore(currentScore);
      if (currentScore > highScoreRef.current) {
        highScoreRef.current = currentScore;
        setHighScore(currentScore);
        try {
          window.localStorage.setItem(HIGH_SCORE_KEY, String(currentScore));
        } catch {
          // ignore storage restrictions
        }
      }
      if (!boss.active && currentScore >= nextBossThreshold) {
        bossWave += 1;
        boss.active = true;
        boss.wave = bossWave;
        boss.maxHp = 10 + bossWave * 6;
        boss.hp = boss.maxHp;
        boss.x = W / 2;
        boss.y = 68;
        boss.vx = (120 + bossWave * 22) * (Math.random() > 0.5 ? 1 : -1);
        nextBossThreshold = currentScore + 18 + bossWave * 4;
        setBossHud({ active: true, hp: boss.hp, maxHp: boss.maxHp, wave: boss.wave });
      }
    };

    const fireBullets = (now: number) => {
      if (now - lastShotAt < 170) return;
      lastShotAt = now;
      if (now < tripleUntil) {
        bullets.push(
          { x: player.x, y: player.y - 18, vx: 0, vy: -520 },
          { x: player.x - 10, y: player.y - 14, vx: -110, vy: -500 },
          { x: player.x + 10, y: player.y - 14, vx: 110, vy: -500 }
        );
      } else {
        bullets.push({ x: player.x, y: player.y - 18, vx: 0, vy: -520 });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', ' '].includes(e.key) || e.code === 'Space') {
        e.preventDefault();
      }
      keys.add(e.key.toLowerCase());
      if (e.code === 'Space') keys.add('space');
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase());
      if (e.code === 'Space') keys.delete('space');
    };

    const toCanvasX = (clientX: number) => {
      const rect = canvas.getBoundingClientRect();
      return ((clientX - rect.left) / Math.max(1, rect.width)) * W;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDown = true;
      pointerX = toCanvasX(e.clientX);
      if (specRef.current.genre === 'shooter') {
        fireBullets(performance.now());
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!pointerDown) return;
      pointerX = toCanvasX(e.clientX);
    };
    const onPointerUp = () => {
      pointerDown = false;
      pointerX = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    let rafId = 0;
    let lastTs = performance.now();
    let lastHudSync = 0;

    const frame = (now: number) => {
      if (sessionId !== runSessionRef.current) return;
      const dt = Math.min(0.045, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const s = specRef.current;
      const phys = physicsRef.current;

      if (running && !ended) {
        // Player movement
        let moveX = 0;
        let moveY = 0;
        if (keys.has('arrowleft') || keys.has('a')) moveX -= 1;
        if (keys.has('arrowright') || keys.has('d')) moveX += 1;
        if (s.genre === 'collector') {
          if (keys.has('arrowup') || keys.has('w')) moveY -= 1;
          if (keys.has('arrowdown') || keys.has('s')) moveY += 1;
        }
        if (pointerX !== null) {
          const diff = pointerX - player.x;
          if (Math.abs(diff) > 4) {
            player.x += Math.sign(diff) * Math.min(Math.abs(diff), phys.playerSpeed * dt * 1.35);
          }
        } else {
          player.x += moveX * phys.playerSpeed * dt;
        }
        player.y += moveY * phys.playerSpeed * dt;
        if (phys.gravity > 0 && s.genre === 'dodge') {
          if (keys.has('arrowup') || keys.has('w') || keys.has('space')) {
            player.vy = -210;
          }
          player.vy += phys.gravity * dt * 2.2;
          player.y += player.vy * dt;
          if (player.y > H - 44) {
            player.y = H - 44;
            player.vy = 0;
          }
          if (player.y < 80) {
            player.y = 80;
            player.vy = 0;
          }
        } else if (s.genre !== 'collector') {
          player.y = H - 52;
        }

        player.x = Math.max(24, Math.min(W - 24, player.x));
        player.y = Math.max(76, Math.min(H - 28, player.y));

        if (s.genre === 'shooter' && (keys.has('space') || pointerDown)) {
          fireBullets(now);
        }

        // Spawn entities
        spawnTimer += dt;
        const spawnInterval = Math.max(0.28, 0.72 - Math.min(0.35, currentScore * 0.004));
        if (spawnTimer >= spawnInterval) {
          spawnTimer = 0;
          const roll = Math.random();
          if (roll < 0.12) {
            const kinds: Array<'shield' | 'triple' | 'double'> = ['shield', 'triple', 'double'];
            entities.push({
              x: 34 + Math.random() * (W - 68),
              y: -18,
              vx: (Math.random() - 0.5) * 40,
              vy: phys.hazardSpeed * 0.72,
              r: 13,
              kind: 'powerup',
              powerKind: kinds[Math.floor(Math.random() * kinds.length)],
            });
          } else if (roll < (s.genre === 'collector' ? 0.56 : 0.34)) {
            entities.push({
              x: 34 + Math.random() * (W - 68),
              y: -16,
              vx: (Math.random() - 0.5) * 35,
              vy: phys.hazardSpeed * 0.85,
              r: 12,
              kind: 'coin',
            });
          } else {
            entities.push({
              x: 28 + Math.random() * (W - 56),
              y: -22,
              vx: (Math.random() - 0.5) * 70,
              vy: phys.hazardSpeed * (0.9 + Math.random() * 0.45),
              r: 15 + Math.random() * 7,
              kind: 'hazard',
            });
          }
        }

        // Boss movement & attack
        if (boss.active) {
          boss.x += boss.vx * dt;
          if (boss.x < 70 || boss.x > W - 70) boss.vx *= -1;
          if (Math.random() < dt * (1.2 + boss.wave * 0.25)) {
            entities.push({
              x: boss.x,
              y: boss.y + 26,
              vx: (player.x - boss.x) * 0.45,
              vy: phys.hazardSpeed * 1.05,
              r: 11,
              kind: 'hazard',
            });
          }
        }

        // Survival points for dodge mode
        if (s.genre === 'dodge') {
          survivalAccum += dt;
          if (survivalAccum >= 1) {
            survivalAccum -= 1;
            addPoints(1, now);
          }
        }

        // Update bullets
        for (let i = bullets.length - 1; i >= 0; i -= 1) {
          const b = bullets[i];
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          if (b.y < -16) {
            bullets.splice(i, 1);
            continue;
          }
          if (boss.active && Math.hypot(b.x - boss.x, b.y - boss.y) < 38) {
            bullets.splice(i, 1);
            boss.hp -= 1;
            if (boss.hp <= 0) {
              boss.active = false;
              addPoints(10, now);
              setBossHud({ active: false, hp: 0, maxHp: boss.maxHp, wave: boss.wave });
            } else {
              setBossHud({ active: true, hp: boss.hp, maxHp: boss.maxHp, wave: boss.wave });
            }
            continue;
          }
          for (let j = entities.length - 1; j >= 0; j -= 1) {
            const ent = entities[j];
            if (ent.kind !== 'hazard') continue;
            if (Math.hypot(b.x - ent.x, b.y - ent.y) < ent.r + 6) {
              entities.splice(j, 1);
              bullets.splice(i, 1);
              addPoints(2, now);
              break;
            }
          }
        }

        // Update entities & collisions
        for (let i = entities.length - 1; i >= 0; i -= 1) {
          const ent = entities[i];
          ent.x += ent.vx * dt;
          ent.y += ent.vy * dt;
          if (ent.x < ent.r || ent.x > W - ent.r) ent.vx *= -1;
          if (ent.y > H + 30) {
            entities.splice(i, 1);
            continue;
          }
          const dist = Math.hypot(ent.x - player.x, ent.y - player.y);
          if (dist < ent.r + player.r) {
            entities.splice(i, 1);
            if (ent.kind === 'coin') {
              addPoints(3, now);
              if (boss.active && s.genre !== 'shooter') {
                boss.hp -= 2;
                if (boss.hp <= 0) {
                  boss.active = false;
                  addPoints(10, now);
                  setBossHud({ active: false, hp: 0, maxHp: boss.maxHp, wave: boss.wave });
                } else {
                  setBossHud({ active: true, hp: boss.hp, maxHp: boss.maxHp, wave: boss.wave });
                }
              }
            } else if (ent.kind === 'powerup') {
              if (ent.powerKind === 'shield') shieldUntil = now + 5500;
              else if (ent.powerKind === 'triple') tripleUntil = now + 6500;
              else doubleUntil = now + 6500;
            } else if (now >= shieldUntil) {
              hitFlashUntil = now + 260;
              currentLives -= 1;
              setLives(currentLives);
              if (currentLives <= 0) {
                ended = true;
                setGameOver(true);
              }
            }
          }
        }

        if (now - lastHudSync > 180) {
          lastHudSync = now;
          setActiveBuffs({
            shield: Math.max(0, Math.ceil((shieldUntil - now) / 1000)),
            triple: Math.max(0, Math.ceil((tripleUntil - now) / 1000)),
            double: Math.max(0, Math.ceil((doubleUntil - now) / 1000)),
          });
        }
      }

      // Render 60 FPS frame
      ctx.fillStyle = s.palette.bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle tactical grid
      ctx.strokeStyle = 'rgba(255,255,255,0.045)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < W; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 0; gy < H; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }

      if (now < hitFlashUntil) {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
        ctx.fillRect(0, 0, W, H);
      }

      // Draw Boss
      if (boss.active) {
        ctx.save();
        ctx.fillStyle = s.palette.accent;
        ctx.beginPath();
        ctx.roundRect(boss.x - 42, boss.y - 20, 84, 40, 10);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#090A0F';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`BOSS W${boss.wave}`, boss.x, boss.y + 4);
        ctx.restore();
      }

      // Draw bullets
      ctx.fillStyle = '#E0F2FE';
      bullets.forEach((b) => {
        ctx.fillRect(b.x - 2.5, b.y - 8, 5, 14);
      });

      // Draw entities
      entities.forEach((ent) => {
        ctx.save();
        if (ent.kind === 'hazard') {
          ctx.fillStyle = s.palette.hazard;
          ctx.beginPath();
          ctx.arc(ent.x, ent.y, ent.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.35)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else if (ent.kind === 'coin') {
          ctx.fillStyle = s.palette.collectible;
          ctx.beginPath();
          ctx.arc(ent.x, ent.y, ent.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#090A0F';
          ctx.font = 'bold 11px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('★', ent.x, ent.y + 4);
        } else {
          ctx.fillStyle =
            ent.powerKind === 'shield'
              ? '#38BDF8'
              : ent.powerKind === 'triple'
                ? '#C084FC'
                : '#4ADE80';
          ctx.beginPath();
          ctx.moveTo(ent.x, ent.y - ent.r);
          ctx.lineTo(ent.x + ent.r, ent.y);
          ctx.lineTo(ent.x, ent.y + ent.r);
          ctx.lineTo(ent.x - ent.r, ent.y);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#090A0F';
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(
            ent.powerKind === 'shield' ? 'S' : ent.powerKind === 'triple' ? '3' : '2X',
            ent.x,
            ent.y + 3.5
          );
        }
        ctx.restore();
      });

      // Draw player
      ctx.save();
      if (now < shieldUntil) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(player.x, player.y, player.r + 9, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = s.palette.player;
      ctx.beginPath();
      if (s.genre === 'shooter') {
        ctx.moveTo(player.x, player.y - player.r - 4);
        ctx.lineTo(player.x + player.r, player.y + player.r);
        ctx.lineTo(player.x, player.y + player.r * 0.55);
        ctx.lineTo(player.x - player.r, player.y + player.r);
        ctx.closePath();
      } else {
        ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [running, restartTick]);

  return (
    <div className="w-full max-w-4xl mx-auto bg-[#0B0D14] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col">
      {/* Header & Prompt Builder */}
      <div className="px-4 py-3 bg-[#11131C] border-b border-white/[0.08] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gamepad2 className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-white tracking-tight">
              GameAnything · {spec.title}
            </h2>
            <span className="text-[10px] font-mono uppercase text-zinc-400">
              {spec.genre} · 60 FPS
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            <span className="text-zinc-200">
              PTS <strong className="text-cyan-300">{score}</strong>
            </span>
            <span className="text-zinc-400 inline-flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              {highScore}
            </span>
            <span className="text-rose-300">{'♥'.repeat(Math.max(0, lives))}</span>
            <button
              type="button"
              onClick={() => setShowSliders((v) => !v)}
              className={`h-7 px-2 rounded border text-[11px] font-sans font-semibold inline-flex items-center gap-1 cursor-pointer ${
                showSliders
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100'
                  : 'bg-white/[0.05] border-white/[0.1] text-zinc-300 hover:text-white'
              }`}
            >
              <Sliders className="w-3 h-3" />
              <span>Físicas</span>
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="h-7 px-2.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-sans text-zinc-200 cursor-pointer"
              >
                {pickLang(lang, { es: 'Salir', ca: 'Sortir', en: 'Exit' })}
              </button>
            )}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleGenerateFromPrompt();
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={pickLang(lang, {
              es: 'Describe el arcade que quieres generar (ej: nave espacial con jefes, fútbol blitz...)',
              ca: 'Descriu l’arcade que vols generar...',
              en: 'Describe the 60 FPS arcade game you want to build...',
            })}
            className="flex-1 min-w-[200px] h-8 px-3 rounded-lg bg-[#090A0F] border border-white/[0.1] text-xs text-white placeholder-zinc-500 outline-none focus:border-cyan-400/60"
          />
          <button
            type="submit"
            disabled={generating}
            className="h-8 px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{pickLang(lang, { es: 'Generar Juego', ca: 'Generar Joc', en: 'Build Game' })}</span>
          </button>
          <div className="flex items-center gap-1">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setPrompt(preset.prompt);
                  applySpec(preset.spec);
                }}
                className="h-8 px-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </form>

        {showSliders && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/[0.07] text-[11px] font-mono tabular-nums">
            <label className="space-y-1">
              <div className="flex justify-between text-zinc-400">
                <span>Velocidad Jugador</span>
                <span className="text-cyan-300">{playerSpeed}</span>
              </div>
              <input
                type="range"
                min={220}
                max={600}
                value={playerSpeed}
                onChange={(e) => setPlayerSpeed(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between text-zinc-400">
                <span>Velocidad Peligros</span>
                <span className="text-rose-300">{hazardSpeed}</span>
              </div>
              <input
                type="range"
                min={120}
                max={440}
                value={hazardSpeed}
                onChange={(e) => setHazardSpeed(Number(e.target.value))}
                className="w-full accent-rose-400"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between text-zinc-400">
                <span>Gravedad</span>
                <span className="text-amber-300">{gravity}</span>
              </div>
              <input
                type="range"
                min={0}
                max={320}
                value={gravity}
                onChange={(e) => setGravity(Number(e.target.value))}
                className="w-full accent-amber-400"
              />
            </label>
          </div>
        )}
      </div>

      {/* Boss Bar & Buff Strip */}
      {(bossHud.active || activeBuffs.shield > 0 || activeBuffs.triple > 0 || activeBuffs.double > 0) && (
        <div className="px-4 py-1.5 bg-[#090B12] border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
          {bossHud.active ? (
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <span className="text-rose-300 font-bold">JEFE OLEADA {bossHud.wave}</span>
              <div className="flex-1 h-2 rounded bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-rose-500 transition-all duration-100"
                  style={{ width: `${Math.max(0, Math.round((bossHud.hp / Math.max(1, bossHud.maxHp)) * 100))}%` }}
                />
              </div>
              <span className="text-zinc-300">
                {bossHud.hp}/{bossHud.maxHp}
              </span>
            </div>
          ) : (
            <span className="text-zinc-500">Power-Ups activos</span>
          )}
          <div className="flex items-center gap-2">
            {activeBuffs.shield > 0 && (
              <span className="text-sky-300 inline-flex items-center gap-1">
                <Shield className="w-3 h-3" /> {activeBuffs.shield}s
              </span>
            )}
            {activeBuffs.triple > 0 && (
              <span className="text-purple-300 inline-flex items-center gap-1">
                <Zap className="w-3 h-3" /> 3× {activeBuffs.triple}s
              </span>
            )}
            {activeBuffs.double > 0 && (
              <span className="text-emerald-300">PTS ×2 ({activeBuffs.double}s)</span>
            )}
          </div>
        </div>
      )}

      {/* Playable Canvas Viewport */}
      <div className="relative bg-black flex items-center justify-center p-2">
        <canvas
          ref={canvasRef}
          className="w-full max-w-[760px] aspect-[760/430] rounded-lg border border-white/[0.08] touch-none cursor-crosshair"
        />

        {gameOver && (
          <div className="absolute inset-0 bg-black/75 flex items-center justify-center p-4">
            <div className="bg-[#11131C] border border-white/[0.12] rounded-xl p-5 text-center space-y-3 max-w-xs w-full">
              <p className="text-xs font-mono uppercase tracking-wider text-rose-400">
                Fin de partida
              </p>
              <p className="text-2xl font-mono font-bold tabular-nums text-white">{score} PTS</p>
              <p className="text-xs font-mono text-amber-300">Récord local: {highScore} PTS</p>
              <button
                type="button"
                onClick={() => {
                  setScore(0);
                  setLives(3);
                  setGameOver(false);
                  setRunning(true);
                  setBossHud({ active: false, hp: 0, maxHp: 1, wave: 0 });
                  setRestartTick((t) => t + 1);
                }}
                className="w-full h-9 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reintentar</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Footer Controls */}
      <div className="px-4 py-2 bg-[#11131C] border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span>{spec.controlsHint}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className="h-7 px-2.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <Play className="w-3 h-3" />
            <span>{running ? 'Pausar' : 'Reanudar'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setScore(0);
              setLives(3);
              setGameOver(false);
              setRunning(true);
              setBossHud({ active: false, hp: 0, maxHp: 1, wave: 0 });
              setRestartTick((t) => t + 1);
            }}
            className="h-7 px-2.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reiniciar</span>
          </button>
        </div>
      </div>
    </div>
  );
};
