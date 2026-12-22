import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { ArrowDownRight } from 'lucide-react';
import {
  EXPLODED_CHAPTERS,
  type SolidoFinishId,
} from './data/solidoCatalog';
import { SolidoThreeStage } from './components/SolidoThreeStage';
import { SolidoPhysicsTray } from './components/SolidoPhysicsTray';
import { SolidoPrototypeGallery } from './components/SolidoPrototypeGallery';
import { SolidoPixiLab } from './components/SolidoPixiLab';
import { SolidoContactSection } from './components/SolidoContactSection';

gsap.registerPlugin(ScrollTrigger);

export const SolidoExperience: React.FC = () => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const storyTriggerRef = useRef<HTMLDivElement | null>(null);
  const lenisRef = useRef<Lenis | null>(null);

  const [scrollExplode, setScrollExplode] = useState(0);
  const [manualExplode, setManualExplode] = useState<number | null>(null);
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [activeFinishId, setActiveFinishId] = useState<SolidoFinishId>('bone');
  const [preselectedProduct, setPreselectedProduct] = useState('S-01 Field Synthesizer');

  // Ensure document scrolls cleanly and updates page title while viewing /solido
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'SÓLIDO LAB — Instrumentos Acústicos y Diseño Industrial';

    const html = document.documentElement;
    const body = document.body;
    const root = document.getElementById('root');
    const prevHtmlH = html.style.height;
    const prevBodyH = body.style.height;
    const prevRootH = root?.style.height ?? '';
    const prevBodyBg = body.style.backgroundColor;

    html.style.height = 'auto';
    body.style.height = 'auto';
    body.style.backgroundColor = '#F3F1EC';
    if (root) root.style.height = 'auto';

    return () => {
      document.title = prevTitle;
      html.style.height = prevHtmlH;
      body.style.height = prevBodyH;
      body.style.backgroundColor = prevBodyBg;
      if (root) root.style.height = prevRootH;
    };
  }, []);

  // Lenis smooth scroll synchronized with GSAP ScrollTrigger
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let lenis: Lenis | null = null;
    let tickerFn: ((time: number) => void) | null = null;

    if (!reduced) {
      lenis = new Lenis({
        duration: 1.15,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        touchMultiplier: 1.4,
      });
      lenisRef.current = lenis;
      lenis.on('scroll', ScrollTrigger.update);

      tickerFn = (time: number) => {
        lenis?.raf(time * 1000);
      };
      gsap.ticker.add(tickerFn);
      gsap.ticker.lagSmoothing(0);
    }

    const ctx = gsap.context(() => {
      // Hero entrance choreography (compositor-only properties)
      if (!reduced) {
        gsap.from('[data-solido-hero-reveal]', {
          y: 26,
          opacity: 0,
          duration: 0.78,
          stagger: 0.08,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        });

        // Subtle section reveals on scroll
        gsap.utils.toArray<HTMLElement>('[data-solido-reveal]').forEach((el) => {
          gsap.from(el, {
            y: 28,
            opacity: 0,
            duration: 0.7,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: el,
              start: 'top 84%',
              once: true,
            },
          });
        });
      }

      // Scroll-synchronized exploded-view narrative
      if (storyTriggerRef.current) {
        ScrollTrigger.create({
          trigger: storyTriggerRef.current,
          start: 'top 60%',
          end: 'bottom 55%',
          scrub: true,
          onUpdate: (self) => {
            const p = self.progress;
            setScrollExplode(p);
            const idx = Math.min(
              EXPLODED_CHAPTERS.length - 1,
              Math.floor(p * EXPLODED_CHAPTERS.length)
            );
            setActiveChapterIdx(idx);
          },
        });
      }
    }, rootRef);

    return () => {
      ctx.revert();
      if (tickerFn) gsap.ticker.remove(tickerFn);
      if (lenis) {
        lenis.destroy();
        lenisRef.current = null;
      }
    };
  }, []);

  const scrollToAnchor = (selector: string) => {
    const target = document.querySelector<HTMLElement>(selector);
    if (!target) return;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: -72 });
    } else {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleSelectForReserve = (projectTitle: string) => {
    setPreselectedProduct(projectTitle);
    scrollToAnchor('#contacto');
  };

  return (
    <div
      ref={rootRef}
      className="min-h-screen bg-[#F3F1EC] text-[#141413] selection:bg-[#FF4D00] selection:text-white"
      style={{ fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif' }}
    >
      {/* Top Bar Contract: exactly 3 zones (Wordmark — 4 single-line links — 1 primary CTA) */}
      <header className="sticky top-0 z-40 border-b border-[#141413]/10 bg-[#F3F1EC]/95">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-6 lg:px-10">
          <a
            href="#inicio"
            onClick={(e) => {
              e.preventDefault();
              scrollToAnchor('#inicio');
            }}
            className="text-lg font-extrabold tracking-tight text-[#141413] whitespace-nowrap shrink-0"
            style={{ fontFamily: '"Manrope", sans-serif' }}
          >
            SÓLIDO LAB
          </a>

          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4F4D47]"
          >
            <a
              href="#ingenieria"
              onClick={(e) => {
                e.preventDefault();
                scrollToAnchor('#ingenieria');
              }}
              className="transition-colors hover:text-[#141413] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Ingeniería
            </a>
            <a
              href="#piezas"
              onClick={(e) => {
                e.preventDefault();
                scrollToAnchor('#piezas');
              }}
              className="transition-colors hover:text-[#141413] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Piezas
            </a>
            <a
              href="#archivo"
              onClick={(e) => {
                e.preventDefault();
                scrollToAnchor('#archivo');
              }}
              className="transition-colors hover:text-[#141413] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Archivo
            </a>
            <a
              href="#laboratorio"
              onClick={(e) => {
                e.preventDefault();
                scrollToAnchor('#laboratorio');
              }}
              className="transition-colors hover:text-[#141413] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Laboratorio
            </a>
          </nav>

          <button
            type="button"
            onClick={() => handleSelectForReserve('S-01 Field Synthesizer')}
            className="rounded-lg bg-[#141413] px-4 py-2 text-xs font-semibold text-[#F3F1EC] transition-colors hover:bg-[#FF4D00] whitespace-nowrap shrink-0"
          >
            Reservar S-01
          </button>
        </div>
      </header>

      <main>
        {/* Section 1: Editorial Hero + Interactive 3D Hardware Sculpture */}
        <section id="inicio" className="mx-auto max-w-[1280px] px-6 pt-12 pb-16 lg:px-10 lg:pt-16 lg:pb-24">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p
                data-solido-hero-reveal
                className="text-xs font-medium text-[#5C5952]"
              >
                Madrid · Tokio · Hardware acústico en aluminio mecanizado
              </p>
              <h1
                data-solido-hero-reveal
                className="mt-4 font-extrabold tracking-tight text-[#141413]"
                style={{
                  fontFamily: '"Manrope", sans-serif',
                  fontSize: 'clamp(2.4rem, 4.6vw, 4.1rem)',
                  lineHeight: 1.04,
                  textWrap: 'balance',
                }}
              >
                Instrumentos físicos diseñados para tocar el sonido.
              </h1>
            </div>

            <div data-solido-hero-reveal className="lg:col-span-5 lg:pb-1">
              <p className="text-base leading-relaxed text-[#45433D]">
                Presentamos <strong className="font-semibold text-[#141413]">S-01 Field</strong>: un sintetizador modular fresado en un bloque de aluminio 6061 con encoders magnéticos, latencia de 1.8 ms y arquitectura reparable.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => scrollToAnchor('#ingenieria')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#FF4D00] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#E04400] whitespace-nowrap shrink-0"
                >
                  <span>Explorar despiece 3D</span>
                  <ArrowDownRight className="h-4 w-4" />
                </button>
                <a
                  href="#archivo"
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToAnchor('#archivo');
                  }}
                  className="text-sm font-semibold text-[#141413] underline underline-offset-4 transition-colors hover:text-[#FF4D00] whitespace-nowrap shrink-0"
                >
                  Ver archivo de prototipos
                </a>
              </div>
            </div>
          </div>

          {/* 4-Column Quantitative Proof Strip below Hero Split */}
          <div
            data-solido-hero-reveal
            className="mt-10 grid grid-cols-2 gap-6 border-y border-[#141413]/12 py-6 sm:grid-cols-4"
          >
            <div>
              <div className="font-mono text-xl font-bold tabular-nums text-[#141413]">±0.02 mm</div>
              <div className="mt-1 text-xs text-[#5C5952]">Tolerancia CNC en 5 ejes</div>
            </div>
            <div>
              <div className="font-mono text-xl font-bold tabular-nums text-[#141413]">1.8 ms</div>
              <div className="mt-1 text-xs text-[#5C5952]">Latencia de extremo a extremo</div>
            </div>
            <div>
              <div className="font-mono text-xl font-bold tabular-nums text-[#141413]">4096 PPR</div>
              <div className="mt-1 text-xs text-[#5C5952]">Resolución óptica por dial</div>
            </div>
            <div>
              <div className="font-mono text-xl font-bold tabular-nums text-[#FF4D00]">250 uds.</div>
              <div className="mt-1 text-xs text-[#5C5952]">Lote inaugural numerado</div>
            </div>
          </div>
        </section>

        {/* Section 2: Scroll-Synchronized 3D Exploded Story (Sticky Three.js + GSAP ScrollTrigger) */}
        <section id="ingenieria" className="bg-[#0E0E0D] text-[#F3F1EC]">
          <div className="mx-auto max-w-[1280px] px-6 py-20 lg:px-10 lg:py-28">
            <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className="text-xs font-medium text-[#F3F1EC]/60">
                  01. Anatomía de ingeniería · Three.js PBR + ScrollTrigger
                </p>
                <h2
                  className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl"
                  style={{ fontFamily: '"Manrope", sans-serif', textWrap: 'balance' }}
                >
                  Cuatro capas mecánicas, cero concesiones.
                </h2>
              </div>
              <p className="max-w-md text-sm leading-relaxed text-[#F3F1EC]/70">
                Desplázate para separar los subsistemas internos del S-01 Field o toma el control manual directamente en el visor 3D.
              </p>
            </div>

            <div
              ref={storyTriggerRef}
              className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start"
            >
              {/* Sticky 3D Viewport */}
              <div className="h-[460px] sm:h-[540px] lg:sticky lg:top-24 lg:col-span-7 lg:h-[620px]">
                <SolidoThreeStage
                  explodedProgress={scrollExplode}
                  manualExplode={manualExplode}
                  onManualExplodeChange={setManualExplode}
                  activeFinishId={activeFinishId}
                  onFinishChange={setActiveFinishId}
                />
              </div>

              {/* Numbered Engineering Chapters */}
              <div className="space-y-5 lg:col-span-5">
                {EXPLODED_CHAPTERS.map((chapter, idx) => {
                  const isActive = idx === activeChapterIdx;
                  return (
                    <button
                      key={chapter.index}
                      type="button"
                      onClick={() => {
                        setActiveChapterIdx(idx);
                        setManualExplode(chapter.targetExplode);
                      }}
                      className={`w-full rounded-2xl border p-6 text-left transition-colors ${
                        isActive
                          ? 'border-[#FF4D00]/70 bg-[#171716]'
                          : 'border-white/10 bg-[#131312] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4">
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            isActive ? 'text-[#FF4D00]' : 'text-[#F3F1EC]/45'
                          }`}
                        >
                          {chapter.index}. {chapter.metricLabel}
                        </span>
                        <span className="font-mono text-xs font-semibold tabular-nums text-white">
                          {chapter.metricValue}
                        </span>
                      </div>
                      <h3 className="mt-3 text-lg font-bold tracking-tight text-white">
                        {chapter.title}
                      </h3>
                      <p className="mt-1 text-xs font-medium text-[#F3F1EC]/65">
                        {chapter.subtitle}
                      </p>
                      <p className="mt-3 text-sm leading-relaxed text-[#F3F1EC]/78">
                        {chapter.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Interactive Physics Workbench ("El Cajón de Piezas") */}
        <section id="piezas" data-solido-reveal className="mx-auto max-w-[1280px] px-6 py-24 lg:px-10 lg:py-28">
          <div className="mb-10 max-w-2xl">
            <p className="text-xs font-medium text-[#5C5952]">
              02. Mesa de componentes · Física 2D interactiva
            </p>
            <h2
              className="mt-3 text-3xl font-extrabold tracking-tight text-[#141413] sm:text-4xl"
              style={{ fontFamily: '"Manrope", sans-serif', textWrap: 'balance' }}
            >
              Cada especificación tiene peso físico.
            </h2>
          </div>

          <SolidoPhysicsTray />
        </section>

        {/* Section 4: Prototype Archive Gallery */}
        <section id="archivo" data-solido-reveal className="bg-[#0E0E0D] text-[#F3F1EC]">
          <div className="mx-auto max-w-[1280px] px-6 py-24 lg:px-10 lg:py-28">
            <div className="mb-10 max-w-2xl">
              <p className="text-xs font-medium text-[#F3F1EC]/60">
                03. Archivo de prototipos · Galería táctil con inercia
              </p>
              <h2
                className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl"
                style={{ fontFamily: '"Manrope", sans-serif', textWrap: 'balance' }}
              >
                Objetos construidos para durar décadas.
              </h2>
            </div>

            <SolidoPrototypeGallery onSelectForReserve={handleSelectForReserve} />
          </div>
        </section>

        {/* Section 5: Generative Acoustic Lab (PixiJS v8) */}
        <section id="laboratorio" data-solido-reveal className="mx-auto max-w-[1280px] px-6 py-24 lg:px-10 lg:py-28">
          <div className="mb-10 max-w-2xl">
            <p className="text-xs font-medium text-[#5C5952]">
              04. Laboratorio generativo · PixiJS GPU + Web Audio
            </p>
            <h2
              className="mt-3 text-3xl font-extrabold tracking-tight text-[#141413] sm:text-4xl"
              style={{ fontFamily: '"Manrope", sans-serif', textWrap: 'balance' }}
            >
              Esculpe el campo armónico en tiempo real.
            </h2>
          </div>

          <SolidoPixiLab />
        </section>

        {/* Section 6: Magnetic CTA, Reservation Form & Quiet Footer */}
        <SolidoContactSection preselectedProduct={preselectedProduct} />
      </main>
    </div>
  );
};

export default SolidoExperience;
