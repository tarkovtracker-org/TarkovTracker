import type { RaidPositionWatcherStatus } from '@/features/maps/composables/useRaidPosition';
import type { EftLogLiveSyncStatus } from '@/stores/useEftLogLiveSyncStore';
type RaidStatus = EftLogLiveSyncStatus | RaidPositionWatcherStatus | 'unsupported';
/** The shared "watching" label reads "Live"; screenshot positions are not live. */
export function raidStatusLabelKey(status: RaidStatus) {
  return status === 'watching'
    ? 'maps.raid_position.status_watching'
    : `app_bar.log_sync.status.${status}`;
}
