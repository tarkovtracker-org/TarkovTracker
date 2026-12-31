import { defineStore } from 'pinia';
import {
  createModifierPlanRepository,
  readModifierPlanCandidate,
} from '@/features/seasonal-modifiers/modifierPlanStorage';
import { logger } from '@/utils/logger';
type PlanRepository = ReturnType<typeof createModifierPlanRepository>;
type PlanStatus = 'loading' | 'ready' | 'error';
type AccountScope = {
  owner: string;
  loading: boolean;
  filling: Promise<unknown> | null;
  pending: string[] | null;
};
export function createAccountModifierPlan(
  ownerId: Readonly<Ref<string | null>>,
  repository: PlanRepository,
  readCandidate: (owner: string) => string[]
) {
  const modifierIds = shallowRef<string[]>([]);
  const status = ref<PlanStatus>('loading');
  const saving = ref(false);
  const saveFailed = ref(false);
  let scope: AccountScope | null = null;
  // Edits still queued when their account changed, saved once that owner is active again.
  const drafts = new Map<string, string[]>();
  // The latest unsettled write per owner. It can outlive the account scope that started it.
  const writes = new Map<string, Promise<unknown>>();
  function keepDraft(previous: AccountScope | null) {
    if (previous?.pending) drafts.set(previous.owner, previous.pending);
  }
  function resumeDraft(owner: string) {
    const draft = drafts.get(owner);
    drafts.delete(owner);
    if (draft) save(draft);
  }
  watch(
    ownerId,
    (owner) => {
      keepDraft(scope);
      scope = owner === null ? null : { owner, loading: false, filling: null, pending: null };
      modifierIds.value = [];
      status.value = 'loading';
      saving.value = false;
      saveFailed.value = false;
    },
    { immediate: true, flush: 'sync' }
  );
  async function readOrImport(current: AccountScope) {
    const cloud = await repository.read(current.owner);
    if (current !== scope || cloud !== null) return cloud;
    const candidate = readCandidate(current.owner);
    return candidate.length ? repository.initialize(current.owner, candidate) : null;
  }
  function hasQueuedWork(current: AccountScope) {
    return Boolean(current.pending || current.filling);
  }
  function idleScope() {
    return !scope || saving.value || hasQueuedWork(scope) ? null : scope;
  }
  async function load() {
    const current = idleScope();
    if (!current || current.loading) return;
    current.loading = true;
    status.value = 'loading';
    await loadAccount(current);
  }
  function showPlan(owner: string, ids: string[] | null) {
    modifierIds.value = ids ?? [];
    status.value = 'ready';
    resumeDraft(owner);
  }
  async function loadAccount(current: AccountScope) {
    try {
      const ids = await readOrImport(current);
      if (scope !== current) return;
      showPlan(current.owner, ids);
    } catch (error) {
      if (scope !== current) return;
      status.value = 'error';
      logger.warn('[ModifierPlanner] Could not load the account modifier plan', error);
    } finally {
      current.loading = false;
    }
  }
  function emptyPlanOwner() {
    if (modifierIds.value.length || status.value !== 'ready') return null;
    return idleScope();
  }
  async function fillEmpty(ids: string[]) {
    const current = emptyPlanOwner();
    const before = modifierIds.value;
    if (!current) return null;
    const request = repository.fillEmpty(current.owner, ids);
    // Queued saves wait for settlement, while the caller still receives import errors.
    const filling = request
      .catch(() => null)
      .finally(() => {
        if (current.filling === filling) current.filling = null;
      });
    current.filling = filling;
    const stored = await request;
    // A local edit or account switch while the request was pending wins over the readback.
    if (before !== modifierIds.value) return null;
    if (stored) modifierIds.value = stored;
    return stored;
  }
  function saveTracked(owner: string, ids: string[]) {
    const request = repository.save(owner, ids);
    const settled = request
      .catch(() => null)
      .finally(() => {
        if (writes.get(owner) === settled) writes.delete(owner);
      });
    writes.set(owner, settled);
    return request;
  }
  async function write(current: AccountScope, ids: string[]) {
    try {
      await saveTracked(current.owner, ids);
      if (scope === current) saveFailed.value = false;
      return true;
    } catch (error) {
      if (scope !== current) return false;
      current.pending ??= ids;
      saveFailed.value = true;
      logger.warn('[ModifierPlanner] Could not sync modifier selections', error);
      return false;
    }
  }
  function pendingScope() {
    if (!scope || saving.value || !scope.pending) return null;
    return scope;
  }
  async function drainPending(current: AccountScope) {
    while (scope === current && current.pending) {
      const ids = current.pending;
      current.pending = null;
      if (!(await write(current, ids))) break;
    }
  }
  async function retrySave() {
    const current = pendingScope();
    if (!current) return;
    saving.value = true;
    const earlier = [current.filling, writes.get(current.owner)].filter(Boolean);
    if (earlier.length) await Promise.all(earlier);
    await drainPending(current);
    if (scope === current) saving.value = false;
  }
  function save(ids: string[]) {
    if (!scope || status.value !== 'ready') return;
    modifierIds.value = ids;
    scope.pending = ids;
    void retrySave();
  }
  return { modifierIds, status, saving, saveFailed, load, fillEmpty, save, retrySave };
}
export const useAccountModifierPlanStore = defineStore('accountModifierPlan', () => {
  const { $supabase } = useNuxtApp();
  return createAccountModifierPlan(
    computed(() => $supabase.user.id ?? null),
    createModifierPlanRepository(() => $supabase.client),
    readModifierPlanCandidate
  );
});
