BEGIN;
SELECT plan(21);

SELECT has_table('private', 'pages_rate_limit_windows', 'Pages quota storage is private');
SELECT ok(c.relrowsecurity, 'private table enables RLS')
  FROM pg_class AS c WHERE c.oid = 'private.pages_rate_limit_windows'::regclass;
SELECT ok(NOT has_table_privilege('service_role', 'private.pages_rate_limit_windows', 'SELECT'),
  'service role cannot read raw counter rows');
SELECT ok(NOT has_table_privilege('authenticated', 'private.pages_rate_limit_windows', 'SELECT'),
  'signed-in clients cannot read quota rows');
SELECT ok(NOT has_function_privilege('anon',
  'public.consume_pages_quota(text,text,integer,integer)', 'EXECUTE'),
  'anonymous cannot invoke public wrapper');
SELECT ok(NOT has_function_privilege('authenticated',
  'public.consume_pages_quota(text,text,integer,integer)', 'EXECUTE'),
  'signed-in clients cannot invoke public wrapper');
SELECT ok(NOT has_function_privilege('authenticated',
  'private.consume_pages_quota(text,text,integer,integer)', 'EXECUTE'),
  'signed-in clients cannot bypass wrapper');
SELECT ok(NOT has_function_privilege('service_role',
  'private.prune_expired_pages_quota(integer)', 'EXECUTE'),
  'gateway role cannot prune counters');
SELECT ok(has_function_privilege('service_role',
  'public.consume_pages_quota(text,text,integer,integer)', 'EXECUTE'),
  'service role can invoke wrapper');
SELECT ok(NOT p.prosecdef, 'public wrapper is security invoker')
  FROM pg_proc AS p WHERE p.oid = 'public.consume_pages_quota(text,text,integer,integer)'::regprocedure;

CREATE TEMP TABLE first_verdict (reset_at timestamptz);
GRANT SELECT, INSERT ON first_verdict TO service_role;
SET LOCAL ROLE service_role;
WITH first AS MATERIALIZED (
  SELECT * FROM public.consume_pages_quota('shared-profile-rate', repeat('a', 64), 2, 60)
), saved AS (
  INSERT INTO first_verdict SELECT reset_at FROM first RETURNING reset_at
)
SELECT ok(first.allowed AND first.remaining = 1 AND saved.reset_at > now() + interval '59 seconds',
  'first service-role call starts a rolling minute and consumes one slot')
  FROM first CROSS JOIN saved;
SELECT ok(v.allowed AND v.remaining = 0 AND v.reset_at = f.reset_at,
  'second call consumes the last slot without extending the window')
  FROM public.consume_pages_quota('shared-profile-rate', repeat('a', 64), 2, 60) AS v
  CROSS JOIN first_verdict AS f;
SELECT ok(NOT v.allowed AND v.remaining = 0 AND v.reset_at = f.reset_at,
  'third call is denied with the same reset')
  FROM public.consume_pages_quota('shared-profile-rate', repeat('a', 64), 2, 60) AS v
  CROSS JOIN first_verdict AS f;
SELECT ok(v.allowed AND v.remaining = 1 AND v.reset_at > now() + interval '3599 seconds',
  'a distinct scope takes a fresh rolling hour')
  FROM public.consume_pages_quota('tarkov-dev-profile-hourly-rate', repeat('a', 64), 2, 3600) AS v;
SELECT ok(v.allowed AND v.remaining = 1, 'a distinct subject has independent capacity')
  FROM public.consume_pages_quota('shared-profile-rate', repeat('b', 64), 2, 60) AS v;
SELECT throws_ok(
  $$SELECT * FROM public.consume_pages_quota('shared-profile-rate', '192.0.2.5', 2, 60)$$,
  '22023', 'invalid Pages limiter input', 'raw addresses are rejected'
);
RESET ROLE;

UPDATE private.pages_rate_limit_windows SET reset_at = clock_timestamp() - interval '1 second'
  WHERE scope = 'shared-profile-rate' AND subject_key = repeat('a', 64);
SET LOCAL ROLE service_role;
SELECT ok(v.allowed AND v.remaining = 1, 'expired counters start fresh')
  FROM public.consume_pages_quota('shared-profile-rate', repeat('a', 64), 2, 60) AS v;
RESET ROLE;

INSERT INTO private.pages_rate_limit_windows VALUES
  ('cleanup', repeat('c', 64), 1, 60, clock_timestamp() - interval '3 seconds'),
  ('cleanup', repeat('d', 64), 1, 60, clock_timestamp() - interval '2 seconds'),
  ('cleanup', repeat('e', 64), 1, 60, clock_timestamp() + interval '1 hour');
SELECT is(private.prune_expired_pages_quota(1), 1, 'maintenance removes no more than the batch size');
SELECT ok(NOT EXISTS (SELECT 1 FROM private.pages_rate_limit_windows WHERE scope = 'cleanup'
  AND subject_key = repeat('c', 64)), 'maintenance begins with the oldest expiration');
SELECT is(private.prune_expired_pages_quota(2), 1, 'maintenance leaves live counters');
SELECT ok(EXISTS (SELECT 1 FROM private.pages_rate_limit_windows WHERE scope = 'cleanup'
  AND subject_key = repeat('e', 64)), 'live counter survives cleanup');

SELECT * FROM finish();
ROLLBACK;
