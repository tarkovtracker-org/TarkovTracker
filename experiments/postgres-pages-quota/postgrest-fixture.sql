-- Disposable adapter roles only. Never apply to a real project.
CREATE ROLE authenticator LOGIN NOINHERIT PASSWORD 'pages-quota-lab-only';
CREATE ROLE pages_lab_anon NOLOGIN;
CREATE ROLE pages_lab_limiter NOLOGIN;
GRANT pages_lab_anon, pages_lab_limiter TO authenticator;

GRANT USAGE ON SCHEMA pages_quota_lab TO pages_lab_limiter;
GRANT EXECUTE ON FUNCTION pages_quota_lab.consume(text, text, integer, integer)
  TO pages_lab_limiter;

CREATE FUNCTION public.consume_pages_quota(
  p_scope text, p_subject_key text, p_limit integer, p_window_seconds integer
)
RETURNS TABLE (allowed boolean, remaining integer, reset_at timestamptz)
LANGUAGE sql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT * FROM pages_quota_lab.consume(
    p_scope, p_subject_key, p_limit, p_window_seconds
  );
$$;

REVOKE ALL ON FUNCTION public.consume_pages_quota(text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_pages_quota(text, text, integer, integer)
  TO pages_lab_limiter;
