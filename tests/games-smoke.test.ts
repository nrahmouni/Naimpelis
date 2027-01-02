// @vitest-environment jsdom
/**
 * Test de humo de la Oleada 8 · Juegos & experiencias (mejoras 71-80).
 *
 * Verifica que los módulos de los stages principales de juegos (cargados vía
 * React.lazy + lazyWithRetry) se importan sin romper el entorno y exportan su
 * componente, y que los módulos transversales nuevos (saveProgress, leaderboard,
 * mute global, visibilidad e input mapping) funcionan de forma segura en jsdom.
 */
import { describe, test, expect, beforeEach } from 'vitest';

describe('games smoke · stages lazy exportan su componente', () => {
  test('PenaltyShootoutStage carga y exporta componente', async () => {
    const mod = await import('../src/components/games/PenaltyShootoutStage');
    expect(mod.PenaltyShootoutStage || mod.default).toBeDefined();
  });

  test('SoccerPongStage carga y exporta componente', async () => {
    const mod = await import('../src/components/games/SoccerPongStage');
    expect(mod.SoccerPongStage || mod.default).toBeDefined();
  });

  test('PingPongStage carga y exporta componente', async () => {
    const mod = await import('../src/components/games/PingPongStage');
    expect(mod.PingPongStage || mod.default).toBeDefined();
  });

  test('ArcadeRetroStage carga y exporta componente', async () => {
    const mod = await import('../src/components/games/arcade/ArcadeRetroStage');
    expect(mod.ArcadeRetroStage || mod.default).toBeDefined();
  });

  test('Racing3DStage carga y exporta componente', async () => {
    const mod = await import('../src/components/games/racing/Racing3DStage');
    expect(mod.Racing3DStage || mod.default).toBeDefined();
  });

  test('SmashSphereStage carga y exporta componente', async () => {
    const mod = await import('../src/components/games/three/SmashSphereStage');
    expect(mod.SmashSphereStage || mod.default).toBeDefined();
  });
});

describe('games smoke · módulos transversales Oleada 8', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test('saveProgress: guarda, carga y limpia con schema versionado', async () => {
    const { saveGameProgress, loadGameProgress, clearGameProgress } = await import(
      '../src/games/saveProgress'
    );
    expect(saveGameProgress('smoke-game', { best: 7 })).toBe(true);
    const loaded = loadGameProgress<{ best: number }>('smoke-game');
    expect(loaded?.data.best).toBe(7);
    clearGameProgress('smoke-game');
    expect(loadGameProgress('smoke-game')).toBeNull();
  });

  test('saveProgress: payload corrupto devuelve null sin romper', async () => {
    const { loadGameProgress } = await import('../src/games/saveProgress');
    window.localStorage.setItem('riffan-game-save-v1:broken', '{oops');
    expect(loadGameProgress('broken')).toBeNull();
  });

  test('leaderboard: submit, top-10, orden descendente y reset', async () => {
    const {
      getLeaderboard,
      submitScore,
      resetLeaderboard,
      LEADERBOARD_MAX_ENTRIES,
    } = await import('../src/games/leaderboard');
    for (let i = 1; i <= 12; i += 1) {
      submitScore('smoke-board', i, 'Jugador');
    }
    const board = getLeaderboard('smoke-board');
    expect(board.length).toBe(LEADERBOARD_MAX_ENTRIES);
    expect(board[0].score).toBe(12);
    expect(board.map((e) => e.score)).toEqual([...board.map((e) => e.score)].sort((a, b) => b - a));
    // Puntuación que no entra en el top-10 se descarta.
    expect(submitScore('smoke-board', 1)).toBe(false);
    resetLeaderboard('smoke-board');
    expect(getLeaderboard('smoke-board')).toEqual([]);
  });

  test('leaderboard: input no numérico no rompe', async () => {
    const { getLeaderboard } = await import('../src/games/leaderboard');
    window.localStorage.setItem('riffan-leaderboard-v1:junk', 'not-json');
    expect(getLeaderboard('junk')).toEqual([]);
  });

  test('inputMapping: resuelve acciones por event.code y event.key', async () => {
    const { resolveGameInputAction } = await import('../src/games/inputMapping');
    expect(resolveGameInputAction({ code: 'ArrowLeft', key: 'ArrowLeft' } as KeyboardEvent)).toBe('left');
    expect(resolveGameInputAction({ code: 'KeyW', key: 'w' } as KeyboardEvent)).toBe('up');
    expect(resolveGameInputAction({ code: 'Space', key: ' ' } as KeyboardEvent)).toBe('action');
    expect(resolveGameInputAction({ code: 'KeyF', key: 'f' } as KeyboardEvent)).toBeNull();
  });

  test('useGamePageVisibility: documentHiddenRef refleja document.hidden', async () => {
    const { documentHiddenRef } = await import('../src/games/useGamePageVisibility');
    expect(typeof documentHiddenRef.current).toBe('boolean');
  });

  test('useGameAudioMute: toggle persiste en localStorage', async () => {
    const { toggleGameMute, isGameMuted, setGameMuted } = await import(
      '../src/audio/useGameAudioMute'
    );
    setGameMuted(false);
    expect(isGameMuted()).toBe(false);
    expect(toggleGameMute()).toBe(true);
    expect(window.localStorage.getItem('riffan-game-mute')).toBe('1');
    expect(isGameMuted()).toBe(true);
    setGameMuted(false);
    expect(window.localStorage.getItem('riffan-game-mute')).toBe('0');
  });
});