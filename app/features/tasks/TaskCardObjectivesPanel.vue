<template>
  <Transition
    :css="false"
    @before-enter="onObjectivesBeforeEnter"
    @enter="onObjectivesEnter"
    @after-enter="onObjectivesAfterEnter"
    @before-leave="onObjectivesBeforeLeave"
    @leave="onObjectivesLeave"
  >
    <div v-if="expanded" :id="`objectives-content-${taskId}`" class="px-3 pb-1.5">
      <QuestObjectivesPlaceholder
        v-if="showObjectivesPlaceholder"
        :load-failed="objectivesLoadFailed"
        :objectives="categorizedObjectives.relevant"
        @retry="metadataStore.fetchTaskObjectivesData()"
      />
      <QuestObjectives
        v-else
        :objectives="categorizedObjectives.relevant"
        :irrelevant-count="categorizedObjectives.irrelevant.length"
        :uncompleted-irrelevant="categorizedObjectives.uncompletedIrrelevant.length"
      />
    </div>
  </Transition>
</template>
<script setup lang="ts">
  import QuestObjectives from '@/features/tasks/QuestObjectives.vue';
  import QuestObjectivesPlaceholder from '@/features/tasks/QuestObjectivesPlaceholder.vue';
  import {
    categorizeObjectivesForMapView,
    resolveSelectedMapIds,
  } from '@/features/tasks/taskCardHelpers';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useTarkovStore } from '@/stores/useTarkov';
  import type { TaskObjective } from '@/types/tarkov';
  const props = defineProps<{
    taskId: string;
    /** Whether the objectives list is disclosed; the list animates its height in and out. */
    expanded: boolean;
    objectives: TaskObjective[];
    isMapView: boolean;
  }>();
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  const tarkovStore = useTarkovStore();
  const selectedMapIds = computed(() => {
    return resolveSelectedMapIds(
      preferencesStore.getTaskMapView,
      metadataStore.mapsWithSvg as Array<{ id: string; mergedIds?: string[] }>
    );
  });
  /**
   * Consolidated objective categorization - single pass through objectives array.
   * Categorizes objectives into relevant, irrelevant, and uncompleted irrelevant.
   */
  const categorizedObjectives = computed(() => {
    return categorizeObjectivesForMapView({
      isMapView: props.isMapView,
      isObjectiveComplete: (objectiveId) => tarkovStore.isTaskObjectiveComplete(objectiveId),
      mapIds: selectedMapIds.value,
      objectives: props.objectives,
    });
  });
  const showObjectivesPlaceholder = computed(() => {
    // Keep already loaded objectives visible.
    if (props.objectives.length > 0) return false;
    return metadataStore.tasksObjectivesPending || !metadataStore.tasksObjectivesHydrated;
  });
  const objectivesLoadFailed = computed(
    () => !metadataStore.tasksObjectivesPending && Boolean(metadataStore.tasksObjectivesError)
  );
  const OBJECTIVES_ENTER_MS = 150;
  const OBJECTIVES_LEAVE_MS = 120;
  const onObjectivesBeforeEnter = (el: Element) => {
    const htmlEl = el as HTMLElement;
    htmlEl.style.maxHeight = '0';
    htmlEl.style.overflow = 'hidden';
    htmlEl.style.opacity = '0';
  };
  const onObjectivesEnter = (el: Element, done: () => void) => {
    const htmlEl = el as HTMLElement;
    const height = htmlEl.scrollHeight;
    htmlEl.style.transition = `max-height ${OBJECTIVES_ENTER_MS}ms ease-out, opacity ${OBJECTIVES_ENTER_MS}ms ease-out`;
    requestAnimationFrame(() => {
      htmlEl.style.maxHeight = `${height}px`;
      htmlEl.style.opacity = '1';
    });
    setTimeout(done, OBJECTIVES_ENTER_MS + 10);
  };
  const onObjectivesAfterEnter = (el: Element) => {
    const htmlEl = el as HTMLElement;
    htmlEl.style.maxHeight = '';
    htmlEl.style.overflow = '';
    htmlEl.style.transition = '';
  };
  const onObjectivesBeforeLeave = (el: Element) => {
    const htmlEl = el as HTMLElement;
    htmlEl.style.maxHeight = `${htmlEl.scrollHeight}px`;
    htmlEl.style.overflow = 'hidden';
  };
  const onObjectivesLeave = (el: Element, done: () => void) => {
    const htmlEl = el as HTMLElement;
    htmlEl.style.transition = `max-height ${OBJECTIVES_LEAVE_MS}ms ease-in, opacity ${OBJECTIVES_LEAVE_MS}ms ease-in`;
    requestAnimationFrame(() => {
      htmlEl.style.maxHeight = '0';
      htmlEl.style.opacity = '0';
    });
    setTimeout(done, OBJECTIVES_LEAVE_MS + 10);
  };
</script>
