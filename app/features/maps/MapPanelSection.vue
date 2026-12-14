<template>
  <section
    class="not-first:border-line-subtle space-y-2 not-first:border-t not-first:pt-3"
    :aria-labelledby="headingId"
  >
    <div class="flex items-center justify-between gap-2">
      <h3
        :id="headingId"
        class="text-surface-300 text-[11px] font-semibold tracking-wide uppercase"
      >
        {{ title }}
      </h3>
      <slot name="action" />
    </div>
    <slot />
  </section>
</template>
<script setup lang="ts">
  /** A titled block in the map panel's Legend and View tabs, so every tab reads the same way. */
  defineProps<{ title: string }>();
  const headingId = `map-panel-section-${useId()}`;
</script>
