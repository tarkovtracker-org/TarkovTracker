BEGIN;
CREATE OR REPLACE FUNCTION private.seasonal_tracking_open()
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT true $$;

-- Honest Review is already active in all three modes. Give each patch a fresh
-- pre-activation row so no earlier write can normalize the collision for it.
SELECT plan(42);
CREATE TEMP TABLE patches AS
WITH cases(label, old_id, real_id, use_old, patch, expected) AS (
  VALUES
    ('canonical count keeps a newer placeholder uncheck',
     '{"complete":false,"count":0,"timestamp":20}', '{"complete":true,"count":5,"timestamp":10}',
     false, '{"count":2,"timestamp":30}', '{"complete":false,"count":2,"timestamp":30}'),
    ('old client count keeps a newer canonical uncheck',
     '{"complete":true,"count":5,"timestamp":10}', '{"complete":false,"count":0,"timestamp":20}',
     true, '{"count":2,"timestamp":30}', '{"complete":false,"count":2,"timestamp":30}'),
    ('canonical uncheck keeps the reduced placeholder count',
     '{"complete":true,"count":1,"timestamp":20}', '{"complete":true,"count":5,"timestamp":10}',
     false, '{"complete":false,"timestamp":30}', '{"complete":false,"count":1,"timestamp":30}'),
    ('old client completion keeps the canonical zero',
     '{"complete":false,"count":5,"timestamp":10}', '{"complete":false,"count":0,"timestamp":20}',
     true, '{"complete":true,"timestamp":30}', '{"complete":true,"count":0,"timestamp":30}'),
    ('equal stored clocks prefer canonical fields',
     '{"complete":true,"timestamp":20}', '{"complete":false,"timestamp":20}',
     true, '{"count":0,"timestamp":30}', '{"complete":false,"count":0,"timestamp":30}'),
    ('unknown placeholder clock prefers canonical fields',
     '{"complete":true}', '{"complete":false,"timestamp":20}',
     true, '{"count":1,"timestamp":30}', '{"complete":false,"count":1,"timestamp":30}'),
    ('unknown canonical clock still beats an old client',
     '{"complete":true,"count":5,"timestamp":10}', '{"complete":false,"count":0}',
     true, '{"count":1,"timestamp":30}', '{"complete":false,"count":0}'),
    ('stale canonical update loses to newer placeholder',
     '{"complete":false,"count":0,"timestamp":20}', '{"complete":true,"count":5,"timestamp":10}',
     false, '{"count":3,"timestamp":15}', '{"complete":false,"count":0,"timestamp":20}'),
    ('equal incoming placeholder clock cannot replace canonical',
     '{"complete":false,"count":0,"timestamp":10}', '{"complete":true,"count":2,"timestamp":20}',
     true, '{"complete":false,"timestamp":20}', '{"complete":true,"count":2,"timestamp":20}'),
    ('newer completion survives a canonical count decrease',
     '{"complete":true,"count":5,"timestamp":20}', '{"complete":false,"count":1,"timestamp":10}',
     false, '{"count":0,"timestamp":30}', '{"complete":true,"count":0,"timestamp":30}'),
    ('paired patches keep the submitted placeholder count',
     '{"count":5,"timestamp":10}', '{"complete":false,"timestamp":20}',
     NULL, '{"placeholder_honest_review_obj01":{"count":2,"timestamp":30},
             "6a7640eeb85e5647f3dac115":{"complete":true,"timestamp":40}}',
     '{"complete":true,"count":2,"timestamp":40}'),
    ('paired patches keep the submitted canonical uncheck',
     '{"count":5,"timestamp":10}', '{"complete":true,"timestamp":20}',
     NULL, '{"placeholder_honest_review_obj01":{"count":2,"timestamp":40},
             "6a7640eeb85e5647f3dac115":{"complete":false,"timestamp":30}}',
     '{"complete":false,"count":2,"timestamp":40}'),
    ('both explicit fields replace stored values',
     '{"complete":true,"count":5,"timestamp":20}', '{"complete":true,"count":4,"timestamp":10}',
     false, '{"complete":false,"count":0,"timestamp":30}', '{"complete":false,"count":0,"timestamp":30}')
)
SELECT gen_random_uuid() AS uid, mode, label,
  jsonb_build_object('level', 1, 'taskCompletions',
    '{"placeholder_honest_review":{"complete":true,"timestamp":10},
      "6a764077161e4b45b101566e":{"complete":false,"timestamp":20},
      "unrelated":{"complete":true}}'::jsonb,
    'taskObjectives', jsonb_build_object(
      'placeholder_honest_review_obj01', old_id::jsonb, '6a7640eeb85e5647f3dac115', real_id::jsonb,
      'unrelated', '{"count":7}'::jsonb)) AS recorded,
  CASE WHEN use_old IS NULL THEN patch::jsonb
    ELSE jsonb_build_object(CASE WHEN use_old THEN 'placeholder_honest_review_obj01'
      ELSE '6a7640eeb85e5647f3dac115' END, patch::jsonb)
  END AS update_map,
  expected::jsonb AS expected
FROM cases CROSS JOIN unnest(ARRAY['pvp','pve','seasonal']) AS mode;

INSERT INTO auth.users(id, email) SELECT uid, uid::text || '@example.invalid' FROM patches;
INSERT INTO public.user_progress(user_id) SELECT uid FROM patches ON CONFLICT DO NOTHING;
ALTER TABLE public.user_game_mode_progress DISABLE TRIGGER reconcile_task_identities_insert;
INSERT INTO public.user_game_mode_progress(user_id, game_mode, season_number, progress_data)
SELECT uid, mode, CASE WHEN mode = 'seasonal' THEN private.active_season_number() ELSE 0 END,
  recorded FROM patches;
ALTER TABLE public.user_game_mode_progress ENABLE TRIGGER reconcile_task_identities_insert;

INSERT INTO public.user_prestige_runs(user_id, mode, prestige_from, prestige_to, archived_progress, summary)
SELECT uid, mode, 0, 1, recorded, '{"completedTasks":2,"completedObjectives":1}'
FROM patches WHERE mode = 'pve' AND label = 'canonical count keeps a newer placeholder uncheck';

SELECT public.merge_progress_data(uid, mode || '_data', NULL, update_map, NULL) FROM patches;
SELECT is(
  (SELECT jsonb_build_array(progress_data->'taskObjectives', progress_data->'taskCompletions')
   FROM public.user_game_mode_progress WHERE user_id = uid AND game_mode = mode),
  jsonb_build_array(jsonb_build_object('6a7640eeb85e5647f3dac115', expected,
    'unrelated', '{"count":7}'::jsonb),
    '{"6a764077161e4b45b101566e":{"complete":false,"timestamp":20},"unrelated":{"complete":true}}'::jsonb),
  mode || ' ' || label
) FROM patches;
SELECT is(
  (SELECT count(*) FROM public.team_member_mode_summary s JOIN patches p
    ON s.user_id = p.uid AND s.game_mode = p.mode WHERE s.tasks_completed = 1),
  39::bigint, 'team counts retain only the unrelated completion across all patches'
);
SELECT is(
  (SELECT summary FROM public.prestige_run_history JOIN patches ON user_id = uid),
  '{"completedTasks":1,"failedTasks":0,"completedObjectives":0}'::jsonb,
  'prestige projections retain the pre-patch uncheck'
);
SELECT is(
  (SELECT archived_progress FROM public.user_prestige_runs JOIN patches ON user_id = uid),
  (SELECT recorded FROM patches WHERE mode = 'pve' AND label = 'canonical count keeps a newer placeholder uncheck'),
  'API updates leave the recorded archive intact'
);
SELECT * FROM finish();
ROLLBACK;
