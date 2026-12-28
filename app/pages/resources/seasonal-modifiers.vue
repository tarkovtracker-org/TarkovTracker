<template>
  <div class="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-5 sm:px-6">
    <nav
      class="text-surface-400 flex flex-wrap items-center gap-1.5 text-sm"
      :aria-label="t('page.resources.breadcrumb', 'Breadcrumb')"
    >
      <NuxtLink to="/resources" class="hover:text-primary-300 transition-colors">
        {{ t('page.resources.title', 'Resources & Guides') }}
      </NuxtLink>
      <UIcon name="i-mdi-chevron-right" class="h-4 w-4 shrink-0 opacity-60" />
      <NuxtLink
        :to="{ path: '/resources', query: { category: 'calculators_and_reference' } }"
        class="hover:text-primary-300 transition-colors"
      >
        {{
          t(
            'page.resources.categories.calculators_and_reference',
            CATEGORY_LABEL_FALLBACKS.calculators_and_reference
          )
        }}
      </NuxtLink>
      <UIcon name="i-mdi-chevron-right" class="h-4 w-4 shrink-0 opacity-60" />
      <span class="text-surface-200">{{ t('page.seasonal_modifiers.title') }}</span>
    </nav>
    <ModifierSeasonHeader v-model:archive="archive" :wide="wide" />
    <UAlert
      v-if="showsSharedBuild"
      color="info"
      variant="soft"
      :title="t('page.seasonal_modifiers.shared_note')"
    >
      <template #actions>
        <UButton
          :to="{ path: route.path, query: { ...route.query, untar: undefined } }"
          :label="t('page.seasonal_modifiers.my_build')"
        />
      </template>
    </UAlert>
    <UAlert
      v-if="emptyMessage"
      color="neutral"
      variant="soft"
      icon="i-mdi-information-outline"
      :title="t(emptyMessage)"
    />
    <ModifierPlanStatus
      v-else
      :status="archive ? 'ready' : planStatus"
      :saving="!archive && saving"
      :save-failed="!archive && saveFailed"
      @reload="reloadPlan"
      @retry="retrySave"
    >
      <ModifierArchivePicks v-if="archive" :ids="archiveIds" :shared="isSharedArchive" />
      <ModifierGlobalRules v-if="rules.length" :rules="rules" :open="wide" />
      <ModifierPickAlerts v-if="!archive" :conflicts="conflicts" :blocked="blocked" />
      <ModifierFilters
        v-model:query="query"
        v-model:category="category"
        v-model:order="order"
        v-model:only-selected="onlySelected"
        :selected-count="selectedCount"
      />
      <ModifierBudget
        v-if="!archive"
        :selected="selected"
        :spent="spent"
        :earned="earned"
        :net="net"
        :conflicted="conflicts.length > 0"
        :suggestion="suggestion"
        @clear="clear"
        @apply="applySuggestion"
      />
      <ModifierBoards
        :key="String(archive)"
        :visible="visible"
        :selected="shownPicks"
        :order="order"
        :blocked="blockedIds"
        :show-all="filtering"
        @toggle="toggle"
      />
    </ModifierPlanStatus>
    <p class="text-surface-400 text-xs">
      {{ t('page.seasonal_modifiers.balance_note') }}
      <ULink
        class="text-primary-300 underline"
        to="https://t.me/escapefromtarkovEN/6656"
        target="_blank"
        rel="noopener noreferrer"
      >
        {{ t('page.seasonal_modifiers.point_rules') }}
      </ULink>
    </p>
  </div>
</template>
<script setup lang="ts">
  import { useMediaQuery } from '@vueuse/core';
  import { useAccountModifierPlanStore } from '@/features/seasonal-modifiers/accountModifierPlan';
  import ModifierArchivePicks from '@/features/seasonal-modifiers/ModifierArchivePicks.vue';
  import ModifierBoards from '@/features/seasonal-modifiers/ModifierBoards.vue';
  import ModifierBudget from '@/features/seasonal-modifiers/ModifierBudget.vue';
  import ModifierFilters from '@/features/seasonal-modifiers/ModifierFilters.vue';
  import ModifierGlobalRules from '@/features/seasonal-modifiers/ModifierGlobalRules.vue';
  import { liveModifierId } from '@/features/seasonal-modifiers/modifierIds';
  import ModifierPickAlerts from '@/features/seasonal-modifiers/ModifierPickAlerts.vue';
  import ModifierPlanStatus from '@/features/seasonal-modifiers/ModifierPlanStatus.vue';
  import ModifierSeasonHeader from '@/features/seasonal-modifiers/ModifierSeasonHeader.vue';
  import { matchesSearch, type ModifierOrder } from '@/features/seasonal-modifiers/planner';
  import { archiveItems, withSeasonOne } from '@/features/seasonal-modifiers/seasonOne';
  import { useArchivePicks } from '@/features/seasonal-modifiers/useArchivePicks';
  import { useModifierPlanner } from '@/features/seasonal-modifiers/useModifierPlanner';
  import { useSeasonTwoCatalog } from '@/features/seasonal-modifiers/useSeasonTwoCatalog';
  import { CATEGORY_LABEL_FALLBACKS } from '@/utils/resources/resourceData';
  const { t, locale } = useI18n({ useScope: 'global' });
  const { $supabase } = useNuxtApp();
  const userId = computed(() => $supabase.user.id ?? null);
  const accountPlan = useAccountModifierPlanStore();
  definePageMeta({ layout: 'default', usesWindowScroll: true });
  const wide = useMediaQuery('(min-width: 768px)');
  const { ids: archiveIds, isShared: isSharedArchive } = useArchivePicks();
  // A shared Season 1 link opens the archive.
  const archive = ref(isSharedArchive.value);
  const {
    data: historyRows,
    status: historyStatus,
    execute: loadHistory,
  } = await useLazyFetch('/api/tarkov/kord-breach', { server: false });
  const historyItems = computed(() => archiveItems(historyRows.value ?? []));
  const query = ref('');
  const category = ref('all');
  const order = ref<ModifierOrder>('category');
  const onlySelected = ref(isSharedArchive.value);
  const { modifiers, rules: currentRules, status } = useSeasonTwoCatalog();
  const items = computed(() => withSeasonOne(modifiers.value, historyRows.value ?? []));
  watch(archive, (past) => {
    query.value = '';
    category.value = 'all';
    onlySelected.value = past && isSharedArchive.value;
    if (past && historyStatus.value === 'error') void loadHistory();
  });
  const rules = computed(() =>
    archive.value
      ? (historyRows.value?.filter((row) => row.points === null) ?? [])
      : currentRules.value
  );
  const archiveMessage = computed(() => {
    if (historyRows.value?.length) return null;
    return historyStatus.value === 'error'
      ? 'page.seasonal_modifiers.archive_error'
      : 'page.seasonal_modifiers.archive_loading';
  });
  const currentMessage = computed(() => {
    if (items.value.length) return null;
    return status.value === 'idle' || status.value === 'pending'
      ? 'page.seasonal_modifiers.season_loading'
      : 'page.seasonal_modifiers.catalog_pending';
  });
  const emptyMessage = computed(() =>
    archive.value ? archiveMessage.value : currentMessage.value
  );
  const {
    selected,
    sharedIds,
    spent,
    earned,
    net,
    conflicts,
    suggestion,
    blocked,
    blockedIds,
    status: planStatus,
    saving,
    saveFailed,
    reloadPlan,
    retrySave,
    toggle,
    clear,
    applySuggestion,
  } = useModifierPlanner(items, userId, accountPlan);
  const route = useRoute();
  watch(
    () => route.query.untar,
    (value) => {
      if (value === undefined) {
        sharedIds.value = null;
      } else {
        const slugs = typeof value === 'string' ? value.split(',', 100) : [];
        // Links shared before launch use preview slugs; newer links use live IDs.
        const valid = slugs.filter((slug) => /^[a-z0-9_]+$/.test(slug));
        sharedIds.value = [...new Set(valid.map(liveModifierId))];
      }
      onlySelected.value = archive.value ? isSharedArchive.value : !!sharedIds.value?.length;
      query.value = '';
      category.value = 'all';
    },
    { immediate: true }
  );
  watch(isSharedArchive, (shared) => {
    if (shared) archive.value = true;
    onlySelected.value = shared;
  });
  const showsSharedBuild = computed(() => !archive.value && sharedIds.value !== null);
  const archiveSelected = computed(
    () =>
      new Set(
        historyItems.value.map((item) => item.id).filter((id) => archiveIds.value.includes(id))
      )
  );
  const shownPicks = computed(() => (archive.value ? archiveSelected.value : selected.value));
  const selectedCount = computed(() =>
    archive.value ? archiveSelected.value.size || null : selected.value.size
  );
  // Without Season 1 picks the archive hides this filter, so a shared link must not empty it.
  const selectedOnly = computed(
    () => onlySelected.value && (!archive.value || archiveSelected.value.size > 0)
  );
  const filtering = computed(
    () => selectedOnly.value || category.value !== 'all' || !!query.value.trim()
  );
  const matches = computed(() =>
    (archive.value ? historyItems.value : items.value)
      .filter((item) => !selectedOnly.value || shownPicks.value.has(item.id))
      .filter((item) => category.value === 'all' || item.category === category.value)
      .filter((item) =>
        matchesSearch(
          item,
          query.value,
          t(`page.seasonal_modifiers.categories.${item.category}`),
          locale.value
        )
      )
  );
  const visible = computed(() => ({
    drawbacks: matches.value.filter((item) => item.netCost < 0),
    perks: matches.value.filter((item) => item.netCost > 0),
  }));
</script>
