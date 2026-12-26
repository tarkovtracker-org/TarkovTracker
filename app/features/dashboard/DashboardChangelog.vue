<template>
  <UPopover v-model:open="isOpen" :content="{ align: 'end', sideOffset: 6 }">
    <UButton
      size="xs"
      color="neutral"
      variant="outline"
      icon="i-mdi-creation"
      class="bg-surface-850 hover:bg-surface-800 text-surface-100 light:text-surface-50 relative"
      :aria-controls="PANEL_ID"
      :aria-expanded="isOpen"
      data-testid="dashboard-changelog"
    >
      {{ t('page.dashboard.changelog.title') }}
      <span
        v-if="hasUnread"
        class="bg-primary-400 absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full"
        data-testid="dashboard-changelog-unread"
      >
        <span class="sr-only">{{ t('page.dashboard.changelog.unread') }}</span>
      </span>
    </UButton>
    <template #content>
      <div
        :id="PANEL_ID"
        class="max-h-[min(32rem,calc(100vh-8rem))] w-96 max-w-[calc(100vw-2rem)] space-y-3 overflow-y-auto p-3 text-xs sm:text-sm"
        data-testid="dashboard-changelog-panel"
      >
        <div class="border-line flex items-center justify-between gap-2 border-b pb-2">
          <h2 class="light:text-surface-50 text-sm font-semibold text-white">
            {{ t('page.dashboard.changelog.title') }}
          </h2>
          <NuxtLink
            to="/changelog"
            class="text-primary-400 hover:text-primary-300 light:text-primary-800 flex items-center gap-1 text-xs font-medium transition-colors"
            @click="isOpen = false"
          >
            {{ t('page.dashboard.changelog.view_all') }}
            <UIcon name="i-mdi-arrow-right" class="h-3.5 w-3.5" aria-hidden="true" />
          </NuxtLink>
        </div>
        <div v-if="pending" class="text-surface-300 text-xs">
          {{ t('page.dashboard.changelog.loading') }}
        </div>
        <div v-else-if="error" class="text-surface-300 flex items-center gap-2 text-xs">
          <span>{{ t('page.dashboard.changelog.error') }}</span>
          <UButton size="xs" color="neutral" variant="link" @click="retry">
            {{ t('common.retry', 'Retry') }}
          </UButton>
        </div>
        <div v-else-if="showEmpty" class="text-surface-300 text-xs">
          {{ t('page.dashboard.changelog.empty') }}
        </div>
        <div v-else class="space-y-3">
          <div
            v-for="(entry, entryIndex) in previewEntries"
            :key="`${entry.date}-${entryIndex}`"
            class="space-y-1"
          >
            <div class="text-surface-300 text-[11px] font-semibold tracking-wide uppercase">
              <span>{{ formatDate(entry.date) }}</span>
              <span v-if="entry.label" class="text-surface-400">· {{ entry.label }}</span>
            </div>
            <ul class="text-surface-200 list-disc space-y-1 pl-4">
              <li v-for="(bullet, index) in entry.bullets" :key="index">
                {{ changelogBulletText(bullet) }}
              </li>
            </ul>
          </div>
        </div>
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import { useStorage } from '@vueuse/core';
  import { useDashboardChangelogSources } from '@/features/dashboard/changelogSources';
  import { changelogBulletText, sortByDateDesc } from '@/utils/changelog';
  import { STORAGE_KEYS } from '@/utils/storageKeys';
  import type { ChangelogItem } from '@/types/changelog';
  const PANEL_ID = 'dashboard-changelog-panel';
  const PREVIEW_ENTRY_LIMIT = 3;
  const ENABLE_CLIENT_GITHUB_FALLBACK = false;
  const { locale, t } = useI18n({ useScope: 'global' });
  const isOpen = ref(false);
  const hasRequested = ref(false);
  const entries = ref<ChangelogItem[]>([]);
  const pending = ref(false);
  const error = ref(false);
  const showEmpty = computed(() => !pending.value && !error.value && entries.value.length === 0);
  const previewEntries = computed(() => entries.value.slice(0, PREVIEW_ENTRY_LIMIT));
  const lastSeen = useStorage<string>(STORAGE_KEYS.changelogLastSeen, '');
  const hashText = (text: string): string => {
    let hash = 5381;
    for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
    return (hash >>> 0).toString(36);
  };
  const latestEntryKey = computed(() => {
    const latestDate = entries.value[0]?.date;
    if (!latestDate) return '';
    // Hash every entry on the newest date: the feed can return a release and a commit group
    // for the same day, and additions to either must re-light the dot.
    const content = entries.value
      .filter((entry) => entry.date === latestDate)
      .flatMap((entry) => [entry.label ?? '', ...entry.bullets.map(changelogBulletText)])
      .join('\n');
    return `${latestDate}|${hashText(content)}`;
  });
  const hasUnread = computed(() => {
    if (!latestEntryKey.value || latestEntryKey.value === lastSeen.value) return false;
    const [latestDate = ''] = latestEntryKey.value.split('|');
    const [seenDate = ''] = lastSeen.value.split('|');
    return latestDate >= seenDate;
  });
  const { fetchServerItems, fetchGithubItems } = useDashboardChangelogSources();
  const loadChangelog = async (force = false) => {
    if (pending.value) return;
    if (hasRequested.value && !force) return;
    pending.value = true;
    error.value = false;
    hasRequested.value = true;
    let newEntries = await fetchServerItems();
    if (newEntries?.length) {
      entries.value = sortByDateDesc(newEntries);
      pending.value = false;
      return;
    }
    if (ENABLE_CLIENT_GITHUB_FALLBACK) {
      newEntries = await fetchGithubItems();
      if (newEntries?.length) {
        entries.value = sortByDateDesc(newEntries);
        pending.value = false;
        return;
      }
    }
    entries.value = [];
    error.value = true;
    pending.value = false;
  };
  const retry = async () => {
    hasRequested.value = false;
    await loadChangelog(true);
  };
  const markSeen = () => {
    if (isOpen.value && hasUnread.value) lastSeen.value = latestEntryKey.value;
  };
  watch(isOpen, async (open) => {
    if (open) {
      await loadChangelog();
      markSeen();
    }
  });
  watch(latestEntryKey, markSeen);
  onMounted(() => {
    void loadChangelog();
  });
  const formatDate = (date: string): string => {
    if (!date) return '';
    const parsed = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toLocaleDateString(locale.value, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  };
</script>
