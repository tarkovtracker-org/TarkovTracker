<template>
  <section class="space-y-3">
    <div class="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
      <div class="space-y-1">
        <p class="text-surface-100 text-sm font-semibold">
          {{ $t('settings.prestige.requirements_title') }}
        </p>
        <p class="text-surface-400 text-xs">
          {{
            nextLevel === null
              ? $t('settings.prestige.max_reached')
              : $t('settings.prestige.requirements_description', {
                  level: nextLevel,
                })
          }}
        </p>
      </div>
      <span
        class="inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold"
        :class="summaryClasses"
      >
        {{ summaryLabel }}
      </span>
    </div>
    <UAlert
      v-if="summaryDescription"
      icon="i-mdi-information"
      variant="soft"
      :color="summaryTone"
      :title="summaryDescription"
    />
    <div v-if="rows.length > 0" class="grid gap-2 lg:grid-cols-2">
      <div
        v-for="row in rows"
        :key="row.id"
        class="bg-surface-900/80 border-line-subtle flex items-start gap-3 rounded-xl border p-3"
      >
        <div
          class="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
          :class="getRequirementStatusClasses(row.status)"
        >
          <UIcon :name="getRequirementIcon(row.kind)" class="h-4 w-4" />
        </div>
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <a
                  v-if="row.href"
                  :href="toWikiUrl(row.href)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-surface-100 hover:text-warning-300 text-sm font-semibold transition-colors"
                >
                  {{ row.name }}
                </a>
                <p v-else class="text-surface-100 text-sm font-semibold">
                  {{ row.name }}
                </p>
                <UTooltip :text="getSourceTooltip(row.source)">
                  <span
                    tabindex="0"
                    class="text-surface-500 hover:text-surface-300 inline-flex h-4 w-4 shrink-0 cursor-help items-center justify-center transition-colors focus-visible:outline-none"
                    :aria-label="getSourceTooltip(row.source)"
                  >
                    <UIcon name="i-mdi-information-outline" class="h-3.5 w-3.5" />
                  </span>
                </UTooltip>
              </div>
            </div>
            <span
              class="inline-flex shrink-0 rounded-full border px-2 py-1 text-[11px] font-semibold"
              :class="getRequirementStatusClasses(row.status)"
            >
              {{ getValueLabel(row) }}
            </span>
          </div>
        </div>
      </div>
    </div>
    <p v-else class="text-surface-400 text-sm">
      {{ $t('settings.prestige.requirements_empty') }}
    </p>
    <div class="bg-surface-900/80 border-line-subtle space-y-3 rounded-xl border p-4">
      <div class="space-y-1">
        <p class="text-surface-100 text-sm font-semibold">
          {{ $t('settings.prestige.archive_title') }}
        </p>
        <p class="text-surface-400 text-xs">
          {{
            $t(
              'settings.prestige.archive_description_mode',
              { mode: modeLabel },
              'Use this only when you are actually prestiging now. Your current {mode} run will be archived and its progression will reset for the next prestige level.'
            )
          }}
        </p>
      </div>
      <p v-if="archiveDisabledDescription" class="text-surface-500 text-xs">
        {{ archiveDisabledDescription }}
      </p>
      <UButton
        color="warning"
        variant="solid"
        icon="i-mdi-trophy-variant"
        class="min-w-56 justify-center"
        :disabled="!canArchive"
        @click="emit('archive')"
      >
        {{ archiveButtonLabel }}
      </UButton>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { useWikiLink } from '@/composables/useWikiLink';
  import {
    getRequirementIcon,
    getRequirementSourceTooltip,
    getRequirementStatusClasses,
    getRequirementSummaryClasses,
    getRequirementSummaryDescription,
    getRequirementSummaryLabel,
    getRequirementSummaryTone,
    getRequirementValueLabel,
  } from '@/features/settings/prestigeCardView';
  import type { PrestigeRequirementRow } from '@/stores/tarkov/prestige';
  const props = defineProps<{
    archiveButtonLabel: string;
    archiveDisabledDescription: string;
    canArchive: boolean;
    /** Unmet tracked and manual requirement counts for the next level. */
    counts: { manualCount: number; unmetTrackedCount: number };
    modeLabel: string;
    nextLevel: number | null;
    rows: PrestigeRequirementRow[];
  }>();
  const emit = defineEmits<{ archive: [] }>();
  const { t } = useI18n({ useScope: 'global' });
  const { toWikiUrl } = useWikiLink();
  const summaryTone = computed(() => getRequirementSummaryTone(props.nextLevel, props.counts));
  const summaryLabel = computed(() => getRequirementSummaryLabel(summaryTone.value, t));
  const summaryClasses = computed(() => getRequirementSummaryClasses(summaryTone.value));
  const summaryDescription = computed(() =>
    getRequirementSummaryDescription(summaryTone.value, props.counts, t)
  );
  const getValueLabel = (row: PrestigeRequirementRow) => getRequirementValueLabel(row, t);
  const getSourceTooltip = (source: PrestigeRequirementRow['source']) =>
    getRequirementSourceTooltip(source, t);
</script>
