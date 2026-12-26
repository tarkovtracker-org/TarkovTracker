BEGIN;

CREATE TABLE private.api_daily_quota (
  utc_day date NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('read', 'write')),
  used integer NOT NULL CHECK (used > 0),
  PRIMARY KEY (utc_day, user_id, kind)
);
-- The day-leading primary key bounds retention scans. Account deletion needs
-- its own index so the foreign-key cascade does not scan all active accounts.
CREATE INDEX api_daily_quota_user_id_idx ON private.api_daily_quota (user_id);
ALTER TABLE private.api_daily_quota ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.api_daily_quota FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.consume_api_daily_quota(p_user_id uuid, p_kind text, p_limit integer)
RETURNS TABLE (allowed boolean, remaining integer, reset_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  today_utc date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
  used_now integer;
BEGIN
  IF p_user_id IS NULL OR p_kind IS NULL OR p_kind NOT IN ('read', 'write')
    OR p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'invalid quota input' USING ERRCODE = '22023';
  END IF;

  -- The conflict update locks the exact account/day/kind row and checks the
  -- caller's current tier under that lock. Denials do not increment the count.
  INSERT INTO private.api_daily_quota AS q (utc_day, user_id, kind, used)
  VALUES (today_utc, p_user_id, p_kind, 1)
  ON CONFLICT (utc_day, user_id, kind) DO UPDATE
    SET used = q.used + 1
    WHERE q.used < p_limit
  RETURNING q.used INTO used_now;

  RETURN QUERY SELECT used_now IS NOT NULL,
    COALESCE(p_limit - used_now, 0),
    (today_utc + 1)::timestamp AT TIME ZONE 'UTC';
END;
$$;

CREATE FUNCTION public.consume_api_daily_quota(p_user_id uuid, p_kind text, p_limit integer)
RETURNS TABLE (allowed boolean, remaining integer, reset_at timestamptz)
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$
  SELECT * FROM private.consume_api_daily_quota(p_user_id, p_kind, p_limit);
$$;

REVOKE ALL ON FUNCTION private.consume_api_daily_quota(uuid, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.consume_api_daily_quota(uuid, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.consume_api_daily_quota(uuid, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_api_daily_quota(uuid, text, integer) TO service_role;

-- Logical reset does not depend on cleanup. Keep today and yesterday and bound
-- the work per run (up to 120k expired rows per day, spread over hourly runs).
CREATE FUNCTION private.prune_api_daily_quota(p_batch_size integer DEFAULT 5000)
RETURNS integer
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$
  WITH expired AS (
    SELECT utc_day, user_id, kind
    FROM private.api_daily_quota
    WHERE utc_day < (statement_timestamp() AT TIME ZONE 'UTC')::date - 1
    ORDER BY utc_day, user_id, kind
    LIMIT GREATEST(1, LEAST(COALESCE(p_batch_size, 5000), 5000))
    FOR UPDATE SKIP LOCKED
  ), deleted AS (
    DELETE FROM private.api_daily_quota q USING expired e
    WHERE (q.utc_day, q.user_id, q.kind) = (e.utc_day, e.user_id, e.kind)
    RETURNING 1
  )
  SELECT count(*)::integer FROM deleted;
$$;
REVOKE ALL ON FUNCTION private.prune_api_daily_quota(integer)
  FROM PUBLIC, anon, authenticated, service_role;

SELECT cron.schedule(
  'api-daily-quota-retention',
  '37 * * * *',
  $job$SELECT private.prune_api_daily_quota()$job$
);

-- Additive schema only. The API Worker does not switch as part of this migration.
NOTIFY pgrst, 'reload schema';
COMMIT;
