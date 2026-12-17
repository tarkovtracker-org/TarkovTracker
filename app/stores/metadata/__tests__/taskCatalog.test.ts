import taskAliasesFixture from '@tarkovtracker/progress-contracts/fixtures/task-id-aliases.json';
import {
  emptyTaskIdAliases,
  parseTaskIdAliases,
} from '@tarkovtracker/progress-contracts/taskIdAliases';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isReactive, reactive } from 'vue';
import {
  cachedTaskAliasesNeedVerification,
  canMergeTaskUpdates,
  catalogLists,
  catalogSizes,
  indexTaskUpdates,
  logDuplicateObjectiveUpdates,
  logUnmappedRewardUpdates,
  mergeTaskUpdates,
  normalizeCatalogTasks,
  readCatalogTaskIdAliases,
  withObjectiveUpdate,
  withPrimaryObjectiveItems,
  withRewardUpdate,
} from '@/stores/metadata/taskCatalog';
import { logger } from '@/utils/logger';
import type { TarkovItem, Task, TaskObjective, Trader } from '@/types/tarkov';
vi.mock('@/utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
const item = (id: string) => ({ id, name: id }) as TarkovItem;
const aliasesMapping = (tasks: Record<string, string>) => {
  const aliases = emptyTaskIdAliases();
  aliases.modes.regular.tasks = tasks;
  return aliases;
};
describe('readCatalogTaskIdAliases', () => {
  const current = emptyTaskIdAliases();
  it('keeps the current ledger for unverified catalogs', () => {
    expect(readCatalogTaskIdAliases(current, taskAliasesFixture as never, false)).toBe(current);
    expect(readCatalogTaskIdAliases(undefined, taskAliasesFixture as never, false)).toBeUndefined();
  });
  it('records verified absence without discarding a known ledger', () => {
    expect(readCatalogTaskIdAliases(current, undefined, true)).toBe(current);
    expect(readCatalogTaskIdAliases(undefined, undefined, true)).toBeNull();
  });
  it('adopts a verified ledger as a raw value', () => {
    const adopted = readCatalogTaskIdAliases(current, taskAliasesFixture as never, true);
    expect(adopted).toEqual(parseTaskIdAliases(taskAliasesFixture));
    expect(isReactive(reactive({ adopted }).adopted)).toBe(false);
  });
});
describe('cachedTaskAliasesNeedVerification', () => {
  it('needs no check without cached retired ids', () => {
    expect(cachedTaskAliasesNeedVerification(undefined, null)).toBe(false);
    expect(cachedTaskAliasesNeedVerification(emptyTaskIdAliases(), undefined)).toBe(false);
  });
  it('needs no check when the verified ledger maps every cached id identically', () => {
    const cached = aliasesMapping({ retired: 'canonical' });
    const verified = aliasesMapping({ retired: 'canonical', other: 'target' });
    expect(cachedTaskAliasesNeedVerification(cached, verified)).toBe(false);
  });
  it('needs a check when a cached id is unverified or maps elsewhere', () => {
    const cached = aliasesMapping({ retired: 'canonical' });
    expect(cachedTaskAliasesNeedVerification(cached, null)).toBe(true);
    expect(cachedTaskAliasesNeedVerification(cached, aliasesMapping({}))).toBe(true);
    expect(cachedTaskAliasesNeedVerification(cached, aliasesMapping({ retired: 'other' }))).toBe(
      true
    );
  });
});
describe('catalog lists', () => {
  const partial = { tasks: [{ id: 'task' }] } as never;
  it('reports omitted lists as empty', () => {
    expect(catalogSizes(partial)).toEqual({ tasks: 1, maps: 0, traders: 0 });
    expect(catalogLists(partial)).toEqual({ tasks: [{ id: 'task' }], maps: [], traders: [] });
  });
  it('keeps the supplied list instances', () => {
    const data = { tasks: [], maps: [{ id: 'map', name: 'Map' }], traders: [] };
    const lists = catalogLists(data);
    expect(lists.maps).toBe(data.maps);
    expect(lists.tasks).toBe(data.tasks);
    expect(catalogSizes(data)).toEqual({ tasks: 0, maps: 1, traders: 0 });
  });
});
describe('withPrimaryObjectiveItems', () => {
  it('returns empty lists unchanged', () => {
    const empty: TaskObjective[] = [];
    expect(withPrimaryObjectiveItems(empty)).toBe(empty);
    expect(withPrimaryObjectiveItems(undefined as never)).toBeUndefined();
  });
  it('defaults the primary item from the accepted items only when it is missing', () => {
    const missing = { id: 'missing', items: [item('first'), item('second')] };
    const kept = { id: 'kept', item: item('own'), items: [item('first')] };
    const none = { id: 'none', items: [] };
    const [filled, ownItem, noItems, empty] = withPrimaryObjectiveItems([
      missing,
      kept,
      none,
      null as never,
    ]);
    expect(filled).toEqual({ ...missing, item: item('first') });
    expect(ownItem).toBe(kept);
    expect(noItems).toBe(none);
    expect(empty).toBeNull();
  });
});
describe('normalizeCatalogTasks', () => {
  const prapor = { id: 'prapor', name: 'Prapor', imageLink: 'prapor.png' } as Trader;
  it('completes task traders from the catalog and keeps unknown references', () => {
    const [known, unknown, absent] = normalizeCatalogTasks(
      [
        { id: 'a', trader: { id: 'prapor', name: 'Localized Prapor' } },
        { id: 'b', trader: { id: 'skier', name: 'Skier' } },
        { id: 'c' },
      ],
      [prapor]
    );
    expect(known?.trader).toEqual({
      id: 'prapor',
      name: 'Localized Prapor',
      imageLink: 'prapor.png',
    });
    expect(unknown?.trader).toEqual({ id: 'skier', name: 'Skier' });
    expect(absent?.trader).toBeUndefined();
  });
  it('drops missing tasks and normalizes both objective lists', () => {
    const tasks = normalizeCatalogTasks(
      [
        null as never,
        {
          id: 'task',
          objectives: { 0: { id: 'obj', items: [item('key')] } } as never,
          failConditions: [{ id: 'fail' }],
        },
      ],
      []
    );
    expect(tasks).toEqual([
      {
        id: 'task',
        trader: undefined,
        objectives: [{ id: 'obj', items: [item('key')], item: item('key') }],
        failConditions: [{ id: 'fail' }],
      },
    ]);
    expect(normalizeCatalogTasks([{ id: 'bare' }], [])[0]).toMatchObject({
      objectives: [],
      failConditions: [],
    });
  });
});
describe('task detail updates', () => {
  const tasks: Task[] = [
    { id: 'a', name: 'A', objectives: [{ id: 'old' }], startRewards: { items: [] } },
    { id: 'b', name: 'B' },
  ];
  it('indexes usable updates by task id and counts repeated ids', () => {
    const first = { id: 'a', objectives: [] };
    const last = { id: 'a', objectives: [{ id: 'new' }] };
    const updates = indexTaskUpdates([first, null, undefined, { id: '' }, last, { id: 'c' }]);
    expect([...updates.byId.entries()]).toEqual([
      ['a', last],
      ['c', { id: 'c' }],
    ]);
    expect(updates.duplicates).toBe(1);
    expect(indexTaskUpdates(undefined)).toEqual({ byId: new Map(), duplicates: 0 });
  });
  it('merges only when both updates and loaded tasks exist', () => {
    const updates = new Map([['a', {}]]);
    expect(canMergeTaskUpdates(updates, tasks)).toBe(true);
    expect(canMergeTaskUpdates(new Map(), tasks)).toBe(false);
    expect(canMergeTaskUpdates(updates, [])).toBe(false);
  });
  it('applies matching updates and keeps other tasks untouched', () => {
    const apply = vi.fn((task: Task, update: { name: string }) => ({ ...task, name: update.name }));
    const merge = mergeTaskUpdates(tasks, new Map([['b', { name: 'Updated B' }]]), apply);
    expect(merge.matched).toBe(1);
    expect(merge.tasks[0]).toBe(tasks[0]);
    expect(merge.tasks[1]).toEqual({ id: 'b', name: 'Updated B' });
    expect(apply).toHaveBeenCalledOnce();
    expect(mergeTaskUpdates(tasks, new Map([['zzz', { name: 'none' }]]), apply).matched).toBe(0);
  });
  it('replaces only the objective lists an update carries', () => {
    const task = tasks[0]!;
    const objectives = withObjectiveUpdate(task, {
      id: 'a',
      objectives: [{ id: 'new', items: [item('gun')] }],
    });
    expect(objectives.objectives).toEqual([{ id: 'new', items: [item('gun')], item: item('gun') }]);
    expect(objectives.failConditions).toBeUndefined();
    const failures = withObjectiveUpdate(task, {
      id: 'a',
      failConditions: { 0: { id: 'f' } } as never,
    });
    expect(failures.objectives).toBe(task.objectives);
    expect(failures.failConditions).toEqual([{ id: 'f' }]);
  });
  it('replaces only the reward groups an update carries', () => {
    const task = tasks[0]!;
    const finishRewards = { items: [{ count: 1, item: item('salewa') }] };
    const updated = withRewardUpdate(task, { id: 'a', finishRewards });
    expect(updated.startRewards).toBe(task.startRewards);
    expect(updated.finishRewards).toBe(finishRewards);
    expect(updated.failureOutcome).toBeUndefined();
    const cleared = withRewardUpdate(task, {
      id: 'a',
      startRewards: null as never,
      failureOutcome: finishRewards,
    });
    expect(cleared.startRewards).toBeNull();
    expect(cleared.failureOutcome).toBe(finishRewards);
  });
});
describe('task update diagnostics', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('reports duplicate objective updates in development only', () => {
    logDuplicateObjectiveUpdates(0, 3);
    expect(logger.debug).not.toHaveBeenCalled();
    logDuplicateObjectiveUpdates(2, 3);
    expect(logger.debug).toHaveBeenCalledExactlyOnceWith(
      '[MetadataStore] Duplicate task objective updates detected',
      { duplicateUpdates: 2, updates: 3 }
    );
    vi.mocked(logger.debug).mockClear();
    vi.stubEnv('DEV', false);
    logDuplicateObjectiveUpdates(2, 3);
    expect(logger.debug).not.toHaveBeenCalled();
  });
  it('reports reward updates that miss loaded tasks or repeat ids in development only', () => {
    const clean = { unmatchedUpdates: 0, duplicateUpdates: 0, loadedTasks: 4, updates: 4 };
    logUnmappedRewardUpdates(clean);
    expect(logger.debug).not.toHaveBeenCalled();
    for (const report of [
      { ...clean, unmatchedUpdates: 1 },
      { ...clean, duplicateUpdates: 1 },
    ]) {
      logUnmappedRewardUpdates(report);
      expect(logger.debug).toHaveBeenLastCalledWith(
        '[MetadataStore] Task reward updates did not map cleanly to loaded tasks',
        report
      );
    }
    vi.mocked(logger.debug).mockClear();
    vi.stubEnv('DEV', false);
    logUnmappedRewardUpdates({ ...clean, unmatchedUpdates: 1 });
    expect(logger.debug).not.toHaveBeenCalled();
  });
});
