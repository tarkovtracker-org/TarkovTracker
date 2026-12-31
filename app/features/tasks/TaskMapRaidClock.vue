<template>
  <span v-bind="$attrs" class="relative">
    <template v-for="(entry, index) in styledEntries" :key="`${entry.value}-${index}`">
      <span v-if="index > 0" :class="separatorClass" />
      <span class="flex items-center gap-1.5">
        <UIcon :name="entry.icon" :class="['size-4.5 shrink-0', entry.style.icon]" />
        <span class="text-xs font-medium" :class="entry.style.label">
          {{ entry.label }}
        </span>
        <span class="text-lg leading-6 font-semibold tabular-nums" :class="entry.style.value">
          {{ entry.value }}
        </span>
        <!-- Always takes its space so the clock never shifts when the window opens or closes. -->
        <span
          v-if="entry.cultist !== undefined"
          class="inline-flex size-4 shrink-0"
          :class="{ invisible: !entry.cultist }"
          data-testid="cultist-marker"
        >
          <UIcon name="i-mdi-knife-military" class="text-info-300 size-4" aria-hidden="true" />
          <span class="sr-only">{{ t('page.tasks.map.cultist_hours') }}</span>
        </span>
      </span>
    </template>
    <!-- Covers the clock, so the ticking times stay readable text and never rename the button. -->
    <UPopover :open="open" :content="contentOptions" @update:open="setOpen">
      <button
        type="button"
        class="focus-visible:ring-primary-400 absolute inset-0 cursor-help rounded-[inherit] focus:outline-none focus-visible:ring-2"
        :aria-label="t('page.tasks.map.raid_time_tooltip')"
        @pointerenter="openOnHover"
        @pointerleave="scheduleHoverClose"
        @focus="openOnFocus"
        @blur="closeOnBlur"
        @click.capture="keepHoverOpen"
      />
      <template #content>
        <div
          class="text-surface-200 max-w-72 space-y-1 p-2 text-xs"
          data-testid="raid-clock-details"
          @pointerenter="cancelHoverClose"
          @pointerleave="scheduleHoverClose"
        >
          <p>{{ t('page.tasks.map.raid_time_tooltip') }}</p>
          <template v-if="cultistHint">
            <p class="text-surface-50 flex items-center gap-1 font-semibold">
              <UIcon
                name="i-mdi-knife-military"
                class="text-info-300 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              {{ t('page.tasks.map.cultist_hours') }}
            </p>
            <p>{{ cultistHint }}</p>
          </template>
        </div>
      </template>
    </UPopover>
  </span>
</template>
<script setup lang="ts">
  import { useTaskCardPreview } from '@/features/tasks/composables/useTaskCardPreview';
  import type { TaskMapClockEntry } from '@/features/tasks/taskMapView';
  defineOptions({ inheritAttrs: false });
  const props = defineProps<{
    entries: TaskMapClockEntry[];
    /** Divider drawn between consecutive readings. */
    separatorClass: string;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  // Hover and keyboard focus show the details; a tap toggles them for touch.
  const {
    open,
    setOpen,
    openOnHover,
    openOnFocus,
    closeOnBlur,
    scheduleHoverClose,
    cancelHoverClose,
    onOpenAutoFocus,
    onCloseAutoFocus,
    keepHoverOpen,
  } = useTaskCardPreview();
  const contentOptions = computed(() => ({
    'aria-label': t('page.tasks.map.raid_time_tooltip'),
    side: 'bottom' as const,
    sideOffset: 6,
    onOpenAutoFocus,
    onCloseAutoFocus,
  }));
  const cultistHint = computed(() => {
    const scope = props.entries.find((entry) => entry.cultistScope)?.cultistScope;
    if (!scope) return undefined;
    return scope === 'ground-zero-21'
      ? t('page.tasks.map.cultist_hours_hint_ground_zero')
      : t('page.tasks.map.cultist_hours_hint');
  });
  type MapClockPeriod = 'dawn' | 'day' | 'dusk' | 'night' | 'default';
  interface ClockEntryStyle {
    icon: string;
    label: string;
    value: string;
  }
  const DEFAULT_CLOCK_ENTRY_STYLE: ClockEntryStyle = {
    icon: 'text-surface-300',
    label: 'text-surface-300',
    value: 'text-surface-200',
  };
  const MAP_CLOCK_ENTRY_STYLES: Record<MapClockPeriod, ClockEntryStyle> = {
    dawn: {
      icon: 'text-primary-300',
      label: 'text-primary-300',
      value: 'text-primary-200',
    },
    day: {
      icon: 'text-warning-300',
      label: 'text-warning-300',
      value: 'text-warning-200',
    },
    dusk: {
      icon: 'text-warning-300',
      label: 'text-warning-300 light:text-warning-900',
      value: 'text-warning-200',
    },
    night: {
      icon: 'text-info-300',
      label: 'text-info-300',
      value: 'text-info-200',
    },
    default: DEFAULT_CLOCK_ENTRY_STYLE,
  };
  const getClockEntryStyle = (period: string): ClockEntryStyle =>
    MAP_CLOCK_ENTRY_STYLES[period as MapClockPeriod] ?? DEFAULT_CLOCK_ENTRY_STYLE;
  const styledEntries = computed(() =>
    props.entries.map((entry) => ({ ...entry, style: getClockEntryStyle(entry.period) }))
  );
</script>
