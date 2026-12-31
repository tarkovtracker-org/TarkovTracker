<template>
  <AppTooltip :text="t('maps.tooltips.drag_to_resize')" :content="{ side: 'top' }">
    <div
      ref="resizeHandleRef"
      role="separator"
      aria-orientation="horizontal"
      data-testid="map-resize-handle"
      :aria-label="t('page.tasks.map.resize_handle')"
      :aria-description="t('maps.tooltips.drag_to_resize')"
      :aria-valuemin="mapHeightMin"
      :aria-valuemax="mapHeightMax"
      :aria-valuenow="isCollapsed ? 0 : mapHeight"
      :aria-valuetext="valueText"
      tabindex="0"
      class="group focus-visible:ring-primary-400 hover:bg-state-hover flex min-h-7 w-full cursor-ns-resize touch-none items-center justify-center gap-2 rounded-md transition-colors select-none focus:outline-none focus-visible:ring-2 pointer-coarse:min-h-11"
      :class="{
        'bg-state-pressed': isResizing,
        'bg-surface-900/50 border-line-subtle min-h-11 border': isCollapsed,
      }"
      @pointerdown="startResize"
      @dblclick="resetHeight"
      @keydown="onResizeKeydown"
    >
      <span
        class="flex h-5 items-center justify-center rounded-full border px-3 transition-colors"
        :class="
          isResizing
            ? 'border-primary-400 bg-primary-500/20 text-primary-200'
            : 'border-line bg-surface-800 text-surface-300 group-hover:border-primary-400 group-hover:text-primary-300 group-focus-visible:border-primary-400'
        "
        aria-hidden="true"
      >
        <UIcon
          :name="isCollapsed ? 'i-mdi-chevron-down' : 'i-mdi-drag-horizontal'"
          class="size-5"
        />
      </span>
      <span v-if="isCollapsed" class="text-surface-200 text-xs font-medium">
        {{ t('page.tasks.map.map_hidden_hint') }}
      </span>
    </div>
  </AppTooltip>
</template>
<script setup lang="ts">
  import type { UseMapResizeReturn } from '@/composables/useMapResize';
  /**
   * The bar under the Tasks map that resizes, hides and reopens it. It stays in place while the map
   * is hidden, so the same control always brings the map back.
   */
  const props = defineProps<{ resize: UseMapResizeReturn }>();
  const { t } = useI18n({ useScope: 'global' });
  // The page keeps one resize state across collapse and fullscreen; the handle element binds here.
  const {
    mapHeight,
    mapHeightMax,
    mapHeightMin,
    resizeHandleRef,
    isResizing,
    isCollapsed,
    startResize,
    onResizeKeydown,
    resetHeight,
  } = props.resize;
  const valueText = computed(() =>
    isCollapsed.value
      ? t('page.tasks.map.map_hidden')
      : t('page.tasks.map.map_height', { height: Math.round(mapHeight.value) })
  );
</script>
