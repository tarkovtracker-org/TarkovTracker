SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Shorten the pending window for existing and newly queued accounts.
CREATE OR REPLACE FUNCTION private.delete_inactive_account(p_user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '2s' AS $$
DECLARE v_claim record; v_pending timestamptz; v_deadline timestamptz;
BEGIN
  -- Each activity/billing writer takes a conflicting account row lock before recording evidence.
  PERFORM 1 FROM auth.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT pending_since INTO v_pending FROM private.account_retention WHERE user_id = p_user_id FOR UPDATE;
  v_deadline := private.account_retention_deadline(p_user_id);
  IF v_deadline IS NULL OR v_deadline >= clock_timestamp()
    OR v_pending IS NULL OR v_pending > clock_timestamp() - interval '7 days' THEN RETURN false; END IF;
  -- Storage bytes must be removed through the Storage API; never orphan objects with SQL deletion.
  IF EXISTS (SELECT 1 FROM storage.objects WHERE owner_id = p_user_id::text)
    OR EXISTS (SELECT 1 FROM storage.buckets WHERE owner_id = p_user_id::text) THEN RETURN false; END IF;
  -- Do not steal a user-requested deletion or revive dead-lettered work.
  IF EXISTS (SELECT 1 FROM public.account_deletion_jobs WHERE user_id = p_user_id) THEN RETURN false; END IF;
  SELECT * INTO v_claim FROM public.claim_account_deletion_job(p_user_id, true);
  IF NOT COALESCE(v_claim.claimed, false) THEN RETURN false; END IF;
  PERFORM private.prepare_inactive_account_teams(p_user_id);
  DELETE FROM public.team_events WHERE initiated_by = p_user_id OR target_user = p_user_id;
  DELETE FROM public.api_usage_daily WHERE user_id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;
  UPDATE public.account_deletion_jobs SET status = 'completed', completed_at = clock_timestamp(),
    updated_at = clock_timestamp(), next_run_at = NULL, claim_token = NULL,
    last_error_details = jsonb_build_object('reason', 'inactivity')
  WHERE user_id = p_user_id AND claim_token = v_claim.claim_token;
  RETURN true;
END;
$$;

-- No secrets, HTTP callbacks, or separate deletion worker: each account is removed transactionally
-- using the existing claim/fencing audit. A failed account rolls back completely and can retry on a later run.
CREATE OR REPLACE FUNCTION private.run_inactive_account_cleanup(p_limit integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '2s' AS $$
DECLARE v_user record; v_pending timestamptz; v_deleted integer := 0; v_queued integer := 0;
  v_failed integer := 0; v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 500);
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('inactive-account-cleanup')) THEN
    RETURN jsonb_build_object('skipped', 'already_running');
  END IF;
  FOR v_user IN
    SELECT u.id FROM auth.users u
    LEFT JOIN private.account_retention r ON r.user_id = u.id
    WHERE private.account_retention_deadline(u.id) < clock_timestamp()
      AND (r.pending_since IS NULL OR r.pending_since <= clock_timestamp() - interval '7 days')
      AND NOT EXISTS (SELECT 1 FROM public.account_deletion_jobs j WHERE j.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.owner_id = u.id::text)
      AND NOT EXISTS (SELECT 1 FROM storage.buckets b WHERE b.owner_id = u.id::text)
    ORDER BY r.last_attempt_at NULLS FIRST, u.created_at, u.id LIMIT v_limit
  LOOP
    BEGIN
      PERFORM 1 FROM auth.users WHERE id = v_user.id FOR UPDATE;
      IF private.account_retention_deadline(v_user.id) < clock_timestamp() THEN
        INSERT INTO private.account_retention(user_id, pending_since) VALUES (v_user.id, clock_timestamp())
          ON CONFLICT (user_id) DO UPDATE SET pending_since = coalesce(account_retention.pending_since, EXCLUDED.pending_since);
        SELECT pending_since INTO v_pending FROM private.account_retention WHERE user_id = v_user.id;
        IF v_pending > clock_timestamp() - interval '7 days' THEN
          v_queued := v_queued + 1;
        ELSIF private.delete_inactive_account(v_user.id) THEN
          v_deleted := v_deleted + 1;
        END IF;
      ELSE
        UPDATE private.account_retention SET pending_since = NULL WHERE user_id = v_user.id;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_failed := v_failed + 1;
      INSERT INTO private.account_retention(user_id, last_attempt_at, last_error)
        VALUES (v_user.id, clock_timestamp(), SQLSTATE)
        ON CONFLICT (user_id) DO UPDATE SET last_attempt_at = EXCLUDED.last_attempt_at, last_error = EXCLUDED.last_error;
    END;
  END LOOP;
  RETURN jsonb_build_object('queued', v_queued, 'deleted', v_deleted, 'failed', v_failed);
END;
$$;
