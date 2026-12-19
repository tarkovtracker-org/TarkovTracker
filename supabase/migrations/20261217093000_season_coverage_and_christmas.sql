CREATE OR REPLACE VIEW public.active_season_supporter_passes WITH (security_invoker = true) AS
SELECT p.user_id, p.season, p.paid_at,
  CASE WHEN w.ends_at IS NOT NULL THEN greatest(p.paid_at + interval '2160 hours', w.ends_at) END AS expires_at,
  p.paid_at + interval '2160 hours' AS guaranteed_until
FROM public.season_supporter_passes p
JOIN public.season_supporter_pass_windows w USING (season)
WHERE p.user_id IS NOT NULL AND p.state = 'paid' AND p.paid_at IS NOT NULL
  AND NOT private.season_pass_disqualified(p.user_id)
  AND (w.ends_at IS NULL OR greatest(p.paid_at + interval '2160 hours', w.ends_at) > now());

-- Capture paid membership before a renewal or cancellation can overwrite it.
CREATE TABLE public.christmas_2026_members (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public.christmas_2026_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.christmas_2026_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.christmas_2026_members TO authenticated;
GRANT ALL ON public.christmas_2026_members TO service_role;
CREATE POLICY own_christmas_membership ON public.christmas_2026_members
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION private.record_christmas_member() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF now() >= '2026-12-01 00:00Z' AND now() < '2027-01-01 00:00Z'
    AND NEW.has_ever_supported AND NEW.supporter_disqualified_at IS NULL
    AND (NEW.type = 'one_time' OR (NEW.type = 'subscription' AND NEW.stripe_subscription_id <> ''))
    AND NEW.status = 'active' AND (NEW.expires_at IS NULL OR NEW.expires_at > now())
  THEN
    INSERT INTO public.christmas_2026_members VALUES (NEW.user_id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.record_christmas_member() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER record_christmas_member AFTER INSERT OR UPDATE ON public.supporters
  FOR EACH ROW EXECUTE FUNCTION private.record_christmas_member();

CREATE VIEW public.christmas_2026_badges WITH (security_invoker = true) AS
SELECT m.user_id FROM public.christmas_2026_members m
JOIN public.supporters s USING (user_id)
WHERE s.has_ever_supported AND s.supporter_disqualified_at IS NULL
UNION
SELECT p.user_id FROM public.season_supporter_passes p
WHERE p.season = 2 AND p.state = 'paid' AND p.user_id IS NOT NULL
  AND p.paid_at >= '2026-12-01 00:00Z' AND p.paid_at < '2027-01-01 00:00Z'
  AND NOT private.season_pass_disqualified(p.user_id);
REVOKE ALL ON public.christmas_2026_badges FROM PUBLIC, anon;
GRANT SELECT ON public.christmas_2026_badges TO authenticated, service_role;

create or replace view public.shared_profile_supporter_badges
with (security_invoker = true)
as
select
  progress.user_id,
  progress.game_mode,
  progress.season_number,
  case
    when supporter.type = 'subscription'
      and supporter.status = 'active'
      and supporter.stripe_subscription_id <> ''
      and (supporter.expires_at is null or supporter.expires_at > now())
      then 'active_subscriber'
    else 'supporter'
  end as badge, holiday.user_id is not null as christmas_2026
from public.user_game_mode_progress as progress
join public.user_preferences as preferences on preferences.user_id = progress.user_id
left join public.supporters as supporter on supporter.user_id = progress.user_id
left join public.christmas_2026_badges holiday on holiday.user_id = progress.user_id
left join public.active_season_supporter_passes pass on pass.user_id = progress.user_id and pass.season = 2
where progress.profile_public
  and preferences.show_supporter_badge
  and preferences.streamer_mode is not true
  and (supporter.has_ever_supported or holiday.user_id is not null or pass.user_id is not null)
  and supporter.supporter_disqualified_at is null;
CREATE OR REPLACE VIEW public.supporter_account_status WITH (security_invoker = true) AS
SELECT a.user_id, s.tier, s.status, s.type, s.has_ever_supported, s.expires_at, s.started_at,
  s.one_time_tier, s.one_time_remaining_seconds, s.one_time_expires_at, s.stripe_subscription_id,
  p.state AS season_pass_state, active.paid_at AS pass_paid_at, active.expires_at AS pass_expires_at,
  EXISTS (SELECT 1 FROM public.christmas_2026_badges b WHERE b.user_id = a.user_id) AS christmas_2026
FROM (SELECT auth.uid() AS user_id) a
LEFT JOIN public.supporters s ON s.user_id = a.user_id
LEFT JOIN public.season_supporter_passes p ON p.user_id = a.user_id AND p.season = 2
LEFT JOIN public.active_season_supporter_passes active ON active.user_id = a.user_id AND active.season = 2
WHERE s.user_id IS NOT NULL OR p.user_id IS NOT NULL;
