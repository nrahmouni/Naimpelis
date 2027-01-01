import React, { useCallback, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Play, RefreshCw, Trophy, Zap } from 'lucide-react';
import type { AppLanguage } from '../../../types';
import { pickLang } from '../../../utils/i18n';
import { triggerHaptic } from '../../../utils/haptics';
import type { SmashSphereSimSnapshot } from './SmashSphere3DViewport';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';

const SmashSphere3DViewport = lazyWithRetry(() =>
  import('./SmashSphere3DViewport').then((m) => ({ default: m.SmashSphere3DViewport }))
);

const INITIAL_SIM: SmashSphereSimSnapshot = {
  score: 0,
  ballsRemaining: 5,
  phase: 'aim',
  ball: { x: 0, y: 2, z: 0, vx: 0, vy: 0, vz: 0 },
  blocks: [],
};

export interface SmashSphereStageProps {
  lang: AppLanguage;
  onGameOver?: (score: number) => void;
}

export const SmashSphereStage: React.FC<SmashSphereStageProps> = ({
  lang,
  onGameOver,
}) => {
  const simRef = useRef<SmashSphereSimSnapshot>(INITIAL_SIM);
  const [score, setScore] = useState(0);
  const [ballsRemaining, setBallsRemaining] = useState(5);
  const [phase, setPhase] = useState<'aim' | 'rolling' | 'settling' | 'gameover'>('aim');
  const [bestScore, setBestScore] = useState(0);

  const blocks = useMemo(() => {
    const b: SmashSphereSimSnapshot['blocks'] = [];
    const colors = 6;
    let id = 0;
    const GRID_W = 6, GRID_H = 4, GRID_D = 4;
    const BLOCK_SIZE = 1.6;
    const GAP = 0.25;
    for (let gx = 0; gx < GRID_W; gx++) {
      for (let gy = 0; gy < GRID_H; gy++) {
        for (let gz = 0; gz < GRID_D; gz++) {
          if (Math.random() > 0.72) continue;
          const x = (gx - (GRID_W - 1) / 2) * (BLOCK_SIZE + GAP);
          const y = (gy - (GRID_H - 1) / 2) * (BLOCK_SIZE + GAP) + 1.2;
          const z = -(gz * (BLOCK_SIZE + GAP)) - 2;
          const hp = 1 + Math.floor(gy / 2);
          b.push({ id: id++, x, y, z, sx: BLOCK_SIZE, sy: BLOCK_SIZE, sz: BLOCK_SIZE, hp, alive: true });
        }
      }
    }
    return b;
  }, []);

  simRef.current = { score, ballsRemaining, phase, ball: { x: 0, y: 2, z: 0, vx: 0, vy: 0, vz: 0 }, blocks };

  const resetGame = useCallback(() => {
    setScore(0);
    setBallsRemaining(5);
    setPhase('aim');
    simRef.current = { ...INITIAL_SIM, blocks };
    triggerHaptic('light');
  }, [blocks]);

  const handleGameOver = useCallback(() => {
    if (score > bestScore) setBestScore(score);
    onGameOver?.(score);
    triggerHaptic('warning');
  }, [score, bestScore, onGameOver]);

  const hud = useMemo(() => {
    const es = {
      aim: 'Apunta y dispara',
      rolling: '¡Lanzando!',
      settling: 'Deteniéndose…',
      gameover: 'Fin del juego',
    };
    const ca = {
      aim: 'Apunta i dispara',
      rolling: 'Llençant!',
      settling: 'Aturant-se…',
      gameover: 'Fi del joc',
    };
    const en = {
      aim: 'Aim and fire',
      rolling: 'Launching!',
      settling: 'Settling…',
      gameover: 'Game over',
    };
    const t = (lang === 'ca' ? ca : lang === 'en' ? en : es);
    return t[phase];
  }, [lang, phase]);

  return (
    <div className="flex flex-col h-full w-full min-h-0 bg-[#05050a] rounded-2xl border border-white/[0.08] overflow-hidden">
      {/* Header HUD */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#0a0a12]/60 backdrop-blur-sm border-b border-white/[0.06] z-10">
        <div className="flex items-center gap-2">
          <Zap className="w-5 h-5 text-[#9146ff]" />
          <span className="font-display font-bold text-sm text-white">{pickLang(lang, { es: 'SmashSphere 3D', ca: 'SmashSphere 3D', en: 'SmashSphere 3D' })}</span>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono text-zinc-300">
          <div className="flex flex-col items-end gap-0.5">
            <span className="text-[10px] text-zinc-500 uppercase tracking-wider">Puntuación</span>
            <span className="text-xl font-black text-white">{score}</span>
          </div>
          <div className="w-px h-5 bg-white/[0.12] mx-1" />
          <div className="flex flex-col items-end gap-0.5">
            <span className="text-[10px] text-zinc-500 uppercase tracking-wider">Bolas</span>
            <span className="text-xl font-black text-[#f43f5e]">{ballsRemaining}</span>
          </div>
          <div className="w-px h-5 bg-white/[0.12] mx-1" />
          <div className="flex flex-col items-end gap-0.5">
            <span className="text-[10px] text-zinc-500 uppercase tracking-wider">Récord</span>
            <span className="text-xl font-black text-[#22d3ee]">{bestScore}</span>
          </div>
        </div>
      </div>

      {/* 3D Viewport */}
      <div className="flex-1 relative bg-[#05050a]">
        <React.Suspense fallback={<div className="w-full h-full bg-black animate-pulse" />}>
          <SmashSphere3DViewport simRef={simRef} />
        </React.Suspense>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <div className="text-center px-4">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.08] border border-white/[0.12] px-3 py-1.5 text-xs font-semibold text-zinc-200 backdrop-blur-sm">
              {hud}
            </span>
          </div>
        </div>
      </div>

      {/* Controls footer */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#0a0a12]/40 border-t border-white/[0.06]">
        <button
          type="button"
          onClick={resetGame}
          disabled={phase === 'rolling'}
          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white transition-all"
        >
          <RefreshCw className="w-4 h-4" />
          <span>{pickLang(lang, { es: 'Reiniciar', ca: 'Reiniciar', en: 'Restart' })}</span>
        </button>
        <div className="text-[10px] text-zinc-500">
          {pickLang(lang, { es: 'Espacio o click para lanzar', ca: 'Espai o clic per llançar', en: 'Space or click to launch' })}
        </div>
        {phase === 'gameover' && (
          <button
            type="button"
            onClick={resetGame}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#f43f5e]/15 hover:bg-[#f43f5e]/25 border border-[#f43f5e]/30 text-xs font-semibold text-[#f43f5e] transition-all"
          >
            <Trophy className="w-4 h-4" />
            <span>{pickLang(lang, { es: 'Jugar de nuevo', ca: 'Tornar a jugar', en: 'Play again' })}</span>
          </button>
        )}
      </div>

      {/* Game Over overlay */}
      {phase === 'gameover' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="rounded-2xl bg-[#0a0a12]/90 border border-white/[0.14] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.9)] text-center max-w-sm">
            <div className="flex items-center justify-center gap-2 mb-3">
              <AlertTriangle className="w-6 h-6 text-[#f43f5e]" />
              <span className="font-display font-bold text-lg text-white">{pickLang(lang, { es: 'Juego terminado', ca: 'Joc acabat', en: 'Game Over' })}</span>
            </div>
            <p className="text-zinc-300 mb-4">
              {pickLang(lang, { es: 'Puntuación final', ca: 'Puntuació final', en: 'Final score' })}:
            </p>
            <div className="text-4xl font-black text-white mb-4">{score}</div>
            <button
              type="button"
              onClick={resetGame}
              className="w-full py-3 rounded-xl bg-[#9146ff] hover:bg-[#a78bfa] border border-transparent text-white font-bold text-sm shadow-[0_10px_24px_rgba(145,70,255,0.35)] transition-all"
            >
              <Play className="w-5 h-5 mr-2" />
              {pickLang(lang, { es: 'Volver a jugar', ca: 'Tornar a jugar', en: 'Play again' })}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
