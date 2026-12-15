import React from 'react';
import { AlertCircle, RefreshCw, WifiOff } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';

export interface ErrorStateProps {
  lang?: AppLanguage;
  title?: string;
  cause?: string;
  offline?: boolean;
  compact?: boolean;
  retryLabel?: string;
  secondaryLabel?: string;
  onRetry?: () => void;
  onSecondaryAction?: () => void;
  className?: string;
  children?: React.ReactNode;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  lang = 'es',
  title,
  cause,
  offline,
  compact = false,
  retryLabel,
  secondaryLabel,
  onRetry,
  onSecondaryAction,
  className = '',
  children,
}) => {
  const isOffline =
    offline ?? (typeof navigator !== 'undefined' && navigator.onLine === false);

  const resolvedTitle =
    title ||
    (isOffline
      ? pickLang(lang, {
          es: 'Sin conexión a internet',
          ca: 'Sense connexió a internet',
          en: 'No internet connection',
        })
      : pickLang(lang, {
          es: 'No hemos podido cargar este contenido',
          ca: 'No hem pogut carregar aquest contingut',
          en: 'We could not load this content',
        }));

  const resolvedCause =
    cause ||
    (isOffline
      ? pickLang(lang, {
          es: 'Comprueba tu red Wi-Fi o datos móviles y vuelve a intentarlo.',
          ca: 'Comprova la xarxa Wi-Fi o dades mòbils i torna-ho a provar.',
          en: 'Check your Wi-Fi or mobile data and try again.',
        })
      : pickLang(lang, {
          es: 'Puede tratarse de un fallo temporal del servidor o de tu conexión.',
          ca: 'Pot tractar-se d’un error temporal del servidor o de la connexió.',
          en: 'This may be a temporary server or connection issue.',
        }));

  return (
    <div
      role="alert"
      className={`rtv-obsidian-error rounded-2xl bg-[#111218] border border-white/10 text-center flex flex-col items-center justify-center ${
        compact ? 'p-4 gap-2.5' : 'p-6 sm:p-8 gap-3'
      } ${className}`}
    >
      <div
        className={`rtv-obsidian-state-icon rounded-2xl flex items-center justify-center shrink-0 ${
          compact ? 'w-10 h-10' : 'w-12 h-12'
        } ${isOffline ? 'bg-amber-500/15 text-amber-300' : 'bg-[#F87171]/15 text-[#F87171]'}`}
      >
        {isOffline ? (
          <WifiOff className={compact ? 'w-5 h-5' : 'w-6 h-6'} aria-hidden="true" />
        ) : (
          <AlertCircle className={compact ? 'w-5 h-5' : 'w-6 h-6'} aria-hidden="true" />
        )}
      </div>
      <div className="space-y-1 max-w-md">
        <p className={`font-display font-bold text-white ${compact ? 'text-sm' : 'text-base sm:text-lg'}`}>
          {resolvedTitle}
        </p>
        <p className="text-[13px] sm:text-sm text-[#C2C6D4] leading-relaxed">
          {resolvedCause}
        </p>
      </div>
      {(onRetry || onSecondaryAction) && (
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-bold inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all"
            >
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {retryLabel ||
                  pickLang(lang, {
                    es: 'Reintentar',
                    ca: 'Reintentar',
                    en: 'Retry',
                  })}
              </span>
            </button>
          )}
          {onSecondaryAction && secondaryLabel && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="min-h-11 px-4 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-sm font-semibold text-white inline-flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all"
            >
              <span>{secondaryLabel}</span>
            </button>
          )}
        </div>
      )}
      {children}
    </div>
  );
};
