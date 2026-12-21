import { createError, defineEventHandler, getHeader, setHeader, type H3Event } from 'h3';
import {
  adminSupabaseFetch,
  normalizeSupabaseUrl,
  readSupabaseServiceKey,
} from '@/server/utils/adminSupabase';
import { readBoundedRequestBytes } from '@/server/utils/clientLogBody';
import { clientLogRequestStream } from '@/server/utils/clientLogRequestStream';
import {
  MAX_AVAILABILITY_REQUEST_BYTES,
  validMapAvailabilityToken,
} from '@/server/utils/mapAvailabilityRequest';
import { mapAvailableQuestIds, prepareAvailability } from '@/server/utils/mapQuestAvailability';
import { readCatalogBatch, readNeutralCatalog } from '@/server/utils/serveCatalog';
import { normalizeBuildCommit } from '@/utils/buildCommit';
import { API_GAME_MODES, GAME_MODE_VALUES, type GameMode } from '@/utils/constants';
import { sanitizeOwnedProgressData } from '@/utils/progressSanitizers';
import type {
  GameEdition,
  StoryChapter,
  TarkovPrestigeQueryResult,
  TarkovTaskObjectivesQueryResult,
  TarkovTaskRewardsQueryResult,
  TarkovTasksCoreQueryResult,
  Task,
} from '@/types/tarkov';
import type { CatalogRelease } from '@/utils/catalogDatasets';
const USER_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isGameMode = (value: unknown): value is GameMode =>
  typeof value === 'string' && GAME_MODE_VALUES.includes(value as GameMode);
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const badRequest = () =>
  createError({ statusCode: 400, statusMessage: 'Invalid availability input' });
const unavailable = () =>
  createError({ statusCode: 503, statusMessage: 'Quest availability unavailable' });
function parseInput(raw: string) {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw badRequest();
  }
  if (!isObject(value)) throw badRequest();
  if ('knownRelease' in value) return parseProbe(value);
  return parseEvaluation(value);
}
function parseProbe({ mode, knownRelease, progress }: Record<string, unknown>) {
  if (!isGameMode(mode) || progress !== undefined) throw badRequest();
  if (typeof knownRelease !== 'string' || !knownRelease) throw badRequest();
  return { mode, knownRelease };
}
function parseEvaluation(value: Record<string, unknown>) {
  const { userId, mode, gameEdition, progress, requireTraderLevels } = value;
  if (requireTraderLevels !== undefined && typeof requireTraderLevels !== 'boolean')
    throw badRequest();
  if (!isObject(progress)) throw badRequest();
  return {
    ...parseAccountScope(userId, mode, gameEdition),
    requireTraderLevels,
    progress: sanitizeOwnedProgressData(progress),
  };
}
function parseAccountScope(userId: unknown, mode: unknown, gameEdition: unknown) {
  if (typeof userId !== 'string' || !USER_ID.test(userId) || !isGameMode(mode)) throw badRequest();
  if (typeof gameEdition !== 'number' || !Number.isSafeInteger(gameEdition)) throw badRequest();
  return { userId, mode, gameEdition };
}
async function readAvailabilityBody(event: H3Event): Promise<string> {
  const tooLarge = () =>
    createError({ statusCode: 413, statusMessage: 'Availability body too large' });
  if (Number(getHeader(event, 'content-length')) > MAX_AVAILABILITY_REQUEST_BYTES) throw tooLarge();
  const stream = clientLogRequestStream(event);
  if (!stream) throw badRequest();
  const bytes = await readBoundedRequestBytes(stream, MAX_AVAILABILITY_REQUEST_BYTES);
  if (!bytes) throw tooLarge();
  return new TextDecoder().decode(bytes);
}
async function loadTraderPreference(event: H3Event, userId: string): Promise<boolean> {
  const runtime = useRuntimeConfig(event);
  const supabaseUrl = normalizeSupabaseUrl(runtime.supabaseUrl);
  const serviceKey = readSupabaseServiceKey(runtime);
  if (!supabaseUrl || !serviceKey) throw unavailable();
  const preferences = await adminSupabaseFetch<{ tasks_require_trader_levels: boolean }[]>(
    supabaseUrl,
    serviceKey,
    '/rest/v1/user_preferences?select=tasks_require_trader_levels&user_id=eq.' + userId + '&limit=1'
  );
  if (!Array.isArray(preferences)) throw unavailable();
  return preferences[0]?.tasks_require_trader_levels ?? true;
}
function requireCatalogArray<T>(records: T[]): T[] {
  if (!Array.isArray(records)) throw unavailable();
  return records;
}
function mergeAvailabilityTasks(
  tasks: Task[],
  objectiveRows: TarkovTaskObjectivesQueryResult['tasks'],
  rewardRows: TarkovTaskRewardsQueryResult['tasks']
): Task[] {
  const objectivesById = new Map(objectiveRows.map((task) => [task.id, task]));
  const rewardsById = new Map(rewardRows.map((task) => [task.id, task]));
  return tasks.map((task) => {
    const objective = objectivesById.get(task.id);
    if (!objective) throw unavailable();
    const rewards = rewardsById.get(task.id);
    return {
      ...task,
      startRewards: rewards?.startRewards ?? task.startRewards,
      finishRewards: rewards?.finishRewards ?? task.finishRewards,
      failureOutcome: rewards?.failureOutcome ?? task.failureOutcome,
      failConditions: objective.failConditions,
    };
  });
}
async function readParts(
  event: H3Event,
  catalogMode: (typeof API_GAME_MODES)[GameMode],
  manifest: CatalogRelease | undefined
) {
  const [core, objectives, rewards, editions, prestige] = await Promise.all([
    readNeutralCatalog<TarkovTasksCoreQueryResult>(event, 'tasks-core', catalogMode, manifest),
    readNeutralCatalog<TarkovTaskObjectivesQueryResult>(
      event,
      'tasks-objectives',
      catalogMode,
      manifest
    ),
    readNeutralCatalog<TarkovTaskRewardsQueryResult>(event, 'tasks-rewards', catalogMode, manifest),
    readNeutralCatalog<{ editions: GameEdition[]; storyChapters?: StoryChapter[] }>(
      event,
      'editions',
      catalogMode,
      manifest
    ),
    readNeutralCatalog<TarkovPrestigeQueryResult>(event, 'prestige', catalogMode, manifest),
  ]);
  if (
    !core.release ||
    [objectives, rewards, editions, prestige].some(({ release }) => release !== core.release)
  )
    throw unavailable();
  const stale = [core, objectives, rewards, editions, prestige].some((part) => part.stale);
  return { core, objectives, rewards, editions, prestige, stale };
}
function assembleCatalog(
  { core, objectives, rewards, editions, prestige }: Awaited<ReturnType<typeof readParts>>,
  gameEdition: number
): Catalog {
  const tasks = requireCatalogArray(core.data.tasks);
  const traders = requireCatalogArray(core.data.traders);
  if (!tasks.length || !traders.length) throw unavailable();
  const gameEditions = requireCatalogArray(editions.data.editions);
  if (!gameEditions.some(({ value }) => value === gameEdition)) throw unavailable();
  return {
    tasks: mergeAvailabilityTasks(
      tasks,
      requireCatalogArray(objectives.data.tasks),
      requireCatalogArray(rewards.data.tasks)
    ),
    traders,
    editions: gameEditions,
    storyChapters: editions.data.storyChapters ?? [],
    prestige: requireCatalogArray(prestige.data.prestige),
  };
}
const datasets = ['tasks-core', 'tasks-objectives', 'tasks-rewards', 'editions', 'prestige'];
type Catalog = Parameters<typeof mapAvailableQuestIds>[1];
// Charge the entire uncompressed source (including discarded rows) plus graph overhead.
// This bounds retained cache weight, not transient allocations or exact V8 heap usage.
const MAX_WEIGHT = 8 * 1024 * 1024;
type PreparedAvailabilityEntry = {
  identity: string;
  weight: number;
  catalog: Catalog;
  indexes: ReturnType<typeof prepareAvailability>;
  release: string;
};
const prepared = new Map<GameMode, PreparedAvailabilityEntry>();
function rememberCatalog(mode: GameMode, entry: PreparedAvailabilityEntry) {
  prepared.delete(mode);
  if (entry.weight > MAX_WEIGHT) return;
  prepared.set(mode, entry);
  let total = Array.from(prepared.values()).reduce((sum, item) => sum + item.weight, 0);
  for (const [key, item] of prepared) {
    if (total <= MAX_WEIGHT) break;
    prepared.delete(key);
    total -= item.weight;
  }
}
function availabilityBatch(event: H3Event, mode: GameMode) {
  return readCatalogBatch(
    event,
    datasets.map((name) => name + '/' + API_GAME_MODES[mode])
  );
}
function availabilityRelease(event: H3Event, identity: string | undefined) {
  const build = normalizeBuildCommit(useRuntimeConfig(event).public.buildCommit);
  return build && identity ? 'v2:' + build + ':' + encodeURIComponent(identity) : null;
}
function setAvailabilityRelease(event: H3Event, identity: string) {
  const release = availabilityRelease(event, identity);
  if (release) setHeader(event, 'X-Availability-Release', release);
}
async function probeRelease(event: H3Event, mode: GameMode, knownRelease: string) {
  const batch = await availabilityBatch(event, mode);
  const release = availabilityRelease(event, batch?.identity);
  return { unchanged: release === knownRelease, release };
}
function cachedCatalog(mode: GameMode, identity: string, gameEdition: number) {
  const hit = prepared.get(mode);
  if (hit?.identity !== identity) return;
  if (!hit.indexes.excludedTaskIdsByEdition.has(gameEdition)) throw unavailable();
  prepared.delete(mode);
  prepared.set(mode, hit);
  return hit;
}
function canRetain(
  batch: Awaited<ReturnType<typeof readCatalogBatch>>,
  parts: Awaited<ReturnType<typeof readParts>>
): batch is NonNullable<typeof batch> {
  return !!batch && !parts.stale && parts.core.release === String(batch.manifest.completedAt);
}
async function loadAvailabilityCatalog(event: H3Event, mode: GameMode, gameEdition: number) {
  const catalogMode = API_GAME_MODES[mode];
  const batch = await availabilityBatch(event, mode);
  const hit = batch && cachedCatalog(mode, batch.identity, gameEdition);
  if (hit) {
    setAvailabilityRelease(event, hit.identity);
    return hit;
  }
  const parts = await readParts(event, catalogMode, batch?.manifest);
  const catalog = assembleCatalog(parts, gameEdition);
  const release = parts.core.release!;
  const snapshot = { catalog, indexes: prepareAvailability(catalog), release };
  if (canRetain(batch, parts)) {
    setAvailabilityRelease(event, batch.identity);
    rememberCatalog(mode, {
      ...snapshot,
      identity: batch.identity,
      weight: batch.size + catalog.tasks.length * 1024,
    });
  }
  return snapshot;
}
export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'private, no-store');
  const { mapAvailabilityServiceToken } = useRuntimeConfig(event);
  if (!validMapAvailabilityToken(getHeader(event, 'authorization'), mapAvailabilityServiceToken))
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  const input = parseInput(await readAvailabilityBody(event));
  if ('knownRelease' in input) return probeRelease(event, input.mode, input.knownRelease);
  const { userId, mode, gameEdition, progress } = input;
  const [{ catalog, indexes, release }, requireTraderLevels] = await Promise.all([
    loadAvailabilityCatalog(event, mode, gameEdition),
    input.requireTraderLevels ?? loadTraderPreference(event, userId),
  ]);
  setHeader(event, 'X-Catalog-Release', release);
  return {
    activeTaskIds: mapAvailableQuestIds(
      progress,
      catalog,
      mode,
      gameEdition,
      requireTraderLevels,
      indexes
    ),
  };
});
