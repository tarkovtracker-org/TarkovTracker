<template>
  <section v-if="supporter" class="rounded-md border p-4 sm:p-5" :class="tone.border">
    <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex items-center gap-4">
        <div
          class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
          :class="tone.icon"
        >
          <UIcon :name="tierIcon" class="h-6 w-6" :class="tone.glyph" />
        </div>
        <div>
          <p class="text-surface-400 text-xs font-semibold tracking-wider uppercase">
            {{ statusLabel }}
          </p>
          <h2 class="text-surface-50 text-lg font-bold">{{ tierLabel }}</h2>
          <p class="text-surface-300 text-sm">{{ summaryText }}</p>
        </div>
      </div>
      <UButton
        v-if="canManage"
        color="primary"
        variant="solid"
        icon="i-mdi-credit-card-outline"
        :loading="pendingAction === 'portal'"
        :label="t('page.supporter.manage_subscription_cta')"
        @click="openPortal"
      />
      <UButton
        v-else-if="canUpgrade"
        color="primary"
        variant="soft"
        to="#tiers"
        icon="i-mdi-arrow-down-bold-circle-outline"
        :label="t('page.supporter.upgrade_cta')"
      />
    </div>
    <UAlert
      v-if="actionError"
      class="mt-4"
      color="error"
      variant="soft"
      icon="i-mdi-alert-circle-outline"
      :title="actionError.title"
      :description="actionError.description"
      :close="true"
      @update:open="actionError = null"
    />
  </section>
</template>
<script setup lang="ts">
  import { useSupporter } from '@/composables/useSupporter';
  import { useSupporterActivity } from '@/composables/useSupporterActivity';
  import { useSupporterActions } from '@/features/supporter/useSupporterActions';
  const TIER_ICONS: Record<string, string> = {
    chad: 'i-mdi-crown',
    timmy: 'i-mdi-star',
    scav: 'i-mdi-shield-star',
  };
  interface BannerTone {
    border: string;
    icon: string;
    glyph: string;
  }
  const NEUTRAL_GLYPH = 'text-white light:text-surface-50';
  const TIER_TONES: Record<string, BannerTone> = {
    chad: {
      border: 'border-supporter-500/40 bg-supporter-500/5',
      icon: 'bg-supporter-500',
      glyph: 'text-supporter-ink',
    },
    timmy: {
      border: 'border-primary-400/40 bg-primary-500/5',
      icon: 'bg-primary-600',
      glyph: 'text-white',
    },
    scav: {
      border: 'border-surface-500/40 bg-surface-800/40',
      icon: 'bg-surface-600',
      glyph: NEUTRAL_GLYPH,
    },
  };
  const DEFAULT_TONE: BannerTone = {
    border: 'border-success-500/40 bg-success-500/5',
    icon: 'bg-success-600',
    glyph: 'text-white',
  };
  const INACTIVE_TONE: BannerTone = {
    border: 'border-warning-500/40 bg-warning-500/5',
    icon: 'bg-surface-600',
    glyph: NEUTRAL_GLYPH,
  };
  const INACTIVE_STATUS_KEYS: Record<string, string> = {
    past_due: 'page.supporter.status_past_due',
    cancelled: 'page.supporter.status_cancelled',
    expired: 'page.supporter.status_expired',
  };
  const { t, te, locale } = useI18n({ useScope: 'global' });
  const { supporter, billingSubscription } = useSupporter();
  const { pendingAction, actionError, openPortal } = useSupporterActions();
  const isActive = useSupporterActivity(supporter);
  const isSubscription = computed(() => supporter.value?.type === 'subscription');
  const canManage = computed(() => Boolean(billingSubscription.value?.stripeSubscriptionId));
  const canUpgrade = computed(() => !isActive.value && supporter.value?.hasEverSupported === true);
  const tierLabel = computed(() => {
    const tier = supporter.value?.tier ?? '';
    const tierKey = `page.supporter.tier_${tier}_name`;
    return te(tierKey) ? t(tierKey) : tier.charAt(0).toUpperCase() + tier.slice(1);
  });
  const tierIcon = computed(() => TIER_ICONS[supporter.value?.tier ?? ''] ?? 'i-mdi-heart');
  const tone = computed(() => {
    if (!isActive.value) return INACTIVE_TONE;
    return TIER_TONES[supporter.value?.tier ?? ''] ?? DEFAULT_TONE;
  });
  const statusLabel = computed(() => {
    if (isActive.value) {
      return isSubscription.value
        ? t('page.supporter.status_active_subscription')
        : t('page.supporter.status_active_one_time');
    }
    return t(
      INACTIVE_STATUS_KEYS[supporter.value?.status ?? ''] ?? 'page.supporter.status_inactive'
    );
  });
  const formattedExpiresAt = computed(() => {
    const ms = Date.parse(supporter.value?.expiresAt ?? '');
    if (!Number.isFinite(ms)) return null;
    return new Intl.DateTimeFormat(locale.value || 'en-US', { dateStyle: 'medium' }).format(ms);
  });
  const subscriptionSummary = (date: string | null) => {
    if (!date) return t('page.supporter.status_summary_subscription');
    return supporter.value?.status === 'cancelled'
      ? t('page.supporter.status_summary_cancelled_until', { date })
      : t('page.supporter.status_summary_renews', { date });
  };
  const summaryText = computed(() => {
    const date = formattedExpiresAt.value;
    if (!isActive.value) return t('page.supporter.status_summary_inactive');
    if (isSubscription.value) return subscriptionSummary(date);
    return date
      ? t('page.supporter.status_summary_one_time_until', { date })
      : t('page.supporter.status_summary_one_time');
  });
</script>
