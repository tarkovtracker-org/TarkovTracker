-- Run as the cron owner. No receipt details, query text or connection identifiers leave Postgres.
CREATE FUNCTION private.operational_counts()
RETURNS TABLE (retryable bigint, expired bigint, terminal bigint, lock_waits bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT count(*) FILTER (WHERE processing_state = 'retryable'
                           AND received_at <= now() - interval '15 minutes'),
         count(*) FILTER (WHERE processing_state = 'processing'
                           AND coalesce(lease_expires_at, received_at + interval '5 minutes') <= now()),
         count(*) FILTER (WHERE processing_state = 'terminal'
                           AND completed_at >= now() - interval '1 hour'),
         (SELECT count(*) FROM pg_catalog.pg_locks AS l
            JOIN pg_catalog.pg_stat_activity AS a ON a.pid = l.pid
           WHERE NOT l.granted AND l.waitstart <= now() - interval '30 seconds'
             AND a.datname = current_database())
    FROM public.stripe_events
   WHERE processing_state IN ('retryable', 'processing', 'terminal');
$$;
REVOKE ALL ON FUNCTION private.operational_counts() FROM PUBLIC, anon, authenticated, service_role;

SELECT cron.schedule('operational-signals', '*/10 * * * *', $job$
  SET statement_timeout = '10s';
  SET lock_timeout = '2s';
  DO $monitor$
  DECLARE signals record;
  BEGIN
    SELECT * INTO signals FROM private.operational_counts();
    IF signals.retryable + signals.expired + signals.terminal + signals.lock_waits > 0 THEN
      RAISE WARNING '[monitor] operational_counts retryable=% expired=% terminal=% lock_waits=%',
        signals.retryable, signals.expired, signals.terminal, signals.lock_waits;
    ELSE
      RAISE LOG '[monitor] operational_ok';
    END IF;
  END;
  $monitor$;
$job$);
