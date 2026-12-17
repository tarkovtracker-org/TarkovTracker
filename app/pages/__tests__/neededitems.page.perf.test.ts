import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import NeededItemsPage from '@/pages/needed-items.vue';
const { perf } = await vi.hoisted(async () => {
  const { computed, reactive, ref } = await import('vue');
  const items = Array.from({ length: 3 }, (_, index) => ({ id: `need-${index}` }));
  return {
    perf: {
      clock: { now: 1000 },
      info: vi.fn(),
      itemsReady: ref(false),
      route: reactive({
        fullPath: '/needed-items',
        hash: '',
        path: '/needed-items',
        query: {} as Record<string, unknown>,
      }),
      state: {
        activeFilter: ref('all'),
        allItems: computed(() => items),
        displayItems: computed(() => items),
        ensureNeededItemsData: () => {},
        filteredItems: computed(() => items),
        filterTabsWithCounts: computed(() => []),
        firFilter: ref('all'),
        groupByItem: ref(false),
        groupedItems: computed(() => items.slice(0, 2)),
        groupedNeedCount: computed(() => 2),
        hideNonFirSpecialEquipment: ref(false),
        hideOwned: ref(false),
        hideTeamItems: ref(false),
        itemsError: computed(() => null),
        kappaOnly: ref(false),
        objectivesByItemId: computed(() => new Map()),
        sortBy: ref('priority'),
        sortDirection: ref('desc'),
        stashImportReady: ref(true),
        viewMode: ref('list'),
      },
    },
  };
});
mockNuxtImport('useRoute', () => () => perf.route);
mockNuxtImport('useRouter', () => () => ({
  afterEach: vi.fn(),
  beforeEach: vi.fn(),
  beforeResolve: vi.fn(),
  currentRoute: { value: perf.route },
  onError: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
}));
vi.mock('@/composables/useNeededItems', () => ({
  useNeededItems: () => ({ ...perf.state, itemsReady: perf.itemsReady }),
}));
vi.mock('@/composables/useInfiniteScroll', () => ({
  useInfiniteScroll: () => ({ checkAndLoadMore: vi.fn() }),
}));
vi.mock('@/composables/useNeededItemsRouteSync', () => ({ useNeededItemsRouteSync: vi.fn() }));
vi.mock('@/composables/useProductAnalytics', () => ({
  useProductAnalytics: () => ({ trackNeededItemsView: vi.fn() }),
}));
vi.mock('@/utils/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: perf.info, warn: vi.fn() },
}));
vi.mock('@/utils/perf', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/perf')>()),
  perfNow: () => perf.clock.now,
}));
const mountPage = async () => {
  const wrapper = await mountSuspended(NeededItemsPage, {
    global: {
      stubs: {
        NeededItemsFilterBar: true,
        NeededItemsResults: true,
        UIcon: true,
      },
    },
  });
  await flushPromises();
  return wrapper;
};
const setReady = async (ready: boolean) => {
  perf.itemsReady.value = ready;
  await nextTick();
};
const readyLogs = () =>
  perf.info.mock.calls.filter(([message]) => message === '[NeededItemsPerf] items-ready');
describe('needed items page performance log', () => {
  beforeEach(() => {
    perf.clock.now = 1000;
    perf.info.mockClear();
    perf.itemsReady.value = false;
    perf.route.query = {};
  });
  it('logs the time from the session start until the items become ready', async () => {
    perf.route.query = { perfNeededItems: ['ON', 'off'] };
    await mountPage();
    perf.clock.now = 1234.5678;
    await setReady(true);
    expect(readyLogs()).toEqual([
      [
        '[NeededItemsPerf] items-ready',
        {
          elapsedMs: 234.57,
          filteredItems: 3,
          groupedItems: 2,
          totalItems: 3,
          visibleCount: expect.any(Number),
        },
      ],
    ]);
  });
  it('logs again each time the items become ready after a reload', async () => {
    perf.route.query = { perfNeededItems: 'yes' };
    await mountPage();
    await setReady(true);
    await setReady(false);
    await setReady(true);
    expect(readyLogs()).toHaveLength(2);
  });
  it('logs no elapsed time when the session started without the perf flag', async () => {
    await mountPage();
    perf.route.query = { perfNeededItems: 'true' };
    await nextTick();
    await setReady(true);
    expect(readyLogs()).toEqual([
      [
        '[NeededItemsPerf] items-ready',
        expect.objectContaining({ elapsedMs: null, filteredItems: 3 }),
      ],
    ]);
  });
  it.each([{}, { perfNeededItems: '0' }, { perfNeededItems: 'enabled' }])(
    'stays quiet without an enabled perf flag (%o)',
    async (query) => {
      perf.route.query = query;
      await mountPage();
      await setReady(true);
      expect(readyLogs()).toEqual([]);
    }
  );
  it('does not log when the items are already ready on mount', async () => {
    perf.route.query = { perfNeededItems: '1' };
    perf.itemsReady.value = true;
    await mountPage();
    await setReady(true);
    expect(readyLogs()).toEqual([]);
  });
});
