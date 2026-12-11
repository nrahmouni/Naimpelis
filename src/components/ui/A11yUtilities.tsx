import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, X } from 'lucide-react';
import type { AppLanguage } from '../../types';
import {
  addRiffanEventListener,
  dispatchRiffanEvent,
  type A11yAnnouncementDetail,
} from '../../types/events';
import { pickLang } from '../../utils/i18n';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { useBackInterceptor } from '../../lib/backInterceptor';

export type A11yPoliteness = A11yAnnouncementDetail['priority'];

export function announceScreenReader(message: string, priority: A11yPoliteness = 'polite'): void {
  const clean = message.trim();
  if (typeof window === 'undefined' || !clean) return;
  dispatchRiffanEvent('riffan:a11y-announce', { message: clean, priority });
}

export function openKeyboardShortcutsModal(): void {
  if (typeof window === 'undefined') return;
  dispatchRiffanEvent('riffan:open-shortcuts');
}

export const SkipToContentLink: React.FC<{ lang: AppLanguage }> = React.memo(({ lang }) => {
  return (
    <a
      href="#main-world-content"
      onClick={(e) => {
        const target = document.getElementById('main-world-content');
        if (target) {
          e.preventDefault();
          target.focus({ preventScroll: false });
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[260] focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-[var(--brand-primary)] focus:text-white focus:font-bold focus:text-xs focus:shadow-[0_12px_30px_rgba(0,0,0,0.95)]"
    >
      {pickLang(lang, {
        es: 'Saltar al contenido principal',
        ca: 'Saltar al contingut principal',
        en: 'Skip to main content',
        rif: 'Nḍew ɣer umaynut amezwaru',
      })}
    </a>
  );
});
SkipToContentLink.displayName = 'SkipToContentLink';

interface ShortcutDef {
  keys: string[];
  label: { es: string; ca: string; en: string; rif?: string };
}

const KEYBOARD_SHORTCUTS: ShortcutDef[] = [
  { keys: ['⌘K', '/'], label: { es: 'Abrir búsqueda rápida y paleta de comandos', ca: 'Obrir cerca ràpida i paleta de comandes', en: 'Open quick search & command palette', rif: 'Ldi anadi arurad' } },
  { keys: ['Space', 'K'], label: { es: 'Reproducir / Pausar vídeo o música', ca: 'Reproduir / Pausar vídeo o música', en: 'Play / Pause video or music', rif: 'Cɛel / Ḥbes lvidyu niɣ lmusiqa' } },
  { keys: ['J', '←'], label: { es: 'Retroceder 10 segundos', ca: 'Retrocedir 10 segons', en: 'Rewind 10 seconds', rif: 'Ɛeqeb 10 n tsnin' } },
  { keys: ['L', '→'], label: { es: 'Avanzar 10 segundos', ca: 'Avançar 10 segons', en: 'Forward 10 seconds', rif: 'Zid 10 n tsnin' } },
  { keys: ['M'], label: { es: 'Silenciar / Activar sonido', ca: 'Silenciar / Activar so', en: 'Mute / Unmute audio', rif: 'Semmet / Cɛel ṣṣut' } },
  { keys: ['F'], label: { es: 'Pantalla completa', ca: 'Pantalla completa', en: 'Fullscreen mode', rif: 'Ccaca ikemmlen' } },
  { keys: ['P'], label: { es: 'Imagen en imagen (PiP)', ca: 'Imatge en imatge (PiP)', en: 'Picture-in-Picture (PiP)', rif: 'Tawlaft di tawlaft (PiP)' } },
  { keys: ['C'], label: { es: 'Alternar subtítulos', ca: 'Commutar subtítols', en: 'Toggle captions / subtitles', rif: 'Beddel tirra' } },
  { keys: ['?'], label: { es: 'Mostrar / Ocultar esta guía de atajos', ca: 'Mostrar / Amagar aquesta guia', en: 'Show / Hide shortcuts guide', rif: 'Sken / Ffer imsefra' } },
  { keys: ['Esc'], label: { es: 'Cerrar menú o modal activo', ca: 'Tancar menú o modal actiu', en: 'Close active menu or dialog', rif: 'Qqen umuɣ niɣ modal' } },
];

export const GlobalA11yHost: React.FC<{ lang: AppLanguage }> = ({ lang }) => {
  const [politeMsg, setPoliteMsg] = useState('');
  const [assertiveMsg, setAssertiveMsg] = useState('');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(shortcutsOpen, () => setShortcutsOpen(false), dialogRef);
  useBackInterceptor(shortcutsOpen, 'global-shortcuts-modal', () => setShortcutsOpen(false), {
    priority: 30,
    lockScroll: true,
  });

  useEffect(() => {
    let politeDelayTimer: number | undefined;
    let politeClearTimer: number | undefined;
    let assertiveDelayTimer: number | undefined;
    let assertiveClearTimer: number | undefined;

    const removeAnnounce = addRiffanEventListener('riffan:a11y-announce', (detail) => {
      if (!detail?.message) return;
      if (detail.priority === 'assertive') {
        setAssertiveMsg('');
        window.clearTimeout(assertiveDelayTimer);
        window.clearTimeout(assertiveClearTimer);
        assertiveDelayTimer = window.setTimeout(() => setAssertiveMsg(detail.message), 20);
        assertiveClearTimer = window.setTimeout(() => setAssertiveMsg(''), 4500);
      } else {
        setPoliteMsg('');
        window.clearTimeout(politeDelayTimer);
        window.clearTimeout(politeClearTimer);
        politeDelayTimer = window.setTimeout(() => setPoliteMsg(detail.message), 20);
        politeClearTimer = window.setTimeout(() => setPoliteMsg(''), 4500);
      }
    });

    const removeOpenShortcuts = addRiffanEventListener('riffan:open-shortcuts', () => {
      setShortcutsOpen(true);
    });

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);

      if (e.key === '?' && !isEditable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === 'Escape' && shortcutsOpen) {
        setShortcutsOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(politeDelayTimer);
      window.clearTimeout(politeClearTimer);
      window.clearTimeout(assertiveDelayTimer);
      window.clearTimeout(assertiveClearTimer);
      removeAnnounce();
      removeOpenShortcuts();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [shortcutsOpen]);

  return (
    <>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {politeMsg}
      </div>
      <div className="sr-only" aria-live="assertive" aria-atomic="true">
        {assertiveMsg}
      </div>

      {shortcutsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rtv-shortcuts-title"
          className="fixed inset-0 z-[240] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            className="w-full max-w-lg rounded-2xl bg-[#07070B] border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.96)] p-5 sm:p-6 space-y-4 outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg bg-[var(--brand-primary)]/20 border border-[var(--brand-primary)]/40 flex items-center justify-center text-[#C4B5FD]">
                  <Keyboard className="w-4 h-4" />
                </span>
                <div>
                  <h2 id="rtv-shortcuts-title" className="text-base font-bold text-white">
                    {pickLang(lang, {
                      es: 'Atajos de teclado',
                      ca: 'Dreceres de teclat',
                      en: 'Keyboard shortcuts',
                      rif: 'Imsefra n tufrawt',
                    })}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {pickLang(lang, {
                      es: 'Control rápido de reproducción y navegación',
                      ca: 'Control ràpid de reproducció i navegació',
                      en: 'Fast playback and navigation controls',
                      rif: 'Aseddu d arurad n lvidyu',
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                autoFocus
                aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
                onClick={() => setShortcutsOpen(false)}
                className="min-h-10 min-w-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-white/[0.06] max-h-[65dvh] overflow-y-auto custom-scrollbar">
              {KEYBOARD_SHORTCUTS.map((sc) => (
                <div key={sc.keys.join('+')} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-xs sm:text-sm text-zinc-200">
                    {pickLang(lang, sc.label)}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {sc.keys.map((k) => (
                      <kbd
                        key={k}
                        className="px-2 py-1 rounded-lg bg-[#000000] border border-white/15 text-[11px] font-mono font-semibold text-white shadow-sm"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
