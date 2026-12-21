import type { SharedRateLimitNamespace } from '@/server/utils/sharedEdgeStore';

type LocalPostgrestOptions = {
  origin: string;
  authorization: string;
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
const toVerdict = (value: unknown, limit: number): RpcVerdict | null => {
  if (!value || typeof value !== 'object') return null;
  const verdict = value as Partial<RpcVerdict>;
  const { allowed, remaining, reset_at: reset } = verdict;
  if (
    typeof allowed !== 'boolean' ||
    typeof reset !== 'string' ||
    !Number.isFinite(Date.parse(reset))
  ) {
    return null;
  }
  if (typeof remaining !== 'number' || !Number.isSafeInteger(remaining)) return null;
  if (remaining < 0 || remaining >= limit || (!allowed && remaining !== 0)) return null;
  return { allowed, remaining, reset_at: reset };
};
const decodeResponse = async (response: Response, limit: number): Promise<RpcVerdict | null> => {
  if (!response.ok) return null;
  const rows: unknown = await response.json();
  return Array.isArray(rows) && rows.length === 1 ? toVerdict(rows[0], limit) : null;
};
const localRpcUrl = (origin: string): URL => {
  const url = new URL(origin);
  if (url.hostname !== '127.0.0.1' || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Quota lab PostgREST must be on local loopback');
  }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Expected a bare loopback origin');
  }
  return new URL('/rpc/consume', url);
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

// Explicit injection into the existing limiter facade for disposable tests only.
// No app runtime import, flags, production RPC, or fallback binding.
export async function createLocalPostgrestLimiter(
  options: LocalPostgrestOptions
): Promise<SharedRateLimitNamespace> {
  const url = localRpcUrl(options.origin);
  if (options.hmacKey.length < 32 || !options.authorization) {
    throw new Error('Missing lab credentials');
  }
  const key = await crypto.subtle.importKey(
    'raw',
    options.hmacKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const transport = options.transport ?? fetch;
  return {
    idFromName: (name) => name,
    get: (id) => ({
      async fetch(_input, init) {
        try {
          const parsed = parseKey(id);
          const body: unknown = JSON.parse(String(init?.body ?? ''));
          if (!parsed || !isInput(body)) return unavailable();
          const response = await transport(url, {
            method: 'POST',
            redirect: 'error',
            headers: {
              authorization: options.authorization,
              'content-profile': 'pages_quota_lab',
              'content-type': 'application/json',
            },
            body: JSON.stringify({
              p_scope: parsed.scope,
              p_subject_key: await hash(key, String(id)),
              p_limit: body.limit,
              p_window_seconds: body.windowSec,
            }),
            signal: init?.signal,
          });
          const verdict = await decodeResponse(response, body.limit);
          if (!verdict) return unavailable();
          return Response.json({
            allowed: verdict.allowed,
            remaining: verdict.remaining,
            resetAt: Date.parse(verdict.reset_at),
          });
        } catch {
          // An ambiguous or malformed reply never repeats the RPC or calls the DO.
          // The existing facade's error callback still governs diagnostics delivery.
          return unavailable();
        }
      },
    }),
  };
}
