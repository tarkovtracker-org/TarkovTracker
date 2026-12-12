<template>
  <UCard>
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div class="space-y-1">
        <h2 class="text-lg font-semibold">{{ t('page.supporter.season_pass_title') }}</h2>
        <p class="text-surface-400 text-sm">{{ t('page.supporter.season_pass_description') }}</p>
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
  import { useSupporter } from '@/composables/useSupporter';
  import { useSupporterFunnelAnalytics } from '@/composables/useSupporterFunnelAnalytics';
  import {
    useSupporterActions,
    type SupporterAuthState,
  } from '@/features/supporter/useSupporterActions';
  const props = defineProps<{ auth: SupporterAuthState; confirming: boolean }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const { seasonPassEnabled } = useRuntimeConfig().public;
  const {
    activeSeasonPass,
    billingSubscription,
    isActiveSubscriber,
    checkoutPending,
    loading,
    hasCurrentStatus,
    seasonPassStatus,
  } = useSupporter();
  const canBuy = computed(() => {
    if (!seasonPassEnabled || props.auth !== 'signed_in') return false;
    return !['processing', 'paid', 'revoked'].includes(seasonPassStatus.value ?? '');
  });
  const buyDisabled = computed(
    () => checkoutPending.value || loading.value || !hasCurrentStatus.value || props.confirming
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
    new Intl.NumberFormat(locale.value, { style: 'currency', currency: 'USD' }).format(19.99)
  );
  const { track } = useSupporterFunnelAnalytics();
  function handleCheckout() {
    track('support_offer_click', { offer_type: 'season_pass', login_required: 'no' });
    void startSeasonPassCheckout();
  }
</script>
