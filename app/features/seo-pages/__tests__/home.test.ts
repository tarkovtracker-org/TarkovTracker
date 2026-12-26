import { mountSuspended } from '@nuxt/test-utils/runtime';
import { expect, it } from 'vitest';
import Home from '@/features/seo-pages/index.vue';
it('leads with the heading and keeps the description below the dashboard in static HTML', async () => {
  const wrapper = await mountSuspended(Home, {
    global: {
      stubs: {
        ClientOnly: { template: '<div data-client-only><slot /></div>' },
        HomePage: { template: '<div><slot name="header" /><div data-tracker /></div>' },
      },
    },
  });
  expect(wrapper.findAll('h1, p, [data-tracker]').map((node) => node.element.tagName)).toEqual([
    'H1',
    'DIV',
    'P',
  ]);
  expect(wrapper.get('p').text()).toContain('Track Escape from Tarkov tasks');
  expect(wrapper.find('[data-client-only] p').exists()).toBe(false);
});
