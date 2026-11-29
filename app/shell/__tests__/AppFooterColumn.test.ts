// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import AppFooterColumn from '@/shell/AppFooterColumn.vue';
const NuxtLinkStub = {
  props: ['to'],
  template: '<a :href="to"><slot /></a>',
};
describe('AppFooterColumn', () => {
  it('renders navigation links and actions with an accessible label', async () => {
    const onClick = vi.fn();
    const wrapper = mount(AppFooterColumn, {
      props: {
        title: 'Legal',
        items: [
          { label: 'Privacy', to: '/privacy' },
          { label: 'GitHub', href: 'https://github.com/tarkovtracker-org/TarkovTracker' },
          { label: 'Analytics preferences', onClick },
        ],
      },
      global: { stubs: { NuxtLink: NuxtLinkStub } },
    });
    expect(wrapper.get('nav').attributes('aria-label')).toBe('Legal');
    expect(wrapper.get('ul').classes()).toContain('list-disc');
    const links = wrapper.findAll('a');
    expect(links[0]?.attributes('href')).toBe('/privacy');
    expect(links[1]?.attributes('href')).toBe('https://github.com/tarkovtracker-org/TarkovTracker');
    expect(links[1]?.attributes('target')).toBe('_blank');
    expect(links[1]?.attributes('rel')).toBe('noopener noreferrer');
    await wrapper.get('button').trigger('click');
    expect(onClick).toHaveBeenCalledOnce();
  });
});
