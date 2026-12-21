-- Resolve membership, season and every member from one statement snapshot.
-- The definer can project a single fallback name without granting auth.users
-- access to the gateway. Never return raw metadata or an email address.
CREATE FUNCTION public.read_api_team_progress(p_user_id uuid, p_game_mode text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH scope AS (
    SELECT m.team_id, CASE WHEN p_game_mode = 'seasonal'
      THEN public.get_active_season_number() ELSE 0 END AS season
    FROM auth.users caller
    LEFT JOIN public.team_memberships m ON m.user_id = caller.id AND m.game_mode = p_game_mode
    WHERE caller.id = p_user_id AND p_game_mode IN ('pvp', 'pve', 'seasonal')
  ), members AS (
    SELECT s.team_id, s.season, u.id AS user_id, coalesce(e.game_edition, 1) AS game_edition,
      p.progress_data, p.progress_read_revision, p.user_id IS NOT NULL AS has_progress,
      coalesce(n.preferred, split_part(nullif(btrim(u.email), ''), '@', 1)) AS fallback_display_name
    FROM scope s
    LEFT JOIN public.team_memberships m ON m.team_id = s.team_id AND m.game_mode = p_game_mode
    JOIN auth.users u ON u.id = coalesce(m.user_id, p_user_id)
    LEFT JOIN public.user_progress e ON e.user_id = u.id
    LEFT JOIN public.user_game_mode_progress p ON p.user_id = u.id
      AND p.game_mode = p_game_mode AND p.season_number = s.season
    -- Mirror progress-contracts/userMetadata. Reject non-string JSON before ->> coercion.
    LEFT JOIN LATERAL (
      SELECT CASE WHEN field = 'name' AND u.raw_app_meta_data->>'provider' = 'discord'
        THEN split_part(u.raw_user_meta_data->>field, '#', 1)
        ELSE u.raw_user_meta_data->>field END AS preferred
      FROM unnest(CASE u.raw_app_meta_data->>'provider'
        WHEN 'discord' THEN ARRAY['global_name','username','preferred_username','full_name','name']
        WHEN 'twitch' THEN ARRAY['full_name','preferred_username','name']
        ELSE ARRAY['full_name','name'] END) WITH ORDINALITY AS fields(field, priority)
      WHERE jsonb_typeof(u.raw_user_meta_data->field) = 'string'
        AND u.raw_user_meta_data->>field ~ '[^[:space:]]'
      ORDER BY priority LIMIT 1
    ) n ON true
  )
  SELECT jsonb_build_object(
    -- Old rows can lack a revision until their first write. Distinguish
    -- those rows from missing progress even across deletion and recreation.
    'revision', md5(jsonb_build_array(p_user_id, p_game_mode, jsonb_agg(jsonb_build_array(
      team_id, season, user_id, game_edition, fallback_display_name, has_progress, progress_read_revision
    ) ORDER BY user_id))::text),
    'members', jsonb_agg(jsonb_build_object(
      'user_id', user_id, 'game_edition', game_edition, 'progress_data', progress_data,
      'fallback_display_name', fallback_display_name
    ) ORDER BY user_id)
  ) FROM members HAVING count(*) > 0;
$$;

REVOKE EXECUTE ON FUNCTION public.read_api_team_progress(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_api_team_progress(uuid, text) TO service_role;
