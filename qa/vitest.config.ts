import path from 'path';
import { defineConfig } from 'vitest/config';

const rootSrc = path.resolve(__dirname, '../src');

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: [
        `${rootSrc}/shared/reactLabMerge.ts`,
        `${rootSrc}/features/react-lab/engine/astAuditor.ts`,
        `${rootSrc}/features/react-lab/engine/labReducer.ts`,
        `${rootSrc}/features/react-lab/utils/sanitize.ts`,
        `${rootSrc}/features/react-lab/utils/sm2.ts`,
        `${rootSrc}/features/react-lab/utils/syntaxLite.ts`,
        `${rootSrc}/features/react-lab/utils/zipExporter.ts`,
        `${rootSrc}/features/react-lab/data/validateContent.ts`,
      ],
      thresholds: {
        lines: 95,
        functions: 95,
        statements: 95,
        branches: 85,
      },
    },
  },
});
