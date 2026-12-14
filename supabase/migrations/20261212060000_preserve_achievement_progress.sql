-- Preserve per-mode achievement statuses without rewriting existing progress rows.
SET lock_timeout = '5s';

CREATE FUNCTION private.merge_achievement_progress(existing jsonb, incoming jsonb)
RETURNS jsonb
LANGUAGE SQL
IMMUTABLE
SET search_path = ''
AS $$
  WITH entries AS (
    SELECT entry.key, entry.value,
      source.priority,
      CASE WHEN jsonb_typeof(entry.value->'timestamp') = 'number'
        THEN (entry.value->>'timestamp')::numeric
      END AS timestamp_ms
    FROM (VALUES (existing, 0), (incoming, 1)) AS source(data, priority)
    CROSS JOIN LATERAL jsonb_each(
      CASE WHEN jsonb_typeof(source.data) = 'object' THEN source.data ELSE '{}'::jsonb END
    ) AS entry
    WHERE entry.key ~ '^[0-9a-f]{24}$'
      AND jsonb_typeof(entry.value->'complete') = 'boolean'
  ), latest AS (
    SELECT DISTINCT ON (key) key, value->'complete' AS complete, timestamp_ms::bigint AS timestamp_ms
    FROM entries
    WHERE timestamp_ms BETWEEN 1 AND 9007199254740991
      AND timestamp_ms = trunc(timestamp_ms)
    ORDER BY key, timestamp_ms DESC, priority DESC
  )
  SELECT jsonb_object_agg(key, jsonb_build_object('complete', complete, 'timestamp', timestamp_ms))
  FROM latest;
$$;

REVOKE ALL ON FUNCTION private.merge_achievement_progress(jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.merge_achievement_progress(jsonb, jsonb)
  TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.sanitize_user_progress_mode_data(payload jsonb)
RETURNS jsonb
LANGUAGE SQL
IMMUTABLE
SET search_path = ''
AS $$
  WITH raw_last_api_update AS (
    SELECT public.sanitize_user_progress_api_update_meta(payload->'lastApiUpdate') AS value
  ),
  sanitized_api_update_history AS (
    SELECT public.sanitize_user_progress_api_update_history(
      CASE
        WHEN (SELECT value FROM raw_last_api_update) IS NOT NULL
          AND NOT EXISTS (
            SELECT 1
            FROM jsonb_array_elements(
              public.sanitize_user_progress_api_update_history(payload->'apiUpdateHistory')
            ) AS entry(value)
            WHERE entry.value->>'id' = (SELECT value->>'id' FROM raw_last_api_update)
          )
        THEN jsonb_build_array((SELECT value FROM raw_last_api_update))
          || CASE
            WHEN jsonb_typeof(payload->'apiUpdateHistory') = 'array'
            THEN payload->'apiUpdateHistory'
            ELSE '[]'::jsonb
          END
        ELSE payload->'apiUpdateHistory'
      END
    ) AS value
  ),
  matched_history_at AS (
    SELECT (entry.value->>'at')::bigint AS value
    FROM jsonb_array_elements(
      (SELECT value FROM sanitized_api_update_history)
    ) AS entry(value)
    WHERE (SELECT value FROM raw_last_api_update) IS NOT NULL
      AND entry.value->>'id' = ((SELECT value FROM raw_last_api_update)->>'id')
    ORDER BY (entry.value->>'at')::bigint DESC
    LIMIT 1
  ),
  sanitized_last_api_update AS (
    SELECT
      CASE
        WHEN (SELECT value FROM raw_last_api_update) IS NULL THEN NULL
        WHEN (SELECT value FROM matched_history_at) IS NOT NULL
          AND (SELECT value FROM matched_history_at)
              > ((SELECT value FROM raw_last_api_update)->>'at')::bigint
        THEN jsonb_set(
          (SELECT value FROM raw_last_api_update),
          '{at}',
          to_jsonb((SELECT value FROM matched_history_at))
        )
        ELSE (SELECT value FROM raw_last_api_update)
      END AS value
  )
  SELECT jsonb_strip_nulls(
    jsonb_build_object(
      'displayName',
      CASE
        WHEN jsonb_typeof(payload->'displayName') = 'string'
          AND nullif(btrim(payload->>'displayName'), '') IS NOT NULL
        THEN to_jsonb(left(btrim(payload->>'displayName'), 64))
        ELSE NULL
      END,
      'achievements',
      private.merge_achievement_progress(NULL, payload->'achievements'),
      'hideoutModules',
      CASE
        WHEN jsonb_typeof(payload->'hideoutModules') = 'object'
        THEN payload->'hideoutModules'
        ELSE '{}'::jsonb
      END,
      'hideoutParts',
      CASE
        WHEN jsonb_typeof(payload->'hideoutParts') = 'object'
        THEN payload->'hideoutParts'
        ELSE '{}'::jsonb
      END,
      'lastApiUpdate',
      (SELECT value FROM sanitized_last_api_update),
      'apiUpdateHistory',
      (SELECT value FROM sanitized_api_update_history),
      'manualActivityEpoch',
      public.sanitize_manual_activity_epoch(payload->'manualActivityEpoch'),
      'manualActivityHistory',
      public.sanitize_user_progress_manual_activity_history(payload->'manualActivityHistory'),
      'level',
      CASE
        WHEN jsonb_typeof(payload->'level') = 'number'
        THEN to_jsonb(
          greatest(
            1,
            least(
              2147483647,
              greatest(-2147483648, trunc((payload->>'level')::numeric))
            )::int
          )
        )
        ELSE NULL
      END,
      'pmcFaction',
      CASE
        WHEN payload->>'pmcFaction' IN ('BEAR', 'USEC')
        THEN to_jsonb(payload->>'pmcFaction')
        ELSE NULL
      END,
      'prestigeLevel',
      CASE
        WHEN jsonb_typeof(payload->'prestigeLevel') = 'number'
        THEN to_jsonb(
          least(
            6,
            greatest(
              0,
              least(
                2147483647,
                greatest(-2147483648, trunc((payload->>'prestigeLevel')::numeric))
              )::int
            )
          )
        )
        ELSE NULL
      END,
      'prestigeStartedAt',
      CASE
        WHEN jsonb_typeof(payload->'prestigeStartedAt') = 'number'
        THEN to_jsonb(
          least(
            9007199254740991,
            greatest(0, trunc((payload->>'prestigeStartedAt')::numeric))
          )::bigint
        )
        ELSE NULL
      END,
      'progressEpoch',
      CASE
        WHEN jsonb_typeof(payload->'progressEpoch') = 'number'
        THEN to_jsonb(
          greatest(
            0,
            least(
              2147483647,
              greatest(-2147483648, trunc((payload->>'progressEpoch')::numeric))
            )::int
          )
        )
        ELSE to_jsonb(0)
      END,
      'skillOffsets',
      CASE
        WHEN jsonb_typeof(payload->'skillOffsets') = 'object'
        THEN payload->'skillOffsets'
        ELSE '{}'::jsonb
      END,
      'skills',
      CASE
        WHEN jsonb_typeof(payload->'skills') = 'object'
        THEN (
          SELECT COALESCE(
            jsonb_object_agg(
              skill.key,
              CASE
                WHEN skill.value ~ '^-?[0-9]+(\.[0-9]+)?$'
                THEN to_jsonb(least(51, greatest(0, trunc((skill.value)::numeric)))::int)
                ELSE to_jsonb(0)
              END
            ),
            '{}'::jsonb
          )
          FROM jsonb_each_text(payload->'skills') AS skill(key, value)
        )
        ELSE '{}'::jsonb
      END,
      'storyChapters',
      CASE
        WHEN jsonb_typeof(payload->'storyChapters') = 'object'
        THEN payload->'storyChapters'
        ELSE '{}'::jsonb
      END,
      'taskAvailability',
      public.merge_task_availability(NULL, payload->'taskAvailability'),
      'taskCompletions',
      CASE
        WHEN jsonb_typeof(payload->'taskCompletions') = 'object'
        THEN payload->'taskCompletions'
        ELSE '{}'::jsonb
      END,
      'taskObjectives',
      CASE
        WHEN jsonb_typeof(payload->'taskObjectives') = 'object'
        THEN payload->'taskObjectives'
        ELSE '{}'::jsonb
      END,
      'traders',
      CASE
        WHEN jsonb_typeof(payload->'traders') = 'object'
        THEN payload->'traders'
        ELSE '{}'::jsonb
      END
    )
  );
$$;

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
  achievements jsonb;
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
  achievements := private.merge_achievement_progress(
    existing->'achievements', incoming->'achievements'
  );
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
    )
    || CASE WHEN achievements IS NULL THEN '{}'::jsonb
      ELSE jsonb_build_object('achievements', achievements)
    END;
END;
$$;
