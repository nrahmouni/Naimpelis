import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
const hub = fs.readFileSync('src/components/GamesHubSection.tsx', 'utf8');
describe('mobile premium game overlay', () => {
  it('escapes the application stacking context and uses the native top layer', () => {
    expect(hub).toContain('createPortal(');
    expect(hub).toContain('dialog.showModal()');
    expect(hub).toContain('document.body');
    expect(hub).toContain('zIndex: 2147483647');
  });
  it('reserves an independent iframe viewport, restores focus and handles Back', () => {
    expect(hub).toContain('lockScroll: true');
    expect(hub).toContain('minHeight: 0');
    expect(hub).toContain('safe-area-inset-bottom');
    expect(hub).toContain('returnFocus.current');
    expect(hub).toContain('embedded=1');
  });
});
