<template>
  <AppTooltip :text="tooltipText" :content="{ side: 'bottom' }">
    <span v-bind="$attrs">
      <template v-for="(entry, index) in styledEntries" :key="`${entry.value}-${index}`">
        <span v-if="index > 0" :class="separatorClass" />
        <span class="flex items-center gap-1 text-[11px]">
          <UIcon :name="entry.icon" :class="['h-3.5 w-3.5 shrink-0', entry.style.icon]" />
          <span class="tracking-wide uppercase" :class="entry.style.label">
            {{ entry.label }}
          </span>
          <span class="tabular-nums" :class="entry.style.value">
            {{ entry.value }}
          </span>
          <CultistMarker
            v-if="entry.cultist !== undefined"
            :active="entry.cultist"
            :label="cultistMarkerLabel"
          />
        </span>
      </template>
    </span>
  </AppTooltip>
</template>
<script setup lang="ts">
  import CultistMarker from '@/components/ui/CultistMarker.vue';
  import type { TaskMapClockEntry } from '@/features/tasks/taskMapView';
  defineOptions({ inheritAttrs: false });
  const props = defineProps<{
    entries: TaskMapClockEntry[];
    /** Divider drawn between consecutive readings. */
    separatorClass: string;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const cultistScope = computed(() => {
    const explicit = props.entries.find((entry) => entry.cultistScope)?.cultistScope;
    if (explicit) return explicit;
    return props.entries.some((entry) => entry.cultist !== undefined) ? 'standard' : undefined;
  });
  const tooltipText = computed(() => {
    if (cultistScope.value === 'ground-zero-21') {
      return t('page.tasks.map.raid_time_cultist_ground_zero_tooltip');
    }
    if (cultistScope.value === 'standard') {
      return t('page.tasks.map.raid_time_cultist_tooltip');
    }
    return t('page.tasks.map.raid_time_tooltip');
  });
  const cultistMarkerLabel = computed(() =>
    t(
      cultistScope.value === 'ground-zero-21'
        ? 'page.tasks.map.cultist_window_ground_zero'
        : 'page.tasks.map.cultist_window'
    )
  );
  type MapClockPeriod = 'dawn' | 'day' | 'dusk' | 'night' | 'default';
  interface ClockEntryStyle {
    icon: string;
    label: string;
    value: string;
  }
  const DEFAULT_CLOCK_ENTRY_STYLE: ClockEntryStyle = {
    icon: 'text-surface-300/80',
    label: 'text-surface-300/70',
    value: 'text-surface-200/85',
  };
  const MAP_CLOCK_ENTRY_STYLES: Record<MapClockPeriod, ClockEntryStyle> = {
    dawn: {
      icon: 'text-primary-300/80',
      label: 'text-primary-300/70',
      value: 'text-primary-200/85',
    },
    day: {
      icon: 'text-warning-300/80',
      label: 'text-warning-300/70',
      value: 'text-warning-200/85',
    },
    dusk: {
      icon: 'text-warning-300/70',
      label: 'text-warning-300/60 light:text-warning-900',
      value: 'text-warning-200/80',
    },
    night: {
      icon: 'text-info-300/80',
      label: 'text-info-300/70',
      value: 'text-info-200/85',
    },
    default: DEFAULT_CLOCK_ENTRY_STYLE,
  };
  const getClockEntryStyle = (period: string): ClockEntryStyle =>
    MAP_CLOCK_ENTRY_STYLES[period as MapClockPeriod] ?? DEFAULT_CLOCK_ENTRY_STYLE;
  const styledEntries = computed(() =>
    props.entries.map((entry) => ({ ...entry, style: getClockEntryStyle(entry.period) }))
  );
</script>
