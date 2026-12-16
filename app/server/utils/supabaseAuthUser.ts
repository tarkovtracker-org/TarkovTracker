import { createError } from 'h3';
import { normalizeSupabaseUrl } from '@/server/utils/adminSupabase';
import { fetchWithTimeout } from '@/server/utils/fetchWithTimeout';
import { isUuid } from '@/utils/uuid';
export const normalizeAuthSupabaseUrl = (value: unknown, dev = import.meta.dev): string => {
  const normalized = normalizeSupabaseUrl(value).replace(/\/+$/, '');
  if (normalized || !dev || typeof value !== 'string') return normalized;
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'http:' ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username ||
      url.password
    )
      return '';
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
};
type SupabaseAuthUserRequest = {
  authHeader: string;
  supabaseAnonKey: string;
  supabaseUrl: string;
  timeoutMessage: string;
  timeoutMs: number;
};
type SupabaseAuthUserLookup = {
  ok: boolean;
  status: number;
  userId: string | null;
};
/**
 * Asks Supabase Auth which user owns the bearer token in `authHeader`.
 * `userId` is null when Auth rejects the token or returns an id that is not a UUID.
 * A timeout throws the 504 error from `fetchWithTimeout`; other fetch errors propagate.
 */
export const lookupSupabaseAuthUser = async (
  request: SupabaseAuthUserRequest
): Promise<SupabaseAuthUserLookup> => {
  const supabaseUrl = normalizeAuthSupabaseUrl(request.supabaseUrl);
  if (!supabaseUrl) {
    throw createError({ statusCode: 500, statusMessage: 'Service configuration error' });
  }
  const response = await fetchWithTimeout(
    `${supabaseUrl}/auth/v1/user`,
    {
      headers: {
        Authorization: request.authHeader,
        apikey: request.supabaseAnonKey,
      },
    },
    request.timeoutMs,
    request.timeoutMessage
  );
  if (!response.ok) {
    return { ok: false, status: response.status, userId: null };
  }
  const user = (await response.json()) as { id?: unknown };
  return { ok: true, status: response.status, userId: isUuid(user.id) ? user.id : null };
};
