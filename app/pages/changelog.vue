<template>
  <UContainer class="px-4 py-6">
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <slot name="header" />
      <div v-if="showInitialLoading" class="text-surface-400 py-12 text-center">
        <UIcon name="i-mdi-loading" class="mb-2 h-8 w-8 animate-spin" />
        <p>{{ t('page.changelog.loading') }}</p>
      </div>
      <div v-else-if="error && !groupedEntries.length" class="py-12 text-center">
        <UIcon name="i-mdi-alert-circle" class="text-error-400 mb-2 h-8 w-8" />
        <p class="text-surface-400 mb-4">{{ t('page.changelog.error') }}</p>
        <UButton color="primary" variant="soft" @click="retryLoadChangelog">
          {{ t('common.refresh_button') }}
        </UButton>
      </div>
      <div v-else-if="!groupedEntries.length" class="text-surface-400 py-12 text-center">
        <UIcon name="i-mdi-playlist-remove" class="mb-2 h-8 w-8" />
        <p>{{ t('page.changelog.empty') }}</p>
      </div>
      <div v-else class="space-y-8">
        <ChangelogMonthSection v-for="group in groupedEntries" :key="group.month" :group="group" />
        <div v-if="hasMore" class="space-y-2 pt-4">
          <div class="flex justify-center">
            <UButton
              color="neutral"
              variant="soft"
              :loading="loadingMore"
              :disabled="loadingMore"
              @click="loadMore"
            >
              <UIcon name="i-mdi-plus" class="mr-1 h-4 w-4" />
              {{ t('page.changelog.load_more') }}
            </UButton>
          </div>
          <p v-if="loadMoreError" class="text-error-400 text-center text-xs">
            {{ t('page.changelog.error') }}
          </p>
        </div>
      </div>
    </div>
  </UContainer>
</template>
<script setup lang="ts">
  import ChangelogMonthSection from '@/features/changelog/ChangelogMonthSection.vue';
  import { sortByDateDesc } from '@/utils/changelog';
  import { logger } from '@/utils/logger';
  import type { ChangelogItem, ChangelogResponse } from '@/types/changelog';
  const { locale, t } = useI18n({ useScope: 'global' });
  const entries = ref<ChangelogItem[]>([]);
  const error = ref(false);
  const loadMoreError = ref(false);
  const loadingMore = ref(false);
  const currentLimit = ref(20);
  const hasMore = ref(false);
  const {
    data: changelogData,
    pending,
    error: fetchError,
    refresh,
  } = useFetch<ChangelogResponse>(() => `/api/changelog?limit=${currentLimit.value}`, {
    immediate: true,
    key: 'changelog',
    watch: false,
  });
  // What to log for the latest request or response failure; null when its entries can be shown.
  const fetchFailure = (): unknown => {
    if (fetchError.value) return fetchError.value;
    const responseError = changelogData.value?.error;
    return responseError ? { error: responseError } : null;
  };
  // A load-more request in flight keeps the entries already on screen.
  const showFetchFailure = (failure: unknown): void => {
    logger.error('Failed to fetch changelog entries', failure);
    error.value = true;
    if (!entries.value.length || !loadingMore.value) {
      entries.value = [];
      hasMore.value = false;
    }
  };
  const showFetchedEntries = (): void => {
    error.value = false;
    const data: Partial<ChangelogResponse> = changelogData.value ?? {};
    entries.value = data.items ?? [];
    hasMore.value = data.hasMore ?? false;
  };
  watchEffect(() => {
    const failure = fetchFailure();
    if (failure) {
      showFetchFailure(failure);
      return;
    }
    showFetchedEntries();
  });
  const groupedEntries = computed(() => {
    const groups = new Map<string, ChangelogItem[]>();
    const dateFormatter = new Intl.DateTimeFormat(locale.value, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    for (const entry of sortByDateDesc(entries.value)) {
      const date = new Date(`${entry.date}T00:00:00Z`);
      const monthKey = dateFormatter.format(date);
      const existing = groups.get(monthKey) ?? [];
      existing.push(entry);
      groups.set(monthKey, existing);
    }
    return Array.from(groups.entries()).map(([month, items]) => ({
      month,
      entries: items,
    }));
  });
  const showInitialLoading = computed(() => pending.value && entries.value.length === 0);
  const loadChangelog = async (): Promise<boolean> => {
    error.value = false;
    try {
      await refresh();
      return !fetchFailure();
    } catch (err) {
      error.value = true;
      logger.error('Failed to load changelog', err);
      return false;
    }
  };
  const loadMore = async () => {
    loadingMore.value = true;
    loadMoreError.value = false;
    const previousLimit = currentLimit.value;
    const previousEntries = [...entries.value];
    currentLimit.value += 20;
    const loaded = await loadChangelog();
    if (!loaded) {
      currentLimit.value = previousLimit;
      entries.value = previousEntries;
      loadMoreError.value = true;
    }
    loadingMore.value = false;
  };
  const retryLoadChangelog = (): void => {
    void loadChangelog();
  };
</script>
