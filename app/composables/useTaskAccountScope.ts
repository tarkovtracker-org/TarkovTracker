import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useProgressStore } from '@/stores/useProgress';
import { useTarkovStore } from '@/stores/useTarkov';
import { isTaskInAccountScope } from '@/utils/taskTypeFilters';
import { matchesTaskFaction } from '@/utils/traderTaskCounts';
import type { Task } from '@/types/tarkov';
/** A teammate's edition and prestige belong to the same account, even in a mixed squad. */
export function useTaskAccountScope() {
  const metadata = useMetadataStore();
  const preferences = usePreferencesStore();
  const progress = useProgressStore();
  const tarkov = useTarkovStore();
  const isTeamMap = computed(
    () => preferences.getTaskPrimaryView === 'maps' && preferences.getTaskUserView === 'all'
  );
  const scope = (edition: number | undefined, userPrestigeLevel: number) => ({
    excludedTaskIds: metadata.getExcludedTaskIdsForEdition(edition),
    prestigeTaskMap: metadata.prestigeTaskMap,
    userPrestigeLevel,
  });
  const self = computed(() => scope(tarkov.getGameEdition(), tarkov.getPrestigeLevel()));
  const teammates = computed(() => {
    const result = new Map<string, ReturnType<typeof scope>>();
    for (const [id, store] of Object.entries(progress.visibleTeamStores)) {
      if (id === 'self') continue;
      const state = store.$state;
      result.set(id, scope(state?.gameEdition, state?.[state.currentGameMode]?.prestigeLevel ?? 0));
    }
    return result;
  });
  const matchesAccount = (taskId: string, teamId: string): boolean => {
    const account = teamId === 'self' ? self.value : teammates.value.get(teamId);
    return !!account && isTaskInAccountScope(taskId, account);
  };
  const matchesMember = (task: Task, teamId: string) =>
    matchesTaskFaction(task.factionName, progress.playerFaction[teamId]) &&
    (!isTeamMap.value || matchesAccount(task.id, teamId));
  const teamMapAccounts = computed(() => (isTeamMap.value ? teammates.value : null));
  return { isTeamMap, matchesAccount, matchesMember, teamMapAccounts };
}
