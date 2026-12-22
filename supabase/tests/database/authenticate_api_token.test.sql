BEGIN;
SELECT plan(11);

SELECT ok(NOT has_function_privilege('anon', 'public.authenticate_api_token(text)', 'EXECUTE'),
  'anonymous callers cannot authenticate tokens');
SELECT ok(NOT has_function_privilege('authenticated', 'public.authenticate_api_token(text)', 'EXECUTE'),
  'signed-in clients cannot look up other accounts');

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-00000000ab01', 'token-auth@example.invalid'),
  ('00000000-0000-0000-0000-00000000ab02', 'token-other@example.invalid');
INSERT INTO public.api_tokens (user_id, token_hash, game_mode, permissions, note) VALUES
  ('00000000-0000-0000-0000-00000000ab01', 'lookup-a', 'pvp', ARRAY['GP'], 'first'),
  ('00000000-0000-0000-0000-00000000ab02', 'lookup-b', 'pve', '{}', NULL);

SET LOCAL ROLE service_role;
SELECT is(public.authenticate_api_token('unknown'), NULL::jsonb, 'a miss is scalar null');
SELECT is(public.authenticate_api_token('lookup-a'), (
  SELECT to_jsonb(fields) FROM (
    SELECT token_id, user_id, permissions, game_mode, is_active, usage_count, last_used_at,
      created_at, expires_at, note, 'free'::text AS tier
    FROM public.api_tokens WHERE token_hash = 'lookup-a'
  ) fields
), 'exact flat response with nullable fields, no hash, and no entitlement');
RESET ROLE;

INSERT INTO public.supporters (user_id, type, status, tier, expires_at)
VALUES ('00000000-0000-0000-0000-00000000ab01', 'subscription', 'active', 'chad', NULL);
SET LOCAL ROLE service_role;
SELECT is(public.authenticate_api_token('lookup-a')->>'tier', 'chad', 'active without expiry');
SELECT is(public.authenticate_api_token('lookup-b')->>'tier', 'free', 'no cross-account tier');
RESET ROLE;

UPDATE public.supporters SET status = 'past_due' WHERE user_id = '00000000-0000-0000-0000-00000000ab01';
SELECT is(public.authenticate_api_token('lookup-a')->>'tier', 'free', 'past due needs an expiry');
UPDATE public.supporters SET expires_at = now() + interval '1 day'
WHERE user_id = '00000000-0000-0000-0000-00000000ab01';
SELECT is(public.authenticate_api_token('lookup-a')->>'tier', 'chad', 'past due within grace');
UPDATE public.supporters SET expires_at = now(), status = 'active'
WHERE user_id = '00000000-0000-0000-0000-00000000ab01';
SELECT is(public.authenticate_api_token('lookup-a')->>'tier', 'free', 'expires at the boundary');
UPDATE public.api_tokens SET is_active = false, expires_at = now() WHERE token_hash = 'lookup-a';
SELECT is(public.authenticate_api_token('lookup-a')->'is_active', 'false'::jsonb,
  'revocation immediately reaches the Worker');
SELECT is(public.authenticate_api_token('lookup-a')->'expires_at', to_jsonb(now()),
  'the Worker receives the token expiry independently of tier');
SELECT * FROM finish();
ROLLBACK;
