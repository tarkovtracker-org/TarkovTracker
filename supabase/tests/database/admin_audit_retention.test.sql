BEGIN;

SELECT plan(10);

INSERT INTO auth.users (id) VALUES ('5d889644-74db-4af1-adbc-3fa76cf94138');

SELECT table_privs_are('public', 'app_settings', 'anon', ARRAY[]::TEXT[],
  'guests cannot read or modify the durable purge timestamp');
SELECT table_privs_are('public', 'app_settings', 'authenticated', ARRAY[]::TEXT[],
  'signed-in clients cannot read or modify the durable purge timestamp directly');

SET LOCAL ROLE service_role;
INSERT INTO public.admin_audit_log (admin_user_id, action, details, created_at) VALUES
  ('5d889644-74db-4af1-adbc-3fa76cf94138', 'cache_purge', '{"success":true}',
    NOW() - INTERVAL '91 days');
SELECT is(
  (SELECT (value->>'lastPurgeAt')::TIMESTAMPTZ FROM public.app_settings WHERE key = 'tarkov_cache_purge'),
  NOW() - INTERVAL '91 days',
  'a successful game-data purge persists its audit timestamp using the server writer role'
);
INSERT INTO public.admin_audit_log (admin_user_id, action, details, created_at) VALUES
  ('5d889644-74db-4af1-adbc-3fa76cf94138', 'cache_purge', '{"success":true}',
    NOW() - INTERVAL '92 days'),
  ('5d889644-74db-4af1-adbc-3fa76cf94138', 'cache_purge', '{"success":false}', NOW()),
  ('5d889644-74db-4af1-adbc-3fa76cf94138', 'twitch_config_cache_purge', '{"success":true}', NOW()),
  ('5d889644-74db-4af1-adbc-3fa76cf94138', 'supporter_override', '{}', NOW() - INTERVAL '90 days');
SELECT is(
  (SELECT (value->>'lastPurgeAt')::TIMESTAMPTZ FROM public.app_settings WHERE key = 'tarkov_cache_purge'),
  NOW() - INTERVAL '91 days',
  'older, failed, unrelated and Twitch-only events cannot replace the marker'
);
RESET ROLE;

SELECT is(
  (SELECT schedule FROM cron.job WHERE jobname = 'admin-audit-log-retention' AND active),
  '20 4 * * *',
  'the admin audit cleanup is scheduled daily'
);
SELECT lives_ok(
  (SELECT command FROM cron.job WHERE jobname = 'admin-audit-log-retention' AND active),
  'the registered cron command runs'
);
SELECT is(
  (SELECT COUNT(*)::INTEGER FROM public.admin_audit_log
    WHERE admin_user_id = '5d889644-74db-4af1-adbc-3fa76cf94138' AND created_at < NOW() - INTERVAL '90 days'),
  0,
  'audit entries older than 90 days are removed'
);
SELECT is(
  (SELECT COUNT(*)::INTEGER FROM public.admin_audit_log
    WHERE admin_user_id = '5d889644-74db-4af1-adbc-3fa76cf94138'),
  3,
  'the exact cutoff and newer entries survive'
);
SELECT is(
  (SELECT (value->>'lastPurgeAt')::TIMESTAMPTZ FROM public.app_settings WHERE key = 'tarkov_cache_purge'),
  NOW() - INTERVAL '91 days',
  'the last successful purge survives deletion of its audit entry'
);

SET LOCAL ROLE service_role;
INSERT INTO public.admin_audit_log (admin_user_id, action, details, created_at)
VALUES ('5d889644-74db-4af1-adbc-3fa76cf94138', 'cache_purge', '{"success":true}', NOW());
SELECT is(
  (SELECT (value->>'lastPurgeAt')::TIMESTAMPTZ FROM public.app_settings WHERE key = 'tarkov_cache_purge'),
  NOW(),
  'a subsequent successful purge advances the marker'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
