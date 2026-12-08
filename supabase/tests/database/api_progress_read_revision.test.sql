BEGIN;

-- Exercise the in-season contract inside this test transaction.
CREATE OR REPLACE FUNCTION private.seasonal_tracking_open()
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT true $$;

SELECT plan(17);

INSERT INTO auth.users (id, email)
VALUES ('00000000-0000-0000-0000-000000003041', 'api-progress-read@example.invalid');
INSERT INTO public.user_game_mode_progress (user_id, game_mode, season_number, progress_data)
VALUES
  ('00000000-0000-0000-0000-000000003041', 'pvp', 0, '{"level": 12}'),
  ('00000000-0000-0000-0000-000000003041', 'pve', 0, '{"level": 15}'),
  ('00000000-0000-0000-0000-000000003041', 'seasonal', public.get_active_season_number(), '{"level": 18}')
ON CONFLICT (user_id, game_mode, season_number)
DO UPDATE SET progress_data = EXCLUDED.progress_data;

CREATE TEMP TABLE initial_progress_read AS
SELECT game_mode, season_number, progress_read_revision
FROM public.user_game_mode_progress
WHERE user_id = '00000000-0000-0000-0000-000000003041';
GRANT SELECT ON initial_progress_read TO service_role;

SELECT ok(
  NOT has_function_privilege('anon', 'public.read_api_progress(uuid,text,smallint,text,integer)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.read_api_progress(uuid,text,smallint,text,integer)', 'EXECUTE'),
  'client roles cannot access the service-only progress reader'
);

SET LOCAL ROLE service_role;
SELECT is(
  public.read_api_progress('00000000-0000-0000-0000-000000003041', game_mode, season_number, NULL, NULL)
    -> 'progress_data' ->> 'level',
  CASE game_mode WHEN 'pvp' THEN '12' WHEN 'pve' THEN '15' ELSE '18' END,
  game_mode || ' cold read returns the exact mode payload'
)
FROM initial_progress_read;
SELECT ok(
  read_result = jsonb_build_object(
    'revision', progress_read_revision, 'game_edition', 1, 'unchanged', true, 'progress_data', NULL
  ),
  game_mode || ' matching revision returns metadata only'
)
FROM initial_progress_read
CROSS JOIN LATERAL public.read_api_progress(
  '00000000-0000-0000-0000-000000003041', game_mode, season_number, progress_read_revision::text, 1
) AS read_result;
RESET ROLE;

UPDATE public.user_game_mode_progress
SET progress_data = jsonb_set(progress_data, '{level}', '31'),
    progress_read_revision = (SELECT progress_read_revision FROM initial_progress_read WHERE game_mode = 'pvp')
WHERE user_id = '00000000-0000-0000-0000-000000003041' AND game_mode = 'pvp';
SET LOCAL ROLE service_role;
SELECT ok(
  (read_result ->> 'unchanged')::boolean IS FALSE
    AND read_result ->> 'revision' <> progress_read_revision::text
    AND read_result -> 'progress_data' ->> 'level' = '31',
  'a changed row in the same transaction supersedes a caller-supplied stale revision'
)
FROM initial_progress_read
CROSS JOIN LATERAL public.read_api_progress(
  '00000000-0000-0000-0000-000000003041', game_mode, season_number, progress_read_revision::text, 1
) AS read_result
WHERE game_mode = 'pvp';
SELECT is(
  public.read_api_progress(
    '00000000-0000-0000-0000-000000003041', game_mode, season_number, progress_read_revision::text, 1
  ) ->> 'unchanged', 'true', 'one mode update leaves the other mode revision intact'
)
FROM initial_progress_read WHERE game_mode = 'pve';
SELECT is(
  public.read_api_progress(
    '00000000-0000-0000-0000-000000003041', game_mode, (season_number + 1)::smallint, progress_read_revision::text, 1
  ) ->> 'unchanged', 'false', 'another season cannot validate against the cached season'
)
FROM initial_progress_read WHERE game_mode = 'seasonal';
RESET ROLE;

UPDATE public.user_progress SET game_edition = 2
WHERE user_id = '00000000-0000-0000-0000-000000003041';
SET LOCAL ROLE service_role;
SELECT ok(
  (read_result ->> 'unchanged')::boolean IS FALSE
    AND read_result ->> 'game_edition' = '2'
    AND read_result -> 'progress_data' ->> 'level' = '15',
  'an edition change with matching progress returns the full payload'
)
FROM initial_progress_read
CROSS JOIN LATERAL public.read_api_progress(
  '00000000-0000-0000-0000-000000003041', game_mode, season_number, progress_read_revision::text, 1
) AS read_result
WHERE game_mode = 'pve';
RESET ROLE;

DELETE FROM public.user_game_mode_progress
WHERE user_id = '00000000-0000-0000-0000-000000003041' AND game_mode = 'pve';
SET LOCAL ROLE service_role;
SELECT is(
  public.read_api_progress('00000000-0000-0000-0000-000000003041', game_mode, season_number, progress_read_revision::text, 2),
  '{"revision":null,"game_edition":2,"unchanged":false,"progress_data":null}'::jsonb,
  'deletion cannot validate a previously cached representation'
)
FROM initial_progress_read WHERE game_mode = 'pve';
RESET ROLE;

INSERT INTO public.user_game_mode_progress (user_id, game_mode, season_number, progress_data)
VALUES ('00000000-0000-0000-0000-000000003041', 'pve', 0, '{"level": 25}');
SET LOCAL ROLE service_role;
SELECT is(
  public.read_api_progress(
    '00000000-0000-0000-0000-000000003041', game_mode, season_number, progress_read_revision::text, 2
  ) -> 'progress_data' ->> 'level', '25', 'replacement row receives a fresh revision'
)
FROM initial_progress_read WHERE game_mode = 'pve';
SELECT is(
  public.read_api_progress(
    '00000000-0000-0000-0000-000000003042', 'pvp', 0::smallint, NULL, NULL
  ), '{"revision":null,"game_edition":1,"unchanged":false,"progress_data":null}'::jsonb,
  'missing progress and metadata preserve the default empty response inputs'
);
RESET ROLE;

-- Recreate the state immediately after the column is added to existing rows.
ALTER TABLE public.user_game_mode_progress DISABLE TRIGGER set_progress_read_revision;
UPDATE public.user_game_mode_progress SET progress_read_revision = NULL
WHERE user_id = '00000000-0000-0000-0000-000000003041';
ALTER TABLE public.user_game_mode_progress ENABLE TRIGGER set_progress_read_revision;
SET LOCAL ROLE service_role;
CREATE TEMP TABLE legacy_progress_read AS
SELECT public.read_api_progress(
  '00000000-0000-0000-0000-000000003041', 'pvp', 0::smallint, NULL, NULL
) ->> 'revision' AS revision;
SELECT is(
  public.read_api_progress(
    '00000000-0000-0000-0000-000000003041', 'pvp', 0::smallint, revision, 2
  ) ->> 'unchanged', 'true', 'an untouched row can take the metadata-only path'
)
FROM legacy_progress_read;
SELECT is(
  public.read_api_progress(
    '00000000-0000-0000-0000-000000003041', 'pve', 0::smallint, revision, 2
  ) -> 'progress_data' ->> 'level', '25', 'untouched rows of different modes cannot share validators'
)
FROM legacy_progress_read;
RESET ROLE;
UPDATE public.user_game_mode_progress SET progress_data = '{"level": 32}'
WHERE user_id = '00000000-0000-0000-0000-000000003041' AND game_mode = 'pvp';
SET LOCAL ROLE service_role;
SELECT is(
  public.read_api_progress(
    '00000000-0000-0000-0000-000000003041', 'pvp', 0::smallint, revision, 2
  ) -> 'progress_data' ->> 'level', '32', 'the first write invalidates the initial row revision'
)
FROM legacy_progress_read;
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
