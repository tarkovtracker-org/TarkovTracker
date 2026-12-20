<template>
  <section class="bg-surface-900 border-line rounded-xl border p-4 sm:p-5">
    <header class="mb-3 flex items-center justify-between gap-2">
      <div>
        <h2 class="font-ui light:text-surface-50 text-base font-semibold text-white">
          {{ t('page.profile.traders_title') }}
        </h2>
        <p class="font-ui text-surface-400 text-xs">
          {{ t('page.profile.traders_subtitle') }}
        </p>
      </div>
      <span class="text-surface-400 font-mono text-xs tabular-nums">
        {{ t('page.profile.traders_maxed', { count: maxedCount, total: standings.length }) }}
      </span>
    </header>
    <div v-if="standings.length" class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
      <article
        v-for="trader in standings"
        :key="trader.id"
        class="bg-surface-950/60 border-line-subtle flex items-center gap-2.5 rounded-lg border p-2.5"
      >
        <img
          v-if="trader.imageLink"
          :src="trader.imageLink"
          :alt="trader.name"
          loading="lazy"
          width="36"
          height="36"
          class="border-line h-9 w-9 shrink-0 rounded-md border object-cover"
        />
        <div
          v-else
          class="bg-surface-800 border-line flex h-9 w-9 shrink-0 items-center justify-center rounded-md border"
        >
          <UIcon name="i-lucide-store" class="text-surface-400 h-4 w-4" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-1">
            <span
              class="font-ui light:text-surface-50 text-xs font-semibold wrap-anywhere text-white"
            >
              {{ trader.name }}
            </span>
            <span
              class="font-mono text-[11px] font-bold tabular-nums"
              :class="trader.isMax ? 'text-warning-300 light:text-warning-700' : 'text-surface-300'"
            >
              LL{{ trader.level }}
            </span>
          </div>
          <div class="mt-1.5 flex items-center gap-1">
            <span
              v-for="step in trader.maxLevel"
              :key="step"
              class="h-1 flex-1 rounded-full"
              :class="pipClass(step, trader.level, trader.isMax)"
            ></span>
          </div>
        </div>
      </article>
    </div>
    <p v-else class="font-ui text-surface-400 text-xs">
      {{ t('page.profile.traders_empty') }}
    </p>
  </section>
</template>
<script setup lang="ts">
  import type { TraderStanding } from '@/features/profile/profileShowcaseHelpers';
  const props = defineProps<{ standings: readonly TraderStanding[] }>();
  const { t } = useI18n({ useScope: 'global' });
  const maxedCount = computed(() => props.standings.filter((trader) => trader.isMax).length);
  const pipClass = (step: number, level: number, isMax: boolean): string => {
    if (step > level) return 'bg-surface-800';
    return isMax ? 'bg-warning-400' : 'bg-primary-400';
  };
</script>
