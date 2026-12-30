import { manualAcceptanceGate } from '@/utils/shiftingBalanceAcceptance';
import type {
  NormalizedTraderRequirement,
  RequirementComparison,
  Task,
  TaskRequirementDiagnostic,
  TaskCounterDerivation,
  TaskCounterGroup,
  TaskOtherRequirement,
  TaskProgressionPool,
} from '@/types/tarkov';
import type { RawTaskCompletion } from '@/utils/taskStatus';
const comparisons = new Set(['>=', '>', '<=', '<', '=', '==', '!=']);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const comparators: Record<RequirementComparison, (current: number, required: number) => boolean> = {
  '>=': (current, required) => current >= required,
  '>': (current, required) => current > required,
  '<=': (current, required) => current <= required,
  '<': (current, required) => current < required,
  '=': (current, required) => current === required,
  '==': (current, required) => current === required,
  '!=': (current, required) => current !== required,
};
export const compareRequirement = (
  current: number,
  method: RequirementComparison,
  required: number
): boolean => {
  if (![current, required].every(Number.isFinite)) return false;
  return comparators[method]?.(current, required) ?? false;
};
export const normalizeTraderReference = (trader: unknown): unknown =>
  typeof trader === 'string' ? { id: trader, name: trader } : trader;
const isValidTrader = (trader: unknown): trader is { id: string; name?: string } => {
  if (!isRecord(trader)) return false;
  return typeof trader.id === 'string' && trader.id.trim().length > 0;
};
export const MAX_TRADER_LEVEL = 4;
export const isValidTraderLevel = (value: number): boolean =>
  Number.isInteger(value) && value >= 1 && value <= MAX_TRADER_LEVEL;
const isValidValue = (value: unknown, type: string): value is number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  return type !== 'level' || isValidTraderLevel(value);
};
type UnknownReason = Extract<NormalizedTraderRequirement, { requirementType: 'unknown' }>['reason'];
const comparisonMethod = (raw: Record<string, unknown>) => raw.compareMethod ?? '>=';
const normalizeTraderName = (trader: { id: string; name?: unknown }) => ({
  id: trader.id,
  name: typeof trader.name === 'string' ? trader.name : trader.id,
});
const validComparisonMethod = (raw: Record<string, unknown>) => {
  const method = comparisonMethod(raw);
  return typeof method === 'string' && comparisons.has(method);
};
const invalidRequirementReason = (raw: Record<string, unknown>): UnknownReason | undefined => {
  if (!['level', 'reputation'].includes(String(raw.requirementType))) return 'type';
  if (!validComparisonMethod(raw)) return 'comparison';
  if (!isValidTrader(raw.trader)) return 'trader';
  return undefined;
};
const requirementValue = (raw: Record<string, unknown>): unknown =>
  raw.requirementType === 'level' ? (raw.level ?? raw.value) : raw.value;
const requirementId = (raw: unknown, index: number): string =>
  isRecord(raw) && typeof raw.id === 'string' ? raw.id : `trader-requirement-${index}`;
// The server calls this after reference adaptation, and again when an overlay replaces requirements.
// Missing types are never guessed from a trader, sign or value. Missing comparison is the legacy >=.
const normalizeTraderRequirement = (raw: unknown, index: number): NormalizedTraderRequirement => {
  const id = requirementId(raw, index);
  if (!isRecord(raw)) return { id, requirementType: 'unknown', reason: 'shape' };
  const adapted: Record<string, unknown> = { ...raw, trader: normalizeTraderReference(raw.trader) };
  const reason = invalidRequirementReason(adapted);
  if (reason) return { id, requirementType: 'unknown', reason };
  const value = requirementValue(adapted);
  if (!isValidValue(value, String(adapted.requirementType)))
    return { id, requirementType: 'unknown', reason: 'value' };
  const trader = adapted.trader as { id: string; name?: unknown };
  return {
    id,
    requirementType: raw.requirementType as 'level' | 'reputation',
    compareMethod: comparisonMethod(raw) as RequirementComparison,
    value,
    trader: normalizeTraderName(trader),
  };
};
export const normalizeTraderRequirements = (raw: unknown): NormalizedTraderRequirement[] => {
  if (raw === undefined) return [];
  return Array.isArray(raw)
    ? raw.map((value, index) => normalizeTraderRequirement(value, index))
    : [normalizeTraderRequirement(raw, 0)];
};
export const getTaskTraderRequirements = (task: Task): NormalizedTraderRequirement[] => {
  if (task.normalizedTraderRequirements) return task.normalizedTraderRequirements;
  return [
    ...(task.traderLevelRequirements ?? []).map((req) => ({
      ...req,
      requirementType: req.requirementType ?? 'level',
    })),
    ...(task.traderRequirements ?? []),
  ].map((value, index) => normalizeTraderRequirement(value, index));
};
// `null` and `undefined` are how the source spells "no gate here". Every other value is a gate the
// source declared, so it has to survive normalization or be reported rather than quietly disappear.
export const isDeclaredGate = (value: unknown): boolean => value !== null && value !== undefined;
// json.tarkov.dev may serialize requiredPrestige as a bare id string or as an object ref.
// Accept both shapes.
const nonemptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;
// A numeric id is coerced because it still names a real prestige row; anything else would fabricate
// a reference (`String({})` is `'[object Object]'`), so it is treated as unresolved and reported.
const declaredId = (value: unknown): string | undefined => {
  if (!isRecord(value)) return undefined;
  const id = typeof value.id === 'number' ? String(value.id) : value.id;
  return nonemptyString(id) ? id : undefined;
};
export const resolveRequiredPrestige = (value: unknown): { id: string } | undefined => {
  if (nonemptyString(value)) return { id: value };
  const id = declaredId(value);
  return id ? { id } : undefined;
};
/** A declared prerequisite collection has to be a list; a bare object is not an empty list. */
export const hasMalformedTaskRequirements = (value: unknown): boolean =>
  isDeclaredGate(value) && !Array.isArray(value);
// The published overlay declares the prestige gate of an injected task as `{ name, prestigeLevel }`
// with no id. `applyOverlay` keeps that reference verbatim, so nothing is lost and there is nothing
// to report; the gate itself is resolved from the task id by `buildPrestigeTaskMap`.
export const hasDeclaredPrestigeLevel = (value: unknown): boolean =>
  isRecord(value) && Number.isFinite(value.prestigeLevel);
const hasUnresolvablePrestigeReference = (value: unknown): boolean =>
  isDeclaredGate(value) && !resolveRequiredPrestige(value);
/**
 * Diagnostics for the declared gates a caller had to drop. `tarkov-json.ts` models
 * `requiredPrestige` as an id reference only, so every other declared reference is dropped and
 * reported here. `overlay.ts` keeps some references verbatim and derives its own diagnostics from
 * what it actually dropped.
 */
export const taskRequirementDiagnostics = (raw: {
  requiredPrestige?: unknown;
  taskRequirements?: unknown;
}): TaskRequirementDiagnostic[] => [
  ...(hasMalformedTaskRequirements(raw.taskRequirements) ? (['task_requirement'] as const) : []),
  ...(hasUnresolvablePrestigeReference(raw.requiredPrestige)
    ? (['prestige_reference'] as const)
    : []),
];
const isTaskId = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;
/** Counter contract shared by the server validator and the client normalizer. */
export const isCounterTaskIds = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every(isTaskId) &&
  new Set(value).size === value.length;
const isAnyOfGroup = (value: unknown): value is { anyOf: string[] } =>
  value !== null &&
  typeof value === 'object' &&
  Object.keys(value).join() === 'anyOf' &&
  isCounterTaskIds((value as { anyOf: unknown }).anyOf);
/** `{ anyOf }` needs at least two members; one member is just a single-task group. */
const isCounterGroup = (value: unknown): value is TaskCounterGroup =>
  isCounterTaskIds(value) || (isAnyOfGroup(value) && value.anyOf.length > 1);
/** A non-empty list of groups in which no task belongs to two groups. */
export const isCounterGroups = (value: unknown): value is TaskCounterGroup[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every(isCounterGroup) &&
  isCounterTaskIds(value.flatMap(groupMembers));
const groupMembers = (group: TaskCounterGroup): string[] =>
  Array.isArray(group) ? group : group.anyOf;
/** A fresh copy, so normalized or attached derivations never share arrays. */
export const copyCounterGroup = (group: TaskCounterGroup): TaskCounterGroup =>
  Array.isArray(group) ? [...group] : { anyOf: [...group.anyOf] };
/** Every task a derivation reads; a gate gets a derivation only when all of them exist. */
export const counterTaskIds = (counter: TaskCounterDerivation): string[] =>
  counter.type === 'taskGroupCompletions' ? counter.groups.flatMap(groupMembers) : counter.taskIds;
/** Units that each add one to the counter: a task, or a group once it is settled complete. */
const counterUnits = (counter: TaskCounterDerivation): TaskCounterGroup[] =>
  counter.type === 'taskGroupCompletions' ? counter.groups : counter.taskIds.map((id) => [id]);
const groupComplete = (
  group: TaskCounterGroup,
  isComplete: (taskId: string) => boolean
): boolean => (Array.isArray(group) ? group.every(isComplete) : group.anyOf.some(isComplete));
export const counterValue = (
  counter: TaskCounterDerivation,
  isComplete: (taskId: string) => boolean
): number => counterUnits(counter).filter((unit) => groupComplete(unit, isComplete)).length;
const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;
const traderId = (value: unknown): unknown => (isRecord(value) ? value.id : value);
const normalizeGroups = (raw: Record<string, unknown>): TaskCounterDerivation | undefined =>
  isCounterGroups(raw.groups)
    ? { type: 'taskGroupCompletions', groups: raw.groups.map(copyCounterGroup) }
    : undefined;
const normalizeTaskIds = (raw: Record<string, unknown>): TaskCounterDerivation | undefined =>
  isCounterTaskIds(raw.taskIds)
    ? { type: 'distinctTaskCompletions', taskIds: [...raw.taskIds] }
    : undefined;
const counterNormalizers: Record<
  string,
  (raw: Record<string, unknown>) => TaskCounterDerivation | undefined
> = { distinctTaskCompletions: normalizeTaskIds, taskGroupCompletions: normalizeGroups };
/** A malformed or unknown derivation is dropped, so the gate falls back to needing an account value. */
const normalizeCounter = (raw: unknown): TaskCounterDerivation | undefined =>
  isRecord(raw) && Object.hasOwn(counterNormalizers, String(raw.type))
    ? counterNormalizers[String(raw.type)]!(raw)
    : undefined;
const normalizePool = (raw: unknown): TaskProgressionPool | undefined => {
  if (!isRecord(raw)) return undefined;
  const valid = [
    isId(raw.traderId),
    [1, 2, 3, 4].includes(raw.loyaltyLevel as number),
    ['verified', 'unresolved'].includes(String(raw.verification)),
    ['complete', 'partial'].includes(String(raw.coverage)),
  ].every(Boolean);
  const derivation = normalizeCounter(raw.derivation);
  return valid && derivation
    ? {
        traderId: raw.traderId as string,
        loyaltyLevel: raw.loyaltyLevel as number,
        verification: raw.verification as TaskProgressionPool['verification'],
        coverage: raw.coverage as TaskProgressionPool['coverage'],
        derivation,
      }
    : undefined;
};
const variableMetadata = (raw: Record<string, unknown>) => {
  const counter = normalizeCounter(raw.counter);
  const taskPool = normalizePool(raw.taskPool);
  return { ...(counter ? { counter } : {}), ...(taskPool ? { taskPool } : {}) };
};
const normalizeVariable = (raw: Record<string, unknown>): TaskOtherRequirement => {
  const valid = [
    isId(raw.id),
    isId(raw.variableId),
    comparisons.has(String(raw.compareMethod)),
    typeof raw.value === 'number' && Number.isFinite(raw.value),
  ].every(Boolean);
  if (!valid) return { type: 'unknown' };
  const requirement: TaskOtherRequirement = {
    type: 'globalVariable',
    id: raw.id as string,
    variableId: raw.variableId as string,
    compareMethod: raw.compareMethod as RequirementComparison,
    value: raw.value as number,
  };
  return { ...requirement, ...variableMetadata(raw) };
};
/** Pool identity and derivation are metadata, not part of the in-game gate a player confirms. */
const withoutProgressionMetadata = (requirement: TaskOtherRequirement): TaskOtherRequirement => {
  if (requirement.type !== 'globalVariable') return requirement;
  const gate = { ...requirement };
  delete gate.counter;
  delete gate.taskPool;
  return gate;
};
const normalizeDialogue = (raw: Record<string, unknown>): TaskOtherRequirement => {
  if (!isId(raw.id) || !Array.isArray(raw.traders)) return { type: 'unknown' };
  const traders = raw.traders.map(traderId);
  if (!traders.length || !traders.every(isId)) return { type: 'unknown' };
  return { type: 'dialogue', id: raw.id, traders };
};
/** Fails closed while keeping the upstream discriminator for diagnostics and future support. */
const unsupported = (raw: Record<string, unknown>): TaskOtherRequirement =>
  isId(raw.type) && raw.type !== 'unknown'
    ? { type: 'unknown', upstreamType: raw.type }
    : isId(raw.upstreamType)
      ? { type: 'unknown', upstreamType: raw.upstreamType }
      : { type: 'unknown' };
const namedRef = (value: unknown): { id: string; name?: string } | undefined => {
  if (!isRecord(value) || !isId(value.id)) return undefined;
  return typeof value.name === 'string' ? { id: value.id, name: value.name } : { id: value.id };
};
const normalizeStoryObjective = (raw: Record<string, unknown>): TaskOtherRequirement => {
  const storyChapter = namedRef(raw.storyChapter);
  const objective = namedRef(raw.objective);
  if (!isId(raw.id) || !storyChapter || !objective) return { type: 'unknown' };
  return { type: 'storyObjective', id: raw.id, storyChapter, objective };
};
const NORMALIZERS: Record<string, (raw: Record<string, unknown>) => TaskOtherRequirement> = {
  globalVariable: normalizeVariable,
  // Upstream's newer form of the same gate, with a `quests` list added. The list is unverified, so
  // it is dropped: only the overlay registry may derive a counter from quest completions.
  questPool: normalizeVariable,
  dialogue: normalizeDialogue,
  storyObjective: normalizeStoryObjective,
};
const normalizeSupported = (raw: Record<string, unknown>): TaskOtherRequirement =>
  Object.hasOwn(NORMALIZERS, String(raw.type))
    ? NORMALIZERS[String(raw.type)]!(raw)
    : { type: 'unknown' };
const normalizeOtherRequirement = (raw: unknown): TaskOtherRequirement => {
  if (!isRecord(raw)) return { type: 'unknown' };
  const normalized = normalizeSupported(raw);
  return normalized.type === 'unknown' ? unsupported(raw) : normalized;
};
/** Missing optional gates are absent; malformed or unsupported gates stay explicitly unknown. */
export const normalizeOtherRequirements = (raw: unknown): TaskOtherRequirement[] => {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return [{ type: 'unknown' }];
  return Array.from(raw, normalizeOtherRequirement);
};
/**
 * Server-side gates a player confirms from in-game observation (story gates are tracked progress).
 * Confirmation is task-local and bound to the exact supported start requirements, not a counter.
 */
const isConfirmable = (requirement: TaskOtherRequirement): boolean =>
  requirement.type === 'globalVariable' || requirement.type === 'dialogue';
export const hasUnsupportedOtherRequirement = (task: Task): boolean =>
  normalizeOtherRequirements(task.otherRequirements).some(
    (requirement) => requirement.type === 'unknown'
  );
export const otherRequirementsSignature = (
  task: Task,
  completions?: Readonly<Record<string, RawTaskCompletion>>
): string | undefined => {
  const requirements = normalizeOtherRequirements(task.otherRequirements);
  if (requirements.some((requirement) => requirement.type === 'unknown')) return undefined;
  const confirmable: unknown[] = requirements.filter(isConfirmable).map(withoutProgressionMetadata);
  const acceptance = manualAcceptanceGate(task, completions);
  if (acceptance) confirmable.push(acceptance);
  return confirmable.length ? JSON.stringify(confirmable) : undefined;
};
/** Story objectives a task's overlay gates name, for Mark available to record. */
export const storyObjectiveRequirements = (task: Task) =>
  normalizeOtherRequirements(task.otherRequirements).flatMap((requirement) =>
    requirement.type === 'storyObjective' ? [requirement] : []
  );
export const globalVariableRequirementMet = (
  requirement: Extract<TaskOtherRequirement, { type: 'globalVariable' }>,
  values: Record<string, number> = {}
): boolean | undefined => {
  if (!Object.prototype.hasOwnProperty.call(values, requirement.variableId)) return undefined;
  const current = values[requirement.variableId];
  if (typeof current !== 'number' || !Number.isFinite(current)) return undefined;
  return compareRequirement(current, requirement.compareMethod, requirement.value);
};
