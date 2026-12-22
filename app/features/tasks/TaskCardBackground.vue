<template>
  <div
    v-if="isComplete && !isFailed"
    class="bg-completed-600/30 pointer-events-none absolute inset-0 z-0"
  />
  <div
    v-if="showIcon"
    class="pointer-events-none absolute inset-0 z-0 flex rotate-12 transform items-center justify-center p-8"
    :class="[iconColor, iconOpacity]"
  >
    <UIcon :name="iconName" aria-hidden="true" class="h-24 w-24" />
  </div>
</template>
<script setup lang="ts">
  import { resolveTaskStateVisual } from '@/features/tasks/taskCardView';
  const props = defineProps<{
    isComplete: boolean;
    isFailed: boolean;
    isLocked: boolean;
    isInvalid: boolean;
  }>();
  const stateVisual = computed(() => resolveTaskStateVisual(props));
  const showIcon = computed(() => Boolean(stateVisual.value));
  const icon = computed(() => stateVisual.value?.icon ?? '');
  const iconName = computed(() => {
    const base = icon.value;
    return base.startsWith('mdi-') ? `i-${base}` : base;
  });
  const iconColor = computed(() => stateVisual.value?.color ?? 'text-primary-200');
  const iconOpacity = computed(() => {
    if (props.isComplete && !props.isFailed) return 'opacity-[0.12]';
    if (props.isLocked) return 'opacity-20';
    return 'opacity-15';
  });
</script>
