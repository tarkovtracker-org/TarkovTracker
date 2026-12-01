<template>
  <div class="border-line min-w-0 rounded-lg border p-3">
    <h4 class="text-sm font-semibold">{{ title }}</h4>
    <p :id="legendId" class="text-surface-400 mb-1 text-xs">{{ text('rank_legend') }}</p>
    <button
      v-for="row in rows"
      :key="row.value"
      type="button"
      class="hover:bg-state-pressed aria-pressed:bg-state-pressed flex w-full items-start justify-between gap-2 rounded px-1 py-1.5 text-left text-xs wrap-anywhere"
      :aria-pressed="selected === row.value"
      :aria-describedby="legendId"
      @click="emit('select', row.value)"
    >
      <span>{{ row.label }}</span>
      <span class="text-surface-300 shrink-0 tabular-nums">
        {{ number(row.counted) }} / {{ number(row.throttled) }}
      </span>
    </button>
  </div>
</template>
<script setup lang="ts">
  import { useApiActivityLabels } from '@/features/settings/useApiActivityLabels';
  import type { ActivityGroup } from '@/features/settings/useApiTokenActivity';
  defineProps<{
    title: string;
    selected: string | null;
    rows: (ActivityGroup & { label: string })[];
  }>();
  const emit = defineEmits<{ select: [value: string] }>();
  const { text, number } = useApiActivityLabels();
  const legendId = useId();
</script>
