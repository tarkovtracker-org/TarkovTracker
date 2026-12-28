<template>
  <div
    class="bg-surface-850/95 border-line-subtle pointer-events-auto flex shrink-0 flex-col gap-0.5 rounded-lg border p-1 shadow-lg @max-[30rem]:flex-row"
    role="group"
    :aria-label="t('maps.rail.label')"
    data-testid="map-rail"
  >
    <button
      v-for="entry in entries"
      :key="entry.view"
      type="button"
      :data-testid="`map-${entry.view}-toggle`"
      :data-map-panel-toggle="entry.view"
      :aria-expanded="active === entry.view"
      :aria-controls="active === entry.view ? panelId : undefined"
      class="focus-visible:ring-primary-400 flex min-h-9 items-center gap-1.5 rounded-md px-2 text-left text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 @max-[30rem]:gap-1 @max-[30rem]:px-1.5"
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
        v-if="entry.badge"
        :data-testid="entry.badgeTestId"
        class="bg-surface-700 text-surface-200 rounded-full px-1.5 text-[10px] leading-4 font-medium tabular-nums"
        :class="entry.badgeClass"
        :title="entry.badgeLabel"
      >
        <span aria-hidden="true">{{ entry.badge }}</span>
        <span class="sr-only">{{ entry.badgeLabel }}</span>
      </span>
    </button>
  </div>
</template>
<script setup lang="ts">
  import type { MapRailView } from '@/features/maps/composables/useMapPanels';
  /** The left rail while minimized: one labeled button per panel, and the marks each one hides. */
  const props = defineProps<{
    active: MapRailView | null;
    panelId: string;
    /** Quests drawn on the map; null leaves the Quests button out. */
    quests: { shown: number; total: number } | null;
    hiddenLayers: number;
    hasLayers: boolean;
  }>();
  const emit = defineEmits<{ toggle: [view: MapRailView] }>();
  const { t } = useI18n({ useScope: 'global' });
  const questEntries = computed(() => {
    if (!props.quests) return [];
    const { shown, total } = props.quests;
    return [
      {
        view: 'quests' as const,
        label: t('maps.rail.quests'),
        icon: 'i-mdi-format-list-checks',
        badge: `${shown}/${total}`,
        badgeLabel: t('maps.panel.shown_count', { shown, total }),
        badgeTestId: 'map-quests-count',
        badgeClass: '',
      },
    ];
  });
  const layerEntries = computed(() => {
    if (!props.hasLayers) return [];
    const hidden = props.hiddenLayers;
    return [
      {
        view: 'layers' as const,
        label: t('maps.layers.title'),
        icon: 'i-mdi-layers-outline',
        badge: hidden > 0 ? t('maps.layers.hidden_count', { count: hidden }) : '',
        badgeLabel: t('maps.layers.hidden_count', { count: hidden }),
        badgeTestId: 'map-layers-hidden-count',
        // Small maps keep every map button on two rows; the open panel still lists hidden layers.
        badgeClass: '@max-[30rem]:hidden',
      },
    ];
  });
  const entries = computed(() => [...questEntries.value, ...layerEntries.value]);
</script>
