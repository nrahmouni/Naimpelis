// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { FeatureTitle } from '../src/design-system/FeatureTitle';

it('keeps the title readable with absent or broken artwork and recovers on the next slide', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const show = (title: string, logoUrl?: string) =>
    act(() => root.render(<FeatureTitle item={{ title, logoUrl }} />));
  try {
    show('A');
    expect(host.textContent).toBe('A');
    expect(host.querySelector('img')).toBeNull();
    show('B', '/b.svg');
    const art = host.querySelector('img')!;
    expect(art.alt).toBe('B');
    act(() => { art.dispatchEvent(new Event('error')); });
    expect(host.textContent).toBe('B');
    show('C', '/c.svg');
    expect(host.querySelector('img')?.alt).toBe('C');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
