import React from 'react';
import { Check } from 'lucide-react';
import type { AppLanguage } from '../types';
import { pickLang } from '../utils/i18n';
import { RiffanLoaderR } from './ui/RiffanIcons';

export interface AppStatusToastsProps {
  lang: AppLanguage;
  deepLinkResolving: boolean;
  exitToastVisible: boolean;
  shareToast: string | null;
}

export const AppStatusToasts: React.FC<AppStatusToastsProps> = React.memo(
  ({ lang, deepLinkResolving, exitToastVisible, shareToast }) => (
    <>
      {deepLinkResolving && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[120] px-4 py-2 rounded-2xl bg-[#000000]/95 backdrop-blur-xl border border-[#9146FF]/55 text-xs font-semibold text-white shadow-[0_14px_40px_rgba(0,0,0,0.95)] flex items-center gap-2.5 pointer-events-none animate-fade-in"
        >
          <RiffanLoaderR size={20} />
          <span>
            {pickLang(lang, {
              es: 'Abriendo enlace directo...',
              ca: 'Obrint enllaç directe...',
              en: 'Opening direct link...',
            })}
          </span>
        </div>
      )}

      {(exitToastVisible || shareToast) && (
        <div
          role="status"
          aria-live="polite"
          style={{ bottom: 'calc(4.75rem + env(safe-area-inset-bottom, 0px))' }}
          className={`fixed left-1/2 -translate-x-1/2 z-[135] w-auto max-w-[calc(100%-2rem)] px-4 py-2.5 rounded-2xl bg-[#000000]/96 backdrop-blur-xl text-xs font-semibold text-white shadow-[0_20px_50px_rgba(0,0,0,0.96)] flex items-center gap-2 pointer-events-none animate-fade-in border ${
            exitToastVisible ? 'border-white/25' : 'border-[#9146FF]/60'
          }`}
        >
          {exitToastVisible ? (
            <span>
              {pickLang(lang, {
                es: 'Pulsa atrás de nuevo para salir',
                ca: 'Prem enrere de nou per sortir',
                en: 'Press back again to exit',
              })}
            </span>
          ) : (
            <>
              <span className="w-5 h-5 rounded-full bg-[#9146FF]/25 border border-[#9146FF]/50 flex items-center justify-center text-[#A78BFA] shrink-0">
                <Check className="w-3 h-3" />
              </span>
              <span className="leading-snug">{shareToast}</span>
            </>
          )}
        </div>
      )}
    </>
  )
);
AppStatusToasts.displayName = 'AppStatusToasts';
