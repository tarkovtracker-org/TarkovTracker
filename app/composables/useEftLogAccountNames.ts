import { useTarkovStore } from '@/stores/useTarkov';
import { UNIDENTIFIED_LOG_ACCOUNT } from '@/utils/eft-logs/questParser';
export type EftLogAccountNameSource = 'alias' | 'linked' | 'tarkov-dev';
export interface ResolvedEftLogAccountName {
  nickname: string;
  source: EftLogAccountNameSource;
}
const MAX_LOOKUP_IDS = 10;
/** Found names are stable enough to share between components for the page session. */
const foundNames = new Map<string, string>();
type Names = Record<string, string | null>;
// Only share identical public lookups while pending in the same browser page.
const pendingNames = new Map<string, Promise<Names>>();
const isNumericAccountId = (id: string) => id !== UNIDENTIFIED_LOG_ACCOUNT && /^\d{1,12}$/.test(id);
/** Shows only the last four digits so full account identifiers never reach the UI. */
export const eftLogAccountSuffix = (accountId: string) => accountId.slice(-4);
/**
 * Resolves EFT account IDs to player-friendly names: a local alias first, then the linked
 * TarkovTracker profile, then a public Tarkov.dev lookup. Failures leave an account unnamed.
 */
export function useEftLogAccountNames(aliases: () => Record<string, string> = () => ({})) {
  const tarkovStore = useTarkovStore();
  const remote = ref<Record<string, string | null>>({});
  const loading = ref(false);
  let requestId = 0;
  function resolveLinkedName(accountId: string) {
    const linkedUid = tarkovStore.getTarkovUid?.();
    if (String(linkedUid) !== accountId) return null;
    return tarkovStore.getDisplayName?.()?.trim();
  }
  function resolve(accountId: string): ResolvedEftLogAccountName | null {
    if (!isNumericAccountId(accountId)) return null;
    const alias = aliases()[accountId]?.trim();
    if (alias) return { nickname: alias, source: 'alias' };
    const linkedName = resolveLinkedName(accountId);
    if (linkedName) {
      return { nickname: linkedName, source: 'linked' };
    }
    const nickname = remote.value[accountId] ?? foundNames.get(accountId);
    return nickname ? { nickname, source: 'tarkov-dev' } : null;
  }
  const needsLookup = (id: string) =>
    isNumericAccountId(id) &&
    !aliases()[id]?.trim() &&
    !(id in remote.value) &&
    !foundNames.has(id);
  async function fetchNames(ids: string) {
    try {
      const response = await $fetch<{ names?: Names }>('/api/tarkov-dev/account-names', {
        query: { ids },
      });
      return response?.names ?? {};
    } catch {
      return {};
    }
  }
  function lookupBatch(ids: string[]) {
    const key = ids.join(',');
    if (!import.meta.client) return fetchNames(key);
    const pending = pendingNames.get(key);
    if (pending) return pending;
    const request = fetchNames(key).finally(() => {
      if (pendingNames.get(key) === request) pendingNames.delete(key);
    });
    pendingNames.set(key, request);
    return request;
  }
  function rememberNames(ids: string[], names: Record<string, string | null>) {
    const next = { ...remote.value };
    for (const id of ids) {
      const nickname = names[id];
      next[id] = typeof nickname === 'string' && nickname ? nickname : null;
      if (next[id]) foundNames.set(id, next[id]);
    }
    remote.value = next;
  }
  /** Starts a non-blocking batched lookup for IDs that no local source can name. */
  async function resolveAccounts(accountIds: string[]): Promise<void> {
    const pending = [...new Set(accountIds)]
      .filter(needsLookup)
      .filter((id) => resolve(id) === null);
    if (!pending.length) return;
    const current = ++requestId;
    loading.value = true;
    try {
      for (let offset = 0; offset < pending.length; offset += MAX_LOOKUP_IDS) {
        const batch = pending.slice(offset, offset + MAX_LOOKUP_IDS);
        const names = await lookupBatch(batch);
        if (current !== requestId) return;
        rememberNames(batch, names);
      }
    } finally {
      if (current === requestId) loading.value = false;
    }
  }
  return { resolve, resolveAccounts, loading };
}
export function clearEftLogAccountNameCache(): void {
  pendingNames.clear();
  foundNames.clear();
}
