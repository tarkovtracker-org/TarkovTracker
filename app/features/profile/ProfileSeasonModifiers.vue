<template>
  <div>
    <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h3 class="font-ui text-surface-200 text-sm font-semibold">
        {{ t('page.seasonal_modifiers.season_number', { number: season }) }}
      </h3>
      <div class="flex flex-wrap items-center gap-1.5">
        <UButton
          :to="path"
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
          @click="share"
        />
      </div>
    </div>
    <ul class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <li
        v-for="modifier in rows"
        :key="modifier.id"
        class="flex items-center gap-2 rounded-lg border px-2.5 py-1.5"
        :class="modifier.card"
      >
        <span class="text-surface-50 min-w-0 flex-1 text-xs font-semibold wrap-anywhere">
          {{ modifier.name }}
        </span>
        <span class="text-xs font-bold tabular-nums" :class="modifier.text">
          {{ modifier.points }}
        </span>
      </li>
    </ul>
    <p v-if="unnamed" class="text-surface-400 mt-2 text-xs">
      {{ t('page.profile.modifiers_unnamed', { count: unnamed }, unnamed) }}
    </p>
  </div>
</template>
<script setup lang="ts">
  import { useCopyToClipboard } from '@/composables/useCopyToClipboard';
  import { seasonPicksPath } from '@/utils/seasonPicks';
  import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
  const props = defineProps<{
    season: number;
    ids: readonly string[];
    catalog: readonly ModifierDisplay[];
    loading: boolean;
  }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const { copyToClipboard } = useCopyToClipboard();
  const path = computed(() => seasonPicksPath(props.season, props.ids));
  const modifiers = computed(() => props.catalog.filter((item) => props.ids.includes(item.id)));
  /** Picks missing from a loaded catalog are counted instead of dropped. */
  const unnamed = computed(() => (props.loading ? 0 : props.ids.length - modifiers.value.length));
  const PERK = { card: 'border-perk-line bg-perk-card', text: 'text-perk-points' };
  const DRAWBACK = { card: 'border-drawback-line bg-drawback-card', text: 'text-drawback-points' };
  const rows = computed(() => {
    const points = new Intl.NumberFormat(locale.value, { signDisplay: 'exceptZero' });
    return modifiers.value.map(({ id, name, netCost }) => ({
      id,
      name,
      points: points.format(-netCost),
      ...(netCost > 0 ? PERK : DRAWBACK),
    }));
  });
  function share() {
    void copyToClipboard(new URL(path.value, window.location.origin).href, { revealValue: false });
  }
</script>
