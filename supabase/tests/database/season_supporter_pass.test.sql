BEGIN;
SELECT plan(72);
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-000000000e01', 'pass-test@example.invalid'),
  ('00000000-0000-0000-0000-000000000e02', 'pass-other@example.invalid');
SELECT is(
  (public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e01', 2, 'price_fixture')).attempt_id,
  NULL::uuid, 'no sales until an official window is configured'
);
SELECT is((public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e01', 2, NULL)).user_id,
  NULL::uuid, 'a closed sale rejects the lookup before a Price check');
INSERT INTO public.season_supporter_pass_windows VALUES (2, now() - interval '1 day', NULL);
SELECT is((public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e01', 2, NULL)).user_id,
  '00000000-0000-0000-0000-000000000e01'::uuid, 'an eligible buyer is returned without creating a receipt');
INSERT INTO public.discord_account_links (user_id,discord_user_id,discord_username)
VALUES ('00000000-0000-0000-0000-000000000e01','123456789012345678','test');
SELECT is((public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e01', 2, NULL)).attempt_id,
  NULL::uuid, 'checking an unvalidated Price cannot reserve a new attempt');
CREATE TEMP TABLE pass_fixture AS
  SELECT (public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e01', 2, 'price_fixture')).attempt_id AS attempt;
SELECT isnt((SELECT attempt FROM pass_fixture), NULL::uuid, 'sale reserves a Checkout attempt');
SELECT is((public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e01', 2, NULL)).attempt_id,
  (SELECT attempt FROM pass_fixture), 'lookup returns the existing reservation without changing its Price');
SELECT is(
  (public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e01', 2, 'price_fixture')).attempt_id,
  (SELECT attempt FROM pass_fixture), 'reuses the reservation across clients'
);
SELECT is(
  public.advance_season_supporter_pass((SELECT attempt FROM pass_fixture), 'processing', 'cs_fixture'),
  '00000000-0000-0000-0000-000000000e01'::uuid, 'pending payment is recorded'
);
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 0::bigint, 'no pending access');
SELECT throws_ok($$SELECT public.advance_season_supporter_pass(gen_random_uuid(), 'paid', 'cs_absent', 'pi_absent', now())$$,
  'P0001', 'unmatched_season_pass_payment', 'a paid webhook cannot acknowledge a missing receipt');
SELECT throws_ok($$SELECT public.advance_season_supporter_pass((SELECT attempt FROM pass_fixture), 'paid', 'cs_wrong', 'pi_wrong', now())$$,
  'P0001', 'unmatched_season_pass_payment', 'a different Checkout cannot settle the reserved attempt');
SELECT is(
  public.advance_season_supporter_pass((SELECT attempt FROM pass_fixture), 'paid', 'cs_fixture', 'pi_fixture', now()),
  '00000000-0000-0000-0000-000000000e01'::uuid, 'confirmed payment grants the pass'
);
SELECT is((SELECT tier FROM public.supporter_entitlements WHERE user_id = '00000000-0000-0000-0000-000000000e01'),
  'timmy', 'pass-only owner has effective Timmy access');
SELECT is((SELECT guaranteed_until FROM public.active_season_supporter_passes), now() + interval '2160 hours',
  'unknown season end still has a 90-day guarantee');
SELECT is((SELECT expires_at FROM public.active_season_supporter_passes), NULL::timestamptz,
  'unknown season end keeps access open');
SET LOCAL ROLE service_role;
CREATE TEMP TABLE claimed AS SELECT * FROM public.claim_season_pass_discord();
RESET ROLE;
SELECT is((SELECT tier FROM claimed), 'timmy', 'batch reads the effective grant');
SELECT is((SELECT count(*) FROM public.claim_season_pass_discord()), 0::bigint, 'a second runner cannot claim leased jobs');
CREATE FUNCTION pg_temp.ack(success boolean DEFAULT true) RETURNS integer LANGUAGE sql AS $$
  SELECT public.finish_season_pass_discord(jsonb_agg(to_jsonb(c) || jsonb_build_object('success', success))) FROM claimed c;
$$;
UPDATE private.season_pass_discord_jobs SET lease_until = now() - interval '1 second';
CREATE TEMP TABLE reclaimed AS SELECT * FROM public.claim_season_pass_discord();
SELECT isnt((SELECT claim_token FROM claimed), (SELECT claim_token FROM reclaimed),
  'abandoned job receives a fresh lease');
SELECT is(pg_temp.ack(), 0, 'stale completion does not requeue the current worker');
SELECT is((SELECT claim_token FROM private.season_pass_discord_jobs), (SELECT claim_token FROM reclaimed),
  'old acknowledgement cannot clear a newer lease');
TRUNCATE claimed;
INSERT INTO claimed SELECT * FROM reclaimed;
DELETE FROM public.discord_account_links WHERE user_id = '00000000-0000-0000-0000-000000000e01';
SELECT is(pg_temp.ack(), 1, 'unlink while granting cannot acknowledge stale access');
TRUNCATE claimed;
INSERT INTO claimed SELECT * FROM public.claim_season_pass_discord();
SELECT is((SELECT count(*) FROM claimed WHERE user_id IS NULL AND tier IS NULL), 1::bigint,
  'the old identity is queued for compensating removal');
SELECT is(pg_temp.ack(false), 0, 'Discord errors do not hot-loop');
SELECT ok((SELECT due_at > now() AND failures = 1 FROM private.season_pass_discord_jobs),
  'a failed cleanup has durable backoff');
INSERT INTO public.discord_account_links (user_id,discord_user_id,discord_username)
VALUES ('00000000-0000-0000-0000-000000000e01','123456789012345678','test');
TRUNCATE claimed;
INSERT INTO claimed SELECT * FROM public.claim_season_pass_discord();
SELECT is(pg_temp.ack(), 0, 'relink invalidates backoff and reconciles the latest grant');
SELECT is((SELECT count(*) FROM private.season_pass_discord_jobs), 0::bigint, 'open season needs no removal');
UPDATE public.season_supporter_passes SET paid_at = '2026-12-01 00:00Z';
SELECT is((SELECT count(*) FROM public.christmas_2026_badges), 1::bigint, 'December pass earns badge');
UPDATE public.season_supporter_passes SET paid_at = '2027-01-01 00:00Z';
SELECT is((SELECT count(*) FROM public.christmas_2026_badges), 0::bigint, 'January excluded');
UPDATE public.season_supporter_passes SET paid_at = now() - interval '91 days';
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 1::bigint, 'covered beyond day 90');
UPDATE public.season_supporter_passes SET paid_at = now();
UPDATE public.season_supporter_pass_windows SET ends_at = now() - interval '1 hour' WHERE season = 2;
INSERT INTO public.season_supporter_pass_windows VALUES (1, now() - interval '80 days', now() - interval '1 day');
INSERT INTO public.season_supporter_passes(user_id,season,stripe_price_id,stripe_payment_id,paid_at,state)
VALUES ('00000000-0000-0000-0000-000000000e01',1,'price_prior','pi_prior',now()-interval '60 days','paid');
TRUNCATE claimed;
INSERT INTO claimed SELECT * FROM public.claim_season_pass_discord();
SELECT is(pg_temp.ack(), 0, 'overlapping passes grant a single effective tier');
SELECT is((SELECT due_at FROM private.season_pass_discord_jobs), now() + interval '2160 hours',
  'overlapping passes wake only when the last pass expires');
DELETE FROM public.season_supporter_passes WHERE stripe_payment_id = 'pi_prior';
UPDATE public.season_supporter_passes SET paid_at = now() - interval '91 days';
TRUNCATE claimed;
INSERT INTO claimed SELECT * FROM public.claim_season_pass_discord();
SELECT is((SELECT count(*) FROM claimed WHERE tier IS NULL), 1::bigint, 'expired pass drops tier');
SELECT is(pg_temp.ack(), 0, 'expiry is acknowledged');
SELECT is((SELECT count(*) FROM private.season_pass_discord_jobs), 0::bigint, 'completed cleanup leaves the queue');
UPDATE public.season_supporter_pass_windows SET ends_at = now() + interval '120 days' WHERE season = 2;
TRUNCATE claimed;
INSERT INTO claimed SELECT * FROM public.claim_season_pass_discord();
SELECT is((SELECT tier FROM claimed), 'timmy', 'late window extension restores the Discord grant');
SELECT is(pg_temp.ack(), 0, 'extension is acknowledged');
SELECT is((SELECT due_at FROM private.season_pass_discord_jobs), now() + interval '120 days',
  'extension changes the scheduled expiry');
SELECT is((SELECT expires_at FROM public.active_season_supporter_passes), now() + interval '120 days', 'longer season extends access');
SELECT ok(NOT has_function_privilege('authenticated', 'public.advance_season_supporter_pass(uuid,text,text,text,timestamptz)', 'EXECUTE'),
  'authenticated clients cannot grant access');
SELECT ok(NOT has_function_privilege('anon', 'public.advance_season_supporter_pass(uuid,text,text,text,timestamptz)', 'EXECUTE'),
  'anonymous clients cannot grant access');
SELECT ok(has_function_privilege('service_role', 'public.advance_season_supporter_pass(uuid,text,text,text,timestamptz)', 'EXECUTE'),
  'the billing service can grant confirmed access');
SELECT ok(NOT has_function_privilege('authenticated','public.claim_season_pass_discord()','EXECUTE')
  AND NOT has_function_privilege('authenticated','public.finish_season_pass_discord(jsonb)','EXECUTE')
  AND NOT has_function_privilege('authenticated','public.release_stale_season_supporter_pass(uuid)','EXECUTE')
  AND NOT has_table_privilege('authenticated','public.detached_season_pass_receipts','SELECT')
  AND NOT has_table_privilege('authenticated','public.supporter_billing_entitlements','SELECT'),
  'only the service manages Checkout recovery, detached receipts, billing and Discord');
SELECT ok(EXISTS (SELECT FROM pg_publication_tables WHERE pubname='supabase_realtime'
  AND tablename='season_pass_notifications') AND NOT EXISTS (SELECT FROM pg_publication_tables
  WHERE pubname='supabase_realtime' AND tablename='season_supporter_passes'), 'only notifications are published');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000e02', true);
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 0::bigint, 'another user cannot see the pass');
SELECT is((SELECT count(*) FROM public.supporter_account_status), 0::bigint, 'account snapshot hides another buyer');
SELECT is((SELECT count(*) FROM public.season_pass_notifications), 0::bigint, 'notifications are private');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000e01', true);
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 1::bigint, 'the buyer can read the pass');
SELECT is((SELECT tier FROM public.supporter_entitlements), 'timmy', 'the buyer can read effective access');
SELECT is((SELECT count(*) FROM public.season_pass_notifications), 1::bigint, 'owner can receive updates');
SELECT ok((SELECT tier IS NULL AND season_pass_state='paid' AND pass_expires_at = now()+interval '120 days'
  FROM public.supporter_account_status), 'single read keeps pass-only billing empty');
RESET ROLE;
INSERT INTO public.supporters(user_id,type,status,tier,has_ever_supported,expires_at,stripe_subscription_id)
VALUES ('00000000-0000-0000-0000-000000000e01','subscription','active','chad',true,now()+interval '10 days','sub_with_pass');
TRUNCATE claimed;
INSERT INTO claimed SELECT * FROM public.claim_season_pass_discord();
SELECT is((SELECT tier FROM claimed), 'chad', 'billing added after pass activation updates the target');
SELECT is(pg_temp.ack(), 0, 'the higher billing tier is confirmed');
SELECT is((SELECT due_at FROM private.season_pass_discord_jobs), now()+interval '10 days',
  'wake at earlier Chad expiry to restore Timmy while the pass remains active');
UPDATE public.supporters SET one_time_tier='scav', one_time_remaining=interval '2 days'
  WHERE user_id='00000000-0000-0000-0000-000000000e01';
SELECT is((SELECT due_at FROM private.season_pass_discord_jobs), now(),
  'a prepaid credit update alone schedules a fresh role check');
UPDATE public.supporters SET tier='scav' WHERE user_id='00000000-0000-0000-0000-000000000e01';
SET LOCAL ROLE service_role;
SELECT is((SELECT tier FROM public.supporter_billing_entitlements WHERE user_id='00000000-0000-0000-0000-000000000e01'),
  'scav','refund source never borrows pass access');
SELECT is((SELECT tier FROM public.supporter_entitlements WHERE user_id='00000000-0000-0000-0000-000000000e01'),
  'timmy','effective tier still includes the pass');
RESET ROLE;
SELECT is(public.advance_season_supporter_pass((SELECT attempt FROM pass_fixture), 'revoked', NULL, 'pi_unrelated'),
  NULL::uuid, 'a different payment cannot revoke this receipt');
SELECT is((SELECT state FROM public.season_supporter_passes WHERE attempt_id=(SELECT attempt FROM pass_fixture)),
  'paid', 'a mismatched reversal leaves the receipt paid');
SELECT is(
  public.advance_season_supporter_pass((SELECT attempt FROM pass_fixture), 'revoked', NULL, 'pi_fixture'),
  '00000000-0000-0000-0000-000000000e01'::uuid, 'refund revokes only the pass'
);
SELECT is(
  public.advance_season_supporter_pass((SELECT attempt FROM pass_fixture), 'paid', 'cs_fixture', 'pi_fixture', now()),
  NULL::uuid, 'replayed success cannot restore refunded access'
);
SELECT is((SELECT tier FROM public.claim_season_pass_discord()), 'scav',
  'refund reconciles the real subscription tier');
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 0::bigint,
  'the refunded buyer loses active access');
SELECT is((SELECT count(*) FROM public.supporter_entitlements
  WHERE user_id = '00000000-0000-0000-0000-000000000e01' AND tier = 'timmy'), 0::bigint,
  'refund removes the effective Timmy entitlement');
CREATE TEMP TABLE orphan_fixture AS
  SELECT (public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e02', 2, 'price_fixture')).attempt_id AS attempt;
SELECT is(public.release_stale_season_supporter_pass((SELECT attempt FROM orphan_fixture)), NULL::uuid,
  'a new attempt is protected');
UPDATE public.season_supporter_passes SET created_at=now()-interval '25 hours' WHERE attempt_id=(SELECT attempt FROM orphan_fixture);
SELECT isnt(public.release_stale_season_supporter_pass((SELECT attempt FROM orphan_fixture)), NULL::uuid,
  'a verified empty stale attempt can be retired');
SELECT is((public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e02', 2, NULL)).attempt_id,
  NULL::uuid, 'lookup alone does not replace a failed reservation');
UPDATE orphan_fixture SET attempt =
  (public.reserve_season_supporter_pass('00000000-0000-0000-0000-000000000e02',2,'price_fixture')).attempt_id;
SELECT public.advance_season_supporter_pass((SELECT attempt FROM orphan_fixture), 'processing', 'cs_orphan');
UPDATE public.season_supporter_passes SET created_at=now()-interval '25 hours' WHERE attempt_id=(SELECT attempt FROM orphan_fixture);
SELECT is(public.release_stale_season_supporter_pass((SELECT attempt FROM orphan_fixture)), NULL::uuid,
  'an already bound session cannot be retired by stale recovery');
SELECT public.disqualify_supporter_account('00000000-0000-0000-0000-000000000e02', 'ch_denied');
SELECT public.advance_season_supporter_pass((SELECT attempt FROM orphan_fixture), 'paid', 'cs_orphan', 'pi_orphan', now());
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 0::bigint,
  'account-level disqualification blocks pass-only access');
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000000e02';
SELECT is((SELECT user_id FROM public.season_supporter_passes WHERE attempt_id = (SELECT attempt FROM orphan_fixture)),
  NULL::uuid, 'a detached receipt carries no account ID');
SELECT is((SELECT count(*) FROM public.detached_season_pass_receipts WHERE stripe_payment_id='pi_orphan'),
  1::bigint, 'operator queue retains an unresolved detached receipt');
UPDATE public.season_supporter_passes SET reviewed_at=now() WHERE stripe_payment_id='pi_orphan';
SELECT is((SELECT count(*) FROM public.detached_season_pass_receipts), 0::bigint, 'review closes the queue entry');
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 0::bigint,
  'a detached paid receipt cannot grant access');
SELECT * FROM finish();
ROLLBACK;
