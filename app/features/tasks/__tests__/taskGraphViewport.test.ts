// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  clampViewportToBounds,
  clampViewportToGraph,
  coversMostOfGraph,
  graphLayoutBounds,
  hasMeasuredWidth,
  isMeasuredNode,
  isSameViewport,
  nodesBoundingRect,
  stepGraphViewport,
} from '@/features/tasks/taskGraphViewport';
import type { PanZoomDirections } from '@/composables/useKeyboardPanZoom';
const BOUNDS = { minX: 0, minY: 0, maxX: 180, maxY: 70 };
const SURFACE = { width: 800, height: 600 };
const createSurface = (width = 800, height = 600) => {
  const getBoundingClientRect = vi.fn(() => ({ width, height }));
  return { element: { getBoundingClientRect } as unknown as HTMLElement, getBoundingClientRect };
};
const directions = (x: -1 | 0 | 1, y: -1 | 0 | 1, zoom: -1 | 0 | 1): PanZoomDirections => ({
  x,
  y,
  zoom,
});
/** One 16 ms frame pans 1000 px/s * 16 ms = 16 px and zooms by 1.7/s * 16 ms. */
const PAN_STEP = 1000 * (16 / 1000);
const ZOOM_FACTOR = 1 + 1.7 * (16 / 1000);
describe('graphLayoutBounds', () => {
  it('clamps to upright cards after rotating the ranks', () => {
    expect(graphLayoutBounds([])).toBeNull();
    const bounds = graphLayoutBounds([
      { position: { x: 0, y: 150 } },
      { position: { x: 300, y: 0 } },
    ]);
    expect(bounds).toEqual({ minX: 0, minY: 0, maxX: 480, maxY: 220 });
    expect(clampViewportToBounds({ x: -900, y: -900, zoom: 1 }, bounds!, SURFACE)).toEqual({
      x: -456,
      y: -196,
      zoom: 1,
    });
  });
});
describe('clampViewportToBounds', () => {
  it('keeps a viewport that shows the graph', () => {
    expect(clampViewportToBounds({ x: 0, y: 0, zoom: 1 }, BOUNDS, SURFACE)).toEqual({
      x: 0,
      y: 0,
      zoom: 1,
    });
  });
  it('keeps 24 px of the graph on screen at every edge', () => {
    expect(clampViewportToBounds({ x: 1000, y: 1000, zoom: 1 }, BOUNDS, SURFACE)).toEqual({
      x: 800 - 24,
      y: 600 - 24,
      zoom: 1,
    });
    expect(clampViewportToBounds({ x: -500, y: -500, zoom: 1 }, BOUNDS, SURFACE)).toEqual({
      x: 24 - 180,
      y: 24 - 70,
      zoom: 1,
    });
  });
  it('clamps the zoom to the graph limits before measuring the edges', () => {
    expect(clampViewportToBounds({ x: -2000, y: 0, zoom: 10 }, BOUNDS, SURFACE)).toEqual({
      x: 24 - 180 * 4,
      y: 0,
      zoom: 4,
    });
    expect(clampViewportToBounds({ x: 0, y: 0, zoom: 0.01 }, BOUNDS, SURFACE).zoom).toBe(0.05);
  });
  it('centers a graph the surface is too small to keep in range', () => {
    const point = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    expect(
      clampViewportToBounds({ x: 500, y: -500, zoom: 1 }, point, { width: 40, height: 30 })
    ).toEqual({
      x: (24 + (40 - 24)) / 2,
      y: (24 + (30 - 24)) / 2,
      zoom: 1,
    });
  });
});
describe('clampViewportToGraph', () => {
  const viewport = { x: 1000, y: 0, zoom: 1 };
  it('returns the viewport itself without a graph or a laid-out surface', () => {
    expect(clampViewportToGraph(viewport, null, createSurface().element)).toBe(viewport);
    expect(clampViewportToGraph(viewport, BOUNDS, null)).toBe(viewport);
    expect(clampViewportToGraph(viewport, BOUNDS, createSurface(0, 600).element)).toBe(viewport);
    expect(clampViewportToGraph(viewport, BOUNDS, createSurface(800, 0).element)).toBe(viewport);
  });
  it('clamps to the measured surface', () => {
    expect(clampViewportToGraph(viewport, BOUNDS, createSurface().element)).toEqual({
      x: 800 - 24,
      y: 0,
      zoom: 1,
    });
  });
});
describe('isSameViewport', () => {
  it('compares every field', () => {
    const viewport = { x: 1, y: 2, zoom: 3 };
    expect(isSameViewport(viewport, { x: 1, y: 2, zoom: 3 })).toBe(true);
    expect(isSameViewport(viewport, { x: 0, y: 2, zoom: 3 })).toBe(false);
    expect(isSameViewport(viewport, { x: 1, y: 0, zoom: 3 })).toBe(false);
    expect(isSameViewport(viewport, { x: 1, y: 2, zoom: 0 })).toBe(false);
  });
});
describe('stepGraphViewport', () => {
  const viewport = { x: 10, y: 10, zoom: 1 };
  it.each([
    ['up', directions(0, -1, 0), { x: 10, y: 10 + PAN_STEP }],
    ['down', directions(0, 1, 0), { x: 10, y: 10 - PAN_STEP }],
    ['left', directions(-1, 0, 0), { x: 10 + PAN_STEP, y: 10 }],
    ['right', directions(1, 0, 0), { x: 10 - PAN_STEP, y: 10 }],
  ])('moves the graph opposite to a held %s key', (_key, held, expected) => {
    const surface = createSurface();
    expect(stepGraphViewport(viewport, held, { elapsedMs: 16, surface: surface.element })).toEqual({
      ...expected,
      zoom: 1,
    });
    expect(surface.getBoundingClientRect).not.toHaveBeenCalled();
  });
  it('leaves the viewport as it is without movement', () => {
    expect(
      stepGraphViewport(viewport, directions(0, 0, 0), {
        elapsedMs: 16,
        surface: createSurface().element,
      })
    ).toEqual(viewport);
  });
  it('zooms about the surface center after panning', () => {
    const next = stepGraphViewport({ x: 0, y: 0, zoom: 1 }, directions(1, 0, 1), {
      elapsedMs: 16,
      surface: createSurface().element,
    });
    const pannedX = -PAN_STEP;
    expect(next).toEqual({
      x: 400 - ((400 - pannedX) / 1) * ZOOM_FACTOR,
      y: 300 - ((300 - 0) / 1) * ZOOM_FACTOR,
      zoom: ZOOM_FACTOR,
    });
  });
  it('zooms out by dividing the zoom', () => {
    const next = stepGraphViewport({ x: 0, y: 0, zoom: 2 }, directions(0, 0, -1), {
      elapsedMs: 16,
      surface: createSurface().element,
    });
    expect(next.zoom).toBe(2 / ZOOM_FACTOR);
  });
  it('stops at the zoom limits without measuring the surface', () => {
    const atMax = createSurface();
    expect(
      stepGraphViewport({ x: 0, y: 0, zoom: 4 }, directions(0, 0, 1), {
        elapsedMs: 16,
        surface: atMax.element,
      })
    ).toEqual({ x: 0, y: 0, zoom: 4 });
    expect(atMax.getBoundingClientRect).not.toHaveBeenCalled();
    expect(
      stepGraphViewport({ x: 0, y: 0, zoom: 0.05 }, directions(0, 0, -1), {
        elapsedMs: 16,
        surface: createSurface().element,
      }).zoom
    ).toBe(0.05);
    expect(
      stepGraphViewport({ x: 0, y: 0, zoom: 3.99 }, directions(0, 0, 1), {
        elapsedMs: 16,
        surface: createSurface().element,
      }).zoom
    ).toBe(4);
  });
});
describe('focus chain framing helpers', () => {
  const node = (x: number, y: number, width: number, height: number) => ({
    position: { x, y },
    dimensions: { width, height },
  });
  it('frames only nodes Vue Flow has measured', () => {
    expect(isMeasuredNode(undefined)).toBe(false);
    expect(isMeasuredNode(node(0, 0, 0, 70))).toBe(false);
    expect(isMeasuredNode(node(0, 0, 180, 0))).toBe(false);
    expect(isMeasuredNode(node(0, 0, 180, 70))).toBe(true);
  });
  it('centers on a node once its width is measured', () => {
    expect(hasMeasuredWidth(undefined)).toBe(false);
    expect(hasMeasuredWidth(node(0, 0, 0, 70))).toBe(false);
    expect(hasMeasuredWidth(node(0, 0, 180, 0))).toBe(true);
  });
  it('treats a chain with at least 70% of the tasks as most of the graph', () => {
    expect(coversMostOfGraph(7, 10)).toBe(true);
    expect(coversMostOfGraph(6, 10)).toBe(false);
    expect(coversMostOfGraph(1, 0)).toBe(true);
    expect(coversMostOfGraph(0, 0)).toBe(false);
  });
  it('bounds the nodes in flow coordinates', () => {
    expect(nodesBoundingRect([node(10, 20, 180, 70), node(-40, 200, 100, 50)])).toEqual({
      height: 250 - 20,
      width: 190 - -40,
      x: -40,
      y: 20,
    });
  });
});
