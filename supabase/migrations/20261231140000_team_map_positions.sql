-- Teammate map positions travel over their own private Broadcast topic. Nothing is stored:
-- the database only decides who may join. The authoritative `team:<id>` topic stays read-only.

-- Pass coverage before the viewer rule, so the database can also ask about a teammate.
-- `active_season_supporter_passes` keeps its columns and its own-row disqualification check.
CREATE VIEW private.season_pass_coverage WITH (security_invoker = true) AS
SELECT p.user_id,p.season,p.paid_at,deadline.expires_at,
       p.paid_at + interval '2160 hours' AS guaranteed_until, limits.cap_at
FROM public.season_supporter_passes p
JOIN public.season_supporter_pass_windows w USING (season)
CROSS JOIN LATERAL (SELECT CASE WHEN p.capped THEN
  coalesce(p.extended_until, p.paid_at + interval '8760 hours') END AS cap_at) limits
CROSS JOIN LATERAL (SELECT least(limits.cap_at,
  CASE WHEN w.ends_at IS NOT NULL THEN greatest(p.paid_at + interval '2160 hours',w.ends_at) END
) AS expires_at) deadline
WHERE p.user_id IS NOT NULL AND p.state='paid' AND p.paid_at IS NOT NULL
  AND (deadline.expires_at IS NULL OR deadline.expires_at > now());
REVOKE ALL ON private.season_pass_coverage FROM PUBLIC,anon;
GRANT SELECT ON private.season_pass_coverage TO authenticated,service_role;

CREATE OR REPLACE VIEW public.active_season_supporter_passes WITH (security_invoker = true) AS
SELECT c.user_id,c.season,c.paid_at,c.expires_at,c.guaranteed_until,c.cap_at
FROM private.season_pass_coverage c
WHERE NOT private.season_pass_disqualified(c.user_id);

-- Active support for any account. `supporter_entitlements` cannot answer this for a teammate:
-- `season_pass_disqualified` reports every other account as disqualified to signed-in callers.
-- No client role may call it, so it never reveals one person's support.
CREATE FUNCTION private.has_active_support(p_user_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT NOT public.supporter_benefits_disqualified(p_user_id) AND (
    EXISTS (
      SELECT 1 FROM private.supporter_billing b
      WHERE b.user_id = p_user_id
        AND lower(b.tier) IN ('supporter', 'scav', 'timmy', 'chad')
        AND (b.expires_at IS NULL OR isfinite(b.expires_at))
        AND ((b.status = 'active' AND b.expires_at IS NULL)
          OR (b.status IN ('active', 'past_due') AND b.expires_at > now()))
    )
    OR EXISTS (SELECT 1 FROM private.season_pass_coverage c WHERE c.user_id = p_user_id)
  );
$$;
REVOKE ALL ON FUNCTION private.has_active_support(uuid) FROM PUBLIC,anon,authenticated;

-- The caller's topic for a team with the memberships it was named after, or NULL when the caller
-- is not a member or nobody in the team has active support. Each membership's `joined_at` is part
-- of the topic: Realtime caches a join until the token refreshes, so everyone moves to a new topic
-- when somebody leaves or is kicked, and a topic never returns when they rejoin. Only the service
-- role writes memberships. Both come from one read, so a client can check who a topic reaches, and
-- under which memberships, before it sends.
CREATE FUNCTION private.get_team_map_access(p_team_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'topic', concat('team-map:', p_team_id::text, ':',
      md5(string_agg(concat(m.user_id, '@', extract(epoch FROM m.joined_at)), ','
        ORDER BY m.user_id))),
    'members', jsonb_object_agg(m.user_id, extract(epoch FROM m.joined_at)::text))
  FROM public.team_memberships m
  WHERE m.team_id = p_team_id
  HAVING bool_or(m.user_id = auth.uid()) AND bool_or(private.has_active_support(m.user_id))
    -- A membership without a join time cannot be told apart from an earlier one.
    AND bool_and(m.joined_at IS NOT NULL);
$$;
REVOKE ALL ON FUNCTION private.get_team_map_access(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.get_team_map_access(uuid) TO authenticated,service_role;

CREATE FUNCTION public.get_team_map_access(p_team_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.get_team_map_access(p_team_id);
$$;
REVOKE ALL ON FUNCTION public.get_team_map_access(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_team_map_access(uuid) TO authenticated,service_role;

-- Checked for every private join, so a topic of another shape is turned away before any lookup.
CREATE FUNCTION private.can_use_team_map_topic(p_topic text) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT CASE
    WHEN p_topic ~ '^team-map:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:[0-9a-f]{32}$'
    THEN coalesce(
      p_topic = (private.get_team_map_access(split_part(p_topic, ':', 2)::uuid) ->> 'topic'), false)
    ELSE false
  END;
$$;
REVOKE ALL ON FUNCTION private.can_use_team_map_topic(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.can_use_team_map_topic(text) TO authenticated,service_role;

DROP POLICY IF EXISTS "Supported team members can receive map positions" ON realtime.messages;
CREATE POLICY "Supported team members can receive map positions"
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (
    extension = 'broadcast' AND private.can_use_team_map_topic((SELECT realtime.topic()))
  );

DROP POLICY IF EXISTS "Supported team members can send map positions" ON realtime.messages;
CREATE POLICY "Supported team members can send map positions"
  ON realtime.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    extension = 'broadcast' AND private.can_use_team_map_topic((SELECT realtime.topic()))
  );
