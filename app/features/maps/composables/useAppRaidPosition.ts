import { useRaidMapNavigation } from '@/features/maps/composables/useRaidMapNavigation';
import {
  useRaidPosition,
  type RaidPositionSession,
} from '@/features/maps/composables/useRaidPosition';
import { useRaidScreenshotHandoff } from '@/features/maps/composables/useRaidScreenshotHandoff';
import { resolveRaidMap } from '@/features/maps/utils/raidMapFollow';
import { useEftLogLiveSyncStore } from '@/stores/useEftLogLiveSyncStore';
import { useMetadataStore } from '@/stores/useMetadata';
const key = Symbol('app-raid-position');
export function provideAppRaidPosition() {
  const liveLogs = useEftLogLiveSyncStore();
  const metadata = useMetadataStore();
  const confirmedMapId = computed(() => {
    const location = liveLogs.currentRaid?.location;
    return location ? resolveRaidMap(location, metadata.maps, metadata.mapsWithSvg) : undefined;
  });
  const confirmedMapName = computed(
    () => metadata.maps.find((map) => map.id === confirmedMapId.value)?.name ?? null
  );
  const session = { ...useRaidPosition(), confirmedMapId, confirmedMapName };
  provide(key, session);
  watch(
    () => liveLogs.currentRaid?.startedAt,
    (startedAt) => {
      if (startedAt === undefined) session.resetPosition();
      else session.startRaidAt(startedAt);
    },
    { flush: 'sync' }
  );
  watch(() => metadata.currentGameMode, session.resetPosition, { flush: 'sync' });
  const supabase = useNuxtApp().$supabase;
  watch(() => supabase?.user.id, session.resetPosition, { flush: 'sync' });
  const router = useRouter();
  const prepareDashboardNavigation = useRaidScreenshotHandoff(router, session, metadata, supabase);
  useRaidMapNavigation(router, session, () => liveLogs.currentRaid, prepareDashboardNavigation);
  return session;
}
export function useOptionalAppRaidPosition() {
  return inject<RaidPositionSession | undefined>(key, undefined);
}
export function useAppRaidPosition() {
  const session = inject<RaidPositionSession>(key);
  if (!session) throw new Error('Raid position requires the app shell');
  return session;
}
