// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import TermsOfServicePage from '@/pages/terms-of-service.vue';
mockNuxtImport('useRoute', () => () => ({ meta: { usesWindowScroll: true } }));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
describe('terms of service page', () => {
  it.each([
    [false, 'smooth'],
    [true, 'auto'],
  ])(
    'opens a section from the contents, with reduced motion %s using %s scrolling',
    async (matches, behavior) => {
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches }));
      const wrapper = mount(TermsOfServicePage, {
        attachTo: document.body,
        global: {
          stubs: {
            AccountRetentionPolicy: true,
            ClientOnly: true,
            PageHeader: true,
            UButton: true,
            UCard: { template: '<div><slot /></div>' },
            UPopover: true,
          },
        },
      });
      onTestFinished(() => {
        wrapper.unmount();
        vi.unstubAllGlobals();
      });
      const scrollIntoView = vi.fn();
      wrapper.get('#privacy').element.scrollIntoView = scrollIntoView;
      const entry = wrapper
        .findAll('nav button')
        .find((button) => button.text().startsWith('7. Privacy'));
      await entry!.trigger('click');
      expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ behavior, block: 'start' });
      expect(entry!.attributes('aria-current')).toBe('true');
    }
  );
});
