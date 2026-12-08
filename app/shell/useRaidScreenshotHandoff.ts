import {
  isRaidScreenshotHandoffFresh,
  saveRaidScreenshotHandoff,
  takeRaidScreenshotHandoff,
} from '@/features/maps/utils/raidScreenshotHandoff';
import { getQueryString } from '@/utils/routeHelpers';
import { resolveTaskRouteView } from '@/utils/taskRouteView';
import type { useRaidPosition } from '@/features/maps/composables/useRaidPosition';
import type { RaidScreenshotHandoff } from '@/features/maps/utils/raidScreenshotHandoff';
import type { useMetadataStore } from '@/stores/useMetadata';
import type { SupabasePlugin } from '@/types/supabase-plugin';
import type { Router } from 'vue-router';
type HandoffSession = Pick<
  ReturnType<typeof useRaidPosition>,
  'status' | 'autoSwitchMode' | 'position' | 'restoreScreenshotAt' | 'captureScreenshotProof'
>;
export function useRaidScreenshotHandoff(
  router: Router,
  session: HandoffSession,
  metadata: Pick<ReturnType<typeof useMetadataStore>, 'currentGameMode' | 'hasInitialized'>,
  supabase: Pick<SupabasePlugin, 'sessionHydrated' | 'user'> | undefined
) {
  const readOwner = () => supabase?.user?.id ?? null;
  let pending = takeRaidScreenshotHandoff();
  function onMatchingMap(handoff: RaidScreenshotHandoff) {
    const route = router.currentRoute.value;
    return (
      resolveTaskRouteView(route.path) === 'maps' &&
      getQueryString(route.query.map) === handoff.mapId
    );
  }
  function matchesScope(handoff: RaidScreenshotHandoff) {
    return (
      supabase?.sessionHydrated === true &&
      onMatchingMap(handoff) &&
      readOwner() === handoff.ownerId &&
      metadata.currentGameMode === handoff.gameMode
    );
  }
  function allowedToRestore(handoff: RaidScreenshotHandoff) {
    return (
      matchesScope(handoff) &&
      session.autoSwitchMode.value === 'screenshot' &&
      isRaidScreenshotHandoffFresh(handoff)
    );
  }
  const readyToRestore = computed(
    () =>
      supabase?.sessionHydrated === true &&
      metadata.hasInitialized &&
      session.status.value === 'watching'
  );
  watch(
    readyToRestore,
    (ready) => {
      if (!ready || !pending) return;
      const handoff = pending;
      pending = undefined;
      const ownsHandoff = () => allowedToRestore(handoff);
      if (ownsHandoff()) void session.restoreScreenshotAt(handoff, ownsHandoff);
    },
    { immediate: true }
  );
  function currentOwner() {
    return supabase?.sessionHydrated ? readOwner() : undefined;
  }
  function screenshotForHandoff() {
    if (session.autoSwitchMode.value === 'screenshot') return session.position.value;
  }
  return async (mapId: string) => {
    const point = screenshotForHandoff();
    const ownerId = currentOwner();
    if (!point || ownerId === undefined) return;
    const gameMode = metadata.currentGameMode;
    const proof = await session.captureScreenshotProof(point);
    const stillOwned = () => currentOwner() === ownerId && metadata.currentGameMode === gameMode;
    if (!proof || session.position.value !== point || !stillOwned()) return;
    return saveRaidScreenshotHandoff({
      mapId,
      capturedAt: point.capturedAt,
      proof,
      gameMode,
      ownerId,
      createdAt: Date.now(),
    });
  };
}
