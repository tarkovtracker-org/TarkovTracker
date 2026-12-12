<template>
  <div class="space-y-3">
    <section
      v-for="group in groups"
      :key="group.key"
      role="group"
      :aria-labelledby="`${id}-${group.key}`"
      :data-layer-group="group.key"
    >
      <div class="flex items-center gap-2 pr-2">
        <button
          type="button"
          role="checkbox"
          :aria-checked="getLayerGroupState(group)"
          class="focus-visible:ring-primary-500 hover:bg-state-hover flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset"
          @click="emit('toggle-group', group)"
        >
          <MapCheckboxMark :state="getLayerGroupState(group)" />
          <span
            :id="`${id}-${group.key}`"
            class="text-surface-300 text-[11px] font-semibold tracking-wide uppercase"
          >
            {{ group.label }}
          </span>
        </button>
        <span class="text-surface-400 shrink-0 text-[11px] tabular-nums">
          <span aria-hidden="true">{{ countVisibleLayers(group) }}/{{ group.items.length }}</span>
          <span class="sr-only">
            {{
              t('maps.panel.shown_count', {
                shown: countVisibleLayers(group),
                total: group.items.length,
              })
            }}
          </span>
        </span>
      </div>
      <div class="pl-4">
        <MapLayerRow
          v-for="item in group.items"
          :key="item.key"
          :item="item"
          @toggle="emit('toggle', $event)"
        >
          <template v-if="item.key === 'bosses' && bossSpawns?.length" #trailing>
            <UPopover arrow :content="{ side: 'left', align: 'start', sideOffset: 8 }">
              <button
                type="button"
                data-testid="map-boss-spawn-info"
                :aria-label="t('maps.boss_spawns.show_chances')"
                class="focus-visible:ring-primary-500 text-surface-300 hover:text-surface-100 mr-1 flex size-7 shrink-0 items-center justify-center rounded-md transition-colors focus:outline-hidden focus-visible:ring-2"
              >
                <UIcon name="i-mdi-information-outline" class="size-4" />
              </button>
              <template #content>
                <div class="w-64 max-w-[calc(100vw-2rem)] p-3 text-xs leading-snug">
                  <MapBossSpawnDetails :bosses="bossSpawns" expandable />
                </div>
              </template>
            </UPopover>
          </template>
        </MapLayerRow>
      </div>
    </section>
  </div>
</template>
<script setup lang="ts">
  import MapBossSpawnDetails from '@/features/maps/MapBossSpawnDetails.vue';
  import MapCheckboxMark from '@/features/maps/MapCheckboxMark.vue';
  import MapLayerRow from '@/features/maps/MapLayerRow.vue';
  import {
    countVisibleLayers,
    getLayerGroupState,
    type MapLayerGroup,
    type MapLayerItem,
  } from '@/features/maps/utils/mapLayerGroups';
  import type { MapBossSpawn } from '@/types/tarkov';
  /** Layers tab: each group and row is a checkbox that shows or hides one marker type. */
  defineProps<{ groups: MapLayerGroup[]; bossSpawns?: MapBossSpawn[] }>();
  const emit = defineEmits<{
    toggle: [item: MapLayerItem];
    'toggle-group': [group: MapLayerGroup];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const id = `map-layer-list-${useId()}`;
</script>
