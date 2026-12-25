import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { useRecommendedMaps } from '@/composables/useRecommendedMaps';
import type { TarkovMap, Task } from '@/types/tarkov';
const mockStores = vi.hoisted(() => ({
  metadataStore: {
    maps: [] as Array<TarkovMap & { mergedIds?: string[] }>,
    tasks: [] as Task[],
    sortedTraders: [] as Array<{ id: string; name: string; normalizedName: string }>,
    tasksObjectivesHydrated: true,
    prestigeTaskMap: new Map<string, number>(),
    getExcludedTaskIdsForEdition: () => new Set<string>(),
  },
  preferencesStore: {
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
    taskEvaluations: {} as Record<string, Record<string, { available: boolean }>>,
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
    getGameEdition: () => 0,
    isTaskComplete: () => false,
    isTaskObjectiveComplete: () => false,
  },
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => mockStores.metadataStore,
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => mockStores.preferencesStore,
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
      { id: 'customs', name: 'Customs', normalizedName: 'customs', mergedIds: ['customs'] },
      { id: 'woods', name: 'Woods', normalizedName: 'woods', mergedIds: ['woods'] },
    ];
    mockStores.metadataStore.tasks = [
      createTask('t-customs', 'customs'),
      createTask('t-woods', 'woods'),
    ];
    mockStores.metadataStore.sortedTraders = [];
    mockStores.preferencesStore.getHiddenTaskIds = [];
    mockStores.preferencesStore.getMapHiddenTaskIds = [];
    mockStores.preferencesStore.getPinnedTaskIds = [];
    mockStores.preferencesStore.getHideNonKappaTasks = false;
    mockStores.preferencesStore.getShowLightkeeperTasks = true;
    mockStores.preferencesStore.getShowNonSpecialTasks = true;
    mockStores.preferencesStore.getOnlyTasksWithRequiredKeys = false;
    mockStores.progressStore.visibleTeamStores = { self: {} };
    mockStores.progressStore.taskEvaluations = {
      't-customs': { self: { available: true } },
      't-woods': { self: { available: true } },
    };
    mockStores.progressStore.tasksCompletions = {};
    mockStores.progressStore.tasksFailed = {};
    mockStores.progressStore.invalidTasks = {};
    mockStores.progressStore.objectiveCompletions = {};
    mockStores.progressStore.playerFaction = { self: 'USEC' };
    mockStores.tarkovStore.isTaskComplete = () => false;
    mockStores.tarkovStore.isTaskObjectiveComplete = () => false;
  });
  it('excludes tasks hidden via either hiddenTaskIds or mapHiddenTaskIds', () => {
    mockStores.preferencesStore.getMapHiddenTaskIds = ['t-customs'];
    const { items } = useRecommendedMaps('solo');
    expect(items.value.map((item) => item.mapId)).toEqual(['woods']);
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
  it('detects visible teammates and scores overlapping squad tasks', () => {
    mockStores.progressStore.visibleTeamStores = { 'mate-1': {}, self: {} };
    mockStores.progressStore.playerFaction = { self: 'USEC', 'mate-1': 'USEC' };
    mockStores.progressStore.taskEvaluations = {
      't-customs': { self: { available: true } },
      't-woods': { self: { available: true }, 'mate-1': { available: true } },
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
