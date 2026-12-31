BEGIN;
SELECT plan(23);
INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-4000-8000-000000000711','legacy@example.invalid'),
 ('00000000-0000-4000-8000-000000000712','capped@example.invalid'),
 ('00000000-0000-4000-8000-000000000713','admin@example.invalid');
INSERT INTO public.user_system(user_id,is_admin) VALUES ('00000000-0000-4000-8000-000000000713',true)
ON CONFLICT(user_id) DO UPDATE SET is_admin=true;
INSERT INTO public.season_supporter_pass_windows VALUES(2,now()-interval '400 days',null);
SELECT public.reserve_season_supporter_pass('00000000-0000-4000-8000-000000000711',2,'price_old');
INSERT INTO public.capped_pass_prices VALUES ('price_new');
SET LOCAL ROLE service_role;
SELECT is((public.reserve_capped_season_supporter_pass('00000000-0000-4000-8000-000000000712',2,'price_unknown')).attempt_id,null::uuid,'no unregistered price');
SELECT is((public.reserve_capped_season_supporter_pass('00000000-0000-4000-8000-000000000711',2,'price_new')).capped,false,'in-flight checkout stays legacy');
SELECT public.reserve_season_supporter_pass('00000000-0000-4000-8000-000000000712',2,'price_old');
UPDATE public.season_supporter_passes SET state='failed' WHERE stripe_price_id='price_old' AND user_id='00000000-0000-4000-8000-000000000712';
SELECT is((public.reserve_capped_season_supporter_pass('00000000-0000-4000-8000-000000000712',2,'price_new')).capped,true,'failed attempt retries on new terms');
UPDATE public.season_supporter_passes SET state='paid',paid_at=now(),stripe_payment_id='pi_'||user_id;
SELECT is((SELECT count(*) FROM public.season_pass_reviews),0::bigint,'no premature admin alert');
SELECT is((SELECT expires_at FROM public.active_season_supporter_passes WHERE cap_at IS NOT NULL),now()+interval '8760 hours','unknown end capped');
UPDATE public.season_supporter_pass_windows SET ends_at=now()+interval '10 days';
SELECT is((SELECT expires_at FROM public.active_season_supporter_passes WHERE cap_at IS NOT NULL),now()+interval '2160 hours','90 day floor');
UPDATE public.season_supporter_pass_windows SET ends_at=now()+interval '180 days';
SELECT is((SELECT expires_at FROM public.active_season_supporter_passes WHERE cap_at IS NOT NULL),now()+interval '180 days','ordinary wipe');
UPDATE public.season_supporter_pass_windows SET ends_at=now()+interval '600 days';
SELECT is((SELECT expires_at FROM public.active_season_supporter_passes WHERE cap_at IS NOT NULL),now()+interval '8760 hours','long wipe capped');
UPDATE public.season_supporter_pass_windows SET ends_at=NULL;
UPDATE public.season_supporter_passes SET paid_at=now()-interval '8760 hours';
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes),1::bigint,'only legacy stays active at day 365');
SELECT is((SELECT expires_at FROM public.active_season_supporter_passes),null::timestamptz,'legacy keeps original open end');
UPDATE public.season_supporter_passes SET paid_at=now()-interval '7200 hours' WHERE capped;
SELECT is((SELECT count(*) FROM public.season_pass_reviews),1::bigint,'admin sees nine-month warning');
SELECT is(public.extend_season_pass('00000000-0000-4000-8000-000000000711','00000000-0000-4000-8000-000000000712',now()+interval '1560 hours',30,'test'),null::timestamptz,'non-admin denied');
SELECT is(public.extend_season_pass('00000000-0000-4000-8000-000000000713','00000000-0000-4000-8000-000000000712',now()+interval '1560 hours',366,'test'),null::timestamptz,'unbounded extension denied');
SELECT is(public.extend_season_pass('00000000-0000-4000-8000-000000000713','00000000-0000-4000-8000-000000000712',now()+interval '1560 hours',30,'test'),now()+interval '2280 hours','finite admin extension');
SELECT is(public.extend_season_pass('00000000-0000-4000-8000-000000000713','00000000-0000-4000-8000-000000000712',now()+interval '1560 hours',30,'test'),null::timestamptz,'duplicate does not stack');
RESET ROLE;
SELECT is((SELECT count(*) FROM private.season_pass_extensions),1::bigint,'extension audited once');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000712',true);
SELECT is((SELECT pass_cap_at FROM public.supporter_account_status),now()+interval '2280 hours','owner sees revised deadline');
SELECT ok(NOT has_function_privilege('authenticated','public.extend_season_pass(uuid,uuid,timestamptz,integer,text)','EXECUTE'),'no direct client extensions');
RESET ROLE;
UPDATE public.season_supporter_pass_windows SET ends_at=now()+interval '1 hour';
SELECT is((SELECT expires_at FROM public.active_season_supporter_passes WHERE cap_at IS NOT NULL),now()+interval '1 hour','extension respects earlier wipe end');
UPDATE public.season_supporter_passes SET state='revoked' WHERE capped;
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes WHERE cap_at IS NOT NULL),0::bigint,'refund wins');
-- Mirrors 20261229160000_set_season_two_pass_end.sql, which finds no window in this empty database.
PREPARE set_season_two_pass_end AS
UPDATE public.season_supporter_pass_windows
SET ends_at = private.active_season_ends_at()
WHERE season = 2
  AND ends_at IS NULL
  AND private.active_season_number() = 2;
UPDATE public.season_supporter_pass_windows SET ends_at=NULL WHERE season=2;
CREATE OR REPLACE FUNCTION private.active_season_number() RETURNS smallint
LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT 3::smallint $$;
EXECUTE set_season_two_pass_end;
SELECT is((SELECT ends_at FROM public.season_supporter_pass_windows WHERE season=2),NULL::timestamptz,'a later season cannot date the Season 2 pass');
CREATE OR REPLACE FUNCTION private.active_season_number() RETURNS smallint
LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT 2::smallint $$;
EXECUTE set_season_two_pass_end;
SELECT is((SELECT ends_at FROM public.season_supporter_pass_windows WHERE season=2),private.active_season_ends_at(),'an open pass window takes the season end');
UPDATE public.season_supporter_pass_windows SET ends_at=now()+interval '1 hour' WHERE season=2;
EXECUTE set_season_two_pass_end;
SELECT is((SELECT ends_at FROM public.season_supporter_pass_windows WHERE season=2),now()+interval '1 hour','a recorded pass end is kept');
SELECT * FROM finish();
ROLLBACK;
