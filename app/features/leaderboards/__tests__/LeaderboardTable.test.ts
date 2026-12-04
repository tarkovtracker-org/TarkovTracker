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
const numberFormat = new Intl.NumberFormat('en');
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });
const mountTable = (props: Record<string, unknown> = {}) =>
  mount(LeaderboardTable, {
    props: {
      caption: 'PvP · PMC · K/D',
      rows: [],
      socialLinks: defaultPlayerSocialLinks,
      mode: 'pvp',
      metric: 'kd',
      metricLabel: 'K/D',
      sortOrder: 'desc',
      sortable: false,
      dateFormat,
      formatValue: String,
      state: 'ready',
      numberFormat,
      ...props,
    },
    global: {
      stubs: {
        UBadge: { template: '<span data-testid="badge"><slot /></span>' },
        UButton: {
          props: ['label', 'disabled'],
          emits: ['click'],
          template: '<button :disabled="disabled" @click="$emit(\'click\')">{{ label }}</button>',
        },
        UIcon: true,
        UTooltip: { template: '<span><slot /></span>' },
      },
    },
  });
describe('LeaderboardTable social links', () => {
  it.each(['pvp', 'pve', 'seasonal'] as const)(
    'links Twitch channels by Tarkov player ID in %s',
    (mode) => {
      const wrapper = mountTable({
        mode,
        rows: [
          { id: 8045310, name: 'RenamedPlayer', rank: 1, raids: 10, updated: 0, value: 5 },
          { id: 405350, name: 'BiodecayTTV', rank: 2, raids: 10, updated: 0, value: 4 },
          { id: 1448970, name: 'Glorious', rank: 3, raids: 10, updated: 0, value: 3 },
          { id: 123, name: 'Alle', rank: 4, raids: 10, updated: 0, value: 2 },
        ],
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
describe('LeaderboardTable presentation', () => {
  const rows = [
    { id: 1, name: 'VANHEE', rank: 1, raids: 673, updated: 0, value: 79.76 },
    { id: 2, name: 'Second', rank: 2, raids: 104, updated: 0, value: 78.47 },
    { id: 3, name: 'Third', rank: 3, raids: 90, updated: 0, value: 51.78 },
    { id: 4, name: 'Fourth', rank: 4, raids: 80, updated: 0, value: 39.04 },
  ];
  it('marks the top three ranks and leaves the rest plain', () => {
    const wrapper = mountTable({ rows });
    const rankCell = (rank: number) => wrapper.get(`tbody tr:nth-child(${rank}) td`);
    expect(rankCell(1).get('span').classes()).toContain('border-warning-500/40');
    expect(rankCell(2).get('span').classes()).toContain('border-surface-500/50');
    expect(rankCell(3).get('span').classes()).toContain('border-primary-500/40');
    expect(rankCell(4).get('span').classes()).toEqual(['text-muted', 'text-xs']);
  });
  it('shows the raid count and an external-link marker for every row', () => {
    const wrapper = mountTable({ rows });
    const firstRow = wrapper.get('tbody tr:first-child');
    expect(firstRow.text()).toContain('673');
    expect(firstRow.find('a [aria-hidden="true"]').exists()).toBe(true);
  });
  it('drops the raid column while comparing raids, because it repeats the value', () => {
    const wrapper = mountTable({ rows, metric: 'raids', metricLabel: 'Raids' });
    expect(wrapper.find('thead th[aria-label="Raids"]').exists()).toBe(false);
    // Rank, player, value, updated.
    expect(wrapper.get('thead tr').findAll('th')).toHaveLength(4);
    const firstRow = wrapper.get('tbody tr:first-child').text();
    expect(firstRow).toContain('79.76');
    expect(firstRow).not.toContain('673');
  });
  it('highlights the signed-in player with a "you" badge', () => {
    const wrapper = mountTable({ rows, ownPlayerId: 2 });
    const ownRow = wrapper.get('tbody tr:nth-child(2)');
    expect(ownRow.classes()).toContain('bg-primary-500/10');
    expect(ownRow.text()).toContain('You');
    expect(wrapper.get('tbody tr:first-child').classes()).not.toContain('bg-primary-500/10');
  });
  it('renders skeleton rows while loading and keeps the header in place', () => {
    const wrapper = mountTable({ state: 'loading' });
    expect(wrapper.findAll('tbody tr[aria-hidden="true"]').length).toBeGreaterThanOrEqual(10);
    expect(wrapper.get('thead').text()).toContain('Player');
  });
  it.each(['empty', 'error'] as const)('renders the %s notice inside the table', (state) => {
    const wrapper = mountTable({
      state,
      noticeTitle: 'Nothing here',
      noticeDescription: 'Try something else',
      noticeAction: state === 'error' ? 'Retry' : undefined,
    });
    const body = wrapper.get('tbody');
    expect(body.text()).toContain('Nothing here');
    expect(body.text()).toContain('Try something else');
    expect(body.findAll('button')).toHaveLength(state === 'error' ? 1 : 0);
    expect(body.get('td').attributes('colspan')).toBe('5');
  });
  it('offers a sort toggle only when the board is published in both orders', async () => {
    const wrapper = mountTable({ sortable: false, metricLabel: 'K/D (all kills)' });
    expect(wrapper.find('th button').exists()).toBe(false);
    expect(wrapper.get('th[aria-sort="descending"] span').attributes('title')).toBe(
      'Only the highest values are published for this stat.'
    );
    await wrapper.setProps({ sortable: true });
    const button = wrapper.get('th button');
    expect(button.attributes('aria-label')).toBe('Sort ascending');
    await button.trigger('click');
    expect(wrapper.emitted('toggleSort')).toHaveLength(1);
  });
});
