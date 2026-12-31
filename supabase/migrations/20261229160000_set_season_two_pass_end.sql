-- Give the open Season 2 pass window the confirmed season end. This closes new sales at that
-- time and gives existing passes an end date, subject to their 90-day minimum. The guards make
-- this a no-op where no window exists, an operator already set an end, or the season has advanced.
UPDATE public.season_supporter_pass_windows
SET ends_at = private.active_season_ends_at()
WHERE season = 2
  AND ends_at IS NULL
  AND private.active_season_number() = 2;
