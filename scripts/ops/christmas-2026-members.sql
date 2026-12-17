-- Run once during the December rollout, after installing the membership trigger.
INSERT INTO public.christmas_2026_members (user_id)
SELECT user_id FROM public.supporters
WHERE now() >= '2026-12-01 00:00Z' AND now() < '2027-01-01 00:00Z'
  AND has_ever_supported AND supporter_disqualified_at IS NULL
  AND (type = 'one_time' OR (type = 'subscription' AND stripe_subscription_id <> ''))
  AND status = 'active' AND (expires_at IS NULL OR expires_at > now())
ON CONFLICT DO NOTHING;
