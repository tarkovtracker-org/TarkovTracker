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
import type { Router } from 'vue-router';
type HandoffSession = Pick<
  ReturnType<typeof useRaidPosition>,
  'status' | 'autoSwitchMode' | 'position' | 'restoreScreenshotAt'
>;
export function useRaidScreenshotHandoff(
  router: Router,
  session: HandoffSession,
  metadata: ReturnType<typeof useMetadataStore>
) {
  const supabase = useNuxtApp().$supabase;
  const readOwner = () => supabase?.user?.id ?? null;
  let pending = takeRaidScreenshotHandoff();
  const authReady = ref(false);
  if (pending) {
    onMounted(() => {
      void Promise.resolve(supabase?.ready()).then(
        () => (authReady.value = true),
        () => (pending = undefined)
      );
    });
  }
  function onMatchingMap(handoff: RaidScreenshotHandoff) {
    const route = router.currentRoute.value;
    return (
      resolveTaskRouteView(route.path) === 'maps' &&
      getQueryString(route.query.map) === handoff.mapId
    );
  }
  function matchesScope(handoff: RaidScreenshotHandoff) {
    return (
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
    () => authReady.value && metadata.hasInitialized && session.status.value === 'watching'
  );
  watch(readyToRestore, (ready) => {
    if (!ready || !pending) return;
    const handoff = pending;
    pending = undefined;
    const ownsHandoff = () => allowedToRestore(handoff);
    if (ownsHandoff()) void session.restoreScreenshotAt(handoff.capturedAt, ownsHandoff);
  });
  return (mapId: string) => {
    const capturedAt = session.position.value?.capturedAt;
    if (session.autoSwitchMode.value === 'screenshot' && capturedAt !== undefined) {
      return saveRaidScreenshotHandoff({
        mapId,
        capturedAt,
        gameMode: metadata.currentGameMode,
        ownerId: readOwner(),
        createdAt: Date.now(),
      });
    }
  };
}
