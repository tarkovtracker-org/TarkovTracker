// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createObjectiveStackButton,
  focusStackWhenPopupAttached,
  getSeparatingZoom,
  groupObjectiveChips,
  restoreMapFocusAfterPopupClose,
  selectStackedObjective,
  uniqueStackEntries,
  type ObjectiveStackEntry,
} from '@/features/maps/utils/objectiveStack';
afterEach(() => {
  document.body.innerHTML = '';
});
describe('stacked objective popup interactions', () => {
  it('selects the matching popup occurrence after closing the stack', () => {
    const firstControl = { showPopup: vi.fn() };
    const selectedControl = { showPopup: vi.fn() };
    const closeCurrent = vi.fn();
    const entries: ObjectiveStackEntry[] = [
      { objectiveId: 'first', control: firstControl },
      { objectiveId: 'selected', control: selectedControl },
    ];
    selectStackedObjective(entries, 'selected', closeCurrent);
    expect(closeCurrent).toHaveBeenCalledOnce();
    expect(firstControl.showPopup).not.toHaveBeenCalled();
    expect(selectedControl.showPopup).toHaveBeenCalledWith(true);
  });
  it('closes the stack even if a requested entry no longer exists', () => {
    const closeCurrent = vi.fn();
    selectStackedObjective([], 'missing', closeCurrent);
    expect(closeCurrent).toHaveBeenCalledOnce();
  });
  it('focuses the stack immediately when its popup is already attached', () => {
    const onPopupAttach = vi.fn();
    const focusFirstEntry = vi.fn();
    focusStackWhenPopupAttached(true, onPopupAttach, () => true, focusFirstEntry);
    expect(focusFirstEntry).toHaveBeenCalledOnce();
    expect(onPopupAttach).not.toHaveBeenCalled();
  });
  it('waits for popup attachment before focusing the current stack', () => {
    const callbacks: Array<() => void> = [];
    const onPopupAttach = vi.fn((callback: () => void) => callbacks.push(callback));
    const focusFirstEntry = vi.fn();
    focusStackWhenPopupAttached(false, onPopupAttach, () => true, focusFirstEntry);
    expect(onPopupAttach).toHaveBeenCalledOnce();
    callbacks[0]?.();
    expect(focusFirstEntry).toHaveBeenCalledOnce();
    focusStackWhenPopupAttached(false, onPopupAttach, () => false, focusFirstEntry);
    callbacks[1]?.();
    expect(focusFirstEntry).toHaveBeenCalledOnce();
  });
  it('restores focus to the map only when focus is inside the popup', () => {
    const popup = document.createElement('div');
    const popupButton = document.createElement('button');
    const mapSurface = document.createElement('div');
    const unrelatedButton = document.createElement('button');
    mapSurface.tabIndex = 0;
    popup.append(popupButton);
    document.body.append(popup, mapSurface, unrelatedButton);
    popupButton.focus();
    expect(restoreMapFocusAfterPopupClose(popup, mapSurface, document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(mapSurface);
    unrelatedButton.focus();
    expect(restoreMapFocusAfterPopupClose(popup, mapSurface, document.activeElement)).toBe(false);
    expect(document.activeElement).toBe(unrelatedButton);
  });
});
describe('visible objective groups', () => {
  const entry = (objectiveId: string) => ({ objectiveId, control: { showPopup: vi.fn() } });
  it('groups nearby screenspace chips and separates them when zoomed in', () => {
    const first = entry('first');
    const second = entry('second');
    const third = entry('third');
    const projected = (scale: number) =>
      [first, second, third].map((entry, index) => ({ point: { x: index * scale, y: 0 }, entry }));
    expect(groupObjectiveChips(projected(20), 30)).toEqual([[first, second], [third]]);
    expect(groupObjectiveChips(projected(31), 30)).toEqual([[first], [second], [third]]);
  });
  it('counts each objective once without changing the active occurrence', () => {
    const first = entry('first');
    const second = entry('second');
    expect(uniqueStackEntries([first, entry('first'), second])).toEqual([first, second]);
  });
  it('uses a native button with a visible count, translated name and action', () => {
    const show = vi.fn();
    const button = createObjectiveStackButton(3, '3 objectives here', show);
    document.body.append(button);
    button.focus();
    expect(document.activeElement).toBe(button);
    expect(button.tagName).toBe('BUTTON');
    expect(button.textContent).toBe('3');
    expect(button.getAttribute('aria-label')).toBe('3 objectives here');
    button.click();
    expect(show).toHaveBeenCalledOnce();
  });
});
describe('getSeparatingZoom', () => {
  const target = { x: 100, y: 100 };
  const levels = { zoom: 2, minimum: 3, maximum: 6 };
  it.each([
    ['no neighbors', [], 3],
    ['a neighbor the minimum already clears', [{ x: 120, y: 100 }], 3],
    [
      'the nearest of several neighbors',
      [
        { x: 105, y: 100 },
        { x: 100, y: 110 },
      ],
      5,
    ],
    [
      'a neighbor no zoom can clear',
      [
        { x: 101, y: 100 },
        { x: 100, y: 105 },
      ],
      5,
    ],
    ['a neighbor on the same spot', [{ x: 100, y: 100 }], 3],
  ])('handles %s', (_case, neighbors, expected) => {
    expect(getSeparatingZoom(target, neighbors, 40, levels)).toBe(expected);
  });
  it('never exceeds the deepest zoom', () => {
    expect(getSeparatingZoom(target, [], 40, { zoom: 5, minimum: 7, maximum: 6 })).toBe(6);
  });
});
