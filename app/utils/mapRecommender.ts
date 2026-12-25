import { normalizeTaskObjectives } from '@/utils/taskNormalization';
import { matchesTaskFaction } from '@/utils/traderTaskCounts';
import type { Task, TaskObjective } from '@/types/tarkov';
export type MapRecommendationMode = 'solo' | 'squad';
export type MapHighlightKey =
  'trader-unlock' | 'pinned' | 'squad-overlap' | 'lightkeeper' | 'kappa';
export interface RecommenderMap {
  id: string;
  name: string;
  normalizedName?: string;
  mergedIds: readonly string[];
}
export interface RecommenderMember {
  id: string;
  displayName?: string;
  faction?: string;
  isTaskAvailable: (taskId: string) => boolean;
  isTaskInvalid: (taskId: string) => boolean;
  isObjectiveComplete: (objectiveId: string) => boolean;
  hiddenTaskIds?: ReadonlySet<string>;
  pinnedTaskIds?: ReadonlySet<string>;
  unlockTraderTaskIds?: ReadonlySet<string>;
}
export interface MapRecommendationOptions {
  mode: MapRecommendationMode;
  limit?: number;
}
export interface MapScoreBreakdown {
  baseScore: number;
  overlapBonus: number;
  coverageBonus: number;
  synergyBonus: number;
  squadMultiplier: number;
  totalScore: number;
  taskCount: number;
  objectiveCount: number;
  pinnedCount: number;
  kappaCount: number;
  lightkeeperCount: number;
  traderUnlockCount: number;
  activeMemberCount: number;
  sharedTaskCount: number;
}
export interface RecommendedMapItem {
  mapId: string;
  mapName: string;
  normalizedName?: string;
  mode: MapRecommendationMode;
  breakdown: MapScoreBreakdown;
  highlights: MapHighlightKey[];
}
export const MAP_RECOMMENDER_WEIGHTS = Object.freeze({
  taskBase: 10,
  extraObjective: 3,
  maxExtraObjectives: 3,
  kappa: 12,
  lightkeeper: 15,
  pinned: 25,
  traderUnlock: 35,
  fullWeightTaskLimit: 5,
  overlapPerExtraMember: 15,
  coveragePerExtraMember: 20,
  squadMultiplierStep: 0.2,
});
const DEFAULT_RECOMMENDATION_LIMIT = 3;
const MAP_BOUND_OBJECTIVE_TYPES: ReadonlySet<string> = new Set([
  'mark',
  'zone',
  'extract',
  'visit',
  'findItem',
  'findQuestItem',
  'plantItem',
  'plantQuestItem',
  'shoot',
  'useItem',
  'place',
]);
interface TaskMapContribution {
  task: Task;
  objectiveCount: number;
  score: number;
  pinned: boolean;
  traderUnlock: boolean;
}
interface MemberMapEvaluation {
  memberId: string;
  score: number;
  contributions: TaskMapContribution[];
}
const getNormalizedObjectives = (task: Task): TaskObjective[] =>
  Array.isArray(task.objectives)
    ? task.objectives
    : normalizeTaskObjectives<TaskObjective>(task.objectives);
const isMapBoundObjectiveType = (type: string | null | undefined): boolean =>
  typeof type === 'string' && MAP_BOUND_OBJECTIVE_TYPES.has(type);
const isObjectiveOnMapSet = (
  objective: TaskObjective | null | undefined,
  mapIdSet: ReadonlySet<string>
): boolean => {
  if (!objective || !isMapBoundObjectiveType(objective.type)) return false;
  return Array.isArray(objective.maps) && objective.maps.some((map) => mapIdSet.has(map.id));
};
const countIncompleteMapObjectives = (
  task: Task,
  mapIdSet: ReadonlySet<string>,
  isObjectiveComplete: (objectiveId: string) => boolean
): number =>
  getNormalizedObjectives(task).filter(
    (objective) => isObjectiveOnMapSet(objective, mapIdSet) && !isObjectiveComplete(objective.id)
  ).length;
const matchesMemberFaction = (
  taskFaction: string | undefined,
  memberFaction: string | undefined
): boolean => !taskFaction || matchesTaskFaction(taskFaction, memberFaction);
const isMemberTaskEligible = (task: Task, member: RecommenderMember): boolean => {
  if (!matchesMemberFaction(task.factionName, member.faction)) return false;
  if (member.hiddenTaskIds?.has(task.id)) return false;
  return member.isTaskAvailable(task.id) && !member.isTaskInvalid(task.id);
};
const objectiveDensityScore = (objectiveCount: number): number => {
  const extraCount = Math.min(
    Math.max(0, objectiveCount - 1),
    MAP_RECOMMENDER_WEIGHTS.maxExtraObjectives
  );
  return MAP_RECOMMENDER_WEIGHTS.taskBase + extraCount * MAP_RECOMMENDER_WEIGHTS.extraObjective;
};
const goalBonusScore = (task: Task): number =>
  (task.lightkeeperRequired ? MAP_RECOMMENDER_WEIGHTS.lightkeeper : 0) +
  (task.kappaRequired ? MAP_RECOMMENDER_WEIGHTS.kappa : 0);
const priorityBonusScore = (pinned: boolean, traderUnlock: boolean): number =>
  (pinned ? MAP_RECOMMENDER_WEIGHTS.pinned : 0) +
  (traderUnlock ? MAP_RECOMMENDER_WEIGHTS.traderUnlock : 0);
const hasTaskId = (taskIds: ReadonlySet<string> | undefined, taskId: string): boolean =>
  taskIds ? taskIds.has(taskId) : false;
const buildTaskContribution = (
  task: Task,
  mapIdSet: ReadonlySet<string>,
  member: RecommenderMember
): TaskMapContribution | null => {
  if (!isMemberTaskEligible(task, member)) return null;
  const objectiveCount = countIncompleteMapObjectives(task, mapIdSet, member.isObjectiveComplete);
  if (objectiveCount === 0) return null;
  const pinned = hasTaskId(member.pinnedTaskIds, task.id);
  const traderUnlock = hasTaskId(member.unlockTraderTaskIds, task.id);
  const score =
    objectiveDensityScore(objectiveCount) +
    goalBonusScore(task) +
    priorityBonusScore(pinned, traderUnlock);
  return { task, objectiveCount, score, pinned, traderUnlock };
};
const applyRaidCapacityDecay = (scores: readonly number[]): number =>
  [...scores]
    .sort((left, right) => right - left)
    .reduce(
      (total, score, index) =>
        total +
        (index < MAP_RECOMMENDER_WEIGHTS.fullWeightTaskLimit ? score : Math.floor(score / 2)),
      0
    );
const evaluateMemberForMap = (
  tasks: readonly Task[],
  mapIdSet: ReadonlySet<string>,
  member: RecommenderMember
): MemberMapEvaluation | null => {
  const contributions = tasks
    .map((task) => buildTaskContribution(task, mapIdSet, member))
    .filter((entry): entry is TaskMapContribution => entry !== null);
  if (contributions.length === 0) return null;
  const score = applyRaidCapacityDecay(contributions.map((entry) => entry.score));
  return { memberId: member.id, score, contributions };
};
const buildCanonicalMapIdSet = (map: RecommenderMap): ReadonlySet<string> =>
  new Set(map.mergedIds.length > 0 ? [map.id, ...map.mergedIds] : [map.id]);
const collectTaskMemberCounts = (
  evaluations: readonly MemberMapEvaluation[]
): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const evaluation of evaluations) {
    for (const entry of evaluation.contributions) {
      counts.set(entry.task.id, (counts.get(entry.task.id) ?? 0) + 1);
    }
  }
  return counts;
};
const computeOverlapMetrics = (
  taskMemberCounts: ReadonlyMap<string, number>
): { sharedTaskCount: number; overlapBonus: number } => {
  let sharedTaskCount = 0;
  let overlapBonus = 0;
  for (const memberCount of taskMemberCounts.values()) {
    if (memberCount < 2) continue;
    sharedTaskCount += 1;
    overlapBonus += (memberCount - 1) * MAP_RECOMMENDER_WEIGHTS.overlapPerExtraMember;
  }
  return { sharedTaskCount, overlapBonus };
};
const flattenContributions = (evaluations: readonly MemberMapEvaluation[]): TaskMapContribution[] =>
  evaluations.flatMap((evaluation) => evaluation.contributions);
const countFlaggedIds = (
  contributions: readonly TaskMapContribution[],
  predicate: (entry: TaskMapContribution) => boolean
): number => new Set(contributions.filter(predicate).map((entry) => entry.task.id)).size;
const collectUniqueFlagCounts = (evaluations: readonly MemberMapEvaluation[]) => {
  const contributions = flattenContributions(evaluations);
  const distinctTasks = [
    ...new Map(contributions.map((entry) => [entry.task.id, entry.task])).values(),
  ];
  return {
    taskCount: distinctTasks.length,
    objectiveCount: contributions.reduce((sum, entry) => sum + entry.objectiveCount, 0),
    pinnedCount: countFlaggedIds(contributions, (entry) => entry.pinned),
    traderUnlockCount: countFlaggedIds(contributions, (entry) => entry.traderUnlock),
    kappaCount: distinctTasks.filter((task) => task.kappaRequired === true).length,
    lightkeeperCount: distinctTasks.filter((task) => task.lightkeeperRequired === true).length,
  };
};
const computeSquadTotals = (
  baseScore: number,
  activeMemberCount: number,
  overlapBonus: number,
  mode: MapRecommendationMode
) => {
  if (mode !== 'squad' || activeMemberCount < 2) {
    return {
      overlapBonus: 0,
      coverageBonus: 0,
      synergyBonus: 0,
      squadMultiplier: 1,
      totalScore: baseScore,
    };
  }
  const extraMembers = activeMemberCount - 1;
  const coverageBonus = extraMembers * MAP_RECOMMENDER_WEIGHTS.coveragePerExtraMember;
  const synergyBonus = overlapBonus + coverageBonus;
  const squadMultiplier = Number(
    (1 + extraMembers * MAP_RECOMMENDER_WEIGHTS.squadMultiplierStep).toFixed(2)
  );
  const totalScore = Math.round((baseScore + synergyBonus) * squadMultiplier);
  return { overlapBonus, coverageBonus, synergyBonus, squadMultiplier, totalScore };
};
const buildHighlights = (
  breakdown: MapScoreBreakdown,
  mode: MapRecommendationMode
): MapHighlightKey[] => {
  const candidates: Array<[MapHighlightKey, boolean]> = [
    ['trader-unlock', breakdown.traderUnlockCount > 0],
    ['pinned', breakdown.pinnedCount > 0],
    ['squad-overlap', mode === 'squad' && breakdown.sharedTaskCount > 0],
    ['lightkeeper', breakdown.lightkeeperCount > 0],
    ['kappa', breakdown.kappaCount > 0],
  ];
  return candidates.filter(([, active]) => active).map(([key]) => key);
};
const buildMapRecommendation = (
  map: RecommenderMap,
  tasks: readonly Task[],
  members: readonly RecommenderMember[],
  mode: MapRecommendationMode
): RecommendedMapItem | null => {
  const mapIdSet = buildCanonicalMapIdSet(map);
  const evaluations = members
    .map((member) => evaluateMemberForMap(tasks, mapIdSet, member))
    .filter((entry): entry is MemberMapEvaluation => entry !== null);
  if (evaluations.length === 0) return null;
  const baseScore = evaluations.reduce((sum, entry) => sum + entry.score, 0);
  const activeMemberCount = evaluations.length;
  const taskMemberCounts = collectTaskMemberCounts(evaluations);
  const overlap = computeOverlapMetrics(taskMemberCounts);
  const flags = collectUniqueFlagCounts(evaluations);
  const totals = computeSquadTotals(baseScore, activeMemberCount, overlap.overlapBonus, mode);
  const breakdown: MapScoreBreakdown = {
    baseScore,
    ...totals,
    ...flags,
    activeMemberCount,
    sharedTaskCount: mode === 'squad' ? overlap.sharedTaskCount : 0,
  };
  return {
    mapId: map.id,
    mapName: map.name,
    normalizedName: map.normalizedName,
    mode,
    breakdown,
    highlights: buildHighlights(breakdown, mode),
  };
};
const compareMapIdentity = (left: RecommendedMapItem, right: RecommendedMapItem): number =>
  left.mapName.localeCompare(right.mapName, 'en') || left.mapId.localeCompare(right.mapId, 'en');
const compareRecommendedMaps = (left: RecommendedMapItem, right: RecommendedMapItem): number => {
  const diffs = [
    right.breakdown.totalScore - left.breakdown.totalScore,
    right.breakdown.sharedTaskCount - left.breakdown.sharedTaskCount,
    right.breakdown.activeMemberCount - left.breakdown.activeMemberCount,
    right.breakdown.pinnedCount - left.breakdown.pinnedCount,
    right.breakdown.taskCount - left.breakdown.taskCount,
    right.breakdown.objectiveCount - left.breakdown.objectiveCount,
  ];
  return diffs.find((diff) => diff !== 0) ?? compareMapIdentity(left, right);
};
const resolveActiveMembers = (
  members: readonly RecommenderMember[],
  mode: MapRecommendationMode
): readonly RecommenderMember[] => (mode === 'solo' ? members.slice(0, 1) : members);
const hasRecommendationInputs = (
  maps: readonly RecommenderMap[],
  tasks: readonly Task[],
  members: readonly RecommenderMember[],
  limit: number
): boolean => [maps.length, tasks.length, members.length, limit].every((value) => value > 0);
/**
 * Rank maps by solo or squad progression value using deterministic weights and tie-breakers.
 */
export function recommendBestMaps(
  maps: readonly RecommenderMap[],
  tasks: readonly Task[],
  members: readonly RecommenderMember[],
  options: MapRecommendationOptions
): RecommendedMapItem[] {
  const limit = options.limit ?? DEFAULT_RECOMMENDATION_LIMIT;
  const activeMembers = resolveActiveMembers(members, options.mode);
  if (!hasRecommendationInputs(maps, tasks, activeMembers, limit)) return [];
  return maps
    .map((map) => buildMapRecommendation(map, tasks, activeMembers, options.mode))
    .filter((entry): entry is RecommendedMapItem => entry !== null)
    .sort(compareRecommendedMaps)
    .slice(0, limit);
}
