<template>
  <div class="w-full">
    <DashboardUpNext v-if="showGuidance" in-task-list />
    <TraderNextStep v-else-if="showTrader" :trader-id="preferences.getTaskTraderView">
      <UAlert v-bind="alertProps" />
    </TraderNextStep>
    <UAlert v-else v-bind="alertProps" />
  </div>
</template>
<script setup lang="ts">
  import DashboardUpNext from '@/features/dashboard/DashboardUpNext.vue';
  import { useTaskContentFilters } from '@/features/tasks/composables/useTaskContentFilters';
  import TraderNextStep from '@/features/traders/TraderNextStep.vue';
  import { usePreferencesStore } from '@/stores/usePreferences';
  const props = defineProps<{
    isSearching?: boolean;
    reputationFiltered?: boolean;
  }>();
  const emit = defineEmits<{ 'clear-reputation': [] }>();
  const { t } = useI18n({ useScope: 'global' });
  const traderIds = defineModel<string[]>('traderIds', { default: () => [] });
  const { activeCount: contentCount, clearAll } = useTaskContentFilters();
  const preferences = usePreferencesStore();
  const traderFiltered = computed(
    () => preferences.getTaskPrimaryView === 'all' && traderIds.value.length > 0
  );
  const activeCount = computed(() => contentCount.value + Number(traderFiltered.value));
  const clearFilters = () => {
    if (traderFiltered.value) traderIds.value = [];
    if (contentCount.value) clearAll();
  };
  const isPersonalAvailableList = computed(
    () => preferences.getTaskSecondaryView === 'available' && preferences.getTaskUserView === 'self'
  );
  const canGuide = computed(
    () =>
      isPersonalAvailableList.value &&
      !props.isSearching &&
      !props.reputationFiltered &&
      activeCount.value === 0
  );
  const showGuidance = computed(() => canGuide.value && preferences.getTaskPrimaryView === 'all');
  const showTraderList = computed(
    () => isPersonalAvailableList.value && preferences.getTaskPrimaryView === 'traders'
  );
  const showTrader = computed(() => canGuide.value && showTraderList.value);
  const filtered = computed(() => !props.isSearching && activeCount.value > 0);
  const title = computed(() => {
    if (props.reputationFiltered) {
      return t(
        'page.tasks.map.raid_plan.no_reputation_matches',
        'No mapped quests match this filter.'
      );
    }
    if (filtered.value) return t('page.tasks.no_filter_matches');
    return t(props.isSearching ? 'page.tasks.no_search_matches' : 'page.tasks.no_tasks_found');
  });
  const description = computed(() => {
    if (props.reputationFiltered || filtered.value) return undefined;
    return t(
      props.isSearching
        ? 'page.tasks.no_search_matches_description'
        : 'page.tasks.no_tasks_found_description'
    );
  });
  // Offer the way out right where the list came up empty, instead of sending people hunting for it.
  // Filters still apply while searching, so they can be what empties a search too.
  const actions = computed(() => {
    const resets = [];
    if (props.reputationFiltered) {
      resets.push({
        label: t('page.tasks.map.raid_plan.clear_reputation_filter', 'Clear reputation filter'),
        color: 'primary' as const,
        variant: 'soft' as const,
        onClick: () => emit('clear-reputation'),
      });
    }
    if (activeCount.value > 0) {
      resets.push({
        label: t('filter_menu.clear_filters', { count: activeCount.value }),
        icon: 'i-mdi-filter-remove-outline',
        color: 'primary' as const,
        variant: 'soft' as const,
        onClick: clearFilters,
      });
    }
    return resets;
  });
  const alertProps = computed(() => ({
    icon: 'i-mdi-clipboard-search',
    color: 'primary' as const,
    variant: 'soft' as const,
    title: title.value,
    description: description.value,
    actions: actions.value,
  }));
</script>
