import type { ComputedRef } from '#imports';
type ComputedRefLike<T> = Readonly<{ value: T }>;
type TaskCardExpansionInputs = {
  taskId: () => string;
  onMapView: ComputedRefLike<boolean>;
  collapsedMapTasks?: Set<string>;
  collapseByDefault: () => boolean;
  hideTaskRewards: () => boolean;
  routeTaskId: () => string | undefined;
};
export type UseTaskCardExpansionReturn = {
  rewardsHidden: ComputedRef<boolean>;
  taskExpanded: ComputedRef<boolean>;
  toggleTaskVisibility: () => void;
};
export function useTaskCardExpansion({
  taskId,
  onMapView,
  collapsedMapTasks,
  collapseByDefault,
  hideTaskRewards,
  routeTaskId,
}: TaskCardExpansionInputs): UseTaskCardExpansionReturn {
  const taskToggle = ref(true);
  const isDeepLinkedTask = computed(() => routeTaskId() === taskId());
  const rewardsHidden = computed(() => hideTaskRewards());
  watch(
    () => !onMapView.value && collapseByDefault(),
    (collapse) => {
      taskToggle.value = !(collapse && !isDeepLinkedTask.value);
    },
    { immediate: true }
  );
  watch(isDeepLinkedTask, (linked) => {
    if (linked) taskToggle.value = true;
  });
  const mapCards = computed(() => (onMapView.value ? collapsedMapTasks : undefined));
  const taskExpanded = computed(() =>
    mapCards.value ? !mapCards.value.has(taskId()) : taskToggle.value
  );
  const toggleTaskVisibility = () => {
    const cards = mapCards.value;
    if (!cards) {
      taskToggle.value = !taskToggle.value;
      return;
    }
    if (taskExpanded.value) cards.add(taskId());
    else cards.delete(taskId());
  };
  return { rewardsHidden, taskExpanded, toggleTaskVisibility };
}
