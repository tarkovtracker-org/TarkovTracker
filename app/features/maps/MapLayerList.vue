<template>
  <div class="space-y-1.5">
    <MapLayerGroupSection
      v-for="group in groups"
      :key="group.key"
      :group="group"
      :collapsed="isCollapsed(group.key)"
      @toggle-collapsed="toggleSection"
      @toggle-group="emit('toggle-group', $event)"
    >
      <MapLayerRow
        v-for="item in group.items"
        :key="item.key"
        :item="item"
        @toggle="emit('toggle', $event)"
      >
        <template v-if="item.key === 'bosses' && bossSpawns?.length" #trailing>
          <MapBossSpawnInfo :bosses="bossSpawns" />
        </template>
      </MapLayerRow>
      <MapLayerGroupSection
        v-for="subgroup in group.subgroups"
        :key="subgroup.key"
        class="-ml-1.5"
        :group="subgroup"
        :collapsed="isCollapsed(subgroup.key)"
        @toggle-collapsed="toggleSection"
        @toggle-group="emit('toggle-group', $event)"
      >
        <MapLayerRow
          v-for="item in subgroup.items"
          :key="item.key"
          :item="item"
          @toggle="emit('toggle', $event)"
        />
      </MapLayerGroupSection>
    </MapLayerGroupSection>
  </div>
</template>
<script setup lang="ts">
  import { useCollapsedMapSections } from '@/features/maps/composables/useCollapsedMapSections';
  import MapBossSpawnInfo from '@/features/maps/MapBossSpawnInfo.vue';
  import MapLayerGroupSection from '@/features/maps/MapLayerGroupSection.vue';
  import MapLayerRow from '@/features/maps/MapLayerRow.vue';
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
