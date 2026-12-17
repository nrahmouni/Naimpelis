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

 describe('responsive football and source controls',()=>{it('keeps competition controls separate from date controls',()=>{const board=readFileSync(new URL('../src/components/FootballMatchboard.tsx',import.meta.url),'utf8');expect(board.match(/data-testid="football-filter-rail"/g)).toHaveLength(1);
    expect(board).toMatch(/className="rtv-fixture-competitions[^"]*"[\s\S]*?<\/div>\s*\{calendarScope[\s\S]*?className="rtv-fixture-date/);
    expect(css).toMatch(/\.rtv-fixture-competitions\s*\{[^}]*flex-wrap:nowrap;[^}]*overflow-x:auto/);
  });it('provides a reset for empty source filters',()=>{const source=readFileSync(new URL('../src/components/player/VodSignalSwitcher.tsx',import.meta.url),'utf8');expect(source).toContain('filteredServers.length === 0');expect(source).toContain("setSourceGroupFilter('ALL'); setLangFilter('ALL');");});});


describe('Design audit regression guards', () => {
  const component = (path: string) => readFileSync(new URL('../src/components/' + path, import.meta.url), 'utf8');
  it('uses a single explicit details action in the cinema hero', () => {
    const hero = component('catalog/CineHeroSpotlight.tsx');
    expect(hero.match(/onOpenPosterItem\(\{\s*\.\.\.activeHeroSlide/g)?.length).toBe(2); // explicit details + series fallback
    expect(hero).toContain('rtv-cine-feature-copy text-left');
    expect(hero).not.toContain('aspect-[5/4]');
  });
  it('does not infer 4K or a ranking from editorial placement', () => {
    const poster = component('catalog/CinePosterCard.tsx');
    const discovery = component('ExpandedDiscoverySection.tsx');
    expect(poster).not.toContain('CURATED_4K_TMDB_SET');
    expect(discovery).not.toContain('rankIndex={colIndex');
  });
  it('keeps player styling independent of the language of accessible labels', () => {
    expect(component('player/PlayerStageOverlays.tsx')).toContain('data-player-primary-control="true"');
    expect(css).not.toContain('[aria-label="Pausar"]');
    expect(css).toContain('[data-player-primary-control="true"]');
  });
  it('identifies unverified live candidates and resets filters when content changes', () => {
    const source = component('player/LiveSignalSwitcher.tsx');
    expect(source).toContain('setLangFilter(\'ALL\'); setDrawerOpen(false); }, [mediaTitle]');
    expect(source).toContain('summarizeFeedHealth(filteredSignals.map(({ tr }) => tr), healthNow)');
    expect(source).toContain('healthSummary.checked');
    expect(source).toContain('healthSummary.available');
    expect(source).toContain("fetch('/api/tdt/track-health'");
    expect(source).toContain('healthSnapshot?.key === sourceKey');
    expect(source).toContain('controller.abort()');
    expect(source).not.toContain('No todas comprobadas');
    expect(source).toContain('aria-pressed={langFilter === \'ALL\'}');
  });
});
