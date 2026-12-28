BEGIN;
SELECT plan(14);

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-000000000693', 'season-picks-owner@example.invalid'),
  ('00000000-0000-4000-8000-000000000694', 'season-picks-other@example.invalid');

SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT * FROM public.season_modifier_picks$$, '42501', NULL,
  'signed-out browsers cannot read imported modifiers');
RESET ROLE;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000693';

SELECT lives_ok($$
  INSERT INTO public.season_modifier_picks (user_id, season, modifier_ids) VALUES
    ('00000000-0000-4000-8000-000000000693', 1, ARRAY['one']),
    ('00000000-0000-4000-8000-000000000693', 2, ARRAY['two'])
$$, 'an account keeps separate modifiers for each season');
SELECT lives_ok($$
  INSERT INTO public.season_modifier_picks (user_id, season, modifier_ids)
  VALUES ('00000000-0000-4000-8000-000000000693', 2, ARRAY['three'])
  ON CONFLICT (user_id, season) DO UPDATE
    SET user_id = excluded.user_id, season = excluded.season, modifier_ids = excluded.modifier_ids
$$, 'importing a season again replaces its modifiers');
SELECT results_eq(
  $$SELECT season::integer, modifier_ids FROM public.season_modifier_picks ORDER BY season$$,
  $$VALUES (1, ARRAY['one']), (2, ARRAY['three'])$$,
  'the other season is unchanged');
SELECT throws_ok($$UPDATE public.season_modifier_picks SET modifier_ids = array_fill('x'::text, ARRAY[257])$$,
  '23514', NULL, 'the server rejects oversized lists');
SELECT throws_ok($$UPDATE public.season_modifier_picks SET modifier_ids = ARRAY[repeat('x', 6145)]$$,
  '23514', NULL, 'the server bounds the stored byte count');
SELECT throws_ok($$UPDATE public.season_modifier_picks SET modifier_ids = ARRAY[['x'], ['y']]$$,
  '23514', NULL, 'the server rejects nested lists');
SELECT throws_ok($$UPDATE public.season_modifier_picks SET modifier_ids = ARRAY[NULL]::text[]$$,
  '23514', NULL, 'the server rejects null ids');
SELECT throws_ok($$UPDATE public.season_modifier_picks SET season = 0 WHERE season = 1$$,
  '23514', NULL, 'the server rejects an invalid season');

SET LOCAL request.jwt.claim.sub = '00000000-0000-4000-8000-000000000694';
SELECT is((SELECT count(*) FROM public.season_modifier_picks), 0::bigint,
  'other accounts cannot see the owner''s modifiers');
SELECT throws_ok($$
  INSERT INTO public.season_modifier_picks (user_id, season, modifier_ids)
  VALUES ('00000000-0000-4000-8000-000000000693', 1, ARRAY['other'])
  ON CONFLICT (user_id, season) DO UPDATE SET modifier_ids = excluded.modifier_ids
$$, '42501', NULL, 'other accounts cannot overwrite the owner''s modifiers');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT is((SELECT count(*) FROM public.season_modifier_picks
  WHERE user_id = '00000000-0000-4000-8000-000000000693'), 2::bigint,
  'the shared profile endpoint can read modifiers');
SELECT throws_ok($$DELETE FROM public.season_modifier_picks$$, '42501', NULL,
  'the shared profile endpoint cannot change modifiers');
RESET ROLE;

DELETE FROM auth.users WHERE id = '00000000-0000-4000-8000-000000000693';
SELECT is((SELECT count(*) FROM public.season_modifier_picks
  WHERE user_id = '00000000-0000-4000-8000-000000000693'), 0::bigint,
  'deleting the account deletes its modifiers');
SELECT * FROM finish();
ROLLBACK;
