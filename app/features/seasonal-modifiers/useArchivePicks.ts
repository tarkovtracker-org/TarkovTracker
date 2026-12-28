import { useOwnSeasonPicks } from '@/features/seasonal-modifiers/seasonPicksStore';
import { readModifierIds } from '@/utils/seasonPicks';
/** Season 1 picks to highlight in the archive: a shared link's, or else the viewer's own. */
export function useArchivePicks() {
  const route = useRoute();
  const own = useOwnSeasonPicks();
  const shared = computed(() => {
    const { kord } = route.query;
    return typeof kord === 'string' ? (readModifierIds(kord.split(',', 100)) ?? []) : null;
  });
  const ids = computed(() => shared.value ?? own.value[1] ?? []);
  return { ids, isShared: computed(() => shared.value !== null) };
}
