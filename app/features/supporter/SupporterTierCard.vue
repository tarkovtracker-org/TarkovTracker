<template>
  <article
    class="flex flex-col overflow-hidden rounded-md border"
    :class="
      isCurrentTier
        ? 'border-success-500/60 bg-surface-800/80'
        : tier.featured
          ? 'border-primary-500/60 bg-surface-800/80'
          : 'border-surface-700/60 bg-surface-900/60'
    "
  >
    <div
      v-if="ribbon"
      class="py-1 text-center text-xs font-semibold tracking-wider text-white uppercase"
      :class="isCurrentTier ? 'bg-success-700' : 'bg-primary-700'"
    >
      {{ ribbon }}
    </div>
    <div class="flex flex-1 flex-col gap-4 p-5">
      <header>
        <h3 class="text-surface-50 text-lg font-bold uppercase">{{ tierName }}</h3>
        <p class="text-surface-400 text-sm">
          {{ t(`page.supporter.tier_${tier.id}_tagline`) }}
        </p>
      </header>
      <div>
        <p class="flex items-baseline gap-1">
          <span class="text-surface-50 text-3xl font-bold tracking-tight">
            {{ fmt(price.perMonth) }}
          </span>
          <span class="text-surface-400 text-sm">
            {{ t('page.supporter.price_per_month_suffix') }}
          </span>
        </p>
        <p class="text-surface-300 mt-1 text-sm">{{ billedText }}</p>
        <p class="text-surface-500 mt-0.5 text-xs">
          {{ t('page.supporter.price_breakdown', { net: fmt(price.toUs), fees: fmt(price.fees) }) }}
        </p>
      </div>
      <div class="border-surface-700/60 flex-1 space-y-2 border-t pt-4">
        <p v-if="includedTierName" class="text-surface-200 text-sm font-semibold">
          {{ t('page.supporter.perks_includes', { tier: includedTierName }) }}
        </p>
        <ul class="space-y-2">
          <li
            v-for="perk in perks"
            :key="perk"
            class="text-surface-300 flex items-start gap-2 text-sm"
          >
            <UIcon
              name="i-mdi-check"
              class="text-success-500 light:text-success-800 mt-0.5 h-4 w-4 shrink-0"
            />
            {{ perk }}
          </li>
        </ul>
      </div>
      <UAlert
        v-if="actionError"
        color="error"
        variant="soft"
        icon="i-mdi-alert-circle-outline"
        :title="actionError.title"
        :description="actionError.description"
        :close="true"
        @update:open="actionError = null"
      />
      <UButton block size="lg" class="font-semibold" v-bind="cta" />
    </div>
  </article>
</template>
<script setup lang="ts">
  import { useSupporter } from '@/composables/useSupporter';
  import { TIER_PERKS } from '@/features/supporter/supporterPerks';
  import { calcSubscriptionBreakdown } from '@/features/supporter/supporterPricing';
  import {
    SUPPORTER_LOGIN_LINK,
    useSupporterActions,
    type SupporterAuthState,
  } from '@/features/supporter/useSupporterActions';
  import type { BillingInterval, SupporterTier } from '@/features/supporter/supporterTypes';
  import type { ButtonProps } from '@nuxt/ui';
  const props = defineProps<{
    tier: SupporterTier;
    interval: BillingInterval;
    auth: SupporterAuthState;
  }>();
  const { locale, t } = useI18n({ useScope: 'global' });
  const { billingSubscription, isSubscribed, checkoutPending } = useSupporter();
  const { pendingAction, actionError, startCheckout, openPortal } = useSupporterActions();
  const { track } = useSupporterFunnelAnalytics();
  const currency = computed(
    () => new Intl.NumberFormat(locale.value || 'en-US', { style: 'currency', currency: 'USD' })
  );
  const fmt = (value: number) => currency.value.format(value);
  const tierNameFor = (id: SupporterTier['id']) => t(`page.supporter.tier_${id}_name`);
  const tierName = computed(() => tierNameFor(props.tier.id));
  const isCurrentTier = computed(
    () => isSubscribed.value && billingSubscription.value?.tier === props.tier.id
  );
  const ribbon = computed(() => {
    if (isCurrentTier.value) return t('page.supporter.current_tier_badge');
    return props.tier.featured ? t('page.supporter.most_popular') : null;
  });
  const price = computed(() => calcSubscriptionBreakdown(props.tier.baseMonthly, props.interval));
  const billedText = computed(() => {
    if (props.interval === 'monthly') return t('page.supporter.billed_monthly');
    return t('page.supporter.billed_total', {
      total: fmt(price.value.total),
      period: t(`page.supporter.billing_${props.interval}_interval`),
    });
  });
  const tierPerks = computed(() => TIER_PERKS[props.tier.id]);
  const includedTierName = computed(() => {
    const included = tierPerks.value.includes;
    return included ? tierNameFor(included) : null;
  });
  const perks = computed(() =>
    tierPerks.value.keys.map((key) =>
      t(key, { tier: tierName.value, previous: includedTierName.value ?? '' })
    )
  );
  const primaryLook = computed<ButtonProps>(() =>
    props.tier.featured
      ? { color: 'primary', variant: 'solid' }
      : { color: 'neutral', variant: 'soft' }
  );
  function trackOfferClick(loginRequired: boolean) {
    track('support_offer_click', {
      offer_type: 'subscription',
      tier: props.tier.id,
      billing_interval: props.interval,
      login_required: loginRequired ? 'yes' : 'no',
    });
  }
  const currentTierCta = (): ButtonProps => ({
    label: t('page.supporter.current_tier_badge'),
    color: 'success',
    variant: 'outline',
    icon: 'i-mdi-check-circle-outline',
    disabled: true,
  });
  const signedOutCta = (): ButtonProps => ({
    ...primaryLook.value,
    label: t('page.supporter.tier_login_cta'),
    icon: 'i-mdi-login',
    to: SUPPORTER_LOGIN_LINK,
    onClick: () => trackOfferClick(true),
  });
  // Every action stays disabled until auth resolves and while any request from this card is open.
  const isBusy = computed(
    () => props.auth === 'pending' || pendingAction.value !== null || checkoutPending.value
  );
  const changePlanCta = (): ButtonProps => ({
    ...primaryLook.value,
    label: t('page.supporter.tier_change_cta'),
    icon: 'i-mdi-swap-horizontal',
    loading: props.auth === 'pending' || pendingAction.value === 'portal',
    disabled: isBusy.value,
    onClick: openPortal,
  });
  const checkoutCta = (): ButtonProps => ({
    ...primaryLook.value,
    label: t('page.supporter.tier_cta'),
    loading: props.auth === 'pending' || pendingAction.value === 'checkout',
    disabled: isBusy.value,
    onClick: () => {
      trackOfferClick(false);
      void startCheckout({ mode: 'subscription', tier: props.tier.id, interval: props.interval });
    },
  });
  const cta = computed<ButtonProps>(() => {
    if (props.auth === 'signed_out') return signedOutCta();
    if (isCurrentTier.value) return currentTierCta();
    return isSubscribed.value ? changePlanCta() : checkoutCta();
  });
</script>
