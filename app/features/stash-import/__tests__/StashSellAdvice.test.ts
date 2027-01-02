// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import StashSellAdvice from '@/features/stash-import/StashSellAdvice.vue';
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, count?: number) => `${key}:${count ?? ''}`,
}));
const global = {
  mocks: {
    $t: (key: string, values?: { count?: number; mode?: string; tasks?: string }) =>
      `${key}:${values?.count ?? values?.mode ?? values?.tasks ?? ''}`,
  },
  stubs: { UIcon: true, StashCellThumb: true, AppTooltip: { template: '<span><slot /></span>' } },
};
describe('sell view', () => {
  it('shows named, counted observations in an accessible read-only section', () => {
    const wrapper = mount(StashSellAdvice, {
      props: {
        ready: true,
        modeLabel: 'PvE',
        groups: [
          {
            itemId: 'item',
            name: 'Known item',
            shortName: 'Known',
            quantity: 3,
            cell: { key: 0, x: 0, y: 0, width: 65, height: 65 } as never,
          },
        ],
      },
      global,
    });
    expect(wrapper.get('section').attributes('aria-labelledby')).toBe(
      wrapper.get('h3').attributes('id')
    );
    expect(wrapper.get('[aria-label="Known item"]').text()).toBe('Known');
    expect(wrapper.text()).toContain('×3');
    expect(wrapper.find('[aria-label="stash_import.units:3"]').exists()).toBe(true);
    expect(wrapper.get('button').attributes('aria-label')).toBe('stash_import.sell_scope:PvE');
    expect(wrapper.text()).not.toContain('stash_import.sell_scope:PvE');
    expect(wrapper.findAll('input')).toHaveLength(0);
    expect(wrapper.emitted()).toEqual({});
    wrapper.unmount();
  });
  it('keeps nonessential results collapsed until requested', async () => {
    const wrapper = mount(StashSellAdvice, {
      props: {
        ready: true,
        modeLabel: 'PvP',
        collapsible: true,
        groups: [{ itemId: 'item', name: 'Known item', quantity: 3, cell: {} as never }],
      },
      global,
    });
    const toggle = wrapper.get('button[aria-expanded]');
    // The controlled list stays mounted so `aria-controls` always resolves.
    const list = wrapper.get(`[id="${toggle.attributes('aria-controls')}"]`);
    expect(list.attributes('style')).toContain('display: none');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    await toggle.trigger('click');
    expect(list.attributes('style') ?? '').not.toContain('display: none');
    expect(list.text()).toContain('Known item');
    expect(toggle.attributes('aria-expanded')).toBe('true');
    wrapper.unmount();
  });
  it('never displays a stale candidate list while requirement data is unavailable', () => {
    const wrapper = mount(StashSellAdvice, {
      props: {
        ready: false,
        modeLabel: 'PvP',
        groups: [{ itemId: 'item', name: 'Stale item', quantity: 1, cell: {} as never }],
      },
      global,
    });
    expect(wrapper.findAll('li')).toHaveLength(0);
    expect(wrapper.get('h3').text()).toContain('stash_import.sell_heading_pending');
    expect(wrapper.text()).not.toContain('Stale item');
    wrapper.unmount();
  });
  it('distinguishes no eligible items from unavailable requirements', async () => {
    const wrapper = mount(StashSellAdvice, {
      props: { ready: true, modeLabel: 'PvP', groups: [] },
      global,
    });
    expect(wrapper.text()).toContain('stash_import.sell_empty');
    await wrapper.setProps({ ready: false });
    expect(wrapper.text()).toContain('stash_import.sell_unavailable');
    expect(wrapper.text()).not.toContain('stash_import.sell_empty');
    await wrapper.setProps({ incompleteTasks: ['Unknown quest'] });
    expect(wrapper.text()).toContain('stash_import.sell_incomplete:1');
    expect(wrapper.text()).toContain('Unknown quest');
    wrapper.unmount();
  });
});
