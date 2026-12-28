import { resolveSelectedMapIds } from '@/features/tasks/taskCardHelpers';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { logger } from '@/utils/logger';
import { findObjectiveMapInfo, getObjectiveMapIds } from '@/utils/maps/mapLocations';
export type LeafletMapRef = {
  activateObjectivePopup: (id: string, options?: { zoom?: boolean }) => boolean;
  closeActivePopup: () => void;
};
export type UseMapObjectivePopupOptions = {
  leafletMapRef: Ref<LeafletMapRef | null>;
  mapContainerRef: Ref<HTMLElement | null>;
};
export interface UseMapObjectivePopupReturn {
  jumpToMapObjective: (objectiveId: string) => Promise<void>;
  scrollToMap: () => void;
  cleanup: () => void;
}
const SCROLL_TO_MAP_POPUP_DELAY = 150;
const MAP_POPUP_POST_RERENDER_DELAY = 100;
const NEAR_TOP_SCROLL_THRESHOLD = 100;
const POPUP_ACTIVATE_RETRY_DELAY = 150;
const POPUP_ACTIVATE_MAX_ATTEMPTS = 6;
export function useMapObjectivePopup({
  leafletMapRef,
  mapContainerRef,
}: UseMapObjectivePopupOptions): UseMapObjectivePopupReturn {
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const isMounted = ref(true);
  let mapJumpRequestId = 0;
  // A jump waits for scrolling or for one retry at a time.
  let popupTimer: ReturnType<typeof setTimeout> | null = null;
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
  const activateObjectivePopupWithRetry = (objectiveId: string) => {
    let attempts = 1;
    const tryActivate = () => {
      popupTimer = null;
      const success = leafletMapRef.value?.activateObjectivePopup(objectiveId, { zoom: true });
      if (success) return;
      if (attempts >= POPUP_ACTIVATE_MAX_ATTEMPTS) {
        logger.warn(
          `[Tasks] Failed to activate popup for objective ${objectiveId} after ${attempts} attempts`
        );
        return;
      }
      attempts += 1;
      popupTimer = setTimeout(tryActivate, POPUP_ACTIVATE_RETRY_DELAY);
    };
    tryActivate();
  };
  /** Bring the whole map into view, moving the page only as far as that needs. */
  const scrollToMap = () => {
    const container = mapContainerRef.value;
    const map = container?.querySelector('.leaflet-container');
    if (map) {
      map.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    if (container) {
      container.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const isCurrentJump = (requestId: number): boolean =>
    isMounted.value && requestId === mapJumpRequestId;
  const cancelPendingPopup = () => {
    if (popupTimer !== null) clearTimeout(popupTimer);
    popupTimer = null;
  };
  /** The objective's first map, unless the map on screen already shows the objective. */
  const findMapToShow = (mapIds: string[]): string | null => {
    const shownIds = resolveSelectedMapIds(
      preferencesStore.getTaskMapView,
      metadataStore.mapsWithSvg
    );
    return mapIds.some((mapId) => shownIds.includes(mapId)) ? null : (mapIds[0] ?? null);
  };
  /** Show the map and give it time to render, unless a newer jump or unmount takes over. */
  const showTaskMap = async (mapId: string, requestId: number): Promise<void> => {
    preferencesStore.setTaskMapView(mapId);
    await nextTick();
    if (!isCurrentJump(requestId)) return;
    await new Promise((resolve) => {
      setTimeout(resolve, MAP_POPUP_POST_RERENDER_DELAY);
    });
  };
  /** Bring the map into view and open the popup, after a pause when the page is scrolled down. */
  const openObjectivePopup = (objectiveId: string, requestId: number) => {
    scrollToMap();
    if (window.scrollY < NEAR_TOP_SCROLL_THRESHOLD) {
      activateObjectivePopupWithRetry(objectiveId);
      return;
    }
    popupTimer = setTimeout(() => {
      popupTimer = null;
      if (isCurrentJump(requestId)) activateObjectivePopupWithRetry(objectiveId);
    }, SCROLL_TO_MAP_POPUP_DELAY);
  };
  const jumpToMapObjective = async (objectiveId: string) => {
    const requestId = (mapJumpRequestId += 1);
    cancelPendingPopup();
    const mapIds = findObjectiveMapIds(objectiveId);
    if (!mapIds) return;
    const mapId = findMapToShow(mapIds);
    if (mapId) {
      await showTaskMap(mapId, requestId);
      if (!isCurrentJump(requestId)) return;
    }
    openObjectivePopup(objectiveId, requestId);
  };
  const cleanup = () => {
    isMounted.value = false;
    cancelPendingPopup();
  };
  onUnmounted(() => {
    cleanup();
  });
  return {
    jumpToMapObjective,
    scrollToMap,
    cleanup,
  };
}
