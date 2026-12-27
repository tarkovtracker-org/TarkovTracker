BEGIN;
SELECT plan(9);

SELECT is(private.active_season_number(), 2::smallint,
  'the gate opens only after the active season advances to Season 2');
SELECT ok(private.seasonal_tracking_open(), 'Seasonal tracking is open');
SELECT ok(NOT has_function_privilege('authenticated', 'private.seasonal_tracking_open()', 'EXECUTE'),
  'reopening the gate keeps the function private');

INSERT INTO auth.users (id, email)
VALUES ('00000000-0000-0000-0000-000000000772', 'seasonal-open@example.invalid');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000772', true);
SELECT lives_ok($$SELECT public.sync_user_game_mode_progress(
  'seasonal', 1, NULL, '{"pvp":{"level":12},"pve":{"level":13},"seasonal":{"level":2}}', 2::smallint
)$$, 'a Season 2 browser can sync Seasonal progress');
RESET ROLE;
SELECT is((SELECT current_game_mode FROM public.user_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000772'), 'seasonal',
  'the Seasonal selection is saved');
SELECT results_eq($$SELECT season_number, progress_data->>'level' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000772' AND game_mode = 'seasonal'$$,
  $$VALUES (2::smallint, '2')$$, 'Seasonal progress is saved to the Season 2 row');

SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.sync_user_game_mode_progress(
  'pvp', 1, NULL, '{"pvp":{"level":14},"pve":{"level":15},"seasonal":{"level":40}}', 1::smallint
)$$, 'a browser still running Season 1 can sync');
RESET ROLE;
SELECT results_eq($$SELECT game_mode, progress_data->>'level' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000772' AND game_mode IN ('pvp', 'pve')
  ORDER BY game_mode$$, $$VALUES ('pve', '15'), ('pvp', '14')$$,
  'the Season 1 browser saves both permanent modes');
SELECT results_eq($$SELECT season_number, progress_data->>'level' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000772' AND game_mode = 'seasonal'$$,
  $$VALUES (2::smallint, '2')$$, 'the Season 1 browser cannot change Season 2 progress');

SELECT * FROM finish();
ROLLBACK;
