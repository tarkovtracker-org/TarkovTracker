import { useDebounceFn } from '@vueuse/core';
import {
  applyFloorVisibility,
  fetchSvgContent,
  getMapSvgName,
  getMapSvgSources,
  getWheelAction,
  getWheelFloor,
  getWheelZoom,
  isBottomOverlayFloor,
  parseSvgContent,
  resolveInitialFloor,
} from '@/features/maps/utils/mapSvgFloors';
import { logger } from '@/utils/logger';
import {
  getLeafletBounds,
  getLeafletMapOptions,
  getSvgOverlayBounds,
  isValidMapSvgConfig,
  isValidMapTileConfig,
  normalizeTileConfig,
  resolveFloorTilePath,
  type MapRenderConfig,
} from '@/utils/mapCoordinates';
import type { MapSvgConfig, MapTileConfig, TarkovMap } from '@/types/tarkov';
import type L from 'leaflet';
import type { ShallowRef } from 'vue';
export interface UseLeafletMapOptions {
  /** Container element ref */
  containerRef: Ref<HTMLElement | null>;
  /** Map data */
  map: Ref<TarkovMap | null>;
  /** Initial floor selection */
  initialFloor?: string;
  /** Initial view (center + zoom) to apply instead of fitting map bounds */
  initialView?: MapViewState | null;
  /** Enable idle detection for performance */
  enableIdleDetection?: boolean;
  /** Idle timeout in milliseconds */
  idleTimeout?: number;
  /**
   * Whether the user prefers satellite imagery over the drawing. Pass a shared, remembered ref so
   * every map follows one choice; floors without imagery show the drawing and keep the choice.
   */
  prefersSatellite?: Ref<boolean>;
}
export interface UseLeafletMapReturn {
  /** Leaflet map instance */
  mapInstance: ShallowRef<L.Map | null>;
  /** Leaflet library reference */
  leaflet: ShallowRef<typeof L | null>;
  /** Currently selected floor */
  selectedFloor: Ref<string>;
  /** Available floors for the current map */
  floors: Ref<string[]>;
  /** Whether the map has multiple floors */
  hasMultipleFloors: Ref<boolean>;
  /** Whether the map is loading */
  isLoading: Ref<boolean>;
  /** Whether the map is in idle mode */
  isIdle: Ref<boolean>;
  /** SVG overlay layer */
  svgLayer: ShallowRef<L.SVGOverlay | null>;
  /** The map has satellite imagery on at least one floor. */
  satelliteSupported: ComputedRef<boolean>;
  /** The selected floor has satellite imagery. */
  satelliteAvailable: ComputedRef<boolean>;
  satelliteActive: ComputedRef<boolean>;
  satelliteToggleDisabled: ComputedRef<boolean>;
  satelliteLoadFailed: Ref<boolean>;
  prefersSatellite: Ref<boolean>;
  artworkAttribution: ComputedRef<MapTileConfig['attribution']>;
  /** Choose satellite imagery or the drawing, and show it where the current floor allows. */
  setSatellitePreferred: (preferred: boolean) => Promise<void>;
  /** Objective markers layer group */
  objectiveLayer: ShallowRef<L.LayerGroup | null>;
  /** Extract markers layer group */
  extractLayer: ShallowRef<L.LayerGroup | null>;
  /** PMC spawn markers layer group */
  spawnLayer: ShallowRef<L.LayerGroup | null>;
  /** Transit location markers layer group */
  transitLayer: ShallowRef<L.LayerGroup | null>;
  bossLayer: ShallowRef<L.LayerGroup | null>;
  /** Set the current floor */
  setFloor: (floor: string) => void;
  /** Zoom at which the whole map fits the container, or null before the map exists */
  getFitZoom: () => number | null;
  /** Refresh the map view */
  refreshView: () => void;
  /** Clear all markers */
  clearMarkers: () => void;
  /** Destroy the map instance */
  destroy: () => void;
}
interface MapLayerLoadToken {
  id: number;
  signal: AbortSignal;
}
function createTileOverlay(
  library: typeof import('leaflet'),
  config: MapTileConfig,
  path: string
): L.TileLayer {
  return library.tileLayer(path, {
    minZoom: config.minZoom ?? 1,
    maxZoom: config.maxZoom ?? 6,
    noWrap: true,
    bounds: getLeafletBounds(config),
    pane: 'mapBackground',
    tileSize: config.tileSize ?? 256,
  });
}
function waitForSatelliteTile(layer: L.TileLayer, instance: L.Map, signal: AbortSignal) {
  return new Promise<boolean>((resolve) => {
    function finish(loaded: boolean) {
      clearTimeout(timeout);
      layer.off('tileload', receiveTile);
      layer.off('load', fail);
      signal.removeEventListener('abort', fail);
      resolve(loaded);
    }
    const receiveTile = () => finish(true);
    // Leaflet fires load when its tile requests settle, even if every request failed.
    const fail = () => finish(false);
    const timeout = setTimeout(fail, 12000);
    layer.on('tileload', receiveTile);
    layer.on('load', fail);
    signal.addEventListener('abort', fail, { once: true });
    try {
      layer.addTo(instance);
    } catch {
      fail();
    }
  });
}
function isTileInViewport(tile: HTMLImageElement, viewport: DOMRect): boolean {
  if (!tile.naturalWidth) return false;
  const bounds = tile.getBoundingClientRect();
  return (
    Math.min(bounds.right, viewport.right) > Math.max(bounds.left, viewport.left) &&
    Math.min(bounds.bottom, viewport.bottom) > Math.max(bounds.top, viewport.top)
  );
}
export interface MapViewState {
  center: [number, number];
  zoom: number;
}
export function withoutZoomSnap(instance: L.Map, apply: () => void): void {
  const originalZoomSnap = instance.options.zoomSnap ?? 0;
  instance.options.zoomSnap = 0;
  try {
    apply();
  } finally {
    instance.options.zoomSnap = originalZoomSnap;
  }
}
function isFiniteLatLng(center: unknown): boolean {
  return Array.isArray(center) && center.length === 2 && center.every(Number.isFinite);
}
function isRestorableMapView(view: MapViewState | null | undefined): view is MapViewState {
  if (!view) return false;
  return isFiniteLatLng(view.center) && Number.isFinite(view.zoom);
}
function setInitialMapView(
  instance: L.Map,
  view: MapViewState | null | undefined,
  bounds: L.LatLngBoundsExpression
): boolean {
  if (isRestorableMapView(view)) {
    withoutZoomSnap(instance, () => instance.setView(view.center, view.zoom, { animate: false }));
    return false;
  }
  instance.fitBounds(bounds);
  return true;
}
type FittedView = { center: L.LatLng; zoom: number };
/** Snapshot the view right after a fit; mocks without view getters never count as fitted. */
function readFittedView(instance: L.Map): FittedView | null {
  if (typeof instance.getCenter !== 'function' || typeof instance.getZoom !== 'function') {
    return null;
  }
  return { center: instance.getCenter(), zoom: instance.getZoom() };
}
/** True while the user has not panned or zoomed away from the last fitted view. */
function isStillFitted(instance: L.Map, fitted: FittedView | null): boolean {
  const current = fitted ? readFittedView(instance) : null;
  if (!fitted || !current) return false;
  return current.zoom === fitted.zoom && current.center.equals(fitted.center);
}
/** Own the map instance, background loading, marker layers, and their reactive lifecycle. */
export function useLeafletMap(options: UseLeafletMapOptions): UseLeafletMapReturn {
  const {
    containerRef,
    map,
    initialFloor,
    initialView,
    enableIdleDetection = true,
    idleTimeout = 60000, // 1 minute
    prefersSatellite = ref(false),
  } = options;
  // State
  const mapInstance = shallowRef<L.Map | null>(null);
  const leaflet = shallowRef<typeof L | null>(null);
  const selectedFloor = ref<string>('');
  const isLoading = ref(false);
  const isSwitchingArtwork = ref(false);
  const satelliteLoadFailed = ref(false);
  /** The preference the current artwork reflects, so a change from another map is noticed. */
  let appliedSatellitePreference = false;
  const satelliteLayers = shallowRef<L.TileLayer[]>([]);
  let satelliteLoadController: AbortController | null = null;
  const isIdle = ref(false);
  const svgLayer = shallowRef<L.SVGOverlay | null>(null);
  const tileLayer = shallowRef<L.TileLayer | null>(null);
  const objectiveLayer = shallowRef<L.LayerGroup | null>(null);
  const extractLayer = shallowRef<L.LayerGroup | null>(null);
  const spawnLayer = shallowRef<L.LayerGroup | null>(null);
  const transitLayer = shallowRef<L.LayerGroup | null>(null);
  const bossLayer = shallowRef<L.LayerGroup | null>(null);
  const crsKey = ref('');
  const renderKey = ref('');
  let hasAppliedInitialView = false;
  let fittedView: FittedView | null = null;
  const consumeInitialView = (): MapViewState | null => {
    if (hasAppliedInitialView) return null;
    hasAppliedInitialView = true;
    return initialView ?? null;
  };
  // Map event handlers
  const zoomWithWheel = (instance: L.Map, event: WheelEvent) => {
    event.preventDefault();
    const zoom = getWheelZoom(instance.getZoom(), event.deltaY, instance.options);
    instance.setZoomAround(instance.mouseEventToLatLng(event), zoom);
  };
  const changeFloorWithWheel = (event: WheelEvent) => {
    event.preventDefault();
    const nextFloor = getWheelFloor(floors.value, selectedFloor.value, event.deltaY);
    if (nextFloor !== undefined) setFloor(nextFloor);
  };
  /** Shift + scroll zooms around the cursor; Ctrl + scroll cycles floors. */
  const onWheel = (event: WheelEvent) => {
    const instance = mapInstance.value;
    if (!instance) return;
    const action = getWheelAction(event, hasMultipleFloors.value);
    if (action === 'zoom') zoomWithWheel(instance, event);
    else if (action === 'floor') changeFloorWithWheel(event);
  };
  // Idle detection timer
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  // Resize observer
  let resizeObserver: ResizeObserver | null = null;
  let initializeToken = 0;
  const isInitializeTokenActive = (token: number): boolean => token === initializeToken;
  let currentLoadId = 0;
  let currentLoadController: AbortController | null = null;
  const createMapLayerLoadToken = (): MapLayerLoadToken => {
    if (currentLoadController) {
      currentLoadController.abort();
    }
    currentLoadId += 1;
    currentLoadController = new AbortController();
    return {
      id: currentLoadId,
      signal: currentLoadController.signal,
    };
  };
  const cancelMapLayerLoad = (): void => {
    currentLoadId += 1;
    if (currentLoadController) {
      currentLoadController.abort();
      currentLoadController = null;
    }
  };
  const isMapLayerLoadActive = (token?: MapLayerLoadToken): boolean => {
    if (!token) return true;
    return token.id === currentLoadId && !token.signal.aborted;
  };
  const isLayerLoadOperationActive = (
    initToken?: number,
    loadToken?: MapLayerLoadToken
  ): boolean => {
    if (initToken !== undefined && !isInitializeTokenActive(initToken)) return false;
    return isMapLayerLoadActive(loadToken);
  };
  // Computed
  const getSvgConfig = (): MapSvgConfig | undefined => {
    const svgConfig = map.value?.svg;
    return isValidMapSvgConfig(svgConfig) ? svgConfig : undefined;
  };
  const getTileConfig = (): MapTileConfig | undefined => {
    const tileConfig = map.value?.tile;
    if (!isValidMapTileConfig(tileConfig)) return undefined;
    return normalizeTileConfig(tileConfig);
  };
  const isMapUnavailable = (): boolean => map.value?.unavailable === true;
  const getRenderConfig = (): MapRenderConfig | undefined => getSvgConfig() ?? getTileConfig();
  const satelliteConfig = computed<MapTileConfig | undefined>(() => {
    const svg = getSvgConfig();
    if (getTileConfig() || !svg?.satellite) return undefined;
    return { ...svg, ...svg.satellite };
  });
  const satelliteFloorPath = computed(
    () => satelliteConfig.value?.floorTilePaths?.[selectedFloor.value]
  );
  const satelliteSupported = computed(() => Boolean(satelliteConfig.value));
  const satelliteAvailable = computed(
    () =>
      Boolean(satelliteFloorPath.value) ||
      selectedFloor.value === satelliteConfig.value?.defaultFloor
  );
  const preferredSatelliteConfig = computed(() => {
    if (prefersSatellite.value && satelliteAvailable.value) return satelliteConfig.value;
    return undefined;
  });
  const satelliteActive = computed(() => satelliteLayers.value.length > 0);
  // Keep the drawing ready for fallback without letting it cover satellite imagery.
  watch([svgLayer, satelliteActive], ([drawing, active]) => {
    drawing?.setOpacity(active ? 0 : 1);
  });
  const satelliteToggleDisabled = computed(() => isLoading.value || isSwitchingArtwork.value);
  const artworkAttribution = computed(() => {
    if (satelliteActive.value) return satelliteConfig.value?.attribution;
    return getTileConfig()?.attribution ?? getSvgConfig()?.attribution;
  });
  const renderKeyRef = computed<string | undefined>(() => {
    const svgConfig = getSvgConfig();
    if (svgConfig) {
      return JSON.stringify({
        type: 'svg',
        file: svgConfig.file,
        floors: svgConfig.floors,
        defaultFloor: svgConfig.defaultFloor,
        svgBounds: svgConfig.svgBounds ?? null,
      });
    }
    const tileConfig = getTileConfig();
    if (tileConfig) {
      return JSON.stringify({
        type: 'tile',
        tilePath: tileConfig.tilePath,
        tileFallbacks: tileConfig.tileFallbacks ?? null,
        minZoom: tileConfig.minZoom ?? null,
        maxZoom: tileConfig.maxZoom ?? null,
      });
    }
    return undefined;
  });
  const getRenderKey = (): string | undefined => renderKeyRef.value;
  watch(renderKeyRef, clearSatelliteArtwork);
  const rawFloors = computed<string[]>(() => {
    return getSvgConfig()?.floors ?? getTileConfig()?.floors ?? [];
  });
  const floors = computed<string[]>(() => {
    if (rawFloors.value.length <= 1) return rawFloors.value;
    const bottomFloors = rawFloors.value.filter((floorName) => isBottomOverlayFloor(floorName));
    if (!bottomFloors.length) return rawFloors.value;
    const remainingFloors = rawFloors.value.filter((floorName) => !isBottomOverlayFloor(floorName));
    return [...bottomFloors, ...remainingFloors];
  });
  const hasMultipleFloors = computed(() => floors.value.length > 1);
  const getCrsKey = (config?: MapRenderConfig): string => {
    if (!config) return 'none';
    return JSON.stringify({
      transform: config.transform ?? null,
      coordinateRotation: config.coordinateRotation ?? 0,
      bounds: config.bounds,
      svgBounds: 'svgBounds' in config ? (config.svgBounds ?? null) : null,
    });
  };
  /**
   * Resets the idle timer.
   */
  function resetIdleTimer() {
    if (!enableIdleDetection) return;
    if (idleTimer) {
      clearTimeout(idleTimer);
    }
    if (isIdle.value) {
      isIdle.value = false;
      // Re-enable interactions when coming out of idle
      if (mapInstance.value) {
        mapInstance.value.dragging.enable();
      }
    }
    idleTimer = setTimeout(() => {
      isIdle.value = true;
      // Disable some interactions when idle to reduce CPU
      if (mapInstance.value) {
        // Keep zoom available but reduce update frequency
        mapInstance.value.options.zoomSnap = 1;
      }
    }, idleTimeout);
  }
  /** Fetch and parse the drawing; null when the load was superseded or the drawing is unusable. */
  async function fetchSvgDrawing(
    svgConfig: MapSvgConfig,
    initToken?: number,
    loadToken?: MapLayerLoadToken
  ): Promise<SVGElement | null> {
    const mapName = getMapSvgName(svgConfig.file, map.value);
    const sources = getMapSvgSources(svgConfig, mapName, selectedFloor.value);
    const svgContent = await fetchSvgContent(sources, loadToken?.signal);
    if (!isLayerLoadOperationActive(initToken, loadToken)) return null;
    if (!svgContent) {
      logger.error(`Failed to load SVG for map: ${mapName}`);
      return null;
    }
    return parseSvgContent(svgContent);
  }
  function removeTileLayer(instance: L.Map): void {
    if (!tileLayer.value) return;
    instance.removeLayer(tileLayer.value);
    // Leaflet unregisters its map listeners on the layer's remove event.
    tileLayer.value.off();
    tileLayer.value = null;
  }
  /** Take the tiles and the current drawing off the map; the drawing stays referenced until replaced. */
  function clearBackgroundLayers(): void {
    const instance = mapInstance.value;
    if (!instance) return;
    removeTileLayer(instance);
    if (svgLayer.value) instance.removeLayer(svgLayer.value);
  }
  function showSvgLayer(nextSvgLayer: L.SVGOverlay, svgElement: SVGElement): void {
    svgLayer.value = nextSvgLayer;
    if (!mapInstance.value) return;
    nextSvgLayer.addTo(mapInstance.value);
    // Apply floor visibility if there are multiple floors in a single SVG
    if (floors.value.length > 1) updateFloorVisibility(svgElement);
  }
  /** Replace the background with the new drawing unless a newer load took over meanwhile. */
  function attachSvgDrawing(
    L: typeof import('leaflet'),
    drawing: { config: MapSvgConfig; element: SVGElement },
    isActive: () => boolean
  ): void {
    if (!isActive()) return;
    clearBackgroundLayers();
    if (!isActive()) return;
    // Create new SVG overlay using svgBounds if available
    const bounds = getSvgOverlayBounds(drawing.config);
    const nextSvgLayer = L.svgOverlay(drawing.element, bounds, { pane: 'mapBackground' });
    if (!isActive()) return;
    showSvgLayer(nextSvgLayer, drawing.element);
  }
  /**
   * Loads SVG overlay for a standard map (single SVG file).
   */
  async function loadStandardMapSvg(
    L: typeof import('leaflet'),
    initToken?: number,
    loadToken?: MapLayerLoadToken
  ): Promise<void> {
    const isActive = () => isLayerLoadOperationActive(initToken, loadToken);
    if (!isActive()) return;
    const svgConfig = getSvgConfig();
    if (!svgConfig) return;
    const element = await fetchSvgDrawing(svgConfig, initToken, loadToken);
    if (element) attachSvgDrawing(L, { config: svgConfig, element }, isActive);
  }
  async function loadTileMap(
    L: typeof import('leaflet'),
    tileConfig: MapTileConfig,
    initToken?: number,
    loadToken?: MapLayerLoadToken
  ): Promise<void> {
    if (!isLayerLoadOperationActive(initToken, loadToken)) return;
    const leafletMap = mapInstance.value;
    if (!leafletMap) return;
    if (tileLayer.value) {
      leafletMap.removeLayer(tileLayer.value);
      // Leaflet unregisters its map listeners on the layer's remove event.
      tileLayer.value.off();
      tileLayer.value = null;
    }
    try {
      const initialPath = resolveFloorTilePath(tileConfig, selectedFloor.value);
      const tilePaths = [initialPath, ...(tileConfig.tileFallbacks ?? [])];
      tileLayer.value = createTileOverlay(L, tileConfig, initialPath);
      const layer = tileLayer.value;
      const attachTileErrorHandler = (currentIndex: number) => {
        const handleTileError = (event: L.LeafletEvent) => {
          if (
            !layer ||
            tileLayer.value !== layer ||
            !isLayerLoadOperationActive(initToken, loadToken)
          )
            return;
          const failedUrl = tilePaths[currentIndex] ?? tileConfig.tilePath;
          const nextIndex = currentIndex + 1;
          const nextUrl = tilePaths[nextIndex];
          if (nextUrl) {
            logger.warn(`Tile layer failed for ${failedUrl}. Trying fallback: ${nextUrl}`, event);
            layer.off('tileerror', handleTileError);
            layer.setUrl(nextUrl, true);
            attachTileErrorHandler(nextIndex);
            return;
          }
          // Sparse tile sets omit tiles outside the artwork. Keep the valid tiles and floor switching.
          layer.off('tileerror', handleTileError);
        };
        layer.on('tileerror', handleTileError);
      };
      if (layer && isLayerLoadOperationActive(initToken, loadToken)) {
        attachTileErrorHandler(0);
        layer.addTo(leafletMap);
      }
      if (!isLayerLoadOperationActive(initToken, loadToken)) return;
      removeDrawing(leafletMap);
    } catch (error) {
      if (tileLayer.value && leafletMap.hasLayer(tileLayer.value)) {
        leafletMap.removeLayer(tileLayer.value);
      }
      tileLayer.value = null;
      logger.error('Failed to load tile map layer:', error);
    }
  }
  function removeDrawing(instance: L.Map): void {
    if (!svgLayer.value) return;
    instance.removeLayer(svgLayer.value);
    svgLayer.value = null;
  }
  /** Apply the selected floor to a drawing that holds every floor as a top-level group. */
  function updateFloorVisibility(svgElement: SVGElement): void {
    applyFloorVisibility(svgElement, {
      floorOrder: rawFloors.value,
      selectedFloor: selectedFloor.value,
      stackFloors: getSvgConfig()?.stackFloors !== false,
    });
  }
  function setFloor(floor: string): void {
    if (!floors.value.includes(floor)) return;
    selectedFloor.value = floor;
    // Use standard floor visibility for all maps
    if (svgLayer.value) {
      const svgElement = svgLayer.value.getElement();
      if (svgElement) {
        updateFloorVisibility(svgElement);
      }
    }
    resetIdleTimer();
  }
  /** Initialize the active map and layer groups, ignoring superseded asynchronous loads. */
  async function initializeMap(): Promise<void> {
    // Skip initialization for unavailable maps or missing container
    if (!containerRef.value || isMapUnavailable()) return;
    const initToken = ++initializeToken;
    let loadToken: MapLayerLoadToken | undefined;
    isLoading.value = true;
    try {
      // Dynamic import Leaflet
      const L = await import('leaflet');
      if (!isInitializeTokenActive(initToken) || !containerRef.value || isMapUnavailable()) {
        return;
      }
      leaflet.value = L.default || L;
      const svgConfig = getSvgConfig();
      const tileConfig = getTileConfig();
      const renderConfig = svgConfig ?? tileConfig;
      crsKey.value = getCrsKey(renderConfig);
      // Create map instance with custom CRS
      const mapOptions = getLeafletMapOptions(leaflet.value, renderConfig);
      mapInstance.value = leaflet.value.map(containerRef.value, mapOptions);
      // Create a custom pane for the map background to ensure it stays behind markers
      const backgroundPane = mapInstance.value.createPane('mapBackground');
      backgroundPane.style.zIndex = '200'; // Below overlayPane (400) and markerPane (600)
      const bounds = getLeafletBounds(renderConfig);
      applyInitialView(mapInstance.value, bounds);
      // Set initial floor
      selectedFloor.value = resolveInitialFloor(svgConfig, tileConfig, initialFloor);
      renderKey.value = getRenderKey() ?? '';
      loadToken = createMapLayerLoadToken();
      await loadMapLayer(initToken, loadToken);
      if (
        !isLayerLoadOperationActive(initToken, loadToken) ||
        !leaflet.value ||
        !mapInstance.value
      ) {
        return;
      }
      // Create layer groups for markers
      objectiveLayer.value = leaflet.value.layerGroup().addTo(mapInstance.value);
      extractLayer.value = leaflet.value.layerGroup().addTo(mapInstance.value);
      spawnLayer.value = leaflet.value.layerGroup().addTo(mapInstance.value);
      transitLayer.value = leaflet.value.layerGroup().addTo(mapInstance.value);
      bossLayer.value = leaflet.value.layerGroup().addTo(mapInstance.value);
      // Setup idle detection
      if (enableIdleDetection && mapInstance.value) {
        mapInstance.value.on('movestart', resetIdleTimer);
        mapInstance.value.on('zoomstart', resetIdleTimer);
        mapInstance.value.on('click', resetIdleTimer);
        resetIdleTimer();
      }
      // Attach custom wheel handler
      if (containerRef.value) {
        containerRef.value.addEventListener('wheel', onWheel, { passive: false });
      }
      restorePreferredArtwork();
    } catch (error) {
      logger.error('Failed to initialize Leaflet map:', error);
    } finally {
      if (isInitializeTokenActive(initToken) && isMapLayerLoadActive(loadToken)) {
        isLoading.value = false;
      }
    }
    if (!isInitializeTokenActive(initToken)) return;
    observeContainerResize();
  }
  /** Keep Leaflet sized to its container; an untouched view also refits as the container changes. */
  function observeContainerResize(): void {
    const container = containerRef.value;
    if (!container) return;
    const handleResize = useDebounceFn(() => {
      const instance = mapInstance.value;
      if (!instance) return;
      // A view the user panned or zoomed is preserved.
      const shouldRefit = isStillFitted(instance, fittedView);
      instance.invalidateSize({ animate: false });
      if (shouldRefit) fitMapToBounds(instance, { animate: false });
    }, 100);
    try {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);
    } catch (error) {
      logger.error('Failed to initialize ResizeObserver:', error);
    }
  }
  async function loadMapLayer(initToken?: number, loadToken?: MapLayerLoadToken): Promise<void> {
    if (!isLayerLoadOperationActive(initToken, loadToken)) return;
    if (!leaflet.value || !mapInstance.value) return;
    const tileConfig = getTileConfig();
    if (tileConfig) {
      await loadTileMap(leaflet.value, tileConfig, initToken, loadToken);
      return;
    }
    const svgConfig = getSvgConfig();
    if (svgConfig) {
      await loadStandardMapSvg(leaflet.value, initToken, loadToken);
    }
  }
  function clearSatelliteArtwork(): void {
    satelliteLoadController?.abort();
    satelliteLoadController = null;
    const layers = satelliteLayers.value;
    satelliteLayers.value = [];
    for (const layer of layers) {
      mapInstance.value?.removeLayer(layer);
      layer.off();
    }
    isSwitchingArtwork.value = false;
    satelliteLoadFailed.value = false;
  }
  function watchSatelliteCoverage(instance: L.Map, basemap: L.TileLayer): void {
    let frame: number | undefined;
    const scheduleCoverageCheck = () => {
      if (frame !== undefined) return;
      // Leaflet still uses the layer in these event callbacks and may prune tiles afterward.
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (satelliteLayers.value[0] !== basemap || basemap.isLoading()) return;
        const container = basemap.getContainer();
        if (!container) return;
        const viewport = instance.getContainer().getBoundingClientRect();
        if (!viewport.width || !viewport.height) return;
        const tiles = container.querySelectorAll<HTMLImageElement>('.leaflet-tile-loaded');
        if (Array.from(tiles).some((tile) => isTileInViewport(tile, viewport))) return;
        clearSatelliteArtwork();
        satelliteLoadFailed.value = true;
      });
    };
    basemap.on('load tileunload', scheduleCoverageCheck);
    instance.on('moveend', scheduleCoverageCheck);
    basemap.on('remove', () => {
      instance.off('moveend', scheduleCoverageCheck);
      if (frame !== undefined) cancelAnimationFrame(frame);
    });
    scheduleCoverageCheck();
  }
  function finishSatelliteArtwork(
    instance: L.Map,
    layers: [L.TileLayer, ...L.TileLayer[]],
    controller: AbortController,
    loaded: boolean
  ): void {
    if (controller.signal.aborted) {
      layers.forEach((layer) => instance.removeLayer(layer));
      return;
    }
    isSwitchingArtwork.value = false;
    satelliteLoadController = null;
    satelliteLoadFailed.value = !loaded;
    if (!loaded) {
      layers.forEach((layer) => instance.removeLayer(layer));
      return;
    }
    layers.forEach((layer) => layer.setOpacity(1));
    satelliteLayers.value = layers;
    watchSatelliteCoverage(instance, layers[0]);
  }
  async function showSatelliteFloor(
    library: typeof import('leaflet'),
    instance: L.Map,
    config: MapTileConfig
  ): Promise<void> {
    const controller = new AbortController();
    satelliteLoadController = controller;
    isSwitchingArtwork.value = true;
    const baseLayer = createTileOverlay(library, config, config.tilePath)
      .setZIndex(2)
      .setOpacity(0);
    const layers: [L.TileLayer, ...L.TileLayer[]] = [baseLayer];
    const floorPath = satelliteFloorPath.value;
    if (floorPath) {
      // Floor tiles can be absent from the current view. Keep the layer as the user pans.
      const floorLayer = createTileOverlay(library, config, floorPath).setZIndex(3).setOpacity(0);
      layers.push(floorLayer.addTo(instance));
    }
    const loaded = await waitForSatelliteTile(baseLayer, instance, controller.signal);
    // Leaflet still uses the map after its load callback returns.
    finishSatelliteArtwork(instance, layers, controller, loaded);
  }
  async function refreshSatelliteArtwork(): Promise<void> {
    clearSatelliteArtwork();
    appliedSatellitePreference = prefersSatellite.value;
    const config = preferredSatelliteConfig.value;
    const library = leaflet.value;
    const instance = mapInstance.value;
    if (!config || !library || !instance) return;
    return showSatelliteFloor(library, instance, config);
  }
  async function setSatellitePreferred(preferred: boolean): Promise<void> {
    if (satelliteToggleDisabled.value) return;
    if (preferred && !satelliteAvailable.value) return;
    prefersSatellite.value = preferred;
    return refreshSatelliteArtwork();
  }
  /** Show the remembered style once a map or floor is ready, recording what is now applied. */
  function restorePreferredArtwork(): void {
    void refreshSatelliteArtwork();
  }
  /** Restore a saved view or fit the bounds, remembering only fitted views for resize refits. */
  function applyInitialView(instance: L.Map, bounds: L.LatLngBoundsExpression): void {
    const didFit = setInitialMapView(instance, consumeInitialView(), bounds);
    fittedView = didFit ? readFittedView(instance) : null;
  }
  /** Zoom at which the whole map fits the container; null before the map exists. */
  function getFitZoom(): number | null {
    const instance = mapInstance.value;
    if (!instance || typeof instance.getBoundsZoom !== 'function') return null;
    return instance.getBoundsZoom(getLeafletBounds(getRenderConfig()));
  }
  /** Fit the active render bounds and remember the result for resize-time refitting. */
  function fitMapToBounds(instance: L.Map, options?: L.FitBoundsOptions): void {
    // Registered first: moveend fires synchronously for instant fits and after animated ones.
    instance.once?.('moveend', () => {
      fittedView = readFittedView(instance);
    });
    instance.fitBounds(getLeafletBounds(getRenderConfig()), options);
    fittedView = readFittedView(instance);
  }
  function refreshView(options?: L.FitBoundsOptions): void {
    if (mapInstance.value) {
      mapInstance.value.invalidateSize();
      fitMapToBounds(mapInstance.value, options);
    }
    resetIdleTimer();
  }
  /** Clear every marker group while retaining the map and its background. */
  function clearMarkers(): void {
    transitLayer.value?.clearLayers();
    bossLayer.value?.clearLayers();
    if (objectiveLayer.value) {
      objectiveLayer.value.clearLayers();
    }
    if (extractLayer.value) {
      extractLayer.value.clearLayers();
    }
    if (spawnLayer.value) {
      spawnLayer.value.clearLayers();
    }
  }
  /** Cancel pending loads and release the map, timers, and all layer references. */
  function destroy(): void {
    initializeToken += 1;
    clearSatelliteArtwork();
    cancelMapLayerLoad();
    isLoading.value = false;
    if (idleTimer) {
      clearTimeout(idleTimer);
    }
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    if (mapInstance.value) {
      mapInstance.value.remove();
      mapInstance.value = null;
    }
    // Remove custom wheel handler
    if (containerRef.value) {
      containerRef.value.removeEventListener('wheel', onWheel);
    }
    svgLayer.value = null;
    tileLayer.value = null;
    objectiveLayer.value = null;
    extractLayer.value = null;
    spawnLayer.value = null;
    transitLayer.value = null;
    bossLayer.value = null;
    fittedView = null;
    leaflet.value = null;
  }
  // Watch for map changes
  watch(
    () => map.value,
    async (newMap) => {
      // Handle unavailable maps - destroy instance and skip initialization
      if (!newMap || newMap.unavailable === true) {
        destroy();
        return;
      }
      // If no existing map instance, try to initialize (handles switching from unavailable to available)
      if (!mapInstance.value || !leaflet.value) {
        // Wait for DOM to update (container may be inside v-else that just became visible)
        await nextTick();
        await initializeMap();
        return;
      }
      const newSvgConfig = isValidMapSvgConfig(newMap.svg) ? newMap.svg : undefined;
      const newTileConfig = isValidMapTileConfig(newMap.tile)
        ? normalizeTileConfig(newMap.tile)
        : undefined;
      const nextCrsKey = getCrsKey(newSvgConfig ?? newTileConfig);
      if (nextCrsKey !== crsKey.value) {
        destroy();
        await nextTick();
        await initializeMap();
        return;
      }
      // Update floor selection
      selectedFloor.value = resolveInitialFloor(newSvgConfig, newTileConfig);
      const nextRenderKey = getRenderKey() ?? '';
      if (nextRenderKey !== renderKey.value) {
        const loadToken = createMapLayerLoadToken();
        isLoading.value = true;
        try {
          renderKey.value = nextRenderKey;
          await loadMapLayer(undefined, loadToken);
          if (!isMapLayerLoadActive(loadToken)) return;
          // Finish fitting before loading clears and Follow can pan to a capture.
          refreshView({ animate: false });
          restorePreferredArtwork();
        } finally {
          if (isMapLayerLoadActive(loadToken)) {
            isLoading.value = false;
          }
        }
      }
    }
  );
  // Rebuild the tile layer on a user-initiated floor change so the tile-error fallback chain
  // is recreated for the new floor instead of reusing stale fallback state from the initial
  // floor. Skip while a load is already in flight (initial load already builds the right floor).
  // The rebuild re-reads bounds/tileSize from the shared tile config: per-floor geometry is not
  // supported because all current tile maps (Labs) share bounds and tileSize across floors.
  watch(selectedFloor, () => {
    if (isLoading.value) return;
    const tileConfig = getTileConfig();
    if (!tileConfig || !tileLayer.value || !leaflet.value || !mapInstance.value) return;
    void loadTileMap(leaflet.value, tileConfig, undefined, createMapLayerLoadToken());
  });
  // A map change sets the floor while loading; the finished load restores the artwork instead.
  watch(selectedFloor, () => {
    if (!isLoading.value) restorePreferredArtwork();
  });
  // Another map on the page (inline or full screen) changed the shared choice.
  watch(prefersSatellite, (preferred) => {
    if (preferred !== appliedSatellitePreference && !isLoading.value) {
      void refreshSatelliteArtwork();
    }
  });
  // Lifecycle
  onMounted(() => {
    initializeMap();
  });
  onUnmounted(() => {
    destroy();
  });
  return {
    mapInstance,
    leaflet,
    selectedFloor,
    floors,
    hasMultipleFloors,
    isLoading,
    isIdle,
    svgLayer,
    satelliteSupported,
    satelliteAvailable,
    satelliteActive,
    satelliteToggleDisabled,
    satelliteLoadFailed,
    prefersSatellite,
    artworkAttribution,
    setSatellitePreferred,
    objectiveLayer,
    extractLayer,
    spawnLayer,
    transitLayer,
    bossLayer,
    setFloor,
    refreshView,
    getFitZoom,
    clearMarkers,
    destroy,
  };
}
