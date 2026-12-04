import { useTarkovStore } from '@/stores/useTarkov';
import { UNIDENTIFIED_LOG_ACCOUNT } from '@/utils/eftLogQuestParser';
export type EftLogAccountNameSource = 'alias' | 'linked' | 'tarkov-dev';
export interface ResolvedEftLogAccountName {
  nickname: string;
  source: EftLogAccountNameSource;
}
const MAX_LOOKUP_IDS = 10;
/** Found names are stable enough to share between components for the page session. */
const foundNames = new Map<string, string>();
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
  function resolve(accountId: string): ResolvedEftLogAccountName | null {
    if (!isNumericAccountId(accountId)) return null;
    const alias = aliases()[accountId]?.trim();
    if (alias) return { nickname: alias, source: 'alias' };
    const linkedUid = tarkovStore.getTarkovUid?.() ?? null;
    const linkedName = tarkovStore.getDisplayName?.()?.trim();
    if (linkedUid !== null && String(linkedUid) === accountId && linkedName) {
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
  /** Starts a non-blocking batched lookup for IDs that no local source can name. */
  async function resolveAccounts(accountIds: string[]): Promise<void> {
    const pending = [...new Set(accountIds)]
      .filter(needsLookup)
      .filter((id) => resolve(id) === null)
      .slice(0, MAX_LOOKUP_IDS);
    if (pending.length === 0) return;
    const current = ++requestId;
    loading.value = true;
    try {
      const response = await $fetch<{ names?: Record<string, string | null> }>(
        '/api/tarkov-dev/account-names',
        { query: { ids: pending.join(',') } }
      );
      if (current !== requestId) return;
      const next: Record<string, string | null> = { ...remote.value };
      for (const id of pending) {
        const nickname = response?.names?.[id];
        next[id] = typeof nickname === 'string' && nickname ? nickname : null;
        if (next[id]) foundNames.set(id, next[id]);
      }
      remote.value = next;
    } catch {
      if (current !== requestId) return;
      // Leave the accounts unnamed; the UI falls back to the short account suffix.
      remote.value = { ...remote.value, ...Object.fromEntries(pending.map((id) => [id, null])) };
    } finally {
      if (current === requestId) loading.value = false;
    }
  }
  return { resolve, resolveAccounts, loading };
}
export function clearEftLogAccountNameCache(): void {
  foundNames.clear();
}
