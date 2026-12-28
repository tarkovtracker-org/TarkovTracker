import { logger } from '@/utils/logger';
import { getQueryString, queueQueryWrite } from '@/utils/routeHelpers';
// What a queued write is about to put in `?q=`, so a status tab tapped before it lands still
// sees an active search.
const pendingSearchQuery = shallowRef<{ path: string; text: string } | null>(null);
// Only the latest write clears the pending value, even when an earlier one queued the same text.
let latestWriteId = 0;
const clearPending = (writeId: number) => {
  if (writeId === latestWriteId) pendingSearchQuery.value = null;
};
/**
 * The page search lives in `?q=`, so the app-bar search, deep links, and shared URLs all drive
 * the same filter. Writes replace the history entry and drop the param when empty.
 */
export function useRouteSearchQuery(): {
  searchQuery: WritableComputedRef<string>;
  setSearchQuery: (value: string) => Promise<void>;
} {
  const route = useRoute();
  const router = useRouter();
  const setSearchQuery = (value: string) => {
    const writeId = ++latestWriteId;
    const path = router.currentRoute.value.path;
    pendingSearchQuery.value = { path, text: value };
    return queueQueryWrite(async () => {
      // A write queued before navigating away must not filter the page it landed on.
      if (router.currentRoute.value.path !== path) return;
      // An explicit empty `?q=` still differs from a cleared search, so it gets removed.
      if (getQueryString(route.query.q) === (value || undefined)) return;
      await router.replace({ query: { ...route.query, q: value || undefined } });
    })
      .catch((error) => {
        logger.error('[useRouteSearchQuery] Navigation failed:', error);
      })
      .finally(() => clearPending(writeId));
  };
  const searchQuery = computed({
    get: () => {
      const pending = pendingSearchQuery.value;
      if (pending && pending.path === route.path) return pending.text;
      return getQueryString(route.query.q) || '';
    },
    set: (value: string) => void setSearchQuery(value),
  });
  return { searchQuery, setSearchQuery };
}
