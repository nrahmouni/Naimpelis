import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatOriginalScoreStatus, RIFFAN_ORIGINAL_GAMES } from './originalsMeta';

describe('formatOriginalScoreStatus & RIFFAN_ORIGINAL_GAMES', () => {
  it('replaces flat zero score with an inviting first-play challenge', () => {
    const res = formatOriginalScoreStatus(0, 'Primer reto · 500 pts');
    assert.equal(res.hasRecord, false);
    assert.equal(res.label, 'Primer reto · 500 pts');
  });

  it('handles negative or non-finite scores safely as first-play challenges', () => {
    assert.equal(formatOriginalScoreStatus(-10, 'Primer reto · Nivel 1').hasRecord, false);
    assert.equal(formatOriginalScoreStatus(Number.NaN, 'Primer reto · 6 hoyos').label, 'Primer reto · 6 hoyos');
  });

  it('formats positive personal records cleanly', () => {
    const res = formatOriginalScoreStatus(1250, 'Primer reto · 500 pts');
    assert.equal(res.hasRecord, true);
    assert.match(res.label, /^Récord · /);
    assert.ok(res.label.includes('1250') || res.label.includes('1.250'));
  });

  it('defines 5 Riffan Originals with non-empty editorial metadata and challenges', () => {
    assert.equal(RIFFAN_ORIGINAL_GAMES.length, 5);
    for (const game of RIFFAN_ORIGINAL_GAMES) {
      assert.ok(game.title.length > 0);
      assert.ok(game.categoryLabel.length > 0);
      assert.ok(game.firstChallenge.startsWith('Primer reto'));
    }
  });
});
