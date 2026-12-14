import { describe, expect, it } from 'vitest';
import {
  captureTaskListScrollAnchor,
  clampTaskListScrollAnchorOffsetForCard,
  resolvePreservedVisibleTaskCount,
  resolveTaskListScrollAnchorTaskId,
  shouldPreserveLoadedTasks,
  type TaskListCardRect,
} from '@/features/tasks/taskListScrollAnchor';
const rect = (taskId: string, top: number, bottom: number): TaskListCardRect => ({
  bottom,
  taskId,
  top,
});
describe('captureTaskListScrollAnchor', () => {
  it('anchors the first card crossing the line below the fixed header', () => {
    expect(
      captureTaskListScrollAnchor(
        [rect('above', 0, 60), rect('partial', 40, 180), rect('below', 190, 320)],
        64
      )
    ).toEqual({ offsetTop: -24, taskId: 'partial', taskIds: ['above', 'partial', 'below'] });
  });
  it('anchors the first fully visible card when the line is at the viewport top', () => {
    expect(captureTaskListScrollAnchor([rect('a', 10, 100), rect('b', 110, 200)], 0)).toEqual({
      offsetTop: 10,
      taskId: 'a',
      taskIds: ['a', 'b'],
    });
  });
  it('skips collapsed cards and non-finite rects', () => {
    expect(
      captureTaskListScrollAnchor(
        [rect('flat', 0, 0), rect('nan', Number.NaN, 100), rect('seen', 70, 160)],
        64
      )
    ).toEqual({ offsetTop: 6, taskId: 'seen', taskIds: ['flat', 'nan', 'seen'] });
  });
  it('skips a zero-height card below the line', () => {
    expect(
      captureTaskListScrollAnchor([rect('flat', 100, 100), rect('seen', 110, 200)], 64)
    ).toEqual({ offsetTop: 46, taskId: 'seen', taskIds: ['flat', 'seen'] });
  });
  it('returns null for a shallow list scrolled wholly above the line', () => {
    expect(captureTaskListScrollAnchor([rect('a', 0, 40)], 64)).toBeNull();
    expect(captureTaskListScrollAnchor([], 0)).toBeNull();
  });
});
describe('resolveTaskListScrollAnchorTaskId', () => {
  const previous = ['a', 'b', 'c', 'd'];
  it('keeps the anchor when it survives a reorder', () => {
    expect(resolveTaskListScrollAnchorTaskId('b', previous, ['c', 'b', 'a'])).toBe('b');
  });
  it('falls forward to the next surviving neighbour when the anchor is completed away', () => {
    expect(resolveTaskListScrollAnchorTaskId('b', previous, ['a', 'c', 'd'])).toBe('c');
  });
  it('falls backward when no later neighbour survives', () => {
    expect(resolveTaskListScrollAnchorTaskId('c', previous, ['a', 'b'])).toBe('b');
  });
  it('returns null when the anchor was never listed or nothing survives', () => {
    expect(resolveTaskListScrollAnchorTaskId('missing', previous, ['a'])).toBeNull();
    expect(resolveTaskListScrollAnchorTaskId('b', previous, [])).toBeNull();
  });
});
describe('clampTaskListScrollAnchorOffsetForCard', () => {
  // For a negative offset, the extent visible below the anchor line is
  // height + offsetTop; the clamp must leave min(48, height) of it visible.
  const visibleBelowLine = (offsetTop: number, height: number): number =>
    clampTaskListScrollAnchorOffsetForCard(offsetTop, height, true) + height;
  it('clamps a replacement offset so exactly 48px stays below the line', () => {
    expect(clampTaskListScrollAnchorOffsetForCard(-250, 100, true)).toBe(-52);
    expect(visibleBelowLine(-250, 100)).toBe(48);
    expect(clampTaskListScrollAnchorOffsetForCard(-300, 300, true)).toBe(-252);
    expect(visibleBelowLine(-300, 300)).toBe(48);
    expect(visibleBelowLine(-53, 100)).toBe(48);
  });
  it('keeps the whole replacement visible when it is 48px or shorter', () => {
    expect(clampTaskListScrollAnchorOffsetForCard(-250, 30, true)).toBe(0);
    expect(visibleBelowLine(-250, 30)).toBe(30);
    expect(clampTaskListScrollAnchorOffsetForCard(-250, 48, true)).toBe(0);
    expect(clampTaskListScrollAnchorOffsetForCard(-250, 49, true)).toBe(-1);
    expect(visibleBelowLine(-250, 49)).toBe(48);
  });
  it('leaves offsets that already keep the replacement visible unchanged', () => {
    expect(clampTaskListScrollAnchorOffsetForCard(-52, 100, true)).toBe(-52);
    expect(clampTaskListScrollAnchorOffsetForCard(-48, 100, true)).toBe(-48);
    expect(clampTaskListScrollAnchorOffsetForCard(-40, 100, true)).toBe(-40);
    expect(clampTaskListScrollAnchorOffsetForCard(20, 100, true)).toBe(20);
  });
  it('never clamps the anchor card itself or a non-positive height', () => {
    expect(clampTaskListScrollAnchorOffsetForCard(-250, 100, false)).toBe(-250);
    expect(clampTaskListScrollAnchorOffsetForCard(-250, 0, true)).toBe(-250);
  });
});
describe('shouldPreserveLoadedTasks', () => {
  it('preserves only for an unchanged deliberate context', () => {
    expect(shouldPreserveLoadedTasks('available|asc', 'available|asc')).toBe(true);
    expect(shouldPreserveLoadedTasks('available|asc', 'locked|asc')).toBe(false);
  });
  it('never preserves without a supplied context', () => {
    expect(shouldPreserveLoadedTasks(undefined, undefined)).toBe(false);
    expect(shouldPreserveLoadedTasks(undefined, 'available|asc')).toBe(false);
    expect(shouldPreserveLoadedTasks('available|asc', undefined)).toBe(false);
  });
});
describe('resolvePreservedVisibleTaskCount', () => {
  it('keeps loaded batches when progress shrinks the filtered count', () => {
    expect(resolvePreservedVisibleTaskCount(24, 8, 23)).toBe(23);
    expect(resolvePreservedVisibleTaskCount(24, 8, 40)).toBe(24);
  });
  it('keeps at least one batch for shallow lists and grows a short first load', () => {
    expect(resolvePreservedVisibleTaskCount(5, 8, 4)).toBe(4);
    expect(resolvePreservedVisibleTaskCount(5, 8, 30)).toBe(8);
  });
  it('loads nothing for an empty list', () => {
    expect(resolvePreservedVisibleTaskCount(24, 8, 0)).toBe(0);
  });
});
