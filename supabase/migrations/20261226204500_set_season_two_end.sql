-- Season 2 ends when the in-game season countdown runs out: 09:00 UTC on June 30, 2027.
-- Keep in step with ACTIVE_SEASON.endsAt in the app.
CREATE OR REPLACE FUNCTION private.active_season_ends_at()
RETURNS TIMESTAMPTZ
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT TIMESTAMPTZ '2027-06-30 09:00:00+00';
$$;
