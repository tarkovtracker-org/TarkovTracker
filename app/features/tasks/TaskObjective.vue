<template>
  <div
    :id="`objective-${props.objective.id}`"
    v-bind="rowInteraction"
    class="group -mx-1.5 flex items-start gap-2 rounded-md px-1.5 py-1 transition-colors"
    :class="rowClasses"
    @click="handleRowClick"
    @keydown.enter.self="handleRowClick"
    @keydown.space.self.prevent="handleRowClick"
    @mouseenter="objectiveMouseEnter()"
    @mouseleave="objectiveMouseLeave()"
  >
    <UIcon
      :name="displayObjectiveIcon"
      aria-hidden="true"
      class="mt-0.5 h-4 w-4 shrink-0"
      :class="objectiveIconClass"
    />
    <div
      class="flex min-w-0 flex-1 flex-wrap gap-2"
      :class="{ 'items-center': isWeaponBuild, 'items-start': !isWeaponBuild }"
    >
      <div class="@container min-w-0 flex-1 basis-48">
        <div class="text-surface-100 text-sm leading-5">
          {{ props.objective?.description }}
          <AppTooltip v-if="objectiveModeCountDifference" :text="objectiveModeCountDifferenceText">
            <UBadge
              variant="soft"
              size="xs"
              class="ml-1 text-[10px] font-semibold uppercase"
              :class="currentModeBadgeClass"
            >
              {{ currentModeBadgeLabel }}
            </UBadge>
          </AppTooltip>
          <span
            v-if="props.objective.optional"
            class="text-warning-300 ml-1 text-[10px] font-semibold uppercase"
          >
            ({{ t('common.optional') }})
          </span>
          <ObjectiveLabLightsBadge :maps="props.objective.maps" />
          <ObjectiveNeedsBadge v-if="needsPlacement === 'description'" v-bind="needsBadge" />
        </div>
        <ObjectiveRequiredItems
          v-if="objectiveRequiredKeys.length"
          variant="keys"
          :required-keys="objectiveRequiredKeys"
          :paused="objectiveItemDisplayProps.paused"
        >
          <ObjectiveNeedsBadge v-if="needsPlacement === 'keys'" v-bind="needsBadge" />
        </ObjectiveRequiredItems>
        <div
          v-if="objectiveItemDisplayProps.acceptedItems.length"
          class="border-surface-700/50 bg-surface-800/30 mt-1.5 flex items-center gap-1.5 rounded-md border px-2 py-1.5"
          data-objective-display
        >
          <div class="flex min-w-0 items-center gap-1.5">
            <ObjectiveItemDisplay v-bind="objectiveItemDisplayProps" />
          </div>
          <ObjectiveNeedsBadge v-if="needsPlacement === 'items'" v-bind="needsBadge" />
        </div>
        <ObjectiveRequiredItems
          v-if="hasObjectiveEquipment"
          variant="equipment"
          :equipment="objectiveEquipment.equipment"
          :accepted-equipment="objectiveEquipment.choices"
          :paused="objectiveItemDisplayProps.paused"
        >
          <ObjectiveNeedsBadge v-if="needsPlacement === 'equipment'" v-bind="needsBadge" />
        </ObjectiveRequiredItems>
      </div>
      <div class="ml-auto flex shrink-0 items-center gap-2" data-objective-controls>
        <AppTooltip v-if="hasMapLocation" :text="t('page.tasks.questcard.jump_to_map')">
          <button
            type="button"
            class="focus-visible:ring-primary-400 focus-visible:ring-offset-surface-900 text-surface-300 border-line flex h-7 w-7 items-center justify-center rounded-md border bg-white/5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            :class="jumpToMapButtonClass"
            :aria-label="t('page.tasks.questcard.jump_to_map')"
            :disabled="isJumpToMapDisabled"
            @click.stop="onJumpToMapClick"
          >
            <UIcon name="i-mdi-map-marker" aria-hidden="true" class="h-4 w-4" />
          </button>
        </AppTooltip>
        <ObjectiveCountControls
          v-if="neededCount > 1"
          :current-count="currentObjectiveCount"
          :needed-count="neededCount"
          :disabled="isParentTaskLocked"
          @decrease="decreaseCount"
          @increase="increaseCount"
          @toggle="toggleCount"
          @set-count="setCount"
        />
        <AppTooltip v-else :text="completionActionLabel">
          <button
            type="button"
            class="focus-visible:ring-primary-400 focus-visible:ring-offset-surface-900 flex h-7 w-7 items-center justify-center rounded-md border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed"
            :aria-label="toggleObjectiveLabel"
            :aria-pressed="isComplete"
            :disabled="isParentTaskLocked"
            :class="completionButton.class"
            @click="toggleObjectiveCompletion()"
          >
            <UIcon :name="completionButton.icon" aria-hidden="true" class="h-4 w-4" />
          </button>
        </AppTooltip>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { useTaskAccountScope } from '@/composables/useTaskAccountScope';
  import ObjectiveCountControls from '@/features/tasks/ObjectiveCountControls.vue';
  import ObjectiveItemDisplay from '@/features/tasks/ObjectiveItemDisplay.vue';
  import ObjectiveLabLightsBadge from '@/features/tasks/ObjectiveLabLightsBadge.vue';
  import ObjectiveNeedsBadge from '@/features/tasks/ObjectiveNeedsBadge.vue';
  import ObjectiveRequiredItems from '@/features/tasks/ObjectiveRequiredItems.vue';
  import {
    isMapViewKey,
    jumpToMapObjectiveKey,
    trackTaskProgressInteractionKey,
  } from '@/features/tasks/task-context';
  import { OBJECTIVE_ICON_MAP } from '@/features/tasks/task-objective-constants';
  import { getTaskEquipmentDisplay } from '@/features/tasks/task-objective-equipment';
  import { objectiveHasMapLocation } from '@/features/tasks/task-objective-helpers';
  import {
    planCountDecrease,
    planCountIncrease,
    planCountSet,
    planCountToggle,
    type ObjectiveCountChange,
  } from '@/features/tasks/taskCardView';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useProgressStore } from '@/stores/useProgress';
  import { useSystemStoreWithSupabase } from '@/stores/useSystemStore';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { GAME_MODES } from '@/utils/constants';
  import { distinctObjectiveItems, objectiveEquipmentItems } from '@/utils/tasks/equipment';
  import type { TarkovItem, TaskObjective } from '@/types/tarkov';
  const FALLBACK_IS_MAP_VIEW_REF = ref(false);
  const { t } = useI18n({ useScope: 'global' });
  const jumpToMapObjective = inject(jumpToMapObjectiveKey, null);
  const isMapView = inject(isMapViewKey, FALLBACK_IS_MAP_VIEW_REF);
  const trackTaskProgressInteraction = inject(trackTaskProgressInteractionKey, null);
  const { systemStore } = useSystemStoreWithSupabase();
  // Define the props for the component
  const props = defineProps<{
    objective: TaskObjective;
  }>();
  const metadataStore = useMetadataStore();
  const { canEditMapTask, isTeamMap, needsTask } = useTaskAccountScope();
  const isWeaponBuild = computed(() => props.objective.type === 'buildWeapon');
  const objectives = computed(() => metadataStore.objectives);
  const tarkovStore = useTarkovStore();
  const progressStore = useProgressStore();
  const preferencesStore = usePreferencesStore();
  const activeUserView = computed(() => preferencesStore.getTaskUserView);
  // Computed property to check if user has a team (for reactivity)
  const userHasTeam = computed(() => {
    return !!systemStore.userTeam;
  });
  const isComplete = computed(() => {
    return tarkovStore.isTaskObjectiveComplete(props.objective.id);
  });
  const objectiveLabel = computed(() => {
    return props.objective.description || t('common.objective');
  });
  const completionActionLabel = computed(() =>
    isComplete.value ? t('page.tasks.questcard.uncomplete') : t('common.complete')
  );
  const toggleObjectiveLabel = computed(() => {
    return `${completionActionLabel.value}: ${objectiveLabel.value}`;
  });
  const objectiveAriaLabel = computed(() => {
    const optionalPrefix = props.objective.optional ? `${t('common.optional')}. ` : '';
    const status = isComplete.value
      ? t('common.completed')
      : t('page.tasks.questcard.not_completed');
    return `${optionalPrefix}${objectiveLabel.value}. ${status}. ${completionActionLabel.value}.`;
  });
  const completionButton = computed(() =>
    isComplete.value
      ? {
          class:
            'bg-success-600 border-success-500 hover:bg-success-500 text-white disabled:opacity-60',
          icon: 'i-mdi-check',
        }
      : {
          class:
            'text-surface-300 border-line hover:bg-state-pressed bg-white/5 disabled:opacity-60',
          icon: 'i-mdi-circle-outline',
        }
  );
  const fullObjective = computed(() => {
    return objectives.value.find((o) => o.id == props.objective.id);
  });
  const currentObjective = computed(() => fullObjective.value ?? props.objective);
  const objectiveRequiredKeys = computed(() => {
    const keys = fullObjective.value?.requiredKeys ?? props.objective.requiredKeys;
    return (keys ?? []).filter((group) => group.length > 0);
  });
  const weaponAlternatives = computed(() => {
    const { type, usingWeapon } = currentObjective.value;
    // Only a flat weapon list expresses a pool of individual alternatives.
    if (type !== 'shoot' || !Array.isArray(usingWeapon) || usingWeapon.some(Array.isArray)) {
      return [];
    }
    return distinctObjectiveItems(objectiveEquipmentItems(usingWeapon));
  });
  const sellItems = computed(() => {
    const { item, items } = currentObjective.value;
    const accepted = distinctObjectiveItems(items?.length ? items : [item]);
    return { field: undefined, items: accepted, primary: item ?? accepted[0] };
  });
  const getItemAlternatives = (field: 'useAny' | 'items') => {
    const items = distinctObjectiveItems(currentObjective.value[field] ?? []);
    return items.length > 1 ? { field, items, primary: items[0] } : undefined;
  };
  const useItemAlternatives = computed(() =>
    currentObjective.value.type === 'useItem' ? getItemAlternatives('useAny') : undefined
  );
  const groupedItems = computed(() => {
    if (currentObjective.value.type === 'sellItem') return sellItems.value;
    if (weaponAlternatives.value.length > 1) {
      const items = weaponAlternatives.value;
      return { field: 'usingWeapon' as const, items, primary: items[0] };
    }
    return useItemAlternatives.value ?? getItemAlternatives('items');
  });
  const withoutGroupedItems = (
    objective: TaskObjective,
    field: 'items' | 'useAny' | 'usingWeapon',
    alternatives: TarkovItem[]
  ) => {
    const remaining = { ...objective, [field]: undefined };
    if (field === 'useAny') {
      const acceptedIds = new Set(alternatives.map((item) => item.id));
      remaining.items = remaining.items?.filter((item) => !acceptedIds.has(item?.id));
    }
    return remaining;
  };
  const objectiveEquipment = computed(() => {
    const objective = currentObjective.value;
    if (objective.type === 'sellItem') return { equipment: [], choices: [] };
    const group = groupedItems.value;
    return getTaskEquipmentDisplay(
      group?.field ? withoutGroupedItems(objective, group.field, group.items) : objective
    );
  });
  const hasObjectiveEquipment = computed(
    () =>
      objectiveEquipment.value.equipment.length > 0 || objectiveEquipment.value.choices.length > 0
  );
  const parentTaskId = computed(() => {
    return fullObjective.value?.taskId ?? props.objective.taskId;
  });
  const isParentTaskComplete = computed(() => {
    const taskId = parentTaskId.value;
    if (!taskId) return false;
    return tarkovStore.isTaskComplete(taskId) && !tarkovStore.isTaskFailed(taskId);
  });
  const isParentTaskFailed = computed(() => {
    const taskId = parentTaskId.value;
    if (!taskId) return false;
    return tarkovStore.isTaskFailed(taskId);
  });
  const canEditProgress = computed(() => !parentTaskId.value || canEditMapTask(parentTaskId.value));
  const isParentTaskLocked = computed(() => {
    if (!canEditProgress.value) return true;
    return isParentTaskComplete.value || isParentTaskFailed.value;
  });
  const objectiveItemDisplayProps = computed(() => ({
    primaryItem: groupedItems.value?.primary,
    acceptedItems: groupedItems.value?.items ?? [],
    fallbackName: props.objective.description ?? '',
    paused: isParentTaskLocked.value || isComplete.value,
  }));
  const objectiveIconClass = computed(() => {
    if (isComplete.value) return 'text-success-300';
    if (isParentTaskLocked.value) return 'text-surface-400';
    return 'text-surface-300 group-hover:text-surface-200';
  });
  const isRowInteractive = computed(() => !isParentTaskLocked.value);
  const rowInteraction = computed(() =>
    isRowInteractive.value
      ? { role: 'button', tabindex: 0, 'aria-label': objectiveAriaLabel.value }
      : { 'aria-disabled': true }
  );
  const rowClasses = computed(() => [
    isComplete.value ? 'bg-success-500/10' : '',
    isRowInteractive.value
      ? 'focus-visible:ring-primary-400 focus-visible:ring-offset-surface-900 cursor-pointer hover:bg-state-hover focus-visible:ring-2 focus-visible:ring-offset-2'
      : 'opacity-80',
  ]);
  const userNeeds = computed(() => {
    const taskId = parentTaskId.value;
    if (!taskId) return [];
    const completions = progressStore.objectiveCompletions?.[props.objective.id];
    if (isTeamMap.value) {
      const task = metadataStore.getTaskById(taskId);
      if (!task) return [];
      return Object.keys(progressStore.visibleTeamStores).filter(
        (teamId) => needsTask(task, teamId) && completions?.[teamId] !== true
      );
    }
    const unlocked = progressStore.unlockedTasks[taskId] ?? {};
    return Object.keys(unlocked).filter(
      (teamId) => unlocked[teamId] && completions?.[teamId] === false
    );
  });
  const showTeamNeeds = computed(
    () => userHasTeam.value && activeUserView.value === 'all' && userNeeds.value.length > 0
  );
  const needsBadge = computed(() => ({
    taskId: parentTaskId.value ?? '',
    userIds: userNeeds.value,
  }));
  /** The row that carries the needs badge, so it never takes a line of its own. */
  const needsPlacement = computed(() => {
    if (!showTeamNeeds.value) return null;
    if (hasObjectiveEquipment.value) return 'equipment';
    if (objectiveItemDisplayProps.value.acceptedItems.length) return 'items';
    return objectiveRequiredKeys.value.length ? 'keys' : 'description';
  });
  const isHovered = ref(false);
  const objectiveMouseEnter = () => {
    if (isParentTaskLocked.value) return;
    isHovered.value = true;
  };
  const objectiveMouseLeave = () => {
    isHovered.value = false;
  };
  const objectiveIcon = computed(() => {
    if (isHovered.value) {
      return isComplete.value ? 'mdi-close-circle' : 'mdi-check-circle';
    }
    const type = props.objective.type;
    if (type && type in OBJECTIVE_ICON_MAP) {
      return OBJECTIVE_ICON_MAP[type as keyof typeof OBJECTIVE_ICON_MAP];
    }
    return 'mdi-help-circle';
  });
  const displayObjectiveIcon = computed(() =>
    objectiveIcon.value.startsWith('mdi-') ? `i-${objectiveIcon.value}` : objectiveIcon.value
  );
  const objectiveModeCountDifference = computed(() =>
    metadataStore.getObjectiveModeCountDifference(props.objective.id)
  );
  const currentGameMode = computed(() => tarkovStore.getCurrentGameMode());
  const currentModeBadgeLabel = computed(() => {
    if (currentGameMode.value === GAME_MODES.PVE) return t('common.pve', 'PvE');
    if (currentGameMode.value === GAME_MODES.SEASONAL) {
      return t('common.seasonal_pvp', 'Seasonal PvP');
    }
    return t('common.pvp', 'PvP');
  });
  const currentModeBadgeClass = computed(() => {
    if (currentGameMode.value === GAME_MODES.PVE) {
      return 'border border-pve-500/30 bg-pve-700/25 text-pve-200 light:border-pve-600/40 light:text-pve-900';
    }
    if (currentGameMode.value === GAME_MODES.SEASONAL) {
      return 'border border-warning-500/30 bg-warning-700/20 text-warning-200 light:border-warning-600/40 light:text-warning-900';
    }
    return 'border border-pvp-500/30 bg-pvp-700/25 text-pvp-200 light:border-pvp-600/40 light:text-pvp-900';
  });
  const objectiveModeCountDifferenceText = computed(() => {
    const difference = objectiveModeCountDifference.value;
    if (!difference) return '';
    return `${t('common.pvp')} ${difference.pvp} • ${t('common.pve')} ${difference.pve}`;
  });
  const neededCount = computed(() => fullObjective.value?.count ?? props.objective.count ?? 1);
  const hasMapLocation = computed(() => {
    if (!isMapView.value) return false;
    return objectiveHasMapLocation(props.objective, fullObjective.value);
  });
  const shouldShowCompletedOnMap = computed(() =>
    ['completed', 'all'].includes(preferencesStore.getTaskSecondaryView)
  );
  const isJumpToMapDisabled = computed(() => isComplete.value && !shouldShowCompletedOnMap.value);
  const jumpToMapButtonClass = computed(() =>
    isJumpToMapDisabled.value ? 'cursor-not-allowed opacity-50' : 'hover:bg-state-pressed'
  );
  const onJumpToMapClick = (event: MouseEvent) => {
    if (isJumpToMapDisabled.value) return;
    (event.currentTarget as HTMLElement | null)?.blur();
    jumpToMapObjective?.(props.objective.id);
  };
  const trackDashboardFocusProgress = () => {
    const taskId = parentTaskId.value;
    if (!taskId) return;
    trackTaskProgressInteraction?.(taskId, 'objective_progress');
  };
  const isObjectiveControlEvent = (event: Event) =>
    event.target instanceof Element &&
    Boolean(event.target.closest('[data-objective-controls], [data-objective-display]'));
  const handleRowClick = (event: Event) => {
    if (isObjectiveControlEvent(event)) return;
    if (isParentTaskLocked.value) return;
    if (neededCount.value > 1) {
      toggleCount();
      return;
    }
    toggleObjectiveCompletion();
  };
  const toggleObjectiveCompletion = () => {
    if (isParentTaskLocked.value) return;
    if (isComplete.value) {
      const currentCount = currentObjectiveCount.value;
      const requiredCount = neededCount.value;
      if (currentCount >= requiredCount) {
        tarkovStore.setObjectiveCount(props.objective.id, Math.max(0, requiredCount - 1));
      }
    }
    tarkovStore.toggleTaskObjectiveComplete(props.objective.id);
    trackDashboardFocusProgress();
  };
  const currentObjectiveCount = computed(() => {
    return tarkovStore.getObjectiveCount(props.objective.id);
  });
  // Watch for objective completion to auto-complete item collection
  watch(isComplete, (newVal) => {
    if (newVal && canEditProgress.value) {
      const requiredCount = neededCount.value;
      if (requiredCount > 1) {
        tarkovStore.setObjectiveCount(props.objective.id, requiredCount);
      }
    }
  });
  const setObjectiveCompletion = (complete: boolean) => {
    if (complete === Boolean(isComplete.value)) return;
    if (complete) tarkovStore.setTaskObjectiveComplete(props.objective.id);
    else tarkovStore.setTaskObjectiveUncomplete(props.objective.id);
  };
  // Completion is read after the count write, as each control applies it on top of the new count.
  const commitCountChange = (change: ObjectiveCountChange | null) => {
    if (!change) return;
    tarkovStore.setObjectiveCount(props.objective.id, change.count);
    if (change.complete !== undefined) setObjectiveCompletion(change.complete);
    trackDashboardFocusProgress();
  };
  const decreaseCount = () => {
    if (isParentTaskLocked.value) return;
    commitCountChange(planCountDecrease(currentObjectiveCount.value, neededCount.value));
  };
  const increaseCount = () => {
    if (isParentTaskLocked.value) return;
    commitCountChange(planCountIncrease(currentObjectiveCount.value, neededCount.value));
  };
  const toggleCount = () => {
    if (isParentTaskLocked.value) return;
    commitCountChange(planCountToggle(currentObjectiveCount.value, neededCount.value));
  };
  /**
   * Set count to a specific value (from direct input)
   */
  const setCount = (newCount: number) => {
    if (isParentTaskLocked.value) return;
    commitCountChange(planCountSet(newCount, neededCount.value));
  };
</script>
