import {
  completionPrerequisiteIds,
  hasNonStrictPrerequisites,
} from '@/features/tasks/pathPrerequisites';
import { resolveTraderUnlockTaskIds, type GameMode } from '@/utils/constants';
import { isTaskRelevant, type TaskRelevanceOptions } from '@/utils/taskStatus';
import { rewardTraderUnlockTasks } from '@/utils/traderUnlockRewards';
import type { Task } from '@/types/tarkov';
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
    const visit = (id: string) => {
      if (ordered.has(id)) return;
      const task = byId.get(id);
      if (!task || visiting.has(id) || task.disabled || !isTaskRelevant(task, eligibility)) {
        incomplete = true;
        return;
      }
      visiting.add(id);
      if (hasNonStrictPrerequisites(task) || task.requirementDiagnostics?.length) incomplete = true;
      for (const parent of completionPrerequisiteIds(task)) visit(parent);
      visiting.delete(id);
      ordered.set(id, task);
    };
    visit(goal);
    return { goal, tasks: [...ordered.values()], incomplete, reward: rewards.includes(goal) };
  });
}
