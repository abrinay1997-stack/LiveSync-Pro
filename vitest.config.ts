import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './tests/setup.ts',
    css: false,
    // El backend (worker/) tiene su propia suite con D1 local.
    exclude: ['**/node_modules/**', '**/dist/**', 'worker/**', 'docs/**', '.claude/**', 'satellites/**'],
  },
});