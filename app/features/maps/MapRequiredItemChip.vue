<template>
  <span
    class="bg-surface-700/50 inline-flex max-w-full min-w-0 flex-wrap items-center rounded-sm text-xs"
    :data-item="item.id"
  >
    <AppTooltip :text="tooltip">
      <component
        :is="canShowOnMap ? 'button' : 'span'"
        class="text-surface-100 inline-flex min-w-0 items-center gap-1 rounded-sm px-1 py-0.5"
        :class="{
          'hover:bg-state-pressed focus-visible:ring-primary-400 cursor-pointer focus:outline-none focus-visible:ring-2':
            canShowOnMap,
        }"
        v-bind="buttonAttrs"
        @click="showNextLocation"
      >
        <img
          v-if="icon"
          :src="icon"
          alt=""
          loading="lazy"
          class="h-5 w-5 shrink-0 object-contain"
        />
        <UIcon
          v-if="item.kind === 'key'"
          name="i-mdi-key-variant"
          class="text-surface-400 h-3.5 w-3.5 shrink-0"
          aria-hidden="true"
        />
        <span class="max-w-72 truncate">{{ label }}</span>
        <span v-if="item.count > 1" class="text-surface-300 font-semibold tabular-nums">
          x{{ item.count }}
        </span>
        <span v-if="item.spotChoices" class="text-surface-300 shrink-0" data-spot-choices>
          {{ t('page.tasks.map.any_spot', { count: item.spotChoices }) }}
        </span>
        <UIcon
          v-if="canShowOnMap"
          :name="item.spotChoices ? 'i-mdi-map-marker-multiple' : 'i-mdi-map-marker'"
          class="text-primary-300 h-3.5 w-3.5 shrink-0"
          aria-hidden="true"
        />
      </component>
    </AppTooltip>
    <span
      v-if="showPlayers"
      class="text-surface-300 inline-flex min-w-0 flex-wrap gap-x-1.5 px-1 py-0.5"
    >
      <template v-for="(player, index) in players" :key="player.id">
        <span v-if="index > 0" aria-hidden="true">·</span>
        <span class="min-w-0 break-words" :data-player="player.id">
          {{ player.name }}
          <span v-if="showAmounts" class="text-surface-100 font-semibold tabular-nums">
            {{ player.count }}
          </span>
        </span>
      </template>
    </span>
    <AcceptedItemsPopover
      v-if="item.options.length > 1"
      :items="item.options"
      trigger-class="text-surface-300 mr-1 px-1 py-0.5 text-xs"
    />
  </span>
</template>
<script setup lang="ts">
  import { jumpToMapObjectiveKey } from '@/features/tasks/task-context';
  import { itemFullLabel } from '@/features/tasks/taskCardView';
  import { useProgressStore } from '@/stores/useProgress';
  import { getItemDisplayIcon } from '@/utils/tasks/equipment';
  import type { RequiredItem } from '@/features/maps/composables/useMapRequiredItems';
  const props = defineProps<{ item: RequiredItem; showPlayers: boolean }>();
  const { t } = useI18n({ useScope: 'global' });
  const progressStore = useProgressStore();
  const jumpToMapObjective = inject(jumpToMapObjectiveKey, null);
  const clicks = ref(0);
  const locationCount = computed(() => props.item.objectiveIds.length);
  const canShowOnMap = computed(() => jumpToMapObjective !== null && locationCount.value > 0);
  const label = computed(() => itemFullLabel(props.item.options[0]!));
  const icon = computed(() => getItemDisplayIcon(props.item.options[0]));
  const players = computed(() =>
    props.item.players.map(({ id, count }) => ({
      id,
      count,
      name: id === 'self' ? t('page.tasks.map.you') : progressStore.getDisplayName(id),
    }))
  );
  // A key can be shared, and one player's amount is already the total.
  const showAmounts = computed(() => props.item.kind === 'item' && players.value.length > 1);
  /** Each click moves on to the next objective that uses this item. */
  const nextIndex = computed(() => clicks.value % Math.max(locationCount.value, 1));
  const tooltip = computed(() => {
    if (!canShowOnMap.value) return label.value;
    if (props.item.spotChoices) {
      return t('page.tasks.map.show_item_spots', {
        item: label.value,
        count: props.item.spotChoices,
      });
    }
    const values = { item: label.value, position: nextIndex.value + 1, total: locationCount.value };
    return locationCount.value > 1
      ? t('page.tasks.map.show_item_location', values)
      : t('page.tasks.map.show_item', values);
  });
  const buttonAttrs = computed(() =>
    canShowOnMap.value ? { type: 'button', 'aria-label': tooltip.value } : {}
  );
  const showNextLocation = () => {
    const objectiveId = props.item.objectiveIds[nextIndex.value];
    if (!objectiveId || !jumpToMapObjective) return;
    clicks.value += 1;
    void jumpToMapObjective(objectiveId);
  };
</script>
