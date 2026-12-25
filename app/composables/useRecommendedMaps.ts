import { useDashboardFilters } from '@/composables/useDashboardFilters';
import { lockedTraderUnlockTaskIds } from '@/features/dashboard/upNext';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useProgressStore } from '@/stores/useProgress';
import { useTarkovStore } from '@/stores/useTarkov';
import { GAME_MODES, resolveTraderUnlockTaskIds, type GameMode } from '@/utils/constants';
import {
  recommendBestMaps,
  type MapRecommendationMode,
  type RecommendedMapItem,
  type RecommenderMap,
  type RecommenderMember,
} from '@/utils/mapRecommender';
import { buildTaskTypeFilterOptions, filterTasksByTypeSettings } from '@/utils/taskTypeFilters';
import { rewardTraderUnlockTasks } from '@/utils/traderUnlockRewards';
import type { ComputedRef, MaybeRefOrGetter } from '#imports';
import type { TarkovMap, Task } from '@/types/tarkov';
const DEFAULT_LIMIT = 3;
type MapWithMergedIds = TarkovMap & { mergedIds?: string[] };
const toRecommenderMap = (map: TarkovMap): RecommenderMap => {
  const mergedIds = (map as MapWithMergedIds).mergedIds ?? [];
  const normalizedIds = mergedIds.includes(map.id) ? mergedIds : [map.id, ...mergedIds];
  return {
    id: map.id,
    name: map.name,
    normalizedName: map.normalizedName,
    mergedIds: normalizedIds.length > 0 ? normalizedIds : [map.id],
  };
};
const orderTeamIds = (teamIds: readonly string[]): string[] =>
  [...teamIds].sort((left, right) => {
    if (left === 'self') return -1;
    if (right === 'self') return 1;
    return left.localeCompare(right);
  });
const readTeamFlag = (
  table: Record<string, Record<string, boolean>> | undefined,
  itemId: string,
  teamId: string
): boolean => table?.[itemId]?.[teamId] === true;
const isMemberTaskAvailable = (
  progressStore: ReturnType<typeof useProgressStore>,
  teamId: string,
  taskId: string
): boolean => progressStore.taskEvaluations?.[taskId]?.[teamId]?.available === true;
const isMemberTaskReady = (
  progressStore: ReturnType<typeof useProgressStore>,
  teamId: string,
  taskId: string
): boolean =>
  isMemberTaskAvailable(progressStore, teamId, taskId) &&
  !readTeamFlag(progressStore.tasksCompletions, taskId, teamId) &&
  !readTeamFlag(progressStore.tasksFailed, taskId, teamId);
const buildTraderUnlockSources = (
  metadataStore: ReturnType<typeof useMetadataStore>,
  mode: GameMode
) => {
  const rewards = rewardTraderUnlockTasks(metadataStore.tasks ?? []);
  return (metadataStore.sortedTraders ?? []).map((trader) => ({
    id: trader.id,
    name: trader.name,
    unlockTaskIds: [
      ...new Set([
        ...resolveTraderUnlockTaskIds(trader.normalizedName, mode),
        ...(rewards.get(trader.id) ?? []),
      ]),
    ],
  }));
};
const buildMemberUnlockSet = (
  sources: ReturnType<typeof buildTraderUnlockSources>,
  isTaskComplete: (taskId: string) => boolean
): ReadonlySet<string> => new Set(lockedTraderUnlockTaskIds(sources, isTaskComplete).keys());
export function useRecommendedMaps(
  modeInput: MaybeRefOrGetter<MapRecommendationMode> = 'solo',
  limit = DEFAULT_LIMIT
): {
  items: ComputedRef<RecommendedMapItem[]>;
  hasVisibleTeammates: ComputedRef<boolean>;
  visibleMemberCount: ComputedRef<number>;
  filtersActive: ComputedRef<boolean>;
} {
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const progressStore = useProgressStore();
  const tarkovStore = useTarkovStore();
  const { hasDashboardFiltersActive: filtersActive } = useDashboardFilters(preferencesStore);
  const currentMode = computed(() => tarkovStore.getCurrentGameMode?.() ?? GAME_MODES.PVP);
  const maps = computed<RecommenderMap[]>(() => (metadataStore.maps ?? []).map(toRecommenderMap));
  const traderUnlockSources = computed(() =>
    buildTraderUnlockSources(metadataStore, currentMode.value)
  );
  const visibleTeamIds = computed(() =>
    orderTeamIds(Object.keys(progressStore.visibleTeamStores ?? {}))
  );
  const visibleMemberCount = computed(() => visibleTeamIds.value.length);
  const hasVisibleTeammates = computed(() => visibleTeamIds.value.some((id) => id !== 'self'));
  const typeFilterOptions = computed(() =>
    buildTaskTypeFilterOptions(preferencesStore, tarkovStore, metadataStore)
  );
  const filteredTasks = computed<Task[]>(() => {
    const baseTasks = filterTasksByTypeSettings(metadataStore.tasks ?? [], typeFilterOptions.value);
    const onlyKeyTasks =
      preferencesStore.getOnlyTasksWithRequiredKeys && metadataStore.tasksObjectivesHydrated;
    return onlyKeyTasks
      ? baseTasks.filter((task) => (task.requiredKeys?.length ?? 0) > 0)
      : baseTasks;
  });
  const hiddenTaskIds = computed(
    () => new Set([...preferencesStore.getHiddenTaskIds, ...preferencesStore.getMapHiddenTaskIds])
  );
  const pinnedTaskIds = computed(() => new Set(preferencesStore.getPinnedTaskIds));
  const buildSelfMember = (): RecommenderMember => ({
    id: 'self',
    displayName: progressStore.getDisplayName('self'),
    faction: tarkovStore.getPMCFaction(),
    isTaskAvailable: (taskId) => isMemberTaskReady(progressStore, 'self', taskId),
    isTaskInvalid: (taskId) => readTeamFlag(progressStore.invalidTasks, taskId, 'self'),
    isObjectiveComplete: (objectiveId) => tarkovStore.isTaskObjectiveComplete(objectiveId),
    hiddenTaskIds: hiddenTaskIds.value,
    pinnedTaskIds: pinnedTaskIds.value,
    unlockTraderTaskIds: buildMemberUnlockSet(traderUnlockSources.value, (taskId) =>
      tarkovStore.isTaskComplete(taskId)
    ),
  });
  const buildTeammateMember = (teamId: string): RecommenderMember => ({
    id: teamId,
    displayName: progressStore.getDisplayName(teamId),
    faction: progressStore.playerFaction?.[teamId],
    isTaskAvailable: (taskId) => isMemberTaskReady(progressStore, teamId, taskId),
    isTaskInvalid: (taskId) => readTeamFlag(progressStore.invalidTasks, taskId, teamId),
    isObjectiveComplete: (objectiveId) =>
      readTeamFlag(progressStore.objectiveCompletions, objectiveId, teamId),
    unlockTraderTaskIds: buildMemberUnlockSet(traderUnlockSources.value, (taskId) =>
      readTeamFlag(progressStore.tasksCompletions, taskId, teamId)
    ),
  });
  const buildMember = (teamId: string): RecommenderMember =>
    teamId === 'self' ? buildSelfMember() : buildTeammateMember(teamId);
  const items = computed<RecommendedMapItem[]>(() => {
    const mode = toValue(modeInput);
    const memberIds = mode === 'squad' ? visibleTeamIds.value : ['self'];
    const members = memberIds.map(buildMember);
    return recommendBestMaps(maps.value, filteredTasks.value, members, { mode, limit });
  });
  return {
    items,
    hasVisibleTeammates,
    visibleMemberCount,
    filtersActive,
  };
}
