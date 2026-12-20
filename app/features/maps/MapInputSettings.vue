<template>
  <div class="space-y-2 text-xs">
    <label
      v-for="row in wheelRows"
      :key="row.key"
      class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"
    >
      <span class="text-surface-200 font-medium">{{ t(`maps.controls.${row.key}`) }}</span>
      <select v-model="row.model.value" :data-testid="`map-input-${row.key}`" :class="selectClass">
        <option
          v-for="binding in row.bindings"
          :key="binding"
          :value="binding"
          :disabled="binding !== 'off' && binding === row.other.value"
        >
          {{ t(`maps.controls.binding.${binding}`) }}
        </option>
      </select>
    </label>
    <label class="text-surface-200 flex items-center justify-between gap-2 font-medium">
      <span>{{ t('maps.controls.double_click_zoom') }}</span>
      <input
        v-model="doubleClickZoom"
        type="checkbox"
        data-testid="map-input-double-click"
        class="accent-primary-500 focus-visible:ring-primary-500 size-4 rounded focus-visible:ring-2"
      />
    </label>
    <label class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <span class="text-surface-200 font-medium">{{ t('maps.controls.scroll_hint') }}</span>
      <select v-model="scrollHint" data-testid="map-input-scroll-hint" :class="selectClass">
        <option v-for="mode in MAP_SCROLL_HINT_MODES" :key="mode" :value="mode">
          {{ t(`maps.controls.hint_mode.${mode}`) }}
        </option>
      </select>
    </label>
    <div class="flex justify-end">
      <UButton
        color="neutral"
        size="xs"
        variant="ghost"
        data-testid="map-input-reset"
        @click="preferences = { ...DEFAULT_MAP_INPUT }"
      >
        {{ t('maps.controls.reset_input') }}
      </UButton>
    </div>
  </div>
</template>
<script setup lang="ts">
  import {
    DEFAULT_MAP_INPUT,
    MAP_SCROLL_HINT_MODES,
    MAP_WHEEL_BINDINGS,
    MAP_WHEEL_MODIFIERS,
    type MapInputPreferences,
  } from '@/features/maps/utils/mapInput';
  const preferences = defineModel<MapInputPreferences>({ required: true });
  const { t } = useI18n({ useScope: 'global' });
  const selectClass =
    'bg-surface-900 text-surface-100 border-line focus-visible:ring-primary-500 min-h-8 max-w-full rounded border px-2 focus-visible:ring-2';
  const field = <K extends keyof MapInputPreferences>(key: K) =>
    computed({
      get: () => preferences.value[key],
      set: (value: MapInputPreferences[K]) => {
        preferences.value = { ...preferences.value, [key]: value };
      },
    });
  const wheelZoom = field('wheelZoom');
  const wheelFloor = field('wheelFloor');
  const doubleClickZoom = field('doubleClickZoom');
  const scrollHint = field('scrollHint');
  const wheelRows = [
    { key: 'wheel_zoom', model: wheelZoom, other: wheelFloor, bindings: MAP_WHEEL_BINDINGS },
    {
      key: 'wheel_floor',
      model: wheelFloor,
      other: wheelZoom,
      bindings: ['off', ...MAP_WHEEL_MODIFIERS] as const,
    },
  ];
</script>
