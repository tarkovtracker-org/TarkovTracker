<template>
  <img
    v-if="isGameMode(mode)"
    :src="GAME_MODE_UI[mode].icon"
    :class="active && mode === GAME_MODES.SEASONAL && ACTIVE_SEASON_UI.glow"
    alt=""
    :width="size"
    :height="size"
    class="shrink-0 object-contain"
  />
</template>
<script setup lang="ts">
  import {
    ACTIVE_SEASON_UI,
    GAME_MODE_UI,
    GAME_MODES,
    isGameMode,
    type GameMode,
  } from '@/utils/constants';
  const {
    mode,
    active = false,
    size = 36,
  } = defineProps<{
    mode: GameMode | 'arena' | 'unknown';
    size?: number;
    active?: boolean;
  }>();
</script>
