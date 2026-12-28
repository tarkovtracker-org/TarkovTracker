import { createLogger } from '@/server/utils/logger';
import { applyOverlay, fetchOverlay } from '@/server/utils/overlay';
import { retryOverlay, TransientOverlayError } from '@/server/utils/overlayRetry';
import {
  assertCatalogTaskAliases,
  readCatalogTaskIdAliases,
} from '@/server/utils/overlayTaskIdAliases';
import { buildPrecomputedEnvelope } from '@/server/utils/precomputedTarkov';
import { VALID_GAME_MODES } from '@/server/utils/tarkov-cache-config';
import { createTarkovJsonTasksImportFetcher } from '@/server/utils/tarkov-json';
import { buildTaskImportKey, isTaskImportSnapshot } from '@/server/utils/taskImportSnapshot';
import { TASK_IMPORT_MAX_AGE_MS } from '@/utils/taskImportCatalog';
import type { KvWriter, PrecomputeFilter } from './precompute';
const logger = createLogger('ImportOverlay');
type ImportOverlay = Awaited<ReturnType<typeof fetchOverlay>>;
// The loader reports a failure instead of throwing. These are the ones that a new request repeats.
const PERMANENT_FAILURE = /^(?:validation_failed|overlay_redirect_|HTTP (?!408|429|5))/;
async function loadImportOverlay(): Promise<ImportOverlay> {
  const snapshot = await fetchOverlay();
  if (snapshot.overlay) return snapshot;
  const reason = snapshot.meta.error ?? 'missing';
  const message = `Import overlay unavailable (${reason}); retaining previous entry`;
  throw PERMANENT_FAILURE.test(reason) ? new Error(message) : new TransientOverlayError(message);
}
/** One retry sequence for the whole run, so an outage is not waited out once per mode. */
const sharedImportOverlay = (): (() => Promise<ImportOverlay>) => {
  let pending: Promise<ImportOverlay> | undefined;
  return () => (pending ??= retryOverlay(loadImportOverlay, logger));
};
const requiredSnapshot = (payload: unknown, mode: string, expectedSha: string) => {
  const envelope = buildPrecomputedEnvelope(payload);
  if (!isTaskImportSnapshot(envelope, mode))
    throw new Error('Invalid import snapshot; retaining previous entry');
  if (envelope.overlay?.sha256 !== expectedSha)
    throw new Error('Import overlay SHA differs from release; retaining previous entry');
  return envelope;
};
const generateSnapshot = async (
  mode: (typeof VALID_GAME_MODES)[number],
  loadOverlay: () => Promise<ImportOverlay>,
  expectedSha?: string
) => {
  if (!expectedSha)
    throw new Error('Import overlay release SHA unavailable; retaining previous entry');
  const snapshot = await loadOverlay();
  const base = await createTarkovJsonTasksImportFetcher({ gameMode: mode, lang: 'en' })();
  const corrected = await applyOverlay(base, { gameMode: mode, locale: 'en', snapshot });
  const payload = { ...corrected, catalog: { lang: 'en' as const, gameMode: mode } };
  const envelope = requiredSnapshot(payload, mode, expectedSha);
  const aliases = readCatalogTaskIdAliases(snapshot.overlay?.taskIdAliases);
  assertCatalogTaskAliases('tasks-import', payload.data, mode, aliases);
  return envelope;
};
/** Each mode publishes one whole last-good catalog; the three writes are not atomic together. */
const publishSnapshot = async (
  kv: KvWriter,
  mode: (typeof VALID_GAME_MODES)[number],
  loadOverlay: () => Promise<ImportOverlay>,
  expectedSha?: string
) => {
  const key = buildTaskImportKey(mode);
  try {
    const snapshot = await generateSnapshot(mode, loadOverlay, expectedSha);
    await kv.put(key, JSON.stringify(snapshot), { expirationTtl: TASK_IMPORT_MAX_AGE_MS / 1000 });
    return { key, error: null };
  } catch (error) {
    return { key, error: error instanceof Error ? error.message : String(error) };
  }
};
export async function runImportPrecompute(
  kv: KvWriter,
  filter: PrecomputeFilter = {},
  expectedSha?: string
) {
  const successes: string[] = [];
  const failures: Array<{ key: string; error: string }> = [];
  if (!wantsEnglishSnapshot(filter.lang)) return { successes, failures };
  const modes = VALID_GAME_MODES.filter((mode) => !filter.gameMode || filter.gameMode === mode);
  const loadOverlay = sharedImportOverlay();
  for (const mode of modes) {
    const result = await publishSnapshot(kv, mode, loadOverlay, expectedSha);
    if (result.error === null) successes.push(result.key);
    else failures.push({ key: result.key, error: result.error });
  }
  return { successes, failures };
}
const wantsEnglishSnapshot = (lang?: string): boolean => !lang || lang === 'en';
