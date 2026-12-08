import { describe, expect, it } from 'vitest';
import { assertStripeBuildEnv } from '@/utils/stripeBuildEnv';
const production = { CF_PAGES: '1', CF_PAGES_BRANCH: 'main' };
const stripeEnv = {
  STRIPE_SECRET_KEY: 'sk_live_x',
  STRIPE_PORTAL_CONFIGURATION_ID: 'bpc_x',
  STRIPE_PRICE_SCAV_MONTHLY: 'price_1',
  STRIPE_PRICE_SCAV_6MONTH: 'price_2',
  STRIPE_PRICE_SCAV_YEARLY: 'price_3',
  STRIPE_PRICE_TIMMY_MONTHLY: 'price_4',
  STRIPE_PRICE_TIMMY_6MONTH: 'price_5',
  STRIPE_PRICE_TIMMY_YEARLY: 'price_6',
  STRIPE_PRICE_CHAD_MONTHLY: 'price_7',
  STRIPE_PRICE_CHAD_6MONTH: 'price_8',
  STRIPE_PRICE_CHAD_YEARLY: 'price_9',
};
describe('assertStripeBuildEnv', () => {
  it('rejects a Cloudflare production build without Stripe config', () => {
    expect(() => assertStripeBuildEnv(production, true)).toThrow(
      'Missing required Stripe env vars: STRIPE_SECRET_KEY, STRIPE_PORTAL_CONFIGURATION_ID'
    );
  });
  it.each(Object.keys(stripeEnv))(
    'names the missing key %s in a Cloudflare production build',
    (key) => {
      const env = { ...production, ...stripeEnv, [key]: '  ' };
      expect(() => assertStripeBuildEnv(env, true)).toThrow(
        new Error(`[Config] Missing required Stripe env vars: ${key}`)
      );
    }
  );
  it('accepts a Cloudflare production build with complete Stripe config', () => {
    expect(() => assertStripeBuildEnv({ ...production, ...stripeEnv }, true)).not.toThrow();
  });
  it('still checks production when CI is set', () => {
    expect(() => assertStripeBuildEnv({ ...production, CI: 'true' }, true)).toThrow();
  });
  it.each([
    ['local', { NODE_ENV: 'production' }],
    ['GitHub Actions', { NODE_ENV: 'production', CI: 'true' }],
    ['Cloudflare preview', { CF_PAGES: '1', CF_PAGES_BRANCH: 'feature' }],
  ])('skips %s builds', (_label, env) => {
    expect(() => assertStripeBuildEnv(env, true)).not.toThrow();
  });
  it('skips commands that do not build, such as postinstall prepare', () => {
    expect(() => assertStripeBuildEnv(production, false)).not.toThrow();
  });
});
