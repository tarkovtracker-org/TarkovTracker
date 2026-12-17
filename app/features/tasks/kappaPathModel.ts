import {
  groupTasksByTraderSection,
  type TraderTaskSection,
} from '@/features/tasks/traderTaskGroups';
import {
  counterValue,
  hasMalformedTaskRequirements,
  normalizeOtherRequirements,
} from '@/utils/tasks/requirements';
import type {
  RequirementComparison,
  Task,
  TaskCounterDerivation,
  TaskOtherRequirement,
  TaskProgressionPool,
  TaskRequirement,
} from '@/types/tarkov';
const COLLECTOR_TASK_ID = '5c51aac186f77432ea65c552';
const COMPLETION_STATES = new Set(['complete', 'completed']);
type VariableGate = Extract<TaskOtherRequirement, { type: 'globalVariable' }>;
type IsComplete = (id: string) => boolean;
interface KappaPathTask {
  task: Task;
  evidence: 'collector_prerequisite' | 'catalog';
  complete: boolean;
}
interface KappaPathTrader {
  traderId?: string;
  traderName?: string;
  tasks: KappaPathTask[];
  requiredCount: number;
  completedCount: number;
}
export interface KappaPathSection {
  section: TraderTaskSection;
  traders: KappaPathTrader[];
}
export interface KappaPoolGate {
  key: string;
  variableId: string;
  compareMethod: RequirementComparison;
  required: number;
  traderId?: string;
  loyaltyLevel?: number;
  pool?: TaskProgressionPool;
  contributors?: TaskCounterDerivation;
  verified: boolean;
  current?: number;
  targetTasks: Task[];
}
interface KappaPath {
  collector: Task | undefined;
  collectorComplete: boolean;
  sections: KappaPathSection[];
  pools: KappaPoolGate[];
  unlistedPrerequisiteIds: string[];
  hasAlternativePrerequisites: boolean;
}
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
const completionPrerequisiteIds = (task: Task): string[] => {
  // A story route can bypass the quest requirements. Do not present that branch as compulsory.
  if (hasStoryRoute(task) || hasUnknownPrerequisites(task)) return [];
  return (task.taskRequirements ?? []).flatMap((requirement) =>
    requirement?.task?.id && completionOnly(requirement) ? [requirement.task.id] : []
  );
};
const hasNonStrictPrerequisites = (task: Task): boolean =>
  hasUnknownPrerequisites(task) || hasStoryRoute(task) || hasNoncompletionPrerequisite(task);
interface CollectorPrerequisites {
  ids: Set<string>;
  unlisted: Set<string>;
  hasAlternatives: boolean;
}
const visitPrerequisite = (
  task: Task | undefined,
  taskId: string,
  pending: string[],
  seen: CollectorPrerequisites
): void => {
  if (!task) {
    seen.unlisted.add(taskId);
    return;
  }
  seen.ids.add(taskId);
  if (hasNonStrictPrerequisites(task)) seen.hasAlternatives = true;
  pending.push(...completionPrerequisiteIds(task));
};
const collectPrerequisites = (
  collector: Task | undefined,
  byId: ReadonlyMap<string, Task>
): CollectorPrerequisites => {
  const seen: CollectorPrerequisites = {
    ids: new Set(),
    unlisted: new Set(),
    hasAlternatives: false,
  };
  const pending = collector ? [collector.id] : [];
  for (const id of pending) {
    if (seen.ids.has(id)) continue;
    visitPrerequisite(byId.get(id), id, pending, seen);
  }
  seen.ids.delete(COLLECTOR_TASK_ID);
  return seen;
};
const traderGroupName = (tasks: Task[]): string => tasks[0]?.trader?.name ?? '';
const groupByTrader = (tasks: Task[]): Task[][] => {
  const traders = new Map<string | undefined, Task[]>();
  for (const task of tasks) {
    const id = task.trader?.id;
    const group = traders.get(id) ?? [];
    group.push(task);
    traders.set(id, group);
  }
  return [...traders.values()].sort((a, b) => traderGroupName(a).localeCompare(traderGroupName(b)));
};
const compareTasks = (a: Task, b: Task): number => (a.name ?? a.id).localeCompare(b.name ?? b.id);
const buildPathTask = (
  task: Task,
  strictIds: ReadonlySet<string>,
  isComplete: IsComplete
): KappaPathTask => ({
  task,
  evidence: strictIds.has(task.id) ? 'collector_prerequisite' : 'catalog',
  complete: isComplete(task.id),
});
const toTrader = (
  tasks: Task[],
  strictIds: ReadonlySet<string>,
  isComplete: IsComplete
): KappaPathTrader => {
  const entries = tasks
    .toSorted(compareTasks)
    .map((task) => buildPathTask(task, strictIds, isComplete));
  const required = entries.filter((entry) => entry.evidence === 'collector_prerequisite');
  return {
    traderId: tasks[0]?.trader?.id,
    traderName: tasks[0]?.trader?.name,
    tasks: entries,
    requiredCount: required.length,
    completedCount: required.filter((entry) => entry.complete).length,
  };
};
const buildSections = (
  tasks: Task[],
  strictIds: ReadonlySet<string>,
  isComplete: IsComplete
): KappaPathSection[] =>
  groupTasksByTraderSection(tasks).map(({ section, tasks: members }) => ({
    section,
    traders: groupByTrader(members).map((traderTasks) =>
      toTrader(traderTasks, strictIds, isComplete)
    ),
  }));
const poolKey = (gate: VariableGate): string =>
  JSON.stringify([gate.variableId, gate.compareMethod, gate.value]);
const isGlobalVariable = (gate: TaskOtherRequirement): gate is VariableGate =>
  gate.type === 'globalVariable';
const taskGates = (task: Task) =>
  normalizeOtherRequirements(task.otherRequirements).filter(isGlobalVariable);
const verifiedCounter = (gate: VariableGate): TaskCounterDerivation | undefined => {
  const pool = gate.taskPool;
  if (!pool) return gate.counter;
  if (pool.verification !== 'verified' || pool.coverage !== 'complete') return undefined;
  return gate.counter;
};
const poolDetails = ({ taskPool, counter }: VariableGate) => ({
  traderId: taskPool?.traderId,
  loyaltyLevel: taskPool?.loyaltyLevel,
  pool: taskPool,
  contributors: taskPool ? taskPool.derivation : counter,
});
const buildPool = (gate: VariableGate, isComplete: IsComplete): KappaPoolGate => {
  const counter = verifiedCounter(gate);
  return {
    key: poolKey(gate),
    variableId: gate.variableId,
    compareMethod: gate.compareMethod,
    required: gate.value,
    ...poolDetails(gate),
    verified: counter !== undefined,
    current: counter ? counterValue(counter, isComplete) : undefined,
    targetTasks: [],
  };
};
const addPoolTarget = (
  gates: Map<string, KappaPoolGate>,
  gate: VariableGate,
  task: Task,
  isComplete: IsComplete
): void => {
  const key = poolKey(gate);
  const pool = gates.get(key) ?? buildPool(gate, isComplete);
  if (!pool.targetTasks.includes(task)) pool.targetTasks.push(task);
  gates.set(key, pool);
};
const collectPools = (tasks: Task[], isComplete: IsComplete): KappaPoolGate[] => {
  const gates = new Map<string, KappaPoolGate>();
  for (const task of tasks) {
    for (const gate of taskGates(task)) addPoolTarget(gates, gate, task, isComplete);
  }
  return [...gates.values()];
};
const isCatalogTask = (task: Task, isEligible: (task: Task) => boolean): boolean =>
  task.kappaRequired === true && isEligible(task);
/** A read-only evidence map: the tracked count is an estimate, never an in-game availability check. */
export const buildKappaPath = (
  tasks: readonly Task[],
  isComplete: IsComplete,
  isCatalogTaskEligible: (task: Task) => boolean = () => true
): KappaPath => {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const collector = byId.get(COLLECTOR_TASK_ID);
  const { ids, unlisted, hasAlternatives } = collectPrerequisites(collector, byId);
  const pathTasks = tasks.filter(
    (task) => ids.has(task.id) || isCatalogTask(task, isCatalogTaskEligible)
  );
  const sectionTasks = pathTasks.filter((task) => task.id !== collector?.id);
  return {
    collector,
    collectorComplete: collector ? isComplete(collector.id) : false,
    sections: buildSections(sectionTasks, ids, isComplete),
    pools: collectPools(collector ? [collector, ...sectionTasks] : sectionTasks, isComplete),
    unlistedPrerequisiteIds: [...unlisted].sort(),
    hasAlternativePrerequisites: hasAlternatives,
  };
};
