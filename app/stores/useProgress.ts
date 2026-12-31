import { defineStore } from 'pinia';
import {
  buildFactionMap,
  buildInvalidProgressByTeam,
  buildInvalidTasks,
  buildModuleCompletions,
  buildObjectiveCompletions,
  buildPartCompletions,
  buildTasksState,
  collectHideoutPartIds,
  migrateDuplicateObjectiveIds,
  type CompletionsMap,
  type TeamHideoutProgress,
  type TeamProgress,
} from '@/stores/progress/teamProgress';
import { registerProgressMetadataHooks } from '@/stores/tarkov/metadataStoreBridge';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useTarkovStore } from '@/stores/useTarkov';
import { useTeammateStores, useTeamStore } from '@/stores/useTeamStore';
import { GAME_MODES, SPECIAL_STATIONS, type TaskState } from '@/utils/constants';
import { getDefaultDisplayName, sanitizeDisplayName } from '@/utils/displayName';
import { logger } from '@/utils/logger';
import { perfEnd, perfStart } from '@/utils/perf';
import { createDefaultOwnedProgressData } from '@/utils/progressSanitizers';
import { effectiveStoryProgress, storyCatalogForMode } from '@/utils/storyline/objectives';
import {
  buildTaskEvaluations,
  type TaskEvaluationMap,
  type TaskAvailabilityTeamData,
} from '@/utils/tasks/availability';
import { getCompletionFlags, getTaskStatusFromFlags, isTaskActive } from '@/utils/taskStatus';
import type { UserState } from '@/stores/progressState';
import type { UserProgressData } from '@/types/progress';
import type { GameEdition, HideoutStation, Task } from '@/types/tarkov';
import type { Store } from 'pinia';
function getGameModeData(store: Store<string, UserState> | undefined): UserProgressData {
  if (!store) return createDefaultOwnedProgressData();
  const currentGameMode = store.$state.currentGameMode;
  const modeData = store.$state[currentGameMode];
  return modeData ?? createDefaultOwnedProgressData();
}
const readTeamProgress = (stores: TeamStoresMap): TeamProgress[] =>
  Object.entries(stores).map(([teamId, store]) => ({ teamId, data: getGameModeData(store) }));
const findTeamEdition = (store: Store<string, UserState> | undefined, editions: GameEdition[]) => {
  const gameEditionVersion = store?.$state.gameEdition ?? 0;
  return editions.find((edition) => edition.value === gameEditionVersion);
};
const readTeamHideoutProgress = (
  stores: TeamStoresMap,
  editions: GameEdition[]
): TeamHideoutProgress[] =>
  Object.entries(stores).map(([teamId, store]) => ({
    teamId,
    data: getGameModeData(store),
    edition: findTeamEdition(store, editions),
  }));
function completedHideoutLevel(station: HideoutStation, data: UserProgressData): number {
  if (!Array.isArray(station.levels)) return 0;
  const modules = data?.hideoutModules ?? {};
  return station.levels.reduce((highest, level) => {
    if (!level?.id || typeof level.level !== 'number') return highest;
    return modules[level.id]?.complete ? Math.max(highest, level.level) : highest;
  }, 0);
}
function cappedEditionLevel(defaultLevel: number, maximum: number, completed: number): number {
  const effective = Math.min(defaultLevel, maximum);
  return effective === maximum ? maximum : Math.max(effective, completed);
}
function stationDisplayLevel(
  station: HideoutStation,
  data: UserProgressData,
  edition: GameEdition | undefined
): number {
  const completed = completedHideoutLevel(station, data);
  const withDefault = (level?: number | null) =>
    cappedEditionLevel(level ?? 0, station.levels?.length || 0, completed);
  if (station.normalizedName === SPECIAL_STATIONS.STASH)
    return withDefault(edition?.defaultStashLevel);
  if (station.normalizedName === SPECIAL_STATIONS.CULTIST_CIRCLE)
    return withDefault(edition?.defaultCultistCircleLevel);
  return completed;
}
const createTaskAvailabilityTeamData = (
  store: Store<string, UserState>,
  level: number,
  traders?: UserProgressData['traders']
): TaskAvailabilityTeamData => {
  const currentData = getGameModeData(store);
  const metadata = useMetadataStore();
  const storyCatalog = storyCatalogForMode(
    metadata.storyChapters ?? [],
    metadata.storyChaptersGameMode,
    store.$state.currentGameMode
  );
  return {
    mode: store.$state.currentGameMode,
    level,
    faction: currentData.pmcFaction ?? 'USEC',
    completions: currentData.taskCompletions ?? {},
    confirmations: currentData.taskAvailability ?? {},
    traders: traders ?? currentData.traders ?? {},
    prestigeLevel: currentData.prestigeLevel,
    storyCatalog,
    storyChapters: effectiveStoryProgress(currentData.storyChapters, storyCatalog),
  };
};
const hasTeamInputs = (items: readonly unknown[], teamIds: readonly string[]) =>
  items.length > 0 && teamIds.length > 0;
type TeamStoresMap = Record<string, Store<string, UserState>>;
type FailedTasksMap = Record<string, Record<string, boolean>>;
type HideoutLevelMap = Record<string, Record<string, number>>;
/*
type ProgressGetters = {
  teamStores: TeamStoresMap;
  visibleTeamStores: TeamStoresMap;
  tasksCompletions: CompletionsMap;
  gameEditionData: GameEdition[];
  traderLevelsAchieved: TraderLevelsMap;
  playerFaction: FactionMap;
  unlockedTasks: TaskAvailabilityMap;
  objectiveCompletions: ObjectiveCompletionsMap;
  hideoutLevels: HideoutLevelMap;
  getTeamIndex: (teamId: string) => number;
  getDisplayName: (teamId: string) => string;
  getLevel: (teamId: string) => number;
  getFaction: (teamId: string) => string;
};
*/
export const useProgressStore = defineStore('progress', () => {
  const preferencesStore = usePreferencesStore();
  const metadataStore = useMetadataStore();
  const { teammateStores } = useTeammateStores();
  const teamStore = useTeamStore();
  // Get the tarkov store to source "self" data directly from it
  const tarkovStore = useTarkovStore();
  const selfStore = tarkovStore as Store<string, UserState>;
  const teamStores = computed<TeamStoresMap>(() => {
    const stores = {
      self: selfStore,
      ...teammateStores.value,
    };
    if (import.meta.env.DEV) logger.debug('[ProgressStore] All team stores:', Object.keys(stores));
    return stores;
  });
  const visibleTeamStores = computed(() => {
    const visibleStores: TeamStoresMap = {};
    Object.entries(teamStores.value).forEach(([teamId, store]) => {
      // Hiding yourself only narrows the task view; your own progress stays available everywhere.
      const isHidden = teamId !== 'self' && preferencesStore.teamIsHidden(teamId);
      if (!isHidden) {
        visibleStores[teamId] = store;
      }
      logger.debug('[ProgressStore] Team visibility check:', {
        teamId,
        isHidden,
        taskTeamHideAll: preferencesStore.taskTeamAllHidden,
      });
    });
    logger.debug('[ProgressStore] Visible team stores:', Object.keys(visibleStores));
    return visibleStores;
  });
  const taskStatusFlags = computed(() => {
    const perfTimer = perfStart('[Progress] taskStatusFlags', {
      tasks: metadataStore.tasks.length,
    });
    const completions: CompletionsMap = {};
    const failures: FailedTasksMap = {};
    if (!metadataStore.tasks.length || !visibleTeamStores.value) {
      perfEnd(perfTimer, { skipped: true });
      return { completions: {}, failures: {} };
    }
    const teamIds = Object.keys(visibleTeamStores.value);
    const teamDataCache = new Map<string, UserProgressData>();
    for (const teamId of teamIds) {
      const store = visibleTeamStores.value[teamId];
      teamDataCache.set(teamId, getGameModeData(store));
    }
    for (const task of metadataStore.tasks as Task[]) {
      completions[task.id] = {};
      failures[task.id] = {};
      for (const teamId of teamIds) {
        const currentData = teamDataCache.get(teamId)!;
        const completionFlags = getCompletionFlags(currentData?.taskCompletions?.[task.id]);
        completions[task.id]![teamId] = completionFlags.complete;
        failures[task.id]![teamId] = completionFlags.failed;
      }
    }
    perfEnd(perfTimer, { tasks: metadataStore.tasks.length, teams: teamIds.length });
    return { completions, failures };
  });
  const tasksCompletions = computed(() => taskStatusFlags.value.completions);
  const tasksFailed = computed(() => taskStatusFlags.value.failures);
  const gameEditionData = computed<GameEdition[]>(() => metadataStore.editions);
  const playerFaction = computed(() => {
    const perfTimer = perfStart('[Progress] playerFaction');
    const team = readTeamProgress(visibleTeamStores.value);
    if (!team.length) {
      perfEnd(perfTimer, { skipped: true });
      return {};
    }
    const faction = buildFactionMap(team);
    perfEnd(perfTimer);
    return faction;
  });
  /**
   * Optimized unlockedTasks computation.
   * Pre-collects team data once, then iterates tasks with early exits.
   * This reduces redundant store lookups that were happening per-task-per-team.
   */
  const taskEvaluations = computed<TaskEvaluationMap>(() => {
    const perfTimer = perfStart('[Progress] unlockedTasks', {
      tasks: metadataStore.tasks.length,
    });
    const tasks = metadataStore.tasks as Task[];
    const teamIds = Object.keys(visibleTeamStores.value);
    if (!hasTeamInputs(tasks, teamIds)) {
      perfEnd(perfTimer, { skipped: true });
      return {};
    }
    const teamDataCache = new Map<string, TaskAvailabilityTeamData>();
    for (const [teamId, store] of Object.entries(visibleTeamStores.value)) {
      const traders = teamId === 'self' ? tarkovStore.effectiveTraders : undefined;
      teamDataCache.set(teamId, createTaskAvailabilityTeamData(store, getLevel(teamId), traders));
    }
    const evaluations = buildTaskEvaluations(tasks, teamDataCache, {
      requireTraderLevels: preferencesStore.getTasksRequireTraderLevels,
      prestigeTaskMap: metadataStore.prestigeTaskMap,
    });
    perfEnd(perfTimer, { tasks: tasks.length, teams: teamIds.length });
    return evaluations;
  });
  const unlockedTasks = computed(() => {
    const completionsByTeamId = new Map(
      Object.entries(visibleTeamStores.value).map(([teamId, store]) => [
        teamId,
        getGameModeData(store)?.taskCompletions,
      ])
    );
    return Object.fromEntries(
      Object.entries(taskEvaluations.value).map(([taskId, users]) => [
        taskId,
        Object.fromEntries(
          Object.entries(users).map(([teamId, evaluation]) => [
            teamId,
            // A recorded start keeps the quest actionable even if earlier progress was not imported.
            evaluation.available || isTaskActive(completionsByTeamId.get(teamId)?.[taskId]),
          ])
        ),
      ])
    );
  });
  const hasVisibleTeam = (): boolean => Object.keys(visibleTeamStores.value).length > 0;
  const objectiveCompletions = computed(() => {
    const objectives = metadataStore.objectives;
    const perfTimer = perfStart('[Progress] objectiveCompletions', {
      objectives: objectives.length,
    });
    // Team stores are read only once objectives exist, so team changes cannot re-run it first.
    if (!objectives.length || !hasVisibleTeam()) {
      perfEnd(perfTimer, { skipped: true });
      return {};
    }
    const team = readTeamProgress(visibleTeamStores.value);
    const completions = buildObjectiveCompletions(objectives, team);
    perfEnd(perfTimer, { objectives: objectives.length, teams: team.length });
    return completions;
  });
  const invalidProgressByTeam = computed(() => {
    const tasks = metadataStore.tasks as Task[];
    const perfTimer = perfStart('[Progress] invalidProgressByTeam', { tasks: tasks.length });
    const teamIds = Object.keys(visibleTeamStores.value);
    if (!hasTeamInputs(tasks, teamIds)) {
      perfEnd(perfTimer, { skipped: true });
      return {};
    }
    const invalidByTeam = buildInvalidProgressByTeam(
      tasks,
      readTeamProgress(visibleTeamStores.value)
    );
    perfEnd(perfTimer, { tasks: tasks.length, teams: teamIds.length });
    return invalidByTeam;
  });
  const invalidTasks = computed(() => {
    const tasks = metadataStore.tasks as Task[];
    const perfTimer = perfStart('[Progress] invalidTasks', { tasks: tasks.length });
    const teamIds = Object.keys(visibleTeamStores.value);
    if (!hasTeamInputs(tasks, teamIds)) {
      perfEnd(perfTimer, { skipped: true });
      return {};
    }
    const invalids = buildInvalidTasks(tasks, teamIds, invalidProgressByTeam.value);
    perfEnd(perfTimer, { tasks: tasks.length, teams: teamIds.length });
    return invalids;
  });
  const hideoutLevels = computed(() => {
    const perfTimer = perfStart('[Progress] hideoutLevels', {
      stations: metadataStore.hideoutStations.length,
    });
    const levels: HideoutLevelMap = {};
    if (
      !metadataStore.hideoutStations.length ||
      Object.keys(visibleTeamStores.value).length === 0
    ) {
      perfEnd(perfTimer, { skipped: true });
      return {};
    }
    const teamIds = Object.keys(visibleTeamStores.value);
    const teamDataCache = teamIds.map((teamId) => {
      const store = visibleTeamStores.value[teamId];
      const gameEditionVersion = store?.$state.gameEdition ?? 0;
      return {
        teamId,
        data: getGameModeData(store),
        edition: gameEditionData.value.find((edition) => edition.value === gameEditionVersion),
      };
    });
    for (const station of metadataStore.hideoutStations) {
      if (!station || !station.id) continue;
      levels[station.id] = Object.fromEntries(
        teamDataCache.map(({ teamId, data, edition }) => [
          teamId,
          stationDisplayLevel(station, data, edition),
        ])
      );
    }
    perfEnd(perfTimer, { stations: metadataStore.hideoutStations.length });
    return levels;
  });
  const moduleCompletions = computed(() => {
    const stations = metadataStore.hideoutStations;
    const perfTimer = perfStart('[Progress] moduleCompletions', { stations: stations.length });
    if (!stations.length || !hasVisibleTeam()) {
      perfEnd(perfTimer, { skipped: true });
      return {};
    }
    const team = readTeamHideoutProgress(visibleTeamStores.value, gameEditionData.value);
    const completions = buildModuleCompletions(stations, team);
    perfEnd(perfTimer, { stations: stations.length });
    return completions;
  });
  const modulePartCompletions = computed(() => {
    const stations = metadataStore.hideoutStations;
    const perfTimer = perfStart('[Progress] modulePartCompletions', { stations: stations.length });
    if (!stations.length || !hasVisibleTeam()) {
      perfEnd(perfTimer, { skipped: true });
      return {};
    }
    const team = readTeamProgress(visibleTeamStores.value);
    const partIds = collectHideoutPartIds(stations);
    const completions = buildPartCompletions(partIds, team);
    perfEnd(perfTimer, { parts: partIds.size });
    return completions;
  });
  const getTeamIndex = (teamId: string): string => {
    const { $supabase } = useNuxtApp();
    return teamId === $supabase.user?.id ? 'self' : teamId;
  };
  const storedDisplayName = (storeKey: string) =>
    sanitizeDisplayName(getGameModeData(teamStores.value[storeKey]).displayName);
  const teammateMode = (teamId: string) =>
    teamStores.value[teamId]?.$state.currentGameMode ?? tarkovStore.getCurrentGameMode();
  // Teammate profiles are the server-side source of truth; synced progress is the fallback.
  const teammateDisplayName = (teamId: string): string => {
    const profileName = teamStore.memberProfiles?.[teamId]?.displayName;
    return (
      profileName ||
      storedDisplayName(teamId) ||
      getDefaultDisplayName(teammateMode(teamId), teamId)
    );
  };
  const getDisplayName = (teamId: string): string => {
    const storeKey = getTeamIndex(teamId);
    return storeKey === 'self' ? storedDisplayName(storeKey) || 'You' : teammateDisplayName(teamId);
  };
  const getLevel = (teamId: string): number => {
    const storeKey = getTeamIndex(teamId);
    const store = teamStores.value[storeKey];
    const currentData = getGameModeData(store);
    return currentData?.level ?? 1;
  };
  const getTaskStatus = (teamId: string, taskId: string): 'completed' | 'failed' | 'incomplete' => {
    const storeKey = getTeamIndex(teamId);
    const store = teamStores.value[storeKey];
    const currentData = getGameModeData(store);
    const taskCompletion = currentData?.taskCompletions?.[taskId];
    return getTaskStatusFromFlags(taskCompletion);
  };
  const tasksState = computed<Record<string, TaskState>>(() => {
    const tasks = metadataStore.tasks as Task[];
    if (!tasks.length) return {};
    const completions = getGameModeData(teamStores.value['self']).taskCompletions ?? {};
    return buildTasksState(tasks, completions, (taskId) =>
      Boolean(unlockedTasks.value[taskId]?.['self'])
    );
  });
  const migrateDuplicateObjectiveProgress = (duplicateObjectiveIds: Map<string, string[]>) => {
    if (!duplicateObjectiveIds.size) return;
    Object.values(teamStores.value).forEach((store) => {
      for (const mode of Object.values(GAME_MODES)) {
        const objectives = store?.$state?.[mode]?.taskObjectives;
        const migrated = migrateDuplicateObjectiveIds(objectives, duplicateObjectiveIds);
        if (migrated) store.$state[mode].taskObjectives = migrated;
      }
    });
  };
  return {
    teamStores,
    visibleTeamStores,
    tasksCompletions,
    tasksFailed,
    tasksState,
    gameEditionData,
    playerFaction,
    unlockedTasks,
    taskEvaluations,
    objectiveCompletions,
    invalidTasks,
    hideoutLevels,
    moduleCompletions,
    modulePartCompletions,
    getTeamIndex,
    getDisplayName,
    getLevel,
    getTaskStatus,
    migrateDuplicateObjectiveProgress,
  };
});
registerProgressMetadataHooks({
  migrateDuplicateObjectiveProgress: (duplicateObjectiveIds) =>
    useProgressStore().migrateDuplicateObjectiveProgress(duplicateObjectiveIds),
});
