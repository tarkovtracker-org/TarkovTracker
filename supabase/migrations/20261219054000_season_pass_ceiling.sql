-- Freeze the offer at reservation time. Original purchases and pending sessions
-- retain their old contract even when Stripe confirms payment after cutover.
ALTER TABLE public.season_supporter_passes
  ADD COLUMN capped boolean NOT NULL DEFAULT false,
  ADD COLUMN extended_until timestamptz,
  ADD CONSTRAINT pass_extension_finite CHECK (extended_until IS NULL OR
    (capped AND isfinite(extended_until) AND paid_at IS NOT NULL AND extended_until > paid_at + interval '8760 hours'));
GRANT SELECT(capped,extended_until) ON public.season_supporter_passes TO authenticated;

CREATE TABLE public.capped_pass_prices (price_id text PRIMARY KEY CHECK (price_id LIKE 'price_%'));
ALTER TABLE public.capped_pass_prices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.capped_pass_prices FROM PUBLIC,anon,authenticated;
GRANT SELECT, INSERT ON public.capped_pass_prices TO service_role;

CREATE FUNCTION private.stamp_pass_terms() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' OR OLD.attempt_id IS DISTINCT FROM NEW.attempt_id THEN
    NEW.capped := NEW.season = 2 AND EXISTS (
      SELECT 1 FROM public.capped_pass_prices WHERE price_id = NEW.stripe_price_id
    );
    NEW.extended_until := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.stamp_pass_terms() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER stamp_pass_terms BEFORE INSERT OR UPDATE OF attempt_id ON public.season_supporter_passes
FOR EACH ROW EXECUTE FUNCTION private.stamp_pass_terms();

-- A missing price registration must fail closed, never create an uncapped sale.
CREATE FUNCTION public.reserve_capped_season_supporter_pass(p_user_id uuid, p_season integer, p_price_id text)
RETURNS public.season_supporter_passes
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_season <> 2 OR (p_price_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.capped_pass_prices WHERE price_id = p_price_id
  )) THEN
    RETURN NULL;
  END IF;
  RETURN public.reserve_season_supporter_pass(p_user_id, p_season, p_price_id);
END $$;
REVOKE ALL ON FUNCTION public.reserve_capped_season_supporter_pass(uuid,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_capped_season_supporter_pass(uuid,integer,text) TO service_role;

-- PostgreSQL LEAST ignores null operands. Two nulls preserve open-ended legacy coverage.
CREATE OR REPLACE VIEW public.active_season_supporter_passes WITH (security_invoker = true) AS
SELECT p.user_id,p.season,p.paid_at,deadline.expires_at,
       p.paid_at + interval '2160 hours' AS guaranteed_until, limits.cap_at
FROM public.season_supporter_passes p
JOIN public.season_supporter_pass_windows w USING (season)
CROSS JOIN LATERAL (SELECT CASE WHEN p.capped THEN
  coalesce(p.extended_until, p.paid_at + interval '8760 hours') END AS cap_at) limits
CROSS JOIN LATERAL (SELECT least(limits.cap_at,
  CASE WHEN w.ends_at IS NOT NULL THEN greatest(p.paid_at + interval '2160 hours',w.ends_at) END
) AS expires_at) deadline
WHERE p.user_id IS NOT NULL AND p.state='paid' AND p.paid_at IS NOT NULL
  AND NOT private.season_pass_disqualified(p.user_id)
  AND (deadline.expires_at IS NULL OR deadline.expires_at > now());

CREATE TABLE private.season_pass_extensions (
  attempt_id uuid NOT NULL, actor uuid NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(),
  previous_cap timestamptz NOT NULL, new_cap timestamptz NOT NULL, reason text NOT NULL,
  PRIMARY KEY (attempt_id,previous_cap)
);
REVOKE ALL ON private.season_pass_extensions FROM PUBLIC,anon,authenticated;
GRANT INSERT ON private.season_pass_extensions TO service_role;

CREATE VIEW public.season_pass_reviews WITH (security_invoker=true) AS
SELECT user_id, paid_at, cap_at FROM public.active_season_supporter_passes
WHERE season=2 AND cap_at=expires_at
  AND now() >= (paid_at AT TIME ZONE 'UTC' + interval '9 months') AT TIME ZONE 'UTC';
REVOKE ALL ON public.season_pass_reviews FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.season_pass_reviews TO service_role;

CREATE FUNCTION public.extend_season_pass(p_actor uuid,p_user uuid,p_previous timestamptz,p_days integer,p_reason text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  receipt uuid;
  new_cap timestamptz;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_system WHERE user_id=p_actor AND is_admin)
    OR p_days IS NULL OR p_days NOT BETWEEN 1 AND 365
    OR coalesce(length(trim(p_reason)),0) NOT BETWEEN 3 AND 300 THEN
    RETURN NULL;
  END IF;
  PERFORM 1 FROM public.season_supporter_passes WHERE user_id=p_user AND season=2 FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM public.season_pass_reviews WHERE user_id=p_user AND cap_at=p_previous) THEN
    RETURN NULL;
  END IF;
  new_cap := p_previous + p_days * interval '24 hours';
  UPDATE public.season_supporter_passes SET extended_until=new_cap,updated_at=now()
    WHERE user_id=p_user AND season=2 AND capped AND state='paid' RETURNING attempt_id INTO STRICT receipt;
  INSERT INTO private.season_pass_extensions(attempt_id,actor,previous_cap,new_cap,reason)
    VALUES(receipt,p_actor,p_previous,new_cap,trim(p_reason));
  RETURN new_cap;
END $$;
REVOKE ALL ON FUNCTION public.extend_season_pass(uuid,uuid,timestamptz,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.extend_season_pass(uuid,uuid,timestamptz,integer,text) TO service_role;
CREATE OR REPLACE VIEW public.supporter_account_status WITH (security_invoker = true) AS
SELECT a.user_id, s.tier, s.status, s.type, s.has_ever_supported, s.expires_at, s.started_at,
  s.one_time_tier, s.one_time_remaining_seconds, s.one_time_expires_at, s.stripe_subscription_id,
  p.state AS season_pass_state, active.paid_at AS pass_paid_at, active.expires_at AS pass_expires_at,
  EXISTS (SELECT 1 FROM public.christmas_2026_badges b WHERE b.user_id = a.user_id) AS christmas_2026, p.capped AS pass_capped, active.cap_at AS pass_cap_at
FROM (SELECT auth.uid() AS user_id) a
LEFT JOIN public.supporters s ON s.user_id = a.user_id
LEFT JOIN public.season_supporter_passes p ON p.user_id = a.user_id AND p.season = 2
LEFT JOIN public.active_season_supporter_passes active ON active.user_id = a.user_id AND active.season = 2
WHERE s.user_id IS NOT NULL OR p.user_id IS NOT NULL;

CREATE FUNCTION private.notify_cap_extension() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE public.season_pass_notifications SET updated_at=clock_timestamp() WHERE user_id=NEW.user_id;
  PERFORM pg_advisory_xact_lock(hashtext('pass-link'),hashtext(NEW.user_id::text));
  PERFORM private.enqueue_pass_discord(discord_user_id) FROM public.discord_account_links WHERE user_id=NEW.user_id;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.notify_cap_extension() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER notify_cap_extension AFTER UPDATE OF extended_until ON public.season_supporter_passes
  FOR EACH ROW WHEN (OLD.extended_until IS DISTINCT FROM NEW.extended_until)
  EXECUTE FUNCTION private.notify_cap_extension();
