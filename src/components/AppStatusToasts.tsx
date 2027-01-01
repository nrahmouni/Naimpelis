import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertCircle, Check, Info, RotateCcw } from 'lucide-react';
import type { AppLanguage } from '../types';
import { pickLang } from '../utils/i18n';
import {
  ACTION_TOAST_EVENT,
  type ActionToastPayload,
  type ActionToastTone,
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
    const reduceMotion = useReducedMotion();
    const actionToastTone: ActionToastTone = actionToast?.tone ?? 'info';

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
        <AnimatePresence>
          {deepLinkResolving && (
            <motion.div
              key="deep-link-toast"
              role="status"
              aria-live="polite"
              initial={reduceMotion ? false : { opacity: 0, y: -12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -10, scale: 0.95 }}
              transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 34 }}
              className="fixed top-14 left-1/2 -translate-x-1/2 z-[120] px-4 py-2 rounded-full bg-[#0C0C12]/90 backdrop-blur-2xl border border-white/[0.16] text-[13px] font-semibold text-white shadow-[0_14px_40px_rgba(0,0,0,0.92)] flex items-center gap-2.5 pointer-events-none"
            >
              <RiffanLoaderR size={18} />
              <span>
                {pickLang(lang, {
                  es: 'Abriendo enlace directo...',
                  ca: 'Obrint enllaç directe...',
                  en: 'Opening direct link...',
                })}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {(exitToastVisible || shareToast) && (
            <motion.div
              key={exitToastVisible ? 'exit-toast' : `share-${shareToast}`}
              role="status"
              aria-live="polite"
              initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: 10, scale: 0.95 }}
              transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 34 }}
              style={{ bottom: 'calc(5.25rem + env(safe-area-inset-bottom, 0px))' }}
              className="fixed left-1/2 -translate-x-1/2 z-[135] w-auto max-w-[calc(100%-2rem)] px-4 py-2.5 rounded-full bg-[#0D0D14]/92 backdrop-blur-2xl text-[13px] font-semibold text-white shadow-[0_20px_50px_rgba(0,0,0,0.96)] flex items-center gap-2 pointer-events-none border border-white/[0.16]"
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
                  <span className="w-5 h-5 rounded-full bg-white text-black flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3 stroke-[2.5]" />
                  </span>
                  <span className="leading-snug">{shareToast}</span>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {actionToast && !exitToastVisible && !shareToast && (
            <motion.div
              key={actionToast.id}
              role="status"
              aria-live="polite"
              initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: 10, scale: 0.95 }}
              transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 34 }}
              style={{ bottom: 'calc(5.25rem + env(safe-area-inset-bottom, 0px))' }}
              className={`fixed left-1/2 -translate-x-1/2 z-[136] w-auto max-w-[calc(100%-1.5rem)] pl-3.5 pr-2 py-2.5 rounded-full bg-[#0E0E15]/94 backdrop-blur-2xl text-sm font-semibold text-white shadow-[0_20px_50px_rgba(0,0,0,0.95)] flex items-center gap-2.5 ${
                actionToastTone === 'error'
                  ? 'border border-red-400/40'
                  : actionToastTone === 'success'
                    ? 'border border-emerald-400/35'
                    : 'border border-white/[0.16]'
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                  actionToastTone === 'error'
                    ? 'bg-red-500 text-white'
                    : actionToastTone === 'success'
                      ? 'bg-emerald-500 text-black'
                      : 'bg-white/90 text-black'
                }`}
              >
                {actionToastTone === 'error' ? (
                  <AlertCircle className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                ) : actionToastTone === 'success' ? (
                  <Check className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                ) : (
                  <Info className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                )}
              </span>
              <span className="leading-snug">{actionToast.message}</span>
              {(actionToast.onAction ?? actionToast.onUndo) && (
                <button
                  type="button"
                  onClick={() => {
                    const fn = actionToast.onAction ?? actionToast.onUndo;
                    setActionToast(null);
                    fn?.();
                  }}
                  className="min-h-9 px-3 rounded-full bg-white/[0.12] hover:bg-white/[0.2] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all shrink-0"
                >
                  {(actionToast.onAction ?? actionToast.onUndo) === actionToast.onUndo ? (
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : null}
                  <span>
                    {actionToast.actionLabel ||
                      actionToast.undoLabel ||
                      pickLang(lang, { es: 'Deshacer', ca: 'Desfer', en: 'Undo' })}
                  </span>
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }
);
AppStatusToasts.displayName = 'AppStatusToasts';

