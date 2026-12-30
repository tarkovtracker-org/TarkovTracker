import { storylineObjectiveInputId } from '@/features/storyline/objectiveInputId';
import { preferredScrollBehavior } from '@/utils/motion';
import { getQueryString } from '@/utils/routeHelpers';
import type { Ref } from '#imports';
const FOCUS_CLASSES = ['ring-2', 'ring-primary-400', 'ring-offset-2', 'ring-offset-surface-950'];
const DISMISS_EVENTS = ['pointerdown', 'keydown'] as const;
const objectiveElement = (chapterId: string, objectiveId: string | undefined) => {
  if (!objectiveId) return null;
  const input = document.getElementById(storylineObjectiveInputId(chapterId, objectiveId));
  return input?.closest<HTMLElement>('[data-storyline-objective]') ?? input?.parentElement ?? null;
};
const focusTarget = (chapterId: string, objectiveId: string | undefined) =>
  objectiveElement(chapterId, objectiveId) ??
  document.getElementById(`storyline-chapter-${chapterId}`);
const highlight = (element: HTMLElement) => {
  element.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'center' });
  element.classList.add(...FOCUS_CLASSES);
};
/**
 * Deep links such as `/storyline?chapter=tour&objective=<id>` (used by locked trader cards)
 * scroll to and highlight the objective until the user interacts, then drop the query.
 */
export function useStorylineRouteFocus(chapterCount: Ref<number>) {
  if (!import.meta.client) return;
  const route = useRoute();
  const router = useRouter();
  let focused: HTMLElement | null = null;
  const clearFocus = () => {
    for (const event of DISMISS_EVENTS) window.removeEventListener(event, clearFocus, true);
    focused?.classList.remove(...FOCUS_CLASSES);
    focused = null;
  };
  const focusFromRoute = (chapterId: string, objectiveId: string | undefined) => {
    const target = focusTarget(chapterId, objectiveId);
    if (!target) return;
    clearFocus();
    highlight(target);
    focused = target;
    for (const event of DISMISS_EVENTS) window.addEventListener(event, clearFocus, true);
    const nextQuery = { ...route.query };
    delete nextQuery.chapter;
    delete nextQuery.objective;
    router.replace({ hash: route.hash, path: route.path, query: nextQuery });
  };
  watch(
    [() => route.query.chapter, () => route.query.objective, chapterCount],
    async ([chapter, objective, count], _, onCleanup) => {
      const chapterId = getQueryString(chapter);
      if (!chapterId || count === 0) return;
      const objectiveId = getQueryString(objective);
      let cancelled = false;
      onCleanup(() => {
        cancelled = true;
      });
      await nextTick();
      if (cancelled) return;
      focusFromRoute(chapterId, objectiveId);
    },
    { immediate: true, flush: 'sync' }
  );
  watch(chapterCount, (count) => {
    if (count === 0) clearFocus();
  });
  onBeforeUnmount(clearFocus);
}
