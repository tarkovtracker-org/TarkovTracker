import type { SharedRateLimitNamespace } from '@/server/utils/sharedEdgeStore';
type RateLimitTransportOptions = {
  rpcUrl: URL;
  headers: Headers;
  hmacKey: Uint8Array<ArrayBuffer>;
  transport?: typeof fetch;
};
type LimitInput = { limit: number; windowSec: number };
type RpcVerdict = { allowed: boolean; remaining: number; reset_at: string };
const scopes = new Set([
  'progress-diagnostics-rate',
  'shared-profile-rate',
  'tarkov-verify-rate',
  'tarkov-dev-account-names-rate',
  'tarkov-dev-account-names-hourly-rate',
  'tarkov-dev-profile-verification-rate',
  'tarkov-dev-profile-rate',
  'tarkov-dev-profile-hourly-rate',
  'team-members-rate',
]);
const encoder = new TextEncoder();
const unavailable = () => new Response(null, { status: 503 });
const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const isInput = (input: unknown): input is LimitInput => {
  if (!input || typeof input !== 'object') return false;
  const value = input as Partial<LimitInput>;
  return isPositiveInteger(value.limit) && isPositiveInteger(value.windowSec);
};
const isResetTimestamp = (value: unknown): value is string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));
const isRemaining = (value: unknown, limit: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < limit;
const parseValues = (
  allowed: boolean,
  remaining: unknown,
  reset: unknown,
  limit: number
): RpcVerdict | null => {
  if (!isResetTimestamp(reset) || !isRemaining(remaining, limit)) return null;
  if (!allowed && remaining !== 0) return null;
  return { allowed, remaining, reset_at: reset };
};
const toVerdict = (value: unknown, limit: number): RpcVerdict | null => {
  if (!value || typeof value !== 'object') return null;
  const { allowed, remaining, reset_at: reset } = value as Partial<RpcVerdict>;
  if (typeof allowed !== 'boolean') return null;
  return parseValues(allowed, remaining, reset, limit);
};
const decodeResponse = async (response: Response, limit: number): Promise<RpcVerdict | null> => {
  if (!response.ok) return null;
  const rows: unknown = await response.json();
  return Array.isArray(rows) && rows.length === 1 ? toVerdict(rows[0], limit) : null;
};
const hash = async (key: CryptoKey, value: string): Promise<string> => {
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return Array.from(new Uint8Array(bytes), (part) => part.toString(16).padStart(2, '0')).join('');
};
const parseKey = (id: unknown): { scope: string; subject: string } | null => {
  if (typeof id !== 'string') return null;
  const separator = id.indexOf(':');
  if (separator < 1) return null;
  const scope = id.slice(0, separator);
  const subject = id.slice(separator + 1);
  return scopes.has(scope) && subject.length > 0 ? { scope, subject } : null;
};
export function createPostgrestRateLimiter(
  options: RateLimitTransportOptions
): SharedRateLimitNamespace {
  const transport = options.transport ?? fetch;
  let key: Promise<CryptoKey> | undefined;
  function getKey(): Promise<CryptoKey> {
    key ??= crypto.subtle.importKey(
      'raw',
      options.hmacKey,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    return key;
  }
  async function consume(id: unknown, init?: RequestInit): Promise<Response> {
    const parsed = parseKey(id);
    const body: unknown = JSON.parse(String(init?.body ?? ''));
    if (!parsed || !isInput(body)) return unavailable();
    const response = await transport(options.rpcUrl, {
      method: 'POST',
      redirect: 'error',
      headers: options.headers,
      body: JSON.stringify({
        p_scope: parsed.scope,
        p_subject_key: await hash(await getKey(), String(id)),
        p_limit: body.limit,
        p_window_seconds: body.windowSec,
      }),
      signal: init?.signal,
    });
    const verdict = await decodeResponse(response, body.limit);
    return verdict
      ? Response.json({
          allowed: verdict.allowed,
          remaining: verdict.remaining,
          resetAt: Date.parse(verdict.reset_at),
        })
      : unavailable();
  }
  return {
    redactFailureKey: true,
    idFromName: (name) => name,
    get: (id) => ({
      async fetch(_input, init) {
        try {
          return await consume(id, init);
        } catch {
          // A write may already have committed. Never retry or invoke the DO.
          return unavailable();
        }
      },
    }),
  };
}
