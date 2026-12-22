import { resolveTraderUnlockTaskIds, type GameMode } from '@/utils/constants';
import { isValidRequirement } from '@/utils/tasks/availability';
import {
  getTaskTraderRequirements,
  hasMalformedTaskRequirements,
  hasUnsupportedOtherRequirement,
  isDeclaredGate,
} from '@/utils/tasks/requirements';
import { rewardTraderUnlockTasks } from '@/utils/traderUnlockRewards';
import type { Task, TaskRequirement } from '@/types/tarkov';
type ReasonCode =
  | 'malformed_prerequisite'
  | 'missing_prerequisite'
  | 'disabled_prerequisite'
  | 'malformed_failed_requirement'
  | 'missing_failed_requirement'
  | 'unknown_prestige'
  | 'unknown_trader'
  | 'unknown_other'
  | 'unreachable_prerequisite'
  | 'unreachable_trader_unlock';
type AuditReason = { code: ReasonCode; reference?: string };
export type TaskCatalogIssue = { task: Task; reasons: AuditReason[] };
type AuditNode = {
  task: Task;
  reasons: AuditReason[];
  dependencies: string[];
  traderUnlocks: string[];
};
const validRequirements = (requirements: TaskRequirement[] | undefined) =>
  Array.isArray(requirements) ? requirements.filter(isValidRequirement) : [];
const malformed = (requirements: TaskRequirement[] | undefined) =>
  hasMalformedTaskRequirements(requirements) ||
  (Array.isArray(requirements) &&
    requirements.some((requirement) => !isValidRequirement(requirement)));
const referenceReason = (id: string, tasks: ReadonlyMap<string, Task>): AuditReason[] => {
  const reference = tasks.get(id);
  if (!reference) return [{ code: 'missing_prerequisite', reference: id }];
  if (reference.disabled) return [{ code: 'disabled_prerequisite', reference: id }];
  return [];
};
const prerequisiteData = (task: Task, tasks: ReadonlyMap<string, Task>) => {
  // A story unlock is an alternative to the entire quest prerequisite group.
  if (task.storyUnlocks?.length) return { dependencies: [], reasons: [] };
  const dependencies = validRequirements(task.taskRequirements).map((entry) => entry.task.id);
  const reasons: AuditReason[] = dependencies.flatMap((id) => referenceReason(id, tasks));
  if (
    malformed(task.taskRequirements) ||
    task.requirementDiagnostics?.includes('task_requirement')
  ) {
    reasons.push({ code: 'malformed_prerequisite' });
  }
  return { dependencies, reasons };
};
const failedRequirementReasons = (task: Task, tasks: ReadonlyMap<string, Task>): AuditReason[] => {
  const reasons: AuditReason[] = validRequirements(task.failedRequirements)
    .filter((entry) => !tasks.has(entry.task.id))
    .map((entry) => ({ code: 'missing_failed_requirement', reference: entry.task.id }));
  if (malformed(task.failedRequirements)) reasons.push({ code: 'malformed_failed_requirement' });
  return reasons;
};
const unknownPrestige = (task: Task, prestigeTasks: ReadonlyMap<string, number>) =>
  task.requirementDiagnostics?.includes('prestige_reference') ||
  (isDeclaredGate(task.requiredPrestige) && !prestigeTasks.has(task.id));
const otherGateReasons = (
  task: Task,
  prestigeTasks: ReadonlyMap<string, number>
): AuditReason[] => {
  const reasons: AuditReason[] = [];
  if (unknownPrestige(task, prestigeTasks)) reasons.push({ code: 'unknown_prestige' });
  if (getTaskTraderRequirements(task).some((entry) => entry.requirementType === 'unknown')) {
    reasons.push({ code: 'unknown_trader' });
  }
  if (hasUnsupportedOtherRequirement(task)) reasons.push({ code: 'unknown_other' });
  return reasons;
};
const nodeFor = (
  task: Task,
  tasks: ReadonlyMap<string, Task>,
  rewardUnlocks: ReadonlyMap<string, string[]>,
  mode: GameMode,
  prestigeTasks: ReadonlyMap<string, number>
): AuditNode => {
  const { dependencies, reasons } = prerequisiteData(task, tasks);
  const traderName = task.trader?.normalizedName || task.trader?.name?.toLowerCase() || '';
  const traderUnlocks = [
    ...resolveTraderUnlockTaskIds(traderName, mode),
    ...(rewardUnlocks.get(task.trader?.id ?? '') ?? []),
  ].filter((id) => id !== task.id);
  return {
    task,
    dependencies,
    traderUnlocks: [...new Set(traderUnlocks)],
    reasons: [
      ...reasons,
      ...failedRequirementReasons(task, tasks),
      ...otherGateReasons(task, prestigeTasks),
    ],
  };
};
const canReach = (node: AuditNode, reachable: ReadonlySet<string>) =>
  node.reasons.length === 0 &&
  node.dependencies.every((id) => reachable.has(id)) &&
  (!node.traderUnlocks.length || node.traderUnlocks.some((id) => reachable.has(id)));
const newlyReachable = (nodes: AuditNode[], reachable: ReadonlySet<string>) =>
  nodes.filter((node) => !reachable.has(node.task.id) && canReach(node, reachable));
const blockedReasons = (node: AuditNode, reachable: ReadonlySet<string>): AuditReason[] => {
  if (node.reasons.length) return node.reasons;
  const reasons: AuditReason[] = node.dependencies
    .filter((id) => !reachable.has(id))
    .map((reference) => ({ code: 'unreachable_prerequisite', reference }));
  if (node.traderUnlocks.length && !node.traderUnlocks.some((id) => reachable.has(id))) {
    reasons.push(
      ...node.traderUnlocks.map((reference): AuditReason => ({
        code: 'unreachable_trader_unlock',
        reference,
      }))
    );
  }
  return reasons;
};
/** Optimistic structural reachability, independent of individual progress, faction, or edition. */
export const auditTaskCatalog = (
  tasks: Task[],
  mode: GameMode,
  prestigeTasks: ReadonlyMap<string, number> = new Map()
): TaskCatalogIssue[] => {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const rewardUnlocks = rewardTraderUnlockTasks(tasks);
  const nodes = tasks
    .filter((task) => !task.disabled)
    .map((task) => nodeFor(task, byId, rewardUnlocks, mode, prestigeTasks));
  const reachable = new Set<string>();
  // A fixed point is safe for circular chains; no recursive graph stack or speculative player data.
  let next = newlyReachable(nodes, reachable);
  while (next.length) {
    next.forEach((node) => reachable.add(node.task.id));
    next = newlyReachable(nodes, reachable);
  }
  return nodes
    .filter((node) => !reachable.has(node.task.id))
    .map((node) => ({ task: node.task, reasons: blockedReasons(node, reachable) }));
};
