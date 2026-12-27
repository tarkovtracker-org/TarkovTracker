import { buildCatalogStrings, buildNeutralCatalog } from '@/server/utils/neutralCatalog';
import { isOverlayConfigured } from '@/server/utils/overlayAuth';
import { VALID_GAME_MODES, type ValidGameMode } from '@/server/utils/tarkov-cache-config';
import { CATALOG_DATASETS, type CatalogDataset } from '@/utils/catalogDatasets';
import { collectGameDataStrings } from '@/utils/gameDataStrings';
import type { NeutralOverlaySnapshot } from '@/server/utils/neutralOverlay';
const upstreamOnly = {
  snapshot: {
    overlay: {},
    meta: { status: 'missing', sourceUrl: '' },
    strings: {},
    localeTargets: {},
  } satisfies NeutralOverlaySnapshot,
};
let referenceInventory: Promise<Set<string>> | undefined;
async function collectPublishedReferences(build: Parameters<typeof buildNeutralCatalog>[2]) {
  const refs = new Set<string>();
  // Concurrent builds share in-flight upstream downloads; sequential ones refetch the same files.
  const catalogs = await Promise.all(
    VALID_GAME_MODES.flatMap((source) =>
      CATALOG_DATASETS.map((name) => buildNeutralCatalog(name, source, build))
    )
  );
  for (const { data } of catalogs) collectGameDataStrings(data, refs);
  return refs;
}
/** Nuxt development servers have no production KV binding. */
export async function devCatalog(
  dataset: CatalogDataset | 'strings',
  mode: ValidGameMode,
  lang: string
) {
  const hasOverlay = isOverlayConfigured(process.env.NEUTRAL_OVERLAY_URL);
  const build = hasOverlay ? undefined : upstreamOnly;
  if (dataset !== 'strings') return buildNeutralCatalog(dataset, mode, build);
  referenceInventory ??= collectPublishedReferences(build).finally(() => {
    referenceInventory = undefined;
  });
  return buildCatalogStrings(lang, await referenceInventory, build);
}
