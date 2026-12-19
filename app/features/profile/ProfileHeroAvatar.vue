<template>
  <div class="relative shrink-0">
    <svg viewBox="0 0 88 88" class="h-20 w-20 -rotate-90 sm:h-22 sm:w-22" aria-hidden="true">
      <circle
        cx="44"
        cy="44"
        r="39"
        fill="none"
        stroke-width="4"
        class="stroke-surface-800 light:stroke-surface-300"
      />
      <circle
        cx="44"
        cy="44"
        r="39"
        fill="none"
        stroke-width="4"
        stroke-linecap="round"
        :stroke-dasharray="ringCircumference"
        :stroke-dashoffset="ringOffset"
        class="transition-all duration-300"
        :class="strokeClass"
      />
    </svg>
    <div
      v-if="avatarImage"
      class="bg-surface-850 border-line absolute inset-2 flex items-center justify-center overflow-hidden rounded-full border"
    >
      <img :src="avatarImage" alt="" class="h-12 w-12 object-contain" />
    </div>
    <UTooltip :text="modeLabel">
      <span
        tabindex="0"
        role="img"
        :aria-label="modeLabel"
        class="bg-surface-850 border-line absolute flex cursor-help items-center justify-center overflow-hidden rounded-full border"
        :class="avatarImage ? 'top-0 right-0 size-6' : 'inset-2'"
      >
        <GameModeBadge :mode="mode" :size="avatarImage ? 24 : 64" class="size-full" />
      </span>
    </UTooltip>
    <span
      class="bg-surface-950 border-line text-surface-100 absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold whitespace-nowrap tabular-nums"
    >
      {{ t('page.profile.level_badge', { level: formatNumber(level) }) }}
    </span>
  </div>
</template>
<script setup lang="ts">
  import GameModeBadge from '@/components/GameModeBadge.vue';
  import { useLocaleNumberFormatter } from '@/utils/formatters';
  import type { GameMode } from '@/utils/constants';
  const props = defineProps<{
    level: number;
    levelPercentage: number;
    avatarImage?: string;
    mode: GameMode;
    modeLabel: string;
    strokeClass: string;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const formatNumber = useLocaleNumberFormatter();
  const ringCircumference = 2 * Math.PI * 39;
  const ringOffset = computed(() => {
    const pct = Math.min(100, Math.max(0, props.levelPercentage));
    return ringCircumference * (1 - pct / 100);
  });
</script>
