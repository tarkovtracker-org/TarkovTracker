// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { applyMapKeyboardFrame } from '@/features/maps/utils/mapKeyboardPanZoom';
import type { PanZoomDirections } from '@/composables/useKeyboardPanZoom';
import type L from 'leaflet';
const CENTER = { lat: 1, lng: 2 };
const createMap = ({ zoom = 4, minZoom = -2, maxZoom = 10 } = {}) => {
  const map = {
    options: { zoomSnap: 0.25 } as { zoomSnap?: number },
    zoomSnapDuringZoom: undefined as number | undefined,
    panBy: vi.fn(),
    getZoom: vi.fn(() => zoom),
    getMinZoom: vi.fn(() => minZoom),
    getMaxZoom: vi.fn(() => maxZoom),
    getContainer: vi.fn(() => ({ clientWidth: 800, clientHeight: 600 })),
    containerPointToLatLng: vi.fn(() => CENTER),
    setZoomAround: vi.fn(() => {
      map.zoomSnapDuringZoom = map.options.zoomSnap;
    }),
  };
  return map;
};
const asLeaflet = (map: ReturnType<typeof createMap>) => map as unknown as L.Map;
const directions = (x: -1 | 0 | 1, y: -1 | 0 | 1, zoom: -1 | 0 | 1): PanZoomDirections => ({
  x,
  y,
  zoom,
});
const frame = { elapsedMs: 16, panSpeed: 1, zoomSpeed: 1 };
const zoomFactor = (zoomSpeed: number, elapsedMs: number) =>
  1 + 1.7 * zoomSpeed * (elapsedMs / 1000);
describe('applyMapKeyboardFrame', () => {
  it.each([
    [directions(0, -1, 0), [0, -(225 * (16 / 1000))]],
    [directions(0, 1, 0), [0, 225 * (16 / 1000)]],
    [directions(-1, 0, 0), [-(225 * (16 / 1000)), 0]],
    [directions(1, -1, 0), [225 * (16 / 1000), -(225 * (16 / 1000))]],
  ])('pans %j by 225 px per second without animation', (held, offset) => {
    const map = createMap();
    applyMapKeyboardFrame(asLeaflet(map), held, frame);
    expect(map.panBy).toHaveBeenCalledWith(offset, { animate: false, noMoveStart: true });
    expect(map.setZoomAround).not.toHaveBeenCalled();
  });
  it('scales the pan by the pan speed setting and the frame length', () => {
    const map = createMap();
    applyMapKeyboardFrame(asLeaflet(map), directions(1, 0, 0), {
      elapsedMs: 48,
      panSpeed: 2,
      zoomSpeed: 1,
    });
    expect(map.panBy).toHaveBeenCalledWith([225 * 2 * (48 / 1000), 0], {
      animate: false,
      noMoveStart: true,
    });
  });
  it('leaves the map alone when nothing moves', () => {
    const map = createMap();
    applyMapKeyboardFrame(asLeaflet(map), directions(0, 0, 0), frame);
    applyMapKeyboardFrame(asLeaflet(map), directions(1, 1, 0), { ...frame, elapsedMs: 0 });
    expect(map.panBy).not.toHaveBeenCalled();
    expect(map.getZoom).not.toHaveBeenCalled();
    expect(map.setZoomAround).not.toHaveBeenCalled();
  });
  it('zooms in about the container center with snapping off, then restores snapping', () => {
    const map = createMap({ zoom: 4 });
    applyMapKeyboardFrame(asLeaflet(map), directions(0, 0, 1), { ...frame, zoomSpeed: 2 });
    expect(map.containerPointToLatLng).toHaveBeenCalledWith([400, 300]);
    expect(map.setZoomAround).toHaveBeenCalledWith(CENTER, 4 * zoomFactor(2, 16), {
      animate: false,
    });
    expect(map.zoomSnapDuringZoom).toBe(0);
    expect(map.options.zoomSnap).toBe(0.25);
  });
  it('zooms out by dividing the zoom', () => {
    const map = createMap({ zoom: 4 });
    applyMapKeyboardFrame(asLeaflet(map), directions(0, 0, -1), frame);
    expect(map.setZoomAround).toHaveBeenCalledWith(CENTER, 4 / zoomFactor(1, 16), {
      animate: false,
    });
  });
  it('pans before it zooms', () => {
    const map = createMap();
    applyMapKeyboardFrame(asLeaflet(map), directions(0, -1, 1), frame);
    const [pannedAt] = map.panBy.mock.invocationCallOrder;
    const [zoomedAt] = map.setZoomAround.mock.invocationCallOrder;
    expect(pannedAt).toBeLessThan(zoomedAt ?? 0);
  });
  it('stops at the zoom limits', () => {
    const nearMax = createMap({ zoom: 9.99, maxZoom: 10 });
    applyMapKeyboardFrame(asLeaflet(nearMax), directions(0, 0, 1), frame);
    expect(nearMax.setZoomAround).toHaveBeenCalledWith(CENTER, 10, { animate: false });
    const atMax = createMap({ zoom: 10, maxZoom: 10 });
    applyMapKeyboardFrame(asLeaflet(atMax), directions(0, 0, 1), frame);
    expect(atMax.setZoomAround).not.toHaveBeenCalled();
    const atMin = createMap({ zoom: 1, minZoom: 1 });
    applyMapKeyboardFrame(asLeaflet(atMin), directions(0, 0, -1), frame);
    expect(atMin.setZoomAround).not.toHaveBeenCalled();
  });
  it.each([
    ['in', 1, { maxZoom: Number.POSITIVE_INFINITY }],
    ['out', -1, { minZoom: Number.NEGATIVE_INFINITY }],
    ['out', -1, { minZoom: Number.NaN }],
  ] as const)('holds the zoom still %s while that limit is not finite', (_way, zoom, limits) => {
    const map = createMap(limits);
    applyMapKeyboardFrame(asLeaflet(map), directions(0, 0, zoom), frame);
    expect(map.setZoomAround).not.toHaveBeenCalled();
  });
  it('restores snapping when zooming fails, defaulting a missing snap to 0', () => {
    const map = createMap();
    delete map.options.zoomSnap;
    map.setZoomAround.mockImplementation(() => {
      throw new Error('zoom failed');
    });
    expect(() => applyMapKeyboardFrame(asLeaflet(map), directions(0, 0, 1), frame)).toThrow(
      'zoom failed'
    );
    expect(map.options.zoomSnap).toBe(0);
  });
});
