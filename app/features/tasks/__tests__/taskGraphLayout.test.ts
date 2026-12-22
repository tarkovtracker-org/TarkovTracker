import { describe, expect, it } from 'vitest';
import { layoutTaskGraph } from '@/features/tasks/taskGraphLayout';
import type { Edge, Node } from '@vue-flow/core';
const fixtures: Array<{
  name: string;
  ids: string[];
  pairs: [string, string][];
  positions: [number, number][];
}> = [
  { name: 'empty', ids: [], pairs: [], positions: [] },
  {
    name: 'isolated',
    ids: ['a', 'b', 'c'],
    pairs: [],
    positions: [
      [0, 0],
      [260, 0],
      [520, 0],
    ],
  },
  {
    name: 'diamond and disconnected chain with long and dangling edges',
    ids: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    pairs: [
      ['a', 'b'],
      ['a', 'c'],
      ['b', 'd'],
      ['c', 'd'],
      ['a', 'd'],
      ['e', 'f'],
      ['f', 'g'],
      ['missing', 'a'],
      ['d', 'missing'],
    ],
    positions: [
      [130, 0],
      [0, 190],
      [260, 190],
      [130, 380],
      [520, 0],
      [520, 190],
      [520, 380],
    ],
  },
  {
    name: 'short leaf alongside long chain',
    ids: ['a', 'b', 'c', 'd', 'e', 'f'],
    pairs: [
      ['a', 'b'],
      ['a', 'c'],
      ['c', 'd'],
      ['d', 'e'],
      ['d', 'f'],
    ],
    positions: [
      [0, 0],
      [0, 190],
      [260, 190],
      [260, 380],
      [260, 570],
      [520, 570],
    ],
  },
  {
    name: 'rootless cycle',
    ids: ['a', 'b', 'c'],
    pairs: [
      ['a', 'b'],
      ['b', 'a'],
    ],
    positions: [
      [260, 0],
      [520, 0],
      [0, 0],
    ],
  },
  {
    name: 'upward sweep parent fallback',
    ids: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'],
    pairs: [
      ['1', '2'],
      ['1', '4'],
      ['1', '7'],
      ['2', '8'],
      ['3', '5'],
      ['3', '7'],
      ['3', '8'],
      ['4', '8'],
      ['5', '8'],
      ['6', '7'],
      ['6', '10'],
      ['8', '9'],
    ],
    positions: [
      [1300, 0],
      [476.66666666666663, 0],
      [520, 190],
      [216.66666666666666, 0],
      [780, 190],
      [260, 190],
      [736.6666666666666, 0],
      [0, 190],
      [487.5, 380],
      [487.5, 570],
      [1040, 190],
    ],
  },
  {
    name: 'merge reached through parent links beside an isolated node',
    ids: ['x', 'a', 'c', 'b'],
    pairs: [
      ['a', 'c'],
      ['b', 'c'],
    ],
    positions: [
      [520, 0],
      [0, 0],
      [130, 190],
      [260, 0],
    ],
  },
  {
    name: 'chain and merge components compacted side by side',
    ids: ['p', 'q', 'r', 's', 't', 'u'],
    pairs: [
      ['p', 'q'],
      ['r', 's'],
      ['t', 's'],
      ['u', 'p'],
    ],
    positions: [
      [520, 190],
      [520, 380],
      [0, 0],
      [130, 190],
      [260, 0],
      [520, 0],
    ],
  },
];
describe('layoutTaskGraph', () => {
  it('lays out a large trader graph with upright, separated cards on every rank', () => {
    const nodes: Node[] = Array.from({ length: 600 }, (_, i) => ({
      id: String(i),
      position: { x: 0, y: 0 },
    }));
    const edges: Edge[] = nodes
      .slice(12)
      .map(({ id }, i) => ({ id, source: String(i), target: id }));
    const result = layoutTaskGraph(nodes, edges, 'LR');
    expect(result).toHaveLength(nodes.length);
    for (let i = 0; i < result.length; i += 12) {
      const rank = result
        .slice(i, i + 12)
        .map((node) => node.position)
        .sort((a, b) => a.y - b.y);
      expect(rank.every((position) => position.x === (i / 12) * 300)).toBe(true);
      expect(rank.slice(1).every(({ y }, index) => y - rank[index]!.y >= 150)).toBe(true);
    }
  });
  for (const direction of ['TB', 'LR'] as const) {
    it.each(fixtures)('$name ' + direction, ({ ids, pairs, positions }) => {
      const nodes = ids.map((id) => ({
        id,
        position: { x: 999, y: 999 },
        data: { label: id },
      })) as Node[];
      const edges = pairs.map(([source, target], index) => ({
        id: String(index),
        source,
        target,
      })) as Edge[];
      const before = structuredClone({ nodes, edges });
      const result = layoutTaskGraph(nodes, edges, direction);
      expect(result.map((node) => node.position)).toEqual(
        positions.map(([x, y]) =>
          direction === 'TB' ? { x, y } : { x: (y / 190) * 300, y: (x * 150) / 260 }
        )
      );
      expect(result.map(({ position, ...node }) => node)).toEqual(
        nodes.map(({ position, ...node }) => node)
      );
      expect({ nodes, edges }).toEqual(before);
    });
  }
});
