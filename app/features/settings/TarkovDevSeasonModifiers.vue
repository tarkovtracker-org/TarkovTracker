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
      <TarkovDevModifiersResult
        v-if="outcome.status === 'saved'"
        v-bind="outcome.picks"
        :build="outcome.build"
        :replacing="replacing"
        @replace-build="emit('replaceBuild')"
      />
      <p v-else class="text-surface-200 text-sm">
        {{ $t(`settings.tarkov_dev_import.modifiers_${outcome.status}`) }}
      </p>
    </div>
  </section>
</template>
<script setup lang="ts">
  import TarkovDevModifiersResult from '@/features/settings/TarkovDevModifiersResult.vue';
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
  const offersImport = computed(
    () => props.otherSeason && (!props.outcome || props.outcome.status === 'failed')
  );
</script>
