import { buildContext } from '@/server/tarkov-json/adapters/context';
import { adaptObjective } from '@/server/tarkov-json/adapters/objectives';
import { adaptReward } from '@/server/tarkov-json/adapters/tasks';
import {
  compactObject,
  isJsonRecord,
  stringId,
  toLookup,
  toRecordArray,
} from '@/server/tarkov-json/records';
import type {
  AdapterContext,
  JsonItemsPayload,
  JsonTasksPayload,
} from '@/server/tarkov-json/adapters/context';
import type { JsonRecord } from '@/server/tarkov-json/records';
import type { PrestigeLevel, TarkovPrestigeQueryResult } from '@/types/tarkov';
function adaptPrestigeLevel(raw: JsonRecord, context: AdapterContext): PrestigeLevel {
  return compactObject({
    ...raw,
    id: stringId(raw) ?? '',
    level: typeof raw.level === 'number' ? raw.level : raw.prestigeLevel,
    prestigeLevel: typeof raw.prestigeLevel === 'number' ? raw.prestigeLevel : raw.level,
    conditions: Array.isArray(raw.conditions)
      ? raw.conditions.filter(isJsonRecord).map((condition) => adaptObjective(condition, context))
      : [],
    rewards: adaptReward(raw.rewards, context) ?? raw.rewards,
  }) as PrestigeLevel;
}
export function adaptPrestigeResponse(
  tasksPayload: JsonTasksPayload,
  options: {
    hideoutPayload?: unknown;
    itemsPayload?: JsonItemsPayload;
    tradersPayload?: unknown;
  } = {}
): { data: TarkovPrestigeQueryResult } {
  const context = buildContext({ ...options, tasksPayload });
  context.tasksById = toLookup(tasksPayload.tasks);
  return {
    data: {
      prestige: toRecordArray(tasksPayload.prestige).map((prestige) =>
        adaptPrestigeLevel(prestige, context)
      ),
    },
  };
}
