// @vitest-environment node
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { createApp, eventHandler, toWebHandler } from 'h3';
import { afterEach, expect, it, vi } from 'vitest';
import { shouldBypassCache } from '@/server/utils/cacheBypass';
const config = vi.hoisted(() => ({ publicCacheBypassEnabled: false as boolean | string }));
mockNuxtImport('useRuntimeConfig', () => () => config);
afterEach(() => {
  vi.unstubAllEnvs();
});
it.each([
  [false, 'false', { 'x-bypass-cache': 'true' }, '?nocache=1', false],
  [true, 'false', { 'x-bypass-cache': 'YES' }, '', true],
  ['true', 'false', { 'x-cache-bypass': '1' }, '', true],
  [true, 'false', { 'x-bypass-cache': '0', 'x-cache-bypass': '1' }, '', false],
  [true, 'false', {}, '?nocache=on', true],
  [false, 'true', {}, '?cacheBust=y', true],
  [true, 'false', {}, '?nocache=0&nocache=1', false],
  [true, 'false', {}, '', false],
] as const)('checks operator bypass flags (%#)', async (enabled, env, headers, query, expected) => {
  config.publicCacheBypassEnabled = enabled;
  vi.stubEnv('NUXT_CACHE_BYPASS_ENABLED', env);
  const app = createApp().use(eventHandler((event) => ({ bypass: shouldBypassCache(event) })));
  const request = new Request('https://example.org/api/test' + query, { headers });
  const response = await toWebHandler(app)(request);
  expect(await response.json()).toEqual({ bypass: expected });
});
