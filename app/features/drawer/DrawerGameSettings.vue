<template>
  <div class="flex flex-col gap-2 px-3 pb-1">
    <div
      class="grid auto-cols-fr grid-flow-col gap-1"
      role="group"
      :aria-label="t('game_settings.select_game_mode_label', 'Select game mode')"
      :aria-busy="dataLoading"
    >
      <CompactChoiceButton
        v-for="option in modeOptions"
        :key="option.value"
        class="flex flex-col items-center gap-1 px-0.5 pt-1.5 pb-1.5 leading-none"
        :tone="GAME_MODE_UI[option.value].color"
        :aria-pressed="selectedMode === option.value"
        :aria-describedby="option.available ? undefined : seasonalPausedId"
        :disabled="dataLoading || !option.available"
        @click="switchMode(option.value)"
      >
        <GameModeBadge :mode="option.value" :size="36" class="size-9 max-w-full" />
        <span class="w-full wrap-anywhere">{{ option.label }}</span>
      </CompactChoiceButton>
    </div>
    <div v-if="switchModeError" class="text-error-400 text-xs" role="alert">
      {{ t(switchModeError) }}
    </div>
    <p
      v-if="!seasonalAvailable"
      :id="seasonalPausedId"
      class="text-surface-400 text-center text-xs leading-tight"
    >
      {{ t('game_settings.seasonal_paused', 'Seasonal unlocks once the new season is live') }}
    </p>
    <p
      v-if="currentGameMode === GAME_MODES.SEASONAL && seasonEnd"
      class="text-surface-400 -mt-0.5 flex items-center justify-center gap-1.5 text-[11px] leading-none"
    >
      <UIcon
        name="i-mdi-timer-sand"
        class="text-warning-400 size-3.5 shrink-0"
        aria-hidden="true"
      />
      <time :datetime="seasonEnd.iso" :title="seasonEnd.date">
        {{ seasonEnd.label }}
      </time>
    </p>
    <FactionPicker v-model="currentFaction" :disabled="dataLoading" />
  </div>
</template>
<script setup lang="ts">
  import FactionPicker from '@/components/FactionPicker.vue';
  import GameModeBadge from '@/components/GameModeBadge.vue';
  import CompactChoiceButton from '@/components/ui/CompactChoiceButton.vue';
  import { useCurrentFaction } from '@/composables/useCurrentFaction';
  import { useGameModeSwitch } from '@/composables/useGameModeSwitch';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { ACTIVE_SEASON, GAME_MODE_UI, GAME_MODES, TRACKING_GAME_MODES } from '@/utils/constants';
  import { getActiveSeasonTimeRemaining, type SeasonTimeRemaining } from '@/utils/season';
  const tarkovStore = useTarkovStore();
  const { t } = useI18n({ useScope: 'global' });
  const { dataLoading, switchMode, switchModeError } = useGameModeSwitch();
  const seasonCountdownNow = ref(Date.now());
  const currentFaction = useCurrentFaction();
  const currentGameMode = computed(() => tarkovStore.getCurrentGameMode());
  const seasonCountdownLabel = (remaining: SeasonTimeRemaining): string => {
    if (remaining.expired) {
      return t(
        'game_settings.season_ended',
        { season: ACTIVE_SEASON.number },
        'Season {season} has ended'
      );
    }
    return t(
      'game_settings.season_ends_in',
      {
        days: remaining.days,
        hours: remaining.hours,
        minutes: remaining.minutes,
        season: ACTIVE_SEASON.number,
      },
      'Season {season} ends in {days}d {hours}h {minutes}m'
    );
  };
  /** Null while the season has no announced end, which hides the countdown. */
  const seasonEnd = computed(() => {
    const iso = ACTIVE_SEASON.endsAt;
    const remaining = getActiveSeasonTimeRemaining(seasonCountdownNow.value);
    if (!iso || !remaining) return null;
    return { iso, date: new Date(iso).toLocaleString(), label: seasonCountdownLabel(remaining) };
  });
  watch(
    currentGameMode,
    (mode, _, onCleanup) => {
      if (mode !== GAME_MODES.SEASONAL) return;
      seasonCountdownNow.value = Date.now();
      const timer = setInterval(() => {
        seasonCountdownNow.value = Date.now();
      }, 60_000);
      onCleanup(() => clearInterval(timer));
    },
    { immediate: true }
  );
  const seasonalPausedId = useId();
  /** Seasonal stays listed between seasons, but only a tracked mode can be selected. */
  const seasonalAvailable = TRACKING_GAME_MODES.includes(GAME_MODES.SEASONAL);
  const modeOptions = computed(() => [
    { label: t('common.pvp', 'PvP'), value: GAME_MODES.PVP, available: true },
    { label: t('common.pve', 'PvE'), value: GAME_MODES.PVE, available: true },
    {
      label: t('game_settings.seasonal_label', 'Seasonal'),
      value: GAME_MODES.SEASONAL,
      available: seasonalAvailable,
    },
  ]);
  const selectedMode = computed(() =>
    TRACKING_GAME_MODES.includes(currentGameMode.value) ? currentGameMode.value : GAME_MODES.PVP
  );
</script>
