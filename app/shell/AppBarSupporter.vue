<template>
  <UPopover
    v-model:open="open"
    :content="content"
    :reference="anchor ?? undefined"
    :ui="{
      content: 'rounded-lg shadow-2xl',
    }"
  >
    <button
      type="button"
      :aria-label="triggerLabel"
      data-testid="app-bar-supporter"
      class="border-primary-500/40 bg-primary-500/12 text-primary-300 hover:border-primary-400/60 hover:bg-primary-500/20 light:border-primary-700/45 light:bg-primary-500/10 light:text-primary-800 focus-visible:outline-primary-400 flex h-8 w-8 shrink-0 items-center justify-center gap-1.5 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:h-9 sm:w-9 md:w-auto md:px-3"
    >
      <UIcon :name="icon" class="size-3.5 shrink-0" />
      <span class="hidden md:inline">{{ tierLabel || t('common.supporter') }}</span>
    </button>
    <template #content>
      <div
        class="max-h-[calc(100dvh-4.25rem)] w-[min(19.5rem,calc(100vw-18px))] space-y-3 overflow-y-auto p-4"
      >
        <p class="text-surface-50 text-sm font-semibold">
          {{
            tierLabel
              ? t('app_bar.current_supporter_tier', { tier: tierLabel })
              : t('page.supporter.title')
          }}
        </p>
        <p v-if="!tierLabel" class="text-surface-300 text-xs leading-relaxed">
          {{ t('app_bar.supporter_hook') }}
        </p>
        <ul class="space-y-2">
          <li v-for="perk in perks" :key="perk.label" class="flex items-center gap-2.5">
            <span
              class="border-primary-500/30 bg-primary-500/10 text-primary-300 light:text-primary-800 flex size-5 shrink-0 items-center justify-center rounded-sm border"
            >
              <UIcon :name="perk.icon" class="size-3" />
            </span>
            <span class="text-surface-100 text-xs">{{ perk.label }}</span>
          </li>
        </ul>
        <UButton
          to="/supporter"
          block
          color="primary"
          :variant="tierLabel ? 'soft' : 'solid'"
          trailing-icon="i-lucide-arrow-right"
          class="min-h-9 justify-center text-xs font-semibold"
          :ui="{ trailingIcon: 'ms-0' }"
          @click="openSupporterPage"
        >
          {{
            tierLabel
              ? t('app_bar.manage_supporter')
              : t('app_bar.supporter_cta', { price: startingPrice })
          }}
        </UButton>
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
    anchor: HTMLElement | null;
    onCloseAutoFocus: (event: Event) => void;
  }>();
  const open = defineModel<boolean>('open', { required: true });
  const { t, locale } = useI18n({ useScope: 'global' });
  const perks = computed(() => [
    { icon: 'i-lucide-zap', label: t('app_bar.supporter_api') },
    { icon: 'i-lucide-shield', label: t('app_bar.supporter_retention') },
    { icon: 'i-lucide-diamond', label: t('app_bar.supporter_recognition') },
  ]);
  const { trackEvent } = useAnalyticsEvents();
  const triggerLabel = computed(() =>
    props.tierLabel
      ? t('app_bar.current_supporter_tier', { tier: props.tierLabel })
      : t('page.supporter.title')
  );
  const content = computed(() => ({
    align: 'end' as const,
    sideOffset: 10,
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
      currencyDisplay: 'symbol',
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
