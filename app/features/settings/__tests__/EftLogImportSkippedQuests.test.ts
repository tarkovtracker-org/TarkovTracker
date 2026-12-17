// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import EftLogImportSkippedQuests from '@/features/settings/EftLogImportSkippedQuests.vue';
import type { EftQuestImportEvent } from '@/utils/eft-logs/questParser';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
const event = (questId: string, occurredAt?: number): EftQuestImportEvent => ({
  eventKey: questId,
  mode: 'pvp',
  questId,
  status: 'completed',
  timestamp: null,
  ...(occurredAt === undefined ? {} : { occurredAt }),
});
const mountList = (events: EftQuestImportEvent[]) =>
  mount(EftLogImportSkippedQuests, {
    props: { events, taskName: (id: string) => `Task ${id}`, formatTime: () => 'dated' },
    global: { mocks: { $t: (key: string) => key } },
  });
describe('EftLogImportSkippedQuests', () => {
  it('labels undated skipped quests as unknown time and explains why they are skipped', () => {
    const wrapper = mountList([event('a', Date.UTC(2026, 11, 1)), event('b')]);
    const rows = wrapper.findAll('li');
    expect(rows[0]!.text()).toContain('dated');
    expect(rows[1]!.text()).toContain('settings.log_import.prestige_cutoff.unknown_time');
    expect(wrapper.find('[data-testid="skipped-unknown-time-hint"]').text()).toBe(
      'settings.log_import.prestige_cutoff.unknown_time_hint'
    );
  });
  it('omits the unknown time note when every skipped quest has a time', () => {
    const wrapper = mountList([event('a', Date.UTC(2026, 11, 1))]);
    expect(wrapper.find('[data-testid="skipped-unknown-time-hint"]').exists()).toBe(false);
  });
});
