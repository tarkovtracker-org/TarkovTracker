<template>
  <AppTooltip :text="label" :kbds="shortcut ? [shortcut] : undefined" :content="{ side: 'left' }">
    <button
      v-bind="$attrs"
      type="button"
      :disabled="disabled"
      :aria-label="label"
      class="focus-visible:ring-primary-400 text-surface-200 hover:text-surface-50 disabled:hover:text-surface-200 hover:bg-state-hover flex h-9 w-9 items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
    >
      <UIcon :name="icon" class="h-4.5 w-4.5" />
    </button>
  </AppTooltip>
</template>
<script setup lang="ts">
  // The test ID and click listener belong on the button, not on the tooltip around it.
  defineOptions({ inheritAttrs: false });
  defineProps<{ label: string; icon: string; shortcut?: string; disabled?: boolean }>();
</script>
