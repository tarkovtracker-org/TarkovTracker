import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { APP_ORIGIN, assertLocalSupabase } from './targets.mjs';
assertLocalSupabase();
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.signed-in.mjs',
  workers: 1,
  grep: /publishes and removes a profile appearance for an anonymous visitor/,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL: APP_ORIGIN,
    browserName: 'chromium',
    locale: 'en-US',
    serviceWorkers: 'block',
    trace: 'off',
    screenshot: 'off',
  },
  webServer: {
    command: 'pnpm exec nuxt dev --host 127.0.0.1 --port 3104 --dotenv /dev/null',
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    url: APP_ORIGIN,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: 'pipe',
    // The default Pages preset asserts deployable HTML, which a dev server does not emit.
    env: {
      NITRO_PRESET: 'node-server',
      SIGNED_IN_SERVICE_ROLE_KEY: '',
      NUXT_SUPABASE_SERVICE_KEY: process.env.SIGNED_IN_SERVICE_ROLE_KEY ?? '',
    },
  },
});
