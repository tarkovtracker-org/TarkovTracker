-- #1302: project saved rows with the existing trusted mode ledger, without a backfill.
-- This pure adapter elevates access only to the private reconciliation and ledger functions.
CREATE FUNCTION private.project_saved_task_progress(p_progress jsonb, p_mode text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_manifest jsonb := private.progress_task_id_aliases();
  v_mapping jsonb := v_manifest->'modes'->(CASE p_mode
    WHEN 'pvp' THEN 'regular' WHEN 'pve' THEN 'pve' WHEN 'seasonal' THEN 'pvp-season' END);
  v_tasks text[] := ARRAY(SELECT jsonb_object_keys(v_mapping->'tasks'));
  v_objectives text[] := ARRAY(SELECT jsonb_object_keys(v_mapping->'objectives'));
BEGIN
  IF NOT (
    COALESCE((p_progress->'taskCompletions') ?| v_tasks, false)
    OR COALESCE((p_progress->'taskObjectives') ?| v_objectives, false)
    OR COALESCE((p_progress->'taskAvailability') ?| v_tasks, false)
  ) THEN
    RETURN p_progress;
  END IF;
  RETURN private.reconcile_task_identity_progress(
    private.prepare_task_identity_progress(p_progress), NULL, p_mode, v_manifest
  );
END;
$$;
REVOKE ALL ON FUNCTION private.project_saved_task_progress(jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.project_saved_task_progress(jsonb, text) TO authenticated, service_role;

CREATE FUNCTION private.project_prestige_summary(
  p_summary jsonb, p_recorded jsonb, p_projected jsonb
)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN p_projected->'taskCompletions' IS DISTINCT FROM p_recorded->'taskCompletions'
      OR p_projected->'taskObjectives' IS DISTINCT FROM p_recorded->'taskObjectives'
    THEN COALESCE(p_summary, '{}'::jsonb) || jsonb_build_object(
      'completedTasks', (
        SELECT count(*) FROM jsonb_each(
          CASE WHEN jsonb_typeof(p_projected->'taskCompletions') = 'object'
            THEN p_projected->'taskCompletions' ELSE '{}'::jsonb END
        ) entry WHERE (entry.value = 'true'::jsonb OR entry.value->'complete' = 'true'::jsonb)
          AND entry.value->'failed' IS DISTINCT FROM 'true'::jsonb
      ),
      'failedTasks', (
        SELECT count(*) FROM jsonb_each(
          CASE WHEN jsonb_typeof(p_projected->'taskCompletions') = 'object'
            THEN p_projected->'taskCompletions' ELSE '{}'::jsonb END
        ) entry WHERE entry.value->'failed' = 'true'::jsonb
      ),
      'completedObjectives', (
        SELECT count(*) FROM jsonb_each(
          CASE WHEN jsonb_typeof(p_projected->'taskObjectives') = 'object'
            THEN p_projected->'taskObjectives' ELSE '{}'::jsonb END
        ) entry WHERE entry.value->'complete' = 'true'::jsonb
      )
    )
    ELSE COALESCE(p_summary, '{}'::jsonb)
  END;
$$;
REVOKE ALL ON FUNCTION private.project_prestige_summary(jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.project_prestige_summary(jsonb, jsonb, jsonb) TO authenticated, service_role;

-- Leave existing archive records and stored summaries intact. The same owner RLS
-- applies to this summary-only view and the source table.
CREATE VIEW public.prestige_run_history
WITH (security_invoker = true) AS
SELECT id, user_id, mode, prestige_from, prestige_to, created_at,
  private.project_prestige_summary(
    summary, archived_progress, private.project_saved_task_progress(archived_progress, mode)
  ) AS summary
FROM public.user_prestige_runs;

REVOKE ALL ON public.prestige_run_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.prestige_run_history TO authenticated, service_role;

CREATE OR REPLACE VIEW public.team_member_mode_summary
WITH (security_invoker = true) AS
SELECT
  user_id,
  game_mode,
  season_number,
  progress_data->>'displayName' AS display_name,
  CASE
    WHEN jsonb_typeof(progress_data->'level') = 'number'
    THEN trunc((progress_data->>'level')::numeric)::int
  END AS level,
  (
    SELECT count(*)::int
    FROM jsonb_each(COALESCE(private.project_saved_task_progress(
      jsonb_build_object('taskCompletions',
        COALESCE(NULLIF(progress_data->'taskCompletions', 'null'::jsonb), '{}'::jsonb)), game_mode
    )->'taskCompletions', '{}'::jsonb)) AS tc
    WHERE tc.value->'complete' = 'true'::jsonb
  ) AS tasks_completed
FROM public.user_game_mode_progress;

CREATE OR REPLACE FUNCTION private.archive_prestige_run_and_reset_progress(
  p_mode TEXT,
  p_prestige_from INTEGER,
  p_prestige_to INTEGER,
  p_archived_progress JSONB,
  p_summary JSONB,
  p_created_at TIMESTAMPTZ,
  p_current_game_mode TEXT,
  p_game_edition INTEGER,
  p_tarkov_uid BIGINT,
  p_pvp_data JSONB,
  p_pve_data JSONB DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := (SELECT auth.uid());
  v_recorded jsonb := COALESCE(p_archived_progress, '{}'::jsonb);
  v_projected jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_mode NOT IN ('pvp', 'pve') THEN
    RAISE EXCEPTION 'Prestige is not supported for %', p_mode;
  END IF;

  v_projected := private.project_saved_task_progress(v_recorded, p_mode);
  INSERT INTO public.user_prestige_runs (
    user_id,
    mode,
    prestige_from,
    prestige_to,
    archived_progress,
    summary,
    created_at
  )
  VALUES (
    v_user_id,
    p_mode,
    p_prestige_from,
    p_prestige_to,
    public.sanitize_user_progress_mode_data(v_projected),
    private.project_prestige_summary(p_summary, v_recorded, v_projected),
    COALESCE(p_created_at, now())
  );

  -- p_modes omits 'seasonal' so a prestige can never write the Seasonal row.
  PERFORM public.sync_user_game_mode_progress(
    p_current_game_mode,
    p_game_edition,
    p_tarkov_uid,
    jsonb_build_object(
      'pvp', COALESCE(p_pvp_data, '{}'::jsonb),
      'pve', COALESCE(p_pve_data, '{}'::jsonb)
    ),
    NULL::SMALLINT
  );
END;
$$;
