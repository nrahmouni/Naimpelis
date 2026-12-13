import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCleanSynopsis } from './editorialText.ts';

test('returns fallback when synopsis is empty or whitespace', () => {
  assert.equal(formatCleanSynopsis('', 'Sinopsis disponible en ficha.'), 'Sinopsis disponible en ficha.');
  assert.equal(formatCleanSynopsis('   \n  ', 'Fallback'), 'Fallback');
  assert.equal(formatCleanSynopsis(null, 'Fallback'), 'Fallback');
});

test('keeps short synopses intact and strips HTML noise', () => {
  assert.equal(
    formatCleanSynopsis('  <b>Una historia</b>   sobre el tiempo.  ', 'Fallback', 155),
    'Una historia sobre el tiempo.',
  );
});

test('trims long synopses at the last complete sentence within maxChars without ellipsis', () => {
  const input =
    'Un piloto retirado regresa a la cabina para liderar una misión imposible sobre territorio hostil. Mientras tanto, viejas rivalidades resurgen y ponen en peligro a toda la escuadra antes del amanecer.';
  const result = formatCleanSynopsis(input, 'Fallback', 155);
  assert.equal(
    result,
    'Un piloto retirado regresa a la cabina para liderar una misión imposible sobre territorio hostil.',
  );
  assert.ok(!result.endsWith('...'));
});

test('handles single very long sentence cleanly without dangling prepositions or ellipsis', () => {
  const input =
    'En una ciudad sumergida bajo la niebla permanente donde nadie recuerda el color del cielo un joven cartógrafo descubre un mapa antiguo que conduce a una biblioteca oculta bajo las montañas del norte';
  const result = formatCleanSynopsis(input, 'Fallback', 110);
  assert.ok(result.length <= 112);
  assert.ok(result.endsWith('.'));
  assert.ok(!result.endsWith('...'));
  assert.ok(!/\b(de|del|en|con|y|que|un|una)\.$/.test(result));
});

test('breaks long Spanish synopsis cleanly at comma clause without leaving trailing articles', () => {
  const input =
    'El meteórico ascenso de Matt Hagen, desde chico de la calle en Gotham hasta promesa de Hollywood, se ve trágicamente truncado cuando las acciones de un mafioso destruyen su rostro.';
  const result = formatCleanSynopsis(input, 'Fallback', 120);
  assert.equal(
    result,
    'El meteórico ascenso de Matt Hagen, desde chico de la calle en Gotham hasta promesa de Hollywood.',
  );
});
