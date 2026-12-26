<template>
  <section
    v-if="banner"
    :aria-label="t('page.dashboard.season_banner.region_label')"
    class="bg-surface-900 border-line flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 pb-1.5 sm:px-6"
    :class="appStore.winterEnabled ? 'pt-6' : 'pt-1.5'"
    data-testid="dashboard-season-banner"
  >
    <UIcon :name="phaseIcon" class="text-warning-400 size-4 shrink-0" aria-hidden="true" />
    <p class="text-surface-300 min-w-0 flex-1 basis-56 text-xs leading-relaxed">
      <span class="text-surface-50 font-semibold">
        {{ headlineText }}
        <time
          v-if="countdownText"
          :datetime="SEASON_TWO_ESTIMATE_LATEST_UTC"
          class="text-warning-300 whitespace-nowrap tabular-nums"
          data-testid="dashboard-season-countdown"
        >
          {{ countdownText }}
        </time>
      </span>
      {{ bodyText }}
    </p>
    <div class="ml-auto flex shrink-0 items-center gap-1">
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
        v-if="banner.phase === 'active'"
        size="xs"
        color="neutral"
        variant="ghost"
        class="motion-reduce:transition-none"
        :to="SEASON_TWO_PLANNER_PATH"
        data-testid="dashboard-season-planner"
      >
        {{ t('page.dashboard.season_banner.planner_cta') }}
      </UButton>
      <UButton
        v-else
        size="xs"
        color="neutral"
        variant="ghost"
        class="motion-reduce:transition-none"
        :href="SEASON_TWO_PATCH_NOTES_URL"
        target="_blank"
        rel="noopener noreferrer"
        trailing-icon="i-mdi-open-in-new"
        data-testid="dashboard-season-patch-notes"
      >
        {{ t('page.dashboard.season_banner.patch_notes') }}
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
  </section>
</template>
<script setup lang="ts">
  import { useNow, useStorage } from '@vueuse/core';
  import { useGameModeSwitch } from '@/composables/useGameModeSwitch';
  import {
    SEASON_TWO_PATCH_NOTES_URL,
    SEASON_TWO_ESTIMATE_EARLIEST_UTC,
    SEASON_TWO_ESTIMATE_LATEST_UTC,
    SEASON_TWO_PLANNER_PATH,
    resolveSeasonTwoBanner,
    type MaintenanceCountdown,
  } from '@/features/dashboard/seasonTwoBanner';
  import { useAppStore } from '@/stores/useApp';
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
  // The winter string lights hang over the top of this strip.
  const appStore = useAppStore();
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
  /** The finish window in the visitor's time zone; the weekday matters when it crosses midnight. */
  const estimateWindow = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).formatRange(
    new Date(SEASON_TWO_ESTIMATE_EARLIEST_UTC),
    new Date(SEASON_TWO_ESTIMATE_LATEST_UTC)
  );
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
  const bodyText = computed(() => {
    if (!banner.value) return '';
    if (banner.value.phase === 'active') return t(activeBodyKey.value);
    return t(BODY_KEY_BY_PHASE[banner.value.phase], { window: estimateWindow });
  });
  function dismiss() {
    if (banner.value) dismissedBucket.value = banner.value.dismissBucket;
  }
  function switchToSeasonal() {
    void switchMode(GAME_MODES.SEASONAL);
  }
</script>
