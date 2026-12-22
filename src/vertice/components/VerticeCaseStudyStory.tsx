import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { CASE_STUDY_LAYERS, type CaseStudyLayer } from '../data/verticeCatalog';

gsap.registerPlugin(ScrollTrigger);

const StructuralBlueprintSvg: React.FC = () => (
  <svg
    viewBox="0 0 800 520"
    className="h-full w-full bg-[#0E0E10]"
    role="img"
    aria-label="Planta estructural arquitectónica del Pabellón de Luz"
  >
    <defs>
      <pattern id="verticeGrid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path
          d="M 40 0 L 0 0 0 40"
          fill="none"
          stroke="#1E1E22"
          strokeWidth="1"
        />
      </pattern>
    </defs>
    <rect width="800" height="520" fill="url(#verticeGrid)" />

    {/* Outer architectural plinth */}
    <rect
      x="92"
      y="84"
      width="616"
      height="352"
      fill="none"
      stroke="#52525B"
      strokeWidth="1.5"
      strokeDasharray="6 4"
    />

    {/* Rear board-formed concrete monolith wall */}
    <rect x="136" y="124" width="480" height="24" fill="#EFECE6" />
    {/* Flanking Corten baffle */}
    <rect x="136" y="148" width="18" height="224" fill="#D97706" />

    {/* Cantilevered roof slab outline */}
    <rect
      x="120"
      y="108"
      width="560"
      height="252"
      fill="none"
      stroke="#EFECE6"
      strokeWidth="2"
    />

    {/* Linear skylight oculus slot */}
    <rect
      x="166"
      y="206"
      width="468"
      height="28"
      fill="#D97706"
      fillOpacity="0.16"
      stroke="#D97706"
      strokeWidth="1.5"
    />

    {/* Reflecting basalt water basin */}
    <rect
      x="356"
      y="248"
      width="284"
      height="154"
      fill="#18181B"
      stroke="#A8A29E"
      strokeWidth="1.5"
    />
    <line x1="356" y1="248" x2="640" y2="402" stroke="#2D2D33" strokeWidth="1" />
    <line x1="640" y1="248" x2="356" y2="402" stroke="#2D2D33" strokeWidth="1" />

    {/* Suspended brass monolith projection */}
    <rect
      x="420"
      y="296"
      width="156"
      height="24"
      fill="none"
      stroke="#F59E0B"
      strokeWidth="2"
      strokeDasharray="4 3"
    />

    {/* Dimension callouts */}
    <line x1="120" y1="58" x2="680" y2="58" stroke="#A8A29E" strokeWidth="1" />
    <line x1="120" y1="50" x2="120" y2="66" stroke="#A8A29E" strokeWidth="1" />
    <line x1="680" y1="50" x2="680" y2="66" stroke="#A8A29E" strokeWidth="1" />
    <text
      x="400"
      y="48"
      textAnchor="middle"
      fill="#EFECE6"
      fontFamily="JetBrains Mono, monospace"
      fontSize="12"
      letterSpacing="2"
    >
      VOLADIZO POSTENSADO · 11,40 M
    </text>

    <text
      x="498"
      y="376"
      textAnchor="middle"
      fill="#A8A29E"
      fontFamily="JetBrains Mono, monospace"
      fontSize="11"
      letterSpacing="1.5"
    >
      ESTANQUE BASALTO · 78 M²
    </text>

    <text
      x="400"
      y="224"
      textAnchor="middle"
      fill="#F59E0B"
      fontFamily="JetBrains Mono, monospace"
      fontSize="10"
      letterSpacing="2"
    >
      RANURA CENITAL 620 MM
    </text>
  </svg>
);

const PhotometryDiagramSvg: React.FC = () => (
  <svg
    viewBox="0 0 800 520"
    className="h-full w-full bg-[#0C0B0A]"
    role="img"
    aria-label="Diagrama fotométrico de sección del Pabellón de Luz"
  >
    <defs>
      <linearGradient id="verticeBeamGrad" x1="0" y1="0" x2="0.4" y2="1">
        <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.58" />
        <stop offset="65%" stopColor="#D97706" stopOpacity="0.18" />
        <stop offset="100%" stopColor="#D97706" stopOpacity="0.02" />
      </linearGradient>
      <linearGradient id="verticeBounceGrad" x1="0" y1="1" x2="0.6" y2="0">
        <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.32" />
        <stop offset="100%" stopColor="#FBBF24" stopOpacity="0.0" />
      </linearGradient>
    </defs>

    {/* Section structural silhouette */}
    <rect x="76" y="408" width="648" height="22" fill="#27272A" />
    <rect x="116" y="132" width="26" height="276" fill="#52525B" />
    <rect x="116" y="106" width="234" height="26" fill="#EFECE6" />
    <rect x="422" y="106" width="262" height="26" fill="#EFECE6" />

    {/* Primary 14-degree grazing beam from skylight slot */}
    <polygon points="354,132 418,132 598,408 424,408" fill="url(#verticeBeamGrad)" />
    <line x1="386" y1="132" x2="510" y2="408" stroke="#F59E0B" strokeWidth="1.5" strokeDasharray="5 4" />

    {/* Secondary specular reflection off water basin to soffit */}
    <polygon points="444,408 584,408 672,132 548,132" fill="url(#verticeBounceGrad)" />
    <line x1="510" y1="408" x2="612" y2="132" stroke="#FCD34D" strokeWidth="1" strokeDasharray="3 4" />

    {/* Water basin line */}
    <line x1="364" y1="408" x2="660" y2="408" stroke="#F59E0B" strokeWidth="2.5" />

    {/* Suspended brass monolith in section */}
    <rect x="478" y="236" width="92" height="24" fill="#D3A453" />
    <line x1="496" y1="132" x2="496" y2="236" stroke="#78716C" strokeWidth="1" />
    <line x1="552" y1="132" x2="552" y2="236" stroke="#78716C" strokeWidth="1" />

    {/* Photometric annotations */}
    <text
      x="386"
      y="84"
      textAnchor="middle"
      fill="#F59E0B"
      fontFamily="JetBrains Mono, monospace"
      fontSize="11"
      letterSpacing="2"
    >
      ÓPTICA LINEAL 2700K · 14°
    </text>
    <text
      x="220"
      y="286"
      fill="#A8A29E"
      fontFamily="JetBrains Mono, monospace"
      fontSize="11"
    >
      MURO HORMIGÓN
    </text>
    <text
      x="220"
      y="304"
      fill="#78716C"
      fontFamily="JetBrains Mono, monospace"
      fontSize="10"
    >
      LRV 32 % · MATE
    </text>
    <text
      x="512"
      y="456"
      textAnchor="middle"
      fill="#EFECE6"
      fontFamily="JetBrains Mono, monospace"
      fontSize="11"
      letterSpacing="1.5"
    >
      REBOTE ESPECULAR SOBRE LÁMINA DE AGUA · 185 LX
    </text>
  </svg>
);

export const VerticeCaseStudyStory: React.FC = () => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [activeLayerIdx, setActiveLayerIdx] = useState<number>(0);

  useEffect(() => {
    const sectionEl = sectionRef.current;
    if (!sectionEl) return;

    const ctx = gsap.context(() => {
      const stepEls = sectionEl.querySelectorAll<HTMLElement>('[data-case-step]');
      stepEls.forEach((stepEl, index) => {
        ScrollTrigger.create({
          trigger: stepEl,
          start: 'top 58%',
          end: 'bottom 42%',
          onEnter: () => setActiveLayerIdx(index),
          onEnterBack: () => setActiveLayerIdx(index),
        });
      });
    }, sectionEl);

    return () => {
      ctx.revert();
    };
  }, []);

  const activeLayer: CaseStudyLayer =
    CASE_STUDY_LAYERS[activeLayerIdx] ?? CASE_STUDY_LAYERS[0];

  return (
    <section
      id="metodo"
      ref={sectionRef}
      className="border-t border-[#232327] bg-[#0B0B0C] py-20 text-[#EFECE6] lg:py-28"
    >
      <div className="mx-auto max-w-[1360px] px-6 lg:px-10">
        <div className="mb-14 flex flex-col justify-between gap-6 border-b border-[#232327] pb-8 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[11px] tracking-[0.2em] text-[#D97706] uppercase">
              03 · Estudio de caso en secuencia
            </p>
            <h2
              className="mt-3 text-3xl font-extrabold tracking-[-0.03em] text-[#EFECE6] sm:text-5xl"
              style={{ fontFamily: 'Manrope, sans-serif' }}
            >
              Anatomía del Pabellón de Luz
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#A8A29E]">
            Desplázate o selecciona cada capa para descomponer la obra desde su planta estructural
            hasta el espacio construido.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          {/* Left: Scroll-synced step narrative cards */}
          <div className="space-y-6 lg:col-span-5">
            {CASE_STUDY_LAYERS.map((layer, index) => {
              const isSelected = index === activeLayerIdx;
              return (
                <button
                  key={layer.id}
                  type="button"
                  data-case-step={layer.id}
                  onClick={() => setActiveLayerIdx(index)}
                  className={`block w-full border p-6 text-left transition-colors ${
                    isSelected
                      ? 'border-[#D97706] bg-[#141416]'
                      : 'border-[#232327] bg-[#0F0F11] hover:border-[#3F3F46]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="font-mono text-xs tracking-[0.16em] text-[#D97706]">
                      CAPA {layer.index}
                    </span>
                    <span className="font-mono text-[11px] text-[#78716C]">{layer.subtitle}</span>
                  </div>
                  <h3
                    className="mt-3 text-2xl font-bold tracking-[-0.02em] text-[#EFECE6]"
                    style={{ fontFamily: 'Manrope, sans-serif' }}
                  >
                    {layer.title}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-[#A8A29E]">
                    {layer.description}
                  </p>
                  <div className="mt-5 grid grid-cols-3 gap-3 border-t border-[#232327] pt-4">
                    {layer.metrics.map((metric) => (
                      <div key={metric.label}>
                        <div className="font-mono text-[10px] tracking-[0.1em] text-[#78716C] uppercase">
                          {metric.label}
                        </div>
                        <div className="mt-1 font-mono text-sm font-medium text-[#EFECE6]">
                          {metric.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Sticky architectural visual plate transitioning smoothly between blueprint, photometry & photo */}
          <div className="lg:sticky lg:top-24 lg:col-span-7">
            <div className="relative aspect-[16/10] w-full overflow-hidden border border-[#2A2A2E] bg-[#0E0E10]">
              <div
                className={`absolute inset-0 transition-opacity duration-500 ${
                  activeLayer.id === 'structure' ? 'opacity-100' : 'pointer-events-none opacity-0'
                }`}
              >
                <StructuralBlueprintSvg />
              </div>

              <div
                className={`absolute inset-0 transition-opacity duration-500 ${
                  activeLayer.id === 'photometry' ? 'opacity-100' : 'pointer-events-none opacity-0'
                }`}
              >
                <PhotometryDiagramSvg />
              </div>

              <div
                className={`absolute inset-0 transition-opacity duration-500 ${
                  activeLayer.id === 'built' ? 'opacity-100' : 'pointer-events-none opacity-0'
                }`}
              >
                <img
                  src="/vertice/pabellon-luz.jpg"
                  alt="Pabellón de Luz construido — fotografía arquitectónica final"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#232327] pt-3 font-mono text-[11px] text-[#A8A29E]">
              <span>
                {activeLayer.index} / 03 — {activeLayer.title}
              </span>
              <div className="flex items-center gap-2">
                {CASE_STUDY_LAYERS.map((layer, index) => (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setActiveLayerIdx(index)}
                    className={`px-2 py-0.5 transition-colors ${
                      index === activeLayerIdx
                        ? 'bg-[#D97706] font-semibold text-[#0B0B0C]'
                        : 'text-[#78716C] hover:text-[#EFECE6]'
                    }`}
                  >
                    {layer.index}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
