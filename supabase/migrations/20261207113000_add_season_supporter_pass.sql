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
  discord_reconciled_at timestamptz,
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
    SELECT 1 FROM public.supporter_entitlements e
    WHERE e.user_id = p_user_id AND e.tier IN ('timmy', 'chad')
      AND e.type = 'subscription' AND e.status IN ('active', 'past_due')
      AND (e.expires_at IS NULL OR e.expires_at > now())
  ) THEN
    RETURN NULL;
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
CREATE OR REPLACE VIEW public.supporter_entitlements WITH (security_invoker = true) AS
WITH billing AS (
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
) credit
), passes AS NOT MATERIALIZED (
  SELECT DISTINCT ON (user_id) user_id, paid_at, expires_at
  FROM public.active_season_supporter_passes
  ORDER BY user_id, expires_at DESC NULLS FIRST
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
LEFT JOIN billing b ON b.user_id = a.user_id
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
    updated_at = CASE WHEN p.state = p_state THEN p.updated_at ELSE clock_timestamp() END,
    discord_reconciled_at = CASE WHEN p.state = p_state THEN p.discord_reconciled_at END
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
  RETURN owner_id;
END;
$$;
REVOKE ALL ON FUNCTION public.advance_season_supporter_pass(uuid,text,text,text,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.advance_season_supporter_pass(uuid,text,text,text,timestamptz)
  TO service_role;

CREATE FUNCTION public.pending_season_pass_discord_sync()
RETURNS TABLE (attempt_id uuid, user_id uuid, updated_at timestamptz)
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT p.attempt_id, p.user_id, p.updated_at
  FROM public.season_supporter_passes p JOIN public.season_supporter_pass_windows w USING (season)
  WHERE p.user_id IS NOT NULL AND p.state IN ('paid', 'revoked') AND (
    p.discord_reconciled_at IS NULL OR
    (p.state = 'paid'
      AND greatest(p.paid_at + interval '2160 hours', w.ends_at) <= now()
      AND p.discord_reconciled_at < greatest(p.paid_at + interval '2160 hours', w.ends_at))
  )
  ORDER BY p.discord_reconciled_at NULLS FIRST, p.updated_at, p.attempt_id
  LIMIT 25;
$$;
REVOKE ALL ON FUNCTION public.pending_season_pass_discord_sync() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pending_season_pass_discord_sync() TO service_role;
