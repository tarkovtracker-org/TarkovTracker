// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { assert, describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';
import ResourceCard from '@/features/resources/ResourceCard.vue';
import en from '@/locales/en.json';
import { getResourceBySlug, type Resource } from '@/utils/resources/resourceData';
import { createTestLocaleMessages } from '#tests/test-helpers/i18nMessages';
const i18n = createI18n({ legacy: false, locale: 'en', messages: createTestLocaleMessages(en) });
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => i18n.global,
}));
const mountCard = (resource: Resource, showCategoryBadge = false) =>
  mount(ResourceCard, {
    props: { resource, showCategoryBadge },
    global: {
      stubs: {
        NuxtImg: { props: ['alt', 'src'], template: '<img :alt="alt" :src="src" />' },
        UButton: {
          props: ['href', 'label', 'to', 'trailingIcon', 'ariaLabel'],
          template: '<a :href="href || to" :aria-label="ariaLabel">{{ label }}</a>',
        },
        UBadge: {
          template: '<span><slot /></span>',
        },
        UDropdownMenu: {
          props: ['items'],
          template:
            '<div data-testid="more-menu"><slot /><div v-for="group in items" :key="group.length"><a v-for="item in group" :key="item.label" :href="item.href || item.to">{{ item.label }}</a></div></div>',
        },
        UIcon: { props: ['name'], template: '<i :data-icon="name" />' },
      },
    },
  });
describe('ResourceCard', () => {
  it('renders the Team Finder invite with the independent moderation notice below it', () => {
    const resource = getResourceBySlug('tarkov_team_finder');
    assert(resource);
    const wrapper = mountCard(resource, true);
    const link = wrapper.get('a[href="https://discord.gg/vhDQz3fawe"]');
    const notice = wrapper.get('#resource-disclaimer-tarkov_team_finder');
    expect(link.text()).toBe('Join Discord');
    expect(link.attributes()).toMatchObject({
      'aria-describedby': 'resource-disclaimer-tarkov_team_finder',
      rel: 'noopener noreferrer',
      target: '_blank',
    });
    expect(notice.text()).toContain('TarkovTracker does not run this Discord server.');
    expect(notice.text()).toContain('may remove members');
    expect(wrapper.get('article').element.lastElementChild).toBe(notice.element);
    expect(wrapper.findAll('a')).toHaveLength(1);
  });
  it('renders the translated internal planner action', () => {
    const resource = getResourceBySlug('seasonal_modifiers');
    assert(resource);
    const wrapper = mountCard(resource);
    const link = wrapper.get('a[href="/resources/seasonal-modifiers"]');
    expect(link.text()).toBe('Open planner');
  });
  it('renders a primary setup guide, one secondary link, and a more menu for extras', () => {
    const wrapper = mountCard({
      slug: 'ratscanner',
      logo: '/img/logos/ratscannerlogo.webp',
      category: 'companion_apps',
      hasGuide: true,
      guide: { steps: [1], tips: 1, faq: [1] },
      primaryAction: 'guide',
      keywords: ['scanner'],
      links: [
        { type: 'website', url: 'https://ratscanner.com' },
        { type: 'github', url: 'https://github.com/RatScanner/RatScanner' },
        { type: 'discord', url: 'https://discord.gg/VagecDrcsW' },
      ],
    });
    expect(wrapper.get('img').attributes()).toMatchObject({
      alt: 'RatScanner',
      src: '/img/logos/ratscannerlogo.webp',
    });
    expect(wrapper.text()).not.toContain('Desktop App');
    expect(wrapper.get('a[href="/resources/ratscanner"]').text()).toBe('Setup guide');
    expect(wrapper.get('a[href="https://ratscanner.com"]').text()).toBe('Open website');
    expect(wrapper.get('[data-testid="more-menu"]').text()).toContain('View source');
    expect(wrapper.get('[data-testid="more-menu"]').text()).toContain('Community support');
  });
  it('prioritizes API documentation and tucks tertiary links into More', () => {
    const wrapper = mountCard(
      {
        slug: 'tarkovdev',
        logo: '/img/logos/tarkovdevlogo.webp',
        category: 'data_and_apis',
        hasGuide: true,
        guide: { steps: [1], tips: 1, faq: [1] },
        primaryAction: 'api',
        keywords: ['api'],
        links: [
          { type: 'api', url: 'https://json.tarkov.dev/endpoints' },
          { type: 'website', url: 'https://tarkov.dev/' },
          { type: 'github', url: 'https://github.com/the-hideout' },
        ],
      },
      true
    );
    expect(wrapper.text()).toContain('Data Platform');
    expect(wrapper.get('a[href="https://json.tarkov.dev/endpoints"]').text()).toBe(
      'API documentation'
    );
    expect(wrapper.get('a[href="/resources/tarkovdev"]').text()).toBe('Read guide');
    expect(wrapper.get('[data-testid="more-menu"]').text()).toContain('Open website');
    expect(wrapper.get('[data-testid="more-menu"]').text()).toContain('View source');
  });
  it('renders the official guide badge and links only to the guide for first-party guides', () => {
    const wrapper = mountCard(
      {
        slug: 'tarkovtracker_org_vs_io',
        logo: '/img/logos/tarkovtrackerlogo-mini.webp',
        category: 'tarkovtracker_guides',
        hasGuide: true,
        guide: { steps: [], tips: 0, faq: [1, 2, 3, 4] },
        primaryAction: 'guide',
        keywords: ['io', 'org'],
        links: [],
      },
      true
    );
    expect(wrapper.text()).toContain('Official Guide');
    expect(wrapper.get('a[href="/resources/tarkovtracker_org_vs_io"]').text()).toBe('Read guide');
    expect(wrapper.find('[data-testid="more-menu"]').exists()).toBe(false);
  });
  it('renders a custom fallback icon and external primary action when configured', () => {
    const wrapper = mountCard({
      slug: 'cultistcircle',
      logo: null,
      icon: 'i-mdi-circle-double',
      category: 'calculators_and_reference',
      hasGuide: false,
      primaryAction: 'website',
      keywords: ['calculator'],
      links: [{ type: 'website', url: 'https://cultistcircle.com' }],
    });
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.find('a[href="/resources/cultistcircle"]').exists()).toBe(false);
    expect(wrapper.get('a[href="https://cultistcircle.com"]').text()).toBe('Open calculator');
    expect(wrapper.find('[data-testid="more-menu"]').exists()).toBe(false);
    expect(wrapper.find('i[data-icon="i-mdi-circle-double"]').exists()).toBe(true);
  });
});
