SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Require exactly one existing job and keep its deletion command and state.
DO $$
DECLARE
  v_job_id bigint;
BEGIN
  SELECT jobid INTO STRICT v_job_id
  FROM cron.job
  WHERE jobname = 'inactive-account-cleanup';

  PERFORM cron.alter_job(v_job_id, schedule := '45 3 * * *');
END;
$$;
