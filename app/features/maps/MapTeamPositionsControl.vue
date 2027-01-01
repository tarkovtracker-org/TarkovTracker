<template>
  <UPopover
    v-if="session?.members.value.length"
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
      <MapTeamPositionsPanel :session="session" :raid-position="raidPosition" />
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import {
    MAP_BUTTON_ACTIVE_CLASS,
    MAP_BUTTON_INACTIVE_CLASS,
  } from '@/features/maps/composables/useLeafletMapControls';
  import MapTeamPositionsPanel from '@/features/maps/MapTeamPositionsPanel.vue';
  import type { TeamMapPositionsSession } from '@/features/maps/composables/useAppTeamMapPositions';
  import type { RaidPositionSession } from '@/features/maps/composables/useRaidPosition';
  const { session, raidPosition } = defineProps<{
    session: TeamMapPositionsSession | undefined;
    raidPosition: Pick<RaidPositionSession, 'supported' | 'status'> | undefined;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const onOpenChange = (open: boolean) => {
    if (open) session?.recheck();
  };
</script>
