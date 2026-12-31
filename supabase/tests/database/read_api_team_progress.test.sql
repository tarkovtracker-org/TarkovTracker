BEGIN;
CREATE OR REPLACE FUNCTION private.seasonal_tracking_open()
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT true $$;
SELECT plan(21);
SELECT is((SELECT ROW(proargnames, format_type(prorettype, NULL), proretset)::text
  FROM pg_proc WHERE oid = to_regprocedure('public.read_api_team_progress(uuid,text)')),
  ROW(ARRAY['p_user_id','p_game_mode'], 'jsonb', false)::text, 'scalar API gateway contract');
SELECT ok(NOT has_function_privilege('anon','public.read_api_team_progress(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('authenticated','public.read_api_team_progress(uuid,text)','EXECUTE')
  AND has_function_privilege('service_role','public.read_api_team_progress(uuid,text)','EXECUTE'),
  'only the service role may call the API snapshot');
INSERT INTO auth.users(id,email,raw_app_meta_data,raw_user_meta_data) VALUES
 ('00000000-0000-0000-0000-000000007101','owner@example.invalid','{"provider":"discord"}',
  '{"global_name":12,"username":"  ","name":"Legacy#1234"}'),
 ('00000000-0000-0000-0000-000000007102','friend@example.invalid','{"provider":"twitch"}',
  '{"preferred_username":"Friend","name":"Ignored","private":"secret"}'),
 ('00000000-0000-0000-0000-000000007103','other@example.invalid','{}','{}');
INSERT INTO public.teams(id,name,join_code,owner_id,game_mode) VALUES
 ('00000000-0000-0000-0000-000000007111','snapshot','snapshot','00000000-0000-0000-0000-000000007101','pvp');
INSERT INTO public.team_memberships(team_id,user_id,role,game_mode) VALUES
 ('00000000-0000-0000-0000-000000007111','00000000-0000-0000-0000-000000007102','member','pvp'),
 ('00000000-0000-0000-0000-000000007111','00000000-0000-0000-0000-000000007101','owner','pvp');
INSERT INTO public.user_game_mode_progress(user_id,game_mode,season_number,progress_data) VALUES
 ('00000000-0000-0000-0000-000000007101','pvp',0,'{"level":12}'),
 ('00000000-0000-0000-0000-000000007101','pve',0,'{"level":15}'),
 ('00000000-0000-0000-0000-000000007101','seasonal',public.get_active_season_number(),'{"level":18}')
ON CONFLICT (user_id,game_mode,season_number) DO UPDATE SET progress_data=excluded.progress_data;
DELETE FROM public.user_game_mode_progress WHERE user_id='00000000-0000-0000-0000-000000007102';
INSERT INTO public.user_progress(user_id,game_edition) VALUES ('00000000-0000-0000-0000-000000007102',4)
ON CONFLICT (user_id) DO UPDATE SET game_edition=excluded.game_edition;
CREATE FUNCTION pg_temp.snapshot(mode text DEFAULT 'pvp') RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT public.read_api_team_progress('00000000-0000-0000-0000-000000007101',mode);
$$;
GRANT EXECUTE ON FUNCTION pg_temp.snapshot(text) TO service_role;
SET LOCAL ROLE service_role;
SELECT is(pg_temp.snapshot('bad'), NULL::jsonb, 'invalid mode returns no result');
SELECT is(public.read_api_team_progress('00000000-0000-0000-0000-000000007109','pvp'), NULL::jsonb, 'missing caller');
-- Compare with the persisted payload: normalization triggers add default maps on write.
SELECT is(pg_temp.snapshot()->'members', jsonb_set('[
 {"user_id":"00000000-0000-0000-0000-000000007101","game_edition":1,"progress_data":{"level":12},"fallback_display_name":null},
 {"user_id":"00000000-0000-0000-0000-000000007102","game_edition":4,"progress_data":null,"fallback_display_name":null}
]'::jsonb, '{0,progress_data}', (SELECT progress_data FROM public.user_game_mode_progress
 WHERE user_id='00000000-0000-0000-0000-000000007101' AND game_mode='pvp' AND season_number=0)),
 'ordered allowlist, no login names, no raw metadata, edition survives missing progress');
SELECT is((SELECT jsonb_agg(m->'fallback_display_name') FROM jsonb_array_elements(
 public.read_api_team_progress('00000000-0000-0000-0000-000000007102','pvp')->'members') m),
 '[null,null]'::jsonb, 'a caller does not read their own login name either');
SELECT is(jsonb_array_length(pg_temp.snapshot('pve')->'members'),1,'other modes do not inherit PvP membership');
SELECT is(pg_temp.snapshot('pve')#>>'{members,0,progress_data,level}','15','PvE isolation');
SELECT is(pg_temp.snapshot('seasonal')#>>'{members,0,progress_data,level}','18','active season');
SELECT is(public.read_api_team_progress('00000000-0000-0000-0000-000000007103','pvp')#>'{members,0,fallback_display_name}',
 'null'::jsonb,'solo keeps the key but not the email local part');
SELECT matches(pg_temp.snapshot()->>'revision','^[0-9a-f]{32}$','opaque revision');
RESET ROLE;
CREATE TEMP TABLE revisions AS SELECT pg_temp.snapshot()->>'revision' AS rev;
SELECT is(pg_temp.snapshot()->>'revision',(SELECT rev FROM revisions),'stable repeated read');
SELECT isnt(public.read_api_team_progress('00000000-0000-0000-0000-000000007102','pvp')->>'revision',
 (SELECT rev FROM revisions),'same member list, different self');
UPDATE public.user_game_mode_progress SET progress_data='{"level":21}' WHERE game_mode='pve' AND user_id='00000000-0000-0000-0000-000000007101';
SELECT is(pg_temp.snapshot()->>'revision',(SELECT rev FROM revisions),'unrelated mode changes ignored');
UPDATE public.user_game_mode_progress SET progress_data='{"level":21}' WHERE game_mode='pvp' AND user_id='00000000-0000-0000-0000-000000007101';
SELECT isnt(pg_temp.snapshot()->>'revision',(SELECT rev FROM revisions),'progress changes revision');
UPDATE revisions SET rev=pg_temp.snapshot()->>'revision';
UPDATE public.user_progress SET game_edition=3 WHERE user_id='00000000-0000-0000-0000-000000007102';
SELECT isnt(pg_temp.snapshot()->>'revision',(SELECT rev FROM revisions),'edition changes revision');
UPDATE revisions SET rev=pg_temp.snapshot()->>'revision';
UPDATE auth.users SET raw_user_meta_data='{}' WHERE id='00000000-0000-0000-0000-000000007102';
SELECT is(pg_temp.snapshot()#>'{members,1,fallback_display_name}','null'::jsonb,'teammate email local part stays private');
SELECT is(pg_temp.snapshot()->>'revision',(SELECT rev FROM revisions),'teammate account name does not affect revision');
UPDATE auth.users SET raw_user_meta_data='{"global_name":"New name"}' WHERE id='00000000-0000-0000-0000-000000007101';
SELECT is(pg_temp.snapshot()->>'revision',(SELECT rev FROM revisions),'caller account name does not affect revision');
DELETE FROM public.team_memberships WHERE user_id='00000000-0000-0000-0000-000000007102' AND game_mode='pvp';
SELECT isnt(pg_temp.snapshot()->>'revision',(SELECT rev FROM revisions),'membership changes revision');
SELECT is(jsonb_array_length(pg_temp.snapshot()->'members'),1,'no removed teammate');
SELECT * FROM finish();
ROLLBACK;
