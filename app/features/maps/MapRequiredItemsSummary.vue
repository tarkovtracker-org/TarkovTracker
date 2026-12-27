<template>
  <section
    v-if="groups.length > 0"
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
    <div
      v-for="group in groups"
      :key="group.playerIds.join()"
      class="mt-2"
      :data-players="group.playerIds.join()"
    >
      <h4 v-if="showPlayerNames" class="text-surface-400 mb-0.5 text-xs font-semibold">
        {{ groupHeading(group.playerIds) }}
      </h4>
      <ul>
        <MapRequiredItemsTask v-for="task in group.tasks" :key="task.taskId" :task="task" />
      </ul>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { useMapRequiredItems } from '@/features/maps/composables/useMapRequiredItems';
  import MapRequiredItemsTask from '@/features/maps/MapRequiredItemsTask.vue';
  import { useProgressStore } from '@/stores/useProgress';
  import type { MapObjectiveVisibility } from '@/composables/useMapObjectiveMarks';
  import type { Task } from '@/types/tarkov';
  const props = defineProps<{
    mapId: string;
    tasks: Task[];
    objectiveVisibility: ReadonlyMap<string, MapObjectiveVisibility>;
  }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const progressStore = useProgressStore();
  const groups = useMapRequiredItems({
    mapId: computed(() => props.mapId),
    tasks: computed(() => props.tasks),
    objectiveVisibility: computed(() => props.objectiveVisibility),
  });
  // Without teammates every row is the local player's, so naming them adds nothing.
  const showPlayerNames = computed(() =>
    groups.value.some((group) => group.playerIds.some((id) => id !== 'self'))
  );
  const nameList = computed(() => new Intl.ListFormat(locale.value, { type: 'conjunction' }));
  const groupHeading = (playerIds: string[]): string => {
    const names = playerIds
      .filter((id) => id !== 'self')
      .map((id) => progressStore.getDisplayName(id));
    if (names.length === 0) return t('page.tasks.map.required_by_you');
    const key = playerIds.includes('self') ? 'required_by_you_and' : 'required_by';
    return t(`page.tasks.map.${key}`, { name: nameList.value.format(names) });
  };
</script>
