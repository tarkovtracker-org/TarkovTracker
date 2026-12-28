<template>
  <MapStoryLayerControls :selected-id="selectedStoryId" @locate="emit('locate-story', $event)" />
  <MapLayerList
    :groups="groups"
    :boss-spawns="bossSpawns"
    @toggle="emit('toggle', $event)"
    @toggle-group="emit('toggle-group', $event)"
  />
</template>
<script setup lang="ts">
  import MapLayerList from '@/features/maps/MapLayerList.vue';
  import MapStoryLayerControls from '@/features/maps/MapStoryLayerControls.vue';
  import type { MapLayerGroup, MapLayerItem } from '@/features/maps/utils/mapLayerGroups';
  import type { MapBossSpawn } from '@/types/tarkov';
  /** The rail's Layers view: storyline steps, then every marker type the map has. */
  defineProps<{
    groups: MapLayerGroup[];
    bossSpawns?: MapBossSpawn[];
    selectedStoryId?: string | null;
  }>();
  const emit = defineEmits<{
    'locate-story': [id: string];
    toggle: [item: MapLayerItem];
    'toggle-group': [group: MapLayerGroup];
  }>();
</script>
