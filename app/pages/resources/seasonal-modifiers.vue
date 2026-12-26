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
      <ModifierGlobalRules v-if="rules.length" :rules="rules" :open="wide" />
      <p
        v-if="blockedMessage"
        role="alert"
        class="border-error-500/40 bg-error-500/10 text-error-200 rounded-lg border p-2.5 text-sm"
      >
        {{ blockedMessage }}
      </p>
      <ModifierFilters
        v-model:query="query"
        v-model:category="category"
        v-model:order="order"
        v-model:only-selected="onlySelected"
        :selected-count="archive ? null : selected.size"
      />
      <ModifierBudget
        v-if="!archive"
        :selected="selected"
        :spent="spent"
        :earned="earned"
        :net="net"
        :suggestion="suggestion"
        @clear="clear"
        @apply="applySuggestion"
      />
      <ModifierBoards
        :key="String(archive)"
        :visible="visible"
        :selected="selected"
        :order="order"
        :floor="floor"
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
  import ModifierBoards from '@/features/seasonal-modifiers/ModifierBoards.vue';
  import ModifierBudget from '@/features/seasonal-modifiers/ModifierBudget.vue';
  import ModifierFilters from '@/features/seasonal-modifiers/ModifierFilters.vue';
  import ModifierGlobalRules from '@/features/seasonal-modifiers/ModifierGlobalRules.vue';
  import ModifierPlanStatus from '@/features/seasonal-modifiers/ModifierPlanStatus.vue';
  import ModifierSeasonHeader from '@/features/seasonal-modifiers/ModifierSeasonHeader.vue';
  import { matchesSearch, type ModifierOrder } from '@/features/seasonal-modifiers/planner';
  import { archiveItems, withSeasonOne } from '@/features/seasonal-modifiers/seasonOne';
  import { previewModifiers, previewRules } from '@/features/seasonal-modifiers/seasonTwo';
  import { useModifierPlanner } from '@/features/seasonal-modifiers/useModifierPlanner';
  import { UNTAR_CONTROL_PREVIEW_ID } from '@/types/seasonPreview';
  import { CATEGORY_LABEL_FALLBACKS } from '@/utils/resources/resourceData';
  import type { SeasonPreview } from '@/types/seasonPreview';
  const { t, locale } = useI18n({ useScope: 'global' });
  const { $supabase } = useNuxtApp();
  const userId = computed(() => $supabase.user.id ?? null);
  const accountPlan = useAccountModifierPlanStore();
  definePageMeta({ layout: 'default', usesWindowScroll: true });
  const wide = useMediaQuery('(min-width: 768px)');
  const archive = ref(false);
  const {
    data: historyRows,
    status: historyStatus,
    execute: loadHistory,
  } = await useLazyFetch('/api/tarkov/kord-breach', { server: false });
  const historyItems = computed(() => archiveItems(historyRows.value ?? []));
  const query = ref('');
  const category = ref('all');
  const order = ref<ModifierOrder>('category');
  const onlySelected = ref(false);
  const { data: preview, status } = await useLazyFetch<SeasonPreview>(
    '/api/tarkov/season-preview',
    { server: false }
  );
  const items = computed(() =>
    preview.value
      ? withSeasonOne(previewModifiers(preview.value, locale.value), historyRows.value ?? [])
      : []
  );
  watch(archive, (past) => {
    query.value = '';
    category.value = 'all';
    onlySelected.value = false;
    if (past && historyStatus.value === 'error') void loadHistory();
  });
  const rules = computed(() =>
    archive.value
      ? (historyRows.value?.filter((row) => row.points === null) ?? [])
      : currentRules.value
  );
  const currentRules = computed(() =>
    preview.value ? previewRules(preview.value, locale.value) : []
  );
  const archiveMessage = computed(() => {
    if (historyRows.value?.length) return null;
    return historyStatus.value === 'error'
      ? 'page.seasonal_modifiers.archive_error'
      : 'page.seasonal_modifiers.archive_loading';
  });
  const previewMessage = computed(() => {
    if (items.value.length) return null;
    return status.value === 'idle' || status.value === 'pending'
      ? 'page.seasonal_modifiers.catalog_loading'
      : 'page.seasonal_modifiers.catalog_pending';
  });
  const emptyMessage = computed(() =>
    archive.value ? archiveMessage.value : previewMessage.value
  );
  const {
    selected,
    sharedIds,
    spent,
    earned,
    net,
    floor,
    suggestion,
    blocked,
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
        sharedIds.value = slugs
          .filter((slug) => /^[a-z0-9_]+$/.test(slug))
          .map((slug) => UNTAR_CONTROL_PREVIEW_ID + ':' + slug);
      }
      onlySelected.value = !!sharedIds.value?.length;
      query.value = '';
      category.value = 'all';
    },
    { immediate: true }
  );
  const signed = (value: number) =>
    new Intl.NumberFormat(locale.value, { signDisplay: 'exceptZero' }).format(value);
  const showsSharedBuild = computed(() => !archive.value && sharedIds.value !== null);
  const blockedMessage = computed(() =>
    !archive.value && blocked.value
      ? t('page.seasonal_modifiers.impossible_balance', {
          name: blocked.value.name,
          attempted: signed(-blocked.value.attempted),
          minimum: signed(-blocked.value.minimum),
        })
      : null
  );
  // The archive has no picks and hides this filter, so a shared link must not empty it.
  const selectedOnly = computed(() => !archive.value && onlySelected.value);
  const filtering = computed(
    () => selectedOnly.value || category.value !== 'all' || !!query.value.trim()
  );
  const matches = computed(() =>
    (archive.value ? historyItems.value : items.value)
      .filter((item) => !selectedOnly.value || selected.value.has(item.id))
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
