import { useStorage } from '@vueuse/core';
import { STORAGE_KEYS } from '@/utils/storageKeys';
const isGroupId = (value: unknown): value is string =>
  typeof value === 'string' && /^(perks|drawbacks):[a-z0-9_]+$/.test(value);
function readGroups(raw: string): string[] {
  try {
    const stored: unknown = JSON.parse(raw);
    return Array.isArray(stored) ? stored.filter(isGroupId) : [];
  } catch {
    return [];
  }
}
/** Browser-local list of collapsed planner groups, stored as `${side}:${group}`. */
export function useCollapsedGroups() {
  const stored = useStorage<string[]>(STORAGE_KEYS.modifiersCollapsedGroups, [], undefined, {
    flush: 'sync',
    shallow: true,
    writeDefaults: false,
    // Its echo event briefly pauses saving, which would drop a second quick toggle.
    listenToStorageChanges: false,
    serializer: { read: readGroups, write: JSON.stringify },
    onError: () => {},
  });
  const collapsed = computed<ReadonlySet<string>>(() => new Set(stored.value));
  function toggle(id: string) {
    const next = new Set(stored.value);
    if (!next.delete(id)) next.add(id);
    stored.value = [...next];
  }
  return { collapsed, toggle };
}
