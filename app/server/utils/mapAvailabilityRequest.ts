import { timingSafeEqual } from 'node:crypto';
import { readBoundedRequestBytes } from '@/server/utils/clientLogBody';
export const MAX_AVAILABILITY_REQUEST_BYTES = 1024 * 1024;
const encode = (value: string) => new TextEncoder().encode(value);
export function validMapAvailabilityToken(
  header: string | null | undefined,
  secret: unknown
): boolean {
  if (!header || typeof secret !== 'string' || !secret) return false;
  const actual = encode(header);
  const expected = encode('Bearer ' + secret);
  return actual.byteLength === expected.byteLength && timingSafeEqual(actual, expected);
}
const rejectRequest = (status: number) =>
  new Response(null, { status, headers: { 'Cache-Control': 'private, no-store' } });
export async function guardMapAvailabilityRequest(request: Request, env: Record<string, unknown>) {
  if (request.method !== 'POST') return request;
  const path = new URL(request.url).pathname.replace(/\/+$/, '');
  if (path !== '/_internal/map-quest-availability') return request;
  if (
    !validMapAvailabilityToken(
      request.headers.get('authorization'),
      env.NUXT_MAP_AVAILABILITY_SERVICE_TOKEN
    )
  )
    return rejectRequest(401);
  if (!request.body) return rejectRequest(400);
  const bytes = await readBoundedRequestBytes(request.body, MAX_AVAILABILITY_REQUEST_BYTES).catch(
    () => null
  );
  return bytes ? new Request(request, { body: bytes }) : rejectRequest(413);
}
