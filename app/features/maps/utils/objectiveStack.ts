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
/**
 * The lowest zoom, from `minimum` up, that moves `target` clear of every neighbor. Points are in
 * pixels at `zoom`, and each zoom level doubles their distance. Neighbors that would still overlap
 * at `maximum` are ignored, because no zoom can separate them.
 */
export function getSeparatingZoom(
  target: { x: number; y: number },
  neighbors: { x: number; y: number }[],
  distance: number,
  { zoom, minimum, maximum }: { zoom: number; minimum: number; maximum: number }
): number {
  const needed = neighbors
    .map(({ x, y }) => zoom + Math.log2(distance / Math.hypot(x - target.x, y - target.y)))
    .filter((level) => level <= maximum);
  return Math.min(maximum, Math.max(minimum, ...needed));
}
export function uniqueStackEntries<T extends ObjectiveStackEntry>(entries: T[]): T[] {
  const seen = new Set<string>();
  return entries.filter(({ objectiveId }) => {
    if (seen.has(objectiveId)) return false;
    seen.add(objectiveId);
    return true;
  });
}
/** Heading for objectives that share a place, saying how many are storyline steps. */
export function describeStack(
  count: number,
  storyCount: number
): [key: string, args: Record<string, number>] {
  if (storyCount === 0) return ['maps.tooltip.stacked_objectives', { count }];
  if (storyCount === count) return ['maps.story.cluster', { count }];
  return ['maps.story.cluster_mixed', { count, story: storyCount }];
}
const STACK_BUTTON_CLASS =
  'map-objective-stack-button bg-surface-900 focus-visible:ring-primary-400 flex size-full cursor-pointer items-center justify-center rounded-full border-2 text-xs font-bold shadow-md focus-visible:ring-2';
/**
 * A numbered marker. A cluster of storyline steps only also carries a star, so color is not its
 * only sign, and `storySteps` names the steps on hover and to screen readers.
 */
export function createObjectiveStackButton(
  count: number,
  label: string,
  onSelect: () => void,
  storySteps: string[] = []
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  const isStoryCluster = storySteps.length === count;
  const skin = isStoryCluster
    ? 'border-warning-400 text-warning-200'
    : 'border-line text-surface-100';
  button.className = `${STACK_BUTTON_CLASS} ${skin}`;
  button.textContent = isStoryCluster ? `✦${count}` : String(count);
  button.title = [label, ...storySteps].join('\n');
  button.setAttribute('aria-label', [label, ...storySteps].join('. '));
  button.addEventListener('click', onSelect);
  return button;
}
