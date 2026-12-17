import { describe, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';
import { useItemAdvice } from '@/features/omnibar/useItemAdvice';
import type {
  HideoutModule,
  NeededItemHideoutModule,
  NeededItemTaskObjective,
  TarkovItem,
} from '@/types/tarkov';
const catalog = vi.hoisted(() => ({
  tasks: new Map<string, { name?: string }>([
    ['task-named', { name: 'Debut' }],
    ['task-unnamed', {}],
    ['task-blank', { name: '' }],
  ]),
  stations: new Map<string, { name?: string }>([
    ['station-named', { name: 'Workbench' }],
    ['station-unnamed', {}],
    ['station-blank', { name: '' }],
  ]),
  taskNeeds: [] as unknown[],
  moduleNeeds: [] as unknown[],
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    tasks: [],
    hideoutModules: [],
    neededItemTaskObjectives: catalog.taskNeeds,
    neededItemHideoutModules: catalog.moduleNeeds,
    itemsFullLoaded: true,
    ensureItemsFullLoaded: vi.fn(),
    getTaskById: (id: string) => catalog.tasks.get(id),
    getStationById: (id: string) => catalog.stations.get(id),
  }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    currentGameMode: 'pvp',
    isTaskComplete: () => false,
    isTaskObjectiveComplete: () => false,
    isHideoutModuleComplete: () => false,
    isHideoutPartComplete: () => false,
    getObjectiveCount: () => 0,
    getHideoutPartCount: () => 0,
  }),
}));
vi.mock('@/stores/useProgress', () => ({ useProgressStore: () => ({ visibleTeamStores: {} }) }));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({ getHiddenTaskIds: [], itemsTeamAllHidden: true }),
}));
vi.mock('@/features/stash-import/useStashSellAdvice', async () => {
  const { ref } = await import('vue');
  return { useSellCatalogUnavailable: () => ref(false), outsideProtectedCategories: () => true };
});
vi.mock('@/features/stash-import/sellAdvice', () => ({
  remainingSellUses: () => ({ itemIds: new Set(), categoryIds: new Set() }),
}));
const item = { id: 'item-1' } as TarkovItem;
const taskNeed = (taskId: string): NeededItemTaskObjective => ({
  needType: 'taskObjective',
  taskId,
  id: `objective-${taskId}`,
  item,
  count: 1,
});
const moduleNeed = (stationId: string, level: number): NeededItemHideoutModule => ({
  needType: 'hideoutModule',
  id: `part-${stationId}`,
  item,
  count: 1,
  hideoutModule: { id: `module-${stationId}`, stationId, level } as HideoutModule,
});
describe('useItemAdvice', () => {
  it('labels own needs by task name or station level, falling back to their IDs', () => {
    catalog.taskNeeds.push(
      ...['task-named', 'task-unnamed', 'task-blank', 'task-missing'].map(taskNeed)
    );
    catalog.moduleNeeds.push(
      moduleNeed('station-named', 2),
      moduleNeed('station-unnamed', 1),
      moduleNeed('station-blank', 3),
      moduleNeed('station-missing', 4)
    );
    const scope = effectScope();
    const advise = scope.run(() => useItemAdvice(() => false))!;
    const verdict = advise(item);
    scope.stop();
    expect(verdict.self.map((demand) => demand.name)).toEqual([
      'Debut',
      'task-unnamed',
      '',
      'task-missing',
      'Workbench 2',
      'station-unnamed 1',
      ' 3',
      'station-missing 4',
    ]);
    expect(verdict.status).toBe('keep');
  });
});
