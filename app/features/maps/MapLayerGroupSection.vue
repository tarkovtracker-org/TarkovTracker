<template>
  <section role="group" :aria-labelledby="labelId" :data-layer-group="group.key">
    <div
      class="flex items-center border-b"
      :class="collapsed ? 'border-transparent' : 'border-line-strong'"
    >
      <button
        type="button"
        role="checkbox"
        :aria-checked="state"
        :data-layer-group-checkbox="group.key"
        class="focus-visible:ring-primary-400 hover:bg-state-hover flex min-h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 text-left transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset pointer-coarse:min-h-9"
        @click="emit('toggle-group', group)"
      >
        <MapCheckboxMark :state="state" />
        <span
          :id="labelId"
          class="text-surface-100 min-w-0 flex-1 text-xs font-semibold wrap-anywhere"
        >
          {{ group.label }}
        </span>
        <span class="text-surface-400 shrink-0 text-[11px] tabular-nums">
          <span aria-hidden="true">{{ shown }}/{{ total }}</span>
          <span class="sr-only">{{ t('maps.panel.shown_count', { shown, total }) }}</span>
        </span>
      </button>
      <button
        type="button"
        :aria-expanded="!collapsed"
        :aria-controls="rowsId"
        :aria-label="t('maps.layers.group_rows', { name: group.label })"
        :data-layer-group-toggle="group.key"
        class="focus-visible:ring-primary-400 text-surface-300 hover:text-surface-100 hover:bg-state-hover flex size-7 shrink-0 items-center justify-center rounded-md transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset pointer-coarse:size-9"
        @click="emit('toggle-collapsed', group.key)"
      >
        <UIcon
          name="i-mdi-chevron-down"
          class="size-4 transition-transform motion-reduce:transition-none"
          :class="{ 'rotate-180': !collapsed }"
          aria-hidden="true"
        />
      </button>
    </div>
    <div v-show="!collapsed" :id="rowsId" class="border-line-strong ml-3.5 border-l pt-0.5 pl-1.5">
      <slot />
    </div>
  </section>
</template>
<script setup lang="ts">
  import MapCheckboxMark from '@/features/maps/MapCheckboxMark.vue';
  import {
    countVisibleLayers,
    getLayerGroupState,
    groupLayers,
    type MapLayerGroup,
  } from '@/features/maps/utils/mapLayerGroups';
  /**
   * One foldable set of Layers rows, indented along a line that drops from the group's checkbox. The
   * chevron only folds the list; the checkbox shows or hides every row and keeps reading all, some
   * or none while the list is folded.
   */
  const props = defineProps<{ group: MapLayerGroup; collapsed: boolean }>();
  const emit = defineEmits<{
    'toggle-collapsed': [key: string];
    'toggle-group': [group: MapLayerGroup];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const state = computed(() => getLayerGroupState(props.group));
  const shown = computed(() => countVisibleLayers(props.group));
  const total = computed(() => groupLayers(props.group).length);
  const id = `map-layer-group-${useId()}`;
  const labelId = `${id}-label`;
  const rowsId = `${id}-rows`;
</script>
