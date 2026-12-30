<template>
  <UPopover arrow :content="{ side: 'right', align: 'start', sideOffset: 8 }">
    <button
      type="button"
      data-testid="map-boss-spawn-info"
      :aria-label="t('maps.boss_spawns.show_chances')"
      class="focus-visible:ring-primary-400 text-surface-300 hover:text-surface-100 flex size-7 shrink-0 items-center justify-center rounded-md transition-colors focus:outline-hidden focus-visible:ring-2 pointer-coarse:size-9"
    >
      <UIcon name="i-mdi-information-outline" class="size-4" />
    </button>
    <template #content>
      <div class="w-64 max-w-[calc(100vw-2rem)] p-3 text-xs leading-snug">
        <MapBossSpawnDetails :bosses="bosses" expandable />
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import MapBossSpawnDetails from '@/features/maps/MapBossSpawnDetails.vue';
  import type { MapBossSpawn } from '@/types/tarkov';
  /** Boss spawn chances, opened from the Boss Spawns row. */
  defineProps<{ bosses: MapBossSpawn[] }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
