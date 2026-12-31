<template>
  <div class="space-y-1.5">
    <!-- Phones keep one scrolling row (the selected map is scrolled into view); wider screens wrap
         so every map and its count is visible at once. -->
    <div
      ref="pickerRef"
      data-testid="task-map-picker"
      class="relative w-full scrollbar-thin overflow-x-auto pb-1 [-webkit-overflow-scrolling:touch] sm:overflow-visible sm:pb-0"
    >
      <div
        class="bg-surface-900 border-line flex w-max min-w-full gap-1.5 rounded-lg border px-3 py-3 shadow-sm sm:w-full sm:flex-wrap sm:px-4"
      >
        <TaskMapPickerOption
          v-for="option in options"
          :key="option.id"
          :option="option"
          @select="emit('select', option.id)"
        />
      </div>
    </div>
    <!-- Touch has no hover, so the selected map also spells its count out. -->
    <p
      v-if="selectedOption"
      data-testid="task-map-count-summary"
      :class="['text-surface-400 px-1 text-xs', { 'sm:hidden': !selectedOption.chips.length }]"
    >
      {{ [selectedOption.label, ...selectedOption.breakdown].join(' · ') }}
    </p>
  </div>
</template>
<script setup lang="ts">
  import { useResizeObserver } from '@vueuse/core';
  import TaskMapPickerOption from '@/features/tasks/TaskMapPickerOption.vue';
  import { useProgressStore } from '@/stores/useProgress';
  import type { MapPickerOption } from '@/features/tasks/TaskMapPickerOption.vue';
  import type { MapMemberCount, MapTaskCount } from '@/types/taskFilter';
  const props = defineProps<{
    maps: ReadonlyArray<{ id: string; name: string }>;
    counts: Record<string, MapTaskCount>;
    selectedId: string;
  }>();
  const emit = defineEmits<{ select: [mapId: string] }>();
  /** Members named on the badge itself; the rest are in the breakdown. */
  const MAX_CHIPS = 3;
  const EMPTY_COUNT: MapTaskCount = { total: 0, anyMap: 0, members: [] };
  const { t } = useI18n({ useScope: 'global' });
  const progressStore = useProgressStore();
  const memberName = (id: string): string =>
    id === 'self' ? t('page.tasks.user_views.yourself') : progressStore.getDisplayName(id) || id;
  const toChip = (member: MapMemberCount) => ({
    ...member,
    initial: Array.from(memberName(member.id))[0]?.toUpperCase() ?? '',
  });
  const describeMembers = (members: MapMemberCount[]): string[] =>
    members.map(({ id, count }) => t('page.tasks.counts.member', { name: memberName(id), count }));
  const describeAnyMap = (count: number): string[] =>
    count > 0 ? [t('page.tasks.counts.map_any', { count })] : [];
  const toOption = (map: { id: string; name: string }): MapPickerOption => {
    const count = props.counts[map.id] ?? EMPTY_COUNT;
    const breakdown = describeMembers(count.members);
    const sharedNote = breakdown.length ? [t('page.tasks.counts.shared_once')] : [];
    return {
      id: map.id,
      name: map.name,
      label: t('page.tasks.counts.map_label', { map: map.name, count: count.total }, count.total),
      count,
      selected: map.id === props.selectedId,
      chips: count.members.slice(0, MAX_CHIPS).map(toChip),
      moreMembers: Math.max(0, count.members.length - MAX_CHIPS),
      breakdown: [...breakdown, ...describeAnyMap(count.anyMap)],
      details: [
        t('page.tasks.counts.map_total', { count: count.total }, count.total),
        ...breakdown,
        ...describeAnyMap(count.anyMap),
        ...sharedNote,
      ],
    };
  };
  const options = computed(() => props.maps.map(toOption));
  const selectedOption = computed(() => options.value.find((option) => option.selected));
  // In the single scrolling row on phones, keep the selected map in view, including after a resize
  // or rotation switches between the wrapped and scrolling layouts. Wrapped rows never overflow,
  // so this is a no-op there.
  const pickerRef = ref<HTMLElement | null>(null);
  const scrollSelectedMapIntoView = () => {
    const picker = pickerRef.value;
    const selected = picker?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!picker || !selected || picker.scrollWidth <= picker.clientWidth) return;
    const left = selected.offsetLeft - (picker.clientWidth - selected.offsetWidth) / 2;
    picker.scrollTo({ left: Math.max(0, left) });
  };
  watch([() => props.selectedId, pickerRef], () => nextTick(scrollSelectedMapIntoView), {
    flush: 'post',
  });
  useResizeObserver(pickerRef, scrollSelectedMapIntoView);
</script>
