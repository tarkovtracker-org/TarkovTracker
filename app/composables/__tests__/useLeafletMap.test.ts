import { mount } from '@vue/test-utils';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, nextTick, ref, type Ref } from 'vue';
import mapsData from '@/data/maps.json';
import { DEFAULT_MAP_INPUT, type MapInputPreferences } from '@/features/maps/utils/mapInput';
import { logger } from '@/utils/logger';
import type { TarkovMap } from '@/types/tarkov';
import { createDeferred } from '#tests/test-helpers/createDeferred';
type UseLeafletMapFn = typeof import('@/composables/useLeafletMap').useLeafletMap;
const mockMapInstance = {
  on: vi.fn(),
  off: vi.fn(),
  remove: vi.fn(),
  fitBounds: vi.fn(),
  setView: vi.fn(),
  panTo: vi.fn(),
  invalidateSize: vi.fn(),
  createPane: vi.fn(() => ({ style: {} })),
  options: { zoomDelta: 1, zoomSnap: 1 },
  dragging: { enable: vi.fn(), disable: vi.fn() },
  getZoom: vi.fn(() => 2),
  getMinZoom: vi.fn(() => 0),
  getMaxZoom: vi.fn(() => 6),
  mouseEventToContainerPoint: vi.fn(() => ({ x: 10, y: 20 })),
  getContainer: vi.fn(),
  setZoomAround: vi.fn(),
  mouseEventToLatLng: vi.fn(),
  hasLayer: vi.fn(() => false),
  removeLayer: vi.fn(),
};
let lastSvgElement: SVGElement | null = null;
const createMockLayerGroup = () => {
  const layers: unknown[] = [];
  const layerGroup = {
    addLayer: vi.fn((layer) => {
      layers.push(layer);
      return layerGroup;
    }),
    addTo: vi.fn().mockReturnThis(),
    clearLayers: vi.fn(() => {
      layers.length = 0;
      return layerGroup;
    }),
    getLayers: vi.fn(() => layers),
  };
  return layerGroup;
};
const mockSvgOverlay = {
  addTo: vi.fn().mockReturnThis(),
  setOpacity: vi.fn().mockReturnThis(),
  getElement: vi.fn(() => lastSvgElement),
};
const createMockTileLayer = () => ({
  addTo: vi.fn().mockReturnThis(),
  on: vi.fn().mockReturnThis(),
  off: vi.fn().mockReturnThis(),
  setOpacity: vi.fn().mockReturnThis(),
  setZIndex: vi.fn().mockReturnThis(),
  getContainer: vi.fn(),
  isLoading: vi.fn(() => false),
  setUrl: vi.fn(),
});
const mockTileLayer = createMockTileLayer();
const emitTileEvent = (event: string, layer = mockTileLayer) => {
  const handler = layer.on.mock.calls.findLast(([name]) => name.split(' ').includes(event))?.[1];
  expect(handler).toBeTypeOf('function');
  handler();
};
vi.mock('leaflet', () => ({
  default: {
    map: vi.fn(() => mockMapInstance),
    layerGroup: vi.fn(() => createMockLayerGroup()),
    svgOverlay: vi.fn((svgElement: SVGElement) => {
      lastSvgElement = svgElement;
      return mockSvgOverlay;
    }),
    tileLayer: vi.fn(() => mockTileLayer),
    latLngBounds: vi.fn((sw, ne) => ({ sw, ne })),
    control: {
      zoom: vi.fn(() => ({ addTo: vi.fn() })),
    },
    Control: {
      Zoom: Object.assign(vi.fn(), {
        extend: vi.fn(() => {
          const Ctor = vi.fn();
          Ctor.prototype.addTo = vi.fn();
          return Ctor;
        }),
        prototype: {
          onAdd: vi.fn(() => document.createElement('div')),
        },
      }),
    },
    DomUtil: {
      create: vi.fn((_tag: string, _className: string, container?: HTMLElement) => {
        const el = document.createElement('a');
        if (container) container.appendChild(el);
        return el;
      }),
    },
    DomEvent: {
      disableClickPropagation: vi.fn(),
      on: vi.fn(),
      preventDefault: vi.fn(),
    },
    CRS: {
      Simple: {},
    },
  },
}));
vi.mock('@vueuse/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vueuse/core')>()),
  useDebounceFn: vi.fn((fn) => fn),
}));
vi.mock('@/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));
vi.mock('@/utils/mapCoordinates', () => ({
  getLeafletBounds: vi.fn(() => [
    [0, 0],
    [100, 100],
  ]),
  getLeafletMapOptions: vi.fn((L) => ({
    crs: L.CRS.Simple,
    minZoom: 0,
    maxZoom: 5,
    zoomSnap: 0.5,
    zoomDelta: 0.5,
  })),
  getMapSvgCdnUrl: vi.fn((name, floor) => `https://cdn.example.com/${name}/${floor}.svg`),
  getMapSvgFallbackUrl: vi.fn((file) => `https://fallback.example.com/${file}`),
  getSvgOverlayBounds: vi.fn(() => [
    [0, 0],
    [100, 100],
  ]),
  isValidMapSvgConfig: vi.fn((config) => !!config?.file),
  isValidMapTileConfig: vi.fn((config) => !!config?.tilePath),
  normalizeTileConfig: vi.fn((config) => config),
  resolveFloorTilePath: vi.fn(
    (config, floor) => (floor && config?.floorTilePaths?.[floor]) || config?.tilePath
  ),
}));
const waitFor = async (predicate: () => boolean, maxIterations = 10) => {
  for (let index = 0; index < maxIterations; index++) {
    if (predicate()) return;
    await vi.advanceTimersByTimeAsync(1000);
    await nextTick();
  }
  throw new Error(`Condition not met after ${maxIterations} iterations`);
};
let useLeafletMapForTest: UseLeafletMapFn;
let containerRefForTest: Ref<HTMLElement | null>;
const mountUseLeafletMap = async (
  mapValue: TarkovMap | null,
  initialFloor?: string,
  initialView?: { center: [number, number]; zoom: number } | null,
  prefersSatellite?: Ref<boolean>,
  inputPreferences?: Ref<MapInputPreferences>,
  fitPadding?: Parameters<UseLeafletMapFn>[0]['fitPadding']
): Promise<{
  result: ReturnType<UseLeafletMapFn>;
  wrapper: ReturnType<typeof mount>;
  mapRef: Ref<TarkovMap | null>;
}> => {
  let result: ReturnType<UseLeafletMapFn> | null = null;
  let mapRef: Ref<TarkovMap | null> | null = null;
  const wrapper = mount(
    defineComponent({
      setup() {
        mapRef = ref(mapValue) as Ref<TarkovMap | null>;
        result = useLeafletMapForTest({
          containerRef: containerRefForTest,
          map: mapRef,
          initialFloor,
          initialView,
          enableIdleDetection: false,
          prefersSatellite,
          inputPreferences,
          ...(fitPadding && { fitPadding }),
        });
        return () => null;
      },
    })
  );
  await nextTick();
  await vi.advanceTimersByTimeAsync(1000);
  await nextTick();
  if (!result || !mapRef) {
    throw new Error('useLeafletMap did not initialize - result is null after mounting');
  }
  await waitFor(() => result?.objectiveLayer.value !== null);
  return { result, wrapper, mapRef };
};
describe('useLeafletMap', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockMapInstance.setView.mockReset();
    mockMapInstance.options.zoomDelta = 1;
    mockMapInstance.options.zoomSnap = 1;
    vi.useFakeTimers();
    lastSvgElement = null;
    containerRefForTest = ref(document.createElement('div')) as Ref<HTMLElement | null>;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        text: async () => '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      }))
    );
    const module = await import('@/composables/useLeafletMap');
    useLeafletMapForTest = module.useLeafletMap;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  describe('initialization', () => {
    it('creates map instance with correct options on mount', async () => {
      const leafletModule = await import('leaflet');
      const mapSpy = vi.spyOn(leafletModule.default, 'map');
      const mapData = {
        id: 'customs',
        name: 'Customs',
        normalizedName: 'customs',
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
      } as TarkovMap;
      const { getLeafletMapOptions } = await import('@/utils/mapCoordinates');
      const { result, wrapper } = await mountUseLeafletMap(mapData);
      const svgConfig = mapData.svg;
      const expectedOptions = getLeafletMapOptions(
        leafletModule.default,
        typeof svgConfig === 'string' ? undefined : svgConfig
      );
      expect(mapSpy).toHaveBeenCalledWith(containerRefForTest.value, {
        ...expectedOptions,
        doubleClickZoom: false,
      });
      expect(result.isLoading.value).toBe(false);
      expect(result.selectedFloor.value).toBe('ground');
      wrapper.unmount();
    });
    it('applies input changes to the mounted Leaflet instance and leaves unused wheels alone', async () => {
      const prefs = ref<MapInputPreferences>({ ...DEFAULT_MAP_INPUT, doubleClickZoom: false });
      const mapSpy = vi.spyOn((await import('leaflet')).default, 'map');
      const map = {
        id: 'test',
        name: 'Test',
        normalizedName: 'test',
        svg: {
          file: 'test.svg',
          floors: ['ground', 'roof'],
          defaultFloor: 'ground',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(map, undefined, null, undefined, prefs);
      expect(mapSpy.mock.lastCall?.[1]?.doubleClickZoom).toBe(false);
      const doubleClick = () =>
        [1, 2].forEach((detail) =>
          containerRefForTest.value!.dispatchEvent(new MouseEvent('click', { detail }))
        );
      doubleClick();
      expect(mockMapInstance.setZoomAround).not.toHaveBeenCalled();
      const scroll = (options: WheelEventInit = {}) => {
        const event = new WheelEvent('wheel', { cancelable: true, deltaY: -100, ...options });
        // Happy DOM does not forward MouseEvent modifiers from WheelEventInit.
        Object.defineProperty(event, 'ctrlKey', { value: options.ctrlKey ?? false });
        containerRefForTest.value!.dispatchEvent(event);
        return event.defaultPrevented;
      };
      expect(scroll()).toBe(false);
      expect(scroll({ ctrlKey: true })).toBe(true);
      expect(result.selectedFloor.value).toBe('roof');
      prefs.value = {
        ...prefs.value,
        wheelZoom: 'scroll',
        wheelFloor: 'off',
        doubleClickZoom: true,
      };
      await nextTick();
      expect(scroll({ ctrlKey: true, deltaY: 100 })).toBe(false);
      expect(result.selectedFloor.value).toBe('roof');
      expect(scroll()).toBe(true);
      expect(mockMapInstance.setZoomAround).toHaveBeenCalledTimes(1);
      doubleClick();
      expect(mockMapInstance.setZoomAround).toHaveBeenCalledTimes(2);
      expect(mockMapInstance.setZoomAround).toHaveBeenLastCalledWith({ x: 10, y: 20 }, 3);
      prefs.value = { ...prefs.value, doubleClickZoom: false };
      await nextTick();
      doubleClick();
      expect(mockMapInstance.setZoomAround).toHaveBeenCalledTimes(2);
      wrapper.unmount();
      expect(scroll()).toBe(false);
    });
    it('uses initialFloor override when provided', async () => {
      const mapData = {
        id: 'interchange',
        name: 'Interchange',
        normalizedName: 'interchange',
        svg: {
          file: 'interchange.svg',
          floors: ['parking', 'ground', 'second'],
          defaultFloor: 'ground',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData, 'parking');
      expect(result.floors.value).toEqual(['parking', 'ground', 'second']);
      expect(result.selectedFloor.value).toBe('parking');
      wrapper.unmount();
    });
    it('keeps wheel zoom directional after the map goes idle', async () => {
      const map = {
        id: 'idle-map',
        name: 'Idle map',
        normalizedName: 'idle-map',
        svg: {
          file: 'idle-map.svg',
          floors: ['ground'],
          defaultFloor: 'ground',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as TarkovMap;
      let result!: ReturnType<UseLeafletMapFn>;
      const wrapper = mount(
        defineComponent({
          setup() {
            result = useLeafletMapForTest({
              containerRef: containerRefForTest,
              map: ref(map),
              idleTimeout: 2000,
            });
            return () => null;
          },
        })
      );
      try {
        await waitFor(() => !!result.objectiveLayer.value);
        mockMapInstance.options.zoomSnap = 0.25;
        mockMapInstance.options.zoomDelta = 0.35;
        await vi.advanceTimersByTimeAsync(2000);
        expect(result.isIdle.value).toBe(true);
        mockMapInstance.getZoom.mockReturnValue(3.125);
        for (const deltaY of [-100, 100]) {
          const wheel = new WheelEvent('wheel', { deltaY, cancelable: true });
          // Happy DOM does not forward keyboard modifiers from WheelEventInit.
          Object.defineProperty(wheel, 'shiftKey', { value: true });
          containerRefForTest.value!.dispatchEvent(wheel);
          expect(wheel.defaultPrevented).toBe(true);
        }
        expect(mockMapInstance.setZoomAround.mock.calls.map(([, zoom]) => zoom)).toEqual([
          3.5, 2.75,
        ]);
      } finally {
        mockMapInstance.getZoom.mockReturnValue(2);
        wrapper.unmount();
      }
    });
    it('restores an initialView instead of fitting bounds when provided', async () => {
      const mapData = {
        id: 'customs',
        name: 'Customs',
        normalizedName: 'customs',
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
      } as TarkovMap;
      const initialView: { center: [number, number]; zoom: number } = {
        center: [55.5, 37.6],
        zoom: 6,
      };
      const { wrapper } = await mountUseLeafletMap(mapData, undefined, initialView);
      expect(mockMapInstance.fitBounds).not.toHaveBeenCalled();
      expect(mockMapInstance.setView).toHaveBeenCalledWith(initialView.center, initialView.zoom, {
        animate: false,
      });
      wrapper.unmount();
    });
    it('disables zoom snapping while restoring a fractional initialView zoom', async () => {
      const mapData = {
        id: 'customs',
        name: 'Customs',
        normalizedName: 'customs',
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
      } as TarkovMap;
      mockMapInstance.options.zoomSnap = 1;
      let zoomSnapDuringSetView: number | undefined;
      mockMapInstance.setView.mockImplementation(() => {
        zoomSnapDuringSetView = mockMapInstance.options.zoomSnap;
        return mockMapInstance;
      });
      const initialView: { center: [number, number]; zoom: number } = {
        center: [55.5, 37.6],
        zoom: 6.4,
      };
      const { wrapper } = await mountUseLeafletMap(mapData, undefined, initialView);
      expect(zoomSnapDuringSetView).toBe(0);
      expect(mockMapInstance.options.zoomSnap).toBe(1);
      wrapper.unmount();
    });
    it('falls back to fitting bounds when initialView is missing', async () => {
      const mapData = {
        id: 'customs',
        name: 'Customs',
        normalizedName: 'customs',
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
      } as TarkovMap;
      const { wrapper } = await mountUseLeafletMap(mapData);
      expect(mockMapInstance.setView).not.toHaveBeenCalled();
      expect(mockMapInstance.fitBounds).toHaveBeenCalled();
      wrapper.unmount();
    });
    it('falls back to fitting bounds when initialView has a non-finite center coordinate', async () => {
      const mapData = {
        id: 'customs',
        name: 'Customs',
        normalizedName: 'customs',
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
      } as TarkovMap;
      const initialView: { center: [number, number]; zoom: number } = {
        center: [Number.NaN, 37.6],
        zoom: 6,
      };
      const { wrapper } = await mountUseLeafletMap(mapData, undefined, initialView);
      expect(mockMapInstance.setView).not.toHaveBeenCalled();
      expect(mockMapInstance.fitBounds).toHaveBeenCalled();
      wrapper.unmount();
    });
    it('ignores stale async init when map becomes unavailable before layer setup', async () => {
      const deferredFetch = createDeferred<{ ok: boolean; text: () => Promise<string> }>();
      const fetchSpy = vi.fn(() => deferredFetch.promise);
      vi.stubGlobal('fetch', fetchSpy);
      const mapData = {
        id: 'customs',
        name: 'Customs',
        normalizedName: 'customs',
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
      } as TarkovMap;
      const mountedState: {
        mapRef: Ref<TarkovMap | null> | null;
        result: ReturnType<UseLeafletMapFn> | null;
      } = {
        mapRef: null,
        result: null,
      };
      const wrapper = mount(
        defineComponent({
          setup() {
            mountedState.mapRef = ref(mapData) as Ref<TarkovMap | null>;
            mountedState.result = useLeafletMapForTest({
              containerRef: containerRefForTest,
              map: mountedState.mapRef,
              enableIdleDetection: false,
            });
            return () => null;
          },
        })
      );
      await waitFor(() => fetchSpy.mock.calls.length > 0);
      const mapRef = mountedState.mapRef;
      const result = mountedState.result;
      if (!mapRef || !result) {
        throw new Error('useLeafletMap did not initialize for stale init test');
      }
      mapRef.value = {
        ...mapData,
        unavailable: true,
      } as TarkovMap;
      await nextTick();
      deferredFetch.resolve({
        ok: true,
        text: async () => '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      });
      await vi.advanceTimersByTimeAsync(1000);
      await nextTick();
      expect(logger.error).not.toHaveBeenCalledWith(
        'Failed to initialize Leaflet map:',
        expect.anything()
      );
      expect(result.mapInstance.value).toBe(null);
      expect(result.leaflet.value).toBe(null);
      wrapper.unmount();
    });
    it('ignores stale async reload when render key changes again before fetch resolves', async () => {
      const mapWithSvg = (file: string): TarkovMap =>
        ({
          id: 'customs',
          name: 'Customs',
          normalizedName: 'customs',
          svg: {
            file,
            floors: ['ground'],
            defaultFloor: 'ground',
            coordinateRotation: 0,
            bounds: [
              [0, 0],
              [100, 100],
            ],
          },
        }) as TarkovMap;
      const deferredReload = createDeferred<{ ok: boolean; text: () => Promise<string> }>();
      let fetchCount = 0;
      const fetchSpy = vi.fn((_url: string, init?: RequestInit) => {
        fetchCount += 1;
        if (fetchCount === 1) {
          return Promise.resolve({
            ok: true,
            text: async () =>
              '<svg xmlns="http://www.w3.org/2000/svg"><g id="Ground_Level"></g></svg>',
          });
        }
        if (fetchCount === 2) {
          const signal = init?.signal;
          signal?.addEventListener('abort', () => {
            deferredReload.reject(new DOMException('Aborted', 'AbortError'));
          });
          return deferredReload.promise;
        }
        return Promise.resolve({
          ok: true,
          text: async () =>
            '<svg xmlns="http://www.w3.org/2000/svg"><g id="Ground_Level"></g></svg>',
        });
      });
      vi.stubGlobal('fetch', fetchSpy);
      const leafletModule = await import('leaflet');
      const svgOverlaySpy = vi.spyOn(leafletModule.default, 'svgOverlay');
      const { wrapper, mapRef } = await mountUseLeafletMap(mapWithSvg('customs-a.svg'));
      expect(svgOverlaySpy).toHaveBeenCalledTimes(1);
      mapRef.value = mapWithSvg('customs-b.svg');
      await nextTick();
      await waitFor(() => fetchSpy.mock.calls.length >= 2);
      mapRef.value = mapWithSvg('customs-c.svg');
      await nextTick();
      await waitFor(() => fetchSpy.mock.calls.length >= 3);
      await vi.advanceTimersByTimeAsync(1000);
      await nextTick();
      expect(svgOverlaySpy).toHaveBeenCalledTimes(2);
      wrapper.unmount();
    });
  });
  describe('floor management', () => {
    it('moves underground-style floors to the bottom of floor navigation', async () => {
      const mapData = {
        id: 'customs',
        name: 'Customs',
        normalizedName: 'customs',
        svg: {
          file: 'customs.svg',
          floors: [
            'Ground_Level',
            '2nd Floor',
            'Underground',
            'Garage',
            'Tunnels',
            'Bunkers',
            '3rd Floor',
          ],
          defaultFloor: 'Ground_Level',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData);
      expect(result.floors.value).toEqual([
        'Underground',
        'Garage',
        'Tunnels',
        'Bunkers',
        'Ground_Level',
        '2nd Floor',
        '3rd Floor',
      ]);
      wrapper.unmount();
    });
    it('setFloor updates selectedFloor ref', async () => {
      const mapData = {
        id: 'reserve',
        name: 'Reserve',
        normalizedName: 'reserve',
        svg: {
          file: 'reserve.svg',
          floors: ['bunker', 'ground', 'roof'],
          defaultFloor: 'ground',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData);
      result.setFloor('bunker');
      expect(result.selectedFloor.value).toBe('bunker');
      wrapper.unmount();
    });
    it('maps numbered floor buttons to distinct SVG floor groups', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          text: async () =>
            '<svg xmlns="http://www.w3.org/2000/svg"><g id="Ground_Level"></g><g id="First_Floor"></g><g id="Second_Floor"></g><g id="Third_Floor"></g></svg>',
        }))
      );
      const mapData = {
        id: 'customs',
        name: 'Customs',
        normalizedName: 'customs',
        svg: {
          file: 'customs.svg',
          floors: ['Ground_Level', '2nd Floor', '3rd Floor', '4th Floor'],
          defaultFloor: 'Ground_Level',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData);
      const svgElement = mockSvgOverlay.getElement();
      if (!(svgElement instanceof SVGElement)) {
        throw new Error('Expected SVG element to be available after map load');
      }
      const firstFloorLayer = svgElement.querySelector('[id="First_Floor"]');
      const secondFloorLayer = svgElement.querySelector('[id="Second_Floor"]');
      const thirdFloorLayer = svgElement.querySelector('[id="Third_Floor"]');
      if (
        !(firstFloorLayer instanceof SVGElement) ||
        !(secondFloorLayer instanceof SVGElement) ||
        !(thirdFloorLayer instanceof SVGElement)
      ) {
        throw new Error('Expected ordinal floor groups were not found in SVG');
      }
      result.setFloor('2nd Floor');
      expect(firstFloorLayer.style.display).toBe('block');
      expect(secondFloorLayer.style.display).toBe('none');
      expect(thirdFloorLayer.style.display).toBe('none');
      result.setFloor('3rd Floor');
      expect(firstFloorLayer.style.display).toBe('block');
      expect(secondFloorLayer.style.display).toBe('block');
      expect(thirdFloorLayer.style.display).toBe('none');
      result.setFloor('4th Floor');
      expect(firstFloorLayer.style.display).toBe('block');
      expect(secondFloorLayer.style.display).toBe('block');
      expect(thirdFloorLayer.style.display).toBe('block');
      wrapper.unmount();
    });
    it('hides previously visible higher floors when switching to garage overlay', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          text: async () =>
            '<svg xmlns="http://www.w3.org/2000/svg"><g id="Ground_Level"></g><g id="Underground_Level"></g><g id="First_Floor"></g><g id="Second_Floor"></g><g id="Third_Floor"></g></svg>',
        }))
      );
      const mapData = {
        id: 'groundzero',
        name: 'Ground Zero',
        normalizedName: 'groundzero',
        svg: {
          file: 'groundzero.svg',
          floors: ['Ground_Level', '2nd Floor', '3rd Floor', 'Garage'],
          defaultFloor: 'Ground_Level',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData);
      const svgElement = mockSvgOverlay.getElement();
      if (!(svgElement instanceof SVGElement)) {
        throw new Error('Expected SVG element to be available after map load');
      }
      const groundLayer = svgElement.querySelector('[id="Ground_Level"]');
      const undergroundLayer = svgElement.querySelector('[id="Underground_Level"]');
      const thirdFloorLayer = svgElement.querySelector('[id="Third_Floor"]');
      if (
        !(groundLayer instanceof SVGElement) ||
        !(undergroundLayer instanceof SVGElement) ||
        !(thirdFloorLayer instanceof SVGElement)
      ) {
        throw new Error('Expected floor groups were not found in SVG');
      }
      result.setFloor('3rd Floor');
      expect(thirdFloorLayer.style.display).toBe('block');
      result.setFloor('Garage');
      expect(undergroundLayer.style.display).toBe('block');
      expect(groundLayer.style.display).toBe('block');
      expect(thirdFloorLayer.style.display).toBe('none');
      wrapper.unmount();
    });
    it('renders underground floor above ground overlay and hides upper floors', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          text: async () =>
            '<svg xmlns="http://www.w3.org/2000/svg"><g id="Ground_Level"></g><g id="Upper_Floor"></g><g id="Underground"></g></svg>',
        }))
      );
      const mapData = {
        id: 'customs',
        name: 'Customs',
        normalizedName: 'customs',
        svg: {
          file: 'customs.svg',
          floors: ['Ground_Level', 'Upper_Floor', 'Underground'],
          defaultFloor: 'Ground_Level',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData);
      result.setFloor('Underground');
      const svgElement = mockSvgOverlay.getElement();
      if (!(svgElement instanceof SVGElement)) {
        throw new Error('Expected SVG element to be available after map load');
      }
      const undergroundLayer = svgElement.querySelector('[id="Underground"]');
      const groundLayer = svgElement.querySelector('[id="Ground_Level"]');
      const secondFloorLayer = svgElement.querySelector('[id="Upper_Floor"]');
      if (
        !(undergroundLayer instanceof SVGElement) ||
        !(groundLayer instanceof SVGElement) ||
        !(secondFloorLayer instanceof SVGElement)
      ) {
        throw new Error('Expected floor groups were not found in SVG');
      }
      expect(undergroundLayer.style.display).toBe('block');
      expect(undergroundLayer.style.opacity).toBe('1');
      expect(groundLayer.style.display).toBe('block');
      expect(groundLayer.style.opacity).toBe('0.3');
      expect(secondFloorLayer.style.display).toBe('none');
      expect(svgElement.lastElementChild?.id).toBe('Underground');
      wrapper.unmount();
    });
    it('hasMultipleFloors returns true when floors > 1', async () => {
      const mapData = {
        id: 'labs',
        name: 'The Lab',
        normalizedName: 'labs',
        svg: {
          file: 'labs.svg',
          floors: ['basement', 'ground', 'second'],
          defaultFloor: 'ground',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData);
      expect(result.hasMultipleFloors.value).toBe(true);
      wrapper.unmount();
    });
    it('availableFloors computed is reactive to map changes', async () => {
      const mapData = {
        id: 'factory',
        name: 'Factory',
        normalizedName: 'factory',
        svg: {
          file: 'factory.svg',
          floors: ['basement', 'ground'],
          defaultFloor: 'ground',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as TarkovMap;
      const { result, wrapper, mapRef } = await mountUseLeafletMap(mapData);
      expect(result.floors.value).toEqual(['basement', 'ground']);
      const currentSvg = mapRef.value?.svg;
      const nextSvg =
        typeof currentSvg === 'string' || !currentSvg
          ? currentSvg
          : {
              ...currentSvg,
              floors: ['ground', 'upper'],
            };
      mapRef.value = {
        ...(mapRef.value as TarkovMap),
        svg: nextSvg,
      } as TarkovMap;
      await nextTick();
      expect(result.floors.value).toEqual(['ground', 'upper']);
      wrapper.unmount();
    });
    it('finishes fitting the replacement map before clearing its loading state', async () => {
      const svg = {
        file: 'factory.svg',
        floors: ['ground'],
        defaultFloor: 'ground',
        coordinateRotation: 0,
        bounds: [
          [0, 0],
          [100, 100],
        ],
      };
      const map = { id: 'factory', name: 'Factory', normalizedName: 'factory', svg } as TarkovMap;
      const { result, wrapper, mapRef } = await mountUseLeafletMap(map);
      try {
        mockMapInstance.fitBounds.mockClear();
        let loadingAtFit = false;
        mockMapInstance.fitBounds.mockImplementationOnce(() => {
          loadingAtFit = result.isLoading.value;
        });
        mapRef.value = {
          ...map,
          id: 'customs',
          name: 'Customs',
          normalizedName: 'customs',
          svg: { ...svg, file: 'customs.svg' },
        } as TarkovMap;
        await waitFor(() => mockMapInstance.fitBounds.mock.calls.length > 0);
        expect(mockMapInstance.fitBounds).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
          animate: false,
        });
        expect(loadingAtFit).toBe(true);
        expect(result.isLoading.value).toBe(false);
      } finally {
        wrapper.unmount();
      }
    });
    it('switches Woods artwork in place without rebuilding the map or marker layers', async () => {
      const { default: leaflet } = await import('leaflet');
      const woods = {
        id: 'woods',
        name: 'Woods',
        normalizedName: 'woods',
        ...mapsData.woods,
      } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(woods);
      const objectives = result.objectiveLayer.value;
      const extracts = result.extractLayer.value;
      const instance = result.mapInstance.value;
      const initialFitCount = mockMapInstance.fitBounds.mock.calls.length;
      expect(objectives).toBeTruthy();
      expect(extracts).toBeTruthy();
      expect(result.satelliteAvailable.value).toBe(true);
      expect(result.satelliteActive.value).toBe(false);
      expect(result.artworkAttribution.value).toEqual(mapsData.woods.svg.attribution);
      expect(leaflet.tileLayer).not.toHaveBeenCalled();
      const failedAttempt = result.setSatellitePreferred(!result.satelliteActive.value);
      expect(result.satelliteToggleDisabled.value).toBe(true);
      await result.setSatellitePreferred(!result.satelliteActive.value);
      expect(leaflet.tileLayer).toHaveBeenCalledTimes(1);
      expect(leaflet.tileLayer).toHaveBeenCalledWith(
        mapsData.woods.svg.satellite.tilePath,
        expect.objectContaining({ pane: 'mapBackground' })
      );
      expect(result.svgLayer.value).toBeTruthy();
      expect(result.satelliteActive.value).toBe(false);
      emitTileEvent('load');
      expect(mockMapInstance.removeLayer).not.toHaveBeenCalledWith(mockTileLayer);
      await failedAttempt;
      expect(mockMapInstance.removeLayer).toHaveBeenCalledWith(mockTileLayer);
      expect(result.satelliteLoadFailed.value).toBe(true);
      expect(mockSvgOverlay.setOpacity).not.toHaveBeenCalledWith(0);
      expect(result.svgLayer.value).toBeTruthy();
      expect(result.artworkAttribution.value).toEqual(mapsData.woods.svg.attribution);
      const retry = result.setSatellitePreferred(!result.satelliteActive.value);
      emitTileEvent('tileload');
      await retry;
      expect(result.satelliteActive.value).toBe(true);
      expect(mockSvgOverlay.setOpacity).toHaveBeenLastCalledWith(0);
      expect(result.satelliteLoadFailed.value).toBe(false);
      expect(result.artworkAttribution.value).toEqual(mapsData.woods.svg.satellite.attribution);
      await result.setSatellitePreferred(!result.satelliteActive.value);
      expect(result.satelliteActive.value).toBe(false);
      expect(mockSvgOverlay.setOpacity).toHaveBeenLastCalledWith(1);
      expect(result.satelliteToggleDisabled.value).toBe(false);
      expect(result.artworkAttribution.value).toEqual(mapsData.woods.svg.attribution);
      expect(result.mapInstance.value).toBe(instance);
      expect(result.objectiveLayer.value).toBe(objectives);
      expect(result.extractLayer.value).toBe(extracts);
      expect(mockMapInstance.fitBounds).toHaveBeenCalledTimes(initialFitCount);
      expect(leaflet.map).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    });
    it('opens every satellite map in the remembered style and keeps the choice across maps', async () => {
      const { default: leaflet } = await import('leaflet');
      const prefersSatellite = ref(true);
      const woods = { id: 'woods', name: 'Woods', normalizedName: 'woods', ...mapsData.woods };
      const { result, wrapper, mapRef } = await mountUseLeafletMap(
        woods as TarkovMap,
        undefined,
        null,
        prefersSatellite
      );
      // The remembered choice loads imagery without a click.
      expect(leaflet.tileLayer).toHaveBeenCalledWith(
        mapsData.woods.svg.satellite.tilePath,
        expect.anything()
      );
      emitTileEvent('tileload');
      await waitFor(() => result.satelliteActive.value);
      // Choosing the drawing is stored in the shared ref.
      await result.setSatellitePreferred(false);
      expect(prefersSatellite.value).toBe(false);
      expect(result.satelliteActive.value).toBe(false);
      // Another map on the page choosing satellite applies here too.
      vi.mocked(leaflet.tileLayer).mockClear();
      prefersSatellite.value = true;
      await nextTick();
      expect(leaflet.tileLayer).toHaveBeenCalledTimes(1);
      emitTileEvent('tileload');
      await waitFor(() => result.satelliteActive.value);
      // Switching maps keeps the choice and restores imagery once the new map loads.
      vi.mocked(leaflet.tileLayer).mockClear();
      const { svg } = mapsData.customs;
      mapRef.value = {
        id: 'customs',
        name: 'Customs',
        normalizedName: 'customs',
        svg,
      } as unknown as TarkovMap;
      await waitFor(() => vi.mocked(leaflet.tileLayer).mock.calls.length > 0);
      expect(prefersSatellite.value).toBe(true);
      expect(leaflet.tileLayer).toHaveBeenCalledWith(svg.satellite.tilePath, expect.anything());
      wrapper.unmount();
    });
    it('applies a later shared choice after one changed while this map was loading', async () => {
      const { default: leaflet } = await import('leaflet');
      const prefersSatellite = ref(true);
      const { svg } = mapsData.customs;
      const customs = { id: 'customs', name: 'Customs', normalizedName: 'customs', svg };
      const { result, wrapper, mapRef } = await mountUseLeafletMap(
        customs as unknown as TarkovMap,
        undefined,
        null,
        prefersSatellite
      );
      emitTileEvent('tileload');
      await waitFor(() => result.satelliteActive.value);
      // New artwork in the same projection reloads the drawing without rebuilding the map.
      mapRef.value = {
        ...customs,
        svg: { ...svg, file: 'customs-updated.svg' },
      } as unknown as TarkovMap;
      await nextTick();
      expect(result.isLoading.value).toBe(true);
      // The full-screen map switches to the drawing while this one is still loading.
      prefersSatellite.value = false;
      await nextTick();
      await waitFor(() => !result.isLoading.value);
      expect(result.satelliteActive.value).toBe(false);
      vi.mocked(leaflet.tileLayer).mockClear();
      // Choosing satellite there again must still reach this map.
      prefersSatellite.value = true;
      await nextTick();
      expect(leaflet.tileLayer).toHaveBeenCalledWith(svg.satellite.tilePath, expect.anything());
      wrapper.unmount();
    });
    it('keeps the satellite basemap when the upper floor has no tiles in view', async () => {
      const { default: leaflet } = await import('leaflet');
      const { svg } = mapsData.customs;
      const map = {
        id: 'customs',
        name: 'Customs',
        normalizedName: 'customs',
        svg,
      } as unknown as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(map, '2nd Floor');
      const drawing = result.svgLayer.value;
      const floorTiles = createMockTileLayer();
      vi.mocked(leaflet.tileLayer)
        .mockReturnValueOnce(mockTileLayer as unknown as ReturnType<typeof leaflet.tileLayer>)
        .mockReturnValueOnce(floorTiles as unknown as ReturnType<typeof leaflet.tileLayer>);
      const activating = result.setSatellitePreferred(!result.satelliteActive.value);
      expect(leaflet.tileLayer).toHaveBeenNthCalledWith(
        1,
        svg.satellite.tilePath,
        expect.anything()
      );
      expect(leaflet.tileLayer).toHaveBeenNthCalledWith(
        2,
        svg.satellite.floorTilePaths['2nd Floor'],
        expect.anything()
      );
      emitTileEvent('tileload');
      expect(result.satelliteActive.value).toBe(false);
      await waitFor(() => result.satelliteActive.value);
      await activating;
      expect(result.satelliteActive.value).toBe(true);
      expect(result.satelliteLoadFailed.value).toBe(false);
      expect(floorTiles.setZIndex).toHaveBeenCalledWith(3);
      expect(floorTiles.setOpacity).toHaveBeenLastCalledWith(1);
      expect(mockSvgOverlay.setOpacity).toHaveBeenLastCalledWith(0);
      expect(result.svgLayer.value).toBe(drawing);
      await result.setSatellitePreferred(!result.satelliteActive.value);
      expect(result.svgLayer.value).toBe(drawing);
      wrapper.unmount();
    });
    it('cancels a pending basemap on a drawing-only floor and resumes on return', async () => {
      const { default: leaflet } = await import('leaflet');
      const { svg } = mapsData.interchange;
      const map = {
        id: 'interchange',
        name: 'Interchange',
        normalizedName: 'interchange',
        svg,
      } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(map);
      const activating = result.setSatellitePreferred(!result.satelliteActive.value);
      result.setFloor('2nd Floor');
      await nextTick();
      await activating;
      expect(result.satelliteAvailable.value).toBe(false);
      expect(result.satelliteActive.value).toBe(false);
      expect(mockMapInstance.removeLayer).toHaveBeenCalledWith(mockTileLayer);
      expect(result.svgLayer.value).toBeTruthy();
      expect(result.artworkAttribution.value).toEqual(svg.attribution);
      result.setFloor(svg.defaultFloor);
      await nextTick();
      expect(leaflet.tileLayer).toHaveBeenCalledTimes(2);
      emitTileEvent('tileload');
      await waitFor(() => result.satelliteActive.value);
      expect(result.artworkAttribution.value).toEqual(svg.satellite.attribution);
      expect(mockSvgOverlay.setOpacity).toHaveBeenLastCalledWith(0);
      result.setFloor('2nd Floor');
      await nextTick();
      expect(result.satelliteActive.value).toBe(false);
      expect(mockSvgOverlay.setOpacity).toHaveBeenLastCalledWith(1);
      wrapper.unmount();
    });
    it('falls back without visible satellite tiles at activation and after panning', async () => {
      const map = { id: 'woods', name: 'Woods', ...mapsData.woods } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(map);
      const viewport = document.createElement('div');
      viewport.getBoundingClientRect = () => new DOMRect(0, 0, 500, 400);
      mockMapInstance.getContainer.mockReturnValue(viewport);
      const tiles = document.createElement('div');
      mockTileLayer.getContainer.mockReturnValue(tiles);
      function addLoadedTile(x: number) {
        const tile = document.createElement('img');
        tile.className = 'leaflet-tile-loaded';
        Object.defineProperty(tile, 'naturalWidth', { value: 256 });
        tile.getBoundingClientRect = () => new DOMRect(x, 0, 256, 256);
        tiles.append(tile);
        return tile;
      }
      addLoadedTile(510);
      mockMapInstance.removeLayer.mockImplementationOnce(() => emitTileEvent('remove'));
      const initialAttempt = result.setSatellitePreferred(!result.satelliteActive.value);
      emitTileEvent('tileload');
      emitTileEvent('load');
      await initialAttempt;
      vi.advanceTimersToNextFrame();
      await nextTick();
      expect(result.satelliteActive.value).toBe(false);
      expect(mockSvgOverlay.setOpacity).toHaveBeenLastCalledWith(1);
      const visibleTile = addLoadedTile(100);
      const activating = result.setSatellitePreferred(!result.satelliteActive.value);
      emitTileEvent('tileload');
      await activating;
      expect(mockSvgOverlay.setOpacity).toHaveBeenLastCalledWith(0);
      emitTileEvent('load');
      vi.advanceTimersToNextFrame();
      await nextTick();
      expect(result.satelliteActive.value).toBe(true);
      visibleTile.remove();
      mockMapInstance.removeLayer.mockImplementationOnce(() => emitTileEvent('remove'));
      const onMoveEnd = mockMapInstance.on.mock.calls.findLast(
        ([event]) => event === 'moveend'
      )?.[1];
      onMoveEnd?.();
      vi.advanceTimersToNextFrame();
      await nextTick();
      expect(result.satelliteActive.value).toBe(false);
      expect(result.satelliteLoadFailed.value).toBe(true);
      expect(mockSvgOverlay.setOpacity).toHaveBeenLastCalledWith(1);
      expect(mockMapInstance.off).toHaveBeenCalledWith('moveend', onMoveEnd);
      wrapper.unmount();
    });
    it('initializes tile maps with the configured default floor and tileSize', async () => {
      const leafletModule = await import('leaflet');
      const tileLayerSpy = vi.spyOn(leafletModule.default, 'tileLayer');
      const mapData = {
        id: 'lab',
        name: 'The Lab',
        normalizedName: 'lab',
        tile: {
          tilePath: 'https://tiles.example.com/lab/1st/{z}/{x}/{y}.png',
          floorTilePaths: {
            Technical: 'https://tiles.example.com/lab/technical/{z}/{x}/{y}.png',
            First_Level: 'https://tiles.example.com/lab/1st/{z}/{x}/{y}.png',
            Second_Level: 'https://tiles.example.com/lab/2nd/{z}/{x}/{y}.png',
          },
          floors: ['Technical', 'First_Level', 'Second_Level'],
          defaultFloor: 'First_Level',
          coordinateRotation: 0,
          tileSize: 175,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as unknown as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData);
      expect(result.selectedFloor.value).toBe('First_Level');
      expect(result.floors.value).toEqual(['Technical', 'First_Level', 'Second_Level']);
      expect(result.hasMultipleFloors.value).toBe(true);
      expect(tileLayerSpy).toHaveBeenCalledWith(
        'https://tiles.example.com/lab/1st/{z}/{x}/{y}.png',
        expect.objectContaining({ tileSize: 175 })
      );
      wrapper.unmount();
    });
    it('respects an explicit initial floor for tile maps', async () => {
      const leafletModule = await import('leaflet');
      const tileLayerSpy = vi.spyOn(leafletModule.default, 'tileLayer');
      const mapData = {
        id: 'lab',
        name: 'The Lab',
        normalizedName: 'lab',
        tile: {
          tilePath: 'https://tiles.example.com/lab/1st/{z}/{x}/{y}.png',
          floorTilePaths: {
            First_Level: 'https://tiles.example.com/lab/1st/{z}/{x}/{y}.png',
            Second_Level: 'https://tiles.example.com/lab/2nd/{z}/{x}/{y}.png',
          },
          floors: ['First_Level', 'Second_Level'],
          defaultFloor: 'First_Level',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as unknown as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData, 'Second_Level');
      expect(result.selectedFloor.value).toBe('Second_Level');
      expect(tileLayerSpy).toHaveBeenCalledWith(
        'https://tiles.example.com/lab/2nd/{z}/{x}/{y}.png',
        expect.any(Object)
      );
      wrapper.unmount();
    });
    it('preserves valid tiles after a tile error and can switch floors', async () => {
      const leafletModule = await import('leaflet');
      const tileLayerSpy = vi.spyOn(leafletModule.default, 'tileLayer');
      const mapData = {
        id: 'lab',
        name: 'The Lab',
        normalizedName: 'lab',
        tile: {
          tilePath: 'https://tiles.example.com/lab/1st/{z}/{x}/{y}.png',
          floorTilePaths: {
            First_Level: 'https://tiles.example.com/lab/1st/{z}/{x}/{y}.png',
            Second_Level: 'https://tiles.example.com/lab/2nd/{z}/{x}/{y}.png',
          },
          floors: ['First_Level', 'Second_Level'],
          defaultFloor: 'First_Level',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as unknown as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData);
      const tileError = mockTileLayer.on.mock.calls.findLast(
        ([event]) => event === 'tileerror'
      )?.[1];
      expect(tileError).toBeTypeOf('function');
      mockMapInstance.hasLayer.mockReturnValueOnce(true);
      mockMapInstance.removeLayer.mockClear();
      tileError?.({ type: 'tileerror' });
      expect(mockMapInstance.removeLayer).not.toHaveBeenCalledWith(mockTileLayer);
      tileLayerSpy.mockClear();
      mockTileLayer.off.mockClear();
      result.setFloor('Second_Level');
      await nextTick();
      await vi.advanceTimersByTimeAsync(1000);
      await nextTick();
      expect(result.selectedFloor.value).toBe('Second_Level');
      expect(tileLayerSpy).toHaveBeenCalledWith(
        'https://tiles.example.com/lab/2nd/{z}/{x}/{y}.png',
        expect.any(Object)
      );
      expect(mockMapInstance.removeLayer).toHaveBeenCalledBefore(mockTileLayer.off);
      wrapper.unmount();
    });
    it('moves a failing tile layer through each fallback URL once', async () => {
      const mapData = {
        id: 'lab',
        name: 'The Lab',
        normalizedName: 'lab',
        tile: {
          tilePath: 'https://tiles.example.com/lab/{z}/{x}/{y}.png',
          tileFallbacks: ['https://mirror.example.com/lab/{z}/{x}/{y}.png'],
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as unknown as TarkovMap;
      const { wrapper } = await mountUseLeafletMap(mapData);
      const tileErrorHandlers = () =>
        mockTileLayer.on.mock.calls
          .filter(([event]) => event === 'tileerror')
          .map(([, handler]) => handler);
      const [firstHandler] = tileErrorHandlers();
      firstHandler({ type: 'tileerror' });
      expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
        'Tile layer failed for https://tiles.example.com/lab/{z}/{x}/{y}.png. Trying fallback: https://mirror.example.com/lab/{z}/{x}/{y}.png',
        { type: 'tileerror' }
      );
      expect(mockTileLayer.off).toHaveBeenCalledWith('tileerror', firstHandler);
      expect(mockTileLayer.setUrl).toHaveBeenCalledExactlyOnceWith(
        'https://mirror.example.com/lab/{z}/{x}/{y}.png',
        true
      );
      const handlers = tileErrorHandlers();
      expect(handlers).toHaveLength(2);
      handlers[1]({ type: 'tileerror' });
      expect(mockTileLayer.off).toHaveBeenCalledWith('tileerror', handlers[1]);
      expect(mockTileLayer.setUrl).toHaveBeenCalledTimes(1);
      expect(logger.warn).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    });
    it('ignores tile errors after the map is destroyed', async () => {
      const mapData = {
        id: 'lab',
        name: 'The Lab',
        normalizedName: 'lab',
        tile: {
          tilePath: 'https://tiles.example.com/lab/{z}/{x}/{y}.png',
          tileFallbacks: ['https://mirror.example.com/lab/{z}/{x}/{y}.png'],
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as unknown as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData);
      const tileError = mockTileLayer.on.mock.calls.findLast(
        ([event]) => event === 'tileerror'
      )?.[1];
      result.destroy();
      tileError?.({ type: 'tileerror' });
      expect(mockTileLayer.setUrl).not.toHaveBeenCalled();
      expect(logger.warn).not.toHaveBeenCalled();
      wrapper.unmount();
    });
  });
  describe('marker management', () => {
    it('clearMarkers removes all layers', async () => {
      const mapData = {
        id: 'customs',
        name: 'Customs',
        normalizedName: 'customs',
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
      } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData);
      const objectiveLayer = result.objectiveLayer.value;
      const extractLayer = result.extractLayer.value;
      const spawnLayer = result.spawnLayer.value;
      const transitLayer = result.transitLayer.value;
      const tacticalLayer = result.tacticalLayer.value;
      const leaflet = result.leaflet.value;
      if (
        !objectiveLayer ||
        !extractLayer ||
        !spawnLayer ||
        !transitLayer ||
        !tacticalLayer ||
        !leaflet
      ) {
        throw new Error('Marker layers or Leaflet were not initialized');
      }
      objectiveLayer.addLayer(leaflet.layerGroup());
      extractLayer.addLayer(leaflet.layerGroup());
      spawnLayer.addLayer(leaflet.layerGroup());
      transitLayer.addLayer(leaflet.layerGroup());
      tacticalLayer.addLayer(leaflet.layerGroup());
      expect(objectiveLayer.getLayers()).toHaveLength(1);
      expect(extractLayer.getLayers()).toHaveLength(1);
      expect(spawnLayer.getLayers()).toHaveLength(1);
      expect(transitLayer.getLayers()).toHaveLength(1);
      expect(tacticalLayer.getLayers()).toHaveLength(1);
      result.clearMarkers();
      expect(objectiveLayer.getLayers()).toHaveLength(0);
      expect(extractLayer.getLayers()).toHaveLength(0);
      expect(spawnLayer.getLayers()).toHaveLength(0);
      expect(transitLayer.getLayers()).toHaveLength(0);
      expect(tacticalLayer.getLayers()).toHaveLength(0);
      wrapper.unmount();
    });
  });
  describe('container resize', () => {
    const resizeMap = {
      id: 'customs',
      name: 'Customs',
      normalizedName: 'customs',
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
    } as TarkovMap;
    const mountWithResizeObserver = async (
      center: { lat: number; lng: number },
      fitPadding?: Parameters<UseLeafletMapFn>[0]['fitPadding']
    ) => {
      let onResize: (() => void) | null = null;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: () => void) {
            onResize = callback;
          }
          observe() {}
          disconnect() {}
        }
      );
      const view = { lat: center.lat, lng: center.lng };
      // Leaflet returns a fresh LatLng on every getCenter call.
      const readCenter = () => ({
        lat: view.lat,
        lng: view.lng,
        equals(other: { lat: number; lng: number }) {
          return other.lat === this.lat && other.lng === this.lng;
        },
      });
      Object.assign(mockMapInstance, { getCenter: vi.fn(readCenter), once: vi.fn() });
      const mounted = await mountUseLeafletMap(
        resizeMap,
        undefined,
        undefined,
        undefined,
        undefined,
        fitPadding
      );
      expect(onResize).not.toBeNull();
      return { ...mounted, view, resize: () => onResize!() };
    };
    afterEach(() => {
      const instance = mockMapInstance as Partial<Record<'getCenter' | 'once', unknown>>;
      delete instance.getCenter;
      delete instance.once;
    });
    it('refits an untouched map when its container resizes', async () => {
      const { wrapper, resize } = await mountWithResizeObserver({ lat: 50, lng: 50 });
      mockMapInstance.fitBounds.mockClear();
      resize();
      expect(mockMapInstance.invalidateSize).toHaveBeenCalledWith({ animate: false });
      expect(mockMapInstance.fitBounds).toHaveBeenCalledWith(expect.anything(), {
        animate: false,
      });
      wrapper.unmount();
    });
    it('keeps a panned view when its container resizes', async () => {
      const { wrapper, view, resize } = await mountWithResizeObserver({ lat: 50, lng: 50 });
      mockMapInstance.fitBounds.mockClear();
      view.lat = 10;
      resize();
      expect(mockMapInstance.invalidateSize).toHaveBeenCalledWith({ animate: false });
      expect(mockMapInstance.fitBounds).not.toHaveBeenCalled();
      wrapper.unmount();
    });
    describe('beside open panels', () => {
      const padding = {
        paddingTopLeft: [300, 0] as [number, number],
        paddingBottomRight: [0, 0] as [number, number],
      };
      // The 100-unit wide map spans `mapWidth` pixels at the lowest zoom of an 800 px container.
      const measureMap = (mapWidth: number) =>
        Object.assign(mockMapInstance, {
          options: { zoomDelta: 0.35, zoomSnap: 0.25 },
          getSize: vi.fn(() => ({ x: 800, y: 600 })),
          project: vi.fn(([, lng]: [number, number]) => ({ x: (lng / 100) * mapWidth, y: 0 })),
        });
      afterEach(() => {
        const instance = mockMapInstance as Partial<Record<'getSize' | 'project', unknown>>;
        delete instance.getSize;
        mockMapInstance.options = { zoomDelta: 1, zoomSnap: 1 };
        delete instance.project;
      });
      it('fits the map into the free space, and again when that space changes', async () => {
        measureMap(400);
        const { result, wrapper } = await mountWithResizeObserver(
          { lat: 50, lng: 50 },
          () => padding
        );
        expect(mockMapInstance.fitBounds).toHaveBeenLastCalledWith(expect.anything(), padding);
        mockMapInstance.fitBounds.mockClear();
        result.refitUntouchedView();
        expect(mockMapInstance.fitBounds).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
          ...padding,
          animate: false,
        });
        wrapper.unmount();
      });
      it.each([
        { width: 500, minZoom: 0, expected: padding },
        { width: 501, minZoom: -0.25, expected: padding },
        { width: 1000, minZoom: -1, expected: padding },
        // More than one level further out would be too small: use the full width instead.
        { width: 1001, minZoom: 0, expected: {} },
      ])('fits a $width px wide map from zoom $minZoom', async ({ width, minZoom, expected }) => {
        measureMap(width);
        const { wrapper } = await mountWithResizeObserver({ lat: 50, lng: 50 }, () => padding);
        expect(mockMapInstance.fitBounds).toHaveBeenLastCalledWith(expect.anything(), expected);
        expect(mockMapInstance.options).toMatchObject({ minZoom });
        wrapper.unmount();
      });
      it('leaves a view the user moved alone', async () => {
        measureMap(400);
        const { result, view, wrapper } = await mountWithResizeObserver(
          { lat: 50, lng: 50 },
          () => padding
        );
        mockMapInstance.fitBounds.mockClear();
        view.lat = 10;
        result.refitUntouchedView();
        expect(mockMapInstance.fitBounds).not.toHaveBeenCalled();
        wrapper.unmount();
      });
    });
    it('refits on window resize without Leaflet moving the center before the observer', async () => {
      const actualCoordinates =
        await vi.importActual<typeof import('@/utils/mapCoordinates')>('@/utils/mapCoordinates');
      const coordinates = await import('@/utils/mapCoordinates');
      vi.mocked(coordinates.getLeafletMapOptions).mockImplementationOnce((leaflet) =>
        actualCoordinates.getLeafletMapOptions(leaflet)
      );
      const { wrapper, view, resize } = await mountWithResizeObserver({ lat: 50, lng: 50 });
      mockMapInstance.fitBounds.mockClear();
      const leafletModule = await import('leaflet');
      const options = vi.mocked(leafletModule.default.map).mock.calls.at(-1)?.[1];
      // Leaflet's default window resize handler invalidates size on an animation frame,
      // before our debounced observer, and pixel rounding can shift the center.
      if (options?.trackResize !== false) view.lat += 0.001;
      resize();
      expect(mockMapInstance.fitBounds).toHaveBeenCalledWith(expect.anything(), {
        animate: false,
      });
      wrapper.unmount();
    });
  });
  describe('cleanup', () => {
    it('destroy removes map instance', async () => {
      const mapData = {
        id: 'woods',
        name: 'Woods',
        normalizedName: 'woods',
        svg: {
          file: 'woods.svg',
          floors: ['ground'],
          defaultFloor: 'ground',
          coordinateRotation: 0,
          bounds: [
            [0, 0],
            [100, 100],
          ],
        },
      } as TarkovMap;
      const { result, wrapper } = await mountUseLeafletMap(mapData);
      result.destroy();
      expect(result.mapInstance.value).toBe(null);
      expect(result.svgLayer.value).toBe(null);
      expect(result.objectiveLayer.value).toBe(null);
      expect(result.extractLayer.value).toBe(null);
      expect(result.spawnLayer.value).toBe(null);
      expect(result.leaflet.value).toBe(null);
      wrapper.unmount();
    });
    it('destroy cancels in-flight reload and prevents stale layer mutation', async () => {
      const mapWithSvg = (file: string): TarkovMap =>
        ({
          id: 'customs',
          name: 'Customs',
          normalizedName: 'customs',
          svg: {
            file,
            floors: ['ground'],
            defaultFloor: 'ground',
            coordinateRotation: 0,
            bounds: [
              [0, 0],
              [100, 100],
            ],
          },
        }) as TarkovMap;
      const deferredReload = createDeferred<{ ok: boolean; text: () => Promise<string> }>();
      let fetchCount = 0;
      const fetchSpy = vi.fn((_url: string, init?: RequestInit) => {
        fetchCount += 1;
        if (fetchCount === 1) {
          return Promise.resolve({
            ok: true,
            text: async () =>
              '<svg xmlns="http://www.w3.org/2000/svg"><g id="Ground_Level"></g></svg>',
          });
        }
        const signal = init?.signal;
        signal?.addEventListener('abort', () => {
          deferredReload.reject(new DOMException('Aborted', 'AbortError'));
        });
        return deferredReload.promise;
      });
      vi.stubGlobal('fetch', fetchSpy);
      const leafletModule = await import('leaflet');
      const svgOverlaySpy = vi.spyOn(leafletModule.default, 'svgOverlay');
      const { result, wrapper, mapRef } = await mountUseLeafletMap(mapWithSvg('customs-a.svg'));
      expect(svgOverlaySpy).toHaveBeenCalledTimes(1);
      mapRef.value = mapWithSvg('customs-b.svg');
      await nextTick();
      await waitFor(() => fetchSpy.mock.calls.length >= 2);
      result.destroy();
      await vi.advanceTimersByTimeAsync(1000);
      await nextTick();
      expect(svgOverlaySpy).toHaveBeenCalledTimes(1);
      expect(result.mapInstance.value).toBe(null);
      wrapper.unmount();
    });
  });
});
