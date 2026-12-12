BEGIN;
SELECT plan(13);

SELECT is(
  public.sanitize_user_progress_mode_data(
    '{"skills":{"Strength":999999999999,"Endurance":-999999999999,"Health":12.75}}'::jsonb
  )->'skills',
  '{"Strength":51,"Endurance":0,"Health":12}'::jsonb,
  'skill values are clamped before conversion to integers'
);

SELECT is(
  public.sanitize_user_progress_mode_data('{"achievements":{
    "000000000000000000000001":{"complete":true,"timestamp":1797000000000,"extra":"drop"},
    "000000000000000000000002":{"complete":false,"timestamp":1797000000001},
    "000000000000000000000003":{"complete":true,"timestamp":"1797000000000"},
    "000000000000000000000004":{"complete":true,"timestamp":1797000000000.5},
    "000000000000000000000005":{"complete":true,"timestamp":9007199254740992},
    "000000000000000000000006":{"complete":"true","timestamp":1797000000000},
    "000000000000000000000007":{"complete":true,"timestamp":0},
    "00000000000000000000000A":{"complete":true,"timestamp":1797000000000},
    "__proto__":{"complete":true,"timestamp":1797000000000}
  }}'::jsonb)->'achievements',
  '{"000000000000000000000001":{"complete":true,"timestamp":1797000000000},
    "000000000000000000000002":{"complete":false,"timestamp":1797000000001}}'::jsonb,
  'only canonical achievement IDs and status fields survive sanitization'
);
SELECT is(
  public.sanitize_user_progress_mode_data('{"achievements":[]}'::jsonb)->'achievements',
  NULL::jsonb,
  'a non-object achievement collection is omitted'
);

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-000000009135', 'achievement-progress@example.invalid');
INSERT INTO public.supporters (user_id, type, status, expires_at) VALUES
  ('00000000-0000-0000-0000-000000009135', 'subscription', 'active', NULL);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000009135', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok($q$
  SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
    '{"pvp":{"achievements":{"000000000000000000000001":{"complete":true,"timestamp":1797000000000}}},
      "pve":{"achievements":{"000000000000000000000002":{"complete":true,"timestamp":1797000000000}}}}',
    NULL)
$q$, 'the normal sync RPC accepts achievement state');
SELECT is(
  (SELECT progress_data->'achievements' FROM public.user_game_mode_progress
    WHERE user_id = auth.uid() AND game_mode = 'pvp' AND season_number = 0),
  '{"000000000000000000000001":{"complete":true,"timestamp":1797000000000}}'::jsonb,
  'PvP completion reaches stored progress'
);
SELECT is(
  (SELECT progress_data->'achievements' FROM public.user_game_mode_progress
    WHERE user_id = auth.uid() AND game_mode = 'pve' AND season_number = 0),
  '{"000000000000000000000002":{"complete":true,"timestamp":1797000000000}}'::jsonb,
  'PvE completion stays separate from PvP'
);
SELECT lives_ok($q$
  SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
    '{"pvp":{"level":21}}', NULL)
$q$, 'an older client can still save');
SELECT is(
  (SELECT progress_data->'achievements' FROM public.user_game_mode_progress
    WHERE user_id = auth.uid() AND game_mode = 'pvp' AND season_number = 0
      AND progress_data->'level' = '21'::jsonb),
  '{"000000000000000000000001":{"complete":true,"timestamp":1797000000000}}'::jsonb,
  'an older client saves level 21 without erasing achievements'
);

SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"achievements":{"000000000000000000000001":{"complete":false,"timestamp":1797000000001}}}}', NULL);
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"achievements":{
    "000000000000000000000001":{"complete":true,"timestamp":1797000000000},
    "000000000000000000000003":{"complete":true,"timestamp":1797000000002}}}}', NULL);
SELECT is(
  (SELECT progress_data->'achievements' FROM public.user_game_mode_progress
    WHERE user_id = auth.uid() AND game_mode = 'pvp' AND season_number = 0),
  '{"000000000000000000000001":{"complete":false,"timestamp":1797000000001},
    "000000000000000000000003":{"complete":true,"timestamp":1797000000002}}'::jsonb,
  'newer unchecks survive stale saves and distinct IDs are combined'
);

SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"achievements":{"000000000000000000000001":{"complete":true,"timestamp":1797000000001}}}}', NULL);
SELECT is(
  (SELECT progress_data->'achievements'->'000000000000000000000001'->'complete'
    FROM public.user_game_mode_progress
    WHERE user_id = auth.uid() AND game_mode = 'pvp' AND season_number = 0),
  'true'::jsonb,
  'an incoming entry wins equal timestamps'
);

SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"progressEpoch":1}}', NULL);
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL,
  '{"pvp":{"achievements":{"000000000000000000000001":{"complete":true,"timestamp":1797000000003}}}}', NULL);
SELECT is(
  (SELECT progress_data->'achievements' FROM public.user_game_mode_progress
    WHERE user_id = auth.uid() AND game_mode = 'pvp' AND season_number = 0),
  NULL::jsonb,
  'a reset clears the collection and blocks writes from an older progress epoch'
);

CREATE TEMP TABLE achievement_profile AS
  SELECT (public.add_game_profile('Achievements', '9135')->'profile'->>'id')::uuid AS id;
SELECT lives_ok($q$
  SELECT public.sync_game_profile_progress((SELECT id FROM achievement_profile), 1,
    '{"pvp":{"achievements":{"000000000000000000000004":{"complete":true,"timestamp":1797000000000}}}}', NULL)
$q$, 'an additional profile can save an achievement');
SELECT is(
  (SELECT value->'progress_data'->'achievements' FROM jsonb_array_elements(
    public.get_game_profile_progress((SELECT id FROM achievement_profile))->'modes')
    WHERE value->>'game_mode' = 'pvp'),
  '{"000000000000000000000004":{"complete":true,"timestamp":1797000000000}}'::jsonb,
  'the additional profile can read its saved achievement'
);

SELECT * FROM finish();
ROLLBACK;
