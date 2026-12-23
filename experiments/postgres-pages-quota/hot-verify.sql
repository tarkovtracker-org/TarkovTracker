DO $$
DECLARE
  total integer;
  admitted integer;
  distinct_remaining integer;
  distinct_windows integer;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE allowed),
    count(DISTINCT remaining) FILTER (WHERE allowed), count(DISTINCT reset_at)
  INTO total, admitted, distinct_remaining, distinct_windows
  FROM pages_quota_lab.bench_outcomes;
  IF (total, admitted, distinct_remaining, distinct_windows) <> (500, 120, 120, 1) THEN
    RAISE EXCEPTION 'unexpected concurrency results: total %, admitted %, remaining %, windows %',
      total, admitted, distinct_remaining, distinct_windows;
  END IF;
END;
$$;
SELECT count(*) AS attempts, count(*) FILTER (WHERE allowed) AS admitted,
  count(*) FILTER (WHERE NOT allowed) AS denied FROM pages_quota_lab.bench_outcomes;
