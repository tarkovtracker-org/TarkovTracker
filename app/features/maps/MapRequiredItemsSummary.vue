<template>
  <section
    v-if="players.length > 0"
    class="bg-surface-800/50 mt-4 mb-4 shrink-0 rounded-lg p-4"
    data-testid="map-required-items"
  >
    <div class="mb-3 flex items-center gap-2">
      <div
        class="bg-primary-500/15 border-primary-500/25 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border"
      >
        <UIcon
          name="i-mdi-briefcase-variant-outline"
          class="text-primary-300 h-4 w-4"
          aria-hidden="true"
        />
      </div>
      <h3 class="text-surface-100 min-w-0 text-[15px] font-semibold">
        {{ $t('page.tasks.map.required_items_summary') }}
      </h3>
    </div>
    <div class="grid grid-cols-1 gap-x-8 gap-y-5" :class="{ 'xl:grid-cols-2': players.length > 1 }">
      <MapRequiredItemsPlayer
        v-for="player in players"
        :key="player.playerId"
        :data-player="player.playerId"
        :heading="showPlayerNames ? playerHeading(player.playerId) : undefined"
        :tasks="player.tasks"
      />
    </div>
  </section>
</template>
<script setup lang="ts">
  import { useMapRequiredItems } from '@/features/maps/composables/useMapRequiredItems';
  import MapRequiredItemsPlayer from '@/features/maps/MapRequiredItemsPlayer.vue';
  import { useProgressStore } from '@/stores/useProgress';
  import type { MapObjectiveVisibility } from '@/composables/useMapObjectiveMarks';
  import type { Task } from '@/types/tarkov';
  const props = defineProps<{
    mapId: string;
    tasks: Task[];
    objectiveVisibility: ReadonlyMap<string, MapObjectiveVisibility>;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const progressStore = useProgressStore();
  const players = useMapRequiredItems({
    mapId: computed(() => props.mapId),
    tasks: computed(() => props.tasks),
    objectiveVisibility: computed(() => props.objectiveVisibility),
  });
  // Without teammates every row is the local player's, so naming them adds nothing.
  const showPlayerNames = computed(() =>
    players.value.some((player) => player.playerId !== 'self')
  );
  const playerHeading = (playerId: string): string =>
    playerId === 'self'
      ? t('page.tasks.map.required_by_you')
      : t('page.tasks.map.required_by', { name: progressStore.getDisplayName(playerId) });
</script>
