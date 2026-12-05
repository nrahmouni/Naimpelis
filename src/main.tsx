import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { NuqsAdapter } from 'nuqs/adapters/react';
import { Toaster as SileoToaster } from 'sileo';
import 'sileo/styles.css';
import App from './App';
import { queryClient } from './hooks/useCatalogQueries';
import { useThemeStore } from './store/useThemeStore';
import './index.css';

useThemeStore.getState().syncDomAttributes();

if (
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).has('scan')
) {
  void import('react-scan').then(({ scan }) => {
    scan({ enabled: true, log: false });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <NuqsAdapter>
      <QueryClientProvider client={queryClient}>
        <App />
        <SileoToaster position="bottom-right" />
      </QueryClientProvider>
    </NuqsAdapter>
  </React.StrictMode>
);

