import type L from 'leaflet';
/**
 * Double-click zoom that keeps stepping while the user keeps clicking.
 *
 * Browsers send `dblclick` only for the second click of a streak, and Windows never starts a new
 * streak while the clicking continues, so Leaflet's own handler zooms once and then ignores every
 * later click. It also drops a request made while a zoom is still animating. This handler counts
 * clicks itself in non-overlapping pairs and adds each pair to one pending target zoom.
 */
type ZoomMap = Pick<
  L.Map,
  | 'dragging'
  | 'getMaxZoom'
  | 'getMinZoom'
  | 'getZoom'
  | 'mouseEventToContainerPoint'
  | 'off'
  | 'on'
  | 'options'
  | 'setZoomAround'
>;
type Click = { x: number; y: number; time: number; count: number };
/** Pairs taps, whose click count some browsers never raise above one. */
const TAP_PAIR_MS = 300;
const TAP_PAIR_DISTANCE = 30;
const isNear = (click: MouseEvent, last: Click) =>
  Math.hypot(click.clientX - last.x, click.clientY - last.y) <= TAP_PAIR_DISTANCE;
const isQuickRepeat = (click: MouseEvent, last: Click) =>
  click.timeStamp - last.time <= TAP_PAIR_MS && isNear(click, last);
/** Two single mouse clicks are not a pair, but a streak whose count the browser restarts goes on. */
const canPairByHand = (pointer: string, last: Click) =>
  pointer === 'mouse' ? last.count > 1 : pointer !== '';
/** The system's own double-click speed decides mouse streaks; quick taps are paired by hand. */
const continuesStreak = (click: MouseEvent, last: Click, pointer: string) =>
  click.detail > 1 || (canPairByHand(pointer, last) && isQuickRepeat(click, last));
/** Popups and buttons on the map opt out of map clicks with Leaflet's own marker property. */
function isClickDisabled(target: EventTarget | null, container: HTMLElement): boolean {
  let element = target instanceof Element ? target : null;
  while (element && element !== container) {
    if ('_leaflet_disable_click' in element) return true;
    element = element.parentElement;
  }
  return false;
}
/** Counts a click streak; returns true for every second click. */
function createClickPairCounter() {
  let last: Click | undefined;
  let pressedWith = '';
  return {
    /** Safari before 18.2 leaves the pointer type off clicks, but not off presses. */
    notePress: (press: PointerEvent) => {
      pressedWith = press.pointerType;
    },
    reset: () => {
      last = undefined;
    },
    completesPair: (click: MouseEvent): boolean => {
      const pointer = (click as PointerEvent).pointerType ?? pressedWith;
      const count = last && continuesStreak(click, last, pointer) ? last.count + 1 : 1;
      last = { x: click.clientX, y: click.clientY, time: click.timeStamp, count };
      return count % 2 === 0;
    },
  };
}
/** Rounds to a zoom the map can rest at, so a reached target compares equal. */
function restingZoom(instance: ZoomMap, zoom: number): number {
  const snap = instance.options.zoomSnap || 0;
  const snapped = snap ? Math.round(zoom / snap) * snap : zoom;
  return Math.min(instance.getMaxZoom(), Math.max(instance.getMinZoom(), snapped));
}
/** Zooms toward a growing target: requests made during an animation continue when it ends. */
function createZoomQueue(instance: ZoomMap) {
  let target: number | undefined;
  let point: L.Point | undefined;
  let applied: number | undefined;
  let frame: number | undefined;
  const clear = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    target = point = applied = frame = undefined;
  };
  const apply = () => {
    frame = undefined;
    if (target === undefined || !point) return;
    // Another gesture already got here, so Leaflet would not report a finished zoom.
    if (instance.getZoom() === target) return clear();
    applied = target;
    instance.setZoomAround(point, target);
  };
  // Leaflet ignores a zoom requested before the current one has fully finished.
  const onZoomEnd = () => {
    if (target === undefined) return;
    if (applied === target && instance.getZoom() === target) clear();
    else frame ??= requestAnimationFrame(apply);
  };
  return {
    clear,
    onZoomEnd,
    step: (at: L.Point, delta: number) => {
      const from = target ?? instance.getZoom();
      const next = restingZoom(instance, from + delta);
      if (next === from) return;
      const idle = target === undefined;
      target = next;
      point = at;
      if (idle) apply();
    },
  };
}
/** Leaflet reports whether the last press moved the map; its types omit the method. */
const hasDragged = ({ dragging }: ZoomMap): boolean =>
  (dragging as { moved?: () => boolean }).moved?.() === true;
export function attachDoubleClickZoom(
  instance: ZoomMap,
  container: HTMLElement,
  isEnabled: () => boolean
): () => void {
  const pairs = createClickPairCounter();
  const queue = createZoomQueue(instance);
  const ignoresClick = (click: MouseEvent) =>
    click.button !== 0 ||
    click.detail === 0 ||
    !isEnabled() ||
    hasDragged(instance) ||
    isClickDisabled(click.target, container);
  const onClick = (click: MouseEvent) => {
    if (ignoresClick(click)) {
      pairs.reset();
      return;
    }
    if (!pairs.completesPair(click)) return;
    const step = instance.options.zoomDelta ?? 1;
    queue.step(instance.mouseEventToContainerPoint(click), click.shiftKey ? -step : step);
  };
  const detach = () => {
    queue.clear();
    container.removeEventListener('pointerdown', pairs.notePress, true);
    container.removeEventListener('click', onClick);
    instance.off('zoomend', queue.onZoomEnd);
    instance.off('dragstart', queue.clear);
    instance.off('unload', detach);
  };
  container.addEventListener('pointerdown', pairs.notePress, true);
  container.addEventListener('click', onClick);
  instance.on('zoomend', queue.onZoomEnd);
  instance.on('dragstart', queue.clear);
  instance.on('unload', detach);
  return detach;
}
