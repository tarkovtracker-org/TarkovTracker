export type ObjectivePopupControl = {
  showPopup: (pinned: boolean, entries?: ObjectiveStackEntry[]) => void;
};
export type ObjectiveStackEntry = {
  objectiveId: string;
  control: ObjectivePopupControl;
  floorLabel?: string;
};
export const selectStackedObjective = (
  entries: ObjectiveStackEntry[],
  objectiveId: string,
  closeCurrent: () => void
): void => {
  const selected = entries.find((entry) => entry.objectiveId === objectiveId);
  closeCurrent();
  selected?.control.showPopup(true);
};
export const focusStackWhenPopupAttached = (
  popupIsOpen: boolean,
  onPopupAttach: (focus: () => void) => void,
  isCurrent: () => boolean,
  focusFirstEntry: () => void
): void => {
  const focusIfCurrent = () => {
    if (isCurrent()) focusFirstEntry();
  };
  if (popupIsOpen) focusIfCurrent();
  else onPopupAttach(focusIfCurrent);
};
export const restoreMapFocusAfterPopupClose = (
  popupElement: HTMLElement | null,
  mapSurface: HTMLElement | null,
  activeElement: Element | null
): boolean => {
  if (!popupElement?.contains(activeElement) || !mapSurface) return false;
  mapSurface.focus({ preventScroll: true });
  return true;
};
/** Group close chip centers around a real objective, without chaining across the map. */
export function groupObjectiveChips<T extends ObjectiveStackEntry>(
  candidates: { point: { x: number; y: number }; entry: T }[],
  distance: number
): T[][] {
  const groups: { point: { x: number; y: number }; entries: T[] }[] = [];
  for (const { point, entry } of candidates) {
    const group = groups.find(
      ({ point: anchor }) => Math.hypot(anchor.x - point.x, anchor.y - point.y) < distance
    );
    if (group) group.entries.push(entry);
    else groups.push({ point, entries: [entry] });
  }
  return groups.map(({ entries }) => entries);
}
export function uniqueStackEntries<T extends ObjectiveStackEntry>(entries: T[]): T[] {
  const seen = new Set<string>();
  return entries.filter(({ objectiveId }) => {
    if (seen.has(objectiveId)) return false;
    seen.add(objectiveId);
    return true;
  });
}
export function createObjectiveStackButton(
  count: number,
  label: string,
  onSelect: () => void
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className =
    'map-objective-stack-button border-line bg-surface-900 text-surface-100 focus-visible:ring-primary-500 flex size-full cursor-pointer items-center justify-center rounded-full border-2 text-xs font-bold shadow-md focus-visible:ring-2';
  button.textContent = String(count);
  button.setAttribute('aria-label', label);
  button.addEventListener('click', onSelect);
  return button;
}
