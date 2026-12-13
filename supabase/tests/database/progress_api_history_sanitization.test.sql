BEGIN;
SELECT plan(13);
SET LOCAL track_functions = 'all';

CREATE TEMP TABLE api_history_input(payload jsonb);
INSERT INTO api_history_input VALUES ('[
  {"id":"older","source":"api","at":20},
  {"id":"newest","source":"api","at":50,"tasks":[{"id":"quest","state":"completed","extra":true}],"taskCount":30},
  {"id":"ignored","source":"manual","at":90},
  {"id":"older","source":"api","at":30}
]'::jsonb);

CREATE TEMP TABLE api_history_stats AS
SELECT COALESCE((SELECT calls FROM pg_stat_xact_user_functions
  WHERE funcid = 'public.sanitize_user_progress_api_update_meta(jsonb)'::regprocedure), 0) AS calls;

SELECT is(
  (SELECT public.sanitize_user_progress_api_update_history(payload) FROM api_history_input),
  '[
    {"id":"newest","source":"api","at":50,"tasks":[{"id":"quest","state":"completed"}],"taskCount":30},
    {"id":"older","source":"api","at":30}
  ]'::jsonb,
  'history keeps the newest valid entry per ID and normalizes nested tasks'
);

SELECT is(
  (SELECT calls FROM pg_stat_xact_user_functions
    WHERE funcid = 'public.sanitize_user_progress_api_update_meta(jsonb)'::regprocedure)
    - (SELECT calls FROM api_history_stats),
  4::bigint,
  'history normalizes each candidate once before filtering and sorting'
);

SELECT is(
  public.sanitize_user_progress_api_update_history('{"not":"an array"}'::jsonb),
  '[]'::jsonb,
  'malformed history becomes an empty array'
);

WITH input AS (
  SELECT jsonb_agg(jsonb_build_object('id','update-' || n,'source','api','at',n)) AS history
  FROM generate_series(1, 51) AS seq(n)
)
SELECT is(
  (SELECT ARRAY(SELECT (entry->>'at')::integer FROM jsonb_array_elements(
    public.sanitize_user_progress_api_update_history(history)) AS elements(entry)) FROM input),
  ARRAY(SELECT generate_series(51, 2, -1)),
  'history keeps the 50 newest valid entries in order'
);

CREATE TEMP TABLE api_task_stats AS
SELECT COALESCE((SELECT calls FROM pg_stat_xact_user_functions
  WHERE funcid = 'public.sanitize_user_progress_api_task_updates(jsonb)'::regprocedure), 0) AS calls;

SELECT is(
  (SELECT public.sanitize_user_progress_api_update_meta(payload->1) FROM api_history_input),
  '{"id":"newest","source":"api","at":50,"tasks":[{"id":"quest","state":"completed"}],"taskCount":30}'::jsonb,
  'metadata preserves the task list and its original count'
);

SELECT is(
  (SELECT public.sanitize_user_progress_api_update_meta(payload->2) FROM api_history_input),
  NULL::jsonb,
  'invalid metadata is discarded'
);

SELECT is(
  (SELECT calls FROM pg_stat_xact_user_functions
    WHERE funcid = 'public.sanitize_user_progress_api_task_updates(jsonb)'::regprocedure)
    - (SELECT calls FROM api_task_stats),
  1::bigint,
  'only valid metadata normalizes its tasks and does so once'
);

CREATE TEMP TABLE mode_input AS
SELECT '{
  "lastApiUpdate":{"id":"same","source":"api","at":10},
  "apiUpdateHistory":[
    {"id":"same","source":"api","at":20,"tasks":[
      {"id":"a","state":"active","extra":true},null,{"id":"b","state":"unknown"},
      {"id":"c","state":"failed"}
    ]},
    {"id":"same","source":"api","at":5}
  ]
}'::jsonb AS payload;

CREATE TEMP TABLE mode_stats AS
SELECT COALESCE((SELECT calls FROM pg_stat_xact_user_functions
  WHERE funcid = 'public.sanitize_user_progress_api_update_history(jsonb)'::regprocedure), 0) AS calls;

CREATE TEMP TABLE mode_result AS
SELECT public.sanitize_user_progress_mode_data(payload) AS data FROM mode_input;

SELECT is(
  (SELECT calls FROM pg_stat_xact_user_functions
    WHERE funcid = 'public.sanitize_user_progress_api_update_history(jsonb)'::regprocedure)
    - (SELECT calls FROM mode_stats),
  1::bigint,
  'a matching last update reuses the normalized history'
);

SELECT is(
  (SELECT data->'apiUpdateHistory' FROM mode_result),
  '[{"id":"same","source":"api","at":20,"tasks":[
    {"id":"a","state":"active"},{"id":"c","state":"failed"}
  ]}]'::jsonb,
  'deduplication preserves valid tasks in order and strips extra fields'
);

SELECT is(
  (SELECT data->'lastApiUpdate' FROM mode_result),
  '{"id":"same","source":"api","at":20}'::jsonb,
  'the matched timestamp advances without replacing last-update metadata'
);

SELECT is(
  (SELECT public.sanitize_user_progress_mode_data(
    jsonb_set(payload, '{lastApiUpdate,at}', '30'::jsonb)
  )->'lastApiUpdate' FROM mode_input),
  '{"id":"same","source":"api","at":30}'::jsonb,
  'an older history match leaves the newer last update intact'
);

WITH input AS (
  SELECT jsonb_build_object(
    'lastApiUpdate', '{"id":"1","source":"api","at":99}'::jsonb,
    'apiUpdateHistory', jsonb_agg(jsonb_build_object('id', n::text, 'source', 'api', 'at', n))
  ) AS payload FROM generate_series(1, 51) AS seq(n)
)
SELECT is(
  (SELECT ARRAY(SELECT entry->>'id' FROM jsonb_array_elements(
    public.sanitize_user_progress_mode_data(payload)->'apiUpdateHistory') AS elements(entry)) FROM input),
  ARRAY['1'] || ARRAY(SELECT generate_series(51, 3, -1)::text),
  'an ID outside the normalized top 50 is reinserted at its newer timestamp and recapped'
);

SELECT is(
  public.sanitize_user_progress_mode_data(
    '{"lastApiUpdate":{"id":"only","source":"api","at":1},"apiUpdateHistory":{}}'::jsonb
  )->'apiUpdateHistory',
  '[{"id":"only","source":"api","at":1}]'::jsonb,
  'a missing last update seeds malformed history'
);

SELECT * FROM finish();
ROLLBACK;
