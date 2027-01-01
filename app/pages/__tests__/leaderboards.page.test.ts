// @vitest-environment happy-dom
import { gzipSync } from 'node:zlib';
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, nextTick, ref } from 'vue';
import LeaderboardPagination from '@/features/leaderboards/LeaderboardPagination.vue';
import LeaderboardTable from '@/features/leaderboards/LeaderboardTable.vue';
import LeaderboardsPage from '@/pages/leaderboards.vue';
import type { FilterParamConfigs } from '@/composables/useRouteFilters';
import type { LeaderboardManifest } from '@/features/leaderboards/types';
const baseUrl = 'https://leaderboards.example';
const version = 'abcdef123456abcdef123456';
const snapshot = `${baseUrl}/snapshots/${version}`;
const rows = [{ id: 1448970, name: 'Glorious', rank: 1, raids: 120, updated: 0, value: 5 }];
const routeState = vi.hoisted(() => ({ options: null as unknown, copy: vi.fn() }));
const searchState = vi.hoisted(() => ({ query: null as unknown as { value: string } }));
const accountState = vi.hoisted(() => ({ tarkovUid: null as number | null }));
mockNuxtImport('useRuntimeConfig', () => () => ({ public: { leaderboardBaseUrl: baseUrl } }));
// The route wiring itself is covered by useRouteFilters' own suite; this page
// test drives the callback contract it receives.
mockNuxtImport('useRouteFilters', () => (options: unknown) => {
  routeState.options = options;
  return { isSyncingFromRoute: ref(false), isSyncingToRoute: ref(false) };
});
mockNuxtImport('useRouteSearchQuery', () => () => {
  searchState.query ??= ref('');
  const searchQuery = computed({
    get: () => searchState.query.value,
    set: (value: string) => {
      searchState.query.value = value;
    },
  });
  return {
    searchQuery,
    setSearchQuery: async (value: string) => {
      searchState.query.value = value;
    },
  };
});
mockNuxtImport('useCopyToClipboard', () => () => ({ copyToClipboard: routeState.copy }));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({ getTarkovUid: () => accountState.tarkovUid }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ locale: { value: 'en' }, t: (key: string) => key }),
}));
interface RouteOptions {
  configs: FilterParamConfigs<Record<string, unknown>>;
  onRouteToStore: (values: Record<string, unknown>) => void;
  onStoreToRoute: () => Record<string, unknown>;
}
const routeOptions = () => routeState.options as RouteOptions;
afterEach(() => {
  vi.unstubAllGlobals();
  routeState.options = null;
  routeState.copy.mockClear();
  searchState.query.value = '';
  accountState.tarkovUid = null;
});
beforeEach(() => {
  searchState.query ??= ref('');
});
const globalStubs = {
  PageHeader: { template: '<header><slot name="actions" /></header>' },
  UAlert: { template: '<div role="alert"><slot name="actions" /></div>' },
  UBadge: { template: '<span><slot /></span>' },
  UButton: {
    props: ['disabled', 'label'],
    emits: ['click'],
    template: `<button :disabled="disabled" @click="$emit('click')"><slot>{{ label }}</slot></button>`,
  },
  UContainer: { template: '<main><slot /></main>' },
  UFormField: { template: '<label><slot /></label>' },
  UIcon: true,
  UInput: {
    props: ['modelValue', 'id'],
    emits: ['update:modelValue'],
    template: `<input :id="id" :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" />`,
  },
  UPagination: true,
  USelect: {
    props: ['modelValue', 'items'],
    emits: ['update:modelValue'],
    template: `<select :value="modelValue" @change="$emit('update:modelValue', $event.target.value)"><option v-for="item in items" :key="item.value" :value="item.value">{{ item.label }}</option></select>`,
  },
  UTooltip: { template: '<span><slot /></span>' },
  AppTooltip: { template: '<span><slot /></span>' },
};
function mountLeaderboard(
  loadChannels: () => Promise<unknown> = async () => ({}),
  pages: LeaderboardManifest['pages'] = { 'pvp/pmc/kd': 1 },
  rankingsByPage: Record<string, typeof rows> = {},
  full?: LeaderboardManifest['full']
) {
  const total = { indexed: 1, ingested: 1 };
  const manifest = {
    schema: 1,
    version,
    published: 0,
    totals: { pvp: total, pve: total, seasonal: total },
    pages,
    full,
  };
  const fetchRankings = vi.fn(async (url: string, _options?: object): Promise<unknown> => {
    if (url === `${baseUrl}/twitch-channels.json`) return loadChannels();
    if (url === `${baseUrl}/manifest.json`) return manifest;
    if (url.startsWith(`${snapshot}/`)) {
      return rankingsByPage[url.slice(snapshot.length + 1)] ?? rows;
    }
    throw new Error(`Unexpected leaderboard request to ${url}`);
  });
  vi.stubGlobal('$fetch', fetchRankings);
  const wrapper = mount(LeaderboardsPage, {
    global: { stubs: globalStubs },
  });
  return { wrapper, fetchRankings };
}
const loadedRows = (wrapper: ReturnType<typeof mount>) =>
  wrapper.getComponent(LeaderboardTable).props('rows');
describe('leaderboard Twitch channels', () => {
  it('renders rankings while the R2 mapping loads and adds links from the response', async () => {
    const channels = Promise.withResolvers<unknown>();
    const { wrapper } = mountLeaderboard(() => channels.promise);
    await flushPromises();
    const table = wrapper.getComponent(LeaderboardTable);
    expect(table.props('rows')).toEqual(rows);
    expect(table.props('socialLinks').size).toBe(0);
    channels.resolve({ 1448970: 'Renamed_Channel' });
    await flushPromises();
    const links = table.props('socialLinks');
    expect([...links.keys()]).toEqual([1448970]);
    expect(links.get(1448970)?.[0]?.href).toBe('https://www.twitch.tv/renamed_channel');
  });
  it('shows no links when the R2 mapping is empty', async () => {
    const { wrapper } = mountLeaderboard(() => Promise.resolve({}));
    await flushPromises();
    expect(wrapper.getComponent(LeaderboardTable).props('socialLinks').size).toBe(0);
  });
  it.each([
    ['missing', () => Promise.reject(new Error('404'))],
    ['invalid', () => Promise.resolve({ 1448970: 'https://example.com' })],
  ] as const)(
    'renders rankings without links when the R2 mapping is %s',
    async (_, loadChannels) => {
      const { wrapper } = mountLeaderboard(loadChannels);
      await flushPromises();
      const table = wrapper.getComponent(LeaderboardTable);
      expect(table.props('rows')).toEqual(rows);
      expect(table.props('socialLinks').size).toBe(0);
    }
  );
});
describe('leaderboard player search', () => {
  it('finds players across pages by nickname or ID and keeps their board rank', async () => {
    vi.useFakeTimers();
    try {
      const target = {
        id: 2456700,
        name: 'NightRaid',
        rank: 104,
        raids: 300,
        updated: 0,
        value: 4,
      };
      const { wrapper, fetchRankings } = mountLeaderboard(
        undefined,
        { 'pvp/pmc/kd': 2 },
        { 'pvp/pmc/kd/2.json': [target] }
      );
      await flushPromises();
      const secondPageUrl = `${snapshot}/pvp/pmc/kd/2.json`;
      expect(fetchRankings.mock.calls.flat()).not.toContain(secondPageUrl);
      const search = wrapper.get('#leaderboard-player-search');
      await search.setValue('  NIGHT  ');
      await vi.advanceTimersByTimeAsync(400);
      await flushPromises();
      expect(fetchRankings.mock.calls.flat()).toContain(secondPageUrl);
      expect(loadedRows(wrapper)).toEqual([target]);
      const calls = fetchRankings.mock.calls.length;
      await search.setValue('2456700');
      await vi.advanceTimersByTimeAsync(400);
      await flushPromises();
      expect(loadedRows(wrapper)).toEqual([target]);
      expect(fetchRankings.mock.calls).toHaveLength(calls);
      await search.setValue('missing');
      await vi.advanceTimersByTimeAsync(400);
      await flushPromises();
      expect(wrapper.getComponent(LeaderboardTable).props('state')).toBe('empty');
      expect(wrapper.getComponent(LeaderboardTable).props('noticeTitle')).toBe(
        'page.leaderboards.search_empty'
      );
      await search.setValue('');
      await vi.advanceTimersByTimeAsync(400);
      await flushPromises();
      expect(loadedRows(wrapper)).toEqual(rows);
    } finally {
      vi.useRealTimers();
    }
  });
  it('searches only once typing settles so a single query reuses the page cache', async () => {
    vi.useFakeTimers();
    try {
      const { wrapper, fetchRankings } = mountLeaderboard(undefined, { 'pvp/pmc/kd': 2 });
      await flushPromises();
      const search = wrapper.get('#leaderboard-player-search');
      await search.setValue('a');
      await flushPromises();
      expect(fetchRankings.mock.calls.flat()).not.toContain(`${snapshot}/pvp/pmc/kd/2.json`);
      await vi.advanceTimersByTimeAsync(400);
      await flushPromises();
      expect(fetchRankings.mock.calls.flat()).toContain(`${snapshot}/pvp/pmc/kd/2.json`);
      const calls = fetchRankings.mock.calls.length;
      await search.setValue('');
      await vi.advanceTimersByTimeAsync(400);
      await flushPromises();
      await search.setValue('a');
      await vi.advanceTimersByTimeAsync(400);
      await flushPromises();
      // Both pages were cached by the first search.
      expect(fetchRankings.mock.calls).toHaveLength(calls);
    } finally {
      vi.useRealTimers();
    }
  });
  it('highlights the signed-in player and can jump straight to their rank', async () => {
    accountState.tarkovUid = 1448970;
    const { wrapper } = mountLeaderboard();
    await flushPromises();
    expect(wrapper.getComponent(LeaderboardTable).props('ownPlayerId')).toBe(1448970);
    const findMyRank = wrapper
      .findAll('button')
      .find((button) => button.text() === 'page.leaderboards.find_my_rank');
    expect(findMyRank?.attributes('disabled')).toBeUndefined();
    await findMyRank?.trigger('click');
    await flushPromises();
    expect(searchState.query.value).toBe('1448970');
  });
});
describe('leaderboard full rankings', () => {
  const deep = { id: 42, name: 'DeepPlayer', raids: 60, value: 1 };
  const gzip = (value: unknown) => gzipSync(JSON.stringify(value));
  const toBuffer = (bytes: Uint8Array) => Uint8Array.from(bytes).buffer;
  /** One block per pack: 1,001 filler ranks with the deep player last. */
  function mountFullBoard() {
    const filler = Array.from({ length: 1001 }, (_, index) => [index + 100, `P${index}`, 9, 90, 0]);
    const block = gzip([...filler, [deep.id, deep.name, deep.value, deep.raids, 0]]);
    const player = gzip([[deep.id, deep.name, deep.value]]);
    const packs: Record<string, [Buffer, Buffer]> = {
      'pvp/pmc/kd': [block, gzip([[9, 100, 0]])],
      'players/pvp/id': [player, gzip([[deep.id, 0]])],
      'players/pvp/name': [player, gzip([['deepplayer', deep.id, 0]])],
    };
    const counts: Record<string, number> = { 'pvp/pmc/kd': 1002 };
    const mounted = mountLeaderboard(
      undefined,
      { 'pvp/pmc/kd': 10 },
      {},
      {
        block: 2000,
        columns: ['pmc/kd'],
        files: Object.fromEntries(
          Object.entries(packs).map(([key, [data]]) => [key, [counts[key] ?? 1, data.length]])
        ),
      }
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, options: { headers: { Range: string } }) => {
        const key = url.replace(`${baseUrl}/full/${version}/`, '').replace('.bin', '');
        const pack = packs[key];
        if (!pack) throw new Error('Unexpected pack');
        const range = options.headers.Range;
        return new Response(toBuffer(range.startsWith('bytes=0-') ? pack[0] : pack[1]), {
          status: 206,
        });
      })
    );
    return mounted;
  }
  it('pages past the JSON pages to the last ranked player', async () => {
    const { wrapper } = mountFullBoard();
    await flushPromises();
    const pagination = wrapper.findAllComponents(LeaderboardPagination)[1];
    expect(pagination?.props()).toMatchObject({ pageCount: 11, exactTotal: 1002 });
    pagination?.vm.$emit('update:modelValue', 11);
    await vi.waitFor(() =>
      expect(loadedRows(wrapper)).toMatchObject([{ rank: 1001 }, { ...deep, rank: 1002 }])
    );
  });
  it('finds a player ranked below the JSON pages', async () => {
    searchState.query.value = 'deeppl';
    const { wrapper } = mountFullBoard();
    await vi.waitFor(() => expect(loadedRows(wrapper)).toMatchObject([{ ...deep, rank: 1002 }]));
  });
});
describe('leaderboard order and K/D', () => {
  it('loads the first page in the selected order and keeps that order for Total PMC K/D', async () => {
    const { wrapper, fetchRankings } = mountLeaderboard(undefined, {
      'pvp/pmc/kd': 2,
      'pvp/pmc/kd/asc': 2,
      'pvp/total/kd': 1,
      'pvp/total/kd/asc': 1,
      'pvp/total/pmc_kd': 1,
      'pvp/total/pmc_kd/asc': 1,
      'pve/pmc/kd': 1,
    });
    await flushPromises();
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pvp/pmc/kd/1.json`,
      expect.anything()
    );
    // The trailing control emits the page the reader picked.
    await wrapper.findAllComponents(LeaderboardPagination)[1]?.vm.$emit('update:modelValue', 2);
    await flushPromises();
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pvp/pmc/kd/2.json`,
      expect.anything()
    );
    // Ascending boards exist for this metric, so the header becomes a sort toggle.
    const table = wrapper.getComponent(LeaderboardTable);
    expect(table.props('sortable')).toBe(true);
    expect(wrapper.get('th[aria-sort="descending"]').text()).toBe('page.leaderboards.metrics.kd');
    await wrapper.get('th[aria-sort="descending"] button').trigger('click');
    await flushPromises();
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pvp/pmc/kd/asc/1.json`,
      expect.anything()
    );
    expect(wrapper.get('th[aria-sort="ascending"]').text()).toBe('page.leaderboards.metrics.kd');
    await wrapper.get('[data-testid="leaderboard-side-total"]').trigger('click');
    await flushPromises();
    await wrapper.get('select').setValue('pmc_kd');
    await flushPromises();
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pvp/total/pmc_kd/asc/1.json`,
      expect.anything()
    );
    await wrapper.get('[data-testid="leaderboard-mode-pve"]').trigger('click');
    await flushPromises();
    // PvE publishes no ascending kd board and no Total scope.
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pve/pmc/kd/1.json`,
      expect.anything()
    );
    expect(wrapper.get('th[aria-sort="descending"]').text()).toBe('page.leaderboards.metrics.kd');
  });
  it('can load a legacy snapshot with only descending all-kill K/D', async () => {
    const { wrapper, fetchRankings } = mountLeaderboard();
    await flushPromises();
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pvp/pmc/kd/1.json`,
      expect.anything()
    );
    expect(wrapper.getComponent(LeaderboardTable).props('sortable')).toBe(false);
    expect(wrapper.find('th button').exists()).toBe(false);
    expect(wrapper.get('[data-testid="leaderboard-side-total"]').attributes('aria-disabled')).toBe(
      'true'
    );
    expect(wrapper.findAll('select option').map((option) => option.text())).not.toContain(
      'page.leaderboards.metrics.pmc_kd'
    );
  });
});
describe('leaderboard profile freshness', () => {
  it('defaults to 30 days and switches to an unfiltered ranking', async () => {
    const { wrapper, fetchRankings } = mountLeaderboard(undefined, {
      'pvp/pmc/kd': 1,
      'fresh/30d/pvp/pmc/kd': 2,
      'fresh/3mo/pvp/pmc/kd': 1,
    });
    await flushPromises();
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/fresh/30d/pvp/pmc/kd/1.json`,
      expect.anything()
    );
    const selector = wrapper.get('[data-testid="leaderboard-freshness"]');
    await selector.setValue('3mo');
    await flushPromises();
    expect(routeOptions().onStoreToRoute()).toMatchObject({ freshness: '3mo', page: 1 });
    await selector.setValue('all');
    await flushPromises();
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pvp/pmc/kd/1.json`,
      expect.anything()
    );
  });
  it('honors a shared range with zero rows without falling back to old profiles', async () => {
    const { wrapper, fetchRankings } = mountLeaderboard(undefined, {
      'pvp/pmc/kd': 2,
      'fresh/30d/pvp/pmc/kd': 1,
      'fresh/6mo/pvp/pmc/kd': 0,
    });
    routeOptions().onRouteToStore({
      mode: 'pvp',
      side: 'pmc',
      stat: 'kd',
      order: 'desc',
      page: 2,
      freshness: '6mo',
    });
    await flushPromises();
    expect(wrapper.getComponent(LeaderboardTable).props('state')).toBe('empty');
    expect(fetchRankings.mock.calls.flat()).not.toContain(`${snapshot}/pvp/pmc/kd/2.json`);
    expect(routeOptions().onStoreToRoute()).toMatchObject({ freshness: '6mo', page: 1 });
  });
});
describe('leaderboard states', () => {
  it('renders skeleton rows instead of collapsing the page while a board loads', async () => {
    const { wrapper } = mountLeaderboard();
    const table = wrapper.getComponent(LeaderboardTable);
    expect(table.props('state')).toBe('loading');
    expect(wrapper.findAll('tbody tr[aria-hidden="true"]').length).toBeGreaterThan(0);
    await flushPromises();
    expect(table.props('state')).toBe('ready');
  });
  it('cancels sibling snapshot requests when one page fails during search', async () => {
    searchState.query.value = 'player';
    const pending = Promise.withResolvers<typeof rows>();
    const { wrapper, fetchRankings } = mountLeaderboard(undefined, { 'pvp/pmc/kd': 2 });
    let sibling: AbortSignal | undefined;
    fetchRankings.mockRejectedValueOnce(new Error('page unavailable'));
    fetchRankings.mockImplementationOnce(async (_url, options) => {
      sibling = (options as { signal?: AbortSignal } | undefined)?.signal;
      return pending.promise;
    });
    try {
      await flushPromises();
      expect(wrapper.getComponent(LeaderboardTable).props('state')).toBe('error');
      expect(sibling?.aborted).toBe(true);
    } finally {
      pending.resolve([]);
    }
  });
  it('keeps the table shell and offers a retry when a page request fails', async () => {
    const { wrapper, fetchRankings } = mountLeaderboard(undefined, { 'pvp/pmc/kd': 2 });
    await flushPromises();
    fetchRankings.mockRejectedValueOnce(new Error('network'));
    await wrapper.findAllComponents(LeaderboardPagination)[1]?.vm.$emit('update:modelValue', 2);
    await flushPromises();
    const table = wrapper.getComponent(LeaderboardTable);
    expect(table.props('state')).toBe('error');
    expect(table.props('noticeAction')).toBe('common.retry');
    await table.vm.$emit('retry');
    await flushPromises();
    expect(table.props('state')).toBe('ready');
  });
  it('reports an empty board without a search action', async () => {
    const { wrapper, fetchRankings } = mountLeaderboard(undefined, {
      'pvp/pmc/kd': 1,
      'pvp/scav/kd': 0,
    });
    await flushPromises();
    expect(wrapper.getComponent(LeaderboardTable).props('state')).toBe('ready');
    const callsBefore = fetchRankings.mock.calls.length;
    await wrapper.get('[data-testid="leaderboard-side-scav"]').trigger('click');
    await flushPromises();
    expect(routeOptions().onStoreToRoute().side).toBe('scav');
    expect(fetchRankings).toHaveBeenCalledTimes(callsBefore);
    const table = wrapper.getComponent(LeaderboardTable);
    expect(table.props('state')).toBe('empty');
    expect(table.props('noticeAction')).toBeUndefined();
  });
});
describe('leaderboard shared links', () => {
  it('copies the live board and search values before the route has caught up', async () => {
    const { wrapper } = mountLeaderboard(undefined, { 'pvp/scav/raids': 1 });
    await flushPromises();
    await wrapper.get('[data-testid="leaderboard-side-scav"]').trigger('click');
    await wrapper.get('#leaderboard-player-search').setValue('player name');
    const copy = wrapper
      .findAll('button')
      .find((button) => button.text() === 'page.leaderboards.copy_link');
    expect(copy).toBeDefined();
    await copy!.trigger('click');
    const url = new URL(routeState.copy.mock.calls[0]?.[0] as string);
    expect(url.searchParams.get('side')).toBe('scav');
    expect(url.searchParams.get('stat')).toBe('raids');
    expect(url.searchParams.get('q')).toBe('player name');
  });
  it('searches across the snapshot when opened directly with a search query', async () => {
    searchState.query.value = 'second';
    const target = { ...rows[0]!, id: 42, name: 'Second page', rank: 101 };
    const { wrapper, fetchRankings } = mountLeaderboard(
      undefined,
      { 'pvp/pmc/kd': 2 },
      { 'pvp/pmc/kd/2.json': [target] }
    );
    await flushPromises();
    const table = wrapper.getComponent(LeaderboardTable);
    expect(table.props('state')).toBe('ready');
    expect(table.props('rows')).toEqual([target]);
    expect(fetchRankings).toHaveBeenCalledWith(`${snapshot}/pvp/pmc/kd/2.json`, expect.anything());
  });
  it('clamps a page change within an already loaded board', async () => {
    const { wrapper, fetchRankings } = mountLeaderboard(undefined, { 'pvp/pmc/kd': 3 });
    await flushPromises();
    routeOptions().onRouteToStore({
      mode: 'pvp',
      side: 'pmc',
      stat: 'kd',
      order: 'desc',
      page: 999,
    });
    await flushPromises();
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pvp/pmc/kd/3.json`,
      expect.anything()
    );
    expect(routeOptions().onStoreToRoute().page).toBe(3);
    expect(wrapper.getComponent(LeaderboardTable).props('state')).toBe('ready');
  });
  it('adopts the board named by the route and moves the page selector', async () => {
    const { wrapper, fetchRankings } = mountLeaderboard(undefined, {
      'pve/scav/kills': 3,
    });
    await flushPromises();
    await nextTick();
    routeOptions().onRouteToStore({
      mode: 'pve',
      side: 'scav',
      stat: 'kills',
      order: 'desc',
      page: 2,
    });
    await flushPromises();
    const table = wrapper.getComponent(LeaderboardTable);
    expect(table.props('mode')).toBe('pve');
    expect(table.props('metric')).toBe('kills');
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pve/scav/kills/2.json`,
      expect.anything()
    );
  });
  it('falls back to a published board when the link names one this snapshot dropped', async () => {
    const { wrapper, fetchRankings } = mountLeaderboard(undefined, { 'pvp/pmc/kd': 1 });
    await flushPromises();
    routeOptions().onRouteToStore({
      mode: 'pvp',
      side: 'total',
      stat: 'xp',
      order: 'asc',
      page: 1,
    });
    await flushPromises();
    const table = wrapper.getComponent(LeaderboardTable);
    expect(table.props('mode')).toBe('pvp');
    expect(table.props('metric')).toBe('kd');
    expect(table.props('sortOrder')).toBe('desc');
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pvp/pmc/kd/1.json`,
      expect.anything()
    );
  });
  it('publishes the selected board back to the route', async () => {
    const { wrapper } = mountLeaderboard(undefined, { 'pvp/scav/raids': 2 });
    await flushPromises();
    await wrapper.get('[data-testid="leaderboard-side-scav"]').trigger('click');
    await flushPromises();
    expect(routeOptions().onStoreToRoute()).toMatchObject({
      mode: 'pvp',
      side: 'scav',
      stat: 'raids',
      order: 'desc',
      page: 1,
    });
  });
});
