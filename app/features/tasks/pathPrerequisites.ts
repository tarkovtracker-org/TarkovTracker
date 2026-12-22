import { hasMalformedTaskRequirements } from '@/utils/tasks/requirements';
import type { Task, TaskRequirement } from '@/types/tarkov';
const COMPLETION_STATES = new Set(['complete', 'completed']);
const completionStatus = (status: unknown): boolean =>
  typeof status === 'string' && COMPLETION_STATES.has(status.toLowerCase());
const completionOnly = ({ status }: TaskRequirement): boolean =>
  status === undefined || (Array.isArray(status) && status.every(completionStatus));
const hasStoryRoute = (task: Task): boolean => Boolean(task.storyUnlocks?.length);
const hasUnknownPrerequisites = (task: Task): boolean =>
  hasMalformedTaskRequirements(task.taskRequirements) ||
  (task.requirementDiagnostics ?? []).includes('task_requirement');
const hasNoncompletionPrerequisite = (task: Task): boolean =>
  (task.taskRequirements ?? []).some(
    (requirement) => !requirement?.task?.id || !completionOnly(requirement)
  );
export const completionPrerequisiteIds = (task: Task): string[] => {
  // A story route can bypass the quest requirements. Do not present that branch as compulsory.
  if (hasStoryRoute(task) || hasUnknownPrerequisites(task)) return [];
  return (task.taskRequirements ?? []).flatMap((requirement) =>
    requirement?.task?.id && completionOnly(requirement) ? [requirement.task.id] : []
  );
};
export const hasNonStrictPrerequisites = (task: Task): boolean =>
  hasUnknownPrerequisites(task) || hasStoryRoute(task) || hasNoncompletionPrerequisite(task);
