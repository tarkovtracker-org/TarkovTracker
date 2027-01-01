<template>
  <UCard>
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="space-y-1">
        <h2 class="text-lg font-semibold">{{ t('page.supporter.season_pass_title') }}</h2>
        <p class="text-surface-400 text-sm">
          {{
            hasLegacyPass
              ? t('page.supporter.season_pass_original')
              : t('page.supporter.season_pass_description')
          }}
        </p>
        <p v-if="activeSeasonPass?.expiresAt" class="text-sm">
          {{
            t('page.supporter.season_pass_deadline', {
              date: new Date(activeSeasonPass.expiresAt).toLocaleDateString(locale),
            })
          }}
        </p>
        <div v-if="holidayOffer" class="mt-2 flex items-center gap-2 text-sm">
          <img src="/img/christmas-2026.webp" width="48" height="48" alt="" />
          {{ t('page.supporter.season_pass_holiday') }}
        </div>
      </div>
      <UBadge v-if="activeSeasonPass" :label="t('page.supporter.season_pass_owned')" />
      <UBadge v-else-if="included" :label="t('page.supporter.season_pass_included')" />
      <UButton
        v-else-if="canBuy"
        :label="t('page.supporter.season_pass_buy', { price })"
        :loading="pendingAction === 'checkout'"
        :disabled="buyDisabled"
        @click="handleCheckout"
      />
      <UBadge
        v-else-if="salesClosed"
        color="neutral"
        variant="subtle"
        :label="t('page.supporter.season_pass_sales_closed')"
      />
    </div>
    <p v-if="statusMessage" role="status" class="text-surface-400 mt-3 text-sm">
      {{ t(statusMessage) }}
    </p>
    <UAlert
      v-if="actionError"
      class="mt-3"
      color="error"
      :title="actionError.title"
      :description="actionError.description"
    />
  </UCard>
</template>
<script setup lang="ts">
  import { useNow } from '@vueuse/core';
  import { useSupporter } from '@/composables/useSupporter';
  import { useSupporterFunnelAnalytics } from '@/composables/useSupporterFunnelAnalytics';
  import { useSeasonPassSales } from '@/features/supporter/useSeasonPassSales';
  import {
    useSupporterActions,
    type SupporterAuthState,
  } from '@/features/supporter/useSupporterActions';
  const props = defineProps<{ auth: SupporterAuthState; confirming: boolean }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const clock = useNow({ interval: 60000 });
  const holidayOffer = computed(() => clock.value.toISOString().startsWith('2026-12'));
  const { seasonPassEnabled } = useRuntimeConfig().public;
  const {
    activeSeasonPass,
    hasLegacyPass,
    billingSubscription,
    isActiveSubscriber,
    checkoutPending,
    loading,
    hasCurrentStatus,
    seasonPassStatus,
  } = useSupporter();
  const offersPass = () => seasonPassEnabled && props.auth === 'signed_in';
  const sales = useSeasonPassSales(offersPass, clock);
  const needsPass = computed(
    () => offersPass() && !['processing', 'paid', 'revoked'].includes(seasonPassStatus.value ?? '')
  );
  const canBuy = computed(() => needsPass.value && sales.value !== 'closed');
  const salesClosed = computed(() => needsPass.value && sales.value === 'closed');
  const checkoutBusy = computed(() => checkoutPending.value || loading.value || props.confirming);
  const buyDisabled = computed(
    () => checkoutBusy.value || !hasCurrentStatus.value || sales.value === 'loading'
  );
  const statusMessages = {
    creating: null,
    open: null,
    processing: 'page.supporter.season_pass_processing',
    paid: 'page.supporter.season_pass_inactive',
    failed: 'page.supporter.season_pass_payment_failed',
    revoked: 'page.supporter.season_pass_inactive',
  };
  const statusMessage = computed(() => {
    if (activeSeasonPass.value) return null;
    const state = seasonPassStatus.value;
    return state ? statusMessages[state] : null;
  });
  const { startSeasonPassCheckout, pendingAction, actionError } = useSupporterActions();
  const included = computed(
    () =>
      isActiveSubscriber.value && ['timmy', 'chad'].includes(billingSubscription.value?.tier ?? '')
  );
  const price = computed(() =>
    new Intl.NumberFormat(locale.value, { style: 'currency', currency: 'USD' }).format(20)
  );
  const { track } = useSupporterFunnelAnalytics();
  function handleCheckout() {
    track('support_offer_click', { offer_type: 'season_pass', login_required: 'no' });
    void startSeasonPassCheckout();
  }
</script>
