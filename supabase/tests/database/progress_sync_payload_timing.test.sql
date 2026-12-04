BEGIN;
SELECT plan(10);

SELECT is(
  (SELECT schedule FROM cron.job WHERE jobname = 'prune-progress-sync-payload-timing' AND active),
  '17 * * * *',
  'payload timing retention runs hourly'
);

SELECT ok(
  (SELECT relrowsecurity FROM pg_class
    WHERE oid = 'private.progress_sync_payload_timing'::regclass)
  AND NOT EXISTS (
    SELECT 1 FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS roles(role_name)
    WHERE has_table_privilege(role_name, 'private.progress_sync_payload_timing',
      'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
  ),
  'application roles cannot access payload timings directly'
);

INSERT INTO auth.users(id, email)
VALUES ('00000000-0000-0000-0000-000000002593', 'payload-timing@example.invalid');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000002593', true);
SELECT set_config('request.method', 'POST', true);
SELECT set_config('request.path', '/rpc/sync_user_game_mode_progress', true);
SELECT set_config(
  'request.headers',
  '{"content-length":"4096","sb-request-id":"01234567-89ab-7def-a123-456789abcdef"}',
  true
);
SELECT is(
  public.sync_user_game_mode_progress('pvp', 1, NULL, '{"pvp":{"level":20}}'::jsonb, NULL)
     ->>'tarkov_uid_conflict',
  'false',
  'an authenticated HTTP sync preserves its response'
);
SELECT throws_ok(
  $$SELECT public.sync_user_game_mode_progress('wrong', 1, NULL, '{}'::jsonb, NULL)$$,
  'P0001',
  'Unsupported game mode',
  'a failed sync still raises its original error'
);
SELECT set_config('request.headers', '{"content-length":"9999999999999999"}', true);
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL, '{}'::jsonb, NULL);
SELECT set_config('request.headers', '{"content-length":"16384","sb-request-id":"invalid"}', true);
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL, '{}'::jsonb, NULL);
SELECT set_config('request.path', '/rpc/other', true);
SELECT public.sync_user_game_mode_progress('pvp', 1, NULL, '{}'::jsonb, NULL);
RESET ROLE;

SELECT is(
  (SELECT count(*) FROM private.progress_sync_payload_timing WHERE started_at >= transaction_timestamp()),
  2::bigint,
  'only successful HTTP syncs with valid wire lengths are recorded'
);
SELECT ok(
  EXISTS (
    SELECT 1 FROM private.progress_sync_payload_timing
    WHERE request_id = '01234567-89ab-7def-a123-456789abcdef'
      AND payload_bytes = 4096
      AND through_account_lock_us > 0 AND read_merge_us > 0 AND persist_us > 0
  ),
  'the row contains the wire length, request UUID and all three timings'
);
SELECT ok(
  EXISTS (SELECT 1 FROM private.progress_sync_payload_timing
    WHERE request_id IS NULL AND payload_bytes = 16384),
  'a missing or malformed gateway ID does not discard valid size timings'
);

-- Force the telemetry insert to fail after the progress write has succeeded.
ALTER TABLE private.progress_sync_payload_timing
  ADD CHECK (payload_bytes < 20000) NOT VALID;
SET LOCAL ROLE authenticated;
SELECT set_config('request.path', '/rpc/sync_user_game_mode_progress', true);
SELECT set_config('request.headers', '{"content-length":"20000"}', true);
SELECT is(
  public.sync_user_game_mode_progress('pvp', 1, NULL, '{"pvp":{"level":30}}'::jsonb, NULL)
     ->>'tarkov_uid_conflict',
  'false',
  'a telemetry insert failure never fails the sync'
);
RESET ROLE;
SELECT is(
  (SELECT progress_data->>'level' FROM public.user_game_mode_progress
    WHERE user_id = '00000000-0000-0000-0000-000000002593' AND game_mode = 'pvp'),
  '30',
  'the sync still persists progress when timing capture fails'
);

INSERT INTO private.progress_sync_payload_timing (
  started_at, payload_bytes, request_id, through_account_lock_us, read_merge_us, persist_us
) VALUES
  (now() - INTERVAL '71 hours', 6000, '00000000-0000-0000-0000-000000000071', 1, 1, 1),
  (now() - INTERVAL '73 hours', 6000, '00000000-0000-0000-0000-000000000073', 1, 1, 1);
SELECT command FROM cron.job WHERE jobname = 'prune-progress-sync-payload-timing' \gexec
SELECT results_eq(
  $$SELECT request_id FROM private.progress_sync_payload_timing
    WHERE request_id IN ('00000000-0000-0000-0000-000000000071', '00000000-0000-0000-0000-000000000073')$$,
  $$VALUES ('00000000-0000-0000-0000-000000000071'::uuid)$$,
  'retention removes expired rows and preserves data for the full verification window'
);

SELECT * FROM finish();
ROLLBACK;
