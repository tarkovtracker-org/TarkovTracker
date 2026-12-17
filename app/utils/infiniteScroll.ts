const DEFAULT_PRELOAD_MARGIN_PX = 1500;
export type SentinelSkipReason = 'missing-sentinel' | 'missing-window' | 'sentinel-without-layout';
/** Leading pixel value of an observer root margin; zero or unparsable margins use 1500px. */
export const parseRootMarginPx = (rootMargin: string): number =>
  parseInt(rootMargin) || DEFAULT_PRELOAD_MARGIN_PX;
export const isBeyondPreloadRange = (
  rectTop: number,
  viewportHeight: number,
  marginPx: number
): boolean => rectTop >= viewportHeight + marginPx;
// Suspense can mount the list in a detached tree. Its zero bounding rect is
// not evidence that the sentinel is near the viewport; wait for real layout.
const hasRenderedLayout = (element: HTMLElement): boolean =>
  element.isConnected && element.getClientRects().length > 0;
/** Why a sentinel cannot be measured yet, or null once it has a layout box. */
export const getSentinelSkipReason = (sentinel: HTMLElement | null): SentinelSkipReason | null => {
  if (!sentinel) return 'missing-sentinel';
  if (typeof window === 'undefined') return 'missing-window';
  if (!hasRenderedLayout(sentinel)) return 'sentinel-without-layout';
  return null;
};
/** Scroll-triggered checks chain at most `maxPerTrigger` batches; other checks are unbounded here. */
export const isWithinScrollTriggerBudget = (
  scrollTriggered: boolean,
  autoLoadCount: number,
  maxPerTrigger: number
): boolean => !scrollTriggered || autoLoadCount < maxPerTrigger;
