-- Same token and tier result as authenticate_api_token, plus the account's usage for the current
-- UTC day. record_api_gateway_accounting already keeps those counters for every request, so the
-- gateway can check its daily quota without a separate Durable Object call or another RPC.
-- Usage is summed over every token of the account, including deleted ones, because quotas belong
-- to the account and rotating a token must not reset them.
-- MATERIALIZED keeps the token lookup to one evaluation.
CREATE FUNCTION public.authenticate_api_token_v2(p_token_hash text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH auth AS MATERIALIZED (
    SELECT public.authenticate_api_token(p_token_hash) AS result,
      (now() AT TIME ZONE 'utc')::date AS today
  )
  SELECT auth.result || jsonb_build_object(
    'usage_day', auth.today, 'daily_reads', used.reads, 'daily_writes', used.writes
  )
  FROM auth
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(u.reads), 0) AS reads, coalesce(sum(u.writes), 0) AS writes
    FROM public.api_usage_daily u
    WHERE u.user_id = (auth.result->>'user_id')::uuid AND u.day = auth.today
  ) used;
$$;

REVOKE EXECUTE ON FUNCTION public.authenticate_api_token_v2(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.authenticate_api_token_v2(text) TO service_role;
NOTIFY pgrst, 'reload schema';
