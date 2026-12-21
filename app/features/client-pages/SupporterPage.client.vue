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
    <UAlert
      v-if="confirmationNotice"
      :color="confirmationNotice.color"
      variant="subtle"
      :title="confirmationNotice.title"
      :actions="confirmationNotice.actions"
    />
    <SupporterSeasonPass
      v-if="showSeasonPass"
      :auth="auth"
      :confirming="passConfirmation === 'pending'"
    />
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
  import { useSupporter, useSupporterRealtime } from '@/composables/useSupporter';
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
  useSupporterRealtime();
  const { fetchStatus, activeSeasonPass, seasonPassStatus, loading } = useSupporter();
  const { seasonPassEnabled } = useRuntimeConfig().public;
  const auth = useSupporterAuth();
  const interval = ref<BillingInterval>('monthly');
  let returnRefreshTimeout: number | undefined;
  const refreshSupporterStatusAfterReturn = () => {
    const userId = $supabase.user?.id;
    if (!userId) return;
    void fetchStatus(userId);
    returnRefreshTimeout = window.setTimeout(() => {
      if ($supabase.user?.id === userId) void fetchStatus(userId);
    }, 3000);
  };
  const passConfirmation = ref<'pending' | 'unconfirmed' | null>(null);
  const passReturnOwner = ref<string | null>(null);
  const passResolved = computed(
    () =>
      !!activeSeasonPass.value ||
      ['paid', 'failed', 'revoked'].includes(seasonPassStatus.value ?? '')
  );
  const showSeasonPass = computed(
    () => seasonPassEnabled || passResolved.value || seasonPassStatus.value === 'processing'
  );
  const stopPassConfirmation = () => {
    passConfirmation.value = null;
    window.clearTimeout(returnRefreshTimeout);
  };
  const ownsPassReturn = (owner: string | null): owner is string =>
    !!owner && $supabase.user?.id === owner;
  watch([() => $supabase.user?.id, passResolved], () => {
    if (!passReturnOwner.value) return;
    if (!ownsPassReturn(passReturnOwner.value) || passResolved.value) stopPassConfirmation();
  });
  const checkPassStatus = () => {
    const owner = passReturnOwner.value;
    if (ownsPassReturn(owner)) void fetchStatus(owner);
  };
  const confirmationNotice = computed(() => {
    if (seasonPassStatus.value === 'processing') return null;
    if (passConfirmation.value === 'pending') {
      return { color: 'info' as const, title: t('page.supporter.season_pass_confirmation') };
    }
    if (passConfirmation.value !== 'unconfirmed') return null;
    return {
      color: 'warning' as const,
      title: t('page.supporter.season_pass_unconfirmed'),
      actions: [
        {
          label: t('page.supporter.season_pass_check_status'),
          loading: loading.value,
          onClick: checkPassStatus,
        },
      ],
    };
  });
  // Realtime stays subscribed beyond this fallback window.
  const refreshPassAfterReturn = () => {
    const owner = $supabase.user.id;
    if (!ownsPassReturn(owner) || passResolved.value) return;
    passReturnOwner.value = owner;
    passConfirmation.value = 'pending';
    const delays = [3000, 7000, 20000, 30000, 30000];
    const isPending = () => passConfirmation.value === 'pending' && ownsPassReturn(owner);
    const refresh = async () => {
      if (!isPending()) return;
      await fetchStatus(owner);
      if (!isPending()) return;
      const delay = delays.shift();
      if (delay === undefined) {
        passConfirmation.value = 'unconfirmed';
        return;
      }
      returnRefreshTimeout = window.setTimeout(() => void refresh(), delay);
    };
    void refresh();
  };
  onBeforeUnmount(stopPassConfirmation);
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
      watch(
        auth,
        (state) => {
          if (state === 'signed_in') refreshPassAfterReturn();
        },
        { once: true }
      );
      const cleaned = { ...route.query };
      delete cleaned.pass;
      void router.replace({ query: cleaned });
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
