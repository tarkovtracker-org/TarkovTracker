<template>
  <div class="bg-surface-800 flex items-center justify-between gap-3 rounded-lg p-3">
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <router-link :to="to" class="flex min-w-0 items-center gap-2 no-underline">
        <img v-if="imageSrc" :src="imageSrc" :alt="imageAlt" :class="imageClass" />
        <span class="text-link hover:text-link-hover truncate text-sm font-medium">
          {{ label }}
        </span>
      </router-link>
      <slot name="details" />
    </div>
    <div class="flex shrink-0 items-center gap-2">
      <slot name="extras" />
      <span class="text-xs" :class="foundInRaidClass">
        {{ $t(foundInRaidLabelKey) }}
      </span>
      <ItemCountControls
        size="sm"
        :current-count="currentCount"
        :needed-count="neededCount"
        :disabled="disabled"
        :decrease-label="decreaseLabel"
        :increase-label="increaseLabel"
        @decrease="$emit('decrease')"
        @increase="$emit('increase')"
        @toggle="$emit('toggle')"
        @set-count="(count) => $emit('setCount', count)"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import ItemCountControls from '@/features/neededitems/ItemCountControls.vue';
  import type { RouteLocationRaw } from 'vue-router';
  // One task objective or hideout module row of the grouped item modal.
  const props = defineProps<{
    to: RouteLocationRaw;
    label: string;
    imageSrc?: string;
    imageAlt?: string;
    imageClass: string;
    foundInRaid?: boolean;
    currentCount: number;
    neededCount: number;
    disabled: boolean;
    decreaseLabel: string;
    increaseLabel: string;
  }>();
  defineEmits<{
    decrease: [];
    increase: [];
    toggle: [];
    setCount: [count: number];
  }>();
  // `details` follows the link and `extras` precedes the Found in Raid label.
  defineSlots<{ details?: () => unknown; extras?: () => unknown }>();
  const foundInRaidClass = computed(() =>
    props.foundInRaid ? 'text-warning-400' : 'text-surface-400'
  );
  const foundInRaidLabelKey = computed(() =>
    props.foundInRaid ? 'common.fir' : 'needed_items.non'
  );
</script>
