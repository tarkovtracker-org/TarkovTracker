import { buildTaskFailureAlternatives } from '@tarkovtracker/progress-contracts/taskFailureEdges';
import { createError, type H3Event } from 'h3';
import { readCatalogBatch, readNeutralCatalog } from '@/server/utils/serveCatalog';
import {
  COLLECTOR_TASK_ID,
  createKappaGraphReader,
  isCollectorTask,
} from '@/server/utils/streamerKappa';
import { API_GAME_MODES, type GameMode } from '@/utils/constants';
import { isGameEdition } from '@/utils/editionHelpers';
import {
  localizeGameData,
  MissingGameDataStringError,
  type GameDataStrings,
} from '@/utils/gameDataStrings';
import { extractObjectiveNeeds } from '@/utils/graphBuilder';
import { readTaskAliasesForMode } from '@/utils/taskIdentityReadModel';
import type {
  GameEdition,
  TarkovTaskObjectivesQueryResult,
  TarkovTasksCoreQueryResult,
  Task,
} from '@/types/tarkov';
type Batch = Awaited<ReturnType<typeof readCatalogBatch>>;
type Snapshot = { release: string | null; stale?: boolean };
const unavailable = () =>
  createError({ statusCode: 503, statusMessage: 'Catalog snapshot unavailable' });
const scopes = ['tasks-core', 'tasks-objectives', 'editions'];
function expectedRelease(parts: Snapshot[], batch: Batch) {
  return batch && !parts.some((part) => part.stale)
    ? String(batch.manifest.completedAt)
    : parts[0]?.release;
}
function checkSnapshot(parts: Snapshot[], batch: Batch) {
  const release = expectedRelease(parts, batch);
  if (!release || parts.some((part) => part.release !== release)) throw unavailable();
}
function checkedEditions(editions: GameEdition[]) {
  if (!Array.isArray(editions) || !editions.length || !editions.every(isGameEdition))
    throw unavailable();
  return editions;
}
async function readParts(event: H3Event, mode: GameMode, batch: Batch) {
  const args = [API_GAME_MODES[mode], batch?.manifest] as const;
  const [core, objectives, editions] = await Promise.all([
    readNeutralCatalog<TarkovTasksCoreQueryResult>(event, 'tasks-core', ...args),
    readNeutralCatalog<TarkovTaskObjectivesQueryResult>(event, 'tasks-objectives', ...args),
    readNeutralCatalog<{ editions: GameEdition[] }>(event, 'editions', ...args),
  ]);
  const parts: Snapshot[] = [core, objectives, editions];
  checkSnapshot(parts, batch);
  const tasks = core.data.tasks ?? [];
  const { ids, englishIdentity } = await collectorIds(event, mode, tasks, batch, parts);
  return {
    stale: parts.some((part) => part.stale),
    englishIdentity,
    catalog: {
      ...prepareTasks(tasks, objectives.data.tasks ?? [], ids),
      editions: checkedEditions(editions.data?.editions),
      aliases: readTaskAliasesForMode(core.data.taskIdAliases, mode),
      graphFor: createKappaGraphReader(),
    },
  };
}
function validStrings(strings: GameDataStrings) {
  return (
    typeof strings === 'object' &&
    strings !== null &&
    !Array.isArray(strings) &&
    Object.values(strings).every((text) => typeof text === 'string')
  );
}
async function collectorIds(
  event: H3Event,
  mode: GameMode,
  tasks: Task[],
  batch: Batch,
  parts: Snapshot[]
) {
  if (tasks.some(({ id }) => id === COLLECTOR_TASK_ID)) {
    return { ids: new Set([COLLECTOR_TASK_ID]), englishIdentity: undefined };
  }
  const table = await readNeutralCatalog<{ strings: GameDataStrings }>(
    event,
    'strings',
    API_GAME_MODES[mode],
    batch?.manifest
  );
  parts.push(table);
  checkSnapshot(parts, batch);
  const strings = table.data.strings;
  if (!validStrings(strings)) throw unavailable();
  const labels = tasks.map(({ id, name, trader }) => ({
    id,
    name,
    trader: { id: trader?.id ?? '', name: trader?.name },
  }));
  const ids = new Set(
    localizeGameData(labels, strings)
      .filter(isCollectorTask)
      .map(({ id }) => id)
  );
  return { ids, englishIdentity: englishEntryIdentity(batch) };
}
function prepareTasks(
  tasks: Task[],
  rows: TarkovTaskObjectivesQueryResult['tasks'],
  collectorIds: Set<string>
) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const merged = tasks.map((task) => {
    const row = byId.get(task.id);
    return { ...task, objectives: row?.objectives, failConditions: row?.failConditions };
  });
  const alternatives = buildTaskFailureAlternatives(merged);
  return {
    collectorIds,
    neededItemTaskObjectives: extractObjectiveNeeds(
      merged.filter(({ id }) => collectorIds.has(id))
    ),
    tasks: merged.map(({ id, factionName, kappaRequired, taskRequirements }) => ({
      id,
      factionName,
      kappaRequired,
      taskRequirements,
      alternatives: alternatives[id],
    })),
  };
}
type PreparedKappaCatalog = Awaited<ReturnType<typeof readParts>>['catalog'];
// At most three modes, each charged up to 6 MiB of uncompressed inputs. Strings are never retained.
const cache = new Map<
  GameMode,
  { identity: string; catalog: PreparedKappaCatalog; englishIdentity: string | undefined }
>();
function hasCurrentEnglishEntry(hit: { englishIdentity?: string }, batch: Batch) {
  return hit.englishIdentity === undefined || hit.englishIdentity === englishEntryIdentity(batch);
}
function englishEntryIdentity(batch: Batch) {
  const entry = batch?.manifest.entries?.['strings/en'];
  return entry ? JSON.stringify([entry.key, entry.bytes]) : null;
}
function cacheable(batch: Batch, stale: boolean): batch is NonNullable<Batch> {
  return !!batch && !stale && batch.size <= 6 * 1024 * 1024;
}
function cachedCatalog(mode: GameMode, batch: Batch) {
  const hit = cache.get(mode);
  if (hit && hit.identity === batch?.identity && hasCurrentEnglishEntry(hit, batch))
    return hit.catalog;
}
async function attempt(event: H3Event, mode: GameMode) {
  const batch = await readCatalogBatch(
    event,
    scopes.map((name) => `${name}/${API_GAME_MODES[mode]}`)
  );
  const hit = cachedCatalog(mode, batch);
  if (hit) return hit;
  const { catalog, englishIdentity, stale } = await readParts(event, mode, batch);
  if (cacheable(batch, stale) && englishIdentity !== null)
    cache.set(mode, { identity: batch.identity, catalog, englishIdentity });
  return catalog;
}
function retryable(error: unknown) {
  return error instanceof MissingGameDataStringError || Object(error).statusCode === 503;
}
export async function readKappaCatalog(event: H3Event, mode: GameMode) {
  try {
    return await attempt(event, mode);
  } catch (error) {
    if (!retryable(error)) throw error;
  }
  return attempt(event, mode).catch((error: unknown) => {
    if (retryable(error)) throw unavailable();
    throw error;
  });
}
