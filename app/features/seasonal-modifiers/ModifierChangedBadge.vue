<template>
  <UPopover v-model:open="open" :content="{ side: 'top', onOpenAutoFocus: keepFocus }">
    <button
      type="button"
      class="border-surface-500 text-surface-200 hover:bg-state-hover focus-visible:ring-primary-400 relative cursor-pointer rounded border border-dashed px-1.5 text-xs font-medium after:absolute after:-inset-2 focus:outline-none focus-visible:ring-2"
      @click.capture="onClick"
      @pointerenter="onHover($event, true)"
      @pointerleave="onHover($event, false)"
    >
      {{ t('page.seasonal_modifiers.changed_badge') }}
    </button>
    <template #content>
      <div
        class="w-64 max-w-[85vw] p-3 text-sm"
        @pointerenter="onHover($event, true)"
        @pointerleave="onHover($event, false)"
      >
        <p class="text-surface-300 flex justify-between gap-3 font-semibold">
          {{ t('page.seasonal_modifiers.changed') }}
          <span class="text-surface-50 tabular-nums">{{ points }}</span>
        </p>
        <p class="text-surface-200 mt-1 whitespace-pre-line" lang="en">{{ previous.effect }}</p>
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import { useTimeoutFn } from '@vueuse/core';
  import type { PreviousModifier } from '@/features/seasonal-modifiers/planner';
  const props = defineProps<{ previous: PreviousModifier }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const open = ref(false);
  const points = computed(() =>
    new Intl.NumberFormat(locale.value, { signDisplay: 'exceptZero' })
      .format(-props.previous.netCost)
      .replace('-', '\u2212')
  );
  const keepFocus = (event: Event) => event.preventDefault();
  // Mouse users read it on hover, so a click must not toggle it shut. Touch and keyboard toggle it.
  // The delay lets the pointer cross the gap from the badge to the details.
  const { start: closeSoon, stop: keepOpen } = useTimeoutFn(
    () => {
      open.value = false;
    },
    150,
    { immediate: false }
  );
  function onHover(event: PointerEvent, next: boolean) {
    if (event.pointerType !== 'mouse') return;
    if (!next) return closeSoon();
    keepOpen();
    open.value = true;
  }
  function onClick(event: MouseEvent) {
    // The badge sits inside the card's label; its clicks must not select the modifier.
    event.preventDefault();
    if ((event as PointerEvent).pointerType === 'mouse') event.stopImmediatePropagation();
  }
</script>
