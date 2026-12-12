import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTaskCounts } from '@/composables/useTaskCounts';
import type { Task } from '@/types/tarkov';
const task = (id: string) =>
  ({ id, name: id, factionName: 'Any', trader: { id: 'trader-1', name: 'Trader' } }) as Task;
const metadataStore = {
  tasks: [
    task('available'),
    task('hidden-available'),
    task('hidden-locked'),
    task('hidden-done'),
    task('hidden-failed'),
  ],
  tasksObjectivesHydrated: true,
  prestigeTaskMap: new Map<string, number>(),
  getExcludedTaskIdsForEdition: () => new Set<string>(),
};
const preferencesStore = {
  getHideNonKappaTasks: false,
  getShowLightkeeperTasks: true,
  getShowNonSpecialTasks: true,
  getOnlyTasksWithRequiredKeys: false,
  getHiddenTaskIds: [] as string[],
};
const progressStore = {
  visibleTeamStores: { self: {} },
  playerFaction: { self: 'USEC' },
  unlockedTasks: {
    available: { self: true },
    'hidden-available': { self: true },
    'hidden-done': { self: true },
    'hidden-failed': { self: true },
  },
  getTaskStatus: (_user: string, id: string) => {
    if (id === 'hidden-failed') return 'failed';
    return id === 'hidden-done' ? 'completed' : 'incomplete';
  },
  invalidTasks: {},
};
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: () => metadataStore }));
vi.mock('@/stores/usePreferences', () => ({ usePreferencesStore: () => preferencesStore }));
vi.mock('@/stores/useProgress', () => ({ useProgressStore: () => progressStore }));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({ getPrestigeLevel: () => 0, getGameEdition: () => 1 }),
}));
describe('useTaskCounts hidden tasks', () => {
  beforeEach(() => {
    preferencesStore.getHiddenTaskIds = [];
  });
  it('counts mixed-team work in each matching view and excludes invalid faction-only work', () => {
    const originalProgress = { ...progressStore };
    const originalTasks = metadataStore.tasks;
    try {
      metadataStore.tasks = [task('mixed'), { ...task('faction'), factionName: 'USEC' }];
      Object.assign(progressStore, {
        visibleTeamStores: { self: {}, teammate: {} },
        playerFaction: { self: 'USEC', teammate: 'BEAR' },
        unlockedTasks: { mixed: { self: true }, faction: { self: true } },
        invalidTasks: { faction: { self: true } },
        getTaskStatus: (id: string, taskId: string) =>
          id === 'teammate' && taskId === 'mixed' ? 'failed' : 'incomplete',
      });
      const { calculateStatusCounts, calculateTraderCounts } = useTaskCounts();
      expect(calculateStatusCounts('all')).toEqual({
        all: 2,
        available: 1,
        locked: 0,
        completed: 0,
        failed: 1,
      });
      expect(calculateTraderCounts('all', 'available')).toEqual({ 'trader-1': 1 });
    } finally {
      metadataStore.tasks = originalTasks;
      Object.assign(progressStore, originalProgress);
    }
  });
  it('counts only statuses belonging to selected traders', () => {
    const { calculateStatusCounts } = useTaskCounts();
    expect(calculateStatusCounts('self', ['another-trader'])).toEqual({
      all: 0,
      available: 0,
      locked: 0,
      completed: 0,
      failed: 0,
    });
    expect(calculateStatusCounts('self', ['trader-1', 'another-trader'])).toEqual({
      all: 5,
      available: 2,
      locked: 1,
      completed: 1,
      failed: 1,
    });
  });
  it('counts every task when nothing is hidden', () => {
    expect(useTaskCounts().calculateStatusCounts('self')).toEqual({
      all: 5,
      available: 2,
      locked: 1,
      completed: 1,
      failed: 1,
    });
  });
  it('leaves hidden tasks out of to-do counts but keeps them once completed', () => {
    preferencesStore.getHiddenTaskIds = [
      'hidden-available',
      'hidden-locked',
      'hidden-done',
      'hidden-failed',
    ];
    const { calculateStatusCounts, calculateTraderCounts } = useTaskCounts();
    expect(calculateStatusCounts('self')).toEqual({
      all: 1,
      available: 1,
      locked: 0,
      completed: 1,
      failed: 1,
    });
    expect(calculateTraderCounts('self', 'available')).toEqual({ 'trader-1': 1 });
    expect(calculateTraderCounts('self', 'locked')).toEqual({ 'trader-1': 0 });
    expect(calculateTraderCounts('self', 'all')).toEqual({ 'trader-1': 1 });
    expect(calculateTraderCounts('self', 'completed')).toEqual({ 'trader-1': 1 });
    expect(calculateTraderCounts('self', 'failed')).toEqual({ 'trader-1': 1 });
  });
  it('applies the same rule in the all-users view', () => {
    preferencesStore.getHiddenTaskIds = [
      'hidden-available',
      'hidden-locked',
      'hidden-done',
      'hidden-failed',
    ];
    expect(useTaskCounts().calculateStatusCounts('all')).toMatchObject({
      all: 1,
      available: 1,
      locked: 0,
      completed: 1,
      failed: 1,
    });
  });
});
