BEGIN;
SELECT plan(8);

SELECT ok(NOT has_function_privilege('anon', 'public.authenticate_api_token_v2(text)', 'EXECUTE'),
  'anonymous callers cannot authenticate tokens');
SELECT ok(NOT has_function_privilege('authenticated', 'public.authenticate_api_token_v2(text)', 'EXECUTE'),
  'signed-in clients cannot look up other accounts');

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-00000000ac01', 'usage-auth@example.invalid'),
  ('00000000-0000-0000-0000-00000000ac02', 'usage-other@example.invalid');
INSERT INTO public.api_tokens (user_id, token_hash, game_mode, permissions, note) VALUES
  ('00000000-0000-0000-0000-00000000ac01', 'usage-a', 'pvp', ARRAY['GP'], 'first'),
  ('00000000-0000-0000-0000-00000000ac01', 'usage-b', 'pve', ARRAY['GP'], 'second'),
  ('00000000-0000-0000-0000-00000000ac02', 'usage-c', 'pvp', ARRAY['GP'], NULL);

SET LOCAL ROLE service_role;
SELECT is(public.authenticate_api_token_v2('unknown'), NULL::jsonb, 'a miss is scalar null');
SELECT is(
  public.authenticate_api_token_v2('usage-a'),
  public.authenticate_api_token('usage-a') || jsonb_build_object(
    'usage_day', (now() AT TIME ZONE 'utc')::date, 'daily_reads', 0, 'daily_writes', 0
  ),
  'v1 fields plus zero usage before the first request of the day'
);

SELECT public.record_api_gateway_accounting(
  p_user_id => t.user_id, p_token_id => t.token_id, p_tier => 'free',
  p_reads => 1, p_writes => 0, p_throttled => 0
) FROM public.api_tokens t WHERE t.token_hash IN ('usage-a', 'usage-b', 'usage-c');
SELECT public.record_api_gateway_accounting(
  p_user_id => t.user_id, p_token_id => t.token_id, p_tier => 'free',
  p_reads => 0, p_writes => 1, p_throttled => 0
) FROM public.api_tokens t WHERE t.token_hash = 'usage-b';
SELECT public.record_api_gateway_accounting(
  p_user_id => t.user_id, p_token_id => t.token_id, p_tier => 'free',
  p_reads => 0, p_writes => 0, p_throttled => 1
) FROM public.api_tokens t WHERE t.token_hash = 'usage-a';
INSERT INTO public.api_usage_daily (user_id, token_id, day, reads, writes) VALUES
  ('00000000-0000-0000-0000-00000000ac01', 'deleted-token', (now() AT TIME ZONE 'utc')::date, 5, 2),
  ('00000000-0000-0000-0000-00000000ac01', 'deleted-token', (now() AT TIME ZONE 'utc')::date - 1, 90, 90);

SELECT is(public.authenticate_api_token_v2('usage-a')->'daily_reads', '7'::jsonb,
  'reads cover every token of the account, today only');
SELECT is(public.authenticate_api_token_v2('usage-a')->'daily_writes', '3'::jsonb,
  'writes cover every token of the account, today only');
SELECT is(public.authenticate_api_token_v2('usage-b')->'daily_reads', '7'::jsonb,
  'another token of the account sees the same usage');
SELECT is(public.authenticate_api_token_v2('usage-c')->'daily_reads', '1'::jsonb,
  'no cross-account usage');
SELECT * FROM finish();
ROLLBACK;
