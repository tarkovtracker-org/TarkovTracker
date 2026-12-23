import {
  completionPrerequisiteIds,
  hasNonStrictPrerequisites,
} from '@/features/tasks/pathPrerequisites';
import { resolveTraderUnlockTaskIds, type GameMode } from '@/utils/constants';
import {
  getTaskTraderRequirements,
  hasUnsupportedOtherRequirement,
} from '@/utils/tasks/requirements';
import { isTaskRelevant, type TaskRelevanceOptions } from '@/utils/taskStatus';
import { rewardTraderUnlockTasks } from '@/utils/traderUnlockRewards';
import type { Task } from '@/types/tarkov';
const hasUnknownNonTaskGate = (task: Task): boolean =>
  hasUnsupportedOtherRequirement(task) ||
  getTaskTraderRequirements(task).some((requirement) => requirement.requirementType === 'unknown');
/** Each configured or reward unlock is an alternative, never part of a combined checklist. */
export function buildLightkeeperPaths(
  tasks: Task[],
  mode: GameMode,
  eligibility: TaskRelevanceOptions,
  traderId?: string
) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const rewards = traderId ? (rewardTraderUnlockTasks(tasks).get(traderId) ?? []) : [];
  const goals = new Set([...resolveTraderUnlockTaskIds('lightkeeper', mode), ...rewards]);
  return [...goals].map((goal) => {
    const ordered = new Map<string, Task>();
    const visiting = new Set<string>();
    let incomplete = false;
    const eligibleTask = (id: string) => {
      const task = byId.get(id);
      if (!task || task.disabled || !isTaskRelevant(task, eligibility)) return;
      return task;
    };
    const visit = (id: string) => {
      if (ordered.has(id)) return;
      const task = visiting.has(id) ? undefined : eligibleTask(id);
      if (!task) {
        incomplete = true;
        return;
      }
      visiting.add(id);
      completionPrerequisiteIds(task).forEach(visit);
      visiting.delete(id);
      ordered.set(id, task);
    };
    visit(goal);
    const route = [...ordered.values()];
    const hasGaps = route.some(
      (task) =>
        hasNonStrictPrerequisites(task) ||
        Boolean(task.requirementDiagnostics?.length) ||
        hasUnknownNonTaskGate(task)
    );
    return {
      goal,
      tasks: route,
      incomplete: incomplete || hasGaps,
      reward: rewards.includes(goal),
    };
  });
}
