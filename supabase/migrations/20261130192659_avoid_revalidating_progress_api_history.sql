SET LOCAL lock_timeout = '5s';

-- Materialize each validation step so filtering, sorting and extracting counts
-- reuse the same normalized JSON instead of re-evaluating its SQL function.
CREATE OR REPLACE FUNCTION public.sanitize_user_progress_api_update_meta(payload jsonb)
RETURNS jsonb
LANGUAGE SQL
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  WITH valid_tasks AS MATERIALIZED (
    SELECT public.sanitize_user_progress_api_task_updates(payload->'tasks') AS value
    WHERE jsonb_typeof(payload) = 'object'
      AND payload->>'source' = 'api'
      AND jsonb_typeof(payload->'id') = 'string'
      AND nullif(payload->>'id', '') IS NOT NULL
      AND jsonb_typeof(payload->'at') = 'number'
  ),
  capped_tasks AS MATERIALIZED (
    SELECT
      COALESCE(
        (
          SELECT jsonb_agg(task.value ORDER BY task.ordinality)
          FROM jsonb_array_elements(valid.value) WITH ORDINALITY AS task(value, ordinality)
          WHERE task.ordinality <= 20
        ),
        '[]'::jsonb
      ) AS tasks,
      greatest(
        jsonb_array_length(valid.value),
        CASE
          WHEN jsonb_typeof(payload->'taskCount') = 'number'
          THEN least(1000000, greatest(0, trunc((payload->>'taskCount')::numeric)))::integer
          ELSE 0
        END
      ) AS total
    FROM valid_tasks AS valid
  )
  SELECT jsonb_strip_nulls(
    jsonb_build_object(
      'at',
      to_jsonb(
        least(9223372036854775807, greatest(0, trunc((payload->>'at')::numeric)))::bigint
      ),
      'id', payload->>'id',
      'source', 'api',
      'tasks',
      CASE
        WHEN jsonb_array_length(capped.tasks) > 0 THEN capped.tasks
        ELSE NULL
      END,
      'taskCount',
      CASE
        WHEN capped.total > jsonb_array_length(capped.tasks) THEN to_jsonb(capped.total)
        ELSE NULL
      END
    )
  )
  FROM capped_tasks AS capped;
$$;

CREATE OR REPLACE FUNCTION public.sanitize_user_progress_api_update_history(payload jsonb)
RETURNS jsonb
LANGUAGE SQL
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  WITH sanitized_entries AS MATERIALIZED (
    SELECT public.sanitize_user_progress_api_update_meta(entry.value) AS value
    FROM jsonb_array_elements(
      CASE
        WHEN jsonb_typeof(payload) = 'array' THEN payload
        ELSE '[]'::jsonb
      END
    ) AS entry(value)
  ),
  deduped_entries AS (
    SELECT DISTINCT ON (value->>'id') value
    FROM sanitized_entries
    WHERE value IS NOT NULL
    ORDER BY value->>'id', ((value->>'at')::bigint) DESC
  ),
  ordered_entries AS (
    SELECT value
    FROM deduped_entries
    ORDER BY ((value->>'at')::bigint) DESC
    LIMIT 50
  )
  SELECT COALESCE(jsonb_agg(value), '[]'::jsonb)
  FROM ordered_entries;
$$;
