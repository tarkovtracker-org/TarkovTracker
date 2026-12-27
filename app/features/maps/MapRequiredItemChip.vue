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
    <MapRequiredItemPlayers v-if="showPlayers" :item="item" />
    <AcceptedItemsPopover
      v-if="item.options.length > 1"
      :items="item.options"
      trigger-class="text-surface-300 mr-1 px-1 py-0.5 text-xs"
    />
  </span>
</template>
<script setup lang="ts">
  import MapRequiredItemPlayers from '@/features/maps/MapRequiredItemPlayers.vue';
  import { jumpToMapObjectiveKey } from '@/features/tasks/task-context';
  import { itemFullLabel } from '@/features/tasks/taskCardView';
  import { getItemDisplayIcon } from '@/utils/tasks/equipment';
  import type { RequiredItem } from '@/features/maps/composables/useMapRequiredItems';
  const props = defineProps<{ item: RequiredItem; showPlayers: boolean }>();
  const { t } = useI18n({ useScope: 'global' });
  const jumpToMapObjective = inject(jumpToMapObjectiveKey, null);
  const clicks = ref(0);
  // Finishing an objective reorders the list, so the next click starts from the top again.
  watch(
    () => props.item.objectiveIds.join(),
    () => {
      clicks.value = 0;
    }
  );
  const locationCount = computed(() => props.item.objectiveIds.length);
  const canShowOnMap = computed(() => jumpToMapObjective !== null && locationCount.value > 0);
  const label = computed(() => itemFullLabel(props.item.options[0]!));
  const icon = computed(() => getItemDisplayIcon(props.item.options[0]));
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
