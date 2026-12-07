BEGIN;
SELECT plan(26);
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
SELECT is((SELECT expires_at FROM public.active_season_supporter_passes), now() + interval '2160 hours',
  'unknown season end uses the finite guaranteed deadline');
UPDATE public.season_supporter_passes SET paid_at = now() - interval '91 days',
  discord_reconciled_at = now() - interval '90 days';
SELECT is((SELECT count(*) FROM public.pending_season_pass_discord_sync()), 1::bigint,
  'an open-ended season still queues Discord reconciliation when the pass expires');
UPDATE public.season_supporter_passes SET paid_at = now();
UPDATE public.season_supporter_pass_windows SET ends_at = now() + interval '120 days' WHERE season = 2;
SELECT is((SELECT expires_at FROM public.active_season_supporter_passes), now() + interval '120 days', 'longer season extends access');
SELECT ok(NOT has_function_privilege('authenticated', 'public.advance_season_supporter_pass(uuid,text,text,text,timestamptz)', 'EXECUTE'),
  'authenticated clients cannot grant access');
SELECT ok(NOT has_function_privilege('anon', 'public.advance_season_supporter_pass(uuid,text,text,text,timestamptz)', 'EXECUTE'),
  'anonymous clients cannot grant access');
SELECT ok(has_function_privilege('service_role', 'public.advance_season_supporter_pass(uuid,text,text,text,timestamptz)', 'EXECUTE'),
  'the billing service can grant confirmed access');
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
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 0::bigint,
  'the refunded buyer loses active access');
SELECT is((SELECT count(*) FROM public.supporter_entitlements
  WHERE user_id = '00000000-0000-0000-0000-000000000e01' AND tier = 'timmy'), 0::bigint,
  'refund removes the effective Timmy entitlement');
CREATE TEMP TABLE orphan_fixture AS
  SELECT (public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e02', 2, 'price_fixture')).attempt_id AS attempt;
SELECT public.advance_season_supporter_pass((SELECT attempt FROM orphan_fixture), 'processing', 'cs_orphan');
SELECT public.disqualify_supporter_account('00000000-0000-0000-0000-000000000e02', 'ch_denied');
SELECT public.advance_season_supporter_pass((SELECT attempt FROM orphan_fixture), 'paid', 'cs_orphan', 'pi_orphan', now());
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 0::bigint,
  'account-level disqualification blocks pass-only access');
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000000e02';
SELECT is((SELECT user_id FROM public.season_supporter_passes WHERE attempt_id = (SELECT attempt FROM orphan_fixture)),
  NULL::uuid, 'a detached receipt carries no account ID');
UPDATE public.season_supporter_passes SET state = 'processing', stripe_payment_id = NULL, paid_at = NULL
WHERE attempt_id = (SELECT attempt FROM orphan_fixture);
SELECT public.advance_season_supporter_pass((SELECT attempt FROM orphan_fixture), 'paid', 'cs_orphan', 'pi_orphan', now());
SELECT is((SELECT state FROM public.season_supporter_passes WHERE attempt_id = (SELECT attempt FROM orphan_fixture)),
  'paid', 'a payment that settles after deletion still has a durable receipt');
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 0::bigint,
  'a detached paid receipt cannot grant access');
SELECT * FROM finish();
ROLLBACK;
