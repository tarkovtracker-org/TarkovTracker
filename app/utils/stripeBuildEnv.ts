const STRIPE_BUILD_ENV_KEYS = [
  'STRIPE_SECRET_KEY',
  'STRIPE_PORTAL_CONFIGURATION_ID',
  'STRIPE_PRICE_SCAV_MONTHLY',
  'STRIPE_PRICE_SCAV_6MONTH',
  'STRIPE_PRICE_SCAV_YEARLY',
  'STRIPE_PRICE_TIMMY_MONTHLY',
  'STRIPE_PRICE_TIMMY_6MONTH',
  'STRIPE_PRICE_TIMMY_YEARLY',
  'STRIPE_PRICE_CHAD_MONTHLY',
  'STRIPE_PRICE_CHAD_6MONTH',
  'STRIPE_PRICE_CHAD_YEARLY',
] as const;
/** Production deploys only through Cloudflare Pages' Git integration building `main`. */
const isCloudflareProductionBuild = (env: NodeJS.ProcessEnv): boolean =>
  env.CF_PAGES === '1' && env.CF_PAGES_BRANCH === 'main';
/**
 * Fails the production Pages build when billing config is incomplete. Local, CI and preview
 * builds never deploy to production, so they build without Stripe credentials.
 */
export const assertStripeBuildEnv = (env: NodeJS.ProcessEnv, isBuildCommand: boolean): void => {
  if (!isBuildCommand || !isCloudflareProductionBuild(env)) return;
  const missingKeys = STRIPE_BUILD_ENV_KEYS.filter((key) => !env[key]?.trim());
  if (missingKeys.length > 0) {
    throw new Error(`[Config] Missing required Stripe env vars: ${missingKeys.join(', ')}`);
  }
};
