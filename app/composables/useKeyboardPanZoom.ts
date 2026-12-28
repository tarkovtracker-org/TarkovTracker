import { isEditableTarget } from '@/utils/editableTarget';
/** A pan or zoom key held down on a keyboard-driven surface such as a map or a graph. */
export type PanZoomKey = 'up' | 'down' | 'left' | 'right' | 'zoom-in' | 'zoom-out';
/** One axis of the held keys: -1, 0 or 1. Holding both opposite keys cancels to 0. */
export type PanZoomAxis = -1 | 0 | 1;
/** Screen directions of the held keys: right on x, down on y and zooming in are 1. */
export interface PanZoomDirections {
  x: PanZoomAxis;
  y: PanZoomAxis;
  zoom: PanZoomAxis;
}
/** One frame of keyboard zoom: zooming in multiplies by `factor`, zooming out divides by it. */
export interface KeyboardZoomStep {
  factor: number;
  min: number;
  max: number;
}
/**
 * How keys are read: `key` uses the printed character only, while `key-or-code` falls back to
 * the physical key (`KeyW`), so the same keys still work on non-Latin keyboard layouts.
 */
export type PanZoomKeyMatch = 'key' | 'key-or-code';
/** A single-letter action such as resetting the view. */
export interface PanZoomShortcut {
  letter: string;
  /** Runs for every accepted keydown, auto-repeats included. */
  press?: () => void;
  /** Runs once per physical press; auto-repeats skip it. */
  trigger: () => void;
}
export interface KeyboardPanZoomOptions {
  match: PanZoomKeyMatch;
  /** Whether keyboard input belongs to the surface; checked for every keydown and frame. */
  isActive: () => boolean;
  /** Moves the view by one animation frame of the held keys. */
  step: (elapsedMs: number, directions: PanZoomDirections) => void;
  /** Checked in order before pan and zoom keys; the first match handles the keydown. */
  shortcuts: readonly PanZoomShortcut[];
  /** Runs for every accepted pan or zoom keydown, auto-repeats included, before it is held. */
  onHold?: () => void;
  /** Runs before the held keys are dropped because the surface lost keyboard input. */
  onRelease?: () => void;
}
type KeyIdentity = Pick<KeyboardEvent, 'key' | 'code'>;
/** A frame without an earlier timestamp counts as one 60 Hz frame. */
const FIRST_FRAME_MS = 16;
/** A longer gap, such as a stalled tab, moves the view at most this far. */
const MAX_FRAME_MS = 48;
const PAN_ZOOM_KEYS: ReadonlyMap<string, PanZoomKey> = new Map([
  ['w', 'up'],
  ['arrowup', 'up'],
  ['s', 'down'],
  ['arrowdown', 'down'],
  ['a', 'left'],
  ['arrowleft', 'left'],
  ['d', 'right'],
  ['arrowright', 'right'],
  ['e', 'zoom-in'],
  ['q', 'zoom-out'],
]);
const PAN_ZOOM_CODES: ReadonlyMap<string, PanZoomKey> = new Map([
  ['KeyW', 'up'],
  ['KeyS', 'down'],
  ['KeyA', 'left'],
  ['KeyD', 'right'],
  ['KeyE', 'zoom-in'],
  ['KeyQ', 'zoom-out'],
]);
const printedKey = (event: KeyIdentity) => event.key.toLowerCase();
const keyIdentity = (event: KeyIdentity): KeyIdentity => ({
  code: event.code === 'Unidentified' ? '' : event.code,
  key: printedKey(event),
});
// Some keyboards report a physical code on only one side of a press.
const sameKey = (a: KeyIdentity, b: KeyIdentity) =>
  a.code && b.code ? a.code === b.code : a.key === b.key;
type PanZoomKeyReader = (event: KeyIdentity) => PanZoomKey | undefined;
type ShortcutMatcher = (event: KeyIdentity, letter: string) => boolean;
const PAN_ZOOM_KEY_READERS: Record<PanZoomKeyMatch, PanZoomKeyReader> = {
  key: (event) => PAN_ZOOM_KEYS.get(printedKey(event)),
  'key-or-code': (event) => PAN_ZOOM_KEYS.get(printedKey(event)) ?? PAN_ZOOM_CODES.get(event.code),
};
const SHORTCUT_MATCHERS: Record<PanZoomKeyMatch, ShortcutMatcher> = {
  key: (event, letter) => printedKey(event) === letter,
  // Shortcut codes compare without case, unlike the exact pan and zoom codes.
  'key-or-code': (event, letter) =>
    printedKey(event) === letter || event.code.toLowerCase() === `key${letter}`,
};
/** The pan or zoom key an event names, or null; names such as `constructor` never match. */
export const readPanZoomKey = (event: KeyIdentity, match: PanZoomKeyMatch): PanZoomKey | null =>
  PAN_ZOOM_KEY_READERS[match](event) ?? null;
/** Whether an event is the shortcut letter, read the way the surface reads its keys. */
export const matchesShortcutLetter = (
  event: KeyIdentity,
  letter: string,
  match: PanZoomKeyMatch
): boolean => SHORTCUT_MATCHERS[match](event, letter);
const axis = (negative: boolean, positive: boolean): PanZoomAxis =>
  (Number(positive) - Number(negative)) as PanZoomAxis;
/** The directions of the held keys; opposite keys held together cancel each other. */
export const resolvePanZoomDirections = (keys: ReadonlySet<PanZoomKey>): PanZoomDirections => ({
  x: axis(keys.has('left'), keys.has('right')),
  y: axis(keys.has('up'), keys.has('down')),
  zoom: axis(keys.has('zoom-out'), keys.has('zoom-in')),
});
/** Milliseconds one frame covers: 16 for the first frame, then the gap, capped at 48. */
export const keyboardFrameElapsed = (timestamp: number, lastTick: number): number =>
  lastTick ? Math.min(MAX_FRAME_MS, timestamp - lastTick) : FIRST_FRAME_MS;
/** The share of a per-second speed that one frame of `elapsedMs` covers. */
export const keyboardFrameDelta = (perSecond: number, elapsedMs: number): number =>
  perSecond * (elapsedMs / 1000);
/** Moves `origin` by `delta` in `direction`; a cancelled axis returns `origin` unchanged. */
export const stepPanAxis = (origin: number, direction: PanZoomAxis, delta: number): number =>
  direction === 0 ? origin : origin + direction * delta;
/** The zoom after one keyboard frame in `direction`, kept within the step's limits. */
export const stepKeyboardZoom = (
  zoom: number,
  direction: PanZoomAxis,
  { factor, min, max }: KeyboardZoomStep
): number => {
  if (direction > 0) return Math.min(max, zoom * factor);
  if (direction < 0) return Math.max(min, zoom / factor);
  return zoom;
};
/** The focused element when focus is on `surface` or inside it, otherwise null. */
export const focusedElementWithin = (surface: HTMLElement | null): HTMLElement | null => {
  const activeElement = document.activeElement;
  if (!(activeElement instanceof HTMLElement)) return null;
  return surface?.contains(activeElement) ? activeElement : null;
};
const hasCommandModifier = (event: KeyboardEvent): boolean =>
  event.metaKey || event.ctrlKey || event.altKey;
/**
 * Pans and zooms a surface once per animation frame while W A S D, the arrow keys, E or Q are
 * held, and runs single-letter shortcuts. Keys typed into text fields, keys with Ctrl, Alt or
 * Meta, and keys pressed while the surface is inactive are left alone. The caller attaches
 * `addWindowListeners` and `removeWindowListeners` in its own lifecycle hooks, so the order of
 * its setup and teardown stays under its control.
 */
export function useKeyboardPanZoom(options: KeyboardPanZoomOptions) {
  // W and ArrowUp can be held independently even though both mean up.
  const heldKeys = new Map<KeyIdentity, PanZoomKey>();
  const findHeldKey = (event: KeyboardEvent) => {
    const identity = keyIdentity(event);
    for (const held of heldKeys.keys()) {
      if (sameKey(held, identity)) return held;
    }
    return identity;
  };
  let directions: PanZoomDirections = { x: 0, y: 0, zoom: 0 };
  const updateDirections = () => {
    directions = resolvePanZoomDirections(new Set(heldKeys.values()));
  };
  let frameId: number | null = null;
  let lastTick = 0;
  const stop = (clearKeys = false) => {
    if (frameId !== null) {
      window.cancelAnimationFrame(frameId);
      frameId = null;
    }
    lastTick = 0;
    if (clearKeys) heldKeys.clear();
  };
  const release = () => {
    options.onRelease?.();
    stop(true);
  };
  const tick = (timestamp: number) => {
    if (!options.isActive() || !heldKeys.size) return release();
    const elapsedMs = keyboardFrameElapsed(timestamp, lastTick);
    lastTick = timestamp;
    options.step(elapsedMs, directions);
    frameId = window.requestAnimationFrame(tick);
  };
  const start = () => {
    if (frameId !== null) return;
    lastTick = 0;
    frameId = window.requestAnimationFrame(tick);
  };
  const acceptsKeydown = (event: KeyboardEvent) =>
    !hasCommandModifier(event) && !isEditableTarget(event.target) && options.isActive();
  const runShortcut = (shortcut: PanZoomShortcut, event: KeyboardEvent) => {
    if (!acceptsKeydown(event)) return;
    event.preventDefault();
    shortcut.press?.();
    if (event.repeat) return;
    shortcut.trigger();
  };
  const hold = (key: PanZoomKey, event: KeyboardEvent) => {
    if (!acceptsKeydown(event)) return;
    event.preventDefault();
    options.onHold?.();
    const id = findHeldKey(event);
    if (heldKeys.get(id) !== key) {
      heldKeys.set(id, key);
      updateDirections();
    }
    start();
  };
  const onKeydown = (event: KeyboardEvent) => {
    const shortcut = options.shortcuts.find(({ letter }) =>
      matchesShortcutLetter(event, letter, options.match)
    );
    if (shortcut) return runShortcut(shortcut, event);
    const key = readPanZoomKey(event, options.match);
    if (key) hold(key, event);
  };
  const onKeyup = (event: KeyboardEvent) => {
    if (!heldKeys.delete(findHeldKey(event))) return;
    if (!heldKeys.size) stop();
    else updateDirections();
  };
  const addWindowListeners = () => {
    window.addEventListener('keydown', onKeydown);
    window.addEventListener('keyup', onKeyup);
    window.addEventListener('blur', release);
  };
  const removeWindowListeners = () => {
    window.removeEventListener('keydown', onKeydown);
    window.removeEventListener('keyup', onKeyup);
    window.removeEventListener('blur', release);
  };
  return { addWindowListeners, removeWindowListeners, stop };
}
