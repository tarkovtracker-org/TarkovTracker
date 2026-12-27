<template>
  <AppTooltip :text="hint" :content="{ side: 'left' }">
    <button
      v-bind="$attrs"
      type="button"
      role="switch"
      :aria-checked="enabled"
      class="focus-visible:ring-primary-400 hover:bg-state-hover -mx-2 flex min-h-8 w-[calc(100%+1rem)] items-center gap-2.5 rounded-md px-2 py-1 text-left text-xs transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset"
      @click="enabled = !enabled"
    >
      <span class="text-surface-200 min-w-0 flex-1 font-medium">{{ label }}</span>
      <span
        class="relative h-4 w-7 shrink-0 rounded-full transition-colors"
        :class="enabled ? 'bg-switch-on' : 'bg-switch-off'"
        aria-hidden="true"
      >
        <span
          class="absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white transition-transform"
          :class="enabled ? 'translate-x-3' : ''"
        />
      </span>
    </button>
  </AppTooltip>
</template>
<script setup lang="ts">
  defineOptions({ inheritAttrs: false });
  defineProps<{ label: string; hint: string }>();
  const enabled = defineModel<boolean>({ required: true });
</script>
