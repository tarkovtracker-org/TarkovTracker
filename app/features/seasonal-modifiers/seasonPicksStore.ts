import { defineStore } from 'pinia';
import { logger } from '@/utils/logger';
import { picksBySeason, type PicksBySeason, type SeasonPicks } from '@/utils/seasonPicks';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { SupabaseClient } from '@supabase/supabase-js';
const table = 'season_modifier_picks';
const requestTimeout = 15_000;
/** `null` owns the picks a signed-out visitor keeps in this browser. */
type Owner = string | null;
type Repository = ReturnType<typeof createSeasonPicksRepository>;
type SeasonRow = { season: number; modifier_ids: string[] };
const toRow = ({ season, ids }: SeasonPicks): SeasonRow => ({ season, modifier_ids: ids });
function readGuestPicks(): PicksBySeason {
  try {
    return picksBySeason(JSON.parse(localStorage.getItem(STORAGE_KEYS.guestSeasonPicks) ?? '[]'));
  } catch {
    return {};
  }
}
function saveGuestPicks(picks: SeasonPicks) {
  const rows = Object.entries({ ...readGuestPicks(), [picks.season]: picks.ids }).map(
    ([season, ids]) => toRow({ season: Number(season), ids })
  );
  localStorage.setItem(STORAGE_KEYS.guestSeasonPicks, JSON.stringify(rows));
}
export function createSeasonPicksRepository(getClient: () => SupabaseClient) {
  async function read(owner: Owner): Promise<PicksBySeason> {
    if (owner === null) return readGuestPicks();
    const { data, error } = await getClient()
      .from(table)
      .select('season, modifier_ids')
      .eq('user_id', owner)
      .abortSignal(AbortSignal.timeout(requestTimeout));
    if (error) throw error;
    return picksBySeason(data);
  }
  async function save(owner: Owner, picks: SeasonPicks) {
    if (owner === null) return saveGuestPicks(picks);
    const { error } = await getClient()
      .from(table)
      .upsert({ user_id: owner, ...toRow(picks) }, { onConflict: 'user_id,season' })
      .abortSignal(AbortSignal.timeout(requestTimeout));
    if (error) throw error;
  }
  return { read, save };
}
/** In-game picks imported from Tarkov.dev, kept apart from the planner's editable build. */
export function createSeasonPicks(ownerId: Readonly<Ref<Owner>>, repository: Repository) {
  const picks = shallowRef<PicksBySeason>({});
  let revision = 0;
  watch(
    ownerId,
    () => {
      revision++;
      picks.value = {};
    },
    { flush: 'sync' }
  );
  async function load() {
    const started = ++revision;
    try {
      const stored = await repository.read(ownerId.value);
      if (started === revision) picks.value = stored;
    } catch (error) {
      logger.warn('[SeasonPicks] Could not load imported modifiers', error);
    }
  }
  /** Replaces one season's picks. Rejects when they were not saved. */
  async function save(imported: SeasonPicks) {
    const owner = ownerId.value;
    await repository.save(owner, imported);
    if (owner !== ownerId.value) return;
    // A read that started before this save would bring the earlier picks back.
    revision++;
    picks.value = { ...picks.value, [imported.season]: imported.ids };
  }
  return { picks, load, save };
}
export const useSeasonPicksStore = defineStore('seasonPicks', () => {
  const { $supabase } = useNuxtApp();
  return createSeasonPicks(
    computed(() => $supabase.user.id ?? null),
    createSeasonPicksRepository(() => $supabase.client)
  );
});
/** The viewer's own imported picks, reloaded whenever the signed-in account changes. */
export function useOwnSeasonPicks() {
  const { $supabase } = useNuxtApp();
  const store = useSeasonPicksStore();
  onMounted(() => {
    watch(
      () => $supabase.user.id,
      () => void store.load(),
      { immediate: true }
    );
  });
  return computed(() => store.picks);
}
