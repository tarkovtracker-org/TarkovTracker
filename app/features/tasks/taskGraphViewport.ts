import {
  keyboardFrameDelta,
  stepKeyboardZoom,
  stepPanAxis,
  type PanZoomDirections,
} from '@/composables/useKeyboardPanZoom';
import { NODE_HEIGHT, NODE_WIDTH } from '@/features/tasks/taskGraphLayout';
import type { GraphNode } from '@vue-flow/core';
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
/** Cards stay upright in either layout, including before Vue Flow measures the nodes. */
export function graphLayoutBounds(
  nodes: readonly Pick<GraphNode, 'position'>[]
): GraphBounds | null {
  if (!nodes.length) return null;
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const {
    position: { x, y },
  } of nodes) {
    bounds.minX = Math.min(bounds.minX, x);
    bounds.minY = Math.min(bounds.minY, y);
    bounds.maxX = Math.max(bounds.maxX, x + NODE_WIDTH);
    bounds.maxY = Math.max(bounds.maxY, y + NODE_HEIGHT);
  }
  return bounds;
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
type NodeBox = Pick<GraphNode, 'position' | 'dimensions'>;
const GRAPH_MIN_ZOOM = 0.05;
const GRAPH_MAX_ZOOM = 4;
/** Screen px per second the view pans while a key is held. */
const GRAPH_PAN_SPEED = 1000;
/** Zoom growth per second while E or Q is held. */
const GRAPH_ZOOM_SPEED = 1.7;
/** Screen px of the graph that stay in view at every edge. */
const GRAPH_EDGE_VISIBILITY_PADDING = 24;
/** A focus chain with at least this share of the graph's tasks is centered, not fitted. */
const FOCUS_CENTER_RATIO = 0.7;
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
/** Whether Vue Flow has measured the node, so it can be framed. */
export const isMeasuredNode = <T extends NodeBox>(node: T | undefined): node is T =>
  !!node && node.dimensions.width > 0 && node.dimensions.height > 0;
/** Whether the node has a measured width, which is enough to center on it. */
export const hasMeasuredWidth = <T extends NodeBox>(node: T | undefined): node is T =>
  node !== undefined && node.dimensions.width > 0;
/** Whether a focus chain covers most of the graph, so centering its task frames it better. */
export const coversMostOfGraph = (chainLength: number, nodeCount: number): boolean =>
  chainLength / Math.max(nodeCount, 1) >= FOCUS_CENTER_RATIO;
/** The flow-space rectangle around the nodes. */
export const nodesBoundingRect = (nodes: readonly NodeBox[]) => {
  const minX = Math.min(...nodes.map((node) => node.position.x));
  const minY = Math.min(...nodes.map((node) => node.position.y));
  const maxX = Math.max(...nodes.map((node) => node.position.x + node.dimensions.width));
  const maxY = Math.max(...nodes.map((node) => node.position.y + node.dimensions.height));
  return { height: maxY - minY, width: maxX - minX, x: minX, y: minY };
};
