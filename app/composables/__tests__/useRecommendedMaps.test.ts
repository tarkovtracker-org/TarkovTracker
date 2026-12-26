import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive, ref } from 'vue';
import { useRecommendedMaps } from '@/composables/useRecommendedMaps';
import type { TarkovMap, Task } from '@/types/tarkov';
const mockStores = vi.hoisted(() => ({
  metadataStore: {
    maps: [] as Array<TarkovMap & { mergedIds?: string[] }>,
    mapsWithSvg: [] as Array<TarkovMap & { mergedIds?: string[] }>,
    tasks: [] as Task[],
    sortedTraders: [] as Array<{ id: string; name: string; normalizedName: string }>,
    tasksObjectivesHydrated: true,
    prestigeTaskMap: new Map<string, number>(),
    getExcludedTaskIdsForEdition: (_edition?: number) => new Set<string>(),
  },
  preferencesStore: {
    mapTeamAllHidden: false,
    getHiddenTaskIds: [] as string[],
    getMapHiddenTaskIds: [] as string[],
    getPinnedTaskIds: [] as string[],
    getHideNonKappaTasks: false,
    getShowLightkeeperTasks: true,
    getShowNonSpecialTasks: true,
    getOnlyTasksWithRequiredKeys: false,
  },
  progressStore: {
    visibleTeamStores: { self: {} } as Record<string, unknown>,
    unlockedTasks: {} as Record<string, Record<string, boolean>>,
    tasksCompletions: {} as Record<string, Record<string, boolean>>,
    tasksFailed: {} as Record<string, Record<string, boolean>>,
    invalidTasks: {} as Record<string, Record<string, boolean>>,
    objectiveCompletions: {} as Record<string, Record<string, boolean>>,
    playerFaction: { self: 'USEC' } as Record<string, string>,
    getDisplayName: (id: string) => (id === 'self' ? 'You' : id),
  },
  tarkovStore: {
    getCurrentGameMode: () => 'pvp',
    getPMCFaction: () => 'USEC',
    getPrestigeLevel: () => 0,
    getGameEdition: () => 0 as number | undefined,
    isTaskComplete: () => false,
    isTaskObjectiveComplete: () => false,
  },
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => mockStores.metadataStore,
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => reactive(mockStores.preferencesStore),
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => mockStores.progressStore,
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => mockStores.tarkovStore,
}));
const createTask = (id: string, mapId: string, overrides: Partial<Task> = {}): Task => ({
  id,
  name: id,
  factionName: 'Any',
  objectives: [
    {
      id: `obj-${id}`,
      taskId: id,
      type: 'mark',
      maps: [{ id: mapId, name: mapId }],
    },
  ],
  ...overrides,
});
describe('useRecommendedMaps', () => {
  beforeEach(() => {
    mockStores.metadataStore.maps = [
      { id: 'customs', name: 'Customs', normalizedName: 'customs' },
      { id: 'woods', name: 'Woods', normalizedName: 'woods' },
    ];
    mockStores.metadataStore.mapsWithSvg = [
      { id: 'customs', name: 'Customs', normalizedName: 'customs', mergedIds: ['customs'] },
      { id: 'woods', name: 'Woods', normalizedName: 'woods', mergedIds: ['woods'] },
    ];
    mockStores.metadataStore.tasks = [
      createTask('t-customs', 'customs'),
      createTask('t-woods', 'woods'),
    ];
    mockStores.metadataStore.sortedTraders = [];
    mockStores.metadataStore.prestigeTaskMap = new Map<string, number>();
    mockStores.metadataStore.getExcludedTaskIdsForEdition = () => new Set<string>();
    mockStores.preferencesStore.mapTeamAllHidden = false;
    mockStores.preferencesStore.getHiddenTaskIds = [];
    mockStores.preferencesStore.getMapHiddenTaskIds = [];
    mockStores.preferencesStore.getPinnedTaskIds = [];
    mockStores.preferencesStore.getHideNonKappaTasks = false;
    mockStores.preferencesStore.getShowLightkeeperTasks = true;
    mockStores.preferencesStore.getShowNonSpecialTasks = true;
    mockStores.preferencesStore.getOnlyTasksWithRequiredKeys = false;
    mockStores.progressStore.visibleTeamStores = { self: {} };
    mockStores.progressStore.unlockedTasks = {
      't-customs': { self: true },
      't-woods': { self: true },
    };
    mockStores.progressStore.tasksCompletions = {};
    mockStores.progressStore.tasksFailed = {};
    mockStores.progressStore.invalidTasks = {};
    mockStores.progressStore.objectiveCompletions = {};
    mockStores.progressStore.playerFaction = { self: 'USEC' };
    mockStores.tarkovStore.getPrestigeLevel = () => 0;
    mockStores.tarkovStore.getGameEdition = () => 0;
    mockStores.tarkovStore.isTaskComplete = () => false;
    mockStores.tarkovStore.isTaskObjectiveComplete = () => false;
  });
  it('excludes both list-hidden and map-hidden tasks for every member until unhidden', () => {
    mockStores.progressStore.visibleTeamStores = { self: {}, mate: {} };
    mockStores.progressStore.unlockedTasks = {
      't-customs': { self: true, mate: true },
      't-woods': { self: true, mate: true },
    };
    const preferences = reactive(mockStores.preferencesStore);
    preferences.getMapHiddenTaskIds = ['t-customs'];
    preferences.getHiddenTaskIds = ['t-woods'];
    const mode = ref<'solo' | 'squad'>('solo');
    const { items, hasAnyItems } = useRecommendedMaps(mode);
    expect(items.value).toEqual([]);
    mode.value = 'squad';
    expect(items.value).toEqual([]);
    expect(hasAnyItems.value).toBe(false);
    preferences.getHiddenTaskIds = [];
    expect(items.value.map((item) => item.mapId)).toEqual(['woods']);
    expect(items.value[0]?.breakdown).toMatchObject({
      activeMemberCount: 2,
      sharedTaskCount: 1,
      totalScore: 66,
    });
    preferences.getMapHiddenTaskIds = ['t-customs', 't-woods'];
    expect(items.value).toEqual([]);
    expect(hasAnyItems.value).toBe(false);
  });
  it('removes teammate maps and shared bonuses when team map objectives are hidden', () => {
    mockStores.progressStore.visibleTeamStores = { self: {}, mate: {} };
    mockStores.progressStore.unlockedTasks = {
      't-customs': { self: true, mate: true },
      't-woods': { mate: true },
    };
    const preferences = reactive(mockStores.preferencesStore);
    const { items, hasVisibleTeammates, visibleMemberCount } = useRecommendedMaps('squad');
    expect(items.value.map((item) => item.mapId)).toEqual(['customs', 'woods']);
    preferences.mapTeamAllHidden = true;
    expect(hasVisibleTeammates.value).toBe(false);
    expect(visibleMemberCount.value).toBe(1);
    expect(items.value.map((item) => item.mapId)).toEqual(['customs']);
    expect(items.value[0]?.breakdown).toMatchObject({
      activeMemberCount: 1,
      sharedTaskCount: 0,
      totalScore: 10,
    });
    preferences.mapTeamAllHidden = false;
    expect(hasVisibleTeammates.value).toBe(true);
    expect(items.value[0]?.breakdown.totalScore).toBe(66);
    expect(items.value).toHaveLength(2);
  });
  it('uses merged mapsWithSvg entries so Factory day and night combine into one slot', () => {
    mockStores.metadataStore.maps = [
      { id: 'factory-day', name: 'Factory', normalizedName: 'factory' },
      { id: 'factory-night', name: 'Night Factory', normalizedName: 'night-factory' },
    ];
    mockStores.metadataStore.mapsWithSvg = [
      {
        id: 'factory-day',
        name: 'Factory',
        normalizedName: 'factory',
        mergedIds: ['factory-day', 'factory-night'],
      },
    ];
    mockStores.metadataStore.tasks = [
      createTask('t-day', 'factory-day'),
      createTask('t-night', 'factory-night'),
    ];
    mockStores.progressStore.unlockedTasks = {
      't-day': { self: true },
      't-night': { self: true },
    };
    const { items } = useRecommendedMaps('solo');
    expect(items.value).toHaveLength(1);
    expect(items.value[0]?.mapId).toBe('factory-day');
    expect(items.value[0]?.breakdown.taskCount).toBe(2);
    expect(items.value[0]?.breakdown.totalScore).toBe(20);
  });
  it('boosts pinned tasks and propagates dashboard filter state', () => {
    mockStores.preferencesStore.getPinnedTaskIds = ['t-woods'];
    mockStores.preferencesStore.getOnlyTasksWithRequiredKeys = true;
    mockStores.metadataStore.tasks = [
      createTask('t-customs', 'customs', { requiredKeys: [{ keys: [{ id: 'k1', name: 'Key' }] }] }),
      createTask('t-woods', 'woods', { requiredKeys: [{ keys: [{ id: 'k2', name: 'Key 2' }] }] }),
    ];
    const { items, filtersActive } = useRecommendedMaps('solo');
    expect(filtersActive.value).toBe(true);
    expect(items.value[0]?.mapId).toBe('woods');
    expect(items.value[0]?.highlights).toContain('pinned');
  });
  it('applies edition and prestige restrictions per member rather than hiding teammate quests', () => {
    mockStores.metadataStore.prestigeTaskMap = new Map([['t-prestige', 1]]);
    mockStores.metadataStore.getExcludedTaskIdsForEdition = (edition?: number) =>
      edition === 0 ? new Set(['t-edition']) : new Set();
    mockStores.metadataStore.tasks = [
      createTask('t-prestige', 'woods'),
      createTask('t-edition', 'woods'),
    ];
    mockStores.tarkovStore.getPrestigeLevel = () => 0;
    mockStores.tarkovStore.getGameEdition = () => 0;
    mockStores.progressStore.visibleTeamStores = {
      self: { $state: { gameEdition: 0, currentGameMode: 'pvp', pvp: { prestigeLevel: 0 } } },
      'mate-1': { $state: { gameEdition: 5, currentGameMode: 'pvp', pvp: { prestigeLevel: 1 } } },
    };
    mockStores.progressStore.playerFaction = { self: 'USEC', 'mate-1': 'USEC' };
    mockStores.progressStore.unlockedTasks = {
      't-prestige': { self: true, 'mate-1': true },
      't-edition': { self: true, 'mate-1': true },
    };
    const mode = ref<'solo' | 'squad'>('solo');
    const { items, hasAnyItems } = useRecommendedMaps(mode);
    expect(items.value).toEqual([]);
    expect(hasAnyItems.value).toBe(true);
    mode.value = 'squad';
    expect(items.value).toHaveLength(1);
    expect(items.value[0]?.mapId).toBe('woods');
    expect(items.value[0]?.breakdown.taskCount).toBe(2);
  });
  it('detects visible teammates and scores overlapping squad tasks', () => {
    mockStores.progressStore.visibleTeamStores = { 'mate-1': {}, self: {} };
    mockStores.progressStore.playerFaction = { self: 'USEC', 'mate-1': 'USEC' };
    mockStores.progressStore.unlockedTasks = {
      't-customs': { self: true },
      't-woods': { self: true, 'mate-1': true },
    };
    const mode = ref<'solo' | 'squad'>('squad');
    const { items, hasVisibleTeammates, visibleMemberCount } = useRecommendedMaps(mode);
    expect(hasVisibleTeammates.value).toBe(true);
    expect(visibleMemberCount.value).toBe(2);
    expect(items.value[0]?.mapId).toBe('woods');
    expect(items.value[0]?.breakdown.sharedTaskCount).toBe(1);
    expect(items.value[0]?.breakdown.activeMemberCount).toBe(2);
  });
});
