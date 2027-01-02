import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      'dist-server/**/*',
      'node_modules/**/*',
      'coverage/**/*',
      'public/vendor/**/*',
      'public/assets/**/*',
      'public/draco/**/*',
      'server/data/**/*',
      '**/*.d.ts',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
  // Mejora 96 (oleada 10): la complejidad se audita con scripts/complexity-check.mjs
  // (`npm run lint:complexity`) porque typescript-eslint 8.x no soporta TS 7.x
  // en este repo. Reglas ESLint core solo para JS plano (configs, scripts).
  {
    files: ['**/*.{js,mjs,cjs}'],
    rules: {
      complexity: ['warn', 25],
      'max-depth': ['warn', 5],
      'max-params': ['warn', 6],
    },
  },
];