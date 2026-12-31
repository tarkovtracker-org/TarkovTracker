<template>
  <section
    class="not-first:border-line-subtle not-first:border-t"
    :aria-labelledby="headingId"
    :data-settings-section="name"
  >
    <h3 :id="headingId">
      <button
        type="button"
        :aria-expanded="!collapsed"
        :aria-controls="contentId"
        class="focus-visible:ring-primary-400 text-surface-200 hover:text-surface-50 flex min-h-10 w-full items-center gap-1.5 rounded-md text-left text-xs font-semibold focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset"
        @click="emit('toggle', name)"
      >
        <span class="min-w-0 flex-1">{{ title }}</span>
        <UIcon
          name="i-mdi-chevron-down"
          class="size-4 shrink-0 transition-transform motion-reduce:transition-none"
          :class="{ 'rotate-180': !collapsed }"
          aria-hidden="true"
        />
      </button>
    </h3>
    <div v-show="!collapsed" :id="contentId" class="space-y-2 pt-1 pb-3">
      <slot />
    </div>
  </section>
</template>
<script setup lang="ts">
  /** A foldable block of map settings. */
  defineProps<{ name: string; title: string; collapsed: boolean }>();
  const emit = defineEmits<{ toggle: [name: string] }>();
  const id = `map-settings-section-${useId()}`;
  const headingId = `${id}-heading`;
  const contentId = `${id}-content`;
</script>
