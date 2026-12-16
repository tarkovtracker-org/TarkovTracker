import {
  adaptItemRef,
  adaptObjectiveEquipment,
  adaptObjectiveItemRef,
  adaptObjectiveItemRefs,
} from '@/server/tarkov-json/adapters/items';
import {
  adaptHideoutRef,
  adaptMapRef,
  adaptTaskRef,
  adaptTraderRef,
} from '@/server/tarkov-json/adapters/refs';
import {
  asString,
  compactObject,
  ifTruthy,
  isJsonRecord,
  mapArray,
  stringId,
} from '@/server/tarkov-json/records';
import { buildSkillImageUrl } from '@/utils/tarkovUrls';
import type { AdapterContext } from '@/server/tarkov-json/adapters/context';
import type { JsonRecord } from '@/server/tarkov-json/records';
import type { TarkovItem, TaskObjective } from '@/types/tarkov';
function adaptRequiredKeys(value: unknown, context: AdapterContext): TarkovItem[][] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .map((group) => {
      const rawGroup = Array.isArray(group) ? group : [group];
      return rawGroup.map((item) => adaptObjectiveItemRef(item, context)).filter((item) => item.id);
    })
    .filter((group) => group.length > 0);
}
function adaptZone(raw: unknown, context: AdapterContext) {
  if (!isJsonRecord(raw)) return raw;
  return compactObject({
    ...raw,
    map: adaptMapRef(raw.map, context),
  });
}
function adaptMapWithPositions(raw: unknown, context: AdapterContext) {
  if (!isJsonRecord(raw)) return raw;
  return compactObject({
    ...raw,
    map: adaptMapRef(raw.map, context),
  });
}
const adaptObjectiveMaps = (value: unknown, context: AdapterContext) =>
  Array.isArray(value) ? value.map((map) => adaptMapRef(map, context)).filter(Boolean) : undefined;
const objectiveSkillLevelValue = (raw: JsonRecord) =>
  typeof raw.level === 'number' ? raw.level : raw.skillLevel;
function adaptObjectiveSkillLevel(raw: JsonRecord) {
  const skillName = asString(raw.skill);
  const skillLevelValue = objectiveSkillLevelValue(raw);
  return skillName && typeof skillLevelValue === 'number'
    ? {
        name: skillName,
        level: skillLevelValue,
        skill: { id: skillName, name: skillName, imageLink: buildSkillImageUrl(skillName) },
      }
    : raw.skillLevel;
}
export function adaptObjective(raw: JsonRecord, context: AdapterContext): TaskObjective {
  const adaptItem = (item: unknown) => adaptObjectiveItemRef(item, context);
  return compactObject({
    ...raw,
    id: stringId(raw) ?? '',
    maps: adaptObjectiveMaps(raw.maps, context),
    zones: mapArray(raw.zones, (zone) => adaptZone(zone, context)),
    possibleLocations: mapArray(raw.possibleLocations, (location) =>
      adaptMapWithPositions(location, context)
    ),
    requiredKeys: adaptRequiredKeys(raw.requiredKeys, context),
    item: ifTruthy(raw.item, adaptItem),
    items: adaptObjectiveItemRefs(raw.items, context),
    markerItem: ifTruthy(raw.markerItem, adaptItem),
    questItem: ifTruthy(raw.questItem, (item) => adaptItemRef(item, context)),
    containsAll: mapArray(raw.containsAll, adaptItem),
    useAny: mapArray(raw.useAny, adaptItem),
    usingWeapon: adaptObjectiveEquipment(raw.usingWeapon, context),
    usingWeaponMods: adaptObjectiveEquipment(raw.usingWeaponMods, context),
    wearing: adaptObjectiveEquipment(raw.wearing, context),
    notWearing: adaptObjectiveEquipment(raw.notWearing, context),
    hideoutStation: ifTruthy(raw.hideoutStation ?? raw.station, (station) =>
      adaptHideoutRef(station, context)
    ),
    skillLevel: adaptObjectiveSkillLevel(raw),
    task: ifTruthy(raw.task, (task) => adaptTaskRef(task, context)),
    trader: ifTruthy(raw.trader, (trader) => adaptTraderRef(trader, context)),
  }) as TaskObjective;
}
