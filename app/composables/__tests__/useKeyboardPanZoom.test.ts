// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  focusedElementWithin,
  keyboardFrameDelta,
  keyboardFrameElapsed,
  matchesShortcutLetter,
  readPanZoomKey,
  resolvePanZoomDirections,
  stepKeyboardZoom,
  stepPanAxis,
  useKeyboardPanZoom,
  type KeyboardPanZoomOptions,
  type PanZoomKey,
} from '@/composables/useKeyboardPanZoom';
const PRINTED_KEYS: Array<[string, PanZoomKey]> = [
  ['w', 'up'],
  ['ArrowUp', 'up'],
  ['s', 'down'],
  ['ArrowDown', 'down'],
  ['a', 'left'],
  ['ArrowLeft', 'left'],
  ['d', 'right'],
  ['ArrowRight', 'right'],
  ['e', 'zoom-in'],
  ['q', 'zoom-out'],
];
const PHYSICAL_KEYS: Array<[string, PanZoomKey]> = [
  ['KeyW', 'up'],
  ['KeyS', 'down'],
  ['KeyA', 'left'],
  ['KeyD', 'right'],
  ['KeyE', 'zoom-in'],
  ['KeyQ', 'zoom-out'],
];
const PROTOTYPE_NAMES = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf'];
describe('readPanZoomKey', () => {
  it.each(PRINTED_KEYS)('reads the printed key %s as %s in either mode', (key, expected) => {
    expect(readPanZoomKey({ key, code: '' }, 'key')).toBe(expected);
    expect(readPanZoomKey({ key: key.toUpperCase(), code: '' }, 'key-or-code')).toBe(expected);
  });
  it.each(PHYSICAL_KEYS)('falls back to the physical key %s only when asked', (code, expected) => {
    expect(readPanZoomKey({ key: 'ц', code }, 'key-or-code')).toBe(expected);
    expect(readPanZoomKey({ key: 'ц', code }, 'key')).toBeNull();
  });
  it('prefers the printed key over the physical key', () => {
    expect(readPanZoomKey({ key: 'd', code: 'KeyA' }, 'key-or-code')).toBe('right');
  });
  it('matches physical key codes exactly', () => {
    expect(readPanZoomKey({ key: 'ц', code: 'keyw' }, 'key-or-code')).toBeNull();
  });
  it.each(PROTOTYPE_NAMES)('never matches the prototype name %s', (name) => {
    expect(readPanZoomKey({ key: name, code: name }, 'key')).toBeNull();
    expect(readPanZoomKey({ key: name, code: name }, 'key-or-code')).toBeNull();
  });
  it('ignores other keys', () => {
    expect(readPanZoomKey({ key: 'x', code: 'KeyX' }, 'key-or-code')).toBeNull();
  });
});
describe('matchesShortcutLetter', () => {
  it('reads printed letters without case in either mode', () => {
    expect(matchesShortcutLetter({ key: 'R', code: '' }, 'r', 'key')).toBe(true);
    expect(matchesShortcutLetter({ key: 'r', code: '' }, 'r', 'key-or-code')).toBe(true);
  });
  it('reads the physical key, without case, only when asked', () => {
    expect(matchesShortcutLetter({ key: 'к', code: 'KeyR' }, 'r', 'key-or-code')).toBe(true);
    expect(matchesShortcutLetter({ key: 'к', code: 'keyr' }, 'r', 'key-or-code')).toBe(true);
    expect(matchesShortcutLetter({ key: 'к', code: 'KeyR' }, 'r', 'key')).toBe(false);
  });
  it('rejects other letters', () => {
    expect(matchesShortcutLetter({ key: 'x', code: 'KeyX' }, 'r', 'key-or-code')).toBe(false);
  });
});
describe('resolvePanZoomDirections', () => {
  it.each([
    [[], { x: 0, y: 0, zoom: 0 }],
    [['up'], { x: 0, y: -1, zoom: 0 }],
    [['down'], { x: 0, y: 1, zoom: 0 }],
    [['left'], { x: -1, y: 0, zoom: 0 }],
    [['right'], { x: 1, y: 0, zoom: 0 }],
    [['zoom-in'], { x: 0, y: 0, zoom: 1 }],
    [['zoom-out'], { x: 0, y: 0, zoom: -1 }],
    [['up', 'down'], { x: 0, y: 0, zoom: 0 }],
    [['left', 'right'], { x: 0, y: 0, zoom: 0 }],
    [['zoom-in', 'zoom-out'], { x: 0, y: 0, zoom: 0 }],
    [['up', 'right', 'zoom-in'], { x: 1, y: -1, zoom: 1 }],
    [['up', 'down', 'left', 'zoom-out'], { x: -1, y: 0, zoom: -1 }],
  ] as Array<[PanZoomKey[], object]>)('resolves %j to %j', (keys, expected) => {
    expect(resolvePanZoomDirections(new Set(keys))).toEqual(expected);
  });
});
describe('keyboard frame math', () => {
  it('counts the first frame as 16 ms and caps later gaps at 48 ms', () => {
    expect(keyboardFrameElapsed(500, 0)).toBe(16);
    expect(keyboardFrameElapsed(510, 500)).toBe(10);
    expect(keyboardFrameElapsed(548, 500)).toBe(48);
    expect(keyboardFrameElapsed(900, 500)).toBe(48);
  });
  it('scales a per-second speed to one frame', () => {
    expect(keyboardFrameDelta(1000, 16)).toBe(16);
    expect(keyboardFrameDelta(225, 48)).toBe(225 * (48 / 1000));
  });
  it('steps one axis by the delta, or not at all when cancelled', () => {
    expect(stepPanAxis(10, -1, 4)).toBe(6);
    expect(stepPanAxis(10, 1, 4)).toBe(14);
    expect(stepPanAxis(10, 1, -4)).toBe(6);
    expect(Object.is(stepPanAxis(-0, 0, 4), -0)).toBe(true);
    expect(stepPanAxis(10, 0, Number.NaN)).toBe(10);
  });
  it('multiplies to zoom in and divides to zoom out, within the limits', () => {
    const step = { factor: 2, min: 0.5, max: 6 };
    expect(stepKeyboardZoom(2, 1, step)).toBe(4);
    expect(stepKeyboardZoom(4, 1, step)).toBe(6);
    expect(stepKeyboardZoom(2, -1, step)).toBe(1);
    expect(stepKeyboardZoom(0.8, -1, step)).toBe(0.5);
    expect(stepKeyboardZoom(2, 0, step)).toBe(2);
  });
});
describe('focusedElementWithin', () => {
  let surface: HTMLElement;
  let child: HTMLButtonElement;
  let outside: HTMLButtonElement;
  beforeEach(() => {
    surface = document.createElement('div');
    surface.tabIndex = 0;
    child = document.createElement('button');
    outside = document.createElement('button');
    surface.append(child);
    document.body.append(surface, outside);
  });
  afterEach(() => {
    surface.remove();
    outside.remove();
  });
  it('returns the surface or a focused element inside it', () => {
    surface.focus();
    expect(focusedElementWithin(surface)).toBe(surface);
    child.focus();
    expect(focusedElementWithin(surface)).toBe(child);
  });
  it('returns null for focus elsewhere or a missing surface', () => {
    outside.focus();
    expect(focusedElementWithin(surface)).toBeNull();
    child.focus();
    expect(focusedElementWithin(null)).toBeNull();
  });
  it('returns null when the focused element is not an HTML element', () => {
    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(null);
    expect(focusedElementWithin(surface)).toBeNull();
  });
});
describe('useKeyboardPanZoom', () => {
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrameId = 1;
  let isActive = true;
  let removeListeners: (() => void) | undefined;
  const runFrame = (timestamp: number) => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => callback(timestamp));
  };
  const keydown = (init: KeyboardEventInit, target: EventTarget = window) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const keyup = (init: KeyboardEventInit) => {
    window.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, ...init }));
  };
  const setup = (overrides: Partial<KeyboardPanZoomOptions> = {}) => {
    const step = vi.fn<KeyboardPanZoomOptions['step']>();
    const onHold = vi.fn();
    const onRelease = vi.fn();
    const controller = useKeyboardPanZoom({
      match: 'key-or-code',
      isActive: () => isActive,
      step,
      shortcuts: [],
      onHold,
      onRelease,
      ...overrides,
    });
    controller.addWindowListeners();
    removeListeners = controller.removeWindowListeners;
    return { controller, onHold, onRelease, step };
  };
  beforeEach(() => {
    frames.clear();
    nextFrameId = 1;
    isActive = true;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      const id = nextFrameId++;
      frames.set(id, callback);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      frames.delete(id);
    });
  });
  afterEach(() => {
    removeListeners?.();
    removeListeners = undefined;
  });
  it('steps once per frame while a key is held: 16 ms first, then the gap capped at 48 ms', () => {
    const { onHold, step } = setup();
    const event = keydown({ key: 'w', code: 'KeyW' });
    expect(event.defaultPrevented).toBe(true);
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(step).not.toHaveBeenCalled();
    runFrame(1000);
    runFrame(1010);
    runFrame(1300);
    expect(step.mock.calls).toEqual([
      [16, { x: 0, y: -1, zoom: 0 }],
      [10, { x: 0, y: -1, zoom: 0 }],
      [48, { x: 0, y: -1, zoom: 0 }],
    ]);
  });
  it('keeps one frame loop for repeats and stops when the last key is released', () => {
    const { onHold, step } = setup();
    keydown({ key: 'a', code: 'KeyA' });
    keydown({ key: 'a', code: 'KeyA', repeat: true });
    keydown({ key: 'q', code: 'KeyQ' });
    expect(onHold).toHaveBeenCalledTimes(3);
    expect(window.requestAnimationFrame).toHaveBeenCalledTimes(1);
    keyup({ key: 'a', code: 'KeyA' });
    runFrame(1000);
    expect(step).toHaveBeenLastCalledWith(16, { x: 0, y: 0, zoom: -1 });
    keyup({ key: 'q', code: 'KeyQ' });
    expect(window.cancelAnimationFrame).toHaveBeenCalledTimes(1);
    expect(frames.size).toBe(0);
    keydown({ key: 'd', code: 'KeyD' });
    runFrame(5000);
    expect(step).toHaveBeenLastCalledWith(16, { x: 1, y: 0, zoom: 0 });
  });
  it.each([
    { first: { key: 'w', code: 'KeyW' }, second: { key: 'ArrowUp', code: 'ArrowUp' } },
    { first: { key: 'ArrowUp' }, second: { key: 'w' } },
    { first: { key: 'ArrowUp', code: 'Numpad8' }, second: { key: 'ArrowUp', code: 'ArrowUp' } },
  ])(
    'keeps panning while another key for the same direction is held ($first.key)',
    ({ first, second }) => {
      const { step } = setup();
      keydown(first);
      keydown(second);
      runFrame(1000);
      expect(step).toHaveBeenCalledExactlyOnceWith(16, { x: 0, y: -1, zoom: 0 });
      keyup(first);
      runFrame(1010);
      expect(step).toHaveBeenLastCalledWith(10, { x: 0, y: -1, zoom: 0 });
      keyup(second);
      expect(frames.size).toBe(0);
    }
  );
  it.each([
    { down: 'KeyW', up: '' },
    { down: 'Unidentified', up: 'KeyW' },
  ])('releases W when the key code changes from "$down" to "$up"', ({ down, up }) => {
    const { step } = setup();
    keydown({ key: 'w', code: down });
    keydown({ key: 'ArrowUp', code: 'ArrowUp' });
    keyup({ key: 'W', code: up });
    runFrame(1000);
    expect(step).toHaveBeenCalledExactlyOnceWith(16, { x: 0, y: -1, zoom: 0 });
    keyup({ key: 'ArrowUp', code: 'ArrowUp' });
    expect(frames.size).toBe(0);
  });
  it('releases the physical key even when the keyboard layout changes', () => {
    setup({ match: 'key' });
    keydown({ key: 'w', code: 'KeyW' });
    expect(frames.size).toBe(1);
    keyup({ key: 'ц', code: 'KeyW' });
    expect(frames.size).toBe(0);
  });
  it('cancels opposite keys held together', () => {
    const { step } = setup();
    keydown({ key: 'ArrowLeft', code: 'ArrowLeft' });
    keydown({ key: 'ArrowRight', code: 'ArrowRight' });
    keydown({ key: 'e', code: 'KeyE' });
    runFrame(1000);
    expect(step).toHaveBeenCalledWith(16, { x: 0, y: 0, zoom: 1 });
  });
  it('ignores unrelated keyups and keeps moving while another key is held', () => {
    const { step } = setup();
    keydown({ key: 'w', code: 'KeyW' });
    keydown({ key: 'd', code: 'KeyD' });
    keyup({ key: 'x', code: 'KeyX' });
    keyup({ key: 'w', code: 'KeyW' });
    runFrame(1000);
    expect(step).toHaveBeenCalledWith(16, { x: 1, y: 0, zoom: 0 });
    expect(window.cancelAnimationFrame).not.toHaveBeenCalled();
  });
  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Alt', { altKey: true }],
    ['Meta', { metaKey: true }],
  ])('leaves %s combinations to the browser', (_name, modifier) => {
    const { onHold } = setup();
    const event = keydown({ key: 'w', code: 'KeyW', ...modifier });
    expect(event.defaultPrevented).toBe(false);
    expect(onHold).not.toHaveBeenCalled();
    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
  });
  it('still moves with Shift held', () => {
    const { step } = setup();
    expect(keydown({ key: 'W', code: 'KeyW', shiftKey: true }).defaultPrevented).toBe(true);
    runFrame(1000);
    expect(step).toHaveBeenCalledWith(16, { x: 0, y: -1, zoom: 0 });
  });
  it('leaves keys typed into text fields alone', () => {
    const { onHold } = setup();
    const input = document.createElement('input');
    document.body.append(input);
    try {
      expect(keydown({ key: 'w', code: 'KeyW' }, input).defaultPrevented).toBe(false);
      expect(onHold).not.toHaveBeenCalled();
    } finally {
      input.remove();
    }
  });
  it('ignores keys while the surface is inactive', () => {
    isActive = false;
    const { onHold } = setup();
    expect(keydown({ key: 'w', code: 'KeyW' }).defaultPrevented).toBe(false);
    expect(onHold).not.toHaveBeenCalled();
    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
  });
  it('releases held keys, then cancels the loop, when the surface becomes inactive', () => {
    const { onRelease, step } = setup();
    keydown({ key: 'w', code: 'KeyW' });
    runFrame(1000);
    isActive = false;
    runFrame(1016);
    expect(step).toHaveBeenCalledTimes(1);
    expect(onRelease).toHaveBeenCalledTimes(1);
    const [releasedAt] = onRelease.mock.invocationCallOrder;
    const [cancelledAt] = vi.mocked(window.cancelAnimationFrame).mock.invocationCallOrder;
    expect(releasedAt).toBeLessThan(cancelledAt ?? 0);
    expect(frames.size).toBe(0);
    isActive = true;
    keydown({ key: 'd', code: 'KeyD' });
    runFrame(2000);
    expect(step).toHaveBeenLastCalledWith(16, { x: 1, y: 0, zoom: 0 });
  });
  it('only cleans up in a frame queued before the last key was released', () => {
    const { onRelease, step } = setup();
    vi.mocked(window.cancelAnimationFrame).mockImplementation(() => undefined);
    keydown({ key: 'w', code: 'KeyW' });
    keyup({ key: 'w', code: 'KeyW' });
    runFrame(1000);
    expect(step).not.toHaveBeenCalled();
    expect(onRelease).toHaveBeenCalledTimes(1);
  });
  it('releases held keys when the window loses focus', () => {
    const { onRelease, step } = setup();
    keydown({ key: 'w', code: 'KeyW' });
    window.dispatchEvent(new Event('blur'));
    expect(onRelease).toHaveBeenCalledTimes(1);
    expect(frames.size).toBe(0);
    keydown({ key: 'd', code: 'KeyD' });
    runFrame(1000);
    expect(step).toHaveBeenCalledWith(16, { x: 1, y: 0, zoom: 0 });
  });
  it('works without hold and release callbacks', () => {
    const { step } = setup({ onHold: undefined, onRelease: undefined });
    keydown({ key: 'w', code: 'KeyW' });
    window.dispatchEvent(new Event('blur'));
    keydown({ key: 'a', code: 'KeyA' });
    runFrame(1000);
    expect(step).toHaveBeenCalledWith(16, { x: -1, y: 0, zoom: 0 });
  });
  it('stops on request, keeping or clearing the held keys', () => {
    const { controller, step } = setup();
    keydown({ key: 'a', code: 'KeyA' });
    controller.stop();
    expect(frames.size).toBe(0);
    keydown({ key: 'w', code: 'KeyW' });
    runFrame(1000);
    expect(step).toHaveBeenLastCalledWith(16, { x: -1, y: -1, zoom: 0 });
    controller.stop(true);
    keydown({ key: 's', code: 'KeyS' });
    runFrame(2000);
    expect(step).toHaveBeenLastCalledWith(16, { x: 0, y: 1, zoom: 0 });
  });
  it('reads physical keys only in key-or-code mode', () => {
    const { step } = setup({ match: 'key' });
    expect(keydown({ key: 'ц', code: 'KeyW' }).defaultPrevented).toBe(false);
    keydown({ key: 'w', code: 'KeyW' });
    runFrame(1000);
    expect(step).toHaveBeenCalledWith(16, { x: 0, y: -1, zoom: 0 });
  });
  it('runs shortcuts before pan keys: press on every keydown, trigger once per press', () => {
    const press = vi.fn();
    const trigger = vi.fn();
    const { onHold } = setup({ shortcuts: [{ letter: 'r', press, trigger }] });
    expect(keydown({ key: 'r', code: 'KeyR' }).defaultPrevented).toBe(true);
    expect(keydown({ key: 'r', code: 'KeyR', repeat: true }).defaultPrevented).toBe(true);
    expect(press).toHaveBeenCalledTimes(2);
    expect(trigger).toHaveBeenCalledTimes(1);
    expect(onHold).not.toHaveBeenCalled();
    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
  });
  it('runs a shortcut without a press callback, reading printed keys only in key mode', () => {
    const trigger = vi.fn();
    setup({ match: 'key', shortcuts: [{ letter: 'r', trigger }] });
    keydown({ key: 'R', code: 'KeyR' });
    keydown({ key: 'к', code: 'KeyR' });
    expect(trigger).toHaveBeenCalledTimes(1);
  });
  it('lets the first matching shortcut handle the keydown', () => {
    const first = vi.fn();
    const second = vi.fn();
    setup({
      shortcuts: [
        { letter: 'f', trigger: first },
        { letter: 'r', trigger: second },
      ],
    });
    keydown({ key: 'r', code: 'KeyF' });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });
  it('guards shortcuts like pan keys and never falls through to them', () => {
    const press = vi.fn();
    const trigger = vi.fn();
    const { onHold } = setup({ shortcuts: [{ letter: 'w', press, trigger }] });
    expect(keydown({ key: 'w', code: 'KeyW', ctrlKey: true }).defaultPrevented).toBe(false);
    isActive = false;
    expect(keydown({ key: 'w', code: 'KeyW' }).defaultPrevented).toBe(false);
    expect(press).not.toHaveBeenCalled();
    expect(trigger).not.toHaveBeenCalled();
    expect(onHold).not.toHaveBeenCalled();
  });
  it('stops listening once the listeners are removed', () => {
    const { controller, onHold, onRelease } = setup();
    controller.removeWindowListeners();
    keydown({ key: 'w', code: 'KeyW' });
    window.dispatchEvent(new Event('blur'));
    expect(onHold).not.toHaveBeenCalled();
    expect(onRelease).not.toHaveBeenCalled();
  });
});
