<template>
  <section
    v-if="isVisible"
    class="bg-surface-900 border-line rounded-lg border text-sm"
    :class="sectionSpacing"
    data-testid="recommended-maps-card"
    :data-mode="activeMode"
  >
    <header class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3 pb-2">
      <div class="flex min-w-0 items-center gap-2">
        <UIcon
          name="i-mdi-map-marker-path"
          class="text-primary-400 light:text-primary-700 h-5 w-5 shrink-0"
          aria-hidden="true"
        />
        <h2 class="text-surface-100 light:text-surface-50 text-base font-semibold">
          {{ heading }}
        </h2>
        <AppTooltip :text="rankingHint">
          <button
            type="button"
            class="text-surface-400 hover:text-surface-200 focus-visible:ring-primary-400 inline-flex shrink-0 items-center rounded-sm focus:outline-none focus-visible:ring-2"
            :aria-label="rankingHint"
            data-testid="recommended-maps-ranking-hint"
          >
            <UIcon name="i-mdi-information-outline" class="h-4 w-4" aria-hidden="true" />
          </button>
        </AppTooltip>
        <span
          v-if="showFilteredBadge"
          class="text-warning-300 light:text-warning-800 flex items-center gap-1 text-xs"
          data-testid="recommended-maps-filter-badge"
        >
          <UIcon name="i-mdi-filter-variant" class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {{
            t(
              'page.dashboard.up_next.filtered_badge',
              rt(english.page.dashboard.up_next.filtered_badge)
            )
          }}
        </span>
      </div>
      <div
        v-if="showModeSwitch"
        role="group"
        :aria-label="t('recommended_maps.mode_toggle_label', rt(defaults.mode_toggle_label))"
        class="border-line bg-surface-950/60 inline-flex items-center rounded-md border p-0.5 text-xs"
        data-testid="recommended-maps-mode-toggle"
      >
        <button
          v-for="option in modeOptions"
          :key="option.value"
          type="button"
          class="cursor-pointer rounded px-2 py-1 font-medium transition-colors"
          :class="option.buttonClass"
          :aria-pressed="option.active"
          :data-testid="`recommended-maps-mode-${option.value}`"
          @click="selectedMode = option.value"
        >
          {{ option.label }}
        </button>
      </div>
      <NuxtLink
        to="/tasks/maps"
        class="text-primary-400 hover:text-primary-300 light:text-primary-800 ml-auto flex items-center gap-1 font-medium transition-colors hover:underline"
        data-testid="recommended-maps-open-all"
      >
        {{ t('recommended_maps.open_maps', rt(defaults.open_maps)) }}
        <UIcon name="i-mdi-arrow-right" class="h-4 w-4" aria-hidden="true" />
      </NuxtLink>
    </header>
    <ol
      v-if="hasItems"
      class="border-line-subtle grid grid-cols-1 gap-3 border-t p-3 md:grid-cols-3"
    >
      <li v-for="(item, index) in items" :key="item.mapId" class="min-w-0">
        <RecommendedMapTile :item="item" :rank="index + 1" />
      </li>
    </ol>
    <p
      v-else
      class="text-surface-400 border-line-subtle border-t px-4 py-3 text-sm"
      data-testid="recommended-maps-empty"
    >
      {{ emptyMessage }}
    </p>
  </section>
</template>
<script setup lang="ts">
  import RecommendedMapTile from '@/components/maps/RecommendedMapTile.vue';
  import AppTooltip from '@/components/ui/AppTooltip.vue';
  import { useRecommendedMaps } from '@/composables/useRecommendedMaps';
  import english from '@/locales/en.json';
  import type { MapRecommendationMode } from '@/utils/mapRecommender';
  const props = withDefaults(
    defineProps<{
      mode?: MapRecommendationMode;
      variant?: 'dashboard' | 'team';
      limit?: number;
    }>(),
    {
      mode: 'solo',
      variant: 'dashboard',
      limit: 3,
    }
  );
  const { t, rt } = useI18n({ useScope: 'global' });
  const defaults = english.recommended_maps;
  const selectedMode = ref<MapRecommendationMode>(props.mode);
  const requestedMode = computed<MapRecommendationMode>(() =>
    props.variant === 'dashboard' ? selectedMode.value : props.mode
  );
  const { items, hasAnyItems, hasVisibleTeammates, filtersActive } = useRecommendedMaps(
    requestedMode,
    props.limit
  );
  watch(hasVisibleTeammates, (visible) => {
    if (props.variant === 'dashboard' && !visible) selectedMode.value = 'solo';
  });
  const showModeSwitch = computed(() => props.variant === 'dashboard' && hasVisibleTeammates.value);
  const showFilteredBadge = computed(() => props.variant === 'dashboard' && filtersActive.value);
  const activeMode = computed<MapRecommendationMode>(() =>
    showModeSwitch.value ? selectedMode.value : props.mode
  );
  const hasItems = computed(() => items.value.length > 0);
  const isVisible = computed(() =>
    props.variant === 'team' ? hasVisibleTeammates.value : hasAnyItems.value
  );
  const emptyMessage = computed(() =>
    activeMode.value === 'solo'
      ? t('recommended_maps.empty_solo', rt(defaults.empty_solo))
      : t('recommended_maps.empty_squad', rt(defaults.empty_squad))
  );
  const rankingHint = computed(() => t('recommended_maps.ranking_hint', rt(defaults.ranking_hint)));
  const sectionSpacing = computed(() => (props.variant === 'dashboard' ? 'mb-4' : ''));
  const heading = computed(() =>
    activeMode.value === 'squad'
      ? t('recommended_maps.squad_title', rt(defaults.squad_title))
      : t('recommended_maps.title', rt(defaults.title))
  );
  const modeButtonClass = (active: boolean) =>
    active
      ? 'bg-primary-500/20 text-primary-200 light:text-primary-800'
      : 'text-surface-400 hover:text-surface-200';
  const modeOptions = computed(() =>
    (['solo', 'squad'] as const).map((value) => {
      const active = activeMode.value === value;
      return {
        value,
        active,
        label: t(`recommended_maps.mode_${value}`, rt(defaults[`mode_${value}`])),
        buttonClass: modeButtonClass(active),
      };
    })
  );
</script>
