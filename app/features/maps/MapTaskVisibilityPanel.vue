<template>
  <div data-testid="map-raid-plan" class="space-y-1.5">
    <!-- One fixed-height row in every state, so hiding quests never moves the list below it. -->
    <div
      class="bg-surface-850 border-line-subtle sticky top-0 z-1 flex h-9 items-center justify-between gap-2 border-b px-1.5"
    >
      <span
        data-testid="map-raid-plan-summary"
        class="min-w-0 truncate text-xs font-medium"
        :class="hiddenCount > 0 ? 'text-warning-200' : 'text-surface-200'"
        role="status"
      >
        {{ summaryText }}
      </span>
      <UButton
        v-if="hiddenCount > 0"
        data-testid="map-raid-plan-show-all"
        size="xs"
        color="warning"
        variant="soft"
        class="shrink-0"
        @click="showAll"
      >
        {{ t('page.tasks.map.raid_plan.show_all') }}
      </UButton>
    </div>
    <MapReputationFilter
      v-model="minimumReputation"
      :levels="reputationLevels"
      :ready="reputationReady"
    />
    <ul v-if="rows.length > 0" :aria-label="t('page.tasks.map.raid_plan.title')">
      <MapQuestRow
        v-for="row in rows"
        :key="row.task.id"
        :name="row.task.name ?? ''"
        :shown="row.isShown"
        :color="row.color"
        :has-override="row.hasOverride"
        :highlighted="highlightedTaskId === row.task.id"
        :locked="lockedTaskId === row.task.id"
        @toggle="preferencesStore.toggleMapHiddenTask(row.task.id)"
        @only="showOnly(row.task.id)"
        @hover="setPointer($event ? row.task.id : null)"
        @focus-highlight="setFocus($event ? row.task.id : null)"
        @toggle-highlight-lock="emit('toggle-highlight-lock', row.task.id)"
        @change-color="preferencesStore.setMapTaskColor(row.task.id, $event)"
        @reset-color="preferencesStore.clearMapTaskColors([row.task.id])"
      />
    </ul>
    <UButton
      v-if="overriddenTaskIds.length > 0"
      data-testid="map-raid-plan-reset-colors"
      size="xs"
      color="neutral"
      variant="ghost"
      icon="i-mdi-palette-swatch-outline"
      @click="preferencesStore.clearMapTaskColors(overriddenTaskIds)"
    >
      {{ t('page.tasks.map.raid_plan.reset_quest_colors') }}
    </UButton>
  </div>
</template>
<script setup lang="ts">
  import { useQuestRowHighlight } from '@/features/maps/composables/useQuestRowHighlight';
  import MapQuestRow from '@/features/maps/MapQuestRow.vue';
  import MapReputationFilter from '@/features/maps/MapReputationFilter.vue';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import type { Task } from '@/types/tarkov';
  /**
   * The rail's Quests view: which of the listed quests the map draws. It uses the same visibility
   * choices as the task cards, so hiding a quest here moves its card to Hidden from map.
   */
  const props = withDefaults(
    defineProps<{
      tasks: Task[];
      hiddenTaskIds: ReadonlySet<string>;
      /** Reputation minimums these quests can meet before the filter applies, smallest first. */
      reputationLevels: readonly number[];
      reputationReady: boolean;
      /** The game has quests on this map, so an empty list means the filters left none. */
      hasMapQuests: boolean;
      /** Quest colors while chips are colored by quest (#920); empty in the other modes. */
      taskColors?: ReadonlyMap<string, string>;
      /** Quest whose markers the map highlights, from its row or a hovered marker. */
      highlightedTaskId?: string | null;
      /** Quest highlighted from its row until the button is pressed again. */
      lockedTaskId?: string | null;
    }>(),
    { taskColors: () => new Map(), highlightedTaskId: null, lockedTaskId: null }
  );
  const emit = defineEmits<{
    highlight: [taskId: string | null];
    'toggle-highlight-lock': [taskId: string];
  }>();
  const minimumReputation = defineModel<number | null>('minimumReputation', { default: null });
  const { t } = useI18n({ useScope: 'global' });
  const preferencesStore = usePreferencesStore();
  const taskColorOverrides = computed(() => preferencesStore.getMapTaskColors);
  const rows = computed(() =>
    props.tasks.map((task) => ({
      task,
      isShown: !props.hiddenTaskIds.has(task.id),
      color: props.taskColors.get(task.id),
      hasOverride: props.taskColors.size > 0 && Object.hasOwn(taskColorOverrides.value, task.id),
    }))
  );
  const { setPointer, setFocus } = useQuestRowHighlight(
    () => rows.value.flatMap(({ task, isShown, color }) => (isShown && color ? [task.id] : [])),
    (taskId) => emit('highlight', taskId)
  );
  const overriddenTaskIds = computed(() =>
    rows.value.filter((row) => row.hasOverride).map((row) => row.task.id)
  );
  const taskIds = computed(() => props.tasks.map((task) => task.id));
  const hiddenCount = computed(() => rows.value.filter((row) => !row.isShown).length);
  const emptyText = computed(() =>
    props.hasMapQuests
      ? t('page.tasks.map.raid_plan.no_quests_match')
      : t('page.tasks.map.raid_plan.no_quests')
  );
  const summaryText = computed(() => {
    const total = rows.value.length;
    if (total === 0) return emptyText.value;
    if (hiddenCount.value === 0) return t('page.tasks.map.raid_plan.quests_on_map', total);
    return t('page.tasks.map.raid_plan.summary_hidden', { hidden: hiddenCount.value, total });
  });
  const showOnly = (taskId: string) => {
    preferencesStore.showOnlyMapTask(taskId, taskIds.value);
  };
  const showAll = () => {
    preferencesStore.clearMapTaskVisibility(taskIds.value);
  };
</script>
