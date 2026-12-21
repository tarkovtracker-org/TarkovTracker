-- One indexed lookup per request. The gateway still checks mode, revocation,
-- expiry and permissions before charging quota. Never return the token hash.
CREATE FUNCTION public.authenticate_api_token(p_token_hash text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'token_id', t.token_id, 'user_id', t.user_id, 'permissions', t.permissions,
    'game_mode', t.game_mode, 'is_active', coalesce(t.is_active, false),
    'usage_count', coalesce(t.usage_count, 0), 'last_used_at', t.last_used_at,
    'created_at', t.created_at, 'expires_at', t.expires_at, 'note', t.note,
    'tier', coalesce((
      SELECT lower(e.tier)
      FROM public.supporter_entitlements e
      WHERE e.user_id = t.user_id
        AND lower(e.tier) IN ('supporter', 'scav', 'timmy', 'chad')
        AND (e.expires_at IS NULL OR isfinite(e.expires_at))
        AND ((e.status = 'active' AND e.expires_at IS NULL)
          OR (e.status IN ('active', 'past_due') AND e.expires_at > now()))
    ), 'free')
  )
  FROM public.api_tokens t
  WHERE t.token_hash = p_token_hash;
$$;

REVOKE EXECUTE ON FUNCTION public.authenticate_api_token(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.authenticate_api_token(text) TO service_role;
