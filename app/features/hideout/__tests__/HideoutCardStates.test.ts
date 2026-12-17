import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HideoutCard from '@/features/hideout/HideoutCard.vue';
import { CARD_HIGHLIGHT_GRADIENTS } from '@/utils/cardHighlights';
import type { HideoutLevel, HideoutStation } from '@/types/tarkov';
const { calls, state } = vi.hoisted(() => ({
  calls: [] as unknown[][],
  state: {
    gameEdition: 1,
    gameEditionData: [] as Array<{
      defaultCultistCircleLevel: number;
      defaultStashLevel: number;
      value: number;
    }>,
    hideoutLevels: {} as Record<string, { self: number }>,
    prereqsMet: true,
  },
}));
const record =
  (name: string) =>
  (...args: unknown[]) => {
    calls.push([name, ...args]);
  };
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (...args: unknown[]) => `t${JSON.stringify(args)}` }),
}));
vi.mock('@/composables/useAnalyticsEvents', () => ({
  useAnalyticsEvents: () => ({ trackEvent: record('trackEvent') }),
}));
vi.mock('@/composables/useHideoutStationStatus', () => ({
  useHideoutStationStatus: () => ({ arePrereqsMet: () => state.prereqsMet }),
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({
    get gameEditionData() {
      return state.gameEditionData;
    },
    get hideoutLevels() {
      return state.hideoutLevels;
    },
  }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({
    getCurrentGameMode: () => 'pvp',
    getGameEdition: () => state.gameEdition,
    setHideoutModuleComplete: record('setHideoutModuleComplete'),
    setHideoutModuleUncomplete: record('setHideoutModuleUncomplete'),
    setHideoutPartComplete: record('setHideoutPartComplete'),
    setHideoutPartUncomplete: record('setHideoutPartUncomplete'),
  }),
}));
mockNuxtImport('useToast', () => () => ({ add: record('toast') }));
const level = (stationId: string, value: number, overrides: Partial<HideoutLevel> = {}) => ({
  constructionTime: 0,
  crafts: [],
  id: `${stationId}-${value}`,
  itemRequirements: [
    { count: 2, id: `${stationId}-${value}-a`, item: { id: 'a', name: 'A' }, quantity: 2 },
    { count: 1, id: `${stationId}-${value}-b`, item: { id: 'b', name: 'B' }, quantity: 1 },
  ],
  level: value,
  skillRequirements: [],
  stationLevelRequirements: [],
  traderRequirements: [],
  ...overrides,
});
const station = (normalizedName: string, levels = 2): HideoutStation => ({
  id: normalizedName,
  imageLink: `/${normalizedName}.png`,
  levels: Array.from({ length: levels }, (_, index) => level(normalizedName, index + 1)),
  name: normalizedName.toUpperCase(),
  normalizedName,
});
const stubs = {
  GenericCard: {
    inheritAttrs: false,
    template:
      '<div data-stub="card" v-bind="$attrs"><slot name="header" /><slot name="content" /><slot name="footer" /></div>',
  },
  HideoutPrerequisites: {
    props: ['level'],
    template: '<div data-stub="prerequisites" :data-level="level.id" />',
  },
  HideoutRequirement: {
    props: ['requirement', 'inline', 'stationId', 'level'],
    template:
      '<div data-stub="requirement" :data-id="requirement.id" :data-inline="String(inline)" :data-station="stationId" :data-level="level" />',
  },
  UButton: {
    inheritAttrs: false,
    emits: ['click'],
    template:
      '<button data-stub="button" v-bind="$attrs" @click="$emit(\'click\')"><slot /></button>',
  },
  UIcon: { inheritAttrs: false, template: '<i data-stub="icon" v-bind="$attrs" />' },
  'i18n-t': {
    inheritAttrs: false,
    template: '<span data-stub="i18n-t" v-bind="$attrs"><slot name="level" /></span>',
  },
};
type CardProps = {
  station: HideoutStation;
  inlineMaterials?: boolean;
  highlighted?: boolean;
  highlightModuleId?: string | null;
};
const mountCard = (props: CardProps) =>
  mountSuspended(HideoutCard, {
    props,
    global: { stubs, mocks: { $t: (key: string) => `$t(${key})` } },
  });
type CardWrapper = Awaited<ReturnType<typeof mountCard>>;
const buttons = (wrapper: CardWrapper) => wrapper.findAll('[data-stub="button"]');
const footerButtons = (wrapper: CardWrapper) =>
  wrapper.findAll('.p-1\\.5 [data-stub="button"]').map((button) => button.text());
const badge = (wrapper: CardWrapper) => wrapper.find('.rounded-md.border.px-2.leading-none');
const requirementsBlock = (wrapper: CardWrapper) =>
  wrapper.find('.bg-surface-800.relative.rounded-lg');
describe('HideoutCard station states', () => {
  beforeEach(() => {
    calls.length = 0;
    state.gameEdition = 1;
    state.gameEditionData = [];
    state.hideoutLevels = {};
    state.prereqsMet = true;
  });
  it('shows the ready badge, requirement grid and upgrade action for the next level', async () => {
    state.hideoutLevels = { workbench: { self: 0 } };
    const wrapper = await mountCard({ station: station('workbench') });
    expect(wrapper.find('[data-stub="card"]').attributes()).toMatchObject({
      id: 'station-workbench',
      'fill-height': 'true',
      'highlight-color': 'success',
    });
    expect(wrapper.find('span.rounded-br-lg').attributes('class')).toContain(
      CARD_HIGHLIGHT_GRADIENTS.success
    );
    expect(badge(wrapper).classes()).toEqual(
      expect.arrayContaining(['bg-success-500/20', 'border-success-500/50', 'text-success-400'])
    );
    expect(badge(wrapper).text()).toBe(
      't["page.hideout.stationcard.level",{"level":0,"count":0},0]'
    );
    expect(requirementsBlock(wrapper).text()).toContain('$t(page.hideout.stationcard.next_level)');
    const grid = requirementsBlock(wrapper).find('.grid');
    expect(grid.classes()).toEqual(
      expect.arrayContaining([
        'mb-2.5',
        'gap-2',
        'grid-cols-[repeat(auto-fit,minmax(min(100%,5.25rem),1fr))]',
        'sm:gap-2.5',
      ])
    );
    expect(
      grid.findAll('[data-stub="requirement"]').map((requirement) => requirement.attributes())
    ).toEqual([
      expect.objectContaining({
        'data-id': 'workbench-1-a',
        'data-inline': 'false',
        'data-level': '1',
        'data-station': 'workbench',
      }),
      expect.objectContaining({ 'data-id': 'workbench-1-b' }),
    ]);
    expect(wrapper.find('[data-stub="prerequisites"]').attributes('data-level')).toBe(
      'workbench-1'
    );
    expect(wrapper.text()).not.toContain('max_level');
    expect(footerButtons(wrapper)).toEqual([
      't["page.hideout.stationcard.upgrade_button",{"level":1},1]',
    ]);
    expect(wrapper.find('.p-1\\.5 > div').classes()).toEqual([
      'flex',
      'flex-col',
      'gap-1.5',
      'sm:gap-2',
    ]);
  });
  it('marks a next level with unmet prerequisites as locked', async () => {
    state.prereqsMet = false;
    const wrapper = await mountCard({ station: station('workbench') });
    expect(wrapper.find('[data-stub="card"]').attributes('highlight-color')).toBe('locked');
    expect(badge(wrapper).classes()).toEqual(
      expect.arrayContaining(['border-locked-500/50', 'bg-locked-500/20', 'text-locked-400'])
    );
    expect(badge(wrapper).text()).toBe('t["page.hideout.stationcard.level_not_ready"]');
  });
  it('uses map labels and a single-column grid for inline materials', async () => {
    state.hideoutLevels = { workbench: { self: 1 } };
    const wrapper = await mountCard({ inlineMaterials: true, station: station('workbench') });
    expect(wrapper.find('[data-stub="card"]').attributes('fill-height')).toBe('false');
    expect(badge(wrapper).text()).toBe('t["page.hideout.map.level",{"level":1}]');
    const grid = requirementsBlock(wrapper).find('.grid');
    expect(grid.classes()).toEqual(['mb-2.5', 'grid', 'gap-2', 'sm:mb-3', 'grid-cols-1']);
    expect(grid.find('[data-stub="requirement"]').attributes('data-inline')).toBe('true');
    expect(footerButtons(wrapper)).toEqual([
      't["page.hideout.map.record_built",{"level":2}]',
      't["page.hideout.stationcard.downgrade_button",{"level":0},0]',
    ]);
  });
  it('labels an unbuilt station on the map card', async () => {
    const wrapper = await mountCard({ inlineMaterials: true, station: station('workbench') });
    expect(badge(wrapper).text()).toBe('t["page.hideout.map.not_built"]');
  });
  it('shows the max level indicator and a compact downgrade at the last level', async () => {
    state.hideoutLevels = { workbench: { self: 2 } };
    const wrapper = await mountCard({ station: station('workbench') });
    expect(wrapper.find('[data-stub="card"]').attributes('highlight-color')).toBe('primary');
    expect(badge(wrapper).exists()).toBe(false);
    expect(requirementsBlock(wrapper).exists()).toBe(false);
    expect(wrapper.text()).toContain('$t(page.hideout.stationcard.max_level)');
    expect(wrapper.find('.p-1\\.5 > div').classes()).toEqual([
      'flex',
      'flex-wrap',
      'items-center',
      'justify-center',
      'gap-2',
    ]);
    const downgrade = wrapper.find('.p-1\\.5 [data-stub="button"]');
    expect(downgrade.text()).toBe('t["page.hideout.stationcard.downgrade_button",{"level":1},1]');
    expect(downgrade.attributes('block')).toBe('false');
  });
  it('hides the requirement module when the next level needs nothing', async () => {
    const empty = {
      ...station('workbench'),
      levels: [level('workbench', 1, { itemRequirements: [] })],
    };
    const wrapper = await mountCard({ station: empty });
    expect(requirementsBlock(wrapper).exists()).toBe(false);
    expect(wrapper.text()).not.toContain('max_level');
    expect(footerButtons(wrapper)).toHaveLength(1);
  });
  it('keeps the requirement module without an item grid for prerequisite-only levels', async () => {
    const prerequisitesOnly = {
      ...station('workbench'),
      levels: [
        level('workbench', 1, {
          itemRequirements: [],
          skillRequirements: [{ id: 'skill', level: 1, name: 'Strength' }],
        }),
      ],
    };
    const wrapper = await mountCard({ station: prerequisitesOnly });
    expect(requirementsBlock(wrapper).exists()).toBe(true);
    expect(requirementsBlock(wrapper).find('.grid').exists()).toBe(false);
    expect(wrapper.find('[data-stub="prerequisites"]').exists()).toBe(true);
  });
  it('collapses the content and footer with the toggle button', async () => {
    state.hideoutLevels = { workbench: { self: 1 } };
    const wrapper = await mountCard({ station: station('workbench') });
    const toggle = buttons(wrapper)[0]!;
    expect(toggle.attributes()).toMatchObject({
      'aria-label': '$t(hideout.collapse)',
      icon: 'i-mdi-chevron-up',
    });
    await toggle.trigger('click');
    expect(buttons(wrapper)[0]!.attributes()).toMatchObject({
      'aria-label': '$t(hideout.expand)',
      icon: 'i-mdi-chevron-down',
    });
    expect(requirementsBlock(wrapper).exists()).toBe(false);
    expect(buttons(wrapper)).toHaveLength(1);
    expect(wrapper.find('[data-stub="card"]').attributes('fill-height')).toBe('false');
  });
  it('shows the game edition note on the stash card', async () => {
    const wrapper = await mountCard({ station: station('stash', 4) });
    const note = wrapper.find('.bg-surface-700');
    expect(note.text()).toContain('$t(page.hideout.stationcard.game_edition_description)');
    expect(note.find('[data-stub="button"]').attributes('to')).toBe('/settings');
  });
  it.each([
    ['a regular station above level zero', 'workbench', 1, [], true],
    ['a regular station that is not built', 'workbench', 0, [], false],
    ['the stash at its edition level', 'stash', 2, [{ value: 1, stash: 2, cultist: 0 }], false],
    ['the stash above its edition level', 'stash', 3, [{ value: 1, stash: 2, cultist: 0 }], true],
    ['the stash without edition data', 'stash', 1, [], true],
    ['the stash of another edition', 'stash', 2, [{ value: 2, stash: 4, cultist: 0 }], true],
    [
      'the circle at its edition level',
      'cultist-circle',
      1,
      [{ value: 1, stash: 1, cultist: 1 }],
      false,
    ],
    [
      'the circle above its edition level',
      'cultist-circle',
      2,
      [{ value: 1, stash: 4, cultist: 1 }],
      true,
    ],
  ])('offers a downgrade for %s: %s', async (_name, stationName, self, editions, expected) => {
    state.gameEditionData = editions.map(({ value, stash, cultist }) => ({
      defaultCultistCircleLevel: cultist,
      defaultStashLevel: stash,
      value,
    }));
    state.hideoutLevels = { [stationName]: { self } };
    const wrapper = await mountCard({ station: station(stationName, 4) });
    const downgrade = footerButtons(wrapper).filter((label) => label.includes('downgrade_button'));
    expect(downgrade).toHaveLength(expected ? 1 : 0);
  });
  it('records the upgrade, completes its item requirements, then confirms it', async () => {
    state.hideoutLevels = { workbench: { self: 0 } };
    const wrapper = await mountCard({ station: station('workbench') });
    await wrapper.find('.p-1\\.5 [data-stub="button"]').trigger('click');
    expect(calls).toEqual([
      ['setHideoutModuleComplete', 'workbench-1'],
      ['setHideoutPartComplete', 'workbench-1-a'],
      ['setHideoutPartComplete', 'workbench-1-b'],
      [
        'trackEvent',
        'hideout_upgrade',
        {
          game_mode: 'pvp',
          hideout_module_id: 'workbench-1',
          hideout_station_id: 'workbench',
          hideout_station_name: 'WORKBENCH',
          level: 1,
          prerequisite_status: 'ready',
        },
      ],
      [
        'toast',
        {
          color: 'success',
          title: 't["page.hideout.stationcard.status_upgraded",{"name":"WORKBENCH","level":1}]',
        },
      ],
    ]);
  });
  it('records the downgrade, resets its item requirements, then confirms it', async () => {
    state.hideoutLevels = { workbench: { self: 2 } };
    const wrapper = await mountCard({ station: station('workbench') });
    await wrapper.find('.p-1\\.5 [data-stub="button"]').trigger('click');
    expect(calls).toEqual([
      ['setHideoutModuleUncomplete', 'workbench-2'],
      ['setHideoutPartUncomplete', 'workbench-2-a'],
      ['setHideoutPartUncomplete', 'workbench-2-b'],
      [
        'trackEvent',
        'hideout_downgrade',
        {
          game_mode: 'pvp',
          hideout_module_id: 'workbench-2',
          hideout_station_id: 'workbench',
          hideout_station_name: 'WORKBENCH',
          level: 2,
        },
      ],
      [
        'toast',
        {
          color: 'error',
          title: 't["page.hideout.stationcard.status_downgraded",{"name":"WORKBENCH","level":2}]',
        },
      ],
    ]);
  });
  it('rings the card until it is hovered when the station is highlighted', async () => {
    const wrapper = await mountCard({ highlighted: true, station: station('workbench') });
    const card = wrapper.find('[data-stub="card"]');
    expect(card.classes()).toEqual(
      expect.arrayContaining(['relative', 'rounded-lg', 'after:ring-offset-surface-900'])
    );
    expect(requirementsBlock(wrapper).classes()).not.toContain('after:ring-2');
    await card.trigger('mouseenter');
    expect(wrapper.find('[data-stub="card"]').classes()).not.toContain('after:ring-2');
  });
  it('rings the requirement module instead of the card for a linked next level', async () => {
    const wrapper = await mountCard({
      highlightModuleId: 'workbench-1',
      station: station('workbench'),
    });
    expect(wrapper.find('[data-stub="card"]').classes()).not.toContain('after:ring-2');
    expect(requirementsBlock(wrapper).classes()).toEqual(
      expect.arrayContaining(['after:ring-2', 'after:ring-offset-surface-800'])
    );
    const linked = wrapper.find('.border-primary-500\\/60');
    expect(linked.find('[data-stub="i18n-t"]').attributes()).toMatchObject({
      keypath: 'page.hideout.stationcard.level',
      plural: '1',
    });
    await wrapper.find('[data-stub="card"]').trigger('focusin');
    expect(requirementsBlock(wrapper).classes()).not.toContain('after:ring-2');
  });
  it('rings the card for a linked level that is not the next one', async () => {
    state.hideoutLevels = { workbench: { self: 1 } };
    const wrapper = await mountCard({
      highlightModuleId: 'workbench-1',
      station: station('workbench'),
    });
    expect(wrapper.find('[data-stub="card"]').classes()).toContain('after:ring-2');
    expect(requirementsBlock(wrapper).classes()).not.toContain('after:ring-2');
  });
});
