<template>
  <AppTooltip v-model:open="open" :text="label" disable-closing-trigger>
    <button
      type="button"
      class="focus-visible:outline-primary-400 inline-grid size-12 shrink-0 cursor-help place-items-center rounded focus-visible:outline-2"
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
