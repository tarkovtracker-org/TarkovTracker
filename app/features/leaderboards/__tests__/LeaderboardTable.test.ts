// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import LeaderboardTable from '@/features/leaderboards/LeaderboardTable.vue';
import { buildTarkovDevProfileUrl } from '@/utils/tarkovDevProfileUrl';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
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
            { id: 123, name: 'Alle', rank: 3, updated: 0, value: 3 },
          ],
          mode,
          metric: 'kd',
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
      expect(wrapper.get('tbody tr:last-child').findAll('a')).toHaveLength(1);
    }
  );
});
