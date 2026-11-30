BEGIN;
SELECT plan(7);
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

SELECT * FROM finish();
ROLLBACK;
