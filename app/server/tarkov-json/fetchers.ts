import { adaptHideoutResponse } from '@/server/tarkov-json/adapters/hideout';
import { adaptBootstrapResponse, adaptItemsResponse } from '@/server/tarkov-json/adapters/items';
import { adaptMapSpawnsResponse } from '@/server/tarkov-json/adapters/maps';
import { adaptPrestigeResponse } from '@/server/tarkov-json/adapters/prestige';
import {
  adaptTaskObjectivesResponse,
  adaptTaskRewardsResponse,
  adaptTasksCoreResponse,
  adaptTasksImportResponse,
} from '@/server/tarkov-json/adapters/tasks';
import { buildPath, fetchEnvelope, resolveLogger } from '@/server/tarkov-json/client';
import { ENGLISH_LANGUAGE, translateEnvelope } from '@/server/tarkov-json/localize';
import { isJsonRecord } from '@/server/tarkov-json/records';
import type {
  JsonItemsPayload,
  JsonMapsPayload,
  JsonTasksPayload,
} from '@/server/tarkov-json/adapters/context';
import type { TarkovJsonEndpoint, TarkovJsonOptions } from '@/server/tarkov-json/client';
import type { JsonRecord } from '@/server/tarkov-json/records';
const PRESTIGE_SOURCE_GAME_MODE = 'regular';
type TarkovJsonPrestigeOptions = TarkovJsonOptions & {
  project?: (payload: JsonTasksPayload) => JsonTasksPayload;
};
export async function fetchTarkovJsonEndpoint<T>(
  endpoint: TarkovJsonEndpoint,
  options: TarkovJsonOptions = {}
): Promise<T> {
  const response = await fetchEnvelope<T>(buildPath(endpoint, options), options);
  return translateEnvelope(response, endpoint, options);
}
/** Fetch only one flat translation envelope. Dataset requests never call this in neutral mode. */
export async function fetchTarkovJsonStrings(
  endpoint: TarkovJsonEndpoint,
  options: TarkovJsonOptions
): Promise<Record<string, unknown>> {
  const response = await fetchEnvelope<JsonRecord>(
    buildPath(endpoint, options, options.lang ?? ENGLISH_LANGUAGE),
    options
  );
  if (!isJsonRecord(response.data)) throw new Error('Invalid upstream translation table');
  return response.data;
}
export function createTarkovJsonBootstrapFetcher(options: TarkovJsonOptions) {
  // Player levels are numeric, so only the base envelope is needed; skipping the language
  // envelopes saves two multi-megabyte upstream subrequests per cache miss.
  return async () =>
    adaptBootstrapResponse(
      (await fetchEnvelope<JsonItemsPayload>(buildPath('items', options), options)).data
    );
}
// Only exact declarations whose fields the lite adapter discards are omitted.
// Unfamiliar/overlapping paths still use the full translator, including its guards.
const OMITTED_LITE_ITEM_TRANSLATIONS = new Set([
  '$.data.items.*.description',
  '$.data.fleaMarket.*.name',
  '$.data.armorMaterial.*.name',
  '$.data.skills.*.name',
  '$.data.itemCategories.*.name',
  '$.data.handbookCategories.*.name',
]);
async function fetchItemsLitePayload(options: TarkovJsonOptions): Promise<JsonItemsPayload> {
  const response = await fetchEnvelope<JsonItemsPayload>(buildPath('items', options), options);
  // The upstream envelope may be shared by concurrent full/lite and locale requests.
  return translateEnvelope(
    {
      ...response,
      translations: response.translations?.filter(
        (path) => !OMITTED_LITE_ITEM_TRANSLATIONS.has(path)
      ),
    },
    'items',
    options
  );
}
/** Prices and restrictions are not translatable, so the market sources skip translation. */
export function createTarkovJsonMarketFetcher(options: TarkovJsonOptions) {
  return async () => {
    const [items, barters] = await Promise.all([
      fetchEnvelope<JsonItemsPayload & { fleaMarket?: unknown; settings?: unknown }>(
        buildPath('items', options),
        options
      ),
      fetchEnvelope<unknown>(buildPath('barters', options), options),
    ]);
    return {
      items: items.data.items,
      fleaMarket: items.data.fleaMarket,
      settings: items.data.settings,
      barters: barters.data,
    };
  };
}
export function createTarkovJsonItemsFetcher(
  options: TarkovJsonOptions,
  adapterOptions: { lite?: boolean } = {}
) {
  return async () =>
    adaptItemsResponse(
      await (adapterOptions.lite
        ? fetchItemsLitePayload(options)
        : fetchTarkovJsonEndpoint<JsonItemsPayload>('items', options)),
      adapterOptions
    );
}
export function createTarkovJsonTasksCoreFetcher(options: TarkovJsonOptions) {
  return async () => {
    const [tasksPayload, mapsPayload, tradersPayload] = await Promise.all([
      fetchTarkovJsonEndpoint<JsonTasksPayload>('tasks', options),
      fetchTarkovJsonEndpoint<JsonMapsPayload>('maps', options),
      fetchTarkovJsonEndpoint<unknown>('traders', options),
    ]);
    return adaptTasksCoreResponse(tasksPayload, mapsPayload, tradersPayload);
  };
}
export function createTarkovJsonMapSpawnsFetcher(options: TarkovJsonOptions) {
  return async () =>
    adaptMapSpawnsResponse(await fetchTarkovJsonEndpoint<JsonMapsPayload>('maps', options));
}
export function createTarkovJsonTaskObjectivesFetcher(options: TarkovJsonOptions) {
  return async () => {
    try {
      const [tasksPayload, hideoutPayload, tradersPayload] = await Promise.all([
        fetchTarkovJsonEndpoint<JsonTasksPayload>('tasks', options),
        fetchTarkovJsonEndpoint<unknown>('hideout', options),
        fetchTarkovJsonEndpoint<unknown>('traders', options),
      ]);
      return adaptTaskObjectivesResponse(tasksPayload, {
        hideoutPayload,
        tradersPayload,
      });
    } catch (error) {
      resolveLogger(options).error(
        'Failed to build task objectives payload from tasks, hideout, and traders',
        {
          error,
        }
      );
      throw error;
    }
  };
}
/** English import snapshots are generated off the Worker request path by precompute. */
export function createTarkovJsonTasksImportFetcher(options: TarkovJsonOptions) {
  return async () => {
    const [tasksPayload, hideoutPayload, tradersPayload] = await Promise.all([
      fetchTarkovJsonEndpoint<JsonTasksPayload>('tasks', options),
      fetchTarkovJsonEndpoint<unknown>('hideout', options),
      fetchTarkovJsonEndpoint<unknown>('traders', options),
    ]);
    return adaptTasksImportResponse(tasksPayload, { hideoutPayload, tradersPayload });
  };
}
export function createTarkovJsonTaskRewardsFetcher(options: TarkovJsonOptions) {
  return async () => {
    try {
      const [tasksPayload, tradersPayload] = await Promise.all([
        fetchTarkovJsonEndpoint<JsonTasksPayload>('tasks', options),
        fetchTarkovJsonEndpoint<unknown>('traders', options),
      ]);
      return adaptTaskRewardsResponse(tasksPayload, { tradersPayload });
    } catch (error) {
      resolveLogger(options).error('Failed to build task rewards payload from tasks and traders', {
        error,
      });
      throw error;
    }
  };
}
export function createTarkovJsonHideoutFetcher(options: TarkovJsonOptions) {
  return async () => {
    try {
      const [hideoutPayload, tradersPayload, craftsPayload] = await Promise.all([
        fetchTarkovJsonEndpoint<unknown>('hideout', options),
        fetchTarkovJsonEndpoint<unknown>('traders', options),
        fetchTarkovJsonEndpoint<unknown>('crafts', options),
      ]);
      return adaptHideoutResponse(hideoutPayload, { tradersPayload, craftsPayload });
    } catch (error) {
      resolveLogger(options).error(
        'Failed to build hideout payload from stations, traders and crafts',
        { error }
      );
      throw error;
    }
  };
}
export function createTarkovJsonPrestigeFetcher(options: TarkovJsonPrestigeOptions) {
  const sourceOptions: TarkovJsonOptions = {
    ...options,
    gameMode: options.gameMode ?? PRESTIGE_SOURCE_GAME_MODE,
  };
  return async () => {
    try {
      const [tasksPayload, hideoutPayload, tradersPayload] = await Promise.all([
        fetchTarkovJsonEndpoint<JsonTasksPayload>('tasks', sourceOptions),
        fetchTarkovJsonEndpoint<unknown>('hideout', sourceOptions),
        fetchTarkovJsonEndpoint<unknown>('traders', sourceOptions),
      ]);
      return adaptPrestigeResponse(options.project ? options.project(tasksPayload) : tasksPayload, {
        hideoutPayload,
        tradersPayload,
      });
    } catch (error) {
      resolveLogger(options).error(
        'Failed to build prestige payload from tasks, hideout, and traders',
        {
          error,
        }
      );
      throw error;
    }
  };
}
