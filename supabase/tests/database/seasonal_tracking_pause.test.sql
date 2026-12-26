BEGIN;

-- Exercise the between-seasons contract inside this test transaction.
CREATE OR REPLACE FUNCTION private.seasonal_tracking_open()
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT false $$;

SELECT plan(18);
SELECT set_config('test.pause_season', private.active_season_number()::text, true);

INSERT INTO auth.users (id, email)
VALUES ('00000000-0000-0000-0000-000000000771', 'seasonal-pause@example.invalid');

INSERT INTO public.supporters (user_id, type, status)
VALUES ('00000000-0000-0000-0000-000000000771', 'subscription', 'active');

-- Seed a historical row as it existed before the migration. Ordinary writes use the live guard.
ALTER TABLE public.user_game_mode_progress DISABLE TRIGGER guard_seasonal_tracking_write;
INSERT INTO public.user_game_mode_progress (user_id, game_mode, season_number, progress_data, profile_public)
VALUES ('00000000-0000-0000-0000-000000000771', 'seasonal', private.active_season_number(), '{"level":18}', true);
ALTER TABLE public.user_game_mode_progress ENABLE TRIGGER guard_seasonal_tracking_write;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000771', true);
SELECT lives_ok($$SELECT public.sync_user_game_mode_progress(
  'seasonal', 1, NULL, '{"pvp":{"level":12},"pve":{"level":13},"seasonal":{"level":30}}', current_setting('test.pause_season')::smallint
)$$, 'a current-season browser can still sync a mixed payload');
SELECT lives_ok($$SELECT public.set_game_mode_profile_visibility('seasonal', current_setting('test.pause_season')::smallint, false)$$,
  'a player can make their archived Seasonal profile private');
SELECT throws_ok($$SELECT private.sync_user_game_mode_progress_impl(
  'pvp', 1, NULL, '{}', current_setting('test.pause_season')::smallint
)$$, '42501', 'permission denied for function sync_user_game_mode_progress_impl',
  'authenticated callers cannot invoke the implementation directly');
SELECT lives_ok($$SELECT public.sync_game_profile_progress(
  (public.add_game_profile('Alt', '2222')->'profile'->>'id')::uuid,
  1, '{"pve":{"level":15},"seasonal":{"level":30}}', current_setting('test.pause_season')::smallint
)$$, 'an old client can still sync a mixed extra-profile payload');
RESET ROLE;

SELECT is((SELECT current_game_mode FROM public.user_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000771'), 'pvp',
  'a saved Seasonal selection falls back to PvP');
SELECT throws_ok($$UPDATE public.user_game_mode_progress
  SET game_mode = 'pvp', season_number = 0
  WHERE user_id = '00000000-0000-0000-0000-000000000771' AND game_mode = 'seasonal'$$,
  'PT409', 'Seasonal tracking is paused', 'archived Seasonal rows cannot be rekeyed into PvP');
SELECT results_eq($$SELECT game_mode, progress_data->>'level' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000771' ORDER BY game_mode$$,
  $$VALUES ('pve', '13'), ('pvp', '12'), ('seasonal', '18')$$,
  'mixed legacy sync saves both permanent modes and preserves the archived payload');
SELECT is((SELECT profile_public FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000771' AND game_mode = 'seasonal'), false,
  'visibility changes apply without rewriting archived progress');
SELECT results_eq($$SELECT game_mode, progress_data->>'level'
  FROM public.user_profile_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000771' ORDER BY game_mode$$,
  $$VALUES ('pve', '15')$$, 'extra-profile sync skips the Seasonal entry');
SELECT throws_ok($$INSERT INTO private.stash_item_import_receipts (game_mode)
  VALUES ('seasonal')$$, 'PT409', 'Seasonal tracking is paused',
  'a Seasonal stash import cannot create a receipt during the pause');

SET LOCAL ROLE service_role;
SELECT throws_ok($$SELECT public.merge_progress_data(
  '00000000-0000-0000-0000-000000000771', 'seasonal_data', NULL, NULL, '{"level":31}'
)$$, 'PT409', 'Seasonal tracking is paused', 'the old API RPC rejects a Seasonal write');
SELECT lives_ok($$SELECT public.merge_progress_data(
  '00000000-0000-0000-0000-000000000771', 'pvp_data', NULL, NULL, '{"level":31}'
)$$, 'the same API RPC still accepts a PvP write');
SELECT lives_ok($$SELECT public.merge_progress_data(
  '00000000-0000-0000-0000-000000000771', 'pve_data', NULL, NULL, '{"level":32}'
)$$, 'the same API RPC still accepts a PvE write');
RESET ROLE;

DELETE FROM public.user_game_mode_progress
WHERE user_id = '00000000-0000-0000-0000-000000000771' AND game_mode = 'seasonal';
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.sync_user_game_mode_progress(
  'seasonal', 1, NULL, '{"seasonal":{"level":30}}', current_setting('test.pause_season')::smallint
)$$, 'a current-season browser can still sync after cleanup');
SELECT lives_ok($$SELECT public.set_game_mode_profile_visibility('seasonal', current_setting('test.pause_season')::smallint, false)$$,
  'making an absent Seasonal profile private is idempotent');
SELECT throws_ok($$SELECT public.set_game_mode_profile_visibility('seasonal', current_setting('test.pause_season')::smallint, true)$$,
  'PT409', 'Seasonal tracking is paused', 'publishing an absent profile cannot create a Seasonal row');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT throws_ok($$SELECT public.merge_progress_data(
  '00000000-0000-0000-0000-000000000771', 'seasonal_data', NULL, NULL, '{"level":31}'
)$$, 'PT409', 'Seasonal tracking is paused', 'the old API RPC cannot recreate a purged row');
RESET ROLE;
SELECT is((SELECT count(*) FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000771' AND game_mode = 'seasonal'), 0::bigint,
  'the old browser and API left the purged row absent');

SELECT * FROM finish();
ROLLBACK;
