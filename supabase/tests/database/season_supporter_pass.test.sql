BEGIN;
SELECT plan(16);
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-000000000e01', 'pass-test@example.invalid'),
  ('00000000-0000-0000-0000-000000000e02', 'pass-other@example.invalid');
SELECT is(
  (public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e01', 2, 'price_fixture')).attempt_id,
  NULL::uuid, 'no sales until an official window is configured'
);
INSERT INTO public.season_supporter_pass_windows VALUES (2, now() - interval '1 day', NULL);
CREATE TEMP TABLE pass_fixture AS
  SELECT (public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e01', 2, 'price_fixture')).attempt_id AS attempt;
SELECT isnt((SELECT attempt FROM pass_fixture), NULL::uuid, 'sale reserves a Checkout attempt');
SELECT is(
  (public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e01', 2, 'price_fixture')).attempt_id,
  (SELECT attempt FROM pass_fixture), 'reuses the reservation across clients'
);
SELECT is(
  public.advance_season_supporter_pass((SELECT attempt FROM pass_fixture), 'processing', 'cs_fixture'),
  '00000000-0000-0000-0000-000000000e01'::uuid, 'pending payment is recorded'
);
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 0::bigint, 'no pending access');
SELECT is(
  public.advance_season_supporter_pass((SELECT attempt FROM pass_fixture), 'paid', 'cs_fixture', 'pi_fixture', now()),
  '00000000-0000-0000-0000-000000000e01'::uuid, 'confirmed payment grants the pass'
);
SELECT is((SELECT tier FROM public.supporter_entitlements WHERE user_id = '00000000-0000-0000-0000-000000000e01'),
  'timmy', 'pass-only owner has effective Timmy access');
SELECT is((SELECT guaranteed_until FROM public.active_season_supporter_passes), now() + interval '2160 hours',
  'unknown season end still has a 90-day guarantee');
UPDATE public.season_supporter_pass_windows SET ends_at = now() + interval '120 days' WHERE season = 2;
SELECT is((SELECT expires_at FROM public.active_season_supporter_passes), now() + interval '120 days', 'longer season extends access');
SELECT ok(NOT has_function_privilege('authenticated', 'public.advance_season_supporter_pass(uuid,text,text,text,timestamptz)', 'EXECUTE'),
  'authenticated clients cannot grant access');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000e02', true);
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 0::bigint, 'another user cannot see the pass');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000e01', true);
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 1::bigint, 'the buyer can read the pass');
SELECT is((SELECT tier FROM public.supporter_entitlements), 'timmy', 'the buyer can read effective access');
RESET ROLE;
SELECT is(
  public.advance_season_supporter_pass((SELECT attempt FROM pass_fixture), 'revoked', NULL, 'pi_fixture'),
  '00000000-0000-0000-0000-000000000e01'::uuid, 'refund revokes only the pass'
);
SELECT is(
  public.advance_season_supporter_pass((SELECT attempt FROM pass_fixture), 'paid', 'cs_fixture', 'pi_fixture', now()),
  NULL::uuid, 'replayed success cannot restore refunded access'
);
SELECT is((SELECT count(*) FROM public.pending_season_pass_discord_sync()), 1::bigint,
  'a refund is queued for Discord reconciliation');
SELECT * FROM finish();
ROLLBACK;
