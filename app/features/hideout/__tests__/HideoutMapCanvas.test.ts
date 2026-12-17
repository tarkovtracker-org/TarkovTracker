import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import HideoutMapCanvas from '@/features/hideout/HideoutMapCanvas.vue';
import type { HideoutArea } from '@/features/hideout/hideoutMapLayout';
import type { HideoutMapStation } from '@/features/hideout/useHideoutMapStations';
import type { HideoutStation } from '@/types/tarkov';
type FakeMarker = {
  kind: 'marker';
  element: HTMLElement;
  handlers: Record<string, () => void>;
  html: HTMLElement;
  point: unknown;
  title: string;
};
type FakeLine = { kind: 'line'; points: unknown };
const { fake } = vi.hoisted(() => {
  const state = {
    calls: [] as unknown[][],
    container: null as HTMLElement | null,
    handlers: {} as Record<string, () => void>,
    layers: [] as Array<FakeMarker | FakeLine>,
    width: 800,
    zoom: 0,
  };
  const instance = {
    fitBounds: () => {
      state.zoom = -1;
      state.handlers.zoomend?.();
    },
    getBoundsZoom: () => 0.75,
    getSize: () => ({ x: state.width, y: 600 }),
    getZoom: () => state.zoom,
    invalidateSize: () => {},
    on: (event: string, handler: () => void) => {
      state.handlers[event] = handler;
    },
    panInside: (...args: unknown[]) => state.calls.push(['panInside', ...args]),
    remove: () => {},
    setMinZoom: () => {},
    setView: (...args: unknown[]) => state.calls.push(['setView', ...args]),
    stop: () => {},
    zoomIn: () => {},
    zoomOut: () => {},
  };
  const layer = {
    addTo: () => layer,
    clearLayers: () => {
      state.layers.forEach((item) => item.kind === 'marker' && item.element.remove());
      state.layers = [];
    },
  };
  const api = {
    CRS: { Simple: {} },
    divIcon: (options: { html: HTMLElement }) => options,
    imageOverlay: () => ({ addTo: () => {} }),
    latLngBounds: (points: unknown) => ({ getCenter: () => ['center', points], pad: () => ({}) }),
    layerGroup: () => layer,
    map: (element: HTMLElement) => {
      state.container = element;
      return instance;
    },
    marker: (point: unknown, options: { icon: { html: HTMLElement }; title: string }) => {
      const element = document.createElement('div');
      element.tabIndex = 0;
      const marker: FakeMarker = {
        kind: 'marker',
        element,
        handlers: {},
        html: options.icon.html,
        point,
        title: options.title,
      };
      return {
        addTo: () => {
          state.layers.push(marker);
          state.container?.append(element);
          return {
            getElement: () => element,
            on: (event: string, handler: () => void) => {
              marker.handlers[event] = handler;
            },
          };
        },
      };
    },
    point: (x: number, y: number) => ({ x, y }),
    polyline: (points: unknown) => ({
      addTo: () => state.layers.push({ kind: 'line', points }),
    }),
  };
  return { fake: { api, state } };
});
vi.mock('leaflet', () => ({ default: fake.api }));
vi.mock('leaflet/dist/leaflet.css', () => ({}));
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}${JSON.stringify(params)}` : key,
}));
const station = (id: string, imageLink = ''): HideoutStation => ({
  id,
  imageLink,
  levels: [],
  name: `${id} station`,
  normalizedName: id,
});
const entry = (
  id: string,
  area: HideoutArea | null,
  state: HideoutMapStation['state'],
  extra: Partial<HideoutMapStation> = {}
): HideoutMapStation => ({
  level: 1,
  pin: area ? { area, x: 400, y: 300 } : undefined,
  reason: '',
  state,
  station: station(id),
  ...extra,
});
const entries: HideoutMapStation[] = [
  entry('workbench', 'workshop', 'ready', { pin: { area: 'workshop', x: 467, y: 269 } }),
  entry('lavatory', 'workshop', 'ready', { pin: { area: 'workshop', x: 357, y: 346 } }),
  entry('gym', 'gym', 'items', {
    level: 2,
    pin: { area: 'gym', x: 699, y: 134 },
    station: station('gym', '/gym.png'),
  }),
  entry('security', 'security', 'locked', { pin: { area: 'security', x: 632, y: 502 } }),
  entry('stash', 'workshop', 'maxed', { level: 4, pin: { area: 'workshop', x: 528, y: 435 } }),
  entry('unpinned', null, 'ready'),
];
const markers = () =>
  fake.state.layers.filter((item): item is FakeMarker => item.kind === 'marker');
const layerSummary = () =>
  fake.state.layers.map((item) =>
    item.kind === 'line'
      ? ['line', item.points]
      : ['marker', item.point, item.title, item.html.textContent]
  );
const mountCanvas = async (props: {
  activeArea?: HideoutArea | null;
  selectedId?: string;
  entries?: HideoutMapStation[];
}) => {
  const wrapper = await mountSuspended(HideoutMapCanvas, {
    attachTo: document.body,
    props: { activeArea: null, entries, ...props },
    global: {
      stubs: {
        UButton: {
          inheritAttrs: false,
          emits: ['click'],
          template: '<button v-bind="$attrs" @click="$emit(\'click\')" />',
        },
      },
    },
  });
  await flushPromises();
  await nextTick();
  return wrapper;
};
const zoomTo = async (zoom: number) => {
  fake.state.zoom = zoom;
  fake.state.handlers.zoomend?.();
  await nextTick();
};
describe('HideoutMapCanvas', () => {
  beforeEach(() => {
    fake.state.calls = [];
    fake.state.handlers = {};
    fake.state.layers = [];
    fake.state.width = 800;
    fake.state.zoom = 0;
  });
  it('draws one area label per visible area with its ready count', async () => {
    await mountCanvas({});
    expect(layerSummary()).toEqual([
      [
        'marker',
        [793 - 292, 260],
        'page.hideout.map.area_ready{"area":"page.hideout.map.areas.workshop","count":2}',
        'page.hideout.map.areas.workshop✓ 2',
      ],
      [
        'marker',
        [793 - 125, 640],
        'page.hideout.map.area_ready{"area":"page.hideout.map.areas.gym","count":0}',
        'page.hideout.map.areas.gym',
      ],
      [
        'marker',
        [793 - 641, 695],
        'page.hideout.map.area_ready{"area":"page.hideout.map.areas.security","count":0}',
        'page.hideout.map.areas.security',
      ],
    ]);
    expect(markers().map((marker) => marker.element.dataset.hideoutPin)).toEqual([
      'workshop',
      'gym',
      'security',
    ]);
  });
  it('moves area labels to compact positions with leader lines on small maps', async () => {
    fake.state.width = 400;
    await mountCanvas({});
    expect(layerSummary().map(([kind, point]) => [kind, point])).toEqual([
      [
        'line',
        [
          [793 - 292, 260],
          [793 - 235, 198],
        ],
      ],
      ['marker', [793 - 235, 198]],
      [
        'line',
        [
          [793 - 125, 640],
          [793 + 16, 500],
        ],
      ],
      ['marker', [793 + 16, 500]],
      [
        'line',
        [
          [793 - 641, 695],
          [793 - 755, 717],
        ],
      ],
      ['marker', [793 - 755, 717]],
    ]);
  });
  it('staggers the end labels outside the rooms on the narrowest maps', async () => {
    fake.state.width = 240;
    await mountCanvas({});
    expect(markers().map((marker) => marker.point)).toEqual([
      [793 - 235, 198],
      [793 - (-16 - 110), 500],
      [793 - (755 + 110), 717],
    ]);
  });
  it('emits the area when an area label is clicked or activated with the keyboard', async () => {
    const wrapper = await mountCanvas({});
    const [workshop, gym] = markers();
    workshop!.handlers.click!();
    gym!.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    gym!.element.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat: true }));
    gym!.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(wrapper.emitted('area')).toEqual([['workshop'], ['gym']]);
  });
  it('draws station pins with state, selection and level once zoomed in', async () => {
    const wrapper = await mountCanvas({ selectedId: 'gym' });
    await zoomTo(1);
    expect(layerSummary()).toEqual([
      [
        'marker',
        [793 - 269, 467],
        'workbench station, page.hideout.map.level{"level":1}, page.hideout.map.states.ready',
        'wo1',
      ],
      [
        'marker',
        [793 - 346, 357],
        'lavatory station, page.hideout.map.level{"level":1}, page.hideout.map.states.ready',
        'la1',
      ],
      [
        'marker',
        [793 - 134, 699],
        'gym station, page.hideout.map.level{"level":2}, page.hideout.map.states.items',
        'gy2',
      ],
      [
        'marker',
        [793 - 502, 632],
        'security station, page.hideout.map.level{"level":1}, page.hideout.map.states.locked',
        'se1',
      ],
      [
        'marker',
        [793 - 435, 528],
        'stash station, page.hideout.map.level{"level":4}, page.hideout.map.states.maxed',
        'st4',
      ],
    ]);
    const [workbench, , gym, security] = markers();
    expect(workbench!.html.className).toContain('border-success-400');
    expect(workbench!.html.classList.contains('ring-2')).toBe(false);
    expect(gym!.html.classList.contains('ring-2')).toBe(true);
    expect(gym!.html.querySelector('img')?.getAttribute('src')).toBe('/gym.png');
    expect(security!.html.className).toContain('border-dashed');
    security!.handlers.click!();
    expect(wrapper.emitted('station')).toEqual([['security']]);
  });
  it('uses station pins for an active area only after zooming past the fitted view', async () => {
    await mountCanvas({ activeArea: 'gym' });
    await zoomTo(0.25);
    expect(markers()).toHaveLength(5);
    await zoomTo(-1);
    expect(markers()).toHaveLength(3);
  });
  it('keeps keyboard focus on the same pin when the markers are redrawn', async () => {
    const wrapper = await mountCanvas({});
    markers()[1]!.element.focus();
    await wrapper.setProps({ entries: [...entries] });
    await nextTick();
    expect((document.activeElement as HTMLElement).dataset.hideoutPin).toBe('gym');
    expect(markers()[1]!.element).toBe(document.activeElement);
  });
  it('moves focus to the map when the focused pin disappears', async () => {
    const wrapper = await mountCanvas({});
    markers()[2]!.element.focus();
    await wrapper.setProps({ entries: entries.filter((item) => item.pin?.area !== 'security') });
    await nextTick();
    expect(document.activeElement).toBe(wrapper.find('[data-testid="hideout-map-canvas"]').element);
  });
  it('zooms to a station from the overview and pans to it once zoomed in', async () => {
    const wrapper = await mountCanvas({});
    const canvas = wrapper.vm as unknown as { focusStation: (id: string) => void };
    canvas.focusStation('gym');
    canvas.focusStation('unpinned');
    canvas.focusStation('missing');
    await zoomTo(1);
    canvas.focusStation('gym');
    expect(fake.state.calls).toEqual([
      ['setView', [793 - 134, 699], 1, { animate: false }],
      ['panInside', [793 - 134, 699], { animate: false, padding: [48, 48] }],
    ]);
  });
  it('focuses the selected station after mounting', async () => {
    await mountCanvas({ activeArea: 'gym', selectedId: 'security' });
    expect(fake.state.calls).toEqual([['setView', [793 - 502, 632], 1, { animate: false }]]);
  });
  it('focuses the active area after mounting when no station is selected', async () => {
    await mountCanvas({ activeArea: 'gym' });
    expect(fake.state.calls).toEqual([
      ['setView', ['center', [[793 - 134, 699]]], 0.75, { animate: false }],
    ]);
  });
  it('keeps the fitted view after mounting without a selection', async () => {
    await mountCanvas({});
    expect(fake.state.calls).toEqual([]);
  });
});
