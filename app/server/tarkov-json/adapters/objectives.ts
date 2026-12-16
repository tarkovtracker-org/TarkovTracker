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
import { compactObject, isRecord, stringId } from '@/server/tarkov-json/records';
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
  if (!isRecord(raw)) return raw;
  return compactObject({
    ...raw,
    map: adaptMapRef(raw.map, context),
  });
}
function adaptMapWithPositions(raw: unknown, context: AdapterContext) {
  if (!isRecord(raw)) return raw;
  return compactObject({
    ...raw,
    map: adaptMapRef(raw.map, context),
  });
}
export function adaptObjective(raw: JsonRecord, context: AdapterContext): TaskObjective {
  const skillName = typeof raw.skill === 'string' ? raw.skill : undefined;
  const skillLevelValue = typeof raw.level === 'number' ? raw.level : raw.skillLevel;
  const stationValue = raw.hideoutStation ?? raw.station;
  return compactObject({
    ...raw,
    id: stringId(raw) ?? '',
    maps: Array.isArray(raw.maps)
      ? raw.maps.map((map) => adaptMapRef(map, context)).filter(Boolean)
      : undefined,
    zones: Array.isArray(raw.zones) ? raw.zones.map((zone) => adaptZone(zone, context)) : undefined,
    possibleLocations: Array.isArray(raw.possibleLocations)
      ? raw.possibleLocations.map((location) => adaptMapWithPositions(location, context))
      : undefined,
    requiredKeys: adaptRequiredKeys(raw.requiredKeys, context),
    item: raw.item ? adaptObjectiveItemRef(raw.item, context) : undefined,
    items: adaptObjectiveItemRefs(raw.items, context),
    markerItem: raw.markerItem ? adaptObjectiveItemRef(raw.markerItem, context) : undefined,
    questItem: raw.questItem ? adaptItemRef(raw.questItem, context) : undefined,
    containsAll: Array.isArray(raw.containsAll)
      ? raw.containsAll.map((item) => adaptObjectiveItemRef(item, context))
      : undefined,
    useAny: Array.isArray(raw.useAny)
      ? raw.useAny.map((item) => adaptObjectiveItemRef(item, context))
      : undefined,
    usingWeapon: adaptObjectiveEquipment(raw.usingWeapon, context),
    usingWeaponMods: adaptObjectiveEquipment(raw.usingWeaponMods, context),
    wearing: adaptObjectiveEquipment(raw.wearing, context),
    notWearing: adaptObjectiveEquipment(raw.notWearing, context),
    hideoutStation: stationValue ? adaptHideoutRef(stationValue, context) : undefined,
    skillLevel:
      skillName && typeof skillLevelValue === 'number'
        ? {
            name: skillName,
            level: skillLevelValue,
            skill: { id: skillName, name: skillName, imageLink: buildSkillImageUrl(skillName) },
          }
        : raw.skillLevel,
    task: raw.task ? adaptTaskRef(raw.task, context) : undefined,
    trader: raw.trader ? adaptTraderRef(raw.trader, context) : undefined,
  }) as TaskObjective;
}
