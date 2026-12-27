// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useProgressStore } from '@/stores/useProgress';
import { createDefaultOwnedProgressData } from '@/utils/progressSanitizers';
import type { UserState } from '@/stores/progressState';
import type { UserProgressData } from '@/types/progress';
import type { GameEdition, HideoutStation, Task, TaskObjective } from '@/types/tarkov';
type Mode = 'pvp' | 'pve' | 'seasonal';
type FakeStore = { $state: UserState };
const fixtures = vi.hoisted(() => ({
  accountId: 'account-self' as string | null,
  hiddenTeams: new Set<string>(),
  memberProfiles: {} as Record<string, { displayName?: string | null }>,
  self: undefined as unknown,
  teammates: {} as Record<string, unknown>,
  metadata: {} as Record<string, unknown>,
}));
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: { user: { id: fixtures.accountId } } }));
vi.mock('@/stores/useTeamStore', () => ({
  useTeamStore: () => ({
    get memberProfiles() {
      return fixtures.memberProfiles;
    },
  }),
  useTeammateStores: () => ({
    teammateStores: {
      get value() {
        return fixtures.teammates;
      },
    },
  }),
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({
    teamIsHidden: (teamId: string) => fixtures.hiddenTeams.has(teamId),
    taskTeamAllHidden: false,
    getTasksRequireTraderLevels: true,
  }),
}));
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: () => fixtures.metadata }));
vi.mock('@/stores/useTarkov', () => ({ useTarkovStore: () => fixtures.self }));
const progress = (overrides: Partial<UserProgressData> = {}): UserProgressData => ({
  ...createDefaultOwnedProgressData(),
  ...overrides,
});
const playerStore = (
  mode: Mode,
  data: Partial<UserProgressData> = {},
  gameEdition = 1
): FakeStore => {
  const state: UserState = {
    currentGameMode: mode,
    gameEdition,
    tarkovUid: null,
    pvp: progress(),
    pve: progress(),
    seasonal: progress(),
  };
  state[mode] = progress(data);
  return { $state: state };
};
const edition = (value: number, defaultStashLevel: number, defaultCultistCircleLevel: number) =>
  ({ id: `edition-${value}`, value, defaultStashLevel, defaultCultistCircleLevel }) as GameEdition;
const setup = ({
  self = playerStore('pvp'),
  teammates = {},
  tasks = [],
  objectives = [],
  hideoutStations = [],
  editions = [],
}: {
  self?: FakeStore;
  teammates?: Record<string, FakeStore>;
  tasks?: Array<Partial<Task>>;
  objectives?: Array<Partial<TaskObjective>>;
  hideoutStations?: unknown[];
  editions?: GameEdition[];
} = {}) => {
  fixtures.self = self;
  fixtures.teammates = teammates;
  fixtures.metadata = {
    tasks,
    objectives,
    hideoutStations: hideoutStations as HideoutStation[],
    editions,
    traders: [],
    storyChapters: [],
    storyChaptersGameMode: 'pvp',
    prestigeTaskMap: new Map<string, number>(),
    playerLevels: [{ level: 1, exp: 0 }],
  };
  return useProgressStore();
};
beforeEach(() => {
  setActivePinia(createPinia());
  fixtures.accountId = 'account-self';
  fixtures.hiddenTeams = new Set();
  fixtures.memberProfiles = {};
});
describe('useProgressStore hideout module completions', () => {
  const stations = [
    null,
    { id: '', levels: [{ id: 'orphan', level: 1 }] },
    { id: 'no-levels' },
    {
      id: 'stash',
      normalizedName: 'stash',
      levels: [
        null,
        { id: '', level: 1 },
        { id: 'stash-1', level: 1 },
        { id: 'stash-2', level: 2 },
        { id: 'stash-3', level: 3 },
        { id: 'stash-unleveled', level: null },
      ],
    },
    {
      id: 'cultist',
      normalizedName: 'cultist-circle',
      levels: [
        { id: 'cultist-1', level: 1 },
        { id: 'cultist-2', level: 2 },
      ],
    },
    {
      id: 'workbench',
      normalizedName: 'workbench',
      levels: [
        { id: 'workbench-1', level: 0 },
        { id: 'workbench-2', level: 2 },
      ],
    },
  ];
  it('combines manual completions with edition defaults for each visible player', () => {
    fixtures.hiddenTeams.add('teammate-hidden');
    const store = setup({
      self: playerStore(
        'pvp',
        { hideoutModules: { 'stash-3': { complete: true }, 'workbench-2': { complete: true } } },
        2
      ),
      teammates: {
        'teammate-a': playerStore(
          'pve',
          { hideoutModules: { 'cultist-2': { complete: true }, orphan: { complete: true } } },
          9
        ),
        'teammate-hidden': playerStore('pvp', {
          hideoutModules: { 'stash-1': { complete: true } },
        }),
      },
      hideoutStations: stations,
      editions: [edition(2, 2, 1)],
    });
    expect(store.moduleCompletions).toEqual({
      'stash-1': { self: true, 'teammate-a': false },
      'stash-2': { self: true, 'teammate-a': false },
      'stash-3': { self: true, 'teammate-a': false },
      'stash-unleveled': { self: true, 'teammate-a': true },
      'cultist-1': { self: true, 'teammate-a': false },
      'cultist-2': { self: false, 'teammate-a': true },
      'workbench-1': { self: false, 'teammate-a': false },
      'workbench-2': { self: true, 'teammate-a': false },
    });
    expect(Object.keys(store.moduleCompletions)).toEqual([
      'stash-1',
      'stash-2',
      'stash-3',
      'stash-unleveled',
      'cultist-1',
      'cultist-2',
      'workbench-1',
      'workbench-2',
    ]);
  });
  it('uses each player game edition for the default stash and cultist levels', () => {
    const store = setup({
      self: playerStore('seasonal', {}, 3),
      teammates: { 'teammate-a': playerStore('pvp', {}, 1) },
      hideoutStations: stations,
      editions: [edition(1, 1, 0), edition(3, 3, 2)],
    });
    expect(store.moduleCompletions['stash-3']).toEqual({ self: true, 'teammate-a': false });
    expect(store.moduleCompletions['stash-1']).toEqual({ self: true, 'teammate-a': true });
    expect(store.moduleCompletions['cultist-2']).toEqual({ self: true, 'teammate-a': false });
  });
  it('skips the calculation without stations or visible players', () => {
    expect(setup().moduleCompletions).toEqual({});
    setActivePinia(createPinia());
    fixtures.hiddenTeams.add('self');
    expect(setup({ hideoutStations: stations }).moduleCompletions).toEqual({});
  });
});
describe('useProgressStore hideout part completions', () => {
  const stations = [
    { id: 'no-levels' },
    {
      id: 'station-a',
      levels: [
        { id: 'a-1' },
        { id: 'a-2', itemRequirements: [{ id: 'part-1' }, { id: '' }, { id: 'part-2' }] },
      ],
    },
    {
      id: 'station-b',
      levels: [{ id: 'b-1', itemRequirements: [{ id: 'part-2' }, { id: 'part-3' }] }],
    },
  ];
  it('lists each required part once with every visible player status', () => {
    const store = setup({
      self: playerStore('pvp', {
        hideoutParts: { 'part-1': { complete: true }, 'part-3': { complete: false } },
      }),
      teammates: {
        'teammate-a': playerStore('pve', { hideoutParts: { 'part-2': { complete: true } } }),
      },
      hideoutStations: stations,
    });
    expect(store.modulePartCompletions).toEqual({
      'part-1': { self: true, 'teammate-a': false },
      'part-2': { self: false, 'teammate-a': true },
      'part-3': { self: false, 'teammate-a': false },
    });
    expect(Object.keys(store.modulePartCompletions)).toEqual(['part-1', 'part-2', 'part-3']);
  });
  it('skips the calculation without stations or visible players', () => {
    expect(setup().modulePartCompletions).toEqual({});
    setActivePinia(createPinia());
    fixtures.hiddenTeams.add('self');
    expect(setup({ hideoutStations: stations }).modulePartCompletions).toEqual({});
  });
});
describe('useProgressStore objective and faction maps', () => {
  it('maps objective completion for every visible player', () => {
    const store = setup({
      self: playerStore('pvp', {
        taskObjectives: { 'obj-1': { complete: true }, 'obj-2': { complete: false } },
      }),
      teammates: {
        'teammate-a': playerStore('seasonal', {
          taskObjectives: { 'obj-2': { complete: true }, 'obj-3': {} },
        }),
      },
      objectives: [{ id: 'obj-1' }, { id: 'obj-2' }, { id: 'obj-3' }],
    });
    expect(store.objectiveCompletions).toEqual({
      'obj-1': { self: true, 'teammate-a': false },
      'obj-2': { self: false, 'teammate-a': true },
      'obj-3': { self: false, 'teammate-a': false },
    });
  });
  it('skips objective completion without objectives or visible players', () => {
    expect(setup().objectiveCompletions).toEqual({});
    setActivePinia(createPinia());
    fixtures.hiddenTeams.add('self');
    expect(setup({ objectives: [{ id: 'obj-1' }] }).objectiveCompletions).toEqual({});
  });
  it('defaults missing factions to USEC for every visible player', () => {
    const store = setup({
      teammates: {
        bear: playerStore('pve', { pmcFaction: 'BEAR' }),
        unknown: playerStore('pvp', { pmcFaction: undefined as unknown as 'USEC' }),
      },
    });
    expect(store.playerFaction).toEqual({ self: 'USEC', bear: 'BEAR', unknown: 'USEC' });
    expect(Object.keys(store.playerFaction)).toEqual(['self', 'bear', 'unknown']);
  });
  it('skips factions without visible players', () => {
    fixtures.hiddenTeams.add('self');
    expect(setup().playerFaction).toEqual({});
  });
});
describe('useProgressStore invalid tasks', () => {
  const tasks = [
    { id: 'any-task', factionName: 'Any' },
    { id: 'bear-task', factionName: 'BEAR' },
    { id: 'usec-task', factionName: 'USEC' },
  ];
  it('marks other-faction tasks invalid per player unless already completed', () => {
    const store = setup({
      self: playerStore('pvp'),
      teammates: {
        bear: playerStore('pve', { pmcFaction: 'BEAR' }),
        'usec-done': playerStore('pvp', { taskCompletions: { 'bear-task': { complete: true } } }),
      },
      tasks,
    });
    expect(store.invalidTasks).toEqual({
      'any-task': { self: false, bear: false, 'usec-done': false },
      'bear-task': { self: true, bear: false, 'usec-done': false },
      'usec-task': { self: false, bear: true, 'usec-done': false },
    });
  });
  it('skips invalid tasks without tasks or visible players', () => {
    expect(setup().invalidTasks).toEqual({});
    setActivePinia(createPinia());
    fixtures.hiddenTeams.add('self');
    expect(setup({ tasks }).invalidTasks).toEqual({});
  });
});
describe('useProgressStore display names', () => {
  it('uses the saved name for the signed-in player or falls back to You', () => {
    const store = setup({ self: playerStore('pve', { displayName: 'Self Name' }) });
    expect(store.getDisplayName('self')).toBe('Self Name');
    expect(store.getDisplayName('account-self')).toBe('Self Name');
    setActivePinia(createPinia());
    expect(setup().getDisplayName('account-self')).toBe('You');
  });
  it('prefers teammate profiles, then saved progress names, then a short id', () => {
    fixtures.memberProfiles = {
      'teammate-a': { displayName: 'Profile A' },
      'teammate-b': { displayName: '' },
    };
    const store = setup({
      teammates: {
        'teammate-a': playerStore('pvp', { displayName: 'Stored A' }),
        'teammate-b': playerStore('seasonal', { displayName: 'Stored B' }),
        'teammate-c-long-id': playerStore('pvp'),
      },
    });
    expect(store.getDisplayName('teammate-a')).toBe('Profile A');
    expect(store.getDisplayName('teammate-b')).toBe('Stored B');
    expect(store.getDisplayName('teammate-c-long-id')).toBe('teamma');
    expect(store.getDisplayName('unknown-member')).toBe('unknow');
  });
});
describe('useProgressStore personal task states', () => {
  it('derives recorded states before availability', () => {
    const store = setup({
      self: playerStore('pvp', {
        taskCompletions: {
          complete: { complete: true },
          legacy: true as unknown as { complete: boolean },
          failed: { failed: true },
          both: { complete: true, failed: true },
          active: { active: true },
        },
      }),
      tasks: [
        { id: 'complete' },
        { id: 'legacy' },
        { id: 'failed' },
        { id: 'both' },
        { id: 'active', minPlayerLevel: 99 },
        { id: 'open' },
        { id: 'locked', minPlayerLevel: 99 },
      ],
    });
    expect(store.tasksState).toEqual({
      complete: 'COMPLETE',
      legacy: 'COMPLETE',
      failed: 'FAILED',
      both: 'FAILED',
      active: 'ACTIVE',
      open: 'AVAILABLE',
      locked: 'LOCKED',
    });
  });
  it('returns no task states without tasks', () => {
    expect(setup().tasksState).toEqual({});
  });
});
describe('useProgressStore duplicate objective migration', () => {
  it('copies original objective progress to duplicate ids in every team store and mode', () => {
    const self = playerStore('pvp', {
      taskObjectives: {
        original: { complete: true, count: 2 },
        keep: { count: 1 },
        'duplicate-existing': { count: 9 },
      },
    });
    const untouched = { other: { complete: true } };
    self.$state.pve.taskObjectives = untouched;
    self.$state.seasonal.taskObjectives = { original: { count: 1 } };
    const teammate = playerStore('pvp', { taskObjectives: { original: { count: 3 } } });
    const store = setup({ self, teammates: { 'teammate-a': teammate } });
    store.migrateDuplicateObjectiveProgress(
      new Map([['original', ['duplicate-existing', 'duplicate-new']]])
    );
    expect(self.$state.pvp.taskObjectives).toEqual({
      keep: { count: 1 },
      'duplicate-existing': { count: 9 },
      'duplicate-new': { complete: true, count: 2 },
    });
    expect(Object.keys(self.$state.pvp.taskObjectives)).toEqual([
      'keep',
      'duplicate-existing',
      'duplicate-new',
    ]);
    expect(self.$state.pve.taskObjectives).toBe(untouched);
    expect(self.$state.seasonal.taskObjectives).toEqual({
      'duplicate-existing': { count: 1 },
      'duplicate-new': { count: 1 },
    });
    expect(teammate.$state.pvp.taskObjectives).toEqual({
      'duplicate-existing': { count: 3 },
      'duplicate-new': { count: 3 },
    });
  });
  it('leaves progress untouched without duplicate ids or objective maps', () => {
    const self = playerStore('pvp', { taskObjectives: { original: { count: 1 } } });
    const objectives = self.$state.pvp.taskObjectives;
    self.$state.pve.taskObjectives = undefined as unknown as UserProgressData['taskObjectives'];
    const store = setup({ self });
    store.migrateDuplicateObjectiveProgress(new Map());
    expect(self.$state.pvp.taskObjectives).toBe(objectives);
    store.migrateDuplicateObjectiveProgress(new Map([['original', ['duplicate']]]));
    expect(self.$state.pvp.taskObjectives).toEqual({ duplicate: { count: 1 } });
    expect(self.$state.pve.taskObjectives).toBeUndefined();
  });
});
