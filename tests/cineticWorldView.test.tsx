// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CineticWorldView } from '../src/components/cinetic/CineticWorldView';

describe('CineticWorldView', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo) => {
        const url = String(input);
        if (url.includes('/api/cinetic/status')) {
          return new Response(JSON.stringify({
            ok: true,
            status: { ffmpeg: true, chrome: '/usr/bin/google-chrome', cascade: true, geminiRequired: false },
          }), { headers: { 'Content-Type': 'application/json' } });
        }
        return new Response(JSON.stringify({ ok: false, error: 'unexpected' }), { status: 404 });
      })
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  it('renders the Spanish Cinetic workflow with brief, preview and code editor', async () => {
    await act(async () => {
      root.render(<CineticWorldView lang="es" />);
    });
    expect(host.textContent).toContain('Cinetic Studio');
    expect(host.textContent).toContain('Generar película');
    expect(host.textContent).toContain('Código de animación editable');
    expect(host.querySelector('#cinetic-brief')).toBeTruthy();
    expect(host.querySelector('textarea.cinetic-code')).toBeTruthy();
    expect(host.textContent).toContain('Gemini no requerido');
  });
});
