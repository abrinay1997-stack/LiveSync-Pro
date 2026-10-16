import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Cada archivo levanta su propio workerd/D1; en serie es más estable.
    fileParallelism: false,
  },
});
