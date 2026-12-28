<template>
  <MapSidePanel :title="title" :data-testid="`map-${view}-panel`" @close="emit('close')">
    <div
      ref="scroller"
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
      @scroll.passive="rememberScroll"
    >
      <slot v-if="view === 'quests'" name="quests" />
      <slot v-else name="layers" />
    </div>
    <slot v-if="view === 'layers'" name="layers-footer" />
  </MapSidePanel>
</template>
<script setup lang="ts">
  import MapSidePanel from '@/features/maps/MapSidePanel.vue';
  import type { MapRailView } from '@/features/maps/composables/useMapPanels';
  const props = defineProps<{ view: MapRailView }>();
  const emit = defineEmits<{ close: [] }>();
  /** Scroll offset per view, owned by the map so closing the rail does not lose it. */
  const scrollOffsets = defineModel<Record<MapRailView, number>>('scrollOffsets', {
    required: true,
  });
  const { t } = useI18n({ useScope: 'global' });
  const scroller = useTemplateRef<HTMLElement>('scroller');
  const title = computed(() =>
    props.view === 'quests' ? t('page.tasks.map.raid_plan.title') : t('maps.layers.title')
  );
  const rememberScroll = () => {
    if (scroller.value) scrollOffsets.value[props.view] = scroller.value.scrollTop;
  };
  // Runs after the new view is in the page, and before a scroll event can report its reset offset.
  watch(
    () => props.view,
    (view) => {
      if (scroller.value) scroller.value.scrollTop = scrollOffsets.value[view];
    },
    { flush: 'post' }
  );
  onMounted(() => {
    if (scroller.value) scroller.value.scrollTop = scrollOffsets.value[props.view];
  });
</script>
