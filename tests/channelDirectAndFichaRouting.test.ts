import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Channel direct playback and Movies/Series Ficha Routing', () => {
  it('removes PlaybackPicker dialog and channel modal interception completely', () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, 'src/components/PlaybackPicker.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'src/components/PlaybackPicker.css'))).toBe(false);

    const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
    expect(appSrc).not.toContain('usePlaybackPicker');
    expect(appSrc).not.toContain('{picker}');
  });

  it('routes HomeHeroSpotlight primary Reproducir button directly to the details ficha for movies and series', () => {
    const root = process.cwd();
    const heroSrc = fs.readFileSync(path.join(root, 'src/components/home/HomeHeroSpotlight.tsx'), 'utf8');
    // Ensure handlePrimaryAction doesn't call onPlayMovie directly
    expect(heroSrc).not.toContain('onPlayMovie(activeSlide.item)');
    expect(heroSrc).toContain('onOpenMovieDetails(activeSlide.item)');
    expect(heroSrc).toContain('onOpenSeries(activeSlide.item)');
  });

  it('routes EntryHomeScreen and CineHeroSpotlight Reproducir buttons to the details ficha', () => {
    const root = process.cwd();
    const entryHomeSrc = fs.readFileSync(path.join(root, 'src/components/EntryHomeScreen.tsx'), 'utf8');
    expect(entryHomeSrc).toContain('onPlayMovie={(m) => onOpenMovieDetails(m)}');
    expect(entryHomeSrc).toContain("onPlay={kind==='movies'?onOpenMovieDetails:onOpenSeriesPage}");

    const cineHeroSrc = fs.readFileSync(path.join(root, 'src/components/catalog/CineHeroSpotlight.tsx'), 'utf8');
    expect(cineHeroSrc).toContain('openDetails(event)');
  });

  it('opens details from discovery and resumes the exact episode from the history modal', () => {
    const root = process.cwd();
    const worldsSrc = fs.readFileSync(path.join(root, 'src/components/AppWorldsContent.tsx'), 'utf8');
    expect(worldsSrc).toContain('openFichaForHistoryItem(item)');
    expect(worldsSrc).toContain('openMovieFicha(movie)');

    const bridgeSrc = fs.readFileSync(path.join(root, 'src/components/AppWorkspaceModalsBridge.tsx'), 'utf8');
    expect(bridgeSrc).toContain('onReplayHistoryItem={playback.handleReplayHistoryItem}');
    const replay = fs.readFileSync(path.join(root, 'src/hooks/playback/useVodAndCatalaPlayback.ts'), 'utf8');
    expect(replay).toContain('sanitizeSavedResumeSec(item.resumeTimeSec, item.durationSec)');
    expect(replay).toContain('item.tmdbId && item.season && item.episode');
  });

  it('provides openFicha helpers for movies, series and history items with language verification', () => {
    const root = process.cwd();
    const openFichaSrc = fs.readFileSync(path.join(root, 'src/utils/openFicha.ts'), 'utf8');
    expect(openFichaSrc).toContain('export function openMovieFicha');
    expect(openFichaSrc).toContain('export function openSeriesFicha');
    expect(openFichaSrc).toContain('export function openFichaForHistoryItem');
    expect(openFichaSrc).toContain('store.setRequestedMovieModal');
    expect(openFichaSrc).toContain('store.setRequestedSeriesModal');
  });
});
