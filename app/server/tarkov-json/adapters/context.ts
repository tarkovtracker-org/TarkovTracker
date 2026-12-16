import { toLookup } from '@/server/tarkov-json/records';
import type { JsonRecord } from '@/server/tarkov-json/records';
export type JsonItemsPayload = {
  items?: unknown;
  itemCategories?: unknown;
  playerLevels?: unknown;
  skills?: unknown;
};
export type JsonTasksPayload = {
  achievements?: unknown;
  questItems?: unknown;
  tasks?: unknown;
  prestige?: unknown;
};
export type JsonMapsPayload = {
  maps?: unknown;
  mobs?: unknown;
};
export type AdapterContext = {
  itemsById?: Map<string, JsonRecord>;
  itemCategoriesById?: Map<string, JsonRecord>;
  questItemsById?: Map<string, JsonRecord>;
  tasksById?: Map<string, JsonRecord>;
  mapsById?: Map<string, JsonRecord>;
  tradersById?: Map<string, JsonRecord>;
  hideoutById?: Map<string, JsonRecord>;
};
export function buildItemsContext(itemsPayload: JsonItemsPayload): AdapterContext {
  const itemsById = toLookup(itemsPayload.items);
  return {
    itemsById,
    itemCategoriesById: toLookup(itemsPayload.itemCategories),
  };
}
export function buildContext(options: {
  hideoutPayload?: unknown;
  itemsPayload?: JsonItemsPayload;
  mapsPayload?: JsonMapsPayload;
  tasksPayload?: JsonTasksPayload;
  tradersPayload?: unknown;
}): AdapterContext {
  return {
    ...buildItemsContext(options.itemsPayload ?? {}),
    hideoutById: toLookup(options.hideoutPayload),
    mapsById: toLookup(options.mapsPayload?.maps),
    questItemsById: toLookup(options.tasksPayload?.questItems),
    tasksById: toLookup(options.tasksPayload?.tasks),
    tradersById: toLookup(options.tradersPayload),
  };
}
