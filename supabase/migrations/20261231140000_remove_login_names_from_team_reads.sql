SET LOCAL lock_timeout = '5s';

-- Players without a chosen name get a generated one from the API gateway and the website, so the
-- login account's provider name and email are no longer read here. The null key stays because
-- gateway versions that predate the change treat a missing key as an instruction to query Auth.
CREATE OR REPLACE FUNCTION public.read_api_team_progress(p_user_id uuid, p_game_mode text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH scope AS (
    SELECT m.team_id, CASE WHEN p_game_mode = 'seasonal'
      THEN public.get_active_season_number() ELSE 0 END AS season
    FROM auth.users caller
    LEFT JOIN public.team_memberships m ON m.user_id = caller.id AND m.game_mode = p_game_mode
    WHERE caller.id = p_user_id AND p_game_mode IN ('pvp', 'pve', 'seasonal')
  ), members AS (
    SELECT s.team_id, s.season, u.id AS user_id, coalesce(e.game_edition, 1) AS game_edition,
      p.progress_data, p.progress_read_revision, p.user_id IS NOT NULL AS has_progress
    FROM scope s
    LEFT JOIN public.team_memberships m ON m.team_id = s.team_id AND m.game_mode = p_game_mode
    JOIN auth.users u ON u.id = coalesce(m.user_id, p_user_id)
    LEFT JOIN public.user_progress e ON e.user_id = u.id
    LEFT JOIN public.user_game_mode_progress p ON p.user_id = u.id
      AND p.game_mode = p_game_mode AND p.season_number = s.season
  )
  SELECT jsonb_build_object(
    -- Old rows can lack a revision until their first write. Distinguish
    -- those rows from missing progress even across deletion and recreation.
    'revision', md5(jsonb_build_array(p_user_id, p_game_mode, jsonb_agg(jsonb_build_array(
      team_id, season, user_id, game_edition, has_progress, progress_read_revision
    ) ORDER BY user_id))::text),
    'members', jsonb_agg(jsonb_build_object(
      'user_id', user_id, 'game_edition', game_edition, 'progress_data', progress_data,
      'fallback_display_name', NULL
    ) ORDER BY user_id)
  ) FROM members HAVING count(*) > 0;
$$;

REVOKE EXECUTE ON FUNCTION public.read_api_team_progress(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_api_team_progress(uuid, text) TO service_role;
