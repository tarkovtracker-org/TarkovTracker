interface UseOverlayFocusTrapOptions {
  containerRef: { value: HTMLElement | null };
  isOverlayMode: { readonly value: boolean };
}
const OVERLAY_FOCUSABLE_SELECTOR =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';
function isHiddenVisibility(element: HTMLElement) {
  const { visibility } = getComputedStyle(element);
  return visibility === 'hidden' || visibility === 'collapse';
}
function isTabCandidate(element: HTMLElement) {
  return (
    element.tabIndex !== -1 &&
    !element.matches('[disabled], input[type="hidden"]') &&
    !element.closest('[hidden], [inert]')
  );
}
function isDisplayedInOverlay(element: HTMLElement, container: HTMLElement) {
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    if (getComputedStyle(node).display === 'none') return false;
    if (node === container) break;
  }
  return true;
}
function isVisibleInOverlay(element: HTMLElement, container: HTMLElement) {
  return !isHiddenVisibility(element) && isDisplayedInOverlay(element, container);
}
export function useOverlayFocusTrap({ containerRef, isOverlayMode }: UseOverlayFocusTrapOptions): {
  restoreTriggerFocus: () => void;
  trapFocus: (event: KeyboardEvent) => void;
} {
  const triggerElement = ref<HTMLElement | null>(null);
  const getFocusableElements = (): HTMLElement[] => {
    const container = containerRef.value;
    if (!container) return [];
    return Array.from(container.querySelectorAll<HTMLElement>(OVERLAY_FOCUSABLE_SELECTOR)).filter(
      (element) => isTabCandidate(element) && isVisibleInOverlay(element, container)
    );
  };
  const focusContainer = async () => {
    await nextTick();
    containerRef.value?.focus({ preventScroll: true });
  };
  const storeTriggerElement = () => {
    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement && !containerRef.value?.contains(activeElement)) {
      triggerElement.value = activeElement;
    }
  };
  const restoreTriggerFocus = () => {
    const trigger = triggerElement.value;
    if (!trigger || !document.contains(trigger)) return;
    trigger.focus({ preventScroll: true });
  };
  /** Focus leaves the trap from one edge and wraps to the other, in the Tab direction. */
  const tabWrapEdges = (focusable: HTMLElement[], backwards: boolean) => {
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    return backwards ? { from: first, to: last } : { from: last, to: first };
  };
  const wrapFocusAtEdge = (event: KeyboardEvent, focusable: HTMLElement[]) => {
    const { from, to } = tabWrapEdges(focusable, event.shiftKey);
    const activeElement = document.activeElement;
    if (!to || (activeElement !== from && activeElement !== containerRef.value)) return;
    event.preventDefault();
    to.focus({ preventScroll: true });
  };
  const holdFocusOnContainer = (event: KeyboardEvent) => {
    event.preventDefault();
    containerRef.value?.focus({ preventScroll: true });
  };
  const trapFocus = (event: KeyboardEvent) => {
    if (!isOverlayMode.value || event.key !== 'Tab') return;
    const focusable = getFocusableElements();
    if (focusable.length === 0) return holdFocusOnContainer(event);
    wrapFocusAtEdge(event, focusable);
  };
  onMounted(() => {
    storeTriggerElement();
    if (!isOverlayMode.value) return;
    void focusContainer();
  });
  watch(
    () => isOverlayMode.value,
    (isOverlay, wasOverlay) => {
      if (!isOverlay || wasOverlay) return;
      storeTriggerElement();
      void focusContainer();
    }
  );
  return {
    restoreTriggerFocus,
    trapFocus,
  };
}
