<template>
  <div class="space-y-6">
    <SupporterStatusBanner />
    <UAlert
      v-if="auth === 'signed_out'"
      color="warning"
      variant="subtle"
      icon="i-mdi-account-alert-outline"
      :title="t('page.supporter.login_required_title')"
      :description="t('page.supporter.login_required_warning')"
      :actions="[
        {
          label: t('common.login'),
          to: SUPPORTER_LOGIN_LINK,
          color: 'warning',
          variant: 'solid',
          icon: 'i-mdi-login',
        },
      ]"
      orientation="horizontal"
    />
    <SupporterSeasonPass v-if="seasonPassEnabled || activeSeasonPass" :auth="auth" />
    <section id="tiers" :aria-label="t('page.supporter.tiers_label')" class="space-y-4">
      <div class="flex justify-center">
        <SupporterBillingToggle v-model="interval" />
      </div>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <SupporterTierCard
          v-for="tier in TIERS"
          :key="tier.id"
          :tier="tier"
          :interval="interval"
          :auth="auth"
        />
      </div>
      <p class="text-surface-400 text-center text-xs">
        {{ t('page.supporter.billing_summary') }}
      </p>
    </section>
    <SupporterOneTime :auth="auth" />
  </div>
</template>
<script setup lang="ts">
  import { useSupporter } from '@/composables/useSupporter';
  import SupporterBillingToggle from '@/features/supporter/SupporterBillingToggle.vue';
  import SupporterOneTime from '@/features/supporter/SupporterOneTime.vue';
  import { TIERS } from '@/features/supporter/supporterPricing';
  import SupporterSeasonPass from '@/features/supporter/SupporterSeasonPass.vue';
  import SupporterStatusBanner from '@/features/supporter/SupporterStatusBanner.vue';
  import SupporterTierCard from '@/features/supporter/SupporterTierCard.vue';
  import { SUPPORTER_LOGIN_LINK, useSupporterAuth } from '@/features/supporter/useSupporterActions';
  import type { BillingInterval } from '@/features/supporter/supporterTypes';
  const { t } = useI18n({ useScope: 'global' });
  const route = useRoute();
  const router = useRouter();
  const toast = useToast();
  const { $supabase } = useNuxtApp();
  const { fetchStatus, activeSeasonPass } = useSupporter();
  const { seasonPassEnabled } = useRuntimeConfig().public;
  const auth = useSupporterAuth();
  const interval = ref<BillingInterval>('monthly');
  let returnRefreshTimeout: number | undefined;
  const refreshSupporterStatus = () => {
    const userId = $supabase.user?.id;
    if (userId) void fetchStatus(userId);
  };
  const refreshSupporterStatusAfterReturn = () => {
    if (!$supabase.user?.id) return;
    refreshSupporterStatus();
    returnRefreshTimeout = window.setTimeout(refreshSupporterStatus, 3000);
  };
  // Checkout redirects can precede the first webhook. Back off and stop on an
  // account change, confirmed access, or navigation instead of polling indefinitely.
  let passPollingStopped = false;
  const refreshPassAfterReturn = () => {
    const owner = $supabase.user?.id;
    if (!owner) return;
    const delays = [3000, 7000, 20000, 30000];
    const refresh = async () => {
      if (passPollingStopped || $supabase.user?.id !== owner || activeSeasonPass.value) return;
      await fetchStatus(owner);
      const delay = delays.shift();
      if (!passPollingStopped && !activeSeasonPass.value && delay !== undefined) {
        returnRefreshTimeout = window.setTimeout(() => void refresh(), delay);
      }
    };
    void refresh();
  };
  onBeforeUnmount(() => {
    passPollingStopped = true;
    window.clearTimeout(returnRefreshTimeout);
  });
  const showThanks = (isOneTime: boolean) => {
    const kind = isOneTime ? 'one_time' : 'subscription';
    toast.add({
      title: t(`page.supporter.thanks_${kind}_title`),
      description: t(`page.supporter.thanks_${kind}_description`),
      color: 'success',
      icon: 'i-mdi-heart',
    });
  };
  onMounted(() => {
    if (route.query.pass === 'return') {
      refreshPassAfterReturn();
      const cleaned = { ...route.query };
      delete cleaned.pass;
      void router.replace({ query: cleaned });
      toast.add({ title: t('page.supporter.season_pass_confirmation'), color: 'info' });
      return;
    }
    const thanks = route.query.thanks;
    if (typeof thanks !== 'string' || thanks.length === 0) return;
    showThanks(thanks === 'one_time');
    // Stripe webhook may lag a moment behind the redirect. Realtime keeps the
    // banner fresh, but explicitly polling once on arrival makes the UI feel
    // immediate when the webhook lands quickly.
    refreshSupporterStatusAfterReturn();
    const cleaned = { ...route.query };
    delete cleaned.thanks;
    void router.replace({ query: cleaned });
  });
</script>
