<template>
  <section
    class="bg-surface-900 border-line flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border px-3 py-2.5"
  >
    <UIcon
      name="i-mdi-trophy-variant-outline"
      class="text-primary-400 mt-0.5 size-5 shrink-0"
      aria-hidden="true"
    />
    <div class="min-w-0 flex-1 space-y-1.5">
      <div v-if="!ready" class="space-y-1.5" aria-hidden="true">
        <div
          class="bg-surface-700/60 h-4 w-52 animate-pulse rounded-sm motion-reduce:animate-none"
        />
        <div
          class="bg-surface-700/60 h-3 w-72 animate-pulse rounded-sm motion-reduce:animate-none"
        />
      </div>
      <template v-else>
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 class="text-surface-50 min-w-0 text-sm font-semibold wrap-break-word">
            {{ boardLabel }}
          </h2>
          <UBadge color="neutral" variant="subtle" size="sm">
            {{ cap }}
          </UBadge>
          <UBadge color="neutral" variant="subtle" size="sm">
            {{ freshnessLabel }}
          </UBadge>
          <AppTooltip :ui="{ content: 'h-auto items-start' }">
            <template #content>
              <div class="max-w-64 space-y-1 text-left">
                <p>{{ eligibility }}</p>
                <p>{{ t('page.leaderboards.freshness_hint') }}</p>
                <p>{{ capHint }}</p>
              </div>
            </template>
            <UButton
              color="neutral"
              variant="link"
              size="xs"
              icon="i-mdi-information-outline"
              class="text-surface-500 hover:text-surface-200"
              :aria-label="t('page.leaderboards.eligibility')"
            />
          </AppTooltip>
        </div>
        <p class="text-surface-400 text-xs">
          <span v-if="searchSummary">{{ searchSummary }}</span>
          <span v-else>
            {{
              t('page.leaderboards.coverage', {
                ingested: coverage.ingested,
                indexed: coverage.indexed,
              })
            }}
          </span>
          <span aria-hidden="true">&nbsp;·&nbsp;</span>
          <AppTooltip :text="t('page.leaderboards.published', { date: publishedExact })">
            <span tabindex="0">
              {{ t('page.leaderboards.published_relative', { relative: publishedRelative }) }}
            </span>
          </AppTooltip>
        </p>
        <p class="text-surface-400 text-xs">
          {{ t('page.leaderboards.source_attribution') }}
          <a
            href="https://tarkov.dev/players"
            target="_blank"
            rel="noopener noreferrer"
            class="text-primary-400 underline underline-offset-2"
          >
            {{ t('page.leaderboards.source_search') }}
            <span class="sr-only">({{ t('common.opens_in_new_tab') }})</span>
          </a>
        </p>
      </template>
    </div>
    <div v-if="$slots.actions" class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      <slot name="actions" />
    </div>
  </section>
</template>
<script setup lang="ts">
  import AppTooltip from '@/components/ui/AppTooltip.vue';
  withDefaults(
    defineProps<{
      /** Localized "mode · side · metric" heading for the selected board. */
      boardLabel: string;
      /** Localized number of ranked profiles on this board. */
      cap: string;
      capHint: string;
      coverage: { ingested: string; indexed: string };
      publishedExact: string;
      publishedRelative: string;
      eligibility: string;
      freshnessLabel: string;
      /** Replaces the coverage line while a player search is active. */
      searchSummary?: string;
      /** False until the snapshot manifest arrives; renders a matching skeleton. */
      ready?: boolean;
    }>(),
    { searchSummary: undefined, ready: false }
  );
  const { t } = useI18n({ useScope: 'global' });
  defineSlots<{ actions?: () => unknown }>();
</script>
