import type { InjectionKey, Ref } from '#imports';
import type { Task } from '@/types/tarkov';
type MapTaskExpansion = {
  expanded: (id: string) => boolean | undefined;
  toggle: (id: string) => void;
};
export const mapTaskExpansionKey: InjectionKey<MapTaskExpansion> = Symbol('mapTaskExpansion');
export function useMapTaskExpansion(
  tasks: Readonly<Ref<readonly Pick<Task, 'id'>[]>>,
  focusId: Readonly<Ref<string | null>>,
  linkedId: Readonly<Ref<string | undefined>>,
  scope: Readonly<Ref<string | null>>
) {
  const ids = computed(() => {
    const listed = new Set<string>();
    if (!scope.value) return listed;
    for (const task of tasks.value) listed.add(task.id);
    if (focusId.value) listed.add(focusId.value);
    return listed;
  });
  // New batches and newly available quests inherit the last bulk action.
  const defaultExpanded = ref(true);
  const overrides = reactive(new Map<string, boolean>());
  const isOpen = (id: string) => overrides.get(id) ?? defaultExpanded.value;
  const hasExpanded = computed(() => [...ids.value].some(isOpen));
  const setAll = (expanded: boolean) => {
    defaultExpanded.value = expanded;
    overrides.clear();
  };
  const openLink = (id: string | null | undefined) => {
    if (id) overrides.set(id, true);
  };
  watch(scope, () => setAll(true));
  watch(linkedId, openLink);
  watch(focusId, openLink);
  // Only listed cards participate. Hidden sections keep their own local toggles.
  const cards: MapTaskExpansion = {
    expanded: (id) => (ids.value.has(id) ? isOpen(id) : undefined),
    toggle: (id) => overrides.set(id, !isOpen(id)),
  };
  return {
    cards,
    count: computed(() => ids.value.size),
    hasExpanded,
    toggleAll: () => setAll(!hasExpanded.value),
  };
}
