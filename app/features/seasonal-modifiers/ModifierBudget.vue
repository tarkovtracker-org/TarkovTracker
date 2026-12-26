<template>
  <section
    ref="bar"
    class="bg-modifier-bar border-modifier-line fixed right-0 bottom-0 left-(--content-left) z-30 border-t backdrop-blur-md print:hidden"
  >
    <div
      class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:gap-x-5 sm:px-6 sm:py-3"
    >
      <dl
        class="text-surface-300 flex w-full items-center justify-between gap-2 text-[10px] leading-tight tracking-wider uppercase sm:w-auto sm:gap-5"
      >
        <div>
          <dt>{{ t('page.seasonal_modifiers.gained') }}</dt>
          <dd class="text-drawback-points text-lg font-extrabold tabular-nums sm:text-xl">
            +{{ earned }}
          </dd>
        </div>
        <div>
          <dt>{{ t('page.seasonal_modifiers.cost') }}</dt>
          <dd class="text-perk-points text-lg font-extrabold tabular-nums sm:text-xl">
            −{{ spent }}
          </dd>
        </div>
        <div class="border-surface-700 border-s ps-3 sm:ps-5" aria-live="polite">
          <dt>{{ t('page.seasonal_modifiers.balance') }}</dt>
          <dd class="text-2xl font-black tabular-nums sm:text-3xl" :class="balanceClass">
            {{ signed(-net).replace('-', '−') }}
          </dd>
        </div>
      </dl>
      <div class="flex items-center gap-1.5">
        <UButton
          color="neutral"
          variant="outline"
          size="sm"
          class="uppercase"
          icon="i-mdi-share-variant"
          :aria-label="t('page.seasonal_modifiers.share')"
          :title="t('page.seasonal_modifiers.share')"
          :disabled="!selected.size"
          @click="share"
        >
          <span class="hidden lg:inline">{{ t('page.seasonal_modifiers.share') }}</span>
        </UButton>
        <UButton
          color="neutral"
          variant="outline"
          size="sm"
          class="uppercase"
          icon="i-mdi-refresh"
          :aria-label="t('page.seasonal_modifiers.reset')"
          :title="t('page.seasonal_modifiers.reset')"
          :disabled="!selected.size"
          @click="emit('clear')"
        >
          <span class="hidden lg:inline">{{ t('page.seasonal_modifiers.reset') }}</span>
        </UButton>
      </div>
      <ModifierBudgetStatus
        :net="net"
        :empty="!selected.size"
        :suggestion="suggestion"
        @apply="emit('apply')"
      />
    </div>
  </section>
</template>
<script setup lang="ts">
  import { useElementSize } from '@vueuse/core';
  import { useCopyToClipboard } from '@/composables/useCopyToClipboard';
  import ModifierBudgetStatus from '@/features/seasonal-modifiers/ModifierBudgetStatus.vue';
  import { UNTAR_CONTROL_PREVIEW_ID } from '@/types/seasonPreview';
  import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
  const props = defineProps<{
    selected: ReadonlySet<string>;
    spent: number;
    earned: number;
    net: number;
    suggestion: { closest: number; additions: ModifierDisplay[] };
  }>();
  const emit = defineEmits<{ apply: []; clear: [] }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const bar = useTemplateRef<HTMLElement>('bar');
  const { height } = useElementSize(bar, undefined, { box: 'border-box' });
  // Floating controls and the footer read this to stay clear of the bar.
  const setBarHeight = (value: string | null) =>
    document.documentElement.style.setProperty('--bottom-bar-h', value);
  watch(height, (value) => setBarHeight(`${value}px`));
  onUnmounted(() => setBarHeight(null));
  const { copyToClipboard } = useCopyToClipboard();
  function share() {
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set(
      'untar',
      [...props.selected].map((id) => id.slice(UNTAR_CONTROL_PREVIEW_ID.length + 1)).join(',')
    );
    void copyToClipboard(url.href, { revealValue: false });
  }
  const signed = (value: number) =>
    new Intl.NumberFormat(locale.value, { signDisplay: 'exceptZero' }).format(value);
  const balanceClass = computed(() => {
    if (props.net > 0) return 'text-drawback-points';
    return props.net < 0 ? 'text-warning-300' : 'text-perk-points';
  });
</script>
