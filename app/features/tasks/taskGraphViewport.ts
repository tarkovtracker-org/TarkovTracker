import {
  keyboardFrameDelta,
  stepKeyboardZoom,
  stepPanAxis,
  type PanZoomDirections,
} from '@/composables/useKeyboardPanZoom';
/** A Vue Flow viewport: the screen offset of the flow origin in px, and the zoom. */
export interface GraphViewport {
  x: number;
  y: number;
  zoom: number;
}
/** The laid-out graph's extent in flow coordinates. */
export interface GraphBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
/** One keyboard frame on the graph surface. */
export interface GraphKeyboardFrame {
  elapsedMs: number;
  surface: HTMLElement;
}
interface SurfaceSize {
  width: number;
  height: number;
}
interface AxisRange {
  min: number;
  max: number;
}
const GRAPH_MIN_ZOOM = 0.05;
const GRAPH_MAX_ZOOM = 4;
/** Screen px per second the view pans while a key is held. */
const GRAPH_PAN_SPEED = 1000;
/** Zoom growth per second while E or Q is held. */
const GRAPH_ZOOM_SPEED = 1.7;
/** Screen px of the graph that stay in view at every edge. */
const GRAPH_EDGE_VISIBILITY_PADDING = 24;
const clampValue = (value: number, minValue: number, maxValue: number) =>
  Math.max(minValue, Math.min(maxValue, value));
/** Offsets on one axis that keep the padding's worth of the graph span [low, high] on screen. */
const visibleAxisRange = (
  screenLength: number,
  [low, high]: readonly [number, number],
  zoom: number
): AxisRange => ({
  min: GRAPH_EDGE_VISIBILITY_PADDING - high * zoom,
  max: screenLength - GRAPH_EDGE_VISIBILITY_PADDING - low * zoom,
});
/** Clamps into the range; a range too small to hold the graph centers it instead. */
const clampToRange = (value: number, { min, max }: AxisRange): number =>
  min > max ? (min + max) / 2 : clampValue(value, min, max);
const visibleSurfaceSize = (surface: HTMLElement): SurfaceSize | null => {
  const { height, width } = surface.getBoundingClientRect();
  return width <= 0 || height <= 0 ? null : { height, width };
};
/** Clamps the zoom to the graph limits and keeps part of the graph on screen at every edge. */
export const clampViewportToBounds = (
  viewport: GraphViewport,
  bounds: GraphBounds,
  surface: SurfaceSize
): GraphViewport => {
  const zoom = clampValue(viewport.zoom, GRAPH_MIN_ZOOM, GRAPH_MAX_ZOOM);
  return {
    x: clampToRange(viewport.x, visibleAxisRange(surface.width, [bounds.minX, bounds.maxX], zoom)),
    y: clampToRange(viewport.y, visibleAxisRange(surface.height, [bounds.minY, bounds.maxY], zoom)),
    zoom,
  };
};
/** The viewport kept on the graph; returned as is without a graph or a laid-out surface. */
export const clampViewportToGraph = (
  viewport: GraphViewport,
  bounds: GraphBounds | null,
  surface: HTMLElement | null
): GraphViewport => {
  if (!bounds || !surface) return viewport;
  const size = visibleSurfaceSize(surface);
  return size ? clampViewportToBounds(viewport, bounds, size) : viewport;
};
export const isSameViewport = (a: GraphViewport, b: GraphViewport): boolean =>
  a.x === b.x && a.y === b.y && a.zoom === b.zoom;
/** Zooms about the surface center, so the flow point under it stays put on screen. */
const zoomAroundSurfaceCenter = (
  viewport: GraphViewport,
  zoom: number,
  surface: HTMLElement
): GraphViewport => {
  if (zoom === viewport.zoom) return viewport;
  const { height, width } = surface.getBoundingClientRect();
  const centerX = width / 2;
  const centerY = height / 2;
  return {
    x: centerX - ((centerX - viewport.x) / viewport.zoom) * zoom,
    y: centerY - ((centerY - viewport.y) / viewport.zoom) * zoom,
    zoom,
  };
};
/**
 * The viewport after one keyboard frame, before clamping: the held keys move the view, so the
 * graph moves the opposite way, and zoom about the surface center within the graph limits.
 */
export const stepGraphViewport = (
  viewport: GraphViewport,
  directions: PanZoomDirections,
  { elapsedMs, surface }: GraphKeyboardFrame
): GraphViewport => {
  const panDelta = keyboardFrameDelta(GRAPH_PAN_SPEED, elapsedMs);
  const zoomDelta = keyboardFrameDelta(GRAPH_ZOOM_SPEED, elapsedMs);
  const panned = {
    x: stepPanAxis(viewport.x, directions.x, -panDelta),
    y: stepPanAxis(viewport.y, directions.y, -panDelta),
    zoom: viewport.zoom,
  };
  const zoom = stepKeyboardZoom(viewport.zoom, directions.zoom, {
    factor: 1 + zoomDelta,
    min: GRAPH_MIN_ZOOM,
    max: GRAPH_MAX_ZOOM,
  });
  return zoomAroundSurfaceCenter(panned, zoom, surface);
};
