/// <reference types="vitest/config" />
import { defineConfig } from 'vitest/config';
import { baseTestConfig } from '@mtg/config/vitest.base.js';

export default defineConfig({
  test: {
    ...baseTestConfig,
    environment: 'jsdom',
    // Card.test.tsx reads theme.css as text; by default vitest blanks CSS imports.
    css: { include: [/theme\.css/] },
    setupFiles: ['./src/test/setup.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    coverage: {
      ...baseTestConfig.coverage,
      thresholds: { statements: 100, branches: 75, functions: 100, lines: 100 },
    },
  },
});
