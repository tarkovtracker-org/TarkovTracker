<template>
  <component :is="xs ? UDrawer : UPopover" v-bind="overlayProps" v-model:open="open">
    <UButton
      data-testid="task-filters-button"
      variant="ghost"
      color="neutral"
      size="sm"
      icon="i-mdi-tune-variant"
      class="shrink-0 border leading-none"
      :class="
        activeCount
          ? 'border-primary-500/45 bg-primary-500/12 light:text-primary-700 text-white'
          : 'text-surface-200 border-line'
      "
      :aria-label="activeCount ? t('page.tasks.settings.active', { count: activeCount }) : title"
    >
      <span class="hidden text-xs leading-none uppercase sm:inline">{{ title }}</span>
      <span
        v-if="activeCount"
        data-testid="task-filters-count"
        class="bg-primary-500 text-surface-950 light:text-surface-50 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold"
      >
        {{ activeCount }}
      </span>
    </UButton>
    <template #content>
      <div
        data-testid="task-filters-panel"
        class="p-3"
        :class="
          xs ? 'pb-[max(1rem,env(safe-area-inset-bottom))]' : 'w-100 max-w-[calc(100vw-2rem)]'
        "
      >
        <div v-if="xs" class="mb-2 flex items-center justify-between">
          <h2 class="text-sm font-semibold">{{ title }}</h2>
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-mdi-close"
            :aria-label="t('common.close')"
            @click="open = false"
          />
        </div>
        <UTabs
          :items="tabs"
          size="sm"
          :ui="{
            content: xs
              ? 'h-[60dvh] overflow-y-auto overscroll-contain pt-2'
              : 'max-h-[min(32rem,calc(var(--reka-popover-content-available-height,100dvh)_-_5rem))] overflow-y-auto overscroll-contain pt-2',
            trigger: 'px-2',
          }"
        >
          <template #filters>
            <div class="space-y-4">
              <div class="flex items-center justify-between gap-2">
                <h2 class="text-sm font-semibold">{{ t('page.tasks.filters.title') }}</h2>
                <UButton
                  data-testid="task-filters-reset"
                  variant="ghost"
                  color="neutral"
                  size="xs"
                  icon="i-mdi-filter-remove-outline"
                  :disabled="!canReset"
                  @click="emit('reset')"
                >
                  {{ t('common.reset') }}
                </UButton>
              </div>
              <slot />
            </div>
          </template>
          <template #display><TaskViewSettings section="display" /></template>
          <template #preferences><TaskViewSettings section="preferences" /></template>
        </UTabs>
      </div>
    </template>
  </component>
</template>
<script setup lang="ts">
  import { useSharedBreakpoints } from '@/composables/useSharedBreakpoints';
  import { UDrawer, UPopover } from '#components';
  const TaskViewSettings = defineAsyncComponent(
    () => import('@/features/tasks/TaskViewSettings.vue')
  );
  defineProps<{ activeCount: number; canReset: boolean }>();
  const emit = defineEmits<{ reset: [] }>();
  const { t } = useI18n({ useScope: 'global' });
  const { xs } = useSharedBreakpoints();
  const open = ref(false);
  const title = computed(() => t('page.tasks.settings.filters_and_display'));
  const overlayProps = computed(() =>
    xs.value
      ? { title: title.value }
      : {
          content: { align: 'end' as const, sideOffset: 6, 'aria-label': title.value },
        }
  );
  const tabs = computed(() => [
    { label: t('filter_menu.button'), slot: 'filters' as const },
    { label: t('page.tasks.settings.display'), slot: 'display' as const },
    { label: t('common.preferences'), slot: 'preferences' as const },
  ]);
</script>
