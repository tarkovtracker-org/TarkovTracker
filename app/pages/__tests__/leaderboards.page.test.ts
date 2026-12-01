// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LeaderboardTable from '@/features/leaderboards/LeaderboardTable.vue';
import { defaultPlayerSocialLinks } from '@/features/leaderboards/socialLinks';
import LeaderboardsPage from '@/pages/leaderboards.vue';
const baseUrl = 'https://leaderboards.example';
mockNuxtImport('useRuntimeConfig', () => () => ({ public: { leaderboardBaseUrl: baseUrl } }));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ locale: { value: 'en' }, t: (key: string) => key }),
}));
afterEach(() => vi.unstubAllGlobals());
const version = 'abcdef123456abcdef123456';
const rows = [{ id: 1448970, name: 'Glorious', rank: 1, updated: 0, value: 5 }];
function mountLeaderboard(loadChannels: () => Promise<unknown>) {
  const total = { indexed: 1, ingested: 1 };
  const manifest = {
    schema: 1,
    version,
    published: 0,
    totals: { pvp: total, pve: total, seasonal: total },
    pages: { 'pvp/pmc/kd': 1 },
  };
  const responses = new Map<string, unknown>([
    [`${baseUrl}/manifest.json`, manifest],
    [`${baseUrl}/snapshots/${version}/pvp/pmc/kd/1.json`, rows],
  ]);
  vi.stubGlobal(
    '$fetch',
    vi.fn(async (url: string) =>
      url === `${baseUrl}/twitch-channels.json` ? loadChannels() : responses.get(url)
    )
  );
  return shallowMount(LeaderboardsPage, { global: { renderStubDefaultSlot: true } });
}
describe('leaderboard Twitch channels', () => {
  it('renders rankings while the runtime mapping loads and replaces the bundled mapping', async () => {
    const channels = Promise.withResolvers<unknown>();
    const wrapper = mountLeaderboard(() => channels.promise);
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
    const wrapper = mountLeaderboard(() => Promise.resolve({}));
    await flushPromises();
    expect(wrapper.getComponent(LeaderboardTable).props('socialLinks').size).toBe(0);
  });
  it.each([
    ['missing', () => Promise.reject(new Error('404'))],
    ['invalid', () => Promise.resolve({ 1448970: 'https://example.com' })],
  ] as const)('uses the bundled links when the runtime mapping is %s', async (_, loadChannels) => {
    const wrapper = mountLeaderboard(loadChannels);
    await flushPromises();
    expect(wrapper.getComponent(LeaderboardTable).props('socialLinks')).toEqual(
      defaultPlayerSocialLinks
    );
  });
});
