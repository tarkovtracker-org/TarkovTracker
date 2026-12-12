import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classifyPwaRequest,
  isCacheableResponse,
  PWA_EXCLUDED_PATH_PREFIXES,
  sanitizePwaCacheVersion,
} from '@/utils/pwaCachingPolicy';
const ORIGIN = 'https://tarkovtracker.org';
describe('pwaCachingPolicy', () => {
  it.each([
    'https://tarkovtracker.org/api/tarkov/bootstrap',
    'https://tarkovtracker.org/api/tarkov/tasks-import',
    'https://tarkovtracker.org/auth/callback',
    'https://tarkovtracker.org/oauth/consent',
    'https://tarkovtracker.org/overlay/kappa/123/pvp',
    'https://tarkovtracker.org/profile/123/pvp',
    'https://tarkovtracker.org/@player/pvp',
    'https://tarkovtracker.org/_internal/map-quest-availability',
    'https://tarkovtracker.org/stash-scan/1x1-abc.bin',
    'https://tarkovtracker.org/raid-server/db-ip-2026-12.v1.bin',
    'https://tarkovtracker.org/sw.js',
  ])('bypasses dynamic, auth, shard, and worker path %s', (url) => {
    expect(classifyPwaRequest({ method: 'GET', url, origin: ORIGIN, mode: 'cors' })).toBe('bypass');
    expect(classifyPwaRequest({ method: 'GET', url, origin: ORIGIN, mode: 'navigate' })).toBe(
      'bypass'
    );
  });
  it('bypasses non-GET requests, cross-origin requests, and _tt_retry navigations', () => {
    expect(
      classifyPwaRequest({ method: 'POST', url: `${ORIGIN}/tasks`, origin: ORIGIN, mode: 'cors' })
    ).toBe('bypass');
    expect(
      classifyPwaRequest({
        method: 'GET',
        url: 'https://knptqelvsodccnoehmbj.supabase.co/rest/v1/progress',
        origin: ORIGIN,
        mode: 'cors',
      })
    ).toBe('bypass');
    expect(
      classifyPwaRequest({
        method: 'GET',
        url: `${ORIGIN}/tasks?_tt_retry=123456`,
        origin: ORIGIN,
        mode: 'navigate',
      })
    ).toBe('bypass');
  });
  it('uses cache-first for Nuxt hashed assets and stale-while-revalidate for icons and media', () => {
    expect(
      classifyPwaRequest({ method: 'GET', url: `${ORIGIN}/_nuxt/entry.abc123.js`, origin: ORIGIN })
    ).toBe('cache-first');
    expect(
      classifyPwaRequest({ method: 'GET', url: `${ORIGIN}/icons/icon-192.png`, origin: ORIGIN })
    ).toBe('stale-while-revalidate');
    expect(
      classifyPwaRequest({
        method: 'GET',
        url: `${ORIGIN}/img/storyline/tour.webp`,
        origin: ORIGIN,
      })
    ).toBe('stale-while-revalidate');
    expect(
      classifyPwaRequest({
        method: 'GET',
        url: `${ORIGIN}/manifest.webmanifest`,
        origin: ORIGIN,
      })
    ).toBe('stale-while-revalidate');
  });
  it('uses network-first for same-origin non-excluded navigations', () => {
    expect(
      classifyPwaRequest({
        method: 'GET',
        url: `${ORIGIN}/tasks`,
        origin: ORIGIN,
        mode: 'navigate',
      })
    ).toBe('network-first');
    expect(
      classifyPwaRequest({
        method: 'GET',
        url: `${ORIGIN}/needed-items`,
        origin: ORIGIN,
        mode: 'navigate',
      })
    ).toBe('network-first');
  });
  it('rejects non-200, non-basic, and no-store responses from SW caching', () => {
    expect(isCacheableResponse({ ok: true, status: 200, type: 'basic', cacheControl: null })).toBe(
      true
    );
    expect(
      isCacheableResponse({ ok: true, status: 200, type: 'basic', cacheControl: 'no-store' })
    ).toBe(false);
    expect(isCacheableResponse({ ok: true, status: 200, type: 'opaque', cacheControl: null })).toBe(
      false
    );
    expect(isCacheableResponse({ ok: false, status: 404, type: 'basic', cacheControl: null })).toBe(
      false
    );
  });
  it('keeps public/sw.js excluded prefixes and placeholders synchronized with the policy', () => {
    const swSource = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
    expect(swSource).toContain("const CACHE_VERSION = '__TT_SW_CACHE_VERSION__';");
    expect(swSource).toContain('const PRECACHE_ASSETS = /*__TT_SW_PRECACHE_ASSETS__*/ [];');
    const excludedMatch = swSource.match(/const EXCLUDED_PREFIXES = (\[[\s\S]*?\]);/);
    const listLiteral = excludedMatch?.[1] ?? '';
    const swExcludedPrefixes = Array.from(listLiteral.matchAll(/'([^']+)'/g), (m) => m[1]);
    expect(swExcludedPrefixes).toEqual([...PWA_EXCLUDED_PATH_PREFIXES]);
  });
  it('sanitizes PWA cache versions consistently with sw.js stamping', () => {
    expect(sanitizePwaCacheVersion(' 1.92.0+sha! ')).toBe('1.92.0sha');
    expect(sanitizePwaCacheVersion('abc_123-rc.1')).toBe('abc_123-rc.1');
  });
});
