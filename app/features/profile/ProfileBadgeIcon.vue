<template>
  <AppTooltip v-model:open="open" :text="label" disable-closing-trigger>
    <button
      type="button"
      class="inline-grid size-12 shrink-0 cursor-help place-items-center rounded focus-visible:outline-2 focus-visible:outline-amber-400"
      :aria-label="label"
      @click="open = !open"
    >
      <slot />
    </button>
  </AppTooltip>
</template>
<script setup lang="ts">
  defineProps<{ label: string }>();
  const open = ref(false);
</script>
