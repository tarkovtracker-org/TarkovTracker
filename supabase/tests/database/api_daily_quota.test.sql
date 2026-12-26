BEGIN;
SELECT plan(19);

-- Additive PostgREST contract for the disabled API quota experiment. Keep the
-- active gateway's existing api_gateway_surface.test.sql assertions unchanged
-- until the standalone API repository adopts this function.
SELECT is(
  (SELECT ROW(pg_get_function_arguments(p.oid), pg_get_function_result(p.oid),
      p.prosecdef, p.proretset, p.provolatile, p.proconfig)::text
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.consume_api_daily_quota(uuid,text,integer)')),
  ROW('p_user_id uuid, p_kind text, p_limit integer',
    'TABLE(allowed boolean, remaining integer, reset_at timestamp with time zone)',
    false, true, 'v'::"char", ARRAY['search_path=""'])::text,
  'the public invoker has the exact PostgREST RPC shape'
);
SELECT is(
  (SELECT ROW(p.prosecdef, p.proconfig)::text FROM pg_proc p
    WHERE p.oid = to_regprocedure('private.consume_api_daily_quota(uuid,text,integer)')),
  ROW(true, ARRAY['search_path=""'])::text,
  'the private implementation is a constrained definer'
);
SELECT is(
  (SELECT array_agg(has_function_privilege('service_role', signature, 'EXECUTE') ORDER BY signature)
    FROM unnest(ARRAY['public.consume_api_daily_quota(uuid,text,integer)',
      'private.consume_api_daily_quota(uuid,text,integer)']) signature),
  ARRAY[true, true], 'both RPC layers are callable by service_role'
);
SELECT ok(NOT EXISTS (
    SELECT 1 FROM unnest(ARRAY['anon', 'authenticated']) role_name
    CROSS JOIN unnest(ARRAY['public.consume_api_daily_quota(uuid,text,integer)',
      'private.consume_api_daily_quota(uuid,text,integer)']) signature
    WHERE has_function_privilege(role_name, signature, 'EXECUTE')
  ), 'neither RPC layer is callable by clients');
SELECT ok(NOT EXISTS (
    SELECT 1 FROM pg_proc p
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
    WHERE p.oid IN ('public.consume_api_daily_quota(uuid,text,integer)'::regprocedure,
      'private.consume_api_daily_quota(uuid,text,integer)'::regprocedure,
      'private.prune_api_daily_quota(integer)'::regprocedure)
      AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'
  ), 'PUBLIC cannot call the quota or maintenance functions');
SELECT ok(NOT has_function_privilege('service_role',
    'private.prune_api_daily_quota(integer)', 'EXECUTE'),
  'the quota caller cannot prune counters');
SELECT ok(NOT has_table_privilege('service_role', 'private.api_daily_quota', 'SELECT')
    AND NOT has_table_privilege('service_role', 'private.api_daily_quota', 'INSERT')
    AND NOT has_table_privilege('service_role', 'private.api_daily_quota', 'UPDATE')
    AND NOT has_table_privilege('service_role', 'private.api_daily_quota', 'DELETE'),
  'service_role can only reach quota data through the RPC');

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-000000180001', 'quota-a@example.invalid'),
  ('00000000-0000-4000-8000-000000180002', 'quota-b@example.invalid');

SET LOCAL TIME ZONE 'Pacific/Honolulu';
INSERT INTO private.api_daily_quota (utc_day, user_id, kind, used) VALUES
  ((now() AT TIME ZONE 'UTC')::date - 1, '00000000-0000-4000-8000-000000180001', 'read', 999),
  ((now() AT TIME ZONE 'UTC')::date - 2, '00000000-0000-4000-8000-000000180001', 'read', 999),
  ((now() AT TIME ZONE 'UTC')::date - 3, '00000000-0000-4000-8000-000000180002', 'read', 999);

SET LOCAL ROLE service_role;
SELECT results_eq(
  $$SELECT * FROM public.consume_api_daily_quota('00000000-0000-4000-8000-000000180001', 'read', 2)$$,
  $$SELECT true, 1, (((statement_timestamp() AT TIME ZONE 'UTC')::date + 1)
    ::timestamp AT TIME ZONE 'UTC')$$,
  'previous day does not carry forward, even under a non-UTC session'
);
SELECT results_eq(
  $$SELECT allowed, remaining FROM public.consume_api_daily_quota('00000000-0000-4000-8000-000000180001', 'read', 2)$$,
  $$VALUES (true, 0)$$, 'the final read is admitted'
);
SELECT results_eq(
  $$SELECT allowed, remaining FROM public.consume_api_daily_quota('00000000-0000-4000-8000-000000180001', 'read', 2)$$,
  $$VALUES (false, 0)$$, 'further reads are denied without consuming more quota'
);
SELECT results_eq(
  $$SELECT allowed, remaining FROM public.consume_api_daily_quota('00000000-0000-4000-8000-000000180001', 'read', 3)$$,
  $$VALUES (true, 0)$$, 'a tier increase admits one new unit'
);
SELECT results_eq(
  $$SELECT allowed, remaining FROM public.consume_api_daily_quota('00000000-0000-4000-8000-000000180001', 'read', 1)$$,
  $$VALUES (false, 0)$$, 'a tier decrease does not reset the counter'
);
SELECT results_eq(
  $$SELECT allowed, remaining FROM public.consume_api_daily_quota('00000000-0000-4000-8000-000000180001', 'write', 2)$$,
  $$VALUES (true, 1)$$, 'read and write counters are independent'
);
SELECT results_eq(
  $$SELECT allowed, remaining FROM public.consume_api_daily_quota('00000000-0000-4000-8000-000000180002', 'read', 2)$$,
  $$VALUES (true, 1)$$, 'accounts have independent counters'
);
SELECT throws_ok(
  $$SELECT * FROM public.consume_api_daily_quota('00000000-0000-4000-8000-000000180001', 'unknown', 2)$$,
  '22023', 'invalid quota input', 'the RPC rejects unsupported quota kinds'
);
RESET ROLE;

SELECT is(private.prune_api_daily_quota(1), 1, 'cleanup is bounded to the requested batch');
SELECT is(private.prune_api_daily_quota(), 1, 'the next run drains remaining expired rows');
SELECT is((SELECT count(*)::integer FROM private.api_daily_quota), 4,
  'cleanup retains today and yesterday');

DELETE FROM auth.users WHERE id = '00000000-0000-4000-8000-000000180001';
SELECT is((SELECT count(*)::integer FROM private.api_daily_quota
    WHERE user_id = '00000000-0000-4000-8000-000000180001'), 0,
  'deleting the account also deletes its counters');

SELECT * FROM finish();
ROLLBACK;
