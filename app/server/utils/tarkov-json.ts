// Public json.tarkov.dev API. The implementation lives in app/server/tarkov-json/, outside
// Nitro's `server/utils/**` auto-import scan, so only the names re-exported here become
// server auto-imports.
export {
  adaptHideoutResponse,
  hydrateCraftQuestItems,
} from '@/server/tarkov-json/adapters/hideout';
export { adaptBootstrapResponse, adaptItemsResponse } from '@/server/tarkov-json/adapters/items';
export { adaptMapSpawnsResponse } from '@/server/tarkov-json/adapters/maps';
export { adaptPrestigeResponse } from '@/server/tarkov-json/adapters/prestige';
export {
  adaptTaskObjectivesResponse,
  adaptTaskRewardsResponse,
  adaptTasksCoreResponse,
  adaptTasksImportResponse,
} from '@/server/tarkov-json/adapters/tasks';
export { DEFAULT_MAX_RETRIES, DEFAULT_TIMEOUT_MS } from '@/server/tarkov-json/client';
export {
  createTarkovJsonBootstrapFetcher,
  createTarkovJsonHideoutFetcher,
  createTarkovJsonItemsFetcher,
  createTarkovJsonMapSpawnsFetcher,
  createTarkovJsonMarketFetcher,
  createTarkovJsonPrestigeFetcher,
  createTarkovJsonTaskObjectivesFetcher,
  createTarkovJsonTaskRewardsFetcher,
  createTarkovJsonTasksCoreFetcher,
  createTarkovJsonTasksImportFetcher,
  fetchTarkovJsonEndpoint,
  fetchTarkovJsonStrings,
} from '@/server/tarkov-json/fetchers';
export type { JsonTasksPayload } from '@/server/tarkov-json/adapters/context';
export type { TarkovJsonEndpoint, TarkovJsonOptions } from '@/server/tarkov-json/client';
