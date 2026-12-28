<template>
  <div class="font-ui p-1.5">
    <div
      role="group"
      :aria-label="t('game_settings.select_game_mode_label', 'Select game mode')"
      :aria-busy="disabled"
    >
      <div class="text-dimmed px-2 py-1 text-xs" aria-hidden="true">
        {{ t('setup.fills.mode', 'Game mode') }}
      </div>
      <button
        v-for="option in modeOptions"
        :key="option.value"
        type="button"
        class="text-highlighted enabled:hover:bg-surface-800 focus-visible:outline-primary flex min-h-11 w-full items-center gap-2.5 rounded-sm px-1.5 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 md:min-h-10"
        :aria-pressed="mode === option.value"
        :aria-describedby="option.available ? undefined : pausedId"
        :disabled="disabled || !option.available"
        @click="emit('selectMode', option.value)"
      >
        <GameModeBadge :mode="option.value" :size="28" class="size-7" />
        <span class="min-w-0 flex-1 wrap-anywhere">{{ option.label }}</span>
        <UIcon
          v-if="mode === option.value"
          name="i-lucide-check"
          class="text-primary-400 size-4 shrink-0"
          aria-hidden="true"
        />
      </button>
      <p v-if="hasUnavailableMode" :id="pausedId" class="text-dimmed px-2 py-1 text-xs">
        {{ t('game_settings.seasonal_paused', 'Seasonal unlocks once the new season is live') }}
      </p>
    </div>
    <p v-if="errorKey" class="text-error-400 px-2 py-1 text-xs" role="alert">
      {{ t(errorKey) }}
    </p>
    <div class="border-line mx-1 my-1.5 border-t" aria-hidden="true" />
    <div class="text-dimmed px-2 pt-0.5 pb-1.5 text-xs" aria-hidden="true">
      {{ t('settings.faction.title', 'Faction') }}
    </div>
    <div
      class="bg-surface-950 grid grid-cols-2 gap-0.5 rounded-md p-0.5"
      dir="ltr"
      role="group"
      :aria-label="t('game_settings.select_faction_label', 'Select faction')"
    >
      <button
        v-for="option in factions"
        :key="option"
        type="button"
        class="text-muted enabled:hover:text-highlighted aria-pressed:bg-surface-800 aria-pressed:text-highlighted focus-visible:outline-primary flex min-h-10 items-center justify-center gap-1.5 rounded-sm text-[13px] font-semibold transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-60 md:min-h-8"
        :aria-pressed="faction === option"
        :disabled="disabled"
        @click="emit('selectFaction', option)"
      >
        <FactionBadge :faction="option" :size="18" />
        <span>{{ option }}</span>
      </button>
    </div>
  </div>
</template>
<script setup lang="ts">
  import FactionBadge from '@/components/FactionBadge.vue';
  import GameModeBadge from '@/components/GameModeBadge.vue';
  import { useDrawerModeOptions } from '@/features/drawer/useDrawerModeOptions';
  import { PMC_FACTIONS, type GameMode, type PMCFaction } from '@/utils/constants';
  defineProps<{
    disabled: boolean;
    /** Locale key of the last failed switch, or empty. */
    errorKey: string;
    faction: PMCFaction;
    mode: GameMode;
  }>();
  const emit = defineEmits<{
    selectFaction: [faction: PMCFaction];
    selectMode: [mode: GameMode];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const modeOptions = useDrawerModeOptions();
  const hasUnavailableMode = computed(() => modeOptions.value.some((option) => !option.available));
  const pausedId = useId();
  const factions = [...PMC_FACTIONS].reverse();
</script>
