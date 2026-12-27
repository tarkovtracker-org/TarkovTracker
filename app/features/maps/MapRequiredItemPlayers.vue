<template>
  <span class="text-surface-300 inline-flex min-w-0 flex-wrap gap-x-1.5 px-1 py-0.5">
    <template v-for="(player, index) in item.players" :key="player.id">
      <span v-if="index > 0" aria-hidden="true">·</span>
      <span class="min-w-0 break-words" :data-player="player.id">
        {{ getName(player.id) }}
        <span v-if="showAmounts" class="text-surface-100 font-semibold tabular-nums">
          {{ player.count }}
        </span>
      </span>
    </template>
  </span>
</template>
<script setup lang="ts">
  import { useProgressStore } from '@/stores/useProgress';
  import type { RequiredItem } from '@/features/maps/composables/useMapRequiredItems';
  const props = defineProps<{ item: RequiredItem }>();
  const { t } = useI18n({ useScope: 'global' });
  const progressStore = useProgressStore();
  // A key can be shared, and one player's amount is already the total.
  const showAmounts = computed(() => props.item.kind === 'item' && props.item.players.length > 1);
  const getName = (id: string): string =>
    id === 'self' ? t('page.tasks.map.you') : progressStore.getDisplayName(id);
</script>
