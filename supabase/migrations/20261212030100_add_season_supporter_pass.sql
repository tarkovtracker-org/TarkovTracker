-- A season pass is an independent Timmy grant, never a subscription or donation credit.
CREATE TABLE public.season_supporter_passes (
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  season integer NOT NULL CHECK (season > 0),
  attempt_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  stripe_price_id text NOT NULL,
  stripe_session_id text UNIQUE,
  stripe_payment_id text UNIQUE,
  state text NOT NULL DEFAULT 'creating'
    CHECK (state IN ('creating', 'open', 'processing', 'paid', 'failed', 'revoked')),
  paid_at timestamptz,
  reviewed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, season),
  CHECK (state <> 'paid' OR (paid_at IS NOT NULL AND stripe_payment_id IS NOT NULL))
);

CREATE TABLE public.season_supporter_pass_windows (
  season integer PRIMARY KEY CHECK (season > 0),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);

ALTER TABLE public.season_supporter_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.season_supporter_pass_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.season_supporter_passes, public.season_supporter_pass_windows
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.season_supporter_passes, public.season_supporter_pass_windows TO service_role;
GRANT SELECT (user_id, season, state, paid_at) ON public.season_supporter_passes TO authenticated;
GRANT SELECT ON public.season_supporter_pass_windows TO authenticated;
CREATE POLICY season_supporter_pass_self ON public.season_supporter_passes
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY season_supporter_pass_window_read ON public.season_supporter_pass_windows
  FOR SELECT TO authenticated USING (true);

-- No launch dates or products are seeded. Operators add the official window only when known.
CREATE FUNCTION public.reserve_season_supporter_pass(p_user_id uuid, p_season integer, p_price_id text)
RETURNS public.season_supporter_passes
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  reserved public.season_supporter_passes%ROWTYPE;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.season_supporter_pass_windows w
    WHERE w.season = p_season AND w.starts_at <= now() AND (w.ends_at IS NULL OR w.ends_at > now())
  ) THEN
    RETURN NULL;
  END IF;
  IF public.supporter_benefits_disqualified(p_user_id) OR EXISTS (
    SELECT 1 FROM public.supporters e
    WHERE e.user_id = p_user_id AND e.tier IN ('timmy', 'chad')
      AND e.type = 'subscription' AND e.status IN ('active', 'past_due')
      AND (e.expires_at IS NULL OR e.expires_at > now())
  ) THEN
    RETURN NULL;
  END IF;
  -- Look up an existing attempt before validating the configured Price. A failed
  -- or absent attempt must never pin an unchecked Price to the account.
  IF p_price_id IS NULL THEN
    SELECT * INTO reserved FROM public.season_supporter_passes
      WHERE user_id = p_user_id AND season = p_season AND state <> 'failed';
    -- An eligible buyer without a reservation gets their ID and no attempt.
    -- An ineligible lookup above returns NULL instead, even when Stripe is down.
    IF NOT FOUND THEN reserved.user_id := p_user_id; END IF;
    RETURN reserved;
  END IF;
  -- The conflict path locks the account's reservation and returns the same attempt to every tab.
  INSERT INTO public.season_supporter_passes (user_id, season, stripe_price_id)
    VALUES (p_user_id, p_season, p_price_id)
  ON CONFLICT (user_id, season) DO UPDATE SET
    attempt_id = CASE WHEN season_supporter_passes.state = 'failed'
      THEN gen_random_uuid() ELSE season_supporter_passes.attempt_id END,
    created_at = CASE WHEN season_supporter_passes.state = 'failed'
      THEN now() ELSE season_supporter_passes.created_at END,
    stripe_price_id = CASE WHEN season_supporter_passes.state = 'failed'
      THEN EXCLUDED.stripe_price_id ELSE season_supporter_passes.stripe_price_id END,
    stripe_session_id = CASE WHEN season_supporter_passes.state = 'failed'
      THEN NULL ELSE season_supporter_passes.stripe_session_id END,
    stripe_payment_id = CASE WHEN season_supporter_passes.state = 'failed'
      THEN NULL ELSE season_supporter_passes.stripe_payment_id END,
    state = CASE WHEN season_supporter_passes.state = 'failed'
      THEN 'creating' ELSE season_supporter_passes.state END
  RETURNING * INTO reserved;
  RETURN reserved;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_season_supporter_pass(uuid,integer,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_season_supporter_pass(uuid,integer,text) TO service_role;

-- The invoker view may check only its caller's own disqualification for client roles.
-- Do not expose Stripe customer identifiers or grant access to the private ledger.
CREATE FUNCTION private.season_pass_disqualified(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN current_setting('role', true) = 'authenticated'
                    AND p_user_id IS DISTINCT FROM auth.uid()
    THEN true ELSE public.supporter_benefits_disqualified(p_user_id) END;
$$;
REVOKE ALL ON FUNCTION private.season_pass_disqualified(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.season_pass_disqualified(uuid) TO authenticated, service_role;

CREATE VIEW public.active_season_supporter_passes WITH (security_invoker = true) AS
SELECT p.user_id, p.season, p.paid_at,
  greatest(p.paid_at + interval '2160 hours', w.ends_at) AS expires_at,
  p.paid_at + interval '2160 hours' AS guaranteed_until
FROM public.season_supporter_passes p
JOIN public.season_supporter_pass_windows w USING (season)
WHERE p.user_id IS NOT NULL AND p.state = 'paid' AND p.paid_at IS NOT NULL
  AND NOT private.season_pass_disqualified(p.user_id)
  AND greatest(p.paid_at + interval '2160 hours', w.ends_at) > now();
REVOKE ALL ON public.active_season_supporter_passes FROM PUBLIC, anon;
GRANT SELECT ON public.active_season_supporter_passes TO authenticated, service_role;

-- Preserve the existing billing columns and replace only the effective access when the pass wins.
CREATE VIEW private.supporter_billing WITH (security_invoker = true) AS
SELECT s.user_id,
  CASE WHEN credit.resumes THEN s.one_time_tier ELSE s.tier END AS tier,
  CASE WHEN credit.resumes THEN 'active'::text ELSE s.status END AS status,
  CASE WHEN credit.resumes THEN 'one_time'::text ELSE s.type END AS type,
  s.stripe_customer_id, s.stripe_subscription_id, s.has_ever_supported, s.discord_user_id,
  s.amount_total, s.started_at,
  CASE WHEN credit.resumes THEN credit.expiry ELSE s.expires_at END AS expires_at,
  s.updated_at, s.last_contribution_at, s.subscription_ended_at, s.retention_history_verified,
  s.supporter_disqualified_at, s.one_time_tier, s.one_time_expires_at, s.one_time_remaining,
  s.one_time_remaining_seconds, s.one_time_legacy_unlimited, s.one_time_legacy_tier
FROM public.supporters s CROSS JOIN LATERAL (
  SELECT coalesce(s.one_time_expires_at, s.expires_at + s.one_time_remaining) AS expiry,
    s.type = 'subscription' AND s.status IN ('active','past_due')
      AND s.expires_at IS NOT NULL AND s.expires_at <= now()
      AND s.one_time_tier IS NOT NULL AND s.has_ever_supported AND s.supporter_disqualified_at IS NULL
      AND (coalesce(s.one_time_expires_at, s.expires_at + s.one_time_remaining) > now()
        OR (s.one_time_expires_at IS NULL AND s.one_time_remaining IS NULL)) AS resumes
) credit;
REVOKE ALL ON private.supporter_billing FROM PUBLIC, anon;
GRANT SELECT ON private.supporter_billing TO authenticated, service_role;
CREATE VIEW public.supporter_billing_entitlements WITH (security_invoker = true) AS
  SELECT * FROM private.supporter_billing;
REVOKE ALL ON public.supporter_billing_entitlements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.supporter_billing_entitlements TO service_role;

CREATE OR REPLACE VIEW public.supporter_entitlements WITH (security_invoker = true) AS
WITH passes AS NOT MATERIALIZED (
  SELECT DISTINCT ON (user_id) user_id, paid_at, expires_at
  FROM public.active_season_supporter_passes
  ORDER BY user_id, expires_at DESC, season DESC
), accounts AS (
  SELECT user_id FROM public.supporters
  UNION SELECT user_id FROM passes
)
SELECT a.user_id,
  CASE WHEN access.pass_wins THEN 'timmy'::text ELSE b.tier END AS tier,
  CASE WHEN access.pass_wins THEN 'active'::text ELSE b.status END AS status,
  CASE WHEN access.pass_wins THEN 'one_time'::text ELSE b.type END AS type,
  b.stripe_customer_id, b.stripe_subscription_id,
  coalesce(b.has_ever_supported, false) OR access.pass_wins AS has_ever_supported,
  b.discord_user_id, b.amount_total,
  coalesce(b.started_at, p.paid_at) AS started_at,
  CASE WHEN access.pass_wins THEN p.expires_at ELSE b.expires_at END AS expires_at,
  b.updated_at, b.last_contribution_at, b.subscription_ended_at, b.retention_history_verified,
  b.supporter_disqualified_at, b.one_time_tier, b.one_time_expires_at, b.one_time_remaining,
  b.one_time_remaining_seconds, b.one_time_legacy_unlimited, b.one_time_legacy_tier
FROM accounts a
LEFT JOIN private.supporter_billing b ON b.user_id = a.user_id
LEFT JOIN passes p ON p.user_id = a.user_id
CROSS JOIN LATERAL (
  SELECT p.user_id IS NOT NULL AND b.supporter_disqualified_at IS NULL AND NOT coalesce(
    b.status IN ('active','past_due')
      AND (b.expires_at > now() OR (b.status = 'active' AND b.expires_at IS NULL))
      AND (b.tier = 'chad' OR (
        b.tier = 'timmy' AND
        (b.expires_at IS NULL OR (p.expires_at IS NOT NULL AND b.expires_at >= p.expires_at))
      )),
    false
  ) AS pass_wins
) access;

-- Compare-and-swap: late Stripe events cannot affect a replacement attempt or resurrect a refund.
CREATE FUNCTION public.advance_season_supporter_pass(
  p_attempt_id uuid, p_state text, p_session_id text DEFAULT NULL,
  p_payment_id text DEFAULT NULL, p_paid_at timestamptz DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  owner_id uuid;
BEGIN
  UPDATE public.season_supporter_passes p SET
    stripe_session_id = coalesce(p.stripe_session_id, p_session_id),
    stripe_payment_id = coalesce(p.stripe_payment_id, p_payment_id),
    paid_at = coalesce(p.paid_at, p_paid_at),
    state = p_state,
    updated_at = CASE WHEN p.state = p_state THEN p.updated_at ELSE clock_timestamp() END
  WHERE p.attempt_id = p_attempt_id
    AND (p_session_id IS NULL OR p.stripe_session_id IS NULL OR p.stripe_session_id = p_session_id)
    AND (p_payment_id IS NULL OR p.stripe_payment_id IS NULL OR p.stripe_payment_id = p_payment_id)
    AND CASE p_state
      WHEN 'open' THEN p.state IN ('creating', 'open')
      WHEN 'processing' THEN p.state IN ('creating', 'open', 'processing')
      WHEN 'failed' THEN p.state IN ('creating', 'open', 'processing', 'failed')
      WHEN 'paid' THEN p.state IN ('creating', 'open', 'processing', 'paid')
      WHEN 'revoked' THEN p.state IN ('creating', 'open', 'processing', 'paid', 'revoked')
      ELSE false END
  RETURNING p.user_id INTO owner_id;
  -- FOUND distinguishes a matched detached receipt (NULL owner) from a lost
  -- payment. A refund can legitimately precede replay of the same paid event.
  IF NOT FOUND AND (p_state = 'paid' OR p_paid_at IS NOT NULL) AND NOT EXISTS (
    SELECT 1 FROM public.season_supporter_passes
    WHERE attempt_id = p_attempt_id AND state = 'revoked' AND stripe_payment_id = p_payment_id
      AND (stripe_session_id IS NULL OR stripe_session_id = p_session_id)
  ) THEN
    RAISE EXCEPTION 'unmatched_season_pass_payment';
  END IF;
  RETURN owner_id;
END;
$$;
REVOKE ALL ON FUNCTION public.advance_season_supporter_pass(uuid,text,text,text,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.advance_season_supporter_pass(uuid,text,text,text,timestamptz)
  TO service_role;

-- Only after a complete Stripe search and a quiet hour beyond the create cutoff.
CREATE FUNCTION public.release_stale_season_supporter_pass(p_attempt_id uuid)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  UPDATE public.season_supporter_passes SET state = 'failed', updated_at = clock_timestamp()
  WHERE attempt_id = p_attempt_id AND state = 'creating' AND user_id IS NOT NULL
    AND stripe_session_id IS NULL AND stripe_payment_id IS NULL AND paid_at IS NULL
    AND created_at <= now() - interval '24 hours'
  RETURNING user_id;
$$;
REVOKE ALL ON FUNCTION public.release_stale_season_supporter_pass(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_stale_season_supporter_pass(uuid) TO service_role;

CREATE VIEW public.detached_season_pass_receipts WITH (security_invoker = true) AS
SELECT attempt_id, season, stripe_payment_id, stripe_session_id, paid_at
FROM public.season_supporter_passes
WHERE user_id IS NULL AND state = 'paid' AND reviewed_at IS NULL;
REVOKE ALL ON public.detached_season_pass_receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.detached_season_pass_receipts TO service_role;

-- One snapshot on sign-in, including accounts that only have a pass.
CREATE VIEW public.supporter_account_status WITH (security_invoker = true) AS
SELECT a.user_id, s.tier, s.status, s.type, s.has_ever_supported, s.expires_at, s.started_at,
  s.one_time_tier, s.one_time_remaining_seconds, s.one_time_expires_at, s.stripe_subscription_id,
  p.state AS season_pass_state, active.paid_at AS pass_paid_at, active.expires_at AS pass_expires_at
FROM (SELECT auth.uid() AS user_id) a
LEFT JOIN public.supporters s ON s.user_id = a.user_id
LEFT JOIN public.season_supporter_passes p ON p.user_id = a.user_id AND p.season = 2
LEFT JOIN public.active_season_supporter_passes active ON active.user_id = a.user_id AND active.season = 2
WHERE s.user_id IS NOT NULL OR p.user_id IS NOT NULL;
REVOKE ALL ON public.supporter_account_status FROM PUBLIC, anon;
GRANT SELECT ON public.supporter_account_status TO authenticated;

-- Never publish the payment ledger or any Stripe identifier to Realtime.
CREATE TABLE public.season_pass_notifications (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.season_pass_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.season_pass_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.season_pass_notifications TO authenticated;
CREATE POLICY read_own_pass_notification ON public.season_pass_notifications
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
ALTER PUBLICATION supabase_realtime ADD TABLE public.season_pass_notifications;

-- Jobs follow the Discord identity, even across unlink, relink and account deletion.
-- A link change invalidates the snapshot but keeps the lease until the old writer finishes.
CREATE TABLE private.season_pass_discord_jobs (
  discord_id text PRIMARY KEY,
  due_at timestamptz NOT NULL DEFAULT now(),
  claim_token uuid UNIQUE,
  lease_until timestamptz,
  dirty boolean NOT NULL DEFAULT false,
  failures integer NOT NULL DEFAULT 0
);
CREATE INDEX season_pass_discord_due ON private.season_pass_discord_jobs (due_at, discord_id);
REVOKE ALL ON private.season_pass_discord_jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON private.season_pass_discord_jobs TO service_role;

CREATE FUNCTION private.enqueue_pass_discord(p_discord text)
RETURNS void LANGUAGE sql STRICT SET search_path = '' AS $$
  INSERT INTO private.season_pass_discord_jobs AS j (discord_id) VALUES (p_discord)
  ON CONFLICT (discord_id) DO UPDATE SET due_at = now(), failures = 0, dirty = j.claim_token IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION private.enqueue_pass_discord(text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.notify_pass_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.user_id IS NULL THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.season_pass_notifications (user_id) VALUES (NEW.user_id)
      ON CONFLICT (user_id) DO NOTHING;
  ELSIF NEW.state IS DISTINCT FROM OLD.state AND NEW.state NOT IN ('creating', 'open') THEN
    UPDATE public.season_pass_notifications SET updated_at = clock_timestamp() WHERE user_id = NEW.user_id;
  END IF;
  IF NEW.state IN ('paid', 'revoked') AND
    (TG_OP = 'INSERT' OR OLD.state IS DISTINCT FROM NEW.state OR OLD.paid_at IS DISTINCT FROM NEW.paid_at) THEN
    -- Serialize with the link trigger before taking the next READ COMMITTED snapshot.
    PERFORM pg_advisory_xact_lock(hashtext('pass-link'), hashtext(NEW.user_id::text));
    PERFORM private.enqueue_pass_discord(discord_user_id)
      FROM public.discord_account_links WHERE user_id = NEW.user_id;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.notify_pass_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER notify_pass_change AFTER INSERT OR UPDATE OF state, paid_at ON public.season_supporter_passes
  FOR EACH ROW EXECUTE FUNCTION private.notify_pass_change();

CREATE FUNCTION private.notify_pass_window()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.season_pass_notifications n SET updated_at = clock_timestamp()
  FROM public.season_supporter_passes p
  WHERE p.season = NEW.season AND p.state = 'paid' AND n.user_id = p.user_id;
  PERFORM private.enqueue_pass_discord(l.discord_user_id)
    FROM public.season_supporter_passes p JOIN public.discord_account_links l USING (user_id)
    WHERE p.season = NEW.season AND p.state = 'paid' ORDER BY l.discord_user_id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.notify_pass_window() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER notify_pass_window AFTER UPDATE OF ends_at ON public.season_supporter_pass_windows
  FOR EACH ROW WHEN (OLD.ends_at IS DISTINCT FROM NEW.ends_at) EXECUTE FUNCTION private.notify_pass_window();

CREATE FUNCTION private.notify_pass_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.discord_user_id = NEW.discord_user_id AND OLD.user_id = NEW.user_id THEN
    RETURN NULL;
  END IF;
  -- Unlink must also serialize with settlement, even before the first job
  -- exists. Lock both owners in a stable order if the link changes hands.
  PERFORM pg_advisory_xact_lock(hashtext('pass-link'), hashtext(owner_id::text))
    FROM (SELECT OLD.user_id AS owner_id UNION SELECT NEW.user_id) owners
    WHERE owner_id IS NOT NULL ORDER BY owner_id;
  IF TG_OP <> 'INSERT' AND EXISTS (
    SELECT 1 FROM private.season_pass_discord_jobs WHERE discord_id = OLD.discord_user_id
  ) THEN
    PERFORM private.enqueue_pass_discord(OLD.discord_user_id);
  END IF;
  IF TG_OP <> 'DELETE' AND (EXISTS (
    SELECT 1 FROM public.season_supporter_passes WHERE user_id = NEW.user_id AND state IN ('paid','revoked')
  ) OR EXISTS (SELECT 1 FROM private.season_pass_discord_jobs WHERE discord_id = NEW.discord_user_id)) THEN
    PERFORM private.enqueue_pass_discord(NEW.discord_user_id);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.notify_pass_link() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER notify_pass_link AFTER INSERT OR UPDATE OR DELETE ON public.discord_account_links
  FOR EACH ROW EXECUTE FUNCTION private.notify_pass_link();

-- A subscription or prepaid grant can start or change after the first pass sync.
CREATE FUNCTION private.notify_pass_billing()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT FROM public.season_supporter_passes WHERE user_id = NEW.user_id AND state = 'paid') THEN
    PERFORM private.enqueue_pass_discord(discord_user_id)
      FROM public.discord_account_links WHERE user_id = NEW.user_id;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.notify_pass_billing() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER notify_pass_billing AFTER INSERT OR UPDATE OF type, tier, status, expires_at,
  has_ever_supported, supporter_disqualified_at, one_time_tier, one_time_expires_at, one_time_remaining
  ON public.supporters FOR EACH ROW EXECUTE FUNCTION private.notify_pass_billing();

CREATE VIEW private.pass_discord_targets WITH (security_invoker = true) AS
SELECT j.discord_id, l.user_id,
  CASE WHEN e.status IN ('active','past_due') AND (e.expires_at > now() OR
    (e.expires_at IS NULL AND e.status = 'active')) THEN e.tier
    WHEN e.has_ever_supported THEN 'supporter' END AS tier,
  (SELECT least(max(p.expires_at), CASE WHEN e.tier = 'chad' AND e.expires_at > now()
      AND e.status IN ('active','past_due') THEN e.expires_at END)
    FROM public.active_season_supporter_passes p
    WHERE p.user_id = l.user_id HAVING count(*) > 0) AS next_expiry
FROM private.season_pass_discord_jobs j
LEFT JOIN public.discord_account_links l ON l.discord_user_id = j.discord_id
-- Keep the lookup parameterized by the claimed identity. Flattening this join
-- makes the batch acknowledgement re-evaluate the entire entitlement view.
LEFT JOIN LATERAL (
  SELECT tier, status, expires_at, has_ever_supported
  FROM public.supporter_entitlements WHERE user_id = l.user_id
  OFFSET 0
) e ON true;
REVOKE ALL ON private.pass_discord_targets FROM PUBLIC, anon, authenticated;
GRANT SELECT ON private.pass_discord_targets TO service_role;

CREATE FUNCTION public.claim_season_pass_discord()
RETURNS TABLE (discord_id text, claim_token uuid, user_id uuid, tier text)
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  WITH ready AS (
    SELECT j.discord_id FROM private.season_pass_discord_jobs j
    WHERE j.due_at <= now() AND (j.lease_until IS NULL OR j.lease_until <= now())
    ORDER BY j.due_at, j.discord_id LIMIT 25 FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE private.season_pass_discord_jobs j
    SET claim_token = gen_random_uuid(), lease_until = now() + interval '3 minutes', dirty = false
    FROM ready r WHERE j.discord_id = r.discord_id RETURNING j.discord_id, j.claim_token
  )
  SELECT c.discord_id, c.claim_token, t.user_id, t.tier FROM claimed c
  JOIN private.pass_discord_targets t USING (discord_id);
$$;
REVOKE ALL ON FUNCTION public.claim_season_pass_discord() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_season_pass_discord() TO service_role;

-- Acknowledge a batch in one transaction. Re-read the owner and tier after Discord writes.
CREATE FUNCTION public.finish_season_pass_discord(p_results jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  retries integer := 0;
  job record;
BEGIN
  FOR job IN
    SELECT j.discord_id, j.dirty, j.failures, r.success, t.next_expiry,
      t.user_id IS DISTINCT FROM r.user_id OR t.tier IS DISTINCT FROM r.tier AS changed
    FROM jsonb_to_recordset(p_results) AS r(claim_token uuid, user_id uuid, tier text, success boolean)
    JOIN private.season_pass_discord_jobs j USING (claim_token)
    JOIN private.pass_discord_targets t USING (discord_id)
    ORDER BY j.discord_id FOR UPDATE OF j
  LOOP
    IF NOT job.success OR job.dirty OR job.changed THEN
      UPDATE private.season_pass_discord_jobs SET claim_token = NULL, lease_until = NULL,
        failures = CASE WHEN job.success THEN 0 ELSE job.failures + 1 END,
        due_at = CASE WHEN job.success THEN now()
          ELSE now() + interval '1 minute' * (1 << least(job.failures, 6)) END
      WHERE discord_id = job.discord_id;
      IF job.success THEN retries := retries + 1; END IF;
    ELSIF job.next_expiry IS NOT NULL THEN
      UPDATE private.season_pass_discord_jobs SET claim_token = NULL, lease_until = NULL,
        failures = 0, due_at = job.next_expiry WHERE discord_id = job.discord_id;
    ELSE
      DELETE FROM private.season_pass_discord_jobs WHERE discord_id = job.discord_id;
    END IF;
  END LOOP;
  RETURN retries;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_season_pass_discord(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_season_pass_discord(jsonb) TO service_role;
