import { createPostgrestRateLimiter } from '@/server/utils/postgresRateLimitBackend';
import type { SharedRateLimitNamespace } from '@/server/utils/sharedEdgeStore';

type RuntimeBindings = Record<string, unknown>;
const PRODUCTION_APP_ORIGIN = 'https://tarkovtracker.org';
const PRODUCTION_DB_HOST = 'knptqelvsodccnoehmbj.supabase.co';
const STAGING_APP = /^https:\/\/preview-pr-[1-9]\d*\.tarkovtrackernuxt\.pages\.dev$/;
const PROJECT_ORIGIN = /^https:\/\/[a-z0-9]{20}\.supabase\.co$/;
const HMAC_KEY = /^[a-f0-9]{64}$/;
const TOKEN = /^[A-Za-z0-9._-]+$/;
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

function readStagingOrigin(env: RuntimeBindings): URL | null {
  const app = env.PAGES_QUOTA_STAGE_APP_ORIGIN;
  const database = env.PAGES_QUOTA_STAGE_DB_ORIGIN;
  if (!nonEmpty(app) || app !== env.APP_URL || !STAGING_APP.test(app)) return null;
  if (!nonEmpty(database) || database !== env.SUPABASE_URL || !PROJECT_ORIGIN.test(database))
    return null;
  const url = new URL(database);
  return url.hostname === PRODUCTION_DB_HOST ? null : url;
}

function readStagingCredentials(env: RuntimeBindings) {
  const token = env.PAGES_QUOTA_STAGE_ROLE_TOKEN;
  const apiKey = env.PAGES_QUOTA_STAGE_API_KEY;
  const hmacKey = env.PAGES_QUOTA_STAGE_HMAC_HEX;
  if (!nonEmpty(token) || !nonEmpty(apiKey) || !nonEmpty(hmacKey)) return null;
  if (!HMAC_KEY.test(hmacKey) || !TOKEN.test(token) || !TOKEN.test(apiKey)) return null;
  const bytes = Uint8Array.from(hmacKey.match(/../g) ?? [], (part) => Number.parseInt(part, 16));
  return { token, apiKey, bytes };
}

export function resolveStagingPagesRateLimiter(
  env: RuntimeBindings
): SharedRateLimitNamespace | null {
  if (env.APP_URL === PRODUCTION_APP_ORIGIN) return null;
  if (env.PAGES_QUOTA_STAGE_MODE !== 'postgres-preview') return null;
  const origin = readStagingOrigin(env);
  const credentials = readStagingCredentials(env);
  if (!origin || !credentials) throw new Error('Pages quota preview configuration is invalid');
  return createPostgrestRateLimiter({
    rpcUrl: new URL('/rest/v1/rpc/consume_pages_quota', origin),
    hmacKey: credentials.bytes,
    headers: new Headers({
      authorization: `Bearer ${credentials.token}`,
      apikey: credentials.apiKey,
      'content-type': 'application/json',
    }),
  });
}
