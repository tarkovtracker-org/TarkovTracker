<template>
  <section
    :aria-label="title"
    class="bg-surface-850/95 border-line-subtle pointer-events-auto flex min-h-0 flex-col overflow-hidden rounded-lg border shadow-lg @max-[30rem]:absolute @max-[30rem]:inset-x-0 @max-[30rem]:top-full @max-[30rem]:mt-1.5 @max-[30rem]:max-h-[min(55dvh,26rem)]"
    @keydown.esc.stop="emit('close')"
  >
    <div class="border-line-subtle flex h-10 shrink-0 items-center gap-2 border-b pr-1 pl-3">
      <h3 class="text-surface-100 min-w-0 flex-1 truncate text-xs font-semibold">{{ title }}</h3>
      <button
        type="button"
        data-testid="map-panel-close"
        :aria-label="t('maps.panel.close', { name: title })"
        class="focus-visible:ring-primary-400 text-surface-300 hover:text-surface-100 hover:bg-state-hover flex size-8 items-center justify-center rounded-md transition-colors focus:outline-none focus-visible:ring-2"
        @click="emit('close')"
      >
        <UIcon name="i-mdi-close" class="size-4" aria-hidden="true" />
      </button>
    </div>
    <slot />
  </section>
</template>
<script setup lang="ts">
  /**
   * Frame for the Map options panel over the map. On narrow maps it becomes a drawer that drops over the map
   * from the buttons that open it, so it is always in view and never moves the map.
   */
  defineProps<{ title: string }>();
  const emit = defineEmits<{ close: [] }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
