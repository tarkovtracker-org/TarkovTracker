import { useDocumentVisibility, useStorage } from '@vueuse/core';
import { raidMapTrigger, type RaidMapFollowMode } from '@/features/maps/utils/raidMapFollow';
import { logger } from '@/utils/logger';
import { getQueryString, queueQueryWrite } from '@/utils/routeHelpers';
import { STORAGE_KEYS } from '@/utils/storageKeys';
import { resolveTaskRouteView, TASK_ROUTE_PATHS } from '@/utils/taskRouteView';
import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
import type { EftLiveRaid } from '@/utils/eft-logs/raid';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
type RaidMapSession = Pick<
  RaidPositionSession,
  'autoSwitchMode' | 'confirmedMapId' | 'position' | 'consumeMapTrigger'
>;
function openRaidMap(router: Router, route: RouteLocationNormalizedLoaded, map: string) {
  const path = TASK_ROUTE_PATHS.maps;
  if (resolveTaskRouteView(route.path) !== 'maps') return router.push({ path, query: { map } });
  if (getQueryString(route.query.map) === map) return;
  return router.replace({ path, query: { ...route.query, map }, hash: route.hash });
}
function allowsRaidNavigation(path: string, mode: RaidMapFollowMode) {
  // Visibility, not focus: the tracker can be visible on a second monitor during play.
  if (document.hidden) return false;
  if (mode === 'screenshot') return true;
  return path === '/' || resolveTaskRouteView(path) === 'maps';
}
export function useRaidMapNavigation(
  router: Router,
  session: RaidMapSession,
  activeRaid: () => EftLiveRaid | null,
  prepareMapEntry?: (mapId: string) => Promise<(() => void) | undefined>
) {
  const mapPanelExpanded = useStorage(STORAGE_KEYS.tasksMapPanelExpanded, true, undefined, {
    writeDefaults: false,
  });
  const mapId = computed(() => session.confirmedMapId?.value);
  // Enabling screenshot mode waits for the next capture, not one already on the marker.
  let captureBeforeOptIn: number | undefined;
  watch(
    session.autoSwitchMode,
    () => {
      captureBeforeOptIn = session.position.value?.capturedAt;
    },
    { flush: 'sync' }
  );
  const trigger = computed(() => {
    const raid = activeRaid();
    if (!raid) return null;
    const time = session.position.value?.capturedAt;
    const captureTime = time === captureBeforeOptIn ? undefined : time;
    return raidMapTrigger(session.autoSwitchMode.value, raid, captureTime);
  });
  async function revealRaidMap(
    route: RouteLocationNormalizedLoaded,
    id: string,
    stillCurrent: () => boolean
  ) {
    // Navigation into Maps can replace the document to protect screenshot privacy.
    const clearHandoff =
      resolveTaskRouteView(route.path) === 'maps' ? undefined : await prepareMapEntry?.(id);
    if (!stillCurrent()) {
      clearHandoff?.();
      return false;
    }
    mapPanelExpanded.value = true;
    const failure = await openRaidMap(router, route, id);
    if (!failure) clearHandoff?.();
    return true;
  }
  // The game often covers the browser, which hides the tab. An event that lands then waits for the
  // tab to be seen again, and is dropped if the raid or its latest event has moved on.
  let waitingEvent: string | null = null;
  /** The event this tab claimed but could not act on before it was hidden. */
  let claimedEvent: string | null = null;
  function holdIfHidden(event: string) {
    if (!document.hidden || event !== trigger.value) return;
    waitingEvent = event;
    claimedEvent = event;
  }
  function claimEvent(event: string) {
    const isClaimed = claimedEvent === event;
    claimedEvent = null;
    return isClaimed || session.consumeMapTrigger(event);
  }
  function enqueueNavigation(path: string, expectedTrigger: string, targetMapId: string) {
    const stillCurrent = () =>
      router.currentRoute.value.path === path &&
      trigger.value === expectedTrigger &&
      mapId.value === targetMapId &&
      allowsRaidNavigation(path, session.autoSwitchMode.value);
    void queueQueryWrite(async () => {
      const opened =
        stillCurrent() &&
        (await revealRaidMap(router.currentRoute.value, targetMapId, stillCurrent));
      if (!opened) holdIfHidden(expectedTrigger);
    }).catch((error) => logger.error('[Raid map] Failed to open the active map:', error));
  }
  function navigateIfAllowed(event: string, id: string) {
    const { path } = router.currentRoute.value;
    if (allowsRaidNavigation(path, session.autoSwitchMode.value) && claimEvent(event)) {
      enqueueNavigation(path, event, id);
    }
  }
  watch(
    [trigger, mapId],
    ([event, id]) => {
      waitingEvent = document.hidden ? event : null;
      if (!event || !id) return;
      navigateIfAllowed(event, id);
    },
    { flush: 'post' }
  );
  const visibility = useDocumentVisibility();
  watch(visibility, (state) => {
    if (state !== 'visible' || !waitingEvent) return;
    const event = waitingEvent;
    waitingEvent = null;
    if (event === trigger.value && mapId.value) navigateIfAllowed(event, mapId.value);
  });
}
