// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import ContributorPreview from '@/features/credits/ContributorPreview.vue';
import type { CreditMember } from '@/features/credits/types';
const contributors = ref<CreditMember[]>([]);
const pending = ref(false);
const showError = ref(false);
vi.mock('@/features/credits/useContributors', () => ({
  useContributors: () => ({ contributors, pending, showError }),
}));
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>, choice?: number) =>
      params?.count == null
        ? key
        : `${params.count} ${choice === 1 ? 'contributor' : 'contributors'}`,
  }),
}));
const makeContributors = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    name: `Contributor${index}`,
    avatar: `https://avatars.githubusercontent.com/u/${index}`,
    link: `https://github.com/Contributor${index}`,
  }));
const mountPreview = () =>
  mount(ContributorPreview, {
    global: {
      stubs: {
        NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        UAvatar: { props: ['src', 'text'], template: '<span :data-src="src">{{ text }}</span>' },
        UIcon: true,
      },
    },
  });
describe('ContributorPreview', () => {
  beforeEach(() => {
    contributors.value = [];
    pending.value = false;
    showError.value = false;
  });
  it('shows at most six accessible profile links and the full contributor count', () => {
    contributors.value = makeContributors(12);
    const wrapper = mountPreview();
    const avatars = wrapper.findAll('li a');
    expect(avatars).toHaveLength(6);
    expect(avatars[0]?.attributes()).toMatchObject({
      href: 'https://github.com/Contributor0',
      title: 'Contributor0',
      target: '_blank',
      rel: 'noopener noreferrer',
    });
    expect(avatars[0]?.text()).toContain('Contributor0');
    expect(avatars[0]?.get('[data-src]').attributes('data-src')).toBe(
      'https://avatars.githubusercontent.com/u/0'
    );
    expect(avatars[5]?.attributes('href')).toBe('https://github.com/Contributor5');
    expect(wrapper.get('a[href="/credits"]').text()).toContain('12 contributors');
    expect(wrapper.get('a[href="/credits"]').text()).toContain('footer.view_all_contributors');
  });
  it('uses the singular count and a readable avatar fallback', () => {
    contributors.value = [{ name: 'Ada', link: 'https://github.com/Ada' }];
    const wrapper = mountPreview();
    expect(wrapper.findAll('li')).toHaveLength(1);
    expect(wrapper.get('li a').text()).toContain('Ada');
    expect(wrapper.get('li a span').text()).toBe('Ad');
    expect(wrapper.get('a[href="/credits"]').text()).toContain('1 contributor');
  });
  it('keeps the credits link for empty, loading and failed data without showing false counts', async () => {
    const wrapper = mountPreview();
    expect(wrapper.find('ul').exists()).toBe(false);
    expect(wrapper.get('a[href="/credits"]').text()).toBe('footer.view_all_contributors');
    contributors.value = makeContributors(3);
    pending.value = true;
    await wrapper.vm.$nextTick();
    expect(wrapper.find('ul').exists()).toBe(false);
    pending.value = false;
    showError.value = true;
    await wrapper.vm.$nextTick();
    expect(wrapper.find('ul').exists()).toBe(false);
    expect(wrapper.get('a[href="/credits"]').text()).toBe('footer.view_all_contributors');
    showError.value = false;
    await wrapper.vm.$nextTick();
    expect(wrapper.findAll('li')).toHaveLength(3);
  });
});
