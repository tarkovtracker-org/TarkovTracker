<template>
  <div class="min-w-0">
    <h4
      v-if="heading"
      class="text-surface-200 mb-1 flex min-w-0 items-center gap-1.5 text-sm font-semibold"
    >
      <UIcon name="i-mdi-account" class="text-surface-400 h-4 w-4 shrink-0" aria-hidden="true" />
      <span class="truncate">{{ heading }}</span>
    </h4>
    <ul class="divide-surface-700/50 divide-y">
      <li
        v-for="task in tasks"
        :key="task.taskId"
        class="grid grid-cols-1 items-center gap-x-4 gap-y-1 py-2 sm:grid-cols-3"
        :data-task="task.taskId"
      >
        <span class="text-surface-300 flex min-w-0 items-center gap-1.5 text-sm">
          <UIcon
            v-if="task.pinned"
            name="i-mdi-pin"
            class="h-4 w-4 shrink-0"
            :style="{ color: pinnedAccent }"
            role="img"
            :aria-label="$t('page.tasks.pinned_tasks_section')"
          />
          <span class="min-w-0 break-words">{{ task.taskName }}</span>
        </span>
        <span class="flex min-w-0 flex-wrap gap-2 sm:col-span-2">
          <ObjectiveRequiredItems
            v-if="task.equipment.length + task.choices.length > 0"
            class="mt-0! min-w-0"
            variant="equipment"
            full-names
            :equipment="task.equipment"
            :accepted-equipment="task.choices"
            :counts="task.counts"
          />
          <ObjectiveRequiredItems
            v-if="task.keyGroups.length > 0"
            class="mt-0! min-w-0"
            variant="keys"
            full-names
            :required-keys="task.keyGroups"
          />
        </span>
      </li>
    </ul>
  </div>
</template>
<script setup lang="ts">
  import ObjectiveRequiredItems from '@/features/tasks/ObjectiveRequiredItems.vue';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import type { TaskRequirement } from '@/features/maps/composables/useMapRequiredItems';
  defineProps<{
    /** Left out when the list only covers the local player. */
    heading?: string;
    tasks: TaskRequirement[];
  }>();
  const preferencesStore = usePreferencesStore();
  const pinnedAccent = computed(() => preferencesStore.getMapMarkerColors.PINNED_OBJECTIVE);
</script>
