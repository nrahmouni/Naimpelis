import React, { useEffect, useRef, useCallback } from 'react';

export interface FloatingParticle {
  id: string;
  char: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  scale: number;
  opacity: number;
  rotation: number;
  vRot: number;
  wobbleSpeed: number;
  wobbleAmp: number;
  birth: number;
}

interface FlyingEmojiCanvasProps {
  incomingReactions?: Array<{ id: string; emoji: string; fromUser?: string }>;
  onClearIncoming?: () => void;
  className?: string;
}

export const FlyingEmojiCanvas: React.FC<FlyingEmojiCanvasProps> = ({
  incomingReactions = [],
  onClearIncoming,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<FloatingParticle[]>([]);
  const animFrameRef = useRef<number | null>(null);

  const spawnEmoji = useCallback((emoji: string, startXPercent?: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = canvas.width || 300;
    const height = canvas.height || 400;

    const basePct = typeof startXPercent === 'number' ? startXPercent : 0.6 + Math.random() * 0.35;
    const x = Math.max(20, Math.min(width - 20, width * basePct + (Math.random() * 40 - 20)));
    const y = height - 10;

    const p: FloatingParticle = {
      id: `${Date.now()}-${Math.random()}`,
      char: emoji,
      x,
      y,
      vx: (Math.random() - 0.5) * 1.8,
      vy: -(2.8 + Math.random() * 2.2),
      scale: 0.8 + Math.random() * 0.6,
      opacity: 1,
      rotation: (Math.random() - 0.5) * 0.4,
      vRot: (Math.random() - 0.5) * 0.05,
      wobbleSpeed: 0.05 + Math.random() * 0.05,
      wobbleAmp: 1.5 + Math.random() * 2.5,
      birth: Date.now(),
    };
    particlesRef.current.push(p);
  }, []);

  // Ingest incoming reactions
  useEffect(() => {
    if (!incomingReactions || incomingReactions.length === 0) return;
    for (const r of incomingReactions) {
      spawnEmoji(r.emoji);
    }
    if (onClearIncoming) onClearIncoming();
  }, [incomingReactions, spawnEmoji, onClearIncoming]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let isRunning = true;

    const resize = () => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width || window.innerWidth;
      canvas.height = rect.height || window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const render = () => {
      if (!isRunning || !canvas || !ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const now = Date.now();
      const nextParticles: FloatingParticle[] = [];

      for (const p of particlesRef.current) {
        const age = now - p.birth;
        if (age > 2600) continue; // particle lifespan 2.6s

        p.y += p.vy;
        p.x += p.vx + Math.sin(age * p.wobbleSpeed * 0.1) * p.wobbleAmp * 0.4;
        p.rotation += p.vRot;
        p.opacity = Math.max(0, 1 - age / 2600);

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = p.opacity;
        ctx.font = `${Math.round(26 * p.scale)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.char, 0, 0);
        ctx.restore();

        nextParticles.push(p);
      }

      particlesRef.current = nextParticles;

      if (isRunning) {
        animFrameRef.current = requestAnimationFrame(render);
      }
    };

    animFrameRef.current = requestAnimationFrame(render);

    return () => {
      isRunning = false;
      window.removeEventListener('resize', resize);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none absolute inset-0 z-[120] w-full h-full ${className}`}
    />
  );
};
