<template>
  <section class="grid grid-cols-2 gap-3 lg:grid-cols-4">
    <button
      v-for="tile in tiles"
      :key="tile.id"
      type="button"
      class="bg-surface-900 border-line hover:border-line-strong hover:bg-state-hover group focus-visible:ring-primary-400 rounded-xl border p-4 text-left transition-colors focus:outline-none focus-visible:ring-2"
      @click="emit('jumpTab', tile.tabIndex)"
    >
      <div class="mb-2 flex items-center justify-between gap-2">
        <span class="font-ui text-surface-400 text-xs font-semibold tracking-wider uppercase">
          {{ tile.label }}
        </span>
        <UIcon :name="tile.icon" class="h-4 w-4 shrink-0" :class="tile.iconClass" />
      </div>
      <div class="flex items-baseline justify-between gap-2">
        <span class="light:text-surface-50 font-mono text-xl font-bold text-white tabular-nums">
          {{ tile.value }}
        </span>
        <span class="font-mono text-xs font-semibold tabular-nums" :class="tile.pctClass">
          {{ tile.percentage.toFixed(0) }}%
        </span>
      </div>
      <div class="text-surface-400 font-ui mt-1 truncate text-xs">
        {{ tile.caption }}
      </div>
      <div class="bg-surface-800/70 mt-3 h-1.5 overflow-hidden rounded-full">
        <div
          class="h-full rounded-full transition-[width] duration-300"
          :class="tile.barClass"
          :style="{ width: `${Math.min(100, Math.max(0, tile.percentage)).toFixed(2)}%` }"
        ></div>
      </div>
    </button>
  </section>
</template>
<script setup lang="ts">
  export interface ProgressStripTile {
    id: string;
    tabIndex: number;
    label: string;
    value: string;
    caption: string;
    percentage: number;
    icon: string;
    iconClass: string;
    pctClass: string;
    barClass: string;
  }
  defineProps<{ tiles: readonly ProgressStripTile[] }>();
  const emit = defineEmits<{ jumpTab: [tabIndex: number] }>();
</script>
