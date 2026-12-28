import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useProgressStore } from '@/stores/useProgress';
import { useTarkovStore } from '@/stores/useTarkov';
import { isAllUsersView } from '@/types/taskFilter';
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
  /** Members the team task view combines. Hiding yourself needs a visible teammate to remain. */
  const shownTeamStores = () => {
    const stores = progress.visibleTeamStores ?? {};
    const isSelfHidden = !preferences.mapRecommendation && preferences.teamHide?.self === true;
    if (!isSelfHidden || Object.keys(stores).length < 2) return stores;
    return Object.fromEntries(Object.entries(stores).filter(([id]) => id !== 'self'));
  };
  /** Everyone whose tasks the current view shows: the combined members or the one picked. */
  const shownMemberIds = (): string[] => {
    const userView = preferences.getTaskUserView;
    return isAllUsersView(userView) ? Object.keys(shownTeamStores()) : [userView];
  };
  /** Changes whenever a different set of people is shown, including hiding yourself. */
  const shownMemberKey = computed(() => shownMemberIds().join(','));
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
  const isInvalid = (taskId: string, teamId: string) =>
    progress.invalidTasks?.[taskId]?.[teamId] === true;
  const matchesTeamAccount = (taskId: string, teamId: string) =>
    matchesAccount(taskId, teamId) && !isInvalid(taskId, teamId);
  const matchesMember = (task: Task, teamId: string) =>
    matchesTaskFaction(task.factionName, progress.playerFaction[teamId]) &&
    (!isTeamMap.value || matchesTeamAccount(task.id, teamId));
  const canEditMapTask = (taskId: string) => {
    if (!isTeamMap.value) return true;
    const task = metadata.getTaskById(taskId);
    return !!task && matchesMember(task, 'self');
  };
  const needsTask = (task: Task, teamId: string) =>
    matchesMember(task, teamId) &&
    !isInvalid(task.id, teamId) &&
    progress.unlockedTasks?.[task.id]?.[teamId] === true &&
    progress.getTaskStatus(teamId, task.id) === 'incomplete';
  const sharedByAll = (task: Task, ids: string[]) =>
    ids.length > 0 && ids.every((id) => needsTask(task, id));
  const teamMapAccounts = computed(() => (isTeamMap.value ? teammates.value : null));
  return {
    isTeamMap,
    matchesAccount,
    matchesMember,
    teamMapAccounts,
    canEditMapTask,
    needsTask,
    sharedByAll,
    shownTeamStores,
    shownMemberIds,
    shownMemberKey,
  };
}
