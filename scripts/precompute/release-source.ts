import { $fetch } from 'ofetch';
import type * as catalogBuilders from '@/server/utils/neutralCatalog';
import type { ValidGameMode } from '@/server/utils/tarkov-cache-config';
import type { TarkovJsonOptions } from '@/server/utils/tarkov-json';
type Fetcher = NonNullable<NonNullable<TarkovJsonOptions['deps']>['fetcher']>;
type Builders = Pick<typeof catalogBuilders, 'buildNeutralCatalog' | 'buildCatalogStrings'>;
/** Share each successful download. Callers get copies, and a failure stays retryable. */
function pinnedFetcher(fetcher: Fetcher): Fetcher {
  const responses = new Map<string, Promise<unknown>>();
  return async <T>(url: string, request: Parameters<Fetcher>[1]) => {
    let response = responses.get(url);
    if (!response) {
      response = fetcher(url, request);
      responses.set(url, response);
      response.catch(() => responses.delete(url));
    }
    return structuredClone(await response) as T;
  };
}
/**
 * Build all catalogs of a mode from one read of each upstream file. The task datasets are joined by
 * ID in the browser, so an upstream change between two reads would publish halves that disagree.
 * Modes are built one after another, so only the current mode's files stay in memory.
 */
export function pinReleaseSources(
  builders: Builders,
  fetcher: Fetcher = $fetch as Fetcher
): Builders {
  let current: { mode: ValidGameMode; upstream: TarkovJsonOptions } | undefined;
  return {
    buildNeutralCatalog: (dataset, mode, build) => {
      if (current?.mode !== mode)
        current = { mode, upstream: { deps: { fetcher: pinnedFetcher(fetcher) } } };
      return builders.buildNeutralCatalog(dataset, mode, {
        ...build,
        upstream: { ...current.upstream, ...build?.upstream },
      });
    },
    buildCatalogStrings: (lang, referenced, build) =>
      builders.buildCatalogStrings(lang, referenced, build),
  };
}
