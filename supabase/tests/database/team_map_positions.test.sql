BEGIN;
SELECT plan(44);

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-000000000a01', 'map-owner@example.invalid'),
  ('00000000-0000-4000-8000-000000000a02', 'map-member@example.invalid'),
  ('00000000-0000-4000-8000-000000000a03', 'map-third@example.invalid'),
  ('00000000-0000-4000-8000-000000000a04', 'map-outsider@example.invalid');
INSERT INTO public.teams (id, name, join_code, owner_id, game_mode) VALUES
  ('00000000-0000-4000-8000-000000000b01', 'map-team', 'map-team-code',
    '00000000-0000-4000-8000-000000000a01', 'pvp');
INSERT INTO public.team_memberships (team_id, user_id, role, game_mode) VALUES
  ('00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000a01', 'owner', 'pvp'),
  ('00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000a02', 'member', 'pvp'),
  ('00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000a03', 'member', 'pvp');

-- Every helper answers for the signed-in caller, exactly as the browser asks.
CREATE FUNCTION pg_temp.topic_as(p_user text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE topic text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000' || p_user, true);
  PERFORM set_config('request.jwt.claims', json_build_object(
    'sub', '00000000-0000-4000-8000-000000000' || p_user, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  topic := public.get_team_map_access('00000000-0000-4000-8000-000000000b01') ->> 'topic';
  RESET ROLE;
  RETURN topic;
END $$;
CREATE FUNCTION pg_temp.may_join(p_user text, p_topic text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE allowed boolean;
BEGIN
  PERFORM pg_temp.topic_as(p_user);
  SET LOCAL ROLE authenticated;
  allowed := private.can_use_team_map_topic(p_topic);
  RESET ROLE;
  RETURN allowed;
END $$;

SELECT is(pg_temp.topic_as('a01'), NULL, 'a team without a supporter is locked for its owner');
SELECT is(pg_temp.topic_as('a02'), NULL, 'a team without a supporter is locked for its members');

-- One member's subscription unlocks the whole team.
INSERT INTO public.supporters (user_id, tier, type, status, has_ever_supported, expires_at)
VALUES ('00000000-0000-4000-8000-000000000a02', 'scav', 'subscription', 'active', true, now() + interval '1 day');
SELECT isnt(pg_temp.topic_as('a02'), NULL, 'the supporter can use team positions');
SELECT isnt(pg_temp.topic_as('a01'), NULL, 'a non-supporter teammate can use team positions');
SELECT is(pg_temp.topic_as('a01'), pg_temp.topic_as('a02'), 'teammates share one topic');
SELECT is(pg_temp.topic_as('a03'), pg_temp.topic_as('a02'), 'every teammate shares that topic');
SELECT matches(pg_temp.topic_as('a01'),
  '^team-map:00000000-0000-4000-8000-000000000b01:[0-9a-f]{32}$', 'the topic names the team and roster');
SELECT is(pg_temp.topic_as('a04'), NULL, 'someone outside the team gets no topic');
CREATE FUNCTION pg_temp.members_as(p_user text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE members jsonb;
BEGIN
  PERFORM pg_temp.topic_as(p_user);
  SET LOCAL ROLE authenticated;
  members := public.get_team_map_access('00000000-0000-4000-8000-000000000b01') -> 'members';
  RESET ROLE;
  RETURN members;
END $$;
SELECT is(pg_temp.members_as('a01'),
  (SELECT jsonb_object_agg(user_id, extract(epoch FROM joined_at)::text)
   FROM public.team_memberships WHERE team_id = '00000000-0000-4000-8000-000000000b01'),
  'the topic comes with everyone it reaches and when each joined');

CREATE TEMP TABLE map_topic AS SELECT pg_temp.topic_as('a01') AS topic;
SELECT ok(pg_temp.may_join('a01', (SELECT topic FROM map_topic)), 'a non-supporter teammate may join');
SELECT ok(pg_temp.may_join('a02', (SELECT topic FROM map_topic)), 'the supporter may join');
SELECT ok(NOT pg_temp.may_join('a04', (SELECT topic FROM map_topic)), 'an outsider with the topic may not join');
SELECT ok(NOT pg_temp.may_join('a01', 'team-map:00000000-0000-4000-8000-000000000b01'),
  'a topic without the roster is refused');
SELECT ok(NOT pg_temp.may_join('a01', 'team:00000000-0000-4000-8000-000000000b01'),
  'the read-only team topic is never writable through this rule');
SELECT ok(NOT pg_temp.may_join('a01', 'team-map:not-a-team:' || md5('x')), 'a malformed topic is refused');

-- Exercise the installed policies as the browser role, including their conjunction with membership.
SELECT set_config('realtime.topic', (SELECT topic FROM map_topic), true);
SELECT pg_temp.topic_as('a01');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$
  INSERT INTO realtime.messages (topic, extension, event, private)
  VALUES (realtime.topic(), 'broadcast', 'map-policy-test', true)
$$, 'a member can broadcast to the supported topic');
SELECT is((SELECT count(*) FROM realtime.messages WHERE topic = realtime.topic() AND event = 'map-policy-test'),
  1::bigint, 'a member can read the broadcast');
RESET ROLE;
SELECT pg_temp.topic_as('a04');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*) FROM realtime.messages WHERE topic = realtime.topic() AND event = 'map-policy-test'),
  0::bigint, 'an outsider cannot read the broadcast');
SELECT throws_ok($$
  INSERT INTO realtime.messages (topic, extension, event, private)
  VALUES (realtime.topic(), 'broadcast', 'map-policy-test', true)
$$, '42501', NULL, 'an outsider cannot broadcast to the supported topic');
RESET ROLE;

-- A departure moves everyone else to a new topic, so a cached join on the old one hears nothing.
DELETE FROM public.team_memberships WHERE user_id = '00000000-0000-4000-8000-000000000a03';
SELECT isnt(pg_temp.topic_as('a01'), (SELECT topic FROM map_topic), 'a departure changes the topic');
SELECT ok(NOT pg_temp.may_join('a01', (SELECT topic FROM map_topic)), 'the previous topic is retired');
SELECT is(pg_temp.topic_as('a03'), NULL, 'a former member gets no topic');
SELECT ok(NOT pg_temp.may_join('a03', pg_temp.topic_as('a01')), 'a former member may not join the new topic');

-- Rejoining starts a new membership: neither the old topic nor the old join time comes back.
CREATE TEMP TABLE shrunk AS SELECT pg_temp.topic_as('a01') AS topic;
INSERT INTO public.team_memberships (team_id, user_id, role, game_mode, joined_at) VALUES
  ('00000000-0000-4000-8000-000000000b01', '00000000-0000-4000-8000-000000000a03', 'member', 'pvp',
    now() + interval '1 second');
SELECT isnt(pg_temp.topic_as('a01'), (SELECT topic FROM map_topic),
  'the same people after a rejoin get a different topic');
SELECT ok(NOT pg_temp.may_join('a03', (SELECT topic FROM map_topic)),
  'the returning member may not use the topic from before they left');
SELECT ok(NOT pg_temp.may_join('a01', (SELECT topic FROM shrunk)),
  'the topic from while they were away is retired');
SELECT set_config('realtime.topic', (SELECT topic FROM map_topic), true);
SELECT pg_temp.topic_as('a03');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$
  INSERT INTO realtime.messages (topic, extension, event, private)
  VALUES (current_setting('realtime.topic'), 'broadcast', 'position', true)
$$, '42501', NULL, 'a returning member cannot broadcast on the earlier topic');
RESET ROLE;
SELECT ok(NOT has_table_privilege('authenticated', 'public.team_memberships', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.team_memberships', 'INSERT'),
  'clients cannot set their own join time');
UPDATE public.team_memberships SET joined_at = NULL
  WHERE user_id = '00000000-0000-4000-8000-000000000a03';
SELECT is(pg_temp.topic_as('a01'), NULL, 'a membership without a join time locks the team');
DELETE FROM public.team_memberships WHERE user_id = '00000000-0000-4000-8000-000000000a03';

-- Support that lapses locks the team again, whoever asks.
UPDATE public.supporters SET expires_at = now() - interval '1 second';
SELECT is(pg_temp.topic_as('a01'), NULL, 'lapsed support locks the team');
UPDATE public.supporters SET status = 'past_due', expires_at = now() + interval '1 day';
SELECT isnt(pg_temp.topic_as('a01'), NULL, 'support in its payment grace period still counts');
UPDATE public.supporters SET status = 'cancelled';
SELECT is(pg_temp.topic_as('a01'), NULL, 'cancelled support locks the team');
UPDATE public.supporters SET type = 'one_time', status = 'active';
SELECT isnt(pg_temp.topic_as('a01'), NULL, 'a one-time contribution counts while it is active');
UPDATE public.supporters SET supporter_disqualified_at = now();
SELECT is(pg_temp.topic_as('a01'), NULL, 'disqualified support never counts');
DELETE FROM public.supporters;

-- A teammate's Season Pass counts even though the pass view hides other accounts from callers.
INSERT INTO public.season_supporter_pass_windows VALUES (2, now() - interval '1 day', NULL)
ON CONFLICT (season) DO UPDATE SET starts_at = excluded.starts_at, ends_at = NULL;
INSERT INTO public.season_supporter_passes (user_id, season, stripe_price_id, stripe_payment_id, state, paid_at)
VALUES ('00000000-0000-4000-8000-000000000a02', 2, 'price_map', 'pi_map', 'paid', now());
SELECT isnt(pg_temp.topic_as('a02'), NULL, 'a pass holder can use team positions');
SELECT isnt(pg_temp.topic_as('a01'), NULL, 'a pass holder unlocks a teammate');
SELECT pg_temp.topic_as('a01');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*) FROM public.active_season_supporter_passes), 0::bigint,
  'the pass view still hides a teammate pass');
RESET ROLE;
UPDATE public.season_supporter_passes SET state = 'revoked';
SELECT is(pg_temp.topic_as('a01'), NULL, 'a refunded pass locks the team');

SELECT ok(NOT has_function_privilege('authenticated', 'private.has_active_support(uuid)', 'EXECUTE'),
  'clients cannot ask whether one account supports');
SELECT ok(NOT has_function_privilege('anon', 'public.get_team_map_access(uuid)', 'EXECUTE'),
  'signed-out callers cannot ask for a topic');

SELECT is((SELECT array_agg(cmd ORDER BY cmd) FROM pg_policies
  WHERE schemaname = 'realtime' AND tablename = 'messages' AND policyname LIKE 'Supported team members can%'
    AND roles = '{authenticated}' AND coalesce(qual, with_check) LIKE '%can_use_team_map_topic%'
    AND coalesce(qual, with_check) LIKE '%broadcast%'),
  ARRAY['INSERT', 'SELECT'], 'receiving and sending use the same rule');
SELECT is((SELECT count(*) FROM pg_policies
  WHERE schemaname = 'realtime' AND tablename = 'messages' AND cmd IN ('INSERT', 'ALL')
    AND coalesce(with_check, qual) NOT LIKE '%can_use_team_map_topic%'),
  0::bigint, 'no other policy lets a client broadcast');
SELECT is((SELECT count(*) FROM pg_policies
  WHERE schemaname = 'realtime' AND tablename = 'messages'
    AND policyname = 'Team members can receive team broadcasts' AND cmd = 'SELECT'),
  1::bigint, 'the team topic keeps its read-only rule');
SELECT is((SELECT count(*) FROM information_schema.role_table_grants
  WHERE table_schema = 'private' AND table_name = 'season_pass_coverage' AND grantee IN ('anon', 'PUBLIC')),
  0::bigint, 'pass coverage is not readable without an account');

SELECT * FROM finish();
ROLLBACK;
