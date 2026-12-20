CREATE TABLE public.user_profile_appearance (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  appearance jsonb NOT NULL,
  tarkov_uid bigint,
  CONSTRAINT user_profile_appearance_payload CHECK (
    jsonb_typeof(appearance) = 'object' AND octet_length(appearance::text) <= 2048
  ),
  CONSTRAINT user_profile_appearance_tarkov_uid CHECK (
    tarkov_uid BETWEEN 1 AND 9007199254740991
  )
);

ALTER TABLE public.user_profile_appearance ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_profile_appearance FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_profile_appearance TO authenticated;
GRANT SELECT ON TABLE public.user_profile_appearance TO service_role;

CREATE POLICY "Owners manage their published appearance"
  ON public.user_profile_appearance FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

COMMENT ON TABLE public.user_profile_appearance IS
  'Explicitly published cosmetic profile snapshot. No row means the public profile uses defaults.';
