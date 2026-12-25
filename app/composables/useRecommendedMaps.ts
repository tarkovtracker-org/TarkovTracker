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
import { filterTasksByTypeSettings } from '@/utils/taskTypeFilters';
import { rewardTraderUnlockTasks } from '@/utils/traderUnlockRewards';
import type { ComputedRef, MaybeRefOrGetter } from '#imports';
import type { TarkovMap, Task } from '@/types/tarkov';
const DEFAULT_LIMIT = 3;
type MapWithMergedIds = TarkovMap & { mergedIds?: string[] };
type TeamStoreStateLike = {
  $state?: {
    gameEdition?: number;
    currentGameMode?: GameMode;
    pvp?: { prestigeLevel?: number };
    pve?: { prestigeLevel?: number };
    seasonal?: { prestigeLevel?: number };
  };
};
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
const isMemberTaskReady = (
  progressStore: ReturnType<typeof useProgressStore>,
  teamId: string,
  taskId: string
): boolean =>
  readTeamFlag(progressStore.unlockedTasks, taskId, teamId) &&
  !readTeamFlag(progressStore.tasksCompletions, taskId, teamId) &&
  !readTeamFlag(progressStore.tasksFailed, taskId, teamId);
const EMPTY_PRESTIGE_MAP = new Map<string, number>();
const EMPTY_EXCLUDED_TASKS = new Set<string>();
const filterTasksByDisplayPreferences = (
  tasks: Task[],
  preferencesStore: ReturnType<typeof usePreferencesStore>
): Task[] =>
  filterTasksByTypeSettings(tasks, {
    showKappa: !preferencesStore.getHideNonKappaTasks,
    showLightkeeper: preferencesStore.getShowLightkeeperTasks,
    showNonSpecial: preferencesStore.getShowNonSpecialTasks,
    userPrestigeLevel: 0,
    prestigeTaskMap: EMPTY_PRESTIGE_MAP,
    excludedTaskIds: EMPTY_EXCLUDED_TASKS,
  });
const isTaskInMemberAccountScope = (
  taskId: string,
  excludedTaskIds: ReadonlySet<string>,
  prestigeTaskMap: ReadonlyMap<string, number>,
  prestigeLevel: number
): boolean => {
  if (excludedTaskIds.has(taskId)) return false;
  const requiredPrestige = prestigeTaskMap.get(taskId);
  return requiredPrestige === undefined || requiredPrestige === prestigeLevel;
};
const readStorePrestigeLevel = (store: TeamStoreStateLike | undefined, mode: GameMode): number => {
  const state = store?.$state;
  const activeMode = state?.currentGameMode ?? mode;
  return state?.[activeMode]?.prestigeLevel ?? 0;
};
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
  hasAnyItems: ComputedRef<boolean>;
  hasVisibleTeammates: ComputedRef<boolean>;
  visibleMemberCount: ComputedRef<number>;
  filtersActive: ComputedRef<boolean>;
} {
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const progressStore = useProgressStore();
  const tarkovStore = useTarkovStore();
  const { hasDashboardFiltersActive: filtersActive } = useDashboardFilters(preferencesStore);
  const currentMode = computed<GameMode>(
    () => tarkovStore.getCurrentGameMode?.() ?? GAME_MODES.PVP
  );
  const maps = computed<RecommenderMap[]>(() => {
    const merged = metadataStore.mapsWithSvg;
    const source = merged.length > 0 ? merged : (metadataStore.maps ?? []);
    return source.map(toRecommenderMap);
  });
  const traderUnlockSources = computed(() =>
    buildTraderUnlockSources(metadataStore, currentMode.value)
  );
  const visibleTeamIds = computed(() =>
    orderTeamIds(Object.keys(progressStore.visibleTeamStores ?? {}))
  );
  const visibleMemberCount = computed(() => visibleTeamIds.value.length);
  const hasVisibleTeammates = computed(() => visibleTeamIds.value.some((id) => id !== 'self'));
  const filteredTasks = computed<Task[]>(() => {
    const typed = filterTasksByDisplayPreferences(metadataStore.tasks ?? [], preferencesStore);
    const onlyKeyTasks =
      preferencesStore.getOnlyTasksWithRequiredKeys && metadataStore.tasksObjectivesHydrated;
    return onlyKeyTasks ? typed.filter((task) => (task.requiredKeys?.length ?? 0) > 0) : typed;
  });
  const hiddenTaskIds = computed(
    () => new Set([...preferencesStore.getHiddenTaskIds, ...preferencesStore.getMapHiddenTaskIds])
  );
  const pinnedTaskIds = computed(() => new Set(preferencesStore.getPinnedTaskIds));
  const createAccountScopeFilter = (edition: number | undefined, prestigeLevel: number) => {
    const excludedTaskIds = metadataStore.getExcludedTaskIdsForEdition(edition);
    const prestigeTaskMap = metadataStore.prestigeTaskMap ?? new Map<string, number>();
    return (taskId: string) =>
      isTaskInMemberAccountScope(taskId, excludedTaskIds, prestigeTaskMap, prestigeLevel);
  };
  const buildSelfMember = (): RecommenderMember => {
    const inAccountScope = createAccountScopeFilter(
      tarkovStore.getGameEdition(),
      tarkovStore.getPrestigeLevel()
    );
    return {
      id: 'self',
      displayName: progressStore.getDisplayName('self'),
      faction: tarkovStore.getPMCFaction(),
      isTaskAvailable: (taskId) =>
        inAccountScope(taskId) && isMemberTaskReady(progressStore, 'self', taskId),
      isTaskInvalid: (taskId) => readTeamFlag(progressStore.invalidTasks, taskId, 'self'),
      isObjectiveComplete: (objectiveId) => tarkovStore.isTaskObjectiveComplete(objectiveId),
      hiddenTaskIds: hiddenTaskIds.value,
      pinnedTaskIds: pinnedTaskIds.value,
      unlockTraderTaskIds: buildMemberUnlockSet(traderUnlockSources.value, (taskId) =>
        tarkovStore.isTaskComplete(taskId)
      ),
    };
  };
  const buildTeammateMember = (teamId: string): RecommenderMember => {
    const store = progressStore.visibleTeamStores?.[teamId] as TeamStoreStateLike | undefined;
    const inAccountScope = createAccountScopeFilter(
      store?.$state?.gameEdition,
      readStorePrestigeLevel(store, currentMode.value)
    );
    return {
      id: teamId,
      displayName: progressStore.getDisplayName(teamId),
      faction: progressStore.playerFaction?.[teamId],
      isTaskAvailable: (taskId) =>
        inAccountScope(taskId) && isMemberTaskReady(progressStore, teamId, taskId),
      isTaskInvalid: (taskId) => readTeamFlag(progressStore.invalidTasks, taskId, teamId),
      isObjectiveComplete: (objectiveId) =>
        readTeamFlag(progressStore.objectiveCompletions, objectiveId, teamId),
      unlockTraderTaskIds: buildMemberUnlockSet(traderUnlockSources.value, (taskId) =>
        readTeamFlag(progressStore.tasksCompletions, taskId, teamId)
      ),
    };
  };
  const buildMember = (teamId: string): RecommenderMember =>
    teamId === 'self' ? buildSelfMember() : buildTeammateMember(teamId);
  const soloItems = computed<RecommendedMapItem[]>(() =>
    recommendBestMaps(maps.value, filteredTasks.value, [buildSelfMember()], { mode: 'solo', limit })
  );
  const squadItems = computed<RecommendedMapItem[]>(() => {
    const members = visibleTeamIds.value.map(buildMember);
    return recommendBestMaps(maps.value, filteredTasks.value, members, { mode: 'squad', limit });
  });
  const items = computed<RecommendedMapItem[]>(() =>
    toValue(modeInput) === 'squad' ? squadItems.value : soloItems.value
  );
  const hasAnyItems = computed(
    () => soloItems.value.length > 0 || (hasVisibleTeammates.value && squadItems.value.length > 0)
  );
  return {
    items,
    hasAnyItems,
    hasVisibleTeammates,
    visibleMemberCount,
    filtersActive,
  };
}
