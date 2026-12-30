<template>
  <AppTooltip
    :text="currentFloorOnly ? t('maps.layers.off_floor_hidden') : t('maps.help.actions.floor')"
    :content="{ side: 'right' }"
  >
    <div
      class="bg-surface-850/95 border-line-subtle pointer-events-auto flex max-h-[45%] min-h-20 shrink-0 flex-col gap-1 rounded-lg border p-1.5 shadow-lg @max-[30rem]:max-h-full @max-[30rem]:min-h-0 @max-[30rem]:w-full"
      :class="{
        '@max-[30rem]:flex-row @max-[30rem]:items-center': !activeGroup && !currentFloorOnly,
      }"
    >
      <button
        v-if="currentFloorOnly"
        type="button"
        data-testid="map-floor-filter"
        :aria-label="t('maps.layers.clear_floor_filter')"
        class="bg-warning-500/15 text-warning-200 hover:bg-warning-500/25 focus-visible:ring-warning-300 flex min-h-8 shrink-0 items-center justify-center gap-1 rounded-md px-2 text-xs font-semibold focus-visible:ring-2 focus-visible:outline-none"
        @click="clearFloorFilter"
      >
        <UIcon name="i-mdi-eye-off-outline" class="size-4 shrink-0" aria-hidden="true" />
        {{ t('maps.layers.this_floor_only') }}
        <UIcon name="i-mdi-close" class="size-4 shrink-0" aria-hidden="true" />
      </button>
      <span
        v-else
        class="text-surface-300 px-1 text-xs font-semibold tracking-wide uppercase @max-[30rem]:sr-only"
      >
        {{ t('maps.floors') }}
      </span>
      <div
        v-if="activeGroup"
        class="bg-surface-900 grid grid-cols-2 gap-1 rounded-md p-0.5"
        role="group"
        :aria-label="t('maps.floor_groups.label')"
      >
        <button
          v-for="group in groups"
          :key="group.labelKey"
          type="button"
          :aria-pressed="group === activeGroup"
          class="focus-visible:ring-primary-400 text-surface-300/65 aria-pressed:bg-primary-500/15 aria-pressed:text-surface-50 aria-[pressed=false]:hover:text-surface-100 aria-[pressed=false]:hover:bg-state-hover rounded-md px-2 py-1.5 text-xs font-medium focus:outline-none focus-visible:ring-2"
          @click="selectGroup(group)"
        >
          {{ t(group.labelKey) }}
        </button>
      </div>
      <div
        ref="floorList"
        data-testid="map-floor-list"
        class="flex min-h-0 flex-col-reverse gap-0.5 overflow-y-auto @max-[30rem]:min-w-0 @max-[30rem]:flex-row"
        :class="activeGroup ? '@max-[30rem]:overflow-x-auto' : '@max-[30rem]:flex-wrap'"
      >
        <button
          v-for="floor in visibleFloors"
          :key="floor"
          type="button"
          :aria-pressed="floor === selectedFloor"
          class="focus-visible:ring-primary-400 focus-visible:ring-offset-surface-850 relative flex min-h-8 w-full shrink-0 items-center rounded-md px-2.5 text-left text-xs font-medium whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 @max-[30rem]:w-auto"
          :class="
            floor === selectedFloor
              ? 'bg-primary-500/15 text-surface-50'
              : 'text-surface-300/65 hover:text-surface-100 hover:bg-state-hover'
          "
          @click="emit('select', floor)"
        >
          <span
            v-if="floor === selectedFloor"
            class="bg-primary-400 absolute top-1/2 left-0 h-4 w-0.5 -translate-y-1/2 rounded-full"
          />
          {{ floor.replace(/_/g, ' ') }}
        </button>
      </div>
    </div>
  </AppTooltip>
</template>
<script setup lang="ts">
  import type { MapFloorGroup } from '@/types/tarkov';
  /**
   * Floor picker: one button per floor, highest at the top. Maps with deck groups (Icebreaker)
   * switch the group above the list, so the list stays short. Tall lists scroll, which leaves the rail
   * below room to open.
   */
  const props = defineProps<{
    floors: string[];
    selectedFloor: string;
    groups?: MapFloorGroup[];
  }>();
  const currentFloorOnly = defineModel<boolean>('currentFloorOnly', { default: false });
  const emit = defineEmits<{ select: [floor: string] }>();
  const { t } = useI18n();
  const activeGroup = computed(() =>
    props.groups?.find((group) => group.floors.includes(props.selectedFloor))
  );
  const visibleFloors = computed(() => activeGroup.value?.floors ?? props.floors);
  function selectGroup(group: MapFloorGroup) {
    if (group !== activeGroup.value) emit('select', group.defaultFloor);
  }
  // The list scrolls on decks with many floors; keep a floor chosen elsewhere (raid follow,
  // wheel shortcut) in view.
  const floorList = useTemplateRef<HTMLElement>('floorList');
  const selectedButton = () => floorList.value?.querySelector<HTMLElement>('[aria-pressed="true"]');
  async function clearFloorFilter() {
    currentFloorOnly.value = false;
    await nextTick();
    selectedButton()?.focus({ preventScroll: true });
  }
  watch(
    () => props.selectedFloor,
    async () => {
      await nextTick();
      selectedButton()?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  );
</script>
