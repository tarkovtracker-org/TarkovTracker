import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h } from 'vue';
import HideoutMapView from '@/features/hideout/HideoutMapView.vue';
import type { HideoutMapStation } from '@/features/hideout/useHideoutMapStations';
const { canvasCalls, mapEntries } = vi.hoisted(() => ({
  canvasCalls: [] as unknown[][],
  mapEntries: [] as HideoutMapStation[],
}));
vi.mock('@/features/hideout/useHideoutMapStations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/hideout/useHideoutMapStations')>()),
  useHideoutMapStations: () => computed(() => mapEntries),
}));
mockNuxtImport('useI18n', () => () => ({ t: (key: string) => key }));
const station = (id: string) => ({ id, levels: [], name: `${id} station`, normalizedName: id });
const CanvasStub = defineComponent({
  name: 'HideoutMapCanvas',
  emits: ['area', 'station', 'reset'],
  setup(_, { expose }) {
    expose({
      focusArea: (area: string) => canvasCalls.push(['focusArea', area]),
      focusStation: (id: string) => canvasCalls.push(['focusStation', id]),
      reset: () => canvasCalls.push(['reset']),
    });
    return () => h('div', { 'data-stub': 'canvas' });
  },
});
const DirectoryStub = defineComponent({
  name: 'HideoutUpgradeDirectory',
  props: { area: { type: String, default: null }, entries: { type: Array, default: () => [] } },
  emits: ['station'],
  setup(props) {
    return () => h('div', { 'data-stub': 'directory', 'data-area': String(props.area) });
  },
});
const mountView = () =>
  mountSuspended(HideoutMapView, {
    attachTo: document.body,
    props: { stations: [] },
    global: {
      stubs: {
        HideoutCard: {
          props: ['station'],
          template: '<div data-stub="card">{{ station.id }}</div>',
        },
        HideoutMapCanvas: CanvasStub,
        HideoutUpgradeDirectory: DirectoryStub,
        UButton: {
          emits: ['click'],
          template: '<button @click="$emit(\'click\')"><slot /></button>',
        },
        UIcon: true,
      },
    },
  });
type ViewWrapper = Awaited<ReturnType<typeof mountView>>;
const details = (wrapper: ViewWrapper) => wrapper.find('section > section');
const openStation = async (wrapper: ViewWrapper, id: string) => {
  wrapper.findComponent(DirectoryStub).vm.$emit('station', id);
  await flushPromises();
};
describe('HideoutMapView station selection', () => {
  let matches = false;
  const scrollIntoView = vi.fn();
  beforeEach(() => {
    canvasCalls.length = 0;
    matches = false;
    scrollIntoView.mockClear();
    vi.stubGlobal('matchMedia', (query: string) => ({ matches, media: query }));
    Element.prototype.scrollIntoView = scrollIntoView;
    mapEntries.splice(
      0,
      mapEntries.length,
      {
        level: 1,
        pin: { area: 'workshop', x: 1, y: 1 },
        reason: '',
        state: 'ready',
        station: station('workbench'),
      },
      {
        level: 2,
        pin: { area: 'living', x: 1, y: 1 },
        reason: 'Needs items',
        state: 'items',
        station: station('library'),
      },
      { level: 0, reason: '', state: 'locked', station: station('unpinned') }
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('opens a station from the overview without choosing an area', async () => {
    const wrapper = await mountView();
    await openStation(wrapper, 'library');
    expect(canvasCalls).toEqual([['focusStation', 'library']]);
    expect(wrapper.find('[data-stub="card"]').text()).toBe('library');
    expect(wrapper.text()).toContain('Needs items');
    expect(wrapper.find('button').text()).toBe('page.hideout.map.upgrades');
    expect(document.activeElement).toBe(details(wrapper).element);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
  it("switches the open area to the station's area", async () => {
    const wrapper = await mountView();
    wrapper.findComponent(CanvasStub).vm.$emit('area', 'workshop');
    await flushPromises();
    expect(wrapper.find('[data-stub="directory"]').attributes('data-area')).toBe('workshop');
    await openStation(wrapper, 'library');
    expect(canvasCalls).toEqual([
      ['focusArea', 'workshop'],
      ['focusStation', 'library'],
    ]);
    expect(wrapper.find('button').text()).toBe('page.hideout.map.areas.living');
  });
  it('clears the open area for a station without a map pin', async () => {
    const wrapper = await mountView();
    wrapper.findComponent(CanvasStub).vm.$emit('area', 'workshop');
    await flushPromises();
    await openStation(wrapper, 'unpinned');
    expect(wrapper.find('[data-stub="card"]').text()).toBe('unpinned');
    expect(wrapper.find('button').text()).toBe('page.hideout.map.upgrades');
  });
  it('scrolls the details into view on narrow screens', async () => {
    matches = true;
    const wrapper = await mountView();
    await openStation(wrapper, 'workbench');
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect(document.activeElement).toBe(details(wrapper).element);
  });
});
