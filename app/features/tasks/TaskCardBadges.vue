<template>
  <div
    class="flex scrollbar-none flex-wrap items-center gap-1.5 sm:flex-nowrap sm:justify-end sm:overflow-x-auto"
  >
    <TaskCardLocationBadge :task="task" :location-tooltip="locationTooltip" />
    <UBadge
      v-if="showProgressBadge"
      data-testid="task-card-progress"
      size="xs"
      color="neutral"
      variant="soft"
      class="inline-flex shrink-0 cursor-help items-center gap-1 text-[11px] leading-none"
    >
      <UIcon name="i-mdi-check-circle-outline" aria-hidden="true" class="h-3 w-3 shrink-0" />
      <span class="truncate leading-none">
        {{
          t('page.tasks.questcard.progress', {
            completed: props.progressCompleted,
            total: props.progressTotal,
          })
        }}
      </span>
    </UBadge>
    <UBadge v-if="isFailed" size="xs" color="error" variant="soft" class="shrink-0 text-[11px]">
      {{ t('common.failed', 'Failed') }}
    </UBadge>
    <AppTooltip
      v-if="showBlockedBadge"
      :text="
        t(
          'page.tasks.questcard.blocked_tooltip',
          'This task is permanently blocked and can never be completed due to choices made in other tasks'
        )
      "
    >
      <UBadge size="xs" color="neutral" variant="soft" class="shrink-0 cursor-help text-[11px]">
        {{ t('common.blocked', 'Blocked') }}
      </UBadge>
    </AppTooltip>
    <AppTooltip v-if="showKappaLabel" :text="t('page.tasks.questcard.kappa_tooltip')">
      <UIcon
        name="i-mdi-trophy"
        class="text-kappa h-4 w-4 shrink-0 cursor-help"
        aria-hidden="true"
      />
    </AppTooltip>
    <AppTooltip v-if="showLightkeeperLabel" :text="t('page.tasks.questcard.lightkeeper_tooltip')">
      <UIcon
        name="i-mdi-lighthouse"
        class="text-lightkeeper h-4 w-4 shrink-0 cursor-help"
        aria-hidden="true"
      />
    </AppTooltip>
    <slot name="alternatives" />
    <AppTooltip
      v-if="showEditionLabel"
      :text="
        t(
          'page.tasks.questcard.edition_exclusive_tooltip',
          { editions: exclusiveEditionBadge },
          `This quest is only available to players with ${exclusiveEditionBadge} edition`
        )
      "
    >
      <UBadge size="xs" color="primary" variant="soft" class="shrink-0 cursor-help text-[11px]">
        {{ exclusiveEditionBadge }}
      </UBadge>
    </AppTooltip>
    <div class="flex shrink-0 items-center" data-testid="task-card-icon-actions">
      <AppTooltip :text="pinButton.label">
        <UButton
          size="xs"
          variant="ghost"
          :color="pinButton.color"
          :icon="pinButton.icon"
          class="shrink-0"
          :aria-label="pinButton.label"
          @click.stop="emit('togglePin')"
        />
      </AppTooltip>
      <AppTooltip :text="hideButton.label">
        <UButton
          size="xs"
          variant="ghost"
          :color="hideButton.color"
          :icon="hideButton.icon"
          class="shrink-0"
          data-testid="task-card-hide"
          :aria-label="hideButton.label"
          @click.stop="emit('toggleHide')"
        />
      </AppTooltip>
      <AppTooltip :text="t('page.tasks.questcard.copy_task_link')">
        <UButton
          size="xs"
          variant="ghost"
          color="neutral"
          icon="i-mdi-link-variant"
          class="shrink-0"
          data-testid="task-card-copy-link"
          :aria-label="t('page.tasks.questcard.copy_task_link')"
          @click.stop="emit('copyLink')"
        />
      </AppTooltip>
      <TaskMapVisibilityToggles :task-id="task.id" />
    </div>
    <slot name="actions" />
  </div>
</template>
<script setup lang="ts">
  import TaskCardLocationBadge from '@/features/tasks/TaskCardLocationBadge.vue';
  import TaskMapVisibilityToggles from '@/features/tasks/TaskMapVisibilityToggles.vue';
  import type { Task } from '@/types/tarkov';
  const props = defineProps<{
    task: Task;
    isPinned: boolean;
    isHidden: boolean;
    locationTooltip: string;
    isFailed: boolean;
    isInvalid: boolean;
    showRequiredLabels: boolean;
    exclusiveEditionBadge?: string;
    progressCompleted: number;
    progressTotal: number;
    showProgress: boolean;
  }>();
  const emit = defineEmits<{
    togglePin: [];
    toggleHide: [];
    copyLink: [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const hasProgress = computed(() => props.progressTotal > 0);
  const showProgressBadge = computed(() => props.showProgress && hasProgress.value);
  const showBlockedBadge = computed(() => props.isInvalid && !props.isFailed);
  const showKappaLabel = computed(
    () => props.showRequiredLabels && Boolean(props.task.kappaRequired)
  );
  const showLightkeeperLabel = computed(
    () => props.showRequiredLabels && Boolean(props.task.lightkeeperRequired)
  );
  const showEditionLabel = computed(
    () => props.showRequiredLabels && Boolean(props.exclusiveEditionBadge)
  );
  const pinButton = computed(() =>
    props.isPinned
      ? {
          label: t('page.tasks.questcard.unpin_task'),
          color: 'primary' as const,
          icon: 'i-mdi-pin',
        }
      : {
          label: t('page.tasks.questcard.pin_task'),
          color: 'neutral' as const,
          icon: 'i-mdi-pin-outline',
        }
  );
  const hideButton = computed(() =>
    props.isHidden
      ? {
          label: t('page.tasks.questcard.unhide_task'),
          color: 'primary' as const,
          icon: 'i-mdi-eye-off-outline',
        }
      : {
          label: t('page.tasks.questcard.hide_task'),
          color: 'neutral' as const,
          icon: 'i-mdi-eye-outline',
        }
  );
</script>
