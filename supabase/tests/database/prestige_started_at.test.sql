BEGIN;
SELECT plan(12);
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-000000000894', 'prestige-started-at@example.invalid');

SELECT is(
  public.sanitize_user_progress_mode_data('{"prestigeStartedAt":1764950400123.9}')->'prestigeStartedAt',
  '1764950400123'::jsonb,
  'the sanitizer keeps a whole-millisecond prestige start time'
);
SELECT is(
  public.sanitize_user_progress_mode_data('{"prestigeStartedAt":-5}')->'prestigeStartedAt',
  '0'::jsonb,
  'negative prestige start times clamp to the unset value'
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

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000894', true);
SET LOCAL ROLE authenticated;
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":10,"prestigeLevel":1,"prestigeStartedAt":1764950400000}}', NULL);
RESET ROLE;
SELECT is((SELECT progress_data->'prestigeStartedAt' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000894' AND game_mode = 'pvp'),
  '1764950400000'::jsonb, 'a sync stores the prestige start time');

SET LOCAL ROLE authenticated;
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":11,"prestigeLevel":1}}', NULL);
RESET ROLE;
SELECT is((SELECT progress_data->'prestigeStartedAt' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000894' AND game_mode = 'pvp'),
  '1764950400000'::jsonb, 'an older client that omits the key keeps the stored start time');

SET LOCAL ROLE authenticated;
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":11,"prestigeLevel":1,"prestigeStartedAt":0}}', NULL);
RESET ROLE;
SELECT is((SELECT progress_data->'prestigeStartedAt' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000894' AND game_mode = 'pvp'),
  '1764950400000'::jsonb, 'an unset copy at the same prestige level cannot erase the start time');

SET LOCAL ROLE authenticated;
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":11,"prestigeLevel":1,"prestigeStartedAt":1764954000000}}', NULL);
RESET ROLE;
SELECT is((SELECT progress_data->'prestigeStartedAt' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000894' AND game_mode = 'pvp'),
  '1764954000000'::jsonb, 'an edited start time replaces the stored one');

SET LOCAL ROLE authenticated;
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":11,"prestigeLevel":2,"prestigeStartedAt":0}}', NULL);
RESET ROLE;
SELECT is((SELECT progress_data->'prestigeStartedAt' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000894' AND game_mode = 'pvp'),
  '0'::jsonb, 'a prestige level change without an archive unsets the start time');

SET LOCAL ROLE authenticated;
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":11,"prestigeLevel":2,"prestigeStartedAt":1765000000000}}', NULL);
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":11,"prestigeLevel":3}}', NULL);
RESET ROLE;
SELECT ok(
  NOT (SELECT progress_data FROM public.user_game_mode_progress
    WHERE user_id = '00000000-0000-0000-0000-000000000894' AND game_mode = 'pvp')
    ? 'prestigeStartedAt',
  'an older client changing the level does not inherit the previous level start time'
);

SET LOCAL ROLE authenticated;
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":1,"prestigeLevel":4,"progressEpoch":1,"prestigeStartedAt":1765036800000}}',
  NULL);
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"level":20,"prestigeLevel":3,"progressEpoch":0,"prestigeStartedAt":1764950400000}}',
  NULL);
RESET ROLE;
SELECT is((SELECT progress_data->'prestigeStartedAt' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000000894' AND game_mode = 'pvp'),
  '1765036800000'::jsonb, 'a stale pre-reset device cannot restore a previous run start time');

SELECT * FROM finish();
ROLLBACK;
