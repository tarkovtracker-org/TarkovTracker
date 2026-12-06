-- Preserve explicit task acceptance entries across progress synchronization.
-- Forward function correction only; existing rows are not rewritten.

CREATE OR REPLACE FUNCTION public.sanitize_user_progress_manual_activity_entry(payload jsonb)
RETURNS jsonb
LANGUAGE SQL
IMMUTABLE
SET search_path = ''
AS $$
  SELECT
    CASE
      WHEN
        jsonb_typeof(payload) = 'object'
        AND jsonb_typeof(payload->'id') = 'string'
        AND nullif(btrim(payload->>'id'), '') IS NOT NULL
        AND jsonb_typeof(payload->'title') = 'string'
        AND nullif(btrim(payload->>'title'), '') IS NOT NULL
        AND jsonb_typeof(payload->'timestamp') = 'number'
        AND payload->>'type' IN ('task', 'hideout', 'item', 'system')
        AND payload->>'action' IN (
          'active',
          'complete',
          'uncomplete',
          'fail',
          'reset_failed',
          'upgrade',
          'needed',
          'sync',
          'available'
        )
      THEN jsonb_strip_nulls(
        jsonb_build_object(
          'id', left(btrim(payload->>'id'), 128),
          'timestamp',
          to_jsonb(
            least(
              9007199254740991,
              greatest(0, trunc((payload->>'timestamp')::numeric))
            )::bigint
          ),
          'type', payload->>'type',
          'action', payload->>'action',
          'title', left(btrim(payload->>'title'), 200),
          'details',
          CASE
            WHEN jsonb_typeof(payload->'details') = 'string'
              AND nullif(btrim(payload->>'details'), '') IS NOT NULL
            THEN to_jsonb(left(btrim(payload->>'details'), 300))
            ELSE NULL
          END
        )
      )
      ELSE NULL
    END;
$$;

-- Keep explicit acceptance safe when a same-epoch browser save is missing newer task rows.
-- Reset epochs remain authoritative in merge_manual_activity_progress.
CREATE OR REPLACE FUNCTION public.carry_task_active_flags(existing jsonb, incoming jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = ''
AS $$
DECLARE
  old_tasks jsonb := existing->'taskCompletions';
  tasks jsonb := incoming->'taskCompletions';
  patch jsonb;
BEGIN
  IF jsonb_typeof(incoming) IS DISTINCT FROM 'object'
    OR jsonb_typeof(old_tasks) IS DISTINCT FROM 'object' THEN
    RETURN incoming;
  END IF;
  IF jsonb_typeof(tasks) IS DISTINCT FROM 'object' THEN
    tasks := '{}'::jsonb;
  END IF;

  WITH task_rows AS (
    SELECT key AS id, value AS old_entry, tasks->key AS new_entry
    FROM jsonb_each(old_tasks)
  ), task_clocks AS (
    SELECT *,
      CASE WHEN jsonb_typeof(old_entry->'timestamp') = 'number'
        THEN (old_entry->>'timestamp')::numeric ELSE 0 END AS old_timestamp,
      CASE WHEN jsonb_typeof(new_entry->'timestamp') = 'number'
        THEN (new_entry->>'timestamp')::numeric ELSE 0 END AS new_timestamp
    FROM task_rows
    WHERE jsonb_typeof(old_entry) = 'object'
      AND (jsonb_typeof(old_entry->'active') = 'boolean'
        OR jsonb_typeof(new_entry->'active') = 'boolean'
        OR (jsonb_typeof(old_entry->'timestamp') = 'number'
          AND old_entry->'complete' IS DISTINCT FROM 'true'::jsonb
          AND old_entry->'failed' IS DISTINCT FROM 'true'::jsonb))
  ), reconciled AS (
    SELECT id, CASE
      WHEN jsonb_typeof(new_entry) IS DISTINCT FROM 'object' THEN
        -- An omitted neutral row can be an Undo. Retain its clock for later stale writes.
        CASE WHEN (jsonb_typeof(old_entry->'active') = 'boolean' OR old_timestamp > 0)
          AND old_entry->'complete' IS DISTINCT FROM 'true'::jsonb
          AND old_entry->'failed' IS DISTINCT FROM 'true'::jsonb
          THEN old_entry END
      WHEN new_timestamp < old_timestamp THEN
        CASE WHEN jsonb_typeof(old_entry->'active') IS DISTINCT FROM 'boolean'
          AND jsonb_typeof(new_entry->'active') = 'boolean'
          AND (old_entry->'complete' = 'true'::jsonb OR old_entry->'failed' = 'true'::jsonb)
          THEN old_entry || '{"active":false}'::jsonb
          ELSE old_entry END
      WHEN jsonb_typeof(new_entry->'active') = 'boolean' THEN NULL
      WHEN jsonb_typeof(old_entry->'active') IS DISTINCT FROM 'boolean' THEN NULL
      WHEN new_entry->'complete' = 'true'::jsonb OR new_entry->'failed' = 'true'::jsonb
        THEN new_entry || '{"active":false}'::jsonb
      WHEN new_timestamp = old_timestamp
        THEN jsonb_set(new_entry, '{active}', old_entry->'active')
    END AS entry
    FROM task_clocks
  )
  SELECT jsonb_object_agg(id, entry) INTO patch
  FROM reconciled WHERE entry IS NOT NULL;

  IF patch IS NULL THEN
    RETURN incoming;
  END IF;
  RETURN jsonb_set(incoming, '{taskCompletions}', tasks || patch);
END;
$$;

REVOKE ALL ON FUNCTION public.carry_task_active_flags(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.carry_task_active_flags(jsonb, jsonb) TO authenticated, service_role;


CREATE OR REPLACE FUNCTION public.merge_manual_activity_progress(existing jsonb, incoming jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = ''
AS $$
DECLARE
  old_reset integer := public.sanitize_manual_activity_epoch(existing->'progressEpoch');
  new_reset integer := public.sanitize_manual_activity_epoch(incoming->'progressEpoch');
  old_epoch integer := public.sanitize_manual_activity_epoch(existing->'manualActivityEpoch');
  new_epoch integer := public.sanitize_manual_activity_epoch(incoming->'manualActivityEpoch');
  -- CASE guarantees the type check runs before the cast, so malformed values never raise.
  incoming_start_set boolean := CASE
    WHEN jsonb_typeof(incoming->'prestigeStartedAt') = 'number'
    THEN (incoming->>'prestigeStartedAt')::numeric > 0
    ELSE false
  END;
  existing_start_set boolean := CASE
    WHEN jsonb_typeof(existing->'prestigeStartedAt') = 'number'
    THEN (existing->>'prestigeStartedAt')::numeric > 0
    ELSE false
  END;
  history jsonb;
BEGIN
  IF old_reset > new_reset THEN RETURN existing; END IF;
  IF new_reset > old_reset THEN RETURN incoming; END IF;
  -- Cached clients still derive levels from XP after their offset is retired.
  -- Keep their existing level until refresh; new clients omit xpOffset entirely.
  -- Explicit reset epochs above remain authoritative, including prestige resets.
  IF incoming ? 'xpOffset' AND jsonb_typeof(existing->'level') = 'number' THEN
    incoming := jsonb_set(incoming, '{level}', existing->'level');
  END IF;
  -- A start time belongs to one prestige level. At the same level, an unset (0) or missing
  -- incoming value never erases a stored start time: 0 is every copy's default (guest data,
  -- offline devices) and older cached clients omit the key. A level change takes incoming as is.
  IF jsonb_typeof(incoming) = 'object'
    AND incoming->'prestigeLevel' IS NOT DISTINCT FROM existing->'prestigeLevel'
    AND NOT incoming_start_set
    AND existing_start_set THEN
    incoming := jsonb_set(incoming, '{prestigeStartedAt}', existing->'prestigeStartedAt');
  END IF;
  IF old_epoch > new_epoch THEN
    history := existing->'manualActivityHistory';
  ELSIF new_epoch > old_epoch THEN
    history := incoming->'manualActivityHistory';
  ELSE
    history := public.sanitize_user_progress_manual_activity_history(existing->'manualActivityHistory')
      || public.sanitize_user_progress_manual_activity_history(incoming->'manualActivityHistory');
  END IF;
  RETURN public.carry_task_active_flags(
    existing, public.carry_api_update_task_counts(existing, COALESCE(incoming, '{}'::jsonb))
  )
    || jsonb_build_object(
      'manualActivityEpoch', greatest(old_epoch, new_epoch),
      'manualActivityHistory', public.sanitize_user_progress_manual_activity_history(history),
      'taskAvailability', public.merge_task_availability(
        existing->'taskAvailability',
        incoming->'taskAvailability'
      )
    );
END;
$$;
