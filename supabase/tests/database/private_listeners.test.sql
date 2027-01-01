BEGIN;
SELECT plan(4);
INSERT INTO auth.users(id) VALUES ('00000000-0000-4000-8000-000000000001');
INSERT INTO public.teams(id,name,join_code,owner_id,game_mode)
VALUES ('00000000-0000-4000-8000-000000000002','private-listener','private-code',
        '00000000-0000-4000-8000-000000000001','pvp');
INSERT INTO public.team_memberships(team_id,user_id,role,game_mode)
VALUES ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','owner','pvp');

INSERT INTO realtime.messages(topic,extension,event,private)
VALUES ('listener-probe','broadcast','listener-probe',true);
CREATE FUNCTION pg_temp.can_join(topic_name text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('realtime.topic',topic_name,true);
  RETURN EXISTS (SELECT 1 FROM realtime.messages WHERE event = 'listener-probe');
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.can_join(text) TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
SELECT ok(bool_and(pg_temp.can_join(prefix || auth.uid()::text)), 'own listener topics are readable')
FROM unnest(ARRAY['user_progress_', 'supporters:', 'system-team-memberships-', 'public:user_system:user_id=eq.']) prefix;
SELECT ok(pg_temp.can_join('public:teams:id=eq.00000000-0000-4000-8000-000000000002'), 'member joins team listener');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
SELECT ok(NOT bool_or(pg_temp.can_join(prefix || '00000000-0000-4000-8000-000000000001')),
  'other accounts cannot join personal topics')
FROM unnest(ARRAY['user_progress_', 'supporters:', 'system-team-memberships-', 'public:user_system:user_id=eq.']) prefix;
SELECT ok(NOT pg_temp.can_join('public:teams:id=eq.00000000-0000-4000-8000-000000000002'), 'nonmember cannot join team listener');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
