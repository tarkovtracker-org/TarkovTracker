BEGIN;

-- Additive schema only. No caller switch, traffic replay, or scheduled cleanup.
-- Rolling windows remain independent of the external API's UTC-day quotas.

CREATE TABLE private.pages_rate_limit_windows (
  scope text NOT NULL,
  subject_key text NOT NULL,
  used integer NOT NULL CHECK (used > 0),
  window_seconds integer NOT NULL CHECK (window_seconds > 0),
  reset_at timestamptz NOT NULL,
  PRIMARY KEY (scope, subject_key)
);
ALTER TABLE private.pages_rate_limit_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.pages_rate_limit_windows FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX pages_rate_limit_windows_expiry ON private.pages_rate_limit_windows (reset_at, scope, subject_key);

CREATE FUNCTION private.consume_pages_quota(
  p_scope text, p_subject_key text, p_limit integer, p_window_seconds integer
)
RETURNS TABLE (allowed boolean, remaining integer, reset_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  row_state private.pages_rate_limit_windows%ROWTYPE;
  checked_at timestamptz;
BEGIN
  -- Accept a bounded scope and only an already-pseudonymized key, never an IP.
  IF p_scope IS NULL OR p_scope !~ '^[a-z][a-z0-9-]{0,63}$'
    OR p_subject_key IS NULL OR p_subject_key !~ '^[0-9a-f]{64}$'
    OR p_limit IS NULL OR p_limit < 1
    OR p_window_seconds IS NULL OR p_window_seconds NOT BETWEEN 1 AND 3600 THEN
    RAISE EXCEPTION 'invalid Pages limiter input' USING ERRCODE = '22023';
  END IF;

  LOOP
    SELECT q.* INTO row_state FROM private.pages_rate_limit_windows AS q
    WHERE q.scope = p_scope AND q.subject_key = p_subject_key FOR UPDATE;
    checked_at := clock_timestamp();

    IF FOUND THEN
      IF checked_at >= row_state.reset_at OR p_window_seconds <> row_state.window_seconds THEN
        UPDATE private.pages_rate_limit_windows AS q
        SET used = 1, window_seconds = p_window_seconds,
          reset_at = checked_at + make_interval(secs => p_window_seconds)
        WHERE q.scope = p_scope AND q.subject_key = p_subject_key
        RETURNING q.* INTO row_state;
      ELSIF row_state.used >= p_limit THEN
        RETURN QUERY SELECT false, 0, row_state.reset_at;
        RETURN;
      ELSE
        UPDATE private.pages_rate_limit_windows AS q SET used = q.used + 1
        WHERE q.scope = p_scope AND q.subject_key = p_subject_key
        RETURNING q.* INTO row_state;
      END IF;
    ELSE
      INSERT INTO private.pages_rate_limit_windows AS q VALUES (
        p_scope, p_subject_key, 1, p_window_seconds,
        checked_at + make_interval(secs => p_window_seconds)
      )
      ON CONFLICT (scope, subject_key) DO NOTHING RETURNING q.* INTO row_state;
      -- Another first request created the row; lock and evaluate its window.
      IF NOT FOUND THEN CONTINUE; END IF;
    END IF;

    RETURN QUERY SELECT true, p_limit - row_state.used, row_state.reset_at;
    RETURN;
  END LOOP;
END;
$$;

CREATE FUNCTION private.prune_expired_pages_quota(p_batch integer DEFAULT 500)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  deleted integer;
  cutoff timestamptz := clock_timestamp();
BEGIN
  IF p_batch IS NULL OR p_batch NOT BETWEEN 1 AND 5000 THEN
    RAISE EXCEPTION 'invalid cleanup batch' USING ERRCODE = '22023';
  END IF;
  WITH expired AS MATERIALIZED (
    SELECT q.scope, q.subject_key FROM private.pages_rate_limit_windows AS q
    WHERE q.reset_at <= cutoff
    ORDER BY q.reset_at, q.scope, q.subject_key
    LIMIT p_batch
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM private.pages_rate_limit_windows AS q USING expired AS e
  WHERE (q.scope, q.subject_key) = (e.scope, e.subject_key);
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN deleted;
END;
$$;

CREATE FUNCTION public.consume_pages_quota(
  p_scope text, p_subject_key text, p_limit integer, p_window_seconds integer
)
RETURNS TABLE (allowed boolean, remaining integer, reset_at timestamptz)
LANGUAGE sql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT * FROM private.consume_pages_quota(p_scope, p_subject_key, p_limit, p_window_seconds);
$$;

REVOKE ALL ON FUNCTION private.consume_pages_quota(text, text, integer, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.consume_pages_quota(text, text, integer, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.prune_expired_pages_quota(integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.consume_pages_quota(text, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_pages_quota(text, text, integer, integer) TO service_role;

COMMIT;
