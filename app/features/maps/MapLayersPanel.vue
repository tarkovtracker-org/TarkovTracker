<template>
  <div
    class="bg-surface-850 border-line-subtle sticky top-0 z-1 mb-1 flex h-9 items-center border-b"
  >
    <button
      type="button"
      role="checkbox"
      :aria-checked="state"
      data-testid="map-layers-all"
      class="focus-visible:ring-primary-400 hover:bg-state-hover flex min-h-8 w-full items-center gap-2 rounded-md px-1.5 text-left transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset"
      @click="emit('toggle-all')"
    >
      <MapCheckboxMark :state="state" />
      <span class="text-surface-50 text-xs font-semibold">{{ t('maps.layers.all') }}</span>
    </button>
  </div>
  <MapLayerList
    :groups="groups"
    :boss-spawns="bossSpawns"
    @toggle="emit('toggle', $event)"
    @toggle-group="emit('toggle-group', $event)"
  >
    <template #after-tasks>
      <MapStoryLayerControls
        :selected-id="selectedStoryId"
        @locate="emit('locate-story', $event)"
      />
    </template>
  </MapLayerList>
</template>
<script setup lang="ts">
  import MapCheckboxMark from '@/features/maps/MapCheckboxMark.vue';
  import MapLayerList from '@/features/maps/MapLayerList.vue';
  import MapStoryLayerControls from '@/features/maps/MapStoryLayerControls.vue';
  import type {
    MapLayerGroup,
    MapLayerGroupState,
    MapLayerItem,
  } from '@/features/maps/utils/mapLayerGroups';
  import type { MapBossSpawn } from '@/types/tarkov';
  /**
   * The rail's Layers view: one checkbox for every layer of the map, then each marker type. The
   * checkbox only reports what is shown until it is pressed.
   */
  defineProps<{
    groups: MapLayerGroup[];
    /** All, some or none of the map's layers are shown, storyline steps included. */
    state: MapLayerGroupState;
    bossSpawns?: MapBossSpawn[];
    selectedStoryId?: string | null;
  }>();
  const emit = defineEmits<{
    'locate-story': [id: string];
    toggle: [item: MapLayerItem];
    'toggle-group': [group: MapLayerGroup];
    'toggle-all': [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
