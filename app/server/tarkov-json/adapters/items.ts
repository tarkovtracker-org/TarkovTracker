import { buildItemsContext } from '@/server/tarkov-json/adapters/context';
import { catalogLink } from '@/server/tarkov-json/adapters/refs';
import {
  compactObject,
  isJsonRecord,
  readRecordRef,
  stringId,
  toRecordArray,
} from '@/server/tarkov-json/records';
import type { AdapterContext, JsonItemsPayload } from '@/server/tarkov-json/adapters/context';
import type { JsonRecord } from '@/server/tarkov-json/records';
import type {
  ObjectiveEquipment,
  PlayerLevel,
  TarkovBootstrapQueryResult,
  TarkovItem,
  TarkovItemsQueryResult,
} from '@/types/tarkov';
const MAX_DETAILED_OBJECTIVE_ITEMS = 24;
function adaptCategoryRef(value: unknown, context: AdapterContext) {
  const raw = readRecordRef(value, context.itemCategoriesById);
  if (!raw) return undefined;
  return compactObject({
    id: stringId(raw),
    name: typeof raw.name === 'string' ? raw.name : undefined,
    normalizedName: typeof raw.normalizedName === 'string' ? raw.normalizedName : undefined,
  });
}
const ITEM_STRING_FIELDS = [
  'shortName',
  'name',
  'normalizedName',
  'image512pxLink',
  'image8xLink',
  'gridImageLink',
  'baseImageLink',
  'iconLink',
  'backgroundColor',
] as const;
function adaptItemFields(raw: JsonRecord, id: string): JsonRecord {
  const fields: JsonRecord = {
    id: typeof raw.id === 'string' ? raw.id : id,
    link: catalogLink(raw.link),
    wikiLink: catalogLink(raw.wikiLink),
  };
  for (const key of ITEM_STRING_FIELDS) {
    if (typeof raw[key] === 'string') fields[key] = raw[key];
  }
  return fields;
}
export function adaptItemRef(value: unknown, context: AdapterContext): TarkovItem {
  const id = stringId(value) ?? '';
  const raw = readRecordRef(value, context.itemsById, context.questItemsById);
  if (!raw) return { id };
  const rawProperties = isJsonRecord(raw.properties) ? { ...raw.properties } : undefined;
  if (rawProperties && typeof rawProperties.defaultPreset === 'string') {
    rawProperties.defaultPreset = adaptItemRef(rawProperties.defaultPreset, context);
  }
  return compactObject({
    ...adaptItemFields(raw, id),
    properties: rawProperties,
  }) as TarkovItem;
}
const DEFAULT_PRESET_STRING_FIELDS = ['iconLink', 'image512pxLink', 'backgroundColor'] as const;
function adaptObjectiveDefaultPreset(properties: unknown, context: AdapterContext) {
  const ref = isJsonRecord(properties) ? properties.defaultPreset : undefined;
  const raw = isJsonRecord(ref) ? ref : readRecordRef(ref, context.itemsById);
  if (!raw) return undefined;
  const preset: JsonRecord = { id: stringId(raw) };
  for (const key of DEFAULT_PRESET_STRING_FIELDS) {
    if (typeof raw[key] === 'string') preset[key] = raw[key];
  }
  return compactObject(preset);
}
export function adaptObjectiveItemRef(value: unknown, context: AdapterContext): TarkovItem {
  const id = stringId(value) ?? '';
  const raw = readRecordRef(value, context.itemsById, context.questItemsById);
  if (!raw) return { id };
  const defaultPreset = adaptObjectiveDefaultPreset(raw.properties, context);
  return compactObject({
    ...adaptItemFields(raw, id),
    properties: defaultPreset ? { defaultPreset } : undefined,
  }) as TarkovItem;
}
export function adaptObjectiveEquipment(
  value: unknown,
  context: AdapterContext
): ObjectiveEquipment | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) return adaptObjectiveItemRef(value, context);
  // An empty list is known empty; malformed leaves remain explicit unknown references.
  return value.map((entry) =>
    Array.isArray(entry)
      ? entry.map((item) => adaptObjectiveItemRef(item, context))
      : adaptObjectiveItemRef(entry, context)
  );
}
export function adaptObjectiveItemRefs(
  values: unknown,
  context: AdapterContext
): TarkovItem[] | undefined {
  if (!Array.isArray(values)) return undefined;
  return values
    .map((item, index) => {
      if (index < MAX_DETAILED_OBJECTIVE_ITEMS) return adaptObjectiveItemRef(item, context);
      const id = stringId(item);
      return id ? ({ id } as TarkovItem) : undefined;
    })
    .filter((item): item is TarkovItem => Boolean(item?.id));
}
function adaptItem(raw: JsonRecord, context: AdapterContext, lite = false): TarkovItem {
  const base = adaptItemRef(raw, context);
  if (lite) return base;
  const categories = Array.isArray(raw.categories)
    ? raw.categories.map((category) => adaptCategoryRef(category, context)).filter(Boolean)
    : undefined;
  const containsItems = Array.isArray(raw.containsItems)
    ? raw.containsItems.filter(isJsonRecord).map((entry) => ({
        item: adaptItemRef(entry.item, context),
        count: typeof entry.count === 'number' ? entry.count : 1,
      }))
    : undefined;
  return compactObject({
    ...raw,
    ...base,
    link: base.link,
    wikiLink: base.wikiLink,
    categories,
    category: categories?.[0],
    containsItems,
  }) as TarkovItem;
}
export function adaptItemsResponse(
  itemsPayload: JsonItemsPayload,
  options: { lite?: boolean } = {}
): { data: TarkovItemsQueryResult } {
  const context = buildItemsContext(itemsPayload);
  return {
    data: {
      items: toRecordArray(itemsPayload.items).map((item) =>
        adaptItem(item, context, options.lite)
      ),
    },
  };
}
export function adaptBootstrapResponse(itemsPayload: JsonItemsPayload): {
  data: TarkovBootstrapQueryResult;
} {
  return {
    data: {
      playerLevels: Array.isArray(itemsPayload.playerLevels)
        ? (itemsPayload.playerLevels as PlayerLevel[])
        : [],
    },
  };
}
