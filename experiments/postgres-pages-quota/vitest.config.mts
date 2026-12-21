import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('../../app', import.meta.url)) } },
  test: {
    environment: 'node',
    include: [
      'experiments/postgres-pages-quota/*.test.ts',
      'app/server/utils/__tests__/sharedEdgeStore.test.ts',
      'app/server/utils/__tests__/stagingPagesRateLimiter.test.ts',
    ],
  },
});
