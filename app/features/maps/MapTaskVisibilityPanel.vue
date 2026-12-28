<template>
  <div data-testid="map-raid-plan" class="space-y-2">
    <div class="flex min-h-7 flex-wrap items-center justify-between gap-2 px-1">
      <span
        data-testid="map-raid-plan-summary"
        class="text-xs"
        :class="hiddenCount > 0 ? 'text-warning-200' : 'text-surface-300'"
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
        icon="i-mdi-eye-refresh-outline"
        @click="showAll"
      >
        {{ t('page.tasks.map.raid_plan.show_all') }}
      </UButton>
    </div>
    <div class="text-surface-300 flex items-center justify-between gap-2 px-1 text-xs">
      <label :for="reputationFilterId">
        {{ t('page.tasks.map.raid_plan.trader_reputation') }}
      </label>
      <select
        :id="reputationFilterId"
        v-model="minimumReputation"
        class="bg-surface-800 border-surface-700 text-surface-100 focus-visible:ring-primary-400 min-h-8 min-w-0 rounded-md border px-2 text-xs focus-visible:ring-2"
      >
        <option :value="null">
          {{ t('page.tasks.map.raid_plan.any_reward', 'Any reward') }}
        </option>
        <option :value="0">
          {{ t('page.tasks.map.raid_plan.any_reputation_gain', 'Any gain') }}
        </option>
        <option v-for="amount in reputationOptions" :key="amount" :value="amount">
          {{
            t(
              'page.tasks.map.raid_plan.minimum_reputation',
              { amount: n(amount, { minimumFractionDigits: 2, maximumFractionDigits: 20 }) },
              '+{amount} or more'
            )
          }}
        </option>
      </select>
    </div>
    <p
      v-if="allHidden"
      data-testid="map-raid-plan-all-hidden"
      class="text-warning-300 px-1 text-xs"
      role="status"
    >
      {{ t('page.tasks.map.raid_plan.all_hidden_hint') }}
    </p>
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
      reputationOptions: readonly number[];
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
  const reputationFilterId = useId();
  const { n, t } = useI18n({ useScope: 'global' });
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
  const allHidden = computed(
    () => rows.value.length > 0 && hiddenCount.value === rows.value.length
  );
  const summaryText = computed(() => {
    const params = { hidden: hiddenCount.value, total: rows.value.length };
    if (params.hidden > 0) return t('page.tasks.map.raid_plan.summary_hidden', params);
    if (minimumReputation.value === null) return t('page.tasks.map.raid_plan.summary_all', params);
    if (params.total === 0) {
      return t(
        'page.tasks.map.raid_plan.no_reputation_matches',
        'No mapped quests match this filter.'
      );
    }
    return t('page.tasks.map.raid_plan.reputation_quests_shown', params.total);
  });
  const showOnly = (taskId: string) => {
    preferencesStore.showOnlyMapTask(taskId, taskIds.value);
  };
  const showAll = () => {
    preferencesStore.clearMapTaskVisibility(taskIds.value);
  };
</script>
