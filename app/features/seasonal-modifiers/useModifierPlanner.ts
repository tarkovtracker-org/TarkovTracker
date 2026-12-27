import { useEventListener } from '@vueuse/core';
import {
  readLocalModifierPlan,
  writeGuestModifierPlan,
} from '@/features/seasonal-modifiers/modifierPlanStorage';
import {
  conflictingPairs,
  lowestNetCost,
  lowestNetCostWith,
  netCostOf,
  suggestPicks,
  type ModifierDisplay,
} from '@/features/seasonal-modifiers/planner';
import { logger } from '@/utils/logger';
import { seasonTwoModifiersStorageKey } from '@/utils/storageKeys';
import type { useAccountModifierPlanStore } from '@/features/seasonal-modifiers/accountModifierPlan';
type AccountPlan = Pick<
  ReturnType<typeof useAccountModifierPlanStore>,
  'modifierIds' | 'status' | 'saving' | 'saveFailed' | 'load' | 'save' | 'retrySave'
>;
/** Why a pick was refused: it is incompatible with current picks, or leaves no valid balance. */
type BlockedReason = { conflicts: string[] } | { attempted: number; minimum: number };
type BlockedPick = BlockedReason & { id: string };
export type BlockedMessage = BlockedReason & { name: string };
export function useModifierPlanner(
  items: ComputedRef<ModifierDisplay[]>,
  userId: Readonly<Ref<string | null>>,
  account: AccountPlan
) {
  const sharedIds = shallowRef<string[] | null>(null);
  const guestIds = shallowRef<string[]>([]);
  const guestSaveFailed = ref(false);
  const selectedIds = computed(
    () => new Set(sharedIds.value ?? (userId.value ? account.modifierIds : guestIds.value))
  );
  // A shared build is never saved, so the user's own plan state must not hide or annotate it.
  const planOwner = computed(() => (sharedIds.value ? null : userId.value));
  const status = computed(() => (planOwner.value ? account.status : 'ready'));
  const saving = computed(() => !!planOwner.value && account.saving);
  const saveFailed = computed(() => {
    if (sharedIds.value) return false;
    return userId.value ? account.saveFailed : guestSaveFailed.value;
  });
  const picked = computed(() => items.value.filter((item) => selectedIds.value.has(item.id)));
  const selected = computed(() => new Set(picked.value.map((item) => item.id)));
  const pickedConflicts = (item: ModifierDisplay) =>
    picked.value.filter((other) => item.excludes?.includes(other.id)).map((other) => other.id);
  const available = computed(() =>
    items.value.filter((item) => !selected.value.has(item.id) && !pickedConflicts(item).length)
  );
  const conflicts = computed(() => conflictingPairs(picked.value));
  const spent = computed(() => netCostOf(picked.value.filter((item) => item.netCost > 0)));
  const earned = computed(() => -netCostOf(picked.value.filter((item) => item.netCost < 0)));
  const net = computed(() => spent.value - earned.value);
  const floor = computed(() => lowestNetCost(net.value, available.value));
  const suggestion = computed(() => suggestPicks(net.value, available.value));
  function blockedReason(item: ModifierDisplay): BlockedPick | null {
    const incompatible = pickedConflicts(item);
    if (incompatible.length) return { id: item.id, conflicts: incompatible };
    const minimum = lowestNetCostWith(item, net.value, available.value);
    // A saved plan can already be out of reach; still allow the drawbacks that help repair it.
    if (minimum <= Math.max(floor.value, 0)) return null;
    return { id: item.id, attempted: net.value + item.netCost, minimum };
  }
  const blockedIds = computed(
    () =>
      new Set(
        items.value
          .filter((item) => !selected.value.has(item.id) && blockedReason(item))
          .map((item) => item.id)
      )
  );
  // Only ids are stored; names are read from the current items so a language switch updates them.
  const blockedPick = ref<BlockedPick | null>(null);
  watch(sharedIds, () => {
    blockedPick.value = null;
  });
  const nameOf = (id: string) => items.value.find((item) => item.id === id)?.name;
  const blocked = computed((): BlockedMessage | null => {
    const pick = blockedPick.value;
    const name = pick && nameOf(pick.id);
    if (!pick || !name) return null;
    if ('conflicts' in pick)
      return { name, conflicts: pick.conflicts.map((id) => nameOf(id) ?? id) };
    return { name, attempted: pick.attempted, minimum: pick.minimum };
  });
  function restoreGuest() {
    guestIds.value = readLocalModifierPlan();
    guestSaveFailed.value = false;
    blockedPick.value = null;
  }
  onMounted(() => {
    watch(
      userId,
      (owner) => {
        blockedPick.value = null;
        if (owner) void account.load();
        else restoreGuest();
      },
      { immediate: true, flush: 'sync' }
    );
  });
  useEventListener('storage', (event) => {
    if (userId.value || guestSaveFailed.value) return;
    if (event.key === seasonTwoModifiersStorageKey(null) || event.key === null) restoreGuest();
  });
  function saveGuest(ids: string[]) {
    guestIds.value = ids;
    try {
      writeGuestModifierPlan(ids);
      guestSaveFailed.value = false;
    } catch (error) {
      guestSaveFailed.value = true;
      logger.warn('[ModifierPlanner] Could not save modifier selections', error);
    }
  }
  function saveSelection(ids: Set<string>) {
    if (sharedIds.value !== null) {
      sharedIds.value = [...ids];
      return;
    }
    if (userId.value) account.save([...ids]);
    else saveGuest([...ids]);
  }
  function retrySave() {
    if (userId.value) void account.retrySave();
    else saveGuest(guestIds.value);
  }
  function toggle(item: ModifierDisplay, event: Event) {
    blockedPick.value = null;
    const next = new Set(selectedIds.value);
    if (next.delete(item.id)) {
      saveSelection(next);
      return;
    }
    const reason = blockedReason(item);
    if (reason) {
      (event.target as HTMLInputElement).checked = false;
      blockedPick.value = reason;
      return;
    }
    next.add(item.id);
    saveSelection(next);
  }
  function clear() {
    saveSelection(new Set());
    blockedPick.value = null;
  }
  function applySuggestion() {
    const additions = suggestion.value.additions.map((item) => item.id);
    saveSelection(new Set([...selectedIds.value, ...additions]));
    blockedPick.value = null;
  }
  return {
    sharedIds,
    selected,
    spent,
    earned,
    net,
    conflicts,
    suggestion,
    blocked,
    blockedIds,
    status,
    saving,
    saveFailed,
    reloadPlan: account.load,
    retrySave,
    toggle,
    clear,
    applySuggestion,
  };
}
