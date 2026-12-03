// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LeaderboardTable from '@/features/leaderboards/LeaderboardTable.vue';
import { defaultPlayerSocialLinks } from '@/features/leaderboards/socialLinks';
import LeaderboardsPage from '@/pages/leaderboards.vue';
import type { LeaderboardManifest } from '@/features/leaderboards/types';
const baseUrl = 'https://leaderboards.example';
mockNuxtImport('useRuntimeConfig', () => () => ({ public: { leaderboardBaseUrl: baseUrl } }));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ locale: { value: 'en' }, t: (key: string) => key }),
}));
afterEach(() => vi.unstubAllGlobals());
const version = 'abcdef123456abcdef123456';
const snapshot = `${baseUrl}/snapshots/${version}`;
const rows = [{ id: 1448970, name: 'Glorious', rank: 1, updated: 0, value: 5 }];
function mountLeaderboard(
  loadChannels: () => Promise<unknown> = async () => ({}),
  pages: LeaderboardManifest['pages'] = { 'pvp/pmc/kd': 1 },
  rankingsByPage: Record<string, typeof rows> = {}
) {
  const total = { indexed: 1, ingested: 1 };
  const manifest = {
    schema: 1,
    version,
    published: 0,
    totals: { pvp: total, pve: total, seasonal: total },
    pages,
  };
  const fetchRankings = vi.fn(async (url: string) => {
    if (url === `${baseUrl}/twitch-channels.json`) return loadChannels();
    if (url === `${baseUrl}/manifest.json`) return manifest;
    if (url.startsWith(`${snapshot}/`))
      return rankingsByPage[url.slice(snapshot.length + 1)] ?? rows;
    throw new Error(`Unexpected leaderboard request to ${url}`);
  });
  vi.stubGlobal('$fetch', fetchRankings);
  const wrapper = mount(LeaderboardsPage, {
    global: {
      stubs: {
        PageHeader: true,
        UContainer: { template: '<main><slot /></main>' },
        UButton: { template: '<button><slot /></button>' },
        UIcon: true,
      },
    },
  });
  return { wrapper, fetchRankings };
}
describe('leaderboard Twitch channels', () => {
  it('renders rankings while the runtime mapping loads and replaces the bundled mapping', async () => {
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
  it('allows the runtime mapping to clear all links', async () => {
    const { wrapper } = mountLeaderboard(() => Promise.resolve({}));
    await flushPromises();
    expect(wrapper.getComponent(LeaderboardTable).props('socialLinks').size).toBe(0);
  });
  it.each([
    ['missing', () => Promise.reject(new Error('404'))],
    ['invalid', () => Promise.resolve({ 1448970: 'https://example.com' })],
  ] as const)('uses the bundled links when the runtime mapping is %s', async (_, loadChannels) => {
    const { wrapper } = mountLeaderboard(loadChannels);
    await flushPromises();
    expect(wrapper.getComponent(LeaderboardTable).props('socialLinks')).toEqual(
      defaultPlayerSocialLinks
    );
  });
});
describe('leaderboard player search', () => {
  it('finds players across pages by nickname or ID and keeps their board rank', async () => {
    const target = { id: 2456700, name: 'NightRaid', rank: 104, updated: 0, value: 4 };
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
    await flushPromises();
    expect(fetchRankings.mock.calls.flat()).toContain(secondPageUrl);
    expect(wrapper.getComponent(LeaderboardTable).props('rows')).toEqual([target]);
    const calls = fetchRankings.mock.calls.length;
    await search.setValue('2456700');
    expect(wrapper.getComponent(LeaderboardTable).props('rows')).toEqual([target]);
    expect(fetchRankings.mock.calls).toHaveLength(calls);
    await search.setValue('missing');
    expect(wrapper.get('[role="status"]').text()).toBe('page.leaderboards.search_empty');
    await search.setValue('');
    await flushPromises();
    expect(wrapper.getComponent(LeaderboardTable).props('rows')).toEqual(rows);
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
    await wrapper.get('button:last-child').trigger('click');
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pvp/pmc/kd/2.json`,
      expect.anything()
    );
    await wrapper.get('#leaderboard-order').setValue('asc');
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pvp/pmc/kd/asc/1.json`,
      expect.anything()
    );
    await wrapper.get('#leaderboard-character').setValue('total');
    await wrapper.get('#leaderboard-stat').setValue('pmc_kd');
    await flushPromises();
    expect(fetchRankings).toHaveBeenLastCalledWith(
      `${snapshot}/pvp/total/pmc_kd/asc/1.json`,
      expect.anything()
    );
    expect(wrapper.get('th[aria-sort="ascending"]').text()).toBe(
      'page.leaderboards.metrics.pmc_kd'
    );
    await wrapper.get('#leaderboard-mode').setValue('pve');
    await flushPromises();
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
    expect(wrapper.find('#leaderboard-order').exists()).toBe(false);
    expect(wrapper.find('option[value="total"]').exists()).toBe(false);
    expect(wrapper.find('option[value="pmc_kd"]').exists()).toBe(false);
  });
});
