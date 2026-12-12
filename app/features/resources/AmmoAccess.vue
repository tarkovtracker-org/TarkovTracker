<template>
  <div class="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs font-normal">
    <span class="inline-flex items-center gap-1" :class="traderClass">
      <UIcon :name="traderIcon" class="size-3 shrink-0" aria-hidden="true" />
      {{ traderText(row) }}
    </span>
    <span class="inline-flex items-center gap-1" :class="fleaClass">
      <UIcon :name="fleaIcons[row.fleaStatus]" class="size-3 shrink-0" aria-hidden="true" />
      {{ fleaText(row) }}
    </span>
  </div>
</template>
<script setup lang="ts">
  import { useAmmoAccess } from '@/features/resources/useAmmoAccess';
  import type { AmmoRound } from '@/features/resources/ammoAvailability';
  const props = defineProps<{ row: AmmoRound }>();
  const { traderText, fleaText } = useAmmoAccess();
  const ready = 'text-success-400 light:text-success-800';
  const locked = 'text-warning-300 light:text-warning-800';
  const unavailable = 'text-surface-400';
  const fleaIcons = {
    eligible: 'i-mdi-check-circle-outline',
    restricted: 'i-mdi-cancel',
    level: 'i-mdi-lock-outline',
  };
  const fleaClass = computed(
    () => ({ eligible: ready, restricted: unavailable, level: locked })[props.row.fleaStatus]
  );
  const traderClass = computed(() => {
    if (!props.row.offer || props.row.offer.status === 'unverified') return unavailable;
    return props.row.offer.status === 'ready' ? ready : locked;
  });
  const traderIcon = computed(() => {
    if (!props.row.offer) return 'i-mdi-minus-circle-outline';
    if (props.row.offer.status === 'unverified') return 'i-mdi-help-circle-outline';
    return props.row.offer.status === 'ready' ? 'i-mdi-check-circle-outline' : 'i-mdi-lock-outline';
  });
</script>
