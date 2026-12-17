import {
  keyboardFrameDelta,
  stepKeyboardZoom,
  stepPanAxis,
  type PanZoomAxis,
  type PanZoomDirections,
} from '@/composables/useKeyboardPanZoom';
import type L from 'leaflet';
/** Screen pixels per second the map pans while a key is held, at pan speed 1. */
const MAP_KEYBOARD_PAN_SPEED = 225;
/** Zoom growth per second while E or Q is held, at zoom speed 1. */
const MAP_KEYBOARD_ZOOM_SPEED = 1.7;
/** One animation frame of held keys, with the user's pan and zoom speed settings. */
export interface MapKeyboardFrame {
  elapsedMs: number;
  panSpeed: number;
  zoomSpeed: number;
}
/** Pans by one frame; up is negative y, which moves the view up, as `panBy` expects. */
const panMapByKeyboard = (map: L.Map, { x, y }: PanZoomDirections, panDelta: number): void => {
  const panX = stepPanAxis(0, x, panDelta);
  const panY = stepPanAxis(0, y, panDelta);
  if (panX === 0 && panY === 0) return;
  map.panBy([panX, panY], { animate: false, noMoveStart: true });
};
/** Leaflet reports an infinite limit until layers set one; keyboard zoom then holds still. */
const finiteZoomLimit = (limit: number, currentZoom: number): number =>
  Number.isFinite(limit) ? limit : currentZoom;
/** Zooms about the container center with snapping off, so held keys zoom smoothly. */
const zoomAroundContainerCenter = (map: L.Map, zoom: number): void => {
  const container = map.getContainer();
  const center = map.containerPointToLatLng([
    container.clientWidth / 2,
    container.clientHeight / 2,
  ]);
  const originalZoomSnap = map.options.zoomSnap ?? 0;
  map.options.zoomSnap = 0;
  try {
    map.setZoomAround(center, zoom, { animate: false });
  } finally {
    map.options.zoomSnap = originalZoomSnap;
  }
};
/** Zooms by one frame: in multiplies the zoom by `factor`, out divides it, within the limits. */
const zoomMapByKeyboard = (map: L.Map, direction: PanZoomAxis, factor: number): void => {
  if (direction === 0) return;
  const currentZoom = map.getZoom();
  const nextZoom = stepKeyboardZoom(currentZoom, direction, {
    factor,
    min: finiteZoomLimit(map.getMinZoom(), currentZoom),
    max: finiteZoomLimit(map.getMaxZoom(), currentZoom),
  });
  if (nextZoom === currentZoom) return;
  zoomAroundContainerCenter(map, nextZoom);
};
/**
 * Moves a Leaflet map by one frame of held keys: it pans first, then zooms about the view
 * center. Zoom steps multiply the zoom level, and an unchanged zoom leaves the map alone.
 */
export const applyMapKeyboardFrame = (
  map: L.Map,
  directions: PanZoomDirections,
  { elapsedMs, panSpeed, zoomSpeed }: MapKeyboardFrame
): void => {
  const panDelta = keyboardFrameDelta(MAP_KEYBOARD_PAN_SPEED * panSpeed, elapsedMs);
  const zoomDelta = keyboardFrameDelta(MAP_KEYBOARD_ZOOM_SPEED * zoomSpeed, elapsedMs);
  panMapByKeyboard(map, directions, panDelta);
  zoomMapByKeyboard(map, directions.zoom, 1 + zoomDelta);
};
