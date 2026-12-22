import React, { useEffect, useRef } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowDownRight } from 'lucide-react';
import { VerticeHeroStage } from './components/VerticeHeroStage';
import { VerticeWorksIndex } from './components/VerticeWorksIndex';
import { VerticeCaseStudyStory } from './components/VerticeCaseStudyStory';
import { VerticeMaterialsTray } from './components/VerticeMaterialsTray';
import { VerticeContactSection } from './components/VerticeContactSection';

gsap.registerPlugin(ScrollTrigger);

const NAV_LINKS = [
  { href: '#pabellon', label: 'Pabellón' },
  { href: '#obras', label: 'Obras' },
  { href: '#metodo', label: 'Método' },
  { href: '#materiales', label: 'Materiales' },
] as const;

export default function VerticeExperience() {
  const manifestoTrackRef = useRef<HTMLDivElement | null>(null);
  const lenisRef = useRef<Lenis | null>(null);

  // Temporarily allow natural document scroll height & architectural dark canvas background
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const root = document.getElementById('root');

    const prevTitle = document.title;
    const prevHtmlHeight = html.style.height;
    const prevBodyHeight = body.style.height;
    const prevBodyBg = body.style.backgroundColor;
    const prevBodyColor = body.style.color;
    const prevRootHeight = root?.style.height ?? '';

    document.title = 'ATELIER VÉRTICE — Escenografía, Luz y Espacios Digitales';
    html.style.height = 'auto';
    body.style.height = 'auto';
    body.style.backgroundColor = '#0B0B0C';
    body.style.color = '#EFECE6';
    if (root) root.style.height = 'auto';

    return () => {
      document.title = prevTitle;
      html.style.height = prevHtmlHeight;
      body.style.height = prevBodyHeight;
      body.style.backgroundColor = prevBodyBg;
      body.style.color = prevBodyColor;
      if (root) root.style.height = prevRootHeight;
    };
  }, []);

  // Orchestrate Lenis smooth scroll + GSAP ScrollTrigger + velocity-driven kinetic manifesto ribbon
  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lenis = new Lenis({
      duration: reducedMotion ? 0.1 : 1.15,
      smoothWheel: !reducedMotion,
      touchMultiplier: 1.4,
    });
    lenisRef.current = lenis;

    let currentShift = 0;
    let currentSkew = 0;

    lenis.on('scroll', (event: { velocity: number; scroll: number }) => {
      ScrollTrigger.update();
      if (!reducedMotion && manifestoTrackRef.current) {
        const clampedVel = Math.max(-35, Math.min(35, event.velocity));
        currentShift = -((event.scroll * 0.14) % 240);
        currentSkew += (clampedVel * 0.16 - currentSkew) * 0.2;
        manifestoTrackRef.current.style.transform = `translate3d(${currentShift.toFixed(
          1
        )}px, 0, 0) skewX(${currentSkew.toFixed(2)}deg)`;
      }
    });

    const onGsapTick = (timeSeconds: number) => {
      lenis.raf(timeSeconds * 1000);
    };
    gsap.ticker.add(onGsapTick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(onGsapTick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  const scrollToSection = (event: React.MouseEvent<HTMLAnchorElement>, selector: string) => {
    event.preventDefault();
    const target = document.querySelector<HTMLElement>(selector);
    if (!target) return;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: -72 });
    } else {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div
      className="min-h-screen bg-[#0B0B0C] text-[#EFECE6] antialiased selection:bg-[#D97706] selection:text-[#0B0B0C]"
      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
    >
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 border-b border-[#232327] bg-[#0B0B0C]/95">
        <div className="mx-auto flex h-full max-w-[1360px] items-center justify-between px-6 lg:px-10">
          <a
            href="#pabellon"
            onClick={(e) => scrollToSection(e, '#pabellon')}
            className="flex items-center gap-2.5 whitespace-nowrap"
          >
            <span
              className="inline-block h-2.5 w-2.5 bg-[#D97706]"
              aria-hidden="true"
            />
            <span
              className="text-sm font-extrabold tracking-[0.14em] text-[#EFECE6] uppercase"
              style={{ fontFamily: 'Manrope, sans-serif' }}
            >
              ATELIER VÉRTICE
            </span>
          </a>

          <nav aria-label="Navegación principal" className="hidden items-center gap-8 md:flex">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => scrollToSection(e, item.href)}
                className="whitespace-nowrap font-mono text-xs tracking-[0.12em] text-[#A8A29E] uppercase transition-colors hover:text-[#EFECE6]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <a
            href="#comision"
            onClick={(e) => scrollToSection(e, '#comision')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap border border-[#EFECE6] px-4 py-2 font-mono text-xs font-semibold tracking-[0.1em] text-[#EFECE6] uppercase transition-colors hover:border-[#D97706] hover:bg-[#D97706] hover:text-[#0B0B0C]"
          >
            <span>Comisionar</span>
            <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </header>

      <main>
        {/* 01 · Hero Escenográfico 3D */}
        <section id="pabellon" className="bg-[#0B0B0C] pt-7 pb-14 lg:pt-9 lg:pb-18">
          <div className="mx-auto max-w-[1360px] px-6 lg:px-10">
            <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-8">
                <p className="font-mono text-[11px] tracking-[0.2em] text-[#D97706] uppercase">
                  01 · Escenografía arquitectónica · Barcelona / Zúrich
                </p>
                <h1
                  className="mt-2.5 text-4xl leading-[0.98] font-extrabold tracking-[-0.035em] text-[#EFECE6] sm:text-5xl lg:text-[62px]"
                  style={{ fontFamily: 'Manrope, sans-serif' }}
                >
                  Arquitectura de luz, masa y silencio.
                </h1>
              </div>

              <div className="flex flex-col justify-between gap-4 border-l border-[#26262A] pl-5 lg:col-span-4">
                <p className="text-sm leading-relaxed text-[#A8A29E]">
                  Diseñamos pabellones efímeros, escenografías museográficas y sistemas de
                  iluminación donde la materia mineral modula el espacio.
                </p>
                <div className="flex items-center justify-between font-mono text-[11px] text-[#78716C]">
                  <span>EST. 2019</span>
                  <span>24 OBRAS CONSTRUIDAS</span>
                </div>
              </div>
            </div>

            <VerticeHeroStage />
          </div>
        </section>

        {/* Kinetic Manifesto Ribbon driven by Lenis scroll velocity */}
        <section
          aria-label="Manifiesto del estudio"
          className="overflow-hidden border-y border-[#232327] bg-[#111113] py-6"
        >
          <div
            ref={manifestoTrackRef}
            className="flex w-max items-center gap-12 px-6 will-change-transform"
          >
            {[0, 1, 2].map((repeatIndex) => (
              <div key={repeatIndex} className="flex items-center gap-12 whitespace-nowrap">
                <span
                  className="text-2xl font-bold tracking-[-0.02em] text-[#EFECE6] sm:text-3xl"
                  style={{ fontFamily: 'Manrope, sans-serif' }}
                >
                  La luz construye el límite que el muro insinúa
                </span>
                <span className="font-mono text-xs tracking-[0.2em] text-[#D97706]">
                  2700K · CRI 97
                </span>
                <span
                  className="text-2xl font-bold tracking-[-0.02em] text-[#78716C] sm:text-3xl"
                  style={{ fontFamily: 'Manrope, sans-serif' }}
                >
                  Hormigón visto · Corten · Latón · Agua
                </span>
                <span className="font-mono text-xs tracking-[0.2em] text-[#D97706]">
                  BCN — ZRH
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* 02 · Índice de Obras con PixiJS WebGL */}
        <VerticeWorksIndex />

        {/* 03 · Estudio de Caso en Secuencia (GSAP ScrollTrigger) */}
        <VerticeCaseStudyStory />

        {/* 04 · Mesa Física de Materiales */}
        <VerticeMaterialsTray />

        {/* 05 · Comisiones & Contacto */}
        <VerticeContactSection />
      </main>
    </div>
  );
}
