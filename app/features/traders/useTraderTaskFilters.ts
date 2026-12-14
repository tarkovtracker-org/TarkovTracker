import { useRouteSearchQuery } from '@/composables/useRouteSearchQuery';
import { usePreferencesStore } from '@/stores/usePreferences';
import { normalizeSecondaryView } from '@/utils/taskFilterNormalization';
// An explicit trader query makes route sync apply defaults for omitted filters.
export function useTraderTaskFilters() {
  const { searchQuery } = useRouteSearchQuery();
  const preferences = usePreferencesStore();
  return computed(() => ({
    ...(searchQuery.value ? { q: searchQuery.value } : {}),
    status: normalizeSecondaryView(preferences.taskSecondaryView ?? 'available'),
    sort: preferences.getTaskSortMode,
    sortDir: preferences.getTaskSortDirection,
  }));
}
