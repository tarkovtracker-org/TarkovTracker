BEGIN;
SET LOCAL lock_timeout = '1s';

-- Existing rows use a scoped initial revision until their first write.
ALTER TABLE public.user_game_mode_progress
  ADD COLUMN progress_read_revision uuid;

CREATE FUNCTION private.set_progress_read_revision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.progress_read_revision := gen_random_uuid();
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION private.set_progress_read_revision() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER set_progress_read_revision
BEFORE INSERT OR UPDATE ON public.user_game_mode_progress
FOR EACH ROW EXECUTE FUNCTION private.set_progress_read_revision();

-- Compare and read from the same database snapshot. The matching case never
-- converts, detoasts or transfers the progress JSON.
CREATE FUNCTION public.read_api_progress(
  p_user_id uuid,
  p_game_mode text,
  p_season_number smallint,
  p_known_revision text,
  p_known_game_edition integer
)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'revision', revision.value,
    'game_edition', edition.value,
    'unchanged', unchanged.value,
    'progress_data', CASE WHEN NOT unchanged.value THEN p.progress_data END
  )
  FROM (VALUES (1)) AS seed(n)
  LEFT JOIN public.user_game_mode_progress AS p
    ON p.user_id = p_user_id AND p.game_mode = p_game_mode AND p.season_number = p_season_number
  LEFT JOIN public.user_progress AS u ON u.user_id = p_user_id
  CROSS JOIN LATERAL (VALUES (COALESCE(
    p.progress_read_revision::text,
    p.user_id::text || ':' || p.game_mode || ':' || p.season_number::text
  ))) AS revision(value)
  CROSS JOIN LATERAL (VALUES (COALESCE(u.game_edition, 1))) AS edition(value)
  CROSS JOIN LATERAL (VALUES (
    COALESCE(revision.value = p_known_revision AND edition.value = p_known_game_edition, false)
  )) AS unchanged(value);
$$;

REVOKE EXECUTE ON FUNCTION public.read_api_progress(uuid, text, smallint, text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_api_progress(uuid, text, smallint, text, integer)
  TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
