<template>
  <section
    v-if="banner"
    :aria-label="regionLabel"
    class="bg-surface-900 border-line mb-4 rounded-lg border px-3 py-2.5 text-sm sm:px-4"
    data-testid="dashboard-season-banner"
  >
    <div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex min-w-0 items-start gap-2.5">
        <div
          class="bg-warning-500/15 mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md"
          aria-hidden="true"
        >
          <UIcon :name="phaseIcon" class="text-warning-400 size-4" aria-hidden="true" />
        </div>
        <div class="min-w-0 space-y-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p class="text-surface-50 text-sm leading-snug font-semibold">
              {{ headlineText }}
              <time
                v-if="countdownText"
                :datetime="SEASON_TWO_ESTIMATE_LATEST_UTC"
                :title="estimateLatestLocal"
                class="text-warning-300 whitespace-nowrap tabular-nums"
                data-testid="dashboard-season-countdown"
              >
                {{ countdownText }}
              </time>
            </p>
            <span
              v-if="banner.showHolidayGreeting"
              class="bg-surface-850 border-line-subtle text-surface-200 inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium"
              data-testid="dashboard-holiday-greeting"
            >
              <UIcon
                name="i-mdi-pine-tree"
                class="text-success-400 size-3.5 shrink-0"
                aria-hidden="true"
              />
              <UIcon
                name="i-mdi-gift-outline"
                class="text-error-400 size-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{{ t('page.dashboard.season_banner.merry_christmas') }}</span>
            </span>
          </div>
          <p class="text-surface-300 text-xs leading-relaxed">{{ bodyText }}</p>
        </div>
      </div>
      <div class="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-mdi-close"
          class="motion-reduce:transition-none"
          :aria-label="t('page.dashboard.season_banner.dismiss_label')"
          data-testid="dashboard-season-banner-dismiss"
          @click="dismiss"
        />
        <UButton
          v-if="showAnnouncementLink"
          size="xs"
          color="neutral"
          variant="outline"
          class="motion-reduce:transition-none"
          :href="SEASON_TWO_ANNOUNCEMENT_URL"
          target="_blank"
          rel="noopener noreferrer"
          trailing-icon="i-mdi-open-in-new"
          data-testid="dashboard-season-announcement"
        >
          {{ t('page.dashboard.season_banner.bsg_update') }}
        </UButton>
        <UButton
          size="xs"
          :color="plannerColor"
          :variant="plannerVariant"
          class="motion-reduce:transition-none"
          :to="SEASON_TWO_PLANNER_PATH"
          data-testid="dashboard-season-planner"
        >
          {{ t('page.dashboard.season_banner.planner_cta') }}
        </UButton>
        <UButton
          v-if="banner.canSwitchToSeasonal"
          size="xs"
          color="primary"
          variant="soft"
          class="motion-reduce:transition-none"
          :disabled="dataLoading"
          data-testid="dashboard-season-switch"
          @click="switchToSeasonal"
        >
          {{ t('page.dashboard.season_banner.switch_seasonal_cta') }}
        </UButton>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { useNow, useStorage } from '@vueuse/core';
  import { useGameModeSwitch } from '@/composables/useGameModeSwitch';
  import {
    SEASON_TWO_ANNOUNCEMENT_URL,
    SEASON_TWO_ESTIMATE_EARLIEST_UTC,
    SEASON_TWO_ESTIMATE_LATEST_UTC,
    SEASON_TWO_PLANNER_PATH,
    resolveSeasonTwoBanner,
    type MaintenanceCountdown,
  } from '@/features/dashboard/seasonTwoBanner';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { ACTIVE_SEASON_NUMBER, GAME_MODES, TRACKING_GAME_MODES } from '@/utils/constants';
  import { STORAGE_KEYS } from '@/utils/storageKeys';
  const PHASE_ICONS = {
    maintenance: 'i-mdi-timer-sand',
    awaiting_launch: 'i-mdi-calendar-clock',
    active: 'i-mdi-calendar-star',
  } as const;
  const HEADLINE_KEYS = {
    maintenance: 'page.dashboard.season_banner.maintenance_title',
    awaiting_launch: 'page.dashboard.season_banner.awaiting_title',
    active: 'page.dashboard.season_banner.active_title',
  } as const;
  const BODY_KEY_BY_PHASE = {
    maintenance: 'page.dashboard.season_banner.maintenance_body',
    awaiting_launch: 'page.dashboard.season_banner.awaiting_body',
  } as const;
  const { t } = useI18n({ useScope: 'global' });
  const tarkovStore = useTarkovStore();
  const { dataLoading, switchMode } = useGameModeSwitch();
  const now = useNow({ interval: 60_000 });
  const dismissedBucket = useStorage<string | null>(STORAGE_KEYS.seasonTwoBannerDismissed, null);
  const currentGameMode = computed(() => tarkovStore.getCurrentGameMode());
  const banner = computed(() =>
    resolveSeasonTwoBanner({
      nowMs: now.value.getTime(),
      activeSeasonNumber: ACTIVE_SEASON_NUMBER,
      trackingGameModes: TRACKING_GAME_MODES,
      currentGameMode: currentGameMode.value,
      dismissedBucket: dismissedBucket.value,
    })
  );
  const phaseIcon = computed(() => (banner.value ? PHASE_ICONS[banner.value.phase] : ''));
  const headlineText = computed(() => (banner.value ? t(HEADLINE_KEYS[banner.value.phase]) : ''));
  const showAnnouncementLink = computed(() => banner.value?.phase !== 'active');
  const plannerColor = computed(() => (banner.value?.canSwitchToSeasonal ? 'neutral' : 'primary'));
  const plannerVariant = computed(() => (banner.value?.canSwitchToSeasonal ? 'outline' : 'soft'));
  /** Browser time zone; the weekday matters where the estimate crosses midnight. */
  const toLocalTime = (iso: string): string =>
    new Date(iso).toLocaleString(undefined, {
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  const estimateEarliestLocal = toLocalTime(SEASON_TWO_ESTIMATE_EARLIEST_UTC);
  const estimateLatestLocal = toLocalTime(SEASON_TWO_ESTIMATE_LATEST_UTC);
  const formatCountdown = (countdown: MaintenanceCountdown): string => {
    const params = { ...countdown };
    if (countdown.hours > 0) return t('page.dashboard.season_banner.countdown_hours', params);
    return t('page.dashboard.season_banner.countdown_minutes', params);
  };
  const countdownText = computed(() =>
    banner.value?.countdown ? formatCountdown(banner.value.countdown) : ''
  );
  const activeBodyKey = computed(() =>
    banner.value?.canSwitchToSeasonal
      ? 'page.dashboard.season_banner.active_body_switch'
      : 'page.dashboard.season_banner.active_body_current'
  );
  const regionLabel = computed(() =>
    banner.value?.showHolidayGreeting
      ? t('page.dashboard.season_banner.region_label_holiday')
      : t('page.dashboard.season_banner.region_label')
  );
  const bodyText = computed(() => {
    if (!banner.value) return '';
    if (banner.value.phase === 'active') return t(activeBodyKey.value);
    return t(BODY_KEY_BY_PHASE[banner.value.phase], {
      earliest: estimateEarliestLocal,
      latest: estimateLatestLocal,
    });
  });
  function dismiss() {
    if (banner.value) dismissedBucket.value = banner.value.dismissBucket;
  }
  function switchToSeasonal() {
    void switchMode(GAME_MODES.SEASONAL);
  }
</script>
