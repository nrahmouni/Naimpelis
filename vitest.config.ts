import { defineConfig, configDefaults } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// Stub de got-scraping para tests: la librería ejecuta `new HeaderGenerator()`
// en top-level (lee un .zip de definiciones Bayesianas) y revienta con
// "Unexpected end of JSON input" en el entorno jsdom de Vitest. El server la
// usa solo en runtime (tlsFetch -> stealthHttpClient); en tests siempre se
// mockea tlsFetch/httpClient, así que este stub evita el side-effect sin
// tocar código de producción.
const gotScrapingStub = fileURLToPath(new URL('./tests/stubs/gotScrapingStub.ts', import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      'got-scraping': gotScrapingStub,
    },
  },
  test: {
    exclude: [...configDefaults.exclude, '**/.agents/**', 'tests/e2e/**'],
    // Mejora 97 (oleada 10): coverage v8 con umbrales mínimos realistas.
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html'],
      reportsDirectory: './coverage',
      include: ['src/**/*.ts', 'src/**/*.tsx', 'server/**/*.ts'],
      exclude: [
        '**/*.d.ts',
        '**/*.config.*',
        '**/dist/**',
        'dist/**',
        'src/**/*.test.*',
        'tests/**',
        'server/**/data/**',
        'src/generated/**',
      ],
      // Umbrales conservadores: la meta es no bajar de aquí en refactorizaciones.
      thresholds: {
        lines: 8,
        functions: 8,
        statements: 8,
        branches: 5,
      },
    },
  },
});