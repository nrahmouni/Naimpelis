import React, { useEffect, useState } from 'react';
import { X, Sparkles, ArrowRight, Check } from 'lucide-react';
import { pickLang } from '../../utils/i18n';
import type { AppLanguage } from '../../types';

interface FirstUseHintProps {
  lang: AppLanguage;
  isPlayerActive: boolean;
  isPlayerFullscreenStage: boolean;
}

/**
 * MEJORA 50 — Onboarding: banner dismissible "Primer uso" que guía al
 * usuario por la UI principal (mundos, búsqueda, player, ajustes).
 * Se muestra una sola vez por dispositivo (localStorage 'riffan_onboarding_v1')
 * y se oculta si el player está fullscreen o activo.
 */
export const FirstUseHint: React.FC<FirstUseHintProps> = ({
  lang,
  isPlayerActive,
  isPlayerFullscreenStage,
}) => {
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);

  const steps = [
    {
      id: 'worlds',
      title: pickLang(lang, {
        es: 'Mundos de contenido',
        ca: 'Mons de contingut',
        en: 'Content worlds',
      }),
      desc: pickLang(lang, {
        es: 'Desliza o usa la navegación lateral para cambiar entre Cine, Series, TV, Juegos y Música.',
        ca: 'Desllisa o usa la navegació lateral per canviar entre Cinema, Sèries, TV, Jocs i Música.',
        en: 'Swipe or use the side navigation to switch between Cinema, Series, TV, Games and Music.',
      }),
      target: '.rtv-premium-header, .rtv-premium-bottom-nav, .rtv-nav-drawer',
    },
    {
      id: 'search',
      title: pickLang(lang, {
        es: 'Búsqueda universal',
        ca: 'Cerca universal',
        en: 'Universal search',
      }),
      desc: pickLang(lang, {
        es: 'Pulsa ⌘K o el icono de búsqueda para encontrar películas, canales, juegos y más al instante.',
        ca: 'Prem ⌘K o la icona de cerca per trobar pel·lícules, canals, jocs i més al moment.',
        en: 'Press ⌘K or the search icon to find movies, channels, games and more instantly.',
      }),
      target: '[data-search-trigger="true"]',
    },
    {
      id: 'player',
      title: pickLang(lang, {
        es: 'Reproductor inteligente',
        ca: 'Reproductor intel·ligent',
        en: 'Smart player',
      }),
      desc: pickLang(lang, {
        es: 'El player recuerda tu posición, soporta subtítulos y se adapta a TV/móvil/desktop automáticamente.',
        ca: 'El reproductor recorda la teva posició, suporta subtítols i s\'adapta a TV/mòbil/desktop automàticament.',
        en: 'The player remembers your position, supports subtitles and adapts to TV/mobile/desktop automatically.',
      }),
      target: '[data-player-root="true"]',
    },
    {
      id: 'settings',
      title: pickLang(lang, {
        es: 'Ajustes y accesibilidad',
        ca: 'Ajustos i accessibilitat',
        en: 'Settings & accessibility',
      }),
      desc: pickLang(lang, {
        es: 'En el menú lateral > Ajustes puedes cambiar tema, fuentes, calidad de vídeo y activar modo TV.',
        ca: 'Al menú lateral > Ajustos pots canviar tema, fonts, qualitat de vídeo i activar mode TV.',
        en: 'In the side menu > Settings you can change theme, fonts, video quality and enable TV mode.',
      }),
      target: '[data-settings-link="true"]',
    },
  ];

  useEffect(() => {
    if (isPlayerActive || isPlayerFullscreenStage) return;
    const seen = localStorage.getItem('riffan_onboarding_v1');
    if (!seen) {
      setTimeout(() => setVisible(true), 1500);
    }
  }, [isPlayerActive, isPlayerFullscreenStage]);

  if (!visible || isPlayerActive || isPlayerFullscreenStage) return null;

  const current = steps[step];
  const isLast = step === steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      aria-describedby="onboarding-desc"
      className="fixed bottom-20 left-4 right-4 md:max-w-md mx-auto z-[200] animate-in slide-in-from-bottom-4 duration-300"
      style={{
        bottom: `calc(5.25rem + env(safe-area-inset-bottom, 0px) + 1rem)`,
      }}
    >
      <div className="bg-[#0D0D14]/98 backdrop-blur-2xl border border-white/[0.12] rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.95)] overflow-hidden">
        <div className="flex items-start justify-between p-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-[#9146FF]/20 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#D8B4FE]" aria-hidden="true" />
            </span>
            <h2
              id="onboarding-title"
              className="font-semibold text-white text-sm"
            >
              {pickLang(lang, {
                es: 'Bienvenido a RiffanTV',
                ca: 'Benvingut a RiffanTV',
                en: 'Welcome to RiffanTV',
              })}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              localStorage.setItem('riffan_onboarding_v1', '1');
              setVisible(false);
            }}
            aria-label={pickLang(lang, { es: 'Cerrar guía', ca: 'Tancar guia', en: 'Dismiss guide' })}
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <p id="onboarding-desc" className="text-zinc-300 text-sm leading-relaxed">
            {current.desc}
          </p>

          <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
            {steps.map((_, i) => (
              <span
                key={i}
                className={`w-2 h-2 rounded-full transition-colors ${
                  i === step
                    ? 'bg-[#9146FF] w-6'
                    : 'bg-white/[0.25]'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="min-h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-sm font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <ArrowRight className="w-4 h-4 rotate-180" aria-hidden="true" />
                <span>
                  {pickLang(lang, { es: 'Atrás', ca: 'Enrere', en: 'Back' })}
                </span>
              </button>
            )}

            {isLast ? (
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem('riffan_onboarding_v1', '1');
                  setVisible(false);
                }}
                className="min-h-10 px-5 rounded-xl bg-[#9146FF] hover:bg-[#9146FF]/90 text-black font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>
                  {pickLang(lang, { es: 'Empezar', ca: 'Començar', en: 'Get started' })}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="min-h-10 px-5 rounded-xl bg-[#9146FF] hover:bg-[#9146FF]/90 text-black font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <span>
                  {pickLang(lang, { es: 'Siguiente', ca: 'Següent', en: 'Next' })}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};