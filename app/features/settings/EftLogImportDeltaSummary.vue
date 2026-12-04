<template>
  <div
    class="bg-surface-900/80 border-line space-y-2.5 rounded-md border p-3"
    data-testid="eft-logs-delta-summary"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <span class="text-surface-200 text-sm font-semibold">
        {{ $t('settings.log_import.changes_summary_title') }}
      </span>
      <span class="text-surface-400 text-xs tabular-nums">
        {{ $t('settings.log_import.already_up_to_date', { count: delta.alreadySyncedCount }) }}
      </span>
    </div>
    <div class="grid grid-cols-3 gap-2 text-center">
      <div
        v-for="group in groups"
        :key="group.heading"
        class="bg-surface-950/60 border-line rounded border px-2 py-1.5"
      >
        <div class="text-base font-semibold tabular-nums" :class="group.color">
          {{ group.tasks.length }}
        </div>
        <div class="text-surface-400 text-[11px]">{{ $t(group.heading) }}</div>
      </div>
    </div>
    <template v-if="delta.totalNewChanges === 0">
      <UAlert
        icon="i-mdi-check-circle-outline"
        color="info"
        variant="soft"
        :title="$t('settings.log_import.all_caught_up_title')"
        :description="$t('settings.log_import.all_caught_up_description')"
      />
      <div v-if="offerFullRescan" class="flex justify-end">
        <UButton
          size="xs"
          color="neutral"
          variant="soft"
          :disabled="disabled"
          @click="emit('fullRescan')"
        >
          {{ $t('settings.log_import.full_rescan_button') }}
        </UButton>
      </div>
    </template>
    <details v-else class="text-xs">
      <summary class="text-info-300 cursor-pointer font-medium">
        {{ $t('settings.log_import.view_changing_quests', { count: delta.totalNewChanges }) }}
      </summary>
      <div class="mt-2 max-h-48 space-y-2 overflow-y-auto pr-1">
        <div v-for="group in populatedGroups" :key="group.heading">
          <p class="mb-1 font-semibold" :class="group.color">{{ $t(group.status) }}</p>
          <ul class="text-surface-200 list-disc space-y-0.5 pl-4">
            <li v-for="task in group.tasks.slice(0, 50)" :key="`${task.mode}-${task.id}`">
              {{ task.name }}
            </li>
          </ul>
        </div>
      </div>
    </details>
  </div>
</template>
<script setup lang="ts">
  import type { EftLogImportDelta } from '@/utils/eftLogImportDelta';
  const props = defineProps<{
    delta: EftLogImportDelta;
    offerFullRescan: boolean;
    disabled: boolean;
  }>();
  const emit = defineEmits<{ fullRescan: [] }>();
  const groups = computed(() => [
    {
      heading: 'settings.log_import.new_completed',
      status: 'settings.log_import.states.completed',
      color: 'text-success-400',
      tasks: props.delta.newCompleted,
    },
    {
      heading: 'settings.log_import.new_started',
      status: 'settings.log_import.states.started',
      color: 'text-info-400',
      tasks: props.delta.newStarted,
    },
    {
      heading: 'settings.log_import.new_failed',
      status: 'settings.log_import.states.failed',
      color: 'text-warning-400',
      tasks: props.delta.newFailed,
    },
  ]);
  const populatedGroups = computed(() => groups.value.filter(({ tasks }) => tasks.length > 0));
</script>
