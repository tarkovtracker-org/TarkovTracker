import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { buildOverlayResponseHeaders } from '@/server/utils/overlayResponseHeaders';
import {
  assertCatalogTaskAliases,
  readTaskAliasLedgerFromCatalog,
} from '@/server/utils/overlayTaskIdAliases';
import { precomputedOverlayIdentity } from '@/server/utils/precomputedTarkov';
import { VALID_GAME_MODES } from '@/server/utils/tarkov-cache-config';
import {
  catalogByteLimit,
  CATALOG_DATASETS,
  CATALOG_LANGUAGES,
  CATALOG_MANIFEST_KEY,
  isOptionalCatalog,
  isUpstreamOnlyCatalog,
} from '@/utils/catalogDatasets';
import { collectGameDataStrings } from '@/utils/gameDataStrings';
import { normalizeTaskObjectives } from '@/utils/taskNormalization';
import { readbackMatches } from './kv';
import { PRECOMPUTED_TTL_SECONDS } from './precompute';
import { createUploadQueue, UploadQueueStopped } from './upload-queue';
import type { CatalogStore } from './kv';
import type { ValidGameMode } from '@/server/utils/tarkov-cache-config';
import type { TarkovTaskObjectivesQueryResult } from '@/types/tarkov';
import type { CatalogDataset, CatalogRelease } from '@/utils/catalogDatasets';
type Payload = { data: unknown; dataOverlay?: unknown };
const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
type Builders = {
  buildNeutralCatalog: (
    dataset: CatalogDataset,
    mode: ValidGameMode,
    build?: { hideout?: Payload }
  ) => Promise<Payload>;
  buildCatalogStrings: (lang: string, referenced: Set<string>) => Promise<Payload>;
};
type Entry = CatalogRelease['entries'][string];
type StagingQueue = ReturnType<typeof createUploadQueue<[string, Entry]>>;
function checkCatalog(dataset: CatalogDataset, payload: Payload, sha: string) {
  if (isUpstreamOnlyCatalog(dataset)) return;
  if (precomputedOverlayIdentity(payload)?.sha256 !== sha)
    throw new Error(`Unexpected overlay in ${dataset}`);
}
/**
 * Serialize and compress immediately, so queued uploads hold only compressed bytes.
 * The upload and its readback then run alongside the remaining builds.
 */
function stage(queue: StagingQueue, kv: CatalogStore, scope: string, payload: Payload) {
  const body = JSON.stringify(payload);
  const bytes = Buffer.byteLength(body);
  if (bytes > catalogByteLimit(scope))
    throw new Error(`Uncompressed catalog exceeds limit for ${scope}`);
  const digest = createHash('sha256').update(body).digest('hex');
  const key = `neutral-catalog-v1/${scope}/${digest}`;
  const compressed = gzipSync(body);
  if (compressed.byteLength > 25 * 1024 * 1024)
    throw new Error(`Compressed catalog exceeds KV limit for ${scope}`);
  const entry: Entry = { key, bytes, headers: buildOverlayResponseHeaders(payload.dataOverlay) };
  queue.add(async () => {
    await kv.put(key, compressed, { expirationTtl: PRECOMPUTED_TTL_SECONDS });
    if (!(await readbackMatches(kv, key, compressed)))
      throw new Error(`KV readback differs for ${scope}`);
    return [scope, entry];
  });
}
async function buildCatalog(
  builders: Builders,
  dataset: CatalogDataset,
  mode: ValidGameMode,
  overlaySha: string,
  hideout?: Payload
) {
  const payload = await builders.buildNeutralCatalog(dataset, mode, { hideout });
  checkCatalog(dataset, payload, overlaySha);
  return payload;
}
/** An optional catalog that cannot be built is left out of the release and reported. */
async function stageOptionalCatalog(
  queue: StagingQueue,
  kv: CatalogStore,
  builders: Builders,
  dataset: CatalogDataset,
  mode: ValidGameMode,
  overlaySha: string,
  failures: string[],
  hideout?: Payload
) {
  const scope = `${dataset}/${mode}`;
  try {
    stage(queue, kv, scope, await buildCatalog(builders, dataset, mode, overlaySha, hideout));
  } catch (error) {
    // A stopped queue means a required upload failed, which rejects the whole release.
    if (error instanceof UploadQueueStopped) throw error;
    failures.push(`${scope}: ${errorMessage(error)}`);
  }
}
async function stageModeCatalogs(
  queue: StagingQueue,
  kv: CatalogStore,
  builders: Builders,
  mode: ValidGameMode,
  overlaySha: string,
  references: Set<string>,
  failures: string[]
) {
  let aliases: ReturnType<typeof readTaskAliasLedgerFromCatalog>;
  // The market takes its crafts from this copy, so both scopes publish the same recipes.
  let hideout: Payload | undefined;
  for (const dataset of CATALOG_DATASETS) {
    // Optional catalogs hold no strings or task aliases, so they skip the checks below.
    if (isOptionalCatalog(dataset)) {
      await stageOptionalCatalog(queue, kv, builders, dataset, mode, overlaySha, failures, hideout);
      continue;
    }
    const payload = await buildCatalog(builders, dataset, mode, overlaySha);
    if (dataset === 'hideout') hideout = payload;
    if (dataset === 'tasks-core') aliases = readTaskAliasLedgerFromCatalog(payload.data);
    assertCatalogTaskAliases(dataset, payload.data, mode, aliases);
    collectGameDataStrings(payload.data, references);
    const scope = `${dataset}/${mode}`;
    stage(queue, kv, scope, payload);
    if (dataset === 'tasks-objectives') {
      const { tasks } = payload.data as TarkovTaskObjectivesQueryResult;
      // Keep ordering and duplicate IDs for the same comparison rules as the full catalog.
      const counts = tasks.map(({ id, objectives }) => ({
        id,
        objectives: normalizeTaskObjectives<{ id: string; count?: number }>(objectives).map(
          ({ id, count }) => ({ id, count })
        ),
      }));
      stage(queue, kv, scope + '/counts', {
        data: { tasks: counts },
        dataOverlay: payload.dataOverlay,
      });
    }
  }
}
async function buildAndStage(
  queue: StagingQueue,
  kv: CatalogStore,
  builders: Builders,
  overlaySha: string,
  failures: string[]
) {
  const references = new Set<string>();
  for (const mode of VALID_GAME_MODES) {
    await stageModeCatalogs(queue, kv, builders, mode, overlaySha, references, failures);
  }
  if (!references.size) throw new Error('Neutral catalogs contain no translation keys');
  for (const lang of CATALOG_LANGUAGES) {
    stage(queue, kv, `strings/${lang}`, await buildStrings(builders, lang, references, overlaySha));
  }
}
async function buildStrings(
  builders: Builders,
  lang: string,
  references: Set<string>,
  overlaySha: string
) {
  const payload = await builders.buildCatalogStrings(lang, references);
  if (precomputedOverlayIdentity(payload)?.sha256 !== overlaySha)
    throw new Error(`Unexpected overlay in strings/${lang}`);
  const strings = (payload.data as { strings: Record<string, string> }).strings;
  for (const ref of references) {
    if (typeof strings?.[ref] !== 'string')
      throw new Error(`Missing translation for ${lang}: ${ref}`);
  }
  return payload;
}
/**
 * Skip queued uploads and let started ones settle; their objects are never referenced.
 * A build error is reported as is. UploadQueueStopped from add() only means an upload
 * failed, so report that upload error instead.
 */
async function abandonStaging(queue: StagingQueue, error: unknown) {
  queue.stop();
  const uploadError = await queue.drain().then(
    () => undefined,
    (failure: unknown) => failure
  );
  return error instanceof UploadQueueStopped ? (uploadError ?? error) : error;
}
/** `failures` collects the optional catalogs the release was published without. */
export async function publishCatalogRelease(
  kv: CatalogStore,
  builders: Builders,
  overlaySha: string,
  failures: string[] = []
) {
  const startedAt = Date.now();
  const queue = createUploadQueue<[string, Entry]>();
  try {
    await buildAndStage(queue, kv, builders, overlaySha, failures);
  } catch (error) {
    throw await abandonStaging(queue, error);
  }
  // Insertion order keeps the manifest identical to a sequential publication.
  const entries: CatalogRelease['entries'] = Object.fromEntries(await queue.drain());
  const manifest: CatalogRelease = { completedAt: Date.now(), overlaySha, entries };
  // Readers discover this release only after every referenced immutable object is stored.
  const pointer = JSON.stringify(manifest);
  // Expire the pointer before the earliest object even when staging takes several minutes.
  const remainingTtl = PRECOMPUTED_TTL_SECONDS - Math.ceil((Date.now() - startedAt) / 1000) - 60;
  if (remainingTtl < 60) throw new Error('Catalog objects expired during publication');
  await kv.put(CATALOG_MANIFEST_KEY, pointer, { expirationTtl: remainingTtl });
  try {
    if (!(await readbackMatches(kv, CATALOG_MANIFEST_KEY, Buffer.from(pointer))))
      throw new Error('active manifest bytes differ');
  } catch (error) {
    throw new Error(
      `Catalog pointer was already written but could not be confirmed: ${String(error)}`,
      { cause: error }
    );
  }
  return manifest;
}
/** Include failed neutral publication alongside legacy/import diagnostics in the workflow artifact. */
export async function catalogReleaseReport(
  kv: CatalogStore,
  builders: Builders,
  overlaySha: string
) {
  const failures: string[] = [];
  try {
    const catalogRelease = await publishCatalogRelease(kv, builders, overlaySha, failures);
    // A published release with a gap still fails the run.
    return { catalogRelease, catalogReleaseError: failures.join('; ') || undefined };
  } catch (error) {
    return { catalogRelease: undefined, catalogReleaseError: errorMessage(error) };
  }
}
