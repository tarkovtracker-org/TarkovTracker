<template>
  <section class="space-y-3">
    <div class="space-y-1">
      <p class="text-surface-100 text-sm font-semibold">
        {{ $t('settings.data_management.prestige_history_title') }}
      </p>
      <p class="text-surface-400 text-xs">
        {{
          $t('settings.prestige.archived_runs_description', {
            mode: modeLabel,
          })
        }}
      </p>
    </div>
    <div class="bg-surface-900/80 border-line-subtle space-y-3 rounded-xl border p-4">
      <UAlert v-if="error" icon="i-mdi-alert-circle" color="error" variant="soft" :title="error" />
      <UAlert
        v-else-if="loading"
        icon="i-mdi-loading"
        color="info"
        variant="soft"
        :title="$t('settings.data_management.prestige_history_loading')"
      />
      <p v-else-if="runOptions.length === 0" class="text-surface-500 text-sm">
        {{ emptyDescription }}
      </p>
      <template v-else>
        <div class="flex flex-col gap-3 md:flex-row md:items-end">
          <div class="flex-1 space-y-1">
            <p class="text-surface-300 text-xs font-semibold uppercase">
              {{ $t('settings.data_management.prestige_history_select') }}
            </p>
            <SelectMenuFixed v-model="selectedRunId" :items="runOptions" value-key="value">
              <template #leading>
                <UIcon name="i-mdi-history" class="text-surface-300 h-4 w-4" />
              </template>
            </SelectMenuFixed>
          </div>
          <UButton
            color="error"
            variant="soft"
            icon="i-mdi-delete-outline"
            class="min-w-44 justify-center"
            :disabled="!canDelete"
            :loading="deleting"
            @click="emit('delete')"
          >
            {{ $t('settings.prestige.delete_history_cta') }}
          </UButton>
        </div>
        <div class="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          <div
            v-for="row in summaryRows"
            :key="row.id"
            class="bg-surface-900 border-line rounded-md border p-2.5"
          >
            <p class="text-surface-400 text-[11px] font-semibold uppercase">
              {{ row.label }}
            </p>
            <p class="text-surface-100 mt-0.5 text-sm font-semibold">
              {{ row.value }}
            </p>
          </div>
        </div>
        <div
          v-if="comparisonRows.length > 0"
          class="bg-surface-900 border-line space-y-2 rounded-md border p-3"
        >
          <p class="text-surface-300 text-xs font-semibold uppercase">
            {{ $t('settings.data_management.prestige_history_compare_title') }}
          </p>
          <p class="text-surface-400 text-xs">
            {{ $t('settings.data_management.prestige_history_compare_subtitle', comparisonParams) }}
          </p>
          <div class="grid gap-2 sm:grid-cols-2">
            <div
              v-for="row in comparisonRows"
              :key="row.id"
              class="bg-surface-900 border-line flex items-center justify-between rounded-md border px-2.5 py-2"
            >
              <span class="text-surface-300 text-xs">{{ row.label }}</span>
              <span class="text-xs font-semibold" :class="row.toneClass">
                {{ row.value }}
              </span>
            </div>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>
<script setup lang="ts">
  import type {
    PrestigeHistoryComparisonRow,
    PrestigeHistoryOption,
    PrestigeHistorySummaryRow,
  } from '@/features/settings/prestigeCardView';
  defineProps<{
    canDelete: boolean;
    /** Prestige levels the comparison subtitle names. */
    comparisonParams: { from: number; to: number };
    comparisonRows: PrestigeHistoryComparisonRow[];
    deleting: boolean;
    emptyDescription: string;
    error: string;
    loading: boolean;
    modeLabel: string;
    runOptions: PrestigeHistoryOption[];
    summaryRows: PrestigeHistorySummaryRow[];
  }>();
  const selectedRunId = defineModel<string | null>('selectedRunId', { required: true });
  const emit = defineEmits<{ delete: [] }>();
</script>
