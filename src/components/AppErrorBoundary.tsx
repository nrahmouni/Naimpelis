import React from 'react';
import { Check, Copy, Loader2, RefreshCw } from 'lucide-react';
import { pickLang } from '../utils/i18n';
import {
  computeErrorCode,
  isChunkOrModuleLoadError,
  sanitizeErrorDiagnostics,
} from '../utils/errorSanitizer';
import { clearStaleCachesAndReload } from '../utils/versionSync';
import { reportClientTelemetryEvent } from '../utils/clientTelemetry';
import type { AppLanguage } from '../types';

interface State {
  hasError: boolean;
  message: string;
  copied: boolean;
  diagCode: string;
  isRecoveringChunk: boolean;
}

const CHUNK_RELOAD_GUARD_KEY = 'naim_chunk_reload_at';

function getBoundaryLang(): AppLanguage {
  try {
    const saved = localStorage.getItem('naim_lang');
    if (saved === 'ca' || saved === 'en' || saved === 'es' || saved === 'rif' || saved === 'zh') {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'es';
}

interface AppErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string;
  onReset?: () => void;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  State
> {
  private recoveryTimer: number | null = null;
  private copyResetTimer: number | null = null;

  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      copied: false,
      diagCode: 'RTV-000000',
      isRecoveringChunk: false,
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    const raw = error instanceof Error ? error.message : String(error);
    return {
      hasError: true,
      message: raw,
      copied: false,
      diagCode: computeErrorCode(raw),
      isRecoveringChunk: false,
    };
  }

  componentDidUpdate(prevProps: AppErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      if (this.recoveryTimer) {
        window.clearTimeout(this.recoveryTimer);
        this.recoveryTimer = null;
      }
      this.setState({
        hasError: false,
        message: '',
        copied: false,
        isRecoveringChunk: false,
      });
    }
  }

  componentWillUnmount() {
    if (this.recoveryTimer) {
      window.clearTimeout(this.recoveryTimer);
      this.recoveryTimer = null;
    }
    if (this.copyResetTimer) {
      window.clearTimeout(this.copyResetTimer);
      this.copyResetTimer = null;
    }
  }

  componentDidCatch(error: unknown, errorInfo?: React.ErrorInfo) {
    const msg = error instanceof Error ? error.message : String(error || 'React boundary crash');
    const stack = [
      error instanceof Error ? error.stack : '',
      errorInfo?.componentStack ? errorInfo.componentStack : '',
    ]
      .filter(Boolean)
      .join('\n');
    reportClientTelemetryEvent({
      message: msg,
      source: 'AppErrorBoundary',
      stack: stack || undefined,
      component: 'frontend',
      severity: 'error',
    });

    if (!isChunkOrModuleLoadError(error)) return;
    try {
      const lastReloadAt = Number(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
      const now = Date.now();
      if (!Number.isFinite(lastReloadAt) || now - lastReloadAt > 15_000) {
        sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(now));
        this.setState({ isRecoveringChunk: true });
        void clearStaleCachesAndReload({ force: true, unregisterSw: true, bypassCooldown: true });
        this.recoveryTimer = window.setTimeout(() => {
          this.setState({ isRecoveringChunk: false });
        }, 2600);
      }
    } catch {
      // ignore sessionStorage blocks in restricted WebViews
    }
  }

  private handleCopyDiagnostics = async () => {
    const { safeDetail } = sanitizeErrorDiagnostics(this.state.message);
    const payload = `[${this.state.diagCode}] ${safeDetail || 'Interrupción temporal'}`;
    try {
      await navigator.clipboard.writeText(payload);
      this.setState({ copied: true });
      if (this.copyResetTimer) window.clearTimeout(this.copyResetTimer);
      this.copyResetTimer = window.setTimeout(() => {
        this.copyResetTimer = null;
        this.setState({ copied: false });
      }, 2500);
    } catch {
      // ignore clipboard permissions error
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isQuota = this.state.message.toLowerCase().includes('quota exceeded');
    const isChunk = isChunkOrModuleLoadError(this.state.message);
    const lang = getBoundaryLang();
    const { safeDetail } = sanitizeErrorDiagnostics(this.state.message);

    if (isChunk && this.state.isRecoveringChunk) {
      return (
        <div
          role="status"
          aria-live="polite"
          className="min-h-full w-full bg-[#000000] text-[var(--text-primary)] flex items-center justify-center p-6"
        >
          <div className="rtv-obsidian-error max-w-sm w-full rounded-xl bg-[#08080D] border border-white/[0.08] p-6 text-center space-y-3 shadow-[0_24px_64px_rgba(0,0,0,0.95)]">
            <Loader2 className="w-7 h-7 text-[#8B5CF6] animate-spin mx-auto" />
            <h2 className="font-display font-bold text-base text-white">
              {pickLang(lang, {
                es: 'Actualizando RiffanTV...',
                ca: 'Actualitzant RiffanTV...',
                en: 'Updating RiffanTV...',
                rif: 'La yettbeddal RiffanTV...',
              })}
            </h2>
            <p className="text-xs text-[#A9AEBE]">
              {pickLang(lang, {
                es: 'Cargando la versión más reciente para continuar sin cortes.',
                ca: 'Carregant la versió més recent per continuar sense talls.',
                en: 'Loading the latest version to continue smoothly.',
              })}
            </p>
          </div>
        </div>
      );
    }

    return (
      <div
        role="alert"
        aria-live="assertive"
        className="min-h-full w-full bg-[#000000] text-[var(--text-primary)] flex items-center justify-center p-6"
      >
        <div className="rtv-obsidian-error max-w-md w-full rounded-xl bg-[#08080D] border border-white/[0.08] p-6 text-center space-y-4 shadow-[0_24px_64px_rgba(0,0,0,0.95)]">
          <div className="text-[11px] font-mono text-zinc-400">
            {this.state.diagCode}
          </div>
          <h2 className="font-display font-bold text-lg text-white">
            {isQuota
              ? pickLang(lang, {
                  es: 'Límite diario de sincronización en la nube alcanzado',
                  ca: 'Límit diari de sincronització al núvol assolit',
                  en: 'Daily cloud sync quota reached',
                  rif: 'Yewweḍ lḥedd n wass n usinkronizi di lklud',
                })
              : isChunk
                ? pickLang(lang, {
                    es: 'Nueva versión disponible de RiffanTV',
                    ca: 'Nova versió disponible de RiffanTV',
                    en: 'New version of RiffanTV available',
                    rif: 'Yella lqem amaynut n RiffanTV',
                  })
                : pickLang(lang, {
                    es: 'Se produjo una interrupción temporal',
                    ca: "S'ha produït una interrupció temporal",
                    en: 'A temporary interruption occurred',
                    rif: 'Yella yiwen lmuṣkil d amecṭuḥ',
                  })}
          </h2>
          <p className="text-xs sm:text-sm text-[#A9AEBE] leading-relaxed">
            {isQuota
              ? pickLang(lang, {
                  es: 'La cuota gratuita diaria de lectura/escritura en la nube se restablecerá mañana. Tus salas en vivo y reproducción siguen operativas.',
                  ca: 'La quota gratuïta diària de lectura/escriptura al núvol es restablirà demà. Les teves sales en directe i reproducció continuen operatives.',
                  en: 'The free daily cloud quota will reset tomorrow. Live rooms and playback continue working normally.',
                  rif: 'Lḥedd n wass ad yekkes tiwecca. Tixxamin n direkt d lvidyu xeddmen mliḥ.',
                })
              : isChunk
                ? pickLang(lang, {
                    es: 'Hemos actualizado la plataforma. Pulsa recargar para sincronizar los módulos nuevos.',
                    ca: 'Hem actualitzat la plataforma. Prem recarregar per sincronitzar els mòduls nous.',
                    en: 'We updated the platform. Tap reload to sync the latest modules.',
                    rif: 'Nbeddel lplatforma. Tekki bac ad tɛawdeḍ ad tseɣleḍ.',
                  })
                : pickLang(lang, {
                    es: 'Recarga la sala para continuar viendo contenido con normalidad.',
                    ca: 'Recarrega la sala per continuar veient contingut amb normalitat.',
                    en: 'Reload the room to continue watching normally.',
                    rif: 'Ɛawed cɛel taxxamt bac ad tkemmleḍ ad texzreḍ.',
                  })}
          </p>
          {safeDetail && (
            <p className="text-[11px] font-mono text-zinc-400 bg-black/50 border border-white/[0.08] rounded-xl px-3 py-2 break-words">
              {safeDetail}
            </p>
          )}
          <div className="flex items-center justify-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                if (isChunk) {
                  this.setState({ isRecoveringChunk: true });
                  void clearStaleCachesAndReload({
                    force: true,
                    unregisterSw: true,
                    bypassCooldown: true,
                  });
                  return;
                }
                try {
                  sessionStorage.removeItem(CHUNK_RELOAD_GUARD_KEY);
                } catch {
                  // ignore storage errors
                }
                this.props.onReset?.();
                this.setState({ hasError: false, message: '', copied: false, isRecoveringChunk: false });
              }}
              className="min-h-[44px] px-4 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs sm:text-sm font-semibold text-zinc-200 inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-transform"
            >
              <span>
                {pickLang(lang, {
                  es: 'Reintentar',
                  ca: 'Reintentar',
                  en: 'Retry',
                  rif: 'Ɛawed jerrab',
                })}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void this.handleCopyDiagnostics()}
              className="min-h-[44px] px-3.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.08] text-xs font-semibold text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
            >
              {this.state.copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>
                {this.state.copied
                  ? pickLang(lang, { es: 'Copiado', ca: 'Copiat', en: 'Copied' })
                  : pickLang(lang, { es: 'Copiar diagnóstico', ca: 'Copiar diagnòstic', en: 'Copy info' })}
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                void clearStaleCachesAndReload({
                  force: true,
                  unregisterSw: true,
                  bypassCooldown: true,
                })
              }
              className="min-h-[44px] px-5 rounded-lg bg-[var(--brand-primary)] hover:bg-[#8B5CF6] text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-2 cursor-pointer active:scale-95 transition-transform"
            >
              <RefreshCw className="w-4 h-4" />
              <span>
                {pickLang(lang, {
                  es: 'Recargar RiffanTV',
                  ca: 'Recarregar RiffanTV',
                  en: 'Reload RiffanTV',
                  rif: 'Ɛawed cɛel RiffanTV',
                })}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
