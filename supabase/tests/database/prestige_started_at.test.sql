BEGIN;
SELECT plan(10);
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-000000000894', 'prestige-started-at@example.invalid');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000894', true);

SELECT is(
  public.sanitize_user_progress_mode_data('{"prestigeStartedAt":1764950400123.9}')->'prestigeStartedAt',
  '1764950400123'::jsonb,
  'the sanitizer keeps a whole-millisecond prestige start time'
);
SELECT is(
  public.sanitize_user_progress_mode_data('{"prestigeStartedAt":-5}')->'prestigeStartedAt',
  '0'::jsonb,
  'negative prestige start times clamp to the explicit unset value'
);
SELECT is(
  public.sanitize_user_progress_mode_data('{"prestigeStartedAt":1e30}')->'prestigeStartedAt',
  '9007199254740991'::jsonb,
  'oversized prestige start times clamp to the safe integer range'
);
SELECT ok(
  NOT public.sanitize_user_progress_mode_data('{"prestigeStartedAt":"soon"}') ? 'prestigeStartedAt',
  'non-numeric prestige start times are dropped'
);
SELECT ok(
  NOT public.sanitize_user_progress_mode_data('{"level":3}') ? 'prestigeStartedAt',
  'progress without a prestige start time stays without one'
);

SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":10,"prestigeLevel":1,"prestigeStartedAt":1764950400000}}',
  private.active_season_number());
SELECT is((SELECT progress_data->'prestigeStartedAt' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000894' AND game_mode = 'pvp'),
  '1764950400000'::jsonb, 'a sync stores the prestige start time');

SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":11,"prestigeLevel":1}}', private.active_season_number());
SELECT is((SELECT progress_data->'prestigeStartedAt' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000894' AND game_mode = 'pvp'),
  '1764950400000'::jsonb, 'an older client that omits the key keeps the stored start time');

SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":11,"prestigeLevel":1,"prestigeStartedAt":0}}', private.active_season_number());
SELECT is((SELECT progress_data->'prestigeStartedAt' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000894' AND game_mode = 'pvp'),
  '0'::jsonb, 'a current client can clear the start time');

SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":11,"prestigeLevel":1,"prestigeStartedAt":1764950400000}}',
  private.active_season_number());
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":1,"prestigeLevel":2,"progressEpoch":1,"prestigeStartedAt":1765036800000}}',
  private.active_season_number());
SELECT is((SELECT progress_data->'prestigeStartedAt' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000894' AND game_mode = 'pvp'),
  '1765036800000'::jsonb, 'a prestige reset replaces the start time with the new run');

SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":20,"prestigeLevel":1,"progressEpoch":0,"prestigeStartedAt":1764950400000}}',
  private.active_season_number());
SELECT is((SELECT progress_data->'prestigeStartedAt' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000894' AND game_mode = 'pvp'),
  '1765036800000'::jsonb, 'a stale pre-reset device cannot restore the previous run start time');

SELECT * FROM finish();
ROLLBACK;
