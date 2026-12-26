<template>
  <MapHiddenTasksSection
    v-if="userHiddenTasks.length > 0"
    variant="list"
    :count="userHiddenTasks.length"
    @show-all="$emit('show-user-hidden')"
  >
    <TaskCardList :tasks="userHiddenTasks" @on-task-action="emitTaskAction" />
  </MapHiddenTasksSection>
  <MapHiddenTasksSection
    v-if="hiddenTasks.length > 0"
    :count="hiddenTasks.length"
    @show-all="$emit('show-hidden')"
  >
    <TaskCardList :tasks="hiddenTasks" @on-task-action="emitTaskAction" />
  </MapHiddenTasksSection>
  <div
    v-if="focusedTasks.length > 0"
    data-testid="focused-task-section"
    :class="TASK_SECTION_GAP_CLASS"
  >
    <div class="mb-3 flex items-center justify-between gap-3">
      <div class="flex min-w-0 items-center gap-2">
        <UIcon name="i-mdi-crosshairs-gps" class="text-primary-400 h-4 w-4 shrink-0" />
        <div class="min-w-0">
          <h3 class="text-surface-100 text-sm font-medium">
            {{ t('page.tasks.focused_task_section') }}
          </h3>
          <p class="text-surface-400 text-xs">
            {{ t('page.tasks.focused_task_description') }}
          </p>
        </div>
      </div>
      <UButton
        color="neutral"
        variant="ghost"
        size="xs"
        :aria-label="t('common.clear_focus')"
        @click="$emit('clear-focus')"
      >
        {{ t('common.clear_focus') }}
      </UButton>
    </div>
    <div>
      <TaskCardList
        :tasks="focusedTasks"
        :accent-for="accentFor"
        @on-task-action="emitTaskAction"
      />
    </div>
  </div>
  <TaskListGroup
    v-if="pinnedTasks.length > 0"
    :class="TASK_SECTION_GAP_CLASS"
    icon="i-mdi-pin"
    :title="t('page.tasks.pinned_tasks_section')"
    :tasks="pinnedTasks"
    :accent-for="accentFor"
    @on-task-action="emitTaskAction"
  />
  <MapTaskVisibilityNotice
    v-if="showVisibilityNotice && !noticeFollowsGlobalTasks"
    class="mb-6"
    :count="completedOnMapCount"
    :is-hiding="hidingCompletedOnMap"
    @toggle="$emit('toggle-visibility-notice')"
  />
  <TraderTaskSections
    :tasks="mapSpecificTasks"
    :grouped="groupTraderTasks"
    :sections="traderSections"
    :section-gap-class="TASK_SECTION_GAP_CLASS"
    card-gap-class="pb-2"
    @on-task-action="emitTaskAction"
    @toggle-section="$emit('toggle-trader-section', $event)"
  />
  <TaskListGroup
    v-if="globalTasks.length > 0"
    :class="['mt-2', TASK_SECTION_GAP_CLASS]"
    icon="i-mdi-earth"
    :title="t('page.tasks.global_tasks_section')"
    :tasks="globalTasks"
    :accent-for="globalAccent"
    @on-task-action="emitTaskAction"
  />
  <MapTaskVisibilityNotice
    v-if="showVisibilityNotice && noticeFollowsGlobalTasks"
    class="mb-6"
    :count="completedOnMapCount"
    :is-hiding="hidingCompletedOnMap"
    @toggle="$emit('toggle-visibility-notice')"
  />
  <div v-if="hasMore" ref="sentinel" class="flex items-center justify-center py-4">
    <UIcon name="i-mdi-loading" class="text-surface-400 h-5 w-5 animate-spin" />
  </div>
</template>
<script setup lang="ts">
  import MapHiddenTasksSection from '@/features/tasks/MapHiddenTasksSection.vue';
  import MapTaskVisibilityNotice from '@/features/tasks/MapTaskVisibilityNotice.vue';
  import TaskCardList from '@/features/tasks/TaskCardList.vue';
  import TaskListGroup from '@/features/tasks/TaskListGroup.vue';
  import TraderTaskSections from '@/features/tasks/TraderTaskSections.vue';
  import type { TaskActionPayload } from '@/composables/useTaskActions';
  import type {
    RenderedTraderTaskSectionGroup,
    TraderLoyaltySection,
  } from '@/features/tasks/traderTaskGroups';
  import type { Task } from '@/types/tarkov';
  const props = defineProps<{
    /** Quests the user hid from task lists, in their own collapsed section. */
    userHiddenTasks: Task[];
    /** Quests hidden from the map, in their own collapsed section. */
    hiddenTasks: Task[];
    /** The quest opened from a link, shown first. */
    focusedTasks: Task[];
    pinnedTasks: Task[];
    /** Loaded quests outside the focused, pinned and global sections. */
    mapSpecificTasks: Task[];
    /** Global quests, grouped after the map quests on the Maps view. */
    globalTasks: Task[];
    groupTraderTasks: boolean;
    /** Pre-sliced grouped trader sections with totals and collapse state. */
    traderSections?: RenderedTraderTaskSectionGroup[];
    /** Global quests get the global accent in the focused and pinned sections. */
    groupGlobalTasks: boolean;
    isGlobalTask: (task: Task) => boolean;
    showVisibilityNotice: boolean;
    completedOnMapCount: number;
    hidingCompletedOnMap: boolean;
    /** Renders the infinite-scroll sentinel after the last loaded card. */
    hasMore: boolean;
  }>();
  const emit = defineEmits<{
    'on-task-action': [payload: TaskActionPayload];
    'show-user-hidden': [];
    'show-hidden': [];
    'clear-focus': [];
    'toggle-visibility-notice': [];
    'toggle-trader-section': [section: TraderLoyaltySection];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const TASK_SECTION_GAP_CLASS = 'mb-4';
  const emitTaskAction = (payload: TaskActionPayload) => emit('on-task-action', payload);
  const accentFor = (task: Task): 'default' | 'global' =>
    props.groupGlobalTasks && props.isGlobalTask(task) ? 'global' : 'default';
  const globalAccent = (): 'global' => 'global';
  // The completed-objectives notice sits after the global quests only when no map quest precedes them.
  const noticeFollowsGlobalTasks = computed(
    () => props.mapSpecificTasks.length === 0 && props.globalTasks.length > 0
  );
  const sentinel = useTemplateRef<HTMLElement>('sentinel');
  defineExpose({ sentinel });
</script>
