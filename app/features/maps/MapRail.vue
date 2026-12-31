<template>
  <div
    class="bg-surface-850/95 border-line-subtle pointer-events-auto flex min-h-0 max-w-full flex-col rounded-lg border p-1.5 shadow-lg @max-[30rem]:flex-row"
    role="group"
    :aria-label="t('maps.rail.label')"
    data-testid="map-rail"
  >
    <template v-for="entry in entries" :key="entry.view">
      <button
        type="button"
        :data-testid="`map-${entry.view}-toggle`"
        :data-map-panel-toggle="entry.view"
        :aria-expanded="active === entry.view"
        :aria-controls="active === entry.view ? `${panelId}-${entry.view}` : undefined"
        class="focus-visible:ring-primary-400 flex min-h-9 shrink-0 items-center gap-1.5 rounded-md px-2 text-left text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset @max-[30rem]:gap-1 @max-[30rem]:px-1.5"
        :class="
          active === entry.view
            ? 'bg-primary-500/15 text-primary-100 light:text-primary-900'
            : 'text-surface-200 hover:text-surface-50 hover:bg-state-hover'
        "
        @click="emit('toggle', entry.view)"
      >
        <UIcon :name="entry.icon" class="size-4 shrink-0" aria-hidden="true" />
        <span class="flex-1 whitespace-nowrap">{{ entry.label }}</span>
        <span
          :data-testid="`map-${entry.view}-count`"
          class="bg-surface-700 text-surface-200 rounded-full px-1.5 text-xs leading-4 font-medium tabular-nums"
          :class="entry.badgeClass"
          :title="entry.badgeLabel"
        >
          <span aria-hidden="true">{{ entry.badge }}</span>
          <span class="sr-only">{{ entry.badgeLabel }}</span>
        </span>
        <UIcon
          name="i-mdi-chevron-down"
          class="size-4 shrink-0 transition-transform motion-reduce:transition-none @max-[30rem]:hidden"
          :class="{ 'rotate-180': active === entry.view }"
          aria-hidden="true"
        />
      </button>
      <MapRailPanel
        :id="`${panelId}-${entry.view}`"
        v-model:scroll-offset="scrollOffsets[entry.view]"
        :open="active === entry.view"
        :replaced="active !== null && active !== entry.view"
        :title="entry.panelTitle"
        :data-testid="`map-${entry.view}-panel`"
        @close="emit('close')"
      >
        <slot :name="entry.view" />
      </MapRailPanel>
    </template>
  </div>
</template>
<script setup lang="ts">
  import MapRailPanel from '@/features/maps/MapRailPanel.vue';
  import type { MapRailView } from '@/features/maps/composables/useMapPanels';
  type MapRailCount = { shown: number; total: number };
  /**
   * The left rail: Quests and Layers, each opening down and to the right inside the rail so the map and
   * the other controls stay where they are.
   */
  const props = defineProps<{
    active: MapRailView | null;
    panelId: string;
    /** Quests drawn on the map; null leaves the Quests section out. */
    quests: MapRailCount | null;
    /** Marker types drawn on the map. */
    layers: MapRailCount;
  }>();
  const emit = defineEmits<{ toggle: [view: MapRailView]; close: [] }>();
  /** Scroll offset per view, owned by the map so closing a section does not lose it. */
  const scrollOffsets = defineModel<Record<MapRailView, number>>('scrollOffsets', {
    required: true,
  });
  const { t } = useI18n({ useScope: 'global' });
  const countBadge = ({ shown, total }: MapRailCount) => ({
    badge: shown === total ? String(total) : `${shown}/${total}`,
    badgeLabel: t('maps.panel.shown_count', { shown, total }),
  });
  const questEntries = computed(() =>
    props.quests
      ? [
          {
            view: 'quests' as const,
            label: t('maps.rail.quests'),
            panelTitle: t('page.tasks.map.raid_plan.title'),
            icon: 'i-mdi-format-list-checks',
            badgeClass: '',
            ...countBadge(props.quests),
          },
        ]
      : []
  );
  const layerEntry = computed(() => ({
    view: 'layers' as const,
    label: t('maps.layers.title'),
    panelTitle: t('maps.layers.title'),
    icon: 'i-mdi-layers-outline',
    // Small maps keep every map button on two rows; the open list still shows what is hidden.
    badgeClass: '@max-[30rem]:hidden',
    ...countBadge(props.layers),
  }));
  const entries = computed(() => [...questEntries.value, layerEntry.value]);
</script>
