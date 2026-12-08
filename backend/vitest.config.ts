import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    // Integration tests share one MongoDB instance and clear collections between
    // tests, so files must not run in parallel.
    fileParallelism: false,
    pool: 'forks',
  },
});
