import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

declare global {
  interface Window {
    __riffanBootMounted?: boolean;
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  window.__riffanBootMounted = true;
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
