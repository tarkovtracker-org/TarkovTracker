-- Run after quota.sql on a fresh disposable PostgreSQL database.
DO $$
DECLARE
  subject constant text := repeat('a', 64);
  other_subject constant text := repeat('b', 64);
  first_reset timestamptz;
  r record;
  removed integer;
BEGIN
  SELECT * INTO STRICT r FROM pages_quota_lab.consume('profile-minute', subject, 2, 60);
  first_reset := r.reset_at;
  IF r.allowed IS DISTINCT FROM true OR r.remaining <> 1
    OR first_reset < clock_timestamp() + interval '55 seconds'
    OR first_reset > clock_timestamp() + interval '60 seconds' THEN
    RAISE EXCEPTION 'wrong first verdict: %', r;
  END IF;
  SELECT * INTO STRICT r FROM pages_quota_lab.consume('profile-minute', subject, 2, 60);
  IF r.allowed IS DISTINCT FROM true OR r.remaining <> 0 OR r.reset_at <> first_reset THEN
    RAISE EXCEPTION 'wrong second verdict: %', r;
  END IF;
  SELECT * INTO STRICT r FROM pages_quota_lab.consume('profile-minute', subject, 2, 60);
  IF r.allowed IS DISTINCT FROM false OR r.remaining <> 0 OR r.reset_at <> first_reset THEN
    RAISE EXCEPTION 'wrong denial: %', r;
  END IF;
  SELECT * INTO STRICT r FROM pages_quota_lab.consume('profile-minute', subject, 3, 60);
  IF r.allowed IS DISTINCT FROM true OR r.remaining <> 0 OR r.reset_at <> first_reset THEN
    RAISE EXCEPTION 'wrong verdict after limit increase: %', r;
  END IF;
  SELECT * INTO STRICT r FROM pages_quota_lab.consume('profile-hour', subject, 2, 3600);
  IF r.allowed IS DISTINCT FROM true OR r.remaining <> 1
    OR r.reset_at < clock_timestamp() + interval '3595 seconds' THEN
    RAISE EXCEPTION 'wrong isolation or hour window: %', r;
  END IF;
  SELECT * INTO STRICT r FROM pages_quota_lab.consume('profile-minute', other_subject, 2, 60);
  IF r.allowed IS DISTINCT FROM true OR r.remaining <> 1 THEN
    RAISE EXCEPTION 'wrong subject isolation: %', r;
  END IF;
  SELECT * INTO STRICT r FROM pages_quota_lab.consume('profile-minute', subject, 1, 30);
  IF r.allowed IS DISTINCT FROM true OR r.remaining <> 0 OR r.reset_at >= first_reset THEN
    RAISE EXCEPTION 'changed window did not start over: %', r;
  END IF;
  UPDATE pages_quota_lab.windows SET reset_at = clock_timestamp() - interval '1 second'
  WHERE scope = 'profile-minute' AND subject_key = subject;
  SELECT * INTO STRICT r FROM pages_quota_lab.consume('profile-minute', subject, 1, 60);
  IF r.allowed IS DISTINCT FROM true OR r.remaining <> 0 OR r.reset_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'expired window did not start over: %', r;
  END IF;
  BEGIN
    PERFORM pages_quota_lab.consume('profile-minute', '192.0.2.5', 2, 60);
    RAISE EXCEPTION 'accepted a raw address';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  INSERT INTO pages_quota_lab.windows VALUES
    ('cleanup', repeat('c', 64), 1, 60, clock_timestamp() - interval '3 seconds'),
    ('cleanup', repeat('d', 64), 1, 60, clock_timestamp() - interval '2 seconds'),
    ('cleanup', repeat('e', 64), 1, 60, clock_timestamp() + interval '1 hour');
  removed := pages_quota_lab.prune_expired(1);
  IF removed <> 1 OR EXISTS (
    SELECT 1 FROM pages_quota_lab.windows WHERE scope = 'cleanup' AND subject_key = repeat('c', 64)
  ) THEN RAISE EXCEPTION 'cleanup did not remove one oldest window'; END IF;
  removed := pages_quota_lab.prune_expired(1);
  IF removed <> 1 THEN RAISE EXCEPTION 'cleanup missed an expired row'; END IF;
  removed := pages_quota_lab.prune_expired(1);
  IF removed <> 0 OR NOT EXISTS (
    SELECT 1 FROM pages_quota_lab.windows WHERE scope = 'cleanup' AND subject_key = repeat('e', 64)
  ) THEN RAISE EXCEPTION 'cleanup removed an active row or missed an expired row'; END IF;

  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
    WHERE n.nspname = 'pages_quota_lab' AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'
  ) THEN RAISE EXCEPTION 'public execution granted'; END IF;
END;
$$;
