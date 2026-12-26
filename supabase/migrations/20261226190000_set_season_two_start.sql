-- Season 2 starts with the 1.4.0.0 update that Battlestate began installing at 07:00 UTC on
-- December 26, 2026. The app keeps the exact instant; this function stores only its UTC date.
CREATE OR REPLACE FUNCTION private.active_season_starts_on()
RETURNS DATE
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT DATE '2026-12-26';
$$;
