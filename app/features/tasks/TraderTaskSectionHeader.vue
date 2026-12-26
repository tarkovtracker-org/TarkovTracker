<template>
  <h3 v-if="collapsible" :class="collapsed ? 'mb-0' : 'mb-3'">
    <button
      type="button"
      data-trader-toggle
      :data-testid="`trader-section-toggle-${section}`"
      :aria-expanded="!collapsed"
      :aria-controls="panelId"
      class="group focus-visible:ring-primary-400 hover:bg-state-hover flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 transition-colors focus:outline-none focus-visible:ring-2"
      @click="emit('toggle')"
    >
      <span class="bg-surface-700 h-px min-w-4 flex-1" aria-hidden="true" />
      <span class="flex min-w-0 items-center justify-center gap-2">
        <UIcon :name="icon" class="text-primary-400 h-4 w-4 shrink-0" aria-hidden="true" />
        <span class="text-surface-200 group-hover:text-surface-50 text-sm font-medium">
          {{ title }}
        </span>
        <UBadge
          color="neutral"
          variant="soft"
          size="xs"
          class="shrink-0 tabular-nums"
          aria-hidden="true"
        >
          {{ totalCount }}
        </UBadge>
        <span class="sr-only">
          {{ t('page.tasks.trader_sections.task_count', totalCount) }}
        </span>
        <UIcon
          name="i-mdi-chevron-down"
          class="text-surface-400 group-hover:text-surface-200 h-4 w-4 shrink-0 transition-transform duration-200"
          :class="{ '-rotate-90': collapsed }"
          aria-hidden="true"
        />
      </span>
      <span class="bg-surface-700 h-px min-w-4 flex-1" aria-hidden="true" />
    </button>
  </h3>
  <div v-else class="mb-3 flex items-center gap-2">
    <div class="bg-surface-700 h-px min-w-4 flex-1" />
    <div class="flex min-w-0 flex-col items-center text-center">
      <div class="flex items-center gap-2">
        <UIcon :name="icon" class="text-primary-400 h-4 w-4 shrink-0" aria-hidden="true" />
        <h3 class="text-surface-200 text-sm font-medium">
          {{ title }}
        </h3>
        <UBadge
          color="neutral"
          variant="soft"
          size="xs"
          class="shrink-0 tabular-nums"
          aria-hidden="true"
        >
          {{ totalCount }}
        </UBadge>
        <span class="sr-only">
          {{ t('page.tasks.trader_sections.task_count', totalCount) }}
        </span>
      </div>
      <p v-if="hint" class="text-surface-400 text-xs">
        {{ hint }}
      </p>
    </div>
    <div class="bg-surface-700 h-px min-w-4 flex-1" />
  </div>
</template>
<script setup lang="ts">
  import type { TraderTaskSection } from '@/features/tasks/traderTaskGroups';
  defineProps<{
    section: TraderTaskSection;
    title: string;
    icon: string;
    totalCount: number;
    collapsible: boolean;
    collapsed: boolean;
    panelId: string;
    hint?: string;
  }>();
  const emit = defineEmits<{ toggle: [] }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
