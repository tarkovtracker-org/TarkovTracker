import { describe, expect, it } from 'vitest';
import {
  buildTaskGraphEdges,
  buildTaskGraphNodes,
  collectAncestorTaskIds,
  collectTraderTaskGraph,
  scopeTasksToAllowed,
  type TraderTaskGraph,
} from '@/features/tasks/taskGraphModel';
import { TASK_STATE } from '@/utils/constants';
import type { Task } from '@/types/tarkov';
const prapor = { id: 'prapor', name: 'Prapor', imageLink: 'prapor.png' };
const therapist = { id: 'therapist', name: 'Therapist' };
const task = (id: string, overrides: Partial<Task> = {}): Task => ({ id, name: id, ...overrides });
const byId = (tasks: Task[]) => new Map(tasks.map((entry) => [entry.id, entry]));
const graphOf = (tasks: Task[], traderId = 'prapor'): TraderTaskGraph => {
  const graph = collectTraderTaskGraph(tasks, traderId);
  if (!graph) throw new Error('expected a trader graph');
  return graph;
};
const nodeData = (graph: TraderTaskGraph, focusedTaskId: string | null = null) =>
  Object.fromEntries(
    buildTaskGraphNodes(graph, {}, focusedTaskId).map((node) => [node.id, node.data])
  );
describe('collectAncestorTaskIds', () => {
  it('walks from every seed and keeps seeds that have no task', () => {
    const tasks = [task('a', { parents: ['root'] }), task('root'), task('b', { parents: ['a'] })];
    const ids = collectAncestorTaskIds(['b', 'unknown'], byId(tasks));
    expect([...ids].sort((x, y) => x.localeCompare(y))).toEqual(['a', 'b', 'root', 'unknown']);
  });
  it('skips parents that are not in scope', () => {
    const tasks = [task('child', { parents: ['outside', 'inside'] }), task('inside')];
    expect([...collectAncestorTaskIds(['child'], byId(tasks))]).toEqual(['child', 'inside']);
  });
});
describe('scopeTasksToAllowed', () => {
  const tasks = [task('a'), task('b'), task('c')];
  it('keeps every task without an allow-list', () => {
    expect(scopeTasksToAllowed(tasks, null)).toBe(tasks);
    expect(scopeTasksToAllowed(tasks, undefined)).toBe(tasks);
  });
  it('keeps allowed tasks in list order', () => {
    expect(scopeTasksToAllowed(tasks, new Set(['c', 'a', 'x'])).map(({ id }) => id)).toEqual([
      'a',
      'c',
    ]);
  });
});
describe('collectTraderTaskGraph', () => {
  it('returns null when the trader has no task in scope', () => {
    expect(collectTraderTaskGraph([task('a', { trader: therapist })], 'prapor')).toBeNull();
    expect(collectTraderTaskGraph([], 'prapor')).toBeNull();
  });
  it('adds ancestors from other traders, sorted by ID', () => {
    const tasks = [
      task('own', { trader: prapor, parents: ['z-other', 'b-other'] }),
      task('z-other', { trader: therapist }),
      task('b-other', { trader: therapist, parents: ['a-root'] }),
      task('a-root'),
      task('unrelated', { trader: therapist }),
    ];
    const graph = graphOf(tasks);
    expect(graph.traderTasks.map(({ id }) => id)).toEqual(['own']);
    expect(graph.crossTraderIds).toEqual(['a-root', 'b-other', 'z-other']);
    expect([...graph.nodeIds].sort((x, y) => x.localeCompare(y))).toEqual([
      'a-root',
      'b-other',
      'own',
      'z-other',
    ]);
    expect(graph.tasksById.get('unrelated')?.id).toBe('unrelated');
  });
});
describe('buildTaskGraphNodes', () => {
  it('lists trader tasks first, then cross-trader ancestors', () => {
    const tasks = [
      task('second', { trader: prapor, parents: ['other'] }),
      task('first', { trader: prapor }),
      task('other', { trader: therapist }),
    ];
    const nodes = buildTaskGraphNodes(graphOf(tasks), {}, null);
    expect(nodes.map((node) => [node.id, node.data?.isCrossTrader])).toEqual([
      ['second', false],
      ['first', false],
      ['other', true],
    ]);
    expect(nodes[0]).toMatchObject({ type: 'taskNode', position: { x: 0, y: 0 } });
  });
  it('fills display defaults for missing task and trader fields', () => {
    const tasks = [
      task('bare', { name: undefined, trader: { id: 'prapor' } }),
      task('full', {
        trader: prapor,
        minPlayerLevel: 12,
        kappaRequired: true,
        lightkeeperRequired: true,
      }),
    ];
    const data = nodeData(graphOf(tasks));
    expect(data.bare).toMatchObject({
      taskName: 'Unknown',
      traderName: 'Unknown',
      traderId: 'prapor',
      traderImageLink: undefined,
      minPlayerLevel: 0,
      kappaRequired: false,
      lightkeeperRequired: false,
    });
    expect(data.full).toMatchObject({
      taskName: 'full',
      traderName: 'Prapor',
      traderImageLink: 'prapor.png',
      minPlayerLevel: 12,
      kappaRequired: true,
      lightkeeperRequired: true,
    });
  });
  it('uses placeholder trader fields for a cross-trader ancestor without a trader', () => {
    const tasks = [task('own', { trader: prapor, parents: ['traderless'] }), task('traderless')];
    expect(nodeData(graphOf(tasks)).traderless).toMatchObject({
      traderName: 'Unknown',
      traderId: '',
      traderImageLink: undefined,
      isCrossTrader: true,
    });
  });
  it('maps progress states to node statuses', () => {
    const tasks = [
      task('done', { trader: prapor }),
      task('started', { trader: prapor }),
      task('blocked', { trader: prapor }),
    ];
    const state = { done: TASK_STATE.COMPLETE, started: TASK_STATE.ACTIVE };
    const nodes = buildTaskGraphNodes(graphOf(tasks), state, null);
    expect(nodes.map((node) => node.data?.status)).toEqual(['completed', 'available', 'locked']);
  });
  it('marks roots and leaves by links to drawn tasks only', () => {
    const tasks = [
      task('top', { trader: prapor, children: ['middle', 'not-drawn'] }),
      task('middle', { trader: prapor, parents: ['top'], children: ['not-drawn'] }),
      task('orphan', { trader: prapor, parents: ['not-drawn'] }),
    ];
    const data = nodeData(graphOf(tasks));
    expect([data.top?.isRoot, data.top?.isLeaf]).toEqual([true, false]);
    expect([data.middle?.isRoot, data.middle?.isLeaf]).toEqual([false, true]);
    expect([data.orphan?.isRoot, data.orphan?.isLeaf]).toEqual([true, true]);
  });
  it('treats declared requirements as parents when graph parents are missing', () => {
    const tasks = [
      task('base', { trader: prapor }),
      task('follow-up', { trader: prapor, taskRequirements: [{ task: { id: 'base' } }] }),
    ];
    expect(nodeData(graphOf(tasks))['follow-up']?.isRoot).toBe(false);
  });
  it('keeps every node undimmed without a focused task', () => {
    const tasks = [task('a', { trader: prapor }), task('b', { trader: prapor })];
    for (const data of Object.values(nodeData(graphOf(tasks)))) {
      expect(data).toMatchObject({ isFocused: false, isInFocusChain: true, isDimmed: false });
    }
  });
  it('highlights the focused chain of ancestors and descendants', () => {
    const tasks = [
      task('root', { trader: prapor, children: ['focus'] }),
      task('focus', { trader: prapor, parents: ['root'], children: ['leaf'] }),
      task('leaf', { trader: prapor, parents: ['focus'] }),
      task('sibling', { trader: prapor, parents: ['root'] }),
    ];
    const data = nodeData(graphOf(tasks), 'focus');
    expect(data.focus).toMatchObject({ isFocused: true, isInFocusChain: true, isDimmed: false });
    expect(data.root).toMatchObject({ isFocused: false, isInFocusChain: true, isDimmed: false });
    expect(data.leaf).toMatchObject({ isInFocusChain: true, isDimmed: false });
    expect(data.sibling).toMatchObject({ isInFocusChain: false, isDimmed: true });
  });
  it('does not walk down through an ancestor of the focused task', () => {
    const tasks = [
      task('focus', { trader: prapor, parents: ['loop'], children: ['loop'] }),
      task('loop', { trader: prapor, children: ['focus', 'beyond'] }),
      task('beyond', { trader: prapor, parents: ['loop'] }),
    ];
    const data = nodeData(graphOf(tasks), 'focus');
    expect(data.loop?.isInFocusChain).toBe(true);
    expect(data.beyond).toMatchObject({ isInFocusChain: false, isDimmed: true });
  });
});
describe('buildTaskGraphEdges', () => {
  it('links drawn parents to drawn tasks in task order', () => {
    const tasks = [
      task('child', { parents: ['parent-b', 'parent-a', 'hidden'] }),
      task('parent-a'),
      task('parent-b', { taskRequirements: [{ task: { id: 'parent-a' } }] }),
      task('hidden'),
      task('undrawn', { parents: ['parent-a'] }),
    ];
    const nodes = ['child', 'parent-a', 'parent-b'].map((id) => ({ id, position: { x: 0, y: 0 } }));
    expect(buildTaskGraphEdges(tasks, nodes)).toEqual([
      {
        id: 'parent-b->child',
        source: 'parent-b',
        target: 'child',
        type: 'smoothstep',
        animated: false,
        pathOptions: { borderRadius: 12, offset: 28 },
      },
      expect.objectContaining({ id: 'parent-a->child', source: 'parent-a', target: 'child' }),
      expect.objectContaining({ id: 'parent-a->parent-b', source: 'parent-a' }),
    ]);
  });
  it('returns no edges when no parent is drawn', () => {
    const nodes = [{ id: 'solo', position: { x: 0, y: 0 } }];
    expect(buildTaskGraphEdges([task('solo', { parents: ['gone'] })], nodes)).toEqual([]);
  });
});
