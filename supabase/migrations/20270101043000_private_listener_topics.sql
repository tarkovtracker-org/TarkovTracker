-- These channels carry Postgres Changes only. Table RLS still governs row delivery.
CREATE POLICY "Users can join their own change listeners"
ON realtime.messages FOR SELECT TO authenticated
USING (
  extension = 'broadcast'
  AND (SELECT realtime.topic()) IN (
    'user_progress_' || (SELECT auth.uid())::text,
    'supporters:' || (SELECT auth.uid())::text,
    'system-team-memberships-' || (SELECT auth.uid())::text,
    'public:user_system:user_id=eq.' || (SELECT auth.uid())::text
  )
);

CREATE POLICY "Members can join their team row listener"
ON realtime.messages FOR SELECT TO authenticated
USING (
  extension = 'broadcast'
  AND EXISTS (
    SELECT 1 FROM public.team_memberships m
    WHERE m.user_id = (SELECT auth.uid())
      AND 'public:teams:id=eq.' || m.team_id::text = (SELECT realtime.topic())
  )
);
