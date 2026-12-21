BEGIN;
INSERT INTO pages_quota_lab.bench_outcomes (allowed, remaining, reset_at)
SELECT * FROM pages_quota_lab.consume('concurrency', repeat('f', 64), 120, 60);
COMMIT;
