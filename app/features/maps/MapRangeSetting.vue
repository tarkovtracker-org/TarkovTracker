<template>
  <div class="space-y-1">
    <div class="flex items-center justify-between gap-2 text-xs">
      <label :for="inputId" class="text-surface-200 font-medium">{{ label }}</label>
      <span class="text-surface-300 tabular-nums">{{ valueLabel }}</span>
    </div>
    <input
      :id="inputId"
      v-model.number="value"
      type="range"
      :min="min"
      :max="max"
      :step="step"
      :aria-valuetext="valueLabel"
      class="accent-primary-500 h-1.5 w-full cursor-pointer"
    />
  </div>
</template>
<script setup lang="ts">
  /** A labeled slider with its current value, as every View tab amount uses. */
  defineProps<{ label: string; valueLabel: string; min: number; max: number; step: number }>();
  const value = defineModel<number>({ required: true });
  const inputId = `map-range-${useId()}`;
</script>
