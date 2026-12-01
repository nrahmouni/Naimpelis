import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { checkRemoteAppVersion, clearStaleCachesAndReload } from './cold-path';
import './index.css';

interface BoundaryProps {
  readonly children: ReactNode;
}

interface BoundaryState {
  readonly hasError: boolean;
  readonly message: string;
}

class RootErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  public state: BoundaryState = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Error inesperado en la aplicación.',
    };
  }

  public componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // isolated boundary
  }

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-black px-6 text-center text-white">
        <h1 className="text-lg font-bold">Ha ocurrido un error de interfaz</h1>
        <p className="mt-2 max-w-md text-sm text-zinc-400">{this.state.message}</p>
        <button
          type="button"
          onClick={() => {
            void clearStaleCachesAndReload({ force: true, bypassCooldown: true });
          }}
          className="mt-5 rounded-md bg-white px-5 py-2 text-xs font-semibold text-black"
        >
          Recargar RiffanTV
        </button>
      </div>
    );
  }
}

try {
  const bootUrl = new URL(window.location.href);
  if (bootUrl.searchParams.has('_rtv')) {
    bootUrl.searchParams.delete('_rtv');
    window.history.replaceState(window.history.state, '', bootUrl.toString());
  }
} catch {
  // ignore URL cleanup errors
}

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  void clearStaleCachesAndReload({ force: true, unregisterSw: true, bypassCooldown: true });
});

if (typeof window !== 'undefined') {
  void checkRemoteAppVersion({
    shouldDeferReload: () =>
      Array.from(document.querySelectorAll('video')).some(
        (v) => !v.paused && !v.ended && v.readyState > 1
      ),
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>
);
