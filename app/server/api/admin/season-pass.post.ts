import { defineEventHandler, setResponseHeader } from 'h3';
import { createAdminError, readAdminBody } from '@/server/utils/adminError';
import { adminSupabaseFetch, getIsAdmin, normalizeSupabaseUrl } from '@/server/utils/adminSupabase';
import { ADMIN_ERROR_CODES } from '@/utils/adminErrors';
type Review = { user_id: string; paid_at: string; cap_at: string };
type Request = {
  action?: unknown;
  user?: unknown;
  previous?: unknown;
  days?: unknown;
  reason?: unknown;
};
const invalid = () =>
  createAdminError(400, ADMIN_ERROR_CODES.INVALID_REQUEST_BODY, 'Invalid extension');
function readExtension(body: Request) {
  if (
    body.action !== 'extend' ||
    typeof body.user !== 'string' ||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.user)
  )
    throw invalid();
  if (typeof body.previous !== 'string' || !Number.isFinite(Date.parse(body.previous)))
    throw invalid();
  return { p_user: body.user, p_previous: body.previous, ...readDuration(body) };
}
function readDuration({ days, reason }: Request) {
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 365)
    throw invalid();
  return { p_days: days, p_reason: readReason(reason) };
}
function readReason(reason: unknown) {
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.length > 300)
    throw invalid();
  return reason.trim();
}
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store');
  const actor = event.context.auth?.user?.id;
  if (!actor)
    throw createAdminError(
      401,
      ADMIN_ERROR_CODES.AUTHENTICATION_REQUIRED,
      'Authentication required'
    );
  const config = useRuntimeConfig(event);
  const url = normalizeSupabaseUrl(config.supabaseUrl);
  const key = config.supabaseServiceKey;
  if (!(await getIsAdmin(url, key, actor)))
    throw createAdminError(403, ADMIN_ERROR_CODES.ADMIN_PRIVILEGES_REQUIRED, 'Admin required');
  const body = await readAdminBody<Request>(event);
  if (body.action === 'list')
    return adminSupabaseFetch<Review[]>(
      url,
      key,
      '/rest/v1/season_pass_reviews?select=user_id,paid_at,cap_at&order=cap_at.asc'
    );
  const result = await adminSupabaseFetch<string | null>(
    url,
    key,
    '/rest/v1/rpc/extend_season_pass',
    {
      method: 'POST',
      body: JSON.stringify({ p_actor: actor, ...readExtension(body) }),
    }
  );
  if (!result)
    throw createAdminError(
      409,
      ADMIN_ERROR_CODES.SUPPORTER_UPDATE_FAILED,
      'Limit changed or pass no longer eligible'
    );
  return { cap: result };
});
