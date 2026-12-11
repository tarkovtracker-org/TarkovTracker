import { describe, expect, it } from 'vitest';
import {
  captureTaskListScrollAnchor,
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
