import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Maximize2, X } from 'lucide-react';
import { Application, Assets, DisplacementFilter, Sprite, Texture } from 'pixi.js';
import { ARCHITECTURAL_WORKS, type ArchitecturalWork } from '../data/verticeCatalog';

function createArchitecturalWaveDisplacementCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const imgData = ctx.createImageData(256, 256);
  const data = imgData.data;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const idx = (y * 256 + x) * 4;
      const flute = Math.sin((x / 256) * Math.PI * 16) * 0.55;
      const ripple = Math.cos(((x + y) / 256) * Math.PI * 6) * 0.45;
      const r = Math.round(128 + (flute + ripple) * 90);
      const g = Math.round(128 + Math.sin((y / 256) * Math.PI * 8) * 75);
      data[idx] = Math.max(0, Math.min(255, r));
      data[idx + 1] = Math.max(0, Math.min(255, g));
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function fitCoverSprite(sprite: Sprite, stageW: number, stageH: number, scaleBoost = 1.07): void {
  const texW = Math.max(sprite.texture.width, 1);
  const texH = Math.max(sprite.texture.height, 1);
  const scale = Math.max(stageW / texW, stageH / texH) * scaleBoost;
  sprite.scale.set(scale);
  sprite.anchor.set(0.5);
  sprite.x = stageW * 0.5;
  sprite.y = stageH * 0.5;
}

export const VerticeWorksIndex: React.FC = () => {
  const [activeId, setActiveId] = useState<string>(ARCHITECTURAL_WORKS[0].id);
  const [lightboxWork, setLightboxWork] = useState<ArchitecturalWork | null>(null);
  const [pixiReady, setPixiReady] = useState<boolean>(false);

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const pixiAppRef = useRef<Application | null>(null);
  const spriteRef = useRef<Sprite | null>(null);
  const textureCacheRef = useRef<Map<string, Texture>>(new Map());
  const pulseIntensityRef = useRef<number>(18);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const activeWork =
    ARCHITECTURAL_WORKS.find((item) => item.id === activeId) ?? ARCHITECTURAL_WORKS[0];

  // Mount PixiJS v8 WebGL stage for reactive optical refraction & parallax on hovered work
  useEffect(() => {
    const container = stageWrapRef.current;
    if (!container) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let cancelled = false;
    let appInstance: Application | null = null;
    let displacementTexture: Texture | null = null;
    let isVisible = true;

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    intersectionObserver.observe(container);

    const resizeObserver = new ResizeObserver((entries) => {
      const app = pixiAppRef.current;
      const sprite = spriteRef.current;
      if (!app || !sprite) return;
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 240);
        const h = Math.max(Math.floor(entry.contentRect.height), 240);
        app.renderer.resize(w, h);
        fitCoverSprite(sprite, w, h);
      }
    });
    resizeObserver.observe(container);

    const onPointerMove = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerRef.current.x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerRef.current.y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
      pointerRef.current.active = true;
    };
    const onPointerLeave = () => {
      pointerRef.current.active = false;
    };
    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave);

    const initPixi = async () => {
      try {
        const app = new Application();
        const width = Math.max(container.clientWidth, 320);
        const height = Math.max(container.clientHeight, 320);
        await app.init({
          width,
          height,
          background: '#0F0F11',
          antialias: true,
          resolution: Math.min(window.devicePixelRatio || 1, 1.5),
          autoDensity: true,
          preference: 'webgl',
        });

        if (cancelled) {
          app.destroy(true);
          return;
        }

        appInstance = app;
        pixiAppRef.current = app;
        app.canvas.style.display = 'block';
        app.canvas.style.width = '100%';
        app.canvas.style.height = '100%';
        container.appendChild(app.canvas);

        const initialTexture = await Assets.load<Texture>(ARCHITECTURAL_WORKS[0].image);
        if (cancelled) {
          app.destroy(true);
          return;
        }
        textureCacheRef.current.set(ARCHITECTURAL_WORKS[0].image, initialTexture);

        const sprite = new Sprite(initialTexture);
        fitCoverSprite(sprite, width, height);
        spriteRef.current = sprite;
        app.stage.addChild(sprite);

        // Procedural fluted-glass displacement map
        const waveCanvas = createArchitecturalWaveDisplacementCanvas();
        displacementTexture = Texture.from(waveCanvas);
        displacementTexture.source.addressMode = 'repeat';
        const displacementSprite = new Sprite(displacementTexture);
        displacementSprite.width = width;
        displacementSprite.height = height;
        app.stage.addChild(displacementSprite);

        const filter = new DisplacementFilter({
          sprite: displacementSprite,
          scale: reducedMotion ? 0 : 12,
        });
        sprite.filters = [filter];

        let curOffsetX = 0;
        let curOffsetY = 0;

        app.ticker.add((ticker) => {
          if (!isVisible || cancelled) return;
          const dt = Math.min(ticker.deltaMS / 1000, 0.05);

          if (!reducedMotion) {
            displacementSprite.x += 22 * dt;
            displacementSprite.y += 9 * dt;

            const targetScale = pointerRef.current.active ? 16 : 3.5;
            pulseIntensityRef.current +=
              (targetScale - pulseIntensityRef.current) * Math.min(1, dt * 4.5);
            filter.scale.x = pulseIntensityRef.current;
            filter.scale.y = pulseIntensityRef.current * 0.55;

            const targetX = pointerRef.current.active ? -pointerRef.current.x * 16 : 0;
            const targetY = pointerRef.current.active ? -pointerRef.current.y * 12 : 0;
            curOffsetX += (targetX - curOffsetX) * Math.min(1, dt * 5);
            curOffsetY += (targetY - curOffsetY) * Math.min(1, dt * 5);

            sprite.x = app.renderer.width * 0.5 + curOffsetX;
            sprite.y = app.renderer.height * 0.5 + curOffsetY;
          }
        });

        setPixiReady(true);
      } catch {
        setPixiReady(false);
      }
    };

    void initPixi();

    return () => {
      cancelled = true;
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      if (displacementTexture) {
        displacementTexture.destroy(true);
      }
      if (appInstance) {
        appInstance.destroy(true);
        pixiAppRef.current = null;
        spriteRef.current = null;
      }
      textureCacheRef.current.clear();
    };
  }, []);

  // Swap active texture smoothly with an optical ripple pulse on selection change
  useEffect(() => {
    const sprite = spriteRef.current;
    const app = pixiAppRef.current;
    if (!sprite || !app) return;

    let cancelled = false;
    const swapTexture = async () => {
      try {
        let texture = textureCacheRef.current.get(activeWork.image);
        if (!texture) {
          texture = await Assets.load<Texture>(activeWork.image);
          textureCacheRef.current.set(activeWork.image, texture);
        }
        if (cancelled || !spriteRef.current || !pixiAppRef.current) return;
        spriteRef.current.texture = texture;
        fitCoverSprite(
          spriteRef.current,
          pixiAppRef.current.renderer.width,
          pixiAppRef.current.renderer.height
        );
        pulseIntensityRef.current = 32;
      } catch {
        // Fallback <img> remains behind canvas
      }
    };

    void swapTexture();
    return () => {
      cancelled = true;
    };
  }, [activeWork.image]);

  // Lightbox keyboard dismissal
  useEffect(() => {
    if (!lightboxWork) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightboxWork(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxWork]);

  return (
    <section
      id="obras"
      className="border-t border-[#D6D0C4] bg-[#EFECE6] py-20 text-[#121211] lg:py-28"
    >
      <div className="mx-auto max-w-[1360px] px-6 lg:px-10">
        <div className="mb-12 flex flex-col justify-between gap-6 border-b border-[#D6D0C4] pb-8 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[11px] tracking-[0.2em] text-[#78716C] uppercase">
              02 · Índice de obra construida
            </p>
            <h2
              className="mt-3 text-3xl font-extrabold tracking-[-0.03em] text-[#121211] sm:text-5xl"
              style={{ fontFamily: 'Manrope, sans-serif' }}
            >
              Obras seleccionadas
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#57534E]">
            Pasa el cursor sobre cada obra para activar la previsualización óptica en PixiJS o
            abre la ficha monográfica completa.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          {/* Left: Architectural typographic index */}
          <div className="lg:col-span-7">
            <ul className="divide-y divide-[#D6D0C4] border-b border-[#D6D0C4]">
              {ARCHITECTURAL_WORKS.map((work) => {
                const isActive = work.id === activeWork.id;
                return (
                  <li key={work.id}>
                    <div
                      className={`group flex flex-col gap-3 py-6 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                        isActive ? 'bg-[#E5E0D6]/70 px-4 -mx-4' : 'hover:bg-[#E8E4DC]/50'
                      }`}
                      onMouseEnter={() => setActiveId(work.id)}
                    >
                      <button
                        type="button"
                        onFocus={() => setActiveId(work.id)}
                        onClick={() => setActiveId(work.id)}
                        className="flex flex-1 flex-col text-left sm:flex-row sm:items-baseline sm:gap-6"
                      >
                        <span className="font-mono text-xs tracking-[0.12em] text-[#78716C]">
                          {work.code}
                        </span>
                        <div>
                          <h3
                            className={`text-2xl font-bold tracking-[-0.025em] transition-colors sm:text-3xl ${
                              isActive ? 'text-[#121211]' : 'text-[#44403C] group-hover:text-[#121211]'
                            }`}
                            style={{ fontFamily: 'Manrope, sans-serif' }}
                          >
                            {work.title}
                          </h3>
                          <p className="mt-1 text-sm text-[#57534E]">{work.subtitle}</p>
                        </div>
                      </button>

                      <div className="flex items-center justify-between gap-6 sm:justify-end">
                        <div className="text-left font-mono text-[11px] leading-snug text-[#78716C] sm:text-right">
                          <div className="text-[#121211]">
                            {work.city} · {work.year}
                          </div>
                          <div>
                            {work.discipline} · {work.areaSqm}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setLightboxWork(work)}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-[#C7C1B5] text-[#121211] transition-colors hover:border-[#D97706] hover:bg-[#D97706] hover:text-[#0B0B0C]"
                          aria-label={`Abrir ficha de ${work.title}`}
                        >
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Active work architectural summary strip */}
            <div className="mt-8 grid grid-cols-1 gap-6 border-l-2 border-[#D97706] pl-5 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <p className="text-sm leading-relaxed text-[#292524]">{activeWork.summary}</p>
              </div>
              <div className="space-y-1 font-mono text-[11px] text-[#57534E]">
                <div className="text-[#78716C] uppercase">Especificación lumínica</div>
                <div className="text-[#121211]">{activeWork.lightSpec}</div>
                <div className="pt-2 text-[#78716C] uppercase">Cliente</div>
                <div className="text-[#121211]">{activeWork.client}</div>
              </div>
            </div>
          </div>

          {/* Right: Live PixiJS v8 optical preview canvas */}
          <div className="lg:col-span-5">
            <div className="relative aspect-[4/3] w-full overflow-hidden border border-[#C7C1B5] bg-[#111113]">
              {!pixiReady && (
                <img
                  src={activeWork.image}
                  alt={activeWork.imageAlt}
                  className="h-full w-full object-cover"
                />
              )}
              <div
                ref={stageWrapRef}
                className={`absolute inset-0 h-full w-full ${pixiReady ? 'opacity-100' : 'opacity-0'}`}
                aria-label={`Vista óptica interactiva de ${activeWork.title}`}
              />
              <button
                type="button"
                onClick={() => setLightboxWork(activeWork)}
                className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 border border-[#2A2A2E] bg-[#111113] px-3 py-1.5 font-mono text-[11px] text-[#EFECE6] transition-colors hover:border-[#D97706]"
              >
                <Maximize2 className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
                <span>Inspeccionar obra</span>
              </button>
            </div>

            <div className="mt-3 flex items-center justify-between font-mono text-[11px] text-[#57534E]">
              <span>
                {activeWork.code} · {activeWork.title}
              </span>
              <span>Motor óptico PixiJS WebGL · Refracción reactiva</span>
            </div>
          </div>
        </div>
      </div>

      {/* Monograph Lightbox Modal */}
      {lightboxWork && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0B0C]/90 p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vertice-lightbox-title"
          onClick={() => setLightboxWork(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto border border-[#2B2B30] bg-[#111113] text-[#EFECE6]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#232327] px-6 py-4">
              <div className="font-mono text-xs tracking-[0.14em] text-[#A8A29E] uppercase">
                {lightboxWork.code} · {lightboxWork.city} ({lightboxWork.year})
              </div>
              <button
                type="button"
                onClick={() => setLightboxWork(null)}
                className="inline-flex items-center gap-1.5 border border-[#2A2A2E] px-3 py-1 font-mono text-xs text-[#EFECE6] transition-colors hover:border-[#D97706]"
              >
                <span>Cerrar</span>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="aspect-[16/10] w-full bg-[#0B0B0C]">
              <img
                src={lightboxWork.image}
                alt={lightboxWork.imageAlt}
                className="h-full w-full object-cover"
              />
            </div>

            <div className="grid grid-cols-1 gap-6 p-6 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <h3
                  id="vertice-lightbox-title"
                  className="text-2xl font-bold tracking-[-0.02em] text-[#EFECE6]"
                  style={{ fontFamily: 'Manrope, sans-serif' }}
                >
                  {lightboxWork.title}
                </h3>
                <p className="mt-1 text-sm text-[#A8A29E]">{lightboxWork.subtitle}</p>
                <p className="mt-4 text-sm leading-relaxed text-[#D6D3D1]">
                  {lightboxWork.summary}
                </p>
              </div>
              <div className="space-y-3 border-t border-[#232327] pt-4 font-mono text-xs sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
                <div>
                  <div className="text-[10px] text-[#78716C] uppercase">Superficie</div>
                  <div className="mt-0.5 text-[#EFECE6]">{lightboxWork.areaSqm}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#78716C] uppercase">Óptica</div>
                  <div className="mt-0.5 text-[#EFECE6]">{lightboxWork.lightSpec}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#78716C] uppercase">Materialidad</div>
                  <div className="mt-0.5 text-[#EFECE6]">{lightboxWork.materials.join(' · ')}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
