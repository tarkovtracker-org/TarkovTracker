<template>
  <p class="text-surface-200 text-sm">
    {{
      $t('settings.tarkov_dev_import.modifiers_saved', { count: ids.length, season }, ids.length)
    }}
  </p>
  <p v-if="build" class="text-surface-300 text-sm">
    {{ $t(`settings.tarkov_dev_import.modifiers_build_${build}`) }}
  </p>
  <p class="text-surface-400 text-xs">
    {{ $t('settings.tarkov_dev_import.modifiers_visibility') }}
  </p>
  <div class="flex flex-wrap gap-2">
    <UButton
      :to="seasonPicksPath(season, ids)"
      color="neutral"
      variant="outline"
      size="sm"
      :label="$t('settings.tarkov_dev_import.modifiers_view')"
    />
    <UButton
      v-if="build === 'kept'"
      color="warning"
      variant="soft"
      size="sm"
      :loading="replacing"
      :label="$t('settings.tarkov_dev_import.modifiers_replace_build')"
      @click="emit('replaceBuild')"
    />
  </div>
</template>
<script setup lang="ts">
  import { seasonPicksPath } from '@/utils/seasonPicks';
  import type { PlannerBuildOutcome } from '@/features/seasonal-modifiers/useSeasonPicksImport';
  defineProps<{
    season: number;
    ids: readonly string[];
    build: PlannerBuildOutcome;
    replacing: boolean;
  }>();
  const emit = defineEmits<{ replaceBuild: [] }>();
</script>
