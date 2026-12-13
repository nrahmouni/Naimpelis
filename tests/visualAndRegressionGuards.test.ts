import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const home = readFileSync(new URL('../src/components/EntryHomeScreen.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

describe('Home poster rail structural regression guards', () => {
  it('uses the same explicit horizontal rail for movies and series', () => {
    expect(home).toContain("kind:'movies',items:movies");
    expect(home).toContain("kind:'series',items:series");
    expect(home).toContain("rtv-home-poster-rail scroll-snap-x flex flex-nowrap gap-3 overflow-x-auto custom-scrollbar");
    expect(home).toContain('className="rtv-home-poster-card scroll-snap-item shrink-0"');
    expect(home).not.toContain('className="streamvid-rail no-scrollbar"');
  });
  it('defines a bounded, non-wrapping horizontal layout in shipped CSS', () => {
    const rail = css.match(/\.rtv-home-poster-rail\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(rail).toMatch(/display:\s*flex\s*;/);
    expect(rail).toMatch(/flex-direction:\s*row\s*;/);
    expect(rail).toMatch(/flex-wrap:\s*nowrap\s*;/);
    expect(rail).toMatch(/max-width:\s*100%\s*;/);
    expect(rail).toMatch(/overflow-x:\s*auto\s*;/);
    expect(css).toMatch(/\.rtv-home-poster-rail > \.rtv-home-poster-card\s*\{[^}]*flex:\s*0 0 128px;/);
  });
});

 describe('responsive football and source controls',()=>{it('keeps competition controls separate from date controls',()=>{const board=readFileSync(new URL('../src/components/FootballMatchboard.tsx',import.meta.url),'utf8');expect(board).toContain('className="rtv-fixture-competitions"');expect(css).toMatch(/\.rtv-fixture-competitions\s*\{[^}]*flex-wrap:wrap/);});it('provides a reset for empty source filters',()=>{const source=readFileSync(new URL('../src/components/player/VodSignalSwitcher.tsx',import.meta.url),'utf8');expect(source).toContain('filteredServers.length === 0');expect(source).toContain("setSourceGroupFilter('ALL'); setLangFilter('ALL');");});});
