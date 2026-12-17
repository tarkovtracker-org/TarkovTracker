import {
  computeInvalidProgress,
  type InvalidationResult,
} from '@tarkovtracker/progress-contracts/progressInvalidation';
import { SPECIAL_STATIONS, TASK_STATE, type TaskState } from '@/utils/constants';
import {
  isTaskActive,
  isTaskComplete,
  isTaskFailed,
  type RawTaskCompletion,
} from '@/utils/taskStatus';
import type { UserProgressData } from '@/stores/progressState';
import type {
  GameEdition,
  HideoutLevel,
  HideoutStation,
  Task,
  TaskObjective,
} from '@/types/tarkov';
/** Entity id (task, hideout module, or part) to team id to flag. */
export type CompletionsMap = Record<string, Record<string, boolean>>;
export type FactionMap = Record<string, string>;
export type ObjectiveCompletionsMap = Record<string, Record<string, boolean>>;
export type InvalidTasksMap = Record<string, Record<string, boolean>>;
/** One visible team member's progress in the game mode that member is playing. */
export type TeamProgress = { teamId: string; data: UserProgressData };
/** Team progress plus the game edition whose defaults pre-build stash and Cultist Circle tiers. */
export type TeamHideoutProgress = TeamProgress & { edition: GameEdition | undefined };
type ObjectiveProgressMap = UserProgressData['taskObjectives'];
type EditionLevelField = 'defaultStashLevel' | 'defaultCultistCircleLevel';
const EDITION_LEVEL_FIELDS = new Map<string | undefined, EditionLevelField>([
  [SPECIAL_STATIONS.STASH, 'defaultStashLevel'],
  [SPECIAL_STATIONS.CULTIST_CIRCLE, 'defaultCultistCircleLevel'],
]);
const RECORDED_TASK_STATES: ReadonlyArray<
  readonly [(completion: RawTaskCompletion) => boolean, TaskState]
> = [
  [isTaskComplete, TASK_STATE.COMPLETE],
  [isTaskFailed, TASK_STATE.FAILED],
  [isTaskActive, TASK_STATE.ACTIVE],
];
const flagsByTeam = <Member extends { teamId: string }>(
  members: readonly Member[],
  flag: (member: Member) => boolean
): Record<string, boolean> =>
  Object.fromEntries(members.map((member) => [member.teamId, flag(member)]));
export const buildFactionMap = (team: TeamProgress[]): FactionMap =>
  Object.fromEntries(team.map(({ teamId, data }) => [teamId, data.pmcFaction ?? 'USEC']));
export const buildObjectiveCompletions = (
  objectives: TaskObjective[],
  team: TeamProgress[]
): ObjectiveCompletionsMap =>
  Object.fromEntries(
    objectives.map((objective) => [
      objective.id,
      flagsByTeam(team, ({ data }) => data.taskObjectives?.[objective.id]?.complete ?? false),
    ])
  );
export const buildInvalidProgressByTeam = (
  tasks: Task[],
  team: TeamProgress[]
): Record<string, InvalidationResult> =>
  Object.fromEntries(
    team.map(({ teamId, data }) => [
      teamId,
      computeInvalidProgress({
        tasks,
        taskCompletions: data.taskCompletions ?? {},
        pmcFaction: data.pmcFaction ?? 'USEC',
      }),
    ])
  );
export const buildInvalidTasks = (
  tasks: Task[],
  teamIds: string[],
  invalidByTeam: Record<string, InvalidationResult>
): InvalidTasksMap =>
  Object.fromEntries(
    tasks.map((task) => [
      task.id,
      Object.fromEntries(
        teamIds.map((teamId) => [teamId, invalidByTeam[teamId]?.invalidTasks?.[task.id] ?? false])
      ),
    ])
  );
const isListedStation = (station: HideoutStation | null | undefined): station is HideoutStation =>
  Boolean(station?.id && station.levels);
const isListedLevel = (level: HideoutLevel | null | undefined): level is HideoutLevel =>
  Boolean(level?.id);
/** Stash and Cultist Circle tiers up to the edition's default level count as built. */
const isGrantedByEdition = (
  level: HideoutLevel,
  edition: GameEdition | undefined,
  field: EditionLevelField | undefined
): boolean => field !== undefined && level.level <= (edition?.[field] ?? 0);
const isModuleBuilt = (
  level: HideoutLevel,
  member: TeamHideoutProgress,
  field: EditionLevelField | undefined
): boolean =>
  Boolean(member.data.hideoutModules?.[level.id]?.complete) ||
  isGrantedByEdition(level, member.edition, field);
export const buildModuleCompletions = (
  stations: HideoutStation[],
  team: TeamHideoutProgress[]
): CompletionsMap => {
  const completions: CompletionsMap = {};
  for (const station of stations.filter(isListedStation)) {
    const field = EDITION_LEVEL_FIELDS.get(station.normalizedName);
    for (const level of station.levels.filter(isListedLevel)) {
      completions[level.id] = flagsByTeam(team, (member) => isModuleBuilt(level, member, field));
    }
  }
  return completions;
};
/** Part ids required by any hideout tier, deduplicated in first-seen order. */
export const collectHideoutPartIds = (stations: HideoutStation[]): Set<string> =>
  new Set(
    stations
      .flatMap((station) => station.levels ?? [])
      .flatMap((level) => level.itemRequirements ?? [])
      .map((requirement) => requirement.id)
      .filter(Boolean)
  );
export const buildPartCompletions = (
  partIds: Iterable<string>,
  team: TeamProgress[]
): CompletionsMap =>
  Object.fromEntries(
    Array.from(partIds, (partId) => [
      partId,
      flagsByTeam(team, ({ data }) => data.hideoutParts?.[partId]?.complete ?? false),
    ])
  );
/** A recorded completion, failure, or start wins; otherwise availability decides. */
export const resolveTaskState = (
  completion: RawTaskCompletion,
  isUnlocked: () => boolean
): TaskState => {
  const recorded = RECORDED_TASK_STATES.find(([matches]) => matches(completion));
  if (recorded) return recorded[1];
  return isUnlocked() ? TASK_STATE.AVAILABLE : TASK_STATE.LOCKED;
};
export const buildTasksState = (
  tasks: Task[],
  completions: UserProgressData['taskCompletions'],
  isUnlocked: (taskId: string) => boolean
): Record<string, TaskState> =>
  Object.fromEntries(
    tasks.map((task) => [
      task.id,
      resolveTaskState(completions[task.id], () => isUnlocked(task.id)),
    ])
  );
const copyToDuplicateIds = (
  objectives: ObjectiveProgressMap,
  [originalId, duplicateIds]: [string, string[]]
): ObjectiveProgressMap => {
  const existing = objectives[originalId];
  if (!existing) return objectives;
  const copies = Object.fromEntries(
    duplicateIds.filter((id) => !objectives[id]).map((id) => [id, { ...existing }])
  );
  const { [originalId]: _removed, ...rest } = { ...objectives, ...copies };
  return rest;
};
/**
 * Moves progress saved under an original objective id to its duplicate ids, keeping progress
 * already saved under a duplicate id. Returns undefined when nothing moved.
 */
export const migrateDuplicateObjectiveIds = (
  objectives: ObjectiveProgressMap | undefined,
  duplicateObjectiveIds: ReadonlyMap<string, string[]>
): ObjectiveProgressMap | undefined => {
  if (!objectives) return undefined;
  const migrated = [...duplicateObjectiveIds].reduce(copyToDuplicateIds, objectives);
  return migrated === objectives ? undefined : migrated;
};
