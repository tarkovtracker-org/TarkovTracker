BEGIN;
SELECT plan(13);

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-000000001302', 'saved-alias-owner@example.invalid'),
  ('00000000-0000-0000-0000-000000001303', 'saved-alias-other@example.invalid');

CREATE TEMP TABLE saved_alias_fixture AS
SELECT
  '00000000-0000-0000-0000-000000001302'::uuid AS owner_id,
  '{
    "level":20,
    "progressEpoch":1,
    "taskCompletions":{
      "placeholder_quest":{"complete":true,"timestamp":10},
      "111111111111111111111111":{"complete":false,"timestamp":30},
      "unrelated":{"complete":true,"timestamp":5}
    },
    "taskObjectives":{
      "placeholder_quest_obj1":{"complete":false,"count":2,"timestamp":31},
      "222222222222222222222222":{"complete":true,"count":8,"timestamp":20}
    }
  }'::jsonb AS recorded,
  '{"completedTasks":2,"completedObjectives":1,"failedTasks":0,"firstActionAt":5}'::jsonb AS original_summary;

INSERT INTO public.user_game_mode_progress(user_id, game_mode, season_number, progress_data)
SELECT owner_id, mode, 0, recorded FROM saved_alias_fixture CROSS JOIN (VALUES ('pvp'), ('pve')) modes(mode);

INSERT INTO public.user_game_mode_progress(user_id, game_mode, season_number, progress_data)
VALUES ('00000000-0000-0000-0000-000000001303', 'pvp', 0, '{}');

INSERT INTO public.user_prestige_runs(user_id, mode, prestige_from, prestige_to, archived_progress, summary)
SELECT owner_id, 'pvp', 0, 1, recorded, original_summary FROM saved_alias_fixture;

CREATE OR REPLACE FUNCTION private.progress_task_id_aliases()
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT '{
    "schemaVersion":1,"modes":{
      "regular":{
        "tasks":{"placeholder_quest":"111111111111111111111111"},
        "objectives":{"placeholder_quest_obj1":{"id":"222222222222222222222222","taskId":"111111111111111111111111"}}
      },
      "pve":{"tasks":{},"objectives":{}},
      "pvp-season":{"tasks":{},"objectives":{}}
    }
  }'::jsonb;
$$;

SELECT is(
  (SELECT tasks_completed FROM public.team_member_mode_summary
    WHERE user_id = (SELECT owner_id FROM saved_alias_fixture) AND game_mode = 'pvp'),
  1, 'team summary respects the newer uncheck under the canonical ID'
);
SELECT is(
  (SELECT tasks_completed FROM public.team_member_mode_summary
    WHERE user_id = (SELECT owner_id FROM saved_alias_fixture) AND game_mode = 'pve'),
  2, 'the PvE team summary does not borrow the PvP alias'
);

SELECT is(
  (SELECT tasks_completed FROM public.team_member_mode_summary
    WHERE user_id = '00000000-0000-0000-0000-000000001303' AND game_mode = 'pvp'),
  0, 'a visibility-only team row still returns zero tasks'
);

GRANT SELECT ON saved_alias_fixture TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', (SELECT owner_id::text FROM saved_alias_fixture), true);
SELECT lives_ok(
  $$SELECT public.archive_prestige_run_and_reset_progress(
    'pvp', 1, 2,
    (SELECT recorded FROM saved_alias_fixture), (SELECT original_summary FROM saved_alias_fixture),
    '2026-12-03T00:00:00Z', 'pvp', 1, NULL,
    '{"level":1,"progressEpoch":2,"prestigeLevel":2}', '{}'
  )$$,
  'old browser can still create a prestige archive and atomically reset progress'
);
RESET ROLE;

SELECT is(
  (SELECT jsonb_build_object(
    'level', progress_data->'level',
    'progressEpoch', progress_data->'progressEpoch',
    'taskCompletions', progress_data->'taskCompletions'
  ) FROM public.user_game_mode_progress
    WHERE user_id = (SELECT owner_id FROM saved_alias_fixture) AND game_mode = 'pvp' AND season_number = 0),
  '{"level":1,"progressEpoch":2,"taskCompletions":{}}'::jsonb,
  'prestige clears current quest progress and advances the reset epoch'
);
SELECT is(
  (SELECT archived_progress->'taskObjectives' FROM public.user_prestige_runs
    WHERE user_id = (SELECT owner_id FROM saved_alias_fixture) AND prestige_to = 2),
  '{"222222222222222222222222":{"complete":false,"count":2,"timestamp":31}}'::jsonb,
  'the new archive preserves the newer reduced objective count and its clock under the canonical ID'
);
SELECT is(
  (SELECT archived_progress->'taskCompletions'->'111111111111111111111111' FROM public.user_prestige_runs
    WHERE user_id = (SELECT owner_id FROM saved_alias_fixture) AND prestige_to = 2),
  '{"complete":false,"timestamp":30}'::jsonb,
  'the new archive keeps the newer canonical uncheck'
);
SELECT is(
  (SELECT summary FROM public.user_prestige_runs
    WHERE user_id = (SELECT owner_id FROM saved_alias_fixture) AND prestige_to = 2),
  '{"completedTasks":1,"completedObjectives":0,"failedTasks":0,"firstActionAt":5}'::jsonb,
  'the new summary counts canonical records and retains unrelated summary fields'
);
SELECT is(
  (SELECT archived_progress FROM public.user_prestige_runs
    WHERE user_id = (SELECT owner_id FROM saved_alias_fixture) AND prestige_to = 1),
  (SELECT recorded FROM saved_alias_fixture),
  'the old archive retains the recorded bytes'
);

SELECT ok(NOT has_table_privilege('anon', 'public.prestige_run_history', 'SELECT'),
  'anonymous callers cannot read prestige histories');
SELECT hasnt_column('public', 'prestige_run_history', 'archived_progress',
  'archive history returns no full progress payload');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', (SELECT owner_id::text FROM saved_alias_fixture), true);
SELECT is(
  (SELECT summary FROM public.prestige_run_history WHERE prestige_to = 1),
  '{"completedTasks":1,"completedObjectives":0,"failedTasks":0,"firstActionAt":5}'::jsonb,
  'an archive created before cutover presents canonical totals to its owner'
);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001303', true);
SELECT is((SELECT count(*) FROM public.prestige_run_history), 0::bigint,
  'an authenticated non-owner cannot read the projected history');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
