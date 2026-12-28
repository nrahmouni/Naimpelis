import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { computeErrorCode, sanitizeErrorDiagnostics, isChunkOrModuleLoadError, isLazyModuleLoadError } from '../../utils/errorSanitizer';
import { clearStaleCachesAndReload } from '../../utils/versionSync';

interface SectionErrorBoundaryProps {
  children: React.ReactNode;
  sectionName?: string;
  lang?: AppLanguage;
  resetKey?: string | number | boolean;
  compact?: boolean;
  fallback?: React.ReactNode;
  onError?: (error: Error, info: React.ErrorInfo, diagCode: string) => void;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  diagCode: string;
}

/**
 * Isolated section-level ErrorBoundary so a runtime exception inside one panel
 * (player, catalog rail, chat sidebar, or modal) never crashes the entire shell.
 */
export class SectionErrorBoundary extends React.Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  constructor(props: SectionErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '', diagCode: 'RTV-000000' };
  }

  static getDerivedStateFromError(error: unknown): SectionErrorBoundaryState {
    const message = error instanceof Error ? error.message : String(error || '');
    return {
      hasError: true,
      errorMessage: message,
      diagCode: computeErrorCode(message),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    const diagCode = computeErrorCode(error?.message || String(error || ''));
    if (import.meta.env.DEV) {
      console.error(`[SectionErrorBoundary:${this.props.sectionName || 'section'}] ${diagCode}`, error);
    }
    this.props.onError?.(error, info, diagCode);
  }

  componentDidUpdate(prevProps: SectionErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '', diagCode: 'RTV-000000' });
    }
  }

  private handleReset = () => {
    const message=this.state.errorMessage;
    if(isChunkOrModuleLoadError(message)||(this.props.sectionName==='Reproductor'&&isLazyModuleLoadError(message))){
      // React.lazy remembers a rejected import for the lifetime of the page.
      // Resetting this boundary alone would just throw the same error again.
      void clearStaleCachesAndReload({force:true,unregisterSw:true,bypassCooldown:true});
      return;
    }
    this.setState({ hasError: false, errorMessage: '', diagCode: 'RTV-000000' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.fallback !== undefined) {
      return this.props.fallback;
    }

    const lang: AppLanguage = this.props.lang || 'es';
    const compact = Boolean(this.props.compact);
    const { safeDetail } = sanitizeErrorDiagnostics(this.state.errorMessage);

    if (compact) {
      return (
        <div
          role="alert"
          className="w-full px-4 py-2.5 bg-[#000000] border-b border-white/[0.08] flex items-center justify-between gap-3 text-xs text-zinc-300"
        >
          <span className="inline-flex items-center gap-2 min-w-0 truncate">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">
              {this.props.sectionName
                ? `${this.props.sectionName}: ${pickLang(lang, {
                    es: 'No disponible temporalmente',
                    ca: 'Temporalment no disponible',
                    en: 'Temporarily unavailable',
                  })}`
                : pickLang(lang, {
                    es: 'Sección interrumpida temporalmente',
                    ca: 'Secció interrompuda temporalment',
                    en: 'Section temporarily interrupted',
                  })}
            </span>
          </span>
          <button
            type="button"
            onClick={this.handleReset}
            className="min-h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry' })}</span>
          </button>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="rtv-obsidian-error w-full max-w-xl mx-auto my-6 p-5 rounded-xl bg-[#07070B] border border-white/[0.08] shadow-[0_20px_60px_rgba(0,0,0,0.92)] flex flex-col items-center text-center gap-3"
      >
        <AlertTriangle className="w-6 h-6 text-amber-400" />
        <div className="space-y-1">
          <div className="text-[10px] font-mono text-[#A78BFA]/85">{this.state.diagCode}</div>
          <h3 className="font-display font-bold text-sm sm:text-base text-white">
            {this.props.sectionName
              ? `${this.props.sectionName} · ${pickLang(lang, {
                  es: 'Error al cargar',
                  ca: 'Error en carregar',
                  en: 'Load interrupted',
                })}`
              : pickLang(lang, {
                  es: 'Esta sección sufrió una interrupción',
                  ca: 'Aquesta secció ha patit una interrupció',
                  en: 'This section experienced an interruption',
                })}
          </h3>
          <p className="text-xs text-zinc-400">
            {pickLang(lang, {
              es: 'El resto de la aplicación sigue funcionando con normalidad.',
              ca: "La resta de l'aplicació continua funcionant amb normalitat.",
              en: 'The rest of the application continues running normally.',
            })}
          </p>
          {safeDetail && (
            <p className="mt-1.5 text-[11px] font-mono text-zinc-400 bg-[#000000] border border-white/[0.07] rounded-lg px-2.5 py-1.5 break-words">
              {safeDetail}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={this.handleReset}
          className="min-h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-sm font-bold text-black inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{pickLang(lang, { es: 'Reintentar', ca: 'Reintentar', en: 'Retry' })}</span>
        </button>
      </div>
    );
  }
}
