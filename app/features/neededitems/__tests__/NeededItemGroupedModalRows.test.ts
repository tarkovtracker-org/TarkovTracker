// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import NeededItemGroupedModal from '@/features/neededitems/NeededItemGroupedModal.vue';
import type {
  GroupedItemInfo,
  NeededItemHideoutModule,
  NeededItemTaskObjective,
  TarkovItem,
} from '@/types/tarkov';
const { calls, state } = vi.hoisted(() => ({
  calls: [] as unknown[][],
  state: {
    completedObjectives: {} as Record<string, { self: boolean }>,
    stored: {} as Record<string, number>,
  },
}));
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}${JSON.stringify(params)}` : key,
}));
mockNuxtImport('useToast', () => () => ({ add: vi.fn() }));
vi.mock('@/composables/useItemDistribution', () => ({
  useItemDistribution: () => ({
    applyDistribution: vi.fn(),
    distributeItems: vi.fn(),
    resetObjectives: vi.fn(),
    sortHideoutModules: <T>(list: T[]): T[] => list,
    sortTaskObjectives: <T>(list: T[]): T[] => list,
  }),
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({
    alternativeTaskSources: {},
    getStationById: (id: string) =>
      ({
        workbench: { imageLink: '/workbench.png', name: 'Workbench' },
        lavatory: { name: 'Lavatory' },
      })[id],
    getTaskById: (id: string) =>
      ({
        debut: {
          kappaRequired: true,
          name: 'Debut',
          trader: { imageLink: '/prapor.png', name: 'Prapor' },
        },
        shortage: { kappaRequired: false, name: 'Shortage', trader: { name: 'Therapist' } },
      })[id],
  }),
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({
    get objectiveCompletions() {
      return state.completedObjectives;
    },
  }),
}));
vi.mock('@/stores/useTarkov', () => ({
  useTarkovStore: () => ({ getCurrentGameMode: () => 'pvp' }),
}));
vi.mock('@/utils/formatters', () => ({
  useLocaleNumberFormatter: () => (value: number) => `#${value}`,
}));
vi.mock('@/features/neededitems/useNeededItemProgress', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/neededitems/useNeededItemProgress')>()),
  useNeededItemProgress: () => ({
    decrease: (need: { id: string }) => calls.push(['decrease', need.id]),
    increase: (need: { id: string }) => calls.push(['increase', need.id]),
    setCount: (need: { id: string }, count: number) => calls.push(['setCount', need.id, count]),
    storedCountOf: (need: { id: string }) => state.stored[need.id] ?? 0,
    toggle: (need: { id: string }) => calls.push(['toggle', need.id]),
  }),
}));
const item = (id: string): TarkovItem => ({ id, name: id }) as TarkovItem;
const task = (
  id: string,
  taskId: string,
  extra: Partial<NeededItemTaskObjective> = {}
): NeededItemTaskObjective =>
  ({
    count: 2,
    foundInRaid: false,
    id,
    needType: 'taskObjective',
    taskId,
    type: 'giveItem',
    ...extra,
  }) as NeededItemTaskObjective;
const module = (
  id: string,
  stationId: string,
  extra: Partial<NeededItemHideoutModule> = {}
): NeededItemHideoutModule =>
  ({
    count: 3,
    foundInRaid: false,
    hideoutModule: { id: `${stationId}-module`, level: 2, stationId },
    id,
    needType: 'hideoutModule',
    ...extra,
  }) as NeededItemHideoutModule;
const itemInfo: GroupedItemInfo = {
  iconLink: '/salewa-icon.png',
  id: 'salewa',
  image512pxLink: '/salewa-512.png',
  name: 'Salewa',
};
const CountControlsStub = {
  name: 'ItemCountControls',
  emits: ['decrease', 'increase', 'toggle', 'setCount'],
  props: ['currentCount', 'neededCount', 'disabled', 'decreaseLabel', 'increaseLabel', 'size'],
  template:
    '<div data-stub="counts" :data-current="currentCount" :data-needed="neededCount" :data-disabled="String(disabled)" :data-decrease="decreaseLabel" :data-increase="increaseLabel" :data-size="size" />',
};
const mountModal = (
  taskObjectives: NeededItemTaskObjective[],
  hideoutModules: NeededItemHideoutModule[],
  info: GroupedItemInfo = itemInfo
) =>
  mount(NeededItemGroupedModal, {
    props: { hideoutModules, itemInfo: info, open: true, taskObjectives },
    global: {
      mocks: {
        $t: (key: string, params?: Record<string, unknown>) =>
          params ? `${key}${JSON.stringify(params)}` : key,
      },
      stubs: {
        AcceptedItemsPopover: {
          props: ['items', 'triggerClass'],
          template:
            '<span data-stub="accepted" :data-count="items.length" :data-trigger="triggerClass" />',
        },
        GameItem: {
          inheritAttrs: false,
          template: '<div data-stub="game-item" v-bind="$attrs" />',
        },
        ItemCountControls: CountControlsStub,
        NeededItemGroupedInputControls: true,
        RouterLink: { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' },
        UBadge: {
          inheritAttrs: false,
          template: '<span data-stub="badge" v-bind="$attrs"><slot /></span>',
        },
        UButton: { template: '<button><slot /></button>' },
        UIcon: { inheritAttrs: false, template: '<i data-stub="icon" v-bind="$attrs" />' },
        UModal: { props: ['open'], template: '<div v-if="open"><slot name="content" /></div>' },
      },
    },
  });
type ModalWrapper = ReturnType<typeof mountModal>;
const sections = (wrapper: ModalWrapper) =>
  wrapper
    .findAll('.space-y-6 > div')
    .slice(1)
    .map((section) => section.find('h4').text());
const optionalText = (row: ReturnType<ModalWrapper['find']>, selector: string) =>
  row.find(selector).exists() ? row.find(selector).text() : null;
const rows = (wrapper: ModalWrapper, sectionIndex: number) => {
  const section = wrapper.findAll('.space-y-6 > div').at(sectionIndex + 1)!;
  return section.findAll('.space-y-2 > div').map((row) => ({
    accepted: row.find('[data-stub="accepted"]').exists()
      ? row.find('[data-stub="accepted"]').attributes('data-count')
      : null,
    badge: optionalText(row, '[data-stub="badge"]'),
    controls: row.find('[data-stub="counts"]').attributes(),
    fir: row.find('div.shrink-0 > span.text-xs').classes(),
    firLabel: row.find('div.shrink-0 > span.text-xs').text(),
    image: row.find('img').exists() ? row.find('img').attributes() : null,
    link: row.find('a').attributes('data-to'),
    name: row.find('a span').text(),
  }));
};
describe('NeededItemGroupedModal rows', () => {
  beforeEach(() => {
    calls.length = 0;
    state.completedObjectives = {};
    state.stored = {};
  });
  it('renders the item header with the total collected progress', () => {
    state.stored = { 'obj-1': 1 };
    const wrapper = mountModal([task('obj-1', 'debut')], []);
    expect(wrapper.find('[data-stub="game-item"]').attributes('src')).toBe('/salewa-512.png');
    const total = wrapper.find('span.font-bold');
    expect(total.text()).toBe('#1/#2');
    expect(total.classes()).toEqual(['text-primary-400', 'font-bold']);
    const complete = mountModal([task('obj-1', 'debut', { count: 1 })], [], {
      ...itemInfo,
      image512pxLink: undefined,
    });
    expect(complete.find('[data-stub="game-item"]').attributes('src')).toBe('/salewa-icon.png');
    expect(complete.find('span.font-bold').classes()).toEqual(['text-success-400', 'font-bold']);
  });
  it('renders task rows with their trader, Kappa badge, accepted items and FIR label', () => {
    state.stored = { 'obj-1': 1, 'obj-2': 2 };
    state.completedObjectives = { 'obj-3': { self: true } };
    const wrapper = mountModal(
      [
        task('obj-1', 'debut', { acceptedItems: [item('a'), item('b')], foundInRaid: true }),
        task('obj-2', 'shortage', { acceptedItems: [item('a')] }),
        task('obj-3', 'unknown'),
      ],
      []
    );
    expect(sections(wrapper)).toEqual(['common.tasks (3)']);
    expect(rows(wrapper, 0)).toEqual([
      {
        accepted: '2',
        badge: 'common.kappa',
        controls: expect.objectContaining({
          'data-current': '1',
          'data-decrease': 'needed_items.aria.decrease_objective_count{"task_name":"Debut"}',
          'data-disabled': 'false',
          'data-increase': 'needed_items.aria.increase_objective_count{"task_name":"Debut"}',
          'data-needed': '2',
          'data-size': 'sm',
        }),
        fir: ['text-xs', 'text-warning-400'],
        firLabel: 'common.fir',
        image: { alt: 'Prapor', class: 'h-6 w-6 shrink-0 rounded-full', src: '/prapor.png' },
        link: '{"path":"/tasks","query":{"task":"debut"}}',
        name: 'Debut',
      },
      {
        accepted: null,
        badge: null,
        controls: expect.objectContaining({ 'data-current': '2', 'data-disabled': 'false' }),
        fir: ['text-xs', 'text-surface-400'],
        firLabel: 'needed_items.non',
        image: null,
        link: '{"path":"/tasks","query":{"task":"shortage"}}',
        name: 'Shortage',
      },
      {
        accepted: null,
        badge: null,
        controls: expect.objectContaining({
          'data-current': '2',
          'data-decrease':
            'needed_items.aria.decrease_objective_count{"task_name":"needed_items.unknown_task"}',
          'data-disabled': 'true',
        }),
        fir: ['text-xs', 'text-surface-400'],
        firLabel: 'needed_items.non',
        image: null,
        link: '{"path":"/tasks","query":{"task":"unknown"}}',
        name: 'needed_items.unknown_task',
      },
    ]);
  });
  it('renders hideout rows with their station, level and FIR label', () => {
    state.stored = { 'mod-1': 2 };
    const wrapper = mountModal(
      [],
      [module('mod-1', 'workbench', { foundInRaid: true }), module('mod-2', 'lavatory')]
    );
    expect(sections(wrapper)).toEqual(['common.hideout (2)']);
    expect(rows(wrapper, 0)).toEqual([
      {
        accepted: null,
        badge: null,
        controls: expect.objectContaining({
          'data-current': '2',
          'data-decrease': 'needed_items.aria.decrease_hideout_count{"station_name":"Workbench"}',
          'data-disabled': 'false',
          'data-increase': 'needed_items.aria.increase_hideout_count{"station_name":"Workbench"}',
          'data-needed': '3',
          'data-size': 'sm',
        }),
        fir: ['text-xs', 'text-warning-400'],
        firLabel: 'common.fir',
        image: { alt: 'Workbench', class: 'h-6 w-6 shrink-0', src: '/workbench.png' },
        link: '{"path":"/hideout","query":{"station":"workbench","module":"workbench-module"}}',
        name: 'Workbench',
      },
      {
        accepted: null,
        badge: null,
        controls: expect.objectContaining({ 'data-current': '0' }),
        fir: ['text-xs', 'text-surface-400'],
        firLabel: 'needed_items.non',
        image: null,
        link: '{"path":"/hideout","query":{"station":"lavatory","module":"lavatory-module"}}',
        name: 'Lavatory',
      },
    ]);
    expect(wrapper.findAll('div.flex-1 > span.text-xs').map((level) => level.text())).toEqual([
      'common.lvl_level{"level":2}',
      'common.lvl_level{"level":2}',
    ]);
  });
  it('names stations missing from the metadata as unknown', () => {
    const wrapper = mountModal([], [module('mod-3', 'missing')]);
    expect(rows(wrapper, 0)[0]).toMatchObject({
      image: null,
      name: 'needed_items.unknown_station',
    });
  });
  it('routes every count control event of a row to its need', async () => {
    const wrapper = mountModal([task('obj-1', 'debut')], [module('mod-1', 'workbench')]);
    for (const controls of wrapper.findAllComponents(CountControlsStub)) {
      controls.vm.$emit('decrease');
      controls.vm.$emit('increase');
      controls.vm.$emit('toggle');
      controls.vm.$emit('setCount', 7);
    }
    expect(calls).toEqual([
      ['decrease', 'obj-1'],
      ['increase', 'obj-1'],
      ['toggle', 'obj-1'],
      ['setCount', 'obj-1', 7],
      ['decrease', 'mod-1'],
      ['increase', 'mod-1'],
      ['toggle', 'mod-1'],
      ['setCount', 'mod-1', 7],
    ]);
  });
  it('omits the task and hideout sections without needs of that kind', () => {
    const wrapper = mountModal([], []);
    expect(sections(wrapper)).toEqual([]);
  });
});
