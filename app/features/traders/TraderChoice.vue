<template>
  <button
    type="button"
    class="hover:bg-surface-800 focus-visible:ring-primary-500 flex min-h-14 w-full cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-start focus-visible:ring-2 focus-visible:outline-none"
    :class="borderClass"
    :aria-pressed="selected"
    @click="emit('select')"
  >
    <NuxtImg
      v-if="trader.imageLink"
      :src="trader.imageLink"
      alt=""
      width="36"
      height="36"
      sizes="36px"
      class="bg-surface-800 size-9 shrink-0 rounded-md object-cover"
      :class="{ 'opacity-70 grayscale': unlock && !selected }"
    />
    <UIcon
      v-else
      name="i-mdi-account"
      class="text-surface-400 size-7 shrink-0"
      aria-hidden="true"
    />
    <span class="flex min-w-0 flex-1 flex-col gap-0.5">
      <span class="flex items-baseline justify-between gap-2">
        <span class="min-w-0 text-sm font-semibold wrap-anywhere">{{ trader.name }}</span>
        <span
          class="shrink-0 text-xs tabular-nums"
          :class="unlock ? 'text-surface-400' : 'text-primary-400 light:text-primary-800'"
        >
          <UIcon v-if="unlock" name="i-mdi-lock-outline" class="size-4" />
          <template v-else>{{ standingLabel }}</template>
        </span>
      </span>
      <span v-if="unlock" class="text-surface-400 text-xs">{{ $t('common.locked') }}</span>
      <span v-else class="text-surface-300 flex justify-between gap-2 text-xs tabular-nums">
        <span>
          {{ completedTasks }}/{{ totalTasks }}
          <span class="sr-only">{{ $t('page.dashboard.traders.tasks') }}</span>
        </span>
        <span>{{ reputationLabel }}</span>
      </span>
      <DashboardProgressBar
        v-if="!unlock"
        :percentage="percentage"
        :color="complete ? 'success' : 'gradient'"
        size="sm"
        aria-hidden="true"
      />
    </span>
  </button>
</template>
<script setup lang="ts">
  import { hasTraderLoyalty, hasTraderReputation } from '@/features/dashboard/traderStanding';
  import { useTarkovStore } from '@/stores/useTarkov';
  import type { TraderUnlockRequirement } from '@/features/dashboard/traderLockStatus';
  import type { Trader } from '@/types/tarkov';
  const props = defineProps<{
    trader: Trader;
    completedTasks: number;
    totalTasks: number;
    percentage: number;
    unlock?: TraderUnlockRequirement | null;
    selected?: boolean;
  }>();
  const emit = defineEmits<{ select: [] }>();
  const { t } = useI18n({ useScope: 'global' });
  const tarkovStore = useTarkovStore();
  const hasLoyalty = computed(() => hasTraderLoyalty(props.trader));
  const hasReputation = computed(() => hasTraderReputation(props.trader));
  const level = computed(() => tarkovStore.getTraderLevel(props.trader.id));
  const reputation = computed(() =>
    (tarkovStore.getTraderReputation(props.trader.id) ?? 0).toFixed(2)
  );
  const standingLabel = computed(() => {
    if (hasLoyalty.value) return t('page.dashboard.traders.loyalty_short', { level: level.value });
    if (hasReputation.value)
      return t('page.dashboard.traders.karma_short', { value: reputation.value });
    return '';
  });
  const reputationLabel = computed(() =>
    hasLoyalty.value && hasReputation.value
      ? t('page.dashboard.traders.reputation_short', { value: reputation.value })
      : ''
  );
  const maxLevel = computed(
    () => Math.max(0, ...(props.trader.levels ?? []).map((entry) => entry.level)) || 4
  );
  const complete = computed(
    () => props.percentage >= 100 && (!hasLoyalty.value || level.value >= maxLevel.value)
  );
  const borderClass = computed(() => {
    if (props.selected) return 'border-primary-500 bg-primary-500/10';
    if (props.unlock) return 'border-line-subtle bg-surface-900/50 text-surface-300';
    return complete.value ? 'border-success-500/15' : 'border-surface-700/70';
  });
</script>
