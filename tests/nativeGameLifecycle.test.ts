import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const source = readFileSync(new URL('../public/tv/tv-games.js', import.meta.url), 'utf8');
const launcher = source.slice(source.indexOf('function launchLoadedTvGame('), source.indexOf('function showTvGameLoadError('));
describe('native game lifecycle', () => {
  it('starts the requested engine, never silently falls back to another game', () => {
    const calls: string[] = [];
    const launch = runInNewContext(launcher + '\nlaunchLoadedTvGame;', { window: { startHeadSoccerGame: () => calls.push('soccer'), startTetrisGame: () => calls.push('tetris') } });
    launch('tetris', {});
    launch('headsoccer', {});
    expect(() => launch('pacman', {})).toThrow('Game engine unavailable: pacman');
    expect(calls).toEqual(['tetris', 'soccer']);
  });
  it('exposes recovery buttons to remote overlay navigation', () => {
    expect(source).toContain('.tv-game-load-error, .tv-dual-qr-overlay');
    expect(source).toContain('retry.focus()');
    expect(source).toContain('retry.onclick = function(){ openTvGame(gameId); }');
  });
});
