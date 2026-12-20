<template>
  <div
    class="bg-surface-900 border-line grid grid-cols-1 items-end gap-3 rounded-lg border p-3 sm:flex sm:flex-wrap"
  >
    <div class="flex min-w-0 flex-col gap-1.5">
      <span :id="modeLabelId" :class="[FIELD_LABEL_CLASS, 'sr-only sm:not-sr-only']">
        {{ t('page.leaderboards.mode') }}
      </span>
      <div
        role="group"
        :aria-labelledby="modeLabelId"
        class="bg-surface-900 border-line flex w-full min-w-0 rounded-md border p-1 sm:w-auto"
      >
        <button
          v-for="option in modeOptions"
          :key="option.value"
          type="button"
          class="focus-visible:outline-primary min-h-8 min-w-0 flex-1 cursor-pointer rounded-sm border px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:flex-none"
          :data-testid="`leaderboard-mode-${option.value}`"
          :class="option.active ? ACTIVE_CLASS : IDLE_CLASS"
          :aria-pressed="option.active"
          @click="mode = option.value"
        >
          {{ t(`page.leaderboards.modes.${option.value}`) }}
        </button>
      </div>
    </div>
    <div class="flex min-w-0 flex-col gap-1.5">
      <span :id="sideLabelId" :class="[FIELD_LABEL_CLASS, 'sr-only sm:not-sr-only']">
        {{ t('page.leaderboards.character') }}
      </span>
      <div
        role="group"
        :aria-labelledby="sideLabelId"
        class="bg-surface-900 border-line flex w-full min-w-0 rounded-md border p-1 sm:w-auto"
      >
        <UTooltip
          v-for="option in sideOptions"
          :key="option.value"
          :text="option.disabled ? t('page.leaderboards.total_unavailable') : undefined"
          :disabled="!option.disabled"
        >
          <button
            type="button"
            class="focus-visible:outline-primary min-h-8 min-w-0 flex-1 rounded-sm border px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:flex-none"
            :data-testid="`leaderboard-side-${option.value}`"
            :class="[
              option.active ? ACTIVE_CLASS : IDLE_CLASS,
              option.disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
            ]"
            :aria-pressed="option.active"
            :aria-disabled="option.disabled || undefined"
            @click="selectSide(option)"
          >
            {{ t(`page.leaderboards.${option.value}`) }}
          </button>
        </UTooltip>
      </div>
    </div>
    <UFormField
      :label="t('page.leaderboards.stat')"
      class="min-w-0 sm:w-48"
      :ui="{ label: FIELD_LABEL_CLASS }"
    >
      <USelect v-model="metric" :items="metricItems" class="w-full" size="sm" />
    </UFormField>
    <UFormField
      v-if="freshnessOptions.length > 1"
      :label="t('page.leaderboards.profile_updated')"
      class="min-w-0 sm:w-36"
      :ui="{ label: FIELD_LABEL_CLASS }"
    >
      <USelect
        v-model="freshness"
        :items="freshnessItems"
        class="w-full"
        size="sm"
        data-testid="leaderboard-freshness"
      />
    </UFormField>
    <UFormField
      :label="t('page.leaderboards.search')"
      class="min-w-0 sm:ml-auto sm:w-64"
      :ui="{ label: FIELD_LABEL_CLASS }"
    >
      <UInput
        id="leaderboard-player-search"
        v-model="query"
        autocomplete="off"
        size="sm"
        class="w-full"
        icon="i-mdi-magnify"
        :placeholder="t('page.leaderboards.search_placeholder')"
        :ui="{ trailing: 'pe-1' }"
      >
        <template v-if="query.length" #trailing>
          <UButton
            color="neutral"
            variant="link"
            size="xs"
            icon="i-mdi-close-circle"
            :aria-label="t('common.clear_search')"
            @click="query = ''"
          />
        </template>
      </UInput>
    </UFormField>
  </div>
</template>
<script setup lang="ts">
  import {
    LEADERBOARD_SIDES,
    type LeaderboardFreshness,
    type LeaderboardMetric,
    type LeaderboardSide,
  } from '@/features/leaderboards/boards';
  import { GAME_MODE_VALUES, type GameMode } from '@/utils/constants';
  const props = defineProps<{
    metrics: LeaderboardMetric[];
    freshnessOptions: LeaderboardFreshness[];
    /** The combined scope stays visible but inert until the manifest publishes it. */
    totalAvailable: boolean;
  }>();
  const mode = defineModel<GameMode>('mode', { required: true });
  const side = defineModel<LeaderboardSide>('side', { required: true });
  const metric = defineModel<LeaderboardMetric>('metric', { required: true });
  const query = defineModel<string>('query', { required: true });
  const freshness = defineModel<LeaderboardFreshness>('freshness', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const FIELD_LABEL_CLASS = 'text-muted text-xs font-medium';
  const modeLabelId = useId();
  const sideLabelId = useId();
  /** Selected chips take the primary border and a faint tint in both themes. */
  const ACTIVE_CLASS = 'border-primary-500/70 bg-primary-500/15 text-surface-50';
  const IDLE_CLASS =
    'border-transparent text-surface-400 hover:bg-state-hover hover:text-surface-100';
  const modeOptions = computed(() =>
    GAME_MODE_VALUES.map((value) => ({ value, active: mode.value === value }))
  );
  const sideOptions = computed(() =>
    LEADERBOARD_SIDES.map((value) => ({
      value,
      active: side.value === value,
      disabled: value === 'total' && !props.totalAvailable,
    }))
  );
  const freshnessItems = computed(() =>
    props.freshnessOptions.map((value) => ({
      value,
      label: t(`page.leaderboards.freshness_options.range_${value}`),
    }))
  );
  const metricItems = computed(() =>
    props.metrics.map((value) => ({
      value,
      label: t(`page.leaderboards.metrics.${value}`),
    }))
  );
  /**
   * The chip keeps its `aria-disabled` state instead of the native `disabled`
   * attribute so the tooltip explaining the missing scope still fires.
   */
  const selectSide = (option: { value: LeaderboardSide; disabled: boolean }) => {
    if (option.disabled) return;
    side.value = option.value;
  };
</script>
