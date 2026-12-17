import { afterEach, describe, expect, it } from 'vitest';
import {
  getSentinelSkipReason,
  isBeyondPreloadRange,
  isWithinScrollTriggerBudget,
  parseRootMarginPx,
} from '@/utils/infiniteScroll';
const createClientRects = (rects: DOMRect[]): DOMRectList =>
  Object.assign(rects, { item: (index: number) => rects[index] ?? null });
describe('infiniteScroll helpers', () => {
  const mounted: HTMLElement[] = [];
  afterEach(() => {
    for (const element of mounted.splice(0)) element.remove();
  });
  it.each([
    ['700px', 700],
    ['250px 0px', 250],
    ['0px', 1500],
    ['auto', 1500],
    ['', 1500],
  ])('reads the %s root margin as %ipx', (rootMargin, expected) => {
    expect(parseRootMarginPx(rootMargin)).toBe(expected);
  });
  it('defers sentinels at or past the preload edge', () => {
    expect(isBeyondPreloadRange(899, 800, 100)).toBe(false);
    expect(isBeyondPreloadRange(900, 800, 100)).toBe(true);
  });
  it('caps chained batches only for scroll-triggered checks', () => {
    expect(isWithinScrollTriggerBudget(false, 5, 1)).toBe(true);
    expect(isWithinScrollTriggerBudget(true, 0, 1)).toBe(true);
    expect(isWithinScrollTriggerBudget(true, 1, 1)).toBe(false);
  });
  it('explains why a sentinel cannot be measured', () => {
    const sentinel = document.createElement('div');
    sentinel.getClientRects = () => createClientRects([new DOMRect(0, 0, 10, 10)]);
    expect(getSentinelSkipReason(null)).toBe('missing-sentinel');
    expect(getSentinelSkipReason(sentinel)).toBe('sentinel-without-layout');
    document.body.append(sentinel);
    mounted.push(sentinel);
    expect(getSentinelSkipReason(sentinel)).toBeNull();
    sentinel.getClientRects = () => createClientRects([]);
    expect(getSentinelSkipReason(sentinel)).toBe('sentinel-without-layout');
  });
});
