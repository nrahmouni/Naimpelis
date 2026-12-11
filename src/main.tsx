import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { queryClient } from './hooks/useCatalogQueries';
import './index.css';

declare global {
  interface Window {
    __riffanBootMounted?: boolean;
    __rtvHardReset?: () => Promise<void>;
  }
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error || 'Error inesperado'),
    };
  }

  componentDidCatch(error: unknown) {
    console.error('[RiffanTV] Uncaught root render error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            background: '#05060A',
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
          <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 10 }}>RiffanTV</div>
          <div style={{ fontSize: 13, color: 'rgba(244,245,248,0.72)', maxWidth: 360, lineHeight: 1.45 }}>
            No se pudo iniciar la interfaz. Pulsa reintentar o limpia la caché.
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                background: '#22D3EE',
                color: '#05060A',
                border: 'none',
                borderRadius: 10,
                padding: '10px 18px',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              Reintentar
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
                background: 'rgba(255,255,255,0.09)',
                color: '#F4F5F8',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: 10,
                padding: '10px 18px',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              Limpiar caché
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  window.__riffanBootMounted = true;
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <RootErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </RootErrorBoundary>
    </React.StrictMode>
  );
}
