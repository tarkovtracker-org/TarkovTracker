<template>
  <section
    v-if="otherSeason || outcome"
    class="bg-surface-950/60 border-line-subtle space-y-2.5 rounded-md border p-3"
  >
    <h3 class="text-surface-100 text-sm font-semibold">
      {{ $t('page.seasonal_modifiers.title') }}
    </h3>
    <template v-if="offersImport">
      <p class="text-surface-300 text-sm">
        {{ $t('settings.tarkov_dev_import.modifiers_other_season') }}
      </p>
      <UButton
        icon="i-mdi-account-arrow-up"
        color="info"
        variant="subtle"
        size="sm"
        :loading="importing"
        :disabled="disabled"
        :label="$t('settings.tarkov_dev_import.modifiers_import')"
        @click="emit('importOtherSeason')"
      />
    </template>
    <div v-if="outcome" role="status" aria-live="polite" class="space-y-2.5">
      <p class="text-surface-200 text-sm">{{ resultText }}</p>
      <template v-if="saved">
        <p v-if="buildText" class="text-surface-300 text-sm">{{ buildText }}</p>
        <p class="text-surface-400 text-xs">
          {{ $t('settings.tarkov_dev_import.modifiers_visibility') }}
        </p>
        <div class="flex flex-wrap gap-2">
          <UButton
            :to="picksPath"
            color="neutral"
            variant="outline"
            size="sm"
            :label="$t('settings.tarkov_dev_import.modifiers_view')"
          />
          <UButton
            v-if="saved.build === 'kept'"
            color="warning"
            variant="soft"
            size="sm"
            :loading="replacing"
            :label="$t('settings.tarkov_dev_import.modifiers_replace_build')"
            @click="emit('replaceBuild')"
          />
        </div>
      </template>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { seasonPicksPath } from '@/utils/seasonPicks';
  import type { SeasonPicksOutcome } from '@/features/seasonal-modifiers/useSeasonPicksImport';
  const props = defineProps<{
    outcome: SeasonPicksOutcome | null;
    /** The fetched Seasonal profile is from another season, so only its modifiers can be used. */
    otherSeason: boolean;
    importing: boolean;
    replacing: boolean;
    disabled: boolean;
  }>();
  const emit = defineEmits<{ importOtherSeason: []; replaceBuild: [] }>();
  const { t } = useI18n({ useScope: 'global' });
  const saved = computed(() => (props.outcome?.status === 'saved' ? props.outcome : null));
  const offersImport = computed(
    () => props.otherSeason && (!props.outcome || props.outcome.status === 'failed')
  );
  const resultText = computed(() => {
    if (!saved.value) return t(`settings.tarkov_dev_import.modifiers_${props.outcome?.status}`);
    const { season, ids } = saved.value.picks;
    return t(
      'settings.tarkov_dev_import.modifiers_saved',
      { count: ids.length, season },
      ids.length
    );
  });
  const buildText = computed(() =>
    saved.value?.build ? t(`settings.tarkov_dev_import.modifiers_build_${saved.value.build}`) : null
  );
  const picksPath = computed(() =>
    saved.value ? seasonPicksPath(saved.value.picks.season, saved.value.picks.ids) : undefined
  );
</script>
