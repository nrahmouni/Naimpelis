import { describe, expect, it } from 'vitest';
import { parseGameLibrary, recordGameOpen, toggleGameFavorite } from './gameLibrary';

describe('device-local game library', () => {
  it('handles malformed and untrusted stored values', () => {
    expect(parseGameLibrary('{')).toEqual({ favorites: [], recent: [] });
    expect(parseGameLibrary(JSON.stringify({ favorites: ['pool', 'pool', 3, 'bad id'], recent: 'bad' })))
      .toEqual({ favorites: ['pool'], recent: [] });
  });
  it('toggles favorites without changing recent history', () => {
    const base = { favorites: [], recent: ['chess'] };
    const next = toggleGameFavorite(base, 'pool');
    expect(next).toEqual({ favorites: ['pool'], recent: ['chess'] });
    expect(toggleGameFavorite(next, 'pool')).toEqual(base);
  });
  it('keeps unique recent opens in order and limits their count', () => {
    let library = { favorites: ['pool'], recent: [] as string[] };
    for (let i = 0; i < 10; i++) library = recordGameOpen(library, 'game' + i);
    library = recordGameOpen(library, 'game5');
    expect(library.recent).toHaveLength(8);
    expect(library.recent[0]).toBe('game5');
    expect(new Set(library.recent).size).toBe(8);
    expect(library.favorites).toEqual(['pool']);
  });
});
