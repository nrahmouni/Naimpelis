import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { RotateCcw, Sparkles, Wind } from 'lucide-react';
import { PHYSICS_PIECES, type PhysicsPieceSpec } from '../data/solidoCatalog';
import {
  applyImpulseBurst,
  createPhysicsBodies,
  stepPhysicsWorld,
  type PhysicsBody,
} from '../engine/physicsTrayEngine';

interface DragState {
  bodyId: string;
  pointerId: number;
  offsetX: number;
  offsetY: number;
  startClientX: number;
  startClientY: number;
  lastX: number;
  lastY: number;
  lastTime: number;
  moved: boolean;
}

export const SolidoPhysicsTray: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const bodyElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const bodiesRef = useRef<PhysicsBody[]>([]);
  const dragRef = useRef<DragState | null>(null);
  const inViewRef = useRef(false);

  const [zeroGravity, setZeroGravity] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [selectedPiece, setSelectedPiece] = useState<PhysicsPieceSpec>(PHYSICS_PIECES[0]);

  const zeroGravityRef = useRef(zeroGravity);
  zeroGravityRef.current = zeroGravity;

  const syncDomPositions = useCallback(() => {
    for (const body of bodiesRef.current) {
      const el = bodyElsRef.current.get(body.id);
      if (!el) continue;
      const tx = body.x - body.width * 0.5;
      const ty = body.y - body.height * 0.5;
      el.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) rotate(${body.angle.toFixed(3)}rad)`;
    }
  }, []);

  const resetBodies = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    bodiesRef.current = createPhysicsBodies(PHYSICS_PIECES, {
      width: Math.max(el.clientWidth, 320),
      height: Math.max(el.clientHeight, 360),
    });
    syncDomPositions();
  }, [syncDomPositions]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (ev: MediaQueryListEvent) => setReducedMotion(ev.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || reducedMotion) return;

    resetBodies();

    const observer = new IntersectionObserver(
      (entries) => {
        inViewRef.current = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0.08 }
    );
    observer.observe(stage);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(stage.clientWidth, 320);
      const h = Math.max(stage.clientHeight, 360);
      for (const body of bodiesRef.current) {
        body.x = Math.min(w - body.width * 0.5 - 10, Math.max(body.width * 0.5 + 10, body.x));
        body.y = Math.min(h - body.height * 0.5 - 10, Math.max(body.height * 0.5 + 10, body.y));
      }
      syncDomPositions();
    });
    resizeObserver.observe(stage);

    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.032);
      lastTime = now;
      if (inViewRef.current) {
        stepPhysicsWorld(
          bodiesRef.current,
          { width: Math.max(stage.clientWidth, 320), height: Math.max(stage.clientHeight, 360) },
          dt,
          {
            gravityY: zeroGravityRef.current ? 0 : 980,
            damping: zeroGravityRef.current ? 0.996 : 0.992,
            restitution: zeroGravityRef.current ? 0.82 : 0.44,
          }
        );
        syncDomPositions();
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      resizeObserver.disconnect();
    };
  }, [reducedMotion, resetBodies, syncDomPositions]);

  const handlePiecePointerDown = (piece: PhysicsPieceSpec, e: React.PointerEvent<HTMLButtonElement>) => {
    if (reducedMotion) {
      setSelectedPiece(piece);
      return;
    }
    const stage = stageRef.current;
    if (!stage) return;
    const body = bodiesRef.current.find((b) => b.id === piece.id);
    if (!body) return;

    const rect = stage.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    body.pinned = true;
    body.vx = 0;
    body.vy = 0;
    body.angularVelocity = 0;

    dragRef.current = {
      bodyId: piece.id,
      pointerId: e.pointerId,
      offsetX: body.x - localX,
      offsetY: body.y - localY,
      startClientX: e.clientX,
      startClientY: e.clientY,
      lastX: localX,
      lastY: localY,
      lastTime: performance.now(),
      moved: false,
    };

    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePiecePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage || drag.pointerId !== e.pointerId) return;

    const body = bodiesRef.current.find((b) => b.id === drag.bodyId);
    if (!body) return;

    const rect = stage.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const now = performance.now();
    const dt = Math.max((now - drag.lastTime) / 1000, 0.008);

    if (Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 6) {
      drag.moved = true;
    }

    const nextX = Math.min(
      rect.width - body.width * 0.5 - 10,
      Math.max(body.width * 0.5 + 10, localX + drag.offsetX)
    );
    const nextY = Math.min(
      rect.height - body.height * 0.5 - 10,
      Math.max(body.height * 0.5 + 10, localY + drag.offsetY)
    );

    body.vx = Math.max(-1400, Math.min(1400, (localX - drag.lastX) / dt));
    body.vy = Math.max(-1400, Math.min(1400, (localY - drag.lastY) / dt));
    body.x = nextX;
    body.y = nextY;

    drag.lastX = localX;
    drag.lastY = localY;
    drag.lastTime = now;
    syncDomPositions();
  };

  const handlePiecePointerUp = (piece: PhysicsPieceSpec, e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const body = bodiesRef.current.find((b) => b.id === drag.bodyId);
    if (body) {
      body.pinned = false;
      body.angularVelocity = Math.max(-4, Math.min(4, body.vx * 0.0025));
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setSelectedPiece(piece);
    dragRef.current = null;
  };

  const handleShake = () => {
    applyImpulseBurst(bodiesRef.current, 620);
  };

  const handleToggleGravity = () => {
    setZeroGravity((prev) => {
      const next = !prev;
      if (next) {
        applyImpulseBurst(bodiesRef.current, 260);
      }
      return next;
    });
  };

  const pieceSurfaceClass = (variant: PhysicsPieceSpec['variant'], isSelected: boolean): string => {
    const ring = isSelected ? 'ring-2 ring-[#FF4D00] ring-offset-2 ring-offset-[#EAE7DF]' : '';
    if (variant === 'accent') {
      return `bg-[#FF4D00] text-white border-[#D94100] ${ring}`;
    }
    if (variant === 'dark') {
      return `bg-[#141413] text-[#F3F1EC] border-[#2C2C2A] ${ring}`;
    }
    return `bg-[#FAF9F6] text-[#141413] border-[#D6D2C7] ${ring}`;
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
      {/* Interactive Physics Stage */}
      <div className="flex flex-col lg:col-span-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#4F4D47]">
            Arrastra y lanza los módulos para probar colisiones, o pulsa cualquiera para ver su ficha técnica.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShake}
              disabled={reducedMotion}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#141413]/15 bg-white px-3.5 py-2 text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413]/40 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#FF4D00]" />
              <span>Impulsar</span>
            </button>
            <button
              type="button"
              onClick={handleToggleGravity}
              disabled={reducedMotion}
              aria-pressed={zeroGravity}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 ${
                zeroGravity
                  ? 'border-[#FF4D00] bg-[#FF4D00] text-white'
                  : 'border-[#141413]/15 bg-white text-[#141413] hover:border-[#141413]/40'
              }`}
            >
              <Wind className="h-3.5 w-3.5" />
              <span>{zeroGravity ? 'Gravedad cero' : 'Gravedad 1G'}</span>
            </button>
            <button
              type="button"
              onClick={resetBodies}
              disabled={reducedMotion}
              aria-label="Reiniciar piezas"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#141413]/15 bg-white text-[#141413] transition-colors hover:border-[#141413]/40 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div
          ref={stageRef}
          className="relative min-h-[380px] flex-1 overflow-hidden rounded-2xl border border-[#141413]/12 bg-[#EAE7DF] select-none touch-none"
          style={{
            backgroundImage:
              'radial-gradient(rgba(20,20,19,0.11) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        >
          {reducedMotion ? (
            <div className="flex flex-wrap gap-3 p-6">
              {PHYSICS_PIECES.map((piece) => (
                <button
                  key={piece.id}
                  type="button"
                  onClick={() => setSelectedPiece(piece)}
                  className={`rounded-lg border px-4 py-3 text-sm font-semibold transition-transform hover:-translate-y-0.5 whitespace-nowrap ${pieceSurfaceClass(
                    piece.variant,
                    selectedPiece.id === piece.id
                  )}`}
                >
                  {piece.label}
                </button>
              ))}
            </div>
          ) : (
            PHYSICS_PIECES.map((piece) => {
              const isSelected = selectedPiece.id === piece.id;
              return (
                <button
                  key={piece.id}
                  ref={(node) => {
                    if (node) bodyElsRef.current.set(piece.id, node);
                    else bodyElsRef.current.delete(piece.id);
                  }}
                  type="button"
                  onPointerDown={(e) => handlePiecePointerDown(piece, e)}
                  onPointerMove={handlePiecePointerMove}
                  onPointerUp={(e) => handlePiecePointerUp(piece, e)}
                  onClick={() => setSelectedPiece(piece)}
                  style={{
                    width: piece.width,
                    height: piece.height,
                    willChange: 'transform',
                  }}
                  className={`absolute top-0 left-0 flex cursor-grab items-center justify-center rounded-lg border px-3 text-xs font-semibold tracking-tight shadow-sm active:cursor-grabbing whitespace-nowrap ${pieceSurfaceClass(
                    piece.variant,
                    isSelected
                  )}`}
                >
                  {piece.label}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Selected Component Spec Readout */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#141413]/12 bg-[#FAF9F6] p-7 lg:col-span-4">
        <AnimatePresence mode="wait">
          <motion.div
            key={selectedPiece.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="flex h-full flex-col justify-between gap-6"
          >
            <div>
              <div className="flex items-center gap-2 text-xs text-[#6B6860]">
                <span>{selectedPiece.category}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{selectedPiece.tolerance}</span>
              </div>
              <h3 className="mt-3 text-2xl font-bold tracking-tight text-[#141413]">
                {selectedPiece.label}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#45433D]">
                {selectedPiece.summary}
              </p>
            </div>

            <dl className="space-y-4 border-t border-[#141413]/10 pt-5 text-sm">
              <div>
                <dt className="text-xs text-[#6B6860]">Material y proceso</dt>
                <dd className="mt-1 font-medium text-[#141413]">{selectedPiece.material}</dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-[#141413]/8 pt-4">
                <dt className="text-xs text-[#6B6860]">Tolerancia verificada</dt>
                <dd className="font-mono font-semibold tabular-nums text-[#FF4D00]">
                  {selectedPiece.tolerance}
                </dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-[#141413]/8 pt-4">
                <dt className="text-xs text-[#6B6860]">Masa relativa de simulación</dt>
                <dd className="font-mono font-semibold tabular-nums text-[#141413]">
                  {selectedPiece.mass.toFixed(1)} u
                </dd>
              </div>
            </dl>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};
