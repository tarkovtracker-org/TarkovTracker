-- Keep the active season readable during the break. The next rollout can open
-- writes after changing the active season number and shipping the new catalog.
CREATE FUNCTION private.seasonal_tracking_open()
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT false $$;

REVOKE ALL ON FUNCTION private.seasonal_tracking_open() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.set_game_mode_profile_visibility(
  p_game_mode text, p_season_number smallint, p_profile_public boolean
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := (SELECT auth.uid());
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_game_mode IS NULL OR p_game_mode NOT IN ('pvp', 'pve', 'seasonal') THEN
    RAISE EXCEPTION 'Unsupported game mode';
  END IF;
  IF p_season_number IS NULL
    OR (p_game_mode IN ('pvp', 'pve') AND p_season_number <> 0)
    OR (p_game_mode = 'seasonal' AND p_season_number <> private.active_season_number()) THEN
    RAISE EXCEPTION 'Invalid season number for mode';
  END IF;

  -- Archived progress can still be shared or made private during the pause.
  -- UPDATE avoids the insert guard and cannot materialize an absent progress row.
  IF p_game_mode = 'seasonal' AND NOT private.seasonal_tracking_open() THEN
    UPDATE public.user_game_mode_progress SET profile_public = COALESCE(p_profile_public, false)
    WHERE user_id = v_user_id AND game_mode = p_game_mode AND season_number = p_season_number;
    IF NOT FOUND AND p_profile_public IS TRUE THEN
      RAISE EXCEPTION 'Seasonal tracking is paused' USING ERRCODE = 'PT409';
    END IF;
    RETURN;
  END IF;

  INSERT INTO public.user_game_mode_progress (user_id, game_mode, season_number, profile_public)
  VALUES (v_user_id, p_game_mode, p_season_number, COALESCE(p_profile_public, false))
  ON CONFLICT (user_id, game_mode, season_number) DO UPDATE
  SET profile_public = EXCLUDED.profile_public;

  IF p_game_mode = 'pvp' THEN
    INSERT INTO public.user_preferences (user_id, profile_share_pvp_public)
    VALUES (v_user_id, COALESCE(p_profile_public, false))
    ON CONFLICT (user_id) DO UPDATE
    SET profile_share_pvp_public = EXCLUDED.profile_share_pvp_public;
  ELSIF p_game_mode = 'pve' THEN
    INSERT INTO public.user_preferences (user_id, profile_share_pve_public)
    VALUES (v_user_id, COALESCE(p_profile_public, false))
    ON CONFLICT (user_id) DO UPDATE
    SET profile_share_pve_public = EXCLUDED.profile_share_pve_public;
  END IF;
END;
$$;

-- Older clients send all modes in a single request. Preserve their permanent
-- progress and leave the archived Seasonal snapshot untouched.
ALTER FUNCTION private.sync_user_game_mode_progress(text, integer, bigint, jsonb, smallint)
  RENAME TO sync_user_game_mode_progress_impl;
ALTER FUNCTION private.sync_game_profile_progress(uuid, integer, jsonb, smallint)
  RENAME TO sync_game_profile_progress_impl;

REVOKE ALL ON FUNCTION
  private.sync_user_game_mode_progress_impl(text, integer, bigint, jsonb, smallint),
  private.sync_game_profile_progress_impl(uuid, integer, jsonb, smallint)
FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.sync_user_game_mode_progress(
  p_current_game_mode text, p_game_edition integer, p_tarkov_uid bigint,
  p_modes jsonb, p_seasonal_season_number smallint DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.sync_user_game_mode_progress_impl(
    CASE WHEN p_current_game_mode = 'seasonal' AND NOT private.seasonal_tracking_open()
      THEN 'pvp' ELSE p_current_game_mode END,
    p_game_edition, p_tarkov_uid,
    CASE WHEN jsonb_typeof(p_modes) = 'object' AND NOT private.seasonal_tracking_open()
      THEN p_modes - 'seasonal' ELSE p_modes END,
    p_seasonal_season_number
  );
$$;

CREATE FUNCTION private.sync_game_profile_progress(
  p_profile_id uuid, p_game_edition integer, p_modes jsonb,
  p_seasonal_season_number smallint DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.sync_game_profile_progress_impl(
    p_profile_id, p_game_edition,
    CASE WHEN jsonb_typeof(p_modes) = 'object' AND NOT private.seasonal_tracking_open()
      THEN p_modes - 'seasonal' ELSE p_modes END,
    p_seasonal_season_number
  );
$$;

REVOKE ALL ON FUNCTION
  private.sync_user_game_mode_progress(text, integer, bigint, jsonb, smallint),
  private.sync_game_profile_progress(uuid, integer, jsonb, smallint)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  private.sync_user_game_mode_progress(text, integer, bigint, jsonb, smallint),
  private.sync_game_profile_progress(uuid, integer, jsonb, smallint)
TO authenticated, service_role;

-- Enforce the pause at the storage boundary for old API workers and any RPC
-- that performs a dedicated write, including stash imports.
CREATE FUNCTION private.guard_seasonal_tracking_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT private.seasonal_tracking_open() THEN
    RAISE EXCEPTION 'Seasonal tracking is paused' USING ERRCODE = 'PT409';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_seasonal_tracking_write()
FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER guard_seasonal_tracking_write
BEFORE INSERT OR UPDATE OF progress_data, game_mode, season_number ON public.user_game_mode_progress
FOR EACH ROW WHEN (NEW.game_mode = 'seasonal')
EXECUTE FUNCTION private.guard_seasonal_tracking_write();

CREATE TRIGGER guard_seasonal_tracking_write
BEFORE INSERT OR UPDATE OF progress_data, game_mode, season_number ON public.user_profile_mode_progress
FOR EACH ROW WHEN (NEW.game_mode = 'seasonal')
EXECUTE FUNCTION private.guard_seasonal_tracking_write();

CREATE TRIGGER guard_seasonal_tracking_write
BEFORE INSERT OR UPDATE ON private.stash_item_import_receipts
FOR EACH ROW WHEN (NEW.game_mode = 'seasonal')
EXECUTE FUNCTION private.guard_seasonal_tracking_write();

-- A mode change must not move archived progress into a permanent mode.
-- DELETE remains available for account erasure and the separately authorized purge.
CREATE TRIGGER guard_seasonal_tracking_rekey
BEFORE UPDATE OF game_mode ON public.user_game_mode_progress
FOR EACH ROW WHEN (OLD.game_mode = 'seasonal' AND NEW.game_mode <> 'seasonal')
EXECUTE FUNCTION private.guard_seasonal_tracking_write();

CREATE TRIGGER guard_seasonal_tracking_rekey
BEFORE UPDATE OF game_mode ON public.user_profile_mode_progress
FOR EACH ROW WHEN (OLD.game_mode = 'seasonal' AND NEW.game_mode <> 'seasonal')
EXECUTE FUNCTION private.guard_seasonal_tracking_write();
