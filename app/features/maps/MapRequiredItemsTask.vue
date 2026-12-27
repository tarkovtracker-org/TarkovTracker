<template>
  <li
    class="hover:bg-state-hover -mx-1.5 flex flex-col gap-x-3 gap-y-1 rounded-sm px-1.5 py-1 sm:flex-row"
    :data-task="task.taskId"
  >
    <span class="flex min-w-0 items-start gap-1 text-xs sm:w-52 sm:shrink-0 sm:py-1">
      <UIcon
        v-if="task.pinned"
        name="i-mdi-pin"
        class="h-3.5 w-3.5 shrink-0"
        :style="{ color: pinnedAccent }"
        role="img"
        :aria-label="$t('page.tasks.pinned_tasks_section')"
      />
      <NuxtLink
        replace
        :to="taskLink"
        class="text-link hover:text-link-hover focus-visible:ring-primary-400 min-w-0 rounded-sm font-semibold break-words hover:underline focus:outline-none focus-visible:ring-2"
      >
        {{ task.taskName }}
      </NuxtLink>
    </span>
    <span class="flex min-w-0 flex-1 flex-wrap gap-1.5">
      <MapRequiredItemChip
        v-for="item in task.items"
        :key="item.id"
        :item="item"
        :show-players="showPlayers"
      />
    </span>
  </li>
</template>
<script setup lang="ts">
  import MapRequiredItemChip from '@/features/maps/MapRequiredItemChip.vue';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import type { TaskRequirement } from '@/features/maps/composables/useMapRequiredItems';
  const props = defineProps<{ task: TaskRequirement; showPlayers: boolean }>();
  const route = useRoute();
  const preferencesStore = usePreferencesStore();
  const pinnedAccent = computed(() => preferencesStore.getMapMarkerColors.PINNED_OBJECTIVE);
  // Same link a map marker uses: it scrolls to the task card and highlights the objective.
  const taskLink = computed(() => ({
    query: {
      ...route.query,
      task: props.task.taskId,
      highlightObjective: props.task.objectiveId,
    },
  }));
</script>
