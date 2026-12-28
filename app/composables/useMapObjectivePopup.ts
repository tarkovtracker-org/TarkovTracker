import { resolveSelectedMapIds } from '@/features/tasks/taskCardHelpers';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { logger } from '@/utils/logger';
import { findObjectiveMapInfo, getObjectiveMapIds } from '@/utils/maps/mapLocations';
import { preferredScrollBehavior } from '@/utils/motion';
export type LeafletMapRef = {
  activateObjectivePopup: (id: string, options?: { zoom?: boolean }) => boolean;
  /** Changes with every marker draw on the finished map; 0 while the map is still loading. */
  readonly objectiveDraw: number;
  closeActivePopup: () => void;
};
export type UseMapObjectivePopupOptions = {
  leafletMapRef: Ref<LeafletMapRef | null>;
  mapContainerRef: Ref<HTMLElement | null>;
};
export interface UseMapObjectivePopupReturn {
  jumpToMapObjective: (objectiveId: string) => Promise<void>;
  /** Open an objective's popup on the shown map without moving the page or the view. */
  openObjectivePopup: (objectiveId: string) => void;
  scrollToMap: () => void;
  cleanup: () => void;
}
const SCROLL_TO_MAP_POPUP_DELAY = 150;
const NEAR_TOP_SCROLL_THRESHOLD = 100;
/** Covers loading the map code and artwork on a slow connection. */
const PENDING_POPUP_TIMEOUT = 10_000;
/** The one popup waiting for its map to draw the objective. */
type PendingPopup = {
  objectiveId: string;
  /** Map the popup belongs to; choosing another one drops it. */
  mapView: string;
  zoom: boolean;
  /** Set while the page still switches maps or scrolls. */
  held: boolean;
};
export function useMapObjectivePopup({
  leafletMapRef,
  mapContainerRef,
}: UseMapObjectivePopupOptions): UseMapObjectivePopupReturn {
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  let pending: PendingPopup | null = null;
  let scrollTimer: ReturnType<typeof setTimeout> | undefined;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  const findObjectiveMapIds = (objectiveId: string): string[] | null => {
    const objective = metadataStore.objectives.find((o) => o.id === objectiveId);
    if (!objective?.taskId) return [];
    const { objectiveMaps, objectiveGPS } = metadataStore;
    const ids = getObjectiveMapIds(objective, objectiveMaps, objectiveGPS);
    if (ids.length) return ids;
    // Unlisted markers can still open locally. A GPS listing without a point cannot.
    const listed = findObjectiveMapInfo(objectiveMaps, {
      id: objectiveId,
      taskId: objective.taskId,
    });
    return listed ? null : [];
  };
  const clearPending = () => {
    clearTimeout(scrollTimer);
    clearTimeout(expiryTimer);
    pending = null;
  };
  const setPending = (popup: PendingPopup): PendingPopup => {
    clearPending();
    pending = popup;
    expiryTimer = setTimeout(() => {
      logger.warn(
        `[Tasks] Failed to activate popup for objective ${popup.objectiveId}: the map did not draw it in time`
      );
      clearPending();
    }, PENDING_POPUP_TIMEOUT);
    return popup;
  };
  /** Open the pending popup if the map has drawn its marker; otherwise wait for the next draw. */
  const openPending = () => {
    const map = leafletMapRef.value;
    if (!pending || pending.held || !map?.objectiveDraw) return;
    const { objectiveId, zoom } = pending;
    if (map.activateObjectivePopup(objectiveId, { zoom })) clearPending();
  };
  watch(() => leafletMapRef.value?.objectiveDraw, openPending, { flush: 'post' });
  watch(leafletMapRef, (map, previousMap) => {
    if (previousMap && !map) clearPending();
  });
  watch(
    () => preferencesStore.getTaskMapView,
    (mapView) => {
      if (mapView !== pending?.mapView) clearPending();
    },
    { flush: 'sync' }
  );
  /** Bring the whole map into view, moving the page only as far as that needs. */
  const scrollToMap = () => {
    const container = mapContainerRef.value;
    const map = container?.querySelector('.leaflet-container');
    if (map) {
      map.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'nearest' });
      return;
    }
    if (container) {
      container.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'start' });
      return;
    }
    window.scrollTo({ top: 0, behavior: preferredScrollBehavior() });
  };
  const isOnShownMap = (mapIds: string[]): boolean => {
    const shownIds = resolveSelectedMapIds(
      preferencesStore.getTaskMapView,
      metadataStore.mapsWithSvg
    );
    return mapIds.some((mapId) => shownIds.includes(mapId));
  };
  /** The map picker lists merged variants, such as Night Factory, only under their shared map. */
  const findPickerMapId = (mapId: string): string =>
    metadataStore.mapsWithSvg.find(
      ({ id, mergedIds }) => id === mapId || mergedIds?.includes(mapId)
    )?.id ?? mapId;
  /** The map to show for the jump: the current one unless it lacks the objective. */
  const findJumpMapView = (mapIds: string[]): string => {
    const [firstMapId] = mapIds;
    if (!firstMapId || isOnShownMap(mapIds)) return preferencesStore.getTaskMapView;
    return findPickerMapId(firstMapId);
  };
  /** Bring the map into view and release the popup, after a pause when the page is scrolled down. */
  const releaseJump = (jump: PendingPopup) => {
    const release = () => {
      jump.held = false;
      openPending();
    };
    scrollToMap();
    if (window.scrollY < NEAR_TOP_SCROLL_THRESHOLD) release();
    else scrollTimer = setTimeout(release, SCROLL_TO_MAP_POPUP_DELAY);
  };
  const jumpToMapObjective = async (objectiveId: string) => {
    clearPending();
    const mapIds = findObjectiveMapIds(objectiveId);
    if (!mapIds) return;
    const mapView = findJumpMapView(mapIds);
    const jump = setPending({ objectiveId, mapView, zoom: true, held: true });
    if (mapView !== preferencesStore.getTaskMapView) {
      preferencesStore.setTaskMapView(mapView);
      await nextTick();
      // A newer jump, another map or unmount took over.
      if (pending !== jump) return;
    }
    releaseJump(jump);
  };
  const openObjectivePopup = (objectiveId: string) => {
    clearPending();
    if (!isOnShownMap(findObjectiveMapIds(objectiveId) ?? [])) return;
    const mapView = preferencesStore.getTaskMapView;
    setPending({ objectiveId, mapView, zoom: false, held: false });
    openPending();
  };
  onUnmounted(clearPending);
  return {
    jumpToMapObjective,
    openObjectivePopup,
    scrollToMap,
    cleanup: clearPending,
  };
}
