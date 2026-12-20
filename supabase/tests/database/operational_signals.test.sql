BEGIN;
SELECT plan(5);
SELECT ok(EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'operational-signals'
  AND schedule = '*/10 * * * *' AND active), 'operational monitor scheduled');
SELECT ok(NOT EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) AS roles(name)
  WHERE has_function_privilege(name, 'private.operational_counts()', 'EXECUTE')), 'owner only');
CREATE TEMP TABLE baseline AS SELECT * FROM private.operational_counts();
INSERT INTO public.stripe_events(event_id, event_type, processing_state, received_at, lease_expires_at, completed_at)
VALUES ('obs_retry','test','retryable',now()-interval '15 minutes',NULL,NULL),
       ('obs_new','test','retryable',now(),NULL,NULL),
       ('obs_expired','test','processing',now()-interval '10 minutes',now()-interval '1 second',NULL),
       ('obs_active','test','processing',now()-interval '1 hour',now()+interval '1 minute',NULL),
       ('obs_terminal','test','terminal',now(),NULL,now()),
       ('obs_old','test','terminal',now()-interval '2 hours',NULL,now()-interval '2 hours'),
       ('obs_ok','test','completed',now(),NULL,now()),
       ('obs_legacy','test','legacy_unknown',now()-interval '1 day',NULL,NULL);
SELECT results_eq('SELECT retryable, expired, terminal FROM private.operational_counts()',
  'SELECT retryable+1, expired+1, terminal+1 FROM baseline', 'only actionable receipts counted');
SELECT lives_ok((SELECT command FROM cron.job WHERE jobname = 'operational-signals'), 'scheduled command runs');
SELECT is((SELECT count(*) FROM public.stripe_events WHERE event_id LIKE 'obs\_%'), 8::bigint,
  'monitor retains receipts');
SELECT * FROM finish();
ROLLBACK;
