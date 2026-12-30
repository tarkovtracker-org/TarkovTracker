<template>
  <div v-if="needs.length" class="mt-1.5 space-y-1.5 pl-6" data-weapon-build-items>
    <div
      v-for="need in needs"
      :key="need.id"
      class="border-line flex w-full min-w-0 flex-wrap items-center gap-2 rounded-md border bg-white/5 px-1.5 py-1"
    >
      <!-- A checkbox stays beside the name; the wider counter moves below it in tight rows. -->
      <div
        class="flex min-w-0 flex-1 items-center gap-2"
        :class="{ 'basis-68': neededCountOf(need) > 1 }"
      >
        <ObjectiveItemDisplay :primary-item="need.item" :fallback-name="need.item?.name ?? ''" />
      </div>
      <div class="ml-auto shrink-0">
        <input
          v-if="neededCountOf(need) === 1"
          type="checkbox"
          class="accent-primary-500 focus-visible:ring-primary-400 h-4 w-4 cursor-pointer rounded focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60"
          :aria-label="`${t('needed_items.mark_collected')}: ${need.item?.name}`"
          :checked="progress.storedCountOf(need) >= 1"
          :disabled="isParentTaskLocked"
          @change="setCount(need, progress.storedCountOf(need) >= 1 ? 0 : 1)"
        />
        <ObjectiveCountControls
          v-else
          :current-count="progress.storedCountOf(need)"
          :needed-count="neededCountOf(need)"
          :disabled="isParentTaskLocked"
          @decrease="setCount(need, progress.storedCountOf(need) - 1)"
          @increase="setCount(need, progress.storedCountOf(need) + 1)"
          @toggle="
            setCount(
              need,
              progress.storedCountOf(need) >= neededCountOf(need) ? 0 : neededCountOf(need)
            )
          "
          @set-count="(count) => setCount(need, count)"
        />
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import {
    neededCountOf,
    useNeededItemProgress,
  } from '@/features/neededitems/useNeededItemProgress';
  import ObjectiveCountControls from '@/features/tasks/ObjectiveCountControls.vue';
  import ObjectiveItemDisplay from '@/features/tasks/ObjectiveItemDisplay.vue';
  import { trackTaskProgressInteractionKey } from '@/features/tasks/task-context';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { useTarkovStore } from '@/stores/useTarkov';
  import type { NeededItemTaskObjective } from '@/types/tarkov';
  const props = defineProps<{ objectiveId: string }>();
  const { t } = useI18n({ useScope: 'global' });
  const metadataStore = useMetadataStore();
  const tarkovStore = useTarkovStore();
  const progress = useNeededItemProgress();
  const trackProgress = inject(trackTaskProgressInteractionKey, null);
  // Consume the same records as Needed Items, including its existing part progress IDs.
  const needs = computed(() =>
    metadataStore.neededItemTaskObjectives.filter(
      (need) => (need.sourceObjectiveId ?? need.id) === props.objectiveId
    )
  );
  const isParentTaskLocked = computed(() =>
    needs.value.some(
      (need) => tarkovStore.isTaskComplete(need.taskId) || tarkovStore.isTaskFailed(need.taskId)
    )
  );
  const setCount = (need: NeededItemTaskObjective, count: number) => {
    if (isParentTaskLocked.value) return;
    progress.setCount(need, Math.max(0, Math.min(neededCountOf(need), count)));
    trackProgress?.(need.taskId, 'objective_progress');
  };
</script>
