BEGIN;
SELECT plan(5);

-- JSON conversion is STABLE. Callers must not promise more than their callees.
SELECT is(p.provolatile::text, 's', p.oid::regprocedure::text || ' is stable')
FROM pg_proc p
WHERE p.oid IN (
  'public.merge_manual_activity_progress(jsonb,jsonb)'::regprocedure,
  'public.sanitize_user_progress_api_task_updates(jsonb)'::regprocedure,
  'public.sanitize_user_progress_api_update_meta(jsonb)'::regprocedure,
  'public.sanitize_user_progress_api_update_history(jsonb)'::regprocedure,
  'public.sanitize_user_progress_mode_data(jsonb)'::regprocedure
)
ORDER BY p.proname;

SELECT * FROM finish();
ROLLBACK;
