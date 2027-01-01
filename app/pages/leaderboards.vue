<template>
  <UContainer class="px-4 py-6 sm:px-6">
    <div class="mx-auto flex max-w-5xl flex-col gap-4">
      <PageHeader
        :title="t('page.leaderboards.title')"
        :description="t('page.leaderboards.description')"
      >
        <template #actions>
          <UButton
            color="neutral"
            variant="outline"
            size="sm"
            icon="i-mdi-link-variant"
            :label="t('page.leaderboards.copy_link')"
            :disabled="!baseUrl"
            @click="copyBoardLink"
          />
        </template>
      </PageHeader>
      <UAlert
        v-if="manifestFailed"
        color="error"
        variant="soft"
        orientation="horizontal"
        icon="i-mdi-cloud-alert-outline"
        :title="t('page.leaderboards.unavailable')"
        :description="t('page.leaderboards.unavailable_hint')"
      >
        <template #actions>
          <UButton
            color="error"
            variant="outline"
            size="sm"
            icon="i-mdi-refresh"
            :label="t('common.retry')"
            @click="reloadManifest"
          />
        </template>
      </UAlert>
      <template v-else>
        <LeaderboardSummary
          :board-label="boardLabel"
          :cap="capBadge"
          :cap-hint="capHint"
          :coverage="coverage"
          :published-exact="publishedExact"
          :published-relative="publishedRelative"
          :eligibility="eligibility"
          :freshness-label="freshnessLabel"
          :search-summary="searchSummary"
          :ready="manifestReady"
        >
          <template #actions>
            <UButton
              color="neutral"
              variant="soft"
              size="sm"
              icon="i-mdi-account-star-outline"
              :label="t('page.leaderboards.find_my_rank')"
              :disabled="!ownPlayerId"
              :title="ownPlayerId ? undefined : t('page.leaderboards.find_my_rank_unlinked')"
              @click="showMyRank"
            />
          </template>
        </LeaderboardSummary>
        <LeaderboardFilters
          :metrics="metrics"
          :mode="board.mode"
          :side="board.side"
          :metric="board.metric"
          :query="searchQuery"
          :total-available="totalAvailable"
          :freshness="effectiveFreshness"
          :freshness-options="freshnessOptions"
          @update:mode="(value) => setBoard('mode', value)"
          @update:side="(value) => setBoard('side', value)"
          @update:metric="(value) => setBoard('metric', value)"
          @update:query="setQuery"
          @update:freshness="setFreshness"
        />
        <p role="status" aria-live="polite" class="sr-only">
          {{ tableState === 'loading' ? t('page.leaderboards.loading') : '' }}
        </p>
        <LeaderboardPagination
          v-if="pageCount > 1"
          v-model="page"
          compact
          :row-count="displayRows.length"
          :exact-total="exactTotalRows"
          :page-size="PAGE_SIZE"
          :page-count="pageCount"
          :number-format="numberFormat"
        />
        <div ref="tableAnchor">
          <LeaderboardTable
            :caption="boardLabel"
            :rows="displayRows"
            :social-links="socialLinks"
            :mode="board.mode"
            :metric="board.metric"
            :metric-label="metricLabel"
            :sort-order="sortOrder"
            :sortable="sortable"
            :date-format="dateFormat"
            :format-value="formatValue"
            :state="tableState"
            :number-format="numberFormat"
            :notice-title="notice.title"
            :notice-description="notice.description"
            :notice-action="notice.action"
            :own-player-id="ownPlayerId"
            @toggle-sort="toggleSort"
            @clear-search="clearSearch"
            @retry="retryPage"
          />
        </div>
        <LeaderboardPagination
          v-if="pageCount > 1 && tableState === 'ready'"
          v-model="page"
          :row-count="displayRows.length"
          :exact-total="exactTotalRows"
          :page-size="PAGE_SIZE"
          :page-count="pageCount"
          :number-format="numberFormat"
          :scroll-target="tableAnchor"
        />
      </template>
    </div>
  </UContainer>
</template>
<script setup lang="ts">
  import { useDebounceFn, useNow } from '@vueuse/core';
  import PageHeader from '@/components/ui/PageHeader.vue';
  import {
    canSortAscending,
    createBoardLookup,
    DEFAULT_BOARD,
    DEFAULT_FRESHNESS,
    freshnessPrefix,
    hasTotalScope,
    isLeaderboardFreshness,
    isLeaderboardMetric,
    isLeaderboardSide,
    metricsForBoard,
    publishedFreshness,
    reconcileBoard,
    type LeaderboardBoard,
    type LeaderboardFreshness,
    type LeaderboardMetric,
    type LeaderboardSide,
  } from '@/features/leaderboards/boards';
  import {
    createFullRankings,
    fetchPackRange,
    mergeRankings,
    type FullSearchResult,
  } from '@/features/leaderboards/fullRankings';
  import LeaderboardFilters from '@/features/leaderboards/LeaderboardFilters.vue';
  import LeaderboardPagination from '@/features/leaderboards/LeaderboardPagination.vue';
  import LeaderboardSummary from '@/features/leaderboards/LeaderboardSummary.vue';
  import LeaderboardTable from '@/features/leaderboards/LeaderboardTable.vue';
  import {
    readPlayerSocialLinks,
    type PlayerSocialLink,
  } from '@/features/leaderboards/socialLinks';
  import {
    readLeaderboardManifest,
    type LeaderboardManifest,
    type LeaderboardRanking,
    type LeaderboardSortOrder,
    type LeaderboardTableState,
  } from '@/features/leaderboards/types';
  import { useTarkovStore } from '@/stores/useTarkov';
  import { GAME_MODES, isGameMode } from '@/utils/constants';
  import { formatRelativeTime } from '@/utils/formatters';
  import { logger } from '@/utils/logger';
  import type { FilterParamConfigs } from '@/composables/useRouteFilters';
  /** Matches the publisher's JSON pages, which cover the first ranks of each board. */
  const PAGE_SIZE = 100;
  const SEARCH_DEBOUNCE_MS = 300;
  type LeaderboardRouteParams = {
    mode: string;
    side: string;
    stat: LeaderboardMetric;
    order: string;
    freshness: LeaderboardFreshness;
    page: number;
  };
  const ROUTE_CONFIGS: FilterParamConfigs<LeaderboardRouteParams> = {
    mode: { default: GAME_MODES.PVP, validate: isGameMode },
    side: { default: 'pmc', validate: isLeaderboardSide },
    stat: { default: 'kd', validate: isLeaderboardMetric },
    order: { default: 'desc', validate: (raw) => raw === 'asc' || raw === 'desc' },
    freshness: { default: DEFAULT_FRESHNESS, validate: isLeaderboardFreshness },
    page: {
      default: 1,
      validate: (raw) => /^[1-9]\d{0,5}$/.test(raw),
      serialize: String,
      deserialize: Number,
    },
  };
  const { locale, t } = useI18n({ useScope: 'global' });
  const { copyToClipboard } = useCopyToClipboard();
  const baseUrl = useRuntimeConfig().public.leaderboardBaseUrl.trim().replace(/\/$/, '');
  const tarkovStore = useTarkovStore();
  const { searchQuery } = useRouteSearchQuery();
  const board = reactive<LeaderboardBoard>({ ...DEFAULT_BOARD });
  const page = ref(1);
  const freshness = ref<LeaderboardFreshness>(DEFAULT_FRESHNESS);
  const manifest = shallowRef<LeaderboardManifest>();
  const rows = shallowRef<LeaderboardRanking[]>([]);
  const socialLinks = shallowRef(new Map<number, PlayerSocialLink[]>());
  const fullSearch = shallowRef<FullSearchResult>();
  const state = ref<LeaderboardTableState>('loading');
  const manifestFailed = ref(false);
  const tableAnchor = ref<HTMLElement | null>(null);
  /** Immutable snapshot pages never change, so a per-version cache is safe. */
  const pageCache = new Map<string, LeaderboardRanking[]>();
  let inFlight: AbortController | null = null;
  const searchTerm = computed(() => searchQuery.value.trim().toLowerCase());
  /** The feed is only re-read once typing pauses; filtering itself stays instant. */
  const fetchTerm = shallowRef(searchTerm.value);
  const syncFetchTerm = useDebounceFn(() => {
    fetchTerm.value = searchTerm.value;
  }, SEARCH_DEBOUNCE_MS);
  watch(searchTerm, () => syncFetchTerm());
  const manifestReady = computed(() => manifest.value !== undefined);
  const hasBoard = computed(() => createBoardLookup(manifest.value?.pages));
  const metrics = computed<LeaderboardMetric[]>(() => {
    const published = metricsForBoard(board.mode, board.side, hasBoard.value);
    return published.length > 0 ? published : ['kd'];
  });
  const pastYearOnly = computed(() => manifest.value?.maxProfileAgeDays === 365);
  const freshnessOptions = computed(() =>
    publishedFreshness(manifest.value?.pages, pastYearOnly.value)
  );
  const effectiveFreshness = computed(() =>
    freshnessOptions.value.includes(freshness.value)
      ? freshness.value
      : pastYearOnly.value
        ? '1y'
        : 'all'
  );
  const freshnessLabel = computed(() =>
    t(`page.leaderboards.freshness_options.range_${effectiveFreshness.value}`)
  );
  const totalAvailable = computed(() => hasTotalScope(board.mode, hasBoard.value));
  const sortable = computed(() =>
    canSortAscending(board.mode, board.side, board.metric, (path) =>
      hasBoard.value(freshnessPrefix(effectiveFreshness.value, pastYearOnly.value) + path)
    )
  );
  /** Descending is the only order published for most boards. */
  const sortOrder = computed<LeaderboardSortOrder>(() => (sortable.value ? board.order : 'desc'));
  /** Older snapshots publish no packs, so those boards stop at their JSON pages. */
  const fullRankings = computed(() => {
    const snapshot = manifest.value;
    if (!snapshot?.full) return undefined;
    return createFullRankings(baseUrl, snapshot.version, snapshot.full, fetchPackRange);
  });
  const fullRowCount = computed(() => fullRankings.value?.rowCount(boardKey()) ?? 0);
  const boardPages = computed(() =>
    Math.max(snapshotPages.value, Math.ceil(fullRowCount.value / PAGE_SIZE))
  );
  const snapshotPages = computed(() => {
    const key = sortOrder.value === 'asc' ? `${boardKey()}/asc` : boardKey();
    return manifest.value?.pages[key] ?? 0;
  });
  const searching = computed(() => searchTerm.value !== '');
  const matchingRows = computed(() => {
    const term = searchTerm.value;
    if (term === '') return rows.value;
    return rows.value.filter(
      (row) => row.name.toLowerCase().includes(term) || String(row.id) === term
    );
  });
  const exactTotalRows = computed(() => {
    if (tableState.value !== 'ready') return undefined;
    if (searching.value) return matchingRows.value.length;
    if (fullRowCount.value > 0) return fullRowCount.value;
    if (page.value === boardPages.value) return (page.value - 1) * PAGE_SIZE + rows.value.length;
    return undefined;
  });
  const pageCount = computed(() =>
    Math.max(
      1,
      searching.value ? Math.ceil(matchingRows.value.length / PAGE_SIZE) : boardPages.value
    )
  );
  const displayRows = computed(() => {
    if (!searching.value) return rows.value;
    const start = (page.value - 1) * PAGE_SIZE;
    return matchingRows.value.slice(start, start + PAGE_SIZE);
  });
  const ownPlayerId = computed(() => tarkovStore.getTarkovUid());
  const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }));
  const numberFormat = computed(
    () => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 })
  );
  const percentFormat = computed(
    () =>
      new Intl.NumberFormat(locale.value, {
        style: 'percent',
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })
  );
  const hourFormat = computed(
    () => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 })
  );
  const metricLabel = computed(() => t(`page.leaderboards.metrics.${board.metric}`));
  const boardLabel = computed(
    () =>
      `${t(`page.leaderboards.modes.${board.mode}`)} · ${t(`page.leaderboards.${board.side}`)} · ${metricLabel.value}`
  );
  const capLabel = computed(() =>
    numberFormat.value.format(fullRowCount.value || boardPages.value * PAGE_SIZE)
  );
  const capBadge = computed(() =>
    fullRowCount.value > 0
      ? t('page.leaderboards.ranked_count', { count: capLabel.value })
      : t('page.leaderboards.top_cap', { count: capLabel.value })
  );
  const capHint = computed(() =>
    fullRowCount.value > 0
      ? t('page.leaderboards.ranked_count_hint')
      : t('page.leaderboards.top_cap_hint', { count: capLabel.value })
  );
  const coverage = computed(() => {
    const totals = manifest.value?.totals[board.mode] ?? { indexed: 0, ingested: 0 };
    return {
      ingested: numberFormat.value.format(totals.ingested),
      indexed: numberFormat.value.format(totals.indexed),
    };
  });
  const publishedExact = computed(() => dateFormat.value.format(manifest.value?.published ?? 0));
  const now = useNow({ interval: 60_000 });
  const publishedRelative = computed(() => {
    const reference = now.value.getTime();
    return formatRelativeTime(manifest.value?.published ?? reference, reference, locale.value);
  });
  const eligibility = computed(() => {
    if (board.metric === 'kd') return t('page.leaderboards.kd_note');
    if (board.metric === 'pmc_kd') return t('page.leaderboards.pmc_kd_note');
    if (board.metric === 'survival') return t('page.leaderboards.ratio_note');
    return t('page.leaderboards.eligibility_none');
  });
  const searchSummaryKey = computed(() => {
    if (fullSearch.value?.truncated) return 'page.leaderboards.search_results_more';
    if (fullRowCount.value > 0) return 'page.leaderboards.search_results_all';
    return 'page.leaderboards.search_results';
  });
  const searchSummary = computed(() =>
    searching.value
      ? t(searchSummaryKey.value, {
          count: numberFormat.value.format(matchingRows.value.length),
          cap: capLabel.value,
        })
      : ''
  );
  const searchNotice = computed(() => {
    const action = t('common.clear_search');
    const name = fullSearch.value?.unranked[0];
    if (name !== undefined) {
      return {
        title: t('page.leaderboards.search_unranked', { name }),
        description: t('page.leaderboards.search_unranked_hint'),
        action,
      };
    }
    return {
      title: t('page.leaderboards.search_empty'),
      description: fullRankings.value
        ? t('page.leaderboards.search_empty_hint_all')
        : t('page.leaderboards.search_empty_hint', { cap: capLabel.value }),
      action,
    };
  });
  const tableState = computed<LeaderboardTableState>(() => {
    if (state.value !== 'ready') return state.value;
    if (fetchTerm.value !== searchTerm.value) return 'loading';
    if (searching.value && matchingRows.value.length === 0) return 'empty';
    return 'ready';
  });
  const notice = computed<{ title: string; description?: string; action?: string }>(() => {
    if (tableState.value === 'error') {
      return {
        title: t('page.leaderboards.unavailable'),
        description: t('page.leaderboards.unavailable_hint'),
        action: t('common.retry'),
      };
    }
    if (searching.value) return searchNotice.value;
    return {
      title: t('page.leaderboards.empty'),
      description: t('page.leaderboards.empty_hint'),
    };
  });
  function boardKey() {
    return `${freshnessPrefix(effectiveFreshness.value, pastYearOnly.value)}${board.mode}/${board.side}/${board.metric}`;
  }
  function rankingUrls(): string[] {
    if (!manifest.value || snapshotPages.value === 0) return [];
    const root = `${baseUrl}/snapshots/${manifest.value.version}/${boardKey()}`;
    const rankedPath = sortOrder.value === 'asc' ? `${root}/asc` : root;
    return rankingPageUrls(rankedPath);
  }
  function rankingPageUrls(rankedPath: string) {
    const current = Math.min(page.value, boardPages.value);
    if (fetchTerm.value === '')
      return current > snapshotPages.value ? [] : [`${rankedPath}/${current}.json`];
    return Array.from(
      { length: snapshotPages.value },
      (_, index) => `${rankedPath}/${index + 1}.json`
    );
  }
  /** Changes whenever the feed request would differ, so nothing is fetched twice. */
  const rankingRequestKey = computed(() => {
    const pack = fullRankings.value
      ? `${boardKey()}:${sortOrder.value}:${fetchTerm.value || page.value}`
      : '';
    return [...rankingUrls(), pack].join('|');
  });
  async function fetchPage(url: string, signal: AbortSignal) {
    const cached = pageCache.get(url);
    if (cached) return cached;
    const payload = await $fetch<LeaderboardRanking[]>(url, { signal, retry: 0 });
    pageCache.set(url, payload);
    return payload;
  }
  function abortInFlight() {
    inFlight?.abort();
    inFlight = null;
  }
  function load() {
    abortInFlight();
    const urls = rankingUrls();
    rows.value = [];
    fullSearch.value = undefined;
    const searchesFull = fetchTerm.value !== '' && fullRankings.value !== undefined;
    const empty = boardPages.value === 0 && !searchesFull;
    state.value = manifestReady.value && empty ? 'empty' : 'loading';
    if (manifestReady.value && !empty) return loadPages(urls);
  }
  async function loadFullSearch(signal: AbortSignal) {
    if (fetchTerm.value === '') return undefined;
    return fullRankings.value?.search(
      {
        key: boardKey(),
        mode: board.mode,
        column: `${board.side}/${board.metric}`,
        order: sortOrder.value,
      },
      fetchTerm.value,
      signal
    );
  }
  async function loadDeepPage(urls: string[], signal: AbortSignal) {
    if (urls.length > 0 || fetchTerm.value !== '') return [];
    const current = Math.min(page.value, boardPages.value);
    const from = (current - 1) * PAGE_SIZE;
    return (
      (await fullRankings.value?.page(boardKey(), sortOrder.value, from, PAGE_SIZE, signal)) ?? []
    );
  }
  async function loadPages(urls: string[]) {
    const controller = new AbortController();
    inFlight = controller;
    try {
      const [pages, deepPage, found] = await Promise.all([
        Promise.all(urls.map((url) => fetchPage(url, controller.signal))),
        loadDeepPage(urls, controller.signal),
        loadFullSearch(controller.signal),
      ]);
      if (controller.signal.aborted) return;
      fullSearch.value = found;
      rows.value = mergeRankings([...pages.flat(), ...deepPage], found?.rows ?? []);
      state.value = 'ready';
    } catch {
      if (controller.signal.aborted) return;
      controller.abort();
      state.value = 'error';
    } finally {
      if (inFlight === controller) inFlight = null;
    }
  }
  async function loadManifest() {
    if (!baseUrl) {
      manifestFailed.value = true;
      return;
    }
    try {
      manifest.value = readLeaderboardManifest(
        await $fetch<unknown>(`${baseUrl}/manifest.json`, { retry: 0 })
      );
      manifestFailed.value = false;
    } catch (error) {
      logger.warn('[Leaderboard] Manifest unavailable', error);
      manifestFailed.value = true;
    }
  }
  function reloadManifest() {
    manifestFailed.value = false;
    state.value = 'loading';
    pageCache.clear();
    void loadManifest();
  }
  /** Packs of superseded snapshots are removed, so a retry first looks for a newer one. */
  async function retryPage() {
    pageCache.clear();
    state.value = 'loading';
    await loadManifest();
    void load();
  }
  async function loadSocialLinks() {
    if (!baseUrl) return;
    try {
      const data = await $fetch<unknown>(`${baseUrl}/twitch-channels.json`, {
        responseType: 'json',
        retry: 0,
        timeout: 5_000,
      });
      socialLinks.value = readPlayerSocialLinks(data);
    } catch (error) {
      logger.warn('[Leaderboard] Twitch links unavailable', error);
    }
  }
  /**
   * A scope change can strand the selected metric or order on a board the
   * snapshot does not publish, so the state is repaired against the manifest.
   */
  function applyReconciliation() {
    if (!manifest.value) return;
    Object.assign(board, reconcileBoard(board, hasBoard.value));
  }
  /** Scope changes start a new board, so the reader always lands on its first page. */
  function setBoard<K extends keyof LeaderboardBoard>(key: K, value: LeaderboardBoard[K]) {
    if (board[key] === value) return;
    board[key] = value;
    page.value = 1;
    applyReconciliation();
  }
  function setFreshness(value: LeaderboardFreshness) {
    if (freshness.value === value) return;
    freshness.value = value;
    page.value = 1;
  }
  function setQuery(value: string) {
    if (searchQuery.value === value) return;
    searchQuery.value = value;
    page.value = 1;
  }
  function clearSearch() {
    setQuery('');
  }
  function toggleSort() {
    if (!sortable.value) return;
    setBoard('order', board.order === 'asc' ? 'desc' : 'asc');
  }
  function showMyRank() {
    if (!ownPlayerId.value) return;
    setQuery(String(ownPlayerId.value));
  }
  function copyBoardLink() {
    const link = new URL(window.location.href);
    const params = readBoardRoute();
    for (const key of Object.keys(params) as (keyof LeaderboardRouteParams)[]) {
      if (params[key] === ROUTE_CONFIGS[key].default) link.searchParams.delete(key);
      else link.searchParams.set(key, String(params[key]));
    }
    if (searchQuery.value) link.searchParams.set('q', searchQuery.value);
    else link.searchParams.delete('q');
    void copyToClipboard(link.href, { revealValue: false });
  }
  function formatValue(value: number): string {
    if (board.metric === 'survival') return percentFormat.value.format(value);
    if (board.metric === 'play_time') {
      return t('page.leaderboards.hours', { hours: hourFormat.value.format(value / 3600) });
    }
    return numberFormat.value.format(value);
  }
  function readBoardRoute(): LeaderboardRouteParams {
    return {
      mode: board.mode,
      side: board.side,
      stat: board.metric,
      order: board.order,
      freshness: freshness.value,
      page: page.value,
    };
  }
  useRouteFilters<LeaderboardRouteParams>({
    configs: ROUTE_CONFIGS,
    syncImmediately: true,
    onRouteToStore: (values) => {
      board.mode = values.mode as LeaderboardBoard['mode'];
      board.side = values.side as LeaderboardSide;
      board.metric = values.stat;
      board.order = values.order as LeaderboardSortOrder;
      freshness.value = values.freshness;
      page.value = values.page;
      // Before the manifest arrives every board looks unpublished, so a shared
      // link keeps its values until the first snapshot is known.
      applyReconciliation();
    },
    onStoreToRoute: readBoardRoute,
    watchSources: [
      () => board.mode,
      () => board.side,
      () => board.metric,
      () => board.order,
      freshness,
      page,
    ],
  });
  /** A shared link can name a board this snapshot no longer publishes. */
  watch(manifest, () => applyReconciliation());
  watch([rankingRequestKey, () => manifest.value?.version], () => void load());
  watch([page, pageCount, manifestReady, tableState], ([current, count, ready, table]) => {
    if (!ready || (searching.value && table !== 'ready' && table !== 'empty')) return;
    if (current > count) page.value = count;
  });
  watch(
    () => manifest.value?.version,
    () => pageCache.clear()
  );
  onMounted(() => {
    void loadManifest();
    void loadSocialLinks();
  });
  onBeforeUnmount(abortInFlight);
</script>
