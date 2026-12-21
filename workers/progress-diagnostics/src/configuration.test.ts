// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { unstable_readConfig } from 'wrangler';
describe('Pages collector isolation', () => {
  it('resolves the service only in production and preserves existing production resources', () => {
    const config = fileURLToPath(new URL('../../../wrangler.toml', import.meta.url));
    const read = (env?: string) => unstable_readConfig({ config, env }, { hideWarnings: true });
    const root = read();
    const production = read('production');
    const preview = read('preview');
    expect(production.services).toEqual([
      { binding: 'PROGRESS_DIAGNOSTICS', service: 'tarkovtracker-progress-diagnostics' },
      { binding: 'PAGES_ABUSE', service: 'tarkovtracker-pages-abuse' },
    ]);
    expect(production.durable_objects).toEqual(root.durable_objects);
    expect(production.kv_namespaces).toEqual(root.kv_namespaces);
    expect(root.vars).toEqual({});
    expect(production.vars).toMatchObject({
      NODE_ENV: 'production',
      APP_URL: 'https://tarkovtracker.org',
      NUXT_PUBLIC_PROGRESS_DIAGNOSTIC_SINK_URL: '/api/logs/progress',
      NUXT_TARKOV_DEV_ACCOUNT_NAMES_RATE_LIMIT_PER_MINUTE: '120',
    });
    expect(preview.vars.NUXT_TARKOV_DEV_ACCOUNT_NAMES_RATE_LIMIT_PER_MINUTE).toBeUndefined();
    expect(production.durable_objects.bindings[0]?.name).toBe('API_GATEWAY_LIMITER');
    expect(production.kv_namespaces[0]?.binding).toBe('TARKOV_DATA');
    expect(production.vars.NUXT_PUBLIC_CLIENT_LOG_SINK_URL).toBe('');
    expect(preview.vars.NUXT_PUBLIC_CLIENT_LOG_SINK_URL).toBe('');
    expect(root.services).toEqual([]);
    expect(preview.services).toEqual([]);
    expect(preview.durable_objects.bindings).toEqual([]);
    expect(preview.kv_namespaces).toEqual([
      expect.objectContaining({
        binding: 'TARKOV_DATA',
        id: expect.stringMatching(/^[0-9a-f]{32}$/i),
      }),
    ]);
    expect(preview.kv_namespaces[0]?.id).not.toBe(production.kv_namespaces[0]?.id);
    expect(preview.vars.NUXT_PUBLIC_PROGRESS_DIAGNOSTIC_SINK_URL).toBe('');
  });
});
