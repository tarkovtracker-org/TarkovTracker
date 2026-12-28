<template>
  <UPopover
    v-if="session && members.length"
    arrow
    :content="{ align: 'end', side: 'bottom', sideOffset: 8 }"
    @update:open="onOpenChange"
  >
    <button
      type="button"
      data-testid="map-team-positions-toggle"
      :aria-label="t('maps.team_positions.title')"
      class="focus-visible:ring-primary-400 focus-visible:ring-offset-surface-850 flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2"
      :class="session.sharing.value ? MAP_BUTTON_ACTIVE_CLASS : MAP_BUTTON_INACTIVE_CLASS"
    >
      <UIcon name="i-mdi-account-group" class="size-4 shrink-0" />
      <span class="hidden whitespace-nowrap @min-[56rem]:inline">
        {{ t('maps.team_positions.title') }}
      </span>
    </button>
    <template #content>
      <div class="w-72 max-w-[calc(100vw-2rem)] space-y-3 p-3">
        <p class="text-surface-100 text-sm font-semibold">
          {{ t('maps.team_positions.title') }}
        </p>
        <div v-if="locked" data-testid="map-team-positions-locked" class="space-y-2">
          <p class="text-surface-300 text-xs">{{ t('maps.team_positions.locked') }}</p>
          <UButton color="primary" size="xs" to="/supporter" variant="soft">
            {{ t('maps.team_positions.locked_action') }}
          </UButton>
        </div>
        <p v-else class="text-surface-400 text-xs">{{ t('maps.team_positions.description') }}</p>
        <p v-if="notice" role="status" class="text-warning-400 text-xs">{{ notice }}</p>
        <USwitch
          v-if="canToggle"
          v-model="sharing"
          size="sm"
          :label="t('maps.team_positions.share')"
          :description="t('maps.team_positions.share_help')"
        />
        <p
          v-if="session.sharing.value"
          class="text-surface-300 flex items-center gap-2 text-xs"
          data-testid="map-team-positions-own-color"
        >
          <span
            class="size-3 shrink-0 rounded-full"
            :class="session.ownColor.value.swatch"
            aria-hidden="true"
          />
          {{ t('maps.team_positions.own_color') }}
        </p>
        <ul v-if="!locked" class="space-y-1.5" data-testid="map-team-positions-list">
          <li
            v-for="member in members"
            :key="member.id"
            class="flex items-center gap-2 text-xs"
            :class="member.point ? 'text-surface-100' : 'text-surface-400'"
          >
            <span
              class="size-3 shrink-0 rounded-full"
              :class="member.color.swatch"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1 truncate font-medium">{{ nameLabel(member) }}</span>
            <span class="text-surface-400 shrink-0 tabular-nums">{{ whereLabel(member) }}</span>
          </li>
        </ul>
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import {
    MAP_BUTTON_ACTIVE_CLASS,
    MAP_BUTTON_INACTIVE_CLASS,
  } from '@/features/maps/composables/useLeafletMapControls';
  import { useTeamPositionLabels } from '@/features/maps/composables/useTeamPositionLabels';
  import { useMetadataStore } from '@/stores/useMetadata';
  import type {
    TeamMapMember,
    TeamMapPositionsSession,
  } from '@/features/maps/composables/useAppTeamMapPositions';
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  const { session, raidPosition } = defineProps<{
    session: TeamMapPositionsSession | undefined;
    raidPosition: Pick<RaidPositionSession, 'supported' | 'status'> | undefined;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const { ageLabel, nameLabel } = useTeamPositionLabels();
  const metadata = useMetadataStore();
  const members = computed(() => session?.members.value ?? []);
  const locked = computed(() => session?.state.value === 'locked');
  const supported = computed(() => raidPosition?.supported.value === true);
  const sharing = computed({
    get: () => session?.sharing.value ?? false,
    set: (value) => session?.setSharing(value),
  });
  // Sharing stays reachable while locked only for someone who still has it on.
  const canToggle = computed(() => supported.value && (!locked.value || sharing.value));
  const needsFolder = computed(() => sharing.value && raidPosition?.status.value !== 'watching');
  const notice = computed(() => {
    if (locked.value) return null;
    if (session?.state.value === 'error') return t('maps.team_positions.connection_error');
    if (!supported.value) return t('maps.team_positions.view_only');
    return needsFolder.value ? t('maps.team_positions.connect_folder') : null;
  });
  const whereLabel = ({ point, ageMs }: TeamMapMember) => {
    if (!point) return t('maps.team_positions.no_position');
    const map = metadata.maps.find(({ id }) => id === point.mapId)?.name;
    return map ? `${map} · ${ageLabel(ageMs)}` : ageLabel(ageMs);
  };
  const onOpenChange = (open: boolean) => {
    if (open) session?.recheck();
  };
</script>
