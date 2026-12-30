<template>
  <AppTooltip :content="{ side: 'bottom' }" :ui="TOOLTIP_UI">
    <UButton
      type="button"
      variant="ghost"
      color="neutral"
      size="sm"
      :aria-label="option.label"
      :aria-description="option.details.join(' ')"
      :aria-pressed="option.selected"
      :class="['shrink-0 gap-1.5', ...getPickerTabClass(option.selected)]"
      @click="emit('select')"
    >
      <UIcon
        v-if="option.selected"
        name="i-mdi-map-marker"
        class="text-primary-300 light:text-primary-700 size-3.5 shrink-0"
        aria-hidden="true"
      />
      <span class="text-xs font-medium whitespace-nowrap">{{ option.name }}</span>
      <span
        class="light:text-surface-50 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold text-white"
        :class="option.count.total > 0 ? 'bg-pve-500' : 'bg-surface-600'"
      >
        {{ option.count.total }}
      </span>
      <span
        v-if="option.chips.length"
        data-testid="map-member-counts"
        class="border-line text-surface-300 flex items-center gap-1.5 border-l pl-1.5 text-xs tabular-nums"
      >
        <span v-for="chip in option.chips" :key="chip.id" :class="{ 'opacity-50': !chip.count }">
          {{ chip.initial }}
          <b class="light:text-surface-50 text-white">{{ chip.count }}</b>
        </span>
        <span v-if="option.moreMembers">+{{ option.moreMembers }}</span>
      </span>
    </UButton>
    <template #content>
      <p class="font-semibold">{{ option.label }}</p>
      <p v-for="(line, index) in option.details" :key="index">{{ line }}</p>
    </template>
  </AppTooltip>
</template>
<script lang="ts">
  import AppTooltip from '@/components/ui/AppTooltip.vue';
  import { getPickerTabClass } from '@/utils/statusTones';
  import type { MapMemberCount, MapTaskCount } from '@/types/taskFilter';
  /** One map in the picker with its count, ready to display. */
  export interface MapPickerOption {
    id: string;
    name: string;
    label: string;
    count: MapTaskCount;
    selected: boolean;
    chips: Array<MapMemberCount & { initial: string }>;
    moreMembers: number;
    breakdown: string[];
    details: string[];
  }
</script>
<script setup lang="ts">
  const TOOLTIP_UI = { content: 'h-auto max-w-72 flex-col items-start gap-1 py-2 text-xs' };
  defineProps<{ option: MapPickerOption }>();
  const emit = defineEmits<{ select: [] }>();
</script>
