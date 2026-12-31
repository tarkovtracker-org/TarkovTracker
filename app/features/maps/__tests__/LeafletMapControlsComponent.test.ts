import { mountSuspended } from '@nuxt/test-utils/runtime';
import L from 'leaflet';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, nextTick, ref, shallowRef } from 'vue';
import maps from '@/data/maps.json';
import { resetExtractRuleData } from '@/features/maps/composables/useExtractRuleData';
import { storyLayerKey, storyMarks } from '@/features/maps/storyLayer';
import { MAP_MARKER_GLYPH_PATHS } from '@/features/maps/utils/markerGlyphs';
import extractRuleFixture from '@/utils/__tests__/fixtures/extractRuleData.json';
import { MAP_MARKER_COLORS } from '@/utils/theme-colors';
import type { MapSvgConfig, TarkovMap } from '@/types/tarkov';
// Saved Layers rows, shared by every map the test mounts and reactive like the real store. The
// preferences mock reads it lazily, after module evaluation.
const savedLayers = shallowRef<Record<string, boolean>>({});
const objectiveLayers = shallowRef({ self: true, pinned: false, team: false });
const objectiveColorMode = shallowRef<'category' | 'task' | 'type'>('category');
const baseTasks = [
  { id: 'task-a', name: 'Task A' },
  { id: 'task-b', name: 'Task B' },
];
const metadataTasks = shallowRef<unknown[]>(baseTasks);
const { mapState, mockMapInstance, resetMapMarkerColorsSpy } = vi.hoisted(() => {
  const instance = {
    size: { x: 800, y: 600 },
    zoom: 4.25,
    center: { lat: 12.5, lng: 34.5 },
    options: { zoomSnap: 1 } as Record<string, unknown>,
    zoomSnapDuringCall: undefined as number | undefined,
    on: vi.fn(),
    off: vi.fn(),
    hasLayer: vi.fn((layer?: { isOpen?: boolean }) => Boolean(layer?.isOpen)),
    getPane: vi.fn(() => document.createElement('div')),
    getContainer: vi.fn(() => document.createElement('div')),
    latLngToLayerPoint: vi.fn(() => ({ x: 50, y: 50 })),
    latLngToContainerPoint: vi.fn(() => ({ x: 50, y: 50 })),
    getMinZoom: vi.fn(() => -2),
    getMaxZoom: vi.fn(() => 10),
    panBy: vi.fn(),
    panTo: vi.fn(),
    containerPointToLatLng: vi.fn(() => ({ lat: 0, lng: 0 })),
    setZoomAround: vi.fn(),
    fitBounds: vi.fn(),
    getBoundsZoom: vi.fn(() => 5),
  };
  const mapInstance = {
    ...instance,
    getSize: vi.fn(() => mapInstance.size),
    getZoom: vi.fn(() => mapInstance.zoom),
    getCenter: vi.fn(() => mapInstance.center),
    setView: vi.fn(() => {
      mapInstance.zoomSnapDuringCall = mapInstance.options.zoomSnap as number;
      return mapInstance;
    }),
    zoomIn: vi.fn(() => {
      mapInstance.zoomSnapDuringCall = mapInstance.options.zoomSnap as number;
      return mapInstance;
    }),
    zoomOut: vi.fn(() => {
      mapInstance.zoomSnapDuringCall = mapInstance.options.zoomSnap as number;
      return mapInstance;
    }),
  };
  return {
    mockMapInstance: mapInstance,
    resetMapMarkerColorsSpy: vi.fn(),
    mapState: {
      hasMultipleFloors: false,
      satelliteSupported: false,
      satelliteAvailable: false,
      isLoading: false,
      leaflet: null as unknown,
      fitZoom: null as number | null,
      objectiveLayer: null as unknown,
      extractLayer: null as unknown,
      spawnLayer: null as unknown,
      transitLayer: null as unknown,
      bossLayer: null as unknown,
      tacticalLayer: null as unknown,
      artworkAttribution: undefined as { name: string; url: string } | undefined,
    },
  };
});
const { mockTarkovApiFetch } = vi.hoisted(() => ({ mockTarkovApiFetch: vi.fn() }));
const viewSpies = vi.hoisted(() => ({
  setMapZoomSpeed: vi.fn(),
  setMapPanSpeed: vi.fn(),
  setMapZoneOpacity: vi.fn(),
  setMapTooltipDensity: vi.fn(),
}));
vi.mock('@/utils/tarkovApiFetch', () => ({ tarkovApiFetch: mockTarkovApiFetch }));
const refreshViewSpy = vi.fn();
const setSatellitePreferredSpy = vi.fn();
const setFloorSpy = vi.fn();
const useLeafletMapOptionsSpy = vi.fn();
vi.mock('@/composables/useLeafletMap', () => ({
  withoutZoomSnap: (instance: { options: { zoomSnap?: number } }, apply: () => void): void => {
    const originalZoomSnap = instance.options.zoomSnap ?? 0;
    instance.options.zoomSnap = 0;
    try {
      apply();
    } finally {
      instance.options.zoomSnap = originalZoomSnap;
    }
  },
  useLeafletMap: (options: unknown) => {
    useLeafletMapOptionsSpy(options);
    const selectedFloor = ref('');
    return {
      mapInstance: shallowRef(mockMapInstance),
      leaflet: shallowRef(mapState.leaflet),
      selectedFloor,
      floors: ref([]),
      hasMultipleFloors: ref(mapState.hasMultipleFloors),
      isLoading: ref(mapState.isLoading),
      isIdle: ref(false),
      svgLayer: shallowRef(null),
      objectiveLayer: shallowRef(mapState.objectiveLayer),
      extractLayer: shallowRef(mapState.extractLayer),
      spawnLayer: shallowRef(mapState.spawnLayer),
      transitLayer: shallowRef(mapState.transitLayer),
      bossLayer: shallowRef(mapState.bossLayer),
      tacticalLayer: shallowRef(mapState.tacticalLayer),
      satelliteSupported: ref(mapState.satelliteSupported),
      satelliteAvailable: ref(mapState.satelliteAvailable),
      satelliteToggleDisabled: ref(false),
      satelliteLoadFailed: ref(false),
      artworkAttribution: ref(mapState.artworkAttribution),
      setSatellitePreferred: setSatellitePreferredSpy,
      setFloor: (floor: string) => {
        setFloorSpy(floor);
        selectedFloor.value = floor;
      },
      refreshView: refreshViewSpy,
      refitUntouchedView: vi.fn(),
      getFitZoom: () => mapState.fitZoom,
      clearMarkers: vi.fn(),
      destroy: vi.fn(),
    };
  },
}));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => ({
    resetMapMarkerColors: resetMapMarkerColorsSpy,
    getMapMarkerColors: {
      SELF_OBJECTIVE: '#111111',
      TEAM_OBJECTIVE: '#222222',
      PMC_SPAWN: '#333333',
      PMC_EXTRACT: '#444444',
      SCAV_EXTRACT: '#555555',
      SHARED_EXTRACT: '#666666',
      COOP_EXTRACT: '#777777',
      DEFAULT_EXTRACT: '#888888',
      TRANSIT: '#cf5959',
      BOSS_SPAWN: '#b23434',
    },
    getMapTooltipDensity: 'default',
    get getMapObjectiveColorMode() {
      return objectiveColorMode.value;
    },
    getMapObjectivePalette: 'okabe_ito',
    setMapObjectiveColorMode: vi.fn(),
    setMapObjectivePalette: vi.fn(),
    get getMapShowSelfObjectives() {
      return objectiveLayers.value.self;
    },
    get getMapShowPinnedObjectives() {
      return objectiveLayers.value.pinned;
    },
    get getMapShowTeamObjectives() {
      return objectiveLayers.value.team;
    },
    getMapZoneOpacity: 0.3,
    getMapZoomSpeed: 1,
    mapPanSpeed: 1,
    setMapMarkerColor: vi.fn(),
    setMapShowPinnedObjectives: (pinned: boolean) => {
      objectiveLayers.value = { ...objectiveLayers.value, pinned };
    },
    setMapShowSelfObjectives: (self: boolean) => {
      objectiveLayers.value = { ...objectiveLayers.value, self };
    },
    setMapShowTeamObjectives: (team: boolean) => {
      objectiveLayers.value = { ...objectiveLayers.value, team };
    },
    ...viewSpies,
    get getMapLayerVisibility() {
      return savedLayers.value;
    },
    setMapLayerVisible: (key: string, visible: boolean) => {
      savedLayers.value = { ...savedLayers.value, [key]: visible };
    },
  }),
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    getTaskById: (id: string) =>
      id === 'task-key'
        ? { name: 'Key Task', objectives: [{ id: 'obj-key', requiredKeys: [[{ id: 'k' }]] }] }
        : undefined,
    objectives: [
      { id: 'objective-a', taskId: 'task-a', description: 'Objective A' },
      { id: 'objective-b', taskId: 'task-b', description: 'Objective B' },
    ],
    get tasks() {
      return metadataTasks.value;
    },
  }),
}));
vi.mock('@/stores/useProgress', () => ({ useProgressStore: () => ({ visibleTeamStores: {} }) }));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getObjectiveCount: () => 0,
    isTaskObjectiveComplete: () => false,
    isTaskComplete: () => false,
    isTaskFailed: () => false,
    setObjectiveCount: vi.fn(),
    setTaskObjectiveComplete: vi.fn(),
    setTaskObjectiveUncomplete: vi.fn(),
  }),
}));
const mapData = {
  id: 'customs',
  name: 'Customs',
  normalizedName: 'customs',
} as TarkovMap;
const mapStubs = {
  AppTooltip: { template: '<div><slot /></div>' },
  UPopover: {
    emits: ['update:open'],
    template:
      '<div><div @click="$emit(\'update:open\', true)"><slot /></div><slot name="content" /></div>',
  },
  UButton: {
    inheritAttrs: false,
    emits: ['click'],
    template: '<button v-bind="$attrs" @click="$emit(\'click\')"><slot /></button>',
  },
  UIcon: { template: '<span />' },
};
const createLayerGroup = () => {
  const group = {
    clearLayers: vi.fn(),
    addLayer: vi.fn(),
    addTo(parent: { addLayer: (layer: unknown) => void }) {
      parent.addLayer(group);
      return group;
    },
  };
  return group;
};
const mountMap = async (
  props: Record<string, unknown> = {},
  provide: Record<symbol, unknown> = {}
) => {
  const LeafletMap = (await import('@/features/maps/LeafletMap.vue')).default;
  return mountSuspended(LeafletMap, {
    attachTo: document.body,
    props: { map: mapData, showFullscreenToggle: true, ...props },
    global: { stubs: mapStubs, provide },
  });
};
describe('LeafletMap controls', () => {
  beforeEach(() => {
    mapState.hasMultipleFloors = false;
    mapState.satelliteSupported = false;
    mapState.satelliteAvailable = false;
    setSatellitePreferredSpy.mockReset();
    // Like the composable, the mocked setter writes the shared ref LeafletMap passed in.
    setSatellitePreferredSpy.mockImplementation((preferred: boolean) => {
      const options = useLeafletMapOptionsSpy.mock.calls.at(-1)?.[0] as
        { prefersSatellite: { value: boolean } } | undefined;
      if (options) options.prefersSatellite.value = preferred;
    });
    mapState.leaflet = null;
    mapState.objectiveLayer = null;
    mapState.extractLayer = null;
    mapState.spawnLayer = null;
    mapState.transitLayer = null;
    mapState.bossLayer = null;
    mapState.tacticalLayer = null;
    mapState.fitZoom = null;
    mapState.artworkAttribution = undefined;
    localStorage.clear();
    savedLayers.value = {};
    objectiveLayers.value = { self: true, pinned: false, team: false };
    objectiveColorMode.value = 'category';
    metadataTasks.value = baseTasks;
    resetExtractRuleData();
    mockTarkovApiFetch.mockReset();
    mockTarkovApiFetch.mockResolvedValue({ data: null });
    refreshViewSpy.mockClear();
    setFloorSpy.mockClear();
    useLeafletMapOptionsSpy.mockClear();
    mockMapInstance.options.zoomSnap = 1;
    mockMapInstance.zoomSnapDuringCall = undefined;
    mockMapInstance.size = { x: 800, y: 600 };
    mockMapInstance.zoom = 4.25;
    mockMapInstance.setView.mockClear();
    mockMapInstance.panTo.mockClear();
    mockMapInstance.zoomIn.mockClear();
    mockMapInstance.zoomOut.mockClear();
    mockMapInstance.hasLayer.mockReset();
    mockMapInstance.hasLayer.mockImplementation((layer) => Boolean(layer?.isOpen));
    mockMapInstance.getPane.mockReset();
    mockMapInstance.getPane.mockImplementation(() => document.createElement('div'));
    mockMapInstance.getContainer.mockReset();
    mockMapInstance.getContainer.mockImplementation(() => document.createElement('div'));
    mockMapInstance.latLngToContainerPoint.mockClear();
    mockMapInstance.latLngToContainerPoint.mockReturnValue({ x: 50, y: 50 });
  });
  const openLayersPanel = async (wrapper: Awaited<ReturnType<typeof mountMap>>) => {
    await wrapper.get('[data-testid="map-layers-toggle"]').trigger('click');
    return (key: string) => wrapper.find(`[data-testid="map-layers-panel"] [data-layer="${key}"]`);
  };
  /** Reka tabs activate on a primary-button mousedown. */
  const openOptionsTab = async (wrapper: Awaited<ReturnType<typeof mountMap>>, label: string) => {
    if (!wrapper.find('[data-testid="map-options-panel"]').exists())
      await wrapper.get('[data-testid="map-options-toggle"]').trigger('click');
    const tab = wrapper
      .findAll('[data-testid="map-options-panel"] [role="tab"]')
      .find((candidate) => candidate.text() === label);
    await tab!.trigger('mousedown', { button: 0 });
    await nextTick();
  };
  it('offers landmarks only on supported maps and saves an explicit opt-in', async () => {
    const wrapper = await mountMap();
    const row = await openLayersPanel(wrapper);
    expect(row('landmarks').exists()).toBe(false);
    await wrapper.setProps({
      map: { ...mapData, svg: maps.customs.svg as unknown as MapSvgConfig },
    });
    const landmarks = row('landmarks');
    // Landmarks stand alone instead of sitting under a heading.
    expect(landmarks.element.closest('[data-layer-group]')).toBeNull();
    expect(landmarks.attributes('role')).toBe('checkbox');
    expect(landmarks.attributes('aria-checked')).toBe('false');
    await landmarks.trigger('click');
    expect(landmarks.attributes('aria-checked')).toBe('true');
    expect(savedLayers.value).toEqual({ landmarks: true });
    await landmarks.trigger('click');
    expect(landmarks.attributes('aria-checked')).toBe('false');
    expect(savedLayers.value).toEqual({ landmarks: false });
    wrapper.unmount();
  });
  it('shows and remembers the boss layer, with raid chances one tap away from its row', async () => {
    const map = {
      ...mapData,
      bossSpawns: [{ name: 'Partisan', chance: 0.25, locations: [] }],
    };
    const first = await mountMap({ map });
    const firstRow = await openLayersPanel(first);
    const selector = '[data-testid="map-boss-spawn-details"]';
    expect(firstRow('bosses').attributes('aria-checked')).toBe('false');
    // Chances stay readable while the layer is hidden; the info button opens them.
    expect(first.find('[data-testid="map-boss-spawn-info"]').attributes('aria-label')).toBe(
      'Show boss spawn chances'
    );
    expect(first.get(selector).text()).toContain('25%');
    expect(first.get(selector).text()).toContain('Partisan');
    await firstRow('bosses').trigger('click');
    expect(savedLayers.value).toEqual({ bosses: true });
    first.unmount();
    const second = await mountMap({ map });
    await openLayersPanel(second);
    expect(second.get('[data-layer="bosses"]').attributes('aria-checked')).toBe('true');
    second.unmount();
  });
  it('offers map details only with data, off by default, and remembers them', async () => {
    const plain = await mountMap();
    const plainRow = await openLayersPanel(plain);
    ['minefields', 'snipers', 'switches', 'locks'].forEach((key) =>
      expect(plainRow(key).exists()).toBe(false)
    );
    plain.unmount();
    localStorage.clear();
    const position = { x: 1, y: 0, z: 1 };
    const map = {
      ...mapData,
      svg: maps.groundzero.svg as unknown as MapSvgConfig,
      hazards: [{ hazardType: 'minefield', position }],
      switches: [{ id: 's', name: 'switch_1_power', position }],
      locks: [
        { lockType: 'trunk', key: 'k', position },
        { lockType: 'door', key: 'k', position: { ...position, x: Number.NaN } },
      ],
    };
    const first = await mountMap({ map });
    const row = await openLayersPanel(first);
    expect(row('minefields').attributes('aria-checked')).toBe('false');
    expect(row('switches').attributes('aria-checked')).toBe('false');
    expect(row('locks').exists()).toBe(false);
    expect(row('snipers').exists()).toBe(false);
    // Opening the list saves nothing.
    expect(savedLayers.value).toEqual({});
    await row('minefields').trigger('click');
    expect(savedLayers.value).toMatchObject({ minefields: true });
    first.unmount();
    const second = await mountMap({ map });
    await openLayersPanel(second);
    expect(second.get('[data-layer="minefields"]').attributes('aria-checked')).toBe('true');
    expect(second.get('[data-layer="switches"]').attributes('aria-checked')).toBe('false');
    second.unmount();
  });
  it('keeps every map detail off by default, then places, fades and highlights it', async () => {
    mapState.leaflet = L;
    const layer = L.layerGroup();
    mapState.tacticalLayer = layer;
    const position = { x: 151.63, y: 24.66, z: -97.46 };
    const outline = [position, { ...position, x: 160 }, { ...position, z: -90 }];
    const map = {
      id: '653e6760052c01c1c805532f',
      name: 'Ground Zero',
      svg: maps.groundzero.svg as unknown as MapSvgConfig,
      hazards: [{ hazardType: 'minefield', position, outline }],
      switches: [{ id: 's', name: 'Alarm Switch', position }],
      locks: [{ lockType: 'door', key: 'k', position }],
    };
    mapState.hasMultipleFloors = true;
    const here = { map: { id: map.id }, positions: [position] };
    const keyMark = {
      id: 'obj-key',
      taskId: 'task-key',
      zones: [],
      possibleLocations: [here],
      selfNeedsObjective: true,
    };
    const mark = (pinned: boolean) => ({ ...keyMark, users: ['self'], pinned });
    const wrapper = await mountMap({ map, marks: [mark(false)] });
    const row = await openLayersPanel(wrapper);
    for (const key of ['minefields', 'switches', 'locks'])
      expect(row(key).attributes('aria-checked')).toBe('false');
    expect(layer.getLayers()).toHaveLength(0);
    for (const key of ['minefields', 'switches', 'locks']) await row(key).trigger('click');
    const drawn = () => layer.getLayers() as [L.Polygon, L.Marker, L.Marker];
    const pin = (index: 1 | 2) =>
      (drawn()[index].options.icon!.options as L.DivIconOptions).html as HTMLElement;
    const { setFloor } = wrapper.vm as unknown as { setFloor: (floor: string) => void };
    setFloor('Ground_Level');
    await nextTick();
    expect(drawn()[2].getLatLng()).toMatchObject({ lat: position.z, lng: position.x });
    expect(pin(2).classList).not.toContain('map-pin--off-floor');
    expect(pin(2).getAttribute('aria-label')).toContain('Key Task');
    const onFloor = drawn()[0].options.fillOpacity!;
    setFloor('3rd Floor');
    await nextTick();
    expect(drawn()[0].options.fillOpacity).toBeLessThan(onFloor);
    for (const index of [1, 2] as const) {
      expect(pin(index).classList).toContain('map-pin--off-floor');
      expect(pin(index).getAttribute('aria-label')).toMatch(/Go down 2 levels/);
    }
    setFloor('Ground_Level');
    await openOptionsTab(wrapper, 'Settings');
    await wrapper.get('[data-testid="map-current-floor-only"]').trigger('click');
    const above = { ...position, y: 32.34, x: 56.6, z: 130.6 };
    const elsewhere = { map: { id: 'other' }, positions: [position] };
    const upstairs = { ...here, positions: [above] };
    const keyLabel = () => pin(2).getAttribute('aria-label');
    await wrapper.setProps({
      marks: [{ ...mark(false), possibleLocations: [upstairs, elsewhere] }],
    });
    expect(keyLabel()).not.toContain('Key Task');
    await wrapper.setProps({ marks: [{ ...mark(false), possibleLocations: [upstairs, here] }] });
    expect(keyLabel()).toContain('Key Task');
    const zoneMark = { ...mark(false), possibleLocations: [] };
    await wrapper.setProps({
      marks: [{ ...zoneMark, zones: [{ map: here.map, outline, position: above }] }],
    });
    expect(keyLabel()).not.toContain('Key Task');
    await wrapper.setProps({
      marks: [{ ...zoneMark, zones: [{ map: here.map, outline, position }] }],
    });
    expect(keyLabel()).toContain('Key Task');
    // The preferences mock hides pinned objectives, so this mark is not drawn.
    await wrapper.setProps({ marks: [mark(true)] });
    expect(pin(2).getAttribute('aria-label')).not.toContain('Key Task');
    wrapper.unmount();
  });
  it('closes Map options to make room for a map detail popup', async () => {
    mapState.leaflet = L;
    const layer = L.layerGroup();
    mapState.tacticalLayer = layer;
    const position = { x: 151.63, y: 24.66, z: -97.46 };
    const wrapper = await mountMap({
      map: {
        id: '653e6760052c01c1c805532f',
        name: 'Ground Zero',
        svg: maps.groundzero.svg as unknown as MapSvgConfig,
        switches: [{ id: 's', name: 'Alarm Switch', position }],
      },
    });
    const row = await openLayersPanel(wrapper);
    await row('switches').trigger('click');
    await openOptionsTab(wrapper, 'Settings');
    const options = () => wrapper.find('[data-testid="map-options-panel"]').exists();
    expect(options()).toBe(true);
    const popup = L.popup();
    layer.getLayers()[0]!.fire('popupopen', { popup });
    await nextTick();
    expect(options()).toBe(false);
    expect(popup.options.maxWidth).toBeGreaterThan(0);
    wrapper.unmount();
  });
  it('refits an open boss popup when the map viewport shrinks', async () => {
    const popup = { options: {}, isOpen: () => true, update: vi.fn() };
    const layer = () => ({ clearLayers: vi.fn(), addLayer: vi.fn() });
    mapState.objectiveLayer = layer();
    mapState.extractLayer = layer();
    mapState.spawnLayer = layer();
    mapState.bossLayer = {
      ...layer(),
      eachLayer: (visit: (entry: unknown) => void) => visit({ getPopup: () => popup }),
    };
    const wrapper = await mountMap();
    const resize = mockMapInstance.on.mock.calls.filter(([event]) => event === 'resize').at(-1)![1];
    popup.update.mockClear();
    mockMapInstance.size = { x: 220, y: 240 };
    resize();
    await nextTick();
    expect(popup.options).toMatchObject({ maxWidth: 160, minWidth: 160, maxHeight: 140 });
    expect(popup.update).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it('starts extracts from the saved default and follows it when it changes', async () => {
    const wrapper = await mountMap({
      map: {
        ...mapData,
        extracts: [
          { id: 'a', name: 'Crossroads', faction: 'pmc', position: { x: 1, y: 0, z: 1 } },
          { id: 'b', name: 'Old Gas Station', faction: 'scav', position: { x: 2, y: 0, z: 2 } },
          { id: 'c', name: 'Railroad', faction: 'shared', position: { x: 3, y: 0, z: 3 } },
        ],
      },
      showExtracts: false,
    });
    const row = await openLayersPanel(wrapper);
    const pressed = () =>
      ['pmc', 'scav', 'shared'].map((key) => row(key).attributes('aria-checked'));
    expect(pressed()).toEqual(['false', 'false', 'false']);
    // The preference can arrive from account sync after the map mounted.
    await wrapper.setProps({ showExtracts: true });
    expect(pressed()).toEqual(['true', 'true', 'true']);
    // A row the user changed keeps their choice through later default changes.
    await row('scav').trigger('click');
    await wrapper.setProps({ showExtracts: false });
    await wrapper.setProps({ showExtracts: true });
    expect(pressed()).toEqual(['true', 'false', 'true']);
    wrapper.unmount();
  });
  it('remembers extract and transit rows across a refresh or page change', async () => {
    const map = {
      id: '653e6760052c01c1c805532f',
      name: 'Ground Zero',
      svg: maps.groundzero.svg as unknown as MapSvgConfig,
      extracts: [
        {
          id: 'a',
          name: 'Crossroads',
          faction: 'pmc',
          position: { x: 151.63, y: 24.66, z: -97.46 },
        },
        { id: 'b', name: 'Scav exit', faction: 'scav', position: { x: 150, y: 24.66, z: -90 } },
      ],
      transits: [
        {
          id: 't',
          description: 'Streets transit',
          map: 'streets',
          position: { x: 229.6, y: 16.99, z: 65.36 },
        },
      ],
    } as TarkovMap;
    const first = await mountMap({ map });
    const firstRow = await openLayersPanel(first);
    await firstRow('scav').trigger('click');
    await firstRow('transit').trigger('click');
    expect(savedLayers.value).toEqual({ scav: false, transit: false });
    first.unmount();
    // The panel remembers being opened; reset that so the helper opens it again.
    localStorage.removeItem('map_layers_panel_open');
    // A new map instance stands in for the reload: it starts from the saved rows.
    const second = await mountMap({ map });
    const row = await openLayersPanel(second);
    expect(['pmc', 'scav', 'transit'].map((key) => row(key).attributes('aria-checked'))).toEqual([
      'true',
      'false',
      'false',
    ]);
    // A saved row is the user's choice, so a later default change leaves it alone.
    await second.setProps({ showExtracts: false });
    await second.setProps({ showExtracts: true });
    expect(row('scav').attributes('aria-checked')).toBe('false');
    // All layers is an explicit choice for every listed row, and is remembered.
    await second.get('[data-testid="map-layers-all"]').trigger('click');
    expect(savedLayers.value).toEqual({
      pmc: true,
      scav: true,
      transit: true,
      landmarks: true,
    });
    second.unmount();
  });
  it('shows or hides every layer, storyline included, only when All layers is pressed', async () => {
    const enabled = ref(false);
    const storyLayer = { enabled, marks: computed(() => []), total: computed(() => 2) };
    const map = {
      ...mapData,
      svg: maps.customs.svg as unknown as MapSvgConfig,
      extracts: [{ id: 'a', name: 'Crossroads', faction: 'pmc', position: { x: 1, y: 0, z: 1 } }],
    };
    const wrapper = await mountMap({ map }, { [storyLayerKey as symbol]: storyLayer });
    const row = await openLayersPanel(wrapper);
    const all = wrapper.get('[data-testid="map-layers-all"]');
    const checked = () =>
      ['pmc', 'landmarks'].map((key) => row(key).attributes('aria-checked') === 'true');
    const count = () => wrapper.get('[data-testid="map-layers-count"] [aria-hidden]').text();
    // Opening the list only reports the defaults: story steps and landmarks stay off.
    expect(all.attributes('aria-checked')).toBe('mixed');
    expect([enabled.value, checked(), savedLayers.value]).toEqual([false, [true, false], {}]);
    await all.trigger('click');
    expect(all.attributes('aria-checked')).toBe('true');
    expect([enabled.value, checked(), count()]).toEqual([true, [true, true], '6']);
    expect(savedLayers.value).toEqual({ pmc: true, landmarks: true });
    await all.trigger('click');
    expect(all.attributes('aria-checked')).toBe('false');
    expect([enabled.value, checked(), count()]).toEqual([false, [false, false], '0/6']);
    expect(savedLayers.value).toEqual({ pmc: false, landmarks: false });
    enabled.value = true;
    await nextTick();
    expect(all.attributes('aria-checked')).toBe('mixed');
    wrapper.unmount();
  });
  it('restores a saved row over an explicit page value', async () => {
    savedLayers.value = { pmc: false };
    const wrapper = await mountMap({
      map: {
        ...mapData,
        extracts: [{ id: 'a', name: 'Crossroads', faction: 'pmc', position: { x: 1, y: 0, z: 1 } }],
      },
      showPmcExtracts: true,
    });
    const row = await openLayersPanel(wrapper);
    expect(row('pmc').attributes('aria-checked')).toBe('false');
    wrapper.unmount();
  });
  it('follows a row saved by another map on the page, such as the full-screen map', async () => {
    const wrapper = await mountMap({
      map: {
        ...mapData,
        extracts: [{ id: 'a', name: 'Crossroads', faction: 'pmc', position: { x: 1, y: 0, z: 1 } }],
      },
    });
    const row = await openLayersPanel(wrapper);
    expect(row('pmc').attributes('aria-checked')).toBe('true');
    savedLayers.value = { pmc: false };
    await nextTick();
    expect(row('pmc').attributes('aria-checked')).toBe('false');
    wrapper.unmount();
  });
  it('groups layer checkboxes in the left rail and explains them in Map options', async () => {
    const wrapper = await mountMap({
      map: {
        ...mapData,
        extracts: [
          { id: 'a', name: 'Crossroads', faction: 'pmc', position: { x: 1, y: 0, z: 1 } },
          { id: 'b', name: 'Old Gas Station', faction: 'scav', position: { x: 2, y: 0, z: 2 } },
          { id: 'c', name: 'Railroad', faction: 'shared', position: { x: 3, y: 0, z: 3 } },
          { id: 'd', name: 'Scav Co-op Exfil', faction: 'shared', position: { x: 4, y: 0, z: 4 } },
        ],
      },
      showPmcExtracts: true,
      showScavExtracts: true,
    });
    const toggle = wrapper.get('[data-testid="map-layers-toggle"]');
    // The test surface has no width, so the narrow-screen default keeps the panel closed.
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('[data-testid="map-layers-panel"]').exists()).toBe(false);
    const row = await openLayersPanel(wrapper);
    expect(toggle.attributes('aria-expanded')).toBe('true');
    const panel = wrapper.get('[data-testid="map-layers-panel"]');
    expect(panel.attributes('id')).toBe(toggle.attributes('aria-controls'));
    expect(panel.find('[role="tab"]').exists()).toBe(false);
    const groups = panel.findAll('[role="group"][data-layer-group]');
    const names = groups.map((group) =>
      group.get(`#${group.attributes('aria-labelledby')}`).text()
    );
    expect(names).toEqual(['Tasks', 'Extracts / Transits']);
    // Pinned and Team start hidden, so the Tasks checkbox is mixed and reads 1/3.
    const tasksGroup = groups[0]!.get('[role="checkbox"]');
    expect(tasksGroup.attributes('aria-checked')).toBe('mixed');
    expect(groups[0]!.text()).toContain('1/3');
    expect(groups[1]!.get('[role="checkbox"]').attributes('aria-checked')).toBe('true');
    for (const key of ['self', 'pinned', 'team', 'pmc', 'scav', 'shared', 'coop']) {
      expect(row(key).exists()).toBe(true);
    }
    expect(row('transit').exists()).toBe(false);
    expect(row('pmc').attributes('aria-checked')).toBe('true');
    expect(row('pmc').text()).toContain('PMC');
    expect(row('shared').text()).toContain('Shared');
    expect(row('shared').text()).toContain('Either faction');
    expect(row('shared').text()).not.toContain('unknown');
    expect(
      row('shared')
        .findAll('svg path')
        .map((path) => path.attributes('d'))
    ).toEqual([MAP_MARKER_GLYPH_PATHS.shared]);
    expect(row('coop').text()).toContain('PMC with Scav');
    await row('pmc').trigger('click');
    await row('shared').trigger('click');
    expect(row('pmc').attributes('aria-checked')).toBe('false');
    expect(row('shared').attributes('aria-checked')).toBe('false');
    expect(row('scav').attributes('aria-checked')).toBe('true');
    // Pinned and Team start hidden in the mocked preferences.
    expect(wrapper.get('[data-testid="map-layers-count"]').text()).toContain('3/7');
    const extractsCheckbox = '[data-layer-group="extracts"] [role="checkbox"]:not([data-layer])';
    await wrapper.get(extractsCheckbox).trigger('click');
    expect(row('pmc').attributes('aria-checked')).toBe('true');
    expect(row('shared').attributes('aria-checked')).toBe('true');
    // Once every row shows, the group checkbox hides the whole group.
    const extractsGroup = () => wrapper.get(extractsCheckbox);
    expect(extractsGroup().attributes('aria-checked')).toBe('true');
    await extractsGroup().trigger('click');
    expect(
      ['pmc', 'scav', 'shared', 'coop'].map((key) => row(key).attributes('aria-checked'))
    ).toEqual(['false', 'false', 'false', 'false']);
    expect(savedLayers.value).toMatchObject({
      pmc: false,
      scav: false,
      shared: false,
      coop: false,
    });
    await row('scav').trigger('click');
    expect(extractsGroup().attributes('aria-checked')).toBe('mixed');
    // From mixed, the group checkbox shows the rows that are still hidden.
    await extractsGroup().trigger('click');
    expect(extractsGroup().attributes('aria-checked')).toBe('true');
    // Folding a group hides its rows without changing what the map draws.
    const saved = { ...savedLayers.value };
    const fold = wrapper.get('[data-layer-group-toggle="extracts"]');
    expect(fold.attributes('aria-expanded')).toBe('true');
    await fold.trigger('click');
    expect(fold.attributes('aria-expanded')).toBe('false');
    expect(savedLayers.value).toEqual(saved);
    expect(extractsGroup().attributes('aria-checked')).toBe('true');
    await fold.trigger('click');
    // The Legend tab explains colors and icons without any toggles.
    await openOptionsTab(wrapper, 'Legend');
    const tabs = wrapper.findAll('[data-testid="map-options-panel"] [role="tab"]');
    expect(tabs.map((tab) => tab.text())).toEqual(['Legend', 'Settings']);
    // On a small map one panel shows at a time.
    expect(wrapper.find('[data-testid="map-layers-panel"]').exists()).toBe(false);
    const legend = wrapper.get('[data-testid="map-legend"]');
    expect(legend.find('[role="checkbox"]').exists()).toBe(false);
    // Layers already shows the category colors, so Legend does not repeat them.
    expect(legend.find('[data-testid="map-legend-color-mode"]').exists()).toBe(false);
    expect(legend.get('[data-testid="map-objective-icon-legend"]').text()).toContain('Visit');
    expect(legend.get('[data-testid="map-extract-icon-legend"]').text()).toContain('Money');
    // In other color modes it says where the colors are, and links to the color controls.
    objectiveColorMode.value = 'task';
    await nextTick();
    expect(legend.get('[data-testid="map-legend-color-mode"]').text()).toContain('Quests panel');
    await legend.get('[data-testid="map-legend-change-colors"]').trigger('click');
    expect(wrapper.find('[data-testid="map-view-settings"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="map-objective-color-controls"]').exists()).toBe(true);
    expect(localStorage.getItem('map_options_tab')).toBe('settings');
    await wrapper.get('[data-testid="map-options-toggle"]').trigger('click');
    expect(wrapper.find('[data-testid="map-options-panel"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it('folds groups of settings and remembers which ones', async () => {
    const wrapper = await mountMap();
    await openOptionsTab(wrapper, 'Settings');
    const section = (name: string) => wrapper.get(`[data-settings-section="${name}"] button`);
    const expanded = () =>
      ['appearance', 'controls', 'display', 'marker'].map((name) =>
        section(name).attributes('aria-expanded')
      );
    expect(expanded()).toEqual(['true', 'true', 'true', 'false']);
    await section('controls').trigger('click');
    await section('marker').trigger('click');
    expect(expanded()).toEqual(['true', 'false', 'true', 'true']);
    wrapper.unmount();
    const again = await mountMap();
    await openOptionsTab(again, 'Settings');
    expect(again.get('[data-settings-section="controls"] button').attributes('aria-expanded')).toBe(
      'false'
    );
    again.unmount();
  });
  it('never moves the map or the zoom buttons when a panel opens', async () => {
    let width = 1200;
    // Reports the map surface at `width` and everything else, such as the left rail, at 100.
    class SizedObserver {
      constructor(private readonly callback: (entries: unknown[]) => void) {}
      observe(element: Element) {
        const inlineSize = element.querySelector('[data-testid="map-canvas"]') ? width : 100;
        this.callback([{ contentBoxSize: [{ inlineSize, blockSize: 600 }], contentRect: {} }]);
      }
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', SizedObserver);
    const fitPadding = () => useLeafletMapOptionsSpy.mock.lastCall![0].fitPadding();
    try {
      const wide = await mountMap();
      expect(wide.find('[data-testid="map-layers-panel"]').exists()).toBe(true);
      expect(fitPadding()).toEqual({ paddingTopLeft: [272, 0], paddingBottomRight: [0, 0] });
      // Opening and closing a rail section never moves the map.
      await wide.get('[data-testid="map-layers-toggle"]').trigger('click');
      expect(wide.find('[data-testid="map-layers-panel"]').exists()).toBe(false);
      expect(fitPadding()).toEqual({ paddingTopLeft: [272, 0], paddingBottomRight: [0, 0] });
      const navClasses = () => wide.get('[data-testid="map-nav-controls"]').classes();
      const closedNavClasses = navClasses();
      for (const label of ['Legend', 'Settings']) {
        await openOptionsTab(wide, label);
        expect(fitPadding()).toEqual({ paddingTopLeft: [272, 0], paddingBottomRight: [0, 0] });
        expect(navClasses()).toEqual(closedNavClasses);
      }
      await wide.setProps({ questCount: { shown: 1, total: 1 } });
      await wide.get('[data-testid="map-quests-toggle"]').trigger('click');
      expect(fitPadding()).toEqual({ paddingTopLeft: [272, 0], paddingBottomRight: [0, 0] });
      await wide.get('[data-testid="map-options-toggle"]').trigger('click');
      expect(wide.find('[data-testid="map-options-panel"]').exists()).toBe(false);
      expect(fitPadding()).toEqual({ paddingTopLeft: [272, 0], paddingBottomRight: [0, 0] });
      wide.unmount();
      width = 700;
      const medium = await mountMap();
      const untouched = { paddingTopLeft: [0, 0], paddingBottomRight: [0, 0] };
      expect(fitPadding()).toEqual(untouched);
      await medium.get('[data-testid="map-layers-toggle"]').trigger('click');
      expect(medium.find('[data-testid="map-layers-panel"]').exists()).toBe(true);
      expect(fitPadding()).toEqual(untouched);
      medium.unmount();
      width = 640;
      const narrower = await mountMap();
      await narrower.get('[data-testid="map-options-toggle"]').trigger('click');
      expect(fitPadding()).toEqual(untouched);
      narrower.unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('saves and resets input preferences from the Settings tab', async () => {
    const wrapper = await mountMap();
    await openOptionsTab(wrapper, 'Settings');
    const zoom = () => wrapper.get('[data-testid="map-input-wheel_zoom"]');
    const floor = () => wrapper.get('[data-testid="map-input-wheel_floor"]');
    expect(zoom().get('option[value="ctrl"]').attributes('disabled')).toBeDefined();
    await zoom().setValue('scroll');
    await floor().setValue('off');
    await wrapper.get('[data-testid="map-input-double-click"]').setValue(false);
    await wrapper.get('[data-testid="map-input-scroll-hint"]').setValue('off');
    expect(JSON.parse(localStorage.getItem('map_input_preferences')!)).toEqual({
      wheelZoom: 'scroll',
      wheelFloor: 'off',
      doubleClickZoom: false,
      scrollHint: 'off',
    });
    await wrapper.get('[data-testid="map-input-reset"]').trigger('click');
    expect(JSON.parse(localStorage.getItem('map_input_preferences')!)).toEqual({
      wheelZoom: 'shift',
      wheelFloor: 'ctrl',
      doubleClickZoom: true,
      scrollHint: 'once',
    });
    wrapper.unmount();
  });
  it('changes zoom, pan, zone opacity and tooltip density from the Settings tab, clamped', async () => {
    Object.values(viewSpies).forEach((spy) => spy.mockClear());
    resetMapMarkerColorsSpy.mockClear();
    const wrapper = await mountMap();
    await openOptionsTab(wrapper, 'Settings');
    const view = wrapper.get('[data-testid="map-view-settings"]');
    const slider = (label: string) => {
      const id = view
        .findAll('label')
        .find((candidate) => candidate.text() === label)!
        .attributes('for');
      return view.get(`input#${CSS.escape(id!)}`);
    };
    expect(view.text()).toContain('1.0x');
    expect(view.text()).toContain('30%');
    // Screen readers announce the same value the label shows.
    expect(slider('Zoom speed').attributes('aria-valuetext')).toBe('1.0x');
    expect(slider('Zone opacity').attributes('aria-valuetext')).toBe('30%');
    await slider('Zoom speed').setValue('2.5');
    expect(viewSpies.setMapZoomSpeed).toHaveBeenLastCalledWith(2.5);
    await slider('Pan speed').setValue('9');
    expect(viewSpies.setMapPanSpeed).toHaveBeenLastCalledWith(3);
    await slider('Zone opacity').setValue('0.2');
    expect(viewSpies.setMapZoneOpacity).toHaveBeenLastCalledWith(0.2);
    const compact = view.get('[data-testid="map-tooltip-density-compact"]');
    expect(compact.attributes('aria-pressed')).toBe('false');
    expect(view.get('[data-testid="map-tooltip-density-default"]').attributes('aria-pressed')).toBe(
      'true'
    );
    await compact.trigger('click');
    expect(viewSpies.setMapTooltipDensity).toHaveBeenLastCalledWith('compact');
    const reset = view
      .get('[data-testid="map-custom-colors"]')
      .findAll('button')
      .find((button) => button.text() === 'Reset');
    await reset!.trigger('click');
    expect(resetMapMarkerColorsSpy).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it('offers the map style in the Layers tab and remembers it for every map', async () => {
    const plain = await mountMap();
    await openLayersPanel(plain);
    // Maps without imagery have no style choice, and the toolbar has no Satellite button.
    expect(plain.find('[data-testid="map-basemap-control"]').exists()).toBe(false);
    expect(plain.get('[data-testid="map-toolbar"]').text()).not.toContain('Satellite');
    plain.unmount();
    mapState.satelliteSupported = true;
    mapState.satelliteAvailable = true;
    localStorage.removeItem('map_layers_panel_open');
    const wrapper = await mountMap();
    await openLayersPanel(wrapper);
    const option = (style: string) => wrapper.get(`[data-testid="map-basemap-${style}"]`);
    // Icon-only buttons keep the style names for screen readers.
    expect(option('satellite').attributes('aria-label')).toBe('Satellite');
    expect(option('drawn').attributes('aria-label')).toBe('Illustrated');
    expect(option('drawn').attributes('aria-pressed')).toBe('true');
    expect(option('satellite').attributes('aria-pressed')).toBe('false');
    await option('satellite').trigger('click');
    expect(setSatellitePreferredSpy).toHaveBeenLastCalledWith(true);
    // The click's choice is written through the shared ref and stored for later visits.
    await nextTick();
    expect(localStorage.getItem('map_basemap_style')).toBe('satellite');
    expect(option('satellite').attributes('aria-pressed')).toBe('true');
    wrapper.unmount();
    mapState.satelliteAvailable = false;
    localStorage.removeItem('map_layers_panel_open');
    const upperFloor = await mountMap();
    await openLayersPanel(upperFloor);
    const satellite = upperFloor.get('[data-testid="map-basemap-satellite"]');
    expect(satellite.attributes('aria-pressed')).toBe('true');
    expect(satellite.attributes('aria-disabled')).toBe('true');
    setSatellitePreferredSpy.mockClear();
    await satellite.trigger('click');
    expect(setSatellitePreferredSpy).not.toHaveBeenCalled();
    expect(upperFloor.get('[data-testid="map-basemap-notice"]').text()).toBe(
      'This floor has no satellite imagery.'
    );
    upperFloor.unmount();
  });
  it('labels the shared row honestly when an extract has no known faction', async () => {
    const wrapper = await mountMap({
      map: {
        ...mapData,
        extracts: [
          { id: 'unknown', name: 'Unknown exit', faction: null, position: { x: 1, z: 1 } },
        ],
      },
    });
    const row = await openLayersPanel(wrapper);
    expect(row('shared').text()).toContain('Shared / unknown');
    expect(row('shared').text()).toContain('Either faction, or faction not supplied');
    expect(row('shared').findAll('svg path')).toHaveLength(1);
    await row('shared').trigger('click');
    expect(row('shared').attributes('aria-checked')).toBe('false');
    wrapper.unmount();
  });
  it('attaches visible vehicle requirements and keyboard details that fit after resizing', async () => {
    const popup = { options: {}, isOpen: vi.fn(() => true), update: vi.fn() };
    const markerInstance = {
      on: vi.fn<(event: string, handler: (event: { popup: typeof popup }) => void) => void>(),
      getPopup: vi.fn(() => popup),
      bindPopup: vi.fn<(content: HTMLElement, options: unknown) => unknown>().mockReturnThis(),
    };
    const marker = vi.fn((_position: unknown, _options: unknown) => markerInstance);
    const divIcon = vi.fn((options) => options);
    const layer = () => ({ clearLayers: vi.fn(), addLayer: vi.fn() });
    mapState.leaflet = { marker, divIcon, layerGroup: createLayerGroup };
    mapState.objectiveLayer = layer();
    mapState.spawnLayer = layer();
    mapState.extractLayer = {
      ...layer(),
      eachLayer: (visit: (entry: unknown) => void) => visit(markerInstance),
    };
    const extractMap = {
      ...mapData,
      id: '653e6760052c01c1c805532f',
      svg: maps.groundzero.svg as unknown as MapSvgConfig,
      extracts: [
        {
          id: 'e858220a780a95ffbb923225d7649aa134df8836',
          name: 'Police Cordon V-Ex',
          faction: 'pmc',
          position: { x: 0, y: 0, z: 0 },
        },
      ],
    } as TarkovMap;
    let answerRules!: (response: unknown) => void;
    mockTarkovApiFetch.mockImplementation(() => new Promise((resolve) => (answerRules = resolve)));
    const wrapper = await mountMap({ map: extractMap });
    await wrapper.setProps({ map: { ...extractMap } });
    // Until the overlay rules answer, the pin claims nothing: unknown requirements, no source line.
    const pendingPin = divIcon.mock.calls.at(-1)![0].html as HTMLElement;
    expect(pendingPin.querySelector<HTMLElement>('.map-extract-requirements')?.dataset.tags).toBe(
      'unknown'
    );
    const pendingDetails = markerInstance.bindPopup.mock.calls.at(-1)![0] as HTMLElement;
    expect(pendingDetails.textContent).toContain('Requirements unknown. Check in raid.');
    expect(pendingDetails.textContent).not.toContain('No requirements listed');
    expect(wrapper.find('[data-testid="map-extract-source"]').exists()).toBe(false);
    answerRules({ data: extractRuleFixture });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
    const pin = divIcon.mock.calls.at(-1)![0].html as HTMLElement;
    const strip = pin.querySelector<HTMLElement>('.map-pin-side > .map-extract-requirements');
    expect(strip?.closest('.map-pin-artwork')).not.toBeNull();
    expect(strip?.dataset.tags).toBe('money conditional');
    // The name sits under the tip, apart from the icons beside the head.
    expect(pin.querySelector('.map-pin-side .map-pin-label')).toBeNull();
    expect(pin.querySelector(':scope > .map-pin-label')?.classList).toContain('-translate-x-1/2');
    expect(pin.getAttribute('aria-label')).toContain('Money, Conditional');
    expect(marker.mock.calls.at(-1)?.[1]).toMatchObject({ keyboard: true });
    const details = markerInstance.bindPopup.mock.calls.at(-1)![0] as HTMLElement;
    expect(details.textContent).toContain(`Pay ${new Intl.NumberFormat().format(20000)} roubles`);
    expect(details.textContent).not.toContain('Not live raid status');
    // The popup opens above the pin head so the pin and its name stay visible.
    expect(markerInstance.bindPopup.mock.calls.at(-1)![1]).toMatchObject({ offset: [0, -28] });
    // The source and not-live notice appear once for the map, not in every popup.
    const source = wrapper.get('[data-testid="map-extract-source"]');
    expect(source.text()).toBe(
      'Requirements: EFT 1.3.0.0 data, public references and scene cues · Not live raid status'
    );
    expect(source.attributes('title')).toContain('EFT 1.3.0.0.48484');
    expect(wrapper.findAll('[data-testid="map-extract-source"]')).toHaveLength(1);
    // Hiding the only drawn extract's category also removes its source line.
    const row = await openLayersPanel(wrapper);
    await row('pmc').trigger('click');
    expect(wrapper.find('[data-testid="map-extract-source"]').exists()).toBe(false);
    const openPopup = markerInstance.on.mock.calls.find(([event]) => event === 'popupopen')![1];
    mockMapInstance.size = { x: 286, y: 320 };
    openPopup({ popup });
    expect(popup.options).toMatchObject({ maxWidth: 226, maxHeight: 220 });
    mockMapInstance.size = { x: 220, y: 240 };
    const resize = mockMapInstance.on.mock.calls.filter(([event]) => event === 'resize').at(-1)![1];
    resize();
    await nextTick();
    expect(popup.options).toMatchObject({ maxWidth: 160, minWidth: 160, maxHeight: 140 });
    expect(popup.update).toHaveBeenCalled();
    wrapper.unmount();
  });
  it('names a required skill from the task catalog once tasks load', async () => {
    const markerInstance = {
      on: vi.fn(),
      getPopup: vi.fn(),
      bindPopup: vi.fn<(content: HTMLElement, options: unknown) => unknown>().mockReturnThis(),
    };
    const layer = () => ({ clearLayers: vi.fn(), addLayer: vi.fn(), eachLayer: vi.fn() });
    mapState.leaflet = {
      marker: vi.fn(() => markerInstance),
      divIcon: vi.fn((options) => options),
      layerGroup: createLayerGroup,
    };
    mapState.objectiveLayer = layer();
    mapState.spawnLayer = layer();
    mapState.extractLayer = layer();
    const id = '653e6760052c01c1c805532f';
    const rules = [{ type: 'skill', skill: 'Endurance', level: 5 }];
    mockTarkovApiFetch.mockResolvedValue({
      data: {
        requirements: {
          sources: extractRuleFixture.requirements.sources,
          maps: { [id]: { stairs: { name: 'stairs', rules } } },
        },
        cues: {},
      },
    });
    const map = {
      ...mapData,
      id,
      svg: maps.groundzero.svg as unknown as MapSvgConfig,
      extracts: [{ id: 'stairs', name: 'Stairs', faction: 'pmc', position: { x: 0, y: 0, z: 0 } }],
    } as TarkovMap;
    const wrapper = await mountMap({ map });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
    const popupText = () => markerInstance.bindPopup.mock.calls.at(-1)![0].textContent;
    expect(popupText()).toContain('Requires Endurance level 5');
    const skillLevelReward = [{ name: 'Выносливость', level: 1, skill: { id: 'Endurance' } }];
    metadataTasks.value = [{ ...baseTasks[0], finishRewards: { skillLevelReward } }];
    await nextTick();
    expect(popupText()).toContain('Requires Выносливость level 5');
    wrapper.unmount();
  });
  it('scales location pins relative to the fitted map and keeps doors smaller', async () => {
    mockMapInstance.on.mockClear();
    mapState.objectiveLayer = createLayerGroup();
    mapState.extractLayer = createLayerGroup();
    mapState.spawnLayer = createLayerGroup();
    mapState.fitZoom = mockMapInstance.zoom;
    const wrapper = await mountMap();
    const viewport = wrapper.get('[data-testid="map-viewport"]').element as HTMLElement;
    const sizes = () =>
      ['--map-pin-scale', '--map-lock-scale'].map((name) =>
        Number(viewport.style.getPropertyValue(name))
      );
    const zoom = mockMapInstance.on.mock.calls.find(
      ([event]) => event === 'zoomend'
    )![1] as () => void;
    expect(sizes()).toEqual([0.8, 0.65]);
    mockMapInstance.zoom += 1;
    zoom();
    await nextTick();
    expect(sizes()).toEqual([0.875, 0.725]);
    mockMapInstance.zoom += 3;
    zoom();
    await nextTick();
    expect(sizes()).toEqual([0.95, 0.8]);
    wrapper.unmount();
  });
  it('shows pin names on tap, past the whole-map zoom, or with the always-names switch', async () => {
    const layer = () => ({ clearLayers: vi.fn(), addLayer: vi.fn() });
    const pinClicks: Array<() => void> = [];
    const marker = vi.fn(() => ({
      bindPopup: vi.fn().mockReturnThis(),
      on: vi.fn((event: string, handler: () => void) => {
        if (event === 'click') pinClicks.push(handler);
      }),
    }));
    const divIcon = vi.fn((options) => options);
    mapState.leaflet = { marker, divIcon, layerGroup: createLayerGroup };
    mapState.objectiveLayer = layer();
    mapState.extractLayer = layer();
    mapState.spawnLayer = layer();
    mapState.transitLayer = layer();
    // The mocked view sits at zoom 4.25; names show for every pin once the fit zoom is <= 3.25.
    mapState.fitZoom = 4;
    const extractMap: TarkovMap = {
      ...mapData,
      extracts: [
        { id: 'a', name: 'Crossroads', faction: 'pmc', position: { x: 1, y: 0, z: 1 } },
        { id: 'b', name: 'Old Gas Station', faction: 'scav', position: { x: 2, y: 0, z: 2 } },
      ],
      svg: {
        file: 'customs.svg',
        floors: ['ground'],
        defaultFloor: 'ground',
        coordinateRotation: 0,
        bounds: [
          [0, 0],
          [100, 100],
        ],
      },
    };
    const wrapper = await mountMap({ map: extractMap });
    await wrapper.setProps({ map: { ...extractMap } });
    // Extracts start visible when the parent asks for them, without per-faction props.
    const pins = divIcon.mock.calls.map(([options]) => options.html as HTMLElement).slice(-2);
    expect(pins.map((pin) => pin.querySelector('.map-pin-label')?.textContent)).toEqual([
      'Crossroads',
      'Old Gas Station',
    ]);
    const clicks = pinClicks.slice(-2);
    clicks[0]!();
    expect(pins[0]!.classList.contains('is-open')).toBe(true);
    clicks[1]!();
    expect(pins[0]!.classList.contains('is-open')).toBe(false);
    expect(pins[1]!.classList.contains('is-open')).toBe(true);
    // Only a click outside every pin closes the open name.
    const mapClick = mockMapInstance.on.mock.calls
      .filter(([event]) => event === 'click')
      .at(-1)?.[1] as (event: { originalEvent: { target: EventTarget } }) => void;
    mapClick({ originalEvent: { target: pins[1]!.firstElementChild! } });
    expect(pins[1]!.classList.contains('is-open')).toBe(true);
    mapClick({ originalEvent: { target: document.body } });
    expect(pins[1]!.classList.contains('is-open')).toBe(false);
    clicks[1]!();
    clicks[1]!();
    expect(pins[1]!.classList.contains('is-open')).toBe(false);
    const viewport = wrapper.get('[data-testid="map-viewport"]');
    expect(viewport.classes()).not.toContain('map-names-visible');
    // A resize that lowers the whole-map fit zoom makes the current view count as zoomed in.
    const onResize = mockMapInstance.on.mock.calls
      .filter(([event]) => event === 'resize')
      .at(-1)?.[1] as () => void;
    mapState.fitZoom = 3;
    onResize();
    await nextTick();
    expect(viewport.classes()).toContain('map-names-visible');
    mapState.fitZoom = 4;
    onResize();
    await nextTick();
    expect(viewport.classes()).not.toContain('map-names-visible');
    const row = await openLayersPanel(wrapper);
    expect(row('pmc').attributes('aria-checked')).toBe('true');
    await openOptionsTab(wrapper, 'Settings');
    const names = wrapper.get('[data-testid="map-layers-always-names"]');
    expect(names.text()).toBe('Always show names');
    expect(names.attributes('aria-checked')).toBe('false');
    expect(names.find('.bg-switch-off').exists()).toBe(true);
    await names.trigger('click');
    expect(names.find('.bg-switch-on').exists()).toBe(true);
    expect(names.attributes('aria-checked')).toBe('true');
    expect(viewport.classes()).toContain('map-names-visible');
    expect(localStorage.getItem('map_always_show_names')).toBe('true');
    wrapper.unmount();
  });
  it('redraws extract and transit arrows with accessible directions when the selected floor changes', async () => {
    mapState.hasMultipleFloors = true;
    const divIcon = vi.fn((options) => options);
    const marker = vi.fn(() => ({ on: vi.fn(), bindPopup: vi.fn().mockReturnThis() }));
    mapState.leaflet = { divIcon, marker };
    mapState.extractLayer = { clearLayers: vi.fn(), addLayer: vi.fn() };
    mapState.transitLayer = { clearLayers: vi.fn(), addLayer: vi.fn() };
    const map = {
      id: '653e6760052c01c1c805532f',
      name: 'Ground Zero',
      svg: maps.groundzero.svg as unknown as MapSvgConfig,
      extracts: [
        {
          id: 'native',
          name: 'Emercom',
          faction: 'shared',
          position: { x: 151.63, y: 24.66, z: -97.46 },
        },
      ],
      transits: [
        {
          id: '1',
          description: 'Streets transit',
          map: 'streets',
          position: { x: 229.6, y: 16.99, z: 65.36 },
        },
      ],
    } as TarkovMap;
    const wrapper = await mountMap({ map });
    const vm = wrapper.vm as unknown as { setFloor: (floor: string) => void };
    const pins = () => divIcon.mock.calls.map(([options]) => options.html as HTMLElement);
    divIcon.mockClear();
    vm.setFloor('3rd Floor');
    await nextTick();
    expect(pins()).toHaveLength(2);
    for (const pin of pins()) {
      const badge = pin.querySelector<HTMLElement>('.map-elevation');
      expect(badge?.closest('.map-pin-artwork')).not.toBeNull();
      expect(badge?.dataset.direction).toBe('down');
      expect(badge?.textContent).toBe('2');
      expect(pin.getAttribute('aria-label')).toMatch(/Go down 2 levels/);
      // Off-floor pins fade their head; the floor badge itself is not faded.
      expect(pin.classList).toContain('map-pin--off-floor');
      expect(pin.querySelector('.map-pin-face')?.classList).toContain('opacity-55');
      expect(badge?.className).not.toContain('opacity-55');
    }
    divIcon.mockClear();
    vm.setFloor('Garage');
    await nextTick();
    expect(pins()).toHaveLength(2);
    for (const pin of pins()) {
      const badge = pin.querySelector<HTMLElement>('.map-elevation');
      expect(badge?.dataset.direction).toBe('up');
      expect(badge?.textContent).toBe('');
    }
    divIcon.mockClear();
    vm.setFloor('Ground_Level');
    await nextTick();
    expect(pins()).toHaveLength(2);
    for (const pin of pins()) {
      expect(pin.querySelector('.map-elevation')).toBeNull();
      expect(pin.classList).not.toContain('map-pin--off-floor');
    }
    await openOptionsTab(wrapper, 'Settings');
    const only = wrapper.get(
      '[data-testid="map-view-settings"] [data-testid="map-current-floor-only"]'
    );
    const indicator = '[data-testid="map-floor-filter"]';
    expect(wrapper.find(indicator).exists()).toBe(false);
    expect(only.text()).toBe('Hide off-floor pins and zones');
    expect(only.attributes('aria-checked')).toBe('false');
    await only.trigger('click');
    expect(localStorage.getItem('map_current_floor_only')).toBe('true');
    divIcon.mockClear();
    vm.setFloor('Garage');
    await nextTick();
    expect(pins()).toHaveLength(0);
    expect(wrapper.find(indicator).exists()).toBe(true);
    expect(wrapper.get(indicator).text()).toContain('This floor only');
    await wrapper.get(indicator).trigger('click');
    expect(wrapper.find(indicator).exists()).toBe(false);
    expect(only.attributes('aria-checked')).toBe('false');
    expect(localStorage.getItem('map_current_floor_only')).toBe('false');
    expect(pins()).toHaveLength(2);
    wrapper.unmount();
  });
  it('renders transit locations safely, toggles independently, and clears on map changes', async () => {
    const transitLayer = { clearLayers: vi.fn(), addLayer: vi.fn() };
    const marker = vi.fn(() => ({ on: vi.fn(), bindPopup: vi.fn().mockReturnThis() }));
    const divIcon = vi.fn((options) => options);
    mapState.transitLayer = transitLayer;
    mapState.leaflet = { marker, divIcon, layerGroup: createLayerGroup };
    const transit = {
      id: '9',
      description: 'Transit to <Reserve>',
      map: 'reserve',
      position: { x: 650.64, y: 1.59, z: 124.94 },
    };
    const transitMap: TarkovMap = {
      ...mapData,
      transits: [transit],
      spawns: [{ position: { x: 1, y: 0, z: 1 }, sides: ['pmc'], categories: ['player'] }],
      svg: {
        file: 'customs.svg',
        floors: ['ground'],
        defaultFloor: 'ground',
        coordinateRotation: 0,
        bounds: [
          [0, 0],
          [100, 100],
        ],
      },
    };
    const wrapper = await mountMap({
      map: transitMap,
      showPmcExtracts: true,
      showScavExtracts: true,
      showPmcSpawns: true,
    });
    // Exercise the real redraw watcher without depending on SVG load timing.
    await wrapper.setProps({ map: { ...transitMap } });
    const row = await openLayersPanel(wrapper);
    const toggle = row('transit');
    expect(toggle.attributes('aria-checked')).toBe('true');
    expect(marker).toHaveBeenLastCalledWith([124.94, 650.64], expect.any(Object));
    const badge = divIcon.mock.calls.at(-1)?.[0].html as HTMLElement;
    expect(badge.textContent).toContain('Transit to <Reserve>');
    expect(badge.querySelector('reserve')).toBeNull();
    expect(transitLayer.addLayer).toHaveBeenCalled();
    const added = transitLayer.addLayer.mock.calls.length;
    transitLayer.clearLayers.mockClear();
    await toggle.trigger('click');
    expect(toggle.attributes('aria-checked')).toBe('false');
    expect(transitLayer.clearLayers).toHaveBeenCalledOnce();
    expect(transitLayer.addLayer).toHaveBeenCalledTimes(added);
    // This map has no extracts, so only the spawn row sits beside Transit outside the task rows.
    expect(row('pmc').exists()).toBe(false);
    expect(row('spawns').attributes('aria-checked')).toBe('true');
    await toggle.trigger('click');
    expect(transitLayer.addLayer.mock.calls.length).toBeGreaterThan(added);
    transitLayer.addLayer.mockClear();
    transitLayer.clearLayers.mockClear();
    await wrapper.setProps({ map: { ...transitMap, svg: undefined } });
    expect(transitLayer.clearLayers).toHaveBeenCalled();
    expect(transitLayer.addLayer).not.toHaveBeenCalled();
    await wrapper.setProps({
      map: {
        ...transitMap,
        svg: undefined,
        tile: {
          tilePath: '/tiles/{z}/{x}/{y}.png',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      },
    });
    expect(transitLayer.addLayer).toHaveBeenCalled();
    transitLayer.clearLayers.mockClear();
    await wrapper.setProps({ map: { ...mapData, id: 'other', transits: [] } });
    expect(row('transit').exists()).toBe(false);
    expect(transitLayer.clearLayers).toHaveBeenCalled();
    wrapper.unmount();
  });
  it('uses the same theme-aware active foreground for the opened help control', async () => {
    const wrapper = await mountMap();
    await wrapper.get('[data-testid="map-help-toggle"]').trigger('click');
    expect(wrapper.get('[data-testid="map-help-toggle"]').classes()).toContain(
      'light:text-primary-900'
    );
    wrapper.unmount();
  });
  it('emits toggle-fullscreen from the fullscreen control', async () => {
    const wrapper = await mountMap();
    const toggle = wrapper.find('[data-testid="map-fullscreen-toggle"]');
    expect(toggle.exists()).toBe(true);
    await toggle.trigger('click');
    expect(wrapper.emitted('toggle-fullscreen')).toHaveLength(1);
    wrapper.unmount();
  });
  it('keeps fractional zoom by disabling zoom snapping for zoom controls', async () => {
    const wrapper = await mountMap();
    await wrapper.find('[data-testid="map-zoom-in"]').trigger('click');
    expect(mockMapInstance.zoomIn).toHaveBeenCalled();
    expect(mockMapInstance.zoomSnapDuringCall).toBe(0);
    expect(mockMapInstance.options.zoomSnap).toBe(1);
    mockMapInstance.zoomSnapDuringCall = undefined;
    await wrapper.find('[data-testid="map-zoom-out"]').trigger('click');
    expect(mockMapInstance.zoomOut).toHaveBeenCalled();
    expect(mockMapInstance.zoomSnapDuringCall).toBe(0);
    wrapper.unmount();
  });
  it('resets the view from the reset control', async () => {
    const wrapper = await mountMap();
    await wrapper.find('[data-testid="map-reset-view"]').trigger('click');
    expect(refreshViewSpy).toHaveBeenCalled();
    wrapper.unmount();
  });
  it('passes the initialFloor prop through to useLeafletMap', async () => {
    const wrapper = await mountMap({ initialFloor: '2nd Floor' });
    expect(useLeafletMapOptionsSpy).toHaveBeenCalledWith(
      expect.objectContaining({ initialFloor: '2nd Floor' })
    );
    wrapper.unmount();
  });
  it('exposes the current floor and the floor setter', async () => {
    const wrapper = await mountMap();
    const vm = wrapper.vm as unknown as {
      getFloor: () => string;
      setFloor: (floor: string) => void;
    };
    expect(vm.getFloor()).toBe('');
    vm.setFloor('garage');
    expect(setFloorSpy).toHaveBeenCalledWith('garage');
    wrapper.unmount();
  });
  it('clears the help notification dot once help is opened', async () => {
    const wrapper = await mountMap();
    const helpTrigger = wrapper.get('[data-testid="map-help-toggle"]');
    expect(helpTrigger.find('[data-testid="map-help-unseen-dot"]').exists()).toBe(true);
    await helpTrigger.trigger('click');
    await nextTick();
    expect(
      wrapper
        .find('[data-testid="map-help-toggle"]')
        .find('[data-testid="map-help-unseen-dot"]')
        .exists()
    ).toBe(false);
    wrapper.unmount();
  });
  it('shows the hint once across visits without consuming normal scrolling', async () => {
    vi.useFakeTimers();
    try {
      const wrapper = await mountMap();
      const canvas = wrapper.get('[data-testid="map-canvas"]');
      const hint = () => wrapper.find('[data-testid="map-scroll-hint"]');
      expect(hint().exists()).toBe(false);
      await canvas.trigger('wheel', { deltaX: 100 });
      expect(hint().exists()).toBe(false);
      const wheel = new WheelEvent('wheel', { deltaY: 100, cancelable: true, bubbles: true });
      canvas.element.dispatchEvent(wheel);
      await nextTick();
      expect(wheel.defaultPrevented).toBe(false);
      expect(hint().text()).toBe('Hold Shift and scroll to zoom the map');
      await canvas.trigger('wheel', { deltaY: 100, shiftKey: true });
      expect(hint().exists()).toBe(false);
      await canvas.trigger('wheel', { deltaY: 100 });
      expect(hint().exists()).toBe(false);
      wrapper.unmount();
      const reopened = await mountMap();
      await reopened.get('[data-testid="map-canvas"]').trigger('wheel', { deltaY: 100 });
      expect(reopened.find('[data-testid="map-scroll-hint"]').exists()).toBe(false);
      reopened.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
  it('lists every shortcut as one row per action, with floors only on multi-floor maps', async () => {
    mapState.hasMultipleFloors = true;
    const wrapper = await mountMap();
    const help = wrapper.get('[data-testid="map-help"]');
    const keys = (row: string) =>
      help
        .get(`[data-help-row="${row}"]`)
        .findAll('kbd')
        .map((kbd) => kbd.text());
    const rows = help.findAll('[data-help-row]').map((row) => row.attributes('data-help-row'));
    expect(rows).toEqual([
      'pan',
      'zoom',
      'open_marker',
      'floor',
      'pan_keys',
      'zoom_keys',
      'reset',
      'click_at_cursor',
      'copy_coordinates',
    ]);
    expect(help.get('[data-help-row="pan"]').text()).toMatch(/drag/i);
    expect(keys('zoom')).toEqual(['Shift', 'Scroll', 'Double-click']);
    expect(help.get('[data-help-row="zoom"]').text()).toMatch(/pinch/i);
    expect(keys('pan_keys')).toEqual(['WASD', '←↑↓→']);
    expect(keys('zoom_keys')).toEqual(['Q', 'E']);
    expect(keys('floor')).toEqual(['Ctrl', 'Scroll']);
    expect(keys('reset')).toEqual(['R']);
    expect(keys('click_at_cursor')).toEqual(['F']);
    expect(keys('copy_coordinates')).toEqual(['C']);
    expect(help.text()).toMatch(/bar under the map/i);
    wrapper.unmount();
  });
  it('leaves the floor shortcut and resize tip out where they do not apply', async () => {
    const wrapper = await mountMap({ fill: true });
    const help = wrapper.get('[data-testid="map-help"]');
    expect(help.find('[data-help-row="floor"]').exists()).toBe(false);
    expect(help.text()).not.toMatch(/bar under the map/i);
    wrapper.unmount();
  });
  it('applies saved input on mount, including disabled floor and double-click shortcuts', async () => {
    localStorage.setItem(
      'map_input_preferences',
      JSON.stringify({ wheelZoom: 'scroll', wheelFloor: 'off', doubleClickZoom: false })
    );
    mapState.hasMultipleFloors = true;
    const wrapper = await mountMap();
    const help = wrapper.get('[data-testid="map-help"]');
    expect(
      help
        .get('[data-help-row="zoom"]')
        .findAll('kbd')
        .map((key) => key.text())
    ).toEqual(['Scroll']);
    expect(help.find('[data-help-row="floor"]').exists()).toBe(false);
    const canvas = wrapper.get('[data-testid="map-canvas"]');
    await canvas.trigger('wheel', { deltaY: 100 });
    expect(wrapper.find('[data-testid="map-scroll-hint"]').exists()).toBe(false);
    expect(useLeafletMapOptionsSpy.mock.lastCall?.[0].inputPreferences.value).toMatchObject({
      wheelZoom: 'scroll',
      wheelFloor: 'off',
      doubleClickZoom: false,
    });
    wrapper.unmount();
  });
  it('explains the remapped zoom shortcut rather than the default', async () => {
    localStorage.setItem('map_input_preferences', JSON.stringify({ wheelZoom: 'alt' }));
    const wrapper = await mountMap();
    await wrapper.get('[data-testid="map-canvas"]').trigger('wheel', { deltaY: 100 });
    const hint = wrapper.get('[data-testid="map-scroll-hint"]');
    expect(hint.text()).toContain('Alt + Scroll');
    expect(hint.text()).not.toContain('Shift');
    wrapper.unmount();
  });
  it('hides hints when requested even with modifier zoom enabled', async () => {
    localStorage.setItem('map_input_preferences', JSON.stringify({ scrollHint: 'off' }));
    const wrapper = await mountMap();
    await wrapper.get('[data-testid="map-canvas"]').trigger('wheel', { deltaY: 100 });
    expect(wrapper.find('[data-testid="map-scroll-hint"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it('persists the help seen flag so the dot stays hidden after remount', async () => {
    const wrapper = await mountMap();
    expect(wrapper.find('[data-testid="map-help-unseen-dot"]').exists()).toBe(true);
    await wrapper.get('[data-testid="map-help-toggle"]').trigger('click');
    await nextTick();
    expect(wrapper.find('[data-testid="map-help-unseen-dot"]').exists()).toBe(false);
    expect(localStorage.getItem('mapHelpSeen')).toBe('true');
    wrapper.unmount();
    const remounted = await mountMap();
    expect(remounted.find('[data-testid="map-help-unseen-dot"]').exists()).toBe(false);
    remounted.unmount();
  });
  it('hides the help dot on every mounted map instance when help opens in another one', async () => {
    const inlineMap = await mountMap();
    const fullscreenMap = await mountMap();
    expect(inlineMap.find('[data-testid="map-help-unseen-dot"]').exists()).toBe(true);
    expect(fullscreenMap.find('[data-testid="map-help-unseen-dot"]').exists()).toBe(true);
    await fullscreenMap.get('[data-testid="map-help-toggle"]').trigger('click');
    await nextTick();
    expect(fullscreenMap.find('[data-testid="map-help-unseen-dot"]').exists()).toBe(false);
    expect(inlineMap.find('[data-testid="map-help-unseen-dot"]').exists()).toBe(false);
    inlineMap.unmount();
    fullscreenMap.unmount();
  });
  it('exposes the current view state and skips a hidden container', async () => {
    const wrapper = await mountMap();
    const vm = wrapper.vm as unknown as {
      getViewState: () => { center: [number, number]; zoom: number } | null;
      setViewState: (state: { center: [number, number]; zoom: number }) => void;
    };
    expect(vm.getViewState()).toEqual({ center: [12.5, 34.5], zoom: 4.25 });
    mockMapInstance.size = { x: 0, y: 0 };
    expect(vm.getViewState()).toBeNull();
    wrapper.unmount();
  });
  it('restores a fractional zoom without snapping in setViewState', async () => {
    const wrapper = await mountMap();
    const vm = wrapper.vm as unknown as {
      setViewState: (state: { center: [number, number]; zoom: number }) => void;
    };
    vm.setViewState({ center: [1.5, 2.5], zoom: 6.4 });
    expect(mockMapInstance.setView).toHaveBeenCalledWith([1.5, 2.5], 6.4, { animate: false });
    expect(mockMapInstance.zoomSnapDuringCall).toBe(0);
    expect(mockMapInstance.options.zoomSnap).toBe(1);
    mockMapInstance.setView.mockClear();
    vm.setViewState({ center: [3.5, 4.5], zoom: mockMapInstance.zoom });
    expect(mockMapInstance.setView).not.toHaveBeenCalled();
    expect(mockMapInstance.panTo).toHaveBeenCalledWith([3.5, 4.5], { animate: false });
    wrapper.unmount();
  });
  it('reports marker draws only once the map and its artwork are ready', async () => {
    const isLoading = ref(true);
    // The mocked composable wraps this in ref(), which returns the same ref.
    mapState.isLoading = isLoading as unknown as boolean;
    mapState.leaflet = L;
    mapState.objectiveLayer = L.layerGroup();
    mapState.extractLayer = L.layerGroup();
    mapState.spawnLayer = L.layerGroup();
    const map = { ...mapData, svg: maps.customs.svg as unknown as MapSvgConfig };
    const wrapper = await mountMap({ map, marks: [] });
    const draw = () => (wrapper.vm as unknown as { objectiveDraw: number }).objectiveDraw;
    try {
      expect(draw()).toBe(0);
      isLoading.value = false;
      await nextTick();
      // The artwork has not arrived, so a redraw is still due and would close an open popup.
      await wrapper.setProps({ marks: [] });
      expect(draw()).toBe(0);
      await vi.waitFor(() => expect(draw()).toBeGreaterThan(0), { timeout: 2000 });
      const first = draw();
      await wrapper.setProps({ marks: [] });
      expect(draw()).toBeGreaterThan(first);
      isLoading.value = true;
      await wrapper.setProps({ marks: [] });
      expect(draw()).toBe(0);
    } finally {
      mapState.isLoading = false;
      wrapper.unmount();
    }
  });
  it('keeps stacked hover popups stationary and pans and focuses when pinned', async () => {
    type FakeEvent = { containerPoint?: { x: number; y: number } };
    type FakeHandler = (event?: FakeEvent) => void;
    const createdLayers: Array<{
      handlers: Map<string, FakeHandler[]>;
      options: Record<string, unknown>;
      setStyle: ReturnType<typeof vi.fn>;
      getLatLng: () => { lat: number; lng: number };
      getRadius: () => number;
    }> = [];
    const createLayer = (options: Record<string, unknown> = {}) => {
      const handlers = new Map<string, FakeHandler[]>();
      const layer = {
        handlers,
        options,
        setStyle: vi.fn(),
        getLatLng: () => ({ lat: 0, lng: 0 }),
        getTooltip: () => undefined,
        getRadius: () => 8,
        getBounds: () => ({ getCenter: () => ({ lat: 0, lng: 0 }) }),
        on(name: string, handler: FakeHandler) {
          handlers.set(name, [...(handlers.get(name) ?? []), handler]);
          return layer;
        },
      };
      createdLayers.push(layer);
      return layer;
    };
    const mapPane = document.createElement('div');
    mapPane.innerHTML = '<svg width="100" height="100"></svg>';
    mockMapInstance.getPane.mockReturnValue(mapPane);
    mockMapInstance.getContainer.mockReturnValue(mapPane);
    const popups: Array<{
      element: HTMLElement;
      isOpen: boolean;
      options: Record<string, unknown>;
      update: ReturnType<typeof vi.fn>;
      setContent: (content: HTMLElement) => void;
      setLatLng: ReturnType<typeof vi.fn>;
      getElement: () => HTMLElement;
      addTo: () => void;
      remove: () => void;
      on: (name: string, handler: FakeHandler) => void;
      once: (name: string, handler: FakeHandler) => void;
    }> = [];
    const createPopup = (options: Record<string, unknown>) => {
      const element = document.createElement('div');
      const handlers = new Map<string, FakeHandler[]>();
      const onceHandlers = new Map<string, FakeHandler[]>();
      const fire = (name: string) => {
        for (const handler of handlers.get(name) ?? []) handler();
        for (const handler of onceHandlers.get(name) ?? []) handler();
        onceHandlers.delete(name);
      };
      const popup = {
        element,
        isOpen: false,
        options: { autoPan: true, ...options },
        update: vi.fn(),
        setContent(content: HTMLElement) {
          element.replaceChildren(content);
        },
        setLatLng: vi.fn(),
        getElement: () => element,
        addTo() {
          popup.isOpen = true;
          document.body.append(element);
          fire('add');
        },
        remove() {
          popup.isOpen = false;
          fire('remove');
          element.remove();
        },
        on(name: string, handler: FakeHandler) {
          handlers.set(name, [...(handlers.get(name) ?? []), handler]);
        },
        once(name: string, handler: FakeHandler) {
          onceHandlers.set(name, [...(onceHandlers.get(name) ?? []), handler]);
        },
      };
      popups.push(popup);
      return popup;
    };
    const createBadge = () => {
      const element = document.createElement('div');
      const hiddenAtUpdate: boolean[] = [];
      return {
        hiddenAtUpdate,
        getElement: () => element,
        getContent: () => undefined,
        update: () => hiddenAtUpdate.push(element.classList.contains('hidden!')),
      };
    };
    const circleMarker = vi.fn((position: [number, number], options: Record<string, unknown>) =>
      Object.assign(createLayer(options), {
        badge: createBadge(),
        getTooltip() {
          return this.badge;
        },
        getLatLng: () => ({ lat: position[0], lng: position[1] }),
      })
    );
    const objectiveLayer = createLayerGroup();
    const divIcon = vi.fn((options: { html: HTMLElement }) => options);
    const marker = vi.fn((_position: unknown, options: Record<string, unknown>) => ({ options }));
    mapState.leaflet = {
      circleMarker,
      layerGroup: createLayerGroup,
      divIcon,
      marker,
      polygon: (_positions: unknown, options: Record<string, unknown>) => createLayer(options),
      popup: createPopup,
      DomEvent: { stop: vi.fn(), disableClickPropagation: vi.fn() },
    };
    mapState.objectiveLayer = objectiveLayer;
    mapState.extractLayer = createLayerGroup();
    mapState.spawnLayer = createLayerGroup();
    mockMapInstance.hasLayer.mockImplementation((layer) => Boolean(layer?.isOpen));
    const marks = [
      {
        id: 'objective-a',
        type: 'plantItem',
        users: ['self'],
        zones: [
          {
            map: { id: 'customs' },
            outline: [
              { x: 0, z: 0 },
              { x: 20, z: 0 },
              { x: 0, z: 20 },
            ],
          },
          // An overlapping part of the same objective must not add another chip.
          {
            map: { id: 'customs' },
            outline: [
              { x: 1, z: 1 },
              { x: 21, z: 1 },
              { x: 1, z: 21 },
            ],
          },
        ],
        possibleLocations: [],
      },
      {
        id: 'objective-b',
        type: 'findQuestItem',
        users: ['self'],
        zones: [],
        possibleLocations: [{ map: { id: 'customs' }, positions: [{ x: 10, z: 10 }] }],
      },
    ];
    mapState.hasMultipleFloors = true;
    localStorage.setItem('map_current_floor_only', 'true');
    // Wide enough for the options panel to sit over the map, but not to open by default.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly report: ResizeObserverCallback) {}
        observe() {
          const entry = { contentRect: { width: 500, height: 600 } } as ResizeObserverEntry;
          this.report([entry], this);
        }
        unobserve() {}
        disconnect() {}
      }
    );
    const wrapper = await mountMap({
      map: {
        ...mapData,
        svg: {
          file: 'customs.svg',
          floors: ['ground'],
          defaultFloor: 'ground',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      },
      marks,
      showExtracts: false,
      showPmcSpawns: false,
    });
    await wrapper.setProps({ marks: [...marks] });
    await nextTick();
    expect(objectiveLayer.clearLayers).toHaveBeenCalled();
    expect(circleMarker).toHaveBeenCalled();
    // Each dot carries a pass-through glyph for its objective's action.
    const icons = divIcon.mock.calls.map(([options]) => options.html);
    const glyphs = icons.filter((icon) => icon.dataset.kind);
    const stackButton = icons.find((icon) => icon.matches('.map-objective-stack-button'));
    expect(stackButton?.textContent).toBe('2');
    expect(glyphs.every((glyph) => glyph.classList.contains('hidden!'))).toBe(true);
    expect(glyphs.map((glyph) => glyph.dataset.kind)).toEqual(['plant', 'find']);
    expect(glyphs.every((glyph) => glyph.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(
      marker.mock.calls.slice(0, glyphs.length).map(([, options]) => options.interactive)
    ).toEqual([false, false]);
    expect(objectiveLayer.addLayer).toHaveBeenCalledWith(marker.mock.results[0]?.value);
    // The chip is the visible marker in the category color; the dot under it only takes input.
    expect(glyphs.map((glyph) => glyph.style.getPropertyValue('--chip-color'))).toEqual([
      '#111111',
      '#111111',
    ]);
    expect(circleMarker.mock.calls.map(([, options]) => options.fillOpacity)).toEqual([0, 0]);
    const zoneLayer = createdLayers[0]!;
    zoneLayer.handlers.get('mouseover')?.forEach((handler) => handler({}));
    expect(glyphs[0]!.classList).toContain('is-hovered');
    zoneLayer.handlers.get('mouseout')?.forEach((handler) => handler({}));
    expect(glyphs[0]!.classList).not.toContain('is-hovered');
    // The mocked map projects every point to one pixel, so this zone is far smaller than its
    // chip: its outline is hidden, and hovering its chip (the centre dot) shows it.
    expect(zoneLayer.setStyle).toHaveBeenLastCalledWith(
      expect.objectContaining({ opacity: 0, fillOpacity: 0 })
    );
    const zoneCentre = createdLayers[1]!;
    zoneCentre.handlers.get('mouseover')?.forEach((handler) => handler({}));
    expect(zoneLayer.setStyle).toHaveBeenLastCalledWith(
      expect.objectContaining({ opacity: 0.95, weight: 3 })
    );
    zoneCentre.handlers.get('mouseout')?.forEach((handler) => handler({}));
    expect(zoneLayer.setStyle).toHaveBeenLastCalledWith(
      expect.objectContaining({ opacity: 0, fillOpacity: 0 })
    );
    try {
      const firstMarker = createdLayers[0];
      expect(firstMarker).toBeDefined();
      const popup = popups[0];
      expect(popup).toBeDefined();
      firstMarker?.handlers.get('mouseover')?.[0]?.({ containerPoint: { x: 59, y: 50 } });
      expect(popup?.isOpen).toBe(true);
      expect(popup?.options.autoPan).toBe(false);
      firstMarker?.handlers.get('click')?.[0]?.({ containerPoint: { x: 59, y: 50 } });
      expect(popup?.options.autoPan).toBe(true);
      const objectiveButtons = popup?.element.querySelectorAll('ul button');
      expect(objectiveButtons).toHaveLength(2);
      expect(document.activeElement).toBe(objectiveButtons?.[0]);
      const closeButton = popup?.element.querySelector<HTMLButtonElement>('button');
      const mapSurface = wrapper.element as HTMLElement;
      expect(closeButton).toBeDefined();
      closeButton?.focus();
      closeButton?.click();
      expect(document.activeElement).toBe(mapSurface);
      stackButton?.click();
      expect(popup?.isOpen).toBe(true);
      expect(popup?.element.querySelectorAll('ul button')).toHaveLength(2);
      popup?.element.querySelector<HTMLButtonElement>('button')?.click();
      firstMarker?.handlers.get('mouseover')?.[0]?.({ containerPoint: { x: 50, y: 50 } });
      expect(popup?.options.autoPan).toBe(false);
      firstMarker?.handlers.get('mouseout')?.[0]?.();
      await new Promise((resolve) => setTimeout(resolve, 120));
      const mapVm = wrapper.vm as unknown as {
        activateObjectivePopup: (objectiveId: string, options?: { zoom: boolean }) => boolean;
      };
      expect(mapVm.activateObjectivePopup('objective-a')).toBe(true);
      expect(popups[1]?.options.autoPan).toBe(true);
      expect(popups[1]?.element.textContent).toContain('Task A');
      const jumpBadge = circleMarker.mock.results[1]!.value.badge;
      jumpBadge.hiddenAtUpdate.length = 0;
      // Opening a popup leaves the view alone unless the caller asks to zoom.
      expect(mockMapInstance.setView).not.toHaveBeenCalled();
      // The neighboring chip is 5 px away, so the 33 px spacing needs log2(33 / 5) more levels.
      mockMapInstance.latLngToContainerPoint.mockReturnValueOnce({ x: 45, y: 50 });
      expect(mapVm.activateObjectivePopup('objective-b', { zoom: true })).toBe(true);
      expect(mockMapInstance.setView).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        expect.closeTo(4.25 + Math.log2(33 / 5)),
        { animate: false }
      );
      expect(mockMapInstance.zoomSnapDuringCall).toBe(0);
      // Markers on one spot never separate, so the jump target replaces the number until it closes.
      const hiddenGlyphs = () => glyphs.map((glyph) => glyph.classList.contains('hidden!'));
      expect(hiddenGlyphs()).toEqual([true, false]);
      // Its floor badge is measured only once visible, so it sits beside the chip.
      expect(jumpBadge.hiddenAtUpdate).toEqual([false]);
      const jumpPopup = popups.findLast((entry) => entry.isOpen);
      jumpPopup?.element.querySelector<HTMLButtonElement>('button')?.click();
      expect(jumpPopup?.isOpen).toBe(false);
      expect(hiddenGlyphs()).toEqual([true, true]);
      expect(mockMapInstance.fitBounds).not.toHaveBeenCalled();
      // An objective with several places shows all of them and opens above the topmost one.
      mockMapInstance.setView.mockClear();
      const place = (x: number) => ({
        map: { id: 'customs' },
        outline: [
          { x, z: 0 },
          { x: x + 1, z: 0 },
          { x, z: 1 },
        ],
      });
      const places = { ...marks[0]!, id: 'objective-a', zones: [place(0), place(40), place(80)] };
      await wrapper.setProps({ marks: [{ ...places, spotChoices: 3 }] });
      await nextTick();
      const placeGlyphs = divIcon.mock.calls
        .map(([options]) => options.html)
        .filter((icon) => icon.dataset.kind)
        .slice(-3);
      expect(mapVm.activateObjectivePopup('objective-a', { zoom: true })).toBe(true);
      expect(mockMapInstance.setView).not.toHaveBeenCalled();
      expect(mockMapInstance.fitBounds).toHaveBeenCalledOnce();
      expect(mockMapInstance.fitBounds.mock.calls[0]?.[0]).toHaveLength(3);
      expect(placeGlyphs.every((glyph) => glyph.classList.contains('is-selected'))).toBe(true);
      const placesPopup = popups.findLast((entry) => entry.isOpen);
      // Hovering another place and closing that popup keeps the pinned one's highlights.
      const [otherPlace] = circleMarker.mock.results.slice(-3).map(({ value }) => value);
      otherPlace.handlers
        .get('mouseover')
        ?.forEach((handler: (event: object) => void) => handler({}));
      const hoverPopup = popups.findLast((entry) => entry.isOpen);
      expect(hoverPopup).not.toBe(placesPopup);
      hoverPopup?.element.querySelector<HTMLButtonElement>('button')?.click();
      expect(hoverPopup?.isOpen).toBe(false);
      expect(placeGlyphs.every((glyph) => glyph.classList.contains('is-selected'))).toBe(true);
      placesPopup?.element.querySelector<HTMLButtonElement>('button')?.click();
      expect(placeGlyphs.some((glyph) => glyph.classList.contains('is-selected'))).toBe(false);
      // The popup is no taller than the room above the places, so opening it moves nothing.
      const lastPadding = () => mockMapInstance.fitBounds.mock.lastCall![1];
      expect(lastPadding()).toMatchObject({
        paddingTopLeft: [176, 340],
        paddingBottomRight: [176, 60],
      });
      expect(placesPopup?.options.maxHeight).toBe(340 - 60);
      expect(mapVm.activateObjectivePopup('objective-a')).toBe(true);
      expect(popups.findLast((entry) => entry.isOpen)?.options.maxHeight).toBe(600 - 60);
      // On a small map an open panel covers the places, so showing them closes it.
      await openLayersPanel(wrapper);
      mapVm.activateObjectivePopup('objective-a', { zoom: true });
      await nextTick();
      expect(wrapper.find('[data-testid="map-layers-panel"]').exists()).toBe(false);
      expect(lastPadding()).toMatchObject({ paddingBottomRight: [176, 60] });
      const storyStatuses = ['available', 'locked', 'uncertain', 'completed'] as const;
      const rows = storyStatuses.map((status, index) => ({
        chapter: { id: 'tour', name: 'Tour' },
        objective: {
          id: status,
          description: status,
          complete: status === 'completed',
          possibleLocations: [
            { map: { id: 'customs' }, positions: [{ x: 10 + index, y: 0, z: 10 }] },
          ],
        },
        status,
      }));
      await wrapper.setProps({
        marks: storyMarks(rows as unknown as Parameters<typeof storyMarks>[0], 'customs', ''),
      });
      const storyChips = divIcon.mock.calls
        .map(([options]) => options.html)
        .filter((icon) => icon.dataset.story)
        .slice(-4);
      expect(storyChips.map((chip) => chip.dataset.story)).toEqual(storyStatuses);
      // The chip class owns ink so the selected state can switch it.
      expect(storyChips.map((chip) => chip.style.color)).toEqual(['', '', '', '']);
      expect(storyChips.every((chip) => chip.classList.contains('font-extrabold'))).toBe(true);
      expect(storyChips.map((chip) => chip.style.getPropertyValue('--chip-color'))).toEqual([
        '#111111',
        MAP_MARKER_COLORS.PINNED_OBJECTIVE,
        MAP_MARKER_COLORS.PINNED_OBJECTIVE,
        MAP_MARKER_COLORS.PMC_EXTRACT,
      ]);
      // The next story spawn on another floor must still be reachable after filtering.
      rows[0]!.objective.possibleLocations.push({
        map: { id: 'customs' },
        positions: [{ x: 12, y: -3, z: 10 }],
      });
      const story = storyMarks(
        rows.slice(0, 1) as unknown as Parameters<typeof storyMarks>[0],
        'customs',
        ''
      );
      await wrapper.setProps({
        map: { ...mapData, svg: maps.factory.svg as unknown as MapSvgConfig },
        marks: story,
      });
      for (const floor of ['Ground_Floor', 'Tunnels']) {
        await openLayersPanel(wrapper);
        mockMapInstance.panTo.mockClear();
        wrapper.getComponent({ name: 'MapLayersPanel' }).vm.$emit('locate-story', story[0]!.id);
        await nextTick();
        await nextTick();
        expect(setFloorSpy).toHaveBeenLastCalledWith(floor);
        expect(mockMapInstance.panTo).toHaveBeenCalledOnce();
      }
    } finally {
      vi.unstubAllGlobals();
      wrapper.unmount();
      popups.forEach((popup) => popup.element.remove());
    }
  });
  it('fills chips with quest colors, reports hovered quests and highlights one quest', async () => {
    type FakeHandler = () => void;
    const dots: Array<{ handlers: Map<string, FakeHandler[]> }> = [];
    const createLayer = () => {
      const handlers = new Map<string, FakeHandler[]>();
      const layer = {
        handlers,
        options: {},
        setStyle: vi.fn(),
        getLatLng: () => ({ lat: 0, lng: 0 }),
        getTooltip: () => undefined,
        getRadius: () => 13,
        on(name: string, handler: FakeHandler) {
          handlers.set(name, [...(handlers.get(name) ?? []), handler]);
          return layer;
        },
      };
      dots.push(layer);
      return layer;
    };
    const createPopup = () => {
      const element = document.createElement('div');
      const popup = {
        options: {},
        isOpen: false,
        update: vi.fn(),
        setContent: (content: HTMLElement) => element.replaceChildren(content),
        setLatLng: vi.fn(),
        getElement: () => element,
        addTo: () => {
          popup.isOpen = true;
        },
        remove: () => {
          popup.isOpen = false;
        },
        on: vi.fn(),
        once: vi.fn(),
      };
      return popup;
    };
    const divIcon = vi.fn((options: { html: HTMLElement }) => options);
    const mapPane = document.createElement('div');
    mapPane.innerHTML = '<svg width="100" height="100"></svg>';
    mockMapInstance.getPane.mockReturnValue(mapPane);
    mockMapInstance.getContainer.mockReturnValue(mapPane);
    mapState.leaflet = {
      circleMarker: createLayer,
      layerGroup: createLayerGroup,
      divIcon,
      marker: (_position: unknown, options: Record<string, unknown>) => ({ options }),
      popup: createPopup,
      DomEvent: { stop: vi.fn(), disableClickPropagation: vi.fn() },
    };
    mapState.objectiveLayer = createLayerGroup();
    mapState.extractLayer = createLayerGroup();
    mapState.spawnLayer = createLayerGroup();
    const point = (id: string, taskId: string, color: string) => ({
      id,
      taskId,
      color,
      type: 'visit',
      users: ['self'],
      zones: [],
      possibleLocations: [{ map: { id: 'customs' }, positions: [{ x: 10, z: 10 }] }],
    });
    const marks = [
      point('objective-a', 'task-a', '#f0e442'),
      point('objective-b', 'task-b', '#0072b2'),
      point('objective-c', 'task-a', '#f0e442'),
    ];
    let unmounted = false;
    // emitted() is not kept past unmount, so the unmount check listens through the prop.
    const onObjectiveHover = vi.fn();
    const wrapper = await mountMap({
      onObjectiveHover,
      map: {
        ...mapData,
        svg: {
          file: 'customs.svg',
          floors: ['ground'],
          defaultFloor: 'ground',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      },
      marks,
      showExtracts: false,
      showPmcSpawns: false,
    });
    try {
      await wrapper.setProps({ marks: [...marks] });
      await nextTick();
      const chips = divIcon.mock.calls
        .map(([options]) => options.html)
        .filter((icon) => icon.dataset.kind)
        .slice(-3);
      // The mark's quest color replaces the category color; the light yellow gets a dark glyph.
      expect(chips.map((chip) => chip.style.getPropertyValue('--chip-color'))).toEqual([
        '#f0e442',
        '#0072b2',
        '#f0e442',
      ]);
      expect(chips.map((chip) => chip.style.getPropertyValue('--chip-ink'))).toEqual([
        '#0a0a0b',
        '#ffffff',
        '#0a0a0b',
      ]);
      const dotB = dots[dots.length - 2]!;
      dotB.handlers.get('mouseover')?.forEach((handler) => handler());
      dotB.handlers.get('mouseout')?.forEach((handler) => handler());
      expect(wrapper.emitted('objective-hover')).toEqual([['task-b'], [null]]);
      await wrapper.setProps({ highlightedTaskId: 'task-a' });
      expect(chips.map((chip) => chip.classList.contains('is-task-highlighted'))).toEqual([
        true,
        false,
        true,
      ]);
      expect(chips.map((chip) => chip.classList.contains('is-task-dimmed'))).toEqual([
        false,
        true,
        false,
      ]);
      // Highlighting only toggles classes; it never redraws the markers.
      const drawn = divIcon.mock.calls.length;
      await wrapper.setProps({ highlightedTaskId: 'task-gone' });
      expect(chips.some((chip) => chip.classList.contains('is-task-dimmed'))).toBe(false);
      await wrapper.setProps({ highlightedTaskId: null });
      expect(chips.some((chip) => chip.classList.contains('is-task-highlighted'))).toBe(false);
      expect(divIcon.mock.calls.length).toBe(drawn);
      // A redraw removes the hovered dot without a mouseout, so the map releases its hover.
      dotB.handlers.get('mouseover')?.forEach((handler) => handler());
      await wrapper.setProps({ marks: [marks[0]!, marks[2]!] });
      await nextTick();
      expect(wrapper.emitted('objective-hover')?.slice(-2)).toEqual([['task-b'], [null]]);
      // Unmounting releases a hover too, but only one the markers reported.
      const lastDot = dots[dots.length - 1]!;
      lastDot.handlers.get('mouseover')?.forEach((handler) => handler());
      expect(onObjectiveHover.mock.calls.at(-1)).toEqual(['task-a']);
      wrapper.unmount();
      unmounted = true;
      expect(onObjectiveHover.mock.calls.at(-1)).toEqual([null]);
    } finally {
      if (!unmounted) wrapper.unmount();
    }
  });
  it('tells the coordinate readout about every keyboard action, even with the crosshair shown', async () => {
    const wrapper = await mountMap();
    const MapCursorCoordinates = (await import('@/features/maps/MapCursorCoordinates.vue')).default;
    const readout = () => wrapper.findComponent(MapCursorCoordinates);
    (wrapper.element as HTMLElement).focus();
    const press = async (key: string, code: string) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true }));
      await nextTick();
    };
    expect(readout().props('keyboardActivity')).toBe(0);
    await press('w', 'KeyW');
    expect(readout().props('crosshairShown')).toBe(true);
    expect(readout().props('keyboardActivity')).toBe(1);
    // The crosshair is already shown, so only the activity count can hand it the reading back.
    await press('w', 'KeyW');
    await press('r', 'KeyR');
    expect(readout().props('keyboardActivity')).toBe(3);
    wrapper.unmount();
  });
  it('leaves arrow and letter keys to the map controls while one of them has focus', async () => {
    const wrapper = await mountMap();
    const MapCursorCoordinates = (await import('@/features/maps/MapCursorCoordinates.vue')).default;
    const activity = () => wrapper.findComponent(MapCursorCoordinates).props('keyboardActivity');
    await openLayersPanel(wrapper);
    const row = wrapper.get<HTMLElement>('[data-layer="self"]').element;
    row.focus();
    for (const [key, code] of [
      ['ArrowRight', 'ArrowRight'],
      ['w', 'KeyW'],
      ['r', 'KeyR'],
    ]) {
      row.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true }));
      row.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true }));
    }
    await nextTick();
    expect(activity()).toBe(0);
    expect(refreshViewSpy).not.toHaveBeenCalled();
    // The same key on the map surface still pans.
    (wrapper.element as HTMLElement).focus();
    wrapper.element.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'w', code: 'KeyW', bubbles: true })
    );
    wrapper.element.dispatchEvent(
      new KeyboardEvent('keyup', { key: 'w', code: 'KeyW', bubbles: true })
    );
    await nextTick();
    expect(activity()).toBe(1);
    wrapper.unmount();
  });
  it('names the unavailable map, or a placeholder, at the map height', async () => {
    const named = await mountMap({ map: { ...mapData, unavailable: true } });
    expect(named.text()).toContain('The interactive map for Customs is not yet available.');
    expect(named.get('.bg-surface-900').classes()).toEqual(
      expect.arrayContaining(['h-100', 'sm:h-125', 'lg:h-150'])
    );
    named.unmount();
    const unnamed = await mountMap({
      map: { ...mapData, name: '', unavailable: true },
      fill: true,
    });
    expect(unnamed.text()).toContain('The interactive map for this location is not yet available.');
    expect(unnamed.get('.bg-surface-900').classes()).toEqual(
      expect.arrayContaining(['min-h-0', 'flex-1'])
    );
    unnamed.unmount();
  });
  it('credits the basemap artist only through a web link', async () => {
    const credit = (wrapper: Awaited<ReturnType<typeof mountMap>>) =>
      wrapper.findAll('a').find((link) => link.text() === 'By: Artist');
    mapState.artworkAttribution = { name: 'Artist', url: 'https://example.com/art' };
    const web = await mountMap();
    expect(credit(web)?.attributes('href')).toBe('https://example.com/art');
    web.unmount();
    mapState.artworkAttribution = { name: 'Artist', url: 'javascript:alert(1)' };
    const unsafe = await mountMap();
    expect(credit(unsafe)).toBeUndefined();
    unsafe.unmount();
  });
  it('shows the fullscreen toggle icon for its current state', async () => {
    const icon = (wrapper: Awaited<ReturnType<typeof mountMap>>, testId: string) =>
      wrapper.get(`[data-testid="${testId}"]`).findAll('span').at(-1)?.attributes('name');
    const fullscreen = await mountMap({ isFullscreen: true });
    expect(fullscreen.get('[data-testid="map-fullscreen-toggle"]').attributes('aria-label')).toBe(
      'Exit full screen'
    );
    expect(icon(fullscreen, 'map-fullscreen-toggle')).toBe('i-mdi-fullscreen-exit');
    fullscreen.unmount();
    const windowed = await mountMap();
    expect(icon(windowed, 'map-fullscreen-toggle')).toBe('i-mdi-fullscreen');
    windowed.unmount();
  });
  it('steers with physical keys, clicks under the crosshair with F and hides it on blur', async () => {
    const wrapper = await mountMap();
    const MapCursorCoordinates = (await import('@/features/maps/MapCursorCoordinates.vue')).default;
    const crosshairShown = () =>
      wrapper.findComponent(MapCursorCoordinates).props('crosshairShown');
    const container = document.createElement('div');
    const marker = document.createElement('span');
    const onMarkerClick = vi.fn();
    container.append(marker);
    document.body.append(container);
    marker.addEventListener('click', onMarkerClick);
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 100));
    vi.spyOn(document, 'elementFromPoint').mockReturnValue(marker);
    mockMapInstance.getContainer.mockImplementation(() => container);
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) =>
      frames.push(callback)
    );
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    const key = (type: 'keydown' | 'keyup', printed: string, code: string) =>
      window.dispatchEvent(
        new KeyboardEvent(type, { key: printed, code, bubbles: true, cancelable: true })
      );
    try {
      (wrapper.element as HTMLElement).focus();
      // Cyrillic layouts print other letters on the W, E and F keys.
      key('keydown', 'ц', 'KeyW');
      key('keydown', 'у', 'KeyE');
      frames.shift()?.(1000);
      expect(mockMapInstance.panBy).toHaveBeenCalledWith([0, -(225 * (16 / 1000))], {
        animate: false,
        noMoveStart: true,
      });
      expect(mockMapInstance.setZoomAround).toHaveBeenCalledWith(
        { lat: 0, lng: 0 },
        4.25 * (1 + 1.7 * (16 / 1000)),
        { animate: false }
      );
      key('keyup', 'ц', 'KeyW');
      key('keyup', 'у', 'KeyE');
      key('keydown', 'а', 'KeyF');
      expect(onMarkerClick).toHaveBeenCalledTimes(1);
      await nextTick();
      expect(crosshairShown()).toBe(true);
      window.dispatchEvent(new Event('blur'));
      await nextTick();
      expect(crosshairShown()).toBe(false);
    } finally {
      wrapper.unmount();
      container.remove();
    }
  });
});
