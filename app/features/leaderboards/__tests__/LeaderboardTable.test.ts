// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';
import LeaderboardTable from '@/features/leaderboards/LeaderboardTable.vue';
import { defaultPlayerSocialLinks } from '@/features/leaderboards/socialLinks';
import en from '@/locales/en.json';
import { buildTarkovDevProfileUrl } from '@/utils/tarkovDevProfileUrl';
import { createTestLocaleMessages } from '#tests/test-helpers/i18nMessages';
const i18n = createI18n({
  legacy: false,
  locale: 'en',
  messages: createTestLocaleMessages({ page: { leaderboards: en.page.leaderboards } }),
});
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => i18n.global,
}));
describe('LeaderboardTable social links', () => {
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'links Twitch channels by Tarkov player ID in %s',
    (mode) => {
      const wrapper = mount(LeaderboardTable, {
        props: {
          rows: [
            { id: 8045310, name: 'RenamedPlayer', rank: 1, updated: 0, value: 5 },
            { id: 405350, name: 'BiodecayTTV', rank: 2, updated: 0, value: 4 },
            { id: 1448970, name: 'Glorious', rank: 3, updated: 0, value: 3 },
            { id: 123, name: 'Alle', rank: 4, updated: 0, value: 2 },
          ],
          socialLinks: defaultPlayerSocialLinks,
          mode,
          metric: 'kd',
          sortOrder: 'desc',
          dateFormat: new Intl.DateTimeFormat('en'),
          formatValue: String,
        },
        global: { stubs: { UIcon: true } },
      });
      const playerRow = wrapper.get('tbody tr:first-child');
      expect(playerRow.get(`a[href="${buildTarkovDevProfileUrl(8045310, mode)}"]`).text()).toBe(
        'RenamedPlayer'
      );
      const twitch = playerRow.get('a[href="https://www.twitch.tv/alle"]');
      expect(twitch.text()).toBe('@alle');
      expect(twitch.attributes('aria-label')).toBe('Twitch @alle');
      expect(twitch.attributes('target')).toBe('_blank');
      expect(twitch.attributes('rel')).toBe('noopener noreferrer');
      const biodecay = wrapper.get(
        'tbody tr:nth-child(2) a[href="https://www.twitch.tv/biodecay"]'
      );
      expect(biodecay.text()).toBe('@biodecay');
      expect(biodecay.attributes('aria-label')).toBe('Twitch @biodecay');
      const glorious = wrapper.get(
        'tbody tr:nth-child(3) a[href="https://www.twitch.tv/glorious_e"]'
      );
      expect(glorious.text()).toBe('@Glorious_E');
      expect(wrapper.get('tbody tr:last-child').findAll('a')).toHaveLength(1);
    }
  );
});
