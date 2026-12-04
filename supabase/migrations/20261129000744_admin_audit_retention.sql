BEGIN;

CREATE FUNCTION private.record_tarkov_cache_purge()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.app_settings AS settings (key, value, updated_at)
  VALUES ('tarkov_cache_purge', jsonb_build_object('lastPurgeAt', NEW.created_at), NEW.created_at)
  ON CONFLICT (key) DO UPDATE
  SET value = EXCLUDED.value,
      updated_at = EXCLUDED.updated_at,
      version = settings.version + 1
  WHERE settings.updated_at < EXCLUDED.updated_at;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.record_tarkov_cache_purge()
  FROM PUBLIC, anon, authenticated, service_role;

-- Creating the trigger takes a write-conflicting lock through COMMIT. A concurrent
-- insert is either visible to the backfill or captured by the trigger.
CREATE TRIGGER preserve_tarkov_cache_purge
AFTER INSERT ON public.admin_audit_log
FOR EACH ROW
WHEN (
  NEW.action = 'cache_purge'
  AND NEW.details @> '{"success":true}'::jsonb
  AND NEW.created_at IS NOT NULL
)
EXECUTE FUNCTION private.record_tarkov_cache_purge();

INSERT INTO public.app_settings (key, value, updated_at)
SELECT 'tarkov_cache_purge', jsonb_build_object('lastPurgeAt', created_at), created_at
FROM public.admin_audit_log
WHERE action = 'cache_purge'
  AND details @> '{"success":true}'::jsonb
  AND created_at IS NOT NULL
ORDER BY created_at DESC
LIMIT 1;

-- The job is registered only after the backfill and becomes visible at commit.
SELECT cron.schedule(
  'admin-audit-log-retention',
  '20 4 * * *',
  $$DELETE FROM public.admin_audit_log WHERE created_at < NOW() - INTERVAL '90 days'$$
);

COMMIT;
