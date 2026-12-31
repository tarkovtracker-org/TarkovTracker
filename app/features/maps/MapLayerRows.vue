<template>
  <MapLayerRow v-for="item in items" :key="item.key" :item="item" @toggle="emit('toggle', $event)">
    <template v-if="item.key === 'bosses' && bossSpawns?.length" #trailing>
      <MapBossSpawnInfo :bosses="bossSpawns" />
    </template>
  </MapLayerRow>
</template>
<script setup lang="ts">
  import MapBossSpawnInfo from '@/features/maps/MapBossSpawnInfo.vue';
  import MapLayerRow from '@/features/maps/MapLayerRow.vue';
  import type { MapLayerItem } from '@/features/maps/utils/mapLayerGroups';
  import type { MapBossSpawn } from '@/types/tarkov';
  /** The checkbox rows of one Layers group. */
  defineProps<{ items: MapLayerItem[]; bossSpawns?: MapBossSpawn[] }>();
  const emit = defineEmits<{ toggle: [item: MapLayerItem] }>();
</script>
