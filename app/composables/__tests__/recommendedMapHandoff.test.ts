import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { computeInvalidProgress } from '@tarkovtracker/progress-contracts/progressInvalidation';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, defineStore, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, nextTick, reactive, ref } from 'vue';
import { useMapObjectiveMarks } from '@/composables/useMapObjectiveMarks';
import { useRecommendedMaps } from '@/composables/useRecommendedMaps';
import { useTaskFiltering } from '@/composables/useTaskFiltering';
import { useTaskRouteSync } from '@/composables/useTaskRouteSync';
import { useMapRequiredItems } from '@/features/maps/composables/useMapRequiredItems';
import { getListHiddenTaskIds } from '@/features/tasks/hiddenTasks';
import TaskObjective from '@/features/tasks/TaskObjective.vue';
import TaskTeamFilter from '@/features/tasks/TaskTeamFilter.vue';
import {
  getPersistedPreferencesState,
  resetPreferencesStoreForSessionTransition,
  usePreferencesStore,
} from '@/stores/usePreferences';
import { isTaskActive } from '@/utils/taskStatus';
import type { Task } from '@/types/tarkov';
import type { TaskFilterAndSortOptions } from '@/types/taskFilter';
const woods = { id: 'woods', name: 'Woods', mergedIds: ['woods'] };
const task: Task = {
  id: 'quest',
  name: 'Quest',
  factionName: 'Any',
  trader: { id: 'trader', name: 'Trader' },
  objectives: [
    {
      id: 'objective',
      type: 'mark',
      maps: [woods],
      possibleLocations: [{ map: woods, positions: [{ x: 1, y: 0, z: 2 }] }],
    },
  ],
};
const defaultObjectives = task.objectives;
const metadata = {
  tasks: [task],
  getTaskById: (id: string) => (id === task.id ? task : undefined),
  get objectives() {
    return task.objectives ?? [];
  },
  getObjectiveModeCountDifference: () => null,
  mapsWithSvg: [woods],
  sortedTraders: [],
  traders: [],
  tasksObjectivesHydrated: true,
  prestigeTaskMap: new Map<string, number>(),
  getExcludedTaskIdsForEdition: (_edition?: number) => new Set<string>(),
};
const useProgress = defineStore('handoffProgress', {
  state: () => ({
    teamStores: {},
    visibleTeamStores: {
      self: {},
      mate: { $state: { gameEdition: 5, currentGameMode: 'pvp', pvp: { prestigeLevel: 1 } } },
    },
    playerFaction: { self: 'USEC', mate: 'USEC' },
    unlockedTasks: { quest: { self: false, mate: true } },
    tasksCompletions: {},
    tasksFailed: {},
    invalidTasks: {},
    objectiveCompletions: {},
  }),
  actions: {
    getTaskStatus: () => 'incomplete',
    getDisplayName: (id: string) => id,
  },
});
vi.mock('@/stores/useProgress', () => ({ useProgressStore: () => useProgress() }));
vi.mock('@/stores/useTeamStore', () => ({
  useTeamStore: () => ({ teammates: ['mate'], teamMembers: ['self', 'mate'] }),
}));
vi.mock('@/stores/useSystemStore', () => ({
  useSystemStoreWithSupabase: () => ({
    hasInitiallyLoaded: ref(true),
    hasTeam: () => true,
    systemStore: { userTeam: 'team' },
  }),
}));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: () => metadata }));
const toggleObjective = vi.fn();
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getGameEdition: () => 1,
    getPrestigeLevel: () => 0,
    getPMCFaction: () => 'USEC',
    getCurrentGameMode: () => 'pvp',
    isTaskObjectiveComplete: () => false,
    getObjectiveCount: () => 0,
    toggleTaskObjectiveComplete: toggleObjective,
    isTaskComplete: () => false,
    isTaskFailed: () => false,
  }),
}));
type Query = Record<string, string | undefined>;
const route = reactive({ path: '/tasks/maps', query: {} as Query });
const navigate = async ({ query }: { query: Query }) => {
  route.query = query;
};
mockNuxtImport('useRoute', () => () => route);
mockNuxtImport('useRouter', () => () => ({
  currentRoute: { value: route },
  push: navigate,
  replace: navigate,
  beforeEach: vi.fn(),
  beforeResolve: vi.fn(),
  afterEach: vi.fn(),
  onError: vi.fn(),
}));
const openMap = (query: Query, maps = ref([woods])) => {
  route.query = query;
  return mount(
    defineComponent({
      setup() {
        useTaskRouteSync({ maps, traders: ref([]) });
        return () => h('div');
      },
    })
  );
};
const readMap = async () => {
  const prefs = usePreferencesStore();
  const options: TaskFilterAndSortOptions = {
    primaryView: prefs.getTaskPrimaryView,
    userView: prefs.getTaskUserView,
    secondaryView: prefs.getTaskSecondaryView,
    mapView: prefs.getTaskMapView,
    mergedMaps: [woods],
    traderView: 'all',
    sortMode: 'none',
    sortDirection: 'asc',
  };
  const filters = useTaskFiltering();
  await filters.updateVisibleTasks(options, false);
  const hidden = getListHiddenTaskIds(prefs.getHiddenTaskIds, {
    searchActive: false,
    secondaryView: options.secondaryView,
    focusTaskId: null,
  });
  const tasks = computed(() => filters.visibleTasks.value.filter((entry) => !hidden.has(entry.id)));
  const marks = useMapObjectiveMarks({
    tasks,
    mapId: computed(() => options.mapView),
    shouldShowCompletedObjectives: computed(() => false),
  });
  return {
    ids: tasks.value.map((entry) => entry.id),
    neededBy: tasks.value[0]?.neededBy,
    users: marks.mapObjectiveMarks.value[0]?.users,
    selfNeedsObjective: marks.mapObjectiveMarks.value[0]?.selfNeedsObjective,
    count: filters.calculateMapTaskCounts([woods], metadata.tasks, {
      hideGlobalTasks: true,
      userView: options.userView,
      secondaryView: 'available',
    }).woods?.total,
    available: filters.calculateStatusCounts(options.userView).available,
    trader: filters.calculateTraderCounts(options.userView).trader,
  };
};
describe('recommended map navigation', () => {
  let page: ReturnType<typeof openMap> | undefined;
  beforeEach(() => {
    setActivePinia(createPinia());
    toggleObjective.mockClear();
    route.path = '/tasks/maps';
    task.factionName = 'Any';
    task.objectives = defaultObjectives;
    woods.mergedIds = [woods.id];
    metadata.prestigeTaskMap.clear();
    metadata.getExcludedTaskIdsForEdition = () => new Set();
  });
  afterEach(() => {
    page?.unmount();
    page = undefined;
  });
  const restrictToTeammate = {
    edition: () => {
      metadata.getExcludedTaskIdsForEdition = (edition) => new Set(edition === 1 ? ['quest'] : []);
    },
    prestige: () => metadata.prestigeTaskMap.set('quest', 1),
    faction: () => {
      task.factionName = 'BEAR';
      useProgress().playerFaction.mate = 'BEAR';
    },
  };
  it.each(['ordinary', 'edition', 'prestige', 'faction'] as const)(
    'shows a teammate’s %s objective in the list, counts and markers',
    async (kind) => {
      const prefs = usePreferencesStore();
      prefs.setTaskUserView('self');
      prefs.setTaskSharedByAllOnly(true);
      if (kind !== 'ordinary') {
        useProgress().unlockedTasks.quest.self = true;
        restrictToTeammate[kind]();
      }
      const [item] = useRecommendedMaps('squad').items.value;
      expect(item?.breakdown.totalScore).toBe(10);
      page = openMap({ map: item!.mapId, recommendation: item!.mode });
      expect(prefs.getTaskUserView).toBe('all');
      expect(prefs.getTaskSharedByAllOnly).toBe(false);
      expect(await readMap()).toEqual({
        ids: ['quest'],
        neededBy: ['mate'],
        users: ['mate'],
        selfNeedsObjective: false,
        count: 1,
        available: 1,
        trader: 1,
      });
      const saved = getPersistedPreferencesState(prefs.$state);
      expect(saved).toMatchObject({ taskUserView: 'self', taskSharedByAllOnly: true });
      expect(saved).not.toHaveProperty('mapRecommendation');
      page.unmount();
      page = undefined;
      expect(prefs.getTaskUserView).toBe('self');
      expect(prefs.getTaskSharedByAllOnly).toBe(true);
    }
  );
  it('removes and restores the same teammate across recommendations, tasks, counts and markers', async () => {
    metadata.getExcludedTaskIdsForEdition = (edition) => new Set(edition === 1 ? ['quest'] : []);
    const mate = useProgress().visibleTeamStores.mate.$state;
    const { items } = useRecommendedMaps('squad');
    page = openMap({ map: 'woods', recommendation: 'squad' });
    const visible = { ids: ['quest'], neededBy: ['mate'], count: 1, users: ['mate'] };
    expect(items.value).toHaveLength(1);
    expect(await readMap()).toMatchObject(visible);
    mate.gameEdition = 1;
    expect(items.value).toEqual([]);
    expect(await readMap()).toMatchObject({ ids: [], count: 0, users: undefined });
    mate.gameEdition = 5;
    expect(items.value).toHaveLength(1);
    expect(await readMap()).toMatchObject(visible);
  });
  it('uses solo temporarily, and restores a saved teammate when the route is reused', async () => {
    const prefs = usePreferencesStore();
    prefs.setTaskUserView('mate');
    useProgress().unlockedTasks.quest.self = true;
    const [item] = useRecommendedMaps('solo').items.value;
    page = openMap({ map: item!.mapId, recommendation: item!.mode });
    expect(prefs.getTaskUserView).toBe('self');
    expect((await readMap()).users).toEqual(['self']);
    route.query = { map: 'woods' };
    await nextTick();
    expect(prefs.getTaskUserView).toBe('mate');
  });
  it.each(['solo', 'squad'] as const)(
    'keeps the %s route through delayed sign-in and preference restoration',
    async (mode) => {
      const prefs = usePreferencesStore();
      prefs.setTaskMapView('factory');
      page = openMap({ map: 'woods', recommendation: mode });
      expect(prefs.taskMapView).toBe('factory');
      await flushPromises();
      resetPreferencesStoreForSessionTransition();
      await flushPromises();
      expect(route.query.recommendation).toBe(mode);
      prefs.replacePersistedState({
        taskPrimaryView: 'maps',
        taskMapView: 'customs',
        taskUserView: 'mate',
        taskSecondaryView: 'completed',
        taskSharedByAllOnly: true,
      });
      await flushPromises();
      expect(route.query).toMatchObject({ map: 'woods', recommendation: mode });
      expect(prefs.getTaskMapView).toBe('woods');
      expect(prefs.getTaskUserView).toBe(mode === 'solo' ? 'self' : 'all');
      expect(prefs.getTaskSecondaryView).toBe('available');
      expect(prefs.getTaskSharedByAllOnly).toBe(false);
      const saved = getPersistedPreferencesState(prefs.$state);
      expect(saved).not.toHaveProperty('mapRecommendation');
      expect(saved.taskMapView).toBe('customs');
      page.unmount();
      page = undefined;
      expect(prefs.getTaskMapView).toBe('customs');
      expect(prefs.getTaskUserView).toBe('mate');
      expect(prefs.getTaskSecondaryView).toBe('completed');
      expect(prefs.getTaskSharedByAllOnly).toBe(true);
    }
  );
  it('keeps the new account’s saved map when the catalog loads after sign-in', async () => {
    const prefs = usePreferencesStore();
    prefs.setTaskMapView('factory');
    const maps = ref<(typeof woods)[]>([]);
    page = openMap({ map: 'woods', recommendation: 'squad' }, maps);
    await flushPromises();
    resetPreferencesStoreForSessionTransition();
    prefs.replacePersistedState({ taskMapView: 'customs' });
    await flushPromises();
    expect(prefs.taskMapView).toBe('customs');
    maps.value = [woods];
    await flushPromises();
    expect(route.query).toMatchObject({ map: 'woods', recommendation: 'squad' });
    expect(prefs.getTaskMapView).toBe('woods');
    expect(prefs.taskMapView).toBe('customs');
    prefs.setTaskUserView('self');
    await flushPromises();
    expect(route.query.recommendation).toBeUndefined();
    expect(route.query.map).toBe('woods');
  });
  it.each([true, false])(
    'preserves saved filters for a stale squad link (late catalog: %s)',
    async (late) => {
      const prefs = usePreferencesStore();
      const saved = {
        taskMapView: 'customs',
        taskSecondaryView: 'completed',
        taskSortMode: 'alphabetical',
        taskUserView: 'mate',
      } as const;
      prefs.replacePersistedState(saved);
      const catalog = [woods, { id: 'customs', name: 'Customs', mergedIds: ['customs'] }];
      const maps = ref(late ? [] : catalog);
      page = openMap({ map: 'retired', recommendation: 'squad' }, maps);
      await flushPromises();
      maps.value = catalog;
      await flushPromises();
      expect(prefs.mapRecommendation).toBeNull();
      expect(getPersistedPreferencesState(prefs.$state)).toMatchObject(saved);
      expect(prefs.getTaskMapView).toBe('customs');
    }
  );
  it('keeps map changes local until leaving a recommendation', async () => {
    const prefs = usePreferencesStore();
    prefs.setTaskMapView('factory');
    const maps = ref([woods, { id: 'customs', name: 'Customs', mergedIds: ['customs'] }]);
    page = openMap({ map: 'woods', recommendation: 'squad' }, maps);
    await flushPromises();
    prefs.setTaskMapView('customs');
    await flushPromises();
    expect(route.query).toMatchObject({ map: 'customs', recommendation: 'squad' });
    expect(prefs.getTaskMapView).toBe('customs');
    expect(prefs.taskMapView).toBe('factory');
    route.query = { map: 'woods', recommendation: 'squad' };
    await flushPromises();
    expect(prefs.getTaskMapView).toBe('woods');
    expect(prefs.taskMapView).toBe('factory');
  });
  it('does not reapply a recommendation after a manual selection', async () => {
    const prefs = usePreferencesStore();
    page = openMap({ map: 'woods', recommendation: 'squad' });
    expect(prefs.getTaskUserView).toBe('all');
    prefs.setTaskUserView('self');
    await flushPromises();
    expect(route.query.recommendation).toBeUndefined();
    expect(prefs.getTaskUserView).toBe('self');
  });
  it('keeps a recommendation while maps load without overwriting saved status or sort', async () => {
    const prefs = usePreferencesStore();
    prefs.setTaskSecondaryView('completed');
    prefs.setTaskSortMode('alphabetical');
    const maps = ref<(typeof woods)[]>([]);
    page = openMap({ map: 'woods', recommendation: 'squad' }, maps);
    await flushPromises();
    maps.value = [woods];
    await flushPromises();
    expect(prefs.getTaskUserView).toBe('all');
    expect(prefs.getTaskSecondaryView).toBe('available');
    expect(prefs.taskSecondaryView).toBe('completed');
    expect(prefs.taskSortMode).toBe('alphabetical');
    expect((await readMap()).ids).toEqual(['quest']);
  });
  it('does not combine one member’s edition with another member’s prestige', async () => {
    metadata.prestigeTaskMap.set('quest', 1);
    metadata.getExcludedTaskIdsForEdition = (edition) => new Set(edition === 5 ? ['quest'] : []);
    useProgress().unlockedTasks.quest.self = true;
    expect(useRecommendedMaps('squad').items.value).toEqual([]);
    page = openMap({ map: 'woods', recommendation: 'squad' });
    expect(await readMap()).toMatchObject({ ids: [], count: 0, available: 0, users: undefined });
  });
  it('includes only the selected map group in the required items summary', async () => {
    const variant = { id: 'woods-variant' };
    woods.mergedIds.push(variant.id);
    useProgress().unlockedTasks.quest.self = true;
    const key = { id: 'key', name: 'Key' };
    const marker = { id: 'marker', name: 'Marker' };
    task.objectives = [
      {
        id: 'objective',
        type: 'plantItem',
        maps: [variant],
        items: [marker],
        requiredKeys: [[key]],
        possibleLocations: [{ map: variant, positions: [{ x: 1, y: 0, z: 2 }] }],
      },
      {
        id: 'elsewhere',
        type: 'plantItem',
        maps: [{ id: 'customs' }],
        items: [{ id: 'other', name: 'Other' }],
      },
    ];
    const [item] = useRecommendedMaps('solo').items.value;
    page = openMap({ map: item!.mapId, recommendation: item!.mode });
    expect(await readMap()).toMatchObject({
      ids: ['quest'],
      users: ['self'],
      selfNeedsObjective: true,
    });
    const source = {
      mapId: computed(() => item!.mapId),
      tasks: computed(() => metadata.tasks),
    };
    const { mapObjectiveVisibility } = useMapObjectiveMarks({
      ...source,
      shouldShowCompletedObjectives: computed(() => false),
    });
    const summary = useMapRequiredItems({ ...source, objectiveVisibility: mapObjectiveVisibility });
    // The teammate needs this task too, but a Solo recommendation lists only the player's items.
    expect(summary.value).toEqual([
      expect.objectContaining({
        taskId: 'quest',
        objectiveId: 'objective',
        items: [
          expect.objectContaining({
            options: [marker],
            count: 1,
            players: [{ id: 'self', count: 1 }],
            objectiveIds: ['objective'],
          }),
          expect.objectContaining({ options: [key], objectiveIds: ['objective'] }),
        ],
      }),
    ]);
  });
  it('shows a variant-only marker on the map opened by the squad recommendation', async () => {
    const variant = { id: 'woods-variant' };
    woods.mergedIds.push(variant.id);
    task.objectives = [
      {
        id: 'objective',
        type: 'mark',
        maps: [variant],
        possibleLocations: [{ map: variant, positions: [{ x: 1, y: 0, z: 2 }] }],
      },
    ];
    const [item] = useRecommendedMaps('squad').items.value;
    expect(item?.mapId).toBe(woods.id);
    page = openMap({ map: item!.mapId, recommendation: item!.mode });
    expect(await readMap()).toMatchObject({
      ids: ['quest'],
      count: 1,
      neededBy: ['mate'],
      users: ['mate'],
    });
  });
  it.each(['solo', 'squad'] as const)(
    'keeps tasks without a faction in the %s map and counts',
    async (mode) => {
      delete task.factionName;
      useProgress().unlockedTasks.quest.self = true;
      const [item] = useRecommendedMaps(mode).items.value;
      expect(item?.mapId).toBe(woods.id);
      page = openMap({ map: item!.mapId, recommendation: item!.mode });
      expect(await readMap()).toMatchObject({
        ids: ['quest'],
        count: 1,
        available: 1,
        trader: 1,
        users: mode === 'solo' ? ['self'] : ['self', 'mate'],
        selfNeedsObjective: true,
      });
    }
  );
  it('keeps invalid starts out of team requirements even while a teammate qualifies', async () => {
    const progress = useProgress();
    const completions = { prior: { failed: true }, quest: { active: true, complete: false } };
    const { invalidTasks } = computeInvalidProgress({
      tasks: [
        { id: 'prior' },
        { id: 'quest', taskRequirements: [{ task: { id: 'prior' }, status: ['complete'] }] },
      ],
      taskCompletions: completions,
      pmcFaction: 'USEC',
    });
    expect(invalidTasks.quest).toBe(true);
    progress.unlockedTasks.quest.self = isTaskActive(completions.quest);
    progress.invalidTasks = { quest: { self: invalidTasks.quest } };
    const [item] = useRecommendedMaps('squad').items.value;
    expect(item?.breakdown.activeMemberCount).toBe(1);
    page = openMap({ map: item!.mapId, recommendation: item!.mode });
    expect(await readMap()).toMatchObject({
      ids: ['quest'],
      neededBy: ['mate'],
      users: ['mate'],
      selfNeedsObjective: false,
    });
    progress.unlockedTasks.quest.mate = false;
    expect(await readMap()).toMatchObject({ ids: [], count: 0, available: 0, trader: 0 });
  });
  it.each(['edition', 'prestige', 'faction', 'invalid', 'eligible'] as const)(
    'matches objective controls and team hints to the map (%s)',
    async (kind) => {
      const progress = useProgress();
      progress.unlockedTasks.quest.self = true;
      progress.objectiveCompletions = { objective: { self: false, mate: false } };
      if (kind === 'invalid') progress.invalidTasks = { quest: { self: true } };
      else if (kind !== 'eligible') restrictToTeammate[kind]();
      const objective = { ...defaultObjectives![0]!, taskId: task.id };
      task.objectives = [objective];
      page = openMap({ map: woods.id, recommendation: 'squad' });
      const wrapper = mount(TaskObjective, {
        props: { objective },
        global: {
          stubs: {
            UIcon: true,
            AppTooltip: { props: ['text'], template: '<div :data-hint="text"><slot /></div>' },
            ObjectiveRequiredItems: true,
            ObjectiveCountControls: true,
            ObjectiveNeedsBadge: {
              props: ['userIds'],
              template: '<b :data-needs="userIds.join()" />',
            },
          },
        },
      });
      const eligible = kind === 'eligible';
      await wrapper.trigger('click');
      await wrapper.trigger('keydown', { key: 'Enter' });
      const button = wrapper.get('[data-objective-controls] button');
      expect(button.attributes('disabled') !== undefined).toBe(!eligible);
      await button.trigger('click');
      expect(toggleObjective).toHaveBeenCalledTimes(eligible ? 3 : 0);
      const { users } = await readMap();
      expect(users).toEqual(eligible ? ['self', 'mate'] : ['mate']);
      expect(wrapper.get('[data-needs]').attributes('data-needs')).toBe(users?.join());
      wrapper.unmount();
    }
  );
  it.each(['edition', 'prestige', 'faction', 'invalid'] as const)(
    'requires every visible member to qualify for shared-only maps (%s)',
    async (kind) => {
      const prefs = usePreferencesStore();
      const progress = useProgress();
      progress.unlockedTasks.quest.self = true;
      if (kind === 'invalid') progress.invalidTasks = { quest: { self: true } };
      else restrictToTeammate[kind]();
      prefs.setTaskUserView('all');
      prefs.setTaskSharedByAllOnly(true);
      page = openMap({ map: woods.id });
      expect(await readMap()).toMatchObject({
        ids: [],
        count: 0,
        available: 0,
        trader: 0,
        users: undefined,
      });
      prefs.setTaskSharedByAllOnly(false);
      expect(await readMap()).toMatchObject({ ids: ['quest'], available: 1, trader: 1 });
    }
  );
  it('keeps tasks everyone needs when shared-only is enabled', async () => {
    const prefs = usePreferencesStore();
    useProgress().unlockedTasks.quest.self = true;
    prefs.setTaskUserView('all');
    prefs.setTaskSharedByAllOnly(true);
    page = openMap({ map: woods.id });
    expect(await readMap()).toMatchObject({ ids: ['quest'], count: 1, users: ['self', 'mate'] });
  });
  it('restores teammate-only tasks when exiting a restricted squad link via the team picker', async () => {
    const prefs = usePreferencesStore();
    prefs.setTaskSharedByAllOnly(true);
    prefs.setMapTeamHideAll(true);
    prefs.teamHide = { hidden: true };
    page = openMap({ map: woods.id, recommendation: 'squad' });
    await flushPromises();
    expect((await readMap()).ids).toEqual([]);
    const picker = mount(TaskTeamFilter, {
      global: {
        stubs: {
          UPopover: { template: '<div><slot name="content" /></div>' },
          UButton: true,
          UIcon: true,
          UBadge: true,
        },
      },
    });
    try {
      const restore = picker
        .findAll('button')
        .find((button) => button.text() === 'page.tasks.filters.restore_team');
      expect(restore).toBeDefined();
      await restore!.trigger('click');
      await flushPromises();
      expect(route.query.recommendation).toBeUndefined();
      expect(prefs.getTaskUserView).toBe('all');
      expect(prefs.teamHide).toEqual({ hidden: true });
      expect(prefs.getTaskSharedByAllOnly).toBe(false);
      expect(await readMap()).toMatchObject({ ids: ['quest'], count: 1, users: ['mate'] });
    } finally {
      picker.unmount();
    }
  });
  it('leaves a normal whole-team map in the saved scope and honors shared-only', async () => {
    const prefs = usePreferencesStore();
    prefs.setTaskUserView('all');
    prefs.setTaskSharedByAllOnly(true);
    page = openMap({ map: 'woods' });
    expect((await readMap()).ids).toEqual([]);
    prefs.setTaskSharedByAllOnly(false);
    expect((await readMap()).ids).toEqual(['quest']);
  });
  it('keeps a saved squad link from showing teammate objectives after visibility is disabled', async () => {
    const prefs = usePreferencesStore();
    prefs.setMapTeamHideAll(true);
    page = openMap({ map: 'woods', recommendation: 'squad' });
    expect(prefs.getTaskUserView).toBe('self');
    expect((await readMap()).ids).toEqual([]);
    prefs.setMapTeamHideAll(false);
    expect((await readMap()).users).toEqual(['mate']);
  });
  it.each([undefined, 'unknown', 'all'])(
    'ignores squad scope without a recognized map (%s)',
    (map) => {
      page = openMap({ map, recommendation: 'squad' });
      expect(usePreferencesStore().getTaskUserView).toBe('self');
    }
  );
  it.each([undefined, 'all', 'mate'])(
    'keeps the saved scope for a normal or invalid link (%s)',
    async (recommendation) => {
      page = openMap({ map: 'woods', recommendation });
      expect(usePreferencesStore().getTaskUserView).toBe('self');
      expect((await readMap()).ids).toEqual([]);
    }
  );
  it.each(['hiddenTaskIds', 'mapHiddenTaskIds'] as const)(
    'does not recommend objectives suppressed by %s',
    async (key) => {
      usePreferencesStore()[key] = ['quest'];
      page = openMap({ map: 'woods', recommendation: 'squad' });
      expect(useRecommendedMaps('squad').items.value).toEqual([]);
      expect((await readMap()).users).toBeUndefined();
    }
  );
});
