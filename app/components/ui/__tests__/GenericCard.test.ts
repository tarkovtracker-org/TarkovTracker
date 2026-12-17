import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import GenericCard from '@/components/ui/GenericCard.vue';
import { CARD_HIGHLIGHT_GRADIENTS } from '@/utils/cardHighlights';
type CardProps = InstanceType<typeof GenericCard>['$props'];
type CardSlots = Record<string, string | (() => ReturnType<typeof h>[])>;
const mountCard = (props: CardProps = {}, slots: CardSlots = {}) =>
  mount(GenericCard, {
    props,
    slots,
    global: { stubs: { NuxtImg: true, UIcon: true } },
  });
const DIVIDER = 'div.border-surface-700.mx-4.border-b';
const MEDIA = 'span.rounded-br-lg';
const RIGHT_SIDE = 'div.max-w-full.text-right';
describe('GenericCard', () => {
  it('renders only the provided content and footer sections without a header', () => {
    const wrapper = mountCard({}, { content: 'Body', footer: 'Foot' });
    expect(wrapper.find('header').exists()).toBe(false);
    expect(wrapper.get('section').text()).toBe('Body');
    expect(wrapper.get('footer').text()).toBe('Foot');
    expect(wrapper.find(DIVIDER).exists()).toBe(false);
    expect(mountCard().find('section').exists()).toBe(false);
    expect(mountCard().find('footer').exists()).toBe(false);
  });
  it('applies card, content and footer classes', () => {
    const wrapper = mountCard(
      { cardClass: 'custom-card', contentClasses: 'body-x', footerClasses: 'foot-x' },
      { content: 'Body', footer: 'Foot' }
    );
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['h-full', 'custom-card']));
    expect(wrapper.get('section').classes()).toContain('body-x');
    expect(wrapper.get('footer').classes()).toContain('foot-x');
    expect(mountCard({ fillHeight: false }).classes()).not.toContain('h-full');
  });
  it('renders a title-only header without media or a right side', () => {
    const wrapper = mountCard(
      { title: 'Card title', titleClasses: 'title-x', headerClasses: 'header-x' },
      { content: 'Body' }
    );
    const header = wrapper.get('header');
    expect(header.get('div.text-xl').classes()).toContain('header-x');
    expect(header.get('span.leading-6').text()).toBe('Card title');
    expect(header.get('span.leading-6').classes()).toContain('title-x');
    expect(header.find(MEDIA).exists()).toBe(false);
    expect(header.find(RIGHT_SIDE).exists()).toBe(false);
    expect(header.find(DIVIDER).exists()).toBe(true);
  });
  it('shows the header divider only when enabled and followed by content or a footer', () => {
    expect(mountCard({ title: 'T' }).find(DIVIDER).exists()).toBe(false);
    expect(mountCard({ title: 'T' }, { footer: 'Foot' }).find(DIVIDER).exists()).toBe(true);
    expect(
      mountCard({ title: 'T', showDivider: false }, { content: 'Body' }).find(DIVIDER).exists()
    ).toBe(false);
  });
  it.each([
    ['mdi-star', 'i-mdi-star'],
    ['i-lucide-star', 'i-lucide-star'],
  ])('maps the %s icon to the %s icon name', (icon, name) => {
    const wrapper = mountCard({ icon });
    expect(wrapper.find('div.text-xl').exists()).toBe(true);
    expect(wrapper.get('u-icon-stub').attributes('name')).toBe(name);
    expect(wrapper.find('nuxt-img-stub').exists()).toBe(false);
    expect(wrapper.find('span.leading-6').exists()).toBe(false);
  });
  it.each([
    [{}, 'text-white'],
    [{ iconColor: 'info', highlightColor: 'info' }, 'text-white'],
    [{ iconColor: 'info' }, 'text-info-400'],
    [{ iconColor: 'surface', highlightColor: 'primary' }, 'text-surface-200'],
  ] as const)('colors the icon from %o with %s', (colors, colorClass) => {
    const icon = mountCard({ icon: 'mdi-star', ...colors }).get('u-icon-stub');
    expect(icon.classes()).toEqual(expect.arrayContaining([colorClass, 'h-6', 'w-6']));
  });
  it('uses the highlight gradient for the media badge and falls back to accent', () => {
    const media = (props: CardProps) => mountCard({ icon: 'mdi-star', ...props }).get(MEDIA);
    expect(media({}).classes()).toEqual(
      expect.arrayContaining(CARD_HIGHLIGHT_GRADIENTS.accent.split(' '))
    );
    expect(media({ highlightColor: 'success' }).classes()).toEqual(
      expect.arrayContaining(CARD_HIGHLIGHT_GRADIENTS.success.split(' '))
    );
    expect(media({ highlightColor: 'unknown' as CardProps['highlightColor'] }).classes()).toEqual(
      expect.arrayContaining(CARD_HIGHLIGHT_GRADIENTS.accent.split(' '))
    );
  });
  it('prefers the avatar image over the icon and uses the title as alt text', () => {
    const wrapper = mountCard({
      avatar: '/avatar.webp',
      avatarClass: 'avatar-x',
      avatarHeight: 32,
      icon: 'mdi-star',
      title: 'Prapor',
    });
    const image = wrapper.get('nuxt-img-stub');
    expect(image.attributes()).toMatchObject({
      alt: 'Prapor',
      height: '32',
      src: '/avatar.webp',
      width: '32',
    });
    expect(image.classes()).toEqual(['block', 'pt-0', 'avatar-x']);
    expect(wrapper.find('u-icon-stub').exists()).toBe(false);
  });
  it('renders an avatar-only header with an empty alt text', () => {
    const wrapper = mountCard({ avatar: '/avatar.webp' });
    expect(wrapper.find('header').exists()).toBe(true);
    expect(wrapper.find('div.text-xl').exists()).toBe(false);
    expect(wrapper.find('nuxt-img-stub').exists()).toBe(false);
    const withIcon = mountCard({ avatar: '/avatar.webp', icon: 'mdi-star' });
    expect(withIcon.get('nuxt-img-stub').attributes('alt')).toBe('');
    expect(withIcon.get('nuxt-img-stub').attributes('height')).toBe('50');
  });
  it('renders the subtitle or the title-right slot on the right side', () => {
    const subtitle = mountCard({ title: 'T', subtitle: 'Sub' }).get(RIGHT_SIDE);
    expect(subtitle.get('span.text-xs').text()).toBe('Sub');
    const slotted = mountCard(
      { title: 'T', subtitle: 'Sub' },
      { 'title-right': '<b class="right-slot">Right</b>' }
    ).get(RIGHT_SIDE);
    expect(slotted.find('b.right-slot').exists()).toBe(true);
    expect(slotted.text()).toBe('Right');
  });
  it('falls back to the subtitle when the title-right slot renders nothing', () => {
    const empty = () => [];
    expect(
      mountCard({ title: 'T', subtitle: 'Sub' }, { 'title-right': empty }).get(RIGHT_SIDE).text()
    ).toBe('Sub');
    const withoutSubtitle = mountCard({ title: 'T' }, { 'title-right': empty }).get(RIGHT_SIDE);
    expect(withoutSubtitle.find('span').exists()).toBe(false);
  });
  it('follows a conditionally provided title-right slot', async () => {
    const showRight = ref(true);
    const Parent = defineComponent({
      setup: () => () =>
        h(
          GenericCard,
          { title: 'T' },
          showRight.value ? { 'title-right': () => [h('i', 'Right')] } : {}
        ),
    });
    const wrapper = mount(Parent, { global: { stubs: { NuxtImg: true, UIcon: true } } });
    expect(wrapper.get(RIGHT_SIDE).text()).toBe('Right');
    showRight.value = false;
    await nextTick();
    expect(wrapper.find(RIGHT_SIDE).exists()).toBe(false);
  });
  it('replaces the default header with the header slot', () => {
    const wrapper = mountCard({ title: 'Ignored' }, { header: '<h2>Custom</h2>', content: 'Body' });
    const header = wrapper.get('header');
    expect(header.get('h2').text()).toBe('Custom');
    expect(header.find('div.text-xl').exists()).toBe(false);
    expect(header.find(DIVIDER).exists()).toBe(true);
    expect(mountCard({}, { header: '<h2>Only</h2>' }).find('header').exists()).toBe(true);
  });
});
