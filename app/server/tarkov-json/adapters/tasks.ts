import { buildContext } from '@/server/tarkov-json/adapters/context';
import { adaptItemRef } from '@/server/tarkov-json/adapters/items';
import { adaptMap } from '@/server/tarkov-json/adapters/maps';
import { adaptObjective } from '@/server/tarkov-json/adapters/objectives';
import {
  adaptMapRef,
  adaptTaskRef,
  adaptTraderRef,
  catalogLink,
} from '@/server/tarkov-json/adapters/refs';
import {
  adaptTrader,
  adaptTraderRequirement,
  adaptTraderRequirements,
} from '@/server/tarkov-json/adapters/traders';
import {
  compactObject,
  isRecord,
  onlyIfPopulated,
  stringId,
  toLookup,
  toRecordArray,
} from '@/server/tarkov-json/records';
import { buildSkillImageUrl } from '@/utils/tarkovUrls';
import { assertTaskImportSource } from '@/utils/taskImportCatalog';
import { normalizeOtherRequirements } from '@/utils/taskOtherRequirements';
import {
  normalizeTraderRequirements,
  resolveRequiredPrestige,
  taskRequirementDiagnostics,
} from '@/utils/taskRequirements';
import type {
  AdapterContext,
  JsonItemsPayload,
  JsonMapsPayload,
  JsonTasksPayload,
} from '@/server/tarkov-json/adapters/context';
import type { JsonRecord } from '@/server/tarkov-json/records';
import type {
  FinishRewards,
  Task,
  TarkovTaskObjectivesQueryResult,
  TarkovTaskRewardsQueryResult,
  TarkovTasksCoreQueryResult,
} from '@/types/tarkov';
function adaptTaskRequirement(raw: unknown, context: AdapterContext) {
  if (!isRecord(raw)) return raw;
  return compactObject({
    ...raw,
    task: adaptTaskRef(raw.task, context),
  });
}
/** Upstream reports "no delay" as 0 or omits the field; only a real delay is carried. */
const positiveSeconds = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
function adaptTaskCore(raw: JsonRecord, context: AdapterContext): Task {
  return compactObject({
    id: stringId(raw) ?? '',
    name: typeof raw.name === 'string' ? raw.name : undefined,
    trader: adaptTraderRef(raw.trader, context),
    map: adaptMapRef(raw.map, context),
    kappaRequired: typeof raw.kappaRequired === 'boolean' ? raw.kappaRequired : undefined,
    lightkeeperRequired:
      typeof raw.lightkeeperRequired === 'boolean' ? raw.lightkeeperRequired : undefined,
    experience: typeof raw.experience === 'number' ? raw.experience : undefined,
    wikiLink: catalogLink(raw.wikiLink),
    minPlayerLevel: typeof raw.minPlayerLevel === 'number' ? raw.minPlayerLevel : undefined,
    availableDelaySecondsMin: positiveSeconds(raw.availableDelaySecondsMin),
    availableDelaySecondsMax: positiveSeconds(raw.availableDelaySecondsMax),
    requiredPrestige: resolveRequiredPrestige(raw.requiredPrestige),
    taskRequirements: Array.isArray(raw.taskRequirements)
      ? raw.taskRequirements.map((requirement) => adaptTaskRequirement(requirement, context))
      : undefined,
    // Dropping a declared gate above must stay observable, or a malformed gate reads as no gate.
    otherRequirements: onlyIfPopulated(normalizeOtherRequirements(raw.otherRequirements)),
    requirementDiagnostics: onlyIfPopulated(taskRequirementDiagnostics(raw)),
    objectives: [],
    failConditions: [],
    ...adaptTraderRequirements(raw.traderRequirements, context),
    normalizedTraderRequirements: normalizeTraderRequirements(
      Array.isArray(raw.traderRequirements)
        ? raw.traderRequirements.map((requirement) => adaptTraderRequirement(requirement, context))
        : raw.traderRequirements
    ),
    factionName: typeof raw.factionName === 'string' ? raw.factionName : undefined,
  }) as Task;
}
export function adaptReward(raw: unknown, context: AdapterContext): FinishRewards | undefined {
  if (!isRecord(raw)) return undefined;
  return compactObject({
    ...raw,
    traderStanding: Array.isArray(raw.traderStanding)
      ? raw.traderStanding.filter(isRecord).map((entry) => ({
          ...entry,
          trader: adaptTraderRef(entry.trader, context),
        }))
      : undefined,
    items: Array.isArray(raw.items)
      ? raw.items.filter(isRecord).map((entry) => ({
          ...entry,
          item: adaptItemRef(entry.item, context),
        }))
      : undefined,
    offerUnlock: Array.isArray(raw.offerUnlock)
      ? raw.offerUnlock.filter(isRecord).map((entry) => ({
          ...entry,
          trader: adaptTraderRef(entry.trader, context),
          item: adaptItemRef(entry.item, context),
        }))
      : undefined,
    skillLevelReward: Array.isArray(raw.skillLevelReward)
      ? raw.skillLevelReward.filter(isRecord).map((entry) => {
          const skillName = typeof entry.skill === 'string' ? entry.skill : entry.name;
          return compactObject({
            ...entry,
            name: typeof entry.name === 'string' ? entry.name : skillName,
            skill:
              typeof skillName === 'string'
                ? {
                    id: skillName,
                    name: skillName,
                    imageLink: buildSkillImageUrl(skillName),
                  }
                : undefined,
          });
        })
      : undefined,
  }) as FinishRewards;
}
function adaptTaskObjectives(
  raw: JsonRecord,
  context: AdapterContext
): Pick<Task, 'failConditions' | 'id' | 'objectives'> {
  return {
    id: stringId(raw) ?? '',
    objectives: Array.isArray(raw.objectives)
      ? raw.objectives.filter(isRecord).map((objective) => adaptObjective(objective, context))
      : [],
    failConditions: Array.isArray(raw.failConditions)
      ? raw.failConditions.filter(isRecord).map((objective) => adaptObjective(objective, context))
      : [],
  };
}
function adaptTaskRewards(
  raw: JsonRecord,
  context: AdapterContext
): Pick<Task, 'failureOutcome' | 'finishRewards' | 'id' | 'startRewards'> {
  return compactObject({
    id: stringId(raw) ?? '',
    startRewards: adaptReward(raw.startRewards, context),
    finishRewards: adaptReward(raw.finishRewards, context),
    failureOutcome: adaptReward(raw.failureOutcome, context),
  }) as Pick<Task, 'failureOutcome' | 'finishRewards' | 'id' | 'startRewards'>;
}
export function adaptTasksCoreResponse(
  tasksPayload: JsonTasksPayload,
  mapsPayload: JsonMapsPayload,
  tradersPayload: unknown
): { data: TarkovTasksCoreQueryResult } {
  const context = buildContext({ mapsPayload, tasksPayload, tradersPayload });
  return {
    data: {
      tasks: toRecordArray(tasksPayload.tasks).map((task) => adaptTaskCore(task, context)),
      maps: toRecordArray(mapsPayload.maps).map((map) => adaptMap(map, mapsPayload.mobs)),
      traders: toRecordArray(tradersPayload).map(adaptTrader),
    },
  };
}
export function adaptTaskObjectivesResponse(
  tasksPayload: JsonTasksPayload,
  options: {
    hideoutPayload?: unknown;
    itemsPayload?: JsonItemsPayload;
    mapsPayload?: JsonMapsPayload;
    tradersPayload?: unknown;
  } = {}
): { data: TarkovTaskObjectivesQueryResult } {
  const context = buildContext({ ...options, tasksPayload });
  context.tasksById = toLookup(tasksPayload.tasks);
  return {
    data: {
      tasks: toRecordArray(tasksPayload.tasks).map((task) => adaptTaskObjectives(task, context)),
    },
  };
}
/** Combines all import fields from the same raw task set before one overlay application. */
export function adaptTasksImportResponse(
  tasksPayload: JsonTasksPayload,
  options: { hideoutPayload?: unknown; tradersPayload?: unknown } = {}
): { data: { tasks: Task[] } } {
  assertTaskImportSource(tasksPayload);
  const context = buildContext({ ...options, tasksPayload });
  context.tasksById = toLookup(tasksPayload.tasks);
  return {
    data: {
      tasks: toRecordArray(tasksPayload.tasks).map((task) => ({
        ...adaptTaskCore(task, context),
        ...adaptTaskObjectives(task, context),
      })),
    },
  };
}
export function adaptTaskRewardsResponse(
  tasksPayload: JsonTasksPayload,
  options: {
    itemsPayload?: JsonItemsPayload;
    tradersPayload?: unknown;
  } = {}
): { data: TarkovTaskRewardsQueryResult } {
  const context = buildContext({ ...options, tasksPayload });
  context.tasksById = toLookup(tasksPayload.tasks);
  return {
    data: {
      tasks: toRecordArray(tasksPayload.tasks).map((task) => adaptTaskRewards(task, context)),
    },
  };
}
