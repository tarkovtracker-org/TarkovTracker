-- In-game Seasonal modifiers imported from Tarkov.dev, one row per season. Separate from
-- season_two_modifier_plans, which holds the planner build the player edits.
create table public.season_modifier_picks (
  user_id uuid not null references auth.users (id) on delete cascade,
  season smallint not null constraint season_modifier_picks_season check (season > 0),
  modifier_ids text[] not null,
  primary key (user_id, season),
  constraint season_modifier_picks_size check (
    case when coalesce(array_ndims(modifier_ids), 1) = 1 then
      cardinality(modifier_ids) <= 256
      and octet_length(array_to_string(modifier_ids, '')) <= 6144
      and array_position(modifier_ids, null) is null
    else false end
  )
);

alter table public.season_modifier_picks enable row level security;
revoke all on public.season_modifier_picks from public, anon, authenticated, service_role;
grant select, insert, update on public.season_modifier_picks to authenticated;
-- The shared profile endpoint reads picks after it has checked that the profile is public.
grant select on public.season_modifier_picks to service_role;

create policy "Read own Seasonal modifiers" on public.season_modifier_picks
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Insert own Seasonal modifiers" on public.season_modifier_picks
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own Seasonal modifiers" on public.season_modifier_picks
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
