CREATE OR REPLACE FUNCTION public.merge_progress_data(
  p_user_id uuid,
  p_field text,
  p_task_completions jsonb DEFAULT NULL::jsonb,
  p_task_objectives jsonb DEFAULT NULL::jsonb,
  p_set jsonb DEFAULT NULL::jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_data JSONB;
  v_game_mode TEXT;
  v_season_number SMALLINT;
  v_key TEXT;
  v_value JSONB;
  v_objectives jsonb;
  v_collision_fields jsonb;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;
  -- p_field keeps the gateway's legacy field names; it selects a normalized mode only.
  v_game_mode := CASE p_field
    WHEN 'pvp_data' THEN 'pvp'
    WHEN 'pve_data' THEN 'pve'
    WHEN 'seasonal_data' THEN 'seasonal'
    ELSE NULL
  END;
  IF v_game_mode IS NULL THEN
    RAISE EXCEPTION 'p_field must be pvp_data, pve_data, or seasonal_data';
  END IF;
  v_season_number := CASE
    WHEN v_game_mode = 'seasonal' THEN private.active_season_number()
    ELSE 0
  END;
  IF p_task_completions IS NOT NULL AND jsonb_typeof(p_task_completions) <> 'object' THEN
    RAISE EXCEPTION 'p_task_completions must be a JSON object';
  END IF;
  IF p_task_objectives IS NOT NULL AND jsonb_typeof(p_task_objectives) <> 'object' THEN
    RAISE EXCEPTION 'p_task_objectives must be a JSON object';
  END IF;
  IF p_set IS NOT NULL AND jsonb_typeof(p_set) <> 'object' THEN
    RAISE EXCEPTION 'p_set must be a JSON object';
  END IF;

  -- The account row lock serializes this writer with sync_user_game_mode_progress.
  PERFORM 1 FROM public.user_progress WHERE user_id = p_user_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  INSERT INTO public.user_game_mode_progress (
    user_id,
    game_mode,
    season_number,
    progress_data
  )
  VALUES (p_user_id, v_game_mode, v_season_number, '{}'::jsonb)
  ON CONFLICT (user_id, game_mode, season_number) DO NOTHING;

  SELECT progress_data
  INTO v_data
  FROM public.user_game_mode_progress
  WHERE user_id = p_user_id
    AND game_mode = v_game_mode
    AND season_number = v_season_number
  FOR UPDATE;

  IF v_data IS NULL OR jsonb_typeof(v_data) <> 'object' THEN
    v_data := '{}'::jsonb;
  END IF;
  IF p_task_completions IS NOT NULL THEN
    v_data := jsonb_set(
      v_data,
      '{taskCompletions}',
      CASE WHEN jsonb_typeof(v_data->'taskCompletions') = 'object'
        THEN v_data->'taskCompletions' ELSE '{}'::jsonb END || p_task_completions
    );
  END IF;
  IF p_task_objectives IS NOT NULL THEN
    IF jsonb_typeof(v_data->'taskObjectives') IS DISTINCT FROM 'object' THEN
      v_data := jsonb_set(v_data, '{taskObjectives}', '{}'::jsonb);
    END IF;
    -- Under the row lock, resolve omitted fields before a sparse patch gives
    -- them a new timestamp. Keep the submitted ID and its own clock for the
    -- write trigger to compare against OLD. Never borrow the other ID's clock.
    v_objectives := v_data->'taskObjectives';
    SELECT jsonb_object_agg(patch.id,
      private.merge_task_identity_record(
        v_objectives->a.source, v_objectives->(a.target->>'id'), true
      ) - 'timestamp')
    INTO v_collision_fields
    FROM jsonb_each(private.progress_task_id_aliases()->'modes'->(
      CASE v_game_mode WHEN 'pvp' THEN 'regular' WHEN 'seasonal' THEN 'pvp-season' ELSE 'pve' END
    )->'objectives') AS a(source, target)
    CROSS JOIN LATERAL (VALUES (a.source), (a.target->>'id')) AS patch(id)
    WHERE p_task_objectives ? patch.id
      -- With two submitted IDs, let the trigger compare both patches directly.
      -- Prefilling either from the other stored record could mask a submitted field.
      AND NOT (p_task_objectives ?& ARRAY[a.source, a.target->>'id'])
      AND jsonb_typeof(v_objectives->a.source) = 'object'
      AND jsonb_typeof(v_objectives->(a.target->>'id')) = 'object';

    FOR v_key, v_value IN SELECT key, value FROM jsonb_each(p_task_objectives) LOOP
      IF jsonb_typeof(v_value) <> 'object' THEN
        RAISE EXCEPTION 'p_task_objectives values must be JSON objects';
      END IF;
      v_data := jsonb_set(
        v_data,
        ARRAY['taskObjectives', v_key],
        CASE WHEN jsonb_typeof(v_objectives->v_key) = 'object'
          THEN v_objectives->v_key ELSE '{}'::jsonb END
          || COALESCE(v_collision_fields->v_key, '{}'::jsonb) || v_value,
        true
      );
    END LOOP;
  END IF;
  IF p_set IS NOT NULL THEN
    v_data := v_data || p_set;
  END IF;

  -- API writes use their explicit level, even while stored legacy offsets await cleanup.
  -- Only client sync payloads retain the marker used to freeze cached automatic writers.
  v_data := v_data - 'xpOffset';
  UPDATE public.user_game_mode_progress
  SET progress_data = v_data
  WHERE user_id = p_user_id
    AND game_mode = v_game_mode
    AND season_number = v_season_number;
  -- Every API write advanced the account clock before mirror retirement. Preserve that v1
  -- contract for cached clients, including no-op API requests, without rewriting legacy JSON.
  UPDATE public.user_progress SET updated_at = now() WHERE user_id = p_user_id;
  RETURN 1;
END;
$function$;
