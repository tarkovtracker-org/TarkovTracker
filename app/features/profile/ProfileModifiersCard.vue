<template>
  <section class="bg-surface-900 border-line rounded-xl border p-4 sm:p-5">
    <header class="mb-3">
      <h2 class="font-ui light:text-surface-50 text-base font-semibold text-white">
        {{ t('page.seasonal_modifiers.title') }}
      </h2>
      <p class="font-ui text-surface-400 text-xs">
        {{ t('page.profile.modifiers_subtitle') }}
      </p>
    </header>
    <div v-if="seasons.length" class="space-y-4">
      <ProfileSeasonModifiers
        v-for="entry in seasons"
        :key="entry.season"
        v-bind="entry"
        :loading="loading"
      />
    </div>
    <div v-else class="flex flex-wrap items-center justify-between gap-3">
      <p class="font-ui text-surface-400 text-xs">{{ t('page.profile.modifiers_empty') }}</p>
      <UButton
        v-if="canImport"
        to="/settings#imports"
        color="neutral"
        variant="outline"
        size="xs"
        icon="i-mdi-account-arrow-up"
        :label="t('page.seasonal_modifiers.import_action')"
      />
    </div>
  </section>
</template>
<script setup lang="ts">
  import ProfileSeasonModifiers from '@/features/profile/ProfileSeasonModifiers.vue';
  import { archiveItems } from '@/features/seasonal-modifiers/seasonOne';
  import { useSeasonTwoCatalog } from '@/features/seasonal-modifiers/useSeasonTwoCatalog';
  import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
  import type { PicksBySeason } from '@/utils/seasonPicks';
  const props = defineProps<{ picks: PicksBySeason; canImport: boolean }>();
  const { t } = useI18n({ useScope: 'global' });
  const { modifiers: seasonTwo, status: seasonTwoStatus } = useSeasonTwoCatalog();
  const { data: archiveRows, status: archiveStatus } = useLazyFetch('/api/tarkov/kord-breach', {
    server: false,
  });
  const catalogs = computed<Record<number, ModifierDisplay[]>>(() => ({
    1: archiveItems(archiveRows.value ?? []),
    2: seasonTwo.value,
  }));
  const loading = computed(() =>
    [seasonTwoStatus.value, archiveStatus.value].some((state) =>
      ['idle', 'pending'].includes(state)
    )
  );
  /** Newest season first. */
  const seasons = computed(() =>
    Object.entries(props.picks)
      .map(([key, ids]) => ({
        season: Number(key),
        ids,
        catalog: catalogs.value[Number(key)] ?? [],
      }))
      .sort((left, right) => right.season - left.season)
  );
</script>
