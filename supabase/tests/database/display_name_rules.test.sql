BEGIN;
SELECT plan(16);
CREATE FUNCTION pg_temp.stored_name(name jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT public.sanitize_user_progress_mode_data(jsonb_build_object('displayName', name))->>'displayName';
$$;
SELECT is(pg_temp.stored_name(to_jsonb(name)), btrim(name), format('%L is kept', name))
FROM unnest(ARRAY['a', 'Killa_99', 'PVP-PMC', ' padded ', repeat('x', 15)]) AS name;
SELECT is(pg_temp.stored_name(to_jsonb(name)), NULL, format('%L is dropped', name))
FROM unnest(ARRAY['Jane Doe', 'jane@gmail.com', 'Jane.Doe', repeat('x', 16), 'Жанна', E'line\nbreak', '', '  ']) AS name;
SELECT is(pg_temp.stored_name('42'), NULL, 'a non-string name is dropped');
INSERT INTO auth.users(id, email) VALUES ('00000000-0000-0000-0000-000000007201', 'names@example.invalid');
INSERT INTO public.user_game_mode_progress(user_id, game_mode, season_number, progress_data)
VALUES ('00000000-0000-0000-0000-000000007201', 'pvp', 0, '{"level":12,"displayName":"Jane Doe"}')
ON CONFLICT (user_id, game_mode, season_number) DO UPDATE SET progress_data = excluded.progress_data;
SELECT is((SELECT jsonb_build_array(progress_data->'level', progress_data->'displayName')
  FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000007201' AND game_mode = 'pvp'),
  '[12,null]'::jsonb, 'an invalid name is dropped without losing progress');
UPDATE public.user_game_mode_progress SET progress_data = progress_data || '{"displayName":"Jane-Doe"}'
WHERE user_id = '00000000-0000-0000-0000-000000007201' AND game_mode = 'pvp';
SELECT is((SELECT progress_data->>'displayName' FROM public.user_game_mode_progress
  WHERE user_id = '00000000-0000-0000-0000-000000007201' AND game_mode = 'pvp'),
  'Jane-Doe', 'a valid name replaces it');
SELECT * FROM finish();
ROLLBACK;
