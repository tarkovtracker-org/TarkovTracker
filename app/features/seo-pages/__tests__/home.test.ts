import { mountSuspended } from '@nuxt/test-utils/runtime';
import { expect, it, vi } from 'vitest';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import Home from '@/features/seo-pages/index.vue';
vi.mock('@/pages/index.vue', () => ({
  default: { template: '<div><slot name="header" /><div data-tracker /></div>' },
}));
it('places the description after the dashboard', async () => {
  const wrapper = await mountSuspended(Home, {
    global: { stubs: { ClientOnly: { template: '<div data-client-only><slot /></div>' } } },
  });
  expect(wrapper.findAll('h1, p, [data-tracker]').map((node) => node.element.tagName)).toEqual([
    'H1',
    'DIV',
    'P',
  ]);
  expect(wrapper.find('[data-client-only] p').exists()).toBe(false);
});
it('server-renders the heading and description without the dashboard', async () => {
  const app = createSSRApp(Home);
  app.config.globalProperties.$t = ((key: string) => key) as typeof app.config.globalProperties.$t;
  const html = await renderToString(app);
  expect(html).toMatch(/<h1[^>]*>seo\.routes\.home\.heading<\/h1>/);
  expect(html).toMatch(/<p[^>]*>\s*seo\.routes\.home\.description\s*<\/p>/);
  expect(html).not.toContain('data-tracker');
});
