import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachDoubleClickZoom } from '@/features/maps/utils/mapDoubleClickZoom';
type Handler = () => void;
const ZOOM_ANIMATION_MS = 250;
/** Leaflet's real zoom contract: requests made while a zoom animates are dropped. */
function createMap(zoom = 1, { animated = true } = {}) {
  const handlers = new Map<string, Set<Handler>>();
  let animating = false;
  let moved = false;
  const map = {
    zoom,
    calls: [] as Array<{ point: unknown; zoom: number }>,
    options: { zoomSnap: 0.25, zoomDelta: 0.35 },
    dragging: { moved: () => moved },
    getZoom: () => map.zoom,
    getMinZoom: () => 1,
    getMaxZoom: () => 6,
    mouseEventToContainerPoint: (event: MouseEvent) => ({ x: event.clientX, y: event.clientY }),
    on: (name: string, handler: Handler) => {
      if (!handlers.has(name)) handlers.set(name, new Set());
      handlers.get(name)!.add(handler);
    },
    off: (name: string, handler: Handler) => handlers.get(name)?.delete(handler),
    fire: (name: string) => [...(handlers.get(name) ?? [])].forEach((handler) => handler()),
    setMoved: (value: boolean) => (moved = value),
    setZoomAround: (point: unknown, next: number) => {
      if (animating) return;
      map.calls.push({ point, zoom: next });
      const finish = () => {
        animating = false;
        map.zoom = next;
        map.fire('zoomend');
      };
      if (!animated) return finish();
      animating = true;
      setTimeout(finish, ZOOM_ANIMATION_MS);
    },
  };
  return map;
}
/** Click counts Chromium on Windows reports for one uninterrupted streak: 1, 2, 3, 3, 3... */
const windowsStreak = (clicks: number) =>
  Array.from({ length: clicks }, (_, index) => Math.min(index + 1, 3));
describe('attachDoubleClickZoom', () => {
  let container: HTMLElement;
  let enabled: boolean;
  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement('div');
    enabled = true;
  });
  afterEach(() => vi.useRealTimers());
  const attach = (map: ReturnType<typeof createMap>) =>
    attachDoubleClickZoom(map as never, container, () => enabled);
  const click = (detail: number, init: PointerEventInit = {}, target: Element = container) =>
    target.dispatchEvent(
      new PointerEvent('click', { bubbles: true, detail, pointerType: 'mouse', ...init })
    );
  const clickAll = (details: number[], gap: number, init?: PointerEventInit) =>
    details.forEach((detail) => {
      click(detail, init);
      vi.advanceTimersByTime(gap);
    });
  it('zooms one step for a single double-click, around the cursor', () => {
    const map = createMap();
    attach(map);
    clickAll([1, 2], 90, { clientX: 40, clientY: 70 });
    vi.advanceTimersByTime(1000);
    expect(map.calls).toEqual([{ point: { x: 40, y: 70 }, zoom: 1.25 }]);
  });
  it.each([
    ['fast, while each zoom still animates', 60],
    ['slow, after each zoom has finished', 330],
  ])('zooms once per pair in an uninterrupted streak: %s', (_name, gap) => {
    const map = createMap();
    attach(map);
    clickAll(windowsStreak(12), gap);
    vi.advanceTimersByTime(1000);
    expect(map.zoom).toBe(2.5);
  });
  it('steps from fully zoomed out to the maximum and then stops', () => {
    const map = createMap();
    attach(map);
    clickAll(windowsStreak(60), 80);
    vi.advanceTimersByTime(1000);
    expect(map.zoom).toBe(6);
    const calls = map.calls.length;
    clickAll(windowsStreak(6), 80);
    vi.advanceTimersByTime(1000);
    expect(map.calls).toHaveLength(calls);
  });
  it('zooms once per pair when the browser restarts its count after three clicks', () => {
    const map = createMap();
    attach(map);
    clickAll([1, 2, 3, 1, 2, 3, 1, 2], 90);
    vi.advanceTimersByTime(1000);
    expect(map.zoom).toBe(2);
  });
  it('continues around the latest cursor position', () => {
    const map = createMap();
    attach(map);
    clickAll([1, 2], 20, { clientX: 10, clientY: 10 });
    clickAll([3, 3], 20, { clientX: 18, clientY: 12 });
    vi.advanceTimersByTime(1000);
    expect(map.calls.at(-1)).toEqual({ point: { x: 18, y: 12 }, zoom: 1.5 });
  });
  it('keeps stepping when zooms are not animated', () => {
    const map = createMap(1, { animated: false });
    attach(map);
    clickAll(windowsStreak(8), 40);
    expect(map.zoom).toBe(2);
  });
  it('zooms out with Shift held', () => {
    const map = createMap(3);
    attach(map);
    clickAll([1, 2], 90, { shiftKey: true });
    vi.advanceTimersByTime(1000);
    expect(map.zoom).toBe(2.75);
  });
  it('pairs touch taps, which always report a count of one', () => {
    const map = createMap();
    attach(map);
    clickAll([1, 1, 1, 1], 200, { pointerType: 'touch' });
    vi.advanceTimersByTime(1000);
    expect(map.zoom).toBe(1.5);
  });
  it.each([
    ['separate single clicks', [1, 1], 600, {}],
    ['quick mouse clicks the browser counts as separate', [1, 1, 1, 1], 100, {}],
    ['clicks from the keyboard cursor', [1, 1], 50, { pointerType: '' }],
    ['a secondary button', [1, 2], 50, { button: 2 }],
    ['activation without a pointer', [0, 0], 50, {}],
  ])('ignores %s', (_name, details, gap, init) => {
    const map = createMap();
    attach(map);
    clickAll(details, gap, init);
    vi.advanceTimersByTime(1000);
    expect(map.calls).toEqual([]);
  });
  it.each([
    ['pairs touch taps', 'touch', 1.25],
    ['leaves single mouse clicks alone', 'mouse', 1],
  ])('%s when clicks carry no pointer type', (_name, pointerType, zoom) => {
    const map = createMap();
    attach(map);
    for (let tap = 0; tap < 2; tap += 1) {
      container.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType }));
      container.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      vi.advanceTimersByTime(200);
    }
    vi.advanceTimersByTime(1000);
    expect(map.zoom).toBe(zoom);
  });
  it('does not pair taps that land apart', () => {
    const map = createMap();
    attach(map);
    click(1, { pointerType: 'touch', clientX: 0 });
    click(1, { pointerType: 'touch', clientX: 80 });
    expect(map.calls).toEqual([]);
  });
  it('ignores clicks that end a drag and clicks in popups', () => {
    const map = createMap();
    attach(map);
    map.setMoved(true);
    clickAll([1, 2], 50);
    map.setMoved(false);
    const popup = document.createElement('div');
    Object.assign(popup, { _leaflet_disable_click: true });
    const button = document.createElement('button');
    popup.append(button);
    container.append(popup);
    click(1, {}, button);
    click(2, {}, button);
    vi.advanceTimersByTime(1000);
    expect(map.calls).toEqual([]);
  });
  it('drops the pending steps when a drag starts', () => {
    const map = createMap();
    attach(map);
    clickAll(windowsStreak(8), 10);
    map.fire('dragstart');
    vi.advanceTimersByTime(1000);
    expect(map.zoom).toBe(1.25);
  });
  it('accepts a new pair after another gesture reached the pending zoom first', () => {
    const map = createMap();
    attach(map);
    clickAll(windowsStreak(4), 10);
    vi.advanceTimersByTime(ZOOM_ANIMATION_MS - 40);
    map.zoom = 1.5;
    vi.advanceTimersByTime(1000);
    clickAll([1, 2], 90);
    vi.advanceTimersByTime(1000);
    expect(map.zoom).toBeGreaterThan(1.5);
  });
  it('follows the preference and stops after the map is removed', () => {
    const map = createMap();
    attach(map);
    enabled = false;
    clickAll([1, 2], 50);
    enabled = true;
    map.fire('unload');
    clickAll([1, 2], 50);
    vi.advanceTimersByTime(1000);
    expect(map.calls).toEqual([]);
  });
});
