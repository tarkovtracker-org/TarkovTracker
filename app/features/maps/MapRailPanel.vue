<template>
  <Transition
    enter-active-class="transition-[grid-template-columns,grid-template-rows] duration-200 ease-out motion-reduce:transition-none"
    :leave-active-class="leaveClass"
    enter-from-class="map-rail-folded"
    leave-to-class="map-rail-folded"
  >
    <div
      v-if="open"
      v-bind="$attrs"
      class="@max-[30rem]:bg-surface-850/95 @max-[30rem]:border-line-subtle grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden @max-[30rem]:absolute @max-[30rem]:inset-x-0 @max-[30rem]:top-full @max-[30rem]:mt-1.5 @max-[30rem]:max-h-[min(55dvh,26rem)] @max-[30rem]:rounded-lg @max-[30rem]:border @max-[30rem]:shadow-lg [&.map-rail-folded]:grid-cols-[minmax(0,0fr)] [&.map-rail-folded]:grid-rows-[minmax(0,0fr)] @max-[30rem]:[&.map-rail-folded]:grid-cols-[minmax(0,1fr)]"
    >
      <section
        ref="scroller"
        :aria-label="title"
        class="min-h-0 min-w-0 scrollbar-thin [scrollbar-gutter:stable] overflow-x-hidden overflow-y-auto overscroll-contain"
        @keydown.esc.stop="emit('close')"
        @scroll.passive="rememberScroll"
      >
        <!-- Sized by its rows, not by the opening rail, so text does not rewrap while it opens. -->
        <div class="w-max max-w-64 min-w-full p-1 pr-0 @max-[30rem]:w-full @max-[30rem]:max-w-full">
          <slot />
        </div>
      </section>
    </div>
  </Transition>
</template>
<script setup lang="ts">
  /**
   * The open part of a rail section. It grows down and to the right as far as its rows need, then
   * scrolls within the height the rail has left. On narrow maps, where the rail is a row of buttons,
   * it drops over the map below them instead.
   */
  // The ID and test ID belong on the panel, which is gone while closed, not on the transition.
  defineOptions({ inheritAttrs: false });
  const props = defineProps<{
    title: string;
    open: boolean;
    /** The other section is opening in its place. */
    replaced: boolean;
  }>();
  const emit = defineEmits<{ close: [] }>();
  const scrollOffset = defineModel<number>('scrollOffset', { required: true });
  const scroller = useTemplateRef<HTMLElement>('scroller');
  const rememberScroll = () => {
    if (scroller.value) scrollOffset.value = scroller.value.scrollTop;
  };
  // A replaced section keeps its width until the next one has grown, so the rail never narrows
  // between the two.
  const leaveClass = computed(() =>
    [
      'pointer-events-none transition-[grid-template-columns,grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
      props.replaced ? '[transition-delay:150ms,0ms] motion-reduce:[transition-delay:0ms]' : '',
    ].join(' ')
  );
  watch(
    scroller,
    (element) => {
      if (element) element.scrollTop = scrollOffset.value;
    },
    { flush: 'post' }
  );
</script>
