import { createPostgrestRateLimiter } from '@/server/utils/postgresRateLimitBackend';
import type { SharedRateLimitNamespace } from '@/server/utils/sharedEdgeStore';

type LocalPostgrestOptions = {
  origin: string;
  authorization: string;
  hmacKey: Uint8Array<ArrayBuffer>;
  transport?: typeof fetch;
};
const localRpcUrl = (origin: string): URL => {
  const url = new URL(origin);
  if (url.hostname !== '127.0.0.1' || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Quota lab PostgREST must be on local loopback');
  }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Expected a bare loopback origin');
  }
  return new URL('/rpc/consume_pages_quota', url);
};

// Explicit injection into the existing limiter facade for disposable tests only.
export async function createLocalPostgrestLimiter(
  options: LocalPostgrestOptions
): Promise<SharedRateLimitNamespace> {
  const rpcUrl = localRpcUrl(options.origin);
  if (options.hmacKey.length < 32 || !options.authorization) {
    throw new Error('Missing lab credentials');
  }
  return createPostgrestRateLimiter({
    rpcUrl,
    hmacKey: options.hmacKey,
    transport: options.transport,
    headers: new Headers({
      authorization: options.authorization,
      'content-profile': 'public',
      'content-type': 'application/json',
    }),
  });
}
