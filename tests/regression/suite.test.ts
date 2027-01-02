/**
 * Mejora 92 (oleada 10) — Suite de regresión unificada.
 *
 * Verifica que las suites críticas que protegen contra regresiones de
 * funcionalidad core existen y están registradas. Los tests en sí viven en
 * `tests/*.test.ts` (esta carpeta los referencia por ruta).
 *
 * Ejecutar la suite completa: `npm run test:regression`
 * (ejecuta `tests/regression` + los archivos listados abajo vía include).
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

const REGRESSION_SUITES = [
  'tests/games-smoke.test.ts',
  'tests/visualAndRegressionGuards.test.ts',
  'tests/mobileRuntimeRegressions.test.ts',
  'tests/riffanMotionRegression.test.ts',
  'tests/fuzzySearch.test.ts',
  'tests/seoJsonLd.test.ts',
  'tests/gameSwitch.test.ts',
];

describe('regression suite (mejora 92)', () => {
  it('todas las suites de regresión existen', () => {
    for (const rel of REGRESSION_SUITES) {
      expect(existsSync(path.resolve(ROOT, rel)), `falta ${rel}`).toBe(true);
    }
  });

  it('la suite está registrada en package.json como test:regression', () => {
    const pkg = JSON.parse(readFileSync(path.resolve(ROOT, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };
    expect(pkg.scripts?.['test:regression']).toBe('vitest run tests/regression');
  });
});