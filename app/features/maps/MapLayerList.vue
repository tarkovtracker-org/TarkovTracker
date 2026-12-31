<template>
  <div class="space-y-1">
    <template v-for="group in groups" :key="group.key">
      <MapLayerRows v-if="group.standalone" :items="group.items" @toggle="emit('toggle', $event)" />
      <MapLayerGroupSection
        v-else
        :group="group"
        :collapsed="isCollapsed(group.key)"
        @toggle-collapsed="toggleSection"
        @toggle-group="emit('toggle-group', $event)"
      >
        <MapLayerRows
          :items="group.items"
          :boss-spawns="bossSpawns"
          @toggle="emit('toggle', $event)"
        />
      </MapLayerGroupSection>
      <slot v-if="group.key === 'tasks'" name="after-tasks" />
    </template>
  </div>
</template>
<script setup lang="ts">
  import { useCollapsedMapSections } from '@/features/maps/composables/useCollapsedMapSections';
  import MapLayerGroupSection from '@/features/maps/MapLayerGroupSection.vue';
  import MapLayerRows from '@/features/maps/MapLayerRows.vue';
  import type { MapLayerGroup, MapLayerItem } from '@/features/maps/utils/mapLayerGroups';
  import type { MapBossSpawn } from '@/types/tarkov';
  /** Layers list: each group and row is a checkbox that shows or hides one marker type. */
  defineProps<{ groups: MapLayerGroup[]; bossSpawns?: MapBossSpawn[] }>();
  const emit = defineEmits<{
    toggle: [item: MapLayerItem];
    'toggle-group': [group: MapLayerGroup];
  }>();
  const { isCollapsed, toggleSection } = useCollapsedMapSections('map_layer_groups_collapsed');
</script>
