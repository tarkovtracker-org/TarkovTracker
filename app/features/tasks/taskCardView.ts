/**
 * Pure view helpers for task cards and their objective rows. Components keep the store access and
 * pass plain values or lookups in, so every rule here is unit tested without mounting a card.
 */
import { isFailedOnlyRequirement } from '@tarkovtracker/progress-contracts/requirementStatus';
import {
  getRequiredTaskStatuses,
  type RequirementExpectedStatus,
} from '@/features/tasks/task-requirement-helpers';
import { hasCompletionStatus } from '@/utils/taskStatus';
import type { Task, TaskObjective, TaskRequirement } from '@/types/tarkov';
/** A successful task that failed or permanently blocked the card's task. */
export type TaskStatusSource = {
  id: string;
  name: string;
  triggerStatuses: RequirementExpectedStatus[];
};
export type StatusSourceLookup = {
  /** Tasks whose success excludes the card's task (`alternativeTaskSources`). */
  alternativeSourceIds: string[];
  getTaskById: (taskId: string) => Task | undefined;
  isTaskSuccessful: (taskId: string) => boolean;
};
const completedSource = (id: string, name: string): TaskStatusSource => ({
  id,
  name,
  triggerStatuses: ['completed'],
});
const mergeSource = (
  existing: TaskStatusSource | undefined,
  next: TaskStatusSource
): TaskStatusSource => {
  if (!existing) return next;
  const triggerStatuses = [...new Set([...existing.triggerStatuses, ...next.triggerStatuses])];
  return { ...existing, triggerStatuses };
};
// A task listed twice keeps its first name and position and collects every trigger status.
const mergeSourcesByTask = (sources: TaskStatusSource[]): TaskStatusSource[] => {
  const byTask = new Map<string, TaskStatusSource>();
  for (const source of sources) byTask.set(source.id, mergeSource(byTask.get(source.id), source));
  return Array.from(byTask.values());
};
const alternativeSources = (lookup: StatusSourceLookup): TaskStatusSource[] =>
  lookup.alternativeSourceIds
    .filter((taskId) => lookup.isTaskSuccessful(taskId))
    .flatMap((taskId) => {
      const name = lookup.getTaskById(taskId)?.name;
      return name ? [completedSource(taskId, name)] : [];
    });
const failConditionTaskId = (condition: TaskObjective | undefined): string | undefined =>
  condition?.task?.id;
const isTriggeredFailCondition = (condition: TaskObjective, lookup: StatusSourceLookup) => {
  const taskId = failConditionTaskId(condition);
  if (!taskId || !hasCompletionStatus(condition.status)) return false;
  return lookup.isTaskSuccessful(taskId);
};
const failTriggerStatuses = (status: string[] | undefined): RequirementExpectedStatus[] => {
  const statuses = getRequiredTaskStatuses(status).filter((entry) => entry !== 'active');
  return statuses.length ? statuses : ['completed'];
};
const failConditionSource = (condition: TaskObjective): TaskStatusSource => {
  const task = condition.task!;
  return {
    id: task.id,
    name: task.name ?? task.id,
    triggerStatuses: failTriggerStatuses(condition.status),
  };
};
/** Successful fail-condition tasks first, then successful alternatives, merged per task. */
export const resolveFailureSources = (
  failConditions: TaskObjective[] | undefined,
  lookup: StatusSourceLookup
): TaskStatusSource[] =>
  mergeSourcesByTask([
    ...(failConditions ?? [])
      .filter((condition) => isTriggeredFailCondition(condition, lookup))
      .map(failConditionSource),
    ...alternativeSources(lookup),
  ]);
const requirementTaskId = (requirement: TaskRequirement | undefined): string | undefined =>
  requirement?.task?.id;
const isTriggeredBlockingRequirement = (
  requirement: TaskRequirement,
  lookup: StatusSourceLookup
) => {
  const taskId = requirementTaskId(requirement);
  if (!taskId || !isFailedOnlyRequirement(requirement.status)) return false;
  return lookup.isTaskSuccessful(taskId);
};
const blockingRequirementSource = (
  requirement: TaskRequirement,
  lookup: StatusSourceLookup
): TaskStatusSource => {
  const taskId = requirement.task.id;
  return completedSource(taskId, lookup.getTaskById(taskId)?.name ?? taskId);
};
/** Successful tasks a failed-only prerequisite needed, then successful alternatives, per task. */
export const resolveBlockedSources = (
  taskRequirements: TaskRequirement[] | undefined,
  lookup: StatusSourceLookup
): TaskStatusSource[] =>
  mergeSourcesByTask([
    ...(taskRequirements ?? [])
      .filter((requirement) => isTriggeredBlockingRequirement(requirement, lookup))
      .map((requirement) => blockingRequirementSource(requirement, lookup)),
    ...alternativeSources(lookup),
  ]);
export type TaskStateFlags = {
  isComplete: boolean;
  isFailed: boolean;
  isLocked: boolean;
  isInvalid: boolean;
};
// Ordered by priority: a failed task also counts as complete, so the failure mark must win.
const TASK_STATE_VISUALS = [
  { flag: 'isFailed', icon: 'mdi-close-octagon', color: 'text-error-400' },
  { flag: 'isComplete', icon: 'mdi-check', color: 'text-completed-400' },
  { flag: 'isInvalid', icon: 'mdi-cancel', color: 'text-surface-400' },
  { flag: 'isLocked', icon: 'mdi-lock', color: 'text-locked-500' },
] as const;
export type TaskStateVisual = (typeof TASK_STATE_VISUALS)[number];
/** The background mark of a task card, or undefined for an available task. */
export const resolveTaskStateVisual = (flags: TaskStateFlags): TaskStateVisual | undefined =>
  TASK_STATE_VISUALS.find(({ flag }) => flags[flag]);
/** Signed two-decimal standing change and its gain or loss tone. */
export const formatStandingReward = (standing: number) => ({
  toneClass: standing >= 0 ? 'text-success-400' : 'text-error-400',
  amount: `${standing >= 0 ? '+' : ''}${standing.toFixed(2)}`,
});
/**
 * An objective count write and, when it crosses the requirement, the completion state to apply
 * afterwards. Each control only moves completion in its own direction.
 */
export type ObjectiveCountChange = { count: number; complete?: boolean };
export const planCountDecrease = (
  current: number,
  required: number
): ObjectiveCountChange | null => {
  if (current <= 0) return null;
  const count = current - 1;
  return count < required ? { count, complete: false } : { count };
};
export const planCountIncrease = (
  current: number,
  required: number
): ObjectiveCountChange | null => {
  if (current >= required) return null;
  const count = current + 1;
  return count >= required ? { count, complete: true } : { count };
};
export const planCountToggle = (current: number, required: number): ObjectiveCountChange =>
  current >= required
    ? { count: Math.max(0, required - 1), complete: false }
    : { count: required, complete: true };
/** A typed count is clamped to the requirement and decides completion either way. */
export const planCountSet = (value: number, required: number): ObjectiveCountChange => {
  const count = Math.max(0, Math.min(required, value));
  return { count, complete: count >= required };
};
