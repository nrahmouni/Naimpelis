import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveMusicPlaylist, resolveMusicAssetPath, resolveMusicMood} from './research.ts';

test('resolveMusicPlaylist devuelve fuentes válidas por mood sin romper el contrato corto', () => {
  for (const mood of ['dark_thriller', 'emotional_drama', 'epic_tension'] as const) {
    const list = resolveMusicPlaylist(mood);
    assert.ok(Array.isArray(list) && list.length > 0, `${mood} playlist vacía`);
    for (const src of list) {
      assert.ok(src.endsWith(`${mood}.mp3`) || src.endsWith(`${mood}-long.mp3`), `origen inválido para ${mood}: ${src}`);
    }
    // El contrato del asset corto se preserva por separado
    assert.ok(resolveMusicAssetPath(mood)?.endsWith(`${mood}.mp3`));
  }
  assert.deepEqual(resolveMusicPlaylist('none'), []);
});

test('resolveMusicMood mantiene el mapeo de géneros por familia', () => {
  assert.equal(resolveMusicMood('auto', ['Terror', 'Crimen']), 'dark_thriller');
  assert.equal(resolveMusicMood('auto', ['Drama', 'Romance']), 'emotional_drama');
  assert.equal(resolveMusicMood('auto', ['Acción', 'Aventura', 'Ciencia ficción']), 'epic_tension');
  assert.equal(resolveMusicMood('dark_thriller', ['Comedia']), 'dark_thriller');
  assert.equal(resolveMusicMood('none', ['Thriller']), 'none');
});
