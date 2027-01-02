import { defineConfig, configDefaults } from 'vitest/config';

export default defineConfig({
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