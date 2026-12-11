<template>
  <div class="bg-surface-900/80 divide-surface-700 border-line divide-y rounded-md border">
    <div v-for="row in rows" :key="row.label" class="flex items-center justify-between px-3 py-2">
      <span class="text-surface-400 text-xs">{{ $t(row.label) }}</span>
      <span class="text-surface-100 text-sm font-semibold">{{ row.value }}</span>
    </div>
  </div>
  <fieldset class="min-w-0 space-y-1">
    <legend class="text-surface-200 text-sm font-semibold">
      {{ $t('settings.data_management.import_target_label') }}
    </legend>
    <div class="grid grid-cols-2 gap-2 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">
      <UButton
        v-for="mode in TRACKING_GAME_MODES"
        :key="mode"
        :aria-pressed="target === mode"
        :variant="target === mode ? 'solid' : 'soft'"
        color="primary"
        size="sm"
        block
        :disabled="!preview[mode]"
        @click="target = mode"
      >
        <GameModeBadge :mode="mode" class="-my-1" />
        <span class="min-w-0 wrap-anywhere">{{ $t(backupModeTargetLabels[mode]) }}</span>
      </UButton>
      <UButton
        :aria-pressed="target === 'all'"
        :variant="target === 'all' ? 'solid' : 'soft'"
        color="primary"
        size="sm"
        block
        @click="target = 'all'"
      >
        {{ $t('settings.data_management.import_target_all', 'All Available') }}
      </UButton>
    </div>
  </fieldset>
</template>
<script setup lang="ts">
  import GameModeBadge from '@/components/GameModeBadge.vue';
  import { GAME_MODE_VALUES, TRACKING_GAME_MODES, type GameMode } from '@/utils/constants';
  import type { BackupPreviewData } from '@/composables/useDataBackup';
  const props = defineProps<{
    preview: BackupPreviewData;
    exportedAt: string;
    editionLabel: string;
  }>();
  const target = defineModel<GameMode | 'all'>({ required: true });
  const backupModeTargetLabels = {
    pvp: 'settings.data_management.import_target_pvp',
    pve: 'settings.data_management.import_target_pve',
    seasonal: 'common.seasonal_pvp',
  } satisfies Record<GameMode, string>;
  const rows = computed(() => [
    { label: 'settings.data_management.import_preview_exported_at', value: props.exportedAt },
    { label: 'common.game_edition', value: props.editionLabel },
    ...GAME_MODE_VALUES.flatMap((mode) => {
      const data = props.preview[mode];
      return data
        ? [
            {
              label: `settings.data_management.import_preview_${mode}_level`,
              value: `${data.level} (${data.faction})`,
            },
            {
              label: `settings.data_management.import_preview_${mode}_tasks`,
              value: data.taskCount,
            },
          ]
        : [];
    }),
  ]);
</script>
