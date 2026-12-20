import { defineConfig } from '@playwright/test';
export default defineConfig({
  testMatch: 'health.spec.mjs',
  workers: 1,
  retries: 1,
  reporter: 'line',
  timeout: 45_000,
  use: { baseURL: 'https://tarkovtracker.org', navigationTimeout: 25_000 },
});
