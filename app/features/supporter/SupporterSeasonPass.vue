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
        v-else-if="seasonPassEnabled && auth === 'signed_in'"
        :label="t('page.supporter.season_pass_buy', { price })"
        :loading="pendingAction === 'checkout'"
        :disabled="checkoutPending || loading"
        @click="handleCheckout"
      />
    </div>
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
  defineProps<{ auth: SupporterAuthState }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const { seasonPassEnabled } = useRuntimeConfig().public;
  const { activeSeasonPass, billingSubscription, isActiveSubscriber, checkoutPending, loading } =
    useSupporter();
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
