import React, { useRef, useState } from 'react';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { HelpCircle, Keyboard, X } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { formatFooterVersionLabel } from '../../utils/versionSync';
import { openKeyboardShortcutsModal } from './A11yUtilities';
import { RiffanBrandLogo } from '../NaimBrandLogo';

type FooterDocKey = 'help' | 'terms' | 'privacy' | 'contact' | null;

export interface AppFooterProps {
  lang: AppLanguage;
}

const linkClass =
  'inline-flex items-center gap-1 text-[11px] sm:text-xs text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer';

export const AppFooter: React.FC<AppFooterProps> = React.memo(({ lang }) => {
  const [activeDoc, setActiveDoc] = useState<FooterDocKey>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(Boolean(activeDoc), () => setActiveDoc(null), dialogRef);
  useBackInterceptor(Boolean(activeDoc), 'footer-document', () => setActiveDoc(null), { priority: 20 });

  const docs: Record<Exclude<FooterDocKey, null>, { title: string; body: string[] }> = {
    help: {
      title: pickLang(lang, { es: 'Centro de ayuda', ca: 'Centre d’ajuda', en: 'Help center' }),
      body: [
        pickLang(lang, {
          es: 'Usa el buscador rápido (/) para encontrar películas, series, canales de TV, partidos o juegos al instante.',
          ca: 'Fes servir el cercador ràpid (/) per trobar pel·lícules, sèries, canals de TV, partits o jocs a l’instant.',
          en: 'Use quick search (/) to find movies, series, TV channels, matches, or games instantly.',
        }),
        pickLang(lang, {
          es: 'Si un canal o vídeo no carga, cambia de fuente desde el botón Señal o abre Diagnóstico técnico en el reproductor.',
          ca: 'Si un canal o vídeo no carrega, canvia de font des del botó Senyal o obre Diagnòstic tècnic al reproductor.',
          en: 'If a channel or video fails to load, switch source from the Signal menu or open Technical Diagnostics.',
        }),
      ],
    },
    terms: {
      title: pickLang(lang, { es: 'Términos de uso', ca: 'Termes d’ús', en: 'Terms of use' }),
      body: [
        pickLang(lang, {
          es: 'RiffanTV actúa como interfaz unificada de reproducción y organización multimedia para uso personal.',
          ca: 'RiffanTV actua com a interfície unificada de reproducció i organització multimèdia per a ús personal.',
          en: 'RiffanTV acts as a unified media playback and organization interface for personal use.',
        }),
        pickLang(lang, {
          es: 'La disponibilidad de señales en directo y metadatos depende de los servicios externos consultados en cada momento.',
          ca: 'La disponibilitat de senyals en directe i metadades depèn dels serveis externs consultats en cada moment.',
          en: 'Availability of live streams and metadata depends on external services queried at playback time.',
        }),
      ],
    },
    privacy: {
      title: pickLang(lang, { es: 'Privacidad', ca: 'Privacitat', en: 'Privacy' }),
      body: [
        pickLang(lang, {
          es: 'Tu historial, Mi lista y preferencias se guardan en el dispositivo y pueden sincronizarse con tu cuenta. En Cine → Mis gustos puedes desactivar la personalización o restablecer las preferencias explícitas.',
          ca: 'El teu historial de «Seguir veient», La meva llista, canals favorits i preferències es desen localment al navegador.',
          en: 'Your Continue Watching history, My List, favorite channels, and preferences are stored locally in your browser.',
        }),
        pickLang(lang, {
          es: 'Puedes borrar tus datos locales o cambiar tus preferencias de cookies en cualquier momento.',
          ca: 'Pots esborrar les teves dades locals o canviar les preferències de cookies en qualsevol moment.',
          en: 'You can clear your local data or update your cookie preferences at any time.',
        }),
      ],
    },
    contact: {
      title: pickLang(lang, { es: 'Contacto', ca: 'Contacte', en: 'Contact' }),
      body: [
        pickLang(lang, {
          es: 'Para incidencias técnicas, sugerencias de catálogo o soporte con Smart TV, abre Diagnóstico técnico en el reproductor para copiar el estado actual.',
          ca: 'Per a incidències tècniques, suggeriments de catàleg o suport amb Smart TV, obre Diagnòstic tècnic al reproductor.',
          en: 'For technical issues, catalog suggestions, or Smart TV support, open Technical Diagnostics in the player.',
        }),
      ],
    },
  };

  const helpLabel = pickLang(lang, { es: 'Ayuda', ca: 'Ajuda', en: 'Help' });
  const termsLabel = pickLang(lang, { es: 'Términos', ca: 'Termes', en: 'Terms' });
  const privacyLabel = pickLang(lang, { es: 'Privacidad', ca: 'Privacitat', en: 'Privacy' });
  const cookiesLabel = pickLang(lang, { es: 'Cookies', ca: 'Cookies', en: 'Cookies' });
  const contactLabel = pickLang(lang, { es: 'Contacto', ca: 'Contacte', en: 'Contact' });
  const shortcutsLabel = pickLang(lang, { es: 'Atajos', ca: 'Dreceres', en: 'Shortcuts' });

  return (
    <>
      <footer
        aria-label="Pie de página de RiffanTV"
        className="rtv-readable-footer w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-24 md:pb-6 mt-auto shrink-0 border-t border-white/[0.06] text-zinc-500 opacity-90"
      >
        <div className="flex flex-col items-center gap-2 md:flex-row md:items-center md:justify-between md:gap-4">
          <div className="flex flex-col items-center gap-2 md:flex-row md:items-center md:gap-4 min-w-0">
            <span className="inline-flex shrink-0 opacity-80">
              <RiffanBrandLogo variant="wordmark" size={18} withFrame={false} />
            </span>
            <nav
              aria-label={pickLang(lang, { es: 'Ayuda y privacidad', ca: 'Ajuda i privacitat', en: 'Help and privacy' })}
              className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 md:justify-start"
            >
              <button type="button" onClick={() => setActiveDoc('help')} className={linkClass}>
                <HelpCircle className="w-3 h-3 hidden sm:inline" aria-hidden="true" />
                <span>{helpLabel}</span>
              </button>
              <span className="text-zinc-700 select-none hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <button type="button" onClick={() => setActiveDoc('terms')} className={linkClass}>
                {termsLabel}
              </button>
              <span className="text-zinc-700 select-none hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <button type="button" onClick={() => setActiveDoc('privacy')} className={linkClass}>
                {privacyLabel}
              </button>
              <span className="text-zinc-700 select-none hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('rtv:open-cookie-banner'))}
                className={linkClass}
              >
                {cookiesLabel}
              </button>
              <span className="text-zinc-700 select-none hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <button type="button" onClick={() => setActiveDoc('contact')} className={linkClass}>
                {contactLabel}
              </button>
              <button
                type="button"
                onClick={() => openKeyboardShortcutsModal()}
                className={`hidden md:inline-flex ${linkClass}`}
              >
                <Keyboard className="w-3 h-3" aria-hidden="true" />
                <span>{shortcutsLabel}</span>
              </button>
            </nav>
          </div>
          <span
            data-testid="app-footer-version"
            className="text-[10px] sm:text-[11px] font-mono tabular-nums text-zinc-600 shrink-0"
          >
            {formatFooterVersionLabel()}
          </span>
        </div>
      </footer>

      {activeDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rtv-footer-doc-title"
          onClick={() => setActiveDoc(null)}
          className="fixed inset-0 z-[230] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            ref={dialogRef}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#0D0D14] border border-white/[0.12] p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="rtv-footer-doc-title" className="font-display text-lg font-bold text-white">
                {docs[activeDoc].title}
              </h2>
              <button
                type="button"
                onClick={() => setActiveDoc(null)}
                aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
                className="min-w-11 min-h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[#C2C6D4] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-sm text-[#C2C6D4] leading-relaxed">
              {docs[activeDoc].body.map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setActiveDoc(null)}
              className="w-full min-h-11 rounded-xl bg-white hover:bg-zinc-200 text-black text-sm font-semibold cursor-pointer transition-colors"
            >
              {pickLang(lang, { es: 'Entendido', ca: 'Entès', en: 'Got it' })}
            </button>
          </div>
        </div>
      )}
    </>
  );
});
AppFooter.displayName = 'AppFooter';