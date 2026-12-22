import type { Edge, Node } from '@vue-flow/core';
export const NODE_WIDTH = 180;
export const NODE_HEIGHT = 70;
const NODE_SEP = 80;
const RANK_SEP = 120;
const MIN_SPACING = NODE_WIDTH + NODE_SEP;
const DUMMY_SPACING = NODE_SEP;
const LAYOUT_ITERATIONS = 4;
const DUMMY_PREFIX = '__dummy__';
function assignLayers(
  nodeIds: string[],
  children: Map<string, string[]>,
  parents: Map<string, string[]>
): Map<string, number> {
  const layers = new Map<string, number>();
  const roots = nodeIds.filter((id) => !parents.get(id)?.length);
  const queue = [...roots];
  for (const r of roots) layers.set(r, 0);
  while (queue.length) {
    const id = queue.shift()!;
    const layer = layers.get(id)!;
    for (const child of children.get(id) ?? []) {
      const prev = layers.get(child) ?? -1;
      if (layer + 1 > prev) {
        layers.set(child, layer + 1);
        queue.push(child);
      }
    }
  }
  for (const id of nodeIds) {
    if (!layers.has(id)) layers.set(id, 0);
  }
  return layers;
}
function insertDummyNodes(
  layers: Map<string, number>,
  children: Map<string, string[]>,
  parents: Map<string, string[]>,
  layerBuckets: Map<number, string[]>,
  dummySet: Set<string>
): void {
  const edgesToSplit: { source: string; target: string; srcLayer: number; tgtLayer: number }[] = [];
  for (const [parentId, childList] of children) {
    const srcLayer = layers.get(parentId)!;
    for (const childId of childList) {
      const tgtLayer = layers.get(childId)!;
      if (tgtLayer - srcLayer > 1) {
        edgesToSplit.push({ source: parentId, target: childId, srcLayer, tgtLayer });
      }
    }
  }
  for (const { source, target, srcLayer, tgtLayer } of edgesToSplit) {
    const srcChildren = children.get(source)!;
    srcChildren.splice(srcChildren.indexOf(target), 1);
    const tgtParents = parents.get(target)!;
    tgtParents.splice(tgtParents.indexOf(source), 1);
    let prevId = source;
    for (let layer = srcLayer + 1; layer < tgtLayer; layer++) {
      const dummyId = `${DUMMY_PREFIX}${source}_${target}_${layer}`;
      dummySet.add(dummyId);
      layers.set(dummyId, layer);
      children.set(dummyId, []);
      parents.set(dummyId, []);
      layerBuckets.get(layer)!.push(dummyId);
      children.get(prevId)!.push(dummyId);
      parents.get(dummyId)!.push(prevId);
      prevId = dummyId;
    }
    children.get(prevId)!.push(target);
    tgtParents.push(prevId);
  }
}
function spacingFor(id: string, dummySet: Set<string>): number {
  return dummySet.has(id) ? DUMMY_SPACING : MIN_SPACING;
}
function minGap(a: string, b: string, dummySet: Set<string>): number {
  const aIsDummy = dummySet.has(a);
  const bIsDummy = dummySet.has(b);
  if (aIsDummy && bIsDummy) return DUMMY_SPACING;
  if (aIsDummy || bIsDummy) return (NODE_WIDTH + DUMMY_SPACING) / 2;
  return MIN_SPACING;
}
function barycenterSort(
  layerIds: string[],
  xPositions: Map<string, number>,
  adjacentIds: (id: string) => string[]
): string[] {
  const scored = layerIds.map((id) => {
    const adj = adjacentIds(id).filter((a) => xPositions.has(a));
    if (!adj.length) return { id, score: Infinity };
    const avg = adj.reduce((sum, a) => sum + xPositions.get(a)!, 0) / adj.length;
    return { id, score: avg };
  });
  const withParent = scored.filter((s) => s.score !== Infinity);
  const orphans = scored.filter((s) => s.score === Infinity);
  withParent.sort((a, b) => a.score - b.score);
  return [...withParent.map((s) => s.id), ...orphans.map((s) => s.id)];
}
function findNearestSlot(
  target: number,
  occupied: { x: number; id: string }[],
  nodeId: string,
  dummySet: Set<string>
): number {
  if (!occupied.length) return target;
  let bestPos = target;
  let bestDist = Infinity;
  const tryPos = (candidate: number) => {
    const valid = occupied.every(
      (o) => Math.abs(candidate - o.x) >= minGap(nodeId, o.id, dummySet)
    );
    if (valid) {
      const dist = Math.abs(candidate - target);
      if (dist < bestDist) {
        bestDist = dist;
        bestPos = candidate;
      }
    }
  };
  tryPos(target);
  if (bestDist === 0) return bestPos;
  for (const o of occupied) {
    const gap = minGap(nodeId, o.id, dummySet);
    tryPos(o.x + gap);
    tryPos(o.x - gap);
  }
  if (bestDist === Infinity) {
    const max = Math.max(...occupied.map((o) => o.x));
    bestPos = max + spacingFor(nodeId, dummySet);
  }
  return bestPos;
}
function placeLayerNodes(
  sortedIds: string[],
  xPositions: Map<string, number>,
  adjacentIds: (id: string) => string[],
  dummySet: Set<string>
): Map<string, number> {
  const result = new Map<string, number>();
  const occupied: { x: number; id: string }[] = [];
  for (const id of sortedIds) {
    const adj = adjacentIds(id).filter((a) => xPositions.has(a));
    let targetX: number;
    if (adj.length) {
      targetX = adj.reduce((sum, a) => sum + xPositions.get(a)!, 0) / adj.length;
    } else {
      const lastOcc = occupied.length ? occupied[occupied.length - 1]! : null;
      targetX = lastOcc ? lastOcc.x + minGap(id, lastOcc.id, dummySet) : 0;
    }
    const finalX = findNearestSlot(targetX, occupied, id, dummySet);
    result.set(id, finalX);
    occupied.push({ x: finalX, id });
    occupied.sort((a, b) => a.x - b.x);
  }
  return result;
}
/** Breadth-first walk over open nodes, in visit order; `isOpen` decides which nodes it may enter. */
function connectedComponentFrom(
  start: string,
  isOpen: (id: string) => boolean,
  neighborsOf: (id: string) => string[]
): string[] {
  const component: string[] = [];
  const reached = new Set<string>();
  const queue = [start];
  while (queue.length) {
    const current = queue.shift()!;
    if (reached.has(current) || !isOpen(current)) continue;
    reached.add(current);
    component.push(current);
    queue.push(...neighborsOf(current).filter((id) => !reached.has(id) && isOpen(id)));
  }
  return component;
}
function findConnectedComponents(
  xPositions: Map<string, number>,
  children: Map<string, string[]>,
  parents: Map<string, string[]>
): string[][] {
  const assigned = new Set<string>();
  const isOpen = (id: string) => xPositions.has(id) && !assigned.has(id);
  const neighborsOf = (id: string) => [...(children.get(id) ?? []), ...(parents.get(id) ?? [])];
  const components: string[][] = [];
  for (const id of xPositions.keys()) {
    if (assigned.has(id)) continue;
    const component = connectedComponentFrom(id, isOpen, neighborsOf);
    component.forEach((member) => assigned.add(member));
    components.push(component);
  }
  return components;
}
function compactComponents(
  xPositions: Map<string, number>,
  children: Map<string, string[]>,
  parents: Map<string, string[]>
): void {
  const components = findConnectedComponents(xPositions, children, parents);
  if (components.length <= 1) return;
  const bounds = components.map((comp) => {
    const xs = comp.map((id) => xPositions.get(id)!);
    return { ids: comp, minX: Math.min(...xs), maxX: Math.max(...xs) };
  });
  bounds.sort((a, b) => a.minX - b.minX);
  let nextX = bounds[0]!.minX;
  for (const bound of bounds) {
    const shift = nextX - bound.minX;
    if (shift !== 0) {
      for (const id of bound.ids) {
        xPositions.set(id, xPositions.get(id)! + shift);
      }
    }
    nextX = nextX + (bound.maxX - bound.minX) + MIN_SPACING;
  }
}
function compactLayer(
  layerIds: string[],
  xPositions: Map<string, number>,
  children: Map<string, string[]>,
  parents: Map<string, string[]>,
  dummySet: Set<string>
): void {
  if (layerIds.length <= 1) return;
  const sorted = [...layerIds].sort((a, b) => (xPositions.get(a) ?? 0) - (xPositions.get(b) ?? 0));
  for (let i = 0; i < sorted.length; i++) {
    const id = sorted[i]!;
    const ch = (children.get(id) ?? []).filter((c) => xPositions.has(c));
    const pa = (parents.get(id) ?? []).filter((p) => xPositions.has(p));
    const neighbors = ch.length ? ch : pa;
    if (!neighbors.length) continue;
    const idealX = neighbors.reduce((sum, n) => sum + xPositions.get(n)!, 0) / neighbors.length;
    const leftBound =
      i > 0 ? xPositions.get(sorted[i - 1]!)! + minGap(sorted[i - 1]!, id, dummySet) : -Infinity;
    const rightBound =
      i < sorted.length - 1
        ? xPositions.get(sorted[i + 1]!)! - minGap(id, sorted[i + 1]!, dummySet)
        : Infinity;
    const clampedX = Math.max(leftBound, Math.min(rightBound, idealX));
    xPositions.set(id, clampedX);
  }
}
function graphAdjacency(nodeIds: string[], edges: Edge[]) {
  const children = new Map(nodeIds.map((id) => [id, [] as string[]]));
  const parents = new Map(nodeIds.map((id) => [id, [] as string[]]));
  for (const edge of edges) {
    if (!children.has(edge.source) || !parents.has(edge.target)) continue;
    children.get(edge.source)!.push(edge.target);
    parents.get(edge.target)!.push(edge.source);
  }
  return { children, parents };
}
function graphLayerBuckets(layers: Map<string, number>): Map<number, string[]> {
  const buckets = new Map<number, string[]>();
  const maximum = Math.max(...layers.values(), 0);
  for (let i = 0; i <= maximum; i++) buckets.set(i, []);
  for (const [id, layer] of layers) buckets.get(layer)!.push(id);
  return buckets;
}
function positionedNeighbors(
  adjacency: Map<string, string[]>,
  id: string,
  xPositions: Map<string, number>
): string[] {
  return (adjacency.get(id) ?? []).filter((neighbor) => xPositions.has(neighbor));
}
function placeGraphLayer(
  ids: string[],
  xPositions: Map<string, number>,
  sortAdjacent: (id: string) => string[],
  placeAdjacent: (id: string) => string[],
  dummySet: Set<string>
): void {
  const sorted = barycenterSort(ids, xPositions, sortAdjacent);
  const placed = placeLayerNodes(sorted, xPositions, placeAdjacent, dummySet);
  for (const [id, x] of placed) xPositions.set(id, x);
}
/** Graph prepared for positioning: adjacency, layer per node, and dummies splitting long edges. */
interface LayeredGraph {
  children: Map<string, string[]>;
  parents: Map<string, string[]>;
  layers: Map<string, number>;
  layerBuckets: Map<number, string[]>;
  dummySet: Set<string>;
  maxLayer: number;
}
function buildLayeredGraph(nodes: Node[], edges: Edge[]): LayeredGraph {
  const nodeIds = nodes.map((n) => n.id);
  const { children, parents } = graphAdjacency(nodeIds, edges);
  const layers = assignLayers(nodeIds, children, parents);
  const layerBuckets = graphLayerBuckets(layers);
  const dummySet = new Set<string>();
  insertDummyNodes(layers, children, parents, layerBuckets, dummySet);
  const maxLayer = Math.max(...layers.values(), 0);
  return { children, parents, layers, layerBuckets, dummySet, maxLayer };
}
/** Layer indexes from `first` to `last` inclusive; empty when `last` is below `first`. */
function layerRange(first: number, last: number): number[] {
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
}
/** Cross-axis positions: barycenter sweeps, then per-layer and per-component compaction. */
function positionLayers(graph: LayeredGraph): Map<string, number> {
  const { children, parents, layerBuckets, dummySet, maxLayer } = graph;
  const xPositions = new Map(
    (layerBuckets.get(0) ?? []).map((id, index) => [id, index * MIN_SPACING])
  );
  const parentIds = (id: string) => parents.get(id) ?? [];
  const childIds = (id: string) => children.get(id) ?? [];
  const connectedIds = (id: string) => {
    const childNeighbors = positionedNeighbors(children, id, xPositions);
    return childNeighbors.length ? childNeighbors : positionedNeighbors(parents, id, xPositions);
  };
  const place = (layer: number, sortAdjacent = parentIds, placeAdjacent = parentIds) =>
    placeGraphLayer(
      layerBuckets.get(layer) ?? [],
      xPositions,
      sortAdjacent,
      placeAdjacent,
      dummySet
    );
  const compact = (layer: number) =>
    compactLayer(layerBuckets.get(layer) ?? [], xPositions, children, parents, dummySet);
  const downward = layerRange(1, maxLayer);
  const upward = layerRange(0, maxLayer - 1).reverse();
  downward.forEach((layer) => place(layer));
  for (let iter = 0; iter < LAYOUT_ITERATIONS; iter++) {
    upward.forEach((layer) => place(layer, childIds, connectedIds));
    downward.forEach((layer) => place(layer));
  }
  const allLayers = layerRange(0, maxLayer);
  allLayers.forEach((layer) => compact(layer));
  allLayers.reverse().forEach((layer) => compact(layer));
  compactComponents(xPositions, children, parents);
  return xPositions;
}
function orientPosition(primary: number, cross: number, direction: 'TB' | 'LR') {
  // The layer solver works in vertical-layout units. Rotate the ranks, not the cards.
  if (direction === 'TB') return { x: cross, y: primary };
  return { x: primary, y: (cross * (NODE_HEIGHT + NODE_SEP)) / MIN_SPACING };
}
/** Final positions of the real (non-dummy) nodes, shifted so the leftmost node sits at zero. */
function nodePositions(
  graph: LayeredGraph,
  xPositions: Map<string, number>,
  direction: 'TB' | 'LR'
): Map<string, { x: number; y: number }> {
  const rankStride = (direction === 'TB' ? NODE_HEIGHT : NODE_WIDTH) + RANK_SEP;
  const minX = Math.min(...xPositions.values());
  const positions = new Map<string, { x: number; y: number }>();
  for (const [id, x] of xPositions) {
    if (graph.dummySet.has(id)) continue;
    const primary = graph.layers.get(id)! * rankStride;
    positions.set(id, orientPosition(primary, x - minX, direction));
  }
  return positions;
}
export function layoutTaskGraph(
  nodes: Node[],
  edges: Edge[],
  direction: 'TB' | 'LR' = 'TB'
): Node[] {
  if (!nodes.length) return [];
  const graph = buildLayeredGraph(nodes, edges);
  const positions = nodePositions(graph, positionLayers(graph), direction);
  return nodes.map((node) => ({ ...node, position: positions.get(node.id) ?? { x: 0, y: 0 } }));
}
