-- Reopen Seasonal writes. Merge only after the Season 2 values are verified in production;
-- otherwise this reopens Season 1.
CREATE OR REPLACE FUNCTION private.seasonal_tracking_open()
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT true $$;
