<template>
  <div class="grid grid-cols-2 gap-4 sm:flex sm:flex-wrap">
    <div class="flex min-w-0 flex-col gap-1.5 text-sm">
      <label for="leaderboard-mode">{{ t('page.leaderboards.mode') }}</label>
      <select
        id="leaderboard-mode"
        v-model="mode"
        :class="selectClass"
        @change="emit('changeScope')"
      >
        <option v-for="option in GAME_MODE_VALUES" :key="option" :value="option">
          {{ t(`page.leaderboards.modes.${option}`) }}
        </option>
      </select>
    </div>
    <div class="flex min-w-0 flex-col gap-1.5 text-sm">
      <label for="leaderboard-character">{{ t('page.leaderboards.character') }}</label>
      <select
        id="leaderboard-character"
        v-model="side"
        :class="selectClass"
        @change="emit('changeScope')"
      >
        <option value="pmc">{{ t('page.leaderboards.pmc') }}</option>
        <option value="scav">{{ t('page.leaderboards.scav') }}</option>
        <option v-if="hasTotalScope" value="total">{{ t('page.leaderboards.total') }}</option>
      </select>
    </div>
    <div class="flex min-w-0 flex-col gap-1.5 text-sm" :class="{ 'col-span-2': !canSortAscending }">
      <label for="leaderboard-stat">{{ t('page.leaderboards.stat') }}</label>
      <select
        id="leaderboard-stat"
        v-model="metric"
        :class="selectClass"
        @change="emit('resetPage')"
      >
        <option v-for="option in metrics" :key="option" :value="option">
          {{ t(`page.leaderboards.metrics.${option}`) }}
        </option>
      </select>
    </div>
    <div v-if="canSortAscending" class="flex min-w-0 flex-col gap-1.5 text-sm">
      <label for="leaderboard-order">{{ t('page.leaderboards.sort_order') }}</label>
      <select
        id="leaderboard-order"
        v-model="order"
        :class="selectClass"
        @change="emit('resetPage')"
      >
        <option value="desc">{{ t('filter_menu.sort_descending') }}</option>
        <option value="asc">{{ t('filter_menu.sort_ascending') }}</option>
      </select>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { GAME_MODE_VALUES, type GameMode } from '@/utils/constants';
  import type { LeaderboardSortOrder } from '@/features/leaderboards/types';
  defineProps<{ metrics: string[]; hasTotalScope: boolean; canSortAscending: boolean }>();
  const emit = defineEmits<{ resetPage: []; changeScope: [] }>();
  const mode = defineModel<GameMode>('mode', { required: true });
  const side = defineModel<string>('side', { required: true });
  const metric = defineModel<string>('metric', { required: true });
  const order = defineModel<LeaderboardSortOrder>('order', { required: true });
  const { t } = useI18n({ useScope: 'global' });
  const selectClass =
    'bg-default border-default w-full min-w-0 rounded-md border px-3 py-2 text-base';
</script>
