import React, { useEffect, useRef, useState } from 'react';
import { Orbit, RotateCcw, Zap } from 'lucide-react';
import { MATERIAL_SAMPLES, type MaterialSampleSpec } from '../data/verticeCatalog';
import {
  createMaterialBodies,
  stepMaterialWorld,
  triggerMaterialImpulse,
  type MaterialBody,
} from '../engine/materialPhysicsEngine';

export const VerticeMaterialsTray: React.FC = () => {
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const blockRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const bodiesRef = useRef<MaterialBody[]>([]);
  const gravityEnabledRef = useRef<boolean>(true);
  const dragStateRef = useRef<{
    id: string;
    pointerId: number;
    offsetX: number;
    offsetY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
  } | null>(null);

  const [gravityOn, setGravityOn] = useState<boolean>(true);
  const [selectedId, setSelectedId] = useState<string>(MATERIAL_SAMPLES[0].id);

  const selectedSample: MaterialSampleSpec =
    MATERIAL_SAMPLES.find((item) => item.id === selectedId) ?? MATERIAL_SAMPLES[0];

  const syncDomTransforms = () => {
    for (const body of bodiesRef.current) {
      const el = blockRefs.current.get(body.id);
      if (!el) continue;
      el.style.transform = `translate3d(${(body.x - body.width * 0.5).toFixed(1)}px, ${(
        body.y -
        body.height * 0.5
      ).toFixed(1)}px, 0) rotate(${body.angle.toFixed(3)}rad)`;
    }
  };

  useEffect(() => {
    const arena = arenaRef.current;
    if (!arena) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const initBodies = () => {
      const rect = arena.getBoundingClientRect();
      bodiesRef.current = createMaterialBodies(MATERIAL_SAMPLES, {
        width: Math.max(rect.width, 320),
        height: Math.max(rect.height, 360),
      });
      syncDomTransforms();
    };
    initBodies();

    let isVisible = true;
    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    intersectionObserver.observe(arena);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 320);
        const h = Math.max(entry.contentRect.height, 360);
        for (const body of bodiesRef.current) {
          body.x = Math.min(w - body.width * 0.5 - 10, Math.max(body.width * 0.5 + 10, body.x));
          body.y = Math.min(h - body.height * 0.5 - 10, Math.max(body.height * 0.5 + 10, body.y));
        }
        syncDomTransforms();
      }
    });
    resizeObserver.observe(arena);

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.032);
      lastTime = now;

      if (isVisible && !reducedMotion) {
        const rect = arena.getBoundingClientRect();
        stepMaterialWorld(
          bodiesRef.current,
          { width: Math.max(rect.width, 320), height: Math.max(rect.height, 360) },
          dt,
          {
            gravityY: gravityEnabledRef.current ? 960 : 0,
            damping: gravityEnabledRef.current ? 0.992 : 0.997,
          }
        );
        syncDomTransforms();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, []);

  const handleToggleGravity = () => {
    const next = !gravityOn;
    setGravityOn(next);
    gravityEnabledRef.current = next;
    if (!next) {
      triggerMaterialImpulse(bodiesRef.current, 180);
    }
  };

  const handleImpulse = () => {
    triggerMaterialImpulse(bodiesRef.current, 520);
  };

  const handleReset = () => {
    const arena = arenaRef.current;
    if (!arena) return;
    const rect = arena.getBoundingClientRect();
    bodiesRef.current = createMaterialBodies(MATERIAL_SAMPLES, {
      width: Math.max(rect.width, 320),
      height: Math.max(rect.height, 360),
    });
    syncDomTransforms();
  };

  const handleBlockPointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
    sample: MaterialSampleSpec
  ) => {
    const arena = arenaRef.current;
    if (!arena) return;
    const body = bodiesRef.current.find((b) => b.id === sample.id);
    if (!body) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedId(sample.id);

    const rect = arena.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;

    body.pinned = true;
    body.vx = 0;
    body.vy = 0;
    body.angularVelocity = 0;

    dragStateRef.current = {
      id: sample.id,
      pointerId: event.pointerId,
      offsetX: body.x - px,
      offsetY: body.y - py,
      lastX: px,
      lastY: py,
      lastTime: performance.now(),
    };
  };

  const handleBlockPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const arena = arenaRef.current;
    if (!drag || !arena || drag.pointerId !== event.pointerId) return;

    const body = bodiesRef.current.find((b) => b.id === drag.id);
    if (!body) return;

    const rect = arena.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const now = performance.now();
    const dt = Math.max((now - drag.lastTime) / 1000, 0.008);

    const nextX = Math.min(
      rect.width - body.width * 0.5 - 10,
      Math.max(body.width * 0.5 + 10, px + drag.offsetX)
    );
    const nextY = Math.min(
      rect.height - body.height * 0.5 - 10,
      Math.max(body.height * 0.5 + 10, py + drag.offsetY)
    );

    body.vx = Math.max(-1400, Math.min(1400, (px - drag.lastX) / dt));
    body.vy = Math.max(-1400, Math.min(1400, (py - drag.lastY) / dt));
    body.x = nextX;
    body.y = nextY;

    drag.lastX = px;
    drag.lastY = py;
    drag.lastTime = now;
    syncDomTransforms();
  };

  const handleBlockPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const body = bodiesRef.current.find((b) => b.id === drag.id);
    if (body) {
      body.pinned = false;
      body.angularVelocity = body.vx * 0.002;
    }
    dragStateRef.current = null;
  };

  return (
    <section
      id="materiales"
      className="border-t border-[#D6D0C4] bg-[#EFECE6] py-20 text-[#121211] lg:py-28"
    >
      <div className="mx-auto max-w-[1360px] px-6 lg:px-10">
        <div className="mb-10 flex flex-col justify-between gap-6 border-b border-[#D6D0C4] pb-8 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[11px] tracking-[0.2em] text-[#78716C] uppercase">
              04 · Mesa física de muestrario
            </p>
            <h2
              className="mt-3 text-3xl font-extrabold tracking-[-0.03em] text-[#121211] sm:text-5xl"
              style={{ fontFamily: 'Manrope, sans-serif' }}
            >
              Materia, masa y reflectancia
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleGravity}
              className={`inline-flex items-center gap-2 border px-3.5 py-2 font-mono text-xs transition-colors ${
                gravityOn
                  ? 'border-[#121211] bg-[#121211] text-[#EFECE6]'
                  : 'border-[#D97706] bg-[#D97706] font-semibold text-[#0B0B0C]'
              }`}
            >
              <Orbit className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{gravityOn ? 'Gravedad 1G' : 'Gravedad cero'}</span>
            </button>
            <button
              type="button"
              onClick={handleImpulse}
              className="inline-flex items-center gap-2 border border-[#B5AFA3] bg-[#E5E0D6] px-3.5 py-2 font-mono text-xs text-[#121211] transition-colors hover:border-[#121211]"
            >
              <Zap className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
              <span>Impulsar</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-2 border border-[#B5AFA3] px-3.5 py-2 font-mono text-xs text-[#57534E] transition-colors hover:border-[#121211] hover:text-[#121211]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reiniciar</span>
            </button>
          </div>
        </div>

        {/* Interactive physics workbench */}
        <div
          ref={arenaRef}
          className="relative h-[400px] w-full overflow-hidden border border-[#C7C1B5] bg-[#E5E0D6] select-none sm:h-[430px]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(18,18,17,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(18,18,17,0.05) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        >
          <div className="pointer-events-none absolute top-3 left-4 font-mono text-[10px] tracking-[0.16em] text-[#78716C] uppercase">
            Arrastra y lanza las muestras arquitectónicas · Colisión según densidad real
          </div>

          {MATERIAL_SAMPLES.map((sample) => {
            const isSelected = sample.id === selectedSample.id;
            return (
              <div
                key={sample.id}
                ref={(node) => {
                  if (node) blockRefs.current.set(sample.id, node);
                  else blockRefs.current.delete(sample.id);
                }}
                onPointerDown={(e) => handleBlockPointerDown(e, sample)}
                onPointerMove={handleBlockPointerMove}
                onPointerUp={handleBlockPointerUp}
                onPointerCancel={handleBlockPointerUp}
                onClick={() => setSelectedId(sample.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedId(sample.id);
                  }
                }}
                style={{
                  width: `${sample.width}px`,
                  height: `${sample.height}px`,
                  backgroundColor: sample.surfaceColor,
                  color: sample.textColor,
                  borderColor: isSelected ? '#D97706' : 'rgba(18,18,17,0.22)',
                }}
                className="absolute top-0 left-0 flex cursor-grab flex-col justify-between border px-3 py-2 shadow-sm active:cursor-grabbing"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] tracking-[0.1em] opacity-75">
                    {sample.code}
                  </span>
                  <span
                    className="h-1.5 w-6"
                    style={{ backgroundColor: sample.accentStripe }}
                    aria-hidden="true"
                  />
                </div>
                <div className="truncate text-xs font-bold tracking-[-0.01em]">{sample.name}</div>
              </div>
            );
          })}
        </div>

        {/* Selected material technical specification strip */}
        <div className="mt-6 grid grid-cols-1 gap-6 border border-[#C7C1B5] bg-[#F5F2EC] p-6 md:grid-cols-12 md:items-center">
          <div className="flex items-center gap-4 md:col-span-4">
            <div
              className="h-12 w-12 shrink-0 border border-[#121211]/15"
              style={{ backgroundColor: selectedSample.surfaceColor }}
              aria-hidden="true"
            />
            <div>
              <div className="font-mono text-[11px] text-[#78716C]">
                {selectedSample.code} · {selectedSample.origin}
              </div>
              <h3
                className="text-lg font-bold text-[#121211]"
                style={{ fontFamily: 'Manrope, sans-serif' }}
              >
                {selectedSample.name}
              </h3>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-[#D6D0C4] pt-4 font-mono md:col-span-4 md:border-t-0 md:border-x md:px-6 md:pt-0">
            <div>
              <div className="text-[10px] text-[#78716C] uppercase">Densidad</div>
              <div className="mt-0.5 text-sm font-semibold text-[#121211]">
                {selectedSample.densityKgM3} kg/m³
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#78716C] uppercase">Acústica</div>
              <div className="mt-0.5 text-sm font-semibold text-[#121211]">
                {selectedSample.absorptionAw}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#78716C] uppercase">Reflectancia</div>
              <div className="mt-0.5 text-sm font-semibold text-[#121211]">
                {selectedSample.reflectanceLrv}
              </div>
            </div>
          </div>

          <div className="text-sm leading-relaxed text-[#44403C] md:col-span-4">
            {selectedSample.application}
          </div>
        </div>
      </div>
    </section>
  );
};
