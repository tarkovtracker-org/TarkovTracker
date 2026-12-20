import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAP_INPUT,
  getWheelAction,
  normalizeMapInput,
} from '@/features/maps/utils/mapInput';
const wheel = (overrides: Partial<WheelEvent> = {}) => ({
  deltaY: 100,
  shiftKey: false,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...overrides,
});
describe('map input preferences', () => {
  it('preserves default zoom and floor gestures without capturing plain or meta scroll', () => {
    expect(getWheelAction(wheel(), true, DEFAULT_MAP_INPUT)).toBeUndefined();
    expect(getWheelAction(wheel({ shiftKey: true, ctrlKey: true }), true, DEFAULT_MAP_INPUT)).toBe(
      'zoom'
    );
    expect(
      getWheelAction(wheel({ shiftKey: true, metaKey: true }), true, DEFAULT_MAP_INPUT)
    ).toBeUndefined();
    expect(getWheelAction(wheel({ ctrlKey: true }), true, DEFAULT_MAP_INPUT)).toBe('floor');
    expect(getWheelAction(wheel({ ctrlKey: true }), false, DEFAULT_MAP_INPUT)).toBeUndefined();
  });
  it('supports unmodified scroll, a re-bound floor gesture, and disabling either', () => {
    const prefs = normalizeMapInput({ wheelZoom: 'scroll', wheelFloor: 'alt' });
    expect(getWheelAction(wheel(), true, prefs)).toBe('zoom');
    expect(getWheelAction(wheel({ deltaY: 0, deltaX: 100 }), true, prefs)).toBeUndefined();
    expect(getWheelAction(wheel({ ctrlKey: true }), true, prefs)).toBeUndefined();
    expect(getWheelAction(wheel({ altKey: true }), true, prefs)).toBe('floor');
    expect(getWheelAction(wheel(), true, { ...prefs, wheelZoom: 'off' })).toBeUndefined();
    expect(
      getWheelAction(wheel({ altKey: true }), true, { ...prefs, wheelFloor: 'off' })
    ).toBeUndefined();
  });
  it('normalizes missing, malformed and conflicting stored values', () => {
    expect(normalizeMapInput()).toEqual(DEFAULT_MAP_INPUT);
    expect(
      normalizeMapInput(
        JSON.parse(
          '{"wheelZoom":"bad","wheelFloor":"scroll","scrollHint":"bad","doubleClickZoom":0}'
        )
      )
    ).toEqual(DEFAULT_MAP_INPUT);
    expect(
      normalizeMapInput({ wheelZoom: 'ctrl', wheelFloor: 'ctrl', doubleClickZoom: false })
    ).toEqual({
      ...DEFAULT_MAP_INPUT,
      wheelZoom: 'ctrl',
      wheelFloor: 'off',
      doubleClickZoom: false,
    });
  });
});
