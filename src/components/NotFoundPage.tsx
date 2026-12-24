import React from 'react';
import { ArrowLeft, Compass, Home } from 'lucide-react';
import type { AppLanguage } from '../types';
import { pickLang } from '../utils/i18n';

interface NotFoundPageProps {
  lang: AppLanguage;
  pathname: string;
  isExternalReserved?: boolean;
  onGoHome: () => void;
  onGoBack?: () => void;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({
  lang,
  pathname,
  isExternalReserved = false,
  onGoHome,
  onGoBack,
}) => {
  const title = isExternalReserved
    ? pickLang(lang, {
        es: 'Ruta no disponible en esta vista',
        ca: 'Ruta no disponible en aquesta vista',
        en: 'Route unavailable here',
      })
    : pickLang(lang, {
        es: 'Página no encontrada',
        ca: 'Pàgina no trobada',
        en: 'Page not found',
      });

  const description = isExternalReserved
    ? pickLang(lang, {
        es: 'Esta dirección está reservada y no corresponde a ninguna sala ni sección de RiffanTV.',
        ca: 'Aquesta adreça està reservada i no correspon a cap sala ni secció de RiffanTV.',
        en: 'This address is reserved and does not match any RiffanTV room or section.',
      })
    : pickLang(lang, {
        es: 'La ruta que has abierto no existe o ya no está disponible. Si buscabas una sala de Watch Together, usa el formato /room/código.',
        ca: 'La ruta que has obert no existeix o ja no està disponible. Si cercaves una sala de Watch Together, usa el format /room/codi.',
        en: 'The page you requested does not exist or is no longer available. If you meant to join a Watch Together room, use /room/code.',
      });

  return (
    <main
      data-testid="not-found-page"
      className="min-h-[100dvh] w-full bg-[#060608] text-[#F4F5F8] flex items-center justify-center px-6 py-12 relative overflow-hidden"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_18%,rgba(145,70,255,0.16),transparent_56%)]"
      />
      <section className="relative z-10 w-full max-w-md rounded-2xl border border-white/10 bg-[#0D0E14]/90 backdrop-blur-xl p-8 text-center shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-[#A78BFA]">
          <Compass className="h-7 w-7" aria-hidden="true" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#9CA3AF]">
          Error 404
        </p>
        <h1 className="font-display mt-2 text-2xl font-extrabold tracking-tight text-white">
          {title}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#B4B9C7]">
          {description}
        </p>
        <div className="mt-4 rounded-xl border border-white/[0.08] bg-black/50 px-3 py-2 text-xs font-mono text-[#9CA3AF] break-all">
          {pathname || '/'}
        </div>
        <div className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
          <button
            type="button"
            onClick={onGoHome}
            className="min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-white hover:bg-zinc-200 active:scale-[0.99] px-5 py-3 text-sm font-bold text-zinc-950 cursor-pointer transition-colors"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>
              {pickLang(lang, {
                es: 'Volver a Inicio',
                ca: 'Tornar a l’Inici',
                en: 'Back to Home',
              })}
            </span>
          </button>
          {onGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              className="min-h-11 inline-flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] hover:bg-white/[0.12] px-5 py-3 text-sm font-medium text-[#E5E7EB] cursor-pointer transition-colors"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>
                {pickLang(lang, {
                  es: 'Atrás',
                  ca: 'Enrere',
                  en: 'Go back',
                })}
              </span>
            </button>
          )}
        </div>
      </section>
    </main>
  );
};
