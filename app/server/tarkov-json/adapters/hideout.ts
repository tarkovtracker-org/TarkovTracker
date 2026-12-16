import { buildContext } from '@/server/tarkov-json/adapters/context';
import { adaptItemRef } from '@/server/tarkov-json/adapters/items';
import { adaptHideoutRef, adaptTraderRef } from '@/server/tarkov-json/adapters/refs';
import {
  compactObject,
  isRecord,
  readRecordRef,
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
import type { Craft, HideoutStation, TarkovHideoutQueryResult, TarkovItem } from '@/types/tarkov';
const HIDEOUT_SKILL_REQUIREMENT_SKILLS: Record<string, { id: string; name: string }> = {
  '5d388e97081959000a123acf-2-3': { id: 'Endurance', name: 'Endurance' },
  '5d473c1e081959000e530190-3-5': { id: 'Strength', name: 'Strength' },
  '5d484fb3654e7600681d9314-2-1': { id: 'Endurance', name: 'Endurance' },
  '5d484fc8654e760065037abf-2-3': { id: 'Attention', name: 'Attention' },
  '5d484fcd654e7668ec2ec322-2-2': { id: 'Health', name: 'Health' },
  '5d484fcd654e7668ec2ec322-3-8': { id: 'Vitality', name: 'Vitality' },
  '5d484fd1654e76006732bf2e-3-4': { id: 'Metabolism', name: 'Metabolism' },
  '5d484fdf654e7600691aadf8-2-7': { id: 'Attention', name: 'Attention' },
  '5d494a0e5b56502f18c98a02-1-2': {
    id: 'HideoutManagement',
    name: 'Hideout Management',
  },
};
function adaptHideoutRequirement(raw: unknown, context: AdapterContext) {
  if (!isRecord(raw)) return raw;
  const attributes = isRecord(raw.attributes)
    ? Object.entries(raw.attributes).map(([name, value]) => ({
        type: name,
        name,
        value: String(value),
      }))
    : raw.attributes;
  const skillValue = raw.skill;
  const skillFallback =
    typeof raw.id === 'string' ? HIDEOUT_SKILL_REQUIREMENT_SKILLS[raw.id] : undefined;
  const skillName =
    isRecord(skillValue) && typeof skillValue.name === 'string'
      ? skillValue.name
      : typeof skillValue === 'string'
        ? skillValue
        : typeof raw.name === 'string'
          ? raw.name
          : skillFallback?.name;
  const skillId =
    isRecord(skillValue) && typeof skillValue.id === 'string'
      ? skillValue.id
      : skillFallback?.id || skillName;
  return compactObject({
    ...raw,
    attributes,
    item: raw.item ? adaptItemRef(raw.item, context) : undefined,
    name: skillName,
    quantity: typeof raw.quantity === 'number' ? raw.quantity : raw.count,
    skill:
      skillName && skillId
        ? {
            id: skillId,
            name: skillName,
          }
        : undefined,
    station: raw.station ? adaptHideoutRef(raw.station, context) : undefined,
    trader: raw.trader ? adaptTraderRef(raw.trader, context) : undefined,
  });
}
function adaptCraftQuestItem(raw: JsonRecord, context: AdapterContext) {
  return adaptHideoutRequirement(
    { ...raw, count: raw.count ?? 1, consumed: raw.consumed === true },
    context
  );
}
function adaptHideoutCraft(craft: JsonRecord, context: AdapterContext) {
  return compactObject({
    ...craft,
    requiredItems: Array.isArray(craft.requiredItems)
      ? craft.requiredItems.map((item) => adaptHideoutRequirement(item, context))
      : [],
    requiredQuestItems: Array.isArray(craft.requiredQuestItems)
      ? craft.requiredQuestItems.filter(isRecord).map((item) => adaptCraftQuestItem(item, context))
      : undefined,
    rewardItems: Array.isArray(craft.rewardItems)
      ? craft.rewardItems.map((item) => adaptHideoutRequirement(item, context))
      : [],
  });
}
function adaptHideoutStation(raw: JsonRecord, context: AdapterContext): HideoutStation {
  return compactObject({
    ...raw,
    id: stringId(raw) ?? '',
    levels: Array.isArray(raw.levels)
      ? raw.levels.filter(isRecord).map((level) =>
          compactObject({
            ...level,
            itemRequirements: Array.isArray(level.itemRequirements)
              ? level.itemRequirements.map((requirement) =>
                  adaptHideoutRequirement(requirement, context)
                )
              : [],
            stationLevelRequirements: Array.isArray(level.stationLevelRequirements)
              ? level.stationLevelRequirements.map((requirement) =>
                  adaptHideoutRequirement(requirement, context)
                )
              : [],
            skillRequirements: Array.isArray(level.skillRequirements)
              ? level.skillRequirements.map((requirement) =>
                  adaptHideoutRequirement(requirement, context)
                )
              : [],
            traderRequirements: Array.isArray(level.traderRequirements)
              ? level.traderRequirements.map((requirement) =>
                  adaptHideoutRequirement(requirement, context)
                )
              : [],
            crafts: Array.isArray(level.crafts)
              ? level.crafts.filter(isRecord).map((craft) => adaptHideoutCraft(craft, context))
              : [],
          })
        )
      : [],
  }) as HideoutStation;
}
function readUpstreamCrafts(payload: unknown) {
  if (!Array.isArray(payload) || payload.length === 0) {
    throw new Error('Missing upstream hideout recipes');
  }
  const crafts = new Map<string, JsonRecord>();
  for (const raw of payload as unknown[]) {
    const id = stringId(raw);
    if (!isRecord(raw) || !id || crafts.has(id)) {
      throw new Error('Invalid or duplicate upstream hideout recipe');
    }
    if (!isRecord(raw.productItem) || !stringId(raw.productItem.item)) {
      throw new Error(`Missing product for hideout recipe ${id}`);
    }
    crafts.set(id, raw);
  }
  return crafts;
}
const craftLocation = (station: unknown, level: unknown) => `${station}:${level}`;
function attachUpstreamCrafts(
  stations: HideoutStation[],
  payload: unknown,
  context: AdapterContext
) {
  const crafts = readUpstreamCrafts(payload);
  const locations = new Map(
    stations.flatMap((station) =>
      station.levels.map(
        (level) =>
          [craftLocation(station.id, level.level), { level, incoming: [] as Craft[] }] as const
      )
    )
  );
  for (const [id, { productItem, ...craft }] of crafts) {
    const location = locations.get(craftLocation(craft.station, craft.level));
    if (!location) throw new Error(`Unknown station or level for hideout recipe ${id}`);
    const rawUnlock = readRecordRef(craft.taskUnlock);
    const taskUnlock = stringId(rawUnlock) ? rawUnlock : null;
    const adapted = adaptHideoutCraft(
      {
        ...craft,
        rewardItems: [productItem],
        taskUnlock,
        unlockState: taskUnlock ? 'task' : 'unknown',
      },
      context
    );
    location.incoming.push(adapted as Craft);
  }
  for (const { level, incoming } of locations.values()) {
    level.crafts = [...level.crafts.filter((craft) => !crafts.has(craft.id)), ...incoming];
  }
}
export function adaptHideoutResponse(
  hideoutPayload: unknown,
  options: {
    craftsPayload?: unknown;
    itemsPayload?: JsonItemsPayload;
    tradersPayload?: unknown;
  } = {}
): { data: TarkovHideoutQueryResult } {
  const context = buildContext({ ...options, hideoutPayload });
  const hideoutStations = toRecordArray(hideoutPayload).map((station) =>
    adaptHideoutStation(station, context)
  );
  if (options.craftsPayload !== undefined) {
    attachUpstreamCrafts(hideoutStations, options.craftsPayload, context);
  }
  return { data: { hideoutStations } };
}
/** Fill sparse craft refs after upstream and supplemental recipes have been joined. */
export function hydrateCraftQuestItems(
  stations: HideoutStation[],
  tasksPayload: JsonTasksPayload
): HideoutStation[] {
  const questItemsById = toLookup(tasksPayload.questItems);
  const resolve = <T extends { item: TarkovItem }>(requirement: T): T => {
    const item = requirement.item;
    if (!item?.id || !questItemsById.has(item.id)) return requirement;
    return {
      ...requirement,
      item: { ...adaptItemRef(item.id, { questItemsById }), ...item },
    };
  };
  return stations.map((station) => ({
    ...station,
    levels: station.levels.map((level) => ({
      ...level,
      crafts: level.crafts.map((craft) => ({
        ...craft,
        requiredItems: craft.requiredItems.map(resolve),
        requiredQuestItems: craft.requiredQuestItems?.map(resolve),
        rewardItems: craft.rewardItems.map(resolve),
      })),
    })),
  }));
}
