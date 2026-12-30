<template>
  <div class="space-y-1.5">
    <div class="grid grid-cols-[16px_1fr] items-start gap-2">
      <UIcon :name="`i-${iconName}`" aria-hidden="true" class="text-surface-400 mt-0.5 h-4 w-4" />
      <div class="min-w-0">
        <div class="text-surface-100 flex items-center gap-1.5 text-sm font-medium">
          {{ title }}
          <span v-if="props.optional" class="text-warning-300 text-[10px] font-semibold uppercase">
            ({{ t('common.optional') }})
          </span>
        </div>
      </div>
    </div>
    <div class="@container -mr-1.5 space-y-1.5 pl-6">
      <div
        v-for="row in consolidatedRows"
        :id="rowElementId(row)"
        :key="row.itemKey"
        :data-objective-ids="getRowObjectiveIds(row).join(',')"
        class="flex w-full max-w-full flex-wrap items-center gap-1.5 rounded-md border px-1.5 py-1 transition-colors"
        :class="rowClasses(row)"
      >
        <!-- The basis is what the name needs to stay readable; without that much room the badges and
             counter move below the item. -->
        <div class="flex min-w-0 grow basis-68 items-center gap-1.5">
          <ObjectiveItemDisplay
            :primary-item="getRowPrimaryItem(row)"
            :accepted-items="getRowAcceptedItems(row)"
            :fallback-name="row.meta.itemName"
            :paused="isParentTaskLocked"
          />
        </div>
        <span
          v-if="row.meta.foundInRaid"
          class="bg-kappa-500/20 text-kappa-300 rounded px-1 py-0.5 text-[10px] font-semibold"
        >
          FiR
        </span>
        <span
          v-if="isRowOptional(row)"
          class="bg-warning-500/20 text-warning-300 rounded px-1 py-0.5 text-[10px] font-semibold uppercase"
        >
          {{ t('common.optional') }}
        </span>
        <span
          v-if="isRowReadyToHandOver(row)"
          class="bg-info-500/20 text-info-300 rounded px-1 py-0.5 text-[10px] font-semibold"
        >
          {{ t('common.ready_to_hand_over', 'Ready to hand over') }}
        </span>
        <AppTooltip v-if="rowHasMapLocation(row)" :text="t('page.tasks.questcard.jump_to_map')">
          <button
            type="button"
            class="focus-visible:ring-primary-400 focus-visible:ring-offset-surface-900 text-surface-300 border-line flex h-7 w-7 items-center justify-center rounded-md border bg-white/5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            :class="jumpToMapButtonClass(row)"
            :aria-label="t('page.tasks.questcard.jump_to_map')"
            :disabled="isJumpToMapDisabledForRow(row)"
            @click.stop="onJumpToMapClick($event, row)"
          >
            <UIcon name="i-mdi-map-marker" aria-hidden="true" class="h-4 w-4" />
          </button>
        </AppTooltip>
        <div class="ml-auto">
          <ObjectiveCountControls
            :current-count="row.currentCount"
            :needed-count="row.meta.neededCount"
            :is-complete="row.allComplete"
            :count-disabled="row.countObjectives.length === 0"
            :disabled="isParentTaskLocked"
            @decrease="decreaseCountForRow(row)"
            @increase="increaseCountForRow(row)"
            @toggle="toggleCountForRow(row)"
            @set-count="(value) => setCountForRow(row, value)"
          />
        </div>
      </div>
    </div>
    <ObjectiveRequiredItems
      v-if="groupRequiredKeys.length > 0"
      variant="keys"
      :required-keys="groupRequiredKeys"
      :paused="isParentTaskLocked"
      class="ml-6"
    />
    <ObjectiveRequiredItems
      v-if="groupEquipment.length > 0"
      variant="equipment"
      :equipment="groupEquipment"
      class="ml-6"
    />
  </div>
</template>
<script setup lang="ts">
  import { useTaskAccountScope } from '@/composables/useTaskAccountScope';
  import ObjectiveCountControls from '@/features/tasks/ObjectiveCountControls.vue';
  import ObjectiveItemDisplay from '@/features/tasks/ObjectiveItemDisplay.vue';
  import ObjectiveRequiredItems from '@/features/tasks/ObjectiveRequiredItems.vue';
  import {
    isMapViewKey,
    jumpToMapObjectiveKey,
    trackTaskProgressInteractionKey,
  } from '@/features/tasks/task-context';
  import { objectiveHasMapLocation } from '@/features/tasks/task-objective-helpers';
  import {
    consolidateObjectiveRows,
    pickMapObjectiveId,
    type ConsolidatedObjectiveRow,
    type ObjectiveRow,
    type ObjectiveRowMeta,
  } from '@/features/tasks/taskCardView';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { distinctObjectiveItems } from '@/utils/tasks/equipment';
  import { isHandoverObjective } from '@/utils/tasks/progress';
  import type { TaskObjective, TarkovItem } from '@/types/tarkov';
  const jumpToMapObjective = inject(jumpToMapObjectiveKey, null);
  const isMapView = inject(isMapViewKey, ref(false));
  const trackTaskProgressInteraction = inject(trackTaskProgressInteractionKey, null);
  const props = defineProps<{
    title: string;
    iconName: string;
    objectives: TaskObjective[];
    optional?: boolean;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const tarkovStore = useTarkovStore();
  const metadataStore = useMetadataStore();
  const { canEditMapTask } = useTaskAccountScope();
  const preferencesStore = usePreferencesStore();
  type ConsolidatedRow = ConsolidatedObjectiveRow;
  const fullObjectives = computed(() => metadataStore.objectives);
  const groupRequiredKeys = computed<TarkovItem[][]>(() => {
    const allKeys: TarkovItem[][] = [];
    const seen = new Set<string>();
    for (const objective of props.objectives) {
      const full = fullObjectives.value.find((o) => o.id === objective.id);
      const keys = full?.requiredKeys ?? objective.requiredKeys;
      if (!keys) continue;
      for (const group of keys) {
        if (group.length === 0) continue;
        const groupKey = group
          .map((k) => k.id)
          .sort()
          .join(',');
        if (seen.has(groupKey)) continue;
        seen.add(groupKey);
        allKeys.push(group);
      }
    }
    return allKeys;
  });
  const groupEquipment = computed<TarkovItem[]>(() => {
    const seen = new Set<string>();
    const items: TarkovItem[] = [];
    for (const objective of props.objectives) {
      const full = fullObjectives.value.find((o) => o.id === objective.id);
      const marker = full?.markerItem ?? objective.markerItem;
      if (!marker?.id || seen.has(marker.id)) continue;
      seen.add(marker.id);
      items.push(marker);
    }
    return items;
  });
  const objectiveItem = (source: TaskObjective) =>
    [source.item, source.items?.[0], source.markerItem, source.questItem].find(Boolean);
  const objectiveItemName = (item: TarkovItem | undefined, description?: string) =>
    [item?.name, item?.shortName, description].find(Boolean) || t('common.item');
  const requiredCount = (objective: TaskObjective, full?: TaskObjective) =>
    full?.count ?? objective.count ?? 1;
  const requiresFoundInRaid = (objective: TaskObjective, full?: TaskObjective) =>
    full?.foundInRaid === true || objective.foundInRaid === true;
  const objectiveRows = computed<ObjectiveRow[]>(() => {
    const metaById = new Map<string, ObjectiveRowMeta>();
    for (const objective of props.objectives) {
      const full = fullObjectives.value.find((entry) => entry.id === objective.id);
      const item = (full && objectiveItem(full)) || objectiveItem(objective);
      metaById.set(objective.id, {
        neededCount: requiredCount(objective, full),
        currentCount: tarkovStore.getObjectiveCount(objective.id),
        itemName: objectiveItemName(item, objective.description),
        foundInRaid: requiresFoundInRaid(objective, full),
      });
    }
    return props.objectives.map((objective) => ({ objective, meta: metaById.get(objective.id)! }));
  });
  // Consolidate objectives by item ID - show one card per unique item
  const consolidatedRows = computed<ConsolidatedRow[]>(() =>
    consolidateObjectiveRows(objectiveRows.value, isObjectiveComplete)
  );
  const getRowObjectiveIds = (row: ConsolidatedRow): string[] => {
    return row.objectives.map((objRow) => objRow.objective.id);
  };
  const rowElementId = (row: ConsolidatedRow) => {
    const firstObjectiveId = getRowObjectiveIds(row)[0];
    return firstObjectiveId ? `objective-${firstObjectiveId}` : undefined;
  };
  const rowClasses = (row: ConsolidatedRow) => [
    row.allComplete ? 'border-success-500/50 bg-success-500/10' : 'border-line bg-white/5',
    isParentTaskLocked.value ? 'opacity-70' : '',
  ];
  // Resolve the canonical (primary) item for a consolidated row, preferring the
  // hydrated full objective so we get complete item data.
  const getRowPrimaryItem = (row: ConsolidatedRow): TarkovItem | undefined => {
    const objective = row.objectives[0]?.objective;
    if (!objective) return undefined;
    const full = fullObjectives.value.find((o) => o.id === objective.id);
    return objectiveItem(full ?? objective);
  };
  const acceptedItemsFor = (objective: TaskObjective) => {
    const full = fullObjectives.value.find((entry) => entry.id === objective.id);
    return distinctObjectiveItems(full?.items ?? objective.items ?? []);
  };
  // Consolidated rows can share a choice only when each objective accepts the same items.
  const getRowAcceptedItems = (row: ConsolidatedRow): TarkovItem[] | undefined => {
    const [first, ...others] = row.objectives.map(({ objective }) => acceptedItemsFor(objective));
    if (!first || first.length < 2) return undefined;
    const ids = new Set(first.map((item) => item.id));
    const samePool = (items: TarkovItem[]) =>
      items.length === first.length && items.every((item) => ids.has(item.id));
    return others.every(samePool) ? first : undefined;
  };
  const isRowReadyToHandOver = (row: ConsolidatedRow): boolean =>
    row.currentCount >= row.meta.neededCount &&
    row.countObjectives.some((objRow) => isHandoverObjective(objRow.objective.type));
  const rowHasMapLocation = (row: ConsolidatedRow): boolean => {
    if (!isMapView.value) return false;
    return row.objectives.some((objRow) => {
      const fullObj = fullObjectives.value.find((o) => o.id === objRow.objective.id);
      return objectiveHasMapLocation(objRow.objective, fullObj);
    });
  };
  const mapObjectiveCandidates = (row: ConsolidatedRow) =>
    row.objectives
      .map(({ objective }) => objective)
      .filter((objective) =>
        objectiveHasMapLocation(
          objective,
          fullObjectives.value.find((o) => o.id === objective.id)
        )
      )
      .map((objective) => ({
        id: objective.id,
        complete: tarkovStore.isTaskObjectiveComplete(objective.id),
      }));
  const getMapObjectiveId = (row: ConsolidatedRow): string | null => {
    if (!isMapView.value) return null;
    return pickMapObjectiveId(mapObjectiveCandidates(row), shouldShowCompletedOnMap.value);
  };
  const shouldShowCompletedOnMap = computed(() =>
    ['completed', 'all'].includes(preferencesStore.getTaskSecondaryView)
  );
  const isJumpToMapDisabledForRow = (row: ConsolidatedRow): boolean => {
    const hasLocation = rowHasMapLocation(row);
    const hasIncompleteWithLocation = getMapObjectiveId(row) !== null;
    if (hasIncompleteWithLocation) return false;
    return hasLocation && !shouldShowCompletedOnMap.value;
  };
  const jumpToMapButtonClass = (row: ConsolidatedRow) =>
    isJumpToMapDisabledForRow(row) ? 'cursor-not-allowed opacity-50' : 'hover:bg-state-pressed';
  const onJumpToMapClick = (event: MouseEvent, row: ConsolidatedRow) => {
    const objectiveId = getMapObjectiveId(row);
    if (!objectiveId) return;
    (event.currentTarget as HTMLElement | null)?.blur();
    jumpToMapObjective?.(objectiveId);
  };
  const isObjectiveComplete = (objectiveId: string) => {
    return tarkovStore.isTaskObjectiveComplete(objectiveId);
  };
  const getObjectiveTaskId = (objective: TaskObjective): string | undefined => {
    return (
      objective.taskId ?? fullObjectives.value.find((entry) => entry.id === objective.id)?.taskId
    );
  };
  const parentTaskIds = computed(() => {
    const ids = new Set<string>();
    props.objectives.forEach((objective) => {
      const taskId = getObjectiveTaskId(objective);
      if (taskId) {
        ids.add(taskId);
      }
    });
    return Array.from(ids);
  });
  const isParentTaskComplete = computed(() => {
    return parentTaskIds.value.some(
      (taskId) => tarkovStore.isTaskComplete(taskId) && !tarkovStore.isTaskFailed(taskId)
    );
  });
  const isParentTaskFailed = computed(() => {
    return parentTaskIds.value.some((taskId) => tarkovStore.isTaskFailed(taskId));
  });
  const isParentTaskLocked = computed(() => {
    return (
      isParentTaskComplete.value ||
      isParentTaskFailed.value ||
      parentTaskIds.value.some((id) => !canEditMapTask(id))
    );
  });
  const trackDashboardFocusProgress = () => {
    const taskId = parentTaskIds.value[0];
    if (!taskId) return;
    trackTaskProgressInteraction?.(taskId, 'objective_progress');
  };
  // Update all objectives in a row together
  const decreaseCountForRow = (row: ConsolidatedRow) => {
    if (isParentTaskLocked.value) return;
    if (row.currentCount <= 0) return;
    for (let i = row.countObjectives.length - 1; i >= 0; i--) {
      const obj = row.countObjectives[i];
      if (!obj) continue;
      if (obj.meta.currentCount > 0) {
        const newCount = obj.meta.currentCount - 1;
        tarkovStore.setObjectiveCount(obj.objective.id, newCount);
        trackDashboardFocusProgress();
        break;
      }
    }
  };
  const increaseCountForRow = (row: ConsolidatedRow) => {
    if (isParentTaskLocked.value) return;
    if (row.currentCount >= row.meta.neededCount) return;
    for (const obj of row.countObjectives) {
      if (obj.meta.currentCount < obj.meta.neededCount) {
        const newCount = obj.meta.currentCount + 1;
        tarkovStore.setObjectiveCount(obj.objective.id, newCount);
        trackDashboardFocusProgress();
        break;
      }
    }
  };
  const toggleCountForRow = (row: ConsolidatedRow) => {
    if (isParentTaskLocked.value) return;
    row.objectives.forEach((obj) => {
      if (row.allComplete) {
        if (isObjectiveComplete(obj.objective.id)) {
          tarkovStore.setTaskObjectiveUncomplete(obj.objective.id);
        }
      } else if (!isObjectiveComplete(obj.objective.id)) {
        tarkovStore.setTaskObjectiveComplete(obj.objective.id);
      }
    });
    trackDashboardFocusProgress();
  };
  /**
   * Set count to a specific value for a consolidated row (from direct input)
   * Distributes the count across objectives in the row
   */
  const setCountForRow = (row: ConsolidatedRow, newCount: number) => {
    if (isParentTaskLocked.value) return;
    const totalNeeded = row.meta.neededCount;
    const clampedCount = Math.max(0, Math.min(totalNeeded, newCount));
    let remaining = Math.max(0, clampedCount - row.handedOverCount);
    row.countObjectives.forEach((obj) => {
      const objNeeded = obj.meta.neededCount;
      const objCount = Math.min(remaining, objNeeded);
      tarkovStore.setObjectiveCount(obj.objective.id, objCount);
      remaining -= objCount;
    });
    trackDashboardFocusProgress();
  };
  const isRowOptional = (row: ConsolidatedRow): boolean => {
    if (props.optional) return false;
    return row.objectives.every((obj) => obj.objective.optional === true);
  };
</script>
