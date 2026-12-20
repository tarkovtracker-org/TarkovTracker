import { neededCountOf } from '@/features/neededitems/useNeededItemProgress';
import { useMetadataStore } from '@/stores/useMetadata';
import { useProgressStore } from '@/stores/useProgress';
import { useTarkovStore } from '@/stores/useTarkov';
import { logger } from '@/utils/logger';
import { sortTasksByProgression } from '@/utils/tasks/sort';
import type { NeededItemHideoutModule, NeededItemTaskObjective } from '@/types/tarkov';
export interface ObjectiveUpdate {
  id: string;
  type: 'task' | 'hideout';
  count: number;
  needed: number;
}
export interface DistributionResult {
  updates: ObjectiveUpdate[];
  remainingFir: number;
  remainingNonFir: number;
}
export interface DistributionOptions {
  /** Top up existing counts instead of replacing them with the distributed totals. */
  additive?: boolean;
}
export type UseItemDistributionReturn = {
  distributeItems: (
    firCount: number,
    nonFirCount: number,
    taskObjectives: NeededItemTaskObjective[],
    hideoutModules: NeededItemHideoutModule[],
    options?: DistributionOptions
  ) => DistributionResult;
  applyDistribution: (result: DistributionResult) => void;
  resetObjectives: (
    taskObjectives: NeededItemTaskObjective[],
    hideoutModules: NeededItemHideoutModule[]
  ) => void;
  getObjectiveCurrentCount: (
    objective: NeededItemTaskObjective | NeededItemHideoutModule
  ) => number;
  sortTaskObjectives: (objectives: NeededItemTaskObjective[]) => NeededItemTaskObjective[];
  sortHideoutModules: (modules: NeededItemHideoutModule[]) => NeededItemHideoutModule[];
};
export function useItemDistribution(): UseItemDistributionReturn {
  const metadataStore = useMetadataStore();
  const tarkovStore = useTarkovStore();
  const progressStore = useProgressStore();
  function getObjectiveCurrentCount(
    objective: NeededItemTaskObjective | NeededItemHideoutModule
  ): number {
    if (objective.needType === 'taskObjective') {
      return tarkovStore.getObjectiveCount(objective.id) ?? 0;
    }
    return hideoutPartCurrentCount(objective);
  }
  /** A part ticked complete without any stored count is full, as on the Hideout page. */
  function hideoutPartCurrentCount(part: NeededItemHideoutModule): number {
    const stored = tarkovStore.getHideoutPartCount(part.id) ?? 0;
    if (stored > 0 || !tarkovStore.isHideoutPartComplete(part.id)) return stored;
    return neededCountOf(part);
  }
  function sortTaskObjectives(objectives: NeededItemTaskObjective[]): NeededItemTaskObjective[] {
    const taskKey = (objective: NeededItemTaskObjective) =>
      `${objective.taskId}:${objective.teamId ?? 'self'}`;
    const evaluations: import('@/utils/tasks/availability').TaskEvaluationMap = {};
    const objectiveTeamIndex = (objective: NeededItemTaskObjective) =>
      objective.teamId ? progressStore.getTeamIndex(objective.teamId) : 'self';
    const tasks = objectives.flatMap((objective) => {
      const task = metadataStore.getTaskById(objective.taskId);
      const id = taskKey(objective);
      const teamIndex = objectiveTeamIndex(objective);
      const evaluation = progressStore.taskEvaluations[objective.taskId]?.[teamIndex];
      if (evaluation) evaluations[id] = { self: evaluation };
      return task ? [{ ...task, id }] : [];
    });
    const order = new Map(
      sortTasksByProgression(tasks, 'asc', evaluations).map((task, index) => [task.id, index])
    );
    return [...objectives].sort((a, b) => {
      const taskA = metadataStore.getTaskById(a.taskId);
      const taskB = metadataStore.getTaskById(b.taskId);
      const kappaA = taskA?.kappaRequired ? 0 : 1;
      const kappaB = taskB?.kappaRequired ? 0 : 1;
      if (kappaA !== kappaB) return kappaA - kappaB;
      return (
        (order.get(taskKey(a)) ?? Number.MAX_SAFE_INTEGER) -
          (order.get(taskKey(b)) ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id)
      );
    });
  }
  function sortHideoutModules(modules: NeededItemHideoutModule[]): NeededItemHideoutModule[] {
    return [...modules].sort((a, b) => {
      return a.hideoutModule.level - b.hideoutModule.level;
    });
  }
  type NeedEntry = NeededItemTaskObjective | NeededItemHideoutModule;
  type ItemPool = { fir: number; nonFir: number };
  const takeFir = (pool: ItemPool, needed: number): number => {
    const taken = Math.min(needed, pool.fir);
    pool.fir -= taken;
    return taken;
  };
  const takeNonFirThenFir = (pool: ItemPool, needed: number): number => {
    const taken = Math.min(needed, pool.nonFir);
    pool.nonFir -= taken;
    return taken + takeFir(pool, needed - taken);
  };
  const takeFor = (need: NeedEntry, pool: ItemPool, room: number): number =>
    need.foundInRaid ? takeFir(pool, room) : takeNonFirThenFir(pool, room);
  /** Replacement starts every need from zero; additive tops up only the missing units. */
  const startingCount = (current: number, additive: boolean): number => (additive ? current : 0);
  const firFirst = <T extends NeedEntry>(needs: T[]): T[] => [
    ...needs.filter((need) => need.foundInRaid),
    ...needs.filter((need) => !need.foundInRaid),
  ];
  /**
   * Distributes the total collected FIR / non-FIR counts across the needs from
   * scratch (task FIR, task non-FIR, hideout FIR, hideout non-FIR; non-FIR needs
   * fall back to FIR items). Counts are totals, not additions to current
   * progress, so re-running with the same totals is idempotent (#867). Only
   * needs whose count changes produce an update.
   *
   * With `additive`, the same order fills only each need's missing units on top
   * of its current count; counts never decrease and re-running adds again.
   */
  function distributeItems(
    firCount: number,
    nonFirCount: number,
    taskObjectives: NeededItemTaskObjective[],
    hideoutModules: NeededItemHideoutModule[],
    options: DistributionOptions = {}
  ): DistributionResult {
    const pool: ItemPool = { fir: firCount, nonFir: nonFirCount };
    const ordered: NeedEntry[] = [
      ...firFirst(sortTaskObjectives(taskObjectives)),
      ...firFirst(sortHideoutModules(hideoutModules)),
    ];
    const updates: ObjectiveUpdate[] = [];
    for (const need of ordered) {
      const current = getObjectiveCurrentCount(need);
      const start = startingCount(current, Boolean(options.additive));
      const count = start + takeFor(need, pool, Math.max(0, neededCountOf(need) - start));
      if (count === current) continue;
      const type = need.needType === 'taskObjective' ? 'task' : 'hideout';
      updates.push({ id: need.id, type, count, needed: neededCountOf(need) });
    }
    return { updates, remainingFir: pool.fir, remainingNonFir: pool.nonFir };
  }
  function applyDistribution(result: DistributionResult): void {
    if (result.updates.length === 0) return;
    const taskObjectiveUpdates: Record<
      string,
      { count: number; complete?: boolean; timestamp: number }
    > = {};
    const hideoutPartUpdates: Record<
      string,
      { count: number; complete: boolean; timestamp: number }
    > = {};
    const now = Date.now();
    for (const update of result.updates) {
      const isComplete = update.count >= update.needed;
      const entry = {
        count: Math.max(0, update.count),
        complete: isComplete,
        timestamp: now,
      };
      if (update.type === 'task') {
        taskObjectiveUpdates[update.id] = {
          count: Math.max(0, update.count),
          timestamp: now,
          ...(update.count < update.needed && { complete: false }),
        };
      } else {
        hideoutPartUpdates[update.id] = entry;
      }
    }
    try {
      tarkovStore.$patch((state) => {
        const currentData = state[state.currentGameMode];
        if (!currentData.taskObjectives) {
          currentData.taskObjectives = {};
        }
        if (!currentData.hideoutParts) {
          currentData.hideoutParts = {};
        }
        for (const [id, updates] of Object.entries(taskObjectiveUpdates)) {
          currentData.taskObjectives[id] = {
            ...currentData.taskObjectives[id],
            ...updates,
          };
        }
        for (const [id, updates] of Object.entries(hideoutPartUpdates)) {
          currentData.hideoutParts[id] = {
            ...currentData.hideoutParts[id],
            ...updates,
          };
        }
      });
    } catch (error) {
      logger.error('[useItemDistribution] Failed to apply distribution:', error);
      throw new Error('Failed to update progress data', { cause: error });
    }
  }
  function resetObjectives(
    taskObjectives: NeededItemTaskObjective[],
    hideoutModules: NeededItemHideoutModule[]
  ): void {
    if (taskObjectives.length === 0 && hideoutModules.length === 0) return;
    const now = Date.now();
    tarkovStore.$patch((state) => {
      const currentData = state[state.currentGameMode];
      if (!currentData.taskObjectives) {
        currentData.taskObjectives = {};
      }
      if (!currentData.hideoutParts) {
        currentData.hideoutParts = {};
      }
      for (const obj of taskObjectives) {
        currentData.taskObjectives[obj.id] = {
          ...currentData.taskObjectives[obj.id],
          count: 0,
          complete: false,
          timestamp: now,
        };
      }
      for (const mod of hideoutModules) {
        currentData.hideoutParts[mod.id] = {
          ...currentData.hideoutParts[mod.id],
          count: 0,
          complete: false,
          timestamp: now,
        };
      }
    });
  }
  return {
    distributeItems,
    applyDistribution,
    resetObjectives,
    getObjectiveCurrentCount,
    sortTaskObjectives,
    sortHideoutModules,
  };
}
