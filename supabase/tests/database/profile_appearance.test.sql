BEGIN;
SELECT plan(7);

INSERT INTO auth.users (id, email) VALUES
  ('f0000000-0000-4000-8000-000000000001', 'appearance-owner@example.invalid'),
  ('f0000000-0000-4000-8000-000000000002', 'appearance-viewer@example.invalid');

SELECT ok(NOT has_table_privilege('anon', 'public.user_profile_appearance', 'SELECT'),
  'anonymous users cannot query appearance rows directly');
SELECT ok(has_table_privilege('service_role', 'public.user_profile_appearance', 'SELECT'),
  'the profile server can read after its public visibility checks');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'f0000000-0000-4000-8000-000000000001';
INSERT INTO public.user_profile_appearance (user_id, appearance) VALUES
  ('f0000000-0000-4000-8000-000000000001', '{"bio":"published"}');
SELECT is((SELECT appearance->>'bio' FROM public.user_profile_appearance),
  'published', 'the owner can publish and read their appearance');

SET LOCAL request.jwt.claim.sub = 'f0000000-0000-4000-8000-000000000002';
SELECT is((SELECT count(*) FROM public.user_profile_appearance), 0::bigint,
  'another account cannot read the owner row');
SELECT throws_ok(
  $$INSERT INTO public.user_profile_appearance (user_id, appearance)
    VALUES ('f0000000-0000-4000-8000-000000000001', '{}')$$,
  '42501', NULL, 'another account cannot publish on behalf of the owner');
DELETE FROM public.user_profile_appearance;

SET LOCAL request.jwt.claim.sub = 'f0000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*) FROM public.user_profile_appearance), 1::bigint,
  'another account cannot unpublish the owner row');
DELETE FROM public.user_profile_appearance;
SELECT is((SELECT count(*) FROM public.user_profile_appearance), 0::bigint,
  'the owner can remove the published appearance');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
