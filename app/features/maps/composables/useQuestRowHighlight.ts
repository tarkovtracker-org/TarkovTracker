/**
 * Which quest in the map's quest list is under the pointer or has keyboard focus (#920). The two
 * are tracked apart, so moving the mouse off one row does not drop the highlight of the row that
 * still has focus.
 */
export function useQuestRowHighlight(
  /** Quests that can be highlighted now: shown on the map and drawn in their own color. */
  taskIds: () => string[],
  report: (taskId: string | null) => void
) {
  const pointerTaskId = ref<string | null>(null);
  const focusTaskId = ref<string | null>(null);
  const reportCurrent = () => report(pointerTaskId.value ?? focusTaskId.value);
  const setTracked = (tracked: Ref<string | null>, taskId: string | null) => {
    const next = taskId !== null && taskIds().includes(taskId) ? taskId : null;
    if (tracked.value === next) return;
    tracked.value = next;
    reportCurrent();
  };
  const setPointer = (taskId: string | null) => setTracked(pointerTaskId, taskId);
  const setFocus = (taskId: string | null) => setTracked(focusTaskId, taskId);
  // A quest that is hidden or filtered out may never fire mouseleave or blur, so forget it;
  // otherwise it would light up again when the quest returns.
  watch(taskIds, () => {
    setPointer(pointerTaskId.value);
    setFocus(focusTaskId.value);
  });
  // An unmounted list (closing the panel) never fires mouseleave or blur either.
  onScopeDispose(() => {
    setPointer(null);
    setFocus(null);
  });
  return { setPointer, setFocus };
}
