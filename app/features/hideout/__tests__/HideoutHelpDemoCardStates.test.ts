import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HideoutHelpDemoCard from '@/features/hideout/HideoutHelpDemoCard.vue';
import { CARD_HIGHLIGHT_GRADIENTS } from '@/utils/cardHighlights';
import type { HideoutStation } from '@/types/tarkov';
const { metadataState } = await vi.hoisted(async () => {
  const { ref } = await import('vue');
  return { metadataState: { hideoutStations: ref<HideoutStation[]>([]) } };
});
const workbench: HideoutStation = {
  id: 'workbench',
  imageLink: '/workbench.png',
  levels: [
    {
      constructionTime: 0,
      crafts: [],
      id: 'workbench-level-1',
      itemRequirements: [
        {
          count: 2,
          id: 'req-relay',
          item: { iconLink: '/relay.webp', id: 'relay', name: 'Phase control relay' },
          quantity: 2,
        },
        {
          count: 1,
          id: 'req-toolset',
          item: { id: 'toolset', name: 'Toolset' },
          quantity: 1,
        },
        {
          count: 4,
          id: 'req-bolts',
          item: { id: 'bolts', image512pxLink: '/bolts-512.webp', name: 'Bolts' },
          quantity: 4,
        },
      ],
      level: 1,
      skillRequirements: [],
      stationLevelRequirements: [],
      traderRequirements: [],
    },
    {
      constructionTime: 0,
      crafts: [],
      id: 'workbench-level-2',
      itemRequirements: [
        {
          count: 3,
          id: 'req-bulb',
          item: { iconLink: '/bulb.webp', id: 'bulb', name: 'Light bulb' },
          quantity: 3,
        },
      ],
      level: 2,
      skillRequirements: [
        { id: 'skill-crafting', level: 2, name: 'Crafting', skill: { id: 'crafting', name: 'C' } },
      ],
      stationLevelRequirements: [
        { id: 'station-generator', level: 3, station: { id: 'generator', name: 'Generator' } },
        { id: 'station-vents', level: 1, station: { id: 'vents', name: 'Vents' } },
      ],
      traderRequirements: [
        { id: 'trader-mechanic', trader: { id: 'mechanic', name: 'Mechanic' }, value: 4 },
      ],
    },
  ],
  name: 'Workbench',
  normalizedName: 'workbench',
};
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => metadataState,
}));
vi.mock('@/utils/formatters', () => ({
  useLocaleNumberFormatter: () => (value: number) => `#${value}`,
}));
const translations: Record<string, string> = {
  'page.hideout.stationcard.level_not_ready': 'Not ready',
  'page.hideout.stationcard.max_level': 'Max station level reached',
  'page.hideout.stationcard.next_level': 'Requirements for next level',
  'page.hideout.stationcard.prerequisites': 'Prerequisites',
};
mockNuxtImport('useI18n', () => () => ({
  t: (key: string) => translations[key] ?? key,
}));
const stubs = {
  GameItem: { inheritAttrs: false, template: '<div data-stub="game-item" v-bind="$attrs" />' },
  UBadge: { template: '<span data-stub="badge"><slot /></span>' },
  UButton: {
    inheritAttrs: false,
    emits: ['click'],
    template:
      '<button data-stub="button" v-bind="$attrs" @click="$emit(\'click\')"><slot /></button>',
  },
  UIcon: { inheritAttrs: false, template: '<i data-stub="icon" v-bind="$attrs" />' },
  'i18n-t': {
    inheritAttrs: false,
    template:
      '<span data-stub="i18n-t" v-bind="$attrs"><slot name="level" />|<slot name="stationname" /><slot name="skillname" /><slot name="loyaltylevel" />|<slot name="tradername" /></span>',
  },
};
type DemoMode = 'available' | 'built' | 'locked' | 'maxed';
const mountCard = (mode: DemoMode, requirementComplete = false) =>
  mountSuspended(HideoutHelpDemoCard, {
    props: { mode, requirementComplete },
    global: { stubs },
  });
type CardWrapper = Awaited<ReturnType<typeof mountCard>>;
const helpTarget = (wrapper: CardWrapper, name: string) =>
  wrapper.find(`[data-help-target="hideout-help-demo-${name}"]`);
const primaryTile = (wrapper: CardWrapper) => helpTarget(wrapper, 'item');
const iconNames = (wrapper: CardWrapper, selector: string) =>
  wrapper
    .find(selector)
    .findAll('[data-stub="icon"]')
    .map((icon) => icon.attributes('name'));
const prerequisiteRows = (wrapper: CardWrapper) =>
  helpTarget(wrapper, 'prerequisites')
    .findAll('.text-xs.sm\\:text-sm')
    .map((row) => ({
      icon: row.find('[data-stub="icon"]').attributes('name'),
      keypath: row.find('[data-stub="i18n-t"]').attributes('keypath'),
      text: row.find('[data-stub="i18n-t"]').text(),
    }));
describe('HideoutHelpDemoCard demo states', () => {
  beforeEach(() => {
    metadataState.hideoutStations.value = [workbench];
  });
  it('renders the available state with an interactive, incomplete first requirement', async () => {
    const wrapper = await mountCard('available');
    const status = helpTarget(wrapper, 'status');
    expect(status.classes()).toEqual(
      expect.arrayContaining(['bg-success-500/20', 'border-success-500/50', 'text-success-400'])
    );
    expect(status.find('[data-stub="i18n-t"]').attributes()).toMatchObject({
      keypath: 'page.hideout.stationcard.level',
      plural: '0',
    });
    expect(wrapper.find('img').attributes()).toMatchObject({
      alt: 'Workbench',
      src: '/workbench.png',
    });
    expect(wrapper.find('span.shrink-0.rounded-br-lg').classes()).toContain('bg-gradient-to-br');
    expect(wrapper.find('span.shrink-0.rounded-br-lg').attributes('class')).toContain(
      CARD_HIGHLIGHT_GRADIENTS.success
    );
    expect(helpTarget(wrapper, 'requirements').text()).toContain('Requirements for next level');
    const tile = primaryTile(wrapper);
    expect(tile.element.tagName).toBe('BUTTON');
    expect(tile.attributes('disabled')).toBeUndefined();
    expect(tile.classes()).toEqual(
      expect.arrayContaining(['text-left', 'focus-visible:ring-2', 'focus-visible:outline-none'])
    );
    expect(tile.classes()).not.toContain('border-success-500/50');
    expect(tile.find('[data-stub="game-item"]').attributes()).toMatchObject({
      'icon-link': '/relay.webp',
      'item-id': 'relay',
      'item-name': 'Phase control relay',
      size: 'small',
    });
    expect(tile.findAll('.bg-success-500\\/40')).toHaveLength(0);
    const count = tile.find('.rounded.border.px-1');
    expect(count.text()).toBe('#0/#2');
    expect(count.classes()).toContain('text-surface-300');
    expect(helpTarget(wrapper, 'prerequisites').exists()).toBe(false);
    const build = helpTarget(wrapper, 'build');
    expect(build.attributes('disabled')).toBeUndefined();
    expect(build.find('[data-stub="i18n-t"]').attributes()).toMatchObject({
      keypath: 'page.hideout.stationcard.upgrade_button',
      plural: '1',
    });
    await tile.trigger('click');
    await build.trigger('click');
    expect(wrapper.emitted('toggleRequirement')).toHaveLength(1);
    expect(wrapper.emitted('build')).toHaveLength(1);
  });
  it('renders secondary requirement tiles with image fallbacks and multi-count badges', async () => {
    const wrapper = await mountCard('available');
    const grid = helpTarget(wrapper, 'requirements').find('.grid');
    const tiles = grid.findAll(':scope > *');
    expect(tiles.map((tile) => tile.element.tagName)).toEqual(['BUTTON', 'DIV', 'DIV']);
    expect(tiles.map((tile) => tile.text())).toEqual([
      '#0/#2Phase control relay',
      'Toolset',
      '#0/#4Bolts',
    ]);
    const [, toolset, bolts] = tiles;
    expect(toolset!.find('[data-stub="game-item"]').exists()).toBe(false);
    expect(toolset!.find('[data-stub="icon"]').attributes('name')).toBe('i-mdi-package-variant');
    expect(toolset!.find('.rounded.border.px-1').exists()).toBe(false);
    expect(bolts!.find('[data-stub="game-item"]').attributes('image512px-link')).toBe(
      '/bolts-512.webp'
    );
    expect(bolts!.find('.rounded.border.px-1').classes()).toContain('text-surface-300');
    expect(bolts!.classes()).not.toContain('text-left');
  });
  it('marks the first requirement complete when the demo requirement is checked', async () => {
    const wrapper = await mountCard('available', true);
    const tile = primaryTile(wrapper);
    expect(tile.classes()).toEqual(
      expect.arrayContaining(['border-success-500/50', 'bg-success-900/20', 'focus-visible:ring-2'])
    );
    expect(iconNames(wrapper, '[data-help-target="hideout-help-demo-item"]')).toEqual([
      'i-mdi-check-circle',
    ]);
    const count = tile.find('.rounded.border.px-1');
    expect(count.text()).toBe('#2/#2');
    expect(count.classes()).toContain('text-success-400');
  });
  it('renders the locked state with the prerequisite level and blocked actions', async () => {
    const wrapper = await mountCard('locked', true);
    const status = helpTarget(wrapper, 'status');
    expect(status.text()).toBe('Not ready');
    expect(status.classes()).toEqual(
      expect.arrayContaining(['border-locked-500/50', 'bg-locked-500/20', 'text-locked-400'])
    );
    expect(wrapper.find('span.shrink-0.rounded-br-lg').attributes('class')).toContain(
      CARD_HIGHLIGHT_GRADIENTS.locked
    );
    const tile = primaryTile(wrapper);
    expect(tile.text()).toContain('Light bulb');
    expect(tile.attributes('disabled')).toBeDefined();
    expect(tile.classes()).not.toContain('focus-visible:ring-2');
    expect(tile.classes()).not.toContain('border-success-500/50');
    expect(tile.find('.rounded.border.px-1').text()).toBe('#0/#3');
    expect(helpTarget(wrapper, 'prerequisites').text()).toContain('Prerequisites');
    expect(prerequisiteRows(wrapper)).toEqual([
      {
        icon: 'i-mdi-home',
        keypath: 'page.hideout.stationcard.requirements.station',
        text: '3|Generator|',
      },
      {
        icon: 'i-mdi-home',
        keypath: 'page.hideout.stationcard.requirements.station',
        text: '1|Vents|',
      },
      {
        icon: 'i-mdi-star',
        keypath: 'page.hideout.stationcard.requirements.skill',
        text: '2|Crafting|',
      },
      {
        icon: 'i-mdi-account-tie',
        keypath: 'page.hideout.stationcard.requirements.trader',
        text: '|4|Mechanic',
      },
    ]);
    const build = helpTarget(wrapper, 'build');
    expect(build.attributes('disabled')).toBeDefined();
    expect(build.find('[data-stub="i18n-t"]').attributes('plural')).toBe('2');
  });
  it('renders the built state with a completion footer instead of the build action', async () => {
    const wrapper = await mountCard('built', true);
    expect(helpTarget(wrapper, 'status').find('[data-stub="i18n-t"]').attributes('plural')).toBe(
      '1'
    );
    const tile = primaryTile(wrapper);
    expect(tile.attributes('disabled')).toBeDefined();
    expect(tile.classes()).toContain('border-success-500/50');
    expect(tile.classes()).not.toContain('focus-visible:ring-2');
    expect(helpTarget(wrapper, 'build').exists()).toBe(false);
    expect(wrapper.find('.bg-success-950\\/30').text()).toBe('Upgrade complete');
  });
  it('renders the maxed state without status badge, requirements, or footer actions', async () => {
    const wrapper = await mountCard('maxed');
    expect(helpTarget(wrapper, 'status').exists()).toBe(false);
    expect(helpTarget(wrapper, 'requirements').exists()).toBe(false);
    expect(helpTarget(wrapper, 'build').exists()).toBe(false);
    expect(wrapper.find('.bg-success-950\\/30').exists()).toBe(false);
    expect(wrapper.text()).toContain('Max station level reached');
    expect(wrapper.find('span.shrink-0.rounded-br-lg').attributes('class')).toContain(
      CARD_HIGHLIGHT_GRADIENTS.primary
    );
  });
  it('falls back to the built-in workbench demo without hideout metadata', async () => {
    metadataState.hideoutStations.value = [];
    const wrapper = await mountCard('locked');
    expect(wrapper.find('img').exists()).toBe(false);
    expect(iconNames(wrapper, 'span.shrink-0.rounded-br-lg')).toEqual(['i-mdi-hammer-screwdriver']);
    const tile = primaryTile(wrapper);
    expect(tile.text()).toContain('Light bulb');
    expect(tile.find('[data-stub="game-item"]').exists()).toBe(false);
    expect(prerequisiteRows(wrapper).map((row) => row.text)).toEqual([
      '2|Generator|',
      '2|Crafting|',
      '|2|Mechanic',
    ]);
  });
});
