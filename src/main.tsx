import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { queryClient } from './hooks/useCatalogQueries';
import { computeErrorCode, sanitizeErrorDiagnostics } from './utils/errorSanitizer';
import { initRum } from './utils/rum';
import './index.css';
import './design-system/apex.css';
import './design-system/oled.css';
import './design-system/cinematic.css';
import './design-system/prestige.css';
import './design-system/materialGlass.css';
import './design-system/motionFlow100.css';
import './design-system/riffanUsability.css';
import './design-system/cinema2026.css';
import './design-system/designFixes.css';

declare global {
  interface Window {
    __riffanBootMounted?: boolean;
    __rtvHardReset?: () => Promise<void>;
  }
}

interface RootErrorBoundaryState {
  hasError: boolean;
  message: string;
  diagCode: string;
  copied: boolean;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  RootErrorBoundaryState
> {
  private copyTimer: number | null = null;
  state: RootErrorBoundaryState = {
    hasError: false,
    message: '',
    diagCode: 'RTV-000000',
    copied: false,
  };

  static getDerivedStateFromError(error: unknown): RootErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error || 'Error inesperado');
    return {
      hasError: true,
      message: raw,
      diagCode: computeErrorCode(raw),
      copied: false,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('[RiffanTV] Uncaught root render error:', error, info.componentStack);
    }
  }

  componentWillUnmount() {
    if (this.copyTimer !== null) {
      window.clearTimeout(this.copyTimer);
      this.copyTimer = null;
    }
  }

  private handleCopyDiagnostics = async () => {
    const { safeDetail } = sanitizeErrorDiagnostics(this.state.message);
    const payload = `[${this.state.diagCode}] ${safeDetail || 'Root render error'}`;
    try {
      await navigator.clipboard.writeText(payload);
      this.setState({ copied: true });
      if (this.copyTimer !== null) window.clearTimeout(this.copyTimer);
      this.copyTimer = window.setTimeout(() => this.setState({ copied: false }), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  render() {
    if (this.state.hasError) {
      const { safeDetail } = sanitizeErrorDiagnostics(this.state.message);
      return (
        <div
          role="alert"
          aria-live="assertive"
          style={{
            minHeight: '100dvh',
            background: '#000000',
            color: '#F4F5F8',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            textAlign: 'center',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 420,
              background: '#0A0A0F',
              border: '1px solid rgba(255,255,255,0.09)',
              borderRadius: 16,
              padding: '24px 20px',
              boxShadow: '0 24px 64px rgba(0,0,0,0.95)',
            }}
          >
            <div
              style={{
                fontSize: 11,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                color: 'rgba(167,139,250,0.85)',
                marginBottom: 8,
              }}
            >
              {this.state.diagCode}
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>RiffanTV</div>
            <div
              style={{
                fontSize: 13,
                color: 'rgba(244,245,248,0.74)',
                lineHeight: 1.5,
              }}
            >
              No se pudo iniciar la interfaz. Reintenta sin perder sesión o limpia la caché.
            </div>
            {safeDetail && (
              <div
                style={{
                  marginTop: 12,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: '#000000',
                  border: '1px solid rgba(255,255,255,0.08)',
                  fontSize: 11,
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  color: 'rgba(244,245,248,0.68)',
                  wordBreak: 'break-word',
                }}
              >
                {safeDetail}
              </div>
            )}
            <div
              style={{
                display: 'flex',
                gap: 8,
                marginTop: 18,
                flexWrap: 'wrap',
                justifyContent: 'center',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  if (/removeChild|insertBefore|not a child|NotFoundError/i.test(this.state.message)) {
                    window.location.reload();
                    return;
                  }
                  this.setState({hasError:false,message:'',diagCode:'RTV-000000',copied:false});
                }}
                style={{
                  background: '#9146FF',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: 10,
                  padding: '10px 16px',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                Reintentar
              </button>
              <button
                type="button"
                onClick={() => void this.handleCopyDiagnostics()}
                style={{
                  background: 'rgba(255,255,255,0.07)',
                  color: '#F4F5F8',
                  border: '1px solid rgba(255,255,255,0.14)',
                  borderRadius: 10,
                  padding: '10px 14px',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                {this.state.copied ? 'Copiado' : 'Copiar código'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.__rtvHardReset) {
                    void window.__rtvHardReset();
                  } else {
                    window.location.reload();
                  }
                }}
                style={{
                  background: 'rgba(255,255,255,0.07)',
                  color: '#F4F5F8',
                  border: '1px solid rgba(255,255,255,0.14)',
                  borderRadius: 10,
                  padding: '10px 16px',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                Limpiar caché
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const SolidoExperience = React.lazy(() => import('./solido/SolidoExperience'));
const VerticeExperience = React.lazy(() => import('./vertice/VerticeExperience'));
const CleanVodApp = React.lazy(() => import('./cleanVod/CleanVodApp'));

const isSolidoRoute =
  typeof window !== 'undefined' && /^\/solido(?:\/|$)/i.test(window.location.pathname);
const isVerticeRoute =
  typeof window !== 'undefined' && /^\/vertice(?:\/|$)/i.test(window.location.pathname);
const isCleanVodRoute =
  typeof window !== 'undefined' && /^\/(?:puro|clean-vod)(?:\/|$)/i.test(window.location.pathname);

const rootEl = document.getElementById('root');
if (rootEl) {
  window.__riffanBootMounted = true;
  if (import.meta.env.PROD) initRum();
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <RootErrorBoundary>
        {isCleanVodRoute ? (
          <React.Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-[#09090B] font-mono text-xs tracking-wider text-zinc-200">
                Cargando Cine Puro...
              </div>
            }
          >
            <CleanVodApp />
          </React.Suspense>
        ) : isVerticeRoute ? (
          <React.Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-[#0B0B0C] font-mono text-xs tracking-wider text-[#EFECE6]">
                Cargando ATELIER VÉRTICE...
              </div>
            }
          >
            <VerticeExperience />
          </React.Suspense>
        ) : isSolidoRoute ? (
          <React.Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-[#F3F1EC] font-mono text-xs tracking-wider text-[#141413]">
                Cargando SÓLIDO LAB...
              </div>
            }
          >
            <SolidoExperience />
          </React.Suspense>
        ) : (
          <QueryClientProvider client={queryClient}>
            <App />
          </QueryClientProvider>
        )}
      </RootErrorBoundary>
    </React.StrictMode>
  );
}
