import { useDashboardStats } from '@/composables/useDashboardStats';
import { resolveTraderUnlock } from '@/features/dashboard/traderLockStatus';
import { useTraderLockDeps } from '@/features/dashboard/useTraderLockDeps';
import { tradersWithTasks } from '@/features/traders/traderPlan';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useTarkovStore } from '@/stores/useTarkov';
import { sortTraderStats } from '@/utils/constants';
import type { TraderSortMode, TraderSortDirection } from '@/utils/constants';
export function useTraderRoster() {
  const dashboardStats = useDashboardStats();
  const preferencesStore = usePreferencesStore();
  const tarkovStore = useTarkovStore();
  const metadataStore = useMetadataStore();
  const { t } = useI18n({ useScope: 'global' });
  const traderSortMode = computed({
    get: () => preferencesStore.getTraderSortMode,
    set: (val: TraderSortMode) => preferencesStore.setTraderSortMode(val),
  });
  const traderSortDirection = computed({
    get: () => preferencesStore.getTraderSortDirection,
    set: (val: TraderSortDirection) => preferencesStore.setTraderSortDirection(val),
  });
  const toggleSortDirection = () => {
    traderSortDirection.value = traderSortDirection.value === 'desc' ? 'asc' : 'desc';
  };
  const traderSortOptions = computed(() => [
    { value: 'default', label: t('common.default') },
    { value: 'progress', label: t('common.progress') },
    { value: 'level', label: t('common.level') },
  ]);
  const { traderGameMode, traderLockDeps } = useTraderLockDeps();
  const roster = computed(() => {
    if (metadataStore.tasksCoreGameMode !== traderGameMode.value) return [];
    const stats = new Map(dashboardStats.traderStats.value.map((entry) => [entry.id, entry]));
    return tradersWithTasks(metadataStore.sortedTraders, metadataStore.tasks).map((trader) => ({
      ...trader,
      completedTasks: 0,
      totalTasks: 0,
      percentage: 0,
      ...stats.get(trader.id),
      unlock: resolveTraderUnlock(trader, traderLockDeps.value),
    }));
  });
  const sorted = computed(() =>
    sortTraderStats(
      roster.value,
      traderSortMode.value,
      traderSortDirection.value,
      tarkovStore.getTraderLevel,
      tarkovStore.getTraderReputation
    ).toSorted((a, b) => Number(!!a.unlock) - Number(!!b.unlock))
  );
  return {
    roster,
    sorted,
    traderGameMode,
    traderSortMode,
    traderSortDirection,
    toggleSortDirection,
    traderSortOptions,
  };
}
