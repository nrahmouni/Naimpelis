import React, { useEffect, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import type { AppLanguage } from '../types';
import { pickLang } from '../utils/i18n';
import {
  ACTION_TOAST_EVENT,
  type ActionToastPayload,
} from '../utils/actionToast';
import { RiffanLoaderR } from './ui/RiffanIcons';

export interface AppStatusToastsProps {
  lang: AppLanguage;
  deepLinkResolving: boolean;
  exitToastVisible: boolean;
  shareToast: string | null;
}

export const AppStatusToasts: React.FC<AppStatusToastsProps> = React.memo(
  ({ lang, deepLinkResolving, exitToastVisible, shareToast }) => {
    const [actionToast, setActionToast] = useState<ActionToastPayload | null>(null);

    useEffect(() => {
      let timer: number | undefined;
      const onActionToast = (ev: Event) => {
        const detail = (ev as CustomEvent<ActionToastPayload>).detail;
        if (!detail?.message) return;
        setActionToast(detail);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          setActionToast((curr) => (curr?.id === detail.id ? null : curr));
        }, detail.durationMs ?? 4000);
      };
      window.addEventListener(ACTION_TOAST_EVENT, onActionToast);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener(ACTION_TOAST_EVENT, onActionToast);
      };
    }, []);

    return (
      <>
        {deepLinkResolving && (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-16 left-1/2 -translate-x-1/2 z-[120] px-4 py-2 rounded-2xl bg-[#000000]/95 backdrop-blur-xl border border-[#9146FF]/55 text-[13px] font-semibold text-white shadow-[0_14px_40px_rgba(0,0,0,0.95)] flex items-center gap-2.5 pointer-events-none animate-fade-in"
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
            className={`fixed left-1/2 -translate-x-1/2 z-[135] w-auto max-w-[calc(100%-2rem)] px-4 py-2.5 rounded-2xl bg-[#000000]/96 backdrop-blur-xl text-[13px] font-semibold text-white shadow-[0_20px_50px_rgba(0,0,0,0.96)] flex items-center gap-2 pointer-events-none animate-fade-in border ${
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

        {actionToast && !exitToastVisible && !shareToast && (
          <div
            role="status"
            aria-live="polite"
            style={{ bottom: 'calc(4.75rem + env(safe-area-inset-bottom, 0px))' }}
            className="fixed left-1/2 -translate-x-1/2 z-[136] w-auto max-w-[calc(100%-1.5rem)] pl-3.5 pr-2 py-2 rounded-2xl bg-[#101018]/98 backdrop-blur-xl border border-white/[0.14] text-[13px] font-semibold text-white shadow-[0_20px_50px_rgba(0,0,0,0.95)] flex items-center gap-2.5 animate-fade-in"
          >
            <span className="w-5 h-5 rounded-full bg-[#9146FF]/25 border border-[#9146FF]/50 flex items-center justify-center text-[#C4B5FD] shrink-0">
              <Check className="w-3 h-3" />
            </span>
            <span className="leading-snug">{actionToast.message}</span>
            {actionToast.onUndo && (
              <button
                type="button"
                onClick={() => {
                  const undoFn = actionToast.onUndo;
                  setActionToast(null);
                  undoFn?.();
                }}
                className="min-h-9 px-3 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] text-[#D8B4FE] hover:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {actionToast.undoLabel ||
                    pickLang(lang, { es: 'Deshacer', ca: 'Desfer', en: 'Undo' })}
                </span>
              </button>
            )}
          </div>
        )}
      </>
    );
  }
);
AppStatusToasts.displayName = 'AppStatusToasts';

