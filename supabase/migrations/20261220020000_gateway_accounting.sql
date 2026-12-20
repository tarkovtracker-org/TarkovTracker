BEGIN;

-- One transaction and one PostgREST request. Keep the legacy functions as the
-- single implementation of normalization, upserts and activity admission.
CREATE FUNCTION public.record_api_gateway_accounting(
  p_user_id uuid, p_token_id uuid,
  p_tier text DEFAULT NULL, p_reads integer DEFAULT NULL, p_writes integer DEFAULT NULL,
  p_throttled integer DEFAULT NULL, p_user_agent text DEFAULT NULL,
  p_occurred_at timestamptz DEFAULT NULL, p_endpoint text DEFAULT NULL,
  p_client text DEFAULT NULL, p_status integer DEFAULT NULL, p_kind text DEFAULT NULL,
  p_outcome text DEFAULT NULL, p_limit integer DEFAULT NULL, p_remaining integer DEFAULT NULL,
  p_reset_at_ms bigint DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  PERFORM public.increment_token_usage(p_token_id);
  IF p_reads IS NOT NULL OR p_writes IS NOT NULL OR p_throttled IS NOT NULL THEN
    PERFORM public.record_api_usage(
      p_user_id, p_token_id::text, p_tier, p_reads, p_writes, p_throttled, p_user_agent
    );
  END IF;
  IF p_occurred_at IS NOT NULL THEN
    PERFORM public.record_api_request_activity(
      p_user_id, p_token_id, p_occurred_at, p_endpoint, p_client, p_status,
      p_kind, p_outcome, p_limit, p_remaining, p_reset_at_ms
    );
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.record_api_gateway_accounting(
  uuid, uuid, text, integer, integer, integer, text, timestamptz, text, text,
  integer, text, text, integer, integer, bigint
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_api_gateway_accounting(
  uuid, uuid, text, integer, integer, integer, text, timestamptz, text, text,
  integer, text, text, integer, integer, bigint
) TO service_role;

CREATE FUNCTION public.read_api_progress_v2(
  p_user_id uuid, p_game_mode text, p_season_number smallint, p_known_revision text,
  p_known_game_edition integer, p_known_require_trader_levels boolean
)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'revision', revision.value,
    'game_edition', edition.value,
    'tasks_require_trader_levels', preference.value,
    'unchanged', unchanged.value,
    'progress_data', CASE WHEN NOT unchanged.value THEN p.progress_data END
  )
  FROM (VALUES (1)) AS seed(n)
  LEFT JOIN public.user_game_mode_progress AS p
    ON p.user_id = p_user_id AND p.game_mode = p_game_mode AND p.season_number = p_season_number
  LEFT JOIN public.user_progress AS u ON u.user_id = p_user_id
  LEFT JOIN public.user_preferences AS prefs ON prefs.user_id = p_user_id
  CROSS JOIN LATERAL (VALUES (COALESCE(
    p.progress_read_revision::text,
    p.user_id::text || ':' || p.game_mode || ':' || p.season_number::text
  ))) AS revision(value)
  CROSS JOIN LATERAL (VALUES (COALESCE(u.game_edition, 1))) AS edition(value)
  CROSS JOIN LATERAL (VALUES (COALESCE(prefs.tasks_require_trader_levels, true))) AS preference(value)
  CROSS JOIN LATERAL (VALUES (COALESCE(
    revision.value = p_known_revision AND edition.value = p_known_game_edition
      AND preference.value = p_known_require_trader_levels, false
  ))) AS unchanged(value);
$$;
REVOKE EXECUTE ON FUNCTION public.read_api_progress_v2(uuid, text, smallint, text, integer, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_api_progress_v2(uuid, text, smallint, text, integer, boolean)
  TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
