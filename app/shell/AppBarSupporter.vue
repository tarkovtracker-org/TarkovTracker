<template>
  <UPopover v-model:open="open" :content="content">
    <button
      type="button"
      :aria-label="triggerLabel"
      data-testid="app-bar-supporter"
      class="border-primary-500/55 bg-primary-500/10 text-primary-300 hover:bg-primary-500/20 focus-visible:outline-primary-300 flex h-[34px] w-[34px] shrink-0 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 md:w-auto md:px-2 @min-[1100px]:px-2.5 @min-[1100px]:text-sm"
    >
      <UIcon :name="icon" class="size-4 shrink-0" />
      <span class="hidden md:inline">{{ tierLabel || t('common.supporter') }}</span>
    </button>
    <template #content>
      <div
        class="max-h-[calc(100dvh-5rem)] w-[min(19rem,calc(100vw-16px))] space-y-3 overflow-y-auto p-4 text-sm"
      >
        <p class="text-surface-50 font-semibold">
          {{
            tierLabel
              ? t('app_bar.current_supporter_tier', { tier: tierLabel })
              : t('app_bar.supporter_hook')
          }}
        </p>
        <ul class="text-surface-300 list-disc space-y-1 ps-4">
          <li>{{ t('app_bar.supporter_api') }}</li>
          <li>{{ t('app_bar.supporter_retention') }}</li>
          <li>{{ t('app_bar.supporter_recognition') }}</li>
        </ul>
        <p v-if="!loggedIn" class="text-surface-400 text-xs">{{ t('app_bar.supporter_guest') }}</p>
        <UButton
          to="/supporter"
          block
          color="primary"
          :variant="tierLabel ? 'soft' : 'solid'"
          @click="openSupporterPage"
        >
          {{ tierLabel ? t('app_bar.manage_supporter') : t('app_bar.explore_supporter') }}
        </UButton>
        <p v-if="!tierLabel" class="text-surface-400 text-center text-xs">
          {{ t('app_bar.supporter_starting_price', { price: startingPrice }) }}
        </p>
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import { useAnalyticsEvents } from '@/composables/useAnalyticsEvents';
  import { calcSubscriptionCharge, TIERS } from '@/features/supporter/supporterPricing';
  const props = defineProps<{
    tierLabel: string;
    icon: string;
    loggedIn: boolean;
    onCloseAutoFocus: (event: Event) => void;
  }>();
  const open = defineModel<boolean>('open', { required: true });
  const { t, locale } = useI18n({ useScope: 'global' });
  const { trackEvent } = useAnalyticsEvents();
  const triggerLabel = computed(() =>
    props.tierLabel
      ? t('app_bar.current_supporter_tier', { tier: props.tierLabel })
      : t('app_bar.supporter_perks')
  );
  const content = computed(() => ({
    align: 'end' as const,
    sideOffset: 8,
    collisionPadding: 8,
    'aria-label': triggerLabel.value,
    onCloseAutoFocus: props.onCloseAutoFocus,
  }));
  const monthlyCharge = Math.min(
    ...TIERS.map(({ baseMonthly }) => calcSubscriptionCharge(baseMonthly, 'monthly'))
  );
  const startingPrice = computed(() =>
    new Intl.NumberFormat(locale.value, {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'code',
    }).format(monthlyCharge)
  );
  const audience = computed(() => {
    if (props.tierLabel) return 'supporter';
    return props.loggedIn ? 'signed_in' : 'guest';
  });
  watch(open, (visible) => {
    if (visible) trackEvent('app_bar_supporter_open', { audience: audience.value });
  });
  function openSupporterPage() {
    trackEvent('app_bar_supporter_cta_click', { audience: audience.value });
    open.value = false;
  }
</script>
