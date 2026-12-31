<template>
  <p v-if="seasonEnd" class="text-dimmed flex items-start gap-2 px-2.5 pt-0.5 pb-2 text-xs">
    <UIcon name="i-mdi-timer-sand" class="mt-px h-3.5 w-5 shrink-0" aria-hidden="true" />
    <time :datetime="seasonEnd.iso" :title="seasonEnd.date" class="min-w-0 tabular-nums">
      {{ seasonEnd.label }}
    </time>
  </p>
</template>
<script setup lang="ts">
  import { useNow } from '@vueuse/core';
  import { ACTIVE_SEASON } from '@/utils/constants';
  import { getActiveSeasonTimeRemaining, type SeasonTimeRemaining } from '@/utils/season';
  /** Time left in the active season, shown in every game mode. */
  const { locale, t } = useI18n({ useScope: 'global' });
  const now = useNow({ interval: 60_000 });
  const seasonCountdownLabel = (remaining: SeasonTimeRemaining): string => {
    if (remaining.expired) {
      return t(
        'game_settings.season_ended',
        { season: ACTIVE_SEASON.number },
        'Season {season} has ended'
      );
    }
    // Minutes only matter on the last day, and leaving them out keeps the label on one line.
    if (remaining.days > 0) {
      return t(
        'game_settings.season_ends_in_days',
        { days: remaining.days, hours: remaining.hours, season: ACTIVE_SEASON.number },
        'Season {season} ends in {days}d {hours}h'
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
    const remaining = getActiveSeasonTimeRemaining(now.value.getTime());
    if (!iso || !remaining) return null;
    return {
      iso,
      date: new Date(iso).toLocaleString(locale.value),
      label: seasonCountdownLabel(remaining),
    };
  });
</script>
