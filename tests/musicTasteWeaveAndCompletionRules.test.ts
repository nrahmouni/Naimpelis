// Tests del lote "100 cosas top" — Riffan Music:
//  · #49 Trenzado exploración/explotación ~70/30 (weaveExploitExplore + rankTracksByTaste)
//  · #48 Decaimiento temporal de gustos (computeUserTasteSummary)
//  · #42 Regla del 75% para completados (shouldCountTrackCompletion)
//  · #43 Los artistas ignorados caen siempre a la cola
import { describe, expect, it } from 'vitest';
import {
  computeUserTasteSummary,
  rankTracksByTaste,
  shouldCountTrackCompletion,
  weaveExploitExplore,
  type TasteScoreInput,
} from '../src/services/musicTasteEngine.ts';
import type { MusicTrack } from '../src/types/music';

const mkTrack = (id: string, artist: string, title = `Song ${id}`): MusicTrack => ({
  id,
  title,
  artist: { id: `a-${artist}`, name: artist },
  album: { id: `al-${id}`, title: 'Album', cover: '', coverXl: '' },
  durationSec: 200,
});

const baseInput = (overrides: Partial<TasteScoreInput> = {}): TasteScoreInput => ({
  likedTracks: [],
  recentTracks: [],
  userPlaylists: [],
  tasteProfile: { favoriteArtists: [], favoriteGenres: [], importedSources: [] },
  listeningStats: {
    totalPlays: 0,
    totalListenSec: 0,
    trackPlayCounts: {},
    artistPlayCounts: {},
  },
  ...overrides,
});

describe('weaveExploitExplore (#49 balance 70/30)', () => {
  it('returns empty for empty inputs', () => {
    expect(weaveExploitExplore([], [])).toEqual([]);
  });

  it('keeps every item, reaches ~70/30 ratio and does not cluster discovery at the end', () => {
    const exploit = Array.from({ length: 70 }, (_, i) => `e${i}`);
    const explore = Array.from({ length: 30 }, (_, i) => `x${i}`);
    const out = weaveExploitExplore(exploit, explore, 0.7);
    expect(out).toHaveLength(100);
    expect(new Set(out).size).toBe(100);
    const exploreCount = out.filter((t) => t.startsWith('x')).length;
    expect(exploreCount).toBeGreaterThanOrEqual(25);
    expect(exploreCount).toBeLessThanOrEqual(35);
    const firstExploreIdx = out.findIndex((t) => t.startsWith('x'));
    expect(firstExploreIdx).toBeGreaterThanOrEqual(0);
    expect(firstExploreIdx).toBeLessThan(8);
  });

  it('degrades gracefully when one group is empty', () => {
    expect(weaveExploitExplore(['a', 'b'], [])).toEqual(['a', 'b']);
    expect(weaveExploitExplore([], ['x', 'y'])).toEqual(['x', 'y']);
  });

  it('tops up from the other group when one runs short', () => {
    const out = weaveExploitExplore(['a', 'b', 'c'], ['x'], 0.7);
    expect(out).toHaveLength(4);
    expect(out.filter((t) => t.startsWith('x'))).toHaveLength(1);
  });
});

describe('shouldCountTrackCompletion (#42 regla del 75%)', () => {
  it('counts >=75% listened as completion', () => {
    expect(shouldCountTrackCompletion(180, 200)).toBe(true);
    expect(shouldCountTrackCompletion(150, 200)).toBe(true);
    expect(shouldCountTrackCompletion(200, 200)).toBe(true);
  });

  it('rejects early stops below 75%', () => {
    expect(shouldCountTrackCompletion(100, 200)).toBe(false);
    expect(shouldCountTrackCompletion(0, 200)).toBe(false);
  });

  it('trusts real end-of-track events when duration is unknown', () => {
    expect(shouldCountTrackCompletion(120, 0)).toBe(true);
    expect(shouldCountTrackCompletion(undefined, undefined)).toBe(true);
    expect(shouldCountTrackCompletion(null, null)).toBe(true);
  });

  it('tolerates progress-loop rounding within 3s of the end', () => {
    expect(shouldCountTrackCompletion(198, 200)).toBe(true);
    expect(shouldCountTrackCompletion(2, 3)).toBe(true);
  });
});

describe('computeUserTasteSummary decaimiento temporal (#48)', () => {
  it('weights recent plays far above ancient ones', () => {
    const now = Date.now();
    const mk = (lastPlayedAt: number) =>
      baseInput({
        listeningStats: {
          totalPlays: 5,
          totalListenSec: 0,
          trackPlayCounts: {
            t1: { count: 5, title: 'A', artist: 'ArtistaReciente', cover: '', lastPlayedAt },
          },
          artistPlayCounts: {},
        },
      });
    const recent = computeUserTasteSummary(mk(now));
    const ancient = computeUserTasteSummary(mk(now - 120 * 86_400_000));
    const wRecent = recent.topArtists.find((a) => a.name === 'ArtistaReciente')?.weight || 0;
    const wAncient = ancient.topArtists.find((a) => a.name === 'ArtistaReciente')?.weight || 0;
    expect(wRecent).toBeGreaterThan(0);
    expect(wRecent).toBeGreaterThan(wAncient);
    expect(wAncient).toBeLessThan(wRecent / 2);
  });

  it('keeps a reduced baseline for all-time artist counts', () => {
    const summary = computeUserTasteSummary(
      baseInput({
        listeningStats: {
          totalPlays: 40,
          totalListenSec: 0,
          trackPlayCounts: {},
          artistPlayCounts: { Viejo: { count: 40, name: 'Viejo' } },
        },
      })
    );
    const weight = summary.topArtists.find((a) => a.name === 'Viejo')?.weight || 0;
    // min(5, 40*0.5) = 5: el hábito antiguo ya no puede dominar (antes llegaba a 12)
    expect(weight).toBeLessThanOrEqual(5);
  });
});

describe('rankTracksByTaste: weave 70/30 + cola de ignorados (#49/#43)', () => {
  it('interleaves discovery, keeps taste-aligned on top and skipped artists at the tail', () => {
    const known = Array.from({ length: 9 }, (_, i) => mkTrack(`k${i}`, 'Conocido'));
    const unknown = Array.from({ length: 6 }, (_, i) => mkTrack(`u${i}`, 'Desconocido'));
    const skipped = mkTrack('s0', 'Saltado');
    const input = baseInput({
      tasteProfile: { favoriteArtists: ['Conocido'], favoriteGenres: [], importedSources: [] },
      listeningStats: {
        totalPlays: 0,
        totalListenSec: 0,
        trackPlayCounts: {},
        artistPlayCounts: {},
        trackSignals: { s0: { skips: 2, completions: 0, artist: 'Saltado' } },
      },
    });
    const out = rankTracksByTaste([...known, ...unknown, skipped], input);
    expect(out).toHaveLength(16);
    expect(out[out.length - 1].artist.name).toBe('Saltado');
    const unknownIdxs = out
      .map((t, i) => (t.artist.name === 'Desconocido' ? i : -1))
      .filter((i) => i >= 0);
    expect(unknownIdxs.length).toBeGreaterThanOrEqual(2);
    // El descubrimiento no se agrupa al final: al menos uno en las 6 primeras ranuras
    expect(unknownIdxs.some((i) => i < 6)).toBe(true);
  });

  it('is a no-op reordering for users without any personal signal', () => {
    const tracks = Array.from({ length: 8 }, (_, i) => mkTrack(`n${i}`, `Artista${i}`));
    const out = rankTracksByTaste(tracks, baseInput());
    expect(out.map((t) => t.id)).toEqual(tracks.map((t) => t.id));
  });
});