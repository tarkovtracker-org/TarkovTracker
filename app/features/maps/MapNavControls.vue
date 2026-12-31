<template>
  <div
    class="bg-surface-850/95 border-line flex flex-col overflow-hidden rounded-md border shadow-lg"
    role="group"
    :aria-label="t('maps.nav_label')"
    data-testid="map-nav-controls"
  >
    <MapNavButton
      data-testid="map-zoom-in"
      :label="t('maps.tooltips.zoom_in')"
      icon="i-mdi-plus"
      shortcut="E"
      :disabled="!canZoomIn"
      @click="emit('zoom-in')"
    />
    <MapNavButton
      data-testid="map-zoom-out"
      :label="t('maps.tooltips.zoom_out')"
      icon="i-mdi-minus"
      shortcut="Q"
      :disabled="!canZoomOut"
      @click="emit('zoom-out')"
    />
    <div class="border-line-subtle mx-1 border-t" />
    <MapNavButton
      data-testid="map-reset-view"
      :label="t('maps.tooltips.reset_view')"
      icon="i-mdi-restore"
      shortcut="R"
      @click="emit('reset')"
    />
    <template v-if="showFullscreen">
      <div class="border-line-subtle mx-1 border-t" />
      <MapNavButton
        data-testid="map-fullscreen-toggle"
        :label="fullscreenLabel"
        :icon="isFullscreen ? 'i-mdi-fullscreen-exit' : 'i-mdi-fullscreen'"
        @click="emit('toggle-fullscreen')"
      />
    </template>
    <div class="border-line-subtle mx-1 border-t" />
    <slot />
  </div>
</template>
<script setup lang="ts">
  import MapNavButton from '@/features/maps/MapNavButton.vue';
  /** Zoom, reset and full screen in the bottom-right corner; the slot adds the controls help. */
  const props = defineProps<{
    canZoomIn: boolean;
    canZoomOut: boolean;
    showFullscreen: boolean;
    isFullscreen: boolean;
  }>();
  const emit = defineEmits<{
    'zoom-in': [];
    'zoom-out': [];
    reset: [];
    'toggle-fullscreen': [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const fullscreenLabel = computed(() =>
    props.isFullscreen ? t('maps.tooltips.exit_fullscreen') : t('maps.tooltips.open_fullscreen')
  );
</script>
