<template>
  <UContainer class="px-4 py-6 sm:px-6">
    <div class="mx-auto flex max-w-5xl flex-col gap-6">
      <PageHeader
        :title="t('page.leaderboards.title')"
        :description="t('page.leaderboards.description')"
      />
      <p v-if="manifestMessage" role="status" class="text-muted">
        {{ t(`page.leaderboards.${manifestMessage}`) }}
      </p>
      <template v-else>
        <LeaderboardFilters
          v-model:mode="mode"
          v-model:side="side"
          v-model:metric="metric"
          v-model:order="order"
          :metrics="metrics"
          :has-total-scope="hasTotalScope"
          :can-sort-ascending="canSortAscending"
          @reset-page="page = 1"
          @change-scope="changeScope"
        />
        <div class="flex min-w-0 flex-col gap-1.5 text-sm sm:max-w-xs">
          <label for="leaderboard-player-search">{{ t('page.leaderboards.search') }}</label>
          <input
            id="leaderboard-player-search"
            v-model="query"
            type="search"
            autocomplete="off"
            :placeholder="t('page.leaderboards.search_placeholder')"
            class="bg-default border-default w-full min-w-0 rounded-md border px-3 py-2 text-base"
          />
        </div>
        <div class="text-muted flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <p>{{ t('page.leaderboards.coverage', coverage) }}</p>
          <p>
            {{ t('page.leaderboards.published', { date: publishedDate }) }}
          </p>
        </div>
        <p v-if="ratioNote" class="text-muted text-sm">
          {{ t(ratioNote) }}
        </p>
        <div v-if="pageCount > 1" class="flex flex-wrap items-center justify-between gap-3">
          <UButton variant="outline" :disabled="page <= 1" @click="page--">
            {{ t('page.leaderboards.previous') }}
          </UButton>
          <span class="text-muted text-sm">
            {{ t('page.leaderboards.page', { page, pageCount }) }}
          </span>
          <UButton variant="outline" :disabled="page >= pageCount" @click="page++">
            {{ t('page.leaderboards.next') }}
          </UButton>
        </div>
        <p v-if="pageMessage" role="status" class="text-muted">
          {{ t(`page.leaderboards.${pageMessage}`) }}
        </p>
        <LeaderboardTable
          v-else
          :rows="displayRows"
          :social-links="socialLinks"
          :mode="mode"
          :metric="metric"
          :sort-order="ascending ? 'asc' : 'desc'"
          :date-format="dateFormat"
          :format-value="formatValue"
        />
      </template>
    </div>
  </UContainer>
</template>
<script setup lang="ts">
  import PageHeader from '@/components/ui/PageHeader.vue';
  import LeaderboardFilters from '@/features/leaderboards/LeaderboardFilters.vue';
  import LeaderboardTable from '@/features/leaderboards/LeaderboardTable.vue';
  import {
    defaultPlayerSocialLinks,
    readPlayerSocialLinks,
  } from '@/features/leaderboards/socialLinks';
  import {
    readLeaderboardManifest,
    type LeaderboardManifest,
    type LeaderboardRanking,
    type LeaderboardSortOrder,
  } from '@/features/leaderboards/types';
  import { GAME_MODES, type GameMode } from '@/utils/constants';
  const { locale, t } = useI18n({ useScope: 'global' });
  const baseUrl = useRuntimeConfig().public.leaderboardBaseUrl.trim().replace(/\/$/, '');
  const sharedMetrics = ['raids', 'kills', 'pmc_kills', 'deaths', 'extracts', 'survival', 'streak'];
  const mode = ref<GameMode>(GAME_MODES.PVP);
  const side = ref('pmc');
  const metric = ref('kd');
  const order = ref<LeaderboardSortOrder>('desc');
  const query = ref('');
  const page = ref(1);
  const manifest = shallowRef<LeaderboardManifest>();
  const rows = shallowRef<LeaderboardRanking[]>();
  const socialLinks = shallowRef<typeof defaultPlayerSocialLinks>(new Map());
  const failed = ref(false);
  const pageFailed = ref(false);
  const hasBoard = (key: string) => Object.hasOwn(manifest.value?.pages ?? {}, key);
  const hasTotalScope = computed(() => hasBoard(`${mode.value}/total/kd`));
  const metrics = computed(() => {
    const ratios = hasBoard(`${mode.value}/${side.value}/pmc_kd`) ? ['kd', 'pmc_kd'] : ['kd'];
    if (side.value === 'total') return ratios;
    if (side.value === 'pmc') return [...ratios, ...sharedMetrics, 'xp', 'play_time'];
    return [...ratios, ...sharedMetrics];
  });
  const board = computed(() => `${mode.value}/${side.value}/${metric.value}`);
  const canSortAscending = computed(() => hasBoard(`${board.value}/asc`));
  const ascending = computed(() => canSortAscending.value && order.value === 'asc');
  const key = computed(() => (ascending.value ? `${board.value}/asc` : board.value));
  const boardPageCount = computed(() => manifest.value?.pages[key.value] ?? 0);
  const searchPageSize = 100;
  const searchTerm = computed(() => query.value.trim().toLowerCase());
  const searching = computed(() => searchTerm.value !== '');
  const matchedRows = computed(() =>
    (rows.value ?? []).filter(
      ({ name, id }) =>
        name.toLowerCase().includes(searchTerm.value) || String(id) === searchTerm.value
    )
  );
  const pageCount = computed(() =>
    searching.value ? Math.ceil(matchedRows.value.length / searchPageSize) : boardPageCount.value
  );
  const displayRows = computed(() => {
    if (!searching.value) return rows.value ?? [];
    const start = (page.value - 1) * searchPageSize;
    return matchedRows.value.slice(start, start + searchPageSize);
  });
  const manifestMessage = computed(() => {
    if (!baseUrl || failed.value) return 'unavailable';
    return manifest.value ? '' : 'loading';
  });
  const pageMessage = computed(() => {
    if (pageFailed.value) return 'unavailable';
    if (boardPageCount.value === 0) return 'empty';
    if (!rows.value) return 'loading';
    return pageCount.value === 0 ? 'search_empty' : '';
  });
  const ratioNote = computed(() => {
    if (metric.value === 'kd') return 'page.leaderboards.kd_note';
    if (metric.value === 'pmc_kd') return 'page.leaderboards.pmc_kd_note';
    if (metric.value === 'survival') return 'page.leaderboards.ratio_note';
    return '';
  });
  const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }));
  const publishedDate = computed(() => dateFormat.value.format(manifest.value?.published ?? 0));
  const numberFormat = computed(
    () => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 })
  );
  const percentFormat = computed(
    () => new Intl.NumberFormat(locale.value, { style: 'percent', maximumFractionDigits: 1 })
  );
  const total = computed(() => manifest.value?.totals[mode.value] ?? { ingested: 0, indexed: 0 });
  const coverage = computed(() => ({
    ingested: numberFormat.value.format(total.value.ingested),
    indexed: numberFormat.value.format(total.value.indexed),
  }));
  const rankingUrls = computed(() => {
    if (!manifest.value || boardPageCount.value === 0) return [];
    const boardUrl = `${baseUrl}/snapshots/${manifest.value.version}/${key.value}`;
    if (!searching.value) return [`${boardUrl}/${page.value}.json`];
    return Array.from(
      { length: boardPageCount.value },
      (_, index) => `${boardUrl}/${index + 1}.json`
    );
  });
  function changeScope() {
    if (side.value === 'total' && !hasTotalScope.value) side.value = 'pmc';
    if (!metrics.value.includes(metric.value)) metric.value = 'kd';
    page.value = 1;
  }
  function formatValue(value: number) {
    if (metric.value === 'survival') return percentFormat.value.format(value);
    if (metric.value === 'play_time')
      return t('page.leaderboards.hours', { hours: numberFormat.value.format(value / 3600) });
    return numberFormat.value.format(value);
  }
  async function loadManifest() {
    try {
      const data = await $fetch<unknown>(`${baseUrl}/manifest.json`, { retry: 0 });
      manifest.value = readLeaderboardManifest(data);
    } catch {
      failed.value = true;
    }
  }
  async function loadSocialLinks() {
    try {
      const data = await $fetch<unknown>(`${baseUrl}/twitch-channels.json`, {
        responseType: 'json',
        retry: 0,
        timeout: 5_000,
      });
      socialLinks.value = readPlayerSocialLinks(data);
    } catch {
      socialLinks.value = defaultPlayerSocialLinks;
    }
  }
  onMounted(() => {
    if (!baseUrl) return;
    void loadManifest();
    void loadSocialLinks();
  });
  async function loadRankings(urls: string[], signal: AbortSignal) {
    try {
      const result = await Promise.all(
        urls.map((url) => $fetch<LeaderboardRanking[]>(url, { signal, retry: 0 }))
      );
      if (!signal.aborted) rows.value = result.flat();
    } catch {
      if (!signal.aborted) pageFailed.value = true;
    }
  }
  watch(searchTerm, () => {
    page.value = 1;
  });
  watch(rankingUrls, (urls, _, onCleanup) => {
    rows.value = undefined;
    pageFailed.value = false;
    if (urls.length === 0) return;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    void loadRankings(urls, controller.signal);
  });
</script>
