// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ColabSubtitles } from './ColabSubtitles';

it.each([true, false])('offers an explicit notebook download and manual SRT import (English %s)', (isEn) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const onImport = vi.fn();
  try {
    act(() => root.render(<ColabSubtitles isEn={isEn} onImport={onImport} />));
    expect(host.querySelector('details')?.open).toBe(false);
    expect(host.querySelector('a[download]')?.getAttribute('href')).toBe('/colab/RiffanTV-Whisper.ipynb');
    expect(host.querySelector('a[target="_blank"]')?.getAttribute('href')).toBe(
      'https://colab.research.google.com/github/nrahmouni/Naimpelis/blob/main/public/colab/RiffanTV-Whisper.ipynb',
    );
    expect(onImport).not.toHaveBeenCalled();
    const button = host.querySelector('button')!;
    expect(button.textContent).toBe(isEn ? 'Import Colab SRT' : 'Importar SRT de Colab');
    act(() => button.click());
    expect(onImport).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

vi.mock('../../firebase', () => ({ buildAuthHeaders: () => ({}) }));
it('keeps the existing film track by default when generating from clip edits', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ code: 'example', id: '1' }))
      .mockResolvedValueOnce(Response.json({ srt: 'clip', cutsMs: [136000] })),
  );
  const host = document.createElement('div');
  const root = createRoot(host);
  const generate = vi.fn().mockResolvedValue(undefined);
  const click = async (text: string) => {
    await act(async () => {
      Array.from(host.querySelectorAll('button'))
        .find((b) => b.textContent === text)!
        .click();
    });
  };
  try {
    await act(async () =>
      root.render(
        <ColabSubtitles
          isEn={false}
          onImport={vi.fn()}
          movie="1:m"
          apply={vi.fn()}
          generate={generate}
          hasTrack
        />,
      ),
    );
    await click('Recibir desde Colab');
    await click('Comprobar');
    await click('Generar vídeos con este análisis');
    expect(generate).toHaveBeenCalledWith('clip', [136000], true);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
