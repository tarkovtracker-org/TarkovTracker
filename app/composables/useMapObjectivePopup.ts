import { resolveSelectedMapIds } from '@/features/tasks/taskCardHelpers';
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { logger } from '@/utils/logger';
import { getDrawableObjectiveMapIds, getObjectiveMapId } from '@/utils/maps/mapLocations';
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
  // Each jump waits for scrolling first, then for at most one popup retry at a time.
  let popupTimer: ReturnType<typeof setTimeout> | null = null;
  const findObjective = (objectiveId: string) =>
    metadataStore.objectives.find((o) => o.id === objectiveId);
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
  const cancelPendingJump = () => {
    if (popupTimer !== null) clearTimeout(popupTimer);
    popupTimer = null;
  };
  const isOnCurrentMap = (mapIds: string[]) => {
    const currentMapIds = resolveSelectedMapIds(
      preferencesStore.getTaskMapView,
      metadataStore.mapsWithSvg ?? []
    );
    return mapIds.some((mapId) => currentMapIds.includes(mapId));
  };
  /** Unlisted markers can still open locally. A map listing alone cannot place a marker. */
  const findJumpTarget = (objectiveId: string): { mapId?: string } | null => {
    const objective = findObjective(objectiveId);
    if (!objective) return {};
    const drawableMapIds = getDrawableObjectiveMapIds(
      objective,
      metadataStore.objectiveMaps,
      metadataStore.objectiveGPS
    );
    if (!drawableMapIds.length) {
      return getObjectiveMapId(objective, metadataStore.objectiveMaps) ? null : {};
    }
    if (isOnCurrentMap(drawableMapIds)) return {};
    return { mapId: drawableMapIds[0] };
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
    cancelPendingJump();
    const target = findJumpTarget(objectiveId);
    if (!target) return;
    if (target.mapId) {
      await showTaskMap(target.mapId, requestId);
      if (!isCurrentJump(requestId)) return;
    }
    openObjectivePopup(objectiveId, requestId);
  };
  const cleanup = () => {
    isMounted.value = false;
    cancelPendingJump();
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
