import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Only the sources: the build leaves compiled copies of the tests in dist.
    include: ['src/**/*.test.ts'],
    globals: false,
    testTimeout: 20000,
    hookTimeout: 20000,
    fileParallelism: false,
  },
});
