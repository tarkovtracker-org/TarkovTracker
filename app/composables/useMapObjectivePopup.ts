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
  let jumpToMapTimeoutId: ReturnType<typeof setTimeout> | null = null;
  const popupActivateTimers = ref<ReturnType<typeof setTimeout>[]>([]);
  const clearPopupActivateTimers = () => {
    popupActivateTimers.value.forEach((timerId) => {
      clearTimeout(timerId);
    });
    popupActivateTimers.value = [];
  };
  const findObjective = (objectiveId: string) =>
    metadataStore.objectives.find((o) => o.id === objectiveId);
  const activateObjectivePopupWithRetry = (objectiveId: string) => {
    clearPopupActivateTimers();
    let attempts = 1;
    const tryActivate = () => {
      const success = leafletMapRef.value?.activateObjectivePopup(objectiveId, { zoom: true });
      if (success) return;
      if (attempts >= POPUP_ACTIVATE_MAX_ATTEMPTS) {
        logger.warn(
          `[Tasks] Failed to activate popup for objective ${objectiveId} after ${attempts} attempts`
        );
        clearPopupActivateTimers();
        return;
      }
      attempts += 1;
      const timerId = setTimeout(tryActivate, POPUP_ACTIVATE_RETRY_DELAY);
      popupActivateTimers.value.push(timerId);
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
  const clearJumpTimeout = () => {
    if (!jumpToMapTimeoutId) return;
    clearTimeout(jumpToMapTimeoutId);
    jumpToMapTimeoutId = null;
  };
  const getCurrentMapIds = (): string[] =>
    resolveSelectedMapIds(preferencesStore.getTaskMapView, metadataStore.mapsWithSvg ?? []);
  const resolveTargetMapId = (objectiveId: string, currentMapIds: string[]): string | null => {
    const objective = findObjective(objectiveId);
    if (!objective) return null;
    const drawableMapIds = getDrawableObjectiveMapIds(
      objective,
      metadataStore.objectiveMaps,
      metadataStore.objectiveGPS
    );
    if (drawableMapIds.some((mapId) => currentMapIds.includes(mapId))) return null;
    return drawableMapIds[0] ?? getObjectiveMapId(objective, metadataStore.objectiveMaps);
  };
  /** The objective's map when none of its drawable locations belong to the map already on screen. */
  const findMapToShow = (objectiveId: string): string | null => {
    const currentMapIds = getCurrentMapIds();
    const targetMapId = resolveTargetMapId(objectiveId, currentMapIds);
    return targetMapId && !currentMapIds.includes(targetMapId) ? targetMapId : null;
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
    jumpToMapTimeoutId = setTimeout(() => {
      jumpToMapTimeoutId = null;
      if (isCurrentJump(requestId)) activateObjectivePopupWithRetry(objectiveId);
    }, SCROLL_TO_MAP_POPUP_DELAY);
  };
  const jumpToMapObjective = async (objectiveId: string) => {
    const requestId = (mapJumpRequestId += 1);
    clearJumpTimeout();
    const mapId = findMapToShow(objectiveId);
    if (mapId) {
      await showTaskMap(mapId, requestId);
      if (!isCurrentJump(requestId)) return;
    }
    openObjectivePopup(objectiveId, requestId);
  };
  const cleanup = () => {
    isMounted.value = false;
    clearJumpTimeout();
    clearPopupActivateTimers();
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
