BEGIN;

-- Exercise the in-season contract inside this test transaction.
CREATE OR REPLACE FUNCTION private.seasonal_tracking_open()
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT true $$;

SELECT plan(55);
SELECT is(
  public.get_progress_task_id_aliases()->'modes'->mode,
  $light_aliases${
  "tasks": {
    "placeholder_honest_review": "6a764077161e4b45b101566e",
    "placeholder_to_the_light_trust_but_verify": "6a880acc9216d0f5aa078305",
    "placeholder_to_the_light_false_call": "6a880f5d9438980c42076efe",
    "placeholder_to_the_light_someone_called": "6a88270efbd24b6243010e6d",
    "placeholder_to_the_light_clip_their_wings": "6a8814d20d25ca7b2908e13e",
    "placeholder_to_the_light_fallen_bird": "6a884d69d35a46046d0e808a",
    "placeholder_to_the_light_dangerous_ambitions": "6a8819620d25ca7b2908e14d",
    "placeholder_to_the_light_bite_the_dust": "6a881bcf20dba6e9d70597a3",
    "placeholder_to_the_light_a_time_to_throw_stones": "6a8820cb1f2b560baf0408a1",
    "placeholder_to_the_light_a_time_to_gather_stones": "6a8852bc184783d23e047902",
    "placeholder_to_the_light_the_other_side": "6a88255e8636c03a2d09ba37"
  },
  "objectives": {
    "placeholder_honest_review_obj01": {"id": "6a7640eeb85e5647f3dac115", "taskId": "6a764077161e4b45b101566e"},
    "placeholder_honest_review_obj02": {"id": "6a76410f25ea8c8932a05eed", "taskId": "6a764077161e4b45b101566e"},
    "placeholder_honest_review_obj03": {"id": "6a764120b9eb5ecab9aec9de", "taskId": "6a764077161e4b45b101566e"},
    "placeholder_honest_review_obj04": {"id": "6a859783f08a23e0f6b74c8d", "taskId": "6a764077161e4b45b101566e"},
    "placeholder_honest_review_obj05": {"id": "6ab4e58f00619535bdfb9623", "taskId": "6a764077161e4b45b101566e"},
    "placeholder_to_the_light_trust_but_verify_obj01": {"id": "6a880bd44001082437c05d53", "taskId": "6a880acc9216d0f5aa078305"},
    "placeholder_to_the_light_trust_but_verify_obj02": {"id": "6a880c1633a2b62af22085cf", "taskId": "6a880acc9216d0f5aa078305"},
    "placeholder_to_the_light_false_call_obj01": {"id": "6a88103d0ee84846e1e5082e", "taskId": "6a880f5d9438980c42076efe"},
    "placeholder_to_the_light_false_call_obj02": {"id": "6a88104524e9ca5fd7e49390", "taskId": "6a880f5d9438980c42076efe"},
    "placeholder_to_the_light_false_call_obj03": {"id": "6a8811ef8bf6d40f4d233b16", "taskId": "6a880f5d9438980c42076efe"},
    "placeholder_to_the_light_false_call_obj04": {"id": "6a884c7b2b8b030e6ab462b8", "taskId": "6a880f5d9438980c42076efe"},
    "placeholder_to_the_light_someone_called_obj01": {"id": "6a8d558fab6e67b504260eb7", "taskId": "6a88270efbd24b6243010e6d"},
    "placeholder_to_the_light_clip_their_wings_obj01": {"id": "6a88159cbdede7eda07cc034", "taskId": "6a8814d20d25ca7b2908e13e"},
    "placeholder_to_the_light_clip_their_wings_obj02": {"id": "6a88198560482e63f34d17de", "taskId": "6a8814d20d25ca7b2908e13e"},
    "placeholder_to_the_light_clip_their_wings_obj03": {"id": "6a882dd21d79b3fd476e84ee", "taskId": "6a8814d20d25ca7b2908e13e"},
    "placeholder_to_the_light_clip_their_wings_obj04": {"id": "6a882f2172a90c8a1ce5a88c", "taskId": "6a8814d20d25ca7b2908e13e"},
    "placeholder_to_the_light_clip_their_wings_obj05": {"id": "6a882f6114e73e55ffe7d539", "taskId": "6a8814d20d25ca7b2908e13e"},
    "placeholder_to_the_light_clip_their_wings_obj06": {"id": "6a885119e48c1d77ffbc248d", "taskId": "6a8814d20d25ca7b2908e13e"},
    "placeholder_to_the_light_fallen_bird_obj01": {"id": "6a8d55b31114675d5bc5b78a", "taskId": "6a884d69d35a46046d0e808a"},
    "placeholder_to_the_light_dangerous_ambitions_obj01": {"id": "6a881ca757d0f3664a38b173", "taskId": "6a8819620d25ca7b2908e14d"},
    "placeholder_to_the_light_bite_the_dust_obj01": {"id": "6a881cff1a7c88e19404feef", "taskId": "6a881bcf20dba6e9d70597a3"},
    "placeholder_to_the_light_a_time_to_throw_stones_obj01": {"id": "6a882169d4e88560a8d502c4", "taskId": "6a8820cb1f2b560baf0408a1"},
    "placeholder_to_the_light_a_time_to_gather_stones_obj01": {"id": "6a8855a0d3d692d4e7cdc228", "taskId": "6a8852bc184783d23e047902"},
    "placeholder_to_the_light_the_other_side_obj01": {"id": "6a882691ba99684bb7ee794f", "taskId": "6a88255e8636c03a2d09ba37"},
    "placeholder_to_the_light_the_other_side_obj02": {"id": "6a8826a6bf5264603897739a", "taskId": "6a88255e8636c03a2d09ba37"},
    "placeholder_to_the_light_the_other_side_obj03": {"id": "6a8826b7496918fb7c186c54", "taskId": "6a88255e8636c03a2d09ba37"}
  }
}$light_aliases$::jsonb,
  mode || ' contains exactly the verified Honest Review and To the Light pairs'
) FROM unnest(ARRAY['regular', 'pvp-season']) AS mode;
SELECT is(
  public.get_progress_task_id_aliases()->'modes'->'pve',
  $pve_aliases${
  "tasks": {
    "placeholder_honest_review": "6a764077161e4b45b101566e",
    "placeholder_i_m_something_of_a_btr_myself": "6a76457a80a94c0cbf0b07ae",
    "placeholder_pay_the_fare": "6a8b8266f47489e5720a63b7",
    "placeholder_to_the_light_trust_but_verify": "6a880acc9216d0f5aa078305",
    "placeholder_to_the_light_false_call": "6a880f5d9438980c42076efe",
    "placeholder_to_the_light_someone_called": "6a88270efbd24b6243010e6d",
    "placeholder_to_the_light_clip_their_wings": "6a8814d20d25ca7b2908e13e",
    "placeholder_to_the_light_fallen_bird": "6a884d69d35a46046d0e808a",
    "placeholder_to_the_light_dangerous_ambitions": "6a8819620d25ca7b2908e14d",
    "placeholder_to_the_light_bite_the_dust": "6a881bcf20dba6e9d70597a3",
    "placeholder_to_the_light_a_time_to_throw_stones": "6a8820cb1f2b560baf0408a1",
    "placeholder_to_the_light_a_time_to_gather_stones": "6a8852bc184783d23e047902",
    "placeholder_to_the_light_the_other_side": "6a88255e8636c03a2d09ba37"
  },
  "objectives": {
    "placeholder_honest_review_obj01": {"id": "6a7640eeb85e5647f3dac115", "taskId": "6a764077161e4b45b101566e"},
    "placeholder_honest_review_obj02": {"id": "6a76410f25ea8c8932a05eed", "taskId": "6a764077161e4b45b101566e"},
    "placeholder_honest_review_obj03": {"id": "6a764120b9eb5ecab9aec9de", "taskId": "6a764077161e4b45b101566e"},
    "placeholder_honest_review_obj04": {"id": "6a859783f08a23e0f6b74c8d", "taskId": "6a764077161e4b45b101566e"},
    "placeholder_honest_review_obj05": {"id": "6ab4e58f00619535bdfb9623", "taskId": "6a764077161e4b45b101566e"},
    "placeholder_i_m_something_of_a_btr_myself_obj01": {"id": "6a76457a80a94c0cbf0b07b4", "taskId": "6a76457a80a94c0cbf0b07ae"},
    "placeholder_pay_the_fare_obj01": {"id": "6a8b85fd472a1ffa20ebc8ad", "taskId": "6a8b8266f47489e5720a63b7"},
    "placeholder_pay_the_fare_obj02": {"id": "6a8b86196df2936915f4992e", "taskId": "6a8b8266f47489e5720a63b7"},
    "placeholder_pay_the_fare_obj03": {"id": "6a8b86294804952e81f08998", "taskId": "6a8b8266f47489e5720a63b7"},
    "placeholder_pay_the_fare_obj04": {"id": "6a8b8645c56d6577d750b694", "taskId": "6a8b8266f47489e5720a63b7"},
    "placeholder_pay_the_fare_obj05": {"id": "6a8b868a95645f8bdf3cb6dc", "taskId": "6a8b8266f47489e5720a63b7"},
    "placeholder_pay_the_fare_obj06": {"id": "6a8b86a07a27f565f8332f4d", "taskId": "6a8b8266f47489e5720a63b7"},
    "placeholder_to_the_light_trust_but_verify_obj01": {"id": "6a880bd44001082437c05d53", "taskId": "6a880acc9216d0f5aa078305"},
    "placeholder_to_the_light_trust_but_verify_obj02": {"id": "6a880c1633a2b62af22085cf", "taskId": "6a880acc9216d0f5aa078305"},
    "placeholder_to_the_light_false_call_obj01": {"id": "6a88103d0ee84846e1e5082e", "taskId": "6a880f5d9438980c42076efe"},
    "placeholder_to_the_light_false_call_obj02": {"id": "6a88104524e9ca5fd7e49390", "taskId": "6a880f5d9438980c42076efe"},
    "placeholder_to_the_light_false_call_obj03": {"id": "6a8811ef8bf6d40f4d233b16", "taskId": "6a880f5d9438980c42076efe"},
    "placeholder_to_the_light_false_call_obj04": {"id": "6a884c7b2b8b030e6ab462b8", "taskId": "6a880f5d9438980c42076efe"},
    "placeholder_to_the_light_someone_called_obj01": {"id": "6a8d558fab6e67b504260eb7", "taskId": "6a88270efbd24b6243010e6d"},
    "placeholder_to_the_light_clip_their_wings_obj01": {"id": "6a88159cbdede7eda07cc034", "taskId": "6a8814d20d25ca7b2908e13e"},
    "placeholder_to_the_light_clip_their_wings_obj02": {"id": "6a88198560482e63f34d17de", "taskId": "6a8814d20d25ca7b2908e13e"},
    "placeholder_to_the_light_clip_their_wings_obj03": {"id": "6a882dd21d79b3fd476e84ee", "taskId": "6a8814d20d25ca7b2908e13e"},
    "placeholder_to_the_light_clip_their_wings_obj04": {"id": "6a882f2172a90c8a1ce5a88c", "taskId": "6a8814d20d25ca7b2908e13e"},
    "placeholder_to_the_light_clip_their_wings_obj05": {"id": "6a882f6114e73e55ffe7d539", "taskId": "6a8814d20d25ca7b2908e13e"},
    "placeholder_to_the_light_clip_their_wings_obj06": {"id": "6a885119e48c1d77ffbc248d", "taskId": "6a8814d20d25ca7b2908e13e"},
    "placeholder_to_the_light_fallen_bird_obj01": {"id": "6a8d55b31114675d5bc5b78a", "taskId": "6a884d69d35a46046d0e808a"},
    "placeholder_to_the_light_dangerous_ambitions_obj01": {"id": "6a881ca757d0f3664a38b173", "taskId": "6a8819620d25ca7b2908e14d"},
    "placeholder_to_the_light_bite_the_dust_obj01": {"id": "6a881cff1a7c88e19404feef", "taskId": "6a881bcf20dba6e9d70597a3"},
    "placeholder_to_the_light_a_time_to_throw_stones_obj01": {"id": "6a882169d4e88560a8d502c4", "taskId": "6a8820cb1f2b560baf0408a1"},
    "placeholder_to_the_light_a_time_to_gather_stones_obj01": {"id": "6a8855a0d3d692d4e7cdc228", "taskId": "6a8852bc184783d23e047902"},
    "placeholder_to_the_light_the_other_side_obj01": {"id": "6a882691ba99684bb7ee794f", "taskId": "6a88255e8636c03a2d09ba37"},
    "placeholder_to_the_light_the_other_side_obj02": {"id": "6a8826a6bf5264603897739a", "taskId": "6a88255e8636c03a2d09ba37"},
    "placeholder_to_the_light_the_other_side_obj03": {"id": "6a8826b7496918fb7c186c54", "taskId": "6a88255e8636c03a2d09ba37"}
  }
}$pve_aliases$::jsonb,
  'the released PvE manifest contains exactly the verified quest and objective pairs'
);
SELECT is(
  private.reconcile_task_identity_progress(
    '{"taskCompletions":{"placeholder_pay_the_fare":true}}'::jsonb, '{}'::jsonb,
    'pvp', public.get_progress_task_id_aliases()
  ),
  '{"taskCompletions":{"placeholder_pay_the_fare":true}}'::jsonb,
  'regular writes cannot borrow the PvE-only Pay the Fare alias'
);

-- Exercise the actual installed PvE manifest before substituting replay fixtures.
INSERT INTO auth.users(id, email)
VALUES ('00000000-0000-0000-0000-000000001325', 'pve-aliases@example.invalid');
INSERT INTO public.user_progress(user_id)
VALUES ('00000000-0000-0000-0000-000000001325') ON CONFLICT DO NOTHING;
INSERT INTO public.user_game_mode_progress(user_id, game_mode, season_number, progress_data)
VALUES (
  '00000000-0000-0000-0000-000000001325', 'pve', 0,
  '{"level":1,"taskCompletions":{"placeholder_pay_the_fare":{"complete":true,"timestamp":20}},
    "taskObjectives":{"placeholder_i_m_something_of_a_btr_myself_obj01":{"count":4,"timestamp":20},
       "placeholder_i_m_something_of_a_btr_myself_obj02":{"complete":true,"timestamp":20}}}'
);
SELECT is(
  (SELECT jsonb_build_object('taskCompletions', progress_data->'taskCompletions',
     'taskObjectives', progress_data->'taskObjectives')
   FROM public.user_game_mode_progress
   WHERE user_id = '00000000-0000-0000-0000-000000001325' AND game_mode = 'pve'),
  '{"taskCompletions":{"6a8b8266f47489e5720a63b7":{"complete":true,"timestamp":20}},
    "taskObjectives":{"6a76457a80a94c0cbf0b07b4":{"count":4,"timestamp":20},
       "placeholder_i_m_something_of_a_btr_myself_obj02":{"complete":true,"timestamp":20}}}'::jsonb,
  'PvE persistence canonicalizes proven pairs and retains the unmapped BTR report-back'
);
SELECT public.merge_progress_data(
  '00000000-0000-0000-0000-000000001325', 'pve_data',
  '{"placeholder_pay_the_fare":{"complete":false,"timestamp":10}}',
  '{"placeholder_i_m_something_of_a_btr_myself_obj01":{"count":0,"timestamp":30}}', NULL
);
SELECT is(
  (SELECT jsonb_build_object('taskCompletions', progress_data->'taskCompletions',
     'taskObjectives', progress_data->'taskObjectives')
   FROM public.user_game_mode_progress
   WHERE user_id = '00000000-0000-0000-0000-000000001325' AND game_mode = 'pve'),
  '{"taskCompletions":{"6a8b8266f47489e5720a63b7":{"complete":true,"timestamp":20}},
    "taskObjectives":{"6a76457a80a94c0cbf0b07b4":{"count":0,"timestamp":30},
       "placeholder_i_m_something_of_a_btr_myself_obj02":{"complete":true,"timestamp":20}}}'::jsonb,
  'PvE API accepts a newer count decrease and ignores a stale completion under retired IDs'
);
-- Model a row written before activation. Only skip the insert projection for this fixture.
CREATE TEMP TABLE regular_collision AS
SELECT '00000000-0000-0000-0000-000000001325'::uuid AS owner_id,
  '{"level":1,"taskCompletions":{
    "placeholder_to_the_light_false_call":{"complete":true,"timestamp":10},
    "6a880f5d9438980c42076efe":{"complete":true,"timestamp":20},
    "placeholder_to_the_light_trust_but_verify":{"complete":true,"timestamp":10},
    "6a880acc9216d0f5aa078305":{"complete":false,"timestamp":20},
    "unrelated":{"complete":false,"timestamp":5}},
    "taskObjectives":{
    "placeholder_to_the_light_false_call_obj01":{"complete":true,"count":5,"timestamp":10},
    "6a88103d0ee84846e1e5082e":{"complete":false,"count":0,"timestamp":20}}}'::jsonb AS recorded;
-- Start each patch from the same raw collision. The first write retires the alias.
INSERT INTO auth.users(id, email)
VALUES ('00000000-0000-0000-0000-000000001326', 'regular-old-client@example.invalid');
INSERT INTO public.user_progress(user_id)
VALUES ('00000000-0000-0000-0000-000000001326') ON CONFLICT DO NOTHING;
ALTER TABLE public.user_game_mode_progress DISABLE TRIGGER reconcile_task_identities_insert;
INSERT INTO public.user_game_mode_progress(user_id, game_mode, season_number, progress_data)
SELECT owner_id, 'pvp', 0, recorded FROM regular_collision
UNION ALL
SELECT '00000000-0000-0000-0000-000000001326', 'pvp', 0, recorded FROM regular_collision;
ALTER TABLE public.user_game_mode_progress ENABLE TRIGGER reconcile_task_identities_insert;
INSERT INTO public.user_prestige_runs(user_id, mode, prestige_from, prestige_to, archived_progress, summary)
SELECT owner_id, 'pvp', 0, 1, recorded, '{"completedTasks":3,"completedObjectives":1}'
FROM regular_collision;
SELECT is(
  (SELECT tasks_completed FROM public.team_member_mode_summary
   WHERE user_id = (SELECT owner_id FROM regular_collision) AND game_mode = 'pvp'),
  1, 'Regular team counts collapse duplicate completions and honor the newer uncheck'
);
SELECT is(
  (SELECT summary FROM public.prestige_run_history
   WHERE user_id = (SELECT owner_id FROM regular_collision) AND mode = 'pvp'),
  '{"completedTasks":1,"failedTasks":0,"completedObjectives":0}'::jsonb,
  'Regular prestige counts agree with team counts and exclude the unchecked objective'
);
SELECT public.merge_progress_data(
  (SELECT owner_id FROM regular_collision), 'pvp_data',
  '{"placeholder_to_the_light_trust_but_verify":{"complete":true,"timestamp":15}}',
  '{"6a88103d0ee84846e1e5082e":{"count":2,"timestamp":30}}', NULL
);
SELECT is(
  (SELECT jsonb_build_array(progress_data->'taskCompletions', progress_data->'taskObjectives')
   FROM public.user_game_mode_progress
   WHERE user_id = (SELECT owner_id FROM regular_collision) AND game_mode = 'pvp'),
  '[{"6a880f5d9438980c42076efe":{"complete":true,"timestamp":20},
     "6a880acc9216d0f5aa078305":{"complete":false,"timestamp":20},
     "unrelated":{"complete":false,"timestamp":5}},
    {"6a88103d0ee84846e1e5082e":{"complete":false,"count":2,"timestamp":30}}]'::jsonb,
  'Regular API canonicalizes both sides, rejects a stale recheck and accepts a newer count'
);

SELECT public.merge_progress_data(
  '00000000-0000-0000-0000-000000001326', 'pvp_data', NULL,
  '{"placeholder_to_the_light_false_call_obj01":{"count":2,"timestamp":30}}', NULL
);
SELECT is(
  (SELECT progress_data->'taskObjectives' FROM public.user_game_mode_progress
   WHERE user_id = '00000000-0000-0000-0000-000000001326' AND game_mode = 'pvp'),
  '{"6a88103d0ee84846e1e5082e":{"complete":false,"count":2,"timestamp":30}}'::jsonb,
  'Regular count-only patch under the retired False Call ID preserves the canonical uncheck'
);

-- A save that holds every To the Light placeholder, built from the recorded pairs.
CREATE TEMP TABLE to_the_light_save AS
WITH placeholder_ids AS (
  SELECT
    (SELECT jsonb_object_agg(key, jsonb_build_object('complete', true, 'timestamp', 20))
       FROM jsonb_each(public.get_progress_task_id_aliases()->'modes'->'pve'->'tasks')
      WHERE key LIKE 'placeholder_to_the_light_%') AS tasks,
    (SELECT jsonb_object_agg(key, jsonb_build_object('complete', true, 'count', 1, 'timestamp', 20))
       FROM jsonb_each(public.get_progress_task_id_aliases()->'modes'->'pve'->'objectives')
      WHERE key LIKE 'placeholder_to_the_light_%') AS objectives
)
SELECT jsonb_build_object('taskCompletions', tasks, 'taskObjectives', objectives) AS save
FROM placeholder_ids;
SELECT is(
  (SELECT ARRAY[
     (SELECT count(*)::int FROM jsonb_object_keys(result->'taskCompletions') k WHERE k ~ '^[0-9a-f]{24}$'),
     (SELECT count(*)::int FROM jsonb_object_keys(result->'taskCompletions') k),
     (SELECT count(*)::int FROM jsonb_object_keys(result->'taskObjectives') k WHERE k ~ '^[0-9a-f]{24}$'),
     (SELECT count(*)::int FROM jsonb_object_keys(result->'taskObjectives') k)]
   FROM (SELECT private.reconcile_task_identity_progress(save, '{}'::jsonb, mode, public.get_progress_task_id_aliases()) AS result
         FROM to_the_light_save) reconciled),
  ARRAY[10, 10, 21, 21],
  mode || ' moves all ten quests and 21 objectives without losing a mark'
) FROM unnest(ARRAY['pvp', 'pve', 'seasonal']) AS mode;
SELECT is(
  private.reconcile_task_identity_progress(
    '{"taskCompletions":{"placeholder_to_the_light_the_other_side":{"complete":true,"timestamp":30},
        "6a88255e8636c03a2d09ba37":{"complete":false,"timestamp":10}},
      "taskObjectives":{"placeholder_to_the_light_trust_but_verify_obj02":{"complete":true,"timestamp":10},
        "6a880c1633a2b62af22085cf":{"complete":false,"timestamp":20}}}'::jsonb,
    '{}'::jsonb, 'seasonal', public.get_progress_task_id_aliases()
  ),
  '{"taskCompletions":{"6a88255e8636c03a2d09ba37":{"complete":true,"timestamp":30}},
    "taskObjectives":{"6a880c1633a2b62af22085cf":{"complete":false,"timestamp":20}}}'::jsonb,
  'the newer mark wins when a player ticked both copies of a quest'
);
SELECT ok(NOT has_function_privilege('anon', 'public.get_progress_task_id_aliases()', 'EXECUTE'), 'anonymous cannot read the service RPC');
SELECT ok(NOT has_function_privilege('authenticated', 'public.get_progress_task_id_aliases()', 'EXECUTE'), 'browser cannot read the service RPC');
SELECT ok(NOT has_function_privilege('service_role', 'private.reconcile_task_identity_progress(jsonb,jsonb,text,jsonb)', 'EXECUTE'), 'service clients cannot supply trusted alias maps');
-- Simulate rows saved before the cutover inside this rollback-only transaction.
CREATE OR REPLACE FUNCTION private.progress_task_id_aliases()
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT '{"schemaVersion":1,"modes":{"regular":{"tasks":{},"objectives":{}},"pve":{"tasks":{},"objectives":{}},"pvp-season":{"tasks":{},"objectives":{}}}}'::jsonb;
$$;
-- Same immutable fixtures exported by API candidate 31576d1 (contracts 0.1.3).
CREATE TEMP TABLE identity_fixture (manifest jsonb, cases jsonb);
INSERT INTO identity_fixture VALUES
('{"schemaVersion":1,"modes":{"regular":{"tasks":{"placeholder_honest_review":"6a764077161e4b45b101566e"},"objectives":{"placeholder_honest_review_obj01":{"id":"6a7640eeb85e5647f3dac115","taskId":"6a764077161e4b45b101566e"},"placeholder_honest_review_obj02":{"id":"6a76410f25ea8c8932a05eed","taskId":"6a764077161e4b45b101566e"},"placeholder_honest_review_obj03":{"id":"6a764120b9eb5ecab9aec9de","taskId":"6a764077161e4b45b101566e"},"placeholder_honest_review_obj04":{"id":"6a859783f08a23e0f6b74c8d","taskId":"6a764077161e4b45b101566e"},"placeholder_honest_review_obj05":{"id":"6ab4e58f00619535bdfb9623","taskId":"6a764077161e4b45b101566e"}}},"pve":{"tasks":{},"objectives":{}},"pvp-season":{"tasks":{"placeholder_honest_review":"6a764077161e4b45b101566e","placeholder_uninvited_guests_part_1":"6a4f528221e50974ab006f6f"},"objectives":{"placeholder_honest_review_obj01":{"id":"6a7640eeb85e5647f3dac115","taskId":"6a764077161e4b45b101566e"},"placeholder_honest_review_obj02":{"id":"6a76410f25ea8c8932a05eed","taskId":"6a764077161e4b45b101566e"},"placeholder_honest_review_obj03":{"id":"6a764120b9eb5ecab9aec9de","taskId":"6a764077161e4b45b101566e"},"placeholder_honest_review_obj04":{"id":"6a859783f08a23e0f6b74c8d","taskId":"6a764077161e4b45b101566e"},"placeholder_honest_review_obj05":{"id":"6ab4e58f00619535bdfb9623","taskId":"6a764077161e4b45b101566e"},"placeholder_uninvited_guests_part_1_obj01":{"id":"6a4f536ffbc8e969860a978a","taskId":"6a4f528221e50974ab006f6f"},"placeholder_uninvited_guests_part_1_obj02":{"id":"6a4f53148e2f06e1c92b75c7","taskId":"6a4f528221e50974ab006f6f"},"placeholder_uninvited_guests_part_1_obj03":{"id":"6a4f5328e3a7faef5677bea9","taskId":"6a4f528221e50974ab006f6f"},"placeholder_uninvited_guests_part_1_obj04":{"id":"6a4f53390f29680782fdf8d9","taskId":"6a4f528221e50974ab006f6f"},"placeholder_uninvited_guests_part_1_obj05":{"id":"6a4f54cffbc043d36ba11ae2","taskId":"6a4f528221e50974ab006f6f"}}}}}'::jsonb, '[{"name":"newer canonical uncheck","mode":"pvp","current":{"taskCompletions":{"placeholder_honest_review":{"complete":true,"timestamp":10},"6a764077161e4b45b101566e":{"complete":false,"timestamp":20}}},"previous":{},"expected":{"taskCompletions":{"6a764077161e4b45b101566e":{"complete":false,"timestamp":20}}}},{"name":"canonical without clock","mode":"pvp","current":{"taskCompletions":{"placeholder_honest_review":{"complete":true,"timestamp":10},"6a764077161e4b45b101566e":{"complete":false}}},"previous":{},"expected":{"taskCompletions":{"6a764077161e4b45b101566e":{"complete":false}}}},{"name":"old client newer edit","mode":"pvp","current":{"taskCompletions":{"placeholder_honest_review":{"complete":false,"timestamp":30}}},"previous":{"taskCompletions":{"6a764077161e4b45b101566e":{"complete":true,"timestamp":20}}},"expected":{"taskCompletions":{"6a764077161e4b45b101566e":{"complete":false,"timestamp":30}}}},{"name":"old client stale snapshot","mode":"seasonal","current":{"taskCompletions":{"placeholder_honest_review":{"complete":true,"timestamp":10}},"taskObjectives":{"placeholder_honest_review_obj01":{"count":9,"timestamp":10}}},"previous":{"taskCompletions":{"6a764077161e4b45b101566e":{"complete":false,"timestamp":20}},"taskObjectives":{"6a7640eeb85e5647f3dac115":{"count":0,"timestamp":20}}},"expected":{"taskCompletions":{"6a764077161e4b45b101566e":{"complete":false,"timestamp":20}},"taskObjectives":{"6a7640eeb85e5647f3dac115":{"count":0,"timestamp":20}}}},{"name":"sparse objective update","mode":"pvp","current":{"taskObjectives":{"placeholder_honest_review_obj01":{"count":0,"timestamp":30}}},"previous":{"taskObjectives":{"6a7640eeb85e5647f3dac115":{"complete":true,"count":10,"timestamp":20}}},"expected":{"taskObjectives":{"6a7640eeb85e5647f3dac115":{"complete":true,"count":0,"timestamp":30}}}},{"name":"no inherited objective clock","mode":"pvp","current":{"taskObjectives":{"placeholder_honest_review_obj01":{"count":9,"complete":true,"timestamp":30},"6a7640eeb85e5647f3dac115":{"count":0}}},"previous":{},"expected":{"taskObjectives":{"6a7640eeb85e5647f3dac115":{"count":0,"complete":true}}}},{"name":"reset epoch isolation","mode":"pvp","current":{"progressEpoch":2,"taskCompletions":{}},"previous":{"progressEpoch":1,"taskCompletions":{"placeholder_honest_review":true}},"expected":{"progressEpoch":2,"taskCompletions":{}}},{"name":"no pve fallback","mode":"pve","current":{"taskCompletions":{"placeholder_honest_review":true}},"previous":{},"expected":{"taskCompletions":{"placeholder_honest_review":true}}},{"name":"retain unknown and metadata","mode":"pvp","current":{"level":42,"taskCompletions":{"placeholder_honest_review":true,"unknown":false},"taskAvailability":{"placeholder_honest_review":{"available":false}}},"previous":{},"expected":{"level":42,"taskCompletions":{"6a764077161e4b45b101566e":true,"unknown":false},"taskAvailability":{"6a764077161e4b45b101566e":{"available":false}}}}]'::jsonb);

SELECT is(private.reconcile_task_identity_progress(c->'current', c->'previous', c->>'mode', manifest),
  c->'expected', 'contracts parity: ' || (c->>'name'))
FROM identity_fixture, jsonb_array_elements(cases) c;
SELECT is(private.reconcile_task_identity_progress(c->'expected', '{}'::jsonb, c->>'mode', manifest),
  c->'expected', 'idempotence: ' || (c->>'name'))
FROM identity_fixture, jsonb_array_elements(cases) c;

-- Existing pre-cutover confirmations must not use duplicate slots during the bounded merge.
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-000000001320','alias-cap@example.invalid');
INSERT INTO public.user_game_mode_progress(user_id,game_mode,season_number,progress_data)
SELECT '00000000-0000-0000-0000-000000001320','pvp',0,
  jsonb_build_object('level',1,'taskAvailability',
    (SELECT jsonb_object_agg('unrelated_' || n, jsonb_build_object('requirements','gate','timestamp',n)) FROM generate_series(1,999) n)
    || '{"placeholder_honest_review":{"requirements":"gate","timestamp":2000}}'::jsonb);

-- Activate fixtures only inside this rolled-back test, never in the migration.
DO $test$
DECLARE v_manifest jsonb;
BEGIN
  SELECT manifest INTO v_manifest FROM identity_fixture;
  EXECUTE format('CREATE OR REPLACE FUNCTION private.progress_task_id_aliases() RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = %L AS %L',
    '', 'SELECT ' || quote_literal(v_manifest::text) || '::jsonb');
END;
$test$;
-- Direct inserts and the INSERT side of an upsert must not cap duplicate identities first.
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-000000001321','alias-insert-cap@example.invalid');
CREATE TEMP TABLE insert_availability AS SELECT
  (SELECT jsonb_object_agg('unrelated_' || n, jsonb_build_object('requirements','gate','timestamp',n)) FROM generate_series(1,999) n)
  || '{"placeholder_honest_review":{"requirements":"alias gate","timestamp":3000},"6a764077161e4b45b101566e":{"requirements":"canonical gate","timestamp":2000}}'::jsonb AS value;
INSERT INTO public.user_game_mode_progress(user_id,game_mode,season_number,progress_data)
SELECT '00000000-0000-0000-0000-000000001321','pvp',0,jsonb_build_object('level',1,'taskAvailability',value) FROM insert_availability;
SELECT is((SELECT count(*)::int FROM public.user_game_mode_progress,
  LATERAL jsonb_object_keys(progress_data->'taskAvailability') keys
  WHERE user_id='00000000-0000-0000-0000-000000001321' AND game_mode='pvp'),1000,
  'fresh insert reconciles duplicate availability identities before the first cap');
SELECT ok((SELECT (progress_data->'taskAvailability') ? 'unrelated_1'
  AND progress_data->'taskAvailability'->'6a764077161e4b45b101566e'->>'requirements' = 'alias gate'
  FROM public.user_game_mode_progress WHERE user_id='00000000-0000-0000-0000-000000001321' AND game_mode='pvp'),
  'fresh insert retains the oldest unrelated confirmation and the newer alias edit');
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-000000001322','alias-upsert-cap@example.invalid');
INSERT INTO public.user_game_mode_progress(user_id,game_mode,season_number,progress_data)
VALUES ('00000000-0000-0000-0000-000000001322','pvp',0,
  '{"level":1,"taskAvailability":{"6a764077161e4b45b101566e":{"requirements":"stored gate","timestamp":2500}}}');
INSERT INTO public.user_game_mode_progress(user_id,game_mode,season_number,progress_data)
SELECT '00000000-0000-0000-0000-000000001322','pvp',0,jsonb_build_object('level',1,'taskAvailability',value) FROM insert_availability
ON CONFLICT(user_id,game_mode,season_number) DO UPDATE SET progress_data=EXCLUDED.progress_data;
SELECT is((SELECT count(*)::int FROM public.user_game_mode_progress,
  LATERAL jsonb_object_keys(progress_data->'taskAvailability') keys
  WHERE user_id='00000000-0000-0000-0000-000000001322' AND game_mode='pvp'),1000,
  'upsert insert phase does not discard an unrelated confirmation before resolving identities');
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-000000001323','alias-invalid@example.invalid');
INSERT INTO public.user_game_mode_progress(user_id,game_mode,season_number,progress_data)
VALUES ('00000000-0000-0000-0000-000000001323','pvp',0,
  '{"level":1,"taskAvailability":{"placeholder_honest_review":{"requirements":null,"timestamp":30},"6a764077161e4b45b101566e":{"requirements":"valid gate","timestamp":20}}}');
SELECT is((SELECT progress_data->'taskAvailability' FROM public.user_game_mode_progress
  WHERE user_id='00000000-0000-0000-0000-000000001323' AND game_mode='pvp'),
  '{"6a764077161e4b45b101566e":{"requirements":"valid gate","timestamp":20}}'::jsonb,
  'invalid alias cannot erase valid canonical availability during insert');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001323', true);
SELECT public.sync_user_game_mode_progress('pvp',1,NULL,
  '{"pvp":{"level":1,"taskAvailability":{"placeholder_honest_review":{"requirements":"invalid clock","timestamp":32503680000001}}}}',NULL);
SELECT is((SELECT progress_data->'taskAvailability' FROM public.user_game_mode_progress
  WHERE user_id='00000000-0000-0000-0000-000000001323' AND game_mode='pvp'),
  '{"6a764077161e4b45b101566e":{"requirements":"valid gate","timestamp":20}}'::jsonb,
  'invalid alias cannot erase stored canonical availability during sync');
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-0000-0000-000000001324','alias-insert-bytes@example.invalid');
INSERT INTO public.user_game_mode_progress(user_id,game_mode,season_number,progress_data)
SELECT '00000000-0000-0000-0000-000000001324','pvp',0,jsonb_build_object('level',1,'taskAvailability',
  (SELECT jsonb_object_agg('unrelated_' || n, jsonb_build_object('requirements',repeat('x',4096),'timestamp',n)) FROM generate_series(1,63) n)
  || jsonb_build_object('placeholder_honest_review',jsonb_build_object('requirements',repeat('a',3000),'timestamp',3000),
    '6a764077161e4b45b101566e',jsonb_build_object('requirements',repeat('c',3000),'timestamp',2000)));
SELECT is((SELECT count(*)::int FROM public.user_game_mode_progress,
  LATERAL jsonb_object_keys(progress_data->'taskAvailability') keys
  WHERE user_id='00000000-0000-0000-0000-000000001324' AND game_mode='pvp'),64,
  'fresh insert reconciles identities before the 256 KiB availability cap');
INSERT INTO public.user_game_mode_progress(user_id,game_mode,season_number,progress_data)
SELECT '00000000-0000-0000-0000-000000001324','pve',0,jsonb_build_object('level',1,'taskAvailability',
  (SELECT jsonb_object_agg('unrelated_' || n, jsonb_build_object('requirements','gate','timestamp',n)) FROM generate_series(1,1001) n));
SELECT is((SELECT count(*)::int FROM public.user_game_mode_progress,
  LATERAL jsonb_object_keys(progress_data->'taskAvailability') keys
  WHERE user_id='00000000-0000-0000-0000-000000001324' AND game_mode='pve'),1000,
  'insert still enforces the availability cap when the mode has no aliases');
INSERT INTO auth.users(id, email) VALUES ('00000000-0000-0000-0000-000000001302', 'aliases@example.invalid');
INSERT INTO public.user_progress(user_id) VALUES ('00000000-0000-0000-0000-000000001302') ON CONFLICT DO NOTHING;
INSERT INTO public.user_game_mode_progress(user_id, game_mode, season_number, progress_data)
VALUES ('00000000-0000-0000-0000-000000001302', 'pvp', 0,
  '{"level":1,"taskCompletions":{"placeholder_honest_review":{"complete":true,"timestamp":10}},"taskAvailability":{"placeholder_honest_review":{"requirements":"gate","timestamp":10},"unrelated":{"requirements":"other","timestamp":5}}}');
SELECT is((SELECT progress_data->'taskCompletions' FROM public.user_game_mode_progress WHERE user_id = '00000000-0000-0000-0000-000000001302' AND game_mode='pvp'),
  '{"6a764077161e4b45b101566e":{"complete":true,"timestamp":10}}'::jsonb, 'fresh insert is canonical before transaction visibility');
SELECT is((SELECT progress_data->'taskAvailability' FROM public.user_game_mode_progress WHERE user_id = '00000000-0000-0000-0000-000000001302' AND game_mode='pvp'),
  '{"6a764077161e4b45b101566e":{"requirements":"gate","timestamp":10},"unrelated":{"requirements":"other","timestamp":5}}'::jsonb,
  'fresh insert and preparation keep only canonical availability plus unrelated confirmations');
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000001320', true);
SELECT public.sync_user_game_mode_progress('pvp',1,NULL,
  '{"pvp":{"level":1,"taskAvailability":{"6a764077161e4b45b101566e":{"requirements":"new gate","timestamp":3000}}}}',NULL);
SELECT is((SELECT jsonb_object_length FROM public.user_game_mode_progress,
  LATERAL (SELECT count(*)::int AS jsonb_object_length FROM jsonb_object_keys(progress_data->'taskAvailability')) entries
  WHERE user_id='00000000-0000-0000-0000-000000001320' AND game_mode='pvp'),1000,
  'bounded sync merge retains 999 unrelated confirmations and one canonical family');
SELECT ok((SELECT (progress_data->'taskAvailability') ? 'unrelated_1'
  AND NOT (progress_data->'taskAvailability') ? 'placeholder_honest_review'
  FROM public.user_game_mode_progress WHERE user_id='00000000-0000-0000-0000-000000001320' AND game_mode='pvp'),
  'alias duplicates cannot evict the oldest unrelated confirmation');
UPDATE public.user_game_mode_progress SET progress_data = jsonb_set(progress_data,'{taskAvailability}',
  '{"placeholder_honest_review":{"requirements":"newer gate","timestamp":4000}}')
WHERE user_id='00000000-0000-0000-0000-000000001320' AND game_mode='pvp';
SELECT is((SELECT progress_data->'taskAvailability'->'6a764077161e4b45b101566e' FROM public.user_game_mode_progress WHERE user_id='00000000-0000-0000-0000-000000001320' AND game_mode='pvp'),
  '{"requirements":"newer gate","timestamp":4000}'::jsonb, 'old client availability update resolves before preparation');
SELECT ok((SELECT NOT (progress_data->'taskAvailability') ? 'placeholder_honest_review' FROM public.user_game_mode_progress WHERE user_id='00000000-0000-0000-0000-000000001320' AND game_mode='pvp'),
  'preparation cannot recreate the retired availability key');
UPDATE public.user_game_mode_progress SET progress_data = '{"level":1,"taskCompletions":{"6a764077161e4b45b101566e":{"complete":false}}}'
WHERE user_id = '00000000-0000-0000-0000-000000001302' AND game_mode='pvp';
INSERT INTO public.user_game_mode_progress(user_id, game_mode, season_number, progress_data)
VALUES ('00000000-0000-0000-0000-000000001302', 'pvp', 0,
  '{"level":1,"taskCompletions":{"placeholder_honest_review":{"complete":true,"timestamp":30}}}')
ON CONFLICT (user_id, game_mode, season_number) DO UPDATE SET progress_data=EXCLUDED.progress_data;
SELECT is((SELECT progress_data->'taskCompletions' FROM public.user_game_mode_progress WHERE user_id = '00000000-0000-0000-0000-000000001302' AND game_mode='pvp'),
  '{"6a764077161e4b45b101566e":{"complete":false}}'::jsonb, 'upsert retains alias origin and preserves canonical unknown-clock uncheck');
SELECT public.merge_progress_data('00000000-0000-0000-0000-000000001302', 'pvp_data',
  '{"placeholder_honest_review":{"complete":true,"timestamp":40}}', NULL, NULL);
SELECT is((SELECT progress_data->'taskCompletions' FROM public.user_game_mode_progress WHERE user_id = '00000000-0000-0000-0000-000000001302' AND game_mode='pvp'),
  '{"6a764077161e4b45b101566e":{"complete":false}}'::jsonb, 'API RPC cannot resurrect the alias');
UPDATE public.user_game_mode_progress SET progress_data = jsonb_set(progress_data,'{taskObjectives}',
  '{"6a7640eeb85e5647f3dac115":{"complete":false,"count":3,"timestamp":20}}')
WHERE user_id='00000000-0000-0000-0000-000000001302' AND game_mode='pvp';
SELECT public.merge_progress_data('00000000-0000-0000-0000-000000001302','pvp_data',NULL,NULL,
  '{"taskObjectives":{"placeholder_honest_review_obj01":{"complete":true,"count":12,"timestamp":10}}}');
SELECT is((SELECT progress_data->'taskObjectives' FROM public.user_game_mode_progress WHERE user_id='00000000-0000-0000-0000-000000001302' AND game_mode='pvp'),
  '{"6a7640eeb85e5647f3dac115":{"complete":false,"count":3,"timestamp":20}}'::jsonb, 'raw p_set cannot bypass identity reconciliation');
SELECT public.merge_progress_data('00000000-0000-0000-0000-000000001302','pvp_data',NULL,
  '{"placeholder_honest_review_obj01":{"count":0,"timestamp":30}}',NULL);
SELECT is((SELECT progress_data->'taskObjectives' FROM public.user_game_mode_progress WHERE user_id='00000000-0000-0000-0000-000000001302' AND game_mode='pvp'),
  '{"6a7640eeb85e5647f3dac115":{"complete":false,"count":0,"timestamp":30}}'::jsonb, 'sparse API alias patch preserves omitted completion and lowers count');
UPDATE public.user_game_mode_progress SET progress_data = '{"level":1,"progressEpoch":"0","taskCompletions":{"placeholder_honest_review":{"complete":true,"timestamp":50}}}'
WHERE user_id = '00000000-0000-0000-0000-000000001302' AND game_mode='pvp';
SELECT is((SELECT progress_data->'taskCompletions' FROM public.user_game_mode_progress WHERE user_id = '00000000-0000-0000-0000-000000001302' AND game_mode='pvp'),
  '{"6a764077161e4b45b101566e":{"complete":false}}'::jsonb, 'effective reset epochs are compared before preserving stored evidence');
UPDATE public.user_game_mode_progress SET progress_data = '{"level":1,"progressEpoch":1,"taskCompletions":{}}'
WHERE user_id = '00000000-0000-0000-0000-000000001302' AND game_mode='pvp';
SELECT is((SELECT progress_data->'taskCompletions' FROM public.user_game_mode_progress WHERE user_id = '00000000-0000-0000-0000-000000001302' AND game_mode='pvp'),
  '{}'::jsonb, 'reset epoch does not resurrect old progress');
INSERT INTO public.user_game_profiles(id,user_id,label,is_default)
VALUES ('00000000-0000-0000-0000-000000001303','00000000-0000-0000-0000-000000001302','Alt',false);
INSERT INTO public.user_profile_mode_progress(profile_id,user_id,game_mode,season_number,progress_data)
VALUES ('00000000-0000-0000-0000-000000001303','00000000-0000-0000-0000-000000001302','seasonal',1,
  '{"level":1,"taskCompletions":{"placeholder_uninvited_guests_part_1":{"complete":true,"timestamp":20}}}');
UPDATE public.user_profile_mode_progress SET progress_data = '{"level":1,"taskCompletions":{"placeholder_uninvited_guests_part_1":{"complete":false,"timestamp":30}}}'
WHERE profile_id='00000000-0000-0000-0000-000000001303';
SELECT is((SELECT progress_data->'taskCompletions' FROM public.user_profile_mode_progress WHERE profile_id='00000000-0000-0000-0000-000000001303'),
  '{"6a4f528221e50974ab006f6f":{"complete":false,"timestamp":30}}'::jsonb, 'profile writes also canonicalize newer explicit edits');
SELECT * FROM finish();
ROLLBACK;
