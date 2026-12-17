import { describe, expect, it, vi } from 'vitest';
import {
  applyCompletedImports,
  applyFailedImports,
  applyModeImports,
  applyStartedImports,
  shouldStartImportedTask,
  type ImportTaskSets,
} from '@/utils/eft-logs/progressApply';
import type { Task } from '@/types/tarkov';
const makeStore = () => {
  const methods = {
    getCurrentProgressData: () => ({ taskCompletions: { complete: true } }),
    isTaskComplete: (id: string) => id === 'complete',
    recordEftQuestCompletionTime: vi.fn(),
    setTaskActive: vi.fn(),
    setTaskComplete: vi.fn(),
    setTaskFailed: vi.fn(),
    switchGameMode: vi.fn().mockResolvedValue(undefined),
  };
  return { methods, store: methods as unknown as Parameters<typeof applyModeImports>[0] };
};
const catalog = (...ids: string[]): Map<string, Task> => new Map(ids.map((id) => [id, { id }]));
describe('EFT import progress application', () => {
  it('writes completion dates in order without overriding explicit starts/failures', () => {
    const { methods, store } = makeStore();
    applyCompletedImports(
      store,
      catalog('later', 'earlier', 'explicit'),
      new Set(['later', 'earlier', 'explicit']),
      new Map([
        ['earlier', 1000],
        ['later', 2000],
        ['explicit', 3000],
      ]),
      new Set(['explicit'])
    );
    expect(methods.setTaskComplete.mock.calls).toEqual([['earlier'], ['later']]);
    expect(methods.recordEftQuestCompletionTime.mock.calls).toEqual([
      ['earlier', 1000],
      ['later', 2000],
    ]);
  });
  it('allows a failed task to restart without restarting a completed task', () => {
    expect(shouldStartImportedTask(false, { complete: true, failed: true })).toBe(true);
    expect(shouldStartImportedTask(false, { complete: true, failed: false })).toBe(false);
    expect(shouldStartImportedTask(true, { complete: false, failed: true })).toBe(false);
    const { methods, store } = makeStore();
    applyStartedImports(
      store,
      catalog('new', 'complete', 'already-imported'),
      new Set(['already-imported']),
      new Set(['complete', 'already-imported', 'new'])
    );
    expect(methods.setTaskActive.mock.calls).toEqual([['new']]);
  });
  it('marks an imported failure as manual and leaves completed tasks alone', () => {
    const { methods, store } = makeStore();
    applyFailedImports(store, catalog('complete', 'failed'), new Set(['complete', 'failed']));
    expect(methods.setTaskFailed.mock.calls).toEqual([['failed', { manual: true }]]);
  });
  it('does not apply a mode’s imports after losing session ownership during a switch', async () => {
    const { methods, store } = makeStore();
    const sets: ImportTaskSets = {
      completed: { pvp: new Set(), pve: new Set(['task']), seasonal: new Set() },
      completedAt: { pvp: new Map(), pve: new Map(), seasonal: new Map() },
      started: { pvp: new Set(), pve: new Set(['started']), seasonal: new Set() },
      failed: { pvp: new Set(), pve: new Set(['failed']), seasonal: new Set() },
    };
    const onSwitched = vi.fn();
    await expect(
      applyModeImports(
        store,
        new Map([['pve', [{ id: 'task' }, { id: 'started' }, { id: 'failed' }]]]),
        'pve',
        'pvp',
        sets,
        onSwitched,
        () => false
      )
    ).resolves.toBe('pve');
    expect(onSwitched).toHaveBeenCalledWith('pve');
    expect(methods.switchGameMode).toHaveBeenCalledWith('pve');
    expect(methods.setTaskComplete).not.toHaveBeenCalled();
    expect(methods.setTaskActive).not.toHaveBeenCalled();
    expect(methods.setTaskFailed).not.toHaveBeenCalled();
  });
});
