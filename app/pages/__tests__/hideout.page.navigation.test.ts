import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import HideoutPage from '@/pages/hideout.vue';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import type { HideoutStation } from '@/types/tarkov';
const { page } = await vi.hoisted(async () => {
  const { computed, reactive, ref } = await import('vue');
  const station = (index: number) => ({
    id: `station-${index}`,
    levels: [],
    name: `Station ${index}`,
  });
  const stations = Array.from({ length: 12 }, (_, index) => station(index));
  const viewWrites: string[] = [];
  const storedView = ref('available');
  return {
    page: {
      helpOpen: ref(false),
      isStoreLoading: ref(false),
      replace: vi.fn(),
      route: reactive({ path: '/hideout', query: {} as Record<string, unknown> }),
      settingsOpen: ref(false),
      stations,
      statuses: {} as Record<string, string>,
      storedView,
      activePrimaryView: computed({
        get: () => storedView.value,
        set: (value: string) => {
          viewWrites.push(value);
          storedView.value = value;
        },
      }),
      viewWrites,
    },
  };
});
mockNuxtImport('useRoute', () => () => page.route);
mockNuxtImport('useRouter', () => () => ({
  afterEach: vi.fn(),
  beforeEach: vi.fn(),
  beforeResolve: vi.fn(),
  currentRoute: { value: page.route },
  onError: vi.fn(),
  push: vi.fn(),
  replace: page.replace,
}));
mockNuxtImport('usePageHelpState', () => () => ({ close: vi.fn(), isOpen: page.helpOpen }));
mockNuxtImport('usePageHelpContent', () => () => ({
  getPageHelpContent: () => ({ title: 'Hideout help' }),
}));
mockNuxtImport('useHideoutRouteSync', () => () => {});
vi.mock('@/composables/useHideoutFiltering', async () => {
  const { computed } = await import('vue');
  return {
    useHideoutFiltering: (order: { value: string }) => {
      const sorted = (stations: HideoutStation[]) =>
        order.value === 'name'
          ? [...stations].sort((a, b) => a.name.localeCompare(b.name))
          : stations;
      return {
        activePrimaryView: page.activePrimaryView,
        isStoreLoading: page.isStoreLoading,
        stationCounts: { value: { all: 12, available: 12, locked: 0, maxed: 0 } },
        stationsForView: (stations: HideoutStation[], view: string) =>
          view === 'maxed' ? [] : sorted(stations),
        visibleStations: computed(() => sorted(page.stations)),
      };
    },
  };
});
vi.mock('@/composables/useHideoutStationStatus', () => ({
  useHideoutStationStatus: () => ({
    getStationStatus: (station: HideoutStation) => page.statuses[station.id] ?? 'available',
  }),
}));
vi.mock('@/composables/useInfiniteScroll', () => ({
  useInfiniteScroll: () => ({ checkAndLoadMore: vi.fn() }),
}));
vi.mock('@/composables/usePageSettingsDrawer', () => ({
  usePageSettingsDrawer: () => ({ isOpen: page.settingsOpen }),
}));
vi.mock('@vueuse/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vueuse/core')>()),
  useBreakpoints: () => ({
    greaterOrEqual: () => ({ value: true }),
    smaller: () => ({ value: false }),
  }),
}));
vi.mock('@/stores/useMetadata', async () => {
  const { ref } = await import('vue');
  return { useMetadataStore: () => ({ hideoutStations: ref(page.stations) }) };
});
vi.mock('pinia', async (importOriginal) => ({
  ...(await importOriginal<typeof import('pinia')>()),
  storeToRefs: (store: Record<string, unknown>) => store,
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({
    hideoutRequireSkillLevels: false,
    hideoutRequireStationLevels: false,
    hideoutRequireTraderLoyalty: false,
  }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({ enforceHideoutPrereqsNow: vi.fn() }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
const stubs = {
  HideoutHelpDemoCard: {
    name: 'HideoutHelpDemoCard',
    emits: ['build', 'toggleRequirement'],
    props: ['mode', 'requirementComplete'],
    template:
      '<div data-stub="demo" :data-mode="mode" :data-complete="String(requirementComplete)" />',
  },
  HideoutLayoutSwitch: true,
  HideoutSettingsDrawer: true,
  HideoutStationGrid: {
    props: ['visibleStationsSlice', 'highlightedStationId', 'highlightedModuleId'],
    template:
      '<div data-stub="grid" :data-count="visibleStationsSlice.length" :data-first-ids="visibleStationsSlice.map(station => station.id).join(\',\')" :data-station="String(highlightedStationId)" :data-module="String(highlightedModuleId)" />',
  },
  PageHelpSpotlight: {
    name: 'PageHelpSpotlight',
    emits: ['close', 'stepChange'],
    props: ['steps'],
    template: '<div data-stub="spotlight" :data-steps="steps.length" />',
  },
  RefreshButton: true,
  SettingsButton: true,
  StatusTabBar: {
    props: ['modelValue'],
    template: '<div data-stub="tabs" :data-view="modelValue"><slot name="actions" /></div>',
  },
  UAlert: true,
  UButton: true,
  UIcon: true,
  UModal: true,
  USelect: {
    props: ['modelValue', 'items'],
    emits: ['update:modelValue'],
    template: `<select :value="modelValue" @change="$emit('update:modelValue', $event.target.value)">
      <option v-for="item in items" :key="item.value" :value="item.value">{{ item.label }}</option>
    </select>`,
  },
};
const mountPage = async () => {
  const wrapper = await mountSuspended(HideoutPage, { global: { stubs } });
  await flushPromises();
  return wrapper;
};
type PageWrapper = Awaited<ReturnType<typeof mountPage>>;
const tourState = (wrapper: PageWrapper) => {
  const demo = wrapper.find('[data-stub="demo"]');
  return {
    complete: demo.exists() ? demo.attributes('data-complete') : null,
    demo: demo.exists() ? demo.attributes('data-mode') : null,
    settings: page.settingsOpen.value,
    view: wrapper.find('[data-stub="tabs"]').attributes('data-view'),
  };
};
const goToStep = async (wrapper: PageWrapper, step: number) => {
  wrapper.findComponent({ name: 'PageHelpSpotlight' }).vm.$emit('stepChange', step);
  await nextTick();
};
const demoCard = (wrapper: PageWrapper) => wrapper.findComponent({ name: 'HideoutHelpDemoCard' });
const grid = (wrapper: PageWrapper) => wrapper.find('[data-stub="grid"]').attributes();
// mountSuspended navigates through the mocked router too, so only count the page's own writes.
const linkClears = () =>
  page.replace.mock.calls.filter(([target]) => (target as { path?: string })?.path === '/hideout');
beforeEach(() => {
  localStorage.removeItem(STORAGE_KEYS.hideoutStationSort);
  page.helpOpen.value = false;
  page.isStoreLoading.value = false;
  page.replace.mockClear();
  page.route.query = {};
  page.settingsOpen.value = false;
  page.statuses = {};
  page.storedView.value = 'available';
  page.viewWrites.length = 0;
});
describe('hideout page help tour', () => {
  it('walks the status tabs, demo card and settings panel through every step', async () => {
    page.helpOpen.value = true;
    const wrapper = await mountPage();
    expect(wrapper.find('[data-stub="spotlight"]').attributes('data-steps')).toBe('10');
    const states = [];
    for (let step = 0; step < 10; step += 1) {
      await goToStep(wrapper, step);
      states.push(tourState(wrapper));
    }
    expect(states).toEqual([
      { complete: null, demo: null, settings: false, view: 'all' },
      { complete: 'false', demo: 'available', settings: false, view: 'available' },
      { complete: 'false', demo: 'available', settings: false, view: 'available' },
      { complete: 'true', demo: 'available', settings: false, view: 'available' },
      { complete: null, demo: null, settings: false, view: 'locked' },
      { complete: 'true', demo: 'locked', settings: false, view: 'locked' },
      { complete: null, demo: null, settings: false, view: 'locked' },
      { complete: null, demo: null, settings: true, view: 'locked' },
      { complete: null, demo: null, settings: false, view: 'maxed' },
      { complete: null, demo: null, settings: false, view: 'all' },
    ]);
    expect(page.viewWrites).toEqual([]);
  });
  it('lets the demo requirement toggle and resets it before the requirement step', async () => {
    page.helpOpen.value = true;
    const wrapper = await mountPage();
    await goToStep(wrapper, 2);
    demoCard(wrapper).vm.$emit('toggleRequirement');
    await nextTick();
    expect(tourState(wrapper).complete).toBe('true');
    await goToStep(wrapper, 1);
    expect(tourState(wrapper).complete).toBe('false');
    await goToStep(wrapper, 2);
    demoCard(wrapper).vm.$emit('toggleRequirement');
    demoCard(wrapper).vm.$emit('toggleRequirement');
    await nextTick();
    expect(tourState(wrapper).complete).toBe('false');
  });
  it('shows the built demo only on the build step until another step is opened', async () => {
    page.helpOpen.value = true;
    const wrapper = await mountPage();
    await goToStep(wrapper, 3);
    demoCard(wrapper).vm.$emit('build');
    await nextTick();
    expect(tourState(wrapper)).toMatchObject({ complete: 'true', demo: 'built' });
    await goToStep(wrapper, 3);
    expect(tourState(wrapper).demo).toBe('built');
    await goToStep(wrapper, 5);
    expect(tourState(wrapper).demo).toBe('locked');
    await goToStep(wrapper, 3);
    expect(tourState(wrapper).demo).toBe('available');
  });
  it('keeps the real status tab and hides the demo while help is closed', async () => {
    page.storedView.value = 'locked';
    const wrapper = await mountPage();
    expect(tourState(wrapper)).toEqual({
      complete: null,
      demo: null,
      settings: false,
      view: 'locked',
    });
  });
});
describe('hideout station sort', () => {
  it('defaults to readiness and remembers the selected sort in this browser', async () => {
    const wrapper = await mountPage();
    const select = wrapper.get<HTMLSelectElement>('[data-testid="hideout-station-sort"]');
    expect(select.element.value).toBe('readiness');
    expect(grid(wrapper)['data-first-ids']).toContain('station-0,station-1,station-2');
    await select.setValue('name');
    expect(grid(wrapper)['data-first-ids']).toContain('station-0,station-1,station-10');
    expect(localStorage.getItem(STORAGE_KEYS.hideoutStationSort)).toBe('name');
    wrapper.unmount();
    const remounted = await mountPage();
    expect(
      remounted.get<HTMLSelectElement>('[data-testid="hideout-station-sort"]').element.value
    ).toBe('name');
  });
  it('falls back to readiness for an unsupported saved sort', async () => {
    localStorage.setItem(STORAGE_KEYS.hideoutStationSort, 'unknown');
    const wrapper = await mountPage();
    expect(
      wrapper.get<HTMLSelectElement>('[data-testid="hideout-station-sort"]').element.value
    ).toBe('readiness');
  });
});
describe('hideout page station deep links', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(async () => {
    // Finish deferred scrolling while the test DOM still exists.
    try {
      await vi.runOnlyPendingTimersAsync();
    } finally {
      vi.useRealTimers();
    }
  });
  it('opens the station status tab, reveals and highlights the station, then clears the link', async () => {
    page.statuses['station-8'] = 'locked';
    page.route.query = { module: 'station-8-2', station: 'station-8' };
    const wrapper = await mountPage();
    expect(page.viewWrites).toEqual(['locked']);
    expect(grid(wrapper)).toMatchObject({
      'data-count': '9',
      'data-module': 'station-8-2',
      'data-station': 'station-8',
    });
    expect(linkClears()).toEqual([[{ path: '/hideout', query: {} }]]);
  });
  it('reveals a deep-linked card beyond the first batch in alphabetical order', async () => {
    localStorage.setItem(STORAGE_KEYS.hideoutStationSort, 'name');
    page.route.query = { station: 'station-5' };
    const wrapper = await mountPage();
    expect(grid(wrapper)).toMatchObject({ 'data-count': '8', 'data-station': 'station-5' });
    expect(grid(wrapper)['data-first-ids']?.split(',').at(-1)).toBe('station-5');
  });
  it('uses the first value of repeated query params and drops an empty module', async () => {
    page.route.query = { module: ['', 'station-3-1'], station: ['station-3', 'station-9'] };
    const wrapper = await mountPage();
    expect(page.viewWrites).toEqual([]);
    expect(grid(wrapper)).toMatchObject({
      'data-count': '6',
      'data-module': 'null',
      'data-station': 'station-3',
    });
    expect(linkClears()).toEqual([[{ path: '/hideout', query: {} }]]);
  });
  it('treats an unknown station as locked and keeps the loaded count when it is not listed', async () => {
    page.storedView.value = 'maxed';
    page.route.query = { station: 'missing' };
    const wrapper = await mountPage();
    expect(page.viewWrites).toEqual(['locked']);
    expect(grid(wrapper)).toMatchObject({ 'data-count': '6', 'data-station': 'missing' });
  });
  it('ignores a module link without a station', async () => {
    page.route.query = { module: 'station-1-1' };
    const wrapper = await mountPage();
    expect(linkClears()).toEqual([]);
    expect(grid(wrapper)['data-station']).toBe('null');
  });
  it('waits for the hideout data before following the link', async () => {
    page.isStoreLoading.value = true;
    page.route.query = { station: 'station-10' };
    const wrapper = await mountPage();
    expect(linkClears()).toEqual([]);
    page.isStoreLoading.value = false;
    await flushPromises();
    expect(linkClears()).toEqual([[{ path: '/hideout', query: {} }]]);
    expect(grid(wrapper)).toMatchObject({ 'data-count': '11', 'data-station': 'station-10' });
  });
});
