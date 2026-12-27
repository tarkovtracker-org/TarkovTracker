-- Advance the active season while private.seasonal_tracking_open() stays false.
-- Season 1 rows are kept as history. A NULL date means it is not officially announced.
CREATE OR REPLACE FUNCTION private.active_season_number()
RETURNS SMALLINT
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT 2::SMALLINT;
$$;

CREATE OR REPLACE FUNCTION private.active_season_starts_on()
RETURNS DATE
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT NULL::DATE;
$$;

CREATE OR REPLACE FUNCTION private.active_season_ends_at()
RETURNS TIMESTAMPTZ
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT NULL::TIMESTAMPTZ;
$$;
