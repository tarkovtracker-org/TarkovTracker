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
      <div v-for="entry in seasons" :key="entry.season">
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 class="font-ui text-surface-200 text-sm font-semibold">
            {{ t('page.seasonal_modifiers.season_number', { number: entry.season }) }}
          </h3>
          <div class="flex flex-wrap items-center gap-1.5">
            <UButton
              :to="entry.path"
              color="neutral"
              variant="ghost"
              size="xs"
              icon="i-mdi-open-in-app"
              :label="t('page.profile.modifiers_open')"
            />
            <UButton
              color="neutral"
              variant="outline"
              size="xs"
              icon="i-mdi-share-variant"
              :label="t('page.seasonal_modifiers.share')"
              @click="share(entry.path)"
            />
          </div>
        </div>
        <ul class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <li
            v-for="modifier in entry.modifiers"
            :key="modifier.id"
            class="flex items-center gap-2 rounded-lg border px-2.5 py-1.5"
            :class="
              modifier.netCost > 0
                ? 'border-perk-line bg-perk-card'
                : 'border-drawback-line bg-drawback-card'
            "
          >
            <span class="text-surface-50 min-w-0 flex-1 text-xs font-semibold wrap-anywhere">
              {{ modifier.name }}
            </span>
            <span
              class="text-xs font-bold tabular-nums"
              :class="modifier.netCost > 0 ? 'text-perk-points' : 'text-drawback-points'"
            >
              {{ signedPoints(-modifier.netCost) }}
            </span>
          </li>
        </ul>
        <p v-if="entry.unnamed && !loading" class="text-surface-400 mt-2 text-xs">
          {{ t('page.profile.modifiers_unnamed', { count: entry.unnamed }, entry.unnamed) }}
        </p>
      </div>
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
  import { useCopyToClipboard } from '@/composables/useCopyToClipboard';
  import { archiveItems } from '@/features/seasonal-modifiers/seasonOne';
  import { useSeasonTwoCatalog } from '@/features/seasonal-modifiers/useSeasonTwoCatalog';
  import { seasonPicksPath, type PicksBySeason } from '@/utils/seasonPicks';
  import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
  const props = defineProps<{ picks: PicksBySeason; canImport: boolean }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const { copyToClipboard } = useCopyToClipboard();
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
  /** Newest season first. Picks missing from a loaded catalog are counted instead of dropped. */
  const seasons = computed(() =>
    Object.entries(props.picks)
      .map(([key, ids]) => {
        const season = Number(key);
        const catalog = catalogs.value[season] ?? [];
        const modifiers = catalog.filter((item) => ids.includes(item.id));
        const path = seasonPicksPath(season, ids);
        return { season, path, modifiers, unnamed: ids.length - modifiers.length };
      })
      .sort((left, right) => right.season - left.season)
  );
  const signedPoints = (value: number) =>
    new Intl.NumberFormat(locale.value, { signDisplay: 'exceptZero' }).format(value);
  function share(path: string) {
    void copyToClipboard(new URL(path, window.location.origin).href, { revealValue: false });
  }
</script>
