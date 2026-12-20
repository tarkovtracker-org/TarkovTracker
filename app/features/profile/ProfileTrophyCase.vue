<template>
  <section class="bg-surface-900 border-line rounded-xl border p-4 sm:p-5">
    <header class="mb-3 flex items-center justify-between gap-2">
      <div>
        <h2 class="font-ui light:text-surface-50 text-base font-semibold text-white">
          {{ t('page.profile.trophy_case_title') }}
        </h2>
        <p class="font-ui text-surface-400 text-xs">
          {{
            t('page.profile.trophy_case_subtitle', {
              earned: formatNumber(earnedCount),
              total: formatNumber(totalCount),
            })
          }}
        </p>
      </div>
      <UButton
        v-if="totalCount > 0"
        size="xs"
        variant="ghost"
        color="neutral"
        trailing-icon="i-lucide-arrow-right"
        @click="emit('viewAll')"
      >
        {{ t('page.profile.view_all_achievements') }}
      </UButton>
    </header>
    <div v-if="items.length" class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      <article
        v-for="item in items"
        :key="item.entry.id"
        class="flex items-center gap-2 rounded-lg border p-2.5 transition-colors"
        :class="showcaseRarityStyles(item.rarity).border"
      >
        <img
          v-if="item.entry.imageLink"
          :src="item.entry.imageLink"
          :alt="item.entry.name"
          loading="lazy"
          width="44"
          height="44"
          class="h-11 w-11 shrink-0 object-contain"
        />
        <div
          v-else
          class="bg-surface-800 flex h-11 w-11 shrink-0 items-center justify-center rounded-md"
        >
          <UIcon name="i-mdi-trophy-outline" class="text-warning-400 h-6 w-6" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5">
            <h3
              class="font-ui light:text-surface-50 text-sm font-semibold wrap-anywhere text-white"
            >
              {{ item.entry.name }}
            </h3>
            <UIcon
              v-if="item.pinned"
              name="i-lucide-pin"
              class="text-primary-300 h-3 w-3 shrink-0"
            />
          </div>
          <p class="font-ui text-surface-400 line-clamp-1 text-xs">
            {{ item.entry.description }}
          </p>
        </div>
        <span
          v-if="item.percentLabel"
          class="shrink-0 rounded-sm border px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums"
          :class="showcaseRarityStyles(item.rarity).badge"
        >
          {{ item.percentLabel }}
        </span>
      </article>
    </div>
    <p
      v-else
      class="font-ui text-surface-400 bg-surface-950/50 border-line-subtle rounded-lg border p-4 text-center text-xs"
    >
      {{ t('page.profile.trophy_case_empty') }}
    </p>
  </section>
</template>
<script setup lang="ts">
  import {
    showcaseRarityStyles,
    type ShowcaseAchievement,
  } from '@/features/profile/profileShowcaseHelpers';
  import { useLocaleNumberFormatter } from '@/utils/formatters';
  defineProps<{
    items: readonly ShowcaseAchievement[];
    earnedCount: number;
    totalCount: number;
  }>();
  const emit = defineEmits<{ viewAll: [] }>();
  const { t } = useI18n({ useScope: 'global' });
  const formatNumber = useLocaleNumberFormatter();
</script>
