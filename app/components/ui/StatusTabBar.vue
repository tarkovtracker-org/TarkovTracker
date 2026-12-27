<template>
  <div
    class="bg-surface-900 border-line @container flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 shadow-sm sm:gap-x-3 sm:px-4 sm:py-2.5"
  >
    <div
      role="group"
      :aria-label="groupLabel"
      :data-help-target="tabsHelpTarget"
      class="flex max-w-full min-w-0 flex-1 items-center gap-1 sm:flex-none sm:flex-wrap @2xl:gap-1.5"
    >
      <template v-for="tab in orderedTabs" :key="tab.value">
        <UButton
          variant="ghost"
          color="neutral"
          size="sm"
          :class="[
            'min-w-0 flex-1 flex-col justify-center gap-1 px-0.5 py-1.5 sm:flex-none sm:flex-row sm:gap-1.5 sm:px-1.5 @2xl:px-2.5',
            ...getTabClass(tab.tone, tab.value === modelValue),
            { 'cursor-default!': inertWhenSelected && tab.value === modelValue },
          ]"
          :aria-pressed="tab.value === modelValue"
          :data-help-target="tab.helpTarget"
          @click="onTabClick(tab.value)"
        >
          <UIcon :name="tab.icon" class="h-4 w-4 shrink-0" />
          <span class="sr-only text-xs uppercase sm:not-sr-only">{{ tab.label }}</span>
          <span
            :class="[
              'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold text-white',
              getStatusBadgeClass(tab.tone, tab.count),
            ]"
          >
            {{ tab.countPending ? '—' : tab.count }}
          </span>
        </UButton>
        <span
          v-if="tab.value === ALL_TAB && showDivider"
          aria-hidden="true"
          data-testid="status-tab-divider"
          class="bg-surface-700/60 light:bg-surface-600 mx-0.5 hidden h-6 w-px shrink-0 self-center sm:block"
        ></span>
      </template>
    </div>
    <div
      v-if="$slots.actions"
      class="flex max-w-full min-w-0 flex-wrap items-center gap-2 sm:shrink-0"
      :class="{ 'max-sm:w-full': !compactActions }"
    >
      <slot name="actions" />
    </div>
  </div>
</template>
<script setup lang="ts" generic="T extends string">
  import { getStatusBadgeClass, getTabClass } from '@/utils/statusTones';
  import type { StatusTabItem } from '@/utils/statusTones';
  const props = withDefaults(
    defineProps<{
      tabs: StatusTabItem<T>[];
      modelValue: T;
      /** Accessible name for the tab group. */
      groupLabel: string;
      /** The selected tab ignores clicks; pages that re-pick the current tab turn this off. */
      inertWhenSelected?: boolean;
      /** Help tour anchor for the tab group as a whole. */
      tabsHelpTarget?: string;
      /** Keep a single icon action beside the status counts on phones. */
      compactActions?: boolean;
    }>(),
    { inertWhenSelected: true, tabsHelpTarget: undefined }
  );
  const emit = defineEmits<{
    'update:modelValue': [value: T];
  }>();
  const onTabClick = (value: T) => {
    if (props.inertWhenSelected && value === props.modelValue) return;
    emit('update:modelValue', value);
  };
  defineSlots<{ actions?: () => unknown }>();
  const ALL_TAB = 'all';
  // "All" always leads and is set apart from the narrowing tabs by a divider.
  const orderedTabs = computed(() => [
    ...props.tabs.filter((tab) => tab.value === ALL_TAB),
    ...props.tabs.filter((tab) => tab.value !== ALL_TAB),
  ]);
  const showDivider = computed(
    () => orderedTabs.value.length > 1 && orderedTabs.value[0]?.value === ALL_TAB
  );
</script>
