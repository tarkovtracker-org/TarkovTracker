<template>
  <section
    ref="scroller"
    :aria-label="title"
    class="@max-[30rem]:bg-surface-850 @max-[30rem]:border-line-subtle min-h-0 flex-1 overflow-y-auto overscroll-contain pb-1.5 @max-[30rem]:absolute @max-[30rem]:inset-x-0 @max-[30rem]:top-full @max-[30rem]:mt-1.5 @max-[30rem]:max-h-[min(55dvh,26rem)] @max-[30rem]:rounded-lg @max-[30rem]:border @max-[30rem]:px-1 @max-[30rem]:shadow-lg"
    @keydown.esc.stop="emit('close')"
    @scroll.passive="rememberScroll"
  >
    <slot />
  </section>
</template>
<script setup lang="ts">
  /**
   * The open part of a rail section. It scrolls within the height the rail has left. On narrow maps,
   * where the rail is a row of buttons, it drops over the map below them instead.
   */
  defineProps<{ title: string }>();
  const emit = defineEmits<{ close: [] }>();
  const scrollOffset = defineModel<number>('scrollOffset', { required: true });
  const scroller = useTemplateRef<HTMLElement>('scroller');
  const rememberScroll = () => {
    if (scroller.value) scrollOffset.value = scroller.value.scrollTop;
  };
  onMounted(() => {
    if (scroller.value) scroller.value.scrollTop = scrollOffset.value;
  });
</script>
