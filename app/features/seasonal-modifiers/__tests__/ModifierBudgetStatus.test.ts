import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import ModifierBudgetStatus from '@/features/seasonal-modifiers/ModifierBudgetStatus.vue';
import en from '@/locales/en.json';
const perk = { id: 'p', name: 'Lucky', effect: '', category: 'general', netCost: 3 } as const;
function show(net: number, empty = false, conflicted = false) {
  const additions = net < 0 ? [perk] : [];
  return mount(ModifierBudgetStatus, {
    props: { net, empty, conflicted, suggestion: { closest: 0, additions } },
    global: {
      plugins: [createI18n<false>({ legacy: false, locale: 'en', messages: { en } as never })],
      stubs: {
        UIcon: true,
        UPopover: { template: '<div><slot /><slot name="content" :close="() => {}" /></div>' },
        UButton: {
          props: ['label'],
          template: '<button data-testid="apply">{{ label }}</button>',
        },
      },
    },
  });
}
describe('modifier budget status', () => {
  it('separates unspent, balanced, over-budget and empty builds', () => {
    expect(show(-3).get('[role=status]').text()).toBe(
      'Your build is valid, but 3 points are unspent'
    );
    expect(show(-1).get('[role=status]').text()).toBe(
      'Your build is valid, but 1 point is unspent'
    );
    expect(show(0).get('[role=status]').text()).toBe('Balanced at zero');
    expect(show(0, true).get('[role=status]').text()).toBe('No picks yet');
    expect(show(2).get('[role=status]').text()).toBe('Over budget by 2 points');
  });
  it('never calls a build with incompatible picks valid or balanced', () => {
    for (const net of [-3, 0, 2]) {
      expect(show(net, false, true).get('[role=status]').text()).toBe('Incompatible picks');
    }
  });
  it('offers the picks that use the unspent points', async () => {
    const status = show(-3);
    expect(status.text()).toContain('Valid · 3 unspent');
    expect(status.text()).toContain('Lucky (-3)');
    await status.get('[data-testid=apply]').trigger('click');
    expect(status.emitted('apply')).toHaveLength(1);
    expect(show(0).find('[data-testid=apply]').exists()).toBe(false);
  });
});
