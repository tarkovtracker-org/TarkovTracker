BEGIN;
SELECT plan(10);
SELECT ok(
  NOT has_function_privilege('anon', p.oid, 'EXECUTE')
    AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'),
  p.proname || ' denies browser roles'
)
FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN ('record_api_gateway_accounting', 'read_api_progress_v2');

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-00000000b001', 'accounting@example.invalid'),
  ('00000000-0000-0000-0000-00000000b002', 'other-account@example.invalid');
INSERT INTO public.api_tokens (token_id, user_id, token_hash, game_mode) VALUES
  ('00000000-0000-0000-0000-00000000b011', '00000000-0000-0000-0000-00000000b001', 'accounting-11', 'pvp');
INSERT INTO public.user_game_mode_progress (user_id, game_mode, season_number, progress_data)
VALUES ('00000000-0000-0000-0000-00000000b001', 'pvp', 0, '{"level":12}')
ON CONFLICT (user_id, game_mode, season_number) DO UPDATE SET progress_data = EXCLUDED.progress_data;
DELETE FROM public.user_preferences WHERE user_id = '00000000-0000-0000-0000-00000000b001';
SET LOCAL ROLE service_role;
SELECT public.record_api_gateway_accounting(
  '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b011'
);
SELECT public.record_api_gateway_accounting(
  '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b011',
  'free', 1, 0, 0, '  ' || repeat('a', 205), now(), 'GET /progress', 'questsync',
  200, 'read', 'counted', 1000, 999, (extract(epoch FROM now() + INTERVAL '1 hour') * 1000)::bigint
);
SELECT public.record_api_gateway_accounting(
  '00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-00000000b011',
  'free', 0, 1, 0, '  ', now() - INTERVAL '31 days', 'POST /progress/tasks', NULL,
  200, 'write', 'counted'
);
SELECT public.record_api_gateway_accounting(
  '00000000-0000-0000-0000-00000000b002', '00000000-0000-0000-0000-00000000b011',
  p_occurred_at => now(), p_endpoint => 'GET /progress', p_status => 200,
  p_kind => 'read', p_outcome => 'counted'
);
RESET ROLE;
SELECT is(usage_count, 4, 'one lifetime increment per call, including token-only calls')
FROM public.api_tokens WHERE token_id = '00000000-0000-0000-0000-00000000b011';
SELECT ok(reads = 1 AND writes = 1 AND throttled = 0, 'daily counts accumulate')
FROM public.api_usage_daily WHERE token_id = '00000000-0000-0000-0000-00000000b011';
SELECT is(user_agent::text, repeat('a', 200), 'trim, clamp and preserve the previous agent on blank input')
FROM public.api_usage_daily WHERE token_id = '00000000-0000-0000-0000-00000000b011';
SELECT is(count(*), 1::bigint, 'old timestamps and mismatched owners are not logged')
FROM private.api_request_activity WHERE token_id = '00000000-0000-0000-0000-00000000b011';

SET LOCAL ROLE service_role;
CREATE TEMP TABLE initial_read AS SELECT public.read_api_progress_v2(
  '00000000-0000-0000-0000-00000000b001', 'pvp', 0::smallint, NULL, NULL, NULL
) AS result;
SELECT ok(result @> '{"tasks_require_trader_levels":true,"unchanged":false}', 'missing preferences default true')
FROM initial_read;
SELECT ok(public.read_api_progress_v2(
  '00000000-0000-0000-0000-00000000b001', 'pvp', 0::smallint,
  result->>'revision', (result->>'game_edition')::integer, true
) @> '{"unchanged":true,"progress_data":null}', 'all matching validators omit progress') FROM initial_read;
RESET ROLE;
INSERT INTO public.user_preferences (user_id, tasks_require_trader_levels)
VALUES ('00000000-0000-0000-0000-00000000b001', false);
SET LOCAL ROLE service_role;
SELECT ok(public.read_api_progress_v2(
  '00000000-0000-0000-0000-00000000b001', 'pvp', 0::smallint,
  result->>'revision', (result->>'game_edition')::integer, true
) @> '{"unchanged":false,"tasks_require_trader_levels":false,"progress_data":{"level":12}}',
  'preference-only change returns full progress') FROM initial_read;
SELECT ok(public.read_api_progress_v2(
  '00000000-0000-0000-0000-00000000b001', 'pvp', 0::smallint,
  result->>'revision', (result->>'game_edition')::integer, false
) @> '{"unchanged":true,"tasks_require_trader_levels":false}', 'false is a valid validator') FROM initial_read;
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
