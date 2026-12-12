<template>
  <div class="flex gap-1.5" role="group" :aria-label="$t('page.traders.preview_tiers')">
    <button
      v-for="step in tiers"
      :key="step.level"
      type="button"
      :data-tier="step.level"
      :aria-pressed="step.level === selected"
      :aria-current="step.level === level ? 'step' : undefined"
      class="focus-visible:ring-primary-500 flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border text-sm font-semibold tabular-nums focus-visible:ring-2"
      :class="
        step.level === selected
          ? 'border-primary-500 bg-primary-500/10 text-primary-400 light:text-primary-800'
          : 'border-line hover:bg-state-hover text-surface-300'
      "
      @click="emit('preview', step.level)"
    >
      <UIcon
        v-if="step.level <= level"
        name="i-mdi-check"
        class="text-success-400 size-4"
        aria-hidden="true"
      />
      {{ $t('page.dashboard.traders.loyalty_short', { level: step.level }) }}
    </button>
  </div>
</template>
<script setup lang="ts">
  import type { TraderLoyaltyLevel } from '@/types/tarkov';
  defineProps<{ tiers: TraderLoyaltyLevel[]; level: number; selected?: number }>();
  const emit = defineEmits<{ preview: [level: number] }>();
</script>
