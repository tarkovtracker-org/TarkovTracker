import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount, RouterLinkStub } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';
import {
  collectTraderUnlocks,
  filterTraderUnlocks,
  type TraderUnlockInput,
} from '@/features/traders/traderUnlocks';
import TraderUnlocks from '@/features/traders/TraderUnlocks.vue';
import type { HideoutLevel, Task, TraderRequirement } from '@/types/tarkov';
const trader = { id: 'prapor', name: 'Prapor' };
const loyalty: TraderRequirement = { id: 'll', trader, value: 3, requirementType: 'level' };
const reputation: TraderRequirement = {
  id: 'rep',
  trader,
  value: 0.2,
  requirementType: 'reputation',
  compareMethod: '>',
};
const task = (id: string, traderRequirements = [loyalty]): Task => ({
  id,
  name: id,
  traderRequirements,
});
const upgrade = (id: string, level: number, traderRequirements = [loyalty]): HideoutLevel => ({
  id,
  level,
  constructionTime: 0,
  itemRequirements: [],
  stationLevelRequirements: [],
  skillRequirements: [],
  traderRequirements,
  crafts: [],
});
const input = (changes: Partial<TraderUnlockInput> = {}): TraderUnlockInput => ({
  traderId: trader.id,
  standing: { level: 2, reputation: 0.2 },
  tasks: [],
  stations: [],
  canStartTask: () => true,
  isUpgradeComplete: () => false,
  ...changes,
});
describe('collectTraderUnlocks', () => {
  it('groups quest purchase unlocks by the selling trader and required loyalty', () => {
    const offer = {
      id: 'purchase',
      trader,
      level: 2,
      item: { id: 'tourniquet', name: 'Tourniquet' },
    };
    const source = (id: string): Task => ({
      ...task(id),
      trader: { id: 'therapist' },
      finishRewards: {
        offerUnlock: [offer, offer, { ...offer, trader: { id: 'other', name: 'Other' } }],
      },
    });
    const groups = collectTraderUnlocks(
      input({
        tasks: [source('active'), source('complete')],
        canStartTask: () => false,
        canEarnPurchase: ({ id }) => id === 'active',
      })
    );
    expect(filterTraderUnlocks(groups, 2, 'purchase')).toMatchObject([
      { type: 'purchase', value: 2, entries: [{ name: 'Tourniquet', taskId: 'active' }] },
    ]);
    expect(filterTraderUnlocks(groups, 3, 'all')).toEqual([]);
    expect(filterTraderUnlocks(groups, undefined, 'task')).toEqual([]);
  });
  it('groups and deduplicates unmet cross-trader task and hideout requirements', () => {
    expect(
      collectTraderUnlocks(
        input({
          tasks: [
            {
              ...task('Quest', [reputation, loyalty, { ...loyalty, id: 'duplicate' }]),
              trader: { id: 'therapist' },
            },
          ],
          stations: [{ id: 'workbench', name: 'Workbench', levels: [upgrade('workbench2', 2)] }],
        })
      )
    ).toEqual([
      {
        type: 'level',
        value: 3,
        method: '>=',
        entries: [
          { kind: 'task', id: 'Quest', name: 'Quest' },
          {
            kind: 'hideout',
            id: 'workbench2',
            stationId: 'workbench',
            name: 'Workbench',
            level: 2,
          },
        ],
      },
      {
        type: 'reputation',
        value: 0.2,
        method: '>',
        entries: [{ kind: 'task', id: 'Quest', name: 'Quest' }],
      },
    ]);
  });
  it('omits satisfied, malformed, unrelated, and inapplicable gates without hiding valid gates', () => {
    expect(
      collectTraderUnlocks(
        input({
          tasks: [
            task('completed'),
            task('other faction'),
            task('other trader', [{ ...loyalty, trader: { id: 'other', name: 'Other' } }]),
            task('already met', [{ ...loyalty, value: 2 }]),
            task('unknown', [{ ...loyalty, value: Number.NaN }]),
            { ...task('authoritative normalized empty'), normalizedTraderRequirements: [] },
            task('upper bound', [{ ...reputation, value: 0.1, compareMethod: '<=' }]),
          ],
          stations: [
            {
              id: 'workbench',
              name: 'Workbench',
              levels: [upgrade('built', 1), upgrade('higher', 2, [{ ...loyalty, value: 2 }])],
            },
          ],
          canStartTask: ({ id }) => !['completed', 'other faction'].includes(id),
          isUpgradeComplete: (_station, { id }) => id === 'built',
        })
      )
    ).toEqual([
      {
        type: 'reputation',
        value: 0.1,
        method: '<=',
        entries: [{ kind: 'task', id: 'upper bound', name: 'upper bound' }],
      },
    ]);
  });
  it('supports legacy task and hideout loyalty gates with an implicit comparator', () => {
    expect(
      collectTraderUnlocks(
        input({
          tasks: [{ id: 'legacy', traderLevelRequirements: [{ id: 'req', trader, level: 4 }] }],
          stations: [
            {
              id: 'workbench',
              name: 'Workbench',
              levels: [upgrade('upgrade', 1, [{ id: 'll', trader, value: 4 }])],
            },
          ],
        })
      )
    ).toMatchObject([{ type: 'level', method: '>=', value: 4, entries: [{}, {}] }]);
  });
});
const state = vi.hoisted(() => ({
  metadata: vi.fn(),
  progress: vi.fn(),
  tarkov: vi.fn(),
}));
vi.mock('@/stores/useMetadata', () => ({ useMetadataStore: state.metadata }));
vi.mock('@/stores/useProgress', () => ({ useProgressStore: state.progress }));
vi.mock('@/stores/useTarkov', () => ({ useTarkovStore: state.tarkov }));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
const navigation = vi.hoisted(() => ({
  route: vi.fn(() => ({ query: {} })),
  router: vi.fn(() => ({ afterEach: vi.fn(), beforeResolve: vi.fn(), replace: vi.fn() })),
}));
mockNuxtImport('useRoute', () => navigation.route);
mockNuxtImport('useRouter', () => navigation.router);
describe('TraderUnlocks', () => {
  it('links only current-mode eligible quests and unbuilt upgrades', async () => {
    const query = reactive({ trader: 'prapor', tier: '2' as string | undefined });
    const replace = vi.fn(({ query: next }: { query: { tier?: string } }) =>
      Object.assign(query, { tier: next.tier })
    );
    navigation.route.mockReturnValue({ query });
    navigation.router.mockReturnValue({ afterEach: vi.fn(), beforeResolve: vi.fn(), replace });
    const metadata = reactive({
      currentGameMode: 'pve',
      tasksCoreGameMode: 'pvp',
      hasInitialized: true,
      tasksCoreRefreshing: false,
      tasksRewardsLoading: false,
      tasksRewardsHydrated: true,
      tasksRewardsError: null as Error | null,
      fetchTaskRewardsData: vi.fn(),
      tasksRewardsGameMode: 'pvp',
      editions: [],
      prestigeTaskMap: new Map([['prestige', 1]]),
      tasks: [
        task('quest'),
        task('bad-gate', [{ ...loyalty, value: Number.NaN }]),
        task('completed'),
        {
          ...task('active'),
          finishRewards: {
            offerUnlock: [{ id: 'offer', trader, level: 2, item: { id: 'med', name: 'Medkit' } }],
          },
        },
        task('failed'),
        task('invalid'),
        task('prestige'),
        { ...task('other-faction'), factionName: 'BEAR' },
      ],
      hideoutStations: [
        {
          id: 'workbench',
          name: 'Workbench',
          levels: [upgrade('built', 1), upgrade('unbuilt', 2)],
        },
      ],
    });
    state.metadata.mockReturnValue(metadata);
    state.progress.mockReturnValue({
      hideoutLevels: { workbench: { self: 1 } },
      invalidTasks: { invalid: { self: true } },
    });
    state.tarkov.mockReturnValue({
      getCurrentGameMode: () => 'pve',
      getPMCFaction: () => 'USEC',
      getGameEdition: () => 1,
      getPrestigeLevel: () => 0,
      getTraderLevel: () => 2,
      getTraderReputation: () => 0,
      isTaskComplete: (id: string) => id === 'completed',
      isTaskActive: (id: string) => id === 'active',
      isTaskFailed: (id: string) => id === 'failed',
    });
    const wrapper = mount(TraderUnlocks, {
      props: { trader },
      global: {
        mocks: { $t: (key: string) => key },
        stubs: { NuxtLink: RouterLinkStub },
      },
    });
    const routes = () => wrapper.findAllComponents(RouterLinkStub).map((link) => link.props('to'));
    expect(routes()).toEqual([]);
    metadata.tasksCoreGameMode = 'pve';
    await nextTick();
    expect(wrapper.text()).toContain('page.traders.unlocks.incomplete');
    expect(routes()).toEqual([]);
    metadata.tasksRewardsError = new Error('offline');
    metadata.tasksRewardsGameMode = 'pve';
    await nextTick();
    expect(routes()).toEqual([]);
    expect(wrapper.text()).toContain('page.traders.rewards_error');
    await wrapper.get('button').trigger('click');
    expect(metadata.fetchTaskRewardsData).toHaveBeenCalledOnce();
    metadata.tasksRewardsError = null;
    metadata.tasksRewardsLoading = true;
    await nextTick();
    expect(routes()).toEqual([]);
    metadata.tasksRewardsLoading = false;
    await nextTick();
    expect(routes()).toEqual([{ path: '/tasks', query: { task: 'active' } }]);
    await wrapper.find('select').setValue('');
    expect(replace).toHaveBeenCalledWith({ query: { trader: 'prapor' } });
    expect(routes()).toEqual([
      { path: '/tasks', query: { task: 'quest' } },
      { path: '/hideout', query: { station: 'workbench', module: 'unbuilt' } },
      { path: '/tasks', query: { task: 'active' } },
    ]);
    await wrapper.findAll('select')[1]!.setValue('hideout');
    expect(routes()).toEqual([
      { path: '/hideout', query: { station: 'workbench', module: 'unbuilt' } },
    ]);
    metadata.tasksCoreRefreshing = true;
    await nextTick();
    expect(routes()).toEqual([]);
  });
});
