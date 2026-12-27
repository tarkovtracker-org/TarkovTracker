<template>
  <section
    v-if="requirements.length > 0"
    class="border-line-subtle mt-2 shrink-0 border-t pt-3"
    data-testid="map-required-items"
  >
    <h3 class="text-surface-100 flex items-center gap-1.5 text-sm font-semibold">
      <UIcon
        name="i-mdi-briefcase-variant-outline"
        class="text-primary-300 h-4 w-4 shrink-0"
        aria-hidden="true"
      />
      {{ $t('page.tasks.map.required_items_summary') }}
    </h3>
    <ul class="mt-2">
      <MapRequiredItemsTask
        v-for="task in requirements"
        :key="task.taskId"
        :task="task"
        :show-players="showPlayers"
      />
    </ul>
  </section>
</template>
<script setup lang="ts">
  import { useMapRequiredItems } from '@/features/maps/composables/useMapRequiredItems';
  import MapRequiredItemsTask from '@/features/maps/MapRequiredItemsTask.vue';
  import type { MapObjectiveVisibility } from '@/composables/useMapObjectiveMarks';
  import type { Task } from '@/types/tarkov';
  const props = defineProps<{
    mapId: string;
    tasks: Task[];
    objectiveVisibility: ReadonlyMap<string, MapObjectiveVisibility>;
  }>();
  const requirements = useMapRequiredItems({
    mapId: computed(() => props.mapId),
    tasks: computed(() => props.tasks),
    objectiveVisibility: computed(() => props.objectiveVisibility),
  });
  // Without teammates every item is the local player's, so naming them adds nothing.
  const showPlayers = computed(() =>
    requirements.value.some((task) =>
      task.items.some((item) => item.players.some(({ id }) => id !== 'self'))
    )
  );
</script>
